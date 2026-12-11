import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { IronBox, IronBoxes } from '../js/iron-box.js';
import { BoxCollider, createCollisionWorld } from '../js/engine.js';
import { MapParser } from '../js/map.js';
import { validateDraft } from '../js/editor-autosave.js';
import { copyRegion, pasteRegion } from '../js/editor-clipboard.js';

const rgb = color => Object.fromEntries(['R', 'G', 'B'].map(c => [c, color.includes(c)]));
const boxes = (...colors) => new IronBoxes([colors.map(color => ({ ...rgb(color), type: 'ironBox' }))]);
const floor = createCollisionWorld([{ x: -64, y: 192, w: 512, h: 64 }]);
const step = (world, layer, n = 120, solids = floor) => {
    for (let i = 0; i < n; i++) world.update(1 / 60, layer, solids);
};

test('iron box is centered at 0.9 tiles and only active RGB channels are solid', () => {
    const box = new IronBox(64, 128, rgb('GB'));
    assert.equal(box.w, 57.6); assert.equal(box.h, 57.6);
    assert.equal(box.x, 67.2); assert.equal(box.y, 131.2);
    assert.equal(box.priority, 2);
    assert.equal(box.isSolid('R'), false); assert.equal(box.isSolid('G'), true);
});

test('inactive boxes retain position and velocity, ignore forces and resume on activation', () => {
    const world = boxes('R', 'G');
    const [red, green] = world.boxes;
    red.vy = 120; red.vx = 30;
    const before = [red.x, red.y, red.vx, red.vy];
    for (let i = 0; i < 30; i++) world.update(1 / 60, 'G', floor, box => { box.vx += 2; });
    assert.deepEqual([red.x, red.y, red.vx, red.vy], before);
    assert.ok(green.y > 3.2);
    world.update(1 / 60, 'R', floor);
    assert.ok(red.y > before[1]); assert.equal(red.vy, 160);
});

test('active boxes fall onto floors and stack stably, even if map order is reversed', () => {
    for (const reverse of [false, true]) {
        const world = boxes('RGB', 'RG');
        const [lower, upper] = world.boxes;
        lower.y = 100; upper.x = lower.x; upper.y = 0;
        if (reverse) world.boxes.reverse();
        step(world, 'R');
        assert.ok(Math.abs(lower.y + lower.h - 192) < 1e-7);
        assert.ok(Math.abs(upper.y + upper.h - lower.y) < 1e-7);
        assert.equal(lower.vy, 0); assert.equal(upper.vy, 0);
    }
});

test('inactive boxes can overlap; activation destroys fewer-color boxes and ties destroy both', () => {
    for (const [a, b, expected] of [['R', 'RG', [false, true]], ['RG', 'GB', [false, false]], ['RGB', 'GB', [true, false]]]) {
        const world = boxes(a, b);
        const [first, second] = world.boxes;
        second.x = first.x; second.y = first.y;
        const layer = a === 'R' ? 'R' : 'G';
        const destroyed = world.materialize(layer);
        assert.deepEqual(world.boxes.map(box => box.alive), expected);
        assert.equal(destroyed.length, expected.filter(alive => !alive).length);
    }
    const world = boxes('R', 'G');
    world.boxes[1].x = world.boxes[0].x;
    assert.equal(world.materialize('G').length, 0);
});

test('touching edges do not break boxes; multi-box overlaps are decided simultaneously', () => {
    const world = boxes('RG', 'GB', 'RG');
    const [a, b, c] = world.boxes;
    b.x = a.x + a.w;
    c.x = b.x + b.w;
    assert.equal(world.materialize('G').length, 0);
    b.x = a.x + a.w / 2; c.x = a.x + a.w;
    assert.equal(world.materialize('G').length, 3);
});

test('player can push an active box and stand on it, but walls constrain pushing', () => {
    const world = boxes('R'); step(world, 'R');
    const box = world.boxes[0];
    const player = new BoxCollider(box.x - 32, box.y, 32, 32);
    const start = box.x;
    player.x += 12;
    world.push(player, start - 32, 'R', floor);
    assert.equal(box.x, start + 12);
    const wall = createCollisionWorld([...floor, { x: box.x + box.w + 5, y: 0, w: 64, h: 192 }]);
    player.x += 20;
    world.push(player, player.x - 20, 'R', wall);
    assert.ok(Math.abs(box.x - start - 17) < 1e-7);
    player.x = box.x; player.y = box.y - 40;
    player.vy = 300;
    player.update(.1);
    player.resolveCollisions([box.getCollisionData()]);
    assert.ok(Math.abs(player.y + player.h - box.y) < 1e-7);
});

test('inactive boxes cannot be pushed and reset restores destroyed and moved boxes', () => {
    const world = boxes('R');
    const box = world.boxes[0], start = { x: box.x, y: box.y };
    world.push({ x: box.x - 20, y: box.y, w: 32, h: 32 }, box.x - 32, 'G', floor);
    assert.equal(box.x, start.x);
    box.x += 100; box.vy = 300; box.alive = false;
    world.reset();
    assert.equal(box.alive, true); assert.equal(box.vy, 0);
    assert.equal(box.x, start.x); assert.equal(box.y, start.y);
});

test('walking onto a top corner cannot push the supporting box sideways', () => {
    for (const direction of [-1, 1]) {
        const world = boxes('R'); step(world, 'R');
        const box = world.boxes[0], startX = box.x;
        const previousX = direction > 0 ? box.x - 32 : box.x + box.w;
        const previousY = box.y - 32;
        const player = { x: previousX + direction * 3, y: previousY + .7, w: 32, h: 32 };
        assert.equal(world.push(player, previousX, 'R', floor, previousY), false);
        assert.equal(box.x, startX);
    }
});

test('standing and walking on boxes never displaces the support box', () => {
    const world = boxes('R'); step(world, 'R');
    const box = world.boxes[0], startX = box.x;
    const player = new IronBox(0, 0, rgb('RGB'));
    player.w = player.h = 32;
    player.x = box.x + 10; player.y = box.y - player.h;
    for (let i = 0; i < 120; i++) {
        player.x = box.x + 10 + Math.sin(i / 10) * 5;
        world.update(1 / 60, 'R', floor, () => {}, player);
    }
    assert.equal(box.x, startX);
    assert.ok(Math.abs(box.y + box.h - 192) < 1e-7);
});

test('head lifting respects ceilings and inactive boxes', () => {
    const world = boxes('R');
    const box = world.boxes[0]; box.x = 80; box.y = 100;
    const player = { x: 90, y: 145, w: 32, h: 32, vx: 0, vy: -780 };
    const previousY = box.y + box.h;
    const ceiling = createCollisionWorld([{ x: 0, y: 20, w: 320, h: 76 }]);
    assert.equal(world.lift(player, previousY, 'G', ceiling, 1 / 60).size, 0);
    assert.equal(box.y, 100);
    const lifted = world.lift(player, previousY, 'R', ceiling, 1 / 60);
    assert.ok(Math.abs(box.y - 96) < 1e-7);
    assert.equal(lifted.size, 0, 'blocked lifts keep the box underside solid');
    assert.equal(box.vy, 0);
});

test('touching head stacks lift together without changing their spacing', () => {
    const world = boxes('R', 'RG');
    const [lower, upper] = world.boxes;
    lower.x = upper.x = 80; lower.y = 150; upper.y = lower.y - upper.h;
    const previousY = lower.y + lower.h;
    const player = { x: 90, y: previousY - 13, w: 32, h: 32, vx: 0, vy: -780 };
    assert.equal(world.lift(player, previousY, 'R', [], 1 / 60).size, 2);
    assert.ok(Math.abs(upper.y + upper.h - lower.y) < 1e-7);
    assert.ok(Math.abs(lower.y + lower.h - player.y) < 1e-7);
});

test('iron boxes survive map parsing, draft validation, clipboard and code import', () => {
    const map = { width: 2, height: 1, color: [['C', 'R']], object: [['I', '.']] };
    const parsed = MapParser.parse({ ...map, color: 'CR', object: 'I.' });
    assert.equal(parsed.map[0][0].type, 'ironBox');
    assert.equal(parsed.map[0][0].G, true); assert.equal(parsed.map[0][0].B, true);
    validateDraft({ ...map, version: 1 });
    const clip = copyRegion(map, { x: 0, y: 0 }, { x: 0, y: 0 });
    pasteRegion(map, clip, { x: 1, y: 0 });
    assert.deepEqual(map.object, [['I', 'I']]);
    const source = readFileSync(new URL('../js/editor.js', import.meta.url), 'utf8');
    const parse = source.slice(source.indexOf('function parseMapCode('), source.indexOf('\nfunction ', source.indexOf('function parseMapCode(') + 1));
    // The code importer must accept the same object code as browser saves.
    const context = vm.createContext({});
    vm.runInContext(`${parse}\nresult = parseMapCode('width: 2, height: 1, color: \u0060CR\u0060, object: \u0060I.\u0060');`, context);
    assert.equal(context.result.object[0][0], 'I');
});

test('an upward-moving box resolves a standing player vertically without sideways ejection', () => {
    for (const offset of [1, 20, 45]) {
        const box = new IronBox(100, 160, rgb('R'));
        const player = new BoxCollider(box.x + offset, box.y - 32, 32, 32);
        const x = player.x;
        box.previousY = box.y;
        box.y -= 8;
        player.update(1 / 60);
        player.resolveCollisions([box.getCollisionData()]);
        assert.equal(player.x, x);
        assert.ok(Math.abs(player.y + player.h - box.y) < 1e-7);
        assert.equal(player.vy, 0);
    }
});
