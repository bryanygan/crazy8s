// What this player has already been taught, so nothing is explained twice
const DONE = 'crazy8s_learned';
const TIPS = 'crazy8s_tips';

const read = (key) => {
  try {
    return localStorage.getItem(key) || '';
  } catch (error) {
    return ''; // storage is blocked in some private windows
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    // They may see it again, which does no harm
  }
};

export const hasLearned = () => read(DONE) !== '';
export const finishLearning = () => write(DONE, 'yes');

export const needsTip = (id) => !hasLearned() && !read(TIPS).split(' ').includes(id);
export const tipShown = (id) => needsTip(id) && write(TIPS, `${read(TIPS)} ${id}`.trim());
