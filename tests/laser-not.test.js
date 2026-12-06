import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { LaserCircuit, opticsMap, opticalTile, traceLasers, createLaserPreview, laserHitsPlayer } from '../js/laser.js';
import { PulseBlocks, PULSE_DURATION } from '../js/pulse-block.js';
import { MapParser } from '../js/map.js';
import { directionalCell, normalizeDirectionalMap } from '../js/map-direction.js';
import { validateDraft } from '../js/editor-autosave.js';

const blank = (width = 12, height = 9) => Array.from({ length: height }, () => Array.from({ length: width }, () => ({})));
const tile = (type, direction = 2, channels = 'R') => ({ type, direction, R: channels.includes('R'), G: channels.includes('G'), B: channels.includes('B') });

test('NOT output defaults on and preserves gate color independently of input color', () => {
    const map = blank();
    map[4][5] = tile('not', 2, 'RG');
    const circuit = new LaserCircuit(map);
    assert.equal(circuit.isEnabled(5, 4, 'R'), true);
    assert.equal(circuit.paths.R[0].color, '#FFFF00');
    assert.equal(circuit.isEnabled(5, 4, 'G'), true);
    assert.equal(circuit.paths.B.length, 0);
    map[4][1] = tile('laser');
    const lit = new LaserCircuit(map);
    assert.equal(lit.isEnabled(5, 4, 'R'), false);
    assert.equal(lit.isEnabled(5, 4, 'G'), true, 'red input does not turn off the green channel');
    assert.equal(lit.paths.R.at(-1).segments.at(-1).x2, 5, 'input beam stops at the housing');
});

test('only the input face switches a gate off; side and output hits are blocked', () => {
    for (const [x, y, direction, receives] of [[1, 4, 2, true], [9, 4, 6, false], [5, 1, 4, false], [5, 7, 0, false]]) {
        const map = blank();
        map[4][5] = tile('not');
        map[y][x] = tile('laser', direction);
        const circuit = new LaserCircuit(map);
        assert.equal(circuit.isEnabled(5, 4, 'R'), !receives);
    }
});

test('rear inputs work in all eight output orientations, including adjacent sources', () => {
    for (let direction = 0; direction < 8; direction++) {
        const dx = Math.round(Math.sin(direction * Math.PI / 4));
        const dy = -Math.round(Math.cos(direction * Math.PI / 4));
        const map = blank();
        map[4][5] = tile('not', direction);
        map[4 - dy * 3][5 - dx * 3] = tile('laser', direction);
        assert.equal(new LaserCircuit(map).isEnabled(5, 4, 'R'), false, `direction ${direction}`);
    }
    const map = blank();
    map[4][5] = tile('not'); map[4][4] = tile('laser');
    const [input] = traceLasers(map, 'R');
    assert.deepEqual(input.inputs, ['5,4'], 'touching sources still signal without a visible gap');
    assert.equal(new LaserCircuit(map).isEnabled(5, 4, 'R'), false);
});

test('reflected input switches off output, and a wall interrupts that input', () => {
    const map = blank();
    map[1][1] = tile('laser', 4);
    map[4][1] = tile('mirror', 2);
    map[4][5] = tile('not');
    assert.equal(new LaserCircuit(map).isEnabled(5, 4, 'R'), false);
    map[4][3] = tile('block');
    assert.equal(new LaserCircuit(map).isEnabled(5, 4, 'R'), true);
});

test('a pulse suppresses NOT output instantly and output resumes when the flash ends', () => {
    const map = blank();
    map[4][1] = tile('pulse'); map[4][5] = tile('not');
    const circuit = new LaserCircuit(map), pulses = new PulseBlocks(map);
    const player = { x: 80, y: 224, w: 32, h: 32, isGrounded: true };
    const update = dt => {
        pulses.update(player, 'R', dt);
        circuit.update({ R: pulses.paths('R'), G: pulses.paths('G'), B: pulses.paths('B') });
    };
    assert.equal(circuit.isEnabled(5, 4, 'R'), true);
    const target = { x: 600, y: 272, w: 32, h: 32 };
    const lethal = () => circuit.paths.R.some(path => path.segments.some(segment => laserHitsPlayer(segment, target)));
    assert.equal(lethal(), true);
    update(1 / 60);
    assert.equal(circuit.isEnabled(5, 4, 'R'), false);
    assert.equal(lethal(), false);
    update(PULSE_DURATION);
    assert.equal(circuit.isEnabled(5, 4, 'R'), true);
    assert.equal(lethal(), true);
});

test('three connected NOT gates resolve in the same update with no intermediate flash', () => {
    const map = blank();
    for (const x of [3, 6, 9]) map[4][x] = tile('not');
    map[4][0] = tile('pulse');
    const circuit = new LaserCircuit(map);
    const state = () => [3, 6, 9].map(x => circuit.isEnabled(x, 4, 'R'));
    assert.deepEqual(state(), [true, false, true]);
    circuit.update({ R: traceLasers(map, 'R', { x: 0, y: 4 }) });
    assert.deepEqual(state(), [false, true, false]);
    circuit.update();
    assert.deepEqual(state(), [true, false, true]);
});

test('feedback circuits stay bounded and reset without leaving stale output', () => {
    const map = blank();
    map[2][2] = tile('not');
    map[2][6] = tile('mirror', 2); map[6][6] = tile('mirror', 6);
    map[6][0] = tile('mirror', 2); map[2][0] = tile('mirror', 6);
    const circuit = new LaserCircuit(map);
    const initial = circuit.isEnabled(2, 2, 'R');
    circuit.update();
    assert.notEqual(circuit.isEnabled(2, 2, 'R'), initial, 'self-inverting feedback advances one bounded logic tick');
    for (let i = 0; i < 100; i++) circuit.update();
    assert.ok(circuit.paths.R.length <= 1);
    circuit.reset();
    assert.equal(circuit.isEnabled(2, 2, 'R'), initial);
});

test('NOT cells survive map code and drafts, and previews evaluate their output', () => {
    const map = { width: 8, height: 1, color: [[...'R..Y....']], object: [[...'L..N....']], direction: [[...'2..2....']] };
    const normalized = normalizeDirectionalMap(map);
    assert.deepEqual(validateDraft({ ...normalized, version: 1 }), normalized);
    const parsed = MapParser.parse({ ...map, color: map.color[0].join(''), object: map.object[0].join('') });
    assert.equal(parsed.map[0][3].type, 'not');
    assert.equal(parsed.map[0][3].direction, 2);
    const preview = createLaserPreview();
    assert.equal(preview(map, 'R').length, 1, 'red input disables the red output');
    assert.equal(preview(map, 'G').length, 1, 'green output is on without green input');
    assert.equal(preview(map, 'G')[0].segments[0].x1, 4);
});

test('editor NOT direction picker keeps gate type and paints the selected output direction', () => {
    const editor = readFileSync(new URL('../js/editor.js', import.meta.url), 'utf8');
    const buttons = [...'abcdefgh'].map(code => ({ dataset: { laserDirection: code }, setAttribute() {}, addEventListener(_, fn) { this.click = fn; } }));
    const context = vm.createContext({ opticalTile, directionalCell,
        opticalPicker: { scrollIntoView() {} }, opticalTitle: {}, laserDirections: {}, mirrorAngles: {},
        laserDirectionButtons: buttons, mirrorAngleButtons: [], airflowDirection: () => null, airflowPicker: {}, airflowButtons: [], objectButtons: [], OBJECTS: {},
        objectMap: [['.']], directionMap: [['.']], colorMap: [['.']], draw() {}, mapChanged() {} });
    vm.runInContext(`let selectedObject, selectedAirflowDirection, selectedLaserDirection='c', selectedMirrorDirection='k', selectedPulseDirection='2', selectedNotDirection='2', selectedColor='Y';
        ${editor.slice(editor.indexOf('function selectObject('), editor.indexOf("mirrorAngleButtons.forEach(button => button.addEventListener"))}
        ${editor.slice(editor.indexOf('function paintCell('), editor.indexOf('canvas.addEventListener(', editor.indexOf('function paintCell(')))}
        selectObject('N');`, context);
    buttons[7].click();
    vm.runInContext('paintCell(0, 0);', context);
    assert.equal(context.objectMap[0][0], 'N');
    assert.equal(context.directionMap[0][0], '7');
    assert.equal(context.laserDirections.hidden, false);
    assert.equal(context.opticalTitle.textContent, 'NOT OUTPUT · INPUT OPPOSITE');
});
