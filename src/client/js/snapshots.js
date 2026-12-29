// Smooth movement: the server sends positions about 40 times a second, but the screen is drawn more often.
// Instead of jumping to the newest update, the game is drawn a moment in the past, where there is
// an update on both sides, and every position is blended between those two.

const DELAY = 60; // How far in the past to draw, in ms. It has to cover the time between two updates.
const OFFSET_SMOOTHING = 0.05; // Network jitter is averaged out over about this share of the updates
const MAX_OFFSET_ERROR = 250; // Beyond this the clock is wrong, not jittery, so jump to the right time
const MAX_SNAPSHOTS = 60;

const lerp = (a, b, amount) => a + (b - a) * amount;

const blendEntity = (from, to, amount) => {
    const result = Object.assign({}, from, {
        x: lerp(from.x, to.x, amount),
        y: lerp(from.y, to.y, amount)
    });
    if (from.radius !== undefined) result.radius = lerp(from.radius, to.radius, amount);
    if (from.mass !== undefined) result.mass = lerp(from.mass, to.mass, amount);
    return result;
};

// Things that are gone in the next update stay where they are until then.
const blendList = (from, to, amount, blend) => {
    const next = new Map(to.map(entity => [entity.id, entity]));
    return from.map(entity => next.has(entity.id) ? blend(entity, next.get(entity.id), amount) : entity);
};

const blendPlayer = (from, to, amount) => {
    const result = blendEntity(from, to, amount);
    if (from.zoom !== undefined) result.zoom = lerp(from.zoom, to.zoom, amount);
    result.cells = blendList(from.cells, to.cells, amount, blendEntity);
    return result;
};

class Snapshots {
    constructor() {
        this.reset();
    }

    reset() {
        this.list = [];
        this.offset = null; // Local time minus game time
        this.renderTime = -Infinity;
        this.food = new Map();
        this.removedFood = new Map(); // id -> game time at which it disappears
    }

    // `snapshot` is { time, player, users, massFood, viruses }
    add(snapshot, foodChanges, now) {
        const offset = now - snapshot.time;
        if (this.offset === null || Math.abs(offset - this.offset) > MAX_OFFSET_ERROR) {
            this.offset = offset;
            this.renderTime = -Infinity;
        } else {
            this.offset += (offset - this.offset) * OFFSET_SMOOTHING;
        }

        const last = this.list[this.list.length - 1];
        if (last && last.time >= snapshot.time) this.list.pop();
        this.list.push(snapshot);
        if (this.list.length > MAX_SNAPSHOTS) this.list.shift();

        for (let food of foodChanges.added) {
            this.food.set(food.id, food);
            this.removedFood.delete(food.id);
        }
        // Eaten food has to stay until the eater is drawn on top of it.
        for (let id of foodChanges.removed) {
            this.removedFood.set(id, snapshot.time);
        }
    }

    // Returns what to draw at this moment, or null if nothing has arrived yet.
    get(now) {
        if (this.list.length === 0) return null;
        this.renderTime = Math.max(this.renderTime, now - this.offset - DELAY); // Never go backwards
        const time = this.renderTime;

        while (this.list.length > 1 && this.list[1].time <= time) this.list.shift();
        for (let [id, removeTime] of this.removedFood) {
            if (removeTime <= time) {
                this.food.delete(id);
                this.removedFood.delete(id);
            }
        }

        const from = this.list[0], to = this.list[1] || from;
        const amount = to === from ? 0 : Math.min(1, Math.max(0, (time - from.time) / (to.time - from.time)));
        return {
            player: blendPlayer(from.player, to.player, amount),
            users: blendList(from.users, to.users, amount, blendPlayer),
            massFood: blendList(from.massFood, to.massFood, amount, blendEntity),
            viruses: blendList(from.viruses, to.viruses, amount, blendEntity),
            food: this.food
        };
    }
}

module.exports = Snapshots;
