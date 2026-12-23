const logger = require('../utils/logger');

const FROM = "Crazy 8's <hello@crazy8s.me>";

const textFor = (code) => `Your Crazy 8's sign-in code is ${code}

It works for 10 minutes. If you didn't ask for it, ignore this email. Nobody can sign in without the code.`;

// Resend's API is one request, so it needs no library
const sendWithResend = (apiKey, from = FROM) => async (to, subject, text) => {
    const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, text }),
        signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error(`The email provider answered ${response.status}`);
};

// For staging and development only: whoever can read the log can sign in
const writeToLog = async (to, code) => logger.info(`Sign-in code for ${to}: ${code}`);

const mailerFrom = (env) => {
    if (env.RESEND_API_KEY) {
        const send = sendWithResend(env.RESEND_API_KEY, env.EMAIL_FROM);
        return (to, code) => send(to, `${code} is your Crazy 8's code`, textFor(code));
    }
    if (env.EMAIL_TO_LOG === 'true') {
        if (env.NODE_ENV === 'production' && env.ALLOW_EMAIL_TO_LOG !== 'true') {
            throw new Error('EMAIL_TO_LOG=true is refused in production. Set RESEND_API_KEY, or ALLOW_EMAIL_TO_LOG=true only for local testing.');
        }
        return writeToLog;
    }
    throw new Error('Accounts are enabled, so RESEND_API_KEY must be set (or EMAIL_TO_LOG=true, but never on the live site)');
};

// Writes to whoever runs the game, or null if nobody asked to be told
const alerterFrom = (env) => {
    if (!env.RESEND_API_KEY || !env.ALERT_EMAIL) return null;
    const send = sendWithResend(env.RESEND_API_KEY, env.EMAIL_FROM);
    return (subject, text) => send(env.ALERT_EMAIL, subject, text);
};

module.exports = { mailerFrom, alerterFrom, sendWithResend };
