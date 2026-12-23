const crypto = require('crypto');
const Game = require('../models/game');
const logger = require('../utils/logger');
const { playTurn, forfeitTurn } = require('./autoPlayer');
const { cleanName, cleanChat, cleanCode, cleanGuest, cleanTimerSettings, cleanSolo, cleanCards, RateLimiter } = require('./input');
const { isDecent, PHRASES, BOT_NAMES, Leavers } = require('./strangers');

const MAX_PLAYERS = 4;
const TRAIL_LENGTH = 6; // recent moves shown to players
const PUBLIC_TIMER = { enableTimer: true, timerDuration: 30, timerWarningTime: 10 };
const SKIP_MS = 200; // so that one long game can't hold up the others
const MISSES_ALLOWED = 2; // turns in a row somebody may miss before a bot plays for them

const DEFAULTS = {
    tickMs: 1000,
    absentGraceMs: 20 * 1000, // how long a dropped player has before the server plays for them
    lobbyGraceMs: 60 * 1000, // how long a dropped player keeps their place before the game starts
    absentMoveMs: 2500, // pause before each move the server makes for them
    botMoveMs: { slow: [2800, 4500], normal: [1500, 2800], fast: [500, 1300] }, // how long bots seem to think, at least and at most
    // Extra time to watch the last play land. Matches the animation in the frontend's Flight.jsx.
    showPlayMs: (cards) => (cards > 1 ? 1350 + cards * 280 : 600),
    matchWaitMs: 10 * 1000, // how long "Play now" waits for people before adding bots
    emptyGameTtlMs: 10 * 60 * 1000, // how long a game with nobody connected is kept
    createCooldownMs: 2000,
    maxGames: 500,
    maxGamesEach: 25, // open games started from one network, which may be a whole school
    maxConnectionsEach: 200,
    addressOf: () => null, // the network a connection comes from, or null not to limit it
    resumeMs: 10 * 1000, // least time to come back to a waiting room after a restart
    eventBurst: 30, // events one connection may send at once...
    eventsPerSecond: 10, // ...and how fast that allowance refills
    resultRetryMs: 3000,
    pickFirst: (count) => crypto.randomInt(count), // who starts a new game
    accounts: null, // from accounts/, or null when they are switched off
    handover: null, // from handover.js, or null to end all games with the server
    watch: { count: () => {} }, // from watch.js
    debugEvents: false
};

/**
 * Runs games over Socket.IO.
 *
 * Each player holds a seat. Its playerId is public. Its token is secret, known
 * only to that player's browser, and is the only way back into the seat.
 */
const attachGameServer = (io, options = {}) => {
    const given = Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined));
    const config = { ...DEFAULTS, ...given };
    const rooms = new Map(); // gameId -> { game, seats, timer, turnStartedAt, turnPlayerId, emptySince }
    const seatsByToken = new Map(); // token -> seat
    const leavers = new Leavers();
    const connections = new Map(); // network -> open connections
    const networkLimits = new Map(); // `${kind}:${address}` -> { limiter, touchedAt }
    const saving = new Set(); // results on their way to the database
    let stopping = false;

    // Network-scoped rate limiter so reconnecting sockets cannot reset limits.
    // Falls back to a per-socket limiter when address is null (local dev / tests).
    const networkLimiter = (kind, address, burst, perSecond) => {
        if (!address) return new RateLimiter(burst, perSecond);
        const now = Date.now();
        if (networkLimits.size > 5000) {
            for (const [key, entry] of networkLimits) {
                if (now - entry.touchedAt > 15 * 60 * 1000) networkLimits.delete(key);
            }
        }
        const key = `${kind}:${address}`;
        let entry = networkLimits.get(key);
        if (!entry) {
            entry = { limiter: new RateLimiter(burst, perSecond), touchedAt: now };
            networkLimits.set(key, entry);
        } else {
            entry.touchedAt = now;
        }
        return entry.limiter;
    };

    // --- Rooms and seats ---

    // Strangers meet in public rooms, which start by themselves and have no host
    const createRoom = (game, { isPublic = false, address = null } = {}) => {
        while (rooms.has(game.id)) game.id = game.generateGameId();
        const room = {
            game,
            isPublic,
            solo: null, // how good the bots are, in a game against bots only
            address,
            startsAt: isPublic ? Date.now() + config.matchWaitMs : null,
            seats: new Map(),
            timer: isPublic ? PUBLIC_TIMER : cleanTimerSettings(),
            trail: [],
            moves: 0,
            turnStartedAt: Date.now(),
            turnPlayerId: null,
            nextRoundAt: null,
            botDelay: 0,
            botTimer: null,
            emptySince: null
        };
        rooms.set(game.id, room);
        Game.addGame(game);
        game.onEvent = (name, data) => onGameEvent(room, name, data);
        return room;
    };

    const removeRoom = (room) => {
        clearTimeout(room.game.nextRoundTimer);
        clearTimeout(room.botTimer);
        room.game.onEvent = null;
        for (const seat of room.seats.values()) {
            seatsByToken.delete(seat.token);
            if (seat.socket) releaseSocket(seat);
        }
        rooms.delete(room.game.id);
        Game.removeGame(room.game.id);
        logger.info(`Removed game ${room.game.id}`);
    };

    const newPlayerId = () => `p_${crypto.randomBytes(8).toString('hex')}`;

    const createSeat = (room, playerId) => {
        const seat = {
            room,
            playerId,
            token: crypto.randomBytes(32).toString('base64url'),
            socket: null,
            disconnectedAt: null,
            left: false,
            isBot: false,
            botSpeed: 'normal',
            botSkill: 'normal',
            misses: 0, // turns in a row the clock ran out on
            guest: null,
            wasPerson: false, // somebody sat here, even if a bot plays for them now
            accountId: null,
            cameAlong: false, // handed over with the game, and not back yet
            result: null // how saving the finished game went, for after a refresh
        };
        room.seats.set(playerId, seat);
        seatsByToken.set(seat.token, seat);
        return seat;
    };

    const player = (seat) => seat.room.game.getPlayerById(seat.playerId);
    const connectedSeats = (room) => [...room.seats.values()].filter(seat => seat.socket);
    const isHost = (seat) => !seat.room.isPublic && seat.room.game.gameCreator === seat.playerId;
    const isIdle = (seat) => seat.room.isPublic && seat.misses >= MISSES_ALLOWED;
    const isGone = (seat) => !seat.socket && !seat.isBot;

    const uniqueName = (game, name) => {
        const taken = new Set(game.players.map(p => p.name.toLowerCase()));
        if (!taken.has(name.toLowerCase())) return name;
        let number = 2;
        while (taken.has(`${name} ${number}`.toLowerCase())) number++;
        return `${name} ${number}`;
    };

    const addPlayer = (room, name) => {
        const { game } = room;
        const [joined] = game.initializePlayers([newPlayerId()], [uniqueName(game, name)]);
        game.players.push(joined);
        game.activePlayers.push(joined);
        return createSeat(room, joined.id);
    };

    const addBot = (room) => {
        const taken = room.game.players.map(p => p.name);
        const names = BOT_NAMES.filter(name => !taken.includes(name));
        const seat = addPlayer(room, names[crypto.randomInt(names.length)]);
        seat.isBot = true;
        seat.botSkill = room.solo ?? 'normal';
        player(seat).isBot = true;
    };

    const seatSocket = (seat, socket) => {
        const { room } = seat;
        // Nobody saw the clock while the game was empty, so start the turn again
        if (room.emptySince) resetTurn(room);
        room.emptySince = null;
        seat.socket = socket;
        seat.disconnectedAt = null;
        seat.misses = 0;
        seat.cameAlong = false;
        seat.wasPerson = true;
        seat.accountId = socket.data.accountId ?? seat.accountId;
        socket.data.seat = seat;
        player(seat).isConnected = true;
        socket.join(room.game.id);
        socket.emit('seatAssigned', { gameId: room.game.id, playerId: seat.playerId, token: seat.token });
        // The host may have left while nobody was there to take over
        const host = room.seats.get(room.game.gameCreator);
        if (!host || host.left) handOverHost(room);
    };

    const releaseSocket = (seat) => {
        const { socket, room } = seat;
        if (socket.data.seat === seat) socket.data.seat = null;
        socket.leave(room.game.id);
        seat.socket = null;
    };

    const vacate = (seat) => {
        if (seat.socket) releaseSocket(seat);
        seat.disconnectedAt = Date.now();
        const gone = player(seat);
        if (gone) gone.isConnected = false;
        if (connectedSeats(seat.room).length === 0) seat.room.emptySince = Date.now();
    };

    const dropSeat = (seat) => {
        const { room, playerId } = seat;
        const stays = (p) => p.id !== playerId;
        if (seat.socket) releaseSocket(seat);
        seatsByToken.delete(seat.token);
        room.seats.delete(playerId);
        room.game.players = room.game.players.filter(stays);
        room.game.activePlayers = room.game.activePlayers.filter(stays);
    };

    const handOverHost = (room) => {
        if (room.isPublic) return;
        const next = connectedSeats(room)[0];
        if (!next) return;
        room.game.gameCreator = next.playerId;
        io.to(room.game.id).emit('success', `${player(next).name} is now the host`);
    };

    // --- Telling players what happened ---

    const sendHand = (seat) => {
        if (seat.socket && seat.socket.data.seat === seat) {
            seat.socket.emit('handUpdate', seat.room.game.getPlayerHand(seat.playerId));
        }
    };

    const broadcast = (room) => {
        const { game } = room;
        // Hands go first, so nobody sees a new table with their old cards
        room.seats.forEach(sendHand);
        io.to(room.game.id).emit('gameUpdate', {
            ...room.game.getGameState(),
            trail: room.trail,
            isPublic: room.isPublic,
            solo: room.solo,
            startsIn: game.gameState === 'waiting' && room.startsAt ? Math.max(0, room.startsAt - Date.now()) : null,
            nextRoundIn: game.gameState === 'playing' && !game.roundInProgress && room.nextRoundAt ? Math.max(0, room.nextRoundAt - Date.now()) : null,
            turnSeconds: room.timer.enableTimer ? room.timer.timerDuration : 0,
            idle: [...room.seats.values()].filter(isIdle).map(seat => seat.playerId)
        });
    };

    const sendVotes = (room) => {
        const status = room.game.getPlayAgainVotingStatus();
        io.to(room.game.id).emit('playAgainVoteUpdate', {
            votedPlayers: status.votedPlayers,
            totalPlayers: status.totalPlayers,
            allVoted: status.allVoted,
            creatorVoted: status.creatorVoted,
            canStartGame: status.canStartGame,
            gameCreator: status.gameCreator
        });
    };

    const addToTrail = (room, move) => {
        room.trail = [...room.trail, { id: ++room.moves, ...move }].slice(-TRAIL_LENGTH);
    };

    const onGameEvent = (room, name, data) => {
        const { game } = room;
        const everyone = io.to(game.id);
        if (name === 'played') {
            addToTrail(room, {
                type: 'played',
                playerId: data.player.id,
                cards: data.cards.map(({ rank, suit }) => ({ rank, suit })),
                suit: data.suit,
                owed: data.owed,
                reversed: data.reversed,
                skipped: data.skipped.map(p => p.id)
            });
        } else if (name === 'drew') {
            addToTrail(room, { type: 'drew', playerId: data.player.id, count: data.count, penalty: data.penalty });
        } else if (name === 'playerSafe') {
            everyone.emit('playerSafe', {
                playerId: data.player.id,
                playerName: data.player.name,
                message: `${data.player.name} is safe!`
            });
        } else if (name === 'roundEnded') {
            room.nextRoundAt = Date.now() + data.nextRoundStartsIn * 1000;
            everyone.emit('roundEnded', data);
        } else if (name === 'roundStarted') {
            room.trail = [];
            everyone.emit('roundStarted', { round: data.round, message: `Round ${data.round} has started` });
            resetTurn(room);
            broadcast(room);
        } else if (name === 'tournamentFinished') {
            const winner = { id: game.tournamentWinner.id, name: game.tournamentWinner.name };
            // Bots are always up for another
            game.players.filter(p => p.isBot && p.isConnected).forEach(p => game.addPlayAgainVote(p.id));
            everyone.emit('tournamentFinished', {
                winner,
                winnerId: winner.id,
                stats: game.calculateTournamentStats(),
                message: `${winner.name} wins the tournament!`
            });
            if (!isPractice(room)) config.watch.count('finished');
            keepSaving(room, winner.id);
        }
    };

    // --- Results, for people with an account ---

    // Only games between people who met by chance count. Friends could hand each
    // other wins, and beating bots says little.
    const saveResults = async (room, winnerId) => {
        if (!config.accounts || !room.isPublic) return;
        const people = [...room.seats.values()].filter(seat => seat.wasPerson);
        const known = people.map(seat => seat.accountId).filter(Boolean);
        if (people.length < 2 || new Set(known.map(String)).size < known.length) return;

        const { game } = room;
        const rows = people.map(seat => ({
            playerId: seat.playerId,
            accountId: seat.accountId,
            // A bot may have won it for somebody who walked out
            won: seat.playerId === winnerId && !seat.left,
            people: people.length,
            players: game.players.length,
            rounds: game.currentRound
        }));
        const { claims, save } = config.accounts.prepareResults(rows);
        let saved = false;
        for (let tries = 0; !saved && tries < 3; tries++) {
            if (tries) await new Promise(resolve => setTimeout(resolve, config.resultRetryMs).unref());
            try {
                await save();
                saved = true;
            } catch (error) {
                logger.error(`The result of ${game.id} was not saved: ${error.name}`);
            }
        }
        for (const seat of people) {
            seat.result = { saved, claim: (saved && claims.get(seat.playerId)) || null };
            seat.socket?.emit('resultSaved', seat.result);
        }
    };

    const keepSaving = (room, winnerId) => {
        const save = saveResults(room, winnerId).finally(() => saving.delete(save));
        saving.add(save);
    };

    const isPractice = (room) => [...room.seats.values()].filter(seat => seat.wasPerson).length < 2 && !room.isPublic;

    // Bots stop playing once nobody is watching. If everyone was already out or
    // had walked out, the game still counts, and nobody won it.
    const saveUnfinished = (room) => {
        if (room.game.gameState !== 'playing') return;
        const isOut = (seat) => !seat.wasPerson || player(seat).isEliminated;
        if (!isPractice(room)) config.watch.count([...room.seats.values()].every(isOut) ? 'finished' : 'abandoned');
        const isDone = (seat) => !seat.wasPerson || seat.left || player(seat).isEliminated;
        if ([...room.seats.values()].every(isDone)) keepSaving(room, null);
    };

    // --- Turn clock ---

    // Time to see the last play land before it is anyone's turn to think
    const watchMs = (room) => {
        const lastMove = room.trail.at(-1);
        return lastMove?.type === 'played' ? config.showPlayMs(lastMove.cards.length) : 0;
    };

    // Everyone at the table can choose, and the slowest choice wins. Bots get
    // one step quicker once every person is out of the round.
    const botDelay = (room) => {
        const speeds = ['slow', 'normal', 'fast'];
        const people = connectedSeats(room);
        const slowest = people.length ? Math.min(...people.map(seat => speeds.indexOf(seat.botSpeed))) : 1;
        const inRound = room.game.playersInRound();
        const watching = !people.some(seat => inRound.some(p => p.id === seat.playerId));
        const [least, most] = config.botMoveMs[speeds[Math.min(2, slowest + (watching ? 1 : 0))]];
        return crypto.randomInt(least, most + 1) + watchMs(room);
    };

    const resetTurn = (room) => {
        room.turnStartedAt = Date.now();
        room.turnPlayerId = room.game.getCurrentPlayer()?.id ?? null;
        room.botDelay = botDelay(room);
        clearTimeout(room.botTimer);
        if (room.seats.get(room.turnPlayerId)?.isBot) {
            // The ticker alone would make bots move on whole seconds, like a metronome
            room.botTimer = setTimeout(() => updateRoom(room), room.botDelay + 5);
            room.botTimer.unref();
        }
        sendClock(room);
    };

    // When the server should step in for the current player, or null for never
    const turnDeadline = (room) => {
        const seat = room.seats.get(room.turnPlayerId);
        const limits = [];
        if (room.timer.enableTimer) limits.push(room.turnStartedAt + watchMs(room) + room.timer.timerDuration * 1000);
        if (seat.isBot) {
            limits.push(room.turnStartedAt + room.botDelay);
        } else if (seat.socket && isIdle(seat)) {
            limits.push(room.turnStartedAt + config.absentMoveMs);
        } else if (!seat.socket) {
            const graceEnds = seat.left ? 0 : seat.disconnectedAt + config.absentGraceMs;
            limits.push(Math.max(graceEnds, room.turnStartedAt + config.absentMoveMs));
        }
        return limits.length ? Math.min(...limits) : null;
    };

    const isBeingPlayed = (room) => room.game.gameState === 'playing' && room.game.roundInProgress && room.turnPlayerId;

    const sendClock = (room) => {
        if (!isBeingPlayed(room)) return;
        // How long a bot will think is nobody's business
        const deadline = room.seats.get(room.turnPlayerId).isBot ? null : turnDeadline(room);
        const secondsLeft = deadline === null ? null : Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
        const timeLeft = secondsLeft !== null && room.timer.enableTimer ? Math.min(room.timer.timerDuration, secondsLeft) : secondsLeft;
        const isWarning = timeLeft !== null && timeLeft <= room.timer.timerWarningTime;
        io.to(room.game.id).emit('timerUpdate', { timeLeft, isWarning, total: room.timer.timerDuration });
    };

    // Call after anything that may have moved the game on
    const afterMove = (room, { played = false } = {}) => {
        const current = room.game.getCurrentPlayer()?.id ?? null;
        if (played || current !== room.turnPlayerId) resetTurn(room);
        broadcast(room);
    };

    const stepInFor = (room) => {
        const { game } = room;
        const { id, name } = game.getCurrentPlayer();
        const seat = room.seats.get(id);
        const playForThem = !seat.socket || isIdle(seat);
        const { played, drew } = playForThem ? playTurn(game, id, seat.botSkill) : forfeitTurn(game, id);
        if (!playForThem) seat.misses++;

        const everyone = io.to(game.id);
        if (drew) everyone.emit('playerDrewCards', { playerName: name, cardCount: drew });
        if (played) everyone.emit('cardPlayed', { playerName: name, playerId: id, message: played.message });
        else everyone.emit('playerPassedTurn', { playerName: name });
        afterMove(room, { played: true });
    };

    const begin = (room) => {
        const { game } = room;
        const gone = [...room.seats.values()].filter(isGone);
        // Check first, or a failed start would cost them their place
        if (game.players.length - gone.length < 2) return { success: false, error: 'Wait for one more player, or add a bot' };
        gone.forEach(dropSeat);
        const result = game.startGame(config.pickFirst(game.players.length));
        if (result.success) {
            const bots = game.players.filter(p => p.isBot).length;
            config.watch.count(isPractice(room) ? 'practice' : 'started');
            logger.info(`Game ${game.id} started with ${game.players.length} players, ${bots} of them bots`);
            resetTurn(room);
        }
        broadcast(room);
        return result;
    };

    const beginPublic = (room) => {
        [...room.seats.values()].filter(isGone).forEach(dropSeat);
        while (room.game.players.length < MAX_PLAYERS) addBot(room);
        begin(room);
    };

    const tickRoom = (room, now) => {
        const { game } = room;

        if (connectedSeats(room).length === 0) {
            if (now - room.emptySince >= config.emptyGameTtlMs) {
                saveUnfinished(room);
                removeRoom(room);
            }
            return; // paused until somebody comes back
        }
        if (room.isPublic && game.gameState === 'waiting' && now >= room.startsAt) return beginPublic(room);

        const goneFor = (ms) => [...room.seats.values()]
            .filter(seat => isGone(seat) && (seat.left || now - seat.disconnectedAt >= ms));
        let changed = false;
        if (goneFor(config.absentGraceMs).some(isHost)) {
            handOverHost(room);
            changed = true;
        }
        const abandoned = game.gameState === 'waiting' ? goneFor(config.lobbyGraceMs) : [];
        if (abandoned.length) {
            abandoned.forEach(dropSeat);
            changed = true;
        }
        if (changed) broadcast(room);

        if (!isBeingPlayed(room)) return;
        const deadline = turnDeadline(room);
        if (deadline !== null && now >= deadline) stepInFor(room);
        else sendClock(room);
    };

    const updateRoom = (room) => {
        try {
            tickRoom(room, Date.now());
        } catch (error) {
            logger.error(`Game ${room.game.id} failed to update:`, error);
        }
    };

    // --- Moving to another server ---

    const packRoom = (room) => Buffer.from(JSON.stringify({
        game: room.game.toData(),
        isPublic: room.isPublic,
        solo: room.solo,
        timer: room.timer,
        trail: room.trail,
        moves: room.moves,
        nextRoundAt: room.nextRoundAt,
        seats: [...room.seats.values()].map(({ playerId, token, left, isBot, botSpeed, botSkill, misses, guest, wasPerson, accountId, result }) => (
            { playerId, token, left, isBot, botSpeed, botSkill, misses, guest, wasPerson, accountId: accountId && String(accountId), result }
        ))
    }), 'utf8');

    // Paused, like any game with nobody connected, until the first player is back
    const unpackRoom = (data) => {
        const { game: gameData, seats, isPublic, ...rest } = JSON.parse(Buffer.from(data).toString('utf8'));
        const game = Game.fromData(gameData);
        const room = createRoom(game, { isPublic });
        const now = Date.now();
        Object.assign(room, rest, { emptySince: now, startsAt: isPublic ? now + config.resumeMs : null });
        for (const { playerId, token, accountId, ...saved } of seats) {
            const seat = createSeat(room, playerId);
            seatsByToken.delete(seat.token);
            Object.assign(seat, saved, { token, disconnectedAt: now, cameAlong: true, accountId: accountId && config.accounts ? config.accounts.idFrom(accountId) : null });
            if (!seat.left) seatsByToken.set(token, seat);
            if (!seat.isBot) player(seat).isConnected = false;
        }
        room.turnPlayerId = game.getCurrentPlayer()?.id ?? null;
        if (game.gameState === 'playing' && !game.roundInProgress) {
            const wait = Math.max(3000, room.nextRoundAt - now);
            room.nextRoundAt = now + wait;
            game.scheduleNextRound(wait);
        }
    };

    config.handover?.start(unpackRoom);

    const ticker = setInterval(() => [...rooms.values()].forEach(updateRoom), config.tickMs);

    // --- Player actions ---

    io.on('connection', (socket) => {
        const address = config.addressOf(socket.request);
        if (address) {
            const open = (connections.get(address) ?? 0) + 1;
            connections.set(address, open);
            socket.on('disconnect', () => {
                const left = connections.get(address) - 1;
                if (left) connections.set(address, left);
                else connections.delete(address);
            });
            if (open > config.maxConnectionsEach) return socket.disconnect(true);
        }

        const events = new RateLimiter(config.eventBurst, config.eventsPerSecond);
        const chats = new RateLimiter(5, 0.5);
        const wrongCodes = networkLimiter('wrongCodes', address, 10, 0.1); // too slow to guess your way into a private room
        const reports = networkLimiter('reports', address, 5, 0.02);
        const signIns = networkLimiter('signIns', address, 5, 0.1); // each one asks the database
        const unknownRejoins = networkLimiter('rejoin', address, 10, 0.2); // limits handover DB waits on invalid tokens
        let ignored = 0;
        let authSeq = 0;
        const creations = networkLimiter('creations', address, 3, 1000 / Math.max(1, config.createCooldownMs)); // enough to change your mind
        const fail = (message) => socket.emit('error', message);

        const on = (event, handler) => {
            socket.on(event, (data) => {
                if (stopping) return; // the next server will show them where they were
                if (!events.allow()) {
                    if (++ignored === 1) fail('Slow down a little');
                    if (ignored > 200) socket.disconnect(true);
                    return;
                }
                ignored = 0;
                const failed = (error) => {
                    logger.error(`Error handling ${event}:`, error);
                    fail('Something went wrong. Please try again.');
                };
                try {
                    handler(data && typeof data === 'object' ? data : {}, data)?.catch?.(failed);
                } catch (error) {
                    failed(error);
                }
            });
        };

        // For actions that need a seat. The socket's own seat decides which
        // player and game are affected, never the data it sends.
        const onSeated = (event, handler) => on(event, (data, raw) => {
            const { seat } = socket.data;
            if (!seat) return fail('You are not in a game');
            if (data.gameId && data.gameId !== seat.room.game.id) return fail('You are not part of this game');
            return handler(seat, seat.room, data, raw);
        });

        // Checks what every way into a game has in common
        const nameFor = (data) => {
            const name = cleanName(data.playerName);
            if (!name) return fail('Player name is required') && null;
            if (!isDecent(name)) return fail('Please pick a different name') && null;
            if (socket.data.seat) return fail('Leave your current game first') && null;
            return name;
        };

        const mayCreate = () => {
            if (rooms.size >= config.maxGames) {
                config.watch.count('full');
                return fail('The server is full right now. Please try again soon.') && false;
            }
            if (address && [...rooms.values()].filter(room => room.address === address).length >= config.maxGamesEach) {
                return fail('There are too many open games on your network. Please finish one first.') && false;
            }
            if (!creations.allow()) return fail('Please wait a moment before creating another game') && false;
            return true;
        };

        const openRoom = (name, options) => {
            const playerId = newPlayerId();
            const room = createRoom(new Game([playerId], [name], playerId), { ...options, address });
            logger.info(`${room.isPublic ? 'Public game' : 'Game'} ${room.game.id} created`);
            return createSeat(room, playerId);
        };

        const say = (seat, text) => {
            if (!text) return;
            if (!chats.allow()) return fail('You are sending messages too quickly');
            io.to(seat.room.game.id).emit('said', { playerId: seat.playerId, name: player(seat).name, text });
        };

        const onHost = (event, handler) => onSeated(event, (seat, room, data) => {
            if (!isHost(seat)) return fail('Only the host can do that');
            return handler(seat, room, data);
        });

        // Playing never waits for this: a seat taken meanwhile gets the account too
        on('signIn', async (data) => {
            if (!config.accounts || !signIns.allow()) return;
            const seq = ++authSeq;
            try {
                const account = await config.accounts.find(data.session);
                if (seq !== authSeq || !socket.connected) return;
                socket.data.accountId = account?._id ?? null;
                if (account && socket.data.seat) socket.data.seat.accountId = account._id;
            } catch (error) {
                logger.error(`Could not look up an account: ${error.name}`);
            }
        });

        on('signOut', () => {
            authSeq++;
            socket.data.accountId = null;
            if (socket.data.seat) socket.data.seat.accountId = null;
        });

        on('createGame', (data) => {
            const name = nameFor(data);
            if (!name || !mayCreate()) return;
            const seat = openRoom(name);
            const { room } = seat;
            if (data.timerSettings) room.timer = cleanTimerSettings(data.timerSettings);
            seatSocket(seat, socket);
            // Against bots only, so there is nobody to wait for
            if (data.practice === true) {
                const { bots, skill } = cleanSolo(data);
                room.solo = skill;
                while (room.game.players.length < bots + 1) addBot(room);
                begin(room);
            } else broadcast(room);
        });

        on('quickPlay', (data) => {
            const name = nameFor(data);
            if (!name) return;
            const guest = cleanGuest(data.guest);
            const wait = guest ? leavers.secondsToWait(guest) : 0;
            if (wait) return fail(`You left your last few games early. You can play again in ${wait > 60 ? `${Math.ceil(wait / 60)} minutes` : `${wait} seconds`}.`);

            const open = [...rooms.values()].find(room => room.isPublic && room.game.gameState === 'waiting'
                && !room.emptySince && room.game.players.length < MAX_PLAYERS);
            if (!open && !mayCreate()) return;
            const seat = open ? addPlayer(open, name) : openRoom(name, { isPublic: true });
            const { room } = seat;
            seat.guest = guest;
            seatSocket(seat, socket);
            if (connectedSeats(room).length === MAX_PLAYERS) beginPublic(room);
            else broadcast(room);
        });

        on('joinGame', (data) => {
            const name = nameFor(data);
            if (!name) return;
            const code = cleanCode(data.gameId);
            if (!code) return fail('Enter a game code');
            const room = rooms.get(code);
            if (!room || room.isPublic) return fail(wrongCodes.allow() ? 'No game has that code' : 'Too many wrong codes. Please wait a little.');
            const { game } = room;
            if (game.gameState !== 'waiting') return fail('Game has already started');
            if (game.players.length >= MAX_PLAYERS) return fail(`Game is full (maximum ${MAX_PLAYERS} players)`);

            seatSocket(addPlayer(room, name), socket);
            broadcast(room);
        });

        on('rejoin', async (data) => {
            const find = () => (typeof data.token === 'string' ? seatsByToken.get(data.token) : null);
            if (config.handover && !find()) {
                if (!unknownRejoins.allow()) return socket.emit('rejoinFailed', { reason: 'gone' });
                await config.handover.waitFor(find);
                if (!socket.connected || stopping) return;
            }
            const seat = find();
            if (!seat) return socket.emit('rejoinFailed', { reason: 'gone' });
            if (seat.socket === socket) return;
            if (seat.socket && data.onlyIfVacant) return socket.emit('rejoinFailed', { reason: 'inUse' });

            if (socket.data.seat) vacate(socket.data.seat);
            if (seat.socket) {
                const previous = seat.socket;
                releaseSocket(seat);
                previous.emit('seatTaken');
            }
            const { cameAlong } = seat;
            seatSocket(seat, socket);
            if (!cameAlong) socket.to(seat.room.game.id).emit('playerReconnected', { playerName: player(seat).name });
            broadcast(seat.room);
            sendClock(seat.room);
            if (seat.room.game.gameState === 'finished') {
                sendVotes(seat.room);
                if (seat.result) socket.emit('resultSaved', seat.result);
            }
        });

        onSeated('leaveGame', (seat, room) => {
            const { name } = player(seat);
            const wasHost = isHost(seat);
            const stillIn = room.game.gameState === 'playing' && !player(seat).isEliminated;
            const othersAffected = connectedSeats(room).length > 1;
            if (room.isPublic && stillIn && othersAffected && seat.guest) leavers.add(seat.guest);
            socket.to(room.game.id).emit('success', stillIn ? `${name} left, so a bot is playing for them` : `${name} left the game`);
            seatsByToken.delete(seat.token);
            seat.left = true;
            if (room.game.gameState === 'waiting') dropSeat(seat);
            else {
                vacate(seat);
                seat.isBot = true;
                player(seat).isBot = true;
                if (room.turnPlayerId === seat.playerId) resetTurn(room);
            }
            socket.emit('leftGame');

            if (connectedSeats(room).length === 0) {
                // Keep it only if somebody who dropped out could still return
                if ([...room.seats.values()].every(s => s.left || s.isBot)) {
                    saveUnfinished(room);
                    removeRoom(room);
                } else room.emptySince = room.emptySince ?? Date.now();
                return;
            }
            if (wasHost) handOverHost(room);
            broadcast(room);
            if (room.game.gameState === 'finished') sendVotes(room);
        });

        onHost('startGame', (seat, room, data) => {
            const { game } = room;
            if (game.gameState !== 'waiting') return fail('Game has already started');
            if (data.timerSettings) room.timer = cleanTimerSettings(data.timerSettings);
            const result = begin(room);
            if (!result.success) fail(result.error);
        });

        onHost('addBot', (seat, room) => {
            if (room.game.gameState !== 'waiting') return fail('Game has already started');
            if (room.game.players.length >= MAX_PLAYERS) return fail(`Game is full (maximum ${MAX_PLAYERS} players)`);
            addBot(room);
            broadcast(room);
        });

        // Takes out a bot, or a person the host does not want
        onHost('removePlayer', (seat, room, data) => {
            const target = room.seats.get(data.playerId);
            if (room.game.gameState !== 'waiting' || !target || target === seat) return fail('That player cannot be removed');
            const { socket: theirs } = target;
            dropSeat(target);
            if (theirs) theirs.emit('removed');
            broadcast(room);
        });

        onSeated('botSpeed', (seat, room, data) => {
            if (typeof data.speed === 'string' && Object.hasOwn(config.botMoveMs, data.speed)) seat.botSpeed = data.speed;
        });

        // Somebody the bot was covering for is at the table again
        onSeated('imBack', (seat, room) => {
            const wasIdle = isIdle(seat);
            seat.misses = 0;
            if (!wasIdle) return;
            if (room.turnPlayerId === seat.playerId) resetTurn(room);
            broadcast(room);
        });

        onHost('updateTimerSettings', (seat, room, data) => {
            room.timer = cleanTimerSettings(data.timerSettings);
            if (isBeingPlayed(room)) resetTurn(room);
            broadcast(room);
            socket.emit('success', 'Timer settings updated');
        });

        onSeated('playCard', (seat, room, data) => {
            const cards = cleanCards(data.cards);
            if (!cards) return fail('No cards specified');
            const { name } = player(seat);
            const result = room.game.playCard(seat.playerId, cards, data.declaredSuit);
            if (!result.success) return fail(result.error);
            seat.misses = 0;
            socket.to(room.game.id).emit('cardPlayed', { playerName: name, playerId: seat.playerId, message: result.message });
            afterMove(room, { played: true });
        });

        onSeated('drawCard', (seat, room) => {
            const result = room.game.drawCards(seat.playerId);
            if (!result.success) return fail(result.error);
            seat.misses = 0;
            socket.emit('drawComplete', {
                success: true,
                drawnCards: result.drawnCards,
                playableDrawnCards: result.playableDrawnCards,
                canPlayDrawnCard: result.canPlayDrawnCard,
                fromSpecialCard: result.fromSpecialCard
            });
            socket.to(room.game.id).emit('playerDrewCards', {
                playerName: player(seat).name,
                cardCount: result.drawnCards.length,
                fromPenalty: result.fromSpecialCard
            });
            if (result.newDeckAdded) io.to(room.game.id).emit('newDeckAdded', { message: result.newDeckMessage });
            afterMove(room);
        });

        onSeated('passTurnAfterDraw', (seat, room) => {
            const result = room.game.passTurnAfterDraw(seat.playerId);
            if (!result.success) return fail(result.error);
            socket.to(room.game.id).emit('playerPassedTurn', { playerName: player(seat).name });
            afterMove(room);
        });

        onSeated('startNextRound', (seat, room) => {
            const { game } = room;
            if (game.gameState !== 'playing') return fail('There is no round to start');
            if (game.roundInProgress) return;
            const result = game.manualStartNextRound(seat.playerId);
            if (!result.success) return fail(result.error);
            onGameEvent(room, 'roundStarted', { round: game.currentRound });
        });

        // Alone with bots and out of cards or out of the game: no need to watch.
        // Plays on to the next round this player is in, or to the end.
        // Yields to the event loop between small batches so one game cannot stall the server.
        onSeated('skipAhead', (seat, room) => {
            const { game } = room;
            const { isSafe, isEliminated } = player(seat);
            if (!room.solo || game.gameState !== 'playing' || !(isEliminated || (isSafe && game.roundInProgress))) return;
            if (room.skipping) return;
            room.skipping = true;
            const until = Date.now() + SKIP_MS;
            const step = () => {
                try {
                    if (stopping || !rooms.has(game.id)) {
                        room.skipping = false;
                        return;
                    }
                    let turns = 0;
                    while (turns < 5 && Date.now() < until && game.gameState === 'playing') {
                        if (!game.roundInProgress) {
                            if (!isEliminated) break;
                            game.startNextRound();
                            room.trail = [];
                        }
                        const current = game.getCurrentPlayer();
                        if (!current) break;
                        playTurn(game, current.id, room.seats.get(current.id).botSkill);
                        turns++;
                    }
                    const keepGoing = turns === 5 && Date.now() < until && game.gameState === 'playing' && (game.roundInProgress || isEliminated);
                    if (keepGoing) {
                        setImmediate(step);
                    } else {
                        room.skipping = false;
                        afterMove(room, { played: true });
                    }
                } catch (error) {
                    room.skipping = false;
                    logger.error(`Error skipping ahead in ${game.id}:`, error);
                }
            };
            step();
        });

        onSeated('votePlayAgain', (seat, room) => {
            if (room.isPublic) return fail('Use Play now to find another game');
            if (room.game.gameState !== 'finished') return fail('The game is not over yet');
            const result = room.game.addPlayAgainVote(seat.playerId);
            if (!result.success) return fail(result.error);
            sendVotes(room);
        });

        onSeated('removePlayAgainVote', (seat, room) => {
            if (room.game.gameState !== 'finished') return;
            room.game.removePlayAgainVote(seat.playerId);
            sendVotes(room);
        });

        onHost('startNewGame', (seat, room) => {
            const { game } = room;
            if (game.gameState !== 'finished') return fail('The game is not over yet');
            if (!game.getPlayAgainVotingStatus().canStartGame) return fail('Waiting for everyone to vote');
            const result = game.resetForNewGame();
            if (!result.success) return fail(result.error);
            room.trail = [];
            config.watch.count(isPractice(room) ? 'practice' : 'started');
            // Players who had gone are not dealt in, so their seats go too
            [...room.seats.values()].filter(s => !player(s)).forEach(dropSeat);
            resetTurn(room);
            broadcast(room);
            io.to(game.id).emit('newGameStarted', {
                message: 'A new game has started!',
                playerCount: game.players.length,
                startedBy: player(seat).name
            });
        });

        onSeated('chat message', (seat, room, data, raw) => {
            if (room.isPublic) return fail('Only set phrases can be sent in this game');
            say(seat, cleanChat(raw));
        });

        onSeated('phrase', (seat, room, data, raw) => {
            say(seat, Number.isInteger(raw) ? PHRASES[raw] : null);
        });

        // There is nobody to act on these yet, so they go in the log for review
        onSeated('report', (seat, room, data) => {
            const target = room.seats.get(data.playerId);
            if (!target || target === seat || target.isBot || !reports.allow()) return;
            logger.warn(`Name reported in ${room.game.id}: ${JSON.stringify(player(target).name)}`);
            socket.emit('success', 'Thanks. The name has been reported.');
        });

        socket.on('disconnect', () => {
            const affected = [...rooms.values()].flatMap(room => [...room.seats.values()]).filter(seat => seat.socket === socket);
            for (const seat of affected) {
                vacate(seat);
                io.to(seat.room.game.id).emit('playerDisconnected', { playerName: player(seat)?.name });
                broadcast(seat.room);
                if (seat.room.game.gameState === 'finished') sendVotes(seat.room);
            }
        });

        if (config.debugEvents) {
            require('./debugEvents')({ on, onSeated, fail, socket, createRoom, createSeat, seatSocket, newPlayerId, resetTurn, broadcast });
        }

        socket.emit('welcome', { accounts: Boolean(config.accounts) });
    });

    return {
        rooms,
        // Passes every game on, or ends them if there is nowhere to leave them
        close: async ({ handOver = true } = {}) => {
            stopping = true;
            clearInterval(ticker);
            if (config.handover && handOver) {
                try {
                    await config.handover.stop();
                    // Bots and timers must not move on once a game is packed
                    for (const room of rooms.values()) {
                        clearTimeout(room.botTimer);
                        clearTimeout(room.game.nextRoundTimer);
                    }
                    await Promise.race([Promise.allSettled([...saving]), new Promise(resolve => setTimeout(resolve, 3000).unref())]);
                    await config.handover.leave([...rooms.values()].map(packRoom));
                } catch (error) {
                    logger.error('The games could not be handed over:', error);
                }
            }
            [...rooms.values()].forEach(removeRoom);
        }
    };
};

module.exports = attachGameServer;
