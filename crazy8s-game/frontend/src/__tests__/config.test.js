afterEach(() => vi.unstubAllEnvs());

test('a server address with a slash at the end still makes working links', async () => {
  vi.stubEnv('REACT_APP_API_URL', 'https://game.example/');
  vi.resetModules();
  const { SERVER_URL } = await import('../config');
  expect(`${SERVER_URL}/api/account/code`).toBe('https://game.example/api/account/code');
});
