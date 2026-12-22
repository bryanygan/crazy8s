import { act, render, screen } from '@testing-library/react';
import Broken from '../components/Broken';
import Connecting from '../components/Connecting';

const Bomb = ({ error }) => { throw error; };
const failing = (stack) => Object.assign(new TypeError('x is undefined'), { stack });

beforeEach(() => {
  vi.resetModules();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  globalThis.fetch = vi.fn(() => Promise.resolve());
});

test('a crash offers a way back and tells us where it was, once per problem and never without limit', () => {
  const error = failing('TypeError: x\n at a (https://crazy8s.me/assets/index-Ab_1.js:3:44)');
  for (let i = 0; i < 5; i++) render(<Broken key={i}><Bomb error={error} /></Broken>);
  expect(screen.getAllByRole('button', { name: 'Reload' })).toHaveLength(5);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ message: 'TypeError: x is undefined', where: 'index-Ab_1.js:3:44' });
});

test("a browser extension's error is not ours", async () => {
  const { reportProblem } = await import('../utils/problems');
  reportProblem(failing('TypeError: x\n at chrome-extension://abc/content.js:1:1'));
  reportProblem(undefined);
  expect(fetch).not.toHaveBeenCalled();
});

test('waiting for a seat is not blamed on the connection', () => {
  vi.useFakeTimers();
  const { rerender } = render(<Connecting hasSeat connected onRetry={() => {}} />);
  act(() => { vi.advanceTimersByTime(6000); });
  expect(screen.getByRole('status')).toHaveTextContent('Getting you back to your game');
  expect(screen.getByRole('status')).not.toHaveTextContent('connection');
  rerender(<Connecting hasSeat onRetry={() => {}} />);
  expect(screen.getByRole('status')).toHaveTextContent('Check your connection');
  vi.useRealTimers();
});
