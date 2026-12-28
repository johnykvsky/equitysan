/**
 * Results panel: Hero equity figures, hand description, opponent equity pills,
 * hand distribution, calculation status / progress bar and the street timeline.
 */

function createResultsPanel() {
    const byId = (id) => document.getElementById(id);
    const el = {
        progressBar: byId('simProgressBar'),
        progressFill: byId('simProgressFill'),
        status: byId('calcStatusText'),
        trialsBadge: byId('trialsBadge'),
        handDesc: byId('heroHandDesc'),
        equity: byId('heroEquityVal'),
        win: byId('heroWinVal'),
        tie: byId('heroTieVal'),
        loss: byId('heroLossVal'),
        handDistList: byId('handDistList'),
        preFlop: { step: byId('stepPreFlop'), value: byId('preFlopWinPct'), delta: byId('preFlopDelta') },
        // Later streets, each compared with the street before it
        streets: [
            { len: 3, key: 'preTurn', prevKey: 'preFlop', label: 'Made', idle: 'Odds with 3 community cards',
              step: byId('stepPreTurn'), value: byId('preTurnWinPct'), delta: byId('preTurnDelta'), sub: byId('preTurnSubtext') },
            { len: 4, key: 'preRiver', prevKey: 'preTurn', label: 'Made', idle: 'Odds with 4 community cards',
              step: byId('stepPreRiver'), value: byId('preRiverWinPct'), delta: byId('preRiverDelta'), sub: byId('preRiverSubtext') },
            { len: 5, key: 'river', prevKey: 'preRiver', label: 'Final', idle: 'Final board result',
              step: byId('stepRiver'), value: byId('riverWinPct'), delta: byId('riverDelta'), sub: byId('riverSubtext') }
        ]
    };

    const pct = (n) => `${n.toFixed(1)}%`;
    /** Tiny but possible probabilities read "<0.1%" rather than a misleading "0.0%". */
    const pctDist = (n) => (n > 0 && n < 0.05 ? '<0.1%' : pct(n));

    function setStatus(text) {
        el.status.textContent = text;
    }

    function setProgress(fraction) {
        el.progressBar.classList.add('active');
        el.progressFill.style.width = `${Math.round(fraction * 100)}%`;
        el.status.textContent = `Simulating... ${Math.round(fraction * 100)}%`;
    }

    function clearProgress() {
        el.progressBar.classList.remove('active');
        el.progressFill.style.width = '0%';
    }

    function renderEmptyHandDistribution() {
        el.handDistList.replaceChildren();
        for (let cat = 9; cat >= 1; cat--) {
            const row = renderTemplate('tpl-hand-dist-row', { name: HAND_NAMES[cat] });
            row.querySelector('.hand-dist-bar').id = `bar-cat-${cat}`;
            row.querySelector('.hand-dist-pct').id = `pct-cat-${cat}`;
            el.handDistList.appendChild(row);
        }
    }

    function resetOpponentEquity(numOpponents) {
        for (let i = 0; i < numOpponents; i++) {
            const oppEl = byId(`opp-${i}-equity`);
            if (oppEl) oppEl.textContent = '-%';
        }
    }

    function setStepIdle(step) {
        step.value.textContent = '-%';
        step.delta.textContent = 'Pending';
        step.delta.className = 'step-delta neutral';
        step.sub.textContent = step.idle;
    }

    /** Back to the "no result" state. */
    function reset(numOpponents) {
        clearProgress();
        resetOpponentEquity(numOpponents);

        el.equity.textContent = '-%';
        el.win.textContent = '-%';
        el.tie.textContent = '-%';
        el.loss.textContent = '-%';
        el.handDesc.textContent = 'Select 2 hole cards to calculate';
        el.status.textContent = 'Ready';

        el.preFlop.value.textContent = '-%';
        el.preFlop.delta.textContent = 'Baseline';
        el.preFlop.delta.className = 'step-delta neutral';
        el.streets.forEach(setStepIdle);

        if (el.trialsBadge) el.trialsBadge.textContent = `${MONTE_CARLO_TRIALS.toLocaleString()} Trials`;
        renderEmptyHandDistribution();
    }

    function describeHand(heroCards, knownBoard) {
        const activeCards = [heroCards[0], heroCards[1], ...knownBoard];
        if (activeCards.length >= 5) {
            return `Current Hand: ${evaluateHand(activeCards).description}`;
        }
        const c1 = getCard(heroCards[0]);
        const c2 = getCard(heroCards[1]);
        const isPair = c1.rankValue === c2.rankValue;
        const isSuited = c1.suitId === c2.suitId;
        let desc = isPair ? `Pocket ${RANK_NAMES_PLURAL[c1.rankValue]}` : `${c1.rankSymbol}-${c2.rankSymbol}`;
        if (isSuited) desc += ' Suited';
        else if (!isPair) desc += ' Offsuit';
        return `Hole Cards: ${desc}`;
    }

    /**
     * Shows the result for the current table.
     * @param {Object} results - runSimulation() output
     * @param {Object} context - { heroCards, board } where board is collectBoard() output
     */
    function showResults(results, { heroCards, board }) {
        const { hero, opponents } = results;

        el.equity.textContent = pct(hero.equityPct);
        el.win.textContent = pct(hero.winPct);
        el.tie.textContent = pct(hero.tiePct);
        el.loss.textContent = pct(hero.lossPct);
        el.handDesc.textContent = describeHand(heroCards, board.known);

        opponents.forEach((opp, i) => {
            const oppEl = byId(`opp-${i}-equity`);
            if (oppEl) oppEl.textContent = pct(opp.equityPct);
        });

        for (let cat = 1; cat <= 9; cat++) {
            const dist = hero.handDistribution[cat];
            const bar = byId(`bar-cat-${cat}`);
            const pctEl = byId(`pct-cat-${cat}`);
            if (bar && pctEl) {
                bar.style.width = pct(dist.pct);
                pctEl.textContent = pctDist(dist.pct);
            }
        }

        if (results.isExact) {
            el.trialsBadge.textContent = `Exact (${results.iterations.toLocaleString()} Runouts)`;
            el.status.textContent = 'Exact Math';
        } else {
            el.trialsBadge.textContent = `${results.iterations.toLocaleString()} Trials (±${Math.max(hero.equityMarginPct, 0.1).toFixed(1)}%)`;
            el.status.textContent = 'Calculated';
        }
        if (!board.isCleanStreet) {
            el.status.textContent += ' (unfinished street)';
        }
    }

    /** Change between two equities, taken from the rounded figures shown so the arithmetic adds up. */
    function formatDelta(element, from, to) {
        const delta = (Math.round(to * 10) - Math.round(from * 10)) / 10;
        const sign = delta > 0 ? '+' : '';
        element.textContent = `${sign}${delta.toFixed(1)}%`;
        if (delta === 0) {
            element.className = 'step-delta neutral';
        } else if (delta > 0) {
            element.className = 'step-delta positive';
        } else {
            element.className = 'step-delta negative';
        }
    }

    /**
     * Street-by-street equity and changes.
     * @param {Object} context - { heroCards, street, streetResults } (street: complete-street board cards)
     */
    function showTimeline({ heroCards, street, streetResults }) {
        const boardLen = street.length;
        const madeHand = (n) => evaluateHand([heroCards[0], heroCards[1], ...street.slice(0, n)]).description;

        const pf = streetResults.preFlop;
        if (pf) {
            el.preFlop.value.textContent = pct(pf.hero.equityPct);
            el.preFlop.delta.textContent = 'Baseline';
            el.preFlop.delta.className = 'step-delta neutral';
        } else {
            el.preFlop.value.textContent = '-%';
        }
        el.preFlop.step.classList.toggle('active', boardLen === 0);

        el.streets.forEach(step => {
            const res = streetResults[step.key];
            const prev = streetResults[step.prevKey];
            if (boardLen >= step.len && res && prev) {
                step.value.textContent = pct(res.hero.equityPct);
                formatDelta(step.delta, prev.hero.equityPct, res.hero.equityPct);
                step.sub.textContent = `${step.label}: ${madeHand(step.len)}`;
                step.step.classList.toggle('active', boardLen === step.len);
            } else {
                setStepIdle(step);
                step.step.classList.remove('active');
            }
        });
    }

    return { setStatus, setProgress, clearProgress, reset, showResults, showTimeline };
}
