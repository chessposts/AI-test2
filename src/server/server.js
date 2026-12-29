/*jslint bitwise: true, node: true */
'use strict';

const express = require('express');
const app = express();
const http = require('http').Server(app);
const io = require('socket.io')(http);
const { performance } = require('perf_hooks'); // Not a global before Node 16
const SAT = require('sat');

const gameLogic = require('./game-logic');
const loggingRepositry = require('./repositories/logging-repository');
const chatRepository = require('./repositories/chat-repository');
const config = require('../../config');
const util = require('./lib/util');
const validate = require('./lib/validate');
const LoginLimiter = require('./lib/loginLimiter');
const mapUtils = require('./map/map');
const {getPosition} = require("./lib/entityUtils");

let map = new mapUtils.Map(config);

let sockets = {};
let spectators = [];
const spectatorFood = {}; // Which food each spectator already knows about
const INIT_MASS_LOG = util.mathLog(config.defaultPlayerMass, config.slowBase);

let leaderboard = [];
let leaderboardChanged = false;

const loginLimiter = new LoginLimiter(config.maxLoginAttempts, config.loginBlockMinutes * 60 * 1000);

const Vector = SAT.Vector;

app.use(express.static(__dirname + '/../client'));

io.on('connection', function (socket) {
    let type = socket.handshake.query.type;
    console.log('User has connected: ', type);
    switch (type) {
        case 'player':
            addPlayer(socket);
            break;
        case 'spectator':
            addSpectator(socket);
            break;
        default:
            console.log('Unknown user type, not doing anything.');
    }
});

function generateSpawnpoint() {
    let radius = util.massToRadius(config.defaultPlayerMass);
    return getPosition(config.newPlayerInitialPosition === 'farthest', radius, map.players.getAllCells())
}


const addPlayer = (socket) => {
    var currentPlayer = new mapUtils.playerUtils.Player(socket.id);

    socket.on('gotit', function (clientPlayerData) {
        const name = validate.playerName(clientPlayerData);

        if (map.players.findIndexByID(socket.id) > -1) {
            console.log('[INFO] Player ID is already connected, kicking.');
            socket.disconnect();
        } else if (name === null) {
            socket.emit('kick', 'Invalid username.');
            socket.disconnect();
        } else {
            console.log('[INFO] Player ' + name + ' connected!');
            sockets[socket.id] = socket;

            currentPlayer.init(generateSpawnpoint(), config.defaultPlayerMass);
            currentPlayer.clientProvidedData({
                name,
                ...validate.screenSize(clientPlayerData, config.maxScreenWidth, config.maxScreenHeight)
            });
            map.players.pushNew(currentPlayer);
            io.emit('playerJoin', { name: currentPlayer.name });
            sendLeaderboard(socket);
            console.log('Total players: ' + map.players.data.length);
        }

    });

    socket.on('pingcheck', () => {
        socket.emit('pongcheck');
    });

    socket.on('windowResized', (data) => {
        Object.assign(currentPlayer, validate.screenSize(data, config.maxScreenWidth, config.maxScreenHeight));
    });

    socket.on('respawn', () => {
        map.players.removePlayerByID(currentPlayer.id);
        socket.emit('welcome', mapUtils.extractPlayer(currentPlayer), {
            width: config.gameWidth,
            height: config.gameHeight
        });
        console.log('[INFO] User ' + currentPlayer.name + ' has respawned');
    });

    socket.on('disconnect', () => {
        map.players.removePlayerByID(currentPlayer.id);
        delete sockets[socket.id];
        if (currentPlayer.name === null) return; // Never joined the game
        console.log('[INFO] User ' + currentPlayer.name + ' has disconnected');
        socket.broadcast.emit('playerDisconnect', { name: currentPlayer.name });
    });

    socket.on('playerChat', (data) => {
        const message = validate.chatMessage(data);
        if (message === null || currentPlayer.name === null) return;

        if (config.logChat === 1) {
            console.log('[CHAT] [' + (new Date()).getHours() + ':' + (new Date()).getMinutes() + '] ' + currentPlayer.name + ': ' + message);
        }

        socket.broadcast.emit('serverSendPlayerChat', {
            sender: currentPlayer.name,
            message
        });

        chatRepository.logChatMessage(currentPlayer.name, message, currentPlayer.ipAddress)
            .catch((err) => console.error("Error when attempting to log chat message", err));
    });

    socket.on('pass', (data) => {
        if (currentPlayer.name === null) return; // Has not joined the game yet

        const address = socket.handshake.address;
        if (!config.adminPass) {
            socket.emit('serverMSG', 'Admin login is turned off on this server.');
            return;
        }
        if (loginLimiter.isBlocked(address)) {
            socket.emit('serverMSG', 'Too many attempts, try again later.');
            return;
        }

        if (validate.commandArgs(data)[0] === config.adminPass) {
            loginLimiter.clear(address);
            console.log('[ADMIN] ' + currentPlayer.name + ' just logged in as an admin.');
            socket.emit('serverMSG', 'Welcome back ' + currentPlayer.name);
            socket.broadcast.emit('serverMSG', currentPlayer.name + ' just logged in as an admin.');
            currentPlayer.admin = true;
        } else {
            loginLimiter.addFailure(address);
            console.log('[ADMIN] ' + currentPlayer.name + ' attempted to log in with an incorrect password.');

            socket.emit('serverMSG', 'Password incorrect, attempt logged.');

            loggingRepositry.logFailedLoginAttempt(currentPlayer.name, currentPlayer.ipAddress)
                .catch((err) => console.error("Error when attempting to log failed login attempt", err));
        }
    });

    socket.on('kick', (data) => {
        if (!currentPlayer.admin) {
            socket.emit('serverMSG', 'You are not permitted to use this command.');
            return;
        }

        const [name, ...reasonWords] = validate.commandArgs(data);
        const player = map.players.data.find(player => player.name === name && !player.admin && !player.isBot);
        if (!player) {
            socket.emit('serverMSG', 'Could not locate user or user is an admin.');
            return;
        }

        const reason = reasonWords.join(' ');
        console.log('[ADMIN] User ' + player.name + ' kicked successfully by ' + currentPlayer.name + (reason ? ' for reason ' + reason : ''));
        socket.emit('serverMSG', 'User ' + player.name + ' was kicked by ' + currentPlayer.name);

        const playerSocket = sockets[player.id];
        playerSocket.emit('kick', reason);
        playerSocket.disconnect(); // The disconnect handler removes the player from the map
    });

    // Heartbeat function, update everytime.
    socket.on('0', (target) => {
        currentPlayer.setLastHeartbeat();
        const newTarget = validate.target(target);
        if (newTarget !== null) {
            currentPlayer.target = newTarget;
        }
    });

    socket.on('1', function () {
        // Fire food.
        const minCellMass = config.defaultPlayerMass + config.fireFood;
        for (let i = 0; i < currentPlayer.cells.length; i++) {
            if (currentPlayer.cells[i].mass >= minCellMass) {
                currentPlayer.changeCellMass(i, -config.fireFood);
                map.massFood.addNew(currentPlayer, i, config.fireFood);
            }
        }
    });

    socket.on('2', () => {
        currentPlayer.userSplit(config.limitSplit, config.defaultPlayerMass);
    });
}

const addSpectator = (socket) => {
    socket.on('gotit', function () {
        if (spectators.includes(socket.id)) return;
        sockets[socket.id] = socket;
        spectators.push(socket.id);
        spectatorFood[socket.id] = new Set();
        io.emit('playerJoin', { name: '' });
        sendLeaderboard(socket);
    });

    socket.on('disconnect', () => {
        spectators = spectators.filter(id => id !== socket.id);
        delete spectatorFood[socket.id];
        delete sockets[socket.id];
    });

    socket.emit("welcome", {}, {
        width: config.gameWidth,
        height: config.gameHeight
    });
}

const tickPlayer = (currentPlayer) => {
    if (currentPlayer.isBot) {
        currentPlayer.think(map, config.gameWidth, config.gameHeight);
    } else if (currentPlayer.lastHeartbeat < new Date().getTime() - config.maxHeartbeatInterval) {
        sockets[currentPlayer.id].emit('kick', 'Last heartbeat received over ' + config.maxHeartbeatInterval + ' ago.');
        sockets[currentPlayer.id].disconnect();
        return;
    }

    currentPlayer.move(config.slowBase, config.gameWidth, config.gameHeight, INIT_MASS_LOG);
    currentPlayer.updateZoom();

    const isEntityInsideCircle = (point, circle) => {
        return SAT.pointInCircle(new Vector(point.x, point.y), circle);
    };

    const canEatMass = (cell, cellCircle, cellIndex, mass) => {
        if (isEntityInsideCircle(mass, cellCircle)) {
            if (mass.id === currentPlayer.id && mass.speed > 0 && cellIndex === mass.num)
                return false;
            if (cell.mass > mass.mass * 1.1)
                return true;
        }

        return false;
    };

    const canEatVirus = (cell, cellCircle, virus) => {
        return virus.mass < cell.mass && isEntityInsideCircle(virus, cellCircle)
    }

    const cellsToSplit = [];
    for (let cellIndex = 0; cellIndex < currentPlayer.cells.length; cellIndex++) {
        const currentCell = currentPlayer.cells[cellIndex];

        const cellCircle = currentCell.toCircle();

        const eatenFoodIndexes = util.getIndexes(map.food.data, food => isEntityInsideCircle(food, cellCircle));
        const eatenMassIndexes = util.getIndexes(map.massFood.data, mass => canEatMass(currentCell, cellCircle, cellIndex, mass));
        const eatenVirusIndexes = util.getIndexes(map.viruses.data, virus => canEatVirus(currentCell, cellCircle, virus));

        if (eatenVirusIndexes.length > 0) {
            cellsToSplit.push(cellIndex);
        }

        // Being hit by a virus that somebody shot is an attack, so only the ones that lie still give a reward.
        const rewardedViruses = eatenVirusIndexes.filter(index => !map.viruses.data[index].isFlying());
        map.viruses.delete(eatenVirusIndexes);

        let massGained = rewardedViruses.length * config.virus.reward;
        massGained += eatenMassIndexes.reduce((acc, index) => acc + map.massFood.data[index].mass, 0);

        map.food.delete(eatenFoodIndexes);
        map.massFood.remove(eatenMassIndexes);
        massGained += (eatenFoodIndexes.length * config.foodMass);
        currentPlayer.changeCellMass(cellIndex, massGained);
    }
    currentPlayer.virusSplit(cellsToSplit, config.limitSplit, config.defaultPlayerMass);
};

const tickGame = () => {
    [...map.players.data].forEach(tickPlayer); // A copy, because players can be removed during the loop
    map.massFood.move(config.gameWidth, config.gameHeight);
    map.viruses.move(config.gameWidth, config.gameHeight);
    map.massFood.remove(map.viruses.feed(map.massFood.data));

    map.players.handleCollisions(function (gotEaten, eater) {
        const cellGotEaten = map.players.getCell(gotEaten.playerIndex, gotEaten.cellIndex);

        map.players.data[eater.playerIndex].changeCellMass(eater.cellIndex, cellGotEaten.mass);

        const playerDied = map.players.removeCell(gotEaten.playerIndex, gotEaten.cellIndex);
        if (playerDied) {
            let playerGotEaten = map.players.data[gotEaten.playerIndex];
            if (!playerGotEaten.isBot) {
                io.emit('playerDied', { name: playerGotEaten.name });
                sockets[playerGotEaten.id].emit('RIP');
            }
            map.players.removePlayerByIndex(gotEaten.playerIndex);
        }
    });

};

const calculateLeaderboard = () => {
    const topPlayers = map.players.getTopPlayers();

    if (leaderboard.length !== topPlayers.length) {
        leaderboard = topPlayers;
        leaderboardChanged = true;
    } else {
        for (let i = 0; i < leaderboard.length; i++) {
            if (leaderboard[i].id !== topPlayers[i].id || leaderboard[i].score !== topPlayers[i].score) {
                leaderboard = topPlayers;
                leaderboardChanged = true;
                break;
            }
        }
    }
}

const isAnyoneConnected = () => Object.keys(sockets).length > 0;

// Keeps the game filled up with bots, but only while somebody is there to see them.
const balanceBots = () => {
    if (!isAnyoneConnected()) {
        map.players.data = map.players.data.filter(player => !player.isBot);
        return;
    }
    // When there are too many players the bots are not removed, they just stop coming back once eaten.
    while (map.players.data.length < config.minPlayers) {
        const bot = new mapUtils.botUtils.Bot(mapUtils.botUtils.pickName(map.players.data), config.botMaxMass);
        bot.init(generateSpawnpoint(), config.defaultPlayerMass);
        map.players.pushNew(bot);
    }
    for (let player of map.players.data) {
        if (player.isBot) player.shrinkToLimit(config.defaultPlayerMass);
    }
};

const gameloop = () => {
    balanceBots();

    if (map.players.data.length > 0) {
        calculateLeaderboard();
        map.players.shrinkCells(config.massLossRate, config.defaultPlayerMass, config.minMassLoss);
    }

    map.balanceMass(config.foodMass, config.gameMass, config.maxFood, config.maxVirus);
};

const sendUpdates = () => {
    spectators.forEach(updateSpectator);
    map.enumerateWhatPlayersSee(function (playerData, visiblePlayers, foodChanges, visibleMass, visibleViruses) {
        sockets[playerData.id].emit('serverTellPlayerMove', playerData, visiblePlayers, foodChanges, visibleMass, visibleViruses, gameTime);
        if (leaderboardChanged) {
            sendLeaderboard(sockets[playerData.id]);
        }
    });

    leaderboardChanged = false;
};

const sendLeaderboard = (socket) => {
    socket.emit('leaderboard', {
        players: map.players.data.length,
        leaderboard
    });
}
const updateSpectator = (socketID) => {
    let playerData = {
        x: config.gameWidth / 2,
        y: config.gameHeight / 2,
        cells: [],
        massTotal: 0,
        hue: 100,
        id: socketID,
        name: ''
    };
    sockets[socketID].emit('serverTellPlayerMove', playerData, map.players.data.map(mapUtils.extractPlayer),
        mapUtils.getFoodChanges(map.food.data, spectatorFood[socketID]), map.massFood.data.map(mapUtils.extractMassFood), map.viruses.data.map(mapUtils.extractVirus), gameTime);
    if (leaderboardChanged) {
        sendLeaderboard(sockets[socketID]);
    }
}

// Runs as many ticks as the elapsed time calls for, so the game speed does not depend on timer accuracy.
// `gameTime` is sent with every update: it tells the clients exactly when the positions were valid.
const TICK_LENGTH = 1000 / 60;
const MAX_CATCH_UP = 250;
let gameTime = 0;
let unprocessedTime = 0;
let lastRun = performance.now();

const runTicks = () => {
    const now = performance.now();
    unprocessedTime += Math.min(now - lastRun, MAX_CATCH_UP);
    lastRun = now;
    while (unprocessedTime >= TICK_LENGTH) {
        tickGame();
        gameTime += TICK_LENGTH;
        unprocessedTime -= TICK_LENGTH;
    }
};

setInterval(runTicks, TICK_LENGTH);
setInterval(gameloop, 1000);
setInterval(sendUpdates, 1000 / config.networkUpdateFactor);

// Don't touch, IP configurations.
var ipaddress = process.env.OPENSHIFT_NODEJS_IP || process.env.IP || config.host;
var serverport = process.env.OPENSHIFT_NODEJS_PORT || process.env.PORT || config.port;
http.listen(serverport, ipaddress, () => console.log('[DEBUG] Listening on ' + ipaddress + ':' + serverport));
