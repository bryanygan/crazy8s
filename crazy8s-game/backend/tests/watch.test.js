const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const connectDatabase = require('../src/accounts/database');
const { createWatch, summary } = require('../src/watch');
const { app, addressOf } = require('../src/app');

const DAY = 24 * 60 * 60 * 1000;

test('counts add up by day, survive a failed save, and end up in the weekly email', async () => {
    const mongo = await MongoMemoryServer.create();
    const database = connectDatabase(mongo.getUri('watch'));
    await database.ready;
    try {
        let clock = Date.parse('2026-12-20T12:00:00Z');
        let broken = true;
        const db = { collection: (name) => (broken ? { updateOne: async () => { throw new Error('away'); } } : database.db.collection(name)) };
        const watch = createWatch({ db, now: () => clock });
        watch.count('started');
        watch.count('started');
        await watch.flush();
        broken = false;
        watch.count('started');
        await watch.flush();
        clock += DAY;
        watch.count('finished');
        await watch.close();
        const text = await summary(database.db, Date.parse('2026-12-22T06:00:00Z'));
        expect(text).toContain('2026-12-15 to 2026-12-21');
        expect(text).toContain('Games started: 3');
        expect(text).toContain('Finished: 1');
        expect(text).toContain('Abandoned: 0');
    } finally {
        await database.close();
        await mongo.stop();
    }
}, 60000);

test('each problem is emailed once a day, and browsers cannot use up the emails', async () => {
    let clock = Date.now();
    const sent = [];
    const watch = createWatch({ now: () => clock, sendAlert: async (source, text) => { sent.push([source, text]); } });
    for (let i = 0; i < 20; i++) watch.problem('browser', `made up ${'x'.repeat(i)}`);
    expect(sent).toHaveLength(2);
    watch.problem('server', 'Game BCDFG failed at 12');
    watch.problem('server', 'Game GFDCB failed at 99');
    expect(sent).toHaveLength(3);
    clock += DAY;
    watch.problem('server', 'Game BCDFG failed at 12');
    expect(sent).toHaveLength(4);
    await watch.close();
});

test('browser reports are short, plain and limited', async () => {
    await request(app).post('/api/problem').send({ message: 'x is undefined', where: 'index.js:1' }).expect(204);
    await request(app).post('/api/problem').send({ message: { $gt: 1 } }).expect(204);
    await request(app).post('/api/problem').send({ message: 'x'.repeat(5000) }).expect(413);
    for (let i = 0; i < 7; i++) await request(app).post('/api/problem').send({}).expect(204);
    await request(app).post('/api/problem').send({}).expect(429);
});

test('a network is known by its real address, not by what it claims', () => {
    const { addressOf: behindProxy } = (() => {
        const before = process.env.TRUST_PROXY;
        process.env.TRUST_PROXY = '1';
        let loaded;
        jest.isolateModules(() => { loaded = require('../src/app'); });
        process.env.TRUST_PROXY = before ?? '';
        return loaded;
    })();
    const from = (forwarded, remoteAddress = '10.0.0.1') => ({ headers: { 'x-forwarded-for': forwarded }, socket: { remoteAddress } });
    expect(behindProxy(from('1.1.1.1, 9.9.9.9'))).toBe('9.9.9.9');
    expect(behindProxy(from('2001:db8:1:2:3:4:5:6'))).toBe('2001:db8:1:2');
    expect(addressOf(from('9.9.9.9'))).toBe('10.0.0.1');
});

test('one home counts once, however its IPv6 address is written', () => {
    const { networkOf } = require('../src/utils/limit');
    expect(networkOf('2001:db8:1:2:3:4:5:6')).toBe('2001:db8:1:2');
    expect(networkOf('2001:db8:1:2::9')).toBe('2001:db8:1:2');
    expect(networkOf('2001:db8::1')).toBe(networkOf('2001:db8::2'));
    expect(networkOf('2001:db8::1')).not.toBe(networkOf('2001:db8:1::1'));
    expect(networkOf('::ffff:9.9.9.9')).toBe('::ffff:9.9.9.9');
    expect(networkOf(undefined)).toBe(null);
});
