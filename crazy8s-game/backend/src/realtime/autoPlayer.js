// Moves the server makes on a player's behalf. Uses only the public rules of
// the Game class, exactly like a real player.

const SUITS = ['Hearts', 'Diamonds', 'Clubs', 'Spades'];

const favouriteSuit = (hand) => {
    const count = (suit) => hand.filter(c => c.suit === suit && c.rank !== '8').length;
    return SUITS.reduce((best, suit) => (count(suit) > count(best) ? suit : best));
};

const isTurn = (game, playerId) => game.getCurrentPlayer()?.id === playerId;

const tryToPlay = (game, playerId) => {
    const { hand } = game.getPlayerById(playerId);
    const suit = favouriteSuit(hand);
    // Keep 8s for when nothing else fits
    const options = [...hand].sort((a, b) => (a.rank === '8') - (b.rank === '8'));
    for (const card of options) {
        const result = game.playCard(playerId, [card], suit);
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

// A sensible full turn, for players who have gone.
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
