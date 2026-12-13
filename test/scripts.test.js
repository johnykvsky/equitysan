/**
 * Browser Script Loading Tests
 * Loads the page's scripts (in index.html order) and the worker's scripts into one shared
 * global scope each, exactly as a browser does, to catch load-order and redeclaration
 * errors that Node's per-file module scope hides. Then drives the engine and the worker
 * message protocol inside those scopes.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { parseHand, runStandalone } = require('./helpers');

const ROOT = path.join(__dirname, '..');

/** Creates a browser-like global scope (no `require`, no `module`). */
function createBrowserScope(extra = {}) {
    return vm.createContext({ console, crypto: globalThis.crypto, setTimeout, clearTimeout, ...extra });
}

/** Runs a script file in a scope; returns the error, or null. */
function loadScript(scope, relPath) {
    try {
        vm.runInContext(fs.readFileSync(path.join(ROOT, relPath), 'utf8'), scope, { filename: relPath });
        return null;
    } catch (e) {
        return e;
    }
}

function pageScripts() {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    return [...html.matchAll(/<script src="(js\/[^"]+)"><\/script>/g)].map(m => m[1]);
}

function workerScripts() {
    const src = fs.readFileSync(path.join(ROOT, 'js/worker.js'), 'utf8');
    const call = src.match(/importScripts\(([^)]*)\)/)[1];
    return [...call.matchAll(/'([^']+)'/g)].map(m => `js/${m[1]}`);
}

function runScriptsTests(suite) {
    suite.section('Browser Scripts: Page (shared global scope)');

    const scripts = pageScripts();
    suite.assert(scripts.length >= 10 && scripts[scripts.length - 1] === 'js/app.js', `index.html lists ${scripts.length} scripts, app.js last`);
    suite.assert(scripts.every(s => fs.existsSync(path.join(ROOT, s))), 'Every script in index.html exists');

    // app.js starts the app immediately and needs a real DOM, so it is checked by the UI tests;
    // everything before it only defines functions and constants when loaded.
    const page = createBrowserScope();
    scripts.filter(s => s !== 'js/app.js').forEach(s => {
        const err = loadScript(page, s);
        suite.assert(err === null, `${s} loads after the scripts before it${err ? ` -> ${err.name}: ${err.message}` : ''}`);
    });

    const expectedGlobals = [
        'APP_VERSION', 'getCard', 'evaluateHand', 'calculateOutsAndDraws', 'secureShuffle', 'runSimulation',
        'parseSlotId', 'planSimulations', 'createSimController', 'showToast', 'TableView', 'createCardPicker',
        'createResultsPanel', 'createOutsPanel', 'createPotOddsPanel', 'createShareDialog'
    ];
    const missing = expectedGlobals.filter(name => vm.runInContext(`typeof ${name}`, page) === 'undefined');
    suite.assertEqual(missing.join(', '), '', 'Every module defines its global for app.js');

    // The engine works in the shared scope, not only as Node modules
    page.__hero = parseHand(['As', 'Ks']);
    page.__board = parseHand(['Qs', '7s', '2d']);
    suite.assertEqual(vm.runInContext('calculateOutsAndDraws(__hero, __board).outsCount', page), 15,
        'Outs engine runs in the page scope (AsKs on Qs7s2d = 15 outs)');
    suite.assertEqual(vm.runInContext("calculateOutsAndDraws(__hero, __board).draws.find(d => d.type === 'FLUSH_DRAW').name", page),
        'Nut Flush Draw (♠)', 'Draw names use the shared suit table in the page scope');
    suite.assertEqual(vm.runInContext('runSimulation({ heroCards: __hero, opponentCards: [[]], numPlayers: 2, iterations: 300 }).iterations', page), 300,
        'Simulator runs in the page scope');

    suite.section('Browser Scripts: Worker (shared global scope + message protocol)');

    const posted = [];
    const worker = createBrowserScope({ postMessage: (msg) => posted.push(msg), importScripts: () => {} });
    vm.runInContext('var self = globalThis;', worker);
    const imports = workerScripts();
    suite.assert(imports.length >= 4, `worker.js imports ${imports.join(', ')}`);
    [...imports, 'js/worker.js'].forEach(s => {
        const err = loadScript(worker, s);
        suite.assert(err === null, `${s} loads in the worker scope${err ? ` -> ${err.name}: ${err.message}` : ''}`);
    });

    const jobs = [
        { key: 'current', params: { heroCards: parseHand(['As', 'Ah']), opponentCards: [parseHand(['Ks', 'Kh'])], numPlayers: 2, communityCards: parseHand(['Qs', 'Jd', '2c', '3h']) } },
        { key: 'preFlop', params: { heroCards: parseHand(['As', 'Ah']), opponentCards: [parseHand(['Ks', 'Kh'])], numPlayers: 2, communityCards: [], iterations: 500 } }
    ];
    worker.onmessage({ data: { id: 7, type: 'SIMULATE_JOBS', jobs } });
    const types = posted.filter(m => m.type !== 'PROGRESS').map(m => `${m.type}${m.key ? ':' + m.key : ''}`);
    suite.assertEqual(types.join(), 'JOB_RESULT:current,JOB_RESULT:preFlop,DONE', 'Worker answers with one result per job, then DONE');
    suite.assert(posted.every(m => m.id === 7), 'Every worker message carries the request id');
    suite.assertCloseTo(posted.find(m => m.type === 'JOB_RESULT').results.hero.winPct, 95.45, 0.01, 'Worker result is correct (AA vs KK on Qs Jd 2c 3h: 42/44)');

    posted.length = 0;
    worker.onmessage({ data: { id: 8, type: 'SIMULATE_JOBS', jobs: [{ key: 'current', params: { heroCards: [] } }] } });
    suite.assertEqual(posted.map(m => m.type).join(), 'ERROR', 'Invalid job makes the worker reply ERROR');

    suite.section('Browser Scripts: Every Test File Is Wired Up');

    // A test file missing from the runner or the dashboard silently stops running there
    const testFiles = fs.readdirSync(__dirname).filter(f => f.endsWith('.test.js'));
    const runner = fs.readFileSync(path.join(__dirname, 'run-all.js'), 'utf8');
    const dashboard = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
    const notInRunner = testFiles.filter(f => !runner.includes(`'./${f.replace(/\.js$/, '')}'`));
    const notInDashboard = testFiles.filter(f => f !== 'scripts.test.js' && !dashboard.includes(`<script src="${f}"></script>`));
    suite.assertEqual(notInRunner.join(', '), '', `run-all.js runs every test file (${testFiles.length} found)`);
    suite.assertEqual(notInDashboard.join(', '), '', 'test/index.html loads every browser-compatible test file');

    return suite;
}


// Node only: needs fs and vm, so test/index.html does not load this suite
module.exports = { name: 'Browser Scripts', run: runScriptsTests };
if (require.main === module) runStandalone(module.exports);
