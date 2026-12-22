import { useEffect } from 'react';

const paint = (suit) => {
  document.documentElement.dataset.room = suit;
  // Not --room, which is still fading from the last colour
  const colour = getComputedStyle(document.documentElement).getPropertyValue(`--${suit.toLowerCase()}`).trim();
  if (colour) document.querySelector('meta[name=theme-color]')?.setAttribute('content', colour);
};

// The whole page, including the phone's own status bar, takes the suit's
// colour. Away from the table it goes back to hearts.
export const useRoomColour = (suit) => {
  useEffect(() => paint(suit), [suit]);
  useEffect(() => () => paint('Hearts'), []);
};
