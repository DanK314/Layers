import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../js/page-transitions.js', import.meta.url), 'utf8');

function setup({ reducedMotion = false, withLogo = false, search = '', storage = new Map() } = {}) {
    const timers = [];
    const assigned = [];
    const handlers = {};
    const names = new Set();
    const classList = { add: name => names.add(name), remove: name => names.delete(name), contains: name => names.has(name) };
    const overlay = { style: {}, classList, setAttribute() {}, showPopover() {} };
    const animations = [];
    const elements = Object.fromEntries(['logo', 'menu', 'menu-helper'].map(id => [id, {
        opacity: id === 'menu-helper' ? '0.3' : '1',
        decode: async () => {},
        getBoundingClientRect: () => ({ left: 100, top: 40, width: 420, height: 74 }),
        animate(frames, options) {
            animations.push({ id, frames, options });
            return { cancel() {}, finished: Promise.resolve() };
        }
    }]));
    const window = {
        getComputedStyle: element => ({ opacity: element.opacity }),
        matchMedia: () => ({ matches: reducedMotion }),
        setTimeout(fn, ms) { timers.push({ fn, ms }); },
        location: { href: 'https://layers.test/index.html', origin: 'https://layers.test', pathname: '/index.html', search, assign: href => assigned.push(href) },
        sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
        addEventListener: (type, handler) => { handlers[type] = handler; },
        removeEventListener() {}
    };
    const document = {
        documentElement: { classList }, body: { append() {} },
        createElement: () => overlay,
        getElementById: id => withLogo ? elements[id] : null,
        querySelectorAll: () => [],
        addEventListener: (type, handler) => { handlers[type] = handler; }
    };
    vm.runInNewContext(source, { window, document, URL, URLSearchParams, innerWidth: 1280, innerHeight: 720 });
    return { api: window.pageTransitions, timers, assigned, overlay, handlers, animations,
        async tick() { const timer = timers.shift(); assert.ok(timer); timer.fn(); await Promise.resolve(); await Promise.resolve(); } };
}

test('navigation waits 300ms, blocks duplicate requests, and restores a cancelled departure', async () => {
    const s = setup();
    s.api.reveal();
    const navigation = s.api.navigate('./editor.html');
    await s.api.navigate('./online.html');
    assert.deepEqual(s.assigned, []);
    assert.equal(s.timers[0].ms, 300);
    assert.equal(s.overlay.style.opacity, '1');
    await s.tick();
    await navigation;
    assert.deepEqual(s.assigned, ['./editor.html']);
    assert.equal(s.overlay.style.opacity, '1');
    await s.tick();
    assert.equal(s.overlay.style.opacity, '0');
});

test('screen swaps change content only under black and fade back in', async () => {
    const s = setup();
    let changed = false;
    s.api.reveal();
    const swapping = s.api.swap(() => { changed = true; assert.equal(s.overlay.style.opacity, '1'); });
    assert.equal(changed, false);
    await s.tick();
    assert.equal(changed, true);
    assert.equal(s.overlay.style.opacity, '0');
    assert.equal(s.timers[0].ms, 300);
    await s.tick();
    await swapping;
});

test('system motion settings do not disable the requested 300ms fade', async () => {
    const s = setup({ reducedMotion: true });
    const navigation = s.api.navigate('./online.html');
    assert.equal(s.timers[0].ms, 300);
    await s.tick();
    await navigation;
    assert.deepEqual(s.assigned, ['./online.html']);
});

test('link interception preserves new tabs, downloads, external links, and hash navigation', async () => {
    const s = setup();
    function click(href, options = {}) {
        let prevented = false;
        const link = { href, target: options.target || '', hasAttribute: name => name === 'download' && !!options.download };
        s.handlers.click({ button: 0, ...options, target: { closest: () => link }, preventDefault() { prevented = true; } });
        return prevented;
    }
    assert.equal(click('https://external.test/'), false);
    assert.equal(click('https://layers.test/editor.html', { ctrlKey: true }), false);
    assert.equal(click('https://layers.test/editor.html', { target: '_blank' }), false);
    assert.equal(click('https://layers.test/file.json', { download: true }), false);
    assert.equal(click('https://layers.test/index.html#menu'), false);
    assert.equal(click('https://layers.test/editor.html'), true);
    await s.tick();
    assert.deepEqual(s.assigned, ['https://layers.test/editor.html']);
});

test('each main-page load centers and enlarges the logo, including reloads in the same session', async () => {
    const storage = new Map();
    const s = setup({ withLogo: true, storage });
    await s.handlers.DOMContentLoaded();
    const logo = s.animations.find(animation => animation.id === 'logo');
    assert.equal(logo.options.duration, 1000);
    assert.match(logo.frames[0].transform, /translate\(330px, 283px\) scale\(2\)/);
    assert.equal(logo.frames.at(-1).transform, 'translate(0, 0) scale(1)');
    assert.equal(s.animations.find(animation => animation.id === 'menu').options.delay, 700);
    assert.equal(s.animations.find(animation => animation.id === 'menu').frames.at(-1).opacity, '1');
    assert.equal(s.animations.find(animation => animation.id === 'menu-helper').frames.at(-1).opacity, '0.3');
    const returning = setup({ withLogo: true, storage });
    await returning.handlers.DOMContentLoaded();
    assert.equal(returning.animations.length, 3);
});

test('direct game entry and shared maps skip the logo intro', async () => {
    for (const options of [{ search: '?startGame=1' }, { search: '?map=42' }]) {
        const s = setup({ withLogo: true, ...options });
        await s.handlers.DOMContentLoaded();
        assert.equal(s.animations.length, 0);
    }
});

test('logo animation still runs when the browser reports reduced motion', async () => {
    const s = setup({ withLogo: true, reducedMotion: true });
    await s.handlers.DOMContentLoaded();
    assert.equal(s.animations.length, 3);
});

test('stage and settings dialogs open and close only after the 300ms fade out', async () => {
    const s = setup();
    let open = false;
    let focused = false;
    const dialog = { showModal() { open = true; }, close() { open = false; } };
    s.api.reveal();
    const opening = s.api.openDialog(dialog, () => { focused = true; });
    assert.equal(open, false);
    assert.equal(s.timers[0].ms, 300);
    await s.tick();
    assert.equal(open, true);
    assert.equal(focused, true);
    await s.tick();
    await opening;
    const closing = s.api.closeDialog(dialog);
    assert.equal(open, true);
    await s.tick();
    assert.equal(open, false);
    await s.tick();
    await closing;
});
