// Utility functions for card validation logic

// Would a player still have the turn after playing this sequence? Must match
// simulateTurnControl in the backend's game.js.
const simulateTurnControlFrontend = (cardStack, activePlayers = 2) => {
  if (cardStack.length === 0) return true;

  const lastRank = cardStack[cardStack.length - 1].rank;
  if (lastRank !== 'Jack' && lastRank !== 'Queen') return false;

  // With two players a Jack or Queen always comes back to you
  if (activePlayers === 2) return true;

  // Otherwise an odd number of Queens hands the turn over
  return cardStack.filter(card => card.rank === 'Queen').length % 2 === 0;
};

// Frontend card stack validation (matching backend logic)
const validateCardStackFrontend = (cards, activePlayers = 2) => {
  if (cards.length <= 1) {
    return { isValid: true };
  }

  // Check each card-to-card transition in the stack
  for (let i = 1; i < cards.length; i++) {
    const prevCard = cards[i - 1];
    const currentCard = cards[i];

    // Cards must match by suit or rank
    const matchesSuit = prevCard.suit === currentCard.suit;
    const matchesRank = prevCard.rank === currentCard.rank;

    // Special case: Aces and 2s can stack with each other if same suit
    const isAce2Cross = (
      (prevCard.rank === 'Ace' && currentCard.rank === '2') ||
      (prevCard.rank === '2' && currentCard.rank === 'Ace')
    ) && prevCard.suit === currentCard.suit;

    // Special case for 8s - if turn control is maintained, 8s can be played regardless of suit
    const is8WithTurnControl = currentCard.rank === '8' &&
      simulateTurnControlFrontend(cards.slice(0, i), activePlayers);

    // Basic matching requirement (now includes 8s with turn control)
    if (!matchesSuit && !matchesRank && !isAce2Cross && !is8WithTurnControl) {
      return {
        isValid: false,
        error: `Cannot stack ${currentCard.rank} of ${currentCard.suit} after ${prevCard.rank} of ${prevCard.suit}. Cards must match suit or rank${currentCard.rank === '8' ? ', or 8s can be played if you maintain turn control' : ''}.`
      };
    }

    // If cards match by rank, always allow (this is standard stacking)
    if (matchesRank || isAce2Cross) {
      continue;
    }

    // If it's an 8 with turn control, allow it
    if (is8WithTurnControl) {
      continue;
    }

    // If cards only match by suit (different ranks),
    // we need to validate the entire turn control chain up to this point
    if (matchesSuit && !matchesRank) {
      // For same-suit different-rank transitions, we need to validate that
      // the player would maintain turn control after playing all cards UP TO AND INCLUDING the previous card
      const stackUpToPrevious = cards.slice(0, i);
      const wouldHaveTurnControl = simulateTurnControlFrontend(stackUpToPrevious, activePlayers);

      if (!wouldHaveTurnControl) {
        return {
          isValid: false,
          error: `Cannot stack ${currentCard.rank} of ${currentCard.suit} after ${prevCard.rank} of ${prevCard.suit}. You don't maintain turn control after playing the previous cards in the sequence.`
        };
      }
    }
  }

  return { isValid: true };
};

// Enhanced card stacking check for frontend
const canStackCardsFrontend = (existingCards, newCard, activePlayers = 2) => {
  const testStack = [...existingCards, newCard];
  const validation = validateCardStackFrontend(testStack, activePlayers);

  return validation.isValid;
};

export { simulateTurnControlFrontend, validateCardStackFrontend, canStackCardsFrontend };
