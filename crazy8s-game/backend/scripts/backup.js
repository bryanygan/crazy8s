// Copies the accounts database to a file, or a file into an empty database.
//
//   MONGODB_URI=... node scripts/backup.js save backups/today.gz
//   MONGODB_URI=... node scripts/backup.js restore backups/today.gz
//   MONGODB_URI=... node scripts/backup.js weekly           to private storage, which Railway runs every week
//   MONGODB_URI=... node scripts/backup.js latest today.gz  gets the newest of those, ready to restore
//
// The file holds email addresses, so keep it private. Codes and sessions are
// left out: after a restore, everybody just signs in again.
const crypto = require('crypto');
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
const MAGIC = Buffer.from('C8ENC1');
const IV_BYTES = 12;
const TAG_BYTES = 16;

const parseKey = (raw) => {
    if (!raw) return null;
    const key = Buffer.from(raw, 'base64');
    if (key.length !== 32) throw new Error('BACKUP_ENCRYPTION_KEY must be a base64-encoded 32-byte key');
    return key;
};

const encrypt = (data, key) => {
    const iv = crypto.randomBytes(IV_BYTES);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
    return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), ciphertext]);
};

const isEncrypted = (data) => data.length >= MAGIC.length && data.subarray(0, MAGIC.length).equals(MAGIC);

const decrypt = (data, key) => {
    if (!key) throw new Error('This backup is encrypted. Set BACKUP_ENCRYPTION_KEY to restore it.');
    const minLength = MAGIC.length + IV_BYTES + TAG_BYTES;
    if (data.length < minLength) throw new Error('The encrypted backup is truncated or corrupted.');
    const iv = data.subarray(MAGIC.length, MAGIC.length + IV_BYTES);
    const tag = data.subarray(MAGIC.length + IV_BYTES, minLength);
    const ciphertext = data.subarray(minLength);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    try {
        return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    } catch {
        throw new Error('Could not decrypt backup. Check BACKUP_ENCRYPTION_KEY and file integrity.');
    }
};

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

const save = async (db, file, { encryptionKey } = {}) => {
    const { counts, data } = await collect(db);
    const payload = encryptionKey ? encrypt(data, encryptionKey) : data;
    write(file, payload);
    return counts;
};

const folder = (db) => `accounts/${db.databaseName}/`;

// Old copies only go once the new one is known to be good
const weekly = async (db, storage, now = new Date(), { encryptionKey } = {}) => {
    const { counts, data } = await collect(db);
    const payload = encryptionKey ? encrypt(data, encryptionKey) : data;
    const suffix = encryptionKey ? '.gz.enc' : '.gz';
    const name = `${folder(db)}${now.toISOString().replace(/[:.]/g, '-')}${suffix}`;
    await storage.put(name, payload);
    if (!payload.equals(await storage.get(name))) throw new Error('The backup did not arrive intact');
    const old = (await storage.list(folder(db))).slice(0, -KEEP);
    for (const oldName of old) await storage.remove(oldName);
    return { ...counts, name, encrypted: Boolean(encryptionKey), removed: old.length };
};

const latest = async (db, file, storage) => {
    const name = (await storage.list(folder(db))).at(-1);
    if (!name) throw new Error(`There are no backups of "${db.databaseName}"`);
    write(file, await storage.get(name));
    return { name };
};

const restore = async (db, file, { encryptionKey } = {}) => {
    for (const name of COLLECTIONS) {
        if (await db.collection(name).findOne()) throw new Error(`There is already something in "${name}". Restore into an empty database.`);
    }
    const raw = fs.readFileSync(file);
    const gzipped = isEncrypted(raw) ? decrypt(raw, encryptionKey) : raw;
    const lines = zlib.gunzipSync(gzipped).toString().split('\n').filter(Boolean).map(line => EJSON.parse(line, { relaxed: false }));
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
    const encryptionKey = parseKey(process.env.BACKUP_ENCRYPTION_KEY);
    if ((action === 'weekly' || action === 'save') && !encryptionKey) {
        console.warn('Warning: BACKUP_ENCRYPTION_KEY is not set; writing an unencrypted backup.');
    }
    const run = {
        save: (db) => save(db, file, { encryptionKey }),
        restore: (db) => restore(db, file, { encryptionKey }),
        weekly: (db) => weekly(db, storageFrom(process.env), new Date(), { encryptionKey }),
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

module.exports = { save, restore, weekly, latest, encrypt, decrypt, isEncrypted, parseKey };
