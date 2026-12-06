import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { LaserCircuit, LASER_DELAY, traceLasers, drawOpticalTile, opticalTile } from '../js/laser.js';
import { directionalCell, normalizeDirectionalMap } from '../js/map-direction.js';
import { MapParser } from '../js/map.js';
import { validateDraft } from '../js/editor-autosave.js';

const blank = () => Array.from({ length: 11 }, () => Array.from({ length: 13 }, () => ({})));
const tile = (type, direction = 2, channels = 'R') => ({ type, direction, R: channels.includes('R'), G: channels.includes('G'), B: channels.includes('B') });
function setup() {
    const map = blank(); map[5][1] = tile('pulse'); map[5][5] = tile('delay');
    return { map, circuit: new LaserCircuit(map), source: { R: traceLasers(map, 'R', { x: 1, y: 5 }) } };
}
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);

test('delay waits exactly 0.1s for each edge, with a gauge during both waits', () => {
    const { circuit, source } = setup();
    assert.equal(circuit.isEnabled(5, 5, 'R'), false);
    assert.equal(circuit.delayProgress(5, 5, 'R'), null);
    circuit.update(source);
    near(circuit.delayProgress(5, 5, 'R'), 0);
    circuit.update(source, 0.05);
    near(circuit.delayProgress(5, 5, 'R'), 0.5);
    assert.equal(circuit.isEnabled(5, 5, 'R'), false);
    circuit.update(source, 0.05);
    assert.equal(circuit.isEnabled(5, 5, 'R'), true);
    assert.equal(circuit.delayProgress(5, 5, 'R'), null);
    circuit.update({});
    near(circuit.delayProgress(5, 5, 'R'), 0);
    circuit.update({}, 0.05);
    assert.equal(circuit.isEnabled(5, 5, 'R'), true, 'falling edge is delayed too');
    near(circuit.delayProgress(5, 5, 'R'), 0.5);
    circuit.update({}, 0.05);
    assert.equal(circuit.isEnabled(5, 5, 'R'), false);
});

test('a short pulse keeps its original width instead of being cancelled or stretched', () => {
    const { circuit, source } = setup();
    circuit.update(source);
    circuit.update({}, 0.02);
    circuit.update({}, 0.079);
    assert.equal(circuit.isEnabled(5, 5, 'R'), false);
    circuit.update({}, 0.001);
    assert.equal(circuit.isEnabled(5, 5, 'R'), true);
    circuit.update({}, 0.019);
    assert.equal(circuit.isEnabled(5, 5, 'R'), true);
    circuit.update({}, 0.001);
    assert.equal(circuit.isEnabled(5, 5, 'R'), false);
});

test('switching layers preserves white delay output until the missing input has been delayed', () => {
    const map = blank(); map[5][1] = tile('laser'); map[5][5] = tile('delay', 2, 'RGB');
    const circuit = new LaserCircuit(map, 'R');
    circuit.update({}, LASER_DELAY);
    assert.equal(circuit.isEnabled(5, 5, 'R'), true);
    circuit.setActiveLayer('G');
    assert.equal(circuit.isEnabled(5, 5, 'G'), true, 'changing layers must not discard the stored output');
    near(circuit.delayProgress(5, 5, 'G'), 0);
    circuit.update({}, 0.05);
    assert.equal(circuit.isEnabled(5, 5, 'G'), true);
    near(circuit.delayProgress(5, 5, 'G'), 0.5);
    circuit.update({}, 0.05);
    assert.equal(circuit.isEnabled(5, 5, 'G'), false);
    circuit.setActiveLayer('R');
    assert.equal(circuit.isEnabled(5, 5, 'R'), false, 'returning to input also waits for the rising edge');
    circuit.update({}, LASER_DELAY);
    assert.equal(circuit.isEnabled(5, 5, 'R'), true);
});

test('layer changes propagate through a delay chain by 0.1s per block', () => {
    const map = blank(); map[5][0] = tile('laser');
    for (const x of [3, 6, 9]) map[5][x] = tile('delay', 2, 'RGB');
    const circuit = new LaserCircuit(map, 'R');
    circuit.update({}, 0.3);
    circuit.setActiveLayer('G');
    const state = () => [3, 6, 9].map(x => circuit.isEnabled(x, 5, 'G'));
    assert.deepEqual(state(), [true, true, true]);
    circuit.update({}, 0.1); assert.deepEqual(state(), [false, true, true]);
    circuit.update({}, 0.1); assert.deepEqual(state(), [false, false, true]);
    circuit.update({}, 0.1); assert.deepEqual(state(), [false, false, false]);
});

test('rapid layer changes preserve a delayed gap instead of cancelling pending edges', () => {
    const map = blank(); map[5][1] = tile('laser'); map[5][5] = tile('delay', 2, 'RGB');
    const circuit = new LaserCircuit(map, 'R');
    circuit.update({}, 0.1);
    circuit.setActiveLayer('G'); circuit.update({}, 0.04);
    circuit.setActiveLayer('R');
    assert.equal(circuit.isEnabled(5, 5, 'R'), true);
    circuit.update({}, 0.06); assert.equal(circuit.isEnabled(5, 5, 'R'), false);
    circuit.update({}, 0.04); assert.equal(circuit.isEnabled(5, 5, 'R'), true);
    circuit.reset();
    assert.equal(circuit.isEnabled(5, 5, 'R'), false);
});

test('three delays add to 0.3s even when a frame crosses several due times', () => {
    const map = blank(); map[5][0] = tile('laser');
    for (const x of [2, 5, 8]) map[5][x] = tile('delay');
    const circuit = new LaserCircuit(map);
    circuit.update({}, 0.25);
    assert.deepEqual([2, 5, 8].map(x => circuit.isEnabled(x, 5, 'R')), [true, true, false]);
    near(circuit.delayProgress(8, 5, 'R'), 0.5);
    circuit.update({}, 0.05);
    assert.equal(circuit.isEnabled(8, 5, 'R'), true);
    near(circuit.time, LASER_DELAY * 3);
});

test('queued pulses stay in order, zero time pauses them and reset clears them', () => {
    const { circuit, source } = setup();
    circuit.update(source);
    circuit.update({}, 0.02);
    circuit.update(source, 0.02);
    circuit.update({}, 0.02);
    for (let i = 0; i < 10; i++) circuit.update({});
    assert.equal(circuit.isEnabled(5, 5, 'R'), false);
    circuit.update({}, 0.04); assert.equal(circuit.isEnabled(5, 5, 'R'), true);
    circuit.update({}, 0.02); assert.equal(circuit.isEnabled(5, 5, 'R'), false);
    circuit.update({}, 0.02); assert.equal(circuit.isEnabled(5, 5, 'R'), true);
    circuit.reset();
    assert.equal(circuit.isEnabled(5, 5, 'R'), false);
    assert.equal(circuit.delayProgress(5, 5, 'R'), null);
    circuit.update({}, 1);
    assert.equal(circuit.isEnabled(5, 5, 'R'), false, 'reset removes the pending final OFF edge as well');
});

test('delay output drives NOT in the same tick and a delayed feedback loop remains bounded', () => {
    const { map, source } = setup(); map[5][9] = tile('not');
    const circuit = new LaserCircuit(map);
    circuit.update(source);
    assert.equal(circuit.isEnabled(9, 5, 'R'), true);
    circuit.update(source, LASER_DELAY);
    assert.equal(circuit.isEnabled(9, 5, 'R'), false);
    circuit.update({}); circuit.update({}, LASER_DELAY);
    assert.equal(circuit.isEnabled(9, 5, 'R'), true);

    const feedbackMap = blank(); feedbackMap[2][2] = tile('delay');
    feedbackMap[2][6] = tile('not');
    feedbackMap[2][10] = tile('mirror', 2); feedbackMap[8][10] = tile('mirror', 6);
    feedbackMap[8][0] = tile('mirror', 2); feedbackMap[2][0] = tile('mirror', 6);
    const feedback = new LaserCircuit(feedbackMap);
    assert.equal(feedback.isEnabled(2, 2, 'R'), false);
    feedback.update({}, 0.1); assert.equal(feedback.isEnabled(2, 2, 'R'), true);
    feedback.update({}, 0.1); assert.equal(feedback.isEnabled(2, 2, 'R'), false);
    feedback.update({}, 1); assert.equal(feedback.isEnabled(2, 2, 'R'), false);
});

test('all eight rear input directions work and color channels have independent timers', () => {
    for (let direction = 0; direction < 8; direction++) {
        const dx = Math.round(Math.sin(direction * Math.PI / 4)), dy = -Math.round(Math.cos(direction * Math.PI / 4));
        const map = blank(); map[5][6] = tile('delay', direction, 'RG');
        map[5 - dy * 3][6 - dx * 3] = tile('laser', direction);
        const circuit = new LaserCircuit(map);
        circuit.update({}, LASER_DELAY);
        assert.equal(circuit.isEnabled(6, 5, 'R'), true, `direction ${direction}`);
        assert.equal(circuit.isEnabled(6, 5, 'G'), false);
        assert.equal(circuit.paths.R.at(-1).color, '#FFFF00');
    }
    const { map } = setup(); map[5][1] = {}; map[1][5] = tile('laser', 4);
    const side = new LaserCircuit(map); side.update({}, 1);
    assert.equal(side.isEnabled(5, 5, 'R'), false, 'side face is not an input');
});

test('the rendered gauge fills in proportion to pending delay progress', () => {
    const draw = progress => {
        const fills = [];
        const ctx = new Proxy({ globalAlpha: 1 }, { get(target, key) {
            if (key in target) return target[key];
            if (key === 'fillRect') return (...args) => fills.push(args);
            return () => {};
        } });
        drawOpticalTile(ctx, 0, 0, 100, '#FF0000', 'delay', 2, false, progress);
        return fills.filter(args => args[1] === -6.5 && args[3] === 13);
    };
    assert.equal(draw(0).length, 0);
    near(draw(0.5)[0][2], 27);
    near(draw(1)[0][2], 54);
});

test('delay cells survive parsing and drafts; editor remembers output direction', () => {
    const raw = { width: 2, height: 1, color: [['R', 'W']], object: [['D', 'D']], direction: [['0', '7']] };
    assert.deepEqual(validateDraft({ ...normalizeDirectionalMap(raw), version: 1 }), raw);
    assert.deepEqual(MapParser.parse({ ...raw, object: 'DD', color: 'RW' }).map[0].map(t => [t.type, t.direction]), [['delay', 0], ['delay', 7]]);
    const editor = readFileSync(new URL('../js/editor.js', import.meta.url), 'utf8');
    const buttons = [...'abcdefgh'].map(code => ({ dataset: { laserDirection: code }, setAttribute() {}, addEventListener(_, fn) { this.click = fn; } }));
    const context = vm.createContext({ opticalTile, directionalCell, opticalPicker: { scrollIntoView() {} }, opticalTitle: {}, laserDirections: {}, mirrorAngles: {},
        laserDirectionButtons: buttons, mirrorAngleButtons: [], airflowDirection: () => null, airflowPicker: {}, airflowButtons: [], objectButtons: [], OBJECTS: {},
        objectMap: [['.']], directionMap: [['.']], colorMap: [['.']], draw() {}, mapChanged() {} });
    vm.runInContext(`let selectedObject, selectedAirflowDirection, selectedLaserDirection='c', selectedMirrorDirection='k', selectedPulseDirection='2', selectedNotDirection='2', selectedColor='R';
        const selectedDeviceDirections={V:'2',A:'2',Q:'2',D:'2'};
        ${editor.slice(editor.indexOf('function selectObject('), editor.indexOf("mirrorAngleButtons.forEach(button => button.addEventListener"))}
        ${editor.slice(editor.indexOf('function paintCell('), editor.indexOf('canvas.addEventListener(', editor.indexOf('function paintCell(')))}
        selectObject('D');`, context);
    buttons[6].click(); vm.runInContext('paintCell(0, 0);', context);
    assert.equal(context.objectMap[0][0], 'D');
    assert.equal(context.directionMap[0][0], '6');
    assert.equal(context.opticalTitle.textContent, 'DELAY 0.1s · INPUT OPPOSITE');
});
