import { useEffect, useState } from 'react';
import Dialog from '../components/Dialog';
import Table from '../components/Table';
import { fireConfetti } from '../utils/animationUtils';
import { savedName } from '../utils/guest';
import { finishLearning } from '../utils/learned';
import { ME, toGame } from './practice';
import { useLessons } from './useLessons';

const nothing = () => {};

// onPlay and onPractise are missing when there is an invite to go back to
const Tutorial = ({ settings, onSettings, onPlay, onPractise, onLeave, leaveLabel }) => {
  const [name, setName] = useState('');
  const { lesson, count, title, table, say, next, send, finished } = useLessons();

  useEffect(() => {
    if (!finished) return;
    finishLearning();
    fireConfetti();
  }, [finished]);

  const state = { game: toGame(table), me: ME, hand: table.hand, clock: null, messages: [], nextRoundAt: null, muted: [], send, leave: onLeave, playNow: nothing, toggleMute: nothing };

  const start = (e) => {
    e.preventDefault();
    const begin = e.nativeEvent.submitter?.value === 'practise' ? onPractise : onPlay;
    begin(name.trim() || savedName());
  };

  return (
    <>
      <Table
        key={lesson}
        state={state}
        isHost={false}
        settings={settings}
        onSettings={onSettings}
        coach={{ label: `${lesson + 1} of ${count} · ${title}`, title, say, next, onLeave }}
      />
      {finished && (
        <Dialog title="You're ready to play">
          <p>Each round, the last player holding cards is out and the rest get 8 new cards. Win the final round to win the game.</p>
          {onPlay && (
            <form className="dialog-form" onSubmit={start}>
              {!savedName() && (
                <label>
                  Your name
                  <input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} required pattern=".*\S.*" title="Enter a name" autoComplete="nickname" />
                </label>
              )}
              <button type="submit" className="button">Play now</button>
              <button type="submit" value="practise" className="button button-quiet">Practice with bots first</button>
            </form>
          )}
          <button type="button" className={`button${onPlay ? ' button-quiet' : ''}`} onClick={onLeave}>{leaveLabel}</button>
        </Dialog>
      )}
    </>
  );
};

export default Tutorial;
