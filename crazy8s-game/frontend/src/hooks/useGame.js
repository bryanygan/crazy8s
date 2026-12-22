import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { SERVER_URL } from '../config';
import { saveSeat, getSavedSeat, forgetSeat, forgetTabSeat } from '../utils/seat';
import { fireConfetti } from '../utils/animationUtils';

const TOAST_MS = 4000;

/**
 * The connection to the game server, and everything it has told us.
 * The server owns the game: this only mirrors it.
 */
export const useGame = () => {
  const [connected, setConnected] = useState(false);
  const [rejoining, setRejoining] = useState(() => getSavedSeat() !== null);
  const [me, setMe] = useState(null);
  const [game, setGame] = useState(null);
  const [hand, setHand] = useState([]);
  const [clock, setClock] = useState(null);
  const [nextRoundAt, setNextRoundAt] = useState(null);
  const [messages, setMessages] = useState([]);
  const [toasts, setToasts] = useState([]);
  const socketRef = useRef(null);
  const nextToast = useRef(0);

  const toast = useCallback((text) => {
    const id = nextToast.current++;
    setToasts(all => [...all.slice(-2), { id, text }]);
    setTimeout(() => setToasts(all => all.filter(t => t.id !== id)), TOAST_MS);
  }, []);

  const clearGame = useCallback(() => {
    setGame(null);
    setHand([]);
    setClock(null);
    setMessages([]);
  }, []);

  useEffect(() => {
    let myId = null;
    const socket = io(SERVER_URL, {
      transports: ['websocket', 'polling'],
      reconnectionDelay: 500,
      reconnectionDelayMax: 5000
    });
    socketRef.current = socket;
    if (import.meta.env.DEV) window.gameSocket = socket;

    socket.on('connect', () => {
      setConnected(true);
      const seat = getSavedSeat();
      setRejoining(seat !== null);
      if (seat) socket.emit('rejoin', seat);
    });
    socket.on('disconnect', (reason) => {
      setConnected(false);
      // Socket.IO does not retry when the server closed the connection itself
      if (reason === 'io server disconnect') setTimeout(() => socketRef.current === socket && socket.connect(), 2000);
    });

    socket.on('seatAssigned', ({ playerId, token }) => {
      saveSeat(token);
      myId = playerId;
      setMe(playerId);
      setRejoining(false);
    });
    socket.on('rejoinFailed', ({ reason }) => {
      const wasInThisTab = getSavedSeat()?.onlyIfVacant === false;
      if (reason === 'gone') forgetSeat();
      setRejoining(false);
      clearGame();
      if (wasInThisTab) toast('You are no longer in that game');
    });
    socket.on('seatTaken', () => {
      forgetTabSeat();
      clearGame();
      toast('Your game was opened in another tab');
    });

    socket.on('gameUpdate', setGame);
    socket.on('handUpdate', setHand);
    socket.on('timerUpdate', setClock);
    socket.on('playAgainVoteUpdate', (votes) => setGame(g => g && { ...g, playAgainVoting: votes }));
    socket.on('roundEnded', ({ nextRoundStartsIn }) => setNextRoundAt(Date.now() + nextRoundStartsIn * 1000));
    socket.on('roundStarted', () => setNextRoundAt(null));
    socket.on('playerSafe', ({ playerId, playerName }) => {
      if (playerId === myId) fireConfetti();
      else toast(`${playerName} is out of cards and safe`);
    });
    socket.on('chat message', (message) => setMessages(all => [...all.slice(-49), message]));
    socket.on('newDeckAdded', () => toast('The pile ran out, so another deck was shuffled in'));
    socket.on('playerDisconnected', ({ playerName }) => playerName && toast(`${playerName} lost connection`));
    socket.on('playerReconnected', ({ playerName }) => toast(`${playerName} is back`));
    socket.on('success', toast);
    socket.on('error', toast);

    return () => {
      socketRef.current = null;
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [toast, clearGame]);

  const send = useCallback((event, data = {}) => socketRef.current?.emit(event, data), []);

  const leave = useCallback(() => {
    send('leaveGame');
    forgetSeat();
    clearGame();
  }, [send, clearGame]);

  return { connected, rejoining, me, game, hand, clock, nextRoundAt, messages, toasts, toast, send, leave };
};
