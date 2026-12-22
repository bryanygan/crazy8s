import { cardName, suitName } from './cards';

const list = (names) => new Intl.ListFormat('en').format(names);

const namer = (game, me) => (id) => (id === me ? 'you' : game.players.find(p => p.id === id)?.name ?? 'Someone');
const whoMoved = (move, game, me) => (move.playerId === me ? 'You' : namer(game, me)(move.playerId));
const drew = (who, count) => `${who} drew ${count} card${count === 1 ? '' : 's'}`;

// The part of a move that matters most, short enough for one line. The trail
// already shows which card it was.
export const summariseMove = (move, game, me) => {
  const who = whoMoved(move, game, me);
  if (move.type === 'drew') return drew(who, move.count);
  if (move.owed) return `${who} made it ${move.owed} to draw`;
  if (move.suit) return `${who} chose ${suitName(move.suit)}`;
  if (move.skipped.length) return `${who} skipped ${list(move.skipped.map(namer(game, me)))}`;
  if (move.reversed) return `${who} reversed the direction`;
  if (move.cards.length > 1) return `${who} played ${move.cards.length} cards`;
  return `${who} played the ${cardName(move.cards[0])}`;
};

// Everything that happened, as one sentence for screen readers
export const describeMove = (move, game, me) => {
  const name = namer(game, me);
  const who = whoMoved(move, game, me);

  if (move.type === 'drew') return drew(who, move.count);

  const top = move.cards.at(-1);
  const what = move.cards.length > 1 ? `${move.cards.length} cards, ending on the ${cardName(top)}` : `the ${cardName(top)}`;
  const effects = [];
  if (move.suit) effects.push(`chose ${suitName(move.suit)}`);
  if (move.reversed) effects.push('reversed the direction');
  if (move.skipped.length) effects.push(`skipped ${list(move.skipped.map(name))}`);
  if (move.owed) effects.push(`made it ${move.owed} to draw`);
  return `${who} ${list([`played ${what}`, ...effects])}`;
};
