const Game = require('../src/models/game');
const { playTurn, SKILLS } = require('../src/realtime/autoPlayer');

const card = (text) => {
    const [rank, suit] = text.split(' ');
    return { id: text, rank, suit };
};
const table = (hand, top, count = 2) => {
    const ids = ['a', 'b', 'c', 'd'].slice(0, count);
    const game = new Game(ids, ids);
    game.startGame();
    game.players[0].hand = hand.map(card);
    game.discardPile = [card(top)];
    return game;
};

const winsFor = (skill, other, games) => {
    let wins = 0;
    for (let i = 0; i < games; i++) {
        const game = new Game(['a', 'b'], ['a', 'b']);
        game.startGame(i % 2);
        while (game.gameState === 'playing') {
            const { id } = game.getCurrentPlayer();
            playTurn(game, id, id === 'a' ? skill : other);
        }
        if (game.tournamentWinner.id === 'a') wins++;
    }
    return wins / games;
};

test('better bots win more', () => {
    // Expected: about 73% and 58%
    expect(winsFor('normal', 'easy', 1500)).toBeGreaterThan(0.62);
    expect(winsFor('hard', 'normal', 3000)).toBeGreaterThan(0.53);
});

test.each(SKILLS)('%s bots finish full games', (skill) => {
    for (let i = 0; i < 20; i++) {
        const ids = ['a', 'b', 'c', 'd'];
        const game = new Game(ids, ids);
        game.startGame();
        for (let turns = 0; game.gameState === 'playing'; turns++) {
            if (turns > 5000) throw new Error('Never finished');
            if (game.roundInProgress) playTurn(game, game.getCurrentPlayer().id, skill);
            else game.startNextRound();
        }
        expect(game.eliminatedPlayers).toHaveLength(3);
    }
});

test('an easy bot plays one card, a normal one its whole set, and a hard one goes on to a new rank', () => {
    const hand = ['9 Hearts', '9 Clubs', 'Jack Hearts', '5 Hearts', '3 Clubs'];
    const played = (skill) => {
        const game = table(hand, '4 Hearts');
        playTurn(game, 'a', skill);
        return hand.length - game.getPlayerHand('a').length;
    };
    expect(played('easy')).toBe(1);
    expect(played('normal')).toBe(2);
    const game = table(['Jack Hearts', '9 Hearts', '9 Clubs'], '4 Hearts');
    playTurn(game, 'a', 'hard');
    expect(game.gameState).toBe('finished'); // jack, then both nines, in one go
});

test('a hard bot keeps its 8 while something else fits', () => {
    const game = table(['8 Clubs', '5 Hearts', '6 Spades', '10 Diamonds'], '4 Hearts', 4);
    playTurn(game, 'a', 'hard');
    expect(game.getPlayerHand('a').some(c => c.rank === '8')).toBe(true);
});

test('hard bots do not pile on for ever', () => {
    // They once fed each other bigger and bigger hands, and the game never ended
    const game = table(['Ace Hearts', 'Ace Clubs', 'Ace Spades', '2 Spades', '2 Clubs', '5 Hearts'], 'Ace Diamonds', 4);
    game.drawStack = 14;
    playTurn(game, 'a', 'hard');
    expect(game.drawStack).toBe(18); // one ace is enough of an answer
});

test('a huge hand does not slow a hard bot down', () => {
    const { createDeck } = require('../src/utils/deck');
    const game = table([], '4 Hearts');
    game.players[0].hand = Array.from({ length: 6 }, createDeck).flat();
    const before = performance.now();
    playTurn(game, 'a', 'hard');
    expect(performance.now() - before).toBeLessThan(500);
});
