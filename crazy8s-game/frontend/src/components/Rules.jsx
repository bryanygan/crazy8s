import Dialog from './Dialog';

const CARDS = [
  [['8'], 'Goes on anything. You choose the next suit.'],
  [['J'], 'Skips the next player.'],
  [['Q'], 'Turns the order around.'],
  [['2', 'A'], 'The next player draws 2, or 4 for an ace.']
];

// Keep this to one screen on a phone
const Rules = ({ onClose }) => (
  <Dialog title="Rules" onClose={onClose}>
    <div className="rules">
      <p>Match the suit or number of the top card, or draw a card.</p>
      <dl>
        {CARDS.map(([cards, effect]) => <div key={effect}><dt>{cards.map(card => <b key={card}>{card}</b>)}</dt><dd>{effect}</dd></div>)}
      </dl>
      <p><strong>Hit by a 2 or an ace?</strong> Answer with the same number, or the 2 or ace of the same suit. The total moves on.</p>
      <p><strong>Same numbers go together.</strong> You can also carry on in the last card's suit, or with an 8, if your turn comes back: after two queens, or jacks that skip everybody else. With two players left, one queen will do.</p>
      <p><strong>Empty your hand and you're safe.</strong> The last player holding cards is out.</p>
    </div>
    <button type="button" className="button" onClick={onClose}>Back to the game</button>
  </Dialog>
);

export default Rules;
