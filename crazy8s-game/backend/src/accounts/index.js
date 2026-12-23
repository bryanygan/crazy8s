// Accounts are optional. Nothing here is loaded, and no database is needed,
// unless ACCOUNTS_ENABLED=true.
const connectDatabase = require('./database');
const { createAccounts } = require('./accounts');
const { mailerFrom } = require('./mail');
const { verifierFrom } = require('./turnstile');

const startAccounts = (env = process.env) => {
    if (!env.MONGODB_URI) throw new Error('Accounts are enabled, so MONGODB_URI must be set');
    const sendCode = mailerFrom(env);
    const verifyHuman = verifierFrom(env);
    const database = connectDatabase(env.MONGODB_URI);
    const accounts = createAccounts({ db: database.db, sendCode, dailyEmails: Number(env.EMAILS_PER_DAY) || undefined });
    return { ...accounts, verifyHuman, db: database.db, close: database.close };
};

module.exports = startAccounts;
