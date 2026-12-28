/**
 * Toast notification (bottom-of-screen message that hides itself).
 */

let toastTimer = null;

function showToast(msg, durationMs = 2500) {
    const toast = document.getElementById('toastNotification');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toastTimer); // an earlier message must not hide this one early
    toastTimer = setTimeout(() => {
        toast.classList.remove('show');
    }, durationMs);
}
