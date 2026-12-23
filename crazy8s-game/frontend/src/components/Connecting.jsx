import { useEffect, useState } from 'react';

const SLOW_MS = 5000;

const Connecting = ({ hasSeat, connected = false, onRetry, onLearn }) => {
  const [tries, setTries] = useState(0);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [tries]);

  const retry = () => {
    setSlow(false);
    setTries(tries + 1);
    onRetry();
  };

  let title = hasSeat ? 'Getting you back to your game' : 'Connecting';
  let text = hasSeat ? 'Your seat is being held for you.' : 'This usually takes a second or two.';
  if (slow && connected) {
    text = 'This is taking longer than usual. Your seat is still being held.';
  } else if (slow) {
    title = "We can't reach the game";
    text = `Check your connection. We'll keep trying${hasSeat ? ', and your seat is held for a while' : ''}.`;
  }

  return (
    <main className="page">
      <div className="page-text" role="status">
        <h1>{title}</h1>
        <p>{text}</p>
      </div>
      {slow && <button type="button" className="button" onClick={retry}>Try again now</button>}
      {slow && onLearn && <button type="button" className="button button-line" onClick={onLearn}>Learn how to play</button>}
    </main>
  );
};

export default Connecting;
