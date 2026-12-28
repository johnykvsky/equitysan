/**
 * Card picker modal: choose a suit, then a rank. Cards already on the table are disabled.
 */

/**
 * @param {Object} options
 * @param {Function} options.getUsedCards - (slotId) => Set of card IDs in use, ignoring that slot
 * @param {Function} options.onPick - (slotId, cardId) after a card is chosen
 * @param {Function} options.onClear - (slotId) after "Clear" is pressed
 */
function createCardPicker({ getUsedCards, onPick, onClear }) {
    const el = {
        modal: document.getElementById('cardPickerModal'),
        dialog: document.querySelector('#cardPickerModal .picker-modal'),
        title: document.getElementById('pickerModalTitle'),
        closeBtn: document.getElementById('closePickerBtn'),
        cancelBtn: document.getElementById('cancelPickerBtn'),
        clearBtn: document.getElementById('clearSlotBtn'),
        rankGrid: document.getElementById('rankPickerGrid'),
        suitButtons: document.querySelectorAll('.suit-btn')
    };

    let activeSlot = null;
    let activeSuit = null;

    function open(slotId) {
        activeSlot = slotId;
        TableView.highlightSlot(slotId);
        el.title.textContent = slotPickerTitle(slotId);

        // Do not preselect any suit when opening modal
        activeSuit = null;
        renderSuitButtons();
        renderRanks();

        el.modal.classList.add('open');
        el.dialog.focus({ preventScroll: true }); // keyboard users continue inside the dialog
    }

    function close() {
        if (!isOpen()) return;
        el.modal.classList.remove('open');
        TableView.highlightSlot(null);
        const slotEl = document.getElementById(activeSlot);
        if (slotEl) slotEl.focus({ preventScroll: true });
        activeSlot = null;
        activeSuit = null;
    }

    function isOpen() {
        return el.modal.classList.contains('open');
    }

    function renderSuitButtons() {
        el.suitButtons.forEach(btn => {
            const suitId = parseInt(btn.dataset.suit, 10);
            btn.classList.toggle('selected', activeSuit !== null && suitId === activeSuit);
        });
    }

    function renderRanks() {
        if (activeSuit === null) {
            el.rankGrid.replaceChildren(renderTemplate('tpl-empty-state', { text: '👆 Click a suit / color above to view available cards' }));
            return;
        }
        el.rankGrid.replaceChildren();

        const suit = SUITS[activeSuit];
        const usedCards = getUsedCards(activeSlot);

        RANKS.forEach(rank => {
            const cardId = createCardFromSuitAndRank(activeSuit, rank.value).id;
            const isUsed = usedCards.has(cardId);

            const btn = renderTemplate('tpl-rank-button', { rank: rank.symbol, suit: suit.symbol });
            btn.classList.add(suit.color);
            btn.disabled = isUsed;
            btn.title = isUsed ? `${rank.symbol}${suit.symbol} is already dealt` : `Choose ${rank.name} of ${suit.name}`;

            if (!isUsed) {
                btn.addEventListener('click', () => choose(cardId));
            }

            el.rankGrid.appendChild(btn);
        });
    }

    function choose(cardId) {
        if (!activeSlot) return;
        const slotId = activeSlot;
        close();
        onPick(slotId, cardId);
    }

    function clear() {
        if (!activeSlot) return;
        const slotId = activeSlot;
        close();
        onClear(slotId);
    }

    // Event wiring
    el.suitButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            activeSuit = parseInt(btn.dataset.suit, 10);
            renderSuitButtons();
            renderRanks();
        });
    });
    el.closeBtn.addEventListener('click', close);
    el.cancelBtn.addEventListener('click', close);
    el.clearBtn.addEventListener('click', clear);
    el.modal.addEventListener('click', (e) => {
        if (e.target === el.modal) close(); // click outside the dialog
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && isOpen()) close();
    });

    return { open, close, isOpen };
}
