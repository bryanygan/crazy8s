import { useCallback, useEffect, useState } from 'react';
import { parseCard } from '../game/cards';
import { addToPile, freshPile } from '../game/pile';
import { suitInPlay } from '../game/rules';

const MOST_WAITING = 2;

const isSame = (a, b) => a.rank === b.rank && a.suit === b.suit;

// Keeps the pile as it was until the cards flying towards it have landed.
// `flying` is the move to animate now, and `land` says that it is done.
export const useLanding = (game) => {
  const trail = game.trail || [];
  const lastId = trail.at(-1)?.id ?? 0;
  const actualTop = parseCard(game.topCard);
  const actualSuit = suitInPlay(game);
  const [landed, setLanded] = useState({ id: lastId, pile: freshPile(actualTop), suit: actualSuit });

  const waiting = trail.filter(move => move.type === 'played' && move.id > landed.id);
  // Too far behind, perhaps after a slow connection, so catch up
  const flying = (waiting.length > MOST_WAITING ? waiting.at(-1) : waiting[0]) ?? null;

  // Draws and new rounds change the table without anything having to land
  const pile = flying || isSame(landed.pile.at(-1), actualTop) ? landed.pile : freshPile(actualTop);
  useEffect(() => {
    if (!flying) setLanded({ id: lastId, pile, suit: actualSuit });
  }, [flying, lastId, game.topCard, actualSuit]);

  const land = useCallback(() => {
    if (!flying) return;
    setLanded(before => ({ id: flying.id, pile: addToPile(before.pile, flying), suit: flying.suit || flying.cards.at(-1).suit }));
  }, [flying?.id]);

  return {
    flying,
    land,
    pile,
    suit: flying ? landed.suit : actualSuit,
    trail: flying ? trail.filter(move => move.id < flying.id) : trail
  };
};
