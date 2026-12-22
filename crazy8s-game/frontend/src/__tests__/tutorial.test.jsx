import { act, fireEvent, render, screen } from '@testing-library/react';
import Tutorial from '../tutorial/Tutorial';
import Table from '../components/Table';
import { LESSONS } from '../tutorial/lessons';
import { ME, cardsFrom, deal, draw, play, toGame } from '../tutorial/practice';
import { cardName } from '../game/cards';
import { isPlayable } from '../game/rules';
import { finishLearning, hasLearned } from '../utils/learned';

vi.mock('../utils/animationUtils', () => ({ fireConfetti: vi.fn() }));

const settings = { sort: 'suit', showPlayable: true };
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => localStorage.clear());

test.each(LESSONS.map(lesson => [lesson.title, lesson]))('%s: every move is legal and on turn, and nothing else distracts', (_, lesson) => {
  let table = deal(lesson);
  for (const step of lesson.steps) {
    const mine = step.play || step.draw;
    const id = mine ? ME : step.bot;
    if (id) expect(table.turn).toBe(id);
    if (step.play || step.plays) {
      const cards = cardsFrom(step.play || step.plays);
      const allowed = (card, picked) => isPlayable(card, picked, toGame(table));
      cards.forEach((card, i) => expect([card.id, allowed(card, cards.slice(0, i))]).toEqual([card.id, true]));
      if (step.play) table.hand.filter(card => !cards.some(c => c.id === card.id)).forEach(card => expect([card.id, allowed(card, [])]).toEqual([card.id, false]));
      table = play(table, id, cards, step.play?.startsWith('8') ? 'Spades' : null);
    } else if (step.draw) {
      expect(table.hand.some(card => isPlayable(card, [], toGame(table)))).toBe(false);
      table = draw(table, ME, cardsFrom(step.draw));
    } else if (step.draws) {
      expect(step.draws).toBe(table.owed);
      table = draw(table, id, Array(step.draws).fill(null));
    }
    for (const text of [step.say, step.or]) {
      if (text) expect((typeof text === 'function' ? text({ suit: 'Diamonds' }) : text).length).toBeLessThanOrEqual(120);
    }
  }
});

test('the whole tutorial can be played through to the end', () => {
  vi.useFakeTimers();
  const onPlay = vi.fn();
  render(<Tutorial settings={settings} onSettings={vi.fn()} onPlay={onPlay} onLeave={vi.fn()} leaveLabel="Home" />);

  LESSONS.forEach((lesson, i) => {
    expect(screen.getByText(`${i + 1} of ${LESSONS.length} · ${lesson.title}`)).toBeInTheDocument();
    for (const step of lesson.steps) {
      if (typeof step.say === 'string') expect(screen.getByText(step.say)).toBeInTheDocument();
      if (step.play) {
        const cards = cardsFrom(step.play);
        cards.forEach(card => click(cardName(card)));
        click(`Play ${cards.length} card${cards.length > 1 ? 's' : ''}`);
        if (step.play.startsWith('8')) click(/^Spades/);
      } else if (step.draw) click('Draw');
      else if (step.bot) act(() => vi.advanceTimersByTime(8000));
      else click('Next');
    }
  });

  expect(hasLearned()).toBe(true);
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: ' Ann ' } });
  click('Play now');
  expect(onPlay).toHaveBeenCalledWith('Ann');
  vi.useRealTimers();
});

test('a card that does not fit is explained, then the instruction comes back', () => {
  vi.useFakeTimers();
  render(<Tutorial settings={settings} onSettings={vi.fn()} onLeave={vi.fn()} leaveLabel="Home" />);
  click('king of spades');
  expect(screen.getByText(/^Needs a heart/)).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(3000));
  expect(screen.getByText(LESSONS[0].steps[0].say)).toBeInTheDocument();
  // While somebody else plays, the cards do nothing
  click('6 of hearts');
  click('Play 1 card');
  click('king of spades');
  expect(screen.getByText(LESSONS[0].steps[1].say)).toBeInTheDocument();
  vi.useRealTimers();
});

test('another legal move gets an explanation and changes nothing', () => {
  render(<Tutorial settings={settings} onSettings={vi.fn()} onLeave={vi.fn()} leaveLabel="Home" />);
  click('Draw');
  expect(screen.getByText(LESSONS[0].steps[0].or)).toBeInTheDocument();
  expect(screen.getByRole('group', { name: 'Your hand, 4 cards' })).toBeInTheDocument();
});

describe('first game tips', () => {
  const setUp = () => {
    const game = { ...toGame(deal(LESSONS[5])), gameId: 'KT4R7' };
    const state = { game, me: ME, hand: cardsFrom(LESSONS[5].hand), clock: null, messages: [], nextRoundAt: null, send: vi.fn(), leave: vi.fn() };
    return render(<Table state={state} settings={settings} onSettings={vi.fn()} />);
  };

  test('a tip shows once, and can be closed', () => {
    const { unmount } = setUp();
    expect(screen.getByText(/^Cards of the same rank/)).toBeInTheDocument();
    click('Got it');
    expect(screen.queryByText(/^Cards of the same rank/)).toBeNull();
    unmount();
    setUp();
    expect(screen.queryByText(/^Cards of the same rank/)).toBeNull();
  });

  test('there are none after the tutorial', () => {
    finishLearning();
    setUp();
    expect(screen.queryByRole('button', { name: 'Got it' })).toBeNull();
  });
});
