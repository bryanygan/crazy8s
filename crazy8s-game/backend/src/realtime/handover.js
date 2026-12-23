// Carries games across a restart. The old server leaves them in the database
// as it stops, and the new one picks them up. Players reconnect by themselves
// and find their seat where they left it.
const logger = require('../utils/logger');

const TOGETHER = 100; // games in one record. Small databases only allow so many requests a second
const KEEP_MS = 15 * 60 * 1000; // nobody comes back to a game older than this

const createHandover = (db, { lookForMs = 5 * 60 * 1000, everyMs = 1000, waitMs = 15 * 1000 } = {}) => {
    const games = db.collection('handover');
    let looking = null; // one look at a time
    let timer = null;
    let lookUntil = 0;
    let restore = null;

    const leave = async (rooms) => {
        const expiresAt = new Date(Date.now() + KEEP_MS);
        const records = [];
        for (let i = 0; i < rooms.length; i += TOGETHER) records.push({ rooms: rooms.slice(i, i + TOGETHER), expiresAt });
        await games.insertMany([...records, { isLast: true, expiresAt }]);
        logger.info(`Left ${rooms.length} games for the next server`);
    };

    const lookNow = async () => {
        const waiting = await games.find({ expiresAt: { $gt: new Date() } }, { projection: { isLast: 1 } }).toArray();
        let found = 0;
        for (const { _id } of waiting) {
            // Taking it out first means that no game is ever picked up twice
            const taken = await games.findOneAndDelete({ _id });
            for (const data of taken?.rooms ?? []) {
                try {
                    restore(data.buffer);
                    found++;
                } catch (error) {
                    logger.error('A game could not be picked up:', error);
                }
            }
        }
        // The old server is done, so nobody needs to wait any longer
        if (waiting.some(({ isLast }) => isLast)) lookUntil = 0;
        if (found) logger.info(`Picked up ${found} games from the last server`);
    };

    const look = () => {
        looking ??= lookNow()
            .catch(error => logger.warn(`Could not look for games to pick up: ${error.name}`))
            .finally(() => { looking = null; });
        return looking;
    };

    // The old server only stops once this one is running, so its games arrive a
    // little after we start
    const start = (onGame) => {
        restore = onGame;
        lookUntil = Date.now() + lookForMs;
        const again = async () => {
            await look();
            if (timer === null || Date.now() > lookUntil) return;
            timer = setTimeout(again, everyMs);
            timer.unref();
        };
        timer = setTimeout(again, 0);
    };

    const stop = async () => {
        clearTimeout(timer);
        timer = null;
        lookUntil = 0;
        await looking;
    };

    // For somebody who is back before their game is
    const waitFor = async (isHere) => {
        const until = Math.min(lookUntil, Date.now() + waitMs);
        while (!isHere() && Date.now() < until) {
            await look();
            if (!isHere()) await new Promise(resolve => setTimeout(resolve, 250));
        }
    };

    return { leave, start, stop, waitFor };
};

module.exports = createHandover;
