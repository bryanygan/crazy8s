const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const logger = require('./utils/logger');
const { alerterFrom } = require('./accounts/mail');
const { cleanChat } = require('./realtime/input');
const { createWatch } = require('./watch');

const isProduction = process.env.NODE_ENV === 'production';
// Off unless switched on (see accounts/)
const accounts = process.env.ACCOUNTS_ENABLED === 'true' ? require('./accounts')() : null;

// "https://*.example.com" allows every subdomain. Staging uses it for previews.
const toOrigin = (text) => {
    if (!text.includes('*')) return text;
    const pattern = text.split('*').map(part => part.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('[a-z0-9-]+');
    return new RegExp(`^${pattern}$`);
};

const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:3000')
    .split(',')
    .map(origin => toOrigin(origin.trim()));

// How many proxies sit in front of us. Never trust them all, or anyone could
// fake their IP address and dodge the rate limits.
const proxyHops = (value) => (value === 'true' ? 1 : Number(value) || 0);

const hops = proxyHops(process.env.TRUST_PROXY);
// The same answer as req.ip, for connections that don't go through Express.
// One home gets a whole block of IPv6 addresses, so only the block counts.
const addressOf = (request) => {
    const forwarded = (request.headers['x-forwarded-for'] ?? '').split(',').map(part => part.trim()).filter(Boolean);
    const address = [...forwarded, request.socket.remoteAddress].slice(-1 - hops)[0] ?? null;
    return address?.includes(':') && !address.includes('.') ? address.split(':').slice(0, 4).join(':') : address;
};

const alert = alerterFrom(process.env);
const watch = createWatch({
    db: accounts?.db,
    sendAlert: alert && ((source, text) => alert(`Crazy 8's: a problem ${source === 'server' ? 'on the server' : 'in a browser'}`, text))
});

const app = express();
app.set('trust proxy', hops);

app.use(helmet());
app.use(compression());
app.use(cors({ origin: allowedOrigins, credentials: true }));
if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('tiny', { stream: logger.stream }));
}

app.get('/health', (req, res) => res.json({ status: 'healthy' }));

// The website reports its own errors here. Anybody can write to it, so it is
// kept short and rare, and treated as text.
const fewProblems = rateLimit({ windowMs: 60 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false });
app.post('/api/problem', fewProblems, express.json({ limit: '4kb' }), (req, res) => {
    const parts = [req.body?.message, req.body?.where].map(cleanChat).filter(Boolean);
    if (parts.length) {
        logger.warn(`Problem in a browser: ${parts.join(' at ')}`);
        watch.problem('browser', parts.join('\n'));
    }
    res.status(204).end();
});

if (accounts) app.use('/api/account', require('./accounts/routes')(accounts));

app.use((req, res) => res.status(404).json({ error: 'Route not found' }));

app.use((err, req, res, next) => {
    logger.error('Unhandled error:', err);
    if (res.headersSent) return next(err);
    const status = err.status || 500;
    res.status(status).json({ error: isProduction && status >= 500 ? 'Internal Server Error' : err.message });
});

module.exports = { app, toOrigin, allowedOrigins, accounts, addressOf, watch };
