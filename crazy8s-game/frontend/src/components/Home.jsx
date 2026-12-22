import { useState } from 'react';
import { CardFace } from './Card';
import { SUITS } from '../game/cards';

const Home = ({ send }) => {
  const [joining, setJoining] = useState(false);
  const [name, setName] = useState('');
  const [gameId, setGameId] = useState('');

  const submit = (e) => {
    e.preventDefault();
    if (joining) send('joinGame', { playerName: name, gameId });
    else send('createGame', { playerName: name });
  };

  return (
    <main className="page">
      <div className="home-cards" aria-hidden="true">
        {SUITS.map(suit => <CardFace key={suit} card={{ rank: '8', suit }} />)}
      </div>
      <h1>Crazy 8's</h1>
      <p>Empty your hand before everyone else does.</p>
      <form className="home-form" onSubmit={submit}>
        <label>
          Your name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} required autoComplete="nickname" />
        </label>
        {joining && (
          <label>
            Game ID
            <input value={gameId} onChange={(e) => setGameId(e.target.value)} required autoFocus autoCapitalize="none" autoComplete="off" spellCheck="false" />
          </label>
        )}
        <button type="submit" className="button">{joining ? 'Join game' : 'Create a game'}</button>
        <button type="button" className="button button-quiet" onClick={() => setJoining(!joining)}>
          {joining ? 'Create a game instead' : 'Join a game'}
        </button>
      </form>
    </main>
  );
};

export default Home;
