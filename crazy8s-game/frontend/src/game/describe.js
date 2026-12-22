import { cardName, suitName } from './cards';

const list = (names) => new Intl.ListFormat('en').format(names);

// One plain sentence for a move in the trail
export const describeMove = (move, game, me) => {
  const isMe = (id) => id === me;
  const name = (id) => (isMe(id) ? 'you' : game.players.find(p => p.id === id)?.name ?? 'Someone');
  const who = isMe(move.playerId) ? 'You' : name(move.playerId);

  if (move.type === 'drew') return `${who} drew ${move.count} card${move.count === 1 ? '' : 's'}`;

  const top = move.cards.at(-1);
  const what = move.cards.length > 1 ? `${move.cards.length} cards, ending on the ${cardName(top)}` : `the ${cardName(top)}`;
  const effects = [];
  if (move.suit) effects.push(`chose ${suitName(move.suit)}`);
  if (move.reversed) effects.push('reversed the direction');
  if (move.skipped.length) effects.push(`skipped ${list(move.skipped.map(name))}`);
  if (move.owed) effects.push(`made it ${move.owed} to draw`);
  return `${who} ${list([`played ${what}`, ...effects])}`;
};
