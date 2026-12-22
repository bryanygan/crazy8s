import { useState } from 'react';
import Choice from './Choice';
import { TURN_LIMITS } from './Menu';
import { timerSettings } from '../hooks/useSettings';

const WaitingRoom = ({ game, me, isHost, settings, onSettings, send, onLeave }) => {
  const [copied, setCopied] = useState(false);
  const host = game.players.find(p => p.id === game.gameCreator);
  const enough = game.players.length > 1;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(game.gameId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      // The ID is on screen to copy by hand
    }
  };

  return (
    <main className="page">
      <h1>{enough ? 'Ready when you are' : 'Invite your friends'}</h1>
      <p>They choose "Join a game" and enter this ID. Up to 4 can play.</p>
      <div className="game-id">
        <strong>{game.gameId}</strong>
        <button type="button" className="button" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
      </div>
      <ul className="players">
        {game.players.map(p => (
          <li key={p.id}>
            {p.name}{p.id === me && ' (you)'}
            <span>{p.id === game.gameCreator ? 'Host' : p.isConnected ? 'Here' : 'Away'}</span>
          </li>
        ))}
      </ul>
      {isHost && (
        <Choice label="Time per turn" value={settings.turnSeconds} options={TURN_LIMITS} onChange={(turnSeconds) => onSettings({ turnSeconds })} />
      )}
      {isHost
        ? (
          <button type="button" className="button" disabled={!enough} onClick={() => send('startGame', { timerSettings: timerSettings(settings.turnSeconds) })}>
            {enough ? 'Start game' : 'Waiting for someone to join'}
          </button>
        )
        : <p role="status">Waiting for {host?.name} to start the game.</p>}
      <button type="button" className="button button-quiet" onClick={onLeave}>Leave game</button>
    </main>
  );
};

export default WaitingRoom;
