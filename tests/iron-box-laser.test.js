import test from 'node:test';
import assert from 'node:assert/strict';
import { traceLasers, LaserCircuit, opticsMap } from '../js/laser.js';
import { PulseBlocks } from '../js/pulse-block.js';

const blank = () => Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => ({})));
const tile = (type, direction = 2) => ({ type, direction, R: true, G: true, B: true });
const box = (x = 3.05, y = 2.05) => ({ x, y, w: .9, h: .9, R: true });
const last = paths => paths[0].segments.at(-1);

test('stationary preview boxes block at the 0.9-tile body, only in their own layers', () => {
    const raw = { color: [['W', '.', 'C', '.']], object: [['L', '.', 'I', '.']] };
    const map = opticsMap(raw);
    assert.equal(last(traceLasers(map, 'G')).x2, 2.05);
    assert.equal(last(traceLasers(map, 'R')).x2, 4);
    assert.equal(last(traceLasers(map, 'G', null, [])).x2, 4, 'moving boxes replace their initial tile positions');
});

test('moving blockers stop horizontal, vertical and diagonal beams at the nearest box', () => {
    const map = blank(); map[2][0] = tile('laser');
    assert.equal(last(traceLasers(map, 'R', null, [box(5.1), box(3.2)])).x2, 3.2);
    assert.equal(last(traceLasers(map, 'G', null, [box()])).x2, 8);
    assert.equal(last(traceLasers(map, 'R', null, [box(3.2, 1.1)])).x2, 8, 'nearby boxes must not block outside their body');
    map[2][0] = {};
    map[0][2] = tile('laser', 4);
    assert.equal(last(traceLasers(map, 'R', null, [box(2.1, 3.2)])).y2, 3.2);
    map[0][2] = {};
    map[0][0] = tile('laser', 3);
    const hit = last(traceLasers(map, 'R', null, [box(3.2, 3.2)]));
    assert.ok(Math.abs(hit.x2 - 3.2) < 1e-7); assert.ok(Math.abs(hit.y2 - 3.2) < 1e-7);
});

test('reflections stop at boxes, but a closer mirror reflects before a box behind it', () => {
    const map = blank(); map[2][0] = tile('laser'); map[2][2] = tile('mirror', 2);
    const hit = last(traceLasers(map, 'R', null, [box(2.1, 4.1)]));
    assert.equal(hit.x2, 2.5); assert.equal(hit.y2, 4.1);
    const behind = last(traceLasers(map, 'R', null, [box(2.7, 2.1)]));
    assert.equal(behind.x2, 2.5); assert.equal(behind.y2, 8);
});

test('box movement updates gate inputs immediately without resetting circuit time', () => {
    const map = blank(); map[2][0] = tile('laser'); map[2][5] = tile('not');
    const circuit = new LaserCircuit(map, 'R');
    assert.equal(circuit.isEnabled(5, 2, 'R'), false);
    circuit.update({}, .25);
    circuit.setBlockers([box()]); circuit.update();
    assert.equal(circuit.isEnabled(5, 2, 'R'), true);
    assert.equal(circuit.time, .25);
    circuit.setBlockers([]); circuit.update();
    assert.equal(circuit.isEnabled(5, 2, 'R'), false);
});

test('active pulses and latched levers follow moving boxes without retriggering', () => {
    for (const type of ['pulse', 'lever']) {
        const map = blank(); map[2][0] = tile(type);
        const pulses = new PulseBlocks(map);
        pulses.update({ x: 16, y: 96, w: 32, h: 32, isGrounded: true }, 'R', 0, { x: 16, y: 80 });
        assert.equal(last(pulses.paths('R')).x2, 8);
        pulses.setBlockers([box()]);
        assert.equal(last(pulses.paths('R')).x2, 3.05);
        assert.equal(pulses.isEnabled(0, 2), true);
        pulses.setBlockers([]);
        assert.equal(last(pulses.paths('R')).x2, 8);
    }
});
