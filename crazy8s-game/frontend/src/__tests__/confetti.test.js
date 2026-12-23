const create = vi.hoisted(() => vi.fn(() => vi.fn()));
vi.mock('canvas-confetti', () => ({ create, default: vi.fn() }));

test('confetti does without a worker, which our security rules block', async () => {
  const { fireConfetti } = await import('../utils/animationUtils');
  fireConfetti();
  expect(create).toHaveBeenCalledWith(null, expect.objectContaining({ useWorker: false }));
  expect(create.mock.results[0].value).toHaveBeenCalled();
});
