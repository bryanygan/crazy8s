import { useState } from 'react';
import Dialog from './Dialog';
import Choice from './Choice';
import Rules from './Rules';

export const TURN_LIMITS = [[30, '30 sec'], [60, '1 min'], [120, '2 min'], [0, 'None']];

export const CardMotion = ({ settings, onSettings }) => settings.reducedMotion ? (
  <p className="menu-note">Cards appear instantly because your device has reduced motion on.</p>
) : (
  <>
    <Choice
      label="Card animations"
      value={settings.quickCards ?? false}
      options={[[false, 'Smooth'], [true, 'Quick']]}
      onChange={(quickCards) => onSettings({ quickCards })}
    />
    <p className="menu-note">Quick skips the animation and shows stacked cards side by side.</p>
  </>
);

const Menu = ({ game, isHost, settings, onSettings, onSolo, onLeave, onClose }) => {
  const [leaving, setLeaving] = useState(false);
  const [reading, setReading] = useState(false);
  if (reading) return <Rules onClose={onClose} />;
  if (leaving) {
    return (
      <Dialog title="Leave this game?" onClose={() => setLeaving(false)}>
        <p>You can't come back to it.{!game.solo && ' A bot will play your cards.'}</p>
        {game.isPublic && <p>If you often leave early, you'll have to wait before your next game.</p>}
        <button type="button" className="button" onClick={onLeave}>Leave game</button>
        <button type="button" className="button button-quiet" onClick={() => setLeaving(false)}>Keep playing</button>
      </Dialog>
    );
  }
  return (
    <Dialog title="Menu" onClose={onClose}>
      <Choice
        label="Sort my cards"
        value={settings.sort}
        options={[['suit', 'By suit'], ['rank', 'By rank'], ['none', 'As dealt']]}
        onChange={(sort) => onSettings({ sort })}
      />
      <Choice
        label="Fade cards I can't play"
        value={settings.showPlayable}
        options={[[true, 'On'], [false, 'Off']]}
        onChange={(showPlayable) => onSettings({ showPlayable })}
      />
      <CardMotion settings={settings} onSettings={onSettings} />
      {isHost && (
        <Choice
          label={game.solo ? 'Time per turn' : 'Time per turn, for everyone'}
          value={game.turnSeconds ?? settings.turnSeconds}
          options={TURN_LIMITS}
          onChange={(turnSeconds) => onSettings({ turnSeconds })}
        />
      )}
      {game.players.some(p => p.isBot) && (
        <Choice
          label="Bot speed"
          value={settings.botSpeed}
          options={[['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']]}
          onChange={(botSpeed) => onSettings({ botSpeed })}
        />
      )}
      {game.players.some(p => p.isBot) && game.players.filter(p => !p.isBot).length > 1 && (
        <p className="menu-note">Bots go at the slowest speed anyone here picks.</p>
      )}
      {!game.isPublic && !game.solo && <p className="menu-id">Room code <strong>{game.gameId}</strong></p>}
      <button type="button" className="button" onClick={onClose}>Back to the game</button>
      {game.solo && <button type="button" className="button button-quiet" onClick={onSolo}>Start a new game</button>}
      <button type="button" className="button button-quiet" onClick={() => setReading(true)}>Rules</button>
      <button type="button" className="button button-quiet" onClick={() => setLeaving(true)}>Leave game</button>
    </Dialog>
  );
};

export default Menu;
