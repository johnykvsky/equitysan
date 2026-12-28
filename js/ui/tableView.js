/**
 * Table view: renders cards into slots and builds the opponent seats.
 */

const TableView = (() => {
    /** Shows a card (or the empty placeholder when cardId is null) in a slot. */
    function renderSlotCard(slotId, cardId) {
        const slotEl = document.getElementById(slotId);
        if (!slotEl) return;

        if (cardId === null || cardId === undefined) {
            slotEl.replaceChildren(renderTemplate('tpl-slot-placeholder', { label: slotPlaceholderLabel(slotId) }));
            slotEl.classList.remove('has-card');
            return;
        }

        const card = getCard(cardId);
        if (!card) return;

        const cardEl = renderTemplate('tpl-card', { rank: card.rankSymbol, suit: card.suitSymbol });
        cardEl.classList.add(card.color);
        slotEl.classList.add('has-card');
        slotEl.replaceChildren(cardEl);
    }

    /** Re-renders the Hero and board slots from a table. */
    function renderHeroAndBoard(table) {
        HERO_AND_BOARD_SLOT_IDS.forEach(id => renderSlotCard(id, getSlotCard(table, id)));
    }

    function opponentStatusText(oppHand) {
        return oppHand[0] !== null || oppHand[1] !== null ? 'Custom Hand' : 'Random Hand';
    }

    /** Updates an opponent seat's "Random Hand" / "Custom Hand" label and its Make Hero button. */
    function renderOpponentStatus(seat, oppHand) {
        const statusEl = document.querySelector(`#opp-box-${seat} .opp-status`);
        if (statusEl) statusEl.textContent = opponentStatusText(oppHand);
        const swapBtn = document.querySelector(`#opp-box-${seat} .btn-make-hero`);
        if (swapBtn) swapBtn.disabled = oppHand[0] === null || oppHand[1] === null;
    }

    /** Rebuilds the opponent seats inside `container`. */
    function renderOpponents(container, opponentCards) {
        container.replaceChildren();

        opponentCards.forEach((oppHand, i) => {
            const oppBox = renderTemplate('tpl-opponent', {
                name: `Opponent ${i + 1}`,
                status: opponentStatusText(oppHand)
            });
            oppBox.id = `opp-box-${i}`;
            oppBox.querySelectorAll('.card-slot').forEach(slot => {
                const slotId = `opp-${i}-${slot.dataset.cardIndex}`;
                slot.removeAttribute('data-card-index');
                slot.id = slotId;
                slot.dataset.slot = slotId;
            });
            oppBox.querySelector('.equity-pill-val').id = `opp-${i}-equity`;

            container.appendChild(oppBox);

            renderSlotCard(`opp-${i}-0`, oppHand[0]);
            renderSlotCard(`opp-${i}-1`, oppHand[1]);
            renderOpponentStatus(i, oppHand);
        });
    }

    /** Calls onMakeHero(seat) when an opponent's "Make Hero" button is clicked. */
    function bindMakeHeroClicks(onMakeHero) {
        document.querySelectorAll('.opponent-card-box').forEach((box, seat) => {
            const btn = box.querySelector('.btn-make-hero');
            if (btn) btn.onclick = () => onMakeHero(seat);
        });
    }

    /** Dims the board slots of excluded streets and syncs the Exclude checkboxes. */
    function renderExclusions(controls) {
        Object.entries(controls).forEach(([street, { checked, disabled }]) => {
            document.querySelectorAll(`.card-slot[data-slot^="${street}-"]`)
                .forEach(slot => slot.classList.toggle('excluded', checked));
            const box = document.querySelector(`input[data-street="${street}"]`);
            if (box) {
                box.checked = checked;
                box.disabled = disabled;
            }
        });
    }

    /** Calls onSlotClick(slotId) when any card slot on the page is clicked, or activated with Enter / Space. */
    function bindSlotClicks(onSlotClick) {
        document.querySelectorAll('.card-slot').forEach(slot => {
            slot.tabIndex = 0;
            slot.setAttribute('role', 'button');
            slot.onclick = () => onSlotClick(slot.dataset.slot);
            slot.onkeydown = (e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault(); // no page scroll, no click on the button focused next
                onSlotClick(slot.dataset.slot);
            };
        });
    }

    /** Highlights the slot being picked (or clears the highlight with null). */
    function highlightSlot(slotId) {
        document.querySelectorAll('.card-slot').forEach(s => s.classList.remove('active-picking'));
        const slotEl = slotId ? document.getElementById(slotId) : null;
        if (slotEl) slotEl.classList.add('active-picking');
    }

    return {
        renderSlotCard, renderHeroAndBoard, renderOpponents, renderOpponentStatus, bindSlotClicks, bindMakeHeroClicks,
        renderExclusions, highlightSlot
    };
})();
