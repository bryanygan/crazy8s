import { SERVER_URL } from '../config';

// Tells the server when the page breaks, so that we hear about it. Sends what
// went wrong and where in our code, and nothing about the player.
const MOST = 3; // for each visit
let sent = 0;

const ourCode = (stack) => /\/assets\/[\w.-]+\.js:\d+:\d+/.exec(stack ?? '')?.[0].replace('/assets/', '') ?? null;

export const reportProblem = (error) => {
  const where = ourCode(error?.stack);
  // Browser extensions break too, and that isn't ours to fix
  if (!where || sent >= MOST) return;
  sent++;
  fetch(`${SERVER_URL}/api/problem`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: `${error.name}: ${error.message}`.slice(0, 200), where }),
    keepalive: true
  }).catch(() => {});
};

export const watchForProblems = () => {
  window.addEventListener('error', (e) => reportProblem(e.error));
  window.addEventListener('unhandledrejection', (e) => reportProblem(e.reason));
};
