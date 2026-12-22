import { useState } from 'react';
import Dialog from './Dialog';

// Sent by position. Keep the order the same as backend/src/realtime/strangers.js
const PHRASES = ['Hello!', 'Good luck!', 'Nice one!', 'Oh no!', 'Sorry!', 'Thanks!', 'So close!', 'Good game!'];

// What strangers can say to each other
const Phrases = ({ game, me, muted, onMute, send, onClose }) => {
  const [reported, setReported] = useState([]);
  const people = game.players.filter(p => p.id !== me && !p.isBot);

  const say = (i) => {
    send('phrase', i);
    onClose();
  };
  const report = (id) => {
    send('report', { playerId: id });
    setReported([...reported, id]);
  };

  return (
    <Dialog title="Say something" onClose={onClose}>
      <div className="phrases">
        {PHRASES.map((phrase, i) => <button key={phrase} type="button" onClick={() => say(i)}>{phrase}</button>)}
      </div>
      {people.length > 0 && (
        <ul className="people">
          {people.map(p => (
            <li key={p.id}>
              <span>{p.name}</span>
              <button type="button" aria-label={`${muted.includes(p.id) ? 'Unmute' : 'Mute'} ${p.name}`} onClick={() => onMute(p.id)}>{muted.includes(p.id) ? 'Unmute' : 'Mute'}</button>
              <button type="button" aria-label={`Report the name ${p.name}`} disabled={reported.includes(p.id)} onClick={() => report(p.id)}>
                {reported.includes(p.id) ? 'Reported' : 'Report name'}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="button button-quiet" onClick={onClose}>Back to the game</button>
    </Dialog>
  );
};

export default Phrases;
