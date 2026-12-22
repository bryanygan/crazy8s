import { fireEvent, render, screen } from '@testing-library/react';
import Table from '../components/Table';

const card = (rank, suit) => ({ rank, suit, id: `${rank} ${suit}` });
const hand = [card('7', 'Clubs'), card('7', 'Spades'), card('8', 'Hearts'), card('King', 'Spades')];

const setUp = (changes = {}) => {
  const send = vi.fn();
  const game = {
    gameId: 'abc', gameState: 'playing', topCard: '7 of Hearts', declaredSuit: null, drawStack: 0, roundNumber: 1,
    currentPlayer: 'Ann', currentPlayerId: 'A', pendingTurnPass: null, trail: [],
    tournament: { roundInProgress: true, currentRound: 1 },
    players: [
      { id: 'A', name: 'Ann', handSize: 4, isConnected: true },
      { id: 'B', name: 'Bo', handSize: 5, isConnected: true },
      { id: 'C', name: 'Cy', handSize: 1, isConnected: true }
    ],
    ...changes
  };
  const state = { game, me: 'A', hand, clock: null, messages: [], nextRoundAt: null, send, leave: vi.fn() };
  render(<Table state={state} isHost settings={{ sort: 'suit', showPlayable: true, turnSeconds: 0 }} onSettings={vi.fn()} />);
  return send;
};
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));

test('picked cards are numbered, the last is marked as the top, and they are sent in order', () => {
  const send = setUp();
  click('7 of spades');
  expect(screen.queryByText('Top')).toBeNull();
  click('7 of clubs');
  expect(screen.getByText('Top')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '7 of clubs, picked 2, goes on top' })).toBeInTheDocument();
  expect(screen.getByText('The 7 of clubs goes on top')).toBeInTheDocument();
  click('Play 2 cards');
  expect(send).toHaveBeenCalledWith('playCard', { cards: [hand[1], hand[0]], declaredSuit: undefined });
});

test('a card that does not fit says why instead of being picked', () => {
  setUp();
  click('king of spades');
  expect(screen.getByText('That king is a spade. Play a heart, a 7 or any 8.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Play' })).toBeDisabled();
});

test('an 8 asks for a suit before it is played', () => {
  const send = setUp();
  click('8 of hearts');
  click('Play 1 card');
  expect(send).not.toHaveBeenCalled();
  click(/^Spades/);
  expect(send).toHaveBeenCalledWith('playCard', { cards: [hand[2]], declaredSuit: 'Spades' });
});

test('after drawing you can pass but not draw again', () => {
  const send = setUp({ pendingTurnPass: 'A' });
  expect(screen.getByRole('button', { name: 'Draw from the pile' })).toBeDisabled();
  click('Pass');
  expect(send).toHaveBeenCalledWith('passTurnAfterDraw');
});

test('nothing can be played on somebody else\'s turn', () => {
  const send = setUp({ currentPlayerId: 'B', currentPlayer: 'Bo' });
  expect(screen.getByText('Bo is playing')).toBeInTheDocument();
  click('7 of clubs');
  expect(screen.getByRole('button', { name: 'Play' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Draw' })).toBeDisabled();
  expect(send).not.toHaveBeenCalled();
});
