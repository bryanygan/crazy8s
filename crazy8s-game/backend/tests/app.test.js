const request = require('supertest');

const load = (env) => {
    let app;
    const before = { ...process.env };
    Object.assign(process.env, env);
    try {
        jest.isolateModules(() => { ({ app } = require('../src/app')); });
    } finally {
        process.env = before;
    }
    return app;
};

test('there is no accounts API while accounts are off', async () => {
    const app = load({ ACCOUNTS_ENABLED: 'false' });
    await request(app).get('/api/games/state/anything').expect(404);
    await request(app).post('/api/account/code').send({}).expect(404);
});

test('health reveals nothing about the server', async () => {
    const res = await request(load({})).get('/health').expect(200);
    expect(res.body).toEqual({ status: 'healthy' });
});

test('only listed origins are allowed, and others do not cause a crash', async () => {
    const app = load({ CORS_ORIGIN: 'https://crazy8s.me, https://www.crazy8s.me' });
    const ok = await request(app).get('/health').set('Origin', 'https://www.crazy8s.me');
    expect(ok.headers['access-control-allow-origin']).toBe('https://www.crazy8s.me');
    const other = await request(app).get('/health').set('Origin', 'https://evil.example').expect(200);
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
});

test('a wildcard origin allows subdomains and nothing else', () => {
    const { toOrigin } = require('../src/app');
    const previews = toOrigin('https://*.crazy8s.pages.dev');
    expect(previews.test('https://my-branch.crazy8s.pages.dev')).toBe(true);
    for (const origin of ['https://evil.com/.crazy8s.pages.dev', 'https://a.crazy8s.pages.dev.evil.com', 'http://a.crazy8s.pages.dev', 'https://acrazy8sxpagesxdev']) {
        expect(previews.test(origin)).toBe(false);
    }
    expect(toOrigin('https://crazy8s.me')).toBe('https://crazy8s.me');
});

test('accounts refuse to start half configured', () => {
    expect(() => load({ ACCOUNTS_ENABLED: 'true', MONGODB_URI: '' })).toThrow(/MONGODB_URI/);
    expect(() => load({ ACCOUNTS_ENABLED: 'true', MONGODB_URI: 'mongodb://127.0.0.1:1/x', RESEND_API_KEY: '', EMAIL_TO_LOG: '' })).toThrow(/RESEND_API_KEY/);
});

test('a broken request is refused without raising an alarm', async () => {
    let app;
    let error;
    jest.isolateModules(() => {
        error = jest.spyOn(require('../src/utils/logger'), 'error').mockImplementation(() => {});
        ({ app } = require('../src/app'));
    });
    await request(app).post('/api/problem').set('Content-Type', 'application/json').send('{broken').expect(400);
    expect(error).not.toHaveBeenCalled();
});

test('browser problem reports from foreign origins or invalid locations are ignored', async () => {
    let app;
    let warn;
    jest.isolateModules(() => {
        warn = jest.spyOn(require('../src/utils/logger'), 'warn').mockImplementation(() => {});
        ({ app } = require('../src/app'));
    });
    await request(app).post('/api/problem').set('Origin', 'https://evil.example').send({ message: 'hi', where: 'index-abc.js:1:1' }).expect(204);
    await request(app).post('/api/problem').send({ message: 'spoofed text', where: 'not-a-bundle' }).expect(204);
    expect(warn).not.toHaveBeenCalled();
    await request(app).post('/api/problem').send({ message: 'TypeError: x', where: 'index-abc.js:10:5' }).expect(204);
    expect(warn).toHaveBeenCalledTimes(1);
});

test('networkOf canonicalizes IPv6 and IPv4-mapped addresses', () => {
    const { networkOf } = require('../src/utils/limit');
    expect(networkOf('2001:0db8:0000:0001::1')).toBe('2001:db8:0:1');
    expect(networkOf('2001:DB8:0:1::9')).toBe('2001:db8:0:1');
    expect(networkOf('::ffff:192.0.2.1')).toBe('192.0.2.1');
    expect(networkOf('2001:db8::1::2')).toBeNull();
});
