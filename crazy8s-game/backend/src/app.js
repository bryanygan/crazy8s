const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const logger = require('./utils/logger');

const isProduction = process.env.NODE_ENV === 'production';
const accountsEnabled = process.env.ACCOUNTS_ENABLED === 'true';

const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:3000')
    .split(',')
    .map(origin => origin.trim());

// How many proxies sit in front of us. Never trust them all, or anyone could
// fake their IP address and dodge the rate limits.
const proxyHops = (value) => (value === 'true' ? 1 : Number(value) || 0);

const app = express();
app.set('trust proxy', proxyHops(process.env.TRUST_PROXY));

app.use(helmet());
app.use(compression());
app.use(cors({ origin: allowedOrigins, credentials: true }));
if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('tiny', { stream: logger.stream }));
}

app.get('/health', (req, res) => res.json({ status: 'healthy' }));

if (accountsEnabled) {
    app.use('/api/', rateLimit({
        windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
        max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100,
        message: { error: 'Too many requests, please try again later.' },
        standardHeaders: true,
        legacyHeaders: false
    }));
    app.use(express.json({ limit: '100kb' }));
    require('./accounts').mount(app);
}

app.use((req, res) => res.status(404).json({ error: 'Route not found' }));

app.use((err, req, res, next) => {
    logger.error('Unhandled error:', err);
    if (res.headersSent) return next(err);
    const status = err.status || 500;
    res.status(status).json({ error: isProduction && status >= 500 ? 'Internal Server Error' : err.message });
});

module.exports = { app, allowedOrigins, accountsEnabled };
