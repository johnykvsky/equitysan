/**
 * Table Logic & Randomness Unit Tests
 * Board assembly, simulation planning, share links, pot odds and RNG uniformity.
 */

(function (factory) {
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = factory(require);
        if (require.main === module) require('./helpers').runStandalone(module.exports);
    } else {
        window.EquitysanTestSuites.push(factory(window.browserRequire));
    }
})(function (require) {
    const {
        collectBoard, planSimulations, buildShareHash, parseShareHash, computePotOdds, emptyBoard,
        normalizeExclusions, effectiveBoard, exclusionControls, swapHeroWithOpponent
    } = require('../js/tableLogic');
    const { runSimulation } = require('../js/simulator');
    const slots = require('../js/slots');
    const { secureRandomInt, secureShuffle } = require('../js/random');
    const { parseHand } = require('./helpers');

    const id = (code) => parseHand([code])[0];

    function board({ flop = [null, null, null], turn = null, river = null } = {}) {
        const toId = (c) => (c === null ? null : id(c));
        return { flop: flop.map(toId), turn: [toId(turn)], river: [toId(river)] };
    }

    function table(overrides = {}) {
        return {
            heroCards: parseHand(['As', 'Kd']),
            boardCards: emptyBoard(),
            opponentCards: [[null, null]],
            numPlayers: 2,
            burnCards: true,
            iterations: 1000,
            ...overrides
        };
    }

    function runTableLogicTests(suite) {
        const keys = (plan) => plan.jobs.map(j => j.key).join(',');
        const boardOf = (plan, key) => plan.jobs.find(j => j.key === key).params.communityCards.length;

        suite.section('Table Logic: Board Assembly (unfinished streets)');

        const full = collectBoard(board({ flop: ['9s', '7c', '2d'], turn: 'Kh' }));
        suite.assertEqual(full.known.length, 4, 'Flop + turn: 4 known cards');
        suite.assertEqual(full.isCleanStreet, true, 'Flop + turn is a clean street');

        const partialFlop = collectBoard(board({ flop: ['9s', '7c', null] }));
        suite.assertEqual(partialFlop.known.length, 2, '2 flop cards are known cards');
        suite.assertEqual(partialFlop.street.length, 0, '2 flop cards do not form a street');
        suite.assertEqual(partialFlop.isCleanStreet, false, '2 flop cards is an unfinished street');

        const turnOnly = collectBoard(board({ turn: 'Kh' }));
        suite.assertEqual(turnOnly.known.length, 1, 'Turn card without flop is still a known card');
        suite.assertEqual(turnOnly.isCleanStreet, false, 'Turn without flop is an unfinished street');

        const gap = collectBoard(board({ flop: ['9s', '7c', '2d'], river: 'Kh' }));
        suite.assertEqual(gap.street.length, 3, 'Flop + river (no turn): street is the flop');
        suite.assertEqual(gap.known.length, 4, 'Flop + river (no turn): all 4 cards known');

        suite.section('Table Logic: Simulation Planning');

        suite.assertEqual(planSimulations(table({ heroCards: [id('As'), null] })), null, 'No plan without 2 hero cards');

        const pre = planSimulations(table());
        suite.assertEqual(keys(pre), 'current', 'Pre-flop: only the current job');
        suite.assertEqual(pre.currentSlot, 'preFlop', 'Pre-flop result fills the pre-flop slot');

        const flop = planSimulations(table({ boardCards: board({ flop: ['9s', '7c', '2d'] }) }));
        suite.assertEqual(keys(flop), 'current,preFlop', 'Flop: current + pre-flop baseline');
        suite.assertEqual(flop.currentSlot, 'preTurn', 'Flop result fills the flop slot');

        const river = planSimulations(table({ boardCards: board({ flop: ['9s', '7c', '2d'], turn: 'Kh', river: '3c' }) }));
        suite.assertEqual(keys(river), 'current,preFlop,preTurn,preRiver', 'River: current + 3 baselines, current first');
        suite.assertEqual(boardOf(river, 'preTurn'), 3, 'Flop baseline uses 3 board cards');
        suite.assertEqual(boardOf(river, 'preRiver'), 4, 'Turn baseline uses 4 board cards');
        suite.assertEqual(river.currentSlot, 'river', 'River result fills the river slot');

        const unfinished = planSimulations(table({ boardCards: board({ flop: ['9s', '7c', null], turn: 'Kh' }) }));
        suite.assertEqual(boardOf(unfinished, 'current'), 3, 'Unfinished street: all 3 known cards are on the simulated board');
        suite.assertEqual(unfinished.currentSlot, null, 'Unfinished street result does not overwrite a street slot');
        suite.assertEqual(keys(unfinished), 'current,preFlop', 'Unfinished street: pre-flop baseline only');

        const flopRiver = planSimulations(table({ boardCards: board({ flop: ['9s', '7c', '2d'], river: 'Kh' }) }));
        suite.assertEqual(boardOf(flopRiver, 'current'), 4, 'Flop + river: current job uses all 4 cards');
        suite.assertEqual(keys(flopRiver), 'current,preFlop,preTurn', 'Flop + river: flop baseline is computed separately');

        const opps = planSimulations(table({
            numPlayers: 3,
            opponentCards: [[id('Qs'), null], [null, null], [id('2c'), id('2h')]]
        }));
        const oppParams = opps.jobs[0].params.opponentCards;
        suite.assertEqual(oppParams.length, 2, 'Opponent list trimmed to numPlayers - 1');
        suite.assertEqual(oppParams[0].length, 1, 'Empty opponent slots are dropped (1 known card kept)');

        // A card on an unfinished street must play: Hero AA + two Aces on a 2-card flop = quads every time
        const quads = planSimulations(table({ heroCards: parseHand(['As', 'Ah']), boardCards: board({ flop: ['Ad', 'Ac', null] }) }));
        const quadsRes = runSimulation(quads.jobs[0].params);
        suite.assertEqual(quadsRes.hero.handDistribution[8].pct + quadsRes.hero.handDistribution[9].pct, 100,
            'Cards on an unfinished street play: AA + Ad Ac gives quads (or better) in 100% of runouts');

        suite.section('Table Logic: Share Links');

        const shareState = {
            heroCards: parseHand(['As', 'Kd']),
            boardCards: board({ flop: ['9s', '7c', '2d'], turn: 'Th' }),
            opponentCards: [[id('Qh'), id('Qc')], [null, null], [id('5s'), null]],
            numPlayers: 4,
            pot: '100',
            call: '25'
        };
        const hash = buildShareHash(shareState);
        const back = parseShareHash(hash);
        suite.assertEqual(hash, '#hero=As,Kd&board=9s,7c,2d,10h&opp0=Qh,Qc&opp2=5s,&p=4&pot=100&call=25', 'Share hash is encoded as expected');
        suite.assertEqual(JSON.stringify(back.heroCards), JSON.stringify(shareState.heroCards), 'Round trip: hero cards');
        suite.assertEqual(JSON.stringify(back.boardCards), JSON.stringify(shareState.boardCards), 'Round trip: board cards');
        suite.assertEqual(JSON.stringify(back.opponentCards), JSON.stringify(shareState.opponentCards), 'Round trip: opponent cards');
        suite.assertEqual(back.numPlayers, 4, 'Round trip: player count');
        suite.assertEqual(back.pot + '/' + back.call, '100/25', 'Round trip: pot and call');
        suite.assertEqual(back.rejected.length, 0, 'Round trip: nothing rejected');

        const gapHash = buildShareHash({ ...shareState, boardCards: board({ turn: 'Kh' }), opponentCards: [], numPlayers: 6, pot: '', call: '' });
        suite.assertEqual(gapHash, '#hero=As,Kd&board=,,,Kh', 'Turn without flop keeps its position in the link');
        suite.assertEqual(parseShareHash(gapHash).boardCards.turn[0], id('Kh'), 'Turn without flop round-trips to the turn slot');

        const noCards = { ...shareState, heroCards: [null, null], boardCards: emptyBoard(), opponentCards: [[null, null], [null, null], [null, null]] };
        suite.assertEqual(buildShareHash(noCards), '', 'No cards anywhere: empty hash (even with players/pot set)');

        // Every combination of who has cards must survive a round trip
        const roundTrip = (state, label) => {
            const back = parseShareHash(buildShareHash(state));
            const seats = state.numPlayers - 1;
            const expectedOpps = Array.from({ length: seats }, (_, i) => state.opponentCards[i] || [null, null]);
            suite.assertEqual(back.numPlayers, state.numPlayers, `${label}: player count`);
            suite.assertEqual(JSON.stringify(back.heroCards), JSON.stringify(state.heroCards), `${label}: hero cards`);
            suite.assertEqual(JSON.stringify(back.boardCards), JSON.stringify(state.boardCards), `${label}: board cards`);
            suite.assertEqual(JSON.stringify(back.opponentCards), JSON.stringify(expectedOpps), `${label}: every opponent seat`);
            suite.assertEqual(back.rejected.length, 0, `${label}: nothing rejected`);
        };
        const seatsWith = (numPlayers, hands) => Array.from({ length: numPlayers - 1 }, (_, i) => hands[i] || [null, null]);

        // 7 players: Hero + 3 opponents with cards (one full, two half-filled, incl. the last seat), 3 random seats
        const sevenPlayers = {
            heroCards: parseHand(['As', 'Kd']),
            boardCards: board({ flop: ['9s', '7c', '2d'], turn: 'Th', river: '3c' }),
            opponentCards: seatsWith(7, { 0: parseHand(['Qh', 'Qc']), 2: [id('5s'), null], 5: [null, id('Jd')] }),
            numPlayers: 7, exclusions: { flop: false, turn: false, river: true }, pot: '100', call: '25'
        };
        const sevenHash = buildShareHash(sevenPlayers);
        suite.assertEqual(sevenHash, '#hero=As,Kd&board=9s,7c,2d,10h,3c&opp0=Qh,Qc&opp2=5s,&opp5=,Jd&p=7&ex=river&pot=100&call=25',
            '7 players, Hero + 3 opponents: hash lists only seats with cards, plus p=7');
        roundTrip(sevenPlayers, '7 players, Hero + 3 opponents');
        const sevenBack = parseShareHash(sevenHash);
        suite.assertEqual(sevenBack.opponentCards.length, 6, '7 players: 6 opponent seats restored (random seats stay random)');
        suite.assertEqual(JSON.stringify(sevenBack.exclusions), JSON.stringify(sevenPlayers.exclusions), '7 players: exclusions restored');
        suite.assertEqual(sevenBack.pot + '/' + sevenBack.call, '100/25', '7 players: pot and call restored');

        roundTrip({ ...sevenPlayers, numPlayers: 6, opponentCards: seatsWith(6, { 4: parseHand(['Qh', 'Qc']) }) },
            '6 players (default, no p=), last seat');
        suite.assertEqual(buildShareHash({ ...sevenPlayers, numPlayers: 6, opponentCards: seatsWith(6, {}) }).includes('p='), false,
            'Default 6 players: p= left out');
        roundTrip({ ...sevenPlayers, numPlayers: 10, opponentCards: seatsWith(10, { 0: parseHand(['Qh', 'Qc']), 8: parseHand(['4d', '4c']) }) },
            '10 players, first and last seat');
        roundTrip({ ...sevenPlayers, numPlayers: 2, opponentCards: seatsWith(2, { 0: parseHand(['Qh', 'Qc']) }) }, 'Heads-up');
        roundTrip({ ...sevenPlayers, heroCards: [id('As'), null] }, 'Hero with only card 1');
        roundTrip({ ...sevenPlayers, heroCards: [null, id('Kd')] }, 'Hero with only card 2');
        roundTrip({ ...sevenPlayers, heroCards: [null, null] }, 'No hero cards, board and opponents set');
        roundTrip({ ...sevenPlayers, heroCards: [null, null], boardCards: emptyBoard(), opponentCards: seatsWith(7, { 3: parseHand(['Qh', 'Qc']) }) },
            'Only one opponent has cards');

        // Seats the table does not have (e.g. after editing p= by hand)
        const extraSeat = parseShareHash('#hero=As,Kd&p=3&opp1=Qh,Qc&opp5=7c,2d');
        suite.assertEqual(extraSeat.opponentCards.length, 2, 'p=3: 2 opponent seats');
        suite.assertEqual(JSON.stringify(extraSeat.opponentCards[1]), JSON.stringify(parseHand(['Qh', 'Qc'])), 'p=3: last real seat kept');
        suite.assertEqual(extraSeat.rejected.join(), '7c,2d', 'Cards for a seat beyond the player count are reported');
        suite.assertEqual(buildShareHash({ ...sevenPlayers, numPlayers: 3 }).includes('opp5'), false,
            'Seats beyond the player count are never written into a link');

        const legacy = parseShareHash('#hero=As,Kd&board=9s,7c,2d');
        suite.assertEqual(legacy.boardCards.flop[2], id('2d'), 'Links in the old format still load');
        suite.assertEqual(legacy.numPlayers, 6, 'Missing p= means the default 6 players');

        const dupHero = parseShareHash('#hero=As,As');
        suite.assertEqual(dupHero.heroCards[1], null, 'Duplicate hero card is dropped');
        suite.assertEqual(dupHero.rejected.join(), 'As', 'Duplicate hero card is reported');

        const dupAcross = parseShareHash('#hero=As,Kd&board=Kd,7c,2d&opp0=7c,Qh');
        suite.assertEqual(dupAcross.boardCards.flop[0], null, 'Board card already held by Hero is dropped');
        suite.assertEqual(dupAcross.opponentCards[0][0], null, 'Opponent card already on the board is dropped');
        suite.assertEqual(dupAcross.opponentCards[0][1], id('Qh'), 'Valid opponent card is kept');
        suite.assertEqual(dupAcross.rejected.length, 2, 'Both duplicates are reported');

        const junk = parseShareHash('#hero=Zz,Kd&p=42&pot=abc&call=-5');
        suite.assertEqual(junk.heroCards[0], null, 'Unreadable card code is dropped');
        suite.assertEqual(junk.rejected.join(), 'p=42,Zz,pot=abc,call=-5', 'Unreadable card code and settings are reported');
        suite.assertEqual(junk.numPlayers, 6, 'Out-of-range player count falls back to 6');
        suite.assertEqual(junk.pot + '|' + junk.call, '|', 'Non-numeric or negative pot/call are ignored');

        const empty = parseShareHash('');
        suite.assertEqual(empty.heroCards[0] === null && empty.opponentCards.length === 5, true,
            'Empty hash gives a fully empty 6-player table (old cards are not kept)');

        suite.section('Table Logic: Excluded Streets');

        const ex = (flop, turn, river) => ({ flop, turn, river });
        const fullBoard = board({ flop: ['9s', '7c', '2d'], turn: 'Kh', river: '3c' });
        const flags = (c) => ['flop', 'turn', 'river'].map(s => (c[s].checked ? 'x' : '-') + (c[s].disabled ? 'D' : 'e')).join(' ');

        suite.assertEqual(JSON.stringify(normalizeExclusions(ex(false, true, false))), JSON.stringify(ex(false, true, true)),
            'Excluding the turn also excludes the river');
        suite.assertEqual(JSON.stringify(normalizeExclusions(ex(true, false, false))), JSON.stringify(ex(true, true, true)),
            'Excluding the flop also excludes turn and river');
        suite.assertEqual(JSON.stringify(normalizeExclusions(undefined)), JSON.stringify(ex(false, false, false)), 'No exclusions by default');

        const noRiver = collectBoard(effectiveBoard(fullBoard, ex(false, false, true)));
        suite.assertEqual(noRiver.street.length + '/' + noRiver.known.length, '4/4', 'Exclude river: board is flop + turn');
        const noTurn = collectBoard(effectiveBoard(fullBoard, ex(false, true, true)));
        suite.assertEqual(noTurn.street.length + '/' + noTurn.known.length, '3/3', 'Exclude turn: board is the flop');
        const noFlop = collectBoard(effectiveBoard(fullBoard, ex(true, true, true)));
        suite.assertEqual(noFlop.known.length, 0, 'Exclude flop: empty board');
        suite.assertEqual(fullBoard.river[0], id('3c'), 'effectiveBoard does not modify the entered board');

        const plan = planSimulations(table({ boardCards: effectiveBoard(fullBoard, ex(false, false, true)) }));
        suite.assertEqual(plan.currentSlot, 'preRiver', 'Exclude river: calculation runs as the turn street');
        suite.assertEqual(plan.jobs[0].params.communityCards.length, 4, 'Exclude river: excluded card is not in the calculation');

        suite.assertEqual(flags(exclusionControls(fullBoard, ex(false, false, false))), '-D -D -e',
            'Full board: only River can be excluded');
        suite.assertEqual(flags(exclusionControls(fullBoard, ex(false, false, true))), '-D -e xe',
            'River excluded: Turn can be excluded, River can be re-included');
        suite.assertEqual(flags(exclusionControls(fullBoard, ex(false, true, true))), '-e xe xD',
            'Turn excluded: Flop can be excluded, River is locked until Turn is re-included');
        suite.assertEqual(flags(exclusionControls(fullBoard, ex(true, true, true))), 'xe xD xD',
            'Flop excluded: only Flop can be re-included');
        const flopOnly = board({ flop: ['9s', '7c', '2d'] });
        suite.assertEqual(flags(exclusionControls(flopOnly, ex(false, false, false))), '-e -D -D',
            'Flop only: Flop can be excluded directly, empty streets cannot');

        suite.section('Table Logic: Make Opponent Hero');

        const swapTable = { heroCards: parseHand(['As', 'Kd']), opponentCards: [[null, null], [id('Qh'), id('Qc')]] };
        swapHeroWithOpponent(swapTable, 1);
        suite.assertEqual(JSON.stringify(swapTable.heroCards), JSON.stringify(parseHand(['Qh', 'Qc'])), 'Opponent cards become Hero cards');
        suite.assertEqual(JSON.stringify(swapTable.opponentCards[1]), JSON.stringify(parseHand(['As', 'Kd'])), 'Hero cards go to that opponent');
        suite.assertEqual(JSON.stringify(swapTable.opponentCards[0]), JSON.stringify([null, null]), 'Other opponents are untouched');

        const exHash = buildShareHash({ ...shareState, exclusions: ex(false, true, true) });
        suite.assertEqual(exHash.includes('&ex=turn'), true, 'Share link stores the first excluded street');
        suite.assertEqual(JSON.stringify(parseShareHash(exHash).exclusions), JSON.stringify(ex(false, true, true)), 'Round trip: exclusions');
        suite.assertEqual(JSON.stringify(parseShareHash('#hero=As,Kd&ex=bogus').exclusions), JSON.stringify(ex(false, false, false)),
            'Unknown ex= value is ignored');

        suite.section('Table Logic: Pot Odds');

        suite.assertEqual(computePotOdds(NaN, 25, 50).valid, false, 'Missing pot is invalid');
        suite.assertEqual(computePotOdds(100, 0, 50).valid, false, 'Zero call is invalid');

        const odds = computePotOdds(100, 25, 50);
        suite.assertCloseTo(odds.ratio, 4, 1e-12, '100 pot / 25 call = 4 : 1');
        suite.assertCloseTo(odds.requiredEquityPct, 20, 1e-12, 'Required equity = 25 / 125 = 20%');
        suite.assertCloseTo(odds.ev, 37.5, 1e-12, 'EV at 50% equity = 0.5 x 125 - 25 = +37.50');
        suite.assertEqual(odds.decision, 'call', '50% equity vs 20% required: call');

        const dead = computePotOdds(100, 25, 0);
        suite.assertEqual(dead.decision, 'fold', 'Drawing dead (0% equity) is a fold, not "no result"');
        suite.assertCloseTo(dead.ev, -25, 1e-12, 'Drawing dead: EV is minus the call');

        suite.assertEqual(computePotOdds(100, 25, null).decision, null, 'No equity result yet: no decision');
        suite.assertEqual(computePotOdds(100, 25, 20).decision, 'call', 'Exactly the required equity: call (break-even)');
        suite.assertEqual(computePotOdds(100, 25, 20).ev, 0, 'Exactly the required equity: EV is exactly 0');

        // Pot 0.2 + call 0.1: required = 1/3. Floating-point noise must not flip the EV sign or the decision.
        const third = computePotOdds(0.2, 0.1, 100 / 3);
        suite.assertEqual(third.ev, 0, 'Break-even with non-representable amounts: EV snaps to 0');
        suite.assertEqual(third.decision, 'call', 'Break-even with non-representable amounts: call');

        // Decision and EV sign always agree, and match the textbook formulas
        let consistent = true;
        for (const [pot, call] of [[100, 25], [37, 13], [0.3, 0.1], [1000, 999], [5, 50]]) {
            for (let eq = 0; eq <= 100; eq += 0.5) {
                const r = computePotOdds(pot, call, eq);
                const req = call / (pot + call) * 100;
                const ev = eq / 100 * (pot + call) - call;
                if (Math.abs(r.requiredEquityPct - req) > 1e-9 || Math.abs(r.ev - ev) > 1e-9 || Math.abs(r.ratio - pot / call) > 1e-12 ||
                    (r.decision === 'call') !== (r.ev >= 0)) consistent = false;
            }
        }
        suite.assert(consistent, 'Ratio, required equity and EV match the formulas; decision always follows the EV sign');

        const bigBet = computePotOdds(150, 100, 35);
        suite.assertCloseTo(bigBet.requiredEquityPct, 40, 1e-12, 'Pot 150 (incl. bet) facing 100: need 100 / 250 = 40%');
        suite.assertEqual(bigBet.decision, 'fold', '35% equity vs 40% required: fold');
        suite.assertCloseTo(bigBet.ev, -12.5, 1e-12, 'EV = 0.35 x 250 - 100 = -12.50');
        suite.assertEqual(computePotOdds(-100, 25, 50).valid, false, 'Negative pot is invalid');
        suite.assertEqual(computePotOdds(Infinity, 25, 50).valid, false, 'Infinite pot is invalid');

        // Monte Carlo margin of error: a decision inside the margin is a close call
        suite.assertEqual(computePotOdds(100, 25, 20.3, 0.4).closeCall, true, '20.3% ±0.4% vs 20% required: close call');
        suite.assertEqual(computePotOdds(100, 25, 19.7, 0.4).closeCall, true, '19.7% ±0.4% vs 20% required: close call');
        suite.assertEqual(computePotOdds(100, 25, 20.5, 0.4).closeCall, false, '20.5% ±0.4% vs 20% required: clear call');
        suite.assertEqual(computePotOdds(100, 25, 20.3, 0).closeCall, false, 'Exact result (no margin) is never a close call');
        suite.assertEqual(computePotOdds(100, 25, 20, 0.4).closeCall, false, 'Exact break-even is reported as break-even, not a close call');
        suite.assertEqual(computePotOdds(100, 25, 19.7, 0.4).decision, 'fold', 'A close call still carries the best-estimate decision');

        suite.section('Table Logic: Card Slot IDs');

        suite.assertEqual(JSON.stringify(slots.parseSlotId('opp-3-1')), JSON.stringify({ kind: 'opp', seat: 3, index: 1 }), 'Parses an opponent slot');
        suite.assertEqual(JSON.stringify(slots.parseSlotId('flop-2')), JSON.stringify({ kind: 'flop', index: 2 }), 'Parses a flop slot');
        suite.assert(['flop-3', 'turn-1', 'hero-2', 'opp-1-2', 'opp--1-0', 'bogus-0', 'hero', '', null].every(id => slots.parseSlotId(id) === null),
            'Rejects malformed or out-of-range slot IDs');
        suite.assertEqual(slots.allSlotIds(2).join(), 'hero-0,hero-1,flop-0,flop-1,flop-2,turn-0,river-0,opp-0-0,opp-0-1,opp-1-0,opp-1-1',
            'Lists every slot for a table with 2 opponents');

        // Labels and titles must match the text the UI showed before the refactor
        const labels = { 'hero-0': 'Card 1', 'hero-1': 'Card 2', 'flop-0': 'Flop 1', 'flop-2': 'Flop 3', 'turn-0': 'Turn', 'river-0': 'River', 'opp-4-0': 'C1', 'opp-4-1': 'C2', 'x': 'Card' };
        suite.assert(Object.entries(labels).every(([id, label]) => slots.slotPlaceholderLabel(id) === label), 'Empty-slot labels are unchanged');
        const titles = { 'hero-1': 'Select Hero Card 2', 'flop-1': 'Select Flop Card 2', 'turn-0': 'Select Turn Card', 'river-0': 'Select River Card', 'opp-2-1': 'Select Opponent 3 Card 2', 'x': 'Select Card' };
        suite.assert(Object.entries(titles).every(([id, title]) => slots.slotPickerTitle(id) === title), 'Card picker titles are unchanged');

        const t = { heroCards: [null, null], boardCards: emptyBoard(), opponentCards: [[null, null], [null, null]] };
        slots.setSlotCard(t, 'hero-1', id('As'));
        slots.setSlotCard(t, 'turn-0', id('Kd'));
        slots.setSlotCard(t, 'opp-1-0', id('2c'));
        suite.assertEqual(t.heroCards[1], id('As'), 'setSlotCard writes a hero card');
        suite.assertEqual(t.boardCards.turn[0], id('Kd'), 'setSlotCard writes the turn');
        suite.assertEqual(t.opponentCards[1][0], id('2c'), 'setSlotCard writes an opponent card');
        suite.assertEqual(slots.getSlotCard(t, 'opp-1-0'), id('2c'), 'getSlotCard reads an opponent card');
        suite.assertEqual(slots.getSlotCard(t, 'opp-7-0'), null, 'getSlotCard returns null for a missing seat');
        suite.assertEqual([...slots.usedCardIds(t)].length, 3, 'usedCardIds lists every card at the table');
        suite.assert(!slots.usedCardIds(t, 'turn-0').has(id('Kd')), 'usedCardIds can ignore the slot being edited');

        suite.section('Share Links: Everything Ignored Is Reported');
        const rejectedIn = (hash) => parseShareHash(hash).rejected.join(' ');
        suite.assertEqual(rejectedIn('#hero=As,Kd&p=12'), 'p=12', 'Player count out of range is reported');
        suite.assertEqual(rejectedIn('#hero=As,Kd&p=abc'), 'p=abc', 'Unreadable player count is reported');
        suite.assertEqual(rejectedIn('#hero=As,Kd,Qc'), 'Qc', 'Third hole card is reported');
        suite.assertEqual(rejectedIn('#hero=As,Kd&board=2c,3c,4c,5d,6d,7d'), '7d', 'Sixth board card is reported');
        suite.assertEqual(rejectedIn('#hero=As,Kd&opp0=Qh,Qc,Qd'), 'Qd', 'Third opponent card is reported');
        suite.assertEqual(rejectedIn('#hero=As,Kd&pot=1,000&call=$25'), 'pot=1,000 call=$25', 'Unreadable amounts are reported');
        suite.assertEqual(rejectedIn('#hero=As,Kd&pot=0x10&call=-5'), 'pot=0x10 call=-5', 'Hex and negative amounts are reported');
        suite.assertEqual(rejectedIn('#hero=As,Kd&ex=foo'), 'ex=foo', 'Unknown street to exclude is reported');
        suite.assertEqual(rejectedIn('#hero=9xs,5foos'), '9xs 5foos', 'Card codes with extra characters are not guessed');
        suite.assertEqual(rejectedIn('#hero=As,&board=Ts,,&p=10&pot=12.50&call=.5&ex=river'), '', 'A valid link reports nothing');
        suite.assertEqual(parseShareHash('#pot=12.50').pot, '12.50', 'Decimal amount is kept');

        suite.section('App Version');
        const { APP_VERSION } = require('../js/version');
        suite.assert(/^\d+\.\d+\.\d+$/.test(APP_VERSION), `APP_VERSION is MAJOR.MINOR.PATCH (Got: ${APP_VERSION})`);

        suite.section('Randomness: Uniformity (chi-square)');

        // Critical values at p = 0.0001: df=5 -> 25.7, df=4 -> 23.5. A correct RNG fails ~1 in 10,000 runs.
        const chiSquare = (counts, expected) => counts.reduce((a, c) => a + ((c - expected) ** 2) / expected, 0);

        const draws = 60000; // spans many refills of the 4096-value pool
        const counts = new Array(6).fill(0);
        for (let i = 0; i < draws; i++) counts[secureRandomInt(6)]++;
        suite.assert(chiSquare(counts, draws / 6) < 25.7, `secureRandomInt(6) is uniform over ${draws} draws (chi-square ${chiSquare(counts, draws / 6).toFixed(2)} < 25.7)`);

        const shuffles = 50000;
        const firstPos = new Array(5).fill(0);
        for (let i = 0; i < shuffles; i++) {
            const arr = secureShuffle([0, 1, 2, 3, 4]);
            firstPos[arr.indexOf(0)]++;
        }
        suite.assert(chiSquare(firstPos, shuffles / 5) < 23.5, `secureShuffle puts each element in each position uniformly (chi-square ${chiSquare(firstPos, shuffles / 5).toFixed(2)} < 23.5)`);

        return suite;
    }

    return { name: 'Table Logic', run: runTableLogicTests };
});
