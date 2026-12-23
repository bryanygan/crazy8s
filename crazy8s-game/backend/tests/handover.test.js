// Two real servers and a real, throwaway MongoDB
const http = require('http');
const { Server } = require('socket.io');
const { io: connect } = require('socket.io-client');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { ObjectId } = require('mongodb');
const connectDatabase = require('../src/accounts/database');
const attachGameServer = require('../src/realtime/gameServer');
const createHandover = require('../src/realtime/handover');

let mongo, database, servers, sockets;

const startServer = async (options = {}) => {
    const server = http.createServer();
    const io = new Server(server);
    const games = attachGameServer(io, {
        tickMs: 20, createCooldownMs: 0, showPlayMs: () => 0, pickFirst: () => 0,
        botMoveMs: { slow: [0, 1], normal: [0, 1], fast: [0, 1] },
        handover: createHandover(database.db, { everyMs: 30 }),
        ...options
    });
    await new Promise(resolve => server.listen(0, resolve));
    const running = { games, port: server.address().port, stop: async () => { await games.close(); await new Promise(resolve => io.close(resolve)); } };
    servers.push(running);
    return running;
};

const until = async (check, what, ms = 3000) => {
    const deadline = Date.now() + ms;
    while (!check()) {
        if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
        await new Promise(resolve => setTimeout(resolve, 5));
    }
};

const open = async ({ port }) => {
    const socket = connect(`http://localhost:${port}`, { transports: ['websocket'], forceNew: true, reconnection: false });
    const client = { socket, events: [] };
    socket.onAny((name, data) => {
        client.events.push(name);
        if (name === 'seatAssigned') client.seat = data;
        if (name === 'gameUpdate') client.state = data;
        if (name === 'handUpdate') client.hand = data;
    });
    sockets.push(socket);
    await until(() => socket.connected, 'connection');
    return client;
};

const back = async (server, { seat }) => {
    const client = await open(server);
    client.socket.emit('rejoin', { token: seat.token });
    await until(() => client.state || client.events.includes('rejoinFailed'), 'an answer to rejoin', 8000);
    return client;
};

const twoPlayers = async (server) => {
    const [a, b] = [await open(server), await open(server)];
    a.socket.emit('createGame', { playerName: 'Ann' });
    await until(() => a.state, 'room');
    b.socket.emit('joinGame', { playerName: 'Bo', gameId: a.seat.gameId });
    await until(() => b.state, 'join');
    return [a, b];
};

const begin = async ([a, b]) => {
    a.socket.emit('startGame', {});
    await until(() => a.state.gameState === 'playing' && b.hand?.length, 'start');
};

beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    database = connectDatabase(mongo.getUri('handover'));
    await database.ready;
}, 60000);
afterAll(async () => { await database.close(); await mongo.stop(); });
beforeEach(() => { servers = []; sockets = []; });
afterEach(async () => {
    sockets.forEach(socket => socket.disconnect());
    for (const { games, stop } of servers) if (games.rooms.size >= 0) await stop().catch(() => {});
    await database.db.collection('handover').deleteMany({});
});

test('a game goes on after a restart, with the same hands, turn and table', async () => {
    const old = await startServer();
    const [a, b] = await twoPlayers(old);
    await begin([a, b]);
    const before = old.games.rooms.get(a.seat.gameId).game;
    const cards = { top: before.getTopDiscardCard(), pile: before.drawPile.length };
    const next = await startServer(); // is up before the old one stops
    await old.stop();
    const [a2, b2] = await Promise.all([back(next, a), back(next, b)]);
    expect([a2.hand, b2.hand]).toEqual([a.hand, b.hand]);
    expect(a2.seat).toEqual(a.seat);
    expect(a2.state).toMatchObject({ gameState: 'playing', currentPlayerId: a.state.currentPlayerId, topCard: a.state.topCard });
    const { game } = next.games.rooms.get(a.seat.gameId);
    expect({ top: game.getTopDiscardCard(), pile: game.drawPile.length }).toEqual(cards);
    expect(a2.events).not.toContain('playerReconnected');
    // Both lists of players must still mean the same people
    expect(game.activePlayers.every(p => game.players.includes(p))).toBe(true);

    const first = a2.state.currentPlayerId === a2.seat.playerId ? a2 : b2;
    const held = first.hand.length;
    first.socket.emit('drawCard', {});
    await until(() => first.hand.length > held, 'a move on the new server');
    expect(await database.db.collection('handover').countDocuments()).toBe(0);
});

test('somebody back before the old server has stopped is not turned away', async () => {
    const old = await startServer();
    const players = await twoPlayers(old);
    await begin(players);
    const next = await startServer();
    const returning = back(next, players[0]);
    await new Promise(resolve => setTimeout(resolve, 600));
    await old.stop();
    expect((await returning).state.gameState).toBe('playing');
});

test('a waiting room keeps its code, host and guests', async () => {
    const old = await startServer();
    const [a, b] = await twoPlayers(old);
    const next = await startServer();
    await old.stop();
    const a2 = await back(next, a);
    const c = await open(next);
    c.socket.emit('joinGame', { playerName: 'Cy', gameId: a.seat.gameId });
    await until(() => c.state, 'join on the new server');
    const b2 = await back(next, b);
    expect(b2.state.players.map(p => p.name)).toEqual(['Ann', 'Bo', 'Cy']);
    a2.socket.emit('startGame', {});
    await until(() => b2.state.gameState === 'playing' && b2.hand?.length === 8, 'start');
});

test('the break between rounds still ends, and bots keep playing', async () => {
    const old = await startServer();
    const a = await open(old);
    a.socket.emit('createGame', { playerName: 'Ann', practice: true, skill: 'hard' });
    await until(() => a.state?.gameState === 'playing', 'practice');
    const { game } = old.games.rooms.get(a.seat.gameId);
    // Everybody but one bot goes out
    game.players.slice(0, 3).forEach(p => { p.hand = []; game.markPlayerSafe(p); });
    await until(() => !game.roundInProgress, 'end of the round');
    const next = await startServer();
    await old.stop();
    const a2 = await back(next, a);
    expect(a2.state.nextRoundIn).toBeGreaterThan(0);
    expect(a2.state.solo).toBe('hard');
    expect([...next.games.rooms.get(a.seat.gameId).seats.values()].filter(s => s.botSkill === 'hard')).toHaveLength(3);
    a2.socket.emit('startNextRound', {});
    await until(() => a2.state.nextRoundIn === null && a2.hand?.length >= 8, 'the next round');
});

test('accounts and secret tokens come along, and people who left stay gone', async () => {
    const accountId = new ObjectId();
    const accounts = { find: async () => ({ _id: accountId }), idFrom: (text) => new ObjectId(text), prepareResults: () => ({ claims: new Map(), save: async () => {} }) };
    const old = await startServer({ accounts });
    const [a, b] = await twoPlayers(old);
    a.socket.emit('signIn', { session: 'x' });
    await begin([a, b]);
    await until(() => old.games.rooms.get(a.seat.gameId).seats.get(a.seat.playerId).accountId, 'sign-in');
    b.socket.emit('leaveGame', {});
    await until(() => b.events.includes('leftGame'), 'leaving');
    const next = await startServer({ accounts });
    await old.stop();
    await back(next, a);
    const seat = next.games.rooms.get(a.seat.gameId).seats.get(a.seat.playerId);
    expect(seat.accountId.equals(accountId)).toBe(true);
    const b2 = await back(next, b);
    expect(b2.events).toContain('rejoinFailed');
});

test('after a crash, games are not carried over', async () => {
    const old = await startServer();
    await begin(await twoPlayers(old));
    await old.games.close({ handOver: false });
    expect(await database.db.collection('handover').countDocuments()).toBe(0);
});

test('one network cannot fill the server, and others can still play', async () => {
    let network = 'a';
    const server = await startServer({ addressOf: () => network, maxGamesEach: 2, maxConnectionsEach: 4, maxGames: 3 });
    const create = async () => {
        const client = await open(server);
        client.socket.on('error', message => { client.error = message; });
        client.socket.emit('createGame', { playerName: 'Ann' });
        await until(() => client.state || client.error, 'an answer');
        return client;
    };
    await create();
    await create();
    expect((await create()).error).toMatch(/on your network/);
    network = 'b';
    expect((await create()).state).toBeTruthy();
    expect((await create()).error).toMatch(/server is full/);
    network = 'a';
    await open(server);
    const extra = connect(`http://localhost:${server.port}`, { transports: ['websocket'], forceNew: true, reconnection: false });
    sockets.push(extra);
    let closed = false;
    extra.on('disconnect', () => { closed = true; });
    await until(() => closed, 'the fifth connection to be closed');
});
