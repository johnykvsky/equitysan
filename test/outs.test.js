/**
 * Outs & Draws Unit Tests
 * Tests detection of draw types (Flush, OESD, Gutshots, Overcards, Sets) and out calculations.
 */

(function (factory) {
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = factory(require);
        if (require.main === module) require('./helpers').runStandalone(module.exports);
    } else {
        window.EquitysanTestSuites.push(factory(window.browserRequire));
    }
})(function (require) {
    const { calculateOutsAndDraws } = require('../js/outs');
    const { parseHand } = require('./helpers');

    function runOutsTests(suite) {
        suite.section('Outs & Draws: Draw Type Detection');

        // Flush Draw: A♠ K♠ on Q♠ 7♠ 2♦ -> 9 flush outs, Nut Flush identified
        const heroFlush = parseHand(['As', 'Ks']);
        const boardFlush = parseHand(['Qs', '7s', '2d']);
        const outsFlush = calculateOutsAndDraws(heroFlush, boardFlush);
        suite.assert(outsFlush.draws.some(d => d.type === 'FLUSH_DRAW' && d.outsCount === 9), 'Detects 9-out Flush Draw on Flop');
        suite.assert(outsFlush.draws.some(d => d.name.includes('Nut Flush Draw')), 'Identifies Nut Flush Draw when holding Ace');
        // 15 outs = 9 spades + 3 Aces + 3 Kings. Board-pairing Qs, 7s and 2s are NOT outs.
        suite.assertEqual(outsFlush.outsCount, 15, 'Nut flush draw + two overcards has exactly 15 outs');
        suite.assertCloseTo(outsFlush.turnProb, 31.91, 0.01, 'Turn hit probability is 15/47 = 31.91%');
        suite.assertCloseTo(outsFlush.riverProb, 54.12, 0.01, 'Flop-to-River probability is 1 - (32/47 * 31/46) = 54.12%');

        // Non-Nut Flush Draw: 8♠ 6♠ on Q♠ 7♠ 2♦ -> 9 flush outs, but NOT Nut Flush Draw
        const heroNonNutFlush = parseHand(['8s', '6s']);
        const outsNonNutFlush = calculateOutsAndDraws(heroNonNutFlush, boardFlush);
        suite.assert(outsNonNutFlush.draws.some(d => d.type === 'FLUSH_DRAW' && d.outsCount === 9), 'Detects 9-out Flush Draw for 8s 6s');
        suite.assert(!outsNonNutFlush.draws.some(d => d.name.includes('Nut Flush Draw')), 'Does NOT flag as Nut Flush Draw without Ace');

        // Open-Ended Straight Draw: 8♠ 9♥ on 6♦ 7♣ 2s -> 8 outs (four 5s and four Ts)
        const heroOESD = parseHand(['8s', '9h']);
        const boardOESD = parseHand(['6d', '7c', '2s']);
        const outsOESD = calculateOutsAndDraws(heroOESD, boardOESD);
        const oestDraw = outsOESD.draws.find(d => d.type === 'OESD');
        suite.assert(!!oestDraw, 'Detects Open-Ended Straight Draw (OESD)');
        suite.assertEqual(oestDraw.outsCount, 8, 'OESD has exactly 8 straight outs');

        // Gutshot Draw: 8♠ 9♥ on 6♦ 10♣ 2s -> 4 outs (four 7s)
        const heroGutshot = parseHand(['8s', '9h']);
        const boardGutshot = parseHand(['6d', 'Tc', '2s']);
        const outsGutshot = calculateOutsAndDraws(heroGutshot, boardGutshot);
        const gutshotDraw = outsGutshot.draws.find(d => d.type === 'GUTSHOT');
        suite.assert(!!gutshotDraw, 'Detects Gutshot Straight Draw');
        suite.assertEqual(gutshotDraw.outsCount, 4, 'Gutshot has exactly 4 straight outs');

        // Double Gutshot Draw: 7♠ 9♥ on 5♦ 8♣ Jc -> needs 6 or 10 -> 8 outs total
        const heroDblGut = parseHand(['7s', '9h']);
        const boardDblGut = parseHand(['5d', '8c', 'Jc']);
        const outsDblGut = calculateOutsAndDraws(heroDblGut, boardDblGut);
        suite.assert(
            outsDblGut.draws.some(d => (d.type === 'DOUBLE_GUTSHOT' || d.type === 'OESD') && d.outsCount === 8),
            'Detects 8-out straight draw (Double Gutshot / 8-out draw)'
        );

        // Overcards: A♠ K♥ on 9♦ 5♣ 2s -> 6 outs to top pair (three Aces, three Kings)
        const heroOvercards = parseHand(['As', 'Kh']);
        const boardOvercards = parseHand(['9d', '5c', '2s']);
        const outsOvercards = calculateOutsAndDraws(heroOvercards, boardOvercards);
        const overcardsDraw = outsOvercards.draws.find(d => d.type === 'TWO_OVERCARDS');
        suite.assert(!!overcardsDraw, 'Detects Two Overcards');
        suite.assertEqual(overcardsDraw.outsCount, 6, 'Two Overcards has exactly 6 outs');

        // One Overcard: A♠ 8♥ on K♦ 9♣ 2s -> 3 outs to top pair (three Aces)
        const heroOneOvercard = parseHand(['As', '8h']);
        const boardOneOvercard = parseHand(['Kd', '9c', '2s']);
        const outsOneOvercard = calculateOutsAndDraws(heroOneOvercard, boardOneOvercard);
        const oneOvercardDraw = outsOneOvercard.draws.find(d => d.type === 'ONE_OVERCARD');
        suite.assert(!!oneOvercardDraw, 'Detects One Overcard');
        suite.assertEqual(oneOvercardDraw.outsCount, 3, 'One Overcard has exactly 3 outs');

        // Set Mining: 7♠ 7♥ on K♦ 9♣ 2s -> 2 outs to set (two remaining 7s)
        const heroSet = parseHand(['7s', '7h']);
        const boardSet = parseHand(['Kd', '9c', '2s']);
        const outsSet = calculateOutsAndDraws(heroSet, boardSet);
        const setDraw = outsSet.draws.find(d => d.type === 'SET_MINING');
        suite.assert(!!setDraw, 'Detects Set Mining');
        suite.assertEqual(setDraw.outsCount, 2, 'Set Mining has exactly 2 outs');

        // Turn Street Hit Probability (only 1 card to come)
        // 4 cards on board -> turnProb = 0 (Turn already dealt)
        const turnBoardFlush = parseHand(['Qs', '7s', '2d', '4c']);
        const outsTurnFlush = calculateOutsAndDraws(heroFlush, turnBoardFlush);
        suite.assertEqual(outsTurnFlush.turnProb, 0, 'On Turn, turnProb is 0 (Turn already dealt)');
        suite.assert(outsTurnFlush.riverProb > 0, 'On Turn, riverProb is calculated for the River card');

        runOutsRegressionTests(suite);
        return suite;
    }

    /**
     * Regression tests for outs-counting bugs, plus invariants checked by brute force.
     */
    function runOutsRegressionTests(suite) {
        const names = (res) => res.draws.map(d => d.type);
        const draw = (res, type) => res.draws.find(d => d.type === type);
        const outRanks = (res) => new Set(res.outs.map(o => (o.cardId % 13) + 2));

        suite.section('Outs & Draws: Board-Pairing Cards Are Not Outs');

        // A K on 9 7 2 rainbow: only the 3 Aces and 3 Kings improve Hero. Pairing the board helps everyone.
        const akBlank = calculateOutsAndDraws(parseHand(['Ah', 'Kd']), parseHand(['9s', '7c', '2d']));
        suite.assertEqual(akBlank.outsCount, 6, 'AK on 9-7-2: exactly 6 outs (board pairs excluded)');
        suite.assert(![9, 7, 2].some(r => outRanks(akBlank).has(r)), 'AK on 9-7-2: no 9, 7 or 2 counted as an out');

        // A K on 7 7 2: an Ace/King makes two pair that beats the board; a 7 or 2 does not help Hero
        const akPaired = calculateOutsAndDraws(parseHand(['Ah', 'Kd']), parseHand(['7s', '7c', '2d']));
        suite.assertEqual(akPaired.outsCount, 6, 'AK on 7-7-2 (paired board): exactly 6 outs');
        suite.assert(!!draw(akPaired, 'TWO_OVERCARDS'), 'AK on 7-7-2: still reports two overcards');

        // A 7 on K 7 2: 2 sevens for trips + 3 Aces for two pair = 5. A King or a 2 pairs the board.
        const a7 = calculateOutsAndDraws(parseHand(['As', '7h']), parseHand(['Kd', '7c', '2s']));
        suite.assertEqual(a7.outsCount, 5, 'A7 on K-7-2: exactly 5 outs (2 trips + 3 two pair)');

        // Set 9 9 on 9 5 2: classic 7 outs (1 quad + 3 fives + 3 twos for a full house)
        const set99 = calculateOutsAndDraws(parseHand(['9h', '9d']), parseHand(['9s', '5c', '2d']));
        suite.assertEqual(set99.outsCount, 7, 'Flopped set has exactly 7 outs to a full house or quads');
        suite.assert(!names(set99).includes('SET_MINING'), 'Flopped set does not report "Set Outs"');

        // Two pair A 9 on A 9 2: 4 outs to a full house (2 Aces + 2 Nines). A 2 is counterfeit.
        const twoPair = calculateOutsAndDraws(parseHand(['Ah', '9d']), parseHand(['As', '9c', '2d']));
        suite.assertEqual(twoPair.outsCount, 4, 'Top two pair has exactly 4 outs to a full house');

        // Pairing a hole card below the board's top card is not an out (only overcards count)
        const sixSeven = calculateOutsAndDraws(parseHand(['7s', '6s']), parseHand(['8h', '9c', 'Kd', '2s']));
        suite.assertEqual(sixSeven.outsCount, 8, '76 on 8-9-K-2: exactly the 8 straight outs (a 7 or 6 makes only bottom pair)');
        const wheel = calculateOutsAndDraws(parseHand(['Ac', '5c']), parseHand(['4d', '3s', 'Kh']));
        suite.assertEqual(wheel.outsCount, 7, 'A5 on 4-3-K: 4 deuces + 3 Aces (a 5 makes only bottom pair)');
        suite.assertEqual(wheel.outsCount, wheel.draws.reduce((n, d) => n + d.outsCount, 0), 'A5 on 4-3-K: outs total matches the listed draws');

        // A card that puts a straight on the board still counts when Hero's hole cards make a higher one
        const acesBroadway = calculateOutsAndDraws(parseHand(['As', 'Ad']), parseHand(['9h', 'Tc', 'Jd', 'Qs']));
        suite.assertEqual(acesBroadway.outsCount, 6, 'AA on 9-T-J-Q: 2 Aces (set) + 4 Kings (Hero\'s A-high straight beats the board straight)');
        suite.assert(outRanks(acesBroadway).has(13) && !outRanks(acesBroadway).has(8), 'AA on 9-T-J-Q: a K is an out, an 8 (board straight Hero cannot beat) is not');

        suite.section('Outs & Draws: Overpairs And Board-Only Draws');

        // K K on 9 5 2: an overpair, not "two overcards". Only the 2 remaining Kings improve it.
        const kk = calculateOutsAndDraws(parseHand(['Kh', 'Kd']), parseHand(['9s', '5c', '2d']));
        suite.assert(!names(kk).includes('TWO_OVERCARDS'), 'Overpair KK is not reported as Two Overcards');
        suite.assertEqual(draw(kk, 'SET_MINING')?.outsCount, 2, 'Overpair KK has 2 set outs');
        suite.assertEqual(kk.outsCount, 2, 'Overpair KK on 9-5-2 has exactly 2 outs');

        // A K on 5 6 7 8: the straight draw is entirely on the board, Hero holds no part of it
        const boardDraw = calculateOutsAndDraws(parseHand(['Ah', 'Kd']), parseHand(['5s', '6c', '7d', '8h']));
        suite.assert(!names(boardDraw).some(t => ['OESD', 'DOUBLE_GUTSHOT', 'GUTSHOT'].includes(t)),
            'AK on 5-6-7-8: no straight draw credited to Hero (board-only draw)');
        suite.assert(!outRanks(boardDraw).has(4) && !outRanks(boardDraw).has(9),
            'AK on 5-6-7-8: 4s and 9s (board straight) are not outs');
        suite.assertEqual(boardDraw.outsCount, 6, 'AK on 5-6-7-8: exactly 6 outs (Aces and Kings)');

        // Q 2 on 7 8 9 10: a Jack gives Hero a higher straight than the board (real out),
        // a 6 only puts a straight on the board (not an out)
        const higherStraight = calculateOutsAndDraws(parseHand(['Qh', '2c']), parseHand(['7s', '8d', '9c', 'Th']));
        suite.assert(outRanks(higherStraight).has(11), 'Q2 on 7-8-9-10: Jack (Queen-high straight) is an out');
        suite.assert(!outRanks(higherStraight).has(6), 'Q2 on 7-8-9-10: Six (board straight) is not an out');
        suite.assertEqual(draw(higherStraight, 'GUTSHOT')?.outsCount, 4, 'Q2 on 7-8-9-10: gutshot to the Jack, 4 outs');

        suite.section('Outs & Draws: Straight Draw Labels');

        const wheelOesd = calculateOutsAndDraws(parseHand(['2h', '3d']), parseHand(['4s', '5c', 'Kd']));
        suite.assertEqual(draw(wheelOesd, 'OESD')?.outsCount, 8, '2-3-4-5 is an open-ended draw (A or 6), 8 outs');

        const wheelGut = calculateOutsAndDraws(parseHand(['Ah', '2d']), parseHand(['3s', '4c', '9d']));
        suite.assertEqual(draw(wheelGut, 'GUTSHOT')?.outsCount, 4, 'A-2-3-4 is a gutshot to the 5, 4 outs');

        const broadwayGut = calculateOutsAndDraws(parseHand(['Jh', 'Qd']), parseHand(['Ks', 'Ac', '3d']));
        suite.assertEqual(draw(broadwayGut, 'GUTSHOT')?.outsCount, 4, 'J-Q-K-A is a gutshot to the 10, 4 outs');

        const topOesd = calculateOutsAndDraws(parseHand(['Jh', 'Qd']), parseHand(['Ks', 'Tc', '3d']));
        suite.assertEqual(draw(topOesd, 'OESD')?.outsCount, 8, '10-J-Q-K is open-ended (9 or A), 8 outs');

        suite.section('Outs & Draws: Known Opponent Cards Are Dead');

        // Two of the remaining hearts are in an opponent's hand: 7 flush cards left, not 9
        const deadFlush = calculateOutsAndDraws(parseHand(['Ah', '2h']), parseHand(['Kh', '7h', '3c']), parseHand(['Qh', 'Jh']));
        suite.assertEqual(draw(deadFlush, 'FLUSH_DRAW')?.outsCount, 7, 'Flush draw with 2 hearts held by opponent has 7 outs');
        suite.assertEqual(deadFlush.unseenCount, 45, 'Unseen card count excludes known opponent cards');

        const deadSet = calculateOutsAndDraws(parseHand(['7s', '7h']), parseHand(['Kd', '9c', '2s']), parseHand(['7c', 'Ad']));
        suite.assertEqual(draw(deadSet, 'SET_MINING')?.outsCount, 1, 'Set outs drop to 1 when opponent holds a 7');

        const deadStraight = calculateOutsAndDraws(parseHand(['8s', '9h']), parseHand(['6d', '7c', '2s']), parseHand(['Ts', 'Td']));
        suite.assertEqual(draw(deadStraight, 'OESD')?.outsCount, 6, 'OESD with two 10s held by opponent has 6 outs');

        suite.section('Outs & Draws: Nut Flush Draw');

        const kingNut = calculateOutsAndDraws(parseHand(['Ks', '5d']), parseHand(['As', '8s', '2s']));
        suite.assert(draw(kingNut, 'FLUSH_DRAW')?.name.includes('Nut'), 'King is the nut flush draw when the Ace is on the board');

        const queenNotNut = calculateOutsAndDraws(parseHand(['Qs', '5d']), parseHand(['As', '8s', '2s']));
        suite.assert(!draw(queenNotNut, 'FLUSH_DRAW')?.name.includes('Nut'), 'Queen is not the nut when the King is live');

        suite.section('Outs & Draws: Invariants (brute force)');

        // Every reported out must strictly improve Hero's hand category, and probabilities
        // must match the closed-form formulas, across a deterministic sample of spots.
        let seed = 12345;
        const rand = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
        const { evaluateHand } = require('../js/evaluator');
        let spots = 0, badOut = 0, badProb = 0, badCount = 0;
        for (let t = 0; t < 400; t++) {
            const deck = Array.from({ length: 52 }, (_, i) => i);
            for (let i = 51; i > 0; i--) { const j = rand(i + 1); [deck[i], deck[j]] = [deck[j], deck[i]]; }
            const boardSize = t % 2 === 0 ? 3 : 4;
            const hero = deck.slice(0, 2);
            const board = deck.slice(2, 2 + boardSize);
            const res = calculateOutsAndDraws(hero, board);
            const cur = evaluateHand([...hero, ...board]).category;
            spots++;
            if (res.outs.some(o => evaluateHand([...hero, ...board, o.cardId]).category <= cur)) badOut++;
            if (new Set(res.outs.map(o => o.cardId)).size !== res.outsCount) badCount++;
            const n = res.unseenCount, k = res.outsCount;
            const expRiver = boardSize === 3 ? (1 - ((n - k) / n) * ((n - 1 - k) / (n - 1))) * 100 : (k / n) * 100;
            if (Math.abs(res.riverProb - expRiver) > 1e-9) badProb++;
        }
        const outsOf = (h, b) => calculateOutsAndDraws(parseHand(h), parseHand(b)).outsCount;
        suite.assertEqual(outsOf(['6s', '5h'], ['7c', '7d', '2s']), 0, 'Paired board: pairing a low hole card is not an out (6-5 on 7-7-2)');
        suite.assertEqual(outsOf(['As', '5h'], ['7c', '7d', '2s']), 3, 'Paired board: only the overcard pairs count (A-5 on 7-7-2)');
        suite.assertEqual(outsOf(['As', 'Kh'], ['7c', '7d', '2s']), 6, 'Paired board: both overcards count (A-K on 7-7-2)');
        suite.assertEqual(outsOf(['7s', '6h'], ['7c', 'Kd', '2s']), 5, 'Hero already paired: two pair and trips still count (7-6 on 7-K-2)');

        suite.assertEqual(badOut, 0, `Every out strictly improves Hero's hand (${spots} random spots)`);
        suite.assertEqual(badCount, 0, 'Outs list has no duplicates and matches outsCount');
        suite.assertEqual(badProb, 0, 'Hit probabilities match closed-form hypergeometric formulas');
    }

    return { name: 'Outs & Draws', run: runOutsTests };
});
