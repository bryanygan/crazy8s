// The table and the server each have their own copy of the rules. This plays
// random hands through both, so that they can't drift apart unnoticed.
import { createRequire } from 'module';
import path from 'path';
import { isPlayable, turnSteps } from '../game/rules';

const backend = createRequire(path.resolve('../backend/src/server.js'));
// The server's logger needs packages that aren't installed here
const logger = backend.resolve('./utils/logger');
backend.cache[logger] = { id: logger, filename: logger, loaded: true, exports: { debug() {}, info() {}, warn() {}, error() {} } };
const Game = backend('./models/game');
const { createDeck, shuffleDeck } = backend('./utils/deck');

const pick = (items) => items[Math.floor(Math.random() * items.length)];
const chance = (n) => Math.random() < n;

const deal = () => {
  const ids = ['a', 'b', 'c', 'd'].slice(0, pick([2, 3, 4]));
  const game = new Game(ids, ids, 'a');
  game.startGame();
  game.direction = pick([1, -1]);
  const deck = shuffleDeck(createDeck());
  const top = deck.pop();
  game.discardPile = [top];
  if (['Ace', '2'].includes(top.rank) && chance(0.5)) game.drawStack = 2;
  if (top.rank === '8') game.declaredSuit = pick(['Hearts', 'Diamonds', 'Clubs', 'Spades']);
  if (ids.length > 2 && chance(0.3)) game.getPlayerById('b').isSafe = true;
  // Hands made for long stacks, with one card left over so that nobody goes out
  const ranks = [...pick([['Jack', 'Queen'], ['Ace', '2'], ['Jack', '7']]), pick(['8', '5', 'Ace'])];
  const me = game.getCurrentPlayer();
  me.hand = [...deck.filter(card => ranks.includes(card.rank)), { rank: '3', suit: 'Clubs', id: 'spare' }];
  return { game, me };
};

test('the table and the server agree on every play', () => {
  let stacks = 0;
  for (let i = 0; i < 4000; i++) {
    const { game, me } = deal();
    const top = game.discardPile.at(-1);
    const seen = { topCard: `${top.rank} of ${top.suit}`, drawStack: game.drawStack, declaredSuit: game.declaredSuit, players: game.players };

    // Legal cards, then one picked at random
    const cards = [];
    for (let left = pick([0, 1, 2, 3, 4, 5]); left > 0; left--) {
      const fits = me.hand.filter(card => card.id !== 'spare' && !cards.includes(card) && isPlayable(card, cards, seen));
      if (!fits.length) break;
      cards.push(pick(fits));
    }
    const last = pick(me.hand.filter(card => !cards.includes(card)));
    const allowed = isPlayable(last, cards, seen);
    cards.push(last);

    const inRound = game.playersInRound();
    const queens = cards.filter(card => card.rank === 'Queen').length;
    const direction = queens % 2 ? -game.direction : game.direction;
    const steps = turnSteps(cards, inRound.length);
    const next = inRound[(inRound.indexOf(me) + (direction * steps) + (inRound.length * 4)) % inRound.length];

    const { success } = game.playCard(me.id, [...cards], 'Hearts');
    const play = `${seen.topCard} (${inRound.length} players): ${cards.map(card => `${card.rank} of ${card.suit}`).join(', ')}`;
    expect([play, success]).toEqual([play, allowed]);
    if (success) expect([play, game.getCurrentPlayer().id]).toEqual([play, next.id]);
    if (success && cards.length > 1) stacks++;
  }
  expect(stacks).toBeGreaterThan(200);
});
