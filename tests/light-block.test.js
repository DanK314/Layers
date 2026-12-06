import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => 'false' };
globalThis.document = { documentElement: { dataset: {} } };
const { LightBlock } = await import('../js/light-block.js');
import { drawLightBlock, neonLightCells } from '../js/neon.js';
import { traceLasers, drawOpticalTile, opticsMap } from '../js/laser.js';
import { MapParser } from '../js/map.js';
import { validateDraft } from '../js/editor-autosave.js';
import { normalizeDirectionalMap } from '../js/map-direction.js';

test('a light block is solid only when both its layer and laser power are active', () => {
    const block = new LightBlock(null, 64, 128, '#FF0000', { R: true, G: false, B: false });
    assert.equal(block.isSolid('R'), false);
    assert.equal(block.setPowered('R', true), true);
    assert.equal(block.isSolid('R'), true);
    assert.equal(block.setPowered('R', true), false);
    assert.equal(block.setPowered('G', true), false);
    assert.equal(block.isSolid('G'), false);
    assert.equal(block.setPowered('R', false), true);
    assert.equal(block.isSolid('R'), false);
    const collision = block.getCollisionData();
    assert.deepEqual([collision.x, collision.y, collision.w, collision.h], [64, 128, 64, 64]);
});

test('light blocks transmit all laser colors regardless of whether they can materialize', () => {
    const raw = { width: 6, height: 1, color: [[...'W.RG..']], object: [[...'L.TT..']] };
    const map = opticsMap(raw);
    for (const layer of ['R', 'G', 'B']) {
        const paths = traceLasers(map, layer);
        assert.equal(paths[0].segments.at(-1).x2, 6);
        assert.equal(neonLightCells(paths).has('2,0'), true);
        assert.equal(neonLightCells(paths).has('3,0'), true);
    }
    const normalized = normalizeDirectionalMap(raw);
    assert.deepEqual(validateDraft({ ...normalized, version: 1 }), normalized);
    const parsed = MapParser.parse({ ...raw, object: 'L.TT..', color: 'W.RG..' });
    assert.equal(parsed.map[0][2].type, 'lightBlock');
});

test('unpowered light blocks draw a dashed ghost while powered blocks draw a solid glowing platform', () => {
    const draw = powered => {
        const calls = [];
        const ctx = new Proxy({ globalAlpha: 1, shadowBlur: 0 }, { get(target, key) {
            if (key in target) return target[key];
            return (...args) => calls.push({ method: key, args, blur: target.shadowBlur });
        } });
        drawLightBlock(ctx, 0, 0, 64, '#FF0000', powered);
        return calls;
    };
    assert.ok(draw(false).some(c => c.method === 'setLineDash' && c.args[0].length === 2));
    assert.equal(draw(false).some(c => c.method === 'strokeRect' && c.blur > 0), false);
    assert.equal(draw(true).some(c => c.method === 'setLineDash' && c.args[0].length === 2), false);
    assert.ok(draw(true).some(c => c.method === 'strokeRect' && c.blur > 0));
});

test('AND, OR and XOR draw rotated conventional circuit shapes instead of letter labels', () => {
    for (const type of ['and', 'or', 'xor']) for (let direction = 0; direction < 8; direction++) {
        const calls = [];
        const ctx = new Proxy({ globalAlpha: 1 }, { get(target, key) {
            if (key in target) return target[key];
            return (...args) => calls.push({ method: key, args });
        } });
        drawOpticalTile(ctx, 0, 0, 64, '#FF0000', type, direction);
        assert.equal(calls.some(c => c.method === 'fillText'), false);
        assert.ok(calls.some(c => c.method === (type === 'and' ? 'bezierCurveTo' : 'quadraticCurveTo')));
        if (type === 'xor') assert.equal(calls.filter(c => c.method === 'quadraticCurveTo').length, 4);
        assert.equal(calls.find(c => c.method === 'rotate').args[0], direction * Math.PI / 4 - Math.PI / 2);
    }
});
