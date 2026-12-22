import { useEffect, useState } from 'react';
import { isPlayable, whatFits } from '../game/rules';
import { needsTip, tipShown } from '../utils/learned';

// For people who skipped the tutorial. Each shows once, the first time it is
// useful, most urgent first. Keep them under 75 characters.
const TIPS = [
  {
    id: 'counter',
    fits: ({ game, playable }) => game.drawStack > 0 && playable.length > 0,
    text: ({ game }) => `Play ${whatFits(game)}, and the next player has to draw instead.`
  },
  {
    id: 'draw',
    fits: ({ game, playable }) => !game.drawStack && !game.pendingTurnPass && !playable.length,
    text: () => 'Nothing fits, so draw a card. If that one fits, you can still play it.'
  },
  {
    id: 'stack',
    fits: ({ hand, playable }) => playable.some(card => card.rank !== '8' && hand.some(c => c.id !== card.id && c.rank === card.rank)),
    text: () => 'Cards with the same number go together. Tap them all, then Play.'
  },
  {
    id: 'eight',
    fits: ({ game, playable }) => !game.drawStack && playable.some(card => card.rank === '8'),
    text: () => 'An 8 goes on anything, and you choose the next suit.'
  }
];

export const useTip = (game, hand, active) => {
  const [tip, setTip] = useState(null);
  const lastMove = game.trail?.at(-1)?.id;

  useEffect(() => {
    if (!active) return undefined;
    const table = { game, hand, playable: hand.filter(card => isPlayable(card, [], game)) };
    const found = TIPS.find(({ id, fits }) => needsTip(id) && fits(table));
    if (found) setTip({ id: found.id, text: found.text(table) });
    return () => setTip(null);
  }, [active, lastMove]);

  useEffect(() => {
    if (tip) tipShown(tip.id);
  }, [tip]);

  return [tip?.text, () => setTip(null)];
};
