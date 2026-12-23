const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const logger = require('./utils/logger');
const { alerterFrom } = require('./accounts/mail');
const { cleanChat } = require('./realtime/input');
const { limit, networkOf } = require('./utils/limit');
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
const proxyHops = (value) => (value === 'true' ? 1 : Math.max(0, Math.floor(Number(value) || 0)));

const isAllowedOrigin = (origin) => allowedOrigins.some(allowed => (
    allowed instanceof RegExp ? allowed.test(origin) : allowed === origin
));

const hops = proxyHops(process.env.TRUST_PROXY);
// The same answer as req.ip, for connections that don't go through Express.
const addressOf = (request) => {
    const forwarded = (request.headers['x-forwarded-for'] ?? '').split(',').map(part => part.trim()).filter(Boolean);
    return networkOf([...forwarded, request.socket.remoteAddress].slice(-1 - hops)[0]);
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
// kept short and rare, restricted to our site's bundle format, and treated as text.
const PROBLEM_WHERE = /^[\w.-]+\.js:\d+:\d+$/;
app.post('/api/problem', limit(10, 60), express.json({ limit: '4kb' }), (req, res) => {
    const origin = req.get('Origin');
    if (origin && !isAllowedOrigin(origin)) return res.status(204).end();
    if (isProduction && !origin) return res.status(204).end();
    const message = cleanChat(req.body?.message);
    const where = cleanChat(req.body?.where);
    if (!message || !PROBLEM_WHERE.test(where)) return res.status(204).end();
    logger.warn(`Problem in a browser: ${message} at ${where}`);
    watch.problem('browser', `${message}\n${where}`);
    res.status(204).end();
});

if (accounts) app.use('/api/account', require('./accounts/routes')(accounts, { verifyHuman: accounts.verifyHuman }));

app.use((req, res) => res.status(404).json({ error: 'Route not found' }));

app.use((err, req, res, next) => {
    const status = err.status || 500;
    // Anybody can send a broken request. An error in the log emails us.
    if (status >= 500) logger.error('Unhandled error:', err);
    if (res.headersSent) return next(err);
    res.status(status).json({ error: isProduction && status >= 500 ? 'Internal Server Error' : err.message });
});

module.exports = { app, toOrigin, allowedOrigins, accounts, addressOf, watch };
