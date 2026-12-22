import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { SERVER_URL } from '../config';
import { saveSeat, getSavedSeat, forgetSeat, forgetTabSeat } from '../utils/seat';
import { guestId, saveName, savedName } from '../utils/guest';
import { clearInvite, inviteCode } from '../utils/invite';
import { claim, session } from '../utils/session';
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
  const [muted, setMuted] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [hasAccounts, setHasAccounts] = useState(false);
  const [result, setResult] = useState(null); // how saving the finished game went
  const socketRef = useRef(null);
  const nextToast = useRef(0);
  const myIdRef = useRef(null);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const toast = useCallback((text) => {
    const id = nextToast.current++;
    setToasts(all => [...all.slice(-2), { id, text }]);
    setTimeout(() => setToasts(all => all.filter(t => t.id !== id)), TOAST_MS);
  }, []);

  const clearGame = useCallback(() => {
    myIdRef.current = null;
    setGame(null);
    setHand([]);
    setClock(null);
    setMessages([]);
    setMuted([]);
    setResult(null);
  }, []);

  useEffect(() => {
    let triedToRejoin = false;
    const socket = io(SERVER_URL, {
      transports: ['websocket', 'polling'],
      reconnectionDelay: 500,
      reconnectionDelayMax: 5000
    });
    socketRef.current = socket;
    if (import.meta.env.DEV) window.gameSocket = socket;

    socket.on('connect', () => {
      setConnected(true);
      if (session.get()) socket.emit('signIn', { session: session.get() });
      const seat = getSavedSeat();
      setRejoining(seat !== null);
      triedToRejoin = seat !== null;
      if (seat) socket.emit('rejoin', seat);
    });
    socket.on('disconnect', (reason) => {
      setConnected(false);
      // Socket.IO does not retry when the server closed the connection itself
      if (reason === 'io server disconnect') setTimeout(() => socketRef.current === socket && socket.connect(), 2000);
    });

    socket.on('welcome', ({ accounts }) => setHasAccounts(accounts));
    socket.on('resultSaved', (saved) => {
      if (saved.claim) claim.set(saved.claim);
      setResult(saved);
    });

    socket.on('seatAssigned', ({ gameId, playerId, token }) => {
      const invite = inviteCode();
      if (triedToRejoin && invite && invite !== gameId) toast(`Leave this game to join ${invite}`);
      else if (invite) clearInvite();
      triedToRejoin = false;
      saveSeat(token);
      myIdRef.current = playerId;
      setMe(playerId);
      setRejoining(false);
    });
    socket.on('rejoinFailed', ({ reason }) => {
      triedToRejoin = false;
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

    socket.on('removed', () => {
      forgetSeat();
      clearGame();
      toast('The host removed you from the game');
    });

    // An update can still arrive just after leaving
    socket.on('gameUpdate', (update) => {
      if (!myIdRef.current) return;
      setGame({ ...update, startsAt: update.startsIn == null ? null : Date.now() + update.startsIn });
    });
    socket.on('handUpdate', setHand);
    socket.on('timerUpdate', setClock);
    socket.on('playAgainVoteUpdate', (votes) => setGame(g => g && { ...g, playAgainVoting: votes }));
    socket.on('roundEnded', ({ nextRoundStartsIn }) => setNextRoundAt(Date.now() + nextRoundStartsIn * 1000));
    socket.on('roundStarted', () => setNextRoundAt(null));
    socket.on('playerSafe', ({ playerId, playerName }) => {
      if (playerId === myIdRef.current) fireConfetti();
      else toast(`${playerName} is out of cards and safe`);
    });
    socket.on('said', ({ playerId, name, text }) => {
      if (mutedRef.current.includes(playerId)) return;
      setMessages(all => [...all.slice(-49), { playerId, name, text }]);
    });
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

  const playNow = useCallback((name = savedName()) => {
    if (myIdRef.current) leave();
    saveName(name);
    send('quickPlay', { playerName: name, guest: guestId() });
  }, [send, leave]);

  const toggleMute = useCallback((id) => {
    setMuted(all => (all.includes(id) ? all.filter(m => m !== id) : [...all, id]));
  }, []);

  return { hasAccounts, result, connected, rejoining, me, game, hand, clock, nextRoundAt, messages, toasts, toast, send, leave, playNow, muted, toggleMute };
};
