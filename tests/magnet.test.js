import test from 'node:test';
import assert from 'node:assert/strict';
import { applyMagnetForce, magnetPowered, drawMagnet, magnetReach } from '../js/magnet.js';
import { IronBox } from '../js/iron-box.js';
import { traceLasers, LaserCircuit, opticsMap } from '../js/laser.js';
import { MapParser } from '../js/map.js';
import { directionalCell, normalizeDirectionalMap } from '../js/map-direction.js';
import { validateDraft } from '../js/editor-autosave.js';
import { copyRegion, pasteRegion } from '../js/editor-clipboard.js';

const blank = () => Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => ({})));
const tile = (type, direction = 2) => ({ type, direction, R: true, G: true, B: true });
const iron = (x, y, rgb = { R: true }) => new IronBox(x - 28.8 - 3.2, y - 28.8 - 3.2, rgb);

test('all eight magnet directions attract when powered and repel when unpowered', () => {
    for (let direction = 0; direction < 8; direction++) {
        const angle = direction * Math.PI / 4 - Math.PI / 2;
        const nx = Math.cos(angle), ny = Math.sin(angle);
        for (const powered of [false, true]) {
            const box = iron(32 + nx * 128, 32 + ny * 128);
            applyMagnetForce({ x: 0, y: 0, direction, R: true }, box, 'R', 1 / 60, powered);
            const outward = box.vx * nx + box.vy * ny;
            assert.ok(powered ? outward < 0 : outward > 0);
            assert.ok(Math.abs(box.vx * ny - box.vy * nx) < 1e-7);
        }
    }
});

test('magnet line width, forward direction, layer and iron-only restrictions are enforced', () => {
    const magnet = { x: 0, y: 0, direction: 2, R: true };
    for (const [x, y] of [[160, 93], [-96, 32], [40, 160], [64032, 93]]) {
        const box = iron(x, y);
        applyMagnetForce(magnet, box, 'R', 1 / 60, true);
        assert.equal(box.vx, 0); assert.equal(box.vy, 0);
    }
    const inactive = iron(160, 32, { G: true });
    applyMagnetForce(magnet, inactive, 'R', 1 / 60, true);
    assert.equal(inactive.vx, 0);
    const box = iron(160, 32);
    applyMagnetForce(magnet, box, 'G', 1 / 60, true);
    assert.equal(box.vx, 0);
    const player = { x: 144, y: 16, w: 32, h: 32, vx: 0, vy: 0 };
    applyMagnetForce(magnet, player, 'R', 1 / 60, true);
    assert.equal(player.vx, 0);
});

test('the whole one-tile strip affects overlapping box bodies, not only their centers', () => {
    for (let direction = 0; direction < 8; direction++) {
        const angle = direction * Math.PI / 4 - Math.PI / 2;
        const nx = Math.cos(angle), ny = Math.sin(angle);
        for (const distance of [128, 64000]) {
            const box = iron(32 + nx * distance - ny * 40, 32 + ny * distance + nx * 40);
            applyMagnetForce({ x: 0, y: 0, direction, R: true }, box, 'R', 1 / 60, false);
            assert.ok(box.vx * nx + box.vy * ny > 0, 'a body overlapping the strip edge must receive force');
        }
    }
});

test('magnet range is drawn as a full tile-wide band with matching edge guides', () => {
    const fills = [], moves = [];
    const ctx = new Proxy({ globalAlpha: 1, canvas: { width: 960, height: 600 } }, {
        get(target, key) {
            if (key in target) return target[key];
            if (key === 'fillRect') return (...args) => fills.push(args);
            if (key === 'moveTo') return (...args) => moves.push(args);
            return () => {};
        }
    });
    drawMagnet(ctx, 0, 0, 64, '#FF0000', 2, false, true);
    assert.equal(fills[0][1], -32);
    assert.equal(fills[0][3], 64);
    assert.ok(fills[0][2] > 960);
    assert.deepEqual(moves.slice(0, 2), [[32, -32], [32, 32]]);
});

test('magnet lines have unlimited reach and do not steer boxes sideways', () => {
    for (let direction = 0; direction < 8; direction++) {
        const angle = direction * Math.PI / 4 - Math.PI / 2;
        const nx = Math.cos(angle), ny = Math.sin(angle);
        for (const powered of [false, true]) {
            const velocities = [128, 64000].map(distance => {
                const box = iron(32 + nx * distance - ny * 20, 32 + ny * distance + nx * 20);
                applyMagnetForce({ x: 0, y: 0, direction, R: true }, box, 'R', 1 / 60, powered);
                assert.ok(powered ? box.vx * nx + box.vy * ny < 0 : box.vx * nx + box.vy * ny > 0);
                assert.ok(Math.abs(box.vx * ny - box.vy * nx) < 1e-7, 'force stays on the selected axis');
                return [box.vx, box.vy];
            });
            assert.deepEqual(velocities[0], velocities[1], 'distance does not weaken force');
        }
    }
});

test('magnets receive and absorb direct laser beams from all eight directions', () => {
    for (let direction = 0; direction < 8; direction++) {
        const map = blank();
        const angle = direction * Math.PI / 4 - Math.PI / 2;
        const dx = Math.round(Math.cos(angle)), dy = Math.round(Math.sin(angle));
        map[4 - dy * 3][4 - dx * 3] = tile('laser', direction);
        map[4][4] = tile('magnet');
        const paths = traceLasers(map, 'R');
        assert.equal(magnetPowered(paths, 4, 4), true);
        const end = paths[0].segments.at(-1);
        assert.ok(end.x2 >= 4 && end.x2 <= 5 && end.y2 >= 4 && end.y2 <= 5);
    }
});

test('magnet laser reception follows blockers, layers, gates and corner contacts', () => {
    const map = blank(); map[4][0] = tile('laser'); map[4][5] = { ...tile('magnet'), G: false };
    const circuit = new LaserCircuit(map);
    assert.equal(magnetPowered(circuit.paths.R, 5, 4), true);
    assert.equal(magnetPowered(circuit.paths.G, 5, 4), false);
    circuit.setBlockers([{ x: 3.05, y: 4.05, w: .9, h: .9, R: true }]); circuit.update();
    assert.equal(magnetPowered(circuit.paths.R, 5, 4), false);
    circuit.setBlockers([]); circuit.update();
    assert.equal(magnetPowered(circuit.paths.R, 5, 4), true);
    map[4][0] = tile('not');
    assert.equal(magnetPowered(new LaserCircuit(map).paths.R, 5, 4), true);
    const corner = blank(); corner[0][0] = tile('laser', 3); corner[1][2] = tile('magnet');
    assert.equal(magnetPowered(traceLasers(corner, 'R'), 2, 1), true);
});

test('magnet code and direction survive map parsing, preview, drafts, migration and clipboard', () => {
    const map = { width: 3, height: 1, color: [['W', 'C', 'W']], object: [['@', 'H', '$']], direction: [['.', '7', '.']] };
    const parsed = MapParser.parse({ ...map, color: 'WCW', object: '@H$' });
    assert.equal(parsed.map[0][1].type, 'magnet'); assert.equal(parsed.map[0][1].direction, 7);
    assert.equal(opticsMap(map)[0][1].type, 'magnet');
    assert.equal(validateDraft({ ...map, version: 1 }).object[0][1], 'H');
    assert.deepEqual(directionalCell('H'), { object: 'H', direction: '2' });
    assert.equal(normalizeDirectionalMap(map).direction[0][1], '7');
    const clip = copyRegion(map, { x: 1, y: 0 }, { x: 1, y: 0 });
    pasteRegion(map, clip, { x: 2, y: 0 });
    assert.equal(map.object[0][2], 'H'); assert.equal(map.direction[0][2], '7');
});

test('diamagnetic shields limit force and range only in their active layers', () => {
    const magnet = { x: 0, y: 0, direction: 2, R: true, G: true };
    const shields = [{ x: 192, y: 0, w: 64, h: 64, R: true }, { x: 320, y: 0, w: 64, h: 64, R: true }];
    assert.equal(magnetReach(magnet, 'R', shields), 160);
    assert.equal(magnetReach(magnet, 'G', shields), Infinity);
    assert.equal(magnetReach(magnet, 'R', [{ x: 192, y: 64, w: 64, h: 64, R: true }]), Infinity,
        'a neighboring row touching only the strip boundary must not block it');
    for (const powered of [true, false]) {
        const before = iron(128, 32), behind = iron(384, 32);
        applyMagnetForce(magnet, before, 'R', 1 / 60, powered, 64, shields);
        applyMagnetForce(magnet, behind, 'R', 1 / 60, powered, 64, shields);
        assert.notEqual(before.vx, 0); assert.equal(behind.vx, 0);
    }
});

test('diamagnetic shields intercept every magnet direction and survive the map pipeline', () => {
    for (let direction = 0; direction < 8; direction++) {
        const angle = direction * Math.PI / 4 - Math.PI / 2, nx = Math.cos(angle), ny = Math.sin(angle);
        const shields = [{ x: nx * 192, y: ny * 192, w: 64, h: 64, R: true }];
        const magnet = { x: 0, y: 0, direction, R: true };
        assert.ok(Number.isFinite(magnetReach(magnet, 'R', shields)));
        const box = iron(32 + nx * 384, 32 + ny * 384);
        applyMagnetForce(magnet, box, 'R', 1 / 60, true, 64, shields);
        assert.equal(box.vx, 0); assert.equal(box.vy, 0);
    }
    const map = { width: 3, height: 1, color: [['W', 'R', 'W']], object: [['@', 'K', '$']] };
    validateDraft({ ...map, version: 1 });
    assert.equal(MapParser.parse({ ...map, color: 'WRW', object: '@K$' }).map[0][1].type, 'diamagnetic');
    assert.equal(opticsMap(map)[0][1].type, 'diamagnetic');
});
