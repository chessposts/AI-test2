'use strict';

// Blocks an address for a while after too many wrong passwords.
module.exports = class LoginLimiter {
    constructor(maxFailures, blockTime) {
        this.maxFailures = maxFailures;
        this.blockTime = blockTime;
        this.failures = new Map();
    }

    isBlocked(address, now = Date.now()) {
        const entry = this.failures.get(address);
        return entry !== undefined && entry.expires > now && entry.count >= this.maxFailures;
    }

    addFailure(address, now = Date.now()) {
        for (const [key, entry] of this.failures) {
            if (entry.expires <= now) this.failures.delete(key);
        }
        const entry = this.failures.get(address);
        this.failures.set(address, { count: (entry ? entry.count : 0) + 1, expires: now + this.blockTime });
    }

    clear(address) {
        this.failures.delete(address);
    }
};
