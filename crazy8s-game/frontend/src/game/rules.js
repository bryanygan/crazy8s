// The rules the player sees before they play. The server has the final say:
// keep this in step with backend/src/models/game.js.
import { article, oneOf, parseCard, rankName, suitName } from './cards';

const has = (cards, card) => cards.some(c => c.id === card.id);

const countPlayersInRound = (game) => game.players.filter(p => !p.isSafe && !p.isEliminated).length;

export const suitInPlay = (game) => game.declaredSuit || parseCard(game.topCard)?.suit;

const canCounter = (card, top) => {
  const pair = { Ace: '2', 2: 'Ace' };
  return card.rank === top.rank || (card.rank === pair[top.rank] && card.suit === top.suit);
};

const canStart = (card, game) => {
  const top = parseCard(game.topCard);
  if (game.drawStack > 0) return canCounter(card, top);
  return card.rank === '8' || card.rank === top.rank || card.suit === suitInPlay(game);
};

// How many players the turn moves on by after these cards (0 = play again)
export const turnSteps = (stack, playersInRound) => {
  const last = stack.at(-1)?.rank;
  if (playersInRound === 2) return last === 'Jack' || last === 'Queen' ? 0 : 1;
  // Only the run at the end counts: anything before it was used up getting the turn back
  const run = stack.length - 1 - stack.findLastIndex(card => card.rank !== last);
  if (last === 'Queen') return run % 2; // pairs cancel out
  if (last === 'Jack') return (run + 1) % playersInRound; // each skips one more player
  return 1;
};

// Would the turn come back to you after playing these?
export const keepsTurn = (stack, playersInRound) => turnSteps(stack, playersInRound) === 0;

const canFollow = (stack, card, playersInRound) => {
  const last = stack.at(-1);
  if (card.rank === last.rank) return true;
  const isAceAndTwo = ['Ace2', '2Ace'].includes(last.rank + card.rank);
  if (card.suit === last.suit && isAceAndTwo) return true;
  return (card.suit === last.suit || card.rank === '8') && keepsTurn(stack, playersInRound);
};

export const isPlayable = (card, selected, game) => {
  if (has(selected, card)) return true;
  return selected.length ? canFollow(selected, card, countPlayersInRound(game)) : canStart(card, game);
};

// "a heart, a 9 or any 8"
export const whatFits = (game) => {
  const top = parseCard(game.topCard);
  if (game.drawStack > 0) {
    const other = top.rank === 'Ace' ? '2' : 'ace';
    return `any ${rankName(top.rank)} or the ${other} of ${top.suit.toLowerCase()}`;
  }
  const suit = oneOf(suitInPlay(game));
  const rank = rankName(top.rank);
  return rank === '8' ? `a ${suit} or any 8` : `a ${suit}, ${article(rank)} ${rank} or any 8`;
};

// Hints share one line, so keep them short
export const whyNot = (selected, game) => {
  if (!selected.length) return `Needs ${whatFits(game)}`;
  const { rank, suit } = selected.at(-1);
  const name = rankName(rank);
  if (keepsTurn(selected, countPlayersInRound(game))) return `Needs a ${oneOf(suit)}, ${article(name)} ${name} or any 8`;
  if (rank === 'Ace') return `Needs an ace or the 2 of ${suitName(suit)}`;
  if (rank === '2') return `Needs a 2 or the ace of ${suitName(suit)}`;
  return `Needs another ${name}`;
};

// Picks or drops a card. Dropping one also drops any later card that relied on it.
export const togglePick = (selected, card, game) => {
  if (!has(selected, card)) return [...selected, card];
  const kept = [];
  for (const c of selected.filter(s => s.id !== card.id)) {
    if (!isPlayable(c, kept, game)) break;
    kept.push(c);
  }
  return kept;
};
