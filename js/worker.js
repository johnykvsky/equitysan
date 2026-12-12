/**
 * Web Worker for running poker simulations off the main thread.
 *
 * Message in:  { id, type: 'SIMULATE_JOBS', jobs: [{ key, params }] }
 * Messages out (all tagged with the request id, so the page can drop stale ones):
 *   { id, type: 'PROGRESS', key, progress }   - only for the 'current' job
 *   { id, type: 'JOB_RESULT', key, results }  - one per job, in order
 *   { id, type: 'DONE' }
 *   { id, type: 'ERROR', error }
 */

self.importScripts('cards.js', 'evaluator.js', 'random.js', 'simulator.js');

self.onmessage = function (e) {
    const { id, type, jobs } = e.data;
    if (type !== 'SIMULATE_JOBS') return;

    try {
        for (const { key, params } of jobs) {
            const onProgress = key === 'current'
                ? (progress) => self.postMessage({ id, type: 'PROGRESS', key, progress })
                : undefined;
            const results = runSimulation(params, onProgress);
            self.postMessage({ id, type: 'JOB_RESULT', key, results });
        }
        self.postMessage({ id, type: 'DONE' });
    } catch (err) {
        self.postMessage({ id, type: 'ERROR', error: err.message });
    }
};
