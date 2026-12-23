// Cloudflare builds a preview of every branch at <branch>.crazy8s.pages.dev.
// Those talk to the staging server, so trying one never touches live games.
const STAGING_URL = 'https://crazy8s-staging-staging.up.railway.app';
const isPreview = window.location.hostname.endsWith('.crazy8s.pages.dev');

export const SERVER_URL = isPreview
  ? STAGING_URL
  : (import.meta.env.REACT_APP_API_URL || 'http://localhost:3001').replace(/\/+$/, ''); // the address may be set with a slash at the end

export const TURNSTILE_SITE_KEY = import.meta.env.REACT_APP_TURNSTILE_SITE_KEY || '';
