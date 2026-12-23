import { useLayoutEffect, useRef } from 'react';
import { CardFace } from './Card';

// Milliseconds. The server gives bots a matching pause: see showPlayMs in gameServer.js.
const FLY = 560;
const STAGGER = 90; // between cards leaving the hand
const LOOK = 650; // everything fanned out and still
const DROP = 440;
const BETWEEN_DROPS = 190;

const LEAVE = 'cubic-bezier(.2, .8, .3, 1)';
const SETTLE = 'cubic-bezier(.4, 0, .1, 1)'; // a long, soft stop
const IN_THE_AIR = '0 8px 20px rgb(34 16 26 / .35)';
const AT_REST = '0 0 0 rgb(34 16 26 / 0)'; // flat, like the pile

const centreOf = (element) => {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
};

// The cards of one move on their way from a player to the pile. A stack fans
// out first, so each card can be seen, then drops in the order it was played.
// Every card ends exactly as the pile will show it.
const Flight = ({ move, from, afterDraw, onLand }) => {
  const ref = useRef(null);
  const { cards } = move;

  useLayoutEffect(() => {
    const table = ref.current.parentElement;
    if (!ref.current.animate || document.hidden) return onLand();

    const pile = table.querySelector('.top-card');
    const { width, height } = pile.getBoundingClientRect(); // unrounded, or the card would twitch as it lands
    const goal = centreOf(pile);
    const middle = centreOf(table.querySelector('.centre'));
    const seat = [...table.querySelectorAll('.seat')].find(s => s.dataset.player === move.playerId);
    const start = centreOf(seat || table.querySelector('.hand'));
    const count = cards.length;
    const step = count > 1 ? Math.min(width * 0.66, (window.innerWidth - 32 - width) / (count - 1)) : 0;
    const stackAt = FLY + (count - 1) * STAGGER + LOOK;
    // Share the first flight with the incoming card, keeping the same landing time.
    const delay = afterDraw ? 300 : 0;
    const travel = FLY - delay;

    const flights = [...ref.current.children].flatMap((card, i) => {
      card.style.cssText = `width:${width}px;height:${height}px;font-size:${getComputedStyle(pile).fontSize};left:${goal.x - width / 2}px;top:${goal.y - height / 2}px`;
      const origin = from?.[i] ?? { ...start, scale: seat ? 0.3 : 0.9 };
      const place = i - (count - 1) / 2;
      const at = (x, y, turn) => ({ translate: `${x}px ${y}px`, rotate: `${turn}deg` });
      const home = at(origin.x - goal.x, origin.y - goal.y, 0);
      const landed = at(0, 0, 0);
      const fanned = at(middle.x + place * step - goal.x, middle.y - goal.y + Math.abs(place) * 5, place * 4);

      // Moving and rising are separate, so neither interrupts the other
      if (count === 1) {
        const timing = { delay, duration: travel, fill: 'both' };
        return [
          card.animate([{ ...home, easing: 'cubic-bezier(.35, .1, .15, 1)' }, landed], timing),
          card.animate([
            { scale: origin.scale, boxShadow: IN_THE_AIR, easing: 'ease-out' },
            { scale: 1.1, boxShadow: IN_THE_AIR, offset: 0.45, easing: 'ease-in-out' },
            { scale: 1, boxShadow: AT_REST }
          ], timing)
        ];
      }
      const leaves = delay + i * STAGGER;
      const drops = stackAt + i * BETWEEN_DROPS;
      const duration = drops + DROP - leaves;
      const timing = { delay: leaves, duration, fill: 'both' };
      const arrive = travel / duration;
      const drop = (drops - leaves) / duration;
      return [
        card.animate([{ ...home, easing: LEAVE }, { ...fanned, offset: arrive }, { ...fanned, offset: drop, easing: SETTLE }, landed], timing),
        card.animate([
          { scale: origin.scale, boxShadow: IN_THE_AIR, easing: LEAVE },
          { scale: 1, boxShadow: IN_THE_AIR, offset: arrive },
          { scale: 1, boxShadow: IN_THE_AIR, offset: drop, easing: 'ease-out' },
          { scale: 1.06, boxShadow: IN_THE_AIR, offset: drop + (1 - drop) * 0.35, easing: 'ease-in-out' },
          { scale: 1, boxShadow: AT_REST }
        ], timing)
      ];
    });

    if (delay) flights.push(ref.current.animate([{ opacity: 0 }, { opacity: 0 }], delay));
    let cancelled = false;
    Promise.all(flights.map(flight => flight.finished)).then(() => !cancelled && onLand(), () => {});
    return () => {
      cancelled = true;
      flights.forEach(flight => flight.cancel());
    };
  }, [move.id]);

  return (
    <div className="flight" ref={ref} aria-hidden="true">
      {cards.map((card, i) => <span key={i}><CardFace card={card} /></span>)}
    </div>
  );
};

export default Flight;
