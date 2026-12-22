import { fireEvent, render, screen } from '@testing-library/react';
import Home from '../components/Home';
import Phrases from '../components/Phrases';
import { cleanCode } from '../utils/invite';

const show = (path = '/') => {
  localStorage.clear();
  window.history.replaceState(null, '', path);
  const send = vi.fn();
  const playNow = vi.fn();
  const onLearn = vi.fn();
  render(<Home send={send} playNow={playNow} onLearn={onLearn} />);
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Ann' } });
  return { send, playNow, onLearn };
};
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));

test('Play now, creating a room and entering a code each do their own thing', () => {
  const { send, playNow } = show();
  click('Play now');
  expect(playNow).toHaveBeenCalledWith('Ann');
  click('Create a room');
  expect(send).toHaveBeenLastCalledWith('createGame', { playerName: 'Ann' });
  click('Enter a code');
  fireEvent.change(screen.getByLabelText('Room code'), { target: { value: ' kt4r7 ' } });
  click('Join game');
  expect(send).toHaveBeenLastCalledWith('joinGame', { playerName: 'Ann', gameId: 'KT4R7' });
  expect(playNow).toHaveBeenCalledTimes(1);
});

test('an invite link only asks for a name', () => {
  const { send } = show('/join/kt4r7');
  expect(screen.queryByLabelText('Room code')).toBeNull();
  click('Join game');
  expect(send).toHaveBeenCalledWith('joinGame', { playerName: 'Ann', gameId: 'KT4R7' });
  click('Back');
  expect(window.location.pathname).toBe('/');
  expect(screen.getByRole('button', { name: 'Play now' })).toBeInTheDocument();
});

test('a pasted link works as a code', () => {
  expect(cleanCode('https://crazy8s.me/join/KT4R7')).toBe('KT4R7');
});

test('people can be muted and reported, bots cannot', () => {
  const players = [{ id: 'A', name: 'Ann' }, { id: 'B', name: 'Bo' }, { id: 'C', name: 'Olive', isBot: true }];
  const send = vi.fn();
  const onMute = vi.fn();
  render(<Phrases game={{ players }} me="A" muted={[]} onMute={onMute} send={send} onClose={vi.fn()} />);
  click('Mute Bo');
  expect(onMute).toHaveBeenCalledWith('B');
  click('Report the name Bo');
  expect(send).toHaveBeenCalledWith('report', { playerId: 'B' });
  expect(screen.queryByText('Olive')).toBeNull();
});

test('learning is offered to newcomers, also from an invite, and keeps their name', () => {
  const { onLearn } = show();
  click('Learn how to play');
  expect(onLearn).toHaveBeenCalled();
  expect(localStorage.getItem('crazy8s_name')).toBe('Ann');
});

test('an invite can wait until you have learned the game', () => {
  const { onLearn } = show('/join/kt4r7');
  click('Learn how to play');
  expect(onLearn).toHaveBeenCalled();
  expect(window.location.pathname).toBe('/join/kt4r7');
});
