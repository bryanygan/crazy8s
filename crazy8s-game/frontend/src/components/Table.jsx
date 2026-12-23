import { useEffect, useRef, useState } from 'react';
import { CardFace } from './Card';
import Chat from './Chat';
import Coach from './Coach';
import Dialog, { TurnNote } from './Dialog';
import DrawCue, { useRecentDraw } from './DrawCue';
import Flight from './Flight';
import Hand from './Hand';
import Menu from './Menu';
import Phrases from './Phrases';
import Results from './Results';
import RoundEnd from './RoundEnd';
import Seat from './Seat';
import SuitPicker from './SuitPicker';
import { SuitClock } from './SuitMark';
import Trail from './Trail';
import { cardName, sortHand } from '../game/cards';
import { useLanding } from '../hooks/useLanding';
import { useRoomColour } from '../hooks/useRoomColour';
import { useTip } from '../hooks/useTip';
import { isPlayable, togglePick, whatFits, whyNot } from '../game/rules';

const DOUBLE_TAP_MS = 600;

// Everyone else in turn order, starting with the player after me
const othersInOrder = (players, me) => {
  const mine = players.findIndex(p => p.id === me);
  return [...players.slice(mine + 1), ...players.slice(0, mine)];
};

// The latest thing each player said, for a few seconds
const useSpoken = (message) => {
  const [recent, setRecent] = useState([]);
  useEffect(() => {
    if (!message) return;
    setRecent(all => [...all.filter(m => m.playerId !== message.playerId), message]);
    setTimeout(() => setRecent(all => all.filter(m => m !== message)), 3000);
  }, [message]);
  return (playerId) => recent.find(m => m.playerId === playerId)?.text;
};

// `coach` is only there in the tutorial, which runs on this same table
const Table = ({ state, isHost, settings, onSettings, signedIn, keptClaim, onAccount, onSolo, onSoloAgain, coach }) => {
  const { game, me, hand, clock, messages, nextRoundAt, send, leave, playNow, muted, toggleMute } = state;
  const [selected, setSelected] = useState([]);
  const [problem, setProblem] = useState('');
  const [open, setOpen] = useState(null); // 'suit', 'menu' or 'chat'
  const [read, setRead] = useState(0); // the last message seen
  const drewAt = useRef(0);

  const myTurn = game.currentPlayerId === me;
  const mustDecide = myTurn && game.pendingTurnPass === me; // drew, and may still play
  const myself = game.players.find(p => p.id === me);
  const between = game.gameState === 'playing' && !game.tournament.roundInProgress;
  const lastMove = game.trail?.at(-1)?.id;
  const { quickCards } = settings;
  const { flying, afterDraw, land, top, suit, trail } = useLanding(game, quickCards);
  // Give the last play a moment before a dialog covers the pile. Rejoining
  // a finished round goes straight to the result.
  const ended = between || game.gameState === 'finished';
  const [showResult, setShowResult] = useState(ended);
  useEffect(() => {
    if (!ended || !quickCards) {
      setShowResult(ended);
      return;
    }
    const timer = setTimeout(() => setShowResult(true), 650);
    return () => clearTimeout(timer);
  }, [ended, quickCards]);
  const stack = quickCards && trail.findLast(move => move.type === 'played')?.cards;
  const myDraw = useRecentDraw(trail, me);
  // The server appends drawn cards before we sort them for display.
  const drawn = myDraw && !game.trail.some(move => move.playerId === me && move.id > myDraw.id)
    ? hand.slice(-myDraw.count) : [];
  useRoomColour(suit);
  const tableRef = useRef(null);
  const launchedRef = useRef(null); // where my last cards left my hand
  const isIdle = game.idle?.includes(me);
  const nameOf = (id) => game.players.find(p => p.id === id)?.name;
  const canPlaySomething = hand.some(card => isPlayable(card, [], game));

  // Picks only make sense for the table they were made on
  useEffect(() => {
    setSelected([]);
    setProblem('');
    setOpen(o => (o === 'suit' ? null : o));
  }, [lastMove, game.currentPlayerId, game.roundNumber]);

  const [tip, closeTip] = useTip(game, hand, myTurn && !flying && !coach);
  const saidBy = useSpoken(game.isPublic ? messages.at(-1) : null);

  useEffect(() => {
    if (open === 'chat' && messages.length) setRead(messages.at(-1).id);
  }, [open, messages]);

  // The tutorial's instructions come back once a mistake has been explained
  useEffect(() => {
    if (!coach || !problem) return undefined;
    const timer = setTimeout(() => setProblem(''), 3000);
    return () => clearTimeout(timer);
  }, [coach, problem]);

  const pick = (card) => {
    if (coach && !myTurn) return; // only watching or reading
    if (coach?.next) return;
    if (!myTurn) return setProblem("It's not your turn yet");
    if (!isPlayable(card, selected, game)) return setProblem(whyNot(selected, game));
    setProblem('');
    setSelected(togglePick(selected, card, game));
  };

  const play = (declaredSuit) => {
    launchedRef.current = quickCards ? null : selected.map(({ id, rank, suit: s }) => {
      const card = tableRef.current.querySelector(`[data-card="${CSS.escape(id)}"]`);
      const box = card.getBoundingClientRect();
      const topCard = tableRef.current.querySelector('.top-card');
      return { rank, suit: s, x: box.left + box.width / 2, y: box.top + box.height / 2, scale: card.offsetWidth / topCard.offsetWidth };
    });
    send('playCard', { cards: selected, declaredSuit });
    setOpen(null);
    setSelected([]);
  };

  const hint = () => {
    if (problem) return problem;
    // The new card isn't on the pile yet, so there is nothing to go by
    if (flying) return flying.playerId === me ? '\u00a0' : `${nameOf(flying.playerId)} is playing`;
    if (myself?.isEliminated) return "You're out of this one";
    if (myself?.isSafe) return "You're safe! Watch the rest";
    if (!myTurn) return `${game.currentPlayer ?? 'Nobody'} is playing`;
    if (selected.length > 1) return `The ${cardName(selected.at(-1))} goes on top`;
    if (selected.length === 1) return 'Play it, or add more cards';
    if (!canPlaySomething) return mustDecide ? 'Nothing fits, so pass' : game.drawStack ? `You have to draw ${game.drawStack}` : 'Nothing fits, so draw a card';
    return `Play ${whatFits(game)}`;
  };

  const skipAhead = () => send('skipAhead');
  const nextGame = () => playNow();
  const drawLabel = mustDecide ? 'Pass' : `Draw${game.drawStack ? ` ${game.drawStack}` : ''}`;
  const drawOrPass = () => {
    // The second tap of a double tap would pass, or draw again
    if (Date.now() - drewAt.current < DOUBLE_TAP_MS) return;
    drewAt.current = Date.now();
    setProblem('');
    send(mustDecide ? 'passTurnAfterDraw' : 'drawCard');
  };
  // A bot may have played something else for me, so check these are the same cards
  const launched = launchedRef.current;
  const from = flying?.playerId === me && launched?.length === flying.cards.length
    && flying.cards.every((c, i) => c.rank === launched[i].rank && c.suit === launched[i].suit) ? launched : null;
  const unread = !game.isPublic && messages.at(-1)?.id > read && open !== 'chat';

  const turnNote = open && myTurn && !between && !coach ? { timeLeft: clock?.timeLeft ?? null } : null;

  return (
    <TurnNote.Provider value={turnNote}>
    <main className="table" ref={tableRef} data-quick={quickCards || undefined} data-my-turn={myTurn || undefined} data-coach={coach ? true : undefined}>
      <header className="table-bar">
        <span>{coach?.label ?? `Round ${game.roundNumber}`}</span>
        {saidBy(me) && <span className="said" role="status"><span className="sr-only">You said </span>{saidBy(me)}</span>}
        {coach ? <button type="button" onClick={coach.onLeave}>Leave</button> : <span>
          {!game.solo && <button type="button" onClick={() => setOpen('chat')}>{game.isPublic ? 'Say' : 'Chat'}{unread && <i className="unread" />}{unread && <span className="sr-only">, new messages</span>}</button>}
          <button type="button" onClick={() => setOpen('menu')}>Menu</button>
        </span>}
      </header>

      <ul className="seats" data-count={game.players.length - 1} aria-label="Other players">
        {othersInOrder(game.players, me).map(p => (
          <Seat key={p.id} player={p} said={saidBy(p.id)} isTurn={p.id === game.currentPlayerId} trail={trail} quickCards={quickCards} />
        ))}
      </ul>

      {coach ? <Coach title={coach.title} say={problem || coach.say} /> : (
        <Trail game={{ ...game, trail }} me={me}>
          {tip && <div className="tip" role="status"><p>{tip}</p><button type="button" onClick={closeTip}>Got it</button></div>}
        </Trail>
      )}

      <div className="centre">
        <SuitClock suit={suit} clock={clock} />
        <div className="piles">
          <button type="button" className="draw-pile" disabled={!myTurn || mustDecide} onClick={drawOrPass} aria-label="Draw from the pile">
            <span>{game.drawStack ? `+${game.drawStack}` : ''}</span>
          </button>
          <span className="top-card" role="img" aria-label={`Top card, ${cardName(top)}. Suit in play, ${suit.toLowerCase()}`}>
            <CardFace card={top} />
          </span>
          {stack?.length > 1 && (
            <span className="played-stack" role="img" aria-label={`Cards played in order, ${stack.map(cardName).join(', ')}`}>
              {stack.map((card, i) => <CardFace key={i} card={card} />)}
            </span>
          )}
          {clock?.timeLeft != null && <p className="seconds" data-low={clock.isWarning || undefined}>{clock.timeLeft}<span className="sr-only"> seconds left</span></p>}
        </div>
      </div>

      {!coach && <p className="hint" role="status" data-problem={problem ? true : undefined}>{hint()}</p>}

      <Hand
        cards={sortHand(hand, settings.sort)}
        drawn={drawn}
        selected={selected}
        canPick={(card) => !settings.showPlayable || !myTurn || flying || isPlayable(card, selected, game)}
        onPick={pick}
      >
        <DrawCue draw={drawn.length ? myDraw : null} quickCards={quickCards} />
      </Hand>

      {coach?.next ? (
        <div className="actions actions-one">
          <button type="button" className="button" disabled={Boolean(flying)} onClick={coach.next}>Next</button>
        </div>
      ) : game.solo && (myself?.isSafe || myself?.isEliminated) ? (
        <div className="actions actions-one">
          <button type="button" className="button" disabled={between || game.gameState !== 'playing'} onClick={skipAhead}>{myself.isEliminated ? 'See who wins' : 'Skip to the next round'}</button>
        </div>
      ) : game.isPublic && myself?.isEliminated ? (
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


      {flying && <Flight key={flying.id} move={flying} from={from} afterDraw={afterDraw} onLand={land} />}

      {between && showResult && !flying && <RoundEnd game={game} me={me} nextRoundAt={nextRoundAt} onStart={() => send('startNextRound')} onLeave={leave} onNextGame={nextGame} onSoloAgain={onSoloAgain} onSkip={skipAhead} />}
      {game.gameState === 'finished' && showResult && !flying && <Results game={game} me={me} isHost={isHost} send={send} onLeave={leave} onNextGame={nextGame} onSolo={onSolo} onSoloAgain={onSoloAgain} result={state.result} signedIn={signedIn} keptClaim={keptClaim} onAccount={onAccount} />}
      {isIdle && !myself?.isEliminated && !myself?.isSafe && !between && game.gameState === 'playing' && (
        <Dialog title="Still there?">
          <p>You missed a couple of turns, so a bot is playing for you.</p>
          <button type="button" className="button" onClick={() => send('imBack')}>I'm back</button>
          <button type="button" className="button button-quiet" onClick={leave}>Leave game</button>
        </Dialog>
      )}
      {open === 'suit' && (
        <SuitPicker left={hand.filter(card => !selected.some(s => s.id === card.id))} onPick={play} onClose={() => setOpen(null)} />
      )}
      {open === 'menu' && (
        <Menu game={game} isHost={isHost} settings={settings} onSettings={onSettings} onSolo={() => { setOpen(null); onSolo(); }} onLeave={leave} onClose={() => setOpen(null)} />
      )}
      {open === 'chat' && game.isPublic && (
        <Phrases game={game} me={me} muted={muted} onMute={toggleMute} send={send} onClose={() => setOpen(null)} />
      )}
      {open === 'chat' && !game.isPublic && <Chat messages={messages} onSend={(text) => send('chat message', text)} onClose={() => setOpen(null)} />}
    </main>
    </TurnNote.Provider>
  );
};

export default Table;
