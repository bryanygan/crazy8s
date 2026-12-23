import { useState } from 'react';
import { CardFace } from './Card';
import { SUITS } from '../game/cards';
import { timerSettings } from '../hooks/useSettings';
import { saveName, savedName } from '../utils/guest';
import { hasLearned } from '../utils/learned';
import { cleanCode, clearInvite, inviteCode } from '../utils/invite';

const Home = ({ send, playNow, onSolo, turnSeconds, onLearn, signedIn, onAccount }) => {
  const [invite, setInvite] = useState(inviteCode);
  const [joining, setJoining] = useState(Boolean(invite));
  const [name, setName] = useState(savedName);
  const [code, setCode] = useState(invite);

  // Every button needs a name first, so they all submit the same form
  const submit = (e) => {
    e.preventDefault();
    saveName(name.trim());
    if (joining) send('joinGame', { playerName: name, gameId: cleanCode(code) });
    else if (e.nativeEvent.submitter?.value === 'solo') onSolo();
    else if (e.nativeEvent.submitter?.value === 'private') send('createGame', { playerName: name, timerSettings: timerSettings(turnSeconds) });
    else playNow(name);
  };

  // Leaves this page, so remember what was typed
  const goTo = (open) => () => {
    if (name.trim()) saveName(name.trim());
    open();
  };
  const learn = goTo(onLearn);

  const stopJoining = () => {
    clearInvite();
    setInvite('');
    setCode('');
    setJoining(false);
  };

  return (
    <main className="page">
      <div className="home-cards" aria-hidden="true">
        {SUITS.map(suit => <CardFace key={suit} card={{ rank: '8', suit }} />)}
      </div>
      <h1>{invite ? "You're invited" : "Crazy 8's"}</h1>
      <p>{invite ? "Pick a name to join your friends for Crazy 8's." : "Get rid of your cards. Don't be the last one holding any."}</p>
      <form className="home-form" onSubmit={submit}>
        <label>
          Your name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} required pattern=".*\S.*" title="Enter a name" autoComplete="nickname" />
        </label>
        {joining ? (
          <>
            {!invite && (
              <label>
                Room code
                <input value={code} onChange={(e) => setCode(e.target.value)} required autoFocus autoCapitalize="characters" autoComplete="off" spellCheck="false" />
              </label>
            )}
            <button type="submit" className="button">Join game</button>
            <button type="button" className="button button-quiet" onClick={stopJoining}>Back</button>
          </>
        ) : (
          <>
            <button type="submit" className="button">Play now</button>
            <button type="submit" value="solo" className="button button-line">Play against bots</button>
            {!hasLearned() && <button type="button" className="button button-line" onClick={learn}>Learn how to play</button>}
            <div className="home-friends">
              <h2>Play with friends</h2>
              <button type="submit" value="private" className="button button-line">Create a room</button>
              <button type="button" className="button button-line" onClick={() => setJoining(true)}>Enter a code</button>
            </div>
          </>
        )}
        {(invite || (!joining && hasLearned())) && <button type="button" className="button button-quiet" onClick={learn}>Learn how to play</button>}
        {onAccount && !joining && <button type="button" className="button button-quiet" onClick={goTo(onAccount)}>{signedIn ? 'Your account' : 'Sign in'}</button>}
      </form>
      <p className="small-print"><a href="/privacy">Privacy</a><a href="/terms">Terms</a></p>
    </main>
  );
};

export default Home;
