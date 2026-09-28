/* 主题切换器 */
(function () {
    const STORAGE_KEY = 'mynav-theme';
    const DARK_THEME = 'dim';
    const LIGHT_THEME = 'light';

    // 读取当前主题
    function getTheme() {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) return saved;
        // 默认跟随系统
        const prefersDark =
            window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        return prefersDark ? DARK_THEME : LIGHT_THEME;
    }

    function applyTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        localStorage.setItem(STORAGE_KEY, theme);
        // 更新页面上所有切换按钮图标
        document.querySelectorAll('[data-theme-toggle]').forEach(btn => {
            const sun = btn.querySelector('[data-theme-icon="sun"]');
            const moon = btn.querySelector('[data-theme-icon="moon"]');
            if (theme === DARK_THEME) {
                if (sun) sun.style.display = 'none';
                if (moon) moon.style.display = 'inline-block';
            } else {
                if (sun) sun.style.display = 'inline-block';
                if (moon) moon.style.display = 'none';
            }
        });
    }

    function initToggleButton() {
        document.querySelectorAll('[data-theme-toggle]').forEach(btn => {
            if (btn.dataset.themeBound) return;
            btn.dataset.themeBound = '1';
            btn.addEventListener('click', function () {
                const current = document.documentElement.getAttribute('data-theme');
                applyTheme(current === DARK_THEME ? LIGHT_THEME : DARK_THEME);
            });
        });
    }

    // 首次应用要在 HTML 渲染前尽快执行，避免闪烁
    if (document.documentElement) {
        document.documentElement.setAttribute('data-theme', getTheme());
    }

    // DOMContentLoaded 后绑定按钮 + 与系统主题变化同步
    document.addEventListener('DOMContentLoaded', function () {
        applyTheme(getTheme());
        initToggleButton();
    });

    // 系统主题变化时（仅当用户未手动选择过），跟随切换
    const mq = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
    if (mq && mq.addEventListener) {
        mq.addEventListener('change', function () {
            if (!localStorage.getItem(STORAGE_KEY)) {
                applyTheme(mq.matches ? DARK_THEME : LIGHT_THEME);
            }
        });
    }

    window.myNavTheme = { applyTheme, getTheme, LIGHT_THEME, DARK_THEME };
})();
