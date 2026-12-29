"use strict";

const {isVisibleEntity} = require("../lib/entityUtils");

exports.foodUtils = require('./food');
exports.virusUtils = require('./virus');
exports.massFoodUtils = require('./massFood');
exports.playerUtils = require('./player');
exports.botUtils = require('./bot');

// The game screen is drawn slightly in the past, so send a little more than what fits on it.
const VIEW_MARGIN = 100;

const round = (value) => Math.round(value * 100) / 100;

// The parts of a player that clients need to know
exports.extractPlayer = (player) => ({
    x: round(player.x),
    y: round(player.y),
    cells: player.cells.map(cell => ({
        id: cell.id,
        x: round(cell.x),
        y: round(cell.y),
        mass: round(cell.mass),
        radius: round(cell.radius)
    })),
    massTotal: Math.round(player.massTotal),
    hue: player.hue,
    id: player.id,
    name: player.name
});

exports.extractMassFood = (massFood) => ({
    id: massFood.uid,
    x: round(massFood.x),
    y: round(massFood.y),
    radius: round(massFood.radius),
    hue: massFood.hue
});

exports.extractVirus = (virus) => ({
    id: virus.id,
    x: round(virus.x),
    y: round(virus.y),
    radius: round(virus.radius),
    fill: virus.fill,
    stroke: virus.stroke,
    strokeWidth: virus.strokeWidth
});

// Food never moves, so it is only sent when it appears or disappears.
// `knownFood` is the set of ids the client already has. It is updated to match `visibleFood`.
exports.getFoodChanges = (visibleFood, knownFood) => {
    const added = [], removed = [];
    const visibleIds = new Set();
    for (let food of visibleFood) {
        visibleIds.add(food.id);
        if (!knownFood.has(food.id)) {
            knownFood.add(food.id);
            added.push({ id: food.id, x: food.x, y: food.y, radius: food.radius, hue: food.hue });
        }
    }
    for (let id of knownFood) {
        if (!visibleIds.has(id)) {
            knownFood.delete(id);
            removed.push(id);
        }
    }
    return { added, removed };
};

exports.Map = class {
    constructor(config) {
        this.food = new exports.foodUtils.FoodManager(config.foodMass, config.foodUniformDisposition);
        this.viruses = new exports.virusUtils.VirusManager(config.virus);
        this.massFood = new exports.massFoodUtils.MassFoodManager();
        this.players = new exports.playerUtils.PlayerManager();
    }

    balanceMass(foodMass, gameMass, maxFood, maxVirus) {
        const totalMass = this.food.data.length * foodMass + this.players.getTotalMass();

        const massDiff = gameMass - totalMass;
        const foodFreeCapacity = maxFood - this.food.data.length;
        const foodDiff = Math.min(parseInt(massDiff / foodMass), foodFreeCapacity);
        if (foodDiff > 0) {
            console.debug('[DEBUG] Adding ' + foodDiff + ' food');
            this.food.addNew(foodDiff);
        } else if (foodDiff && foodFreeCapacity !== maxFood) {
            console.debug('[DEBUG] Removing ' + -foodDiff + ' food');
            this.food.removeExcess(-foodDiff);
        }
        //console.debug('[DEBUG] Mass rebalanced!');

        const virusesToAdd = maxVirus - this.viruses.data.length;
        if (virusesToAdd > 0) {
            this.viruses.addNew(virusesToAdd);
        }
    }

    enumerateWhatPlayersSee(callback) {
        for (let currentPlayer of this.players.data) {
            if (currentPlayer.isBot) continue;

            const view = {
                x: currentPlayer.x,
                y: currentPlayer.y,
                screenWidth: currentPlayer.screenWidth / currentPlayer.zoom + VIEW_MARGIN * 2,
                screenHeight: currentPlayer.screenHeight / currentPlayer.zoom + VIEW_MARGIN * 2
            };
            var visibleFood = this.food.data.filter(entity => isVisibleEntity(entity, view, false));
            var visibleViruses = this.viruses.data.filter(entity => isVisibleEntity(entity, view)).map(exports.extractVirus);
            var visibleMass = this.massFood.data.filter(entity => isVisibleEntity(entity, view)).map(exports.extractMassFood);

            var visiblePlayers = [];
            for (let player of this.players.data) {
                for (let cell of player.cells) {
                    if (isVisibleEntity(cell, view)) {
                        visiblePlayers.push(exports.extractPlayer(player));
                        break;
                    }
                }
            }

            const playerData = Object.assign(exports.extractPlayer(currentPlayer), { zoom: Math.round(currentPlayer.zoom * 10000) / 10000 });
            callback(playerData, visiblePlayers, exports.getFoodChanges(visibleFood, currentPlayer.knownFood), visibleMass, visibleViruses);
        }
    }
}
