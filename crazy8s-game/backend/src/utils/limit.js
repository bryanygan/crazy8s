const rateLimit = require('express-rate-limit');

// One home gets a whole block of IPv6 addresses, so only the block counts
const networkOf = (address) => {
    if (!address) return null;
    if (!address.includes(':') || address.includes('.')) return address;
    const [start, end] = address.split('::').map(part => part.split(':').filter(Boolean));
    const zeros = end ? Array(Math.max(0, 8 - start.length - end.length)).fill('0') : [];
    return [...start, ...zeros, ...(end ?? [])].slice(0, 4).join(':');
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
