import test from 'node:test';
import assert from 'node:assert/strict';
import { LaserCircuit, traceLasers } from '../js/laser.js';

const tile = (type, direction, color = 'RGB') => ({ type, direction,
    R: color.includes('R'), G: color.includes('G'), B: color.includes('B') });
function latchMap() {
    const map = Array.from({ length: 12 }, () => Array.from({ length: 12 }, () => ({})));
    // Two white NOT gates linked through three mirrors and a prism, with a red initializer.
    map[1][1] = tile('mirror', 6); map[1][3] = tile('mirror', 2);
    map[3][1] = tile('not', 4); map[3][3] = tile('not', 0);
    map[5][1] = tile('prism', 6); map[5][3] = tile('mirror', 6);
    map[7][1] = tile('pulse', 0, 'R');
    return map;
}
const state = (c, layer) => [c.isEnabled(1, 3, layer), c.isEnabled(3, 3, layer)];

test('white two-NOT latch settles in every channel and retains red initialization after release', () => {
    for (const dt of [0, 1 / 60, 1 / 120]) {
        const map = latchMap(), c = new LaserCircuit(map);
        for (const layer of ['R', 'G', 'B']) assert.notEqual(...state(c, layer));
        const untouched = { G: state(c, 'G'), B: state(c, 'B') };
        const pulse = { R: traceLasers(map, 'R', { x: 1, y: 7 }) };
        assert.ok(pulse.R.some(path => path.inputs?.includes('3,3')), 'initializer reaches the right NOT through prism and mirror');
        for (let frame = 0; frame < 12; frame++) {
            c.update(pulse, dt);
            assert.deepEqual(state(c, 'R'), [true, false]);
            for (const layer of ['G', 'B']) assert.deepEqual(state(c, layer), untouched[layer]);
        }
        for (let frame = 0; frame < 240; frame++) {
            c.update({}, dt);
            assert.deepEqual(state(c, 'R'), [true, false]);
            for (const layer of ['G', 'B']) assert.deepEqual(state(c, layer), untouched[layer]);
        }
    }
});

test('latch remembers either forced state, survives retracing and resets consistently', () => {
    const c = new LaserCircuit(latchMap());
    const initial = state(c, 'R');
    for (const [port, expected] of [['1,3', [false, true]], ['3,3', [true, false]], ['1,3', [false, true]]]) {
        c.update({ R: [{ inputs: [port], segments: [] }] });
        assert.deepEqual(state(c, 'R'), expected);
        c.setBlockers([]);
        for (let i = 0; i < 120; i++) {
            c.update();
            assert.deepEqual(state(c, 'R'), expected);
        }
    }
    c.reset();
    assert.deepEqual(state(c, 'R'), initial);
});

test('an unrelated self-inverting loop cannot destabilize a latch', () => {
    const map = latchMap();
    map[8][7] = tile('not', 2);
    map[8][10] = tile('mirror', 2); map[10][10] = tile('mirror', 6);
    map[10][5] = tile('mirror', 2); map[8][5] = tile('mirror', 6);
    const c = new LaserCircuit(map);
    const stable = state(c, 'R');
    let odd = c.isEnabled(7, 8, 'R');
    for (let i = 0; i < 100; i++) {
        c.update();
        assert.deepEqual(state(c, 'R'), stable);
        assert.equal(c.isEnabled(7, 8, 'R'), !odd);
        odd = !odd;
    }
});

test('game-mode latch carries its initialized state through layer switches', () => {
    const map = latchMap(), c = new LaserCircuit(map, 'R');
    const pulse = { R: traceLasers(map, 'R', { x: 1, y: 7 }) };
    c.update(pulse, 0.1);
    c.update({});
    assert.deepEqual(state(c, 'R'), [true, false]);
    for (let cycle = 0; cycle < 10; cycle++) for (const layer of ['G', 'B', 'R']) {
        c.setActiveLayer(layer, {});
        assert.deepEqual(state(c, layer), [true, false], `${layer} must continue the same physical latch`);
        for (let frame = 0; frame < 12; frame++) {
            c.update({}, 1 / 120);
            assert.deepEqual(state(c, layer), [true, false]);
        }
    }
});

test('entering a layer still evaluates its actual inputs instead of blindly retaining output', () => {
    const map = latchMap();
    // A green initializer reaches the left NOT through a second prism.
    map[0][1] = tile('laser', 4, 'G');
    map[1][1] = tile('prism', 6);
    const c = new LaserCircuit(map, 'R');
    c.update({ R: traceLasers(map, 'R', { x: 1, y: 7 }) });
    c.update({});
    assert.deepEqual(state(c, 'R'), [true, false]);
    c.setActiveLayer('G', {});
    assert.deepEqual(state(c, 'G'), [false, true]);
    c.setActiveLayer('B', {});
    assert.deepEqual(state(c, 'B'), [false, true]);
});
