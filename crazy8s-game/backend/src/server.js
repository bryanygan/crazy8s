// Boots the real server. The game itself lives in realtime/gameServer.js.
require('dotenv').config();

const http = require('http');
const { Server } = require('socket.io');
const { app, allowedOrigins, accounts } = require('./app');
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
        debugEvents: !isProduction && process.env.DEBUG_EVENTS === 'true'
    });

    const port = process.env.PORT || 3001;
    server.listen(port, () => {
        logger.info(`Listening on port ${port} (${process.env.NODE_ENV || 'development'}, accounts ${accounts ? 'on' : 'off'})`);
    });

    let stopping = false;
    const stop = (reason, exitCode) => {
        if (stopping) return;
        stopping = true;
        logger.info(`Shutting down: ${reason}`);
        setTimeout(() => process.exit(exitCode), 5000).unref();
        games.close();
        io.close(async () => {
            await accounts?.close();
            process.exit(exitCode);
        });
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
