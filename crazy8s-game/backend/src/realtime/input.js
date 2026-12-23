// Everything that arrives over a socket is untrusted. These turn it into
// something safe to use, or reject it.

const { SKILLS } = require('./autoPlayer');

const MAX_NAME = 20;
const MAX_CHAT = 200;

// Removes control, zero-width and text-direction characters
const cleanText = (value, maxLength) => {
    if (typeof value !== 'string') return '';
    const visible = value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim();
    return [...visible].slice(0, maxLength).join('').trim();
};

const cleanName = (value) => cleanText(value, MAX_NAME);
const cleanChat = (value) => cleanText(value, MAX_CHAT);

const clamp = (value, min, max, fallback) => {
    return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
};

const cleanCode = (value) => cleanText(value, 20).toUpperCase();
const cleanGuest = (value) => (typeof value === 'string' && /^[\w-]{8,64}$/.test(value) ? value : null);

const cleanTimerSettings = (value) => {
    const settings = value && typeof value === 'object' ? value : {};
    const timerDuration = clamp(settings.timerDuration, 15, 300, 60);
    return {
        enableTimer: settings.enableTimer !== false,
        timerDuration,
        timerWarningTime: clamp(settings.timerWarningTime, 5, Math.floor(timerDuration / 2), Math.min(15, Math.floor(timerDuration / 2)))
    };
};

// A game against bots only
const cleanSolo = ({ bots, skill }) => ({ bots: clamp(bots, 1, 3, 3), skill: SKILLS.includes(skill) ? skill : 'normal' });

const cleanCards = (value) => {
    if (!Array.isArray(value) || value.length === 0 || value.length > 52) return null;
    const isCard = (c) => c && typeof c === 'object' && typeof c.rank === 'string' && typeof c.suit === 'string';
    return value.every(isCard) ? value.map(({ id, rank, suit }) => ({ id, rank, suit })) : null;
};

// Allows `burst` events at once, refilling at `perSecond`
class RateLimiter {
    constructor(burst, perSecond) {
        Object.assign(this, { burst, perSecond, tokens: burst, last: Date.now() });
    }

    allow() {
        const now = Date.now();
        this.tokens = Math.min(this.burst, this.tokens + ((now - this.last) / 1000) * this.perSecond);
        this.last = now;
        if (this.tokens < 1) return false;
        this.tokens -= 1;
        return true;
    }
}

module.exports = { cleanName, cleanChat, cleanCode, cleanGuest, cleanTimerSettings, cleanSolo, cleanCards, RateLimiter };
