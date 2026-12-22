import { act, renderHook } from '@testing-library/react';
import { cardsOf } from '../game/pile';
import { useLanding } from '../hooks/useLanding';

const play = (id, rank, suit, declared = null) => ({ id, type: 'played', playerId: 'B', cards: [{ rank, suit }], suit: declared });
const topOf = (result) => result.current.pile.at(-1);
const game = (topCard, trail, declaredSuit = null) => ({ topCard, trail, declaredSuit });

test('the pile and its colour only change once the cards have landed', () => {
  const { result, rerender } = renderHook(useLanding, { initialProps: game('7 of Hearts', []) });
  expect(result.current.flying).toBeNull();

  const eight = play(1, '8', 'Clubs', 'Spades');
  rerender(game('8 of Clubs', [eight], 'Spades'));
  expect(result.current).toMatchObject({ flying: eight, suit: 'Hearts', trail: [] });
  expect(topOf(result)).toMatchObject({ rank: '7', suit: 'Hearts' });
  act(() => result.current.land());
  expect(result.current).toMatchObject({ flying: null, suit: 'Spades', trail: [eight] });
  // It rests on the card before, at the very angle the animation ended on
  expect(result.current.pile).toEqual([expect.objectContaining({ rank: '7' }), cardsOf(eight)[0]]);
});

test('quick moves land one after the other, and a long backlog is skipped', () => {
  const { result, rerender } = renderHook(useLanding, { initialProps: game('7 of Hearts', []) });
  const moves = [play(1, '9', 'Hearts'), play(2, '9', 'Clubs'), play(3, '4', 'Clubs'), play(4, '5', 'Clubs')];
  rerender(game('9 of Clubs', moves.slice(0, 2)));
  expect(result.current.flying.id).toBe(1);
  act(() => result.current.land());
  expect(result.current.flying.id).toBe(2);
  expect(topOf(result)).toMatchObject({ rank: '9', suit: 'Hearts' });
  rerender(game('5 of Clubs', moves));
  expect(result.current.flying.id).toBe(4);
});

test('a new round shows its first card straight away', () => {
  const { result, rerender } = renderHook(useLanding, { initialProps: game('7 of Hearts', [play(1, '7', 'Hearts')]) });
  rerender(game('2 of Clubs', []));
  expect(result.current).toMatchObject({ flying: null, suit: 'Clubs' });
  expect(result.current.pile).toHaveLength(1);
  expect(topOf(result)).toMatchObject({ rank: '2', suit: 'Clubs' });
});
