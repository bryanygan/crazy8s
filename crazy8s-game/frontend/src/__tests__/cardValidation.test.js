import { simulateTurnControlFrontend, validateCardStackFrontend } from '../utils/cardValidation';
import { countPlayersInRound } from '../utils/cardUtils';

const card = (rank, suit = 'Hearts') => ({ rank, suit });

test.each([
  ['Jack', 2, true], ['Queen', 2, true], ['7', 2, false], ['Ace', 2, false],
  ['Jack', 3, true], ['Queen', 3, false], ['Queen', 4, false], ['8', 4, false]
])('after a %s with %i players, keeping the turn is %s', (rank, players, keeps) => {
  expect(simulateTurnControlFrontend([card(rank)], players)).toBe(keeps);
});

test('two Queens cancel out in a bigger game', () => {
  expect(simulateTurnControlFrontend([card('Queen'), card('Queen', 'Clubs')], 3)).toBe(true);
});

test('with 2 players a Queen can be followed by any card of its suit', () => {
  const stack = [card('Queen'), card('7')];
  expect(validateCardStackFrontend(stack, 2).isValid).toBe(true);
  expect(validateCardStackFrontend(stack, 3).isValid).toBe(false);
});

test('only players still in the round are counted', () => {
  const players = [{}, {}, { isSafe: true }, { isEliminated: true }];
  expect(countPlayersInRound({ players })).toBe(2);
});
