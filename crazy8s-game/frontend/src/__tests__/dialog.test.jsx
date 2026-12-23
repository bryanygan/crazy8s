import { fireEvent, render, screen } from '@testing-library/react';
import Dialog from '../components/Dialog';

// Browsers close a dialog on the second Escape or Android back gesture,
// whatever the page says
const forceClose = (dialog) => {
  dialog.open = false;
  fireEvent(dialog, new Event('close'));
};

test('a dialog that needs an answer comes back', () => {
  render(<Dialog title="You win!">Play again?</Dialog>);
  const dialog = screen.getByRole('dialog');
  forceClose(dialog);
  expect(dialog.open).toBe(true);
});

test('a dialog that may be dismissed tells the page it has gone', () => {
  const onClose = vi.fn();
  render(<Dialog title="Menu" onClose={onClose}>x</Dialog>);
  forceClose(screen.getByRole('dialog'));
  expect(onClose).toHaveBeenCalledTimes(1);
});
