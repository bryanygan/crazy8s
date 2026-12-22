const PATHS = {
  Hearts: 'M12 21C5 15.5 2 12 2 8a5 5 0 0 1 10-1.5A5 5 0 0 1 22 8c0 4-3 7.5-10 13z',
  Diamonds: 'M12 1.5 20 12 12 22.5 4 12z',
  Clubs: 'M12 2a4.6 4.6 0 0 1 3.9 7.1A4.7 4.7 0 1 1 13.3 16.5c.2 2.2 1 4 2.2 5.5h-7c1.2-1.5 2-3.3 2.2-5.5A4.7 4.7 0 1 1 8.1 9.1 4.6 4.6 0 0 1 12 2z',
  Spades: 'M12 2c5 5 9 8 9 12a4.5 4.5 0 0 1-7.8 3c.2 2 .9 3.5 2.3 5H8.5c1.4-1.5 2.1-3 2.3-5A4.5 4.5 0 0 1 3 14c0-4 4-7 9-12z'
};

export const SuitMark = ({ suit }) => (
  <svg className="suit-mark" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[suit]} /></svg>
);

// The big symbol behind the table. It drains as the turn runs out.
export const SuitClock = ({ suit, clock }) => {
  const left = clock?.timeLeft == null ? 1 : Math.min(1, clock.timeLeft / clock.total);
  return (
    <svg className="suit-clock" viewBox="0 0 24 24" aria-hidden="true">
      <clipPath id="time-left">
        <rect width="24" height="24" style={{ transform: `translateY(${1.5 + (1 - left) * 21}px)` }} />
      </clipPath>
      <path className="suit-clock-empty" d={PATHS[suit]} />
      <g clipPath="url(#time-left)"><path className="suit-clock-full" d={PATHS[suit]} /></g>
    </svg>
  );
};
