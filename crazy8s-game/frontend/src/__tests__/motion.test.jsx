import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import Table from '../components/Table';
import { useSettings } from '../hooks/useSettings';
import { ME, cardsFrom, deal, draw, play, toGame } from '../tutorial/practice';

const start = deal({ hand: '7♣ 9♥', top: '7♥', turn: 'olive' });
const table = (state, quickCards = false, game = {}) => (
  <Table
    state={{ game: { ...toGame(state), ...game }, me: ME, hand: state.hand, messages: [], send: vi.fn() }}
    settings={{ sort: 'suit', quickCards, showPlayable: true }}
  />
);

const animate = vi.fn();
const cancel = vi.fn();
beforeEach(() => {
  vi.useFakeTimers();
  animate.mockImplementation(() => ({ finished: new Promise(() => {}), cancel }));
  Element.prototype.animate = animate;
});
afterEach(() => {
  delete Element.prototype.animate;
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('switching to Quick cancels a flight, shows every stacked card and skips the queue', () => {
  const { rerender } = render(table(start));
  const stack = play(start, 'olive', cardsFrom('7♦ 7♠'));
  rerender(table(stack));
  expect(animate).toHaveBeenCalled();
  expect(screen.getByRole('img', { name: /^Top card, 7 of hearts/ })).toBeInTheDocument();
  rerender(table(stack, true));
  expect(cancel).toHaveBeenCalled();
  expect(screen.getByRole('img', { name: 'Cards played in order, 7 of diamonds, 7 of spades' })).toBeInTheDocument();
  expect(screen.getByRole('img', { name: /^Top card, 7 of spades/ })).toBeInTheDocument();
  animate.mockClear();
  const eight = play(stack, 'biscuit', cardsFrom('8♥'), 'Clubs');
  rerender(table(eight, true));
  expect(screen.queryByRole('img', { name: /^Cards played/ })).toBeNull();
  expect(screen.getByRole('img', { name: 'Top card, 8 of hearts. Suit in play, clubs' })).toBeInTheDocument();
  rerender(table(eight));
  expect(animate).not.toHaveBeenCalled();
});

test.each([false, true])('draws remain visible across turns, including when a bot draws and plays at once (Quick: %s)', quick => {
  const { rerender, container } = render(table(start, quick));
  const mine = draw(start, ME, cardsFrom('2♦ 6♥'));
  rerender(table(mine, quick));
  expect(container.querySelector('.hand .draw-cue')).toHaveTextContent('+2');
  expect(container.querySelectorAll('[data-drawn]')).toHaveLength(2);
  expect(screen.getByRole('button', { name: '2 of diamonds' })).toHaveAttribute('data-drawn');
  expect(animate).toHaveBeenCalledTimes(quick ? 0 : 1);
  act(() => vi.advanceTimersByTime(600));
  const bot = play(draw(mine, 'olive', [null]), 'olive', cardsFrom('7♠'));
  rerender(table(bot, quick));
  expect(container.querySelector('[data-player="olive"] .draw-cue')).toHaveTextContent('+1');
  expect(container.querySelector('.hand .draw-cue')).toBeInTheDocument();
  if (quick) expect(animate).not.toHaveBeenCalled();
  else expect(animate).toHaveBeenCalledWith(expect.any(Array), expect.objectContaining({ delay: 300, duration: 260 }));
  act(() => vi.advanceTimersByTime(850));
  expect(container.querySelector('[data-drawn]')).toBeNull();
  expect(container.querySelectorAll('.draw-cue')).toHaveLength(1);
  act(() => vi.advanceTimersByTime(600));
  expect(container.querySelector('.draw-cue')).toBeNull();
});

test('the last card is visible before Quick shows results, with no wait on rejoining', () => {
  const { rerender, unmount } = render(table(start, true));
  const final = table(play(start, 'olive', cardsFrom('7♦')), true, {
    gameState: 'finished', solo: 'normal', tournament: { winner: { id: 'olive', name: 'Olive' } }
  });
  rerender(final);
  expect(screen.getByRole('img', { name: /^Top card, 7 of diamonds/ })).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
  act(() => vi.advanceTimersByTime(650));
  expect(screen.getByRole('dialog', { name: 'Olive wins' })).toBeInTheDocument();
  unmount();
  render(final);
  expect(screen.getByRole('dialog', { name: 'Olive wins' })).toBeInTheDocument();
});

test('rejoining does not replay past draws or block the next play', () => {
  const { container } = render(table({ ...draw(start, 'olive', [null]), turn: ME }, true));
  expect(container.querySelector('.draw-cue')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '7 of clubs' }));
  expect(screen.getByRole('button', { name: 'Play 1 card' })).toBeEnabled();
});

test('device motion changes take effect without overwriting the saved choice', () => {
  const motion = new EventTarget();
  motion.matches = true;
  vi.stubGlobal('matchMedia', () => motion);
  const { result } = renderHook(useSettings);
  expect(result.current[0].quickCards).toBe(true);
  act(() => result.current[1]({ sort: 'rank' }));
  motion.matches = false;
  act(() => motion.dispatchEvent(new Event('change')));
  expect(result.current[0].quickCards).toBe(false);
});
