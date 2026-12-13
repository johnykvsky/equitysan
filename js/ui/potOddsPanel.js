/**
 * Pot Odds & Decision Advisor panel. Remembers Hero's latest equity so typing in the
 * pot / bet inputs re-evaluates the decision immediately.
 */

/**
 * @param {Object} [options]
 * @param {Function} [options.onInputsChange] - called after the user edits the pot or the bet
 */
function createPotOddsPanel({ onInputsChange = () => {} } = {}) {
    const byId = (id) => document.getElementById(id);
    const el = {
        pot: byId('potSizeInput'),
        call: byId('callAmountInput'),
        ratio: byId('potOddsRatioVal'),
        required: byId('potReqEquityVal'),
        heroEquity: byId('potHeroEquityVal'),
        ev: byId('potEvVal'),
        badge: byId('evBadge')
    };

    // Hero equity of the latest result for the current table, or null when there is none
    let equity = null;
    // True while a calculation for the current table is running (equity is then null)
    let pending = false;
    // 95% margin of error of `equity` (0 for an exact result)
    let margin = 0;

    function setEvValue(text, kind = null) {
        el.ev.textContent = text;
        el.ev.classList.toggle('ev-value-positive', kind === 'positive');
        el.ev.classList.toggle('ev-value-negative', kind === 'negative');
    }

    function setBadge(kind, text) {
        el.badge.className = `ev-badge ${kind}`;
        el.badge.textContent = text;
    }

    /** Margins are small: one decimal, but never "0.0". */
    function formatMargin(m) {
        return Math.max(m, 0.1).toFixed(1);
    }

    function render() {
        if (!el.pot || !el.call) return;
        const odds = computePotOdds(parseFloat(el.pot.value), parseFloat(el.call.value), equity, margin);

        el.heroEquity.textContent = equity === null ? '-%'
            : margin > 0 ? `${equity.toFixed(1)}% ±${formatMargin(margin)}%` : `${equity.toFixed(1)}%`;

        if (!odds.valid) {
            el.ratio.textContent = '-';
            el.required.textContent = '-%';
            setEvValue('-');
            setBadge('neutral', 'Enter Pot & Bet');
            return;
        }

        el.ratio.textContent = `${odds.ratio.toFixed(1)} : 1`;
        el.required.textContent = `${odds.requiredEquityPct.toFixed(1)}%`;

        if (odds.decision === null) {
            setEvValue('-');
            setBadge('neutral', pending ? 'Calculating...' : 'Select Cards');
            return;
        }

        // Round once, so the sign never disagrees with the digits shown (no "-$0.00")
        const cents = Math.round(odds.ev * 100);
        if (cents === 0) {
            setEvValue('$0.00');
            setBadge('neutral', 'Break-even');
            return;
        }
        const evText = `${cents > 0 ? '+' : '-'}$${(Math.abs(cents) / 100).toFixed(2)}`;
        if (odds.closeCall) {
            // The simulation cannot tell which side of break-even Hero is on
            setEvValue(evText);
            setBadge('neutral', `Close Call (±${formatMargin(margin)}%)`);
            return;
        }
        const isCall = odds.decision === 'call';
        setEvValue(evText, isCall ? 'positive' : 'negative');
        setBadge(isCall ? 'positive' : 'negative', isCall ? '+EV Call' : '-EV Fold');
    }

    /**
     * Sets Hero's equity (or null for "no result") and re-renders.
     * @param {number|null} equityPct
     * @param {Object} [options]
     * @param {boolean} [options.pending=false] - a new result is being calculated
     * @param {number} [options.marginPct=0] - 95% margin of error (Monte Carlo); 0 when exact
     */
    function setEquity(equityPct, { pending: isPending = false, marginPct = 0 } = {}) {
        equity = equityPct;
        margin = equityPct === null ? 0 : marginPct;
        pending = equityPct === null && isPending;
        render();
    }

    function getInputs() {
        return { pot: el.pot ? el.pot.value : '', call: el.call ? el.call.value : '' };
    }

    /** Fills the inputs without re-rendering (the caller recalculates afterwards). */
    function setInputs(pot, call) {
        if (el.pot) el.pot.value = pot;
        if (el.call) el.call.value = call;
    }

    const onInput = () => {
        render();
        onInputsChange();
    };
    if (el.pot) el.pot.addEventListener('input', onInput);
    if (el.call) el.call.addEventListener('input', onInput);

    return { setEquity, getInputs, setInputs };
}
