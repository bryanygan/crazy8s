export const SUITS = ['Hearts', 'Diamonds', 'Clubs', 'Spades'];
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'Jack', 'Queen', 'King', 'Ace'];

// "8 of Spades" -> { rank: '8', suit: 'Spades' }
export const parseCard = (text) => {
  const [rank, suit] = (text || '').split(' of ');
  return suit ? { rank, suit } : null;
};

export const shortRank = (rank) => (/^\d/.test(rank) ? rank : rank[0]);
export const rankName = (rank) => rank.toLowerCase();
export const suitName = (suit) => suit.toLowerCase();
export const oneOf = (suit) => suitName(suit).slice(0, -1); // Hearts -> heart
export const article = (word) => (/^(a|8|e)/.test(word) ? 'an' : 'a');
export const cardName = ({ rank, suit }) => `${rankName(rank)} of ${suitName(suit)}`;

export const sortHand = (hand, order) => {
  const bySuit = (a, b) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit);
  const byRank = (a, b) => RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank);
  if (order === 'suit') return [...hand].sort((a, b) => bySuit(a, b) || byRank(a, b));
  if (order === 'rank') return [...hand].sort((a, b) => byRank(a, b) || bySuit(a, b));
  return hand;
};
