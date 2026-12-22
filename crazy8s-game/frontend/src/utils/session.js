// What proves to the server who is signed in, and the last game a guest could
// still add to an account
const attempt = (action) => {
  try {
    return action();
  } catch (error) {
    return null; // storage is blocked in some private windows
  }
};
const slot = (key) => ({
  get: () => attempt(() => localStorage.getItem(key)),
  set: (value) => attempt(() => localStorage.setItem(key, value)),
  clear: () => attempt(() => localStorage.removeItem(key))
});

export const session = slot('crazy8s_session');
export const claim = slot('crazy8s_claim');
export const kept = slot('crazy8s_kept'); // the claim that signing in turned into a saved game
