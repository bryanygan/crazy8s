import { isPlayable, keepsTurn, togglePick, whatFits, whyNot } from '../game/rules';
import { describeMove, summariseMove } from '../game/describe';
import { handHeight, layoutFan } from '../game/fan';

const card = (rank, suit = 'Hearts') => ({ rank, suit, id: `${rank} ${suit}` });
const table = (topCard, extra = {}, players = 3) => ({
  topCard, drawStack: 0, declaredSuit: null,
  players: ['Ann', 'Bo', 'Cy', 'Di'].slice(0, players).map(name => ({ id: name[0], name })),
  ...extra
});

test.each([
  ['Jack', 2, true], ['Queen', 2, true], ['7', 2, false], ['Ace', 2, false],
  ['Jack', 3, false], ['Jack', 4, false], ['Queen', 3, false], ['Queen', 4, false], ['8', 4, false]
])('after a %s with %i players, keeping the turn is %s', (rank, players, keeps) => {
  expect(keepsTurn([card(rank)], players)).toBe(keeps);
});

test('in a bigger game it takes enough Jacks to skip everybody else', () => {
  const jacks = ['Clubs', 'Spades', 'Hearts', 'Diamonds'].map(suit => card('Jack', suit));
  const enough = (players) => jacks.map((_, i) => keepsTurn(jacks.slice(0, i + 1), players));
  expect(enough(3)).toEqual([false, true, false, false]);
  expect(enough(4)).toEqual([false, false, true, false]);
});

test('Queens cancel out in pairs in a bigger game', () => {
  const queens = ['Clubs', 'Spades', 'Hearts', 'Diamonds'].map(suit => card('Queen', suit));
  for (const players of [3, 4]) {
    expect(queens.map((_, i) => keepsTurn(queens.slice(0, i + 1), players))).toEqual([false, true, false, true]);
  }
});

test('7s cannot go on a single Jack with 4 players', () => {
  const game = table('2 of Diamonds', {}, 4);
  const jack = card('Jack', 'Diamonds');
  expect(isPlayable(card('7', 'Diamonds'), [jack], game)).toBe(false);
  expect(whyNot([jack], game)).toBe('Needs another jack');
});

test('with 2 players a Queen can be followed by any card of its suit', () => {
  const picked = [card('Queen')];
  expect(isPlayable(card('7'), picked, table('5 of Hearts', {}, 2))).toBe(true);
  expect(isPlayable(card('7'), picked, table('5 of Hearts'))).toBe(false);
});

test('only players still in the round are counted', () => {
  const game = table('5 of Hearts', {}, 4);
  game.players[2].isSafe = true;
  game.players[3].isEliminated = true;
  expect(isPlayable(card('7'), [card('Queen')], game)).toBe(true);
});

test('a penalty can only be passed on by the matching ace or 2', () => {
  const game = table('2 of Clubs', { drawStack: 2 });
  expect(isPlayable(card('2', 'Spades'), [], game)).toBe(true);
  expect(isPlayable(card('Ace', 'Clubs'), [], game)).toBe(true);
  expect(isPlayable(card('Ace', 'Spades'), [], game)).toBe(false);
  expect(isPlayable(card('8'), [], game)).toBe(false);
  expect(whatFits(game)).toBe('any 2 or the ace of clubs');
});

test('a declared suit replaces the suit of the 8', () => {
  const game = table('8 of Clubs', { declaredSuit: 'Hearts' });
  expect(isPlayable(card('5', 'Hearts'), [], game)).toBe(true);
  expect(isPlayable(card('5', 'Clubs'), [], game)).toBe(false);
  expect(whyNot([], game)).toBe('Needs a heart or any 8');
});

test('picks keep their order, and dropping one drops those that relied on it', () => {
  const game = table('7 of Hearts');
  const picks = [card('7', 'Clubs'), card('7', 'Spades')].reduce((all, c) => togglePick(all, c, game), []);
  expect(picks.map(c => c.suit)).toEqual(['Clubs', 'Spades']);
  expect(togglePick(picks, picks[0], game).map(c => c.suit)).toEqual(['Spades']);

  const run = [card('Jack'), card('9')];
  expect(togglePick(run, run[0], table('3 of Hearts', {}, 2)).map(c => c.rank)).toEqual(['9']);
  expect(togglePick(run, run[0], table('Jack of Clubs', {}, 2))).toEqual([]);
});

test('moves read as plain sentences', () => {
  const game = table('8 of Clubs');
  const played = { type: 'played', playerId: 'B', cards: [card('8', 'Clubs')], suit: 'Hearts', owed: 0, reversed: false, skipped: [] };
  expect(describeMove(played, game, 'A')).toBe('Bo played the 8 of clubs and chose hearts');
  expect(describeMove({ ...played, suit: null, skipped: ['A'] }, game, 'A')).toBe('Bo played the 8 of clubs and skipped you');
  expect(describeMove({ type: 'drew', playerId: 'A', count: 1 }, game, 'A')).toBe('You drew 1 card');
});

test('the visible summary keeps to what matters', () => {
  const game = table('8 of Clubs');
  const move = { type: 'played', playerId: 'B', cards: [card('2', 'Clubs'), card('2')], suit: null, owed: 0, reversed: false, skipped: [] };
  expect(summariseMove(move, game, 'A')).toBe('Bo played 2 cards');
  expect(summariseMove({ ...move, owed: 4 }, game, 'A')).toBe('Bo made it 4 to draw');
  expect(summariseMove({ ...move, skipped: ['A'], reversed: true }, game, 'A')).toBe('Bo skipped you');
});

test('the hand keeps one height, so the table above never moves', () => {
  for (const [width, base, step] of [[362, 77, 30], [292, 65, 30], [700, 135, 40]]) {
    const room = handHeight(width, base, step);
    for (let count = 0; count <= 20; count++) expect(layoutFan(count, width, base, step, room).height).toBe(room);
  }
});

test.each([[1, 362], [8, 362], [24, 362], [40, 362], [30, 900]])('a hand of %i fits in %ipx with tappable cards', (count, width) => {
  const { cards, cardWidth } = layoutFan(count, width, 84, 30);
  expect(cards).toHaveLength(count);
  expect(cards[0].x).toBeGreaterThanOrEqual(0);
  expect(Math.max(...cards.map(c => c.x + cardWidth))).toBeLessThanOrEqual(width);
  const gaps = cards.slice(1).map((c, i) => c.x - cards[i].x).filter(gap => gap > 0);
  expect(Math.min(30, ...gaps)).toBeGreaterThanOrEqual(29.9);
});

test('hints about stacking name everything that fits', () => {
  const card = (rank, suit) => ({ rank, suit, id: `${rank} ${suit}` });
  const table = { topCard: '5 of Hearts', drawStack: 0, players: [{}, {}, {}] };
  expect(whyNot([card('Ace', 'Hearts')], table)).toBe('Needs an ace or the 2 of hearts');
  expect(whyNot([card('2', 'Clubs')], table)).toBe('Needs a 2 or the ace of clubs');
  expect(whyNot([card('Queen', 'Hearts'), card('Queen', 'Spades')], table)).toBe('Needs a spade, a queen or any 8');
});
