import test from 'node:test';
import assert from 'node:assert/strict';
import { neonLightCells, createNeonLighting, drawNeonBlock } from '../js/neon.js';
import { traceLasers, LaserCircuit, opticsMap } from '../js/laser.js';
import { PulseBlocks, PULSE_DURATION } from '../js/pulse-block.js';
import { MapParser } from '../js/map.js';
import { normalizeDirectionalMap } from '../js/map-direction.js';
import { validateDraft } from '../js/editor-autosave.js';

const blank = () => Array.from({ length: 7 }, () => Array.from({ length: 9 }, () => ({})));
const tile = (type, channels = 'R') => ({ type, direction: 2, R: channels.includes('R'), G: channels.includes('G'), B: channels.includes('B') });

test('neon is transparent to every laser layer regardless of its own layer mask', () => {
    const map = blank(); map[3][0] = tile('laser', 'RGB');
    map[3][2] = tile('neon', 'G'); map[3][5] = tile('neon', 'R');
    for (const layer of ['R', 'G', 'B']) {
        const paths = traceLasers(map, layer);
        assert.equal(paths[0].segments.at(-1).x2, 9);
        assert.equal(paths[0].segments.length, 1);
        assert.ok(neonLightCells(paths).has('2,3'));
        assert.ok(neonLightCells(paths).has('5,3'));
    }
});

test('lighting follows actual crossed cells in eight directions without lighting adjacent diagonal corners', () => {
    for (let direction = 0; direction < 8; direction++) {
        const dx = Math.round(Math.sin(direction * Math.PI / 4)), dy = -Math.round(Math.cos(direction * Math.PI / 4));
        const cells = neonLightCells([{ segments: [{ x1: 4.5, y1: 4.5, x2: 4.5 + dx * 3, y2: 4.5 + dy * 3 }] }]);
        assert.equal(cells.size, 4);
        for (let i = 0; i <= 3; i++) assert.ok(cells.has(`${4 + dx * i},${4 + dy * i}`));
    }
    const corner = neonLightCells([{ segments: [{ x1: 0.5, y1: 0.5, x2: 3, y2: 3 }] }]);
    assert.deepEqual([...corner], ['0,0', '1,1', '2,2']);
});

test('neon stops glowing when a pulse ends and lights only after a delay produces output', () => {
    const map = blank(); map[3][1] = tile('pulse'); map[3][5] = tile('neon');
    const controls = new PulseBlocks(map), player = { x: 80, y: 160, w: 32, h: 32, isGrounded: true };
    const lighting = createNeonLighting();
    controls.update(player, 'R', 1 / 60);
    assert.equal(lighting(controls.paths('R')).has('5,3'), true);
    controls.update(player, 'R', PULSE_DURATION);
    assert.equal(lighting(controls.paths('R')).has('5,3'), false);
    map[3][1].type = 'laser'; map[3][3] = tile('delay');
    const circuit = new LaserCircuit(map);
    assert.equal(lighting(circuit.paths.R).has('5,3'), false);
    circuit.update({}, 0.1);
    assert.equal(lighting(circuit.paths.R).has('5,3'), true);
});

test('only illuminated neon draws a glow and unlit blocks ignore ambient shadow settings', () => {
    function draw(lit) {
        const strokes = [];
        const ctx = new Proxy({ globalAlpha: 1, shadowBlur: 20 }, { get(target, key) {
            if (key in target) return target[key];
            if (key === 'strokeRect') return () => strokes.push({ blur: target.shadowBlur, alpha: target.globalAlpha, color: target.strokeStyle });
            return () => {};
        } });
        drawNeonBlock(ctx, 0, 0, 64, '#00FF00', lit);
        return strokes;
    }
    assert.equal(draw(false).length, 2);
    assert.ok(draw(false).every(stroke => stroke.blur === 0));
    assert.equal(draw(true).length, 2);
    assert.ok(draw(true)[0].blur > 0);
    assert.equal(draw(true)[1].color, '#ffffff');
});

test('neon cells preserve color through map parsing, drafts and optical conversion', () => {
    const raw = { width: 3, height: 1, color: [[...'RGW']], object: [[...'EEE']] };
    const normalized = normalizeDirectionalMap(raw);
    assert.deepEqual(validateDraft({ ...normalized, version: 1 }), normalized);
    const parsed = MapParser.parse({ ...raw, object: 'EEE', color: 'RGW' });
    assert.ok(parsed.map[0].every(t => t.type === 'neon'));
    assert.equal(parsed.map[0][0].G, false);
    assert.equal(parsed.map[0][1].G, true);
    assert.equal(opticsMap(raw)[0][2].type, 'neon');
});
