/**
 * Card slot identifiers (DOM-free).
 *
 * Every card position on the table has a slot ID, which is also its element ID:
 *   hero-0, hero-1            Hero's hole cards
 *   flop-0, flop-1, flop-2    Flop
 *   turn-0, river-0           Turn and River
 *   opp-<seat>-<0|1>          Opponent seat (0-based) hole cards
 *
 * A "table" here is { heroCards, boardCards: { flop, turn, river }, opponentCards }.
 */

const HERO_AND_BOARD_SLOT_IDS = ['hero-0', 'hero-1', 'flop-0', 'flop-1', 'flop-2', 'turn-0', 'river-0'];

/**
 * Parses a slot ID into { kind, index, seat } (seat only for opponents), or null if invalid.
 */
function parseSlotId(slotId) {
    if (typeof slotId !== 'string') return null;
    const parts = slotId.split('-');
    const kind = parts[0];
    if (kind === 'opp' && parts.length === 3) {
        const seat = Number(parts[1]);
        const index = Number(parts[2]);
        if (Number.isInteger(seat) && seat >= 0 && (index === 0 || index === 1)) return { kind, seat, index };
        return null;
    }
    const maxIndex = { hero: 1, flop: 2, turn: 0, river: 0 }[kind];
    const index = Number(parts[1]);
    if (maxIndex === undefined || parts.length !== 2 || !Number.isInteger(index) || index < 0 || index > maxIndex) return null;
    return { kind, index };
}

/** Slot IDs of every card position at a table with `numOpponents` opponents. */
function allSlotIds(numOpponents) {
    const ids = [...HERO_AND_BOARD_SLOT_IDS];
    for (let seat = 0; seat < numOpponents; seat++) ids.push(`opp-${seat}-0`, `opp-${seat}-1`);
    return ids;
}

/** Short label shown in an empty slot. */
function slotPlaceholderLabel(slotId) {
    const slot = parseSlotId(slotId);
    if (!slot) return 'Card';
    switch (slot.kind) {
        case 'hero': return `Card ${slot.index + 1}`;
        case 'flop': return `Flop ${slot.index + 1}`;
        case 'turn': return 'Turn';
        case 'river': return 'River';
        default: return `C${slot.index + 1}`;
    }
}

/** Title of the card picker when choosing a card for the slot. */
function slotPickerTitle(slotId) {
    const slot = parseSlotId(slotId);
    if (!slot) return 'Select Card';
    switch (slot.kind) {
        case 'hero': return `Select Hero Card ${slot.index + 1}`;
        case 'flop': return `Select Flop Card ${slot.index + 1}`;
        case 'turn': return 'Select Turn Card';
        case 'river': return 'Select River Card';
        default: return `Select Opponent ${slot.seat + 1} Card ${slot.index + 1}`;
    }
}

/** Card ID in a slot, or null. */
function getSlotCard(table, slotId) {
    const slot = parseSlotId(slotId);
    if (!slot) return null;
    if (slot.kind === 'hero') return table.heroCards[slot.index];
    if (slot.kind === 'opp') {
        const hand = table.opponentCards[slot.seat];
        return hand ? hand[slot.index] : null;
    }
    return table.boardCards[slot.kind][slot.index];
}

/** Puts a card ID (or null) into a slot. Mutates `table`. */
function setSlotCard(table, slotId, cardId) {
    const slot = parseSlotId(slotId);
    if (!slot) return;
    if (slot.kind === 'hero') {
        table.heroCards[slot.index] = cardId;
    } else if (slot.kind === 'opp') {
        if (!table.opponentCards[slot.seat]) table.opponentCards[slot.seat] = [null, null];
        table.opponentCards[slot.seat][slot.index] = cardId;
    } else {
        table.boardCards[slot.kind][slot.index] = cardId;
    }
}

/** Set of card IDs in use anywhere at the table, optionally ignoring one slot. */
function usedCardIds(table, excludeSlotId = null) {
    const used = new Set();
    allSlotIds(table.opponentCards.length).forEach(id => {
        if (id === excludeSlotId) return;
        const card = getSlotCard(table, id);
        if (card !== null && card !== undefined) used.add(card);
    });
    return used;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        HERO_AND_BOARD_SLOT_IDS, parseSlotId, allSlotIds, slotPlaceholderLabel, slotPickerTitle,
        getSlotCard, setSlotCard, usedCardIds
    };
}
