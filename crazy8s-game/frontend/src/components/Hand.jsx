import { useLayoutEffect, useRef, useState } from 'react';
import { CardFace } from './Card';
import { cardName } from '../game/cards';
import { layoutFan } from '../game/fan';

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

const Hand = ({ cards, selected, canPick, onPick }) => {
  const [ref, { width, viewport }] = useSpace();
  const roomy = width >= 560;
  const base = roomy ? Math.min(136, viewport * 0.15) : Math.min(84, viewport * 0.115);
  const fan = layoutFan(cards.length, width, base, roomy ? 40 : 30);
  const order = (card) => selected.findIndex(s => s.id === card.id);

  const place = (i, lifted) => {
    const spot = fan.cards[i];
    if (!spot) return undefined;
    return {
      width: fan.cardWidth,
      height: fan.cardWidth * 1.42,
      transform: `translate(${spot.x}px, ${spot.y}px) rotate(${spot.angle}deg) translateY(${lifted ? -fan.cardWidth * 0.24 : 0}px)`
    };
  };

  return (
    <div className="hand" ref={ref} role="group" aria-label={`Your hand, ${cards.length} cards`}>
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
        {selected.map((card, n) => (
          <span key={card.id} className="pick" style={place(cards.findIndex(c => c.id === card.id), true)} aria-hidden="true">
            {selected.length > 1 && n === selected.length - 1 && <span className="pick-top">Top</span>}
            <span className="pick-number">{n + 1}</span>
          </span>
        ))}
      </div>
    </div>
  );
};

export default Hand;
