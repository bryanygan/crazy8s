// The rules the player sees before they play. The server has the final say:
// keep this in step with backend/src/models/game.js.
import { article, oneOf, parseCard, rankName } from './cards';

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

// Would you still have the turn after playing these?
export const keepsTurn = (stack, playersInRound) => {
  const last = stack.at(-1)?.rank;
  if (last !== 'Jack' && last !== 'Queen') return false;
  if (playersInRound === 2) return true;
  return stack.filter(card => card.rank === 'Queen').length % 2 === 0;
};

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

export const whyNot = (card, selected, game) => {
  if (selected.length) {
    const last = rankName(selected.at(-1).rank);
    return `Only another ${last} can go on that ${last}.`;
  }
  if (game.drawStack > 0) return `You owe ${game.drawStack} cards. To pass them on, play ${whatFits(game)}.`;
  const rank = rankName(card.rank);
  return `That ${rank} is a ${oneOf(card.suit)}. Play ${whatFits(game)}.`;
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
