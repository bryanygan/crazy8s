// What happens in each lesson. A step is one of:
//   play / draw   the player has to do this. `or` answers any other legal move.
//   bot           somebody else moves, then the lesson carries on by itself.
//   neither       the player reads, then taps Next.
// Keep `say` under 120 characters so that it fits the smallest phones.
export const LESSONS = [
  {
    title: 'Match',
    top: '5♥',
    hand: '6♥ 9♣ 4♠ K♠',
    steps: [
      { say: "Match the card in the middle. It's a heart, so tap your 6 of hearts, then Play.", play: '6♥', or: 'No need to draw yet. Your 6 is a heart too, so it fits.' },
      { say: 'Now the others take their turns, from left to right.', bot: 'olive', plays: '3♥' },
      { bot: 'biscuit', plays: '3♦' },
      { bot: 'waffles', plays: '9♦' },
      { say: 'You have no diamonds, but the same number works too. Play your 9.', play: '9♣', or: 'No need to draw. Your 9 fits on their 9.' },
      { say: "Get rid of all your cards and you're safe. The last player still holding cards is out." }
    ]
  },
  {
    title: 'Draw',
    top: '3♣',
    hand: '7♦ 10♦ K♥',
    steps: [
      { say: "You have no clubs and no 3. When nothing fits, draw a card.", draw: '4♣' },
      { say: 'Lucky! The 4 of clubs fits, so you can play it right away.', play: '4♣', or: 'You could pass and keep it, but it fits. Play your 4 of clubs.' },
      { say: "If the card you draw doesn't fit, tap Pass and keep it for later." }
    ]
  },
  {
    title: 'Eights',
    top: 'K♦',
    hand: '8♣ 5♠ 10♠ 6♥',
    steps: [
      { say: 'An 8 goes on anything, and you choose the next suit. Pick the one you have most of.', play: '8♣', or: 'No need to draw. An 8 fits on anything.' },
      {
        say: ({ suit }) => (suit === 'Spades'
          ? 'Spades it is, and you have two of them. The whole table shows the suit in play.'
          : `${suit} it is. Spades would suit you better, as you have two. The table shows the suit in play.`)
      }
    ]
  },
  {
    title: 'Skip and reverse',
    top: '4♥',
    hand: 'J♥ Q♠ 7♣ 5♦',
    steps: [
      { say: 'A jack skips the next player. Play yours and keep an eye on Olive.', play: 'J♥', or: 'No need to draw. Your jack is a heart, so it fits.' },
      { say: "Olive misses a turn, so it's Biscuit next.", bot: 'biscuit', plays: '10♥' },
      { bot: 'waffles', plays: '10♠' },
      { say: 'A queen turns the order around. Play yours, and Waffles goes next instead of Olive.', play: 'Q♠', or: 'No need to draw. Your queen is a spade, so it fits.' },
      { say: 'Now it goes the other way, from right to left.', bot: 'waffles', plays: '3♠' },
      { bot: 'biscuit', plays: 'K♠' },
      { say: 'When only two players are left, a jack or a queen gives you another turn.' }
    ]
  },
  {
    title: 'Attack and counter',
    top: '6♦',
    hand: '2♠ 9♦ K♣',
    turn: 'waffles',
    steps: [
      { say: 'Watch out, Waffles is about to attack you.', bot: 'waffles', plays: '2♦' },
      { say: 'A 2 makes you draw 2 cards, unless you answer with a 2 of your own. Play yours!', play: '2♠', or: 'You could draw them, but you have a 2. Play it and Olive has to deal with it.' },
      { say: 'Now Olive has to draw 4, or find an answer.', bot: 'olive', plays: 'A♠' },
      { say: "An ace adds 4 more. That's 8 cards for Biscuit!", bot: 'biscuit', draws: 8 },
      { say: 'Answer with the same number, or with the 2 or ace of the same suit. The total keeps growing.' }
    ]
  },
  {
    title: 'Stacking',
    top: '5♥',
    hand: '7♥ 7♣ 7♦ K♣',
    steps: [
      { say: 'Cards with the same number go together. Tap the 7 of hearts first, then your other 7s.', play: '7♥ 7♣ 7♦', or: 'That works, but you can get rid of all three 7s at once. Try it.' },
      { say: 'They land in the order you tapped them. The next player has to match the one on top.' }
    ]
  },
  {
    title: 'One big turn',
    top: '4♥',
    hand: 'Q♥ Q♦ 9♦ 9♠',
    steps: [
      { say: "Two queens cancel out, so it's your turn again and you can add your 9s. Play all four!", play: 'Q♥ Q♦ 9♦ 9♠', or: 'So close! Tap the queen of hearts, the queen of diamonds, then both 9s.' },
      { say: "That was your whole hand, so you're safe! Jacks work too, if they skip everybody else." }
    ]
  }
];
