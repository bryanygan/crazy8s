import { useState } from 'react';
import Choice from './Choice';
import { TURN_LIMITS } from './Menu';
import { timerSettings } from '../hooks/useSettings';
import { inviteLink } from '../utils/invite';

const MAX_PLAYERS = 4;

const WaitingRoom = ({ game, me, isHost, settings, onSettings, send, onLeave }) => {
  const [copied, setCopied] = useState(false);
  const host = game.players.find(p => p.id === game.gameCreator);
  const enough = game.players.length > 1;
  const link = inviteLink(game.gameId);

  const share = async () => {
    try {
      // Phones have a share sheet. On a computer, copying is more useful.
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: "Crazy 8's", text: "Join my game of Crazy 8's", url: link });
        return;
      }
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      // Closed the share sheet, or copying is blocked. The code is on screen.
    }
  };

  const role = (p) => {
    if (p.isBot) return 'Bot';
    if (p.id === game.gameCreator) return 'Host';
    return p.isConnected ? 'Here' : 'Away';
  };

  return (
    <main className="page">
      <h1>{enough ? 'Ready when you are' : 'Invite your friends'}</h1>
      <p>Send them the link, or tell them the room code.</p>
      <div className="room-code">
        <strong>{game.gameId}</strong>
        <button type="button" className="button" onClick={share}>{copied ? 'Copied' : 'Share link'}</button>
      </div>
      <ul className="players">
        {game.players.map(p => (
          <li key={p.id}>
            {p.name}{p.id === me && ' (you)'}
            <span>
              {role(p)}
              {isHost && p.id !== me && (
                <button type="button" aria-label={`Remove ${p.name}`} onClick={() => send('removePlayer', { playerId: p.id })}>Remove</button>
              )}
            </span>
          </li>
        ))}
        {isHost && game.players.length < MAX_PLAYERS && (
          <li><button type="button" onClick={() => send('addBot')}>Add a bot</button></li>
        )}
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
      <button type="button" className="button button-quiet" onClick={onLeave}>Leave room</button>
    </main>
  );
};

export default WaitingRoom;
