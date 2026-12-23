import { fireEvent, render, screen } from '@testing-library/react';
import { useSettings } from '../hooks/useSettings';
import Home from '../components/Home';
import Menu from '../components/Menu';
import Results from '../components/Results';
import RoundEnd from '../components/RoundEnd';
import SoloSetup from '../components/SoloSetup';

const click = (name) => fireEvent.click(screen.getByRole('button', { name }));
const players = [{ id: 'A', name: 'Ann' }, { id: 'B', name: 'Olive', isBot: true, isSafe: true }];
const game = (changes) => ({ players, solo: 'hard', gameId: 'KT4R7', gameState: 'playing', turnSeconds: 0, tournament: { currentRound: 2, winner: { id: 'A', name: 'Ann' } }, ...changes });

beforeEach(() => localStorage.clear());

test('Home asks for a name first, then opens the choices', () => {
  const onSolo = vi.fn();
  render(<Home send={vi.fn()} playNow={vi.fn()} onSolo={onSolo} turnSeconds={60} onLearn={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Ann' } });
  click('Play against bots');
  expect(onSolo).toHaveBeenCalled();
  expect(localStorage.getItem('crazy8s_name')).toBe('Ann');
});

test('choices are remembered, and old saved settings get sensible ones', () => {
  localStorage.setItem('crazy8s_settings', JSON.stringify({ sort: 'rank', turnSeconds: 30 }));
  const Setup = () => {
    const [settings, change] = useSettings();
    return <SoloSetup settings={settings} onSettings={change} onStart={vi.fn()} onClose={vi.fn()} />;
  };
  const { unmount } = render(<Setup />);
  expect(screen.getByRole('button', { name: '3' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Smooth' })).toHaveAttribute('aria-pressed', 'true');
  click('Quick');
  click('1');
  click('Hard');
  expect(screen.getByText(/They can’t see your cards/)).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem('crazy8s_settings'))).toEqual({ sort: 'rank', showPlayable: true, quickCards: true, turnSeconds: 30, botSpeed: 'normal', bots: 1, skill: 'hard', soloSeconds: 0 });
  const InGame = () => {
    const [settings, change] = useSettings();
    return <Menu game={game()} settings={settings} onSettings={change} onClose={vi.fn()} />;
  };
  unmount();
  render(<InGame />);
  expect(screen.getByRole('button', { name: 'Quick' })).toHaveAttribute('aria-pressed', 'true');
  click('Smooth');
  expect(JSON.parse(localStorage.getItem('crazy8s_settings')).quickCards).toBe(false);
});

test('a finished game can be played again at once', () => {
  const again = vi.fn();
  render(<Results game={game({ gameState: 'finished' })} me="A" isHost send={vi.fn()} onSoloAgain={again} />);
  expect(screen.getByText('You beat a hard bot.')).toBeInTheDocument();
  click('Play again');
  expect(again).toHaveBeenCalled();
});

test('when you are out you can start again or see who wins', () => {
  const skip = vi.fn();
  render(<RoundEnd game={game()} me="A" onSoloAgain={vi.fn()} onSkip={skip} onLeave={vi.fn()} />);
  expect(screen.getByRole('button', { name: 'Play again' })).toBeInTheDocument();
  click('See who wins');
  expect(skip).toHaveBeenCalled();
});

test('the menu has no room code, as nobody can join', () => {
  render(<Menu game={game()} isHost settings={{ turnSeconds: 60 }} onSettings={vi.fn()} onSolo={vi.fn()} onClose={vi.fn()} />);
  expect(screen.queryByText('KT4R7')).toBeNull();
  expect(screen.getByRole('button', { name: 'Start a new game' })).toBeInTheDocument();
});
