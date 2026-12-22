import { useEffect, useState } from 'react';
import { CardFace } from './Card';
import Chat from './Chat';
import Dialog from './Dialog';
import Hand from './Hand';
import Menu from './Menu';
import Phrases from './Phrases';
import Results from './Results';
import RoundEnd from './RoundEnd';
import Seat from './Seat';
import SuitPicker from './SuitPicker';
import { SuitClock } from './SuitMark';
import Trail from './Trail';
import { cardName, parseCard, sortHand } from '../game/cards';
import { isPlayable, suitInPlay, togglePick, whatFits, whyNot } from '../game/rules';

// Everyone else in turn order, starting with the player after me
const othersInOrder = (players, me) => {
  const mine = players.findIndex(p => p.id === me);
  return [...players.slice(mine + 1), ...players.slice(0, mine)];
};

const Table = ({ state, isHost, settings, onSettings }) => {
  const { game, me, hand, clock, messages, nextRoundAt, send, leave, playNow, muted, toggleMute } = state;
  const [selected, setSelected] = useState([]);
  const [problem, setProblem] = useState('');
  const [open, setOpen] = useState(null); // 'suit', 'menu' or 'chat'
  const [read, setRead] = useState(0);

  const myTurn = game.currentPlayerId === me;
  const mustDecide = myTurn && game.pendingTurnPass === me; // drew, and may still play
  const myself = game.players.find(p => p.id === me);
  const between = game.gameState === 'playing' && !game.tournament.roundInProgress;
  const lastMove = game.trail?.at(-1)?.id;
  const top = parseCard(game.topCard);
  const isIdle = game.idle?.includes(me);
  const canPlaySomething = hand.some(card => isPlayable(card, [], game));

  // Picks only make sense for the table they were made on
  useEffect(() => {
    setSelected([]);
    setProblem('');
    setOpen(o => (o === 'suit' ? null : o));
  }, [lastMove, game.currentPlayerId, game.roundNumber]);

  // Set phrases pop up briefly, since there is no conversation to open
  const [spoken, setSpoken] = useState(null);
  const lastSaid = game.isPublic ? messages.at(-1) : null;
  useEffect(() => {
    setSpoken(lastSaid);
    const timer = setTimeout(() => setSpoken(null), 3000);
    return () => clearTimeout(timer);
  }, [lastSaid]);

  useEffect(() => {
    if (open === 'chat') setRead(messages.length);
  }, [open, messages]);

  const pick = (card) => {
    if (!myTurn) return setProblem("It's not your turn yet.");
    if (!isPlayable(card, selected, game)) return setProblem(whyNot(card, selected, game));
    setProblem('');
    setSelected(togglePick(selected, card, game));
  };

  const play = (declaredSuit) => {
    send('playCard', { cards: selected, declaredSuit });
    setOpen(null);
    setSelected([]);
  };

  const hint = () => {
    if (problem) return problem;
    if (myself?.isEliminated) return "You're out. Stay to watch, or leave from the menu.";
    if (myself?.isSafe) return "You're safe! Waiting for the round to end.";
    if (!myTurn) return `${game.currentPlayer ?? 'Nobody'} is playing`;
    if (selected.length > 1) return `The ${cardName(selected.at(-1))} goes on top`;
    if (selected.length === 1) return 'Play it, or add more cards';
    if (!canPlaySomething) return mustDecide ? 'Nothing fits. Pass your turn.' : game.drawStack ? `You have to draw ${game.drawStack}` : 'Nothing fits. Draw a card.';
    const fits = `Play ${whatFits(game)}`;
    if (game.drawStack) return `${fits}, or draw ${game.drawStack}`;
    return mustDecide ? `${fits}, or pass` : fits;
  };

  const nextGame = () => playNow();
  const drawLabel = mustDecide ? 'Pass' : `Draw${game.drawStack ? ` ${game.drawStack}` : ''}`;
  const drawOrPass = () => send(mustDecide ? 'passTurnAfterDraw' : 'drawCard');
  const unread = !game.isPublic && messages.length > read && open !== 'chat';

  return (
    <main className="table" data-my-turn={myTurn || undefined}>
      <header className="table-bar">
        <span>Round {game.roundNumber}</span>
        <span>
          <button type="button" onClick={() => setOpen('chat')}>{game.isPublic ? 'Say' : 'Chat'}{unread && <i className="unread" />}{unread && <span className="sr-only">, new messages</span>}</button>
          <button type="button" onClick={() => setOpen('menu')}>Menu</button>
        </span>
      </header>

      <ul className="seats" data-count={game.players.length - 1} aria-label="Other players">
        {othersInOrder(game.players, me).map(p => <Seat key={p.id} player={p} isTurn={p.id === game.currentPlayerId} />)}
      </ul>

      <Trail game={game} me={me} />

      <div className="centre">
        <SuitClock suit={suitInPlay(game)} clock={clock} />
        <div className="piles">
          <button type="button" className="draw-pile" disabled={!myTurn || mustDecide} onClick={drawOrPass} aria-label="Draw from the pile">
            <span>{game.drawStack ? `+${game.drawStack}` : ''}</span>
          </button>
          <span key={lastMove} className="top-card" role="img" aria-label={`Top card, ${cardName(top)}. Suit in play, ${suitInPlay(game).toLowerCase()}`}>
            <CardFace card={top} />
          </span>
        </div>
        {clock?.timeLeft != null && <p className="seconds" data-low={clock.isWarning || undefined}>{clock.timeLeft}<span className="sr-only"> seconds left</span></p>}
      </div>

      <p className="hint" role="status" data-problem={problem ? true : undefined}>{hint()}</p>

      <Hand
        cards={sortHand(hand, settings.sort)}
        selected={selected}
        canPick={(card) => !settings.showPlayable || !myTurn || isPlayable(card, selected, game)}
        onPick={pick}
      />

      {game.isPublic && myself?.isEliminated ? (
        <div className="actions actions-one">
          <button type="button" className="button" onClick={nextGame}>Play a new game</button>
        </div>
      ) : (
      <div className="actions">
        <button
          type="button"
          className="button"
          disabled={!myTurn || !selected.length}
          onClick={() => (selected.some(card => card.rank === '8') ? setOpen('suit') : play())}
        >
          {selected.length ? `Play ${selected.length} card${selected.length > 1 ? 's' : ''}` : 'Play'}
        </button>
        <button type="button" className="button button-line" disabled={!myTurn} onClick={drawOrPass}>{drawLabel}</button>
      </div>
      )}

      {spoken && <p className="spoken" key={messages.length} role="status">{spoken.playerId === me ? 'You' : spoken.name}: {spoken.text}</p>}

      {between && <RoundEnd game={game} me={me} nextRoundAt={nextRoundAt} onStart={() => send('startNextRound')} onLeave={leave} onNextGame={nextGame} />}
      {game.gameState === 'finished' && <Results game={game} me={me} isHost={isHost} send={send} onLeave={leave} onNextGame={nextGame} />}
      {isIdle && !between && game.gameState === 'playing' && (
        <Dialog title="Still there?">
          <p>You missed a couple of turns, so a bot is playing for you.</p>
          <button type="button" className="button" onClick={() => send('imBack')}>I'm back</button>
        </Dialog>
      )}
      {open === 'suit' && (
        <SuitPicker left={hand.filter(card => !selected.some(s => s.id === card.id))} onPick={play} onClose={() => setOpen(null)} />
      )}
      {open === 'menu' && (
        <Menu game={game} isHost={isHost} settings={settings} onSettings={onSettings} onLeave={leave} onClose={() => setOpen(null)} />
      )}
      {open === 'chat' && game.isPublic && (
        <Phrases game={game} me={me} muted={muted} onMute={toggleMute} send={send} onClose={() => setOpen(null)} />
      )}
      {open === 'chat' && !game.isPublic && <Chat messages={messages} onSend={(text) => send('chat message', text)} onClose={() => setOpen(null)} />}
    </main>
  );
};

export default Table;
