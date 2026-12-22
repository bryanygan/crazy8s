// Works out where each card in a curved hand goes. Big hands wrap into
// overlapping rows of smaller cards, so every card keeps a strip wide enough to
// tap while the hand stays the same height and the table above never moves.
const RATIO = 1.42; // card height / width
const MAX_TURN = 3.4; // degrees between neighbouring cards
const MAX_SPREAD = 28; // degrees across a whole row
const ROW_STEP = 0.47; // how much of a card shows above the row in front of it
const TWO_ROWS = 0.76; // size of the cards once there are two rows
const SMALLEST = 0.5;

const splitRows = (count, perRow) => {
  const rows = Math.ceil(count / perRow);
  return Array.from({ length: rows }, (_, r) => Math.floor(count / rows) + (r < count % rows ? 1 : 0));
};

const cardWidth = (rows, base) => {
  if (rows === 1) return base;
  return base * Math.max(SMALLEST, (TWO_ROWS * (1 + ROW_STEP)) / (1 + ROW_STEP * (rows - 1)));
};

const place = (count, width, base, minStep) => {
  const edge = base * 0.16; // tilted corners stick out sideways
  const perRow = (w) => Math.max(1, Math.floor((width - 2 * edge - w) / minStep) + 1);
  let rows = 1;
  while (rows < 8 && perRow(cardWidth(rows, base)) * rows < count) rows++;

  const w = cardWidth(rows, base);
  const h = w * RATIO;
  const cards = [];
  let bottom = 0;

  splitRows(count, Math.ceil(count / rows)).forEach((size, row) => {
    const step = size > 1 ? Math.min(Math.max(minStep, w * 0.62), (width - 2 * edge - w) / (size - 1)) : 0;
    const turn = size > 1 ? Math.min(MAX_TURN, MAX_SPREAD / (size - 1)) : 0;
    const radius = turn ? step / Math.sin((turn * Math.PI) / 180) : 0;
    for (let i = 0; i < size; i++) {
      const angle = (i - (size - 1) / 2) * turn;
      const y = row * h * ROW_STEP + radius * (1 - Math.cos((angle * Math.PI) / 180));
      cards.push({ x: width / 2 - w / 2 + (i - (size - 1) / 2) * step, y, angle });
      bottom = Math.max(bottom, y + h);
    }
  });
  return { cards, cardWidth: w, height: bottom + w * 0.1 };
};

// The height to keep free, whatever is in the hand
export const handHeight = (width, base, minStep) => {
  if (!width) return base * RATIO;
  return Math.max(...Array.from({ length: 20 }, (_, i) => place(i + 1, width, base, minStep).height));
};

export const layoutFan = (count, width, base, minStep, room = 0) => {
  if (!count || !width) return { cards: [], cardWidth: base, height: room || base * RATIO };
  const fan = place(count, width, base, minStep);
  const height = Math.max(room, fan.height);
  const down = (height - fan.height) / 2;
  return { ...fan, height, cards: fan.cards.map(card => ({ ...card, y: card.y + down })) };
};

// Where a card's top left corner ends up once it is tilted and lifted
export const cornerOf = ({ x, y, angle }, w, lift) => {
  const turn = (angle * Math.PI) / 180;
  const across = -w / 2;
  const up = (-w * RATIO) / 2 - lift;
  return {
    x: x + w / 2 + across * Math.cos(turn) - up * Math.sin(turn),
    y: y + (w * RATIO) / 2 + across * Math.sin(turn) + up * Math.cos(turn)
  };
};
