import { CardFace } from './Card';
import { describeMove, summariseMove } from '../game/describe';
import { parseCard } from '../game/cards';

const SHOWN = 4;

// Recent moves, oldest first, with the latest one spelled out
const Trail = ({ game, me, children }) => {
  const moves = (game.trail || []).slice(-SHOWN);
  const latest = moves.at(-1);
  const name = (id) => (id === me ? 'You' : game.players.find(p => p.id === id)?.name);

  return (
    <div className="trail">
      <ol aria-label="Recent moves">
        {!latest && (
          <li data-latest>
            <span className="trail-move"><CardFace card={parseCard(game.topCard)} /></span>
            <span className="trail-name">Start</span>
          </li>
        )}
        {moves.map(move => (
          <li key={move.id} data-latest={move === latest || undefined}>
            <span className="trail-move" aria-hidden="true">
              {move.type === 'drew'
                ? <span className="trail-drew">+{move.count}</span>
                : <CardFace card={move.cards.at(-1)} />}
              {move.cards?.length > 1 && <span className="trail-count">{move.cards.length}</span>}
            </span>
            <span className="trail-name" aria-hidden="true">{name(move.playerId)}</span>
            <span className="sr-only">{describeMove(move, game, me)}</span>
          </li>
        ))}
      </ol>
      <p>{latest ? summariseMove(latest, game, me) : `Round ${game.roundNumber} has started`}</p>
      <span className="sr-only" aria-live="polite">{latest && describeMove(latest, game, me)}</span>
      {children}
    </div>
  );
};

export default Trail;
