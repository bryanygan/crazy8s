// Plays over real sockets, the way browsers and attackers do.
const http = require('http');
const { Server } = require('socket.io');
const { io: connect } = require('socket.io-client');
const attachGameServer = require('../src/realtime/gameServer');
const { isDecent } = require('../src/realtime/strangers');

let server, games, clients;

const INSTANT = { slow: [0, 1], normal: [0, 1], fast: [0, 1] };

const startServer = async (options = {}) => {
    server = http.createServer();
    games = attachGameServer(new Server(server), {
        tickMs: 20,
        createCooldownMs: 0,
        showPlayMs: () => 0,
        pickFirst: () => 0,
        ...options
    });
    await new Promise(resolve => server.listen(0, resolve));
};

beforeEach(() => { clients = []; });

afterEach(async () => {
    clients.forEach(c => c.socket.disconnect());
    games.close();
    await new Promise(resolve => server.close(resolve));
});

const until = async (check, what = 'condition', ms = 3000) => {
    const deadline = Date.now() + ms;
    for (;;) {
        const value = check();
        if (value) return value;
        if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
        await new Promise(resolve => setTimeout(resolve, 5));
    }
};

const open = async () => {
    const socket = connect(`http://localhost:${server.address().port}`, { transports: ['websocket'], forceNew: true, reconnection: false });
    const client = { socket, seat: null, state: null, hand: null, events: [] };
    socket.onAny((name, data) => {
        client.events.push({ name, data });
        if (name === 'seatAssigned') client.seat = data;
        if (name === 'gameUpdate') client.state = data;
        if (name === 'handUpdate') client.hand = data;
    });
    clients.push(client);
    await until(() => socket.connected, 'connection');
    return client;
};

const got = (client, name) => client.events.filter(e => e.name === name).map(e => e.data);
const waitFor = (client, name) => until(() => got(client, name)[0] !== undefined || client.events.some(e => e.name === name), name);

// Sends an event and returns the error the server answers with
const refused = async (client, event, data) => {
    const before = got(client, 'error').length;
    client.socket.emit(event, data);
    await until(() => got(client, 'error').length > before, `an error from ${event}`);
    return got(client, 'error')[before];
};

const lobby = async (count) => {
    const players = [await open()];
    players[0].socket.emit('createGame', { playerName: 'P1' });
    await until(() => players[0].state, 'new game');
    for (let i = 2; i <= count; i++) {
        const guest = await open();
        guest.socket.emit('joinGame', { gameId: players[0].seat.gameId, playerName: `P${i}` });
        await until(() => guest.state, 'join');
        players.push(guest);
    }
    return players;
};

const started = async (count) => {
    const players = await lobby(count);
    players[0].socket.emit('startGame', {});
    await until(() => players.every(p => p.state.gameState === 'playing' && p.hand?.length), 'start');
    return players;
};

const gameOf = (client) => games.rooms.get(client.seat.gameId).game;
const roomOf = (client) => games.rooms.get(client.seat.gameId);
const current = (players) => players.find(p => p.seat.playerId === gameOf(players[0]).getCurrentPlayer().id);

describe('playing', () => {
    test.each([2, 3, 4])('%i players finish a tournament, with one refreshing on the way', async (count) => {
        await startServer({ eventBurst: 10000 }); // these players are faster than people
        const players = await started(count);
        const game = gameOf(players[0]);
        const suits = ['Hearts', 'Diamonds', 'Clubs', 'Spades'];
        let refreshed = false;

        for (let moves = 0; game.gameState !== 'finished'; moves++) {
            if (moves > 3000) throw new Error('Never finished');
            if (!game.roundInProgress) {
                const safe = players.find(p => game.safePlayersThisRound.some(s => s.id === p.seat.playerId));
                safe.socket.emit('startNextRound', {});
                await until(() => game.roundInProgress, 'next round');
            }
            if (moves === 10 && !refreshed) {
                refreshed = true;
                const old = players[1];
                old.socket.disconnect();
                const back = await open();
                back.socket.emit('rejoin', { token: old.seat.token });
                await until(() => back.hand, 'hand after refresh');
                expect(back.seat.playerId).toBe(old.seat.playerId);
                players[1] = back;
            }

            const mover = current(players);
            const { hand, id } = game.getCurrentPlayer();
            const before = JSON.stringify([id, hand.length, game.pendingTurnPass, game.currentRound]);
            const moved = () => game.gameState === 'finished' || !game.roundInProgress
                || JSON.stringify([game.getCurrentPlayer().id, game.getCurrentPlayer().hand.length, game.pendingTurnPass, game.currentRound]) !== before;
            const card = game.drawStack
                ? hand.find(c => game.canCounterDraw(c))
                : hand.find(c => game.isValidPlay(c, 'Hearts'));
            if (card) mover.socket.emit('playCard', { cards: [card], declaredSuit: suits[moves % 4] });
            else if (game.pendingTurnPass === id) mover.socket.emit('passTurnAfterDraw', {});
            else mover.socket.emit('drawCard', {});
            await until(moved, `move ${moves}`);
        }

        for (const p of players) {
            await waitFor(p, 'tournamentFinished');
            expect(got(p, 'tournamentFinished')[0].winner.name).toMatch(/^P\d$/);
        }
        if (count > 2) expect(got(players[0], 'roundEnded')).toHaveLength(count - 2);

        // And straight into another game
        players.forEach(p => p.socket.emit('votePlayAgain', {}));
        await until(() => game.getPlayAgainVotingStatus().canStartGame, 'votes');
        players[0].socket.emit('startNewGame', {});
        await until(() => game.gameState === 'playing', 'new game');
        expect(game.players).toHaveLength(count);
    }, 60000);

    test('everyone hears when the next round starts by itself', async () => {
        await startServer();
        const players = await started(3);
        const game = gameOf(players[0]);
        const updates = got(players[2], 'handUpdate').length;
        game.prepareNextRound();
        game.startNextRound();
        game.emitEvent('roundStarted', { round: game.currentRound });
        await waitFor(players[2], 'roundStarted');
        await until(() => got(players[2], 'handUpdate').length > updates, 'new hand');
    });
});

describe('cheating', () => {
    test('outsiders cannot act on a game they know the ID of', async () => {
        await startServer();
        const [host] = await started(2);
        const { gameId } = host.seat;
        const outsider = await open();
        for (const event of ['startGame', 'updateTimerSettings', 'playCard', 'drawCard', 'passTurnAfterDraw', 'startNextRound', 'votePlayAgain', 'startNewGame', 'leaveGame']) {
            expect(await refused(outsider, event, { gameId, cards: [{ rank: '8', suit: 'Hearts' }] })).toBe('You are not in a game');
        }
        expect(outsider.state).toBeNull();
    });

    test('a seat in one game gives no power over another', async () => {
        await startServer();
        const [a] = await lobby(2);
        const [b] = await lobby(1);
        expect(await refused(b, 'startGame', { gameId: a.seat.gameId })).toBe('You are not part of this game');
        expect(gameOf(a).gameState).toBe('waiting');
    });

    test('only the host can start the game or change the timer', async () => {
        await startServer();
        const [, guest] = await lobby(2);
        expect(await refused(guest, 'startGame', {})).toMatch(/host/);
        expect(await refused(guest, 'updateTimerSettings', { timerSettings: { timerDuration: 15 } })).toMatch(/host/);
        expect(roomOf(guest).timer.timerDuration).toBe(60);
    });

    test('debug events do nothing', async () => {
        await startServer();
        const players = await started(2);
        const victimHand = JSON.stringify(gameOf(players[0]).getPlayerHand(players[0].seat.playerId));
        players[1].events.length = 0;
        players[1].socket.emit('switchPlayer', { newPlayerId: players[0].seat.playerId });
        players[1].socket.emit('createDebugGame', { playerNames: ['x', 'y'], customHands: [[], []], startingCard: { rank: '2', suit: 'Clubs' } });
        await refused(players[1], 'startGame', {}); // everything sent before this has been handled
        expect(got(players[1], 'handUpdate').map(h => JSON.stringify(h))).not.toContain(victimHand);
        expect(games.rooms.size).toBe(1);
    });

    test('knowing a name, player ID or game ID does not get you a seat', async () => {
        await startServer();
        const [host] = await started(2);
        const thief = await open();
        const { gameId, playerId } = host.seat;
        for (const token of [undefined, null, playerId, gameId, 'P1', { length: 43 }]) {
            thief.events.length = 0;
            thief.socket.emit('rejoin', { gameId, playerId, playerName: 'P1', token });
            await waitFor(thief, 'rejoinFailed');
        }
        expect(thief.hand).toBeNull();
        expect(host.socket.connected).toBe(true);
    });

    test('other players never receive a seat token or a hand', async () => {
        await startServer();
        const [host, guest] = await started(2);
        const seen = JSON.stringify(guest.events);
        expect(seen).not.toContain(host.seat.token);
        for (const card of gameOf(host).getPlayerHand(host.seat.playerId)) expect(seen).not.toContain(`"${card.id}"`);
    });

    test('the trail survives a refresh and never says which cards were drawn', async () => {
        await startServer();
        const players = await started(2);
        const mover = current(players);
        mover.socket.emit('drawCard', {});
        await until(() => mover.state.trail.length === 1, 'trail');
        const back = await open();
        back.socket.emit('rejoin', { token: mover.seat.token });
        await until(() => back.state, 'state');
        expect(back.state.trail).toEqual([{ id: 1, type: 'drew', playerId: mover.seat.playerId, count: 1, penalty: false }]);
    });

    test('drawing always takes one card, whatever the client asks for', async () => {
        await startServer();
        const players = await started(2);
        const mover = current(players);
        mover.socket.emit('drawCard', { count: 40 });
        await waitFor(mover, 'drawComplete');
        expect(got(mover, 'drawComplete')[0].drawnCards).toHaveLength(1);
    });
});

describe('bad input', () => {
    test('junk is refused and the server keeps working', async () => {
        await startServer();
        const client = await open();
        for (const data of [undefined, null, 5, 'x', [], { playerName: {} }, { playerName: '  \u200b ' }]) {
            expect(await refused(client, 'createGame', data)).toBe('Player name is required');
        }
        const players = await started(2);
        const mover = current(players);
        for (const cards of [undefined, 'x', [], [null], [{ rank: {}, suit: 'Hearts' }], Array(60).fill({ rank: '2', suit: 'Clubs' })]) {
            expect(await refused(mover, 'playCard', { cards })).toBe('No cards specified');
        }
    });

    test('names are tidied and made unique', async () => {
        await startServer();
        const host = await open();
        host.socket.emit('createGame', { playerName: ` Al\u202e\n ${'x'.repeat(50)}` });
        await until(() => host.state, 'game');
        const [{ name }] = host.state.players;
        expect(name).toHaveLength(20);
        expect(name.startsWith('Al x')).toBe(true);
        const guest = await open();
        guest.socket.emit('joinGame', { gameId: host.seat.gameId, playerName: name.toUpperCase() });
        await until(() => guest.state, 'join');
        expect(guest.state.players[1].name).toBe(`${name.toUpperCase()} 2`);
    });

    test('a fifth player cannot join', async () => {
        await startServer();
        const [host] = await lobby(4);
        expect(await refused(await open(), 'joinGame', { gameId: host.seat.gameId, playerName: 'P5' })).toMatch(/full/);
    });

    test('timer settings are kept within limits', async () => {
        await startServer();
        const [host] = await lobby(1);
        host.socket.emit('updateTimerSettings', { timerSettings: { timerDuration: 1e9, timerWarningTime: 'abc' } });
        await until(() => roomOf(host).timer.timerDuration === 300, 'clamped timer');
        host.socket.emit('updateTimerSettings', { timerSettings: { timerDuration: -5 } });
        await until(() => roomOf(host).timer.timerDuration === 15, 'clamped timer');
    });

    test('chat is limited in length and speed', async () => {
        await startServer();
        const [host, guest] = await lobby(2);
        for (let i = 0; i < 10; i++) host.socket.emit('chat message', 'a'.repeat(5000));
        await waitFor(host, 'error');
        const messages = got(guest, 'said');
        expect(messages.length).toBeLessThanOrEqual(5);
        expect(messages[0]).toEqual({ playerId: host.seat.playerId, name: 'P1', text: 'a'.repeat(200) });
    });

    test('a flood gets a connection closed', async () => {
        await startServer();
        const flooder = await open();
        for (let i = 0; i < 400; i++) flooder.socket.emit('joinGame', {});
        await until(() => !flooder.socket.connected, 'disconnect');
    });
});

describe('coming and going', () => {
    test('a duplicate tab does not steal the seat unless asked to', async () => {
        await startServer();
        const [host] = await started(2);
        const tab = await open();
        tab.socket.emit('rejoin', { token: host.seat.token, onlyIfVacant: true });
        await waitFor(tab, 'rejoinFailed');
        tab.socket.emit('rejoin', { token: host.seat.token });
        await until(() => tab.hand, 'takeover');
        await waitFor(host, 'seatTaken');
        expect(await refused(host, 'drawCard', {})).toBe('You are not in a game');
    });

    test('the clock draws and passes for someone who is there but slow', async () => {
        await startServer();
        const players = await started(2);
        const mover = current(players);
        const before = gameOf(mover).getPlayerHand(mover.seat.playerId).length;
        roomOf(mover).turnStartedAt -= 61 * 1000;
        await until(() => current(players) !== mover, 'turn to pass');
        expect(gameOf(mover).getPlayerHand(mover.seat.playerId)).toHaveLength(before + 1);
    });

    test('the clock runs even when nobody sends anything', async () => {
        await startServer();
        const players = await started(2);
        await until(() => got(players[1], 'timerUpdate').length > 3, 'clock updates');
    });

    test('a game carries on without a player who never returns', async () => {
        await startServer({ absentGraceMs: 50, absentMoveMs: 20 });
        const players = await started(2);
        const absent = current(players);
        const waiting = players.find(p => p !== absent);
        absent.socket.disconnect();
        await until(() => gameOf(waiting).getCurrentPlayer().id === waiting.seat.playerId, 'my turn');
    });

    test('an absent player has time to come back before the server plays for them', async () => {
        await startServer({ absentGraceMs: 5000, absentMoveMs: 0 });
        const players = await started(2);
        const absent = current(players);
        absent.socket.disconnect();
        await new Promise(resolve => setTimeout(resolve, 200));
        const watcher = players.find(p => p !== absent);
        expect(gameOf(watcher).getCurrentPlayer().id).toBe(absent.seat.playerId);
    });

    test('leaving hands over the host, ends the token and frees the player', async () => {
        await startServer({ absentGraceMs: 60000, absentMoveMs: 20, botMoveMs: INSTANT });
        const [host, guest] = await started(2);
        const { token, gameId } = host.seat;
        host.socket.emit('leaveGame', {});
        await waitFor(host, 'leftGame');
        await until(() => guest.state.gameCreator === guest.seat.playerId, 'new host');
        host.socket.emit('rejoin', { token });
        await waitFor(host, 'rejoinFailed');
        host.socket.emit('createGame', { playerName: 'Again' });
        await until(() => host.seat.gameId !== gameId, 'another game');
        await until(() => gameOf(guest).getCurrentPlayer()?.id === guest.seat.playerId || gameOf(guest).gameState === 'finished', 'autopilot');
    });

    test('a room always has a host, even if the last one left while nobody was there', async () => {
        await startServer({ lobbyGraceMs: 150 });
        const [host, away] = await lobby(2);
        const { gameId } = host.seat;
        away.socket.disconnect();
        await until(() => host.state.players[1].isConnected === false, 'dropped guest');
        host.socket.emit('leaveGame', {});
        await waitFor(host, 'leftGame');
        const late = await open();
        late.socket.emit('joinGame', { gameId, playerName: 'Late' });
        await until(() => late.state?.players.length === 1, 'the dropped guest to lose their place');
        expect(late.state.gameCreator).toBe(late.seat.playerId);
    });

    test('a start without enough people costs nobody their place', async () => {
        await startServer();
        const [host, guest] = await lobby(2);
        guest.socket.disconnect();
        await until(() => host.state.players[1].isConnected === false, 'dropped guest');
        expect(await refused(host, 'startGame', {})).toMatch(/one more player/);
        const back = await open();
        back.socket.emit('rejoin', { token: guest.seat.token });
        await until(() => back.state?.players.length === 2, 'return');
    });

    test('everyone knows the room\'s time limit, also a new host', async () => {
        await startServer();
        const host = await open();
        host.socket.emit('createGame', { playerName: 'P1', timerSettings: { enableTimer: true, timerDuration: 120 } });
        await until(() => host.state, 'game');
        expect(host.state.turnSeconds).toBe(120);
        const guest = await open();
        guest.socket.emit('joinGame', { gameId: host.seat.gameId, playerName: 'P2' });
        await until(() => guest.state, 'join');
        host.socket.emit('updateTimerSettings', { timerSettings: { enableTimer: false } });
        await until(() => guest.state.turnSeconds === 0, 'new limit');
        host.socket.emit('leaveGame', {});
        await until(() => guest.state.gameCreator === guest.seat.playerId, 'new host');
        expect(guest.state.turnSeconds).toBe(0);
    });

    test('coming back between rounds shows how long is left', async () => {
        await startServer();
        const players = await started(3);
        const game = gameOf(players[0]);
        expect(players[0].state.nextRoundIn).toBeNull();
        game.prepareNextRound();
        game.emitEvent('roundEnded', { nextRoundStartsIn: 10 });
        const back = await open();
        back.socket.emit('rejoin', { token: players[1].seat.token });
        await until(() => back.state, 'state');
        expect(back.state.nextRoundIn).toBeGreaterThan(8000);
        expect(back.state.nextRoundIn).toBeLessThanOrEqual(10000);
    });

    test('your cards arrive before the table they belong to', async () => {
        await startServer();
        const players = await started(2);
        const mover = current(players);
        mover.events.length = 0;
        mover.socket.emit('drawCard', {});
        await waitFor(mover, 'gameUpdate');
        const names = mover.events.map(e => e.name);
        expect(names.indexOf('handUpdate')).toBeGreaterThanOrEqual(0);
        expect(names.indexOf('handUpdate')).toBeLessThan(names.indexOf('gameUpdate'));
    });

    test('the time to watch a play land is not taken from the next player', async () => {
        await startServer({ showPlayMs: () => 5000 });
        const players = await started(2);
        const room = roomOf(players[0]);
        const game = gameOf(players[0]);
        const mover = current(players);
        const [card] = game.getCurrentPlayer().hand;
        game.discardPile.push({ ...card, id: 'same', rank: card.rank });
        mover.socket.emit('playCard', { cards: [card], declaredSuit: 'Hearts' });
        await until(() => room.trail.length, 'play');
        const next = game.getCurrentPlayer().id;
        room.turnStartedAt -= 62 * 1000; // past the limit, but not past the limit and the animation
        await new Promise(resolve => setTimeout(resolve, 100));
        expect(game.getCurrentPlayer().id).toBe(next);
        expect(got(players[0], 'timerUpdate').every(t => t.timeLeft <= 60)).toBe(true);
        room.turnStartedAt -= 4 * 1000;
        await until(() => game.pendingTurnPass || game.getCurrentPlayer().id !== next || room.trail.length > 1, 'the clock to run out');
    });

    test('dropped players lose their place in the lobby after a while', async () => {
        await startServer({ absentGraceMs: 30, lobbyGraceMs: 60 });
        const [host, guest] = await lobby(2);
        host.socket.disconnect();
        await until(() => guest.state.players.length === 1, 'host to be removed');
        expect(guest.state.gameCreator).toBe(guest.seat.playerId);
    });

    test('empty games pause, then disappear', async () => {
        await startServer({ absentGraceMs: 0, absentMoveMs: 0, emptyGameTtlMs: 300 });
        const players = await started(2);
        const game = gameOf(players[0]);
        players.forEach(p => p.socket.disconnect());
        await until(() => game.players.every(p => !p.isConnected), 'both gone');
        const turn = game.getCurrentPlayer().id;
        await new Promise(resolve => setTimeout(resolve, 100));
        expect(game.getCurrentPlayer().id).toBe(turn);
        await until(() => games.rooms.size === 0, 'cleanup');
    });

    test('a game everyone chose to leave is removed at once', async () => {
        await startServer();
        const players = await started(2);
        players.forEach(p => p.socket.emit('leaveGame', {}));
        await until(() => games.rooms.size === 0, 'cleanup');
    });
});

describe('playing with strangers', () => {
    const quick = { matchWaitMs: 60, botMoveMs: INSTANT, eventBurst: 10000 };
    const playNow = async (playerName = 'Me', extra = {}) => {
        const client = await open();
        client.socket.emit('quickPlay', { playerName, ...extra });
        await until(() => client.state, 'public game');
        return client;
    };
    const playing = (client) => until(() => client.state.gameState === 'playing', 'start');

    test('one person alone can press Play now and finish a game against bots', async () => {
        await startServer(quick);
        const me = await playNow();
        expect(me.state).toMatchObject({ isPublic: true, gameState: 'waiting' });
        await playing(me);
        expect(me.state.players.map(p => p.isBot)).toEqual([false, true, true, true]);
        const game = gameOf(me);
        const id = me.seat.playerId;
        // Sends moves only when it is their turn, like a person would
        await until(() => {
            if (game.gameState === 'finished') return true;
            if (!game.roundInProgress) {
                game.startNextRound();
                game.emitEvent('roundStarted', { round: game.currentRound });
            }
            const mine = game.getCurrentPlayer();
            if (mine?.id === id) {
                const card = mine.hand.find(c => (game.drawStack ? game.canCounterDraw(c) : game.isValidPlay(c, 'Hearts')));
                if (card) me.socket.emit('playCard', { cards: [card], declaredSuit: 'Hearts' });
                else me.socket.emit(game.pendingTurnPass === id ? 'passTurnAfterDraw' : 'drawCard', {});
            }
            return false;
        }, 'finish', 25000);
        await waitFor(me, 'tournamentFinished');
    }, 30000);

    test('people who press it together meet, and bots only fill the gaps', async () => {
        await startServer({ ...quick, matchWaitMs: 300 });
        const [a, b] = [await playNow('Ann'), await playNow('Ann')];
        await playing(a);
        expect(a.seat.gameId).toBe(b.seat.gameId);
        expect(a.state.players.map(p => p.isBot)).toEqual([false, false, true, true]);
        expect(a.state.players[1].name).toBe('Ann 2');
    });

    test('you can cancel and press it again straight away, but not for ever', async () => {
        await startServer({ ...quick, matchWaitMs: 60000, createCooldownMs: 60000 });
        const me = await open();
        for (let i = 0; i < 3; i++) {
            me.events.length = 0;
            me.socket.emit('quickPlay', { playerName: 'Me' });
            await waitFor(me, 'seatAssigned');
            me.socket.emit('leaveGame', {});
            await waitFor(me, 'leftGame');
        }
        expect(await refused(me, 'quickPlay', { playerName: 'Me' })).toMatch(/wait a moment/);
    });

    test('practice is private, only against bots, starts at once and has no clock', async () => {
        await startServer(quick);
        const me = await open();
        me.socket.emit('createGame', { playerName: 'Me', practice: true, timerSettings: { enableTimer: false } });
        await until(() => me.state, 'practice');
        expect(me.state).toMatchObject({ gameState: 'playing', isPublic: false, turnSeconds: 0 });
        expect(me.state.players.map(p => p.isBot)).toEqual([false, true, true, true]);
    });

    describe('alone with bots', () => {
        const solo = async (settings = {}) => {
            const me = await open();
            me.socket.emit('createGame', { playerName: 'Me', practice: true, timerSettings: { enableTimer: false }, ...settings });
            await until(() => me.state, 'the game');
            return me;
        };

        test('you choose how many there are and how good', async () => {
            await startServer(quick);
            const me = await solo({ bots: 2, skill: 'hard' });
            expect(me.state).toMatchObject({ gameState: 'playing', solo: 'hard' });
            expect(me.state.players).toHaveLength(3);
            expect([...roomOf(me).seats.values()].filter(s => s.isBot).map(s => s.botSkill)).toEqual(['hard', 'hard']);
            const odd = await solo({ bots: 99, skill: 'constructor' });
            expect(odd.state.players).toHaveLength(4);
            expect(odd.state.solo).toBe('normal');
        });

        test('once safe, you can skip to the next round', async () => {
            await startServer({ ...quick, botMoveMs: { slow: [60000, 60000], normal: [60000, 60000], fast: [60000, 60000] } });
            const me = await solo({ bots: 3 });
            const game = gameOf(me);
            me.socket.emit('skipAhead'); // still playing, so nothing happens
            me.socket.emit('phrase', 0);
            await waitFor(me, 'said');
            expect(game.roundInProgress).toBe(true);
            game.markPlayerSafe(game.getPlayerById(me.seat.playerId));
            game.nextPlayer();
            me.socket.emit('skipAhead');
            await until(() => me.state.tournament.currentRound === 2, 'round 2');
            expect(me.state.tournament.roundInProgress).toBe(false);
            expect(me.state.players.filter(p => p.isEliminated)).toHaveLength(1);
        });

        test('once out, you can see who wins', async () => {
            await startServer({ ...quick, botMoveMs: { slow: [60000, 60000], normal: [60000, 60000], fast: [60000, 60000] } });
            const me = await solo({ bots: 3 });
            const game = gameOf(me);
            game.players.filter(p => p.isBot).forEach(p => game.markPlayerSafe(p));
            me.socket.emit('skipAhead');
            await until(() => me.state.gameState === 'finished', 'the end');
            expect(me.state.players.find(p => p.id === me.state.tournament.winner.id).isBot).toBe(true);
        });

        test('nobody can skip a game with other people in it', async () => {
            await startServer(quick);
            const [a] = await started(3);
            const game = gameOf(a);
            game.markPlayerSafe(game.getPlayerById(a.seat.playerId));
            a.socket.emit('skipAhead');
            a.socket.emit('phrase', 0);
            await waitFor(a, 'said');
            expect(game.roundInProgress).toBe(true);
        });
    });

    test('a full table starts at once', async () => {
        await startServer({ ...quick, matchWaitMs: 60000 });
        const people = [];
        for (let i = 0; i < 4; i++) people.push(await playNow(`P${i}`));
        await playing(people[0]);
        expect(people[0].state.players.some(p => p.isBot)).toBe(false);
        expect((await playNow('Late')).seat.gameId).not.toBe(people[0].seat.gameId);
    });

    test('nobody runs a public game, joins it by code or types freely in it', async () => {
        await startServer({ ...quick, matchWaitMs: 60000 });
        const me = await playNow();
        for (const event of ['startGame', 'updateTimerSettings', 'addBot', 'removePlayer']) expect(await refused(me, event, {})).toMatch(/host/);
        expect(await refused(await open(), 'joinGame', { gameId: me.seat.gameId, playerName: 'X' })).toBe('No game has that code');
        expect(await refused(me, 'chat message', 'hello')).toMatch(/phrases/);
        for (const junk of [99, -1, '0', {}, null]) me.socket.emit('phrase', junk);
        me.socket.emit('phrase', 0);
        await waitFor(me, 'said');
        expect(got(me, 'said')).toEqual([{ playerId: me.seat.playerId, name: 'Me', text: 'Hello!' }]);
    });

    test('a bot takes over from somebody who leaves', async () => {
        await startServer({ ...quick, matchWaitMs: 200 });
        const [a, b] = [await playNow('Ann'), await playNow('Bo')];
        await playing(b);
        a.socket.emit('leaveGame', {});
        await until(() => b.state.players[0].isBot, 'takeover');
        await until(() => got(b, 'success').some(m => /Ann left, so a bot/.test(m)), 'notice');
    });

    test('people who keep leaving others mid-game have to wait', async () => {
        await startServer({ ...quick, matchWaitMs: 100 });
        const guest = 'guest-1234567890';
        for (let i = 0; i < 2; i++) {
            const [quitter, other] = [await playNow('Q', { guest }), await playNow('Other')];
            await playing(other);
            quitter.socket.emit('leaveGame', {});
            await waitFor(quitter, 'leftGame');
            other.socket.emit('leaveGame', {});
            await waitFor(other, 'leftGame');
        }
        expect(await refused(await open(), 'quickPlay', { playerName: 'Q', guest })).toMatch(/again in \d+ seconds/);
        await playNow('Somebody else');
    });

    test('leaving a table of bots costs nothing', async () => {
        await startServer(quick);
        for (let i = 0; i < 3; i++) {
            const me = await playNow('Q', { guest: 'guest-1234567890' });
            await playing(me);
            me.socket.emit('leaveGame', {});
            await waitFor(me, 'leftGame');
        }
        await until(() => games.rooms.size === 0, 'cleanup');
    });

    test('a bot covers for somebody who stops playing, until they say they are back', async () => {
        await startServer({ ...quick, absentMoveMs: 20 });
        const me = await playNow();
        await playing(me);
        const id = me.seat.playerId;
        await until(() => {
            if (gameOf(me).getCurrentPlayer()?.id === id && !me.state.idle.length) roomOf(me).turnStartedAt = 0;
            return me.state.idle.includes(id);
        }, 'idle');
        me.socket.emit('imBack', {});
        await until(() => !me.state.idle.length, 'back');
    });

    test('bots go at the slowest speed anybody at the table picked', async () => {
        await startServer({ ...quick, matchWaitMs: 200, botMoveMs: { slow: [300, 300], normal: [200, 200], fast: [100, 100] } });
        const [a, b] = [await playNow('Ann'), await playNow('Bo')];
        a.socket.emit('botSpeed', { speed: 'fast' });
        a.socket.emit('botSpeed', { speed: 'constructor' });
        b.socket.emit('botSpeed', { speed: 'slow' });
        await playing(b);
        expect(roomOf(a).botDelay).toBe(300);
        b.socket.emit('leaveGame', {});
        await waitFor(b, 'leftGame');
        roomOf(a).turnStartedAt = 0; // on to the next turn
        await until(() => roomOf(a).botDelay === 100, 'the remaining choice');
    });

    test('rude names are refused, ordinary ones are not', async () => {
        await startServer(quick);
        const client = await open();
        for (const playerName of ['sh1t', 'f.u.c.k', 'Hitler']) expect(await refused(client, 'quickPlay', { playerName })).toBe('Please pick a different name');
        for (const name of ['Cassandra', 'Scunthorpe', 'Has Hit', 'Matsushita', 'José', '小明', 'J.R.']) expect([name, isDecent(name)]).toEqual([name, true]);
    });
});

describe('private rooms', () => {
    test('codes are short and forgive small letters', async () => {
        await startServer();
        const [host] = await lobby(1);
        expect(host.seat.gameId).toMatch(/^[A-Z2-9]{5}$/);
        const guest = await open();
        guest.socket.emit('joinGame', { gameId: ` ${host.seat.gameId.toLowerCase()} `, playerName: 'Bo' });
        await until(() => guest.state, 'join');
        expect(guest.seat.gameId).toBe(host.seat.gameId);
    });

    test('codes cannot be guessed quickly', async () => {
        await startServer({ eventBurst: 10000 });
        const guesser = await open();
        for (let i = 0; i < 12; i++) await refused(guesser, 'joinGame', { gameId: `XX${i}`, playerName: 'G' });
        expect(got(guesser, 'error').at(-1)).toMatch(/Too many wrong codes/);
    });

    test('the host can add bots, remove players and play again', async () => {
        await startServer({ botMoveMs: INSTANT });
        const [host, guest] = await lobby(2);
        host.socket.emit('removePlayer', { playerId: guest.seat.playerId });
        await waitFor(guest, 'removed');
        host.socket.emit('addBot', {});
        await until(() => host.state.players.length === 2 && host.state.players[1].isBot, 'bot');
        host.socket.emit('startGame', {});
        await until(() => host.state.gameState === 'playing', 'start');
        const game = gameOf(host);
        game.players[0].hand = [];
        game.markPlayerSafe(game.players[0]);
        host.socket.emit('votePlayAgain', {});
        await until(() => game.getPlayAgainVotingStatus().canStartGame, 'votes');
        host.socket.emit('startNewGame', {});
        await until(() => host.state.gameState === 'playing' && host.state.players.length === 2, 'new game');
    });
});

test('debug games work when switched on for development', async () => {
    await startServer({ debugEvents: true });
    const dev = await open();
    const hand = [{ rank: '5', suit: 'Hearts' }];
    dev.socket.emit('createDebugGame', { playerNames: ['A', 'B'], customHands: [hand, [...hand, ...hand]], startingCard: { rank: '2', suit: 'Hearts' } });
    await waitFor(dev, 'debugPlayers');
    await until(() => dev.hand?.length === 1, 'first hand');
    dev.socket.emit('switchPlayer', { newPlayerId: got(dev, 'debugPlayers')[0][1].id });
    await until(() => dev.hand.length === 2, 'second hand');
});

describe('results for accounts', () => {
    const fakeAccounts = (save) => {
        const saved = [];
        return {
            saved,
            find: async (session) => (session ? { _id: `account of ${session}` } : null),
            prepareResults: (rows) => ({
                claims: new Map(rows.filter(row => !row.accountId).map(row => [row.playerId, `claim of ${row.playerId}`])),
                save: save ?? (async () => { saved.push(rows); })
            })
        };
    };
    const quick = { matchWaitMs: 150, botMoveMs: INSTANT, eventBurst: 10000, resultRetryMs: 5 };
    const sitDown = async (sessions) => {
        const people = [];
        for (const session of sessions) {
            const client = await open();
            if (session) client.socket.emit('signIn', { session });
            client.socket.emit('quickPlay', { playerName: 'Me' });
            await until(() => client.state, 'public game');
            people.push(client);
        }
        await until(() => people.every(p => p.state.gameState === 'playing'), 'start');
        return people;
    };
    // Ends the game at once, with this player as the winner
    const win = (client) => {
        const game = gameOf(client);
        game.activePlayers = [game.getPlayerById(client.seat.playerId)];
        game.tournamentWinner = game.activePlayers[0];
        game.gameState = 'finished';
        game.emitEvent('tournamentFinished', {});
    };
    const told = async (client) => (await waitFor(client, 'resultSaved')) && got(client, 'resultSaved')[0];

    test('a public game between people is saved for each of them, and guests can claim it', async () => {
        const accounts = fakeAccounts();
        await startServer({ ...quick, accounts });
        const [ann, guest] = await sitDown(['ann', null]);
        win(ann);
        expect(await told(ann)).toEqual({ saved: true, claim: null });
        expect(await told(guest)).toEqual({ saved: true, claim: `claim of ${guest.seat.playerId}` });
        expect(accounts.saved).toEqual([[
            { playerId: ann.seat.playerId, accountId: 'account of ann', won: true, people: 2, players: 4, rounds: 1 },
            { playerId: guest.seat.playerId, accountId: null, won: false, people: 2, players: 4, rounds: 1 }
        ]]);
    });

    test('games against bots only, private games and playing yourself are not saved', async () => {
        const accounts = fakeAccounts();
        await startServer({ ...quick, accounts });
        const [alone] = await sitDown(['ann']);
        win(alone);
        const friends = await started(2);
        win(friends[0]);
        const [me] = await sitDown(['bo', 'bo']);
        win(me);
        await new Promise(resolve => setTimeout(resolve, 50));
        expect(accounts.saved).toEqual([]);
    });

    test('walking out is a game played, and never a win', async () => {
        const accounts = fakeAccounts();
        await startServer({ ...quick, accounts });
        const [quitter, other] = await sitDown(['ann', 'bo']);
        const { playerId } = quitter.seat;
        const game = gameOf(other);
        quitter.socket.emit('leaveGame', {});
        await waitFor(quitter, 'leftGame');
        game.tournamentWinner = game.getPlayerById(playerId);
        game.gameState = 'finished';
        game.emitEvent('tournamentFinished', {});
        await told(other);
        expect(accounts.saved[0].map(row => [row.accountId, row.won])).toEqual([['account of ann', false], ['account of bo', false]]);
    });

    test('a game still counts if everyone was out and left before the bots finished', async () => {
        const accounts = fakeAccounts();
        await startServer({ ...quick, botMoveMs: { slow: [60000, 60000], normal: [60000, 60000], fast: [60000, 60000] }, accounts });
        const people = await sitDown(['ann', 'bo']);
        for (const p of people) {
            gameOf(p).getPlayerById(p.seat.playerId).isEliminated = true;
            gameOf(p).activePlayers = gameOf(p).activePlayers.filter(a => a.id !== p.seat.playerId);
        }
        people[0].socket.emit('leaveGame', {});
        await waitFor(people[0], 'leftGame');
        expect(accounts.saved).toEqual([]);
        people[1].socket.emit('leaveGame', {});
        await until(() => accounts.saved.length, 'save');
        expect(accounts.saved).toHaveLength(1);
        expect(accounts.saved[0].map(row => [row.accountId, row.won])).toEqual([['account of ann', false], ['account of bo', false]]);
    });

    test('a refresh after the game brings back how saving it went, only to that player', async () => {
        await startServer({ ...quick, accounts: fakeAccounts() });
        const [ann, guest] = await sitDown(['ann', null]);
        win(ann);
        const { claim } = await told(guest);
        const back = await open();
        back.socket.emit('rejoin', { token: guest.seat.token });
        expect(await told(back)).toEqual({ saved: true, claim });
        expect(got(ann, 'resultSaved')).toEqual([{ saved: true, claim: null }]);
    });

    test('signing in during a game counts, and signing out stops it', async () => {
        const accounts = fakeAccounts();
        await startServer({ ...quick, accounts });
        const [a, b] = await sitDown([null, 'bo']);
        a.socket.emit('signIn', { session: 'ann' });
        b.socket.emit('signOut', {});
        await until(() => [...roomOf(a).seats.values()].some(s => s.accountId === 'account of ann') && ![...roomOf(a).seats.values()].some(s => s.accountId === 'account of bo'), 'accounts');
        win(a);
        await told(a);
        expect(accounts.saved[0].map(row => row.accountId)).toEqual(['account of ann', null]);
    });

    test('a failed save is tried again, and players are told if it never works', async () => {
        let tries = 0;
        await startServer({ ...quick, accounts: fakeAccounts(async () => { tries++; throw new Error('down'); }) });
        const [ann, bo] = await sitDown(['ann', 'bo']);
        win(ann);
        expect(await told(bo)).toEqual({ saved: false, claim: null });
        expect(tries).toBe(3);
    });

    test('players are told whether accounts exist at all', async () => {
        await startServer();
        const client = await open();
        await waitFor(client, 'welcome');
        expect(got(client, 'welcome')).toEqual([{ accounts: false }]);
        client.socket.emit('signIn', { session: 'ann' });
        client.socket.emit('createGame', { playerName: 'Me' });
        await until(() => client.state, 'game');
        expect(roomOf(client).seats.get(client.seat.playerId).accountId).toBeNull();
    });
});

describe('nonsense from a browser', () => {
    test('odd values never reach the error log', async () => {
        await startServer();
        const logger = require('../src/utils/logger');
        const error = jest.spyOn(logger, 'error').mockImplementation(() => {});
        const [host] = await lobby(2);
        const odd = { toString: 1, valueOf: 1 };
        host.socket.emit('botSpeed', { speed: odd });
        host.socket.emit('updateTimerSettings', { timerSettings: { timerDuration: odd, timerWarningTime: odd } });
        await waitFor(host, 'success');
        expect(roomOf(host).timer).toMatchObject({ timerDuration: 60, timerWarningTime: 15 });
        expect(error).not.toHaveBeenCalled();
        error.mockRestore();
    });

    test('one connection cannot keep the database busy with sign-ins', async () => {
        const find = jest.fn(async () => null);
        await startServer({ accounts: { find }, eventBurst: 1000 });
        const client = await open();
        for (let i = 0; i < 50; i++) client.socket.emit('signIn', { session: `made-up-${i}` });
        client.socket.emit('createGame', { playerName: 'P1' });
        await waitFor(client, 'seatAssigned');
        expect(find.mock.calls.length).toBeLessThanOrEqual(5);
    });

    test('reconnecting from the same network cannot reset signIn or wrong-code limits', async () => {
        const find = jest.fn(async () => null);
        await startServer({ accounts: { find }, addressOf: () => '203.0.113.10', eventBurst: 1000 });
        for (let i = 0; i < 8; i++) {
            const client = await open();
            client.socket.emit('signIn', { session: `tok-${i}` });
            client.socket.emit('createGame', { playerName: 'P1' });
            await waitFor(client, 'seatAssigned');
            client.socket.disconnect();
        }
        expect(find.mock.calls.length).toBe(5);

        const errors = [];
        for (let i = 0; i < 12; i++) {
            const client = await open();
            errors.push(await refused(client, 'joinGame', { playerName: 'G', gameId: `ZZZ${i}` }));
            client.socket.disconnect();
        }
        expect(errors.at(-1)).toMatch(/Too many wrong codes/);
    });

    test('signing out before an async signIn resolves does not re-attach the account', async () => {
        let release;
        const accounts = {
            find: () => new Promise(resolve => { release = () => resolve({ _id: 'acct-1' }); })
        };
        await startServer({ accounts });
        const client = await open();
        client.socket.emit('createGame', { playerName: 'P1' });
        await waitFor(client, 'seatAssigned');
        client.socket.emit('signIn', { session: 'slow' });
        await until(() => typeof release === 'function', 'signIn lookup started');
        client.socket.emit('signOut', {});
        release();
        await new Promise(resolve => setTimeout(resolve, 40));
        expect(roomOf(client).seats.get(client.seat.playerId).accountId).toBeNull();
    });
});
