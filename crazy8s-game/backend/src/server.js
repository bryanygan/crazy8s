// Boots the real server. The game itself lives in realtime/gameServer.js.
require('dotenv').config();

const http = require('http');
const { Server } = require('socket.io');
const { app, allowedOrigins, accounts, addressOf, watch } = require('./app');
const createHandover = require('./realtime/handover');
const attachGameServer = require('./realtime/gameServer');
const logger = require('./utils/logger');

const isProduction = process.env.NODE_ENV === 'production';

const start = () => {
    const server = http.createServer(app);
    const io = new Server(server, {
        cors: { origin: allowedOrigins, credentials: true },
        pingInterval: 10000,
        pingTimeout: 20000,
        maxHttpBufferSize: 16 * 1024,
        serveClient: false
    });
    const games = attachGameServer(io, {
        accounts,
        addressOf: process.env.NETWORK_LIMITS === 'off' ? undefined : addressOf, // off only for load tests
        watch,
        handover: accounts && createHandover(accounts.db),
        maxGames: Number(process.env.MAX_GAMES) || undefined,
        debugEvents: !isProduction && process.env.DEBUG_EVENTS === 'true'
    });

    const port = process.env.PORT || 3001;
    server.listen(port, () => {
        logger.info(`Listening on port ${port} (${process.env.NODE_ENV || 'development'}, accounts ${accounts ? 'on' : 'off'})`);
    });

    let stopping = false;
    const stop = async (reason, exitCode) => {
        if (stopping) return;
        stopping = true;
        logger.info(`Shutting down: ${reason}`);
        setTimeout(() => process.exit(exitCode), 12000).unref();
        // A game may be what broke, so after a crash they end with the server
        await games.close({ handOver: exitCode === 0 });
        await new Promise(resolve => io.close(resolve));
        await watch.close();
        await accounts?.close();
        process.exit(exitCode);
    };

    process.on('SIGTERM', () => stop('SIGTERM', 0));
    process.on('SIGINT', () => stop('SIGINT', 0));
    process.on('uncaughtException', (error) => {
        logger.error('Uncaught exception:', error);
        stop('uncaught exception', 1);
    });
    process.on('unhandledRejection', (error) => {
        logger.error('Unhandled rejection:', error);
        stop('unhandled rejection', 1);
    });
};

start();
