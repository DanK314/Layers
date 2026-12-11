import test from 'node:test';
import assert from 'node:assert/strict';
import { IronBox, IronBoxes, ZeroGravityBox } from '../js/iron-box.js';
import { applyMagnetForce } from '../js/magnet.js';
import { MapParser } from '../js/map.js';
import { opticsMap, traceLasers } from '../js/laser.js';
import { validateDraft } from '../js/editor-autosave.js';
const rgb = { R: true, G: false, B: false };
const world = () => new IronBoxes([[{ ...rgb, type: 'zeroGravityBox' }]]);
const magnet = { ...rgb, x: -128, y: 0, direction: 2 };

test('zero-g box fills one tile, floats, pauses by layer and resets', () => {
    const boxes = world(), box = boxes.boxes[0];
    assert.ok(box instanceof ZeroGravityBox);
    assert.deepEqual([box.x, box.y, box.w, box.h], [0, 0, 64, 64]);
    for (let i = 0; i < 120; i++) boxes.update(1 / 60, 'R', []);
    assert.deepEqual([box.x, box.y, box.vx, box.vy], [0, 0, 0, 0]);
    boxes.update(1 / 60, 'R', [], b => applyMagnetForce(magnet, b, 'R', 1 / 60, false));
    assert.ok(box.x > 0);
    const state = [box.x, box.y, box.vx, box.vy];
    boxes.update(1, 'G', [], () => assert.fail('inactive forces'));
    assert.deepEqual([box.x, box.y, box.vx, box.vy], state);
    boxes.reset();
    assert.deepEqual([box.x, box.y, box.vx, box.vy], [0, 0, 0, 0]);
});

test('players cannot push or head-lift zero-g boxes', () => {
    const boxes = world(), box = boxes.boxes[0];
    const player = { x: -24, y: 16, w: 32, h: 32, vy: 0 };
    assert.equal(boxes.push(player, -32, 'R', []), false);
    assert.equal(box.x, 0);
    Object.assign(player, { x: 16, y: 56, vy: -780 });
    assert.equal(boxes.lift(player, 64, 'R', [], 1 / 60).size, 0);
    assert.equal(box.y, 0);
});

test('magnet moves zero-g boxes slower in either polarity and collisions stop them', () => {
    for (const powered of [false, true]) {
        const heavy = new ZeroGravityBox(128, 0, rgb), iron = new IronBox(128, 0, rgb);
        for (let i = 0; i < 30; i++) {
            for (const box of [heavy, iron]) {
                applyMagnetForce(magnet, box, 'R', 1 / 60, powered);
                box.update(1 / 60);
            }
        }
        assert.ok(Math.abs(heavy.x - 128) < Math.abs(iron.x - 131.2));
        assert.ok(powered ? heavy.x < 128 : heavy.x > 128);
    }
    const boxes = world(), box = boxes.boxes[0];
    const wall = [{ x: 128, y: -64, w: 64, h: 192, faces: { left: true, right: true, top: true, bottom: true } }];
    for (let i = 0; i < 120; i++) boxes.update(1 / 60, 'R', wall, b => applyMagnetForce(magnet, b, 'R', 1 / 60, false));
    assert.equal(box.x, 64);
    assert.equal(box.vx, 0);
});

test('zero-g symbol survives drafts/parser and blocks preview lasers at its full tile edge', () => {
    const draft = { version: 1, width: 4, height: 1, color: [['R','.','R','.']], object: [['L','.','Z','.']] };
    validateDraft(draft);
    const parsed = MapParser.parse({ ...draft, color: 'R.R.', object: 'L.Z.' });
    assert.equal(parsed.map[0][2].type, 'zeroGravityBox');
    for (const map of [parsed.map, opticsMap(draft)]) {
        const paths = traceLasers(map, 'R');
        assert.equal(paths[0].segments.at(-1).x2, 2);
        assert.equal(traceLasers(map, 'G').length, 0);
    }
});
