// Optional Cloudflare Turnstile verification for sign-in code requests.
// Enabled only when TURNSTILE_SECRET_KEY is configured.
const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

const verifierFrom = (env = process.env) => {
    const secret = env.TURNSTILE_SECRET_KEY;
    if (!secret) return null;

    return async (token, remoteip) => {
        if (typeof token !== 'string' || !token.length || token.length > 4096) return false;
        const body = new URLSearchParams({ secret, response: token });
        if (typeof remoteip === 'string' && remoteip) body.set('remoteip', remoteip);
        const response = await fetch(VERIFY_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body,
            signal: AbortSignal.timeout(8000)
        });
        if (!response.ok) throw new Error(`Turnstile answered ${response.status}`);
        const result = await response.json();
        return result?.success === true;
    };
};

module.exports = { verifierFrom };
