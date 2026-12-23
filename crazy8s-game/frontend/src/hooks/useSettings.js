import { useCallback, useState } from 'react';

const KEY = 'crazy8s_settings';
const DEFAULTS = { sort: 'suit', showPlayable: true, turnSeconds: 60, botSpeed: 'normal', bots: 3, skill: 'normal', soloSeconds: 0 };

const load = () => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY)) };
  } catch (error) {
    return DEFAULTS;
  }
};

export const useSettings = () => {
  const [settings, setSettings] = useState(load);

  const change = useCallback((changes) => {
    setSettings(old => {
      const all = { ...old, ...changes };
      const next = Object.fromEntries(Object.keys(DEFAULTS).map(key => [key, all[key]]));
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch (error) {
        // Storage is blocked, so this lasts until the page closes
      }
      return next;
    });
  }, []);

  return [settings, change];
};

// What the server expects. 0 seconds means no limit.
export const timerSettings = (turnSeconds) => ({
  enableTimer: turnSeconds > 0,
  timerDuration: turnSeconds || 60,
  timerWarningTime: 10
});
