/**
 * Texas Hold'em Outs & Draw Detection Engine.
 * Analyzes Hero hole cards and community cards on Flop and Turn
 * to identify draws (Flush draw, Straight draw, Overcards, etc.) and calculate exact outs.
 *
 * Every draw's outs count is computed from the cards actually remaining in the deck,
 * so cards known to be held by opponents are never counted as outs.
 */

// Node only. Import functions, never constants: in the browser these files share one
// global scope, and a `var` re-declaring another script's `const` is a SyntaxError.
if (typeof require !== 'undefined') {
    var { getCard, suitById, rankSymbol, rankOf, suitOf } = require('./cards');
    var { evaluateHand, findStraightHighRank } = require('./evaluator');
}

/**
 * Hand strength of a set of cards that may contain fewer than 5 cards.
 * With 5+ cards this is the full evaluator; with fewer only rank groupings count.
 * Returns { category, score } where score is only meaningful for 5+ cards.
 */
function partialStrength(cardIds) {
    if (cardIds.length >= 5) {
        const ev = evaluateHand(cardIds);
        return { category: ev.category, score: ev.score };
    }
    const counts = new Array(15).fill(0);
    cardIds.forEach(c => counts[rankOf(c)]++);
    let quads = 0, trips = 0, pairs = 0;
    for (let r = 2; r <= 14; r++) {
        if (counts[r] === 4) quads++;
        else if (counts[r] === 3) trips++;
        else if (counts[r] === 2) pairs++;
    }
    let category = 1;
    if (quads) category = 8;
    else if (trips) category = 4;
    else if (pairs >= 2) category = 3;
    else if (pairs === 1) category = 2;
    return { category, score: 0 };
}

/**
 * How far Hero's hand is ahead of what the board alone gives everyone.
 * Category difference, plus a half step when both share a straight/flush category
 * on a full board but Hero's version is higher (e.g. Hero's higher straight end).
 */
function heroLeadOverBoard(heroEval, boardStrength, boardSize) {
    let lead = heroEval.category - boardStrength.category;
    if (lead === 0 && boardSize >= 5 && [5, 6, 9].includes(heroEval.category) &&
        heroEval.score > boardStrength.score) {
        lead += 0.5;
    }
    return lead;
}

/**
 * Analyzes Hero cards + Board for drawing outs and draw types.
 * @param {Array<number>} heroCardIds - [c1, c2]
 * @param {Array<number>} boardCardIds - 3 or 4 cards (Flop or Turn)
 * @param {Array<number>} [knownOpponentCards] - Optional known opponent card IDs
 * @returns {Object} { draws: Array, outs: Array<number>, outsCount: number, turnProb: number, riverProb: number }
 */
function calculateOutsAndDraws(heroCardIds, boardCardIds, knownOpponentCards = []) {
    if (!heroCardIds || heroCardIds.length < 2 || !boardCardIds || boardCardIds.length < 3 || boardCardIds.length > 4) {
        return null;
    }

    const heroCards = heroCardIds.map(getCard);
    const boardCards = boardCardIds.map(getCard);
    const currentHand = [...heroCardIds, ...boardCardIds];
    const currentEval = evaluateHand(currentHand);

    // Collect all dead/known cards
    const deadCards = new Set([...heroCardIds, ...boardCardIds, ...knownOpponentCards]);

    // Remaining unknown cards in deck
    const remainingDeck = [];
    for (let i = 0; i < 52; i++) {
        if (!deadCards.has(i)) {
            remainingDeck.push(i);
        }
    }
    const remainingDeckCount = remainingDeck.length;

    const liveCardsOfRank = (rank) => remainingDeck.filter(c => rankOf(c) === rank).length;
    const liveCardsOfSuit = (suit) => remainingDeck.filter(c => suitOf(c) === suit).length;

    const heroRanks = new Set(heroCards.map(c => c.rankValue));
    const boardRanks = new Set(boardCards.map(c => c.rankValue));
    const isPocketPair = heroCards[0].rankValue === heroCards[1].rankValue;
    // Hero holds a pair that involves a hole card (pocket pair or hole card paired with the board)
    const heroHasPair = isPocketPair || heroCards.some(c => boardRanks.has(c.rankValue));

    // 1. Detect Draw Types
    const draws = [];

    // --- Flush Draw Detection ---
    const suitCounts = [0, 0, 0, 0];
    const heroSuits = [0, 0, 0, 0];
    heroCards.forEach(c => {
        suitCounts[c.suitId]++;
        heroSuits[c.suitId]++;
    });
    boardCards.forEach(c => {
        suitCounts[c.suitId]++;
    });

    for (let s = 0; s < 4; s++) {
        if (suitCounts[s] === 4 && heroSuits[s] >= 1) {
            // Nut draw: Hero holds the highest card of the suit that is not on the board
            let nutRank = 14;
            while (boardCards.some(c => c.suitId === s && c.rankValue === nutRank)) nutRank--;
            const hasNut = heroCards.some(c => c.suitId === s && c.rankValue === nutRank);
            const outs = liveCardsOfSuit(s);
            draws.push({
                type: 'FLUSH_DRAW',
                name: hasNut ? `Nut Flush Draw (${suitById(s).symbol})` : `Flush Draw (${suitById(s).symbol})`,
                suitId: s,
                outsCount: outs,
                description: `${outs} ${suitById(s).name} remaining in deck`
            });
        }
    }

    // --- Straight Draw Detection ---
    // Only report straight draws if current hand doesn't already have a straight or better
    if (currentEval.category < 5) {
        const allRanks = new Set([...heroRanks, ...boardRanks]);
        const straightOuts = new Set();

        // A missing rank is a straight out only if Hero's hole cards make the straight
        // (higher than any straight the board alone would show with that card).
        for (let candidate = 2; candidate <= 14; candidate++) {
            if (allRanks.has(candidate)) continue;
            const withHero = findStraightHighRank([...allRanks, candidate]);
            if (withHero === 0) continue;
            const boardOnly = findStraightHighRank([...boardRanks, candidate]);
            if (withHero > boardOnly) straightOuts.add(candidate);
        }

        // Open-ended: four consecutive ranks (Ace may play low) with both ends being outs.
        // r is the low end; r = 1 means the Ace playing low (A-2-3-4-5).
        let isOESD = false;
        const hasRank = (r) => allRanks.has(r === 1 ? 14 : r);
        for (let r = 1; r <= 9; r++) {
            const lowEnd = r === 1 ? 14 : r;
            if (hasRank(r + 1) && hasRank(r + 2) && hasRank(r + 3) && hasRank(r + 4) &&
                straightOuts.has(lowEnd) && straightOuts.has(r + 5)) {
                isOESD = true;
                break;
            }
        }

        const straightOutsCount = [...straightOuts].reduce((n, r) => n + liveCardsOfRank(r), 0);

        if (isOESD) {
            draws.push({
                type: 'OESD',
                name: 'Open-Ended Straight Draw',
                outsCount: straightOutsCount,
                description: `${straightOutsCount} cards to complete straight (open at both ends)`
            });
        } else if (straightOuts.size >= 2) {
            draws.push({
                type: 'DOUBLE_GUTSHOT',
                name: 'Double Gutshot Draw',
                outsCount: straightOutsCount,
                description: `${straightOutsCount} cards to complete straight (two inside gaps)`
            });
        } else if (straightOuts.size === 1) {
            const rankName = rankSymbol([...straightOuts][0]);
            draws.push({
                type: 'GUTSHOT',
                name: `Gutshot Straight Draw (${rankName})`,
                outsCount: straightOutsCount,
                description: `${straightOutsCount} ${rankName}s to complete inside straight`
            });
        }
    }

    // --- Overcards Detection ---
    // Only when Hero has no pair of their own (an overpair is not "overcards")
    const maxBoardRank = Math.max(...boardCards.map(c => c.rankValue));
    const overcards = heroCards.filter(c => c.rankValue > maxBoardRank);
    if (!heroHasPair && currentEval.category <= 2 && overcards.length > 0) {
        const outs = overcards.reduce((n, c) => n + liveCardsOfRank(c.rankValue), 0);
        if (overcards.length === 2) {
            draws.push({
                type: 'TWO_OVERCARDS',
                name: `Two Overcards (${overcards[0].rankSymbol}${overcards[1].rankSymbol})`,
                outsCount: outs,
                description: `${outs} outs to hit top pair`
            });
        } else {
            draws.push({
                type: 'ONE_OVERCARD',
                name: `One Overcard (${overcards[0].rankSymbol})`,
                outsCount: outs,
                description: `${outs} outs to hit top pair`
            });
        }
    }

    // --- Set / Trips Mining ---
    if (isPocketPair && !boardRanks.has(heroCards[0].rankValue) && currentEval.category <= 3) {
        const outs = liveCardsOfRank(heroCards[0].rankValue);
        if (outs > 0) {
            draws.push({
                type: 'SET_MINING',
                name: `Set Outs (${heroCards[0].rankSymbol})`,
                outsCount: outs,
                description: `${outs} outs to hit Three of a Kind (Set)`
            });
        }
    }

    // 2. Identify all actual outs among remaining cards.
    // A card is an out when it improves Hero's hand category AND increases Hero's lead
    // over the board. Cards that only pair or complete the board improve every player
    // equally and are not outs.
    const currentLead = heroLeadOverBoard(currentEval, partialStrength(boardCardIds), boardCardIds.length);
    const winningOuts = [];
    for (let i = 0; i < remainingDeck.length; i++) {
        const cardId = remainingDeck[i];
        const nextEval = evaluateHand([...currentHand, cardId]);
        if (nextEval.category <= currentEval.category) continue;

        const nextBoard = [...boardCardIds, cardId];
        // Pairing a hole card counts only for top pair (the overcard outs); pairing one below
        // the board's top card rarely wins and is not an out. On a paired board the same weak
        // pair reads as two pair (6-5 on 7-7-2, a 6 comes), so it is excluded there too.
        const isFirstPair = nextEval.category === 2 || (nextEval.category === 3 && !heroHasPair);
        if (isFirstPair && rankOf(cardId) < Math.max(...nextBoard.map(rankOf))) continue;

        const boardStrength = partialStrength(nextBoard);
        const nextLead = heroLeadOverBoard(nextEval, boardStrength, nextBoard.length);
        // The card completes a straight or better on the board itself, but Hero's hole cards
        // make a higher one (e.g. A A on 9-T-J-Q, river K): Hero improves and beats the board
        const beatsMadeBoard = nextBoard.length === 5 && boardStrength.category >= 5 &&
            nextEval.category === boardStrength.category && nextEval.score > boardStrength.score;
        if (nextLead > currentLead || beatsMadeBoard) {
            winningOuts.push({
                cardId,
                newCategory: nextEval.category,
                newName: nextEval.name
            });
        }
    }

    const uniqueOutsCount = winningOuts.length;

    // Probabilities
    let turnProb = 0;
    let riverProb = 0;

    if (boardCardIds.length === 3) {
        // On Flop: P(hit on turn) = outs / unseen
        turnProb = (uniqueOutsCount / remainingDeckCount) * 100;
        // P(hit by river) = 1 - P(miss turn) * P(miss river)
        const missTurn = (remainingDeckCount - uniqueOutsCount) / remainingDeckCount;
        const missRiver = (remainingDeckCount - 1 - uniqueOutsCount) / (remainingDeckCount - 1);
        riverProb = (1 - (missTurn * missRiver)) * 100;
    } else if (boardCardIds.length === 4) {
        // On Turn: P(hit on river) = outs / unseen
        turnProb = 0; // Turn already dealt
        riverProb = (uniqueOutsCount / remainingDeckCount) * 100;
    }

    return {
        currentCategory: currentEval.category,
        currentHandName: currentEval.description,
        draws,
        outs: winningOuts,
        outsCount: uniqueOutsCount,
        unseenCount: remainingDeckCount,
        turnProb: Math.min(100, Math.max(0, turnProb)),
        riverProb: Math.min(100, Math.max(0, riverProb))
    };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { calculateOutsAndDraws };
}
