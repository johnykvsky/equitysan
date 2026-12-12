/**
 * Texas Hold'em Monte Carlo Simulation Engine.
 */

if (typeof require !== 'undefined') {
    var { evaluateHand } = require('./evaluator');
    var { secureShuffle } = require('./random');
}

/**
 * Creates an empty statistics accumulator.
 * `heroShare` / `oppShares` accumulate pot share: 1 for an outright win,
 * 1/N for an N-way split. Equity = total share / number of runouts.
 */
function createStats(totalOpponents) {
    return {
        heroWins: 0,
        heroTies: 0,
        heroLosses: 0,
        heroShare: 0,
        oppWins: new Array(totalOpponents).fill(0),
        oppTies: new Array(totalOpponents).fill(0),
        oppShares: new Array(totalOpponents).fill(0),
        heroHandCounts: new Array(10).fill(0) // categories 1-9
    };
}

/**
 * Settles one showdown and records it into `stats`.
 * @param {number} heroScore
 * @param {Array<number>} oppScores
 * @param {Object} stats - accumulator from createStats()
 * @param {number} [weight=1] - how many runouts this showdown represents
 */
function settleShowdown(heroScore, oppScores, stats, weight = 1) {
    let maxScore = heroScore;
    for (let o = 0; o < oppScores.length; o++) {
        if (oppScores[o] > maxScore) maxScore = oppScores[o];
    }

    let winners = heroScore === maxScore ? 1 : 0;
    for (let o = 0; o < oppScores.length; o++) {
        if (oppScores[o] === maxScore) winners++;
    }
    const share = weight / winners;

    if (heroScore === maxScore) {
        if (winners === 1) stats.heroWins += weight;
        else stats.heroTies += weight;
        stats.heroShare += share;
    } else {
        stats.heroLosses += weight;
    }

    for (let o = 0; o < oppScores.length; o++) {
        if (oppScores[o] === maxScore) {
            if (winners === 1) stats.oppWins[o] += weight;
            else stats.oppTies[o] += weight;
            stats.oppShares[o] += share;
        }
    }
}

/**
 * Converts accumulated stats into the public result object.
 */
function buildResults(stats, total, isExact) {
    const pct = (n) => (total > 0 ? (n / total) * 100 : 0);

    const oppResults = stats.oppWins.map((w, o) => ({
        winPct: pct(w),
        tiePct: pct(stats.oppTies[o]),
        equityPct: pct(stats.oppShares[o])
    }));

    const handDistribution = {};
    for (let cat = 1; cat <= 9; cat++) {
        handDistribution[cat] = {
            count: stats.heroHandCounts[cat],
            pct: pct(stats.heroHandCounts[cat])
        };
    }

    return {
        isExact,
        iterations: total,
        hero: {
            winPct: pct(stats.heroWins),
            tiePct: pct(stats.heroTies),
            lossPct: pct(stats.heroLosses),
            equityPct: pct(stats.heroShare),
            handDistribution
        },
        opponents: oppResults
    };
}

/**
 * Runs Monte Carlo simulation.
 * @param {Object} params
 * @param {Array<number>} params.heroCards - 2 card IDs
 * @param {Array<Array<number>>} params.opponentCards - Array of [cardId, cardId] (can be empty or partially filled)
 * @param {number} params.numPlayers - Total number of players (2-10)
 * @param {Array<number>} params.communityCards - 0 to 5 card IDs
 * @param {boolean} params.burnCards - Whether to burn cards before Flop, Turn, River
 * @param {number} params.iterations - Number of simulations (e.g. 5000)
 * @param {boolean} [params.exactEnumeration=true] - Use exact enumeration when it is cheap; false forces Monte Carlo
 * @param {Function} [onProgress] - Optional progress callback
 */
function runSimulation({
    heroCards,
    opponentCards = [],
    numPlayers = 2,
    communityCards = [],
    burnCards = true,
    iterations = 5000,
    exactEnumeration = true
}, onProgress) {
    if (!heroCards || heroCards.length < 2) {
        throw new Error('Hero must have exactly 2 cards.');
    }

    const totalOpponents = numPlayers - 1;

    // Collect all known cards to remove from deck
    const knownCardsSet = new Set();
    heroCards.forEach(c => knownCardsSet.add(c));
    communityCards.forEach(c => knownCardsSet.add(c));

    // Normalize opponent cards list
    const oppCardsClean = [];
    for (let i = 0; i < totalOpponents; i++) {
        const opp = opponentCards[i] || [];
        oppCardsClean.push(opp);
        opp.forEach(c => knownCardsSet.add(c));
    }

    // Base remaining deck
    const baseRemainingDeck = [];
    for (let c = 0; c < 52; c++) {
        if (!knownCardsSet.has(c)) {
            baseRemainingDeck.push(c);
        }
    }

    // Check if situation allows 100% exact combinatorial enumeration
    if (exactEnumeration && canExactEnumerate(communityCards, oppCardsClean, totalOpponents)) {
        return runExactEnumeration({
            heroCards,
            oppCardsClean,
            totalOpponents,
            communityCards,
            baseRemainingDeck
        });
    }

    const stats = createStats(totalOpponents);

    // Working buffers to avoid memory allocations in loop
    const deckBuffer = new Array(baseRemainingDeck.length);
    const boardBuffer = new Array(5);
    const currentHero7 = new Array(7);
    const currentOpp7 = new Array(7);
    const oppScores = new Array(totalOpponents);

    // Fill initial known community cards
    for (let i = 0; i < communityCards.length; i++) {
        boardBuffer[i] = communityCards[i];
    }
    const knownBoardCount = communityCards.length;

    // Progress reporting interval
    const reportInterval = Math.max(500, Math.floor(iterations / 10));

    for (let iter = 0; iter < iterations; iter++) {
        // Copy remaining deck into buffer
        for (let i = 0; i < baseRemainingDeck.length; i++) {
            deckBuffer[i] = baseRemainingDeck[i];
        }

        // Shuffle remaining deck
        secureShuffle(deckBuffer);
        let deckIndex = 0;

        // Deal unknown opponent cards
        const iterOppHands = [];
        for (let o = 0; o < totalOpponents; o++) {
            const known = oppCardsClean[o];
            const hand = [0, 0];
            if (known.length === 2) {
                hand[0] = known[0];
                hand[1] = known[1];
            } else if (known.length === 1) {
                hand[0] = known[0];
                hand[1] = deckBuffer[deckIndex++];
            } else {
                hand[0] = deckBuffer[deckIndex++];
                hand[1] = deckBuffer[deckIndex++];
            }
            iterOppHands.push(hand);
        }

        // Deal remaining community cards with burn cards
        let currentBoardLen = knownBoardCount;

        // Pre-flop to flop
        if (currentBoardLen < 3) {
            if (burnCards) deckIndex++; // Burn 1 before flop
            while (currentBoardLen < 3) {
                boardBuffer[currentBoardLen++] = deckBuffer[deckIndex++];
            }
        }

        // Flop to turn
        if (currentBoardLen < 4) {
            if (burnCards) deckIndex++; // Burn 1 before turn
            boardBuffer[currentBoardLen++] = deckBuffer[deckIndex++];
        }

        // Turn to river
        if (currentBoardLen < 5) {
            if (burnCards) deckIndex++; // Burn 1 before river
            boardBuffer[currentBoardLen++] = deckBuffer[deckIndex++];
        }

        // Evaluate Hero hand (2 hero cards + 5 board cards)
        currentHero7[0] = heroCards[0];
        currentHero7[1] = heroCards[1];
        for (let b = 0; b < 5; b++) {
            currentHero7[b + 2] = boardBuffer[b];
            currentOpp7[b + 2] = boardBuffer[b];
        }

        const heroEval = evaluateHand(currentHero7);
        stats.heroHandCounts[heroEval.category]++;

        // Evaluate Opponents
        for (let o = 0; o < totalOpponents; o++) {
            currentOpp7[0] = iterOppHands[o][0];
            currentOpp7[1] = iterOppHands[o][1];
            oppScores[o] = evaluateHand(currentOpp7).score;
        }

        settleShowdown(heroEval.score, oppScores, stats);

        if (onProgress && (iter + 1) % reportInterval === 0) {
            onProgress((iter + 1) / iterations);
        }
    }

    return buildResults(stats, iterations, false);
}

/**
 * Checks if exact combinatorial enumeration is possible (and cheap: at most ~46k showdowns).
 *  - All opponents known, 2 or fewer board cards to come (flop: C(45,2)=990 runouts, turn: 44, river: 1)
 *  - Heads-up vs one fully unknown hand, 1 or 0 cards to come (turn: 46 x 990, river: 990)
 */
function canExactEnumerate(communityCards, oppCardsClean, totalOpponents) {
    const toCome = 5 - communityCards.length;
    if (toCome > 2) return false;

    const allOpponentsKnown = oppCardsClean.length > 0 && oppCardsClean.every(opp => opp.length === 2);
    if (allOpponentsKnown) return true;

    const headsUpUnknown = totalOpponents === 1 && oppCardsClean[0].length === 0;
    return headsUpUnknown && toCome <= 1;
}

/**
 * Lists every way to choose `k` (0, 1 or 2) cards from `deck`.
 */
function boardCompletions(deck, k) {
    if (k === 0) return [[]];
    const out = [];
    if (k === 1) {
        for (let i = 0; i < deck.length; i++) out.push([deck[i]]);
        return out;
    }
    for (let i = 0; i < deck.length; i++) {
        for (let j = i + 1; j < deck.length; j++) out.push([deck[i], deck[j]]);
    }
    return out;
}

/**
 * Exact combinatorial enumeration of every remaining runout (see canExactEnumerate).
 */
function runExactEnumeration({
    heroCards,
    oppCardsClean,
    totalOpponents,
    communityCards,
    baseRemainingDeck
}) {
    const stats = createStats(totalOpponents);
    let totalCombinations = 0;
    const headsUpUnknown = totalOpponents === 1 && oppCardsClean[0].length === 0;

    for (const runout of boardCompletions(baseRemainingDeck, 5 - communityCards.length)) {
        const fullBoard = [...communityCards, ...runout];
        const heroEval = evaluateHand([...heroCards, ...fullBoard]);

        if (headsUpUnknown) {
            // Every 2-card holding the opponent can have with this runout
            const rest = baseRemainingDeck.filter(c => !runout.includes(c));
            const opp7 = [0, 0, ...fullBoard];
            let combos = 0;
            for (let i = 0; i < rest.length; i++) {
                for (let j = i + 1; j < rest.length; j++) {
                    opp7[0] = rest[i];
                    opp7[1] = rest[j];
                    settleShowdown(heroEval.score, [evaluateHand(opp7).score], stats);
                    combos++;
                }
            }
            stats.heroHandCounts[heroEval.category] += combos;
            totalCombinations += combos;
        } else {
            const oppScores = oppCardsClean.map(opp => evaluateHand([...opp, ...fullBoard]).score);
            settleShowdown(heroEval.score, oppScores, stats);
            stats.heroHandCounts[heroEval.category]++;
            totalCombinations++;
        }
    }

    return buildResults(stats, totalCombinations, true);
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { runSimulation, canExactEnumerate, runExactEnumeration, settleShowdown, createStats };
}
