/**
 * Minimal WebDriver BiDi driver for headless Firefox (no npm packages: Node's built-in WebSocket).
 * Firefox binary: `firefox` on PATH, or set FIREFOX=/path/to/firefox.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function freePort() {
    return new Promise((resolve, reject) => {
        const srv = createServer();
        srv.on('error', reject);
        srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); });
    });
}

export async function launchBrowser() {
    const port = await freePort();
    const profile = mkdtempSync(join(tmpdir(), 'equitysan-ff-'));
    const ff = spawn(process.env.FIREFOX || 'firefox',
        ['--headless', '--no-remote', '--profile', profile, `--remote-debugging-port=${port}`], { stdio: 'ignore' });
    let spawnError = null;
    ff.on('error', (e) => { spawnError = e; });

    let ws, nextId = 1, ctx;
    const pending = new Map();
    const consoleErrors = [];
    let failures = 0;

    for (let i = 0; ; i++) {
        if (spawnError) throw new Error(`Could not start Firefox (${spawnError.message}). Install it or set FIREFOX=/path/to/firefox.`);
        try {
            ws = new WebSocket(`ws://127.0.0.1:${port}/session`);
            await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
            break;
        } catch {
            if (i >= 60) throw new Error('Could not connect to Firefox remote protocol');
            await sleep(500);
        }
    }
    ws.onmessage = (m) => {
        const msg = JSON.parse(m.data);
        if (msg.method === 'log.entryAdded' && msg.params.level === 'error') consoleErrors.push(msg.params.text);
        if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    };

    function send(method, params = {}) {
        const id = nextId++;
        ws.send(JSON.stringify({ id, method, params }));
        return new Promise((res, rej) => pending.set(id, (msg) =>
            msg.type === 'error' ? rej(new Error(`${method}: ${msg.error} ${msg.message}`)) : res(msg.result)));
    }

    function deserialize(v) {
        if (!v) return v;
        if (v.type === 'array') return v.value.map(deserialize);
        if (v.type === 'object') return Object.fromEntries(v.value.map(([k, x]) => [k, deserialize(x)]));
        return v.value;
    }

    async function evaluate(expr) {
        const r = await send('script.evaluate', { expression: expr, target: { context: ctx }, awaitPromise: true, resultOwnership: 'none' });
        if (r.type === 'exception') throw new Error('JS exception: ' + JSON.stringify(r.exceptionDetails.text));
        return deserialize(r.result);
    }

    async function navigate(url) {
        await send('browsingContext.navigate', { context: ctx, url: 'about:blank', wait: 'complete' });
        await send('browsingContext.navigate', { context: ctx, url, wait: 'complete' });
    }

    async function waitFor(expr, timeout = 15000) {
        const t0 = Date.now();
        while (Date.now() - t0 < timeout) {
            if (await evaluate(expr)) return true;
            await sleep(100);
        }
        return false;
    }

    function check(cond, label, detail) {
        console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${!cond && detail !== undefined ? '  -> ' + JSON.stringify(detail) : ''}`);
        if (!cond) failures++;
    }

    async function close() {
        try { await send('session.end'); } catch {}
        ff.kill();
        await sleep(300);
        rmSync(profile, { recursive: true, force: true });
    }

    await send('session.new', { capabilities: {} });
    ctx = (await send('browsingContext.getTree', {})).contexts[0].context;
    await send('session.subscribe', { events: ['log.entryAdded'] });

    return {
        send, evaluate, navigate, waitFor, check, sleep, close, consoleErrors,
        get failures() { return failures; },
        fail() { failures++; }
    };
}
