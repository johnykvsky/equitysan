/**
 * Pot Odds & Decision Advisor panel. Remembers Hero's latest equity so typing in the
 * pot / bet inputs re-evaluates the decision immediately.
 */

function createPotOddsPanel() {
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

    function setEvValue(text, kind = null) {
        el.ev.textContent = text;
        el.ev.classList.toggle('ev-value-positive', kind === 'positive');
        el.ev.classList.toggle('ev-value-negative', kind === 'negative');
    }

    function setBadge(kind, text) {
        el.badge.className = `ev-badge ${kind}`;
        el.badge.textContent = text;
    }

    function render() {
        if (!el.pot || !el.call) return;
        const odds = computePotOdds(parseFloat(el.pot.value), parseFloat(el.call.value), equity);

        el.heroEquity.textContent = equity !== null ? `${equity.toFixed(1)}%` : '-%';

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
            setBadge('neutral', 'Select Cards');
            return;
        }

        const isCall = odds.decision === 'call';
        const sign = odds.ev >= 0 ? '+' : '-';
        setEvValue(`${sign}$${Math.abs(odds.ev).toFixed(2)}`, isCall ? 'positive' : 'negative');
        setBadge(isCall ? 'positive' : 'negative', isCall ? '+EV Call' : '-EV Fold');
    }

    /** Sets Hero's equity (or null for "no result") and re-renders. */
    function setEquity(equityPct) {
        equity = equityPct;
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

    if (el.pot) el.pot.addEventListener('input', render);
    if (el.call) el.call.addEventListener('input', render);

    return { setEquity, getInputs, setInputs };
}
