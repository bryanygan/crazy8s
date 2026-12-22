import { useSecondsUntil } from '../hooks/useSecondsUntil';

const SEATS = 4;

// Waiting for strangers after "Play now". The server starts the game by itself.
const Matching = ({ game, me, onLeave }) => {
  const seconds = useSecondsUntil(game.startsAt);
  const seats = Array.from({ length: SEATS }, (_, i) => game.players[i]);

  return (
    <main className="page">
      <h1>Finding players</h1>
      <p>{seconds ? `Starts in ${seconds}. Bots take any empty seats.` : 'Dealing the cards.'}</p>
      <ul className="players" aria-live="polite">
        {seats.map((p, i) => (
          <li key={p?.id ?? i} data-empty={!p || undefined}>{p ? <strong><bdi>{p.name}</bdi>{p.id === me && ' (you)'}</strong> : 'Empty seat'}</li>
        ))}
      </ul>
      <button type="button" className="button button-line" onClick={onLeave}>Cancel</button>
    </main>
  );
};

export default Matching;
