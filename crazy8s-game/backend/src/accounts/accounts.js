const crypto = require('crypto');
const { ObjectId } = require('mongodb');
const { cleanName } = require('../realtime/input');
const { isDecent } = require('../realtime/strangers');

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const CODE_MS = 10 * MINUTE;
const TRIES = 5;
const CODES_PER_HOUR = 5; // to one address (including aliases)
const SESSION_MS = 90 * DAY;
const MAX_SESSIONS = 20; // active sessions kept per account
const CLAIM_MS = DAY; // how long a guest has to keep a finished game

// Something the player can put right, in words they can be shown
class Refused extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

const secret = () => crypto.randomBytes(32).toString('base64url');
const hash = (text) => crypto.createHash('sha256').update(text).digest('base64url');
const isText = (value) => typeof value === 'string' && value.length > 0 && value.length <= 200;

const cleanEmail = (value) => {
    const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
    if (email.length > 200) return null;
    if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(email)) return null;
    const [local, domain] = email.split('@');
    if (local.startsWith('.') || local.endsWith('.') || local.includes('..') || domain.includes('..')) return null;
    return email;
};

// Canonical key used only for rate-limiting sign-in codes, so +tags or Gmail
// dot variations cannot bypass the per-address hourly limit.
const emailRateKey = (email) => {
    const [rawLocal, rawDomain] = email.split('@');
    const domain = rawDomain === 'googlemail.com' ? 'gmail.com' : rawDomain;
    let local = rawLocal.split('+')[0] || rawLocal;
    if (domain === 'gmail.com') local = local.replace(/\./g, '');
    return `${local}@${domain}`;
};

const streaks = (wins) => {
    let run = 0;
    let best = 0;
    for (const won of wins) {
        run = won ? run + 1 : 0;
        best = Math.max(best, run);
    }
    return { streak: run, bestStreak: best };
};

/**
 * Accounts have no password. You prove an email address is yours with a code,
 * and get a session: a random token that only your browser knows. Codes and
 * tokens are stored as hashes, so a leaked database lets nobody sign in.
 */
const createAccounts = ({ db, sendCode, now = Date.now, dailyEmails = 90 }) => {
    const accounts = db.collection('accounts');
    const codes = db.collection('codes');
    const sessions = db.collection('sessions');
    const results = db.collection('results');
    const emailQuota = db.collection('emailQuota');
    const at = (ms = 0) => new Date(now() + ms);

    const todayKey = () => new Date(now()).toISOString().slice(0, 10);

    // Persisted in MongoDB so restarts and multiple replicas still respect the
    // provider's daily email allowance.
    const reserveEmail = async () => {
        const _id = todayKey();
        await emailQuota.updateOne(
            { _id },
            { $setOnInsert: { sent: 0, expiresAt: at(2 * DAY) } },
            { upsert: true }
        );
        const reserved = await emailQuota.findOneAndUpdate(
            { _id, sent: { $lt: dailyEmails } },
            { $inc: { sent: 1 } },
            { returnDocument: 'after' }
        );
        if (!reserved) throw new Refused("We can't send any more codes today. Please try again tomorrow.", 503);
        return _id;
    };

    const releaseEmail = async (quotaId) => {
        await emailQuota.updateOne({ _id: quotaId, sent: { $gt: 0 } }, { $inc: { sent: -1 } }).catch(() => {});
    };

    const requestCode = async (address) => {
        const email = cleanEmail(address);
        if (!email) throw new Refused("That doesn't look like an email address");
        const emailKey = emailRateKey(email);

        const recent = await codes.countDocuments({ emailKey, sentAt: { $gt: at(-60 * MINUTE) } });
        if (recent >= CODES_PER_HOUR) throw new Refused('Too many codes were sent to that address. Please try again in an hour.', 429);
        const quotaId = await reserveEmail();

        // The request belongs to this browser. A stranger asking for codes for
        // your address can neither use yours up nor cancel it.
        const request = secret();
        const codeId = hash(request);
        const code = String(crypto.randomInt(1000000)).padStart(6, '0');
        await codes.insertOne({
            _id: codeId, email, emailKey, code: hash(request + code), tries: 0,
            sentAt: at(), validUntil: at(CODE_MS), expiresAt: at(60 * MINUTE)
        });
        try {
            await sendCode(email, code);
        } catch (error) {
            await Promise.all([
                codes.deleteOne({ _id: codeId }).catch(() => {}),
                releaseEmail(quotaId)
            ]);
            error.publicMessage = "We couldn't send the email. Please try again in a few minutes.";
            throw error;
        }
        return { request };
    };

    // Checks a code and uses it up. Counting the try first means that many
    // guesses at once can't get past the limit.
    const useCode = async (request, code) => {
        const _id = hash(request);
        const found = await codes.findOneAndUpdate({ _id, used: { $exists: false }, tries: { $lt: TRIES }, validUntil: { $gt: at() } }, { $inc: { tries: 1 } }, { returnDocument: 'after' });
        if (!found) throw new Refused('That code has run out. Ask for a new one.');
        if (!crypto.timingSafeEqual(Buffer.from(found.code), Buffer.from(hash(request + code)))) {
            throw new Refused(found.tries < TRIES ? "That code isn't right. Check the email and try again." : 'That was the last try. Ask for a new code.');
        }
        const { modifiedCount } = await codes.updateOne({ _id, used: { $exists: false } }, { $set: { used: true } });
        if (!modifiedCount) throw new Refused('That code has run out. Ask for a new one.');
        return found.email;
    };

    const nameFrom = (value) => {
        const name = cleanName(value);
        return name && isDecent(name) ? name : 'Player';
    };

    const signIn = async ({ request, code, name, claim }) => {
        const digits = typeof code === 'string' ? code.replace(/\s/g, '') : '';
        if (!isText(request) || !/^\d{6}$/.test(digits)) throw new Refused('Enter the 6 digits from the email');
        const email = await useCode(request, digits);

        const account = await accounts.findOneAndUpdate(
            { email },
            { $setOnInsert: { email, name: nameFrom(name), createdAt: at() } },
            { upsert: true, returnDocument: 'after' }
        );
        const token = secret();
        await sessions.insertOne({ _id: hash(token), accountId: account._id, createdAt: at(), expiresAt: at(SESSION_MS) });
        const stale = await sessions.find({ accountId: account._id }, { projection: { _id: 1 } }).sort({ createdAt: -1, _id: -1 }).skip(MAX_SESSIONS).toArray();
        if (stale.length) await sessions.deleteMany({ _id: { $in: stale.map(s => s._id) } });
        const kept = await keepResult(account._id, claim);
        return { token, kept, account: await describe(account) };
    };

    // The account a token belongs to, or null. Using it keeps it alive.
    const find = async (token) => {
        if (!isText(token)) return null;
        const session = await sessions.findOne({ _id: hash(token), expiresAt: { $gt: at() } });
        if (!session) return null;
        if (session.expiresAt < at(SESSION_MS - DAY)) await sessions.updateOne({ _id: session._id }, { $set: { expiresAt: at(SESSION_MS) } });
        return accounts.findOne({ _id: session.accountId });
    };

    const describe = async ({ _id, email, name }) => {
        const games = await results.find({ accountId: _id }, { projection: { won: 1 } }).sort({ finishedAt: 1, _id: 1 }).toArray();
        const wins = games.map(game => game.won);
        return { email, name, stats: { played: wins.length, won: wins.filter(Boolean).length, ...streaks(wins) } };
    };

    const signOut = (token) => sessions.deleteOne({ _id: hash(token) });

    const remove = async ({ _id, email }) => {
        // Sessions go last, so that a failure halfway can be tried again
        await results.deleteMany({ accountId: _id });
        await codes.deleteMany({ email });
        await accounts.deleteOne({ _id });
        await sessions.deleteMany({ accountId: _id });
    };

    // --- Results. Stats are worked out from these, so the two can't disagree ---

    // One row for each person. A guest gets a claim, which lets them add the
    // game to an account they make within a day. Everything is decided here, and
    // a seat's id is used once, so `save` can safely be repeated if it fails.
    const prepareResults = (people) => {
        const claims = new Map();
        const rows = people.map(({ playerId, accountId, ...result }) => {
            const row = { _id: playerId, ...result, accountId: accountId ?? null, finishedAt: at() };
            if (accountId) return row;
            const claim = secret();
            claims.set(playerId, claim);
            return { ...row, claim: hash(claim), expiresAt: at(CLAIM_MS) };
        });
        const save = () => results.bulkWrite(rows.map(({ _id, ...row }) => ({ updateOne: { filter: { _id }, update: { $setOnInsert: row }, upsert: true } })));
        return { claims, save };
    };

    const keepResult = async (accountId, claim) => {
        if (!isText(claim)) return false;
        const { modifiedCount } = await results.updateOne(
            { claim: hash(claim), accountId: null, expiresAt: { $gt: at() } },
            { $set: { accountId }, $unset: { claim: '', expiresAt: '' } }
        );
        return modifiedCount === 1;
    };

    const idFrom = (text) => new ObjectId(text);

    return { idFrom, requestCode, signIn, find, describe, signOut, remove, prepareResults };
};

module.exports = { createAccounts, Refused, cleanEmail, emailRateKey };
