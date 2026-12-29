// Shows the player's score (their mass) and remembers the best one in this browser.

const STORAGE_KEY = 'bestScore';

class Score {
    constructor(element, storage) {
        this.element = element;
        this.storage = storage;
        this.best = this.load();
        this.start();
    }

    // Storage can be missing or blocked, for example in private windows. The score still works then.
    load() {
        try {
            return Number(this.storage.getItem(STORAGE_KEY)) || 0;
        } catch (e) {
            return 0;
        }
    }

    save() {
        try {
            this.storage.setItem(STORAGE_KEY, String(this.best));
        } catch (e) {
            // Nothing to do: the best score is kept until the page is closed
        }
    }

    // Call when a new life begins.
    start() {
        this.current = 0;
        this.highest = 0;
        this.show();
    }

    update(mass) {
        const score = Math.round(mass);
        if (score === this.current) return;
        this.current = score;
        this.highest = Math.max(this.highest, score);
        if (this.highest > this.best) {
            this.best = this.highest;
            this.save();
        }
        this.show();
    }

    show() {
        this.element.querySelector('.current').textContent = this.current;
        this.element.querySelector('.best').textContent = this.best;
    }
}

module.exports = Score;
