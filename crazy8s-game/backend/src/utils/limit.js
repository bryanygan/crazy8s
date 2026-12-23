const rateLimit = require('express-rate-limit');

// One home gets a whole block of IPv6 addresses, so only the block counts
const networkOf = (address) => {
    if (!address || typeof address !== 'string') return null;
    const lower = address.trim().toLowerCase();
    if (!lower) return null;
    if (lower.startsWith('::ffff:') && lower.includes('.')) return lower.slice(7);
    if (!lower.includes(':') || lower.includes('.')) return lower;
    const halves = lower.split('::');
    if (halves.length > 2) return null;
    const [start, end] = halves.map(part => part.split(':').filter(Boolean));
    const zeros = end ? Array(Math.max(0, 8 - start.length - end.length)).fill('0') : [];
    const groups = [...start, ...zeros, ...(end ?? [])].slice(0, 4);
    return groups.map(group => group.replace(/^0+/, '') || '0').join(':');
};

// At most this many requests from one network
const limit = (max, minutes) => rateLimit({
    windowMs: minutes * 60 * 1000,
    max,
    keyGenerator: (req) => networkOf(req.ip) ?? 'unknown',
    message: { error: 'Too many tries. Please wait a while.' },
    standardHeaders: true,
    legacyHeaders: false
});

module.exports = { networkOf, limit };
