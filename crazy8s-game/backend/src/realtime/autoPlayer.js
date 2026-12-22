// Moves the server makes on a player's behalf. Uses only the public rules of
// the Game class, exactly like a real player.

const SUITS = ['Hearts', 'Diamonds', 'Clubs', 'Spades'];

const favouriteSuit = (hand) => {
    const count = (suit) => hand.filter(c => c.suit === suit && c.rank !== '8').length;
    return SUITS.reduce((best, suit) => (count(suit) > count(best) ? suit : best));
};

// All the cards of one rank, starting with one that fits and ending on the suit
// this hand has most of
const stackFrom = (hand, first, suit) => {
    const rest = hand.filter(card => card.rank === first.rank && card !== first);
    return [first, ...rest.sort((a, b) => (a.suit === suit) - (b.suit === suit))];
};

const isTurn = (game, playerId) => game.getCurrentPlayer()?.id === playerId;

const tryToPlay = (game, playerId) => {
    const { hand } = game.getPlayerById(playerId);
    const suit = favouriteSuit(hand);
    // Most cards at once is best. Keep 8s for when nothing else fits.
    const options = [
        ...hand.filter(card => card.rank !== '8').map(card => stackFrom(hand, card, suit)).sort((a, b) => b.length - a.length),
        ...hand.filter(card => card.rank === '8').map(card => [card])
    ];
    for (const cards of options) {
        const result = game.playCard(playerId, cards, suit);
        if (result.success) return result;
    }
    return null;
};

const drawIfNeeded = (game, playerId) => {
    if (game.pendingTurnPass === playerId) return 0;
    const result = game.drawCards(playerId);
    return result.success ? result.drawnCards.length : 0;
};

const finishTurn = (game, playerId) => {
    if (!isTurn(game, playerId)) return;
    if (!game.passTurnAfterDraw(playerId).success) game.nextPlayer();
};

// A sensible full turn, for bots and for players who have gone.
const playTurn = (game, playerId) => {
    let played = tryToPlay(game, playerId);
    if (played) return { played, drew: 0 };

    const drew = drawIfNeeded(game, playerId);
    if (isTurn(game, playerId)) played = tryToPlay(game, playerId);
    if (!played) finishTurn(game, playerId);
    return { played, drew };
};

// The clock ran out on someone who is still here: draw and pass, but never
// choose a card for them.
const forfeitTurn = (game, playerId) => {
    const drew = drawIfNeeded(game, playerId);
    finishTurn(game, playerId);
    return { played: null, drew };
};

module.exports = { playTurn, forfeitTurn };
