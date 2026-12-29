"use strict";

const util = require('../lib/util');
const gameLogic = require('../game-logic');
const { v4: uuidv4 } = require('uuid');
const {getPosition} = require("../lib/entityUtils");

const LAUNCH_SPEED = 28;
const SPEED_DECREMENT = 0.5;

class Virus {
    constructor(position, radius, mass, config) {
        this.id = uuidv4();
        this.x = position.x;
        this.y = position.y;
        this.radius = radius;
        this.mass = mass;
        this.fill = config.fill;
        this.stroke = config.stroke;
        this.strokeWidth = config.strokeWidth;
        this.fedMass = 0;
        this.speed = 0;
        this.direction = null;
    }

    isFlying() {
        return this.speed > 0;
    }

    launch(direction) {
        this.direction = direction;
        this.speed = LAUNCH_SPEED;
    }

    move(gameWidth, gameHeight) {
        this.x += this.direction.x * this.speed;
        this.y += this.direction.y * this.speed;
        this.speed = Math.max(0, this.speed - SPEED_DECREMENT);
        gameLogic.adjustForBoundaries(this, this.radius, 0, gameWidth, gameHeight);
    }

    // Grows a little with everything that is thrown in, to show how close it is to splitting.
    setFedMass(fedMass) {
        this.fedMass = fedMass;
        this.radius = util.massToRadius(this.mass + fedMass);
    }
}

exports.VirusManager = class {
    constructor(virusConfig) {
        this.data = [];
        this.virusConfig = virusConfig;
    }

    pushNew(virus) {
        this.data.push(virus);
    }

    addNew(number) {
        while (number--) {
            var mass = util.randomInRange(this.virusConfig.defaultMass.from, this.virusConfig.defaultMass.to);
            var radius = util.massToRadius(mass);
            var position = getPosition(this.virusConfig.uniformDisposition, radius, this.data);
            var newVirus = new Virus(position, radius, mass, this.virusConfig);
            this.pushNew(newVirus);
        }
    }

    move(gameWidth, gameHeight) {
        for (let virus of this.data) {
            if (virus.isFlying()) virus.move(gameWidth, gameHeight);
        }
    }

    // Lets viruses swallow the mass that was thrown into them. A virus that has had enough shoots out
    // a new one, away from the player who threw the last piece. Returns the indexes of the swallowed mass.
    feed(massFoods) {
        const swallowed = [];
        massFoods.forEach((massFood, index) => {
            const virus = this.data.find(virus => Math.hypot(massFood.x - virus.x, massFood.y - virus.y) < virus.radius);
            if (!virus) return;

            swallowed.push(index);
            virus.setFedMass(virus.fedMass + massFood.mass);
            if (virus.fedMass >= this.virusConfig.feedToSplit) {
                virus.setFedMass(0);
                const { x, y } = massFood.direction;
                const newVirus = new Virus({ x: virus.x, y: virus.y }, virus.radius, virus.mass, this.virusConfig);
                newVirus.launch(x === 0 && y === 0 ? { x: 1, y: 0 } : { x, y });
                this.pushNew(newVirus);
            }
        });
        return swallowed;
    }

    delete(virusIndexes) {
        this.data = util.removeIndexes(this.data, virusIndexes);
    }
};
