import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createAudioSettings } from '../js/audio-settings.js';
import { createSecretProgress, SECRET_PROGRESS_KEY, createRapidToggleTracker, resetGameStorage, resetDescription } from '../js/secret-progress.js';

function memory(initial = []) {
    const data = new Map(initial);
    return { get length() { return data.size; }, key: index => [...data.keys()][index],
        getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
}

test('secret fragments persist independently of trials, deduplicate and reject invalid saves', () => {
    const storage = memory([['layer-s-portal-room-v1', '[1,2,3,4,5,6]']]);
    const progress = createSecretProgress(() => storage);
    assert.equal(progress.count, 0);
    assert.equal(progress.collect('logo'), true);
    assert.equal(progress.collect('logo'), false);
    assert.equal(progress.collect('invalid'), false);
    assert.equal(createSecretProgress(() => storage).count, 1);
    storage.setItem(SECRET_PROGRESS_KEY, '["logo","logo",99,"invalid"]');
    assert.equal(createSecretProgress(() => storage).count, 1);
    storage.setItem(SECRET_PROGRESS_KEY, '{');
    assert.equal(createSecretProgress(() => storage).count, 0);
    const blocked = createSecretProgress(() => { throw Error('blocked'); });
    blocked.collect('logo');
    assert.equal(blocked.count, 1);
    assert.equal(blocked.saved, false);
});

test('rapid toggles require a continuous burst and allow a fresh replay burst', () => {
    const tracker = createRapidToggleTracker();
    for (let i = 0; i < 7; i++) assert.equal(tracker.push(i * 100).triggered, false);
    assert.equal(tracker.push(700).triggered, true);
    assert.equal(tracker.push(800).count, 1);
    assert.equal(tracker.push(2000).count, 1);
    for (let i = 1; i <= 7; i++) assert.equal(tracker.push(2000 + i * 100).triggered, i === 7);
});

test('reset removes game saves only and its description does not reveal undiscovered fragments', () => {
    const storage = memory([['layer-s-stage-progress-v1', 'x'], [SECRET_PROGRESS_KEY, '["logo"]'],
        ['layer-s-map', 'map'], ['layer-s-editor-draft-v1', 'draft'], ['other-app', 'keep']]);
    resetGameStorage(() => storage);
    assert.equal(storage.length, 1);
    assert.equal(storage.getItem('other-app'), 'keep');
    assert.doesNotMatch(resetDescription(0), /fragment/i);
    assert.match(resetDescription(1), /fragment/i);
});

function element() {
    const classes = new Set();
    return { hidden: true, style: {}, textContent: '', attrs: {}, handlers: {}, open: false,
        classList: { add: value => classes.add(value), remove: value => classes.delete(value), contains: value => classes.has(value) },
        setAttribute(name, value) { this.attrs[name] = value; }, removeAttribute(name) { delete this.attrs[name]; },
        addEventListener(type, handler) { this.handlers[type] = handler; }, focus() { this.focused = true; },
        getBoundingClientRect: () => ({ left: 20, top: 20, width: 400, height: 160 }),
        animate: () => ({ finished: Promise.resolve(), cancel() {} }) };
}

test('actual title controller hides zero progress, collects only on click, repairs and restores logo on reload', async () => {
    const storage = memory();
    async function load(reduced = false) {
        const elements = new Map();
        const playbackModes = [];
        const get = id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
        let now = 0;
        const source = readFileSync(new URL('../js/title-secret.js', import.meta.url), 'utf8')
            .replace(/^import .*;\r?\n/gm, '').replace('export function', 'function');
        const context = vm.createContext({ createSecretProgress: () => createSecretProgress(() => storage), createRapidToggleTracker,
            SECRET_FRAGMENT_IDS: Array(6), performance: { now: () => now += 100 },
            playLogoHandwriting(scene, options) { playbackModes.push(options.reduced); return { finished: Promise.resolve() }; },
            document: { getElementById: get, querySelector: selector => selector === 'dialog[open]' ? null : get('textures') },
            window: { innerWidth: 1000, innerHeight: 700, matchMedia: () => ({ matches: reduced }),
                setTimeout: fn => { fn(); return 0; }, clearTimeout() {}, addEventListener() {} } });
        vm.runInContext(source + '\nglobalThis.controller = setupTitleSecret();', context);
        return { controller: context.controller, get, playbackModes };
    }
    const first = await load();
    assert.equal(first.get('secret-progress').hidden, true);
    assert.equal(first.get('secret-progress').textContent, '');
    for (let i = 0; i < 8; i++) first.controller.toggle();
    assert.equal(first.get('logo-fragment').hidden, false, 'fragment is already behind the falling sign');
    assert.equal(first.get('logo-fragment').disabled, true, 'cannot collect through the sign');
    assert.equal(first.get('logo-fragment').attrs['aria-hidden'], 'true');
    for (let i = 0; i < 8; i++) await Promise.resolve();
    assert.equal(first.get('logo-fragment').hidden, false);
    assert.equal(first.get('logo-fragment').disabled, false);
    assert.equal(first.controller.progress.count, 0);
    first.get('logo-fragment').handlers.click();
    first.get('logo-fragment').handlers.click();
    for (let i = 0; i < 8; i++) await Promise.resolve();
    assert.equal(first.controller.progress.count, 1);
    assert.equal(first.get('secret-progress').hidden, false);
    assert.equal(first.get('logo-repair').classList.contains('repaired'), true);
    assert.equal(first.get('logo').style.visibility, 'hidden');
    for (let i = 0; i < 16; i++) first.controller.toggle();
    assert.equal(first.get('logo-fragment').hidden, true);
    assert.deepEqual(first.playbackModes, [false], 'completed scene cannot replay in the same session');
    const reloaded = await load(true);
    assert.equal(reloaded.controller.progress.count, 1);
    assert.equal(reloaded.get('logo').style.visibility, undefined);
    assert.equal(reloaded.get('logo-repair').hidden, true);
    assert.equal(reloaded.get('logo-fragment').hidden, true);
    for (let i = 0; i < 8; i++) reloaded.controller.toggle();
    for (let i = 0; i < 8; i++) await Promise.resolve();
    assert.equal(reloaded.get('logo-fragment').hidden, false, 'reload permits the secret again despite the saved fragment');
    reloaded.get('logo-fragment').handlers.click();
    for (let i = 0; i < 8; i++) await Promise.resolve();
    assert.deepEqual(reloaded.playbackModes, [true]);
    assert.equal(reloaded.controller.progress.count, 1, 'replaying never duplicates the saved fragment');
    for (let i = 0; i < 16; i++) reloaded.controller.toggle();
    assert.equal(reloaded.get('logo-fragment').hidden, true);
    assert.deepEqual(reloaded.playbackModes, [true], 'the repaired logo cannot fall again until another reload');

    resetGameStorage(() => storage);
    const reset = await load(true);
    assert.equal(reset.controller.progress.count, 0);
    for (let i = 0; i < 8; i++) reset.controller.toggle();
    for (let i = 0; i < 8; i++) await Promise.resolve();
    reset.get('logo-fragment').handlers.click();
    for (let i = 0; i < 8; i++) await Promise.resolve();
    assert.deepEqual(reset.playbackModes, [true], 'reset enables discovery again, including with reduced motion');
    assert.equal(reset.get('logo-repair').classList.contains('repaired'), true);
    assert.equal(reset.controller.progress.count, 1);
});

test('settings cancellation preserves saves; confirmed reset reloads clean title and reports storage errors', () => {
    const elements = new Map();
    const get = id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
    let resets = 0, replaced = '', fail = false;
    const source = readFileSync(new URL('../js/title-settings.js', import.meta.url), 'utf8')
        .replace(/^import .*;\r?\n/gm, '').replace('export function', 'function');
    const volumeSettings = createAudioSettings(() => memory());
    const context = vm.createContext({ URL, resetDescription, audioSettings: volumeSettings,
        resetGameStorage() { if (fail) throw Error('blocked'); resets++; },
        document: { getElementById: get },
        window: { location: { href: 'https://game.example/?startGame=1&map=3&other=keep#title', replace: url => replaced = url },
            pageTransitions: { openDialog(dialog, cb) { dialog.open = true; cb(); }, closeDialog(dialog) { dialog.open = false; } } } });
    vm.runInContext(source + '\nglobalThis.open = setupTitleSettings({ count: 0 }, () => {});', context);
    context.open();
    assert.equal(get('settings-volume').value, '100');
    get('settings-volume').value = '35';
    get('settings-volume').handlers.input();
    assert.equal(volumeSettings.volume, 0.35);
    assert.equal(get('settings-volume-value').textContent, '35%');
    get('reset-data').handlers.click();
    assert.doesNotMatch(get('reset-description').textContent, /fragment/i);
    get('cancel-reset').handlers.click();
    assert.equal(get('reset-confirmation').hidden, true);
    assert.equal(resets, 0);
    get('confirm-reset').handlers.click();
    assert.equal(resets, 1);
    assert.equal(replaced, 'https://game.example/?other=keep#title');
    fail = true;
    get('confirm-reset').handlers.click();
    assert.match(get('settings-status').textContent, /Could not reset/);
});
