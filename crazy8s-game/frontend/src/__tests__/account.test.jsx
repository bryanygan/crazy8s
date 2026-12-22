import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import Account from '../components/Account';
import Results from '../components/Results';
import { useAccount } from '../hooks/useAccount';
import { claim, kept, session } from '../utils/session';

const ANN = { email: 'ann@example.com', name: 'Ann', stats: { played: 4, won: 3, streak: 2, bestStreak: 2 } };
const send = vi.fn();
const onClose = vi.fn();
let answers;

const Host = () => <Account account={useAccount({ available: true, send })} onClose={onClose} />;
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const calls = () => fetch.mock.calls.map(([url, { method, body }]) => [method, url.split('/api/account')[1], body && JSON.parse(body)]);

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  answers = {};
  vi.stubGlobal('fetch', vi.fn(async (url, { method }) => {
    const [status, data] = answers[`${method} ${url.split('/api/account')[1]}`] ?? [500, {}];
    return { ok: status < 400, status, json: async () => data };
  }));
});

const askForCode = async () => {
  answers['POST /code'] = [200, { request: 'r1' }];
  type('Email', 'ann@example.com');
  click('Email me a code');
  await screen.findByText('Check your email');
};

test('signing in with a code keeps the session, the name and the last game', async () => {
  claim.set('c1');
  render(<Host />);
  await askForCode();
  answers['POST /session'] = [200, { token: 't1', account: ANN }];
  answers['GET '] = [200, ANN];
  type('Code', '123456');
  click('Sign in');
  await screen.findByText('Your account');
  expect(calls()[1]).toEqual(['POST', '/session', { request: 'r1', code: '123456', name: '', claim: 'c1' }]);
  expect(session.get()).toBe('t1');
  expect(claim.get()).toBeNull();
  expect(localStorage.getItem('crazy8s_name')).toBe('Ann');
  expect(send).toHaveBeenCalledWith('signIn', { session: 't1' });
  expect(screen.getByText('Best run').nextSibling).toHaveTextContent('2');
});

test('a wrong code says so, and does not sign you in', async () => {
  render(<Host />);
  await askForCode();
  answers['POST /session'] = [400, { error: "That code isn't right." }];
  type('Code', '000000');
  click('Sign in');
  expect(await screen.findByRole('alert')).toHaveTextContent("That code isn't right.");
  expect(session.get()).toBeNull();
});

test('losing the connection is explained', async () => {
  fetch.mockRejectedValue(new TypeError('Failed to fetch'));
  render(<Host />);
  type('Email', 'ann@example.com');
  click('Email me a code');
  expect(await screen.findByRole('alert')).toHaveTextContent(/couldn't reach the server/);
});

test('an account is only gone once the server says so', async () => {
  session.set('t1');
  answers['GET '] = [200, ANN];
  render(<Host />);
  await screen.findByText('Your account');
  click('Delete account');
  answers['DELETE '] = [503, { error: 'Nothing was saved.' }];
  click('Delete it');
  expect(await screen.findByRole('alert')).toHaveTextContent('Nothing was saved.');
  expect(session.get()).toBe('t1');
  answers['DELETE '] = [200, {}];
  click('Delete it');
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(session.get()).toBeNull();
  expect(send).toHaveBeenCalledWith('signOut');
});

test('an ended session signs you out, a broken server does not', async () => {
  session.set('t1');
  answers['GET '] = [503, {}];
  const { unmount } = render(<Host />);
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(session.get()).toBe('t1');
  unmount();
  answers['GET '] = [401, {}];
  render(<Host />);
  await waitFor(() => expect(session.get()).toBeNull());
});

test.each([
  ['a guest can keep a game that counted', { result: { saved: true, claim: 'c' } }, 'Sign in to keep this result'],
  ['a saved game says so', { result: { saved: true, claim: null }, signedIn: true }, 'This game is saved to your account.'],
  ['a guest game is saved once signing in has kept it', { result: { saved: true, claim: 'c' }, signedIn: true, keptClaim: 'c' }, 'This game is saved to your account.'],
  ['a guest game that signing in did not keep says so', { result: { saved: true, claim: 'c' }, signedIn: true, keptClaim: null }, "Sorry, this game couldn't be saved to your account."],
  ['a failed save says so', { result: { saved: false, claim: null }, signedIn: true }, "Sorry, this game couldn't be saved to your account."]
])('%s', (_, props, text) => {
  const game = { isPublic: true, players: [], tournament: { winner: { id: 'A', name: 'Ann' } } };
  render(<Results game={game} me="A" onAccount={vi.fn()} {...props} />);
  expect(screen.getByText(text)).toBeInTheDocument();
});

test('a refresh remembers which game was kept, signing out does not', async () => {
  session.set('t1');
  claim.set('c1');
  let state;
  const Peek = () => { state = useAccount({ available: true, send }); return null; };
  answers['GET '] = [200, ANN];
  answers['POST /session'] = [200, { token: 't1', account: ANN, kept: true }];
  answers['DELETE /session'] = [200, {}];
  const { unmount } = render(<Peek />);
  await act(() => state.signIn('r1', '123456'));
  unmount();
  render(<Peek />);
  expect(state.keptClaim).toBe('c1');
  await act(() => state.signOut());
  expect(state.keptClaim).toBeNull();
  expect(kept.get()).toBeNull();
});
