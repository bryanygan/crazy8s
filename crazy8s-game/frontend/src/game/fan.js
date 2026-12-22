// Works out where each card in a curved hand goes. Big hands wrap into
// overlapping rows, so every card keeps a strip wide enough to tap.
const RATIO = 1.42; // card height / width
const MAX_TURN = 3.4; // degrees between neighbouring cards
const MAX_SPREAD = 28; // degrees across a whole row

const splitRows = (count, perRow) => {
  const rows = Math.ceil(count / perRow);
  return Array.from({ length: rows }, (_, r) => Math.floor(count / rows) + (r < count % rows ? 1 : 0));
};

const cardWidth = (rows, base) => base * (rows === 1 ? 1 : rows === 2 ? 0.8 : 0.68);

export const layoutFan = (count, width, base, minStep) => {
  if (!count || !width) return { cards: [], cardWidth: base, height: base * RATIO };

  const edge = base * 0.16; // tilted corners stick out sideways
  const perRow = (w) => Math.max(1, Math.floor((width - 2 * edge - w) / minStep) + 1);
  let rows = 1;
  while (rows < 8 && perRow(cardWidth(rows, base)) * rows < count) rows++;

  const w = cardWidth(rows, base);
  const h = w * RATIO;
  const rowSizes = splitRows(count, Math.ceil(count / rows));
  const cards = [];
  let bottom = 0;

  rowSizes.forEach((size, row) => {
    const step = size > 1 ? Math.min(w * 0.62, (width - 2 * edge - w) / (size - 1)) : 0;
    const turn = size > 1 ? Math.min(MAX_TURN, MAX_SPREAD / (size - 1)) : 0;
    const radius = turn ? step / Math.sin((turn * Math.PI) / 180) : 0;
    const top = row * h * 0.52;
    for (let i = 0; i < size; i++) {
      const angle = (i - (size - 1) / 2) * turn;
      const y = top + radius * (1 - Math.cos((angle * Math.PI) / 180));
      cards.push({ x: width / 2 - w / 2 + (i - (size - 1) / 2) * step, y, angle });
      bottom = Math.max(bottom, y + h);
    }
  });

  return { cards, cardWidth: w, height: bottom + w * 0.1 };
};
