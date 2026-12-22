// The secret that lets this browser back into its game after a refresh or a
// lost connection. The tab's own copy always wins; the shared copy lets a new
// tab pick the game up if the old one was closed.
const KEY = 'crazy8s_seat';
let mine = null; // so that a lost connection can be repaired even if storage is blocked

const attempt = (action) => {
  try {
    return action();
  } catch (error) {
    return null; // storage is blocked in some private windows
  }
};

export const saveSeat = (token) => {
  mine = token;
  attempt(() => sessionStorage.setItem(KEY, token));
  attempt(() => localStorage.setItem(KEY, token));
};

export const getSavedSeat = () => {
  const own = mine || attempt(() => sessionStorage.getItem(KEY));
  if (own) return { token: own, onlyIfVacant: false };
  const shared = attempt(() => localStorage.getItem(KEY));
  return shared ? { token: shared, onlyIfVacant: true } : null;
};

export const forgetTabSeat = () => {
  mine = null;
  attempt(() => sessionStorage.removeItem(KEY));
};

export const forgetSeat = () => {
  const own = getSavedSeat()?.token;
  forgetTabSeat();
  // Another tab may have moved on to a different game since
  if (attempt(() => localStorage.getItem(KEY)) === own) attempt(() => localStorage.removeItem(KEY));
};
