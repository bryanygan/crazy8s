// Accounts are off until they are finished (roadmap Phase 4). Nothing here is
// loaded, and no database is needed, unless ACCOUNTS_ENABLED=true.
const database = require('./config/database');
const UserStore = require('./stores/UserStore');
const logger = require('./utils/logger');

const connect = async () => {
    try {
        await database.connect();
    } catch (error) {
        logger.warn('Database connection failed, accounts will not be saved:', error);
    }
    await UserStore.initialize();
};

const mount = (app) => {
    app.use('/api/auth', require('./routes/authRoutes'));
    app.use('/api/users', require('./routes/userRoutes'));
};

module.exports = { connect, mount, disconnect: database.gracefulShutdown };
