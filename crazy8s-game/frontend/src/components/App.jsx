import { useEffect } from 'react';
import { useGame } from '../hooks/useGame';
import { timerSettings, useSettings } from '../hooks/useSettings';
import { suitInPlay } from '../game/rules';
import Home from './Home';
import Matching from './Matching';
import Table from './Table';
import Toasts from './Toasts';
import WaitingRoom from './WaitingRoom';

// The whole page, including the phone's own status bar, takes the suit's colour
const useRoomColour = (suit) => {
  useEffect(() => {
    document.documentElement.dataset.room = suit;
    const colour = getComputedStyle(document.documentElement).getPropertyValue('--room').trim();
    if (colour) document.querySelector('meta[name=theme-color]')?.setAttribute('content', colour);
  }, [suit]);
};

const App = () => {
  const state = useGame();
  const [settings, changeSettings] = useSettings();
  const { connected, rejoining, me, game, send, leave, playNow, toasts } = state;
  const inRoom = game?.gameState === 'waiting';
  const isHost = !game?.isPublic && game?.gameCreator === me;

  useRoomColour(game && !inRoom ? suitInPlay(game) : 'Hearts');

  const onSettings = (changes) => {
    changeSettings(changes);
    if ('turnSeconds' in changes && isHost) send('updateTimerSettings', { timerSettings: timerSettings(changes.turnSeconds) });
  };

  let screen;
  if (!connected || rejoining) {
    screen = (
      <main className="page" role="status">
        <h1>{game || rejoining ? 'Getting you back to your game' : 'Connecting'}</h1>
        <p>{game || rejoining ? 'Your seat is being held for you.' : 'This usually takes a second or two.'}</p>
      </main>
    );
  } else if (!game) {
    screen = <Home send={send} playNow={playNow} />;
  } else if (inRoom && game.isPublic) {
    screen = <Matching game={game} me={me} onLeave={leave} />;
  } else if (inRoom) {
    screen = <WaitingRoom game={game} me={me} isHost={isHost} settings={settings} onSettings={onSettings} send={send} onLeave={leave} />;
  } else {
    screen = <Table state={state} isHost={isHost} settings={settings} onSettings={onSettings} />;
  }

  return <>{screen}<Toasts toasts={toasts} /></>;
};

export default App;
