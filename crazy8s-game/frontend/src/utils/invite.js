// Invite links look like https://crazy8s.me/join/KT4R7
const codeIn = (text) => /\/join\/([a-z0-9]{1,20})/i.exec(text)?.[1].toUpperCase();

export const inviteCode = () => codeIn(window.location.pathname) || '';
export const inviteLink = (code) => `${window.location.origin}/join/${code}`;
export const clearInvite = () => window.history.replaceState(null, '', '/');

// People paste the whole link where the code goes
export const cleanCode = (text) => codeIn(text) || text.trim().toUpperCase();
