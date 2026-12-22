import { useEffect, useState } from 'react';
import Dialog from './Dialog';

const names = (players) => new Intl.ListFormat('en').format(players.map(p => p.name));

const useSecondsUntil = (time) => {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const ticker = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(ticker);
  }, []);
  return time ? Math.max(0, Math.ceil((time - now) / 1000)) : null;
};

const RoundEnd = ({ game, me, nextRoundAt, onStart, onLeave }) => {
  const seconds = useSecondsUntil(nextRoundAt);
  const through = game.players.filter(p => p.isSafe && !p.isEliminated);
  const iAmThrough = through.some(p => p.id === me);

  return (
    <Dialog title={iAmThrough ? "You're through!" : "You're out"}>
      <p>{names(through)} go on to round {game.tournament.currentRound}.</p>
      <p>{seconds ? `It starts in ${seconds}.` : 'It starts in a moment.'}</p>
      {iAmThrough
        ? <button type="button" className="button" onClick={onStart}>Start now</button>
        : <button type="button" className="button button-quiet" onClick={onLeave}>Leave game</button>}
    </Dialog>
  );
};

export default RoundEnd;
