import { useState, useEffect, useCallback } from 'react';
import { saveSeat, getSavedSeat, forgetSeat, forgetTabSeat } from '../utils/seat';

/**
 * Keeps this player in their seat: remembers the secret token the server hands
 * out, and uses it to get back in whenever the connection returns.
 */
export const useSeat = ({ socket, playerIdRef, setPlayerId, clearGame, addToast }) => {
  const [isRejoining, setIsRejoining] = useState(() => getSavedSeat() !== null);

  useEffect(() => {
    if (!socket) return;

    const rejoin = () => {
      const seat = getSavedSeat();
      if (seat) socket.emit('rejoin', seat);
      setIsRejoining(seat !== null);
    };

    const handleSeatAssigned = ({ playerId, token }) => {
      saveSeat(token);
      playerIdRef.current = playerId; // the game state arrives right behind this
      setPlayerId(playerId);
      setIsRejoining(false);
    };

    const handleRejoinFailed = ({ reason }) => {
      const wasInThisTab = getSavedSeat()?.onlyIfVacant === false;
      if (reason === 'gone') forgetSeat();
      setIsRejoining(false);
      clearGame();
      if (wasInThisTab) addToast('You are no longer in that game', 'info');
    };

    const handleSeatTaken = () => {
      forgetTabSeat();
      clearGame();
      addToast('Your game was opened in another tab', 'info');
    };

    socket.on('connect', rejoin);
    socket.on('seatAssigned', handleSeatAssigned);
    socket.on('rejoinFailed', handleRejoinFailed);
    socket.on('seatTaken', handleSeatTaken);
    if (socket.connected) rejoin();

    return () => {
      socket.off('connect', rejoin);
      socket.off('seatAssigned', handleSeatAssigned);
      socket.off('rejoinFailed', handleRejoinFailed);
      socket.off('seatTaken', handleSeatTaken);
    };
  }, [socket, playerIdRef, setPlayerId, clearGame, addToast]);

  const leaveGame = useCallback(() => {
    socket?.emit('leaveGame', {});
    forgetSeat();
    clearGame();
  }, [socket, clearGame]);

  return { isRejoining, leaveGame };
};
