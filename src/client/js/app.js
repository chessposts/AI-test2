var io = require('socket.io-client');
var render = require('./render');
var ChatClient = require('./chat-client');
var Canvas = require('./canvas');
var global = require('./global');
var Snapshots = require('./snapshots');
var Score = require('./score');

var playerNameInput = document.getElementById('playerNameInput');
var socket;
var menuTimer;

var debug = function (args) {
    if (console && console.log) {
        console.log(args);
    }
};

if (/Android|webOS|iPhone|iPad|iPod|BlackBerry/i.test(navigator.userAgent)) {
    global.mobile = true;
}

function startGame(type) {
    clearTimeout(menuTimer);
    if (socket && (!socket.connected || global.playerType !== type)) {
        // The old connection is dead, or was opened for the other mode, so start a new one.
        socket.off();
        socket.close();
        socket = undefined;
    }
    global.kicked = false;

    global.playerName = playerNameInput.value.replace(/(<([^>]+)>)/ig, '').substring(0, 25);
    global.playerType = type;

    global.screen.width = window.innerWidth;
    global.screen.height = window.innerHeight;

    document.getElementById('startMenuWrapper').style.maxHeight = '0px';
    document.getElementById('gameAreaWrapper').style.opacity = 1;
    if (!socket) {
        socket = io({ query: "type=" + type });
        setupSocket(socket);
    }
    if (!global.animLoopHandle)
        animloop();
    socket.emit('respawn');
    window.chat.socket = socket;
    window.chat.registerFunctions();
    window.canvas.socket = socket;
    global.socket = socket;
}

// Checks if the nick chosen contains valid alphanumeric characters (and underscores).
function validNick() {
    var regex = /^\w*$/;
    debug('Regex Test', regex.exec(playerNameInput.value));
    return regex.exec(playerNameInput.value) !== null;
}

window.onload = function () {

    var btn = document.getElementById('startButton'),
        btnS = document.getElementById('spectateButton'),
        nickErrorText = document.querySelector('#startMenu .input-error');

    btnS.onclick = function () {
        startGame('spectator');
    };

    btn.onclick = function () {

        // Checks if the nick is valid.
        if (validNick()) {
            nickErrorText.style.opacity = 0;
            startGame('player');
        } else {
            nickErrorText.style.opacity = 1;
        }
    };

    var settingsMenu = document.getElementById('settingsButton');
    var settings = document.getElementById('settings');

    settingsMenu.onclick = function () {
        if (settings.style.maxHeight == '300px') {
            settings.style.maxHeight = '0px';
        } else {
            settings.style.maxHeight = '300px';
        }
    };

    playerNameInput.addEventListener('keypress', function (e) {
        var key = e.which || e.keyCode;

        if (key === global.KEY_ENTER) {
            if (validNick()) {
                nickErrorText.style.opacity = 0;
                startGame('player');
            } else {
                nickErrorText.style.opacity = 1;
            }
        }
    });
};

// TODO: Break out into GameControls.

var playerConfig = {
    border: 6,
    textColor: '#FFFFFF',
    textBorder: '#000000',
    textBorderSize: 3,
    defaultSize: 30
};

var player = {
    id: -1,
    x: global.screen.width / 2,
    y: global.screen.height / 2,
    screenWidth: global.screen.width,
    screenHeight: global.screen.height,
    target: { x: global.screen.width / 2, y: global.screen.height / 2 }
};
global.player = player;

var snapshots = new Snapshots();
var scoreBox = document.getElementById('score');
var score = new Score(scoreBox, { getItem: key => localStorage.getItem(key), setItem: (key, value) => localStorage.setItem(key, value) });
var leaderboard = [];
var target = { x: player.x, y: player.y };
global.target = target;

window.canvas = new Canvas();
window.chat = new ChatClient();

// Connects a checkbox in the settings menu to one of the chat client's setters.
function setupSetting(id, isEnabled, setEnabled) {
    var checkbox = document.getElementById(id);
    checkbox.checked = isEnabled;
    checkbox.onchange = function () {
        setEnabled.call(window.chat, checkbox.checked);
    };
}

setupSetting('visBord', global.borderDraw, window.chat.setBorder);
setupSetting('showMass', global.toggleMassState === 1, window.chat.setMass);
setupSetting('continuity', global.continuity, window.chat.setContinuity);
setupSetting('roundFood', global.foodSides >= 10, window.chat.setRoundFood);
setupSetting('darkMode', false, window.chat.setDarkMode);

var c = window.canvas.cv;
var graph = c.getContext('2d');

$("#feed").click(function () {
    socket.emit('1');
    window.canvas.reenviar = false;
});

$("#split").click(function () {
    socket.emit('2');
    window.canvas.reenviar = false;
});

function stopAnimation() {
    if (global.animLoopHandle) {
        window.cancelAnimationFrame(global.animLoopHandle);
        global.animLoopHandle = undefined;
    }
}

// Shows a message for a moment, then goes back to the start menu.
function endGame(message) {
    global.gameStart = false;
    render.drawErrorMessage(message, graph, global.screen);
    clearTimeout(menuTimer);
    menuTimer = window.setTimeout(() => {
        document.getElementById('gameAreaWrapper').style.opacity = 0;
        document.getElementById('startMenuWrapper').style.maxHeight = '1000px';
        stopAnimation();
    }, 2500);
}

function handleDisconnect() {
    socket.close();
    if (!global.kicked) { // We have a more specific error message 
        endGame('Disconnected!');
    }
}

// socket stuff.
function setupSocket(socket) {
    // Handle ping.
    socket.on('pongcheck', function () {
        var latency = Date.now() - global.startPingTime;
        debug('Latency: ' + latency + 'ms');
        window.chat.addSystemLine('Ping: ' + latency + 'ms');
    });

    // Handle error.
    socket.on('connect_error', handleDisconnect);
    socket.on('disconnect', handleDisconnect);

    // Handle connection.
    socket.on('welcome', function (playerSettings, gameSizes) {
        snapshots.reset();
        score.start();
        scoreBox.style.display = global.playerType == 'player' ? 'block' : 'none';
        player = playerSettings;
        player.name = global.playerName;
        player.screenWidth = global.screen.width;
        player.screenHeight = global.screen.height;
        player.target = window.canvas.target;
        global.player = player;
        window.chat.player = player;
        socket.emit('gotit', player);
        global.gameStart = true;
        window.chat.addSystemLine('Connected to the game!');
        window.chat.addSystemLine('Type <b>-help</b> for a list of commands.');
        var chatbox = document.getElementById('chatbox');
        if (global.mobile && chatbox) {
            chatbox.remove();
        }
        c.focus();
        global.game.width = gameSizes.width;
        global.game.height = gameSizes.height;
        resize();
    });

    socket.on('playerDied', (data) => {
        const player = isUnnamedCell(data.name) ? 'An unnamed cell' : data.name;
        //const killer = isUnnamedCell(data.playerWhoAtePlayerName) ? 'An unnamed cell' : data.playerWhoAtePlayerName;

        //window.chat.addSystemLine('{GAME} - <b>' + (player) + '</b> was eaten by <b>' + (killer) + '</b>');
        window.chat.addSystemLine('{GAME} - <b>' + (player) + '</b> was eaten');
    });

    socket.on('playerDisconnect', (data) => {
        window.chat.addSystemLine('{GAME} - <b>' + (isUnnamedCell(data.name) ? 'An unnamed cell' : data.name) + '</b> disconnected.');
    });

    socket.on('playerJoin', (data) => {
        window.chat.addSystemLine('{GAME} - <b>' + (isUnnamedCell(data.name) ? 'An unnamed cell' : data.name) + '</b> joined.');
    });

    socket.on('leaderboard', (data) => {
        leaderboard = data.leaderboard;
        var status = '<span class="title">Leaderboard</span>';
        for (var i = 0; i < leaderboard.length; i++) {
            status += '<br />';
            if (leaderboard[i].id == player.id) {
                if (leaderboard[i].name.length !== 0)
                    status += '<span class="me">' + (i + 1) + '. ' + leaderboard[i].name + "</span>";
                else
                    status += '<span class="me">' + (i + 1) + ". An unnamed cell</span>";
            } else {
                if (leaderboard[i].name.length !== 0)
                    status += (i + 1) + '. ' + leaderboard[i].name;
                else
                    status += (i + 1) + '. An unnamed cell';
            }
        }
        //status += '<br />Players: ' + data.players;
        document.getElementById('status').innerHTML = status;
    });

    socket.on('serverMSG', function (data) {
        window.chat.addSystemLine(data);
    });

    // Chat.
    socket.on('serverSendPlayerChat', function (data) {
        window.chat.addChatLine(data.sender, data.message, false);
    });

    // Handle movement.
    socket.on('serverTellPlayerMove', function (playerData, users, foodChanges, massFood, viruses, time) {
        if (global.playerType == 'player') score.update(playerData.massTotal);
        snapshots.add({ time, player: playerData, users, massFood, viruses }, foodChanges, performance.now());
    });

    // Death.
    socket.on('RIP', function () {
        endGame('You died! Score: ' + score.highest);
    });

    socket.on('kick', function (reason) {
        global.kicked = true;
        endGame(reason !== '' ? 'You were kicked for: ' + reason : 'You were kicked!');
        socket.close();
    });
}

const isUnnamedCell = (name) => name.length < 1;

const getPosition = (entity, player, screen) => {
    return {
        x: entity.x - player.x + screen.width / 2,
        y: entity.y - player.y + screen.height / 2
    }
}

window.requestAnimFrame = (function () {
    return window.requestAnimationFrame ||
        window.webkitRequestAnimationFrame ||
        window.mozRequestAnimationFrame ||
        window.msRequestAnimationFrame ||
        function (callback) {
            window.setTimeout(callback, 1000 / 60);
        };
})();

window.cancelAnimFrame = (function (handle) {
    return window.cancelAnimationFrame ||
        window.mozCancelAnimationFrame;
})();

function animloop() {
    global.animLoopHandle = window.requestAnimFrame(animloop);
    gameLoop();
}

function gameLoop() {
    if (global.gameStart) {
        graph.fillStyle = global.backgroundColor;
        graph.fillRect(0, 0, global.screen.width, global.screen.height);

        const view = snapshots.get(performance.now()) || { users: [], massFood: [], viruses: [], food: new Map() };
        const users = view.users;
        if (view.player && global.playerType == 'player') {
            player.x = view.player.x;
            player.y = view.player.y;
            player.hue = view.player.hue;
            player.massTotal = view.player.massTotal;
            player.cells = view.player.cells;
        }

        // Everything is drawn on a larger imaginary screen, which is then shrunk to fit the real one.
        const zoom = global.playerType == 'player' && view.player ? view.player.zoom : 1;
        const screen = { width: global.screen.width / zoom, height: global.screen.height / zoom };
        graph.save();
        graph.scale(zoom, zoom);

        render.drawGrid(global, player, screen, graph);
        view.food.forEach(food => {
            let position = getPosition(food, player, screen);
            render.drawFood(position, food, global.foodSides, graph);
        });
        view.massFood.forEach(fireFood => {
            let position = getPosition(fireFood, player, screen);
            render.drawFireFood(position, fireFood, playerConfig, graph);
        });
        view.viruses.forEach(virus => {
            let position = getPosition(virus, player, screen);
            render.drawVirus(position, virus, graph);
        });


        let borders = { // Position of the borders on the screen
            left: screen.width / 2 - player.x,
            right: screen.width / 2 + global.game.width - player.x,
            top: screen.height / 2 - player.y,
            bottom: screen.height / 2 + global.game.height - player.y
        }
        if (global.borderDraw) {
            render.drawBorder(borders, graph);
        }

        var cellsToDraw = [];
        for (var i = 0; i < users.length; i++) {
            let color = 'hsl(' + users[i].hue + ', 100%, 50%)';
            let borderColor = 'hsl(' + users[i].hue + ', 100%, 45%)';
            for (var j = 0; j < users[i].cells.length; j++) {
                cellsToDraw.push({
                    color: color,
                    borderColor: borderColor,
                    mass: users[i].cells[j].mass,
                    name: users[i].name,
                    radius: users[i].cells[j].radius,
                    x: users[i].cells[j].x - player.x + screen.width / 2,
                    y: users[i].cells[j].y - player.y + screen.height / 2
                });
            }
        }
        cellsToDraw.sort(function (obj1, obj2) {
            return obj1.mass - obj2.mass;
        });
        render.drawCells(cellsToDraw, playerConfig, global.toggleMassState, borders, graph);

        graph.restore();

        // The mouse position is in screen pixels, but the server needs map distances.
        const toMap = value => Math.min(100000, Math.max(-100000, value / zoom));
        socket.emit('0', { x: toMap(window.canvas.target.x), y: toMap(window.canvas.target.y) }); // playerSendTarget "Heartbeat".
    }
}

window.addEventListener('resize', resize);

function resize() {
    if (!socket) return;

    player.screenWidth = c.width = global.screen.width = global.playerType == 'player' ? window.innerWidth : global.game.width;
    player.screenHeight = c.height = global.screen.height = global.playerType == 'player' ? window.innerHeight : global.game.height;

    if (global.playerType == 'spectator') {
        player.x = global.game.width / 2;
        player.y = global.game.height / 2;
    }

    socket.emit('windowResized', { screenWidth: global.screen.width, screenHeight: global.screen.height });
}
