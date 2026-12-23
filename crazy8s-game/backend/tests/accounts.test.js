// Runs against a real, throwaway MongoDB
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const express = require('express');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const connectDatabase = require('../src/accounts/database');
const { createAccounts } = require('../src/accounts/accounts');
const accountRoutes = require('../src/accounts/routes');
const { mailerFrom } = require('../src/accounts/mail');
const { save, restore, weekly, latest, parseKey } = require('../scripts/backup');
const { storageFrom } = require('../scripts/storage');
const { verifierFrom } = require('../src/accounts/turnstile');

let mongo, database, clock, sent, api;
const HOUR = 60 * 60 * 1000;

const start = (options = {}) => {
    const { verifyHuman = null, ...accountOptions } = options;
    const accounts = createAccounts({ db: database.db, now: () => clock, sendCode: async (to, code) => { sent.push({ to, code }); }, ...accountOptions });
    const app = express();
    app.set('trust proxy', 1);
    app.use('/api/account', accountRoutes(accounts, { verifyHuman }));
    return { accounts, app };
};

beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    database = connectDatabase(mongo.getUri('test'));
    await database.ready;
}, 60000);

afterAll(async () => {
    await database.close();
    await mongo.stop();
});

beforeEach(async () => {
    clock = Date.now();
    sent = [];
    for (const name of ['accounts', 'codes', 'sessions', 'results', 'emailQuota']) await database.db.collection(name).deleteMany({});
    api = start();
});

const post = (url, body) => request(api.app).post(`/api/account${url}`).send(body);
const askFor = async (email) => (await post('/code', { email }).expect(200)).body.request;
const signIn = async (email, extra = {}) => {
    const id = await askFor(email);
    return (await post('/session', { request: id, code: sent.at(-1).code, ...extra }).expect(200)).body;
};
const me = (token) => request(api.app).get('/api/account').set('Authorization', `Bearer ${token}`);
const saveResults = async (people) => {
    const { claims, save } = api.accounts.prepareResults(people);
    await save();
    return claims;
};
const wrong = (code) => (code === '000000' ? '111111' : '000000');

describe('signing in', () => {
    test('the emailed code makes an account, and later leads back to the same one', async () => {
        const first = await signIn(' Ann@Example.com ', { name: 'Ann' });
        expect(sent).toEqual([{ to: 'ann@example.com', code: expect.stringMatching(/^\d{6}$/) }]);
        expect(first.account).toEqual({ email: 'ann@example.com', name: 'Ann', stats: { played: 0, won: 0, streak: 0, bestStreak: 0 } });
        const second = await signIn('ann@example.com', { name: 'Other' });
        expect(second.account.name).toBe('Ann');
        expect(second.token).not.toBe(first.token);
        expect(await database.db.collection('accounts').countDocuments()).toBe(1);
        expect((await me(first.token).expect(200)).body.email).toBe('ann@example.com');
    });

    test('an account survives the server restarting', async () => {
        const { token } = await signIn('ann@example.com', { name: 'Ann' });
        await database.close();
        database = connectDatabase(mongo.getUri('test'));
        await database.ready;
        api = start();
        expect((await me(token).expect(200)).body.name).toBe('Ann');
    });

    test('a code works once', async () => {
        const id = await askFor('ann@example.com');
        const body = { request: id, code: sent[0].code };
        const answers = await Promise.all([post('/session', body), post('/session', body), post('/session', body)]);
        expect(answers.map(a => a.status).sort()).toEqual([200, 400, 400]);
    });

    test('five wrong guesses use a code up, also when made all at once', async () => {
        const id = await askFor('ann@example.com');
        const { code } = sent[0];
        await Promise.all(Array.from({ length: 12 }, () => post('/session', { request: id, code: wrong(code) }).expect(400)));
        const late = await post('/session', { request: id, code }).expect(400);
        expect(late.body.error).toMatch(/Ask for a new one/);
        expect(await database.db.collection('accounts').countDocuments()).toBe(0);
    });

    test('a code runs out after 10 minutes', async () => {
        const id = await askFor('ann@example.com');
        clock += 11 * 60 * 1000;
        await post('/session', { request: id, code: sent[0].code }).expect(400);
    });

    test("somebody else asking for codes can't use or cancel yours", async () => {
        const mine = await askFor('ann@example.com');
        const theirs = await askFor('ann@example.com');
        const [myCode, theirCode] = sent.map(s => s.code);
        if (myCode !== theirCode) await post('/session', { request: theirs, code: myCode }).expect(400);
        await post('/session', { request: mine, code: myCode }).expect(200);
    });

    test.each([undefined, null, 5, {}, { $gt: '' }, [], '', 'ann', 'ann@', 'a b@c.de', 'a@b', 'a@b.c,d@e.fg', 'a@b.co\nBcc: x@y.zz', 'a..b@c.de', '.a@b.de', 'аlice@gmail.com', `${'a'.repeat(200)}@b.co`])('%p is not accepted as an address', async (email) => {
        await post('/code', { email }).expect(400);
        expect(sent).toEqual([]);
    });

    test.each([[{ $ne: null }, '123456'], ['x', { $ne: null }], [undefined, undefined], [['x'], ['123456']], ['nope', '123456']])('odd sign-in data (%p, %p) is refused', async (id, code) => {
        await post('/session', { request: id, code }).expect(400);
    });

    test('a rude name is not kept', async () => {
        expect((await signIn('ann@example.com', { name: 'fuck' })).account.name).toBe('Player');
    });

    test('nothing that lets you in is stored in readable form', async () => {
        const id = await askFor('ann@example.com');
        const { code } = sent[0];
        const { body } = await post('/session', { request: id, code }).expect(200);
        const stored = JSON.stringify([await database.db.collection('codes').find().toArray(), await database.db.collection('sessions').find().toArray()]);
        for (const secret of [id, body.token, `"${code}"`]) expect(stored).not.toContain(secret);
    });
});

describe('limits', () => {
    test('one address gets at most 5 codes an hour, including Gmail aliases', async () => {
        await askFor('alice@gmail.com');
        await askFor('a.lice@gmail.com');
        await askFor('alice+1@gmail.com');
        await askFor('alice+2@googlemail.com');
        await askFor('a.l.i.c.e+work@gmail.com');
        await post('/code', { email: 'alice@gmail.com' }).expect(429);
        clock += HOUR + 1;
        await askFor('alice@gmail.com');
    });

    test('one network gets at most 10 codes an hour', async () => {
        const ask = (i, ip) => post('/code', { email: `p${i}@example.com` }).set('X-Forwarded-For', ip);
        for (let i = 0; i < 10; i++) await ask(i, '1.2.3.4').expect(200);
        await ask(11, '1.2.3.4').expect(429);
        await ask(12, '5.6.7.8').expect(200);
    });

    test('there is a daily limit for everyone together that survives restart', async () => {
        api = start({ dailyEmails: 2 });
        await askFor('a@example.com');
        await askFor('b@example.com');
        api = start({ dailyEmails: 2 });
        await post('/code', { email: 'c@example.com' }).expect(503);
        clock += 24 * HOUR;
        await askFor('c@example.com');
    });
});

describe('sessions', () => {
    test('without a valid token there is nothing to see', async () => {
        await request(api.app).get('/api/account').expect(401);
        await me('nonsense').expect(401);
    });

    test('signing out ends that session only', async () => {
        const [a, b] = [await signIn('ann@example.com'), await signIn('ann@example.com')];
        await request(api.app).delete('/api/account/session').set('Authorization', `Bearer ${a.token}`).expect(200);
        await me(a.token).expect(401);
        await me(b.token).expect(200);
    });

    test('a session lasts while it is used, and ends when it is not', async () => {
        const { token } = await signIn('ann@example.com');
        for (let i = 0; i < 3; i++) {
            clock += 60 * 24 * HOUR;
            await me(token).expect(200);
        }
        clock += 91 * 24 * HOUR;
        await me(token).expect(401);
    });

    test('deleting an account leaves nothing behind, and touches nobody else', async () => {
        const ann = await signIn('ann@example.com');
        const bo = await signIn('bo@example.com');
        const { _id: annId } = await database.db.collection('accounts').findOne({ email: 'ann@example.com' });
        const { _id: boId } = await database.db.collection('accounts').findOne({ email: 'bo@example.com' });
        await saveResults([{ playerId: 'p1', accountId: annId, won: true }, { playerId: 'p2', accountId: boId, won: false }]);
        await request(api.app).delete('/api/account').set('Authorization', `Bearer ${ann.token}`).expect(200);
        await me(ann.token).expect(401);
        const left = {};
        for (const name of ['accounts', 'codes', 'sessions', 'results']) left[name] = await database.db.collection(name).find().toArray();
        expect(JSON.stringify(left)).not.toMatch(/ann@example\.com/);
        expect(JSON.stringify(left)).not.toContain(String(annId));
        expect((await me(bo.token).expect(200)).body.stats.played).toBe(1);
    });
});

describe('results', () => {
    const played = async (accountId, wins) => {
        for (const [i, won] of wins.entries()) {
            clock += 1000;
            await saveResults([{ playerId: `${accountId}-${i}`, accountId, won }]);
        }
    };

    test('stats and streaks come from the games played', async () => {
        const { token } = await signIn('ann@example.com');
        const { _id } = await database.db.collection('accounts').findOne({});
        await played(_id, [true, true, true, false, true, true]);
        expect((await me(token)).body.stats).toEqual({ played: 6, won: 5, streak: 2, bestStreak: 3 });
    });

    test('saving a game again changes nothing, not even the streak or a claim already used', async () => {
        const first = api.accounts.prepareResults([{ playerId: 'p1', won: true }]);
        await first.save();
        const { token } = await signIn('ann@example.com', { claim: first.claims.get('p1') });
        const { _id } = await database.db.collection('accounts').findOne({});
        clock += 1000;
        await saveResults([{ playerId: 'p2', accountId: _id, won: false }]);
        const before = (await me(token)).body.stats;
        expect(before).toEqual({ played: 2, won: 1, streak: 0, bestStreak: 1 });
        clock += 1000;
        await first.save();
        expect((await me(token)).body.stats).toEqual(before);
    });

    test('a guest can keep the game they just finished, once, for a day', async () => {
        const claims = await saveResults([{ playerId: 'p1', won: true }, { playerId: 'p2', won: false }]);
        const ann = await signIn('ann@example.com', { claim: claims.get('p1') });
        expect(ann).toMatchObject({ kept: true, account: { stats: { played: 1, won: 1 } } });
        expect(await signIn('bo@example.com', { claim: claims.get('p1') })).toMatchObject({ kept: false, account: { stats: { played: 0 } } });
        clock += 25 * HOUR;
        expect((await signIn('cy@example.com', { claim: claims.get('p2') })).kept).toBe(false);
        expect(await database.db.collection('results').findOne({ _id: 'p1' })).not.toHaveProperty('expiresAt');
    });
});

describe('when something is down', () => {
    test('a failed email says so, makes no account, and releases quotas', async () => {
        let shouldFail = true;
        api = start({
            dailyEmails: 1,
            sendCode: async (to, code) => {
                if (shouldFail) throw new Error('no');
                sent.push({ to, code });
            }
        });
        const res = await post('/code', { email: 'ann@example.com' }).expect(503);
        expect(res.body.error).toMatch(/couldn't send the email/);
        expect(await database.db.collection('accounts').countDocuments()).toBe(0);
        expect(await database.db.collection('codes').countDocuments()).toBe(0);
        shouldFail = false;
        await post('/code', { email: 'ann@example.com' }).expect(200);
    });

    test('concurrent sessions per account are capped', async () => {
        const tokens = [];
        for (let i = 0; i < 22; i++) {
            clock += HOUR + 1;
            const { request: id } = await api.accounts.requestCode('ann@example.com');
            const { token } = await api.accounts.signIn({ request: id, code: sent.at(-1).code });
            tokens.push(token);
        }
        expect(await database.db.collection('sessions').countDocuments()).toBe(20);
        await me(tokens[0]).expect(401);
        await me(tokens.at(-1)).expect(200);
    });

    test('without the database, sign-in fails clearly instead of pretending', async () => {
        const away = connectDatabase('mongodb://127.0.0.1:1/none?serverSelectionTimeoutMS=200', { retryMs: 60000 });
        expect(await away.ready).toBe(false);
        api = start({ db: away.db });
        for (const attempt of [post('/code', { email: 'ann@example.com' }), post('/session', { request: 'x', code: '123456' }), me('x')]) {
            const res = await attempt.expect(503);
            expect(res.body.error).toMatch(/nothing was saved/);
        }
        expect(sent).toEqual([]);
        await away.close();
    }, 20000);

    test('accounts refuse to start without a way to send codes, and refuse log-only email in production', () => {
        expect(() => mailerFrom({})).toThrow(/RESEND_API_KEY/);
        expect(mailerFrom({ EMAIL_TO_LOG: 'true' })).toBeInstanceOf(Function);
        expect(() => mailerFrom({ NODE_ENV: 'production', EMAIL_TO_LOG: 'true' })).toThrow(/refused in production/);
        expect(mailerFrom({ NODE_ENV: 'production', EMAIL_TO_LOG: 'true', ALLOW_EMAIL_TO_LOG: 'true' })).toBeInstanceOf(Function);
    });
});

test('a backup can be restored into an empty database, and nowhere else', async () => {
    const { token } = await signIn('ann@example.com', { name: 'Ann' });
    const { _id } = await database.db.collection('accounts').findOne({});
    await saveResults([{ playerId: 'p1', accountId: _id, won: true }]);
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'crazy8s-')), 'backup.gz');
    expect(await save(database.db, file)).toEqual({ accounts: 1, results: 1 });
    await expect(save(database.db, file)).rejects.toThrow(/EEXIST/);
    await expect(restore(database.db, file)).rejects.toThrow(/empty database/);

    const fresh = connectDatabase(mongo.getUri('restored'));
    await fresh.ready;
    expect(await restore(fresh.db, file)).toEqual({ accounts: 1, results: 1 });
    api = start({ db: fresh.db });
    await me(token).expect(401); // signed out by the restore
    expect((await signIn('ann@example.com')).account).toMatchObject({ name: 'Ann', stats: { played: 1, won: 1 } });
    await fresh.close();
    fs.rmSync(path.dirname(file), { recursive: true });
});

test('weekly backups go to private storage, and only the newest eight stay', async () => {
    const files = new Map();
    let broken = false;
    const bucket = http.createServer((req, res) => {
        const { pathname, searchParams } = new URL(req.url, 'http://localhost');
        const name = pathname.replace('/box/', '');
        if (!/^AWS4-HMAC-SHA256 Credential=key/.test(req.headers.authorization)) return res.writeHead(403).end();
        if (searchParams.has('list-type')) return res.end([...files.keys()].filter(key => key.startsWith(searchParams.get('prefix'))).map(key => `<Key>${key}</Key>`).join(''));
        if (req.method === 'GET') return res.end(files.get(name));
        if (req.method === 'DELETE') return res.writeHead(files.delete(name) ? 204 : 404).end();
        const parts = [];
        req.on('data', part => parts.push(part)).on('end', () => { files.set(name, broken ? Buffer.from('half') : Buffer.concat(parts)); res.end(); });
    });
    await new Promise(resolve => bucket.listen(0, resolve));
    const storage = storageFrom({ BACKUP_ENDPOINT: `http://localhost:${bucket.address().port}`, BACKUP_BUCKET: 'box', BACKUP_KEY_ID: 'key', BACKUP_SECRET: 'secret', BACKUP_PATH_STYLE: 'true' });

    await signIn('ann@example.com');
    files.set('accounts/other/1.gz', Buffer.from('not ours'));
    for (let week = 0; week < 10; week++) await weekly(database.db, storage, new Date(clock + week * 7 * 24 * HOUR));
    const ours = () => [...files.keys()].filter(name => name.startsWith('accounts/test/'));
    expect(ours()).toHaveLength(8);
    expect(files.has('accounts/other/1.gz')).toBe(true);

    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'crazy8s-')), 'latest.gz');
    expect((await latest(database.db, file, storage)).name).toBe(ours().at(-1));
    const fresh = connectDatabase(mongo.getUri('from_storage'));
    await fresh.ready;
    expect(await restore(fresh.db, file)).toEqual({ accounts: 1, results: 0 });
    await fresh.close();
    fs.rmSync(path.dirname(file), { recursive: true });

    broken = true;
    await expect(weekly(database.db, storage, new Date(clock + 90 * 24 * HOUR))).rejects.toThrow(/intact/);
    expect(ours()).toHaveLength(9); // nothing old was deleted
    await new Promise(resolve => bucket.close(resolve));
});

test('encrypted backups round-trip with AES-256-GCM and reject wrong key or tampering', async () => {
    const key = Buffer.alloc(32, 7);
    const wrongKey = Buffer.alloc(32, 9);
    await signIn('ann@example.com', { name: 'Ann' });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crazy8s-enc-'));
    const file = path.join(dir, 'backup.gz.enc');
    expect(await save(database.db, file, { encryptionKey: key })).toEqual({ accounts: 1, results: 0 });
    expect(fs.readFileSync(file).toString('utf8')).not.toContain('ann@example.com');
    expect(() => parseKey('short')).toThrow(/32-byte/);

    const fresh = connectDatabase(mongo.getUri('restored_enc'));
    await fresh.ready;
    await expect(restore(fresh.db, file)).rejects.toThrow(/BACKUP_ENCRYPTION_KEY/);
    await expect(restore(fresh.db, file, { encryptionKey: wrongKey })).rejects.toThrow(/decrypt/);

    const tampered = fs.readFileSync(file);
    tampered[tampered.length - 1] ^= 0xff;
    const badFile = path.join(dir, 'tampered.gz.enc');
    fs.writeFileSync(badFile, tampered);
    await expect(restore(fresh.db, badFile, { encryptionKey: key })).rejects.toThrow(/decrypt/);

    expect(await restore(fresh.db, file, { encryptionKey: key })).toEqual({ accounts: 1, results: 0 });
    expect(await fresh.db.collection('accounts').countDocuments()).toBe(1);
    await fresh.close();
    fs.rmSync(dir, { recursive: true });
});

test('turnstile verification gates sign-in code requests when configured', async () => {
    expect(verifierFrom({})).toBeNull();
    const verifyHuman = jest.fn(async (token) => token === 'good-token');
    api = start({ verifyHuman });
    await post('/code', { email: 'ann@example.com' }).expect(400);
    await post('/code', { email: 'ann@example.com', turnstileToken: 'bad-token' }).expect(400);
    expect(sent).toEqual([]);
    await post('/code', { email: 'ann@example.com', turnstileToken: 'good-token' }).expect(200);
    expect(sent).toHaveLength(1);
});
