const MAX_BACKS = 10;

const status = (player) => {
  if (player.isEliminated) return 'Out';
  if (player.isSafe) return 'Safe';
  return `${player.handSize} card${player.handSize === 1 ? '' : 's'}`;
};

const Seat = ({ player, isTurn }) => (
  <li className="seat" data-turn={isTurn || undefined} data-idle={player.isSafe || player.isEliminated || undefined}>
    <span className="seat-backs" aria-hidden="true">
      {Array.from({ length: Math.min(player.handSize, MAX_BACKS) }, (_, i) => <i key={i} />)}
    </span>
    <span className="seat-name">{player.name}</span>
    <span className="seat-status">
      {status(player)}
      {!player.isConnected && ', away'}
      {isTurn && <span className="sr-only">, playing now</span>}
    </span>
  </li>
);

export default Seat;
