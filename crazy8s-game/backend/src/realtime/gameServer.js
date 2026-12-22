const crypto = require('crypto');
const Game = require('../models/game');
const logger = require('../utils/logger');
const { playTurn, forfeitTurn } = require('./autoPlayer');
const { cleanName, cleanChat, cleanTimerSettings, cleanCards, RateLimiter } = require('./input');

const MAX_PLAYERS = 4;
const TRAIL_LENGTH = 6; // recent moves shown to players

const DEFAULTS = {
    tickMs: 1000,
    absentGraceMs: 20 * 1000, // how long a dropped player has before the server plays for them
    lobbyGraceMs: 60 * 1000, // how long a dropped player keeps their place before the game starts
    absentMoveMs: 2500, // pause before each move the server makes for them
    emptyGameTtlMs: 10 * 60 * 1000, // how long a game with nobody connected is kept
    createCooldownMs: 2000,
    maxGames: 500,
    eventBurst: 30, // events one connection may send at once...
    eventsPerSecond: 10, // ...and how fast that allowance refills
    debugEvents: false
};

/**
 * Runs games over Socket.IO.
 *
 * Each player holds a seat. Its playerId is public. Its token is secret, known
 * only to that player's browser, and is the only way back into the seat.
 */
const attachGameServer = (io, options = {}) => {
    const config = { ...DEFAULTS, ...options };
    const rooms = new Map(); // gameId -> { game, seats, timer, turnStartedAt, turnPlayerId, emptySince }
    const seatsByToken = new Map(); // token -> seat

    // --- Rooms and seats ---

    const createRoom = (game) => {
        const room = {
            game,
            seats: new Map(),
            timer: cleanTimerSettings(),
            trail: [],
            moves: 0,
            turnStartedAt: Date.now(),
            turnPlayerId: null,
            emptySince: null
        };
        rooms.set(game.id, room);
        Game.addGame(game);
        game.onEvent = (name, data) => onGameEvent(room, name, data);
        return room;
    };

    const removeRoom = (room) => {
        clearTimeout(room.game.nextRoundTimer);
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
            left: false
        };
        room.seats.set(playerId, seat);
        seatsByToken.set(seat.token, seat);
        return seat;
    };

    const player = (seat) => seat.room.game.getPlayerById(seat.playerId);
    const connectedSeats = (room) => [...room.seats.values()].filter(seat => seat.socket);
    const isHost = (seat) => seat.room.game.gameCreator === seat.playerId;

    const seatSocket = (seat, socket) => {
        const { room } = seat;
        // Nobody saw the clock while the game was empty, so start the turn again
        if (room.emptySince) resetTurn(room);
        room.emptySince = null;
        seat.socket = socket;
        seat.disconnectedAt = null;
        socket.data.seat = seat;
        player(seat).isConnected = true;
        socket.join(room.game.id);
        socket.emit('seatAssigned', { gameId: room.game.id, playerId: seat.playerId, token: seat.token });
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
        io.to(room.game.id).emit('gameUpdate', { ...room.game.getGameState(), trail: room.trail });
        room.seats.forEach(sendHand);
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
            everyone.emit('roundEnded', data);
        } else if (name === 'roundStarted') {
            room.trail = [];
            everyone.emit('roundStarted', { round: data.round, message: `Round ${data.round} has started` });
            resetTurn(room);
            broadcast(room);
        } else if (name === 'tournamentFinished') {
            const winner = { id: game.tournamentWinner.id, name: game.tournamentWinner.name };
            everyone.emit('tournamentFinished', {
                winner,
                winnerId: winner.id,
                stats: game.calculateTournamentStats(),
                message: `${winner.name} wins the tournament!`
            });
        }
    };

    // --- Turn clock ---

    const resetTurn = (room) => {
        room.turnStartedAt = Date.now();
        room.turnPlayerId = room.game.getCurrentPlayer()?.id ?? null;
        sendClock(room);
    };

    // When the server should step in for the current player, or null for never
    const turnDeadline = (room) => {
        const seat = room.seats.get(room.turnPlayerId);
        const limits = [];
        if (room.timer.enableTimer) limits.push(room.turnStartedAt + room.timer.timerDuration * 1000);
        if (!seat.socket) {
            const graceEnds = seat.left ? 0 : seat.disconnectedAt + config.absentGraceMs;
            limits.push(Math.max(graceEnds, room.turnStartedAt + config.absentMoveMs));
        }
        return limits.length ? Math.min(...limits) : null;
    };

    const isBeingPlayed = (room) => room.game.gameState === 'playing' && room.game.roundInProgress && room.turnPlayerId;

    const sendClock = (room) => {
        if (!isBeingPlayed(room)) return;
        const deadline = turnDeadline(room);
        const timeLeft = deadline === null ? null : Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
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
        const absent = !room.seats.get(id).socket;
        const { played, drew } = absent ? playTurn(game, id) : forfeitTurn(game, id);

        const everyone = io.to(game.id);
        if (drew) everyone.emit('playerDrewCards', { playerName: name, cardCount: drew });
        if (played) everyone.emit('cardPlayed', { playerName: name, playerId: id, message: played.message });
        else everyone.emit('playerPassedTurn', { playerName: name });
        afterMove(room, { played: true });
    };

    const tickRoom = (room, now) => {
        const { game } = room;

        if (connectedSeats(room).length === 0) {
            if (now - room.emptySince >= config.emptyGameTtlMs) removeRoom(room);
            return; // paused until somebody comes back
        }

        const goneFor = (ms) => [...room.seats.values()]
            .filter(seat => !seat.socket && (seat.left || now - seat.disconnectedAt >= ms));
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

    const ticker = setInterval(() => {
        const now = Date.now();
        for (const room of [...rooms.values()]) {
            try {
                tickRoom(room, now);
            } catch (error) {
                logger.error(`Game ${room.game.id} failed to update:`, error);
            }
        }
    }, config.tickMs);

    // --- Player actions ---

    const uniqueName = (game, name) => {
        const taken = new Set(game.players.map(p => p.name.toLowerCase()));
        if (!taken.has(name.toLowerCase())) return name;
        let number = 2;
        while (taken.has(`${name} ${number}`.toLowerCase())) number++;
        return `${name} ${number}`;
    };

    io.on('connection', (socket) => {
        const events = new RateLimiter(config.eventBurst, config.eventsPerSecond);
        const chats = new RateLimiter(5, 0.5);
        let ignored = 0;
        let lastCreated = 0;
        const fail = (message) => socket.emit('error', message);

        const on = (event, handler) => {
            socket.on(event, (data) => {
                if (!events.allow()) {
                    if (++ignored === 1) fail('Slow down a little');
                    if (ignored > 200) socket.disconnect(true);
                    return;
                }
                ignored = 0;
                try {
                    handler(data && typeof data === 'object' ? data : {}, data);
                } catch (error) {
                    logger.error(`Error handling ${event}:`, error);
                    fail('Something went wrong. Please try again.');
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

        const onHost = (event, handler) => onSeated(event, (seat, room, data) => {
            if (!isHost(seat)) return fail('Only the host can do that');
            return handler(seat, room, data);
        });

        on('createGame', (data) => {
            const name = cleanName(data.playerName);
            if (!name) return fail('Player name is required');
            if (socket.data.seat) return fail('Leave your current game first');
            if (Date.now() - lastCreated < config.createCooldownMs) return fail('Please wait a moment before creating another game');
            if (rooms.size >= config.maxGames) return fail('The server is full right now. Please try again soon.');
            lastCreated = Date.now();

            const playerId = newPlayerId();
            const room = createRoom(new Game([playerId], [name], playerId));
            seatSocket(createSeat(room, playerId), socket);
            logger.info(`Game ${room.game.id} created`);
            broadcast(room);
        });

        on('joinGame', (data) => {
            const name = cleanName(data.playerName);
            if (!name || typeof data.gameId !== 'string') return fail('Game ID and player name are required');
            if (socket.data.seat) return fail('Leave your current game first');
            const room = rooms.get(data.gameId.trim());
            if (!room) return fail('Game not found');
            const { game } = room;
            if (game.gameState !== 'waiting') return fail('Game has already started');
            if (game.players.length >= MAX_PLAYERS) return fail(`Game is full (maximum ${MAX_PLAYERS} players)`);

            const playerId = newPlayerId();
            const [joined] = game.initializePlayers([playerId], [uniqueName(game, name)]);
            game.players.push(joined);
            game.activePlayers.push(joined);
            seatSocket(createSeat(room, playerId), socket);
            broadcast(room);
        });

        on('rejoin', (data) => {
            const seat = typeof data.token === 'string' ? seatsByToken.get(data.token) : null;
            if (!seat) return socket.emit('rejoinFailed', { reason: 'gone' });
            if (seat.socket === socket) return;
            if (seat.socket && data.onlyIfVacant) return socket.emit('rejoinFailed', { reason: 'inUse' });

            if (socket.data.seat) vacate(socket.data.seat);
            if (seat.socket) {
                const previous = seat.socket;
                releaseSocket(seat);
                previous.emit('seatTaken');
            }
            seatSocket(seat, socket);
            socket.to(seat.room.game.id).emit('playerReconnected', { playerName: player(seat).name });
            broadcast(seat.room);
            sendClock(seat.room);
            if (seat.room.game.gameState === 'finished') sendVotes(seat.room);
        });

        onSeated('leaveGame', (seat, room) => {
            const { name } = player(seat);
            const wasHost = isHost(seat);
            socket.to(room.game.id).emit('success', `${name} left the game`);
            seatsByToken.delete(seat.token);
            seat.left = true;
            if (room.game.gameState === 'waiting') dropSeat(seat);
            else vacate(seat);
            socket.emit('leftGame');

            if (connectedSeats(room).length === 0) {
                // Keep it only if somebody who dropped out could still return
                if ([...room.seats.values()].every(s => s.left)) removeRoom(room);
                else room.emptySince = room.emptySince ?? Date.now();
                return;
            }
            if (wasHost) handOverHost(room);
            broadcast(room);
            if (room.game.gameState === 'finished') sendVotes(room);
        });

        onHost('startGame', (seat, room, data) => {
            const { game } = room;
            if (game.gameState !== 'waiting') return fail('Game has already started');
            [...room.seats.values()].filter(s => !s.socket).forEach(dropSeat);
            const result = game.startGame();
            if (!result.success) {
                broadcast(room);
                return fail(result.error);
            }
            if (data.timerSettings) room.timer = cleanTimerSettings(data.timerSettings);
            logger.info(`Game ${game.id} started with ${game.players.length} players`);
            resetTurn(room);
            broadcast(room);
        });

        onHost('updateTimerSettings', (seat, room, data) => {
            room.timer = cleanTimerSettings(data.timerSettings);
            if (isBeingPlayed(room)) resetTurn(room);
            socket.emit('success', 'Timer settings updated');
        });

        onSeated('playCard', (seat, room, data) => {
            const cards = cleanCards(data.cards);
            if (!cards) return fail('No cards specified');
            const { name } = player(seat);
            const result = room.game.playCard(seat.playerId, cards, data.declaredSuit);
            if (!result.success) return fail(result.error);
            socket.to(room.game.id).emit('cardPlayed', { playerName: name, playerId: seat.playerId, message: result.message });
            afterMove(room, { played: true });
        });

        onSeated('drawCard', (seat, room) => {
            const result = room.game.drawCards(seat.playerId);
            if (!result.success) return fail(result.error);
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

        onSeated('votePlayAgain', (seat, room) => {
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
            const message = cleanChat(raw);
            if (!message) return;
            if (!chats.allow()) return fail('You are sending messages too quickly');
            io.to(room.game.id).emit('chat message', `${player(seat).name}: ${message}`);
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

        socket.emit('connect_success', { socketId: socket.id });
    });

    return {
        rooms,
        close: () => {
            clearInterval(ticker);
            [...rooms.values()].forEach(removeRoom);
        }
    };
};

module.exports = attachGameServer;
