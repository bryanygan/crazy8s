import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { SERVER_URL } from '../config';
import { saveSeat, getSavedSeat, forgetSeat, forgetTabSeat } from '../utils/seat';
import { guestId, saveName, savedName } from '../utils/guest';
import { clearInvite, inviteCode } from '../utils/invite';
import { claim, kept, session } from '../utils/session';
import { timerSettings } from './useSettings';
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
  const [dealing, setDealing] = useState(false); // a game against bots is on its way
  const [result, setResult] = useState(null); // how saving the finished game went
  const socketRef = useRef(null);
  const nextToast = useRef(0);
  const nextMessage = useRef(1);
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
    setMe(null);
    setNextRoundAt(null);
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
      // Starts with polling and then upgrades, as some networks block WebSockets
      reconnectionDelay: 500,
      reconnectionDelayMax: 5000
    });
    socketRef.current = socket;
    if (import.meta.env.DEV) window.gameSocket = socket;

    socket.on('connect', () => {
      setConnected(true);
      setDealing(false);
      if (session.get()) socket.emit('signIn', { session: session.get() });
      const seat = getSavedSeat();
      setRejoining(seat !== null);
      triedToRejoin = seat !== null;
      if (seat) socket.emit('rejoin', seat);
      else clearGame(); // without a seat, an old table would refuse every move
    });
    socket.on('disconnect', (reason) => {
      setConnected(false);
      // Socket.IO does not retry when the server closed the connection itself
      if (reason === 'io server disconnect') setTimeout(() => socketRef.current === socket && socket.connect(), 2000);
    });

    socket.on('welcome', ({ accounts }) => setHasAccounts(accounts));
    socket.on('resultSaved', (saved) => {
      if (saved.claim && saved.claim !== kept.get()) claim.set(saved.claim);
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
      setDealing(false);
      if (update.nextRoundIn != null) setNextRoundAt(Date.now() + update.nextRoundIn);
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
      const id = nextMessage.current++;
      setMessages(all => [...all.slice(-49), { id, playerId, name, text }]);
    });
    socket.on('newDeckAdded', () => toast('The pile ran out, so another deck was shuffled in'));
    socket.on('playerDisconnected', ({ playerName }) => playerName && toast(`${playerName} lost connection`));
    socket.on('playerReconnected', ({ playerName }) => toast(`${playerName} is back`));
    socket.on('success', toast);
    socket.on('error', (text) => {
      setDealing(false);
      toast(text);
    });

    return () => {
      socketRef.current = null;
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [toast, clearGame]);

  const send = useCallback((event, data = {}) => socketRef.current?.emit(event, data), []);

  const retry = useCallback(() => socketRef.current?.disconnect().connect(), []);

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

  const playSolo = useCallback(({ bots, skill, soloSeconds }, name = savedName()) => {
    if (myIdRef.current) leave();
    saveName(name);
    setDealing(true);
    send('createGame', { playerName: name, practice: true, bots, skill, timerSettings: timerSettings(soloSeconds) });
  }, [send, leave]);

  const toggleMute = useCallback((id) => {
    setMuted(all => (all.includes(id) ? all.filter(m => m !== id) : [...all, id]));
  }, []);

  return { hasAccounts, result, connected, rejoining, me, game, hand, clock, nextRoundAt, messages, toasts, toast, send, retry, leave, playNow, playSolo, dealing, muted, toggleMute };
};
