const logger = require('../utils/logger');

const FROM = "Crazy 8's <hello@crazy8s.me>";

const textFor = (code) => `Your Crazy 8's sign-in code is ${code}

It works for 10 minutes. If you didn't ask for it, ignore this email. Nobody can sign in without the code.`;

// Resend's API is one request, so it needs no library
const sendWithResend = (apiKey, from = FROM) => async (to, code) => {
    const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject: `${code} is your Crazy 8's code`, text: textFor(code) }),
        signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error(`The email provider answered ${response.status}`);
};

// For staging and development only: whoever can read the log can sign in
const writeToLog = async (to, code) => logger.info(`Sign-in code for ${to}: ${code}`);

const mailerFrom = (env) => {
    if (env.RESEND_API_KEY) return sendWithResend(env.RESEND_API_KEY, env.EMAIL_FROM);
    if (env.EMAIL_TO_LOG === 'true') return writeToLog;
    throw new Error('Accounts are enabled, so RESEND_API_KEY must be set (or EMAIL_TO_LOG=true, but never on the live site)');
};

module.exports = { mailerFrom, sendWithResend };
