// Copies the accounts database to a file, or a file into an empty database.
//
//   MONGODB_URI=... node scripts/backup.js save backups/today.gz
//   MONGODB_URI=... node scripts/backup.js restore backups/today.gz
//
// The file holds email addresses, so keep it private. Codes and sessions are
// left out: after a restore, everybody just signs in again.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { MongoClient, BSON: { EJSON } } = require('mongodb');

const COLLECTIONS = ['accounts', 'results'];
const BATCH = 1000;

const save = async (db, file) => {
    const counts = {};
    const lines = [];
    for (const name of COLLECTIONS) {
        const documents = await db.collection(name).find().toArray();
        counts[name] = documents.length;
        documents.forEach(document => lines.push(EJSON.stringify([name, document], { relaxed: false })));
    }
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    fs.writeFileSync(file, zlib.gzipSync(lines.join('\n')), { mode: 0o600, flag: 'wx' }); // never over an older backup
    return counts;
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
    const run = { save, restore }[action];
    if (!run || !file || !process.env.MONGODB_URI) throw new Error('Usage: MONGODB_URI=... node scripts/backup.js save|restore <file>');
    const client = new MongoClient(process.env.MONGODB_URI);
    try {
        console.log(`${action} "${client.db().databaseName}":`, await run(client.db(), file));
    } finally {
        await client.close();
    }
};

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });

module.exports = { save, restore };
