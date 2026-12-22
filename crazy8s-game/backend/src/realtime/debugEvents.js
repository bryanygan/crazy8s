// Development only: deal chosen hands and control every seat from one browser.
// server.js refuses to enable this in production.
const Game = require('../models/game');
const { createDeck } = require('../utils/deck');

module.exports = ({ on, onSeated, fail, socket, createRoom, createSeat, seatSocket, newPlayerId, resetTurn, broadcast }) => {
    on('createDebugGame', ({ playerNames, customHands, startingCard }) => {
        if (socket.data.seat) return fail('Leave your current game first');
        const ids = playerNames.map(newPlayerId);
        const game = new Game(ids, playerNames, ids[0]);
        const room = createRoom(game);
        game.startGame();

        const withId = (card, i) => ({ ...card, id: `debug_${i}_${card.rank}_${card.suit}` });
        game.players.forEach((player, i) => {
            player.hand = customHands[i].map((card, j) => withId(card, `${i}_${j}`));
        });
        game.discardPile = [withId(startingCard, 'top')];
        const used = [...customHands.flat(), startingCard];
        game.drawPile = createDeck().filter(card => !used.some(u => u.suit === card.suit && u.rank === card.rank));

        room.timer = { ...room.timer, enableTimer: false };
        ids.map(id => createSeat(room, id)).reverse().forEach(seat => seatSocket(seat, socket));
        socket.emit('debugPlayers', game.players.map(({ id, name }) => ({ id, name })));
        resetTurn(room);
        broadcast(room);
    });

    onSeated('switchPlayer', (seat, room, { newPlayerId: id }) => {
        const target = room.seats.get(id);
        if (!target || target.socket !== socket) return fail('Player not found');
        seatSocket(target, socket);
        broadcast(room);
    });
};
