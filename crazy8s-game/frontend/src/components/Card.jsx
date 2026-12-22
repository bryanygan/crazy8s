import { shortRank } from '../game/cards';
import { SuitMark } from './SuitMark';

export const CardFace = ({ card }) => (
  <span className="card-face" data-suit={card.suit}>
    <span className="card-corner">{shortRank(card.rank)}<SuitMark suit={card.suit} /></span>
    <span className="card-pip"><SuitMark suit={card.suit} /></span>
  </span>
);
