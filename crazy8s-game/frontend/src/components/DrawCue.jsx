import { useEffect, useLayoutEffect, useRef, useState } from 'react';

// A bot can draw and play in one update. Look through the trail, and give
// each player their own short-lived cue so the next turn doesn't erase it.
export const useRecentDraw = (trail, playerId) => {
  const draw = trail.findLast(move => move.type === 'drew' && move.playerId === playerId);
  const [seen, setSeen] = useState(draw?.id); // don't replay history on rejoining
  const id = draw?.id;
  useEffect(() => {
    if (id == null || id === seen) return;
    const timer = setTimeout(() => setSeen(id), 1400);
    return () => clearTimeout(timer);
  }, [id, seen]);
  return id !== seen ? draw : null;
};

// The card back is also the count badge. In Quick it starts at its destination.
const DrawCue = ({ draw, quickCards }) => {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const card = ref.current;
    if (!card || quickCards || !card.animate || document.hidden) return;
    const pile = card.closest('.table').querySelector('.draw-pile').getBoundingClientRect();
    const end = card.getBoundingClientRect();
    const x = pile.left + pile.width / 2 - end.left - end.width / 2;
    const y = pile.top + pile.height / 2 - end.top - end.height / 2;
    const flight = card.animate([
      { transform: `translate(${x}px, ${y}px) scale(${pile.width / end.width}, ${pile.height / end.height})` },
      { transform: 'none' }
    ], { duration: 360, easing: 'cubic-bezier(.25, .65, .25, 1)' });
    return () => flight.cancel();
  }, [draw?.id, quickCards]);

  return draw && <span className="draw-cue" ref={ref} aria-hidden="true">+{draw.count}</span>;
};

export default DrawCue;
