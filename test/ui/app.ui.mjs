/**
 * UI scenarios for the main page (index.html), run in headless Firefox by test/ui/run.mjs.
 * Each check() reads the real DOM after real clicks, so this covers wiring the Node suites cannot.
 */

const text = (id) => `document.getElementById('${id}').textContent.trim()`;
const idle = `(${text('calcStatusText')}.startsWith('Calculated') || ${text('calcStatusText')}.startsWith('Exact')) && !document.getElementById('simProgressBar').classList.contains('active')`;
// All 4 timeline values (or as many as expected) are filled
const snapshot = `({
    status: ${text('calcStatusText')}, equity: ${text('heroEquityVal')}, badge: ${text('trialsBadge')},
    desc: ${text('heroHandDesc')},
    timeline: ['preFlopWinPct','preTurnWinPct','preRiverWinPct','riverWinPct'].map(i => document.getElementById(i).textContent.trim()),
    deltas: ['preTurnDelta','preRiverDelta','riverDelta'].map(i => document.getElementById(i).textContent.trim()),
    ev: ${text('potEvVal')}, evBadge: ${text('evBadge')},
    quads: ${text('pct-cat-8')},
    slots: ['hero-0','hero-1','flop-0','flop-1','flop-2','turn-0','river-0'].map(i => document.getElementById(i).classList.contains('has-card')),
    players: document.getElementById('numPlayers').value,
    toast: ${text('toastNotification')},
    hash: location.hash
})`;

export async function appScenarios(b, mode) {
    const { load, evaluate, waitFor, check, sleep, send } = b;
    console.log(`\n=== ${mode} ===`);

    // 1. Shared river link loads and fills the whole timeline (worker batch / main-thread batch)
    await load('#hero=As,Kd&board=9s,7c,2d,Kh,3c&p=3&pot=100&call=25');
    await waitFor(`${idle} && document.getElementById('preRiverWinPct').textContent.trim() !== '-%' && document.getElementById('riverWinPct').textContent.trim() !== '-%'`);
    let s = await evaluate(snapshot);
    check(s.slots.every(Boolean), 'Shared link: all 7 hero/board cards restored', s.slots);
    check(s.players === '3', 'Shared link: player count restored', s.players);
    check(s.timeline.every(v => v !== '-%'), 'River: all 4 timeline steps filled', s.timeline);
    check(s.timeline[3] === s.equity, 'River: river step equals the main equity figure', [s.timeline[3], s.equity]);
    check(s.deltas.every(d => /^[+-]?\d+\.\d%$/.test(d)), 'River: every step shows a change', s.deltas);
    check(s.deltas.every((d, i) => Math.abs(parseFloat(d) - (parseFloat(s.timeline[i + 1]) - parseFloat(s.timeline[i]))) < 1e-9),
        'River: each change equals the difference of the figures shown', [s.timeline, s.deltas]);
    check(s.hash.includes('hero=As,Kd') && s.hash.includes('pot=100'), 'Shared link: hash kept after calculation', s.hash);

    // 1b. Flop: outs panel and flop timeline step
    await load('#hero=As,Ks&board=Qs,7s,2d&p=2');
    await waitFor(`${idle} && document.getElementById('preTurnWinPct').textContent.trim() !== '-%'`);
    const outsText = await evaluate(`document.getElementById('outsContent').innerText`);
    check(outsText.includes('Nut Flush Draw') && /total outs\s*15/i.test(outsText), 'Flop: outs panel shows the nut flush draw and 15 outs', outsText.slice(0, 120));
    check(await evaluate(text('outsStatusText')) === 'Flop Dealt', 'Flop: outs status says Flop Dealt');
    s = await evaluate(snapshot);
    check(s.timeline[0] !== '-%' && s.timeline[1] === s.equity, 'Flop: pre-flop baseline and flop step filled', s.timeline);

    // 2. Stale results: switch from a slow table to the opposite hand immediately; the old result must never show
    await load('#hero=7c,2d&opp0=As,Ah&p=2');
    await waitFor(idle);
    await evaluate(`(() => {
        window.__seen = [];
        new MutationObserver(() => window.__seen.push(document.getElementById('heroEquityVal').textContent.trim()))
            .observe(document.getElementById('heroEquityVal'), { childList: true, characterData: true, subtree: true });
        location.hash = '#hero=8c,3d&p=10';           // slow: 10 players, Monte Carlo
        setTimeout(() => { location.hash = '#hero=As,Ah&opp0=7c,2d&p=2'; }, 15);  // then AA vs 72o
        return true;
    })()`);
    await sleep(300);
    await waitFor(idle);
    const seen = await evaluate('window.__seen');
    const nums = seen.filter(v => v !== '-%').map(parseFloat);
    check(nums.length > 0 && nums.every(n => n > 80), 'Stale results: only AA-vs-72o equity (>80%) displayed after switching', seen);

    // 3. Unfinished street: 2 flop cards still play
    await load('#hero=As,Ah&board=Ad,Ac,,Kh&p=2');
    await waitFor(idle.replace(/startsWith\('Calculated'\)/, "startsWith('Calculated')"));
    await waitFor(`${text('calcStatusText')}.includes('unfinished')`);
    s = await evaluate(snapshot);
    check(s.quads === '100.0%', 'Unfinished street: AA + Ad Ac (flop) + Kh (turn) = quads in 100% of runouts', s.quads);
    check(s.status.includes('unfinished street'), 'Unfinished street: status says so', s.status);
    check(s.desc.includes('Four of a Kind'), 'Unfinished street: hand description uses the known board cards', s.desc);

    // 4. Drawing dead: advisor says fold with EV = -call
    await load('#hero=7c,2d&opp0=As,Ah&board=Ad,Ks,Qs,9h,3c&p=2&pot=100&call=25');
    await waitFor(idle);
    s = await evaluate(snapshot);
    check(s.equity === '0.0%', 'Drawing dead: 0.0% equity', s.equity);
    check(s.evBadge === '-EV Fold', 'Drawing dead: badge says -EV Fold (not "Select Cards")', s.evBadge);
    check(s.ev === '-$25.00', 'Drawing dead: EV is -$25.00', s.ev);

    // 4b. Split pot (royal flush on board): 50% equity vs 50% required is break-even; typing updates the advice and the link
    await load('#hero=2c,3d&opp0=2h,3s&board=As,Ks,Qs,Js,Ts&p=2&pot=25&call=25');
    await waitFor(idle);
    s = await evaluate(snapshot);
    check(s.equity === '50.0%' && s.evBadge === 'Break-even' && s.ev === '$0.00', 'Split pot: break-even call, EV $0.00', [s.equity, s.evBadge, s.ev]);
    await evaluate(`(() => { const i = document.getElementById('potSizeInput'); i.value = '75'; i.dispatchEvent(new Event('input')); return true; })()`);
    s = await evaluate(snapshot);
    check(await evaluate(text('potReqEquityVal')) === '25.0%' && s.evBadge === '+EV Call' && s.ev === '+$25.00',
        'Typing a pot: required 25 / 100 = 25%, EV 0.5 x 100 - 25 = +$25.00', [s.evBadge, s.ev]);
    check(s.hash.includes('pot=75') && s.hash.includes('call=25'), 'Typing a pot: share link updated at once', s.hash);

    // 4c. Monte Carlo result: the badge shows the margin, and a decision inside it is a close call
    await load('#hero=Ah,Kh&p=6');
    await waitFor(idle);
    s = await evaluate(snapshot);
    check(/^50,000 Trials \(±0\.[1-4]%\)$/.test(s.badge), 'Monte Carlo: 50,000 trials with a margin of at most ±0.4%', s.badge);
    const setAmounts = (pot, call) => `(() => { for (const [id, v] of [['potSizeInput', '${pot}'], ['callAmountInput', '${call}']]) {
        const i = document.getElementById(id); i.value = v; i.dispatchEvent(new Event('input')); } return true; })()`;
    const eq = parseFloat(s.equity);
    const nearPot = (req) => (1000 * (100 - req) / req).toFixed(2);   // pot that needs `req`% equity, calling 1000
    await evaluate(setAmounts(nearPot(eq + 0.2), 1000));
    s = await evaluate(snapshot);
    check(s.evBadge.startsWith('Close Call (±'), 'Equity within the margin of the required equity: Close Call', [s.equity, s.evBadge]);
    check(/^\d+\.\d% ±0\.\d%$/.test(await evaluate(text('potHeroEquityVal'))), 'Advisor shows Hero equity with its margin', await evaluate(text('potHeroEquityVal')));
    await evaluate(setAmounts(nearPot(eq - 5), 1000));
    s = await evaluate(snapshot);
    check(s.evBadge === '+EV Call', 'Equity 5% above the required equity: clear +EV Call', [s.equity, s.evBadge]);

    // 4d. Flop heads-up against a random hand is exact now (1,081 runouts x 990 holdings)
    await load('#hero=Ah,Kh&board=Qh,7h,2c&p=2');
    await waitFor(`${idle} && ${text('trialsBadge')}.startsWith('Exact')`, 30000);
    s = await evaluate(snapshot);
    check(s.badge === 'Exact (1,070,190 Runouts)' && s.status === 'Exact Math', 'Heads-up flop vs a random hand: exact', [s.badge, s.status]);
    check(s.equity === '72.7%', 'Heads-up flop exact: AhKh on Qh7h2c = 72.7%', s.equity);

    // 5. Hash change replaces the table; duplicates are rejected with a message
    await evaluate(`location.hash = '#hero=Qh,Qd&board=Qh,5c,5d'; true`);
    await waitFor(`${text('heroHandDesc')}.includes('Pocket Queens')`);
    await sleep(200);
    s = await evaluate(snapshot);
    check(JSON.stringify(s.slots) === JSON.stringify([true, true, false, true, true, false, false]),
        'Hash change: old turn/river and duplicate Qh cleared (flop-0 empty)', s.slots);
    check(s.players === '6', 'Hash change: player count back to default', s.players);
    check(s.toast.includes('Qh'), 'Hash change: duplicate card reported to the user', s.toast);
    check(s.ev === '-' && s.evBadge === 'Enter Pot & Bet', 'Hash change: pot/call cleared', [s.ev, s.evBadge]);

    // 8. Exclude streets: in reverse deal order only, results match the shorter board
    await load('#hero=As,Kd&board=9s,7c,2d,Kh,3c&p=2');
    await waitFor(`${idle} && document.getElementById('riverWinPct').textContent.trim() !== '-%'`);
    const exState = `['Flop','Turn','River'].map(s => { const b = document.getElementById('exclude' + s); return (b.checked ? 'x' : '-') + (b.disabled ? 'D' : 'e'); }).join(' ')`;
    check(await evaluate(exState) === '-D -D -e', 'Exclude: only River can be excluded on a full board', await evaluate(exState));
    await evaluate(`document.getElementById('excludeRiver').click(); true`);
    await waitFor(`${idle} && ${text('heroHandDesc')} !== ''`);
    await sleep(200);
    s = await evaluate(snapshot);
    check(await evaluate(exState) === '-D -e xe', 'Exclude: after River, Turn becomes available', await evaluate(exState));
    check(await evaluate(`document.getElementById('river-0').classList.contains('excluded')`), 'Exclude: excluded River card is dimmed');
    check(s.timeline[2] === s.equity && s.timeline[3] === '-%', 'Exclude River: calculated as the turn street', s.timeline);
    check(s.hash.includes('ex=river') && s.slots[6], 'Exclude River: card kept on the table, exclusion in the link', s.hash);
    await evaluate(`document.getElementById('excludeTurn').click(); true`);
    await evaluate(`document.getElementById('excludeFlop').click(); true`);
    await waitFor(`${idle} && document.getElementById('preTurnWinPct').textContent.trim() === '-%'`);
    s = await evaluate(snapshot);
    check(await evaluate(exState) === 'xe xD xD', 'Exclude: River, Turn, Flop excluded in order', await evaluate(exState));
    check(s.timeline[0] === s.equity && s.desc.includes('Hole Cards'), 'Exclude Flop: calculated pre-flop', [s.timeline, s.desc]);
    await evaluate(`document.getElementById('excludeFlop').click(); true`);
    await waitFor(`${idle} && document.getElementById('preTurnWinPct').textContent.trim() !== '-%'`);
    check(await evaluate(exState) === '-e xe xD', 'Exclude: re-including Flop leaves Turn and River excluded', await evaluate(exState));

    // 9. Make Hero: swaps Hero's cards with an opponent's
    await load('#hero=7c,2d&opp1=As,Ah&p=3');
    await waitFor(idle);
    check(await evaluate(`document.querySelector('#opp-box-0 .btn-make-hero').disabled`), 'Make Hero: disabled for a random-hand opponent');
    await evaluate(`document.querySelector('#opp-box-1 .btn-make-hero').click(); true`);
    await waitFor(`${idle} && location.hash.includes('hero=As,Ah')`);
    s = await evaluate(snapshot);
    check(s.hash.includes('opp1=7c,2d') && s.desc.includes('Aces'), 'Make Hero: opponent hand becomes Hero, Hero hand goes to that seat', [s.hash, s.desc]);
    check(parseFloat(s.equity) > 60, 'Make Hero: equity recalculated for the new Hero', s.equity);

    // 10. Share Hand round trip built by clicks: 7 players, Hero + 3 opponents (full and half hands), full board
    await load('');
    const SUIT = { s: 0, h: 1, d: 2, c: 3 };
    const pickCard = async (slotId, code) => {
        await evaluate(`document.getElementById('${slotId}').click(); true`);
        await evaluate(`document.querySelector('.suit-btn[data-suit="${SUIT[code.slice(-1)]}"]').click(); true`);
        await evaluate(`[...document.querySelectorAll('#rankPickerGrid .rank-card-btn')].find(b => b.querySelector('.rank-symbol').textContent.trim() === '${code.slice(0, -1)}').click(); true`);
    };
    // Every slot on the table -> card shown in it ('' when empty)
    const tableCards = `Object.fromEntries([...document.querySelectorAll('.card-slot[data-slot]')].map(el =>
        [el.dataset.slot, el.classList.contains('has-card') ? el.querySelector('.card-rank').textContent.trim() + el.querySelector('.card-suit').textContent.trim() : '']))`;
    await evaluate(`(() => { const s = document.getElementById('numPlayers'); s.value = '7'; s.dispatchEvent(new Event('change')); return true; })()`);
    const picks = {
        'hero-0': 'As', 'hero-1': 'Kd', 'flop-0': '9s', 'flop-1': '7c', 'flop-2': '2d', 'turn-0': '10h', 'river-0': '3c',
        'opp-0-0': 'Qh', 'opp-0-1': 'Qc', 'opp-2-0': '5s', 'opp-5-1': 'Jd'
    };
    for (const [slotId, code] of Object.entries(picks)) await pickCard(slotId, code);
    await evaluate(`document.getElementById('excludeRiver').click(); true`);
    await waitFor(idle);
    const before = await evaluate(tableCards);
    check(Object.keys(before).length === 7 + 12 && Object.values(before).filter(Boolean).length === 11,
        'Share setup: 7 players = 6 opponent seats, 11 cards placed by clicks', before);
    await evaluate(`document.getElementById('shareBtn').click(); true`);
    const sharedUrl = await evaluate(`document.getElementById('shareUrlInput').value`);
    await evaluate(`document.getElementById('closeShareModalBtn').click(); true`);
    check(sharedUrl.includes('p=7') && sharedUrl.includes('opp0=Qh,Qc') && sharedUrl.includes('opp2=5s,') && sharedUrl.includes('opp5=,Jd'),
        'Share: link has the player count and every opponent card', sharedUrl);

    await load(sharedUrl.slice(sharedUrl.indexOf('#')));   // fresh page from the shared link
    await waitFor(idle);
    const after = await evaluate(tableCards);
    check(JSON.stringify(after) === JSON.stringify(before), 'Shared link: every card back in the same slot for every player', { before, after });
    s = await evaluate(snapshot);
    check(s.players === '7' && await evaluate(`document.querySelectorAll('.opponent-card-box').length`) === 6,
        'Shared link: 7 players with 6 opponent seats', s.players);
    check(await evaluate(`document.getElementById('excludeRiver').checked`), 'Shared link: River exclusion restored');
    check(await evaluate(`['opp-box-1','opp-box-3','opp-box-4'].every(b => document.querySelector('#' + b + ' .opp-status').textContent.trim() === 'Random Hand')`),
        'Shared link: opponents without cards stay random');
    check(await evaluate(`location.hash`) === sharedUrl.slice(sharedUrl.indexOf('#')), 'Shared link: hash unchanged after recalculating');

    // 11. A link without Hero cards still keeps the board and opponent cards
    await load('#board=9s,7c,2d&opp3=Qh,Qc&p=8');
    await sleep(200);
    const noHero = await evaluate(tableCards);
    check(noHero['flop-2'] === '2♦' && noHero['opp-3-1'] === 'Q♣' && await evaluate(`document.getElementById('numPlayers').value`) === '8',
        'Link without Hero cards: board, opponent cards and players restored', noHero);
    await pickCard('hero-0', 'As');
    await sleep(100);
    check((await evaluate('location.hash')).startsWith('#hero=As,&board=9s,7c,2d&opp3=Qh,Qc&p=8'),
        'Half-filled Hero hand is kept in the link', await evaluate('location.hash'));

    // 7. Card picker, share modal and reset, driven by clicks
    await load('');
    const click = (sel) => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);
    const rankBtn = (sym) => `[...document.querySelectorAll('#rankPickerGrid .rank-card-btn')].find(b => b.querySelector('.rank-symbol').textContent.trim() === '${sym}')`;
    await click('#hero-0');
    check(await evaluate(`document.getElementById('cardPickerModal').classList.contains('open')`), 'Picker: opens on slot click');
    check(await evaluate(text('pickerModalTitle')) === 'Select Hero Card 1', 'Picker: title for hero card 1', await evaluate(text('pickerModalTitle')));
    check(await evaluate(`document.querySelectorAll('#rankPickerGrid .rank-card-btn').length`) === 0, 'Picker: no ranks before a suit is chosen');
    await click('.suit-btn[data-suit="0"]');
    check(await evaluate(`document.querySelectorAll('#rankPickerGrid .rank-card-btn').length`) === 13, 'Picker: 13 ranks after choosing spades');
    await evaluate(`${rankBtn('A')}.click(); true`);
    check(await evaluate(`!document.getElementById('cardPickerModal').classList.contains('open') && document.getElementById('hero-0').classList.contains('has-card')`),
        'Picker: choosing a card fills the slot and closes');
    await click('#hero-1');
    await click('.suit-btn[data-suit="0"]');
    check(await evaluate(`${rankBtn('A')}.disabled`), 'Picker: card already in use (A♠) is disabled');
    await evaluate(`${rankBtn('K')}.click(); true`);
    await waitFor(idle);
    s = await evaluate(snapshot);
    check(s.equity !== '-%' && s.desc === 'Hole Cards: A-K Suited', 'Picker: two hole cards trigger a calculation', [s.equity, s.desc]);
    await click('#opp-0-0');
    check(await evaluate(text('pickerModalTitle')) === 'Select Opponent 1 Card 1', 'Picker: title for an opponent card', await evaluate(text('pickerModalTitle')));
    const oppStatus = `document.querySelector('#opp-box-0 .opp-status').textContent.trim()`;
    check(await evaluate(oppStatus) === 'Random Hand', 'Opponent: starts as Random Hand');
    await click('.suit-btn[data-suit="2"]');
    await evaluate(`${rankBtn('Q')}.click(); true`);
    check(await evaluate(oppStatus) === 'Custom Hand', 'Opponent: picking a card changes the label to Custom Hand', await evaluate(oppStatus));
    await click('#opp-0-0');
    await click('#clearSlotBtn');
    check(await evaluate(oppStatus) === 'Random Hand', 'Opponent: clearing the card changes it back to Random Hand', await evaluate(oppStatus));
    await click('#opp-0-0');
    await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`);
    check(await evaluate(`!document.getElementById('cardPickerModal').classList.contains('open')`), 'Picker: Escape closes it');
    await click('#hero-1');
    await click('#clearSlotBtn');
    check(await evaluate(`!document.getElementById('hero-1').classList.contains('has-card')`) &&
        (await evaluate(text('hero-1'))).includes('Card 2'), 'Picker: Clear empties the slot and restores its label');
    await click('#hero-1');
    await click('.suit-btn[data-suit="1"]');
    await evaluate(`${rankBtn('K')}.click(); true`);
    await waitFor(idle);
    await click('#shareBtn');
    const shareUrl = await evaluate(`document.getElementById('shareUrlInput').value`);
    check(await evaluate(`document.getElementById('shareModal').classList.contains('open')`) && shareUrl.includes('#hero=As,Kh'),
        'Share: modal opens with the hand link', shareUrl);
    await click('#closeShareModalBtn');
    await click('#clearAllBtn');
    s = await evaluate(snapshot);
    check(s.slots.every(v => !v) && s.equity === '-%' && !s.hash, 'Reset Table: clears cards, results and link', s);

    // 6. Clearing the hash clears the table
    await evaluate(`location.hash = ''; true`);
    await waitFor(`!document.getElementById('hero-0').classList.contains('has-card')`);
    s = await evaluate(snapshot);
    check(s.slots.every(v => !v) && s.equity === '-%', 'Empty hash: table cleared', s);

    // 12. Theme: built-in toggle (the site toolkit is not served here) works and is remembered
    await load('');
    const theme = `document.documentElement.dataset.theme + '|' + ${text('themeToggle')}`;
    check(await evaluate(theme) === 'dark|Theme: dark', 'Theme: dark by default', await evaluate(theme));
    await click('#themeToggle');
    await load('');
    check(await evaluate(theme) === 'light|Theme: light', 'Theme: light is remembered after a reload', await evaluate(theme));
    await click('#themeToggle');

    // 13. Reload: Firefox restores form controls, which must not disagree with the table
    await evaluate(`(() => { const p = document.getElementById('numPlayers'); p.value = '2'; p.dispatchEvent(new Event('change'));
        document.getElementById('burnCards').click(); window.__old = true; setTimeout(() => location.reload(), 0); return true; })()`);
    await sleep(300);
    await waitFor(`!window.__old && document.readyState === 'complete' && document.querySelectorAll('.opponent-card-box').length > 0`);
    const controls = await evaluate(`[Number(document.getElementById('numPlayers').value) - 1, document.querySelectorAll('.opponent-card-box').length, document.getElementById('burnCards').checked]`);
    check(controls[0] === controls[1] && controls[2] === true, 'Reload: player count matches the seats, burn cards back to default', controls);

    // 14. Pocket pair wording
    await load('#hero=6s,6h&p=2');
    await waitFor(idle);
    check(await evaluate(text('heroHandDesc')) === 'Hole Cards: Pocket Sixes', 'Pocket pair: "Pocket Sixes"', await evaluate(text('heroHandDesc')));

    // 15. A hash change closes an open picker, so its outdated card list cannot deal a duplicate
    await click('#flop-0');
    await click('.suit-btn[data-suit="1"]');
    await evaluate(`location.hash = '#hero=Qh,Qd&p=12'; true`);
    await waitFor(`${text('heroHandDesc')}.includes('Queens')`);
    check(await evaluate(`!document.getElementById('cardPickerModal').classList.contains('open')`), 'Hash change: open picker is closed');
    check((await evaluate(text('toastNotification'))).includes('p=12'), 'Link with 12 players: reported to the user', await evaluate(text('toastNotification')));

    // 16. Toasts: an earlier message must not hide a later one
    await evaluate(`showToast('one', 300); showToast('two', 5000); true`);
    await sleep(600);
    check(await evaluate(`document.getElementById('toastNotification').classList.contains('show')`), 'Toast: second message outlives the first one');

    // 17. Copy: success is only claimed when the copy worked
    await evaluate(`Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }); document.execCommand = () => false; true`);
    await click('#shareBtn');
    await click('#copyShareBtn');
    check((await evaluate(text('toastNotification'))).includes('Could not copy'), 'Share: a failed copy is reported as failed', await evaluate(text('toastNotification')));
    await click('#closeShareModalBtn');

    // 18. Keyboard: slots open with Enter, focus moves into the picker and back; closed dialogs cannot take focus
    await load('');
    check(await evaluate(`(() => { const b = document.getElementById('clearSlotBtn'); b.focus(); return document.activeElement !== b; })()`), 'Keyboard: closed dialog is not focusable');
    await evaluate(`document.getElementById('hero-0').focus(); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); true`);
    check(await evaluate(`document.getElementById('cardPickerModal').classList.contains('open') && document.activeElement.classList.contains('picker-modal')`),
        'Keyboard: Enter on a slot opens the picker and focuses it');
    await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`);
    check(await evaluate(`document.activeElement.id`) === 'hero-0', 'Keyboard: focus returns to the slot', await evaluate(`document.activeElement.id`));

    // 19. Phone width: nothing sticks out sideways
    const context = (await send('browsingContext.getTree', {})).contexts[0].context;
    await send('browsingContext.setViewport', { context, viewport: { width: 360, height: 740 } });
    const widths = await evaluate(`[document.documentElement.scrollWidth, document.documentElement.clientWidth]`);
    check(widths[0] <= widths[1], 'Layout: no sideways scrolling at 360px', widths);
    await send('browsingContext.setViewport', { context, viewport: null });
}
