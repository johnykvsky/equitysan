/**
 * Share Hand modal: shows the hand link and copies it to the clipboard.
 */

/**
 * @param {Object} options
 * @param {Function} options.getShareUrl - () => current hand URL (also syncs the address bar)
 */
function createShareDialog({ getShareUrl }) {
    const el = {
        modal: document.getElementById('shareModal'),
        urlInput: document.getElementById('shareUrlInput'),
        copyBtn: document.getElementById('copyShareBtn'),
        closeBtn: document.getElementById('closeShareModalBtn'),
        cancelBtn: document.getElementById('cancelShareBtn')
    };

    function resetCopyButton() {
        if (!el.copyBtn) return;
        el.copyBtn.replaceChildren(renderTemplateFragment('tpl-copy-idle'));
    }

    function open() {
        if (!el.modal || !el.urlInput) return;
        el.urlInput.value = getShareUrl();
        resetCopyButton();
        el.modal.classList.add('open');
    }

    function close() {
        if (!el.modal) return;
        el.modal.classList.remove('open');
    }

    function isOpen() {
        return !!el.modal && el.modal.classList.contains('open');
    }

    function copy() {
        const freshUrl = getShareUrl();
        const url = el.urlInput ? el.urlInput.value : freshUrl;

        const performSuccess = () => {
            if (el.copyBtn) {
                el.copyBtn.replaceChildren(renderTemplateFragment('tpl-copy-done'));
                setTimeout(resetCopyButton, 2500);
            }
            showToast('✅ Hand link copied to clipboard!');
        };

        const copyFromInput = () => {
            if (el.urlInput) {
                el.urlInput.select();
                document.execCommand('copy');
                performSuccess();
            } else {
                prompt('Copy this link:', url);
            }
        };

        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url).then(performSuccess).catch(copyFromInput);
        } else {
            copyFromInput();
        }
    }

    resetCopyButton();
    if (el.copyBtn) el.copyBtn.addEventListener('click', copy);
    if (el.closeBtn) el.closeBtn.addEventListener('click', close);
    if (el.cancelBtn) el.cancelBtn.addEventListener('click', close);
    if (el.modal) {
        el.modal.addEventListener('click', (e) => {
            if (e.target === el.modal) close(); // click outside the dialog
        });
    }
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && isOpen()) close();
    });

    return { open, close, isOpen };
}
