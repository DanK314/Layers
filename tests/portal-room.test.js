import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createPortalProgress, PORTAL_PROGRESS_KEY } from '../js/portal-progress.js';
import { portalLevels, parsePortalLevel } from '../js/portal-levels.js';

test('only six distinct trial clears unlock the portal and survive a reload', () => {
    const data = new Map();
    const storage = () => ({ getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) });
    const progress = createPortalProgress(storage);
    assert.equal(progress.open, false);
    for (let id = 1; id <= 5; id++) progress.collect(id);
    assert.equal(progress.collect(1), false);
    assert.equal(progress.collect(7), false);
    assert.equal(progress.open, false);
    progress.collect(6);
    assert.equal(progress.open, true);
    assert.equal(createPortalProgress(storage).count, 6);
});

test('invalid saves cannot unlock the portal and blocked storage keeps session progress', () => {
    const progress = createPortalProgress(() => ({ getItem: () => '[1,1,0,7,"2",null,2.5]', setItem() {} }));
    assert.equal(progress.count, 1);
    assert.equal(progress.open, false);
    const blocked = createPortalProgress(() => { throw new Error('blocked'); });
    blocked.collect(2);
    assert.equal(blocked.has(2), true);
    assert.equal(blocked.saved, false);
    const corrupt = createPortalProgress(() => ({ getItem: () => '{' }));
    assert.equal(corrupt.count, 0);
    assert.ok(PORTAL_PROGRESS_KEY);
});

test('all six portal courses have unique layouts, safe endpoints, and bounded rows', () => {
    assert.equal(new Set(portalLevels.map(level => level.raw.color)).size, 6);
    for (const { id, raw } of portalLevels) {
        for (const layer of [raw.color, raw.object, raw.direction].filter(Boolean)) {
            const rows = layer.split('\n');
            assert.equal(rows.length, raw.height);
            assert.ok(rows.every(row => row.length === raw.width));
        }
        const map = parsePortalLevel(id);
        for (const type of ['player', 'goal']) {
            assert.equal(map.objects[type].length, 1);
            const { x, y } = map.objects[type][0];
            assert.equal(map.map[y][x].type, undefined);
            if (type === 'player') {
                const floor = map.map[y + 1][x];
                assert.equal(floor.type, 'block');
                assert.equal(floor.R, true); // The player starts in the red layer.
            }
        }
        // Airborne goals need no platform: trial 100-4 reaches its goal by airflow.
        if (id === 4) {
            for (const [x, y, direction] of [[5, 15, '1'], [9, 15, '1'], [15, 14, '0'], [15, 12, '0'], [15, 10, '0'], [15, 9, '4']]) {
                assert.equal(map.map[y][x].type, 'airflow');
                assert.equal(map.map[y][x].direction, direction);
            }
        }
    }
    assert.throws(() => parsePortalLevel(7));
});

test('trial completion restores fragments, departure does not, and the completed device opens', async () => {
    function element() {
        const classes = new Set(), children = [];
        return { children, hidden: false, textContent: '', handlers: {}, disabled: false,
            style: { setProperty() {} }, classList: { toggle(name, value) { value ? classes.add(name) : classes.delete(name); }, contains: name => classes.has(name), add() {}, remove() {} },
            append(child) { children.push(child); }, setAttribute() {}, focus() {},
            addEventListener(type, handler) { this.handlers[type] = handler; },
            querySelector() { return this.small ||= element(); }
        };
    }
    const elements = new Map();
    const get = id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
    get('trial-screen').hidden = true;
    const instances = [];
    const navigations = [];
    const handlers = {};
    class FakeGame {
        constructor(canvas, map, ended) { this.ended = ended; instances.push(this); }
        run() {} freezeRace() {} stop() { this.stopped = true; } retry() {}
    }
    const progress = createPortalProgress(() => ({ getItem: () => null, setItem() {} }));
    const source = readFileSync(new URL('../js/portal-room.js', import.meta.url), 'utf8').replace(/^import .*;\r?\n/gm, '');
    vm.runInNewContext(source, {
        Game: FakeGame, keyBindings: { get: () => ({}) }, keyLabel: () => '',
        createPortalProgress: () => progress, portalLevels, parsePortalLevel,
        document: { getElementById: get, createElement: element, createElementNS: element, querySelectorAll: () => [] },
        window: { pageTransitions: { swap: async change => change(), navigate: href => navigations.push(href) },
            addEventListener(type, handler) { handlers[type] = handler; } }
    });
    const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
    const nodes = get('trial-nodes').children;
    nodes[0].handlers.click(); await settle();
    get('return-room').handlers.click(); await settle();
    assert.equal(progress.count, 0);
    assert.equal(instances.at(-1).stopped, true);
    assert.equal(get('portal-room').hidden, false);
    nodes[0].handlers.click(); await settle();
    const interrupted = instances.at(-1);
    handlers.pagehide();
    assert.equal(interrupted.stopped, true);
    handlers.pageshow({ persisted: false }); await settle();
    assert.equal(instances.at(-1), interrupted);
    handlers.pageshow({ persisted: true }); await settle();
    assert.notEqual(instances.at(-1), interrupted);
    assert.equal(get('trial-name').textContent, '100-1');
    assert.equal(get('trial-screen').hidden, false);
    get('return-room').handlers.click(); await settle();
    get('enter-portal').handlers.click(); await settle();
    assert.deepEqual(navigations, []);
    for (let i = 0; i < 6; i++) {
        nodes[i].handlers.click(); await settle();
        assert.equal(get('trial-screen').hidden, false);
        instances.at(-1).ended(true);
        instances.at(-1).ended(true);
        await settle();
        assert.equal(progress.count, i + 1);
        assert.equal(nodes[i].classList.contains('collected'), true);
        assert.equal(get('trial-screen').hidden, true);
    }
    assert.equal(get('enter-portal').disabled, false);
    get('enter-portal').handlers.click(); await settle();
    assert.deepEqual(navigations, ['./ending.html']);
    get('enter-portal').handlers.click(); await settle();
    assert.equal(navigations.length, 1);
    handlers.pagehide();
    handlers.pageshow({ persisted: true }); await settle();
    assert.equal(get('enter-portal').disabled, false);
    nodes[0].handlers.click(); await settle();
    assert.equal(get('trial-screen').hidden, false);
    get('return-room').handlers.click(); await settle();
    get('enter-portal').handlers.click(); await settle();
    assert.deepEqual(navigations, ['./ending.html', './ending.html']);
});
