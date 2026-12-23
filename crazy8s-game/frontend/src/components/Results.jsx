import Dialog from './Dialog';

const Results = ({ game, me, isHost, send, onLeave, onNextGame, onSolo, onSoloAgain, result, signedIn, keptClaim, onAccount }) => {
  const winner = game.tournament.winner;
  const title = winner?.id === me ? 'You win!' : `${winner?.name} wins`;

  if (game.solo) {
    const bots = game.players.length - 1;
    return (
      <Dialog title={title}>
        <p>{winner?.id === me ? `You beat ${bots === 1 ? 'a' : bots} ${game.solo} bot${bots === 1 ? '' : 's'}.` : 'Better luck next time.'}</p>
        <button type="button" className="button" onClick={onSoloAgain}>Play again</button>
        <button type="button" className="button button-quiet" onClick={onSolo}>Change the bots</button>
        <button type="button" className="button button-quiet" onClick={onLeave}>Back to the start</button>
      </Dialog>
    );
  }

  if (game.isPublic) {
    // A game played as a guest is only mine once signing in has claimed it
    const isSaved = result?.claim ? result.claim === keptClaim : result?.saved;
    return (
      <Dialog title={title}>
        <p>{winner?.id === me ? 'You outlasted the whole table.' : 'Better luck next time.'}</p>
        {signedIn && result && <p>{isSaved ? 'This game is saved to your account.' : "Sorry, this game couldn't be saved to your account."}</p>}
        <button type="button" className="button" onClick={onNextGame}>Play again</button>
        {!signedIn && onAccount && result?.claim && <button type="button" className="button button-quiet" onClick={onAccount}>Sign in to keep this result</button>}
        <button type="button" className="button button-quiet" onClick={onLeave}>Back to the start</button>
      </Dialog>
    );
  }

  const votes = game.playAgainVoting;
  const voted = (id) => votes?.votedPlayers.some(p => p.id === id);
  const here = game.players.filter(p => p.isConnected);
  const waiting = here.filter(p => !voted(p.id));

  let status = 'Everyone is ready. Waiting for the host to start.';
  if (here.length < 2) status = 'Everyone else has left.';
  else if (waiting.length) status = `Waiting for ${new Intl.ListFormat('en').format(waiting.map(p => (p.id === me ? 'you' : p.name)))}.`;

  return (
    <Dialog title={title}>
      <p>Play again with the same people?</p>
      <p>{status}</p>
      {here.length > 1 && !voted(me) && (
        <button type="button" className="button" onClick={() => send('votePlayAgain')}>Play again</button>
      )}
      {isHost && voted(me) && (
        <button type="button" className="button" disabled={!votes.canStartGame || here.length < 2} onClick={() => send('startNewGame')}>
          Start new game
        </button>
      )}
      <button type="button" className="button button-quiet" onClick={onLeave}>Leave game</button>
    </Dialog>
  );
};

export default Results;
