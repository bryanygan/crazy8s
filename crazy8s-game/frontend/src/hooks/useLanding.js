import { useCallback, useEffect, useState } from 'react';
import { parseCard } from '../game/cards';
import { suitInPlay } from '../game/rules';

const MOST_WAITING = 2;

// Keeps the pile as it was until the cards flying towards it have landed.
// `flying` is the move to animate now, and `land` says that it is done.
export const useLanding = (game) => {
  const trail = game.trail || [];
  const lastId = trail.at(-1)?.id ?? 0;
  const now = { id: lastId, top: parseCard(game.topCard), suit: suitInPlay(game) };
  const [landed, setLanded] = useState(now);

  const waiting = trail.filter(move => move.type === 'played' && move.id > landed.id);
  // Too far behind, perhaps after a slow connection, so catch up
  const flying = (waiting.length > MOST_WAITING ? waiting.at(-1) : waiting[0]) ?? null;

  // Draws and new rounds change the table without anything having to land
  const { rank, suit: topSuit } = now.top;
  useEffect(() => {
    if (!flying) setLanded({ id: lastId, top: { rank, suit: topSuit }, suit: now.suit });
  }, [flying, lastId, rank, topSuit, now.suit]);

  const land = useCallback(() => {
    if (!flying) return;
    const top = flying.cards.at(-1);
    setLanded({ id: flying.id, top, suit: flying.suit || top.suit });
  }, [flying?.id]);

  const { top, suit } = flying ? landed : now;
  return { flying, land, top, suit, trail: flying ? trail.filter(move => move.id < flying.id) : trail };
};
