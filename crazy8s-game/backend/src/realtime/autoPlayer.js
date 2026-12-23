// Moves the server makes on a player's behalf. Uses only the public rules of
// the Game class, and only what that player could see, exactly like a person.
const crypto = require('crypto');

const SUITS = ['Hearts', 'Diamonds', 'Clubs', 'Spades'];
const PLENTY = 12; // cards owed. Bots that all pile on beyond this feed each other ever bigger hands
const MOST_IDEAS = 400; // stacks a hard bot looks at before it decides

const favouriteSuit = (hand) => {
    const count = (suit) => hand.filter(c => c.suit === suit && c.rank !== '8').length;
    return SUITS.reduce((best, suit) => (count(suit) > count(best) ? suit : best));
};

const isWild = (card) => card.rank === '8';

const shuffled = (items) => items
    .map(item => [crypto.randomInt(1e9), item])
    .sort(([a], [b]) => a - b)
    .map(([, item]) => item);

// All the cards of one rank, starting with one that fits and ending on the suit
// this hand has most of
const stackFrom = (hand, first, suit) => {
    const rest = hand.filter(card => card.rank === first.rank && card !== first);
    return [first, ...rest.sort((a, b) => (a.suit === suit) - (b.suit === suit))];
};

// --- Three ways to choose. Each lists plays to try, best first ---

// One card at a time, without a thought for what comes next
const easy = (game, { hand }) => shuffled(hand).map(card => ({ cards: [card], suit: SUITS[crypto.randomInt(4)] }));

// As many cards of a rank as possible, keeping 8s for when nothing else fits
const normal = (game, { hand }) => {
    const suit = favouriteSuit(hand);
    return [
        ...hand.filter(card => !isWild(card)).map(card => stackFrom(hand, card, suit)).sort((a, b) => b.length - a.length),
        ...hand.filter(isWild).map(card => [card])
    ].map(cards => ({ cards, suit }));
};

// Longer stacks, up to a limit. Every first card gets an equal share of it, or
// the many orders of one set would crowd out everything else.
const longStacks = (game, hand) => {
    const starts = hand.filter(card => game.isValidPlay(card, 'Hearts'));
    const share = Math.ceil(MOST_IDEAS / Math.max(1, starts.length));
    return starts.flatMap(start => {
        const found = [];
        const grow = (stack) => {
            found.push(stack);
            const last = stack.at(-1);
            const goesOn = game.simulateTurnControl(stack);
            const tried = new Set(); // two decks hold the same card twice
            for (const card of hand) {
                if (found.length >= share) return;
                const name = card.rank + card.suit;
                if (tried.has(name) || stack.includes(card)) continue;
                const isPair = card.suit === last.suit && ['Ace2', '2Ace'].includes(last.rank + card.rank);
                if (card.rank !== last.rank && !isPair && !(goesOn && (card.suit === last.suit || isWild(card)))) continue;
                tried.add(name);
                grow([...stack, card]);
            }
        };
        grow([start]);
        return found;
    });
};

// Plans across ranks, saves 8s, and goes after whoever is about to finish. It
// knows how many cards the others hold, as everybody does, but not which.
const hard = (game, me) => {
    const inRound = game.playersInRound();
    const at = inRound.indexOf(me);
    const score = (cards) => {
        const left = me.hand.filter(card => !cards.includes(card));
        if (!left.length) return 1000;
        const count = (rank) => cards.filter(card => card.rank === rank).length;
        const suit = count('8') ? favouriteSuit(left) : cards.at(-1).suit;
        const steps = game.turnStepsFor(cards);
        const direction = count('Queen') % 2 ? -game.direction : game.direction;
        const next = inRound[(at + direction * steps + inRound.length * 4) % inRound.length];
        const danger = (player) => Math.max(0, 4 - player.hand.length);
        const others = left.filter(card => !isWild(card));

        // Each rank left takes about one more turn to get rid of
        let points = -3 * new Set(others.map(card => card.rank)).size - left.length;
        points += 3 * left.filter(isWild).length;
        points += 0.5 * others.filter(card => card.suit === suit).length;
        const added = count('Ace') * 4 + count('2') * 2;
        points -= 5 * Math.max(0, game.drawStack + added - Math.max(PLENTY, game.drawStack + 2));
        if (steps === 0) return points - (left.some(card => isWild(card) || card.suit === suit) ? 0 : 4);
        if (added) points += added * 0.3 * (1 + danger(next));
        else points -= danger(next);
        return points;
    };
    const whole = normal(game, me).map(({ cards }) => cards).filter(([first]) => game.isValidPlay(first, 'Hearts'));
    return [...whole, ...longStacks(game, me.hand)]
        .map(cards => ({ cards, suit: favouriteSuit(me.hand.filter(card => !cards.includes(card))), points: score(cards) }))
        .sort((a, b) => b.points - a.points);
};

const SKILLS = { easy, normal, hard };

const isTurn = (game, playerId) => game.getCurrentPlayer()?.id === playerId;

const tryToPlay = (game, playerId, skill) => {
    for (const { cards, suit } of SKILLS[skill](game, game.getPlayerById(playerId))) {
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

// A full turn, for bots and for players who have gone.
const playTurn = (game, playerId, skill = 'normal') => {
    let played = tryToPlay(game, playerId, skill);
    if (played) return { played, drew: 0 };

    const drew = drawIfNeeded(game, playerId);
    if (isTurn(game, playerId)) played = tryToPlay(game, playerId, skill);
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

module.exports = { playTurn, forfeitTurn, SKILLS: Object.keys(SKILLS) };
