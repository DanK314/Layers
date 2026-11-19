import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxCollider, createCollisionWorld } from '../js/engine.js';

const wall = { x: 128, y: 448, w: 64, h: 64 };
function move(x, y, dx, dy) {
    const box = new BoxCollider(x, y, 32, 32);
    box.setting.gravity = box.setting.friction = false;
    box.vx = dx * 60; box.vy = dy * 60;
    box.update(1 / 60);
    return box;
}

test('side entry after crossing top height never snaps upward on either side', () => {
    for (const [x, dx, side, resolvedX] of [[80, 20, 'left', 96], [208, -20, 'right', 192]]) {
        const box = move(x, 410, dx, 10);
        assert.equal(box.resolveCollision(wall), side);
        assert.equal(box.x, resolvedX);
        assert.equal(box.y, 420);
        assert.equal(box.vy, 600, 'the wall must not cancel falling');
    }
});

test('corner-only contact at the beginning of a fall gives no floor support', () => {
    for (const [x, dx] of [[96, 2], [192, -2]]) {
        const box = move(x, 416, dx, 1);
        assert.notEqual(box.resolveCollision(wall), 'top');
        assert.equal(box.y, 417);
        assert.equal(box.vy, 60);
    }
});

test('landing uses actual support at the crossing time, including narrow edge landings', () => {
    for (const [x, dx] of [[128, 0], [80, 36], [208, -36], [96.1, 0], [191.9, 0]]) {
        const box = move(x, 400, dx, 30);
        assert.equal(box.resolveCollision(wall), 'top');
        assert.equal(box.y, 416);
        assert.equal(box.vy, 0);
    }
});

test('a real ceiling impact stops upward motion but a side entry beside it does not', () => {
    const below = move(128, 520, 0, -20);
    assert.equal(below.resolveCollision(wall), 'bottom');
    assert.equal(below.y, 512);
    assert.equal(below.vy, 0);
    const side = move(96, 512, 2, -1);
    assert.equal(side.resolveCollision(wall), 'left');
    assert.equal(side.y, 511);
    assert.equal(side.vy, -60);
});

test('existing shallow overlap resolves sideways without gaining height', () => {
    const box = move(128, 425, 0, 1);
    assert.equal(box.resolveCollision(wall), 'left');
    assert.equal(box.y, 426);
    assert.equal(box.vy, 60);
});

test('sliding past stacked wall seams never cancels ascent or descent', () => {
    const upper = { x: 128, y: 448, w: 64, h: 64 };
    const lower = { x: 128, y: 512, w: 64, h: 64 };
    for (const [y, dy] of [[514, -10], [478, 10]]) {
        for (const blocks of [[upper, lower], [lower, upper]]) for (const [x, dx] of [[96, 2], [192, -2]]) {
            const box = move(x, y, dx, dy);
            box.resolveCollisions(blocks);
            assert.equal(box.y, y + dy, 'neighboring tile seams must not act as floors or ceilings');
            assert.equal(box.vy, dy * 60);
        }
    }
});

test('a corner impact has the same result regardless of floor and wall tile order', () => {
    const side = { x: 128, y: 448, w: 64, h: 64 };
    const floor = { x: 64, y: 512, w: 64, h: 64 };
    for (const blocks of [[side, floor], [floor, side]]) {
        const box = move(96, 480, 2, 1);
        const contacts = box.resolveCollisions(blocks);
        assert.equal(box.x, 96);
        assert.equal(box.y, 480);
        assert.ok(contacts.includes('left'));
        assert.ok(contacts.includes('top'));
    }
});

test('walking along a tiled floor or ceiling never catches an internal horizontal seam', () => {
    const tiles = [{ x: 64, y: 512, w: 64, h: 64 }, { x: 128, y: 512, w: 64, h: 64 }];
    for (const [y, dy] of [[480, 1], [576, -1]]) {
        for (const [x, dx] of [[96, 2], [128, -2]]) for (const blocks of [tiles, [...tiles].reverse()]) {
            const box = move(x, y, dx, dy);
            box.resolveCollisions(blocks);
            assert.equal(box.x, x + dx, 'internal tile edges must not stop horizontal travel');
            assert.equal(box.y, y);
            assert.equal(box.vx, dx * 60);
        }
    }
});

test('tiled and continuous surfaces give identical movement on all four sides', () => {
    function rotate(box, turns) {
        let result = { ...box };
        for (let i = 0; i < turns; i++) result = { x: -result.y - result.h, y: result.x, w: result.h, h: result.w };
        return result;
    }
    function motion(dx, dy, turns) {
        for (let i = 0; i < turns; i++) [dx, dy] = [-dy, dx];
        return [dx, dy];
    }
    for (let turns = 0; turns < 4; turns++) {
        const tiles = createCollisionWorld(Array.from({ length: 4 }, (_, i) => rotate({ x: i * 64, y: 0, w: 64, h: 64 }, turns)));
        const continuous = createCollisionWorld([rotate({ x: 0, y: 0, w: 256, h: 64 }, turns)]);
        for (const x of [-32, -16, 0, 31.9, 32, 64, 96, 127.9, 128, 192, 224, 256]) {
            for (const dx of [-40, -2, 2, 40]) for (const [y, dy] of [[-32, 1], [64, -1]]) {
                const start = rotate({ x, y, w: 32, h: 32 }, turns);
                const delta = motion(dx, dy, turns);
                const tiled = move(start.x, start.y, ...delta);
                const merged = move(start.x, start.y, ...delta);
                tiled.resolveCollisions(tiles);
                merged.resolveCollisions(continuous);
                for (const property of ['x', 'y', 'vx', 'vy']) {
                    assert.ok(Math.abs(tiled[property] - merged[property]) < 1e-7,
                        `${property} differs at rotation ${turns}, x ${x}, movement ${dx},${dy}`);
                }
            }
        }
    }
});

test('an adjoining solid hides only its shared face; removing it restores the face', () => {
    const a = { x: 0, y: 0, w: 64, h: 64 };
    const b = { x: 64, y: 0, w: 64, h: 64 };
    const joined = createCollisionWorld([a, b]);
    assert.deepEqual(joined[0].faces, { left: true, right: false, top: true, bottom: true });
    assert.deepEqual(joined[1].faces, { left: false, right: true, top: true, bottom: true });
    assert.equal(createCollisionWorld([a])[0].faces.right, true);
});
