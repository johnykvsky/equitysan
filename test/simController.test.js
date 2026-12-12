/**
 * Simulation Controller Unit Tests
 * Worker lifecycle, stale-result dropping, cancellation and main-thread fallback,
 * using a fake worker and a manual scheduler (no browser needed).
 */

(function (factory) {
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = factory(require);
        if (require.main === module) require('./helpers').runStandalone(module.exports);
    } else {
        window.EquitysanTestSuites.push(factory(window.browserRequire));
    }
})(function (require) {
    const { createSimController } = require('../js/simController');

    /** Fake Web Worker: records posted messages; tests reply via `emit`. */
    function createFakeWorkerFactory() {
        const workers = [];
        const factory = () => {
            const w = {
                posted: [],
                terminated: false,
                onmessage: null,
                onerror: null,
                postMessage(msg) { this.posted.push(msg); },
                terminate() { this.terminated = true; },
                emit(data) { if (this.onmessage) this.onmessage({ data }); }
            };
            workers.push(w);
            return w;
        };
        return { factory, workers };
    }

    /** Manual scheduler: queued callbacks run only when flushed. */
    function createManualScheduler() {
        const queue = [];
        return {
            schedule: (fn) => queue.push(fn),
            flush() { while (queue.length) queue.shift()(); },
            size: () => queue.length
        };
    }

    function recorder() {
        const log = { results: [], progress: [], finished: 0, errors: [] };
        return {
            log,
            callbacks: {
                onJobResult: (key, res) => log.results.push(`${key}:${res}`),
                onProgress: (p) => log.progress.push(p),
                onFinish: () => { log.finished++; },
                onError: (text) => log.errors.push(text)
            }
        };
    }

    /** Runs fn with console.warn/error silenced (for tests that trigger expected errors). */
    function quietly(fn) {
        const { warn, error } = console;
        console.warn = console.error = () => {};
        try { fn(); } finally { console.warn = warn; console.error = error; }
    }

    const jobs = (tag, keys = ['current', 'preFlop']) => keys.map(key => ({ key, params: `${tag}-${key}` }));

    function runSimControllerTests(suite) {
        suite.section('Simulation Controller: Main-Thread Fallback');

        {
            const sched = createManualScheduler();
            const { log, callbacks } = recorder();
            const sim = createSimController({ ...callbacks, createWorker: null, runJob: (p) => p, schedule: sched.schedule });
            suite.assertEqual(sim.hasWorker(), false, 'No worker factory: runs on the main thread');
            sim.run(jobs('A'));
            suite.assertEqual(sim.isBusy(), true, 'Busy while a run is in flight');
            sched.flush();
            suite.assertEqual(log.results.join(), 'current:A-current,preFlop:A-preFlop', 'Jobs delivered in order, current first');
            suite.assertEqual(log.finished, 1, 'onFinish called once after the last job');
            suite.assertEqual(sim.isBusy(), false, 'Not busy after the run finishes');
        }

        {
            const sched = createManualScheduler();
            const { log, callbacks } = recorder();
            const sim = createSimController({ ...callbacks, createWorker: null, runJob: (p) => p, schedule: sched.schedule });
            sim.run(jobs('A'));
            sim.run(jobs('B'));
            sched.flush();
            suite.assertEqual(log.results.join(), 'current:B-current,preFlop:B-preFlop', 'A newer run supersedes the old one: only its results arrive');
            suite.assertEqual(log.finished, 1, 'Superseded run never reports finishing');
        }

        {
            const sched = createManualScheduler();
            const { log, callbacks } = recorder();
            const sim = createSimController({ ...callbacks, createWorker: null, runJob: (p) => p, schedule: sched.schedule });
            sim.run(jobs('A'));
            sim.cancel();
            sched.flush();
            suite.assertEqual(log.results.length + log.finished, 0, 'cancel(): no results or finish are delivered');
            suite.assertEqual(sim.isBusy(), false, 'cancel(): not busy');
        }

        {
            const sched = createManualScheduler();
            const { log, callbacks } = recorder();
            const sim = createSimController({
                ...callbacks, createWorker: null, schedule: sched.schedule,
                runJob: (p) => { if (p.endsWith('preFlop')) throw new Error('boom'); return p; }
            });
            sim.run(jobs('A'));
            quietly(() => sched.flush());
            suite.assertEqual(log.results.join(), 'current:A-current', 'Main-thread error: earlier results kept');
            suite.assertEqual(log.errors.join(), 'Error', 'Main-thread error: reported with status "Error"');
            suite.assertEqual(sim.isBusy(), false, 'Main-thread error: run ends');
        }

        {
            const sched = createManualScheduler();
            const { log, callbacks } = recorder();
            let sim;
            quietly(() => { sim = createSimController({ ...callbacks, createWorker: () => { throw new Error('blocked'); }, runJob: (p) => p, schedule: sched.schedule }); });
            suite.assertEqual(sim.hasWorker(), false, 'Worker creation throws (e.g. file://): falls back to main thread');
            sim.run(jobs('A', ['current']));
            sched.flush();
            suite.assertEqual(log.results.join(), 'current:A-current', 'Fallback run delivers results');
        }

        suite.section('Simulation Controller: Web Worker');

        {
            const { factory, workers } = createFakeWorkerFactory();
            const { log, callbacks } = recorder();
            const sim = createSimController({ ...callbacks, createWorker: factory, runJob: (p) => p });
            suite.assertEqual(sim.hasWorker(), true, 'Worker created at start');
            sim.run(jobs('A'));
            const msg = workers[0].posted[0];
            suite.assertEqual(msg.type, 'SIMULATE_JOBS', 'Run posts one SIMULATE_JOBS message');
            suite.assertEqual(msg.jobs.length, 2, 'Message carries every job');

            workers[0].emit({ id: msg.id, type: 'PROGRESS', key: 'current', progress: 0.5 });
            workers[0].emit({ id: msg.id, type: 'JOB_RESULT', key: 'current', results: 'R1' });
            workers[0].emit({ id: msg.id - 1, type: 'JOB_RESULT', key: 'current', results: 'STALE' });
            workers[0].emit({ id: msg.id, type: 'DONE' });
            suite.assertEqual(log.progress.join(), '0.5', 'Progress forwarded');
            suite.assertEqual(log.results.join(), 'current:R1', 'Messages with an old request id are dropped');
            suite.assertEqual(log.finished, 1, 'DONE finishes the run');
            suite.assertEqual(workers.length, 1, 'Idle worker is reused for the next run');
        }

        {
            const { factory, workers } = createFakeWorkerFactory();
            const { log, callbacks } = recorder();
            const sim = createSimController({ ...callbacks, createWorker: factory, runJob: (p) => p });
            sim.run(jobs('A'));
            sim.run(jobs('B'));
            suite.assertEqual(workers[0].terminated, true, 'Busy worker is terminated when a new run starts');
            suite.assertEqual(workers.length, 2, 'A fresh worker takes the new run');
            suite.assertEqual(workers[1].posted[0].jobs[0].params, 'B-current', 'New worker receives the new jobs');
            workers[0].emit({ id: workers[1].posted[0].id, type: 'JOB_RESULT', key: 'current', results: 'OLD-WORKER' });
            suite.assertEqual(log.results.length, 0, 'Terminated worker can no longer deliver results');

            sim.cancel();
            suite.assertEqual(workers[1].terminated, true, 'cancel() terminates the busy worker');
            suite.assertEqual(workers.length, 3, 'cancel() leaves a fresh worker ready');
        }

        {
            const { factory, workers } = createFakeWorkerFactory();
            const { log, callbacks } = recorder();
            const sim = createSimController({ ...callbacks, createWorker: factory, runJob: (p) => p });
            sim.run(jobs('A'));
            quietly(() => workers[0].emit({ id: workers[0].posted[0].id, type: 'ERROR', error: 'bad params' }));
            suite.assertEqual(log.errors.join(), 'Simulation error', 'Worker ERROR message reported as "Simulation error"');
            suite.assertEqual(sim.isBusy(), false, 'Worker ERROR ends the run');
        }

        {
            const { factory, workers } = createFakeWorkerFactory();
            const sched = createManualScheduler();
            const { log, callbacks } = recorder();
            const sim = createSimController({ ...callbacks, createWorker: factory, runJob: (p) => p, schedule: sched.schedule });
            sim.run(jobs('A'));
            quietly(() => workers[0].onerror({ preventDefault() {} }));
            suite.assertEqual(workers[0].terminated, true, 'Crashed worker is terminated');
            suite.assertEqual(sim.hasWorker(), false, 'After a crash the controller stays on the main thread');
            sched.flush();
            suite.assertEqual(log.results.join(), 'current:A-current,preFlop:A-preFlop', 'Run in flight is re-run on the main thread after a crash');
            suite.assertEqual(log.finished, 1, 'Re-run finishes normally');
        }

        return suite;
    }

    return { name: 'Simulation Controller', run: runSimControllerTests };
});
