// Copies the accounts database to a file, or a file into an empty database.
//
//   MONGODB_URI=... node scripts/backup.js save backups/today.gz
//   MONGODB_URI=... node scripts/backup.js restore backups/today.gz
//   MONGODB_URI=... node scripts/backup.js weekly           to private storage, which Railway runs every week
//   MONGODB_URI=... node scripts/backup.js latest today.gz  gets the newest of those, ready to restore
//
// The file holds email addresses, so keep it private. Codes and sessions are
// left out: after a restore, everybody just signs in again.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { MongoClient, BSON: { EJSON } } = require('mongodb');
const { storageFrom } = require('./storage');
const { alerterFrom } = require('../src/accounts/mail');
const { summary } = require('../src/watch');

const COLLECTIONS = ['accounts', 'results'];
const BATCH = 1000;
const KEEP = 8; // weeks. The privacy policy promises that deleted accounts are gone from backups within 60 days

const collect = async (db) => {
    const counts = {};
    const lines = [];
    for (const name of COLLECTIONS) {
        const documents = await db.collection(name).find().toArray();
        counts[name] = documents.length;
        documents.forEach(document => lines.push(EJSON.stringify([name, document], { relaxed: false })));
    }
    return { counts, data: zlib.gzipSync(lines.join('\n')) };
};

const write = (file, data) => {
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    fs.writeFileSync(file, data, { mode: 0o600, flag: 'wx' }); // never over an older backup
};

const save = async (db, file) => {
    const { counts, data } = await collect(db);
    write(file, data);
    return counts;
};

const folder = (db) => `accounts/${db.databaseName}/`;

// Old copies only go once the new one is known to be good
const weekly = async (db, storage, now = new Date()) => {
    const { counts, data } = await collect(db);
    const name = `${folder(db)}${now.toISOString().replace(/[:.]/g, '-')}.gz`;
    await storage.put(name, data);
    if (!data.equals(await storage.get(name))) throw new Error('The backup did not arrive intact');
    const old = (await storage.list(folder(db))).slice(0, -KEEP);
    for (const oldName of old) await storage.remove(oldName);
    return { ...counts, name, removed: old.length };
};

const latest = async (db, file, storage) => {
    const name = (await storage.list(folder(db))).at(-1);
    if (!name) throw new Error(`There are no backups of "${db.databaseName}"`);
    write(file, await storage.get(name));
    return { name };
};

const restore = async (db, file) => {
    for (const name of COLLECTIONS) {
        if (await db.collection(name).findOne()) throw new Error(`There is already something in "${name}". Restore into an empty database.`);
    }
    const lines = zlib.gunzipSync(fs.readFileSync(file)).toString().split('\n').filter(Boolean).map(line => EJSON.parse(line, { relaxed: false }));
    const counts = {};
    for (const name of COLLECTIONS) {
        const documents = lines.filter(([collection]) => collection === name).map(([, document]) => document);
        counts[name] = documents.length;
        for (let i = 0; i < documents.length; i += BATCH) await db.collection(name).insertMany(documents.slice(i, i + BATCH));
    }
    return counts;
};

const main = async () => {
    const [action, file] = process.argv.slice(2);
    const run = {
        save,
        restore,
        weekly: (db) => weekly(db, storageFrom(process.env)),
        latest: (db) => latest(db, file, storageFrom(process.env))
    }[action];
    if (!run || (!file && action !== 'weekly') || !process.env.MONGODB_URI) throw new Error('Usage: MONGODB_URI=... node scripts/backup.js save|restore|latest <file>, or weekly');
    const client = new MongoClient(process.env.MONGODB_URI);
    try {
        console.log(`${action} "${client.db().databaseName}":`, await run(client.db(), file));
        const alert = action === 'weekly' && alerterFrom(process.env);
        if (alert) await alert("Crazy 8's: your week", `${await summary(client.db())}\n\nThe weekly backup worked.`);
    } finally {
        await client.close();
    }
};

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });

module.exports = { save, restore, weekly, latest };
