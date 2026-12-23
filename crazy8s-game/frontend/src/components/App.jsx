import { useEffect, useState } from 'react';
import { useAccount } from '../hooks/useAccount';
import { useGame } from '../hooks/useGame';
import { timerSettings, useSettings } from '../hooks/useSettings';
import Account from './Account';
import Connecting from './Connecting';
import Home from './Home';
import SoloSetup from './SoloSetup';
import Matching from './Matching';
import Table from './Table';
import Toasts from './Toasts';
import WaitingRoom from './WaitingRoom';
import Tutorial from '../tutorial/Tutorial';
import { inviteCode } from '../utils/invite';

const App = () => {
  const state = useGame();
  const [settings, changeSettings] = useSettings();
  const [learning, setLearning] = useState(false);
  const { connected, rejoining, me, game, send, leave, playNow, playSolo, dealing, toasts } = state;
  const account = useAccount({ available: state.hasAccounts, send });
  const [accountOpen, setAccountOpen] = useState(false);
  const [soloOpen, setSoloOpen] = useState(false);
  const openSolo = () => setSoloOpen(true);
  const startSolo = () => {
    setSoloOpen(false);
    playSolo(settings);
  };
  const openAccount = account.available ? () => setAccountOpen(true) : null;
  const inRoom = game?.gameState === 'waiting';
  const isHost = !game?.isPublic && game?.gameCreator === me;

  useEffect(() => {
    if (connected && !rejoining && me) send('botSpeed', { speed: settings.botSpeed, quickCards: settings.quickCards });
  }, [connected, rejoining, me, send, settings.botSpeed, settings.quickCards]);

  const onSettings = (changes) => {
    // Time alone with bots is a separate choice
    changeSettings(game?.solo && 'turnSeconds' in changes ? { soloSeconds: changes.turnSeconds } : changes);
    if ('turnSeconds' in changes && isHost) send('updateTimerSettings', { timerSettings: timerSettings(changes.turnSeconds) });
  };

  const stopLearning = () => setLearning(false);
  const afterLearning = (start) => (name) => {
    stopLearning();
    start(name);
  };
  const canPlayAfter = connected && !inviteCode();

  let screen;
  if (learning && !game) {
    // Runs in the browser, so a lost connection doesn't interrupt it
    screen = (
      <Tutorial
        settings={settings}
        onSettings={onSettings}
        onPlay={canPlayAfter ? afterLearning(playNow) : null}
        onPractise={canPlayAfter ? afterLearning(name => playSolo(settings, name)) : null}
        onLeave={stopLearning}
        leaveLabel={inviteCode() ? 'Join your friends' : 'Go to the start page'}
      />
    );
  } else if (!connected || rejoining) {
    screen = <Connecting hasSeat={Boolean(game || rejoining)} connected={connected} onRetry={state.retry} onLearn={game ? null : () => setLearning(true)} />;
  } else if (!game && dealing) {
    screen = <main className="page"><h1>Dealing the cards</h1></main>;
  } else if (!game) {
    screen = <Home send={send} onSolo={openSolo} turnSeconds={settings.turnSeconds} playNow={playNow} onLearn={() => setLearning(true)} key={account.account?.email} signedIn={Boolean(account.account)} onAccount={openAccount} />;
  } else if (inRoom && game.isPublic) {
    screen = <Matching game={game} me={me} onLeave={leave} />;
  } else if (inRoom) {
    screen = <WaitingRoom game={game} me={me} isHost={isHost} settings={settings} onSettings={onSettings} send={send} onLeave={leave} />;
  } else {
    screen = <Table state={state} onSolo={openSolo} onSoloAgain={startSolo} isHost={isHost} settings={settings} onSettings={onSettings} signedIn={Boolean(account.account)} keptClaim={account.keptClaim} onAccount={openAccount} />;
  }

  return <>{screen}{soloOpen && connected && !dealing && <SoloSetup settings={settings} onSettings={changeSettings} onStart={startSolo} onClose={() => setSoloOpen(false)} playing={Boolean(game)} />}{accountOpen && <Account account={account} onClose={() => setAccountOpen(false)} />}<Toasts toasts={toasts} /></>;
};

export default App;
