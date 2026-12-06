import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { traceLasers, LaserCircuit, opticalTile, laserHitsPlayer, createLaserPreview, opticsMap } from '../js/laser.js';
import { PulseBlocks, PULSE_DURATION } from '../js/pulse-block.js';
import { directionalCell, normalizeDirectionalMap } from '../js/map-direction.js';
import { MapParser } from '../js/map.js';
import { validateDraft } from '../js/editor-autosave.js';

const blank = () => Array.from({ length: 17 }, () => Array.from({ length: 17 }, () => ({})));
const tile = (type, direction = 2, channels = 'R') => ({ type, direction, R: channels.includes('R'), G: channels.includes('G'), B: channels.includes('B') });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
function setup() {
    const map = blank(); map[8][2] = tile('laser'); map[8][8] = tile('prism');
    return map;
}

test('one incoming beam splits into exactly two rays at plus/minus 90 degrees in all eight directions', () => {
    for (let direction = 0; direction < 8; direction++) {
        const map = blank(); map[8][8] = tile('prism', direction);
        const dx = Math.round(Math.sin(direction * Math.PI / 4)), dy = -Math.round(Math.cos(direction * Math.PI / 4));
        map[8 - dy * 4][8 - dx * 4] = tile('laser', direction);
        const [path] = traceLasers(map, 'R');
        assert.equal(path.segments.length, 3);
        const outputs = path.segments.slice(1).map(s => {
            near(s.x1, 8.5); near(s.y1, 8.5);
            const angle = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
            return (Math.round((angle + Math.PI / 2) / (Math.PI / 4)) + 8) % 8;
        }).sort();
        assert.deepEqual(outputs, [(direction + 6) % 8, (direction + 2) % 8].sort());
    }
});

test('prisms preserve incoming color and inactive prism layers pass straight through', () => {
    const map = setup(); map[8][2] = tile('laser', 2, 'RGB'); map[8][8] = tile('prism', 2, 'G');
    assert.equal(traceLasers(map, 'R')[0].segments.length, 1);
    const [green] = traceLasers(map, 'G');
    assert.equal(green.segments.length, 3);
    assert.equal(green.color, '#FFFFFF');
    map[8][2] = {};
    assert.equal(traceLasers(map, 'G').length, 0, 'a prism does not emit on its own');
});

test('every prism orientation routes its three open faces and blocks the closed face', () => {
    for (let orientation = 0; orientation < 8; orientation++) {
        for (const side of [0, 2, 6, 4]) {
            const incoming = (orientation + side) % 8;
            const dx = Math.round(Math.sin(incoming * Math.PI / 4)), dy = -Math.round(Math.cos(incoming * Math.PI / 4));
            const map = blank(); map[8][8] = tile('prism', orientation);
            map[8 - dy * 4][8 - dx * 4] = tile('laser', incoming);
            const [path] = traceLasers(map, 'R');
            if (side === 4) {
                assert.equal(path.segments.length, 1, 'closed face absorbs instead of splitting or transmitting');
                const end = path.segments[0];
                assert.ok(Math.hypot(end.x2 - 8.5, end.y2 - 8.5) >= 0.49, 'light stops at the closed boundary');
                continue;
            }
            assert.equal(path.segments.length, 3);
            const outputDirections = path.segments.slice(1).map(segment => {
                const angle = Math.atan2(segment.y2 - segment.y1, segment.x2 - segment.x1);
                return (Math.round((angle + Math.PI / 2) / (Math.PI / 4)) + 8) % 8;
            }).sort();
            const expected = side === 0 ? [(orientation + 6) % 8, (orientation + 2) % 8] : [(orientation + 4) % 8, incoming];
            assert.deepEqual(outputDirections, expected.sort(), `orientation ${orientation}, entry ${side}`);
        }
    }
});

test('entering an output port supplies the input-side branch and the straight-through branch to circuits', () => {
    const map = blank(); map[2][8] = tile('laser', 4); map[8][8] = tile('prism', 2);
    map[8][5] = tile('not', 6); map[11][8] = tile('not', 4);
    const [path] = traceLasers(map, 'R');
    assert.deepEqual(new Set(path.inputs), new Set(['5,8', '8,11']));
    const circuit = new LaserCircuit(map);
    assert.equal(circuit.isEnabled(5, 8, 'R'), false);
    assert.equal(circuit.isEnabled(8, 11, 'R'), false);
});

test('each branch reflects and is blocked independently', () => {
    const map = setup(); map[6][8] = tile('block');
    let [path] = traceLasers(map, 'R');
    assert.ok(path.segments.some(s => Math.abs(s.x2 - 8.5) < 1e-6 && Math.abs(s.y2 - 7) < 1e-6));
    assert.ok(path.segments.some(s => Math.abs(s.x2 - 8.5) < 1e-6 && Math.abs(s.y2 - 17) < 1e-6), 'lower branch reaches the edge');
    map[6][8] = tile('mirror', 6);
    [path] = traceLasers(map, 'R');
    assert.ok(path.segments.some(s => Math.abs(s.x2 - 17) < 1e-6 && Math.abs(s.y2 - 6.5) < 1e-6), 'upper branch reflects east');
});

test('both rays can hit the player without a phantom beam between the branches', () => {
    const [path] = traceLasers(setup(), 'R');
    const hits = (x, y) => path.segments.some(segment => laserHitsPlayer(segment, { x: x * 64 + 16, y: y * 64 + 16, w: 32, h: 32 }));
    assert.equal(hits(8, 5), true);
    assert.equal(hits(8, 11), true);
    assert.equal(hits(11, 8), false);
});

test('split beams activate two separate circuit inputs and retain the pulse duration', () => {
    const map = setup(); map[8][2].type = 'pulse';
    map[5][8] = tile('not', 0); map[11][8] = tile('not', 4);
    const circuit = new LaserCircuit(map), controls = new PulseBlocks(map);
    const player = { x: 144, y: 480, w: 32, h: 32, isGrounded: true };
    assert.equal(circuit.isEnabled(8, 5, 'R'), true);
    assert.equal(circuit.isEnabled(8, 11, 'R'), true);
    controls.update(player, 'R', 1 / 60);
    assert.deepEqual(new Set(controls.paths('R')[0].inputs), new Set(['8,5', '8,11']));
    circuit.update({ R: controls.paths('R') });
    assert.equal(circuit.isEnabled(8, 5, 'R'), false);
    assert.equal(circuit.isEnabled(8, 11, 'R'), false);
    controls.update(player, 'R', PULSE_DURATION);
    circuit.update({ R: controls.paths('R') });
    assert.equal(circuit.isEnabled(8, 5, 'R'), true);
    assert.equal(circuit.isEnabled(8, 11, 'R'), true);
});

test('multiple prisms split again and returning branches terminate without recursive overflow', () => {
    const map = setup(); map[5][8] = tile('prism', 0); map[11][8] = tile('prism', 4);
    assert.equal(traceLasers(map, 'R')[0].segments.length, 7);
    map[5][8] = tile('mirror', 0); map[11][8] = tile('mirror', 0);
    map[8][11] = tile('mirror', 4);
    const [path] = traceLasers(map, 'R');
    assert.ok(path.segments.length > 3);
    assert.ok(path.segments.length < 100, 'shared ray-state tracking bounds splitter feedback');
    for (const segment of path.segments) assert.ok(Object.values(segment).every(Number.isFinite));
});

test('a gate output can fan out through a prism to supply both inputs of AND', () => {
    const map = setup(); map[8][2].type = 'not';
    map[5][8] = tile('mirror', 6); // North -> east.
    map[5][11] = tile('mirror', 2); // East -> south into input A.
    map[11][8] = tile('mirror', 2); // South -> east.
    map[11][11] = tile('mirror', 6); // East -> north into input B.
    map[8][11] = tile('and');
    const [path] = traceLasers(map, 'R', { x: 2, y: 8 });
    assert.deepEqual(new Set(path.inputs), new Set(['11,8:A', '11,8:B']));
    const circuit = new LaserCircuit(map);
    assert.equal(circuit.isEnabled(2, 8, 'R'), true);
    assert.equal(circuit.isEnabled(11, 8, 'R'), true, 'one upstream gate drives both distinct input ports');
});

test('prisms round trip through parser, drafts and preview', () => {
    const raw = { width: 5, height: 3, color: [[...'.....'], [...'R.R..'], [...'.....']], object: [[...'.....'], [...'L.S..'], [...'.....']] };
    const normalized = normalizeDirectionalMap(raw);
    assert.deepEqual(validateDraft({ ...normalized, version: 1 }), normalized);
    const parsed = MapParser.parse({ ...raw, object: raw.object.map(r => r.join('')).join('\n'), color: raw.color.map(r => r.join('')).join('\n') });
    assert.equal(parsed.map[1][2].type, 'prism');
    assert.equal(createLaserPreview()(raw, 'R')[0].segments.length, 3);
    assert.deepEqual(createLaserPreview()(raw, 'R'), traceLasers(opticsMap(raw), 'R'));
});

test('editor rotates the prism input and preserves the selected direction while painting', () => {
    const editor = readFileSync(new URL('../js/editor.js', import.meta.url), 'utf8');
    const buttons = [...'abcdefgh'].map(code => ({ dataset: { laserDirection: code }, setAttribute() {}, addEventListener(_, fn) { this.click = fn; } }));
    const context = vm.createContext({ opticalTile, directionalCell, opticalPicker: { scrollIntoView() {} }, opticalTitle: {}, laserDirections: {}, mirrorAngles: {},
        laserDirectionButtons: buttons, mirrorAngleButtons: [], airflowDirection: () => null, airflowPicker: {}, airflowButtons: [], objectButtons: [], OBJECTS: {},
        objectMap: [['.']], directionMap: [['.']], colorMap: [['.']], draw() {}, mapChanged() {} });
    vm.runInContext(`let selectedObject, selectedAirflowDirection, selectedLaserDirection='c', selectedMirrorDirection='k', selectedPulseDirection='2', selectedNotDirection='2', selectedColor='R';
        const selectedDeviceDirections={V:'2',A:'2',Q:'2',D:'2',S:'2'};
        ${editor.slice(editor.indexOf('function selectObject('), editor.indexOf("mirrorAngleButtons.forEach(button => button.addEventListener"))}
        ${editor.slice(editor.indexOf('function paintCell('), editor.indexOf('canvas.addEventListener(', editor.indexOf('function paintCell(')))}
        selectObject('S'); paintCell(0, 0);`, context);
    assert.equal(context.opticalPicker.hidden, false);
    buttons[4].click();
    vm.runInContext('paintCell(0, 0);', context);
    assert.equal(context.objectMap[0][0], 'S');
    assert.equal(context.directionMap[0][0], '4');
    assert.equal(context.opticalTitle.textContent, 'PRISM INPUT → SIDE OUTPUTS');
});
