// Fills a server with games of four people and says how it copes.
//
//   node scripts/loadtest.js http://localhost:3001 100 60    games, seconds
//
// Never run this against the live site.
const { io } = require('socket.io-client');

const [url, games = '50', seconds = '60'] = process.argv.slice(2);
if (!url || /crazy8s-production|crazy8s\.me/.test(url)) {
    console.error('Usage: node scripts/loadtest.js <url of a test server> [games] [seconds]');
    process.exit(1);
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const waits = [];
const errors = new Map();
const sockets = [];
let moves = 0;
let drops = 0;

const player = (name) => new Promise((resolve, reject) => {
    const socket = io(url, { transports: ['websocket'], forceNew: true, reconnection: false, timeout: 20000 });
    const me = { socket, hand: [], state: null, askedAt: 0 };
    sockets.push(socket);
    socket.on('connect', () => resolve(me));
    socket.on('connect_error', reject);
    socket.on('disconnect', (reason) => { if (reason !== 'io client disconnect') drops++; });
    socket.on('error', (text) => errors.set(text, (errors.get(text) ?? 0) + 1));
    socket.on('seatAssigned', (seat) => { me.seat = seat; });
    socket.on('handUpdate', (hand) => { me.hand = hand; });
    socket.on('gameUpdate', (state) => {
        me.state = state;
        if (me.askedAt) {
            waits.push(performance.now() - me.askedAt);
            me.askedAt = 0;
        }
        if (state.gameState !== 'playing' || state.currentPlayerId !== me.seat?.playerId) return;
        clearTimeout(me.timer);
        me.timer = setTimeout(() => move(me), 800 + Math.random() * 1200); // quicker than people
    });
    me.name = name;
});

// Draws until the turn passes, so that games don't end during the test
const move = (me) => {
    if (!me.socket.connected || me.state.currentPlayerId !== me.seat.playerId) return;
    moves++;
    me.askedAt = performance.now();
    me.socket.emit(me.state.pendingTurnPass === me.seat.playerId ? 'passTurnAfterDraw' : 'drawCard', {});
};

const table = async (n) => {
    const people = await Promise.all([1, 2, 3, 4].map(i => player(`T${n}P${i}`)));
    people[0].socket.emit('createGame', { playerName: people[0].name });
    while (!people[0].seat) await sleep(50);
    for (const guest of people.slice(1)) guest.socket.emit('joinGame', { playerName: guest.name, gameId: people[0].seat.gameId });
    while (people[0].state?.players.length < 4) await sleep(50);
    people[0].socket.emit('startGame', {});
};

const main = async () => {
    const wanted = Number(games);
    let started = 0;
    for (let n = 0; n < wanted; n += 10) {
        const batch = await Promise.allSettled(Array.from({ length: Math.min(10, wanted - n) }, (_, i) => Promise.race([table(n + i), sleep(15000).then(() => { throw new Error('slow'); })])));
        started += batch.filter(result => result.status === 'fulfilled').length;
    }
    waits.length = 0;
    moves = 0;
    await sleep(Number(seconds) * 1000);
    waits.sort((a, b) => a - b);
    const at = (share) => Math.round(waits[Math.floor(waits.length * share)] ?? NaN);
    console.log(JSON.stringify({ games: started, wanted, connections: sockets.filter(s => s.connected).length, movesPerSecond: Math.round(moves / Number(seconds)), answerMs: { half: at(0.5), p95: at(0.95), p99: at(0.99) }, drops, errors: Object.fromEntries(errors) }));
    process.exit(0);
};

main().catch(error => { console.error(error.message); process.exit(1); });
