/**
 * Equitysan - application controller.
 * Owns the table state and connects the UI modules (js/ui/*), the simulation controller
 * and the URL hash. Rendering lives in the UI modules; calculations in the engine files.
 */

(function () {
    const state = {
        numPlayers: DEFAULT_NUM_PLAYERS,
        iterations: MONTE_CARLO_TRIALS,
        burnCards: true,
        heroCards: [null, null],
        boardCards: emptyBoard(),
        // Streets treated as not dealt yet ({ flop, turn, river } booleans, see normalizeExclusions)
        exclusions: emptyExclusions(),
        opponentCards: [], // Array of [c0, c1] per opponent
        // Plan of the calculation in flight (see planSimulations in tableLogic.js)
        currentPlan: null,
        // Street timeline results for the current table
        streetResults: emptyStreetResults()
    };

    const dom = {
        numPlayersSelect: document.getElementById('numPlayers'),
        burnCardsCheck: document.getElementById('burnCards'),
        calcBtn: document.getElementById('calcBtn'),
        shareBtn: document.getElementById('shareBtn'),
        clearAllBtn: document.getElementById('clearAllBtn'),
        opponentsGrid: document.getElementById('opponentsGrid'),
        excludeChecks: document.querySelectorAll('.street-exclude input[data-street]'),
        appVersion: document.getElementById('appVersion')
    };

    // UI modules and simulation controller, created in init()
    let picker, results, outsPanel, potOdds, shareDialog, sim;

    function emptyStreetResults() {
        return { preFlop: null, preTurn: null, preRiver: null, river: null };
    }

    // --- Table ---

    /** The table as the calculations see it: excluded streets removed from the board. */
    function analysisTable() {
        return { ...state, boardCards: effectiveBoard(state.boardCards, state.exclusions) };
    }

    function renderOpponents() {
        TableView.renderOpponents(dom.opponentsGrid, state.opponentCards);
        TableView.bindSlotClicks(slotId => picker.open(slotId));
        TableView.bindMakeHeroClicks(makeOpponentHero);
    }

    function renderExclusions() {
        state.exclusions = normalizeExclusions(state.exclusions);
        TableView.renderExclusions(exclusionControls(state.boardCards, state.exclusions));
    }

    function setExclusion(street, excluded) {
        state.exclusions = { ...state.exclusions, [street]: excluded };
        renderExclusions();
        triggerSimulation();
    }

    function makeOpponentHero(seat) {
        swapHeroWithOpponent(state, seat);
        TableView.renderHeroAndBoard(state);
        renderOpponents();
        triggerSimulation();
    }

    function updateOpponentsCount() {
        const targetCount = state.numPlayers - 1;
        while (state.opponentCards.length < targetCount) {
            state.opponentCards.push([null, null]);
        }
        if (state.opponentCards.length > targetCount) {
            state.opponentCards.length = targetCount;
        }
        renderOpponents();
    }

    function setCardInSlot(slotId, cardId) {
        setSlotCard(state, slotId, cardId);
        TableView.renderSlotCard(slotId, cardId);

        const slot = parseSlotId(slotId);
        if (slot && slot.kind === 'opp') {
            TableView.renderOpponentStatus(slot.seat, state.opponentCards[slot.seat]);
        } else {
            renderExclusions();
        }
    }

    function clearAllCards() {
        state.heroCards = [null, null];
        state.boardCards = emptyBoard();
        state.exclusions = emptyExclusions();
        for (let i = 0; i < state.opponentCards.length; i++) {
            state.opponentCards[i] = [null, null];
        }
        TableView.renderHeroAndBoard(state);
        renderExclusions();
        renderOpponents();
        resetResults();
    }

    // --- Results ---

    // syncUrl=false is used at startup so a shared-hand hash is not wiped before it is imported
    function resetResults({ syncUrl = true } = {}) {
        // Invalidate any calculation in flight and forget results for the old table
        sim.cancel();
        state.currentPlan = null;
        state.streetResults = emptyStreetResults();

        results.reset(state.numPlayers - 1);
        outsPanel.update(analysisTable());
        potOdds.setEquity(null);
        if (syncUrl) exportStateToUrl();
    }

    function triggerSimulation() {
        const plan = planSimulations(analysisTable());

        // Hero must have 2 cards
        if (!plan) {
            resetResults();
            return;
        }

        state.currentPlan = plan;
        state.streetResults = emptyStreetResults();
        // The previous equity belongs to the old table: never advise on it while recalculating
        potOdds.setEquity(null, { pending: true });
        results.setStatus('Simulating...');
        sim.run(plan.jobs);
    }

    function showTimeline() {
        results.showTimeline({
            heroCards: state.heroCards,
            street: collectBoard(analysisTable().boardCards).street,
            streetResults: state.streetResults
        });
    }

    function handleJobResult(key, jobResults) {
        if (key === 'current') {
            applyCurrentResults(jobResults);
        } else {
            state.streetResults[key] = jobResults;
            showTimeline();
        }
    }

    function applyCurrentResults(currentResults) {
        const plan = state.currentPlan;
        results.showResults(currentResults, {
            heroCards: state.heroCards,
            board: plan ? plan.board : collectBoard(analysisTable().boardCards)
        });
        outsPanel.update(analysisTable());
        potOdds.setEquity(currentResults.hero.equityPct, { marginPct: currentResults.hero.equityMarginPct });
        exportStateToUrl();

        // Fill the street timeline slot for the current board
        if (plan && plan.currentSlot) state.streetResults[plan.currentSlot] = currentResults;
        showTimeline();
    }

    // --- URL hash ---

    function exportStateToUrl() {
        const { pot, call } = potOdds.getInputs();
        const hash = buildShareHash({ ...state, pot, call });
        const base = window.location.pathname + window.location.search;
        if (hash) {
            history.replaceState(null, '', base + hash);
        } else if (window.location.hash) {
            history.replaceState(null, '', base);
        }
    }

    // Replaces the whole table with the state in the URL hash (missing parts take defaults)
    function importStateFromUrl() {
        picker.close(); // an open picker belongs to the old table (seat, cards in use)
        const parsed = parseShareHash(window.location.hash);

        state.numPlayers = parsed.numPlayers;
        dom.numPlayersSelect.value = String(parsed.numPlayers);
        state.heroCards = parsed.heroCards;
        state.boardCards = parsed.boardCards;
        state.opponentCards = parsed.opponentCards;
        state.exclusions = parsed.exclusions;
        potOdds.setInputs(parsed.pot, parsed.call);

        TableView.renderHeroAndBoard(state);
        renderExclusions();
        updateOpponentsCount();

        if (parsed.rejected.length > 0) {
            showToast(`⚠️ Ignored in link (invalid, duplicate or extra): ${parsed.rejected.join(' · ')}`, 6000);
        }

        if (state.heroCards[0] !== null && state.heroCards[1] !== null) {
            triggerSimulation();
        } else {
            resetResults({ syncUrl: false });
        }
    }

    // --- Wiring ---

    function setupEventListeners() {
        dom.numPlayersSelect.addEventListener('change', (e) => {
            state.numPlayers = parseInt(e.target.value, 10);
            updateOpponentsCount();
            triggerSimulation();
        });

        dom.burnCardsCheck.addEventListener('change', (e) => {
            state.burnCards = e.target.checked;
            triggerSimulation();
        });

        dom.excludeChecks.forEach(box => {
            box.addEventListener('change', (e) => setExclusion(box.dataset.street, e.target.checked));
        });

        dom.calcBtn.addEventListener('click', triggerSimulation);
        if (dom.shareBtn) dom.shareBtn.addEventListener('click', () => shareDialog.open());
        dom.clearAllBtn.addEventListener('click', clearAllCards);
        window.addEventListener('hashchange', importStateFromUrl);
    }

    function init() {
        if (dom.appVersion) dom.appVersion.textContent = `v${APP_VERSION}`;

        // Browsers may restore form controls on reload; the table always starts from its defaults
        dom.numPlayersSelect.value = String(state.numPlayers);
        dom.burnCardsCheck.checked = state.burnCards;
        initThemeFallback();

        sim = createSimController({
            onJobResult: handleJobResult,
            onProgress: (fraction) => results.setProgress(fraction),
            onFinish: () => results.clearProgress(),
            onError: (statusText) => {
                results.clearProgress();
                potOdds.setEquity(null);
                results.setStatus(statusText);
            }
        });
        results = createResultsPanel();
        outsPanel = createOutsPanel();
        potOdds = createPotOddsPanel({ onInputsChange: () => exportStateToUrl() });
        shareDialog = createShareDialog({
            getShareUrl: () => {
                exportStateToUrl();
                return window.location.href;
            }
        });
        picker = createCardPicker({
            getUsedCards: (slotId) => usedCardIds(state, slotId),
            onPick: (slotId, cardId) => {
                setCardInSlot(slotId, cardId);
                triggerSimulation();
            },
            onClear: (slotId) => {
                setCardInSlot(slotId, null);
                triggerSimulation();
            }
        });

        updateOpponentsCount(); // also binds clicks on every card slot
        renderExclusions();
        setupEventListeners();
        resetResults({ syncUrl: false });

        // Check if URL has shared hand
        if (window.location.hash) {
            importStateFromUrl();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
