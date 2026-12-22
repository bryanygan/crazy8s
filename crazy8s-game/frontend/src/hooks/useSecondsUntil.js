import { useEffect, useState } from 'react';

// Whole seconds left until a time, or null if there isn't one
export const useSecondsUntil = (time) => {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const ticker = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(ticker);
  }, []);
  return time ? Math.max(0, Math.ceil((time - now) / 1000)) : null;
};
