"use strict";

const { randomUUID } = require('crypto');
const { Player } = require('./player');

const THINK_INTERVAL = 200; // ms between decisions
const SIZE_ADVANTAGE = 1.15; // How much heavier a cell has to be to count as dangerous (or as able to eat)
const DANGER_DISTANCE = 300;
const HUNT_DISTANCE = 400;
const VIRUS_DISTANCE = 40;
const WALL_DISTANCE = 250;
const MIN_SIZE_LIMIT = 25;
const SHRINK_RATE = 100; // How fast a bot above its size limit shrinks, in thousandths per second
const TARGET_DISTANCE = 500; // Aim far ahead, because cells slow down close to their target

const NAMES = ['Mango', 'Pickle', 'Waffle', 'Comet', 'Biscuit', 'Turbo', 'Noodle', 'Pebble', 'Ziggy', 'Muffin',
    'Rocket', 'Bubbles', 'Nacho', 'Pixel', 'Tofu', 'Marble', 'Gizmo', 'Peanut', 'Dumpling', 'Orbit'];

// Picks a name that no current player has.
exports.pickName = (players) => {
    const taken = new Set(players.map(player => player.name));
    const free = NAMES.map(name => 'Bot_' + name).filter(name => !taken.has(name));
    return free.length > 0 ? free[Math.floor(Math.random() * free.length)] : 'Bot';
};

// A player that is controlled by the server instead of a browser.
exports.Bot = class extends Player {
    constructor(name, maxMass) {
        super(randomUUID());
        this.name = name;
        this.isBot = true;
        // Squaring makes small limits more common than big ones
        this.sizeLimit = MIN_SIZE_LIMIT + Math.pow(Math.random(), 2) * Math.max(0, maxMass - MIN_SIZE_LIMIT);
        this.nextThought = Date.now() + Math.random() * THINK_INTERVAL; // Spreads the work of several bots
    }

    // Call once a second.
    shrinkToLimit(defaultPlayerMass) {
        if (this.massTotal > this.sizeLimit) this.loseMassIfNeeded(SHRINK_RATE, defaultPlayerMass, 0);
    }

    // Decides where to go: away from danger first, then towards smaller players, then towards food.
    think(map, gameWidth, gameHeight, now = Date.now()) {
        if (now < this.nextThought || this.cells.length === 0) return;
        this.nextThought = now + THINK_INTERVAL;

        const masses = this.cells.map(cell => cell.mass);
        const smallest = Math.min(...masses), largest = Math.max(...masses);
        const radius = Math.max(...this.cells.map(cell => cell.radius));
        const gap = (entity) => Math.hypot(entity.x - this.x, entity.y - this.y) - entity.radius - radius;

        const escape = { x: 0, y: 0 };
        const avoid = (entity, distance) => {
            const length = Math.hypot(this.x - entity.x, this.y - entity.y) || 1;
            const weight = 1 / Math.max(distance, 10);
            escape.x += (this.x - entity.x) / length * weight;
            escape.y += (this.y - entity.y) / length * weight;
        };

        let prey = null, preyDistance = HUNT_DISTANCE;
        for (let player of map.players.data) {
            if (player === this) continue;
            for (let cell of player.cells) {
                const distance = gap(cell);
                if (cell.mass > smallest * SIZE_ADVANTAGE) {
                    if (distance < DANGER_DISTANCE) avoid(cell, distance);
                } else if (largest > cell.mass * SIZE_ADVANTAGE && distance < preyDistance) {
                    prey = cell;
                    preyDistance = distance;
                }
            }
        }

        const viruses = map.viruses.data.filter(virus => virus.mass < largest);
        for (let virus of viruses) {
            const distance = gap(virus);
            if (distance < VIRUS_DISTANCE) avoid(virus, distance);
        }

        if (escape.x !== 0 || escape.y !== 0) {
            this.escapeTowards(escape, gameWidth, gameHeight);
            return;
        }

        const goal = prey || this.nearestFood(map.food.data, viruses, radius);
        if (goal) this.headFor(goal.x - this.x, goal.y - this.y);
    }

    // Being chased into a wall is deadly, so turn along it instead.
    escapeTowards(direction, gameWidth, gameHeight) {
        const length = Math.hypot(direction.x, direction.y);
        let x = direction.x / length, y = direction.y / length;
        const blockedX = (x < 0 && this.x < WALL_DISTANCE) || (x > 0 && this.x > gameWidth - WALL_DISTANCE);
        const blockedY = (y < 0 && this.y < WALL_DISTANCE) || (y > 0 && this.y > gameHeight - WALL_DISTANCE);
        if (blockedX) {
            x = 0;
            if (!blockedY) y = y < 0 ? -1 : 1;
        }
        if (blockedY) {
            y = 0;
            // In a corner: leave along the wall with the most room
            if (blockedX) x = this.x < gameWidth / 2 ? 1 : -1;
            else x = x < 0 ? -1 : 1;
        }
        this.headFor(x, y);
    }

    nearestFood(foods, viruses, radius) {
        let nearest = null, nearestDistance = Infinity;
        for (let food of foods) {
            const distance = Math.hypot(food.x - this.x, food.y - this.y);
            if (distance >= nearestDistance) continue;
            const nearVirus = viruses.some(virus =>
                Math.hypot(food.x - virus.x, food.y - virus.y) < virus.radius + radius + VIRUS_DISTANCE);
            if (nearVirus) continue;
            nearest = food;
            nearestDistance = distance;
        }
        return nearest;
    }

    headFor(x, y) {
        const length = Math.hypot(x, y) || 1;
        this.target = { x: x / length * TARGET_DISTANCE, y: y / length * TARGET_DISTANCE };
    }
};
