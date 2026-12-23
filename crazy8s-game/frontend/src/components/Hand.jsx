import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CardFace } from './Card';
import { cardName } from '../game/cards';
import { cornerOf, handHeight, layoutFan } from '../game/fan';

const LIFT = 0.2; // how far a picked card rises, in card widths
const TAG_WIDTH = 38;
const OUTSIDE = 10; // how far a tag may go past the hand before it nears the screen's edge

const useSpace = () => {
  const ref = useRef(null);
  const [space, setSpace] = useState({ width: 0, viewport: 800 });
  useLayoutEffect(() => {
    const measure = () => setSpace({ width: ref.current.clientWidth, viewport: window.innerHeight });
    const observer = new ResizeObserver(measure);
    observer.observe(ref.current);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  return [ref, space];
};

const moveFocus = (e) => {
  const next = { ArrowRight: 'nextElementSibling', ArrowLeft: 'previousElementSibling' }[e.key];
  const card = next && e.target[next];
  if (card?.matches('button')) card.focus();
};

const Hand = ({ cards, drawn, selected, canPick, onPick, children }) => {
  const [ref, { width, viewport }] = useSpace();
  const roomy = width >= 560;
  const base = roomy ? Math.min(136, viewport * 0.15) : Math.min(84, viewport * 0.115);
  const minStep = roomy ? 40 : 28;
  const room = useMemo(() => handHeight(width, base, minStep), [width, base, minStep]);
  const fan = layoutFan(cards.length, width, base, minStep, room);
  const order = (card) => selected.findIndex(s => s.id === card.id);

  const place = (i, lifted) => {
    const spot = fan.cards[i];
    if (!spot) return undefined;
    return {
      width: fan.cardWidth,
      height: fan.cardWidth * 1.42,
      transform: `translate(${spot.x}px, ${spot.y}px) rotate(${spot.angle}deg) translateY(${lifted ? -fan.cardWidth * LIFT : 0}px)`
    };
  };

  // Upright, and kept on screen however far the card leans
  const mark = (card, n) => {
    const spot = fan.cards[cards.findIndex(c => c.id === card.id)] ?? { x: 0, y: 0, angle: 0 };
    const { x, y } = cornerOf(spot, fan.cardWidth, fan.cardWidth * LIFT);
    const tag = Math.min(width + OUTSIDE - TAG_WIDTH, Math.max(-OUTSIDE, x - TAG_WIDTH / 2));
    return (
      <span key={card.id} aria-hidden="true">
        {selected.length > 1 && n === selected.length - 1 && (
          <span className="pick-top" style={{ width: TAG_WIDTH, transform: `translate(${tag}px, ${y - 34}px)` }}>Top</span>
        )}
        <span className="pick-number" style={{ transform: `translate(${Math.max(-OUTSIDE, x - 11)}px, ${y - 11}px)` }}>{n + 1}</span>
      </span>
    );
  };

  return (
    <div className="hand" ref={ref} role="group" aria-label={`Your hand, ${cards.length} cards`}>
      {children}
      <div className="hand-fan" style={{ height: fan.height, fontSize: fan.cardWidth }} onKeyDown={moveFocus}>
        {cards.map((card, i) => {
          const position = order(card);
          const isTop = position >= 0 && position === selected.length - 1;
          const picked = position < 0 ? '' : `, picked ${position + 1}${isTop && selected.length > 1 ? ', goes on top' : ''}`;
          return (
            <button
              key={card.id}
              type="button"
              className="hand-card"
              data-card={card.id}
              data-drawn={drawn.includes(card) || undefined}
              style={place(i, position >= 0)}
              data-dim={!canPick(card) || undefined}
              aria-pressed={position >= 0}
              aria-label={`${cardName(card)}${picked}`}
              onClick={() => onPick(card)}
            >
              <CardFace card={card} />
            </button>
          );
        })}
        {/* Drawn last so neighbouring cards never cover them */}
        {selected.map(mark)}
      </div>
    </div>
  );
};

export default Hand;
