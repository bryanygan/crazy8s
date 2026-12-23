const { createDeck, shuffleDeck } = require('../utils/deck');
const logger = require('../utils/logger');
const crypto = require('crypto');

const NEXT_ROUND_DELAY_MS = 10000;
const MAX_DRAW_STACK = 200;
const MAX_TOTAL_CARDS = 52 * 12; // prevents unbounded memory growth within a single round

class Game {
    constructor(playerIds, playerNames, creatorId = null) {
        this.id = this.generateGameId();
        this.players = this.initializePlayers(playerIds, playerNames);
        this.deck = [];
        this.drawPile = [];
        this.discardPile = [];
        this.currentPlayerIndex = 0;
        this.firstPlayerId = null; // who started this round
        this.gameState = 'waiting'; // 'waiting', 'playing', 'finished'
        this.direction = 1; // 1 for clockwise, -1 for counterclockwise
        this.declaredSuit = null; // For wild cards (8s)
        this.drawStack = 0; // Accumulated draw cards from Aces/2s
        this.roundNumber = 1;
        this.activePlayers = [...this.players]; // Players still in the tournament
        this.safeePlayers = []; // Players who finished current round
        this.eliminatedPlayers = []; // Players eliminated from tournament
        this.tournamentActive = true;
        this.tournamentRounds = [];
        this.currentRound = 1;
        this.roundInProgress = false;
        this.gameCreator = creatorId || playerIds[0]; // Use provided creatorId or default to first player
        this.playersWhoHaveDrawn = new Set();
        this.safePlayersThisRound = []; // Initialize to prevent undefined errors
        this.eliminatedThisRound = []; // Initialize to prevent undefined errors
        this.pendingTurnPass = null; // Initialize pending turn pass state
        this.playAgainVotes = new Set(); // Initialize play again votes
        this.onEvent = null; // (name, data) => void, set by whoever is hosting the game
    }

    emitEvent(name, data = {}) {
        if (typeof this.onEvent === 'function') this.onEvent(name, data);
    }

    generateGameId() {
        // Short enough to read out. No vowels, so no words, and nothing that looks like something else
        const alphabet = 'BCDFGHJKMNPQRTVWXYZ2346789';
        return Array.from({ length: 5 }, () => alphabet[crypto.randomInt(alphabet.length)]).join('');
    }

    initializePlayers(playerIds, playerNames) {
        return playerIds.map((id, index) => ({
            id: id,
            name: playerNames[index] || `Player ${index + 1}`,
            hand: [],
            isSafe: false,
            isEliminated: false,
            isConnected: true
        }));
    }

    // The start passes round the table, skipping anyone no longer playing
    passTheStart(table, playing) {
        const last = table.findIndex(p => p.id === this.firstPlayerId);
        const next = table.map((_, i) => table[(last + 1 + i) % table.length]).find(p => playing.includes(p));
        this.currentPlayerIndex = playing.indexOf(next);
        this.firstPlayerId = next.id;
    }

    startGame(first = 0) {
        if (this.gameState !== 'waiting') {
            return { success: false, error: 'Game has already started' };
        }

        if (this.players.length < 2 || this.players.length > 4) {
            return { 
                success: false, 
                error: 'Game requires 2-4 players' 
            };
        }

        // Create and shuffle deck
        this.deck = createDeck();
        this.deck = shuffleDeck(this.deck);
        this.drawPile = [...this.deck];

        // Deal 8 cards to each player
        this.dealCards();

        // Turn over first card for discard pile
        if (this.drawPile.length > 0) {
            const firstCard = this.drawPile.pop();
            this.discardPile.push(firstCard);
        } else {
            return { 
                success: false, 
                error: 'Not enough cards to start game' 
            };
        }

        // Set game state to playing and start
        this.gameState = 'playing';
        this.roundInProgress = true;
        this.tournamentStartTime = Date.now();
        this.currentPlayerIndex = first;
        this.firstPlayerId = this.players[first].id;
        
        // Make sure activePlayers is properly set
        this.activePlayers = this.players.filter(p => !p.isEliminated);

        logger.debug(`Game ${this.id} started. Active players: ${this.activePlayers.length}`);
        logger.debug('Active players:', this.activePlayers.map(p => p.name));

        return {
            success: true,
            gameState: this.getGameState()
        };
    }

    dealCards() {
        const cardsPerPlayer = 8;
        
        // Clear all player hands
        this.players.forEach(player => {
            player.hand = [];
        });

        // Deal cards round-robin style
        for (let cardCount = 0; cardCount < cardsPerPlayer; cardCount++) {
            for (let playerIndex = 0; playerIndex < this.players.length; playerIndex++) {
                if (this.drawPile.length > 0) {
                    const card = this.drawPile.pop();
                    this.players[playerIndex].hand.push(card);
                } else {
                    throw new Error('Not enough cards in deck to deal to all players');
                }
            }
        }
    }






    getGameState() {
        const currentPlayer = this.getCurrentPlayer();
        const topCard = this.getTopDiscardCard();

        logger.debug(`Getting game state. Current player: ${currentPlayer ? currentPlayer.name : 'null'} (index: ${this.currentPlayerIndex})`);

        return {
            gameId: this.id,
            gameState: this.gameState,
            gameCreator: this.gameCreator,
            currentPlayer: currentPlayer ? currentPlayer.name : null,
            currentPlayerId: currentPlayer ? currentPlayer.id : null,
            topCard: topCard ? this.cardToString(topCard) : null,
            declaredSuit: this.declaredSuit,
            direction: this.direction,
            drawStack: this.drawStack,
            roundNumber: this.roundNumber,
            pendingTurnPass: this.pendingTurnPass,
            playersWhoHaveDrawn: Array.from(this.playersWhoHaveDrawn),
            players: this.players.map(player => ({
                id: player.id,
                name: player.name,
                handSize: player.hand.length,
                isSafe: player.isSafe,
                isEliminated: player.isEliminated,
                isConnected: player.isConnected,
                isBot: Boolean(player.isBot),
                isCurrentPlayer: player.id === (currentPlayer ? currentPlayer.id : null)
            })),
            drawPileSize: this.drawPile.length,
            discardPileSize: this.discardPile.length,
            tournament: {
                active: this.tournamentActive,
                currentRound: this.currentRound,
                roundInProgress: this.roundInProgress,
                activePlayers: this.activePlayers?.length || 0,
                safeThisRound: this.safePlayersThisRound?.length || 0,
                eliminatedThisRound: this.eliminatedThisRound?.length || 0,
                winner: this.tournamentWinner ? { id: this.tournamentWinner.id, name: this.tournamentWinner.name } : null,
                roundHistory: this.tournamentRounds || []
            },
            playAgainVoting: this.gameState === 'finished' ? this.getPlayAgainVotingStatus() : null
        };
    }

    getCurrentPlayer() {
        if (this.gameState !== 'playing') {
            logger.debug('Game not in playing state:', this.gameState);
            return null;
        }
        
        if (this.activePlayers.length === 0) {
            logger.debug('No active players');
            return null;
        }

        // Get non-safe, non-eliminated players
        const playablePlayers = this.activePlayers.filter(p => !p.isSafe && !p.isEliminated);
        
        if (playablePlayers.length === 0) {
            logger.debug('No playable players (all safe or eliminated)');
            return null;
        }

        // Ensure currentPlayerIndex is within bounds and points to a playable player
        let attempts = 0;
        while (attempts < this.activePlayers.length) {
            if (this.currentPlayerIndex >= this.activePlayers.length) {
                this.currentPlayerIndex = 0;
            }
            
            const currentPlayer = this.activePlayers[this.currentPlayerIndex];
            if (currentPlayer && !currentPlayer.isSafe && !currentPlayer.isEliminated) {
                logger.debug(`Current player: ${currentPlayer.name} at index ${this.currentPlayerIndex}`);
                return currentPlayer;
            }
            
            // Move to next player
            this.currentPlayerIndex = (this.currentPlayerIndex + 1) % this.activePlayers.length;
            attempts++;
        }

        logger.debug('Could not find a valid current player');
        return null;
    }

    getTopDiscardCard() {
        return this.discardPile.length > 0 ? this.discardPile[this.discardPile.length - 1] : null;
    }

    getPlayerById(playerId) {
        return this.players.find(player => player.id === playerId);
    }

    getPlayerHand(playerId) {
        const player = this.getPlayerById(playerId);
        return player ? player.hand : [];
    }

    // Updated playCard method to handle both single cards and arrays
    playCard(playerId, cards, declaredSuit = null) {
        if (this.debugMode) {
            logger.debug('[DEBUG] playCard called:', {
                playerId,
                cards,
                declaredSuit,
                topCard: this.getTopDiscardCard()
                    ? this.cardToString(this.getTopDiscardCard())
                    : 'none',
                drawStack: this.drawStack
            });
        } else {
            logger.debug(`playCard called by ${playerId} with cards:`, cards);
        }
        
        // Validate player exists first
        const player = this.getPlayerById(playerId);
        if (!player) {
            return { 
                success: false, 
                error: 'Player not found' 
            };
        }

        // Validate game state
        if (this.gameState !== 'playing') {
            return { 
                success: false, 
                error: 'Game is not currently active' 
            };
        }

        // Validate player is not safe (safe players cannot play)
        if (player.isSafe) {
            return {
                success: false,
                error: 'You are safe and cannot play more cards this round'
            };
        }

        // Validate it's the player's turn
        const currentPlayer = this.getCurrentPlayer();
        logger.debug(`Current player: ${currentPlayer ? currentPlayer.name : 'null'}, Playing player: ${player.name}`);
        
        if (!currentPlayer || currentPlayer.id !== playerId) {
            return {
                success: false,
                error: 'Not your turn'
            };
        }

        // Swap the client's description of each card for the real one in the
        // player's hand. Client data is never trusted for rank or suit, and
        // each held card can only be used once.
        const remainingHand = [...player.hand];
        const cardsToPlay = [];
        for (const requested of Array.isArray(cards) ? cards : [cards]) {
            const cardIndex = requested ? this.findCardInHand(remainingHand, requested) : -1;
            if (cardIndex === -1) {
                return {
                    success: false,
                    error: 'You do not have this card'
                };
            }
            cardsToPlay.push(...remainingHand.splice(cardIndex, 1));
        }

        if (cardsToPlay.length === 0) {
            return { success: false, error: 'No cards specified' };
        }

        if (cardsToPlay.length > 1) {
            const stackValidation = this.validateCardStack(cardsToPlay);
            if (!stackValidation.isValid) {
                return {
                    success: false,
                    error: stackValidation.error
                };
            }
        }

        const hasWild = cardsToPlay.some(card => card.rank === '8');
        if (hasWild && !['Hearts', 'Diamonds', 'Clubs', 'Spades'].includes(declaredSuit)) {
            return { success: false, error: 'Choose a suit for your 8' };
        }

        // The whole stack is legal if its bottom card is
        if (!this.isValidPlay(cardsToPlay[0], declaredSuit)) {
            return { 
                success: false, 
                error: 'Invalid card play' 
            };
        }

        // The play is legal: apply it
        if (this.pendingTurnPass === playerId) {
            this.pendingTurnPass = null;
        }
        this.playersWhoHaveDrawn.delete(playerId);
        player.hand = remainingHand;
        this.discardPile.push(...cardsToPlay);

        // Handle multiple special card effects with proper turn management
        const effects = this.applyCardEffects(cardsToPlay, declaredSuit);
        this.emitEvent('played', { player, cards: cardsToPlay, suit: this.declaredSuit, owed: this.drawStack, ...effects });

        // Check win condition - tournament safety logic
        if (player.hand.length === 0) {
            this.markPlayerSafe(player);

            // They may have kept the turn (e.g. with a Jack) while going out
            if (this.roundInProgress && this.activePlayers[this.currentPlayerIndex]?.isSafe) {
                this.nextPlayer();
            }
        }

        if (this.debugMode) {
            logger.debug('[DEBUG] playCard result:', {
                newTopCard: this.cardToString(this.getTopDiscardCard()),
                drawStack: this.drawStack,
                nextPlayer: this.getCurrentPlayer()?.name
            });
        } else {
            logger.debug(`Card play successful. New current player: ${this.getCurrentPlayer()?.name}`);
        }

        return {
            success: true,
            message: this.generatePlayMessage(cardsToPlay, declaredSuit),
            gameState: this.getGameState(),
            cardsPlayed: cardsToPlay.map(card => this.cardToString(card))
        };
    }

    generatePlayMessage(cards, declaredSuit) {
        if (cards.length === 1) {
            const card = cards[0];
            let message = `Played ${card.rank} of ${card.suit}`;
            
            if (card.rank === '8' && declaredSuit) {
                message += ` and declared ${declaredSuit}`;
            }
            
            return message;
        } else {
            // Multiple cards - check if they're all the same rank
            const allSameRank = cards.every(card => card.rank === cards[0].rank);
            
            if (allSameRank) {
                // All same rank - use the old format
                const rank = cards[0].rank;
                const suits = cards.map(card => card.suit).join(', ');
                return `Played ${cards.length} ${rank}s: ${suits}`;
            } else {
                // Mixed ranks - show individual cards with symbols
                const cardStrings = cards.map(card => {
                    const suitSymbol = {
                        'Hearts': '♥',
                        'Diamonds': '♦', 
                        'Clubs': '♣',
                        'Spades': '♠'
                    }[card.suit] || card.suit;
                    
                    // Use short rank notation
                    const shortRank = {
                        'Jack': 'J',
                        'Queen': 'Q', 
                        'King': 'K',
                        'Ace': 'A'
                    }[card.rank] || card.rank;
                    
                    return `${shortRank}${suitSymbol}`;
                });
                
                let message = `Played ${cardStrings.join(', ')}`;
                
                // Check if any card is an 8 (wild) and add suit declaration
                const hasWild = cards.some(card => card.rank === '8');
                if (hasWild && declaredSuit) {
                    message += ` and declared ${declaredSuit}`;
                }
                
                return message;
            }
        }
    }

    isValidPlay(card, declaredSuit = null) {
        const topCard = this.getTopDiscardCard();
        if (!topCard) return true; // First card can be anything

        // If there's a draw stack and player isn't countering, they must draw
        if (this.drawStack > 0 && !this.canCounterDraw(card)) {
            return false;
        }

        // 8s (wild cards) can be played on anything
        if (card.rank === '8') {
            // Must declare a suit when playing an 8
            if (!declaredSuit || !['Hearts', 'Diamonds', 'Clubs', 'Spades'].includes(declaredSuit)) {
                return false;
            }
            return true;
        }

        // Check if suit was declared by previous wild card
        const suitToMatch = this.declaredSuit || topCard.suit;

        // Card must match suit or rank
        return card.suit === suitToMatch || card.rank === topCard.rank;
    }

    canCounterDraw(card) {
        const topCard = this.getTopDiscardCard();
        if (!topCard || this.drawStack === 0) return false;

        // Aces can counter Aces or 2s of same suit
        if (card.rank === 'Ace') {
            return topCard.rank === 'Ace' || (topCard.rank === '2' && card.suit === topCard.suit);
        }

        // 2s can counter 2s or Aces of same suit  
        if (card.rank === '2') {
            return topCard.rank === '2' || (topCard.rank === 'Ace' && card.suit === topCard.suit);
        }

        return false;
    }

    // Enhanced card stack validation with turn simulation
    validateCardStack(cards) {
        if (cards.length <= 1) {
            return { isValid: true };
        }

        if (this.debugMode) {
            logger.debug('[DEBUG] Validating card stack:', cards.map(c => `${c.rank} of ${c.suit}`));
        } else {
            logger.debug('Validating card stack:', cards.map(c => `${c.rank} of ${c.suit}`));
        }

        // Check each card-to-card transition in the stack
        for (let i = 1; i < cards.length; i++) {
            const prevCard = cards[i - 1];
            const currentCard = cards[i];
            
            if (this.debugMode) {
            logger.debug(`[DEBUG] Checking transition ${i}: ${prevCard.rank} of ${prevCard.suit} -> ${currentCard.rank} of ${currentCard.suit}`);
            } else {
            logger.debug(`  Checking transition: ${prevCard.rank} of ${prevCard.suit} -> ${currentCard.rank} of ${currentCard.suit}`);
            }
            
            // Cards must match by suit or rank
            const matchesSuit = prevCard.suit === currentCard.suit;
            const matchesRank = prevCard.rank === currentCard.rank;
            
            // Special case: Aces and 2s can stack with each other if same suit
            const isAce2Cross = (
            (prevCard.rank === 'Ace' && currentCard.rank === '2') ||
            (prevCard.rank === '2' && currentCard.rank === 'Ace')
            ) && prevCard.suit === currentCard.suit;
            
            // NEW: Special case for 8s - if turn control is maintained, 8s can be played regardless of suit
            const is8WithTurnControl = currentCard.rank === '8' && 
            this.simulateTurnControl(cards.slice(0, i));
            
            if (this.debugMode) {
            logger.debug(`[DEBUG]   Matches suit: ${matchesSuit}, Matches rank: ${matchesRank}, Ace/2 cross: ${isAce2Cross}, 8 with turn control: ${is8WithTurnControl}`);
            } else {
            logger.debug(`    Matches suit: ${matchesSuit}, Matches rank: ${matchesRank}, Ace/2 cross: ${isAce2Cross}, 8 with turn control: ${is8WithTurnControl}`);
            }
            
            // Basic matching requirement (now includes 8s with turn control)
            if (!matchesSuit && !matchesRank && !isAce2Cross && !is8WithTurnControl) {
            if (this.debugMode) {
                logger.debug('[DEBUG] Invalid transition - no suit/rank match and no 8 flexibility!');
            } else {
                logger.debug('    Invalid transition - no suit/rank match and no 8 flexibility!');
            }
            return {
                isValid: false,
                error: `Cannot stack ${currentCard.rank} of ${currentCard.suit} after ${prevCard.rank} of ${prevCard.suit}. Cards must match suit or rank${currentCard.rank === '8' ? ', or 8s can be played if you maintain turn control' : ''}.`
            };
            }
            
            // If cards match by rank, always allow (this is standard stacking)
            if (matchesRank || isAce2Cross) {
            if (this.debugMode) {
                logger.debug('[DEBUG] Valid transition - same rank or Ace/2 cross-stack');
            } else {
                logger.debug('    Valid transition - same rank or Ace/2 cross-stack');
            }
            continue;
            }
            
            // If it's an 8 with turn control, allow it
            if (is8WithTurnControl) {
            if (this.debugMode) {
                logger.debug('[DEBUG] Valid transition - 8 played with maintained turn control');
            } else {
                logger.debug('    Valid transition - 8 played with maintained turn control');
            }
            continue;
            }
            
            // If cards only match by suit (different ranks), 
            // we need to validate the entire turn control chain up to this point
            if (matchesSuit && !matchesRank) {
            if (this.debugMode) {
                logger.debug('[DEBUG] Same suit, different rank - checking turn control logic');
            } else {
                logger.debug('    Same suit, different rank - checking turn control logic');
            }
            
            // For same-suit different-rank transitions, we need to validate that 
            // the player would maintain turn control after playing all cards UP TO AND INCLUDING the previous card
            const stackUpToPrevious = cards.slice(0, i);
            const wouldHaveTurnControl = this.simulateTurnControl(stackUpToPrevious);
            
            if (this.debugMode) {
                logger.debug(`[DEBUG] Turn control after ${stackUpToPrevious.map(c => `${c.rank}${c.suit[0]}`).join(', ')}: ${wouldHaveTurnControl}`);
            } else {
                logger.debug(`    Turn control after previous cards: ${wouldHaveTurnControl}`);
            }
            
            if (!wouldHaveTurnControl) {
                if (this.debugMode) {
                logger.debug('[DEBUG] Invalid transition - no turn control after previous cards!');
                } else {
                logger.debug('    Invalid transition - no turn control after previous cards!');
                }
                return {
                isValid: false,
                error: `Cannot stack ${currentCard.rank} of ${currentCard.suit} after ${prevCard.rank} of ${prevCard.suit}. You don't maintain turn control after playing the previous cards in the sequence.`
                };
            }
            
            if (this.debugMode) {
                logger.debug('[DEBUG] Valid transition - turn control maintained');
            } else {
                logger.debug('    Valid transition - turn control maintained');
            }
            }
        }
        
        if (this.debugMode) {
            logger.debug('[DEBUG] Stack validation passed');
        } else {
            logger.debug('Stack validation passed');
        }
        return { isValid: true };
        }

    // Players who can still take a turn this round
    playersInRound() {
        return this.activePlayers.filter(p => !p.isSafe && !p.isEliminated);
    }

    // Would the turn come back to the player after this sequence? Only then may
    // they go on with a different rank.
    simulateTurnControl(cardStack) {
        return cardStack.length === 0 || this.turnStepsFor(cardStack) === 0;
    }

    // How many players the turn moves on by after these cards (0 = play again).
    // Keep in step with turnSteps in the frontend's rules.js.
    turnStepsFor(cards) {
        const lastRank = cards[cards.length - 1].rank;
        const playerCount = this.playersInRound().length;

        if (playerCount === 2) return lastRank === 'Jack' || lastRank === 'Queen' ? 0 : 1;

        // Only the run at the end counts: anything before it was used up
        // getting the turn back.
        const run = cards.length - 1 - cards.findLastIndex(card => card.rank !== lastRank);
        if (lastRank === 'Queen') return run % 2; // pairs cancel out
        if (lastRank === 'Jack') return (run + 1) % playerCount; // each skips one more player
        return 1;
    }

    // Apply direction, draw penalty, declared suit and turn movement for a play.
    // Returns what happened, so players can be told.
    applyCardEffects(cards, declaredSuit = null) {
        const count = (rank) => cards.filter(card => card.rank === rank).length;

        // Work this out before anything changes
        const steps = this.turnStepsFor(cards);

        if (count('Queen') % 2 === 1) this.direction *= -1;
        this.drawStack = Math.min(this.drawStack + count('Ace') * 4 + count('2') * 2, MAX_DRAW_STACK);
        this.declaredSuit = count('8') > 0 ? declaredSuit : null;

        const player = this.getCurrentPlayer();
        const passed = [];
        for (let i = 0; i < steps; i++) {
            this.nextPlayer();
            passed.push(this.getCurrentPlayer());
        }

        const inRound = this.playersInRound();
        // Two Queens bring the turn back without skipping anybody
        const cancelledOut = inRound.length > 2 && cards.at(-1).rank === 'Queen';
        return {
            skipped: steps === 0 && !cancelledOut ? inRound.filter(p => p !== player) : passed.slice(0, -1),
            reversed: count('Queen') % 2 === 1 && inRound.length > 2
        };
    }

    // Enhanced drawCards method that doesn't automatically advance turn
    drawCards(playerId, count = 1) {
        const player = this.getPlayerById(playerId);
        if (!player) {
            return { 
                success: false, 
                error: 'Player not found' 
            };
        }

        // Validate it's the player's turn
        const currentPlayer = this.getCurrentPlayer();
        if (!currentPlayer || currentPlayer.id !== playerId) {
            return { 
                success: false, 
                error: 'Not your turn' 
            };
        }

        // Check if player has already drawn this turn, whether by choice or as a penalty
        if (this.pendingTurnPass === playerId || (this.playersWhoHaveDrawn.has(playerId) && this.drawStack === 0)) {
            return {
                success: false,
                error: 'You have already drawn a card this turn'
            };
        }

        let isFromSpecialCard = false;
        let actualDrawCount = count;
        
        // Handle draw stack
        if (this.drawStack > 0) {
            actualDrawCount = this.drawStack;
            this.drawStack = 0;
            isFromSpecialCard = true;
        }

        logger.debug(`${player.name} needs to draw ${actualDrawCount} cards`);
        logger.debug(`  Current draw pile: ${this.drawPile.length} cards`);
        logger.debug(`  Current discard pile: ${this.discardPile.length} cards`);

        // Calculate total available cards before drawing
        const availableCards = this.drawPile.length + Math.max(0, this.discardPile.length - 1);
        logger.debug(`  Available cards for drawing: ${availableCards}`);

        // Determine if we need to add a new deck
        let needsNewDeck = false;
        let newDeckMessage = '';

        if (actualDrawCount > availableCards) {
            logger.debug(`  Need ${actualDrawCount} cards but only ${availableCards} available`);
            needsNewDeck = true;
        }

        // Attempt to get enough cards
        const drawnCards = [];
        let cardsStillNeeded = actualDrawCount;

        // Draw from existing draw pile first
        while (cardsStillNeeded > 0 && this.drawPile.length > 0) {
            const card = this.drawPile.pop();
            player.hand.push(card);
            drawnCards.push(card);
            cardsStillNeeded--;
        }

        logger.debug(`  Drew ${drawnCards.length} cards from draw pile, still need ${cardsStillNeeded}`);

        // If we still need cards, try to reshuffle discard pile
        if (cardsStillNeeded > 0) {
            const reshuffleSuccess = this.reshuffleDiscardPile();
            
            if (reshuffleSuccess) {
                // Draw from newly reshuffled cards
                while (cardsStillNeeded > 0 && this.drawPile.length > 0) {
                    const card = this.drawPile.pop();
                    player.hand.push(card);
                    drawnCards.push(card);
                    cardsStillNeeded--;
                }
                logger.debug(`  Drew ${actualDrawCount - cardsStillNeeded} more cards after reshuffle, still need ${cardsStillNeeded}`);
            }
        }

        // If we STILL need cards, add new decks until we have enough
        const maxDecksToAdd = 10; // Safety limit to prevent infinite loops
        let decksAdded = 0;
        
        while (cardsStillNeeded > 0 && decksAdded < maxDecksToAdd) {
            logger.debug(`  Adding new deck #${decksAdded + 1} - still need ${cardsStillNeeded} cards`);
            const newCardsAdded = this.addNewDeck();
            if (newCardsAdded === 0) break;
            decksAdded++;
            
            if (decksAdded === 1) {
                newDeckMessage = `A new deck has been shuffled in due to high card demand! (+${newCardsAdded} cards)`;
            } else {
                newDeckMessage = `${decksAdded} new decks have been shuffled in due to extreme card demand! (+${newCardsAdded * decksAdded} cards total)`;
            }
            
            // Draw as many cards as we can from the new deck
            const cardsToDrawFromNewDeck = Math.min(cardsStillNeeded, this.drawPile.length);
            for (let i = 0; i < cardsToDrawFromNewDeck; i++) {
                const card = this.drawPile.pop();
                player.hand.push(card);
                drawnCards.push(card);
                cardsStillNeeded--;
            }
            
            logger.debug(`  Drew ${cardsToDrawFromNewDeck} cards from new deck #${decksAdded}, still need ${cardsStillNeeded}`);
        }

        // Final verification with better handling
        if (cardsStillNeeded > 0) {
            logger.error('WARNING: Extreme draw request - reducing to maximum available cards');
            logger.debug(`  Player ${player.name} will draw ${drawnCards.length} cards instead of ${actualDrawCount}`);
            
            // Instead of failing, we'll give them all available cards and clear the draw stack
            // This prevents the game from getting stuck
            this.drawStack = 0;
            
            // Log this extreme event
            logger.warn(`EXTREME DRAW EVENT: Player ${player.name} attempted to draw ${actualDrawCount} cards but only ${drawnCards.length} were available (${decksAdded} decks added)`);
        }

        logger.debug(`  Successfully drew ${drawnCards.length} cards total`);
        this.emitEvent('drew', { player, count: drawnCards.length, penalty: isFromSpecialCard });

        // Mark player as having drawn this turn (unless it's from special card effect)
        if (!isFromSpecialCard) {
            this.playersWhoHaveDrawn.add(playerId);
        }

        // After drawing, check if the player has any playable cards in their entire hand
        const hasPlayableCards = this.playerHasPlayableCard(playerId);

        // If it was a regular draw (not a penalty) and they have no playable cards, auto-pass the turn.
        if (!isFromSpecialCard && !hasPlayableCards) {
            logger.debug(`Player ${player.name} drew and has no playable cards. Auto-passing turn.`);
            this.nextPlayer();
            this.pendingTurnPass = null; // Ensure no pending pass is set
            this.playersWhoHaveDrawn.delete(playerId); // Clear for next turn
        } else {
            // Otherwise, the player's turn continues, and they must either play or manually pass.
            this.pendingTurnPass = playerId;
            logger.debug(`Player ${player.name} drew cards. Turn is pending pass.`);
        }

        const result = {
            success: true,
            drawnCards: drawnCards.map(card => this.cardToString(card)),
            // This information is less critical now that the backend handles the auto-pass
            playableDrawnCards: [], 
            canPlayDrawnCard: hasPlayableCards,
            fromSpecialCard: isFromSpecialCard,
            gameState: this.getGameState(),
            newDeckAdded: needsNewDeck,
            newDeckMessage: newDeckMessage
        };

        logger.debug(`Draw complete:`, {
            cardsDrawn: drawnCards.length,
            playerHandSize: player.hand.length,
            playableCards: hasPlayableCards,
            newDeckAdded: needsNewDeck,
            keptTurn: this.pendingTurnPass === playerId // Turn is kept if pending pass is set
        });

        return result;
    }

    // New method to pass turn after drawing
    passTurnAfterDraw(playerId) {
        const player = this.getPlayerById(playerId);
        if (!player) {
            return { 
                success: false, 
                error: 'Player not found' 
            };
        }

        // Validate it's the player's turn and they have pending turn pass
        const currentPlayer = this.getCurrentPlayer();
        if (!currentPlayer || currentPlayer.id !== playerId) {
            return { 
                success: false, 
                error: 'Not your turn' 
            };
        }

        if (this.pendingTurnPass !== playerId) {
            return {
                success: false,
                error: 'No pending turn pass available'
            };
        }

        // Clear pending turn pass and advance to next player
        this.pendingTurnPass = null;
        this.playersWhoHaveDrawn.delete(playerId); // Clear draw tracking
        this.nextPlayer();

        return {
            success: true,
            message: 'Turn passed',
            gameState: this.getGameState()
        };
    }

    reshuffleDiscardPile() {
        logger.debug('Attempting to reshuffle discard pile...');
        logger.debug(`  Draw pile: ${this.drawPile.length} cards`);
        logger.debug(`  Discard pile: ${this.discardPile.length} cards`);
        
        if (this.discardPile.length <= 1) {
            logger.debug('  Cannot reshuffle - discard pile only has top card');
            return false; // Cannot reshuffle if only top card remains
        }

        // Keep top card, shuffle the rest back into draw pile
        const topCard = this.discardPile.pop();
        const cardsToShuffle = [...this.discardPile];
        
        // Shuffle the cards
        const { shuffleDeck } = require('../utils/deck');
        const shuffledCards = shuffleDeck(cardsToShuffle);
        
        // Add shuffled cards to draw pile
        this.drawPile.push(...shuffledCards);
        
        // Reset discard pile with just the top card
        this.discardPile = [topCard];
        
        logger.debug(`  Reshuffled ${shuffledCards.length} cards back into draw pile`);
        logger.debug(`  New draw pile size: ${this.drawPile.length}`);
        
        return true;
    }

    addNewDeck() {
        const totalCards = this.drawPile.length + this.discardPile.length + this.players.reduce((sum, p) => sum + p.hand.length, 0);
        if (totalCards >= MAX_TOTAL_CARDS) {
            logger.warn(`Card limit (${MAX_TOTAL_CARDS}) reached in game ${this.id}; not adding another deck`);
            return 0;
        }
        logger.debug('🆕 Adding new deck due to high card demand...');
        
        const { createDeck, shuffleDeck } = require('../utils/deck');
        const newDeck = createDeck();
        const shuffledNewDeck = shuffleDeck(newDeck);
        
        // Add the new deck to the draw pile
        this.drawPile.push(...shuffledNewDeck);
        
        logger.debug(`  Added fresh 52-card deck to draw pile`);
        logger.debug(`  New draw pile size: ${this.drawPile.length}`);
        
        return shuffledNewDeck.length;
    }


    nextPlayer() {
        if (this.activePlayers.length === 0) return;

        const oldIndex = this.currentPlayerIndex;
        
        // Skip safe and eliminated players
        let attempts = 0;
        do {
            this.currentPlayerIndex = (this.currentPlayerIndex + this.direction + this.activePlayers.length) % this.activePlayers.length;
            attempts++;
            
            const currentPlayer = this.activePlayers[this.currentPlayerIndex];
            if (this.debugMode) {
                logger.debug(`[DEBUG] nextPlayer attempt ${attempts}: index ${this.currentPlayerIndex}, player: ${currentPlayer?.name}, safe: ${currentPlayer?.isSafe}, eliminated: ${currentPlayer?.isEliminated}`);
            }
            
        } while (attempts < this.activePlayers.length && 
                 this.activePlayers[this.currentPlayerIndex] && 
                 (this.activePlayers[this.currentPlayerIndex].isSafe || this.activePlayers[this.currentPlayerIndex].isEliminated));

        this.playersWhoHaveDrawn.clear();
        if (this.debugMode) {
            logger.debug('[DEBUG] nextPlayer:', {
                from: oldIndex,
                to: this.currentPlayerIndex,
                player: this.activePlayers[this.currentPlayerIndex]?.name,
                direction: this.direction
            });
        } else {
            logger.debug(`Next player: ${oldIndex} -> ${this.currentPlayerIndex} (${this.activePlayers[this.currentPlayerIndex]?.name})`);
        }
    }

    markPlayerSafe(player) {
        if (player.isSafe) return; // Already safe
        
        player.isSafe = true;
        this.safeePlayers.push(player);
        this.safePlayersThisRound.push(player);
        
        logger.debug(`${player.name} is now safe and advances to next round!`);
        this.emitEvent('playerSafe', { player });
        this.checkRoundEnd();
    }

    checkRoundEnd() {
        const playersStillPlaying = this.activePlayers.filter(p => !p.isSafe && !p.isEliminated);
        
        if (playersStillPlaying.length <= 1) {
            this.endCurrentRound();
        }
    }

    endCurrentRound() {
        logger.debug(`Round ${this.currentRound} ending...`);
        
        // Eliminate remaining players
        const playersStillPlaying = this.activePlayers.filter(p => !p.isSafe && !p.isEliminated);
        if (playersStillPlaying.length === 1) {
            const lastPlayer = playersStillPlaying[0];
            lastPlayer.isEliminated = true;
            
            // Clear eliminated player's hand and optionally return cards to draw pile
            if (lastPlayer.hand.length > 0) {
                logger.debug(`Clearing ${lastPlayer.name}'s hand (${lastPlayer.hand.length} cards)`);
                
                // Add cards back to draw pile and shuffle
                this.drawPile.push(...lastPlayer.hand);
                this.drawPile = shuffleDeck(this.drawPile);
                
                // Clear the player's hand
                lastPlayer.hand = [];
                
                logger.debug(`Added eliminated player's cards to draw pile. Draw pile now has ${this.drawPile.length} cards`);
            }
            
            this.eliminatedPlayers.push(lastPlayer);
            this.eliminatedThisRound.push(lastPlayer);
            logger.debug(`${lastPlayer.name} eliminated from tournament`);
        }
        
        // Record round data
        this.tournamentRounds.push({
            round: this.currentRound,
            startingPlayers: this.activePlayers.length,
            safeePlayers: this.safePlayersThisRound.length,
            eliminatedPlayers: this.eliminatedThisRound.length,
            completed: true
        });
        
        // Update active players
        this.activePlayers = this.activePlayers.filter(p => !p.isEliminated);
        
        const summary = {
            round: this.currentRound,
            safePlayers: this.safePlayersThisRound.map(p => p.name),
            eliminatedPlayers: this.eliminatedThisRound.map(p => p.name)
        };

        if (this.activePlayers.length <= 1) {
            this.endTournament();
            this.emitEvent('tournamentFinished', summary);
        } else {
            this.prepareNextRound();
            this.emitEvent('roundEnded', { ...summary, nextRoundStartsIn: NEXT_ROUND_DELAY_MS / 1000 });
        }
    }

    prepareNextRound() {
        logger.debug(`Preparing round ${this.currentRound + 1}...`);
        
        this.currentRound++;
        this.roundInProgress = false;
        
        // Gives time to start it by hand
        this.scheduleNextRound(NEXT_ROUND_DELAY_MS);
    }

    scheduleNextRound(delayMs) {
        clearTimeout(this.nextRoundTimer);
        this.nextRoundTimer = setTimeout(() => {
            this.startNextRound();
            this.emitEvent('roundStarted', { round: this.currentRound });
        }, delayMs);
        this.nextRoundTimer.unref();
    }

    // Plain JSON-safe snapshot (Sets as arrays, player refs as IDs)
    toData() {
        const { onEvent, nextRoundTimer, ...data } = this; // eslint-disable-line no-unused-vars
        const ids = (list) => (list || []).map(p => (typeof p === 'string' ? p : p.id));
        return {
            ...data,
            playersWhoHaveDrawn: [...(this.playersWhoHaveDrawn || [])],
            playAgainVotes: [...(this.playAgainVotes || [])],
            activePlayers: ids(this.activePlayers),
            safeePlayers: ids(this.safeePlayers),
            eliminatedPlayers: ids(this.eliminatedPlayers),
            safePlayersThisRound: ids(this.safePlayersThisRound),
            eliminatedThisRound: ids(this.eliminatedThisRound),
            tournamentWinner: this.tournamentWinner ? (typeof this.tournamentWinner === 'string' ? this.tournamentWinner : this.tournamentWinner.id) : null
        };
    }

    static fromData(data) {
        const game = Object.assign(new Game([], []), data);
        const byId = new Map(game.players.map(p => [p.id, p]));
        const resolve = (list) => (list || []).map(item => (typeof item === 'string' ? byId.get(item) : item)).filter(Boolean);
        game.playersWhoHaveDrawn = new Set(data.playersWhoHaveDrawn || []);
        game.playAgainVotes = new Set(data.playAgainVotes || []);
        game.activePlayers = resolve(data.activePlayers);
        game.safeePlayers = resolve(data.safeePlayers);
        game.eliminatedPlayers = resolve(data.eliminatedPlayers);
        game.safePlayersThisRound = resolve(data.safePlayersThisRound);
        game.eliminatedThisRound = resolve(data.eliminatedThisRound);
        game.tournamentWinner = typeof data.tournamentWinner === 'string' ? (byId.get(data.tournamentWinner) ?? null) : (data.tournamentWinner ?? null);
        return game;
    }

    // Manual start next round (can be called by safe players)
    manualStartNextRound(playerId) {
        logger.debug(`manualStartNextRound called with playerId: ${playerId}`);
        logger.debug(`Available players in game:`, this.players.map(p => ({ id: p.id, name: p.name, isSafe: p.isSafe })));
        logger.debug(`Round in progress: ${this.roundInProgress}`);
        logger.debug(`Safe players this round: ${this.safePlayersThisRound.map(p => p.name)}`);
        
        // Verify player is in the game
        const player = this.getPlayerById(playerId);
        if (!player) {
            logger.debug(`Player not found for ID: ${playerId}`);
            return { success: false, error: 'Player not found' };
        }

        logger.debug(`Found player: ${player.name}, isSafe: ${player.isSafe}`);
        
        // Check if player was safe in the previous round (allowing manual start even after auto-start)
        const wasPlayerSafeLastRound = this.safePlayersThisRound.some(p => p.id === playerId);
        
        // Verify player is safe OR was safe in the previous round
        if (!player.isSafe && !wasPlayerSafeLastRound) {
            logger.debug(`Player ${player.name} is not safe and was not safe in previous round, cannot start next round`);
            return { success: false, error: 'Only safe players can start the next round' };
        }

        // If round is already in progress, just return success (round already started)
        if (this.roundInProgress) {
            logger.debug(`Round ${this.currentRound} is already in progress, treating manual start as acknowledgment`);
            return { 
                success: true, 
                message: `Round ${this.currentRound} already started`,
                startedBy: player.name
            };
        }

        // Clear any existing timer
        if (this.nextRoundTimer) {
            clearTimeout(this.nextRoundTimer);
            this.nextRoundTimer = null;
        }

        logger.debug(`${player.name} manually started round ${this.currentRound}`);
        this.startNextRound();
        
        return { 
            success: true, 
            message: `Round ${this.currentRound} started by ${player.name}`,
            startedBy: player.name
        };
    }

    startNextRound() {
        clearTimeout(this.nextRoundTimer);
        this.nextRoundTimer = null;
        this.roundNumber = this.currentRound;

        logger.debug(`Starting round ${this.currentRound}...`);
        
        // Reset round-specific data
        this.safePlayersThisRound = [];
        this.eliminatedThisRound = [];
        this.roundInProgress = true;
        
        // Being safe only lasts for the round it was earned in
        this.activePlayers.forEach(player => {
            player.isSafe = false;
            player.hand = [];
        });
        this.safeePlayers = [];
        this.drawStack = 0;
        this.declaredSuit = null;
        this.direction = 1;
        this.passTheStart(this.players, this.activePlayers);
        this.pendingTurnPass = null;
        this.playersWhoHaveDrawn.clear();
        
        // Create new deck and deal cards
        this.deck = createDeck();
        this.deck = shuffleDeck(this.deck);
        this.drawPile = [...this.deck];
        this.discardPile = [];
        
        // Deal cards only to active players
        this.dealCardsToActivePlayers();
        
        // Start discard pile
        if (this.drawPile.length > 0) {
            const firstCard = this.drawPile.pop();
            this.discardPile.push(firstCard);
        }
        
        this.gameState = 'playing';
    }

    endTournament() {
        logger.debug(`Tournament complete!`);
        
        if (this.activePlayers.length === 1) {
            this.tournamentWinner = this.activePlayers[0];
            logger.debug(`Tournament winner: ${this.tournamentWinner.name}`);
        }
        
        this.tournamentActive = false;
        this.gameState = 'finished';
        this.roundInProgress = false;
        
        // Initialize play again voting for all players in the tournament
        logger.debug(`Initializing play again voting after tournament completion`);
        this.initializePlayAgainVoting();
        
        // Clear any existing votes to start fresh
        this.playAgainVotes.clear();
        
        logger.debug(`Tournament finished! All players can now vote to play again.`);
        logger.debug(`Connected players eligible to vote: ${this.players.filter(p => p.isConnected).map(p => p.name).join(', ')}`);
    }

    getTournamentStatus() {
        return {
            active: this.tournamentActive,
            currentRound: this.currentRound,
            roundInProgress: this.roundInProgress,
            activePlayers: this.activePlayers.length,
            safeThisRound: this.safePlayersThisRound.length,
            eliminatedThisRound: this.eliminatedThisRound.length,
            winner: this.tournamentWinner ? { id: this.tournamentWinner.id, name: this.tournamentWinner.name } : null,
            roundHistory: this.tournamentRounds
        };
    }

    calculateTournamentStats() {
        const totalTime = Date.now() - this.tournamentStartTime;
        const totalRounds = this.tournamentRounds.length;
        const totalPlayers = this.players.length;
        
        return {
            totalTime,
            totalRounds,
            totalPlayers,
            eliminationOrder: this.eliminatedPlayers.map((p, i) => ({
                position: totalPlayers - i,
                player: { id: p.id, name: p.name }
            })),
            winner: this.tournamentWinner ? { id: this.tournamentWinner.id, name: this.tournamentWinner.name } : null
        };
    }

    dealCardsToActivePlayers() {
        const cardsPerPlayer = 8;
        
        for (let cardCount = 0; cardCount < cardsPerPlayer; cardCount++) {
            for (let player of this.activePlayers) {
                if (this.drawPile.length > 0) {
                    const card = this.drawPile.pop();
                    player.hand.push(card);
                }
            }
        }
    }

    playerHasPlayableCard(playerId) {
        const player = this.getPlayerById(playerId);
        if (!player) return false;

        const topCard = this.getTopDiscardCard();
        if (!topCard) return player.hand.length > 0;

        const suitToMatch = this.declaredSuit || topCard.suit;

        for (const card of player.hand) {
            if (this.drawStack > 0) {
                if (this.canCounterDraw(card)) {
                    return true;
                }
                continue; // not even an 8 stops a draw
            }

            if (card.rank === '8' || card.suit === suitToMatch || card.rank === topCard.rank) {
                return true;
            }
        }

        return false;
    }

    findCardInHand(hand, targetCard) {
        // First try to find by unique ID if available
        if (targetCard.id) {
            const index = hand.findIndex(card => card.id === targetCard.id);
            if (index !== -1) return index;
        }
        
        // Fallback to suit/rank matching for backward compatibility
        return hand.findIndex(card => 
            card.suit === targetCard.suit && card.rank === targetCard.rank
        );
    }

    cardToString(card) {
        return `${card.rank} of ${card.suit}`;
    }

    getWinner() {
        if (this.gameState === 'finished' && this.activePlayers.length === 1) {
            return this.activePlayers[0];
        }
        return null;
    }

    resetForNewGame() {
        logger.debug(`Resetting game ${this.id} for new game`);
        
        // 1. Ensure the game state is 'finished' before proceeding
        if (this.gameState !== 'finished') {
            return { 
                success: false, 
                error: 'Cannot reset game - game is not finished' 
            };
        }

        // Clear play again votes when actually starting new game
        this.playAgainVotes = new Set();
        this.gameCreator = this.gameCreator || this.players[0]?.id;

        // 2. Filter out any disconnected players from this.players
        const connectedPlayers = this.players.filter(player => player.isConnected);
        
        if (connectedPlayers.length < 2) {
            return { 
                success: false, 
                error: 'Cannot start new game - need at least 2 connected players' 
            };
        }

        logger.debug(`Resetting with ${connectedPlayers.length} connected players:`, 
            connectedPlayers.map(p => p.name));

        this.passTheStart(this.players, connectedPlayers);

        // Update players list to only include connected players
        this.players = connectedPlayers;
        this.activePlayers = [...connectedPlayers];

        // 3. Reset game properties
        this.gameState = 'playing';
        this.drawPile = [];
        this.discardPile = [];
        this.declaredSuit = null;
        this.drawStack = 0;
        this.direction = 1;
        this.roundNumber = 1;
        this.safeePlayers = [];
        this.eliminatedPlayers = [];
        this.pendingTurnPass = null;
        this.playersWhoHaveDrawn = new Set();
        
        // Reset tournament-specific properties
        this.tournamentActive = true;
        this.currentRound = 1;
        this.roundInProgress = true; // Start the tournament immediately
        this.safePlayersThisRound = [];
        this.eliminatedThisRound = [];
        this.tournamentWinner = null;
        this.tournamentRounds = [];
        this.tournamentStartTime = Date.now();
        
        // Clear any existing tournament timers
        if (this.nextRoundTimer) {
            clearTimeout(this.nextRoundTimer);
            this.nextRoundTimer = null;
        }


        logger.debug(`Game properties reset`);

        // 4. Reset the remaining players' status
        this.players.forEach(player => {
            player.isSafe = false;
            player.isEliminated = false;
            player.hand = [];
            logger.debug(`Reset player ${player.name} status`);
        });

        // 5. Re-create and shuffle the deck
        try {
            this.deck = createDeck();
            this.deck = shuffleDeck(this.deck);
            this.drawPile = [...this.deck];
            logger.debug(`New deck created and shuffled: ${this.drawPile.length} cards`);
        } catch (error) {
            return { 
                success: false, 
                error: 'Failed to create new deck: ' + error.message 
            };
        }

        // 6. Deal 8 new cards to each of the remaining, connected players
        try {
            this.dealCards();
            logger.debug(`Dealt 8 cards to each player`);
            
            // Verify dealing was successful
            const allPlayersHave8Cards = this.players.every(player => player.hand.length === 8);
            if (!allPlayersHave8Cards) {
                return { 
                    success: false, 
                    error: 'Failed to deal cards properly to all players' 
                };
            }
        } catch (error) {
            return { 
                success: false, 
                error: 'Failed to deal cards: ' + error.message 
            };
        }

        // 7. Set up the initial discard pile
        try {
            if (this.drawPile.length > 0) {
                const firstCard = this.drawPile.pop();
                this.discardPile.push(firstCard);
                logger.debug(`Initial discard card: ${this.cardToString(firstCard)}`);
            } else {
                return { 
                    success: false, 
                    error: 'Not enough cards to start discard pile' 
                };
            }
        } catch (error) {
            return { 
                success: false, 
                error: 'Failed to set up discard pile: ' + error.message 
            };
        }

        logger.debug(`Game ${this.id} successfully reset for new game`);
        logger.debug(`   Players: ${this.players.map(p => p.name).join(', ')}`);
        logger.debug(`   Current player: ${this.getCurrentPlayer()?.name}`);
        logger.debug(`   Draw pile: ${this.drawPile.length} cards`);
        logger.debug(`   Discard pile: ${this.discardPile.length} cards`);

        // 8. Return success status
        return {
            success: true,
            message: `New game started with ${this.players.length} players`,
            gameState: this.getGameState()
        };
    }

    // Initialize play again voting system
    initializePlayAgainVoting() {
        if (!this.playAgainVotes) {
            this.playAgainVotes = new Set();
        }
        if (!this.gameCreator) {
            // Set the first player as the game creator if not already set
            this.gameCreator = this.players[0]?.id;
        }
    }

    // Add a player's vote for play again
    addPlayAgainVote(playerId) {
        logger.debug(`Player ${playerId} voted for play again in game ${this.id}`);
        
        // Initialize voting if needed
        this.initializePlayAgainVoting();
        
        // Verify player is in the game and connected
        const player = this.getPlayerById(playerId);
        if (!player) {
            return { 
                success: false, 
                error: 'Player not found in game' 
            };
        }
        
        if (!player.isConnected) {
            return { 
                success: false, 
                error: 'Disconnected players cannot vote' 
            };
        }
        
        // Add the vote
        this.playAgainVotes.add(playerId);
        
        // Only count connected players for voting - disconnected players are excluded
        const connectedPlayers = this.players.filter(p => p.isConnected);
        const disconnectedPlayers = this.players.filter(p => !p.isConnected);
        const votedPlayers = connectedPlayers.filter(p => this.playAgainVotes.has(p.id));
        const allConnectedVoted = votedPlayers.length === connectedPlayers.length;
        const isCreatorDisconnected = disconnectedPlayers.some(p => p.id === this.gameCreator);
        const creatorVoted = this.playAgainVotes.has(this.gameCreator); // This will be false if creator is disconnected
        
        logger.debug(`Vote status: ${votedPlayers.length}/${connectedPlayers.length} connected players voted`);
        if (disconnectedPlayers.length > 0) {
            logger.debug(`Excluding ${disconnectedPlayers.length} disconnected players: ${disconnectedPlayers.map(p => p.name).join(', ')}`);
        }
        logger.debug(`Creator voted: ${creatorVoted}`);
        logger.debug(`All connected players voted: ${allConnectedVoted}`);
        
        // Handle edge case: no connected players
        if (connectedPlayers.length === 0) {
            return {
                success: false,
                error: 'No connected players to vote. Game cannot proceed.',
                votedPlayers: [],
                totalPlayers: 0,
                disconnectedPlayers: disconnectedPlayers.length,
                allVoted: false,
                creatorVoted: false,
                canStartGame: false,
                gameCreator: this.gameCreator,
                isCreatorDisconnected: isCreatorDisconnected,
                connectedPlayers: [],
                excludedPlayers: disconnectedPlayers.map(p => ({ id: p.id, name: p.name, reason: 'disconnected' }))
            };
        }

        // Can start game if all connected players voted AND creator voted
        const canStartGame = allConnectedVoted && creatorVoted;
        
        return {
            success: true,
            message: 'Vote added successfully',
            votedPlayers: votedPlayers.map(p => ({ id: p.id, name: p.name })),
            totalPlayers: connectedPlayers.length,
            disconnectedPlayers: disconnectedPlayers.length,
            allVoted: allConnectedVoted,
            creatorVoted: creatorVoted,
            canStartGame: canStartGame,
            gameCreator: this.gameCreator,
            isCreatorDisconnected: isCreatorDisconnected,
            connectedPlayers: connectedPlayers.map(p => ({ id: p.id, name: p.name })),
            excludedPlayers: disconnectedPlayers.map(p => ({ id: p.id, name: p.name, reason: 'disconnected' }))
        };
    }

    // Remove a player's vote for play again
    removePlayAgainVote(playerId) {
        logger.debug(`Player ${playerId} removed vote for play again in game ${this.id}`);
        
        this.initializePlayAgainVoting();
        this.playAgainVotes.delete(playerId);
        
        // Only count connected players for voting - disconnected players are excluded
        const connectedPlayers = this.players.filter(p => p.isConnected);
        const disconnectedPlayers = this.players.filter(p => !p.isConnected);
        const votedPlayers = connectedPlayers.filter(p => this.playAgainVotes.has(p.id));
        const allConnectedVoted = votedPlayers.length === connectedPlayers.length;
        const isCreatorDisconnected = disconnectedPlayers.some(p => p.id === this.gameCreator);
        const creatorVoted = this.playAgainVotes.has(this.gameCreator);
        
        logger.debug(`Vote removed. Status: ${votedPlayers.length}/${connectedPlayers.length} connected players voted`);
        if (disconnectedPlayers.length > 0) {
            logger.debug(`Excluding ${disconnectedPlayers.length} disconnected players from vote count`);
        }

        // Handle edge case: no connected players
        if (connectedPlayers.length === 0) {
            return {
                success: false,
                error: 'No connected players to vote. Game cannot proceed.',
                votedPlayers: [],
                totalPlayers: 0,
                disconnectedPlayers: disconnectedPlayers.length,
                allVoted: false,
                creatorVoted: false,
                canStartGame: false,
                gameCreator: this.gameCreator,
                isCreatorDisconnected: isCreatorDisconnected,
                connectedPlayers: [],
                excludedPlayers: disconnectedPlayers.map(p => ({ id: p.id, name: p.name, reason: 'disconnected' }))
            };
        }
        
        // Can start game if all connected players voted AND creator voted
        const canStartGame = allConnectedVoted && creatorVoted;
        
        return {
            success: true,
            message: 'Vote removed successfully',
            votedPlayers: votedPlayers.map(p => ({ id: p.id, name: p.name })),
            totalPlayers: connectedPlayers.length,
            disconnectedPlayers: disconnectedPlayers.length,
            allVoted: allConnectedVoted,
            creatorVoted: creatorVoted,
            canStartGame: canStartGame,
            gameCreator: this.gameCreator,
            isCreatorDisconnected: isCreatorDisconnected,
            connectedPlayers: connectedPlayers.map(p => ({ id: p.id, name: p.name })),
            excludedPlayers: disconnectedPlayers.map(p => ({ id: p.id, name: p.name, reason: 'disconnected' }))
        };
    }

    // Get current play again voting status
    getPlayAgainVotingStatus() {
        this.initializePlayAgainVoting();
        
        // Only count connected players for voting - disconnected players are excluded
        const connectedPlayers = this.players.filter(p => p.isConnected);
        const disconnectedPlayers = this.players.filter(p => !p.isConnected);
        const votedPlayers = connectedPlayers.filter(p => this.playAgainVotes.has(p.id));
        const allConnectedVoted = votedPlayers.length === connectedPlayers.length;
        const isCreatorDisconnected = disconnectedPlayers.some(p => p.id === this.gameCreator);
        const creatorVoted = this.playAgainVotes.has(this.gameCreator);

        // Handle edge case: no connected players
        if (connectedPlayers.length === 0) {
            return {
                success: false,
                error: 'No connected players to vote. Game cannot proceed.',
                votedPlayers: [],
                totalPlayers: 0,
                disconnectedPlayers: disconnectedPlayers.length,
                allVoted: false,
                creatorVoted: false,
                canStartGame: false,
                gameCreator: this.gameCreator,
                isCreatorDisconnected: isCreatorDisconnected,
                connectedPlayers: [],
                excludedPlayers: disconnectedPlayers.map(p => ({ id: p.id, name: p.name, reason: 'disconnected' }))
            };
        }
        
        // Can start game if all connected players voted AND creator voted
        const canStartGame = allConnectedVoted && creatorVoted;
        
        return {
            success: true,
            votedPlayers: votedPlayers.map(p => ({ id: p.id, name: p.name })),
            totalPlayers: connectedPlayers.length,
            disconnectedPlayers: disconnectedPlayers.length,
            allVoted: allConnectedVoted,
            creatorVoted: creatorVoted,
            canStartGame: canStartGame,
            gameCreator: this.gameCreator,
            isCreatorDisconnected: isCreatorDisconnected,
            connectedPlayers: connectedPlayers.map(p => ({ id: p.id, name: p.name })),
            excludedPlayers: disconnectedPlayers.map(p => ({ id: p.id, name: p.name, reason: 'disconnected' }))
        };
    }

    // Static method for finding games (for controller use)
    static games = new Map();

    static findById(gameId) {
        const game = Game.games.get(gameId);
        logger.debug(`Game.findById: Looking for gameId ${gameId}, found: ${!!game}`);
        return game;
    }

    static addGame(game) {
        Game.games.set(game.id, game);
        return game;
    }

    static removeGame(gameId) {
        Game.games.delete(gameId);
    }
}



module.exports = Game;