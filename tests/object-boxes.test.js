import test from 'node:test';
import assert from 'node:assert/strict';
import { IronBox, IronBoxes, MirrorBox, DiamagneticBox } from '../js/iron-box.js';
import { applyMagnetForce, magnetReach } from '../js/magnet.js';
import { LaserCircuit, traceLasers, opticsMap, reflectedDirection } from '../js/laser.js';
import { MapParser } from '../js/map.js';
import { directionalCell, normalizeDirectionalMap } from '../js/map-direction.js';
import { validateDraft } from '../js/editor-autosave.js';
import { copyRegion, pasteRegion } from '../js/editor-clipboard.js';
const rgb = { R: true, G: false, B: false };
const tile = (type, direction = 2) => ({ ...rgb, type, direction });
const blank = () => Array.from({ length: 12 }, () => Array.from({ length: 12 }, () => ({})));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);

test('new boxes fall, push, collide, freeze in inactive layers and reset like iron boxes', () => {
    for (const type of ['mirrorBox', 'diamagneticBox']) {
        const world = new IronBoxes([[tile(type, 6)]]), box = world.boxes[0];
        assert.ok(box instanceof (type === 'mirrorBox' ? MirrorBox : DiamagneticBox));
        near(box.w, 64); near(box.h, 64);
        const floor = [{ x: -64, y: 128, w: 512, h: 64 }];
        for (let i = 0; i < 120; i++) world.update(1 / 60, 'R', floor);
        near(box.y + box.h, 128);
        const player = { x: box.x - 24, y: box.y + 8, w: 32, h: 32 };
        assert.equal(world.push(player, box.x - 32, 'R', floor), true);
        const state = [box.x, box.y, box.vx, box.vy];
        world.update(1, 'G', [], () => assert.fail('inactive box'));
        assert.deepEqual([box.x, box.y, box.vx, box.vy], state);
        box.alive = false; world.reset();
        near(box.x, 0); near(box.y, 0); assert.equal(box.alive, true);
        if (box.mirror) assert.equal(box.direction, 6);
    }
});

test('mirror box reflects every nonparallel incoming orientation at all eight mirror angles', () => {
    for (let angle = 0; angle < 8; angle++) for (let direction = 0; direction < 8; direction++) {
        const map = blank();
        const dx = Math.round(Math.sin(direction * Math.PI / 4));
        const dy = -Math.round(Math.cos(direction * Math.PI / 4));
        map[5 - dy * 3][5 - dx * 3] = tile('laser', direction);
        map[5][5] = tile('mirrorBox', angle);
        const path = traceLasers(map, 'R')[0];
        if (reflectedDirection(direction, angle) === direction) {
            assert.equal(path.segments.length, 1, 'parallel light follows ordinary mirror rules');
        } else {
            assert.equal(path.segments.length, 2, `${angle}/${direction}`);
            const [first, second] = path.segments;
            near(first.x2, 5.5); near(first.y2, 5.5);
            const out = (Math.round((Math.atan2(second.y2 - second.y1, second.x2 - second.x1) + Math.PI / 2) / (Math.PI / 4)) + 8) % 8;
            assert.equal(out, reflectedDirection(direction, angle));
        }
    }
});

test('moving mirror uses its real surface, with no reflection left at its spawn tile', () => {
    const map = blank(); map[2][0] = tile('laser'); map[2][3] = tile('mirrorBox', 6);
    const box = new MirrorBox(192, 128, { ...rgb, direction: 6 });
    const world = new IronBoxes([]); world.boxes = [box];
    box.x = 3.3 * 64; box.y = 2.1 * 64;
    const path = traceLasers(map, 'R', null, world.laserBlockers())[0];
    near(path.segments[0].x2, 3.9); near(path.segments[0].y2, 2.5);
    near(path.segments[1].x2, 3.9); near(path.segments[1].y2, 0);
    box.y = 4 * 64;
    assert.equal(traceLasers(map, 'R', null, world.laserBlockers())[0].segments.length, 1);
    assert.equal(traceLasers(map, 'R', null, world.laserBlockers())[0].segments[0].x2, 12);
    box.rgb.R = false;
    assert.equal(traceLasers(map, 'R', null, world.laserBlockers())[0].segments.length, 1);
});

test('nearer blockers win over mirrors and moving a mirror changes circuit inputs immediately', () => {
    const map = blank(); map[2][0] = tile('laser'); map[2][3] = tile('mirrorBox', 6); map[2][6] = tile('not');
    const c = new LaserCircuit(map, 'R');
    assert.equal(c.isEnabled(6, 2, 'R'), true);
    const boxes = new IronBoxes(map);
    const before = { ...rgb, x: 2.1, y: 2.1, w: .9, h: .9 };
    near(traceLasers(map, 'R', null, [...boxes.laserBlockers(), before])[0].segments[0].x2, 2.1);
    boxes.boxes[0].y += 128;
    c.setBlockers(boxes.laserBlockers()); c.update({}, .25);
    assert.equal(c.isEnabled(6, 2, 'R'), false);
    near(c.time, .25);
});

test('diamagnetic boxes ignore both magnet polarities, but mirror boxes remain magnetic', () => {
    const magnet = { ...rgb, x: 0, y: 0, direction: 2 };
    for (const powered of [false, true]) {
        const shield = new DiamagneticBox(192, 0, rgb), mirror = new MirrorBox(192, 0, rgb);
        applyMagnetForce(magnet, shield, 'R', 1 / 60, powered);
        applyMagnetForce(magnet, mirror, 'R', 1 / 60, powered);
        assert.deepEqual([shield.vx, shield.vy], [0, 0]);
        assert.ok(powered ? mirror.vx < 0 : mirror.vx > 0);
    }
});

test('movable shields cut the whole magnetic strip in all eight directions and stop blocking when moved or destroyed', () => {
    for (let direction = 0; direction < 8; direction++) {
        const nx = Math.sin(direction * Math.PI / 4), ny = -Math.cos(direction * Math.PI / 4);
        const magnet = { ...rgb, x: 0, y: 0, direction };
        const shield = new DiamagneticBox(32 + nx * 192 - 32, 32 + ny * 192 - 32, rgb);
        const target = new IronBox(32 + nx * 384 - 32, 32 + ny * 384 - 32, rgb);
        const world = new IronBoxes([]); world.boxes = [shield];
        assert.ok(Number.isFinite(magnetReach(magnet, 'R', world.magneticShields())));
        applyMagnetForce(magnet, target, 'R', 1 / 60, false, 64, world.magneticShields());
        assert.deepEqual([target.vx, target.vy], [0, 0]);
        assert.equal(magnetReach(magnet, 'G', world.magneticShields()), Infinity);
        shield.x += ny * 256; shield.y -= nx * 256;
        assert.equal(magnetReach(magnet, 'R', world.magneticShields()), Infinity);
        shield.alive = false;
        assert.deepEqual(world.magneticShields(), []);
    }
});

test('diamagnetic boxes absorb lasers only in active layers', () => {
    const map = blank(); map[2][0] = { ...tile('laser'), G: true }; map[2][3] = tile('diamagneticBox');
    near(traceLasers(map, 'R')[0].segments.at(-1).x2, 3);
    near(traceLasers(map, 'G')[0].segments.at(-1).x2, 12);
});

test('new box codes and mirror angles round-trip through parser, draft, preview and clipboard', () => {
    const map = normalizeDirectionalMap({ width: 2, height: 1, color: [['R', 'R']], object: [['U', 'J']], direction: [['6', '.']] });
    validateDraft({ ...map, version: 1 });
    const parsed = MapParser.parse({ ...map, color: 'RR', object: 'UJ', direction: '6.' });
    assert.equal(parsed.map[0][0].type, 'mirrorBox'); assert.equal(parsed.map[0][0].direction, 6);
    assert.equal(parsed.map[0][1].type, 'diamagneticBox');
    assert.deepEqual(opticsMap(map), parsed.map);
    assert.deepEqual(directionalCell('U', 7), { object: 'U', direction: '7' });
    const clip = copyRegion(map, { x: 0, y: 0 }, { x: 0, y: 0 });
    pasteRegion(map, clip, { x: 1, y: 0 });
    assert.deepEqual(map.object, [['U', 'U']]); assert.deepEqual(map.direction, [['6', '6']]);
});
