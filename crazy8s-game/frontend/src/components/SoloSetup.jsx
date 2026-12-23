import Choice from './Choice';
import Dialog from './Dialog';
import { CardMotion, TURN_LIMITS } from './Menu';

const SKILLS = [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']];
const ABOUT = {
  easy: 'They play one card at a time and miss chances. Good for learning.',
  normal: 'They play as many cards as they can, but don\u2019t think far ahead.',
  hard: 'They plan long stacks, save their 8s and go after whoever is nearly out. They can\u2019t see your cards.'
};

// Everything is remembered for next time
const SoloSetup = ({ settings, onSettings, onStart, onClose, playing }) => (
  <Dialog title="Play against bots" onClose={onClose}>
    <Choice label="How many bots" value={settings.bots} options={[[1, '1'], [2, '2'], [3, '3']]} onChange={(bots) => onSettings({ bots })} />
    <Choice label="How good they are" value={settings.skill} options={SKILLS} onChange={(skill) => onSettings({ skill })} />
    <p className="menu-note">{ABOUT[settings.skill]}</p>
    <Choice label="How fast they play" value={settings.botSpeed} options={[['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']]} onChange={(botSpeed) => onSettings({ botSpeed })} />
    <CardMotion settings={settings} onSettings={onSettings} />
    <Choice label="Your time per turn" value={settings.soloSeconds} options={TURN_LIMITS} onChange={(soloSeconds) => onSettings({ soloSeconds })} />
    <button type="button" className="button" onClick={onStart}>Deal the cards</button>
    <button type="button" className="button button-quiet" onClick={onClose}>{playing ? 'Back to the game' : 'Not now'}</button>
  </Dialog>
);

export default SoloSetup;
