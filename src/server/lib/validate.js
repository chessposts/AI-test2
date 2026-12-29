'use strict';

const util = require('./util');

// Everything a client sends goes through here first: a bad message must never be able to crash the server.

const MAX_NAME_LENGTH = 25;
const MAX_CHAT_LENGTH = 35;
const MAX_TARGET = 100000;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const isObject = (value) => typeof value === 'object' && value !== null;

// Returns the name if it is acceptable, otherwise null.
exports.playerName = (data) => {
    if (!isObject(data) || typeof data.name !== 'string') return null;
    if (data.name.length > MAX_NAME_LENGTH || !util.validNick(data.name)) return null;
    return data.name;
};

// Returns a usable screen size, capped so that nobody can ask to see the whole map.
exports.screenSize = (data, maxWidth, maxHeight) => {
    const size = (value, max) => Number.isFinite(value) ? clamp(value, 0, max) : max;
    const source = isObject(data) ? data : {};
    return {
        screenWidth: size(source.screenWidth, maxWidth),
        screenHeight: size(source.screenHeight, maxHeight)
    };
};

// Returns the point the player is heading for, or null if it is not a valid point.
exports.target = (data) => {
    if (!isObject(data) || !Number.isFinite(data.x) || !Number.isFinite(data.y)) return null;
    return {
        x: clamp(data.x, -MAX_TARGET, MAX_TARGET),
        y: clamp(data.y, -MAX_TARGET, MAX_TARGET)
    };
};

// Returns the cleaned chat message, or null if there is nothing to send.
exports.chatMessage = (data) => {
    if (!isObject(data) || typeof data.message !== 'string') return null;
    const message = data.message.substring(0, MAX_CHAT_LENGTH).replace(/(<([^>]+)>)/ig, '');
    return message.trim() === '' ? null : message;
};

// Returns the words that follow a chat command. Anything that is not text is dropped.
exports.commandArgs = (data) => Array.isArray(data) ? data.filter(arg => typeof arg === 'string') : [];
