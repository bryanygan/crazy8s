import Dialog from './Dialog';
import { SuitMark } from './SuitMark';
import { SUITS } from '../game/cards';

// `left` is the hand you will have after this play
const SuitPicker = ({ left, onPick, onClose }) => (
  <Dialog title="Choose the next suit" onClose={onClose}>
    <div className="suit-picker">
      {SUITS.map(suit => (
        <button key={suit} type="button" data-suit={suit} onClick={() => onPick(suit)}>
          <SuitMark suit={suit} />
          <strong>{suit}</strong>
          <span>You have {left.filter(card => card.suit === suit).length}</span>
        </button>
      ))}
    </div>
    <button type="button" className="button button-quiet" onClick={onClose}>Back to my cards</button>
  </Dialog>
);

export default SuitPicker;
