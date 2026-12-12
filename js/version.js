/**
 * Application version (semantic versioning: MAJOR.MINOR.PATCH).
 * Single source of truth: shown in the page header and checked by the test suite.
 */
const APP_VERSION = '0.1.1';

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { APP_VERSION };
}
