/**
 * Shared test utilities, used by Node (run-all.js, `node test/<file>.test.js`) and by the
 * in-browser dashboard (test/index.html).
 *
 * Every test file has the same shape:
 *
 *   (function (factory) { ...register... })(function (require) {
 *       const { something } = require('../js/module');
 *       ...
 *       return { name: 'Suite Name', run: (suite) => { ...assertions...; return suite; } };
 *   });
 *
 * In Node the wrapper exports the suite; in the browser it registers it with the page, and
 * `require` resolves to the page's globals. The function scope keeps each file's constants
 * private, since browser scripts otherwise share one global scope.
 */

(function (factory) {
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = factory(require);
    } else {
        window.EquitysanTestHelpers = factory(window.browserRequire);
    }
})(function (require) {
    const { parseCard } = require('../js/cards');

    const isNode = typeof process !== 'undefined' && !!(process.versions && process.versions.node);
    const ansi = (code) => (isNode ? code : '');
    const colors = {
        GREEN: ansi('\x1b[32m'),
        RED: ansi('\x1b[31m'),
        YELLOW: ansi('\x1b[33m'),
        CYAN: ansi('\x1b[36m'),
        RESET: ansi('\x1b[0m'),
        BOLD: ansi('\x1b[1m')
    };
    const { GREEN, RED, CYAN, RESET, BOLD } = colors;

    class TestSuite {
        constructor(name) {
            this.name = name;
            this.total = 0;
            this.passed = 0;
            this.failed = 0;
            // Every assertion in order: { section, passed, message }
            this.results = [];
            this.currentSection = '';
        }

        /** Starts a titled group of assertions. */
        section(title) {
            this.currentSection = title;
            console.log(`\n${BOLD}${CYAN}--- ${title} ---${RESET}`);
        }

        assert(condition, message) {
            const passed = Boolean(condition);
            this.total++;
            if (passed) {
                this.passed++;
                console.log(`  ${GREEN}✓${RESET} ${message}`);
            } else {
                this.failed++;
                console.error(`  ${RED}✗ FAIL:${RESET} ${message}`);
            }
            this.results.push({ section: this.currentSection, passed, message });
        }

        assertEqual(actual, expected, message) {
            this.assert(actual === expected, `${message} (Expected: ${expected}, Got: ${actual})`);
        }

        assertCloseTo(actual, expected, delta, message) {
            this.assert(
                Math.abs(actual - expected) <= delta,
                `${message} (Expected: ~${expected}±${delta}, Got: ${typeof actual === 'number' ? actual.toFixed(2) : actual})`
            );
        }

        summary() {
            console.log(`\n${BOLD}Suite Summary (${this.name}): ${this.passed}/${this.total} Passed${RESET}`);
            if (this.failed > 0) {
                console.error(`${RED}${BOLD}FAILED: ${this.failed} test(s) failed in ${this.name}.${RESET}`);
            }
            return { total: this.total, passed: this.passed, failed: this.failed };
        }
    }

    /**
     * Parse an array of card strings (e.g. ['As', 'Kd']) into card IDs [0..51]
     */
    function parseHand(strList) {
        return strList.map(s => {
            const c = parseCard(s);
            if (!c) throw new Error(`Invalid card string: ${s}`);
            return c.id;
        });
    }

    /** Runs one suite module ({ name, run }) and returns its TestSuite. */
    function runSuite(suiteModule) {
        return suiteModule.run(new TestSuite(suiteModule.name));
    }

    /** `node test/<file>.test.js`: run one suite, print its summary, set the exit code. */
    function runStandalone(suiteModule) {
        const results = runSuite(suiteModule).summary();
        process.exit(results.failed > 0 ? 1 : 0);
    }

    return { TestSuite, parseHand, colors, runSuite, runStandalone };
});
