import { useCallback, useEffect, useState } from 'react';
import { LESSONS } from './lessons';
import { ME, cardsFrom, deal, draw, play } from './practice';

// Long enough to see the last card land, and to read what is said about it
const botDelay = (say) => Math.max(1900, (typeof say === 'string' ? say.length : 0) * 65);
const sameCards = (cards, names) => cards.map(c => c.id).sort().join() === names.split(' ').sort().join();

const open = (lesson) => ({ lesson, step: 0, table: deal(LESSONS[lesson]), nudge: null, finished: false });

const goOn = (at, table = at.table) => {
  if (at.step + 1 < LESSONS[at.lesson].steps.length) return { ...at, table, step: at.step + 1, nudge: null };
  if (at.lesson + 1 < LESSONS.length) return open(at.lesson + 1);
  return { ...at, table, finished: true };
};

const moveBot = (table, { bot, plays, draws }) => (plays
  ? play(table, bot, cardsFrom(plays))
  : draw(table, bot, Array(draws).fill(null)));

const answer = (at, event, data) => {
  const step = LESSONS[at.lesson].steps[at.step];
  if (event === 'playCard' && step.play && sameCards(data.cards, step.play)) return goOn(at, play(at.table, ME, data.cards, data.declaredSuit));
  if (event === 'drawCard' && step.draw) return goOn(at, draw(at.table, ME, cardsFrom(step.draw)));
  return step.or ? { ...at, nudge: step.or } : at;
};

export const useLessons = () => {
  const [at, setAt] = useState(() => open(0));
  const { steps, title } = LESSONS[at.lesson];
  const step = steps[at.step];
  const isMine = Boolean(step.play || step.draw);

  useEffect(() => {
    if (!step.bot) return undefined;
    const timer = setTimeout(() => setAt(now => goOn(now, moveBot(now.table, step))), botDelay(step.say));
    return () => clearTimeout(timer);
  }, [step]);

  // Steps without words of their own keep the last ones
  const say = steps.slice(0, at.step + 1).findLast(s => s.say).say;

  return {
    ...at,
    title,
    count: LESSONS.length,
    say: at.nudge ?? (typeof say === 'function' ? say(at.table) : say),
    next: isMine || step.bot ? null : () => setAt(now => goOn(now)),
    send: useCallback((event, data) => setAt(now => answer(now, event, data)), [])
  };
};
