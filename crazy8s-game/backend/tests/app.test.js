const request = require('supertest');

const load = (env) => {
    let app;
    const before = { ...process.env };
    Object.assign(process.env, env);
    jest.isolateModules(() => { ({ app } = require('../src/app')); });
    process.env = before;
    return app;
};

test('the old game API and the unfinished accounts API are gone', async () => {
    const app = load({ ACCOUNTS_ENABLED: 'false' });
    await request(app).get('/api/games/state/anything').expect(404);
    await request(app).post('/api/auth/register').send({}).expect(404);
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
