/**
 * Opens the in-browser test dashboard (test/index.html) and checks every suite passed.
 */
export async function testPageScenarios(b, url) {
    const { navigate, evaluate, waitFor, check } = b;
    console.log('\n=== Test dashboard (test/index.html) ===');

    await navigate(url);
    const finished = await waitFor(`document.querySelectorAll('.suite-section').length === window.EquitysanTestSuites.length`, 60000);
    check(finished, 'Dashboard: every suite finished');

    const r = await evaluate(`({
        suites: window.EquitysanTestSuites.length,
        passed: Number(document.getElementById('statPassed').textContent),
        failed: Number(document.getElementById('statFailed').textContent),
        failures: [...document.querySelectorAll('.test-icon.fail')].map(i => i.nextElementSibling.textContent).slice(0, 5)
    })`);
    check(r.suites >= 5, `Dashboard: ${r.suites} suites registered`, r.suites);
    check(r.passed > 0 && r.failed === 0, `Dashboard: ${r.passed} tests passed, ${r.failed} failed`, r.failures);

    await evaluate(`[...document.querySelectorAll('#controls .btn')].find(b => b.textContent === 'Outs & Draws').click(); true`);
    await waitFor(`document.querySelectorAll('.suite-section').length === 1`, 10000);
    const titles = await evaluate(`[...document.querySelectorAll('.suite-title')].map(t => t.textContent).join()`);
    check(titles === 'Outs & Draws', 'Dashboard: a suite button runs only that suite', titles);
}
