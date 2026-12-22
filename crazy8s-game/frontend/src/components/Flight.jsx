import { useLayoutEffect, useRef } from 'react';
import { CardFace } from './Card';

// Milliseconds. The server gives bots a matching pause: see showPlayMs in gameServer.js.
const FLY = 520;
const STAGGER = 90; // between cards leaving the hand
const LOOK = 650; // everything fanned out and still
const DROP = 260;
const BETWEEN_DROPS = 170;

const centreOf = (element) => {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
};

const spot = (x, y, scale, turn) => ({ transform: `translate(${x}px, ${y}px) rotate(${turn}deg) scale(${scale})` });

// The cards of one move on their way from a player to the pile. A stack fans
// out first, so each card can be seen, then drops in the order it was played.
const Flight = ({ move, from, onLand }) => {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const table = ref.current.parentElement;
    const cards = [...ref.current.children];
    if (!ref.current.animate || document.hidden) return onLand();

    const pile = table.querySelector('.top-card');
    const width = pile.offsetWidth;
    const goal = centreOf(pile);
    const middle = centreOf(table.querySelector('.centre'));
    const seat = [...table.querySelectorAll('.seat')].find(s => s.dataset.player === move.playerId);
    const start = centreOf(seat || table.querySelector('.hand'));
    const count = cards.length;
    const step = count > 1 ? Math.min(width * 0.66, (window.innerWidth - 32 - width) / (count - 1)) : 0;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stackAt = FLY + (count - 1) * STAGGER + LOOK;

    const flights = cards.map((card, i) => {
      card.style.cssText = `width:${width}px;height:${pile.offsetHeight}px;font-size:${width}px;left:${goal.x - width / 2}px;top:${goal.y - pile.offsetHeight / 2}px`;
      const origin = from?.[i] ?? { ...start, scale: seat ? 0.3 : 0.9 };
      const home = spot(origin.x - goal.x, origin.y - goal.y, origin.scale, 0);
      const landed = spot(0, 0, 1, 0);
      const place = i - (count - 1) / 2;
      const fanned = spot(middle.x + place * step - goal.x, middle.y - goal.y + Math.abs(place) * 5, 1, place * 4);

      if (still) return card.animate([count > 1 ? fanned : landed, count > 1 ? fanned : landed], { duration: count > 1 ? stackAt : 1, fill: 'both' });
      if (count === 1) {
        const lifted = spot((origin.x - goal.x) * 0.35, (origin.y - goal.y) * 0.35, 1.15, -5);
        return card.animate([{ ...home, easing: 'ease-out' }, { ...lifted, offset: 0.6, easing: 'ease-in' }, landed], { duration: FLY, fill: 'both' });
      }
      const leaves = i * STAGGER;
      const drops = stackAt + i * BETWEEN_DROPS;
      const duration = drops + DROP - leaves;
      return card.animate([
        { ...home, easing: 'cubic-bezier(.2, .8, .3, 1)' },
        { ...fanned, offset: FLY / duration },
        { ...fanned, offset: (drops - leaves) / duration, easing: 'cubic-bezier(.5, 0, .6, 1)' },
        landed
      ], { delay: leaves, duration, fill: 'both' });
    });

    let cancelled = false;
    Promise.all(flights.map(flight => flight.finished)).then(() => !cancelled && onLand(), () => {});
    return () => {
      cancelled = true;
      flights.forEach(flight => flight.cancel());
    };
  }, [move.id]);

  return (
    <div className="flight" ref={ref} aria-hidden="true">
      {move.cards.map((card, i) => <span key={i}><CardFace card={card} /></span>)}
    </div>
  );
};

export default Flight;
