import { useCallback, useEffect, useState } from 'react';
import { parseCard } from '../game/cards';
import { suitInPlay } from '../game/rules';

const MOST_WAITING = 2;

// Keeps the pile as it was until the cards flying towards it have landed.
// `flying` is the move to animate now, and `land` says that it is done.
export const useLanding = (game) => {
  const trail = game.trail || [];
  const lastId = trail.at(-1)?.id ?? 0;
  const actualTop = parseCard(game.topCard);
  const actualSuit = suitInPlay(game);
  const [landed, setLanded] = useState({ id: lastId, top: actualTop, suit: actualSuit });

  const waiting = trail.filter(move => move.type === 'played' && move.id > landed.id);
  // Too far behind, perhaps after a slow connection, so catch up
  const flying = (waiting.length > MOST_WAITING ? waiting.at(-1) : waiting[0]) ?? null;

  // Draws and new rounds change the table without anything having to land
  useEffect(() => {
    if (!flying) setLanded({ id: lastId, top: actualTop, suit: actualSuit });
  }, [flying, lastId, game.topCard, actualSuit]);

  const land = useCallback(() => {
    if (!flying) return;
    const top = flying.cards.at(-1);
    setLanded({ id: flying.id, top, suit: flying.suit || top.suit });
  }, [flying?.id]);

  return {
    flying,
    land,
    top: flying ? landed.top : actualTop,
    suit: flying ? landed.suit : actualSuit,
    trail: flying ? trail.filter(move => move.id < flying.id) : trail
  };
};
