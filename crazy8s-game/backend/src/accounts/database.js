const os = require('os');
const { MongoClient } = require('mongodb');
const logger = require('../utils/logger');

const RETRY_MS = 10 * 1000;

const INDEXES = {
    accounts: [[{ email: 1 }, { unique: true }]],
    codes: [[{ expiresAt: 1 }, { expireAfterSeconds: 0 }], [{ email: 1, sentAt: 1 }], [{ emailKey: 1, sentAt: 1 }]],
    sessions: [[{ expiresAt: 1 }, { expireAfterSeconds: 0 }], [{ accountId: 1 }]],
    results: [[{ expiresAt: 1 }, { expireAfterSeconds: 0 }], [{ accountId: 1, finishedAt: 1 }]],
    emailQuota: [[{ expiresAt: 1 }, { expireAfterSeconds: 0 }]],
    handover: [[{ expiresAt: 1 }, { expireAfterSeconds: 0 }]]
};

// Games never wait for this. If the database is away, only accounts stop
// working, and they say so.
const connectDatabase = (uri, { retryMs = RETRY_MS } = {}) => {
    const client = new MongoClient(uri, {
        serverSelectionTimeoutMS: 4000,
        connectTimeoutMS: 4000,
        socketTimeoutMS: 8000,
        maxPoolSize: 20,
        runtimeAdapters: { os } // the driver would import() it, which Jest can't do
    });
    const db = client.db();
    let closed = false;
    let retry = null;

    const prepare = async () => {
        try {
            for (const [name, indexes] of Object.entries(INDEXES)) {
                for (const [keys, options] of indexes) await db.collection(name).createIndex(keys, options);
            }
            logger.info('Connected to the accounts database');
            return true;
        } catch (error) {
            if (closed) return false;
            // The message can hold server addresses, but never the password
            logger.error(`The accounts database is not available (${error.name}). Trying again soon.`);
            retry = setTimeout(prepare, retryMs);
            retry.unref();
            return false;
        }
    };

    return {
        db,
        ready: prepare(),
        close: () => {
            closed = true;
            clearTimeout(retry);
            return client.close();
        }
    };
};

module.exports = connectDatabase;
