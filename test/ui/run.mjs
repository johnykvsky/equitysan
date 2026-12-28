/**
 * Browser UI checks: serves the repository over HTTP and drives the real page in headless Firefox.
 *
 *   node test/ui/run.mjs
 *
 * Needs Node 22+ and Firefox (on PATH, or FIREFOX=/path/to/firefox). Takes about 30-60 seconds.
 * Covers what the Node suites (test/run-all.js) cannot: clicks, rendering, URL hash handling,
 * the Web Worker and the no-Worker fallback, and JavaScript errors in the console.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './driver.mjs';
import { appScenarios } from './app.ui.mjs';
import { testPageScenarios } from './testpage.ui.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };

const server = createServer(async (req, res) => {
    const filePath = normalize(join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (!filePath.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep)) { res.writeHead(403).end(); return; }
    try {
        const body = await readFile(filePath);
        res.writeHead(200, { 'Content-Type': TYPES[extname(filePath)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(body);
    } catch {
        res.writeHead(404).end();
    }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

let b;
let exitCode = 1;
try {
    b = await launchBrowser();
    const loadApp = (hash) => b.navigate(`${base}/index.html${hash}`);

    await appScenarios({ ...b, load: loadApp }, 'Worker');

    // Same scenarios with Web Workers unavailable -> main-thread fallback
    const { script } = await b.send('script.addPreloadScript', { functionDeclaration: '() => { window.Worker = undefined; }' });
    await appScenarios({ ...b, load: loadApp }, 'Main-thread fallback (no Worker)');
    await b.send('script.removePreloadScript', { script });

    await testPageScenarios(b, `${base}/test/index.html`);

    // index.html loads optional scripts from outside this repo (../assets/toolkit/*.js): known 404s
    const unexpected = b.consoleErrors.filter(t => !/toolkit\/(tool|theme)\.js/.test(t));
    b.check(unexpected.length === 0, 'No JavaScript errors in the console', unexpected.slice(0, 5));

    console.log(`\n${b.failures === 0 ? 'ALL UI CHECKS PASSED' : `${b.failures} UI CHECK(S) FAILED`}`);
    exitCode = b.failures === 0 ? 0 : 1;
} catch (e) {
    console.error('UI CHECKS ERROR:', e.message);
} finally {
    if (b) await b.close();
    server.close();
    process.exit(exitCode);
}
