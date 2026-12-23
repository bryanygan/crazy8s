// Tells us how the game is doing: counts for each day, and an email when
// something breaks. Nothing here says who anybody is.
const logger = require('./utils/logger');

const FLUSH_MS = 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
// Emails a day. Anybody can report a browser problem, so those can't use up the
// ones for the server.
const ALERTS = { server: 5, browser: 2 };

const createWatch = ({ db = null, sendAlert = null, now = Date.now } = {}) => {
    let waiting = {};
    let today = null;
    let sent = { server: 0, browser: 0 };
    let seen = new Set();
    const dayName = () => new Date(now()).toISOString().slice(0, 10);

    const count = (name) => {
        const day = dayName();
        waiting[day] ??= {};
        waiting[day][name] = (waiting[day][name] ?? 0) + 1;
    };

    const flush = async () => {
        if (!db) return;
        const batch = waiting;
        waiting = {};
        for (const [day, counts] of Object.entries(batch)) {
            try {
                await db.collection('counts').updateOne({ _id: day }, { $inc: counts }, { upsert: true });
            } catch {
                // Kept for the next try
                waiting[day] ??= {};
                for (const [name, n] of Object.entries(counts)) waiting[day][name] = (waiting[day][name] ?? 0) + n;
            }
        }
    };

    // One email a day for each different problem
    const problem = (source, text) => {
        count(`${source}Problems`);
        if (dayName() !== today) {
            today = dayName();
            sent = { server: 0, browser: 0 };
            seen = new Set();
        }
        const kind = source + String(text).split('\n')[0].replace(/\b[A-Z0-9]{5}\b|\d+/g, '#');
        if (!sendAlert || seen.has(kind) || sent[source] >= ALERTS[source]) return;
        seen.add(kind);
        sent[source]++;
        // Only a warning, or a failing alert would raise an alert
        Promise.resolve(sendAlert(source, String(text).slice(0, 4000))).catch(error => logger.warn(`An alert was not sent: ${error.message}`));
    };

    const onLog = (info) => {
        if (info.level === 'error') problem('server', info.stack || info.message);
    };
    logger.on('data', onLog);

    const timer = setInterval(flush, FLUSH_MS);
    timer.unref();

    return {
        count,
        flush,
        problem,
        close: () => {
            clearInterval(timer);
            logger.off('data', onLog);
            return flush();
        }
    };
};

// The last seven whole days, for the weekly email
const summary = async (db, now = Date.now()) => {
    const day = (ago) => new Date(now - ago * DAY).toISOString().slice(0, 10);
    const days = await db.collection('counts').find({ _id: { $gte: day(7), $lt: day(0) } }).toArray();
    const total = (name) => days.reduce((sum, counts) => sum + (counts[name] ?? 0), 0);
    return [
        `Crazy 8's, ${day(7)} to ${day(1)}`,
        '',
        `Games started: ${total('started')}`,
        `Finished: ${total('finished')}`,
        `Abandoned: ${total('abandoned')}`,
        `Practice games with bots: ${total('practice')}`,
        `Times the server was full: ${total('full')}`,
        `Problems on the server: ${total('serverProblems')}`,
        `Problems in browsers: ${total('browserProblems')}`
    ].join('\n');
};

module.exports = { createWatch, summary };
