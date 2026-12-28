/**
 * Pure (DOM-free) table logic used by app.js: board assembly, simulation job planning,
 * share-link encoding/decoding and pot odds. Kept separate so it can be unit tested.
 */

if (typeof require !== 'undefined') {
    var { cardToCode, parseCard } = require('./cards');
}

const DEFAULT_NUM_PLAYERS = 6;

/** Monte Carlo trials per calculation: 95% margin of error at most about ±0.44% (see README). */
const MONTE_CARLO_TRIALS = 50000;

function emptyBoard() {
    return { flop: [null, null, null], turn: [null], river: [null] };
}

/**
 * Splits the entered board into:
 *  - known:  every card on the table (all of them are dead and all of them play)
 *  - street: the cards forming a complete street sequence (flop, then turn, then river)
 *  - isCleanStreet: true when no card sits on an unfinished street
 *    (e.g. 2 flop cards, or a turn card without a full flop)
 */
function collectBoard(boardCards) {
    const { flop, turn, river } = boardCards;
    const known = [...flop, turn[0], river[0]].filter(c => c !== null);
    const street = [];
    if (flop.every(c => c !== null)) {
        street.push(...flop);
        if (turn[0] !== null) {
            street.push(turn[0]);
            if (river[0] !== null) street.push(river[0]);
        }
    }
    return { known, street, isCleanStreet: known.length === street.length };
}

const BOARD_STREETS = ['flop', 'turn', 'river'];

function emptyExclusions() {
    return { flop: false, turn: false, river: false };
}

function streetHasCards(boardCards, street) {
    return boardCards[street].some(c => c !== null);
}

/**
 * Excluding a street also excludes every later one (no turn without a flop, no river
 * without a turn). Returns a new { flop, turn, river } of booleans.
 */
function normalizeExclusions(exclusions) {
    const result = emptyExclusions();
    let excluded = false;
    BOARD_STREETS.forEach(street => {
        excluded = excluded || !!(exclusions && exclusions[street]);
        result[street] = excluded;
    });
    return result;
}

/** The board the calculation sees: excluded streets are treated as not dealt yet. */
function effectiveBoard(boardCards, exclusions) {
    const ex = normalizeExclusions(exclusions);
    const board = emptyBoard();
    BOARD_STREETS.forEach(street => {
        if (!ex[street]) board[street] = [...boardCards[street]];
    });
    return board;
}

/**
 * State of the three "Exclude" checkboxes: { flop, turn, river } of { checked, disabled }.
 * Streets come off in reverse deal order: a street can be excluded only when every later
 * street holding cards is already excluded, and re-included only when the street before it is.
 * An unchecked box for a street without cards is disabled (nothing to exclude).
 */
function exclusionControls(boardCards, exclusions) {
    const ex = normalizeExclusions(exclusions);
    const controls = {};
    BOARD_STREETS.forEach((street, i) => {
        let disabled;
        if (ex[street]) {
            const previous = BOARD_STREETS[i - 1];
            disabled = previous !== undefined && ex[previous];
        } else {
            const laterLive = BOARD_STREETS.slice(i + 1).some(s => streetHasCards(boardCards, s) && !ex[s]);
            disabled = !streetHasCards(boardCards, street) || laterLive;
        }
        controls[street] = { checked: ex[street], disabled };
    });
    return controls;
}

/**
 * Swaps Hero's hole cards with an opponent's: that opponent becomes Hero and Hero's
 * cards go to the opponent seat. Mutates `table`.
 */
function swapHeroWithOpponent(table, seat) {
    const opp = table.opponentCards[seat];
    if (!opp) return;
    const hero = table.heroCards;
    table.heroCards = [opp[0], opp[1]];
    table.opponentCards[seat] = [hero[0], hero[1]];
}

const STREET_SLOT_BY_LENGTH = { 0: 'preFlop', 3: 'preTurn', 4: 'preRiver', 5: 'river' };

/**
 * Plans every simulation needed for the current table.
 * Returns null when Hero has fewer than 2 cards. Otherwise:
 *  - jobs: ordered [{ key, params }]; 'current' first, then street baselines
 *  - currentSlot: which street timeline slot the current result fills (null on an unfinished street)
 *  - board: collectBoard() output
 */
function planSimulations({ heroCards, boardCards, opponentCards, numPlayers, burnCards, iterations }) {
    if (heroCards[0] === null || heroCards[1] === null) return null;

    const board = collectBoard(boardCards);
    const base = {
        heroCards: [heroCards[0], heroCards[1]],
        opponentCards: opponentCards.slice(0, numPlayers - 1).map(hand => hand.filter(c => c !== null)),
        numPlayers,
        burnCards,
        iterations
    };

    const currentSlot = board.isCleanStreet ? STREET_SLOT_BY_LENGTH[board.street.length] : null;
    const jobs = [{ key: 'current', params: { ...base, communityCards: board.known } }];

    // Baselines for earlier streets, so the timeline can show street-by-street changes
    const baselines = [
        { key: 'preFlop', needed: 0, show: board.known.length > 0 },
        { key: 'preTurn', needed: 3, show: board.street.length >= 3 },
        { key: 'preRiver', needed: 4, show: board.street.length >= 4 }
    ];
    baselines.forEach(({ key, needed, show }) => {
        if (show && key !== currentSlot) {
            jobs.push({ key, params: { ...base, communityCards: board.street.slice(0, needed) } });
        }
    });

    return { jobs, currentSlot, board };
}

/**
 * Builds the share-link hash ("#hero=As,Kd&board=...") for a table state.
 * Every card at the table is kept, including half-filled hands. Returns '' when no card is set.
 */
function buildShareHash({ heroCards, boardCards, opponentCards, numPlayers, exclusions, pot, call }) {
    const seats = opponentCards.slice(0, numPlayers - 1);
    const anyCard = (cards) => cards.some(c => c !== null);
    const hasCards = anyCard(heroCards) || anyCard([...boardCards.flop, ...boardCards.turn, ...boardCards.river]) ||
        seats.some(anyCard);
    if (!hasCards) return '';

    const code = (c) => (c === null ? '' : cardToCode(c));
    const parts = [];
    if (anyCard(heroCards)) parts.push(`hero=${code(heroCards[0])},${code(heroCards[1])}`);

    // Board is positional (flop1,flop2,flop3,turn,river) so gaps survive a round trip
    const slots = [...boardCards.flop, boardCards.turn[0], boardCards.river[0]];
    let last = slots.length - 1;
    while (last >= 0 && slots[last] === null) last--;
    if (last >= 0) {
        parts.push(`board=${slots.slice(0, last + 1).map(c => (c === null ? '' : cardToCode(c))).join(',')}`);
    }

    seats.forEach((opp, i) => {
        if (opp[0] !== null || opp[1] !== null) parts.push(`opp${i}=${code(opp[0])},${code(opp[1])}`);
    });

    if (numPlayers !== DEFAULT_NUM_PLAYERS) parts.push(`p=${numPlayers}`);
    // Exclusions cascade, so the first excluded street says it all
    const ex = normalizeExclusions(exclusions);
    const firstExcluded = BOARD_STREETS.find(street => ex[street]);
    if (firstExcluded) parts.push(`ex=${firstExcluded}`);
    if (pot) parts.push(`pot=${pot}`);
    if (call) parts.push(`call=${call}`);

    return '#' + parts.join('&');
}

/**
 * Parses a share-link hash into a complete table state. Anything missing takes its
 * default, so applying the result replaces the whole table. Whatever cannot be used is
 * listed in `rejected`: cards that are unreadable, repeated or beyond the places available
 * (as their code), and unusable settings (as "key=value").
 */
function parseShareHash(hash) {
    const params = new URLSearchParams((hash || '').replace(/^#/, ''));
    const used = new Set();
    const rejected = [];

    const take = (code) => {
        if (!code) return null;
        const card = parseCard(code);
        if (!card || used.has(card.id)) {
            rejected.push(code);
            return null;
        }
        used.add(card.id);
        return card.id;
    };

    // The first `count` cards of a list; any further cards are rejected
    const takeCards = (key, count) => {
        const codes = params.has(key) ? params.get(key).split(',') : [];
        const cards = Array.from({ length: count }, (_, i) => take(codes[i]));
        rejected.push(...codes.slice(count).filter(code => code !== ''));
        return cards;
    };

    // Value of a setting if `isValid`, otherwise null; an unusable non-empty value is rejected
    const setting = (key, isValid) => {
        const raw = (params.get(key) || '').trim();
        if (raw === '') return null;
        if (isValid(raw)) return raw;
        rejected.push(`${key}=${raw}`);
        return null;
    };

    const players = setting('p', raw => /^\d+$/.test(raw) && Number(raw) >= 2 && Number(raw) <= 10);
    const numPlayers = players === null ? DEFAULT_NUM_PLAYERS : Number(players);

    const heroCards = takeCards('hero', 2);
    const board = takeCards('board', 5);
    const boardCards = { flop: board.slice(0, 3), turn: [board[3]], river: [board[4]] };
    const opponentCards = [];
    for (let i = 0; i < numPlayers - 1; i++) opponentCards.push(takeCards(`opp${i}`, 2));

    // Cards for seats the table does not have are reported, not silently dropped
    for (const [key, value] of params) {
        const match = /^opp(\d+)$/.exec(key);
        if (match && Number(match[1]) >= numPlayers - 1) {
            value.split(',').filter(code => code !== '').forEach(code => rejected.push(code));
        }
    }

    const exclusions = emptyExclusions();
    const ex = setting('ex', raw => BOARD_STREETS.includes(raw));
    if (ex) exclusions[ex] = true;

    // Only what a number input accepts, so the amount is never silently blanked there
    const amount = (key) => setting(key, raw => /^(\d+(\.\d+)?|\.\d+)(e[+-]?\d+)?$/i.test(raw) && Number.isFinite(Number(raw))) || '';

    return { numPlayers, heroCards, boardCards, opponentCards, exclusions: normalizeExclusions(exclusions), pot: amount('pot'), call: amount('call'), rejected };
}

/**
 * Pot odds and call/fold decision.
 * @param {number} pot - pot size including the bet Hero faces
 * @param {number} call - amount Hero must call
 * @param {number|null} equityPct - Hero's equity, or null when no result is available yet
 * @param {number} [marginPct=0] - 95% margin of error of the equity (0 for an exact result)
 * @returns {Object} { valid, ratio, requiredEquityPct, ev, decision, closeCall } where closeCall
 *   is true when the required equity lies within the equity's margin of error, so a
 *   Monte Carlo result cannot tell a call from a fold
 */
function computePotOdds(pot, call, equityPct, marginPct = 0) {
    if (!Number.isFinite(pot) || !Number.isFinite(call) || pot <= 0 || call <= 0) {
        return { valid: false };
    }
    const totalPotAfterCall = pot + call;
    const requiredEquityPct = (call / totalPotAfterCall) * 100;
    const result = { valid: true, ratio: pot / call, requiredEquityPct, ev: null, decision: null, closeCall: false };

    if (equityPct !== null && equityPct !== undefined && Number.isFinite(equityPct)) {
        let ev = (equityPct / 100) * totalPotAfterCall - call;
        // Snap floating-point noise at break-even to exactly 0, so the EV sign and the
        // call/fold decision always agree (e.g. 20% equity vs 20% required is EV 0, a call)
        if (Math.abs(ev) < 1e-9 * totalPotAfterCall) ev = 0;
        result.ev = ev;
        result.decision = ev >= 0 ? 'call' : 'fold';
        result.closeCall = ev !== 0 && marginPct > 0 && Math.abs(equityPct - requiredEquityPct) <= marginPct;
    }
    return result;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        collectBoard, planSimulations, buildShareHash, parseShareHash, computePotOdds, emptyBoard, DEFAULT_NUM_PLAYERS, MONTE_CARLO_TRIALS,
        emptyExclusions, normalizeExclusions, effectiveBoard, exclusionControls, swapHeroWithOpponent
    };
}
