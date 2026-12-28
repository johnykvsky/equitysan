/**
 * Dark / Light toggle for copies running without the site toolkit (../assets/toolkit).
 * With the toolkit loaded its own tool.js owns the button, and this does nothing.
 * Both use the same localStorage key, so the choice carries over.
 */

function initThemeFallback() {
    const button = document.getElementById('themeToggle');
    if (window.ToolKit || !button) return;

    const apply = (theme) => {
        document.documentElement.setAttribute('data-theme', theme);
        button.textContent = `Theme: ${theme}`;
    };

    let theme = 'dark';
    try {
        if (localStorage.getItem('tool-theme') === 'light') theme = 'light';
    } catch (e) {} // storage blocked: the toggle still works, it is just not remembered
    apply(theme);

    button.addEventListener('click', () => {
        theme = theme === 'dark' ? 'light' : 'dark';
        apply(theme);
        try {
            localStorage.setItem('tool-theme', theme);
        } catch (e) {}
    });
}
