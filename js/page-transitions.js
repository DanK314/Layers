(() => {
    const root = document.documentElement;
    const duration = 300;
    const wait = ms => new Promise(resolve => window.setTimeout(resolve, ms));
    let overlay;
    let busy = false;
    let revealed = false;

    root.classList.add('page-entering');

    function getOverlay() {
        if (overlay) return overlay;
        overlay = document.createElement('div');
        overlay.id = 'page-transition-overlay';
        overlay.setAttribute('aria-hidden', 'true');
        overlay.setAttribute('popover', 'manual');
        document.body.append(overlay);
        // Keep the fade above dialogs as well as fixed game canvases.
        overlay.showPopover?.();
        return overlay;
    }

    function reveal(unblock = true) {
        const curtain = getOverlay();
        // A newly opened modal goes above older top-layer elements.
        curtain.hidePopover?.();
        curtain.showPopover?.();
        revealed = true;
        root.classList.remove('page-entering');
        // Commit the black frame before fading into the rendered page.
        void curtain.offsetWidth;
        curtain.style.opacity = '0';
        if (unblock) curtain.classList.remove('covering');
    }

    async function transition(change, navigation = false) {
        if (busy) return;
        busy = true;
        const curtain = getOverlay();
        curtain.hidePopover?.();
        curtain.showPopover?.();
        curtain.classList.add('covering');
        curtain.style.opacity = '1';
        await wait(duration);
        try {
            await change();
        } finally {
            if (!navigation) {
                reveal(false);
                await wait(duration);
                curtain.classList.remove('covering');
                busy = false;
            }
        }
    }

    function navigate(href) {
        return transition(() => {
            window.location.assign(href);
            // Recover if the editor's unsaved-change prompt cancels navigation.
            window.setTimeout(() => {
                busy = false;
                reveal();
            }, 1500);
        }, true);
    }

    async function intro() {
        const logo = document.getElementById('logo');
        if (!logo || new URLSearchParams(window.location.search).get('startGame') === '1' ||
            new URLSearchParams(window.location.search).has('map')) return;

        try { await logo.decode(); } catch { return; }
        if (busy) return;
        const menu = document.getElementById('menu');
        const helper = document.getElementById('menu-helper');
        const options = { duration: 1000, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' };
        // Hold the menu back while the logo settles, without changing layout.
        [menu, helper].forEach(element => element.animate(
            [{ opacity: 0 }, { opacity: window.getComputedStyle(element).opacity }],
            { duration: 300, delay: 700, fill: 'backwards' }
        ));
        const rect = logo.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const scale = Math.min(innerWidth * 0.94 / rect.width, innerHeight * 0.6 / rect.height, 2);
        const x = innerWidth / 2 - (rect.left + rect.width / 2);
        const y = innerHeight / 2 - (rect.top + rect.height / 2);
        const opening = `translate(${x}px, ${y}px) scale(${scale})`;
        const animation = logo.animate([
            { transform: opening, opacity: 0, offset: 0 },
            { transform: opening, opacity: 1, offset: 0.18 },
            { transform: 'translate(0, 0) scale(1)', opacity: 1, offset: 1 }
        ], options);
        const cancel = () => animation.cancel();
        window.addEventListener('resize', cancel, { once: true });
        animation.finished.catch(() => {}).finally(() => window.removeEventListener('resize', cancel));
    }

    function openDialog(dialog, onOpen = () => {}) {
        return transition(() => {
            dialog.showModal();
            onOpen();
        });
    }

    function closeDialog(dialog) {
        return transition(() => dialog.close());
    }

    window.pageTransitions = { navigate, swap: change => transition(change), reveal, openDialog, closeDialog };

    document.addEventListener('click', event => {
        if (event.defaultPrevented || event.button !== 0 || event.ctrlKey ||
            event.metaKey || event.shiftKey || event.altKey) return;
        const link = event.target.closest?.('a[href]');
        if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
        const url = new URL(link.href, window.location.href);
        if (url.origin !== window.location.origin || !['http:', 'https:'].includes(url.protocol)) return;
        if (url.pathname === window.location.pathname && url.search === window.location.search && url.hash) return;
        event.preventDefault();
        void navigate(url.href);
    });

    document.addEventListener('DOMContentLoaded', async () => {
        getOverlay();
        document.querySelectorAll('dialog').forEach(dialog => {
            dialog.addEventListener('cancel', event => {
                event.preventDefault();
                void closeDialog(dialog);
            });
        });
        await intro();
        if (!busy && (!root.classList.contains('starting-game') || revealed)) reveal();
    }, { once: true });

    window.addEventListener('pageshow', event => {
        if (event.persisted) {
            busy = false;
            reveal();
        }
    });
})();
