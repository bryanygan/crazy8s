import { act, renderHook } from '@testing-library/react';

const handlers = {};
const socket = { on: (name, handler) => { handlers[name] = handler; }, emit: vi.fn(), removeAllListeners: vi.fn(), disconnect: vi.fn(() => socket), connect: vi.fn() };
const connect = vi.fn(() => socket);
vi.mock('socket.io-client', () => ({ io: (...args) => connect(...args) }));

const { useGame } = await import('../hooks/useGame');
const { forgetSeat } = await import('../utils/seat');
const say = (name, data) => act(() => handlers[name](data));
const sent = (name) => socket.emit.mock.calls.filter(call => call[0] === name);

const sitDown = () => {
  const { result } = renderHook(() => useGame());
  say('connect');
  say('seatAssigned', { gameId: 'G', playerId: 'A', token: 'secret' });
  say('gameUpdate', { gameId: 'G', gameState: 'playing', players: [] });
  return result;
};

beforeEach(() => {
  forgetSeat();
  localStorage.clear();
  sessionStorage.clear();
  vi.clearAllMocks();
});

test('networks that block WebSockets can still connect', () => {
  sitDown();
  // Socket.IO's own order: polling first, then an upgrade if that works
  expect(connect.mock.calls[0][1].transports).toBeUndefined();
});

test('a lost connection takes the seat back even if storage is blocked', () => {
  const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  sitDown();
  say('disconnect', 'transport close');
  say('connect');
  expect(sent('rejoin')).toEqual([['rejoin', { token: 'secret', onlyIfVacant: false }]]);
  blocked.mockRestore();
});

test('without a seat to go back to, the old table goes away', () => {
  const result = sitDown();
  forgetSeat();
  say('disconnect', 'transport close');
  say('connect');
  expect(result.current.game).toBeNull();
  expect(result.current.me).toBeNull();
});

test('the break between rounds is known after coming back, and forgotten on leaving', () => {
  const result = sitDown();
  say('gameUpdate', { gameId: 'G', gameState: 'playing', players: [], nextRoundIn: 5000 });
  expect(result.current.nextRoundAt - Date.now()).toBeGreaterThan(4000);
  act(() => result.current.leave());
  expect(result.current.nextRoundAt).toBeNull();
});
