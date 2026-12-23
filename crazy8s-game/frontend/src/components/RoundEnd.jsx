import Dialog from './Dialog';
import { useSecondsUntil } from '../hooks/useSecondsUntil';

const names = (players) => new Intl.ListFormat('en').format(players.map(p => p.name));

const RoundEnd = ({ game, me, nextRoundAt, onStart, onLeave, onNextGame, onSoloAgain, onSkip }) => {
  const seconds = useSecondsUntil(nextRoundAt);
  const through = game.players.filter(p => p.isSafe && !p.isEliminated);
  const iAmThrough = through.some(p => p.id === me);

  return (
    <Dialog title={iAmThrough ? "You're through!" : "You're out"}>
      <p>{names(through)} go on to round {game.tournament.currentRound}.</p>
      <p>{seconds ? `It starts in ${seconds}.` : 'It starts in a moment.'}</p>
      {iAmThrough
        ? <button type="button" className="button" onClick={onStart}>Start now</button>
        : (
          <>
            {game.solo && <button type="button" className="button" onClick={onSoloAgain}>Play again</button>}
            {game.solo && <button type="button" className="button button-quiet" onClick={onSkip}>See who wins</button>}
            {game.isPublic && <button type="button" className="button" onClick={onNextGame}>Play a new game</button>}
            <button type="button" className="button button-quiet" onClick={onLeave}>Leave game</button>
          </>
        )}
    </Dialog>
  );
};

export default RoundEnd;
