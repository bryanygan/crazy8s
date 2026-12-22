// Small things this browser remembers about whoever is playing
const attempt = (action) => {
  try {
    return action();
  } catch (error) {
    return null; // storage is blocked in some private windows
  }
};

export const savedName = () => attempt(() => localStorage.getItem('crazy8s_name')) || '';
export const saveName = (name) => attempt(() => localStorage.setItem('crazy8s_name', name));

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0')).join('');

// Lets the server tell when the same person keeps leaving games early
export const guestId = () => {
  const saved = attempt(() => localStorage.getItem('crazy8s_guest'));
  if (saved) return saved;
  const id = newId();
  attempt(() => localStorage.setItem('crazy8s_guest', id));
  return id;
};
