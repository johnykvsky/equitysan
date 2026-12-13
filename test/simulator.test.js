/**
 * Simulator Unit Tests
 * Tests exact combinatorial enumeration (Turn & River) and Monte Carlo simulation accuracy.
 */

(function (factory) {
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = factory(require);
        if (require.main === module) require('./helpers').runStandalone(module.exports);
    } else {
        window.EquitysanTestSuites.push(factory(window.browserRequire));
    }
})(function (require) {
    const { runSimulation } = require('../js/simulator');
    const { evaluateHand } = require('../js/evaluator');
    const { parseHand } = require('./helpers');

    function runSimulatorTests(suite) {
        suite.section('Simulation: Exact Combinatorial Enumeration (Turn & River)');

        // Exact Turn Enumeration: AA vs KK on QJ2 3
        // Total remaining river cards = 44 cards
        // KK only wins with the 2 remaining Kings (2 / 44 = 4.545%). AA wins 42 / 44 = 95.455%
        const heroAA = parseHand(['As', 'Ah']);
        const oppKK = [parseHand(['Ks', 'Kh'])];
        const turnBoard = parseHand(['Qs', 'Jd', '2c', '3h']);

        const resTurnExact = runSimulation({
            heroCards: heroAA,
            opponentCards: oppKK,
            numPlayers: 2,
            communityCards: turnBoard,
            burnCards: true
        });

        suite.assertEqual(resTurnExact.isExact, true, 'Turn with known hands triggers 100% exact enumeration');
        suite.assertEqual(resTurnExact.iterations, 44, 'Turn exact enumeration evaluates exactly 44 river runouts');
        suite.assertCloseTo(resTurnExact.hero.winPct, 95.45, 0.01, 'Hero win % on turn is exactly 95.45% (42/44)');
        suite.assertCloseTo(resTurnExact.hero.lossPct, 4.55, 0.01, 'Hero loss % on turn is exactly 4.55% (2/44)');
        suite.assertEqual(resTurnExact.hero.tiePct, 0, 'No ties possible in this specific runout');

        // Exact River Enumeration: 5 board cards, known opponent -> 1 combo (100% deterministic)
        const riverBoardWin = parseHand(['Qs', 'Jd', '2c', '3h', '4s']);
        const resRiverExact = runSimulation({
            heroCards: heroAA,
            opponentCards: oppKK,
            numPlayers: 2,
            communityCards: riverBoardWin,
            burnCards: true
        });
        suite.assertEqual(resRiverExact.isExact, true, 'River with known hands triggers exact calculation');
        suite.assertEqual(resRiverExact.iterations, 1, 'River evaluates exactly 1 showdown combination');
        suite.assertEqual(resRiverExact.hero.winPct, 100, 'Hero wins 100% on river when ahead');

        // Exact River Enumeration: Split Pot (both hold AK on board with no flush/straight improvement)
        const heroAK = parseHand(['As', 'Kd']);
        const oppAK = [parseHand(['Ah', 'Kc'])];
        const riverBoardSplit = parseHand(['2s', '3d', '7c', '8h', '9s']);
        const resRiverSplit = runSimulation({
            heroCards: heroAK,
            opponentCards: oppAK,
            numPlayers: 2,
            communityCards: riverBoardSplit,
            burnCards: true
        });
        suite.assertEqual(resRiverSplit.hero.tiePct, 100, 'Identical holdings on blank board result in 100% split pot (tie)');
        suite.assertEqual(resRiverSplit.hero.winPct, 0, 'Neither player wins outright on chopped pot');

        // Exact River Enumeration: 1 unknown opponent (45 cards left -> 45 * 44 / 2 = 990 combos)
        const resRiverUnknownOpp = runSimulation({
            heroCards: heroAA,
            opponentCards: [[]],
            numPlayers: 2,
            communityCards: riverBoardWin,
            burnCards: true
        });
        suite.assertEqual(resRiverUnknownOpp.isExact, true, 'River with 1 unknown opponent triggers exact enumeration');
        suite.assertEqual(resRiverUnknownOpp.iterations, 990, 'Evaluates all 990 combinations (45 C 2)');

        suite.section('Simulation: Monte Carlo Accuracy & Game Settings');

        // Test 1: AA vs KK Pre-Flop Heads-Up (exact over all 1,712,304 boards: AA wins 82.36%, ties 0.54%)
        const simHeadsUp = runSimulation({
            heroCards: heroAA,
            opponentCards: oppKK,
            numPlayers: 2,
            iterations: 5000,
            burnCards: true
        });
        suite.assertCloseTo(simHeadsUp.hero.winPct, 82.36, 2.0, 'AA vs KK Heads-Up win rate is 82.36% (exact) ±2%');
        suite.assert(simHeadsUp.hero.tiePct < 2.0, 'AA vs KK tie rate is low (< 2%)');

        // Test 2: AA in 10-Player Full Ring (Classical poker theory: AA has ~31-32% equity)
        const sim10Player = runSimulation({
            heroCards: heroAA,
            numPlayers: 10,
            iterations: 5000,
            burnCards: true
        });
        suite.assertCloseTo(sim10Player.hero.equityPct, 31.5, 2.0, 'AA in 10-Player Full Ring equity is ~31.5% ±2%');

        // Test 3: Classic Coin Flip (AKs vs QQ)
        // AK suited vs QQ pre-flop is ~46% vs ~54% equity
        const heroAKs = parseHand(['As', 'Ks']);
        const oppQQ = [parseHand(['Qh', 'Qd'])];
        const simCoinFlip = runSimulation({
            heroCards: heroAKs,
            opponentCards: oppQQ,
            numPlayers: 2,
            iterations: 5000,
            burnCards: true
        });
        suite.assertCloseTo(simCoinFlip.hero.equityPct, 46.0, 3.0, 'AKs vs QQ classic coin flip equity is ~46% ±3%');

        // Test 4: Burn cards toggle consistency (both burnCards=true and burnCards=false execute cleanly)
        const simNoBurn = runSimulation({
            heroCards: heroAA,
            opponentCards: oppKK,
            numPlayers: 2,
            iterations: 5000,
            burnCards: false
        });
        suite.assertEqual(simNoBurn.iterations, 5000, 'Simulation runs successfully with burnCards disabled');
        suite.assertCloseTo(simNoBurn.hero.winPct, 82.36, 3.0, 'Burn cards toggle preserves unbiased win rate (exact 82.36%)');

        runSimulatorRegressionTests(suite);
        return suite;
    }

    /**
     * Independent brute-force reference: enumerates every runout (and every holding of
     * unknown opponents) and splits each pot evenly among all tied winners.
     * Deliberately shares no code with the simulator's settlement logic.
     */
    function referenceEquity(heroCards, opponents, board) {
        const used = new Set([...heroCards, ...board, ...opponents.flat()]);
        const deck = [];
        for (let c = 0; c < 52; c++) if (!used.has(c)) deck.push(c);

        const players = [heroCards, ...opponents];
        const equity = new Array(players.length).fill(0);
        let total = 0;

        // Choose k cards from deck starting at index `from`, excluding `taken`
        function* combos(k, from, taken) {
            if (k === 0) { yield []; return; }
            for (let i = from; i < deck.length; i++) {
                if (taken.has(deck[i])) continue;
                taken.add(deck[i]);
                for (const rest of combos(k - 1, i + 1, taken)) yield [deck[i], ...rest];
                taken.delete(deck[i]);
            }
        }

        const unknownIdx = players.map((p, i) => (p.length === 0 ? i : -1)).filter(i => i >= 0);
        const needed = 5 - board.length;

        function settle(hands, fullBoard) {
            const scores = hands.map(h => evaluateHand([...h, ...fullBoard]).score);
            const best = Math.max(...scores);
            const winners = scores.filter(s => s === best).length;
            scores.forEach((s, i) => { if (s === best) equity[i] += 1 / winners; });
            total++;
        }

        function dealUnknown(u, hands, taken, fullBoard) {
            if (u === unknownIdx.length) { settle(hands, fullBoard); return; }
            for (const hole of combos(2, 0, taken)) {
                hole.forEach(c => taken.add(c));
                const next = hands.slice();
                next[unknownIdx[u]] = hole;
                dealUnknown(u + 1, next, taken, fullBoard);
                hole.forEach(c => taken.delete(c));
            }
        }

        for (const runout of combos(needed, 0, new Set())) {
            const taken = new Set(runout);
            dealUnknown(0, players, taken, [...board, ...runout]);
        }

        return { equityPct: equity.map(e => (e / total) * 100), total };
    }

    function runSimulatorRegressionTests(suite) {
        const sumEquity = (res) => res.hero.equityPct + res.opponents.reduce((a, o) => a + o.equityPct, 0);

        suite.section('Simulation: Multi-Way Split Pots (equity = 1/N share)');

        // Broadway on board, everybody plays the board: 3-way chop -> 33.33% each
        const chop3 = runSimulation({
            heroCards: parseHand(['2c', '3d']),
            opponentCards: [parseHand(['2d', '3c']), parseHand(['2h', '4c'])],
            numPlayers: 3,
            communityCards: parseHand(['As', 'Ks', 'Qd', 'Jc', 'Th'])
        });
        suite.assertCloseTo(chop3.hero.equityPct, 100 / 3, 1e-9, '3-way chop: Hero equity is 33.33%');
        chop3.opponents.forEach((o, i) => suite.assertCloseTo(o.equityPct, 100 / 3, 1e-9, `3-way chop: Opponent ${i + 1} equity is 33.33%`));
        suite.assertEqual(chop3.hero.tiePct, 100, '3-way chop: Hero tie % is 100%');
        suite.assertCloseTo(sumEquity(chop3), 100, 1e-9, '3-way chop: equities sum to exactly 100%');

        // 4-way chop -> 25% each
        const chop4 = runSimulation({
            heroCards: parseHand(['2c', '3d']),
            opponentCards: [parseHand(['2d', '3c']), parseHand(['2h', '4c']), parseHand(['3h', '4d'])],
            numPlayers: 4,
            communityCards: parseHand(['As', 'Ks', 'Qd', 'Jc', 'Th'])
        });
        suite.assertCloseTo(chop4.hero.equityPct, 25, 1e-9, '4-way chop: Hero equity is 25%');

        // Hero splits with one opponent, the third player loses -> 50 / 50 / 0
        const partial = runSimulation({
            heroCards: parseHand(['Ah', '3d']),
            opponentCards: [parseHand(['Ad', '4c']), parseHand(['Kd', 'Qc'])],
            numPlayers: 3,
            communityCards: parseHand(['As', '9s', '7d', '5c', '2h'])
        });
        suite.assertCloseTo(partial.hero.equityPct, 50, 1e-9, 'Hero chops with 1 of 2 opponents: 50%');
        suite.assertCloseTo(partial.opponents[0].equityPct, 50, 1e-9, 'Chopping opponent: 50%');
        suite.assertCloseTo(partial.opponents[1].equityPct, 0, 1e-9, 'Losing opponent: 0%');

        // Two opponents chop, Hero loses -> 0 / 50 / 50
        const heroOut = runSimulation({
            heroCards: parseHand(['Kd', 'Qc']),
            opponentCards: [parseHand(['Ah', '3d']), parseHand(['Ad', '4c'])],
            numPlayers: 3,
            communityCards: parseHand(['As', '9s', '7d', '5c', '2h'])
        });
        suite.assertEqual(heroOut.hero.equityPct, 0, 'Hero loses while two opponents chop: 0%');
        suite.assertCloseTo(heroOut.opponents[0].equityPct, 50, 1e-9, 'First chopping opponent: 50%');
        suite.assertCloseTo(heroOut.opponents[1].equityPct, 50, 1e-9, 'Second chopping opponent: 50%');

        suite.section('Simulation: Exact Enumeration vs Brute-Force Reference');

        // 3-way on the turn with frequent splits (straight on board possible)
        const turnHero = parseHand(['Ah', '3d']);
        const turnOpps = [parseHand(['Ad', '4c']), parseHand(['Kd', 'Qc'])];
        const turnBoard = parseHand(['9s', '8h', '7d', '6c']);
        const exactTurn = runSimulation({ heroCards: turnHero, opponentCards: turnOpps, numPlayers: 3, communityCards: turnBoard });
        const refTurn = referenceEquity(turnHero, turnOpps, turnBoard);
        suite.assertEqual(exactTurn.isExact, true, '3-way turn with known hands uses exact enumeration');
        suite.assertCloseTo(exactTurn.hero.equityPct, refTurn.equityPct[0], 1e-9, '3-way turn: Hero equity matches reference');
        suite.assertCloseTo(exactTurn.opponents[0].equityPct, refTurn.equityPct[1], 1e-9, '3-way turn: Opponent 1 equity matches reference');
        suite.assertCloseTo(exactTurn.opponents[1].equityPct, refTurn.equityPct[2], 1e-9, '3-way turn: Opponent 2 equity matches reference');
        suite.assertCloseTo(sumEquity(exactTurn), 100, 1e-9, '3-way turn: equities sum to exactly 100%');

        // River vs 1 unknown opponent (990 holdings)
        const rvHero = parseHand(['Ks', 'Qs']);
        const rvBoard = parseHand(['Kd', '9s', '7d', '5c', '2s']);
        const exactRiver = runSimulation({ heroCards: rvHero, opponentCards: [[]], numPlayers: 2, communityCards: rvBoard });
        const refRiver = referenceEquity(rvHero, [[]], rvBoard);
        suite.assertEqual(refRiver.total, 990, 'Reference enumerates 990 opponent holdings on the river');
        suite.assertCloseTo(exactRiver.hero.equityPct, refRiver.equityPct[0], 1e-9, 'River vs unknown hand: Hero equity matches reference');
        suite.assertCloseTo(exactRiver.opponents[0].equityPct, refRiver.equityPct[1], 1e-9, 'River vs unknown hand: Opponent equity matches reference');

        // Flop with every hand known: all C(45,2) = 990 turn/river runouts (3 players -> C(43,2) = 903)
        const exFlopHero = parseHand(['Jh', 'Td']);
        const exFlopOpps = [parseHand(['Js', 'Tc']), parseHand(['As', '2s'])];
        const exFlopBoard = parseHand(['9s', '8c', '3s']);
        const exFlop = runSimulation({ heroCards: exFlopHero, opponentCards: exFlopOpps, numPlayers: 3, communityCards: exFlopBoard });
        const refExFlop = referenceEquity(exFlopHero, exFlopOpps, exFlopBoard);
        suite.assertEqual(exFlop.isExact, true, 'Flop with all hands known uses exact enumeration');
        suite.assertEqual(exFlop.iterations, 903, 'Flop 3-way exact evaluates C(43,2) = 903 runouts');
        [exFlop.hero, ...exFlop.opponents].forEach((p, i) =>
            suite.assertCloseTo(p.equityPct, refExFlop.equityPct[i], 1e-9, `Flop 3-way exact: player ${i + 1} equity matches reference`));
        const distTotal = Object.values(exFlop.hero.handDistribution).reduce((a, d) => a + d.count, 0);
        suite.assertEqual(distTotal, 903, 'Flop exact: hand distribution counts every runout once');

        // Turn heads-up vs a random hand: 46 rivers x C(45,2) = 45,540 showdowns
        const exTuHero = parseHand(['Ah', 'Kh']);
        const exTuBoard = parseHand(['Qh', '7h', '2c', '9d']);
        const exTu = runSimulation({ heroCards: exTuHero, opponentCards: [[]], numPlayers: 2, communityCards: exTuBoard });
        const refExTu = referenceEquity(exTuHero, [[]], exTuBoard);
        suite.assertEqual(exTu.isExact, true, 'Turn vs one random hand uses exact enumeration');
        suite.assertEqual(exTu.iterations, 45540, 'Turn vs random hand evaluates 46 x 990 = 45,540 showdowns');
        suite.assertCloseTo(exTu.hero.equityPct, refExTu.equityPct[0], 1e-9, 'Turn vs random hand: Hero equity matches reference');
        suite.assertCloseTo(exTu.opponents[0].equityPct, refExTu.equityPct[1], 1e-9, 'Turn vs random hand: Opponent equity matches reference');

        // Flop heads-up vs a random hand: 1,081 runouts x 990 holdings = 1,070,190 showdowns.
        // Reference: every turn card is equally likely, so the flop equity is the plain average of
        // the exact turn equities (a different enumeration path: one card to come, not two).
        const exFlopHu = runSimulation({ heroCards: exTuHero, opponentCards: [[]], numPlayers: 2, communityCards: exTuBoard.slice(0, 3) });
        suite.assertEqual(exFlopHu.isExact, true, 'Flop vs one random hand uses exact enumeration');
        suite.assertEqual(exFlopHu.iterations, 1070190, 'Flop vs random hand evaluates C(47,2) x C(45,2) = 1,070,190 showdowns');
        suite.assertEqual(exFlopHu.hero.equityMarginPct, 0, 'Exact result has no margin of error');
        const flopUsed = new Set([...exTuHero, ...exTuBoard.slice(0, 3)]);
        const turnCards = Array.from({ length: 52 }, (_, i) => i).filter(c => !flopUsed.has(c));
        let turnAvg = 0;
        const progress = [];
        turnCards.forEach(t => {
            turnAvg += runSimulation({ heroCards: exTuHero, opponentCards: [[]], numPlayers: 2, communityCards: [...exTuBoard.slice(0, 3), t] }).hero.equityPct / turnCards.length;
        });
        suite.assertCloseTo(exFlopHu.hero.equityPct, turnAvg, 1e-9, 'Flop vs random hand: equity equals the average of the 47 exact turn equities');
        runSimulation({ heroCards: exTuHero, opponentCards: [[]], numPlayers: 2, communityCards: exTuBoard.slice(0, 3) }, f => progress.push(f));
        suite.assert(progress.length >= 5 && progress.every((f, i) => f > 0 && f < 1 && (i === 0 || f > progress[i - 1])),
            `Exact enumeration reports rising progress (${progress.length} updates)`);

        // Not cheap enough to enumerate: these must stay Monte Carlo
        suite.assertEqual(runSimulation({ heroCards: exTuHero, opponentCards: [[], []], numPlayers: 3, communityCards: exTuBoard.slice(0, 3), iterations: 200 }).isExact,
            false, 'Flop vs two random hands stays Monte Carlo (~480M showdowns)');
        suite.assertEqual(runSimulation({ heroCards: exTuHero, opponentCards: [[], []], numPlayers: 3, communityCards: exTuBoard, iterations: 200 }).isExact,
            false, 'Turn vs two random hands stays Monte Carlo');
        suite.assertEqual(runSimulation({ heroCards: exTuHero, opponentCards: [parseHand(['Ks', 'Kd'])], numPlayers: 2, iterations: 200 }).isExact,
            false, 'Pre-flop with known hands stays Monte Carlo (1.7M runouts)');

        suite.section('Simulation: Monte Carlo vs Brute-Force Reference');
        // Tolerance = 4 standard errors of a proportion at 20,000 trials (~1.4%): a correct
        // engine fails this less than once in ~15,000 runs; a biased dealer fails it reliably.
        const MC_ITERS = 20000;
        const tol = 4 * Math.sqrt(0.25 / MC_ITERS) * 100;

        // Flop, 3 known hands (990 runouts) - exercises turn+river dealing and 3-way splits
        const flopHero = parseHand(['Jh', 'Td']);
        const flopOpps = [parseHand(['Js', 'Tc']), parseHand(['As', '2s'])];
        const flopBoard = parseHand(['9s', '8c', '3s']);
        const refFlop = referenceEquity(flopHero, flopOpps, flopBoard);
        const mcFlop = runSimulation({ heroCards: flopHero, opponentCards: flopOpps, numPlayers: 3, communityCards: flopBoard, iterations: MC_ITERS, exactEnumeration: false });
        suite.assertEqual(mcFlop.isExact, false, 'exactEnumeration: false forces Monte Carlo');
        suite.assertCloseTo(mcFlop.hero.equityPct, refFlop.equityPct[0], tol, `Flop 3-way MC: Hero equity within ${tol.toFixed(2)}% of exact`);
        suite.assertCloseTo(mcFlop.opponents[0].equityPct, refFlop.equityPct[1], tol, 'Flop 3-way MC: chopping opponent equity within tolerance of exact');
        suite.assertCloseTo(mcFlop.opponents[1].equityPct, refFlop.equityPct[2], tol, 'Flop 3-way MC: flush-draw opponent equity within tolerance of exact');
        suite.assertCloseTo(sumEquity(mcFlop), 100, 1e-6, 'Flop 3-way MC: equities sum to 100%');

        // Turn vs 1 unknown opponent (46 rivers x 990 holdings) - exercises random hole-card dealing
        const tuHero = parseHand(['Ah', 'Kh']);
        const tuBoard = parseHand(['Qh', '7h', '2c', '9d']);
        const refTuUnknown = referenceEquity(tuHero, [[]], tuBoard);
        const mcTuUnknown = runSimulation({ heroCards: tuHero, opponentCards: [[]], numPlayers: 2, communityCards: tuBoard, iterations: MC_ITERS, exactEnumeration: false });
        suite.assertCloseTo(mcTuUnknown.hero.equityPct, refTuUnknown.equityPct[0], tol, 'Turn vs unknown hand MC: Hero equity within tolerance of exact');

        // Opponent with one known card (other card random)
        const halfHero = parseHand(['Qs', 'Qd']);
        const halfOpp = [parseHand(['Ah'])];
        const halfBoard = parseHand(['Ks', '8d', '4c', '2h']);
        // Reference: enumerate the opponent's unknown second card and the river
        const halfUsed = new Set([...halfHero, ...halfOpp[0], ...halfBoard]);
        const halfDeck = Array.from({ length: 52 }, (_, i) => i).filter(c => !halfUsed.has(c));
        let halfShare = 0, halfTotal = 0;
        for (const second of halfDeck) {
            const r = referenceEquity(halfHero, [[halfOpp[0][0], second]], halfBoard);
            halfShare += r.equityPct[0] * r.total; halfTotal += r.total;
        }
        const mcHalf = runSimulation({ heroCards: halfHero, opponentCards: halfOpp, numPlayers: 2, communityCards: halfBoard, iterations: MC_ITERS, exactEnumeration: false });
        suite.assertCloseTo(mcHalf.hero.equityPct, halfShare / halfTotal, tol, 'Opponent with 1 known card: MC Hero equity within tolerance of exact');
        const exHalf = runSimulation({ heroCards: halfHero, opponentCards: halfOpp, numPlayers: 2, communityCards: halfBoard });
        suite.assertEqual(exHalf.isExact, true, 'Heads-up, opponent with 1 known card: exact enumeration');
        suite.assertEqual(exHalf.iterations, 45 * 44, 'Opponent with 1 known card on the turn: 45 rivers x 44 second cards');
        suite.assertCloseTo(exHalf.hero.equityPct, halfShare / halfTotal, 1e-9, 'Opponent with 1 known card: exact equity matches reference');

        suite.section('Simulation: Margin of Error');

        // Heads-up a runout's share is 1 (win), 1/2 (split) or 0, so the variance is win + tie/4 - p^2;
        // with no splits this is the textbook 1.96 x sqrt(p(1 - p) / N)
        const hu = mcTuUnknown.hero;
        const p = hu.equityPct / 100;
        const huVariance = hu.winPct / 100 + hu.tiePct / 400 - p * p;
        suite.assertCloseTo(hu.equityMarginPct, 1.96 * Math.sqrt(huVariance / MC_ITERS) * 100, 1e-9,
            `Monte Carlo margin = 1.96 x standard error of the pot share (${hu.equityMarginPct.toFixed(3)}%)`);
        suite.assert(hu.equityMarginPct <= 1.96 * Math.sqrt(0.25 / MC_ITERS) * 100 + 1e-12, 'Margin never exceeds the p = 50% worst case');
        // Royal flush on the board: every deal is a 50/50 split, so the equity has no variance
        const chop = runSimulation({ heroCards: parseHand(['2c', '3d']), opponentCards: [[]], numPlayers: 2,
            communityCards: parseHand(['As', 'Ks', 'Qs', 'Js', 'Ts']), iterations: 2000, exactEnumeration: false });
        suite.assertEqual(chop.hero.equityMarginPct, 0, 'A guaranteed split pot has a zero margin of error (split shares are counted, not wins)');
        const big = runSimulation({ heroCards: parseHand(['Ah', 'Kh']), numPlayers: 6, iterations: 50000 });
        suite.assert(big.hero.equityMarginPct > 0 && big.hero.equityMarginPct <= 0.44,
            `50,000 trials: margin within ±0.44% (Got: ±${big.hero.equityMarginPct.toFixed(3)}%)`);

        suite.section('Simulation: Invariants');

        const ring = runSimulation({ heroCards: parseHand(['7c', '2d']), numPlayers: 9, iterations: 3000 });
        suite.assertCloseTo(sumEquity(ring), 100, 1e-6, '9-player MC: all equities sum to 100%');
        suite.assertCloseTo(ring.hero.winPct + ring.hero.tiePct + ring.hero.lossPct, 100, 1e-9, 'Win + tie + loss = 100%');
        const distSum = Object.values(ring.hero.handDistribution).reduce((a, d) => a + d.pct, 0);
        suite.assertCloseTo(distSum, 100, 1e-9, 'Hero hand distribution sums to 100%');
        suite.assert(ring.hero.equityPct >= ring.hero.winPct && ring.hero.equityPct <= ring.hero.winPct + ring.hero.tiePct,
            'Equity lies between win % and win % + tie %');
    }

    return { name: 'Simulation Engine', run: runSimulatorTests };
});
