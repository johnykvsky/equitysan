/**
 * Simulation controller: runs a list of simulation jobs in a Web Worker, or on the main
 * thread when no worker is available. Every run gets a request id; results from an older
 * run are dropped, and a worker busy with an outdated run is replaced rather than queued.
 *
 * Dependencies are injectable so the controller can be unit tested without a browser.
 */

/**
 * @param {Object} options
 * @param {Function} options.onJobResult - (key, results) for each finished job, in order
 * @param {Function} [options.onProgress] - (fraction 0..1) progress of the 'current' job
 * @param {Function} [options.onFinish] - () after the last job of a run
 * @param {Function} [options.onError] - (statusText, error) when a run fails
 * @param {string} [options.workerUrl='js/worker.js']
 * @param {Function|null} [options.createWorker] - (url) => Worker; return/throw to signal no worker
 * @param {Function} [options.runJob] - (params) => results; defaults to runSimulation
 * @param {Function} [options.schedule] - (fn, ms) => void; defaults to setTimeout
 */
function createSimController({
    onJobResult,
    onProgress = () => {},
    onFinish = () => {},
    onError = () => {},
    workerUrl = 'js/worker.js',
    createWorker = (url) => new Worker(url),
    runJob = (params) => runSimulation(params),
    schedule = (fn, ms) => setTimeout(fn, ms)
}) {
    let worker = null;
    let requestId = 0;
    let busy = false;
    let lastJobs = null;

    function startWorker() {
        try {
            worker = createWorker ? createWorker(workerUrl) : null;
        } catch (e) {
            console.warn('Web Worker creation failed (e.g. file:// protocol); falling back to main-thread calculation.');
            worker = null;
        }
        if (!worker) return;

        worker.onmessage = handleWorkerMessage;
        worker.onerror = (e) => {
            if (e && e.preventDefault) e.preventDefault();
            console.warn('Worker error; falling back to main-thread execution.');
            stopWorker();
            // Re-run whatever was in flight so the calculation does not hang
            if (busy && lastJobs) run(lastJobs);
        };
    }

    function stopWorker() {
        if (worker) {
            worker.onmessage = null;
            worker.onerror = null;
            worker.terminate();
        }
        worker = null;
    }

    // A worker still busy with an outdated run is replaced, not queued behind
    function replaceBusyWorker() {
        if (busy && worker) {
            stopWorker();
            startWorker();
        }
    }

    function finish() {
        busy = false;
        onFinish();
    }

    function handleWorkerMessage(e) {
        const { id, type, key, progress, results, error } = e.data;
        if (id !== requestId) return; // stale result from an older run

        if (type === 'PROGRESS') {
            onProgress(progress);
        } else if (type === 'JOB_RESULT') {
            onJobResult(key, results);
        } else if (type === 'DONE') {
            finish();
        } else if (type === 'ERROR') {
            finish();
            onError('Simulation error', error);
            console.error('Worker simulation error:', error);
        }
    }

    // Fallback without a worker: one job per tick so the page stays responsive between jobs
    function runOnMainThread(id, jobs) {
        let index = 0;
        const step = () => {
            if (id !== requestId) return; // superseded by a newer run
            if (index >= jobs.length) {
                finish();
                return;
            }
            const { key, params } = jobs[index++];
            try {
                onJobResult(key, runJob(params));
            } catch (e) {
                console.error(e);
                finish();
                onError('Error', e);
                return;
            }
            schedule(step, 0);
        };
        schedule(step, 20);
    }

    /** Starts a run of jobs ([{ key, params }]), superseding any run in flight. */
    function run(jobs) {
        replaceBusyWorker();
        const id = ++requestId;
        busy = true;
        lastJobs = jobs;
        if (worker) {
            worker.postMessage({ id, type: 'SIMULATE_JOBS', jobs });
        } else {
            runOnMainThread(id, jobs);
        }
    }

    /** Cancels the run in flight; its results will never be delivered. */
    function cancel() {
        replaceBusyWorker();
        requestId++;
        busy = false;
        lastJobs = null;
    }

    startWorker();

    return {
        run,
        cancel,
        isBusy: () => busy,
        hasWorker: () => worker !== null
    };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createSimController };
}
