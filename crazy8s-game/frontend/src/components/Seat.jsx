import DrawCue, { useRecentDraw } from './DrawCue';

const MAX_BACKS = 10;

const status = (player) => {
  if (player.isEliminated) return 'Out';
  if (player.isSafe) return 'Safe';
  return `${player.handSize} card${player.handSize === 1 ? '' : 's'}`;
};

const label = (player) => {
  if (player.isBot) return `Bot, ${status(player).toLowerCase()}`;
  return status(player) + (player.isConnected ? '' : ', away');
};

const Seat = ({ player, isTurn, said, trail, quickCards }) => {
  const draw = useRecentDraw(trail, player.id);
  return (
    <li className="seat" data-player={player.id} data-turn={isTurn || undefined} data-idle={player.isSafe || player.isEliminated || undefined}>
      <span className="seat-backs" aria-hidden="true">
        {Array.from({ length: Math.min(player.handSize, MAX_BACKS) }, (_, i) => <i key={i} />)}
      </span>
      {said && <span className="said" role="status"><span className="sr-only">{player.name} said </span>{said}</span>}
      <DrawCue draw={draw} quickCards={quickCards} />
      <span className="seat-name">{player.name}</span>
      <span className="seat-status">
        {label(player)}
        {isTurn && <span className="sr-only">, playing now</span>}
      </span>
    </li>
  );
};

export default Seat;
