let saveSeat, getSavedSeat, forgetSeat, forgetTabSeat;
const freshPage = async () => {
  vi.resetModules();
  ({ saveSeat, getSavedSeat, forgetSeat, forgetTabSeat } = await import('../utils/seat'));
};

beforeEach(async () => {
  await freshPage();
  sessionStorage.clear();
  localStorage.clear();
});

test('a refresh takes the seat back, a new tab only takes it if free', async () => {
  saveSeat('secret');
  await freshPage();
  expect(getSavedSeat()).toEqual({ token: 'secret', onlyIfVacant: false });
  await freshPage();
  sessionStorage.clear(); // what a new tab sees
  expect(getSavedSeat()).toEqual({ token: 'secret', onlyIfVacant: true });
});

test('leaving forgets the seat', () => {
  saveSeat('secret');
  forgetSeat();
  expect(getSavedSeat()).toBeNull();
});

test('leaving does not forget another tab\'s newer game', () => {
  saveSeat('old');
  localStorage.setItem('crazy8s_seat', 'newer');
  forgetSeat();
  expect(getSavedSeat()).toEqual({ token: 'newer', onlyIfVacant: true });
});

test('losing the seat to another tab leaves that tab\'s copy alone', () => {
  saveSeat('secret');
  forgetTabSeat();
  expect(localStorage.getItem('crazy8s_seat')).toBe('secret');
});

test('a lost connection can be repaired even if storage is blocked', () => {
  const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  saveSeat('secret');
  expect(getSavedSeat()).toEqual({ token: 'secret', onlyIfVacant: false });
  forgetSeat();
  expect(getSavedSeat()).toBeNull();
  blocked.mockRestore();
});
