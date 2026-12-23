// Engine rules that a full tournament depends on, using the real deck.
const Game = require('../src/models/game');

const SUITS = ['Hearts', 'Diamonds', 'Clubs', 'Spades'];
let nextId = 0;
const card = (rank, suit) => ({ id: `t${nextId++}`, rank, suit });

// A started game with a known table, `turn` to play.
const table = (playerCount, { hands = {}, top = card('5', 'Hearts'), turn = 0, direction = 1 } = {}) => {
    const ids = ['a', 'b', 'c', 'd'].slice(0, playerCount);
    const game = new Game(ids, ids, 'a');
    game.startGame();
    game.discardPile = [top];
    game.currentPlayerIndex = turn;
    game.direction = direction;
    for (const [id, hand] of Object.entries(hands)) game.getPlayerById(id).hand = hand;
    return game;
};

const lastMove = (game, id, cards, suit) => {
    let move;
    game.onEvent = (name, data) => { if (name === 'played') move = data; };
    expect(game.playCard(id, cards, suit).success).toBe(true);
    return { ...move, skipped: move.skipped.map(p => p.id) };
};

const stopTimers = (game) => clearTimeout(game.nextRoundTimer);

// Plays any legal move for whoever's turn it is.
const takeTurn = (game) => {
    const player = game.getCurrentPlayer();
    if (!player) throw new Error(`Nobody can move in round ${game.currentRound}`);
    for (const c of [...player.hand]) {
        const suit = SUITS[Math.floor(Math.random() * 4)];
        if (game.playCard(player.id, [c], suit).success) return;
    }
    if (game.pendingTurnPass !== player.id) {
        const drew = game.drawCards(player.id);
        if (!drew.success) throw new Error(drew.error);
        return;
    }
    const passed = game.passTurnAfterDraw(player.id);
    if (!passed.success) throw new Error(passed.error);
};

describe('full tournaments', () => {
    test.each([2, 3, 4])('%i players always play down to one winner', (count) => {
        for (let run = 0; run < 25; run++) {
            const ids = ['a', 'b', 'c', 'd'].slice(0, count);
            const game = new Game(ids, ids, 'a');
            game.startGame();

            for (let moves = 0; game.gameState !== 'finished'; moves++) {
                if (moves > 20000) throw new Error('Tournament never finished');
                if (!game.roundInProgress) {
                    stopTimers(game);
                    game.startNextRound();
                }
                takeTurn(game);
            }

            expect(game.tournamentWinner).toBeTruthy();
            expect(game.tournamentRounds).toHaveLength(count - 1);
            expect(game.eliminatedPlayers).toHaveLength(count - 1);
        }
    });

    test('survivors can play again in the next round', () => {
        const game = table(3);
        game.markPlayerSafe(game.getPlayerById('a'));
        game.markPlayerSafe(game.getPlayerById('b'));
        stopTimers(game);
        expect(game.getPlayerById('c').isEliminated).toBe(true);

        game.startNextRound();
        expect(game.activePlayers.map(p => p.id)).toEqual(['a', 'b']);
        expect(game.activePlayers.every(p => !p.isSafe && p.hand.length === 8)).toBe(true);
        expect(game.getCurrentPlayer()).toBeTruthy();
        expect(game.getGameState().roundNumber).toBe(2);
    });

    test('a safe player cannot restart a round that is still being played', () => {
        const game = table(3);
        game.markPlayerSafe(game.getPlayerById('a'));
        const hand = [...game.getPlayerById('b').hand];
        game.manualStartNextRound('a');
        expect(game.getPlayerById('b').hand).toEqual(hand);
    });

    test('a game cannot be started twice', () => {
        const game = table(2);
        expect(game.startGame().success).toBe(false);
    });
});

describe('cheating with card data', () => {
    test('a real card id cannot be sent with a different rank or suit', () => {
        const three = card('3', 'Clubs');
        const game = table(2, { hands: { a: [three, card('4', 'Clubs')] } });
        game.playCard('a', [{ id: three.id, rank: '8', suit: 'Spades' }], 'Spades');
        expect(game.getTopDiscardCard().rank).toBe('5');
        expect(game.getPlayerById('a').hand).toHaveLength(2);
    });

    test('one card cannot be played twice in a stack', () => {
        const two = card('2', 'Hearts');
        const game = table(2, { hands: { a: [two, card('4', 'Clubs')] } });
        expect(game.playCard('a', [two, two]).success).toBe(false);
        expect(game.drawStack).toBe(0);
    });

    test('an 8 inside a stack still needs a declared suit', () => {
        const stack = [card('Jack', 'Hearts'), card('8', 'Hearts')];
        const game = table(2, { hands: { a: [...stack, card('4', 'Clubs')] } });
        expect(game.playCard('a', stack).success).toBe(false);
        expect(game.playCard('a', stack, 'Clubs').success).toBe(true);
        expect(game.declaredSuit).toBe('Clubs');
    });

    test('a rejected play after drawing does not allow a second draw', () => {
        const bad = card('9', 'Clubs');
        const game = table(2, { hands: { a: [bad, card('6', 'Hearts')] } });
        game.drawCards('a');
        expect(game.playCard('a', [bad]).success).toBe(false);
        expect(game.drawCards('a').success).toBe(false);
        expect(game.passTurnAfterDraw('a').success).toBe(true);
    });
});

describe('turn order', () => {
    const next = (game, rank, count = 1) => {
        const player = game.getCurrentPlayer();
        const stack = SUITS.slice(0, count).map(suit => card(rank, suit));
        player.hand = [...stack, card('3', 'Clubs'), card('4', 'Clubs')];
        expect(game.playCard(player.id, stack).success).toBe(true);
        return game.getCurrentPlayer().id;
    };

    test('2 players: Jack and Queen both skip, so you play again', () => {
        expect(next(table(2), 'Jack')).toBe('a');
        expect(next(table(2), 'Queen')).toBe('a');
        expect(next(table(2), 'Queen', 2)).toBe('a');
    });

    test('Jack skips one player in the direction of play', () => {
        expect(next(table(3), 'Jack')).toBe('c');
        expect(next(table(3, { direction: -1 }), 'Jack')).toBe('b');
        expect(next(table(4, { direction: -1 }), 'Jack')).toBe('c');
        expect(next(table(4), 'Jack', 2)).toBe('d');
    });

    test('Jack does not waste its skip on a safe player', () => {
        const game = table(4);
        game.markPlayerSafe(game.getPlayerById('b'));
        expect(next(game, 'Jack')).toBe('d');
    });

    test('Queen reverses with 3 or more players', () => {
        expect(next(table(3), 'Queen')).toBe('c');
        expect(next(table(4), 'Queen')).toBe('d');
    });

    test('going out keeps play moving in the current direction', () => {
        const last = card('6', 'Hearts');
        const game = table(4, { direction: -1, turn: 2, hands: { c: [last] } });
        game.playCard('c', [last]);
        expect(game.getPlayerById('c').isSafe).toBe(true);
        expect(game.getCurrentPlayer().id).toBe('b');
    });
});

describe('stacking a different rank', () => {
    const J = (n) => ['Spades', 'Clubs', 'Hearts', 'Diamonds'].slice(-n).map(suit => card('Jack', suit)); // ends on a diamond
    const seven = card('7', 'Diamonds'), otherSeven = card('7', 'Spades');
    const spare = card('3', 'Clubs');
    const play = (players, cards, suit) => {
        const game = table(players, { top: card('2', cards[0].suit), hands: { a: [...cards, spare] } });
        return { ...game.playCard('a', cards, suit), next: game.getCurrentPlayer().id, game };
    };

    test.each([[2, 1], [3, 2], [4, 3]])('with %i players it takes %i Jack(s) to get the turn back', (players, needed) => {
        for (let jacks = 1; jacks <= needed; jacks++) {
            const result = play(players, [...J(jacks), seven, otherSeven]);
            expect([jacks, result.success]).toEqual([jacks, jacks === needed]);
        }
        expect(play(players, J(needed)).next).toBe('a');
        // The 7s are an ordinary turn, so the next player follows
        expect(play(players, [...J(needed), seven, otherSeven]).next).toBe('b');
    });

    test('one Jack too many hands the turn on again', () => {
        expect(play(3, [...J(3), seven]).success).toBe(false);
        expect(play(4, [...J(4), seven]).success).toBe(false);
    });

    test('only players still in the round count', () => {
        const cards = [...J(1), seven];
        const game = table(4, { hands: { a: [...cards, spare] }, top: card('2', 'Diamonds') });
        game.markPlayerSafe(game.getPlayerById('b'));
        game.markPlayerSafe(game.getPlayerById('c'));
        expect(game.playCard('a', cards).success).toBe(true);
    });

    test('an 8 needs the turn back too, and then ends it', () => {
        const eight = card('8', 'Clubs');
        expect(play(4, [...J(1), eight], 'Hearts').success).toBe(false);
        expect(play(4, [...J(3), eight], 'Hearts')).toMatchObject({ success: true, next: 'b' });
    });

    test.each([2, 3, 4])('with %i players two Queens cancel out and it is your turn again', (players) => {
        const queens = [card('Queen', 'Hearts'), card('Queen', 'Diamonds')];
        const result = play(players, queens);
        expect(result.next).toBe('a');
        expect(result.game.direction).toBe(1);
        expect(play(players, [...queens, seven, otherSeven])).toMatchObject({ success: true, next: 'b' });
    });

    test.each([3, 4])('with %i players an odd Queen reverses and passes the turn', (players) => {
        const [one, two, three] = ['Hearts', 'Clubs', 'Diamonds'].map(suit => card('Queen', suit));
        const last = 'abcd'[players - 1];
        expect(play(players, [three, seven]).success).toBe(false);
        expect(play(players, [one, two, three, seven]).success).toBe(false);
        expect(play(players, [one, two, three]).next).toBe(last);
    });

    test('Queens and Jacks each need their own run', () => {
        const queens = [card('Queen', 'Hearts'), card('Queen', 'Diamonds')];
        expect(play(4, [...queens, card('Jack', 'Diamonds')])).toMatchObject({ success: true, next: 'c' });
        expect(play(4, [...queens, card('Jack', 'Diamonds'), seven]).success).toBe(false);
    });

    test('a Queen after enough Jacks reverses as usual', () => {
        expect(play(4, [...J(3), card('Queen', 'Diamonds')])).toMatchObject({ success: true, next: 'd' });
    });
});

describe('what players are told about a move', () => {
    const spare = () => card('3', 'Clubs');
    const J = card('Jack', 'Hearts'), Q = card('Queen', 'Hearts');

    test.each([
        ['Jack with 4 players', 4, [J], ['b'], false],
        ['two Jacks with 4 players', 4, [J, card('Jack', 'Clubs')], ['b', 'c'], false],
        ['two Jacks with 3 players', 3, [J, card('Jack', 'Clubs')], ['b', 'c'], false],
        ['Jack with 2 players', 2, [J], ['b'], false],
        ['Queen with 2 players', 2, [Q], ['b'], false],
        ['Queen with 3 players', 3, [Q], [], true],
        ['two Queens with 3 players', 3, [Q, card('Queen', 'Clubs')], [], false]
    ])('%s', (_, count, cards, skipped, reversed) => {
        const game = table(count, { hands: { a: [...cards, spare(), spare()] } });
        expect(lastMove(game, 'a', cards)).toMatchObject({ skipped, reversed });
    });

    test('an Ace says how many cards the next player owes', () => {
        const ace = card('Ace', 'Hearts');
        const game = table(3, { hands: { a: [ace, spare()] } });
        expect(lastMove(game, 'a', [ace])).toMatchObject({ owed: 4, skipped: [] });
    });
});

describe('drawing and penalties', () => {
    test('a second draw after a penalty is refused, and the turn stays yours', () => {
        const game = table(2, { hands: { a: [card('9', 'Spades')] }, top: card('Ace', 'Hearts') });
        game.drawStack = 4;
        expect(game.drawCards('a').drawnCards).toHaveLength(4);
        expect(game.drawCards('a').success).toBe(false);
        expect(game.getPlayerById('a').hand).toHaveLength(5);
        expect(game.getCurrentPlayer().id).toBe('a');
        expect(game.passTurnAfterDraw('a').success).toBe(true);
        expect(game.getCurrentPlayer().id).toBe('b');
    });

    test('an 8 fits an ordinary turn but never answers a penalty', () => {
        const game = table(2, { hands: { a: [card('8', 'Hearts')] }, top: card('2', 'Hearts') });
        expect(game.playerHasPlayableCard('a')).toBe(true);
        game.drawStack = 2;
        expect(game.playerHasPlayableCard('a')).toBe(false);
        game.getPlayerById('a').hand.push(card('Ace', 'Hearts'));
        expect(game.playerHasPlayableCard('a')).toBe(true);
    });
});

describe('who starts', () => {
    const starter = (game) => game.getCurrentPlayer().id;
    const knockOut = (game, id) => {
        clearTimeout(game.nextRoundTimer);
        game.activePlayers.filter(p => p.id !== id).forEach(p => game.markPlayerSafe(p));
        clearTimeout(game.nextRoundTimer);
    };

    test('the start passes round the table each round, skips whoever is out, and carries on in a rematch', () => {
        const game = new Game(['a', 'b', 'c', 'd'], ['a', 'b', 'c', 'd']);
        game.startGame(2);
        expect(starter(game)).toBe('c');
        knockOut(game, 'd');
        game.startNextRound();
        expect(starter(game)).toBe('a'); // d would have been next
        knockOut(game, 'c');
        game.startNextRound();
        expect(starter(game)).toBe('b');
        knockOut(game, 'b');
        expect(game.gameState).toBe('finished');
        game.players[2].isConnected = false;
        expect(game.resetForNewGame().success).toBe(true);
        expect(starter(game)).toBe('d'); // c has gone
        clearTimeout(game.nextRoundTimer);
    });

    test('a game saved before this was added still starts its next round', () => {
        const game = new Game(['a', 'b', 'c'], ['a', 'b', 'c']);
        game.startGame();
        game.firstPlayerId = null;
        knockOut(game, 'a');
        game.startNextRound();
        expect(starter(game)).toBe('b');
    });
});
