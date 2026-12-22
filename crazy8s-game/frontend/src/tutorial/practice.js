// A small table that runs in the browser for the tutorial. It trusts the
// lessons' script and only works out what each move does, using the real rules.
import { turnSteps } from '../game/rules';

export const ME = 'you';
const SEATS = [ME, 'olive', 'biscuit', 'waffles'];
const NAMES = { you: 'You', olive: 'Olive', biscuit: 'Biscuit', waffles: 'Waffles' };
const SUITS = { '♥': 'Hearts', '♦': 'Diamonds', '♣': 'Clubs', '♠': 'Spades' };
const FACES = { J: 'Jack', Q: 'Queen', K: 'King', A: 'Ace' };

// 'Q♥ 10♠' -> cards
export const cardsFrom = (text) => text.split(' ').map(name => {
  const rank = name.slice(0, -1);
  return { id: name, rank: FACES[rank] ?? rank, suit: SUITS[name.at(-1)] };
});

export const deal = ({ hand, top, turn = ME }) => ({
  hand: cardsFrom(hand),
  sizes: { olive: 6, biscuit: 5, waffles: 7 },
  top: cardsFrom(top)[0],
  suit: null,
  owed: 0,
  turn,
  direction: 1,
  drew: false,
  trail: []
});

const after = (id, direction, steps) => SEATS[(SEATS.indexOf(id) + direction * steps + SEATS.length * steps) % SEATS.length];

const take = (table, id, cards) => (id === ME
  ? { hand: table.hand.filter(card => !cards.some(c => c.id === card.id)) }
  : { sizes: { ...table.sizes, [id]: table.sizes[id] - cards.length } });

const record = (table, move) => [...table.trail, { id: table.trail.length + 1, ...move }];

export const play = (table, id, cards, declared = null) => {
  const count = (rank) => cards.filter(card => card.rank === rank).length;
  const steps = turnSteps(cards, SEATS.length);
  const reversed = count('Queen') % 2 === 1;
  const direction = reversed ? -table.direction : table.direction;
  const owed = table.owed + count('Ace') * 4 + count('2') * 2;
  const skipped = Array.from({ length: Math.max(0, steps - 1) }, (_, i) => after(id, direction, i + 1));
  const suit = count('8') ? declared : null;
  return {
    ...table,
    ...take(table, id, cards),
    top: cards.at(-1),
    suit,
    owed,
    direction,
    drew: false,
    turn: after(id, direction, steps),
    trail: record(table, { type: 'played', playerId: id, cards, suit, owed, reversed, skipped })
  };
};

// The others pass straight after drawing. You get to look at your card first.
export const draw = (table, id, cards) => ({
  ...table,
  ...(id === ME ? { hand: [...table.hand, ...cards] } : { sizes: { ...table.sizes, [id]: table.sizes[id] + cards.length } }),
  owed: 0,
  drew: id === ME,
  turn: id === ME ? id : after(id, table.direction, 1),
  trail: record(table, { type: 'drew', playerId: id, count: cards.length })
});

// The same shape the server sends
export const toGame = (table) => ({
  gameId: 'tutorial',
  gameState: 'playing',
  roundNumber: 1,
  tournament: { roundInProgress: true, currentRound: 1 },
  topCard: `${table.top.rank} of ${table.top.suit}`,
  declaredSuit: table.suit,
  drawStack: table.owed,
  currentPlayerId: table.turn,
  currentPlayer: NAMES[table.turn],
  pendingTurnPass: table.drew ? ME : null,
  trail: table.trail,
  players: SEATS.map(id => ({
    id,
    name: NAMES[id],
    isBot: id !== ME,
    isConnected: true,
    handSize: id === ME ? table.hand.length : table.sizes[id],
    isSafe: id === ME && !table.hand.length
  }))
});
