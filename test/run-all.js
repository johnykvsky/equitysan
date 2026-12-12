/**
 * Master Test Runner for Equitysan
 * Runs all modular test suites and outputs overall results.
 */

const { runSuite, colors } = require('./helpers');
const { BOLD, CYAN, GREEN, RED, RESET } = colors;

const SUITE_FILES = [
    './evaluator.test',
    './outs.test',
    './simulator.test',
    './tableLogic.test',
    './simController.test',
    './scripts.test'
];

console.log(`${BOLD}${CYAN}====================================================${RESET}`);
console.log(`${BOLD}${CYAN}           EQUITYSAN - UNIT TEST SUITE              ${RESET}`);
console.log(`${BOLD}${CYAN}====================================================${RESET}\n`);

const startTime = Date.now();
const suites = SUITE_FILES.map(file => runSuite(require(file)));
const durationMs = Date.now() - startTime;

const totalTests = suites.reduce((n, s) => n + s.total, 0);
const passedTests = suites.reduce((n, s) => n + s.passed, 0);
const failedTests = suites.reduce((n, s) => n + s.failed, 0);

console.log(`\n${BOLD}${CYAN}====================================================${RESET}`);
console.log(`${BOLD}OVERALL TEST RESULTS: ${passedTests}/${totalTests} Passed (${((passedTests / totalTests) * 100).toFixed(1)}%) in ${durationMs}ms${RESET}`);
const width = Math.max(...suites.map(s => s.name.length)) + 1;
suites.forEach(s => console.log(`  - ${(s.name + ':').padEnd(width)} ${s.passed}/${s.total} passed`));
console.log(`${BOLD}${CYAN}====================================================${RESET}`);

if (failedTests > 0) {
    console.error(`\n${RED}${BOLD}FAILED: ${failedTests} test(s) failed across all suites.${RESET}`);
    process.exit(1);
} else {
    console.log(`\n${GREEN}${BOLD}ALL ${totalTests} TESTS PASSED!${RESET}`);
    process.exit(0);
}
