const express = require('express');
const rateLimit = require('express-rate-limit');
const logger = require('../utils/logger');
const { Refused } = require('./accounts');

const limit = (max, minutes) => rateLimit({
    windowMs: minutes * 60 * 1000,
    max,
    message: { error: 'Too many tries. Please wait a while.' },
    standardHeaders: true,
    legacyHeaders: false
});

const tokenIn = (req) => /^Bearer (\S+)$/.exec(req.get('Authorization') ?? '')?.[1];

const accountRoutes = (accounts) => {
    const router = express.Router();
    router.use(express.json({ limit: '4kb' }));
    router.use((req, res, next) => {
        res.set('Cache-Control', 'no-store');
        next();
    });

    // Says plainly when something was not saved, and never pretends otherwise
    const answer = (handler) => async (req, res) => {
        try {
            res.json(await handler(req, res) ?? {});
        } catch (error) {
            if (error instanceof Refused) return res.status(error.status).json({ error: error.message });
            logger.error(`Accounts: ${req.method} ${req.path} failed: ${error.publicMessage ? error.message : error.codeName ?? error.name}`); // database messages can hold addresses
            res.status(503).json({ error: error.publicMessage ?? "Accounts aren't working right now, and nothing was saved. Please try again soon." });
        }
    };
    const signedIn = (handler) => answer(async (req) => {
        const token = tokenIn(req);
        const account = await accounts.find(token);
        if (!account) throw new Refused('Please sign in again', 401);
        return handler(account, token);
    });

    router.post('/code', limit(10, 60), answer(req => accounts.requestCode(req.body?.email)));
    router.post('/session', limit(30, 60), answer(req => accounts.signIn(req.body ?? {})));
    router.get('/', limit(120, 15), signedIn(account => accounts.describe(account)));
    router.delete('/session', signedIn(async (account, token) => { await accounts.signOut(token); }));
    router.delete('/', signedIn(async (account) => { await accounts.remove(account); }));
    return router;
};

module.exports = accountRoutes;
