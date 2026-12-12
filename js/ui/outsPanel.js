/**
 * Draws & Outs panel (Flop and Turn only).
 */

function createOutsPanel() {
    const el = {
        content: document.getElementById('outsContent'),
        status: document.getElementById('outsStatusText')
    };

    /**
     * @param {Object} table - { heroCards, boardCards, opponentCards }
     */
    function update({ heroCards, boardCards, opponentCards }) {
        if (!el.content) return;
        const board = collectBoard(boardCards);
        const boardLen = board.street.length;
        if (boardLen < 3 || boardLen > 4 || heroCards[0] === null || heroCards[1] === null) {
            el.content.replaceChildren(renderTemplate('tpl-empty-state', {
                text: boardLen === 5 ? 'Board complete (Showdown)' : 'Select 3 Flop cards or 4 Turn cards to calculate draws & outs'
            }));
            el.status.textContent = boardLen === 5 ? 'Showdown' : 'Flop / Turn';
            return;
        }

        const activeBoard = board.street;

        // Cards on an unfinished street are on the table, so they cannot be outs
        const deadCards = board.known.filter(c => !activeBoard.includes(c));
        opponentCards.forEach(opp => {
            if (opp[0] !== null) deadCards.push(opp[0]);
            if (opp[1] !== null) deadCards.push(opp[1]);
        });

        const outsData = calculateOutsAndDraws(heroCards, activeBoard, deadCards);
        if (!outsData) return;

        el.status.textContent = boardLen === 3 ? 'Flop Dealt' : 'Turn Dealt';

        let drawsEl;
        if (outsData.draws.length > 0) {
            drawsEl = document.createElement('div');
            drawsEl.className = 'draws-list';
            outsData.draws.forEach(d => {
                drawsEl.appendChild(renderTemplate('tpl-draw-badge', { name: d.name, outs: `${d.outsCount} outs` }));
            });
        } else {
            drawsEl = renderTemplate('tpl-no-draw', { hand: outsData.currentHandName });
        }

        const oddsAgainst = outsData.outsCount > 0
            ? `${((outsData.unseenCount - outsData.outsCount) / outsData.outsCount).toFixed(1)}:1`
            : '-';
        const onFlop = boardLen === 3;

        el.content.replaceChildren(drawsEl, renderTemplate('tpl-outs-stats', {
            outs: String(outsData.outsCount),
            nextLabel: onFlop ? 'Turn Hit %' : 'River Hit %',
            nextValue: `${(onFlop ? outsData.turnProb : outsData.riverProb).toFixed(1)}%`,
            lastLabel: onFlop ? 'By River %' : 'Pot Odds Need',
            lastValue: onFlop ? `${outsData.riverProb.toFixed(1)}%` : oddsAgainst
        }));
    }

    return { update };
}
