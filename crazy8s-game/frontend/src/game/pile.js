// The top of the discard pile. Cards stay at the angle they landed at, so the
// ones underneath still show.
const SHOWN = 5;

// Looks random, but a card always gets the same tilt (-5 to 5 degrees)
const tiltOf = (moveId, i) => ((moveId * 47 + i * 29) % 11) - 5;

export const cardsOf = (move) => move.cards.map((card, i) => ({ ...card, key: `${move.id}-${i}`, tilt: tiltOf(move.id, i) }));
export const freshPile = (top) => [{ ...top, key: 'first', tilt: 0 }];
export const addToPile = (pile, move) => [...pile, ...cardsOf(move)].slice(-SHOWN);
