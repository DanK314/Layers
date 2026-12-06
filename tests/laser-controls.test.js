import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { LaserCircuit, traceLasers, opticsMap, opticalTile, createLaserPreview } from '../js/laser.js';
import { PulseBlocks } from '../js/pulse-block.js';
import { directionalCell, normalizeDirectionalMap } from '../js/map-direction.js';
import { MapParser } from '../js/map.js';
import { validateDraft } from '../js/editor-autosave.js';

const blank = () => Array.from({ length: 13 }, () => Array.from({ length: 13 }, () => ({})));
const tile = (type, direction = 2, channels = 'R') => ({ type, direction, R: channels.includes('R'), G: channels.includes('G'), B: channels.includes('B') });
function binary(type, direction = 2) {
    const map = blank(); map[6][6] = tile(type, direction);
    const sources = [2, 6].map(turn => {
        const incoming = (direction + turn) % 8;
        const dx = Math.round(Math.sin(incoming * Math.PI / 4));
        const dy = -Math.round(Math.cos(incoming * Math.PI / 4));
        const x = 6 - dx * 4, y = 6 - dy * 4;
        map[y][x] = tile('pulse', incoming);
        return { x, y };
    });
    return { map, sources, paths: sources.map(source => traceLasers(map, 'R', source)[0]), circuit: new LaserCircuit(map) };
}

test('AND, OR and XOR implement every two-input truth table and react immediately to removal', () => {
    for (const type of ['and', 'or', 'xor']) {
        const { circuit, paths } = binary(type);
        for (const [a, b] of [[false, false], [true, false], [true, true], [false, true], [false, false]]) {
            circuit.update({ R: paths.filter((_, i) => i === 0 ? a : b) });
            assert.equal(circuit.isEnabled(6, 6, 'R'), type === 'and' ? a && b : type === 'xor' ? a !== b : a || b, `${type} ${a}/${b}`);
        }
        circuit.update({ R: [paths[0], paths[0]] });
        assert.equal(circuit.isEnabled(6, 6, 'R'), type !== 'and', 'two beams on the same input never count as both inputs');
    }
});

test('both separate input faces rotate with all eight output directions', () => {
    for (let direction = 0; direction < 8; direction++) {
        const { circuit, paths } = binary('and', direction);
        assert.deepEqual(paths.map(path => path.inputs), [['6,6:A'], ['6,6:B']], `direction ${direction}`);
        circuit.update({ R: paths });
        assert.equal(circuit.isEnabled(6, 6, 'R'), true);
    }
});

test('XOR combines computed and external signals and propagates into NOT without a frame of flicker', () => {
    for (let direction = 0; direction < 8; direction++) {
        const { circuit, paths } = binary('xor', direction);
        circuit.update({ R: [paths[0]] });
        assert.equal(circuit.isEnabled(6, 6, 'R'), true);
        circuit.update({ R: paths });
        assert.equal(circuit.isEnabled(6, 6, 'R'), false);
    }
    const { map, sources, paths } = binary('xor');
    map[sources[0].y][sources[0].x].type = 'not';
    map[0][6] = tile('pulse', 4); map[6][9] = tile('not');
    const circuit = new LaserCircuit(map);
    assert.equal(circuit.isEnabled(6, 6, 'R'), true);
    assert.equal(circuit.isEnabled(9, 6, 'R'), false);
    circuit.update({ R: [paths[1]] });
    assert.equal(circuit.isEnabled(6, 6, 'R'), false);
    assert.equal(circuit.isEnabled(9, 6, 'R'), true);
    circuit.update({ R: [...traceLasers(map, 'R', { x: 6, y: 0 }), paths[1]] });
    assert.equal(circuit.isEnabled(6, 6, 'R'), true);
    assert.equal(circuit.isEnabled(9, 6, 'R'), false);
});

test('rear and output faces block light without activating a two-input gate', () => {
    for (const [x, direction] of [[1, 2], [11, 6]]) {
        const map = blank(); map[6][6] = tile('or'); map[6][x] = tile('laser', direction);
        assert.equal(new LaserCircuit(map).isEnabled(6, 6, 'R'), false);
        assert.equal(traceLasers(map, 'R')[0].inputs, undefined);
    }
});

test('gate inputs remain independent per RGB channel and output keeps gate color', () => {
    const { map, sources } = binary('and');
    map[6][6] = tile('and', 2, 'RG');
    map[sources[1].y][sources[1].x] = tile('pulse', map[sources[1].y][sources[1].x].direction, 'G');
    const circuit = new LaserCircuit(map);
    circuit.update({ R: traceLasers(map, 'R', sources[0]), G: traceLasers(map, 'G', sources[1]) });
    assert.equal(circuit.isEnabled(6, 6, 'R'), false);
    assert.equal(circuit.isEnabled(6, 6, 'G'), false);
    map[sources[1].y][sources[1].x].R = true;
    circuit.update({ R: sources.flatMap(source => traceLasers(map, 'R', source)) });
    assert.equal(circuit.isEnabled(6, 6, 'R'), true);
    assert.equal(circuit.paths.R.at(-1).color, '#FFFF00');
});

test('AND output feeding NOT settles in the same update and reset restores defaults', () => {
    const { map, paths } = binary('and'); map[6][10] = tile('not');
    const circuit = new LaserCircuit(map);
    assert.equal(circuit.isEnabled(10, 6, 'R'), true);
    circuit.update({ R: paths });
    assert.equal(circuit.isEnabled(6, 6, 'R'), true);
    assert.equal(circuit.isEnabled(10, 6, 'R'), false);
    circuit.reset();
    assert.equal(circuit.isEnabled(6, 6, 'R'), false);
    assert.equal(circuit.isEnabled(10, 6, 'R'), true);
});

test('lever requires a landing, toggles once per landing and stays latched after leaving', () => {
    const map = blank(); map[6][2] = tile('lever', 2, 'RG');
    const system = new PulseBlocks(map);
    const player = { x: 144, y: 352, w: 32, h: 32, isGrounded: true };
    const airborne = () => { player.isGrounded = false; system.update(player, 'R', 1 / 60, player); player.isGrounded = true; };
    system.update(player, 'R', 1 / 60, player);
    assert.equal(system.isEnabled(2, 6), false, 'walking in at the same height does not toggle');
    airborne();
    system.update(player, 'R', 1 / 60, { x: player.x, y: player.y - 4 });
    assert.equal(system.isEnabled(2, 6), true);
    assert.equal(system.paths('R')[0].color, '#FFFF00');
    assert.equal(system.paths('G')[0].color, '#FFFF00');
    for (let i = 0; i < 100; i++) system.update(player, i % 2 ? 'G' : 'R', 1 / 60, player);
    assert.equal(system.isEnabled(2, 6), true, 'standing and layer switching do not toggle');
    airborne();
    assert.equal(system.isEnabled(2, 6), true, 'leaving does not switch it off');
    system.update(player, 'R', 1 / 60, { x: player.x, y: player.y - 4 });
    assert.equal(system.isEnabled(2, 6), false, 'second landing switches it off');
    airborne();
    system.update(player, 'R', 1 / 60, { x: player.x, y: player.y - 4 });
    system.reset();
    assert.equal(system.paths('R').length, 0);
    assert.equal(system.isEnabled(2, 6), false);
});

test('two landing levers independently control AND inputs, including switching one back off', () => {
    const { map, sources } = binary('and');
    for (const source of sources) map[source.y][source.x].type = 'lever';
    const controls = new PulseBlocks(map), circuit = new LaserCircuit(map);
    function land(source) {
        const player = { x: source.x * 64 + 16, y: source.y * 64 - 32, w: 32, h: 32, isGrounded: false };
        controls.update(player, 'R', 1 / 60, player);
        player.isGrounded = true;
        controls.update(player, 'R', 1 / 60, { x: player.x, y: player.y - 2 });
        circuit.update({ R: controls.paths('R') });
    }
    land(sources[0]); assert.equal(circuit.isEnabled(6, 6, 'R'), false);
    land(sources[1]); assert.equal(circuit.isEnabled(6, 6, 'R'), true);
    land(sources[0]); assert.equal(circuit.isEnabled(6, 6, 'R'), false);
});

test('new controls preserve direction through maps, drafts and preview logic', () => {
    const raw = { width: 5, height: 1, color: [[...'RRRRR']], object: [[...'VAQNX']], direction: [[...'02462']] };
    const normalized = normalizeDirectionalMap(raw);
    assert.deepEqual(validateDraft({ ...normalized, version: 1 }), normalized);
    const parsed = MapParser.parse({ ...raw, object: 'VAQNX', color: 'RRRRR' });
    assert.deepEqual(parsed.map[0].map(t => [t.type, t.direction]), [['lever', 0], ['and', 2], ['or', 4], ['not', 6], ['xor', 2]]);
    assert.deepEqual(createLaserPreview()(raw, 'R'), new LaserCircuit(opticsMap(raw)).paths.R);
});

test('editor direction controls preserve each new tool and its remembered direction', () => {
    const editor = readFileSync(new URL('../js/editor.js', import.meta.url), 'utf8');
    const buttons = [...'abcdefgh'].map(code => ({ dataset: { laserDirection: code }, setAttribute() {}, addEventListener(_, fn) { this.click = fn; } }));
    const context = vm.createContext({ opticalTile, directionalCell, opticalPicker: { scrollIntoView() {} }, opticalTitle: {}, laserDirections: {}, mirrorAngles: {},
        laserDirectionButtons: buttons, mirrorAngleButtons: [], airflowDirection: () => null, airflowPicker: {}, airflowButtons: [], objectButtons: [], OBJECTS: {},
        objectMap: [['.']], directionMap: [['.']], colorMap: [['.']], draw() {}, mapChanged() {} });
    vm.runInContext(`let selectedObject, selectedAirflowDirection, selectedLaserDirection='c', selectedMirrorDirection='k', selectedPulseDirection='2', selectedNotDirection='2', selectedColor='R';
        const selectedDeviceDirections={V:'2',A:'2',Q:'2',X:'2'};
        ${editor.slice(editor.indexOf('function selectObject('), editor.indexOf("mirrorAngleButtons.forEach(button => button.addEventListener"))}
        ${editor.slice(editor.indexOf('function paintCell('), editor.indexOf('canvas.addEventListener(', editor.indexOf('function paintCell(')))}`, context);
    for (const [index, code] of ['V', 'A', 'Q', 'X'].entries()) {
        vm.runInContext(`selectObject('${code}');`, context);
        buttons[index].click();
        vm.runInContext('paintCell(0, 0);', context);
        assert.equal(context.objectMap[0][0], code);
        assert.equal(context.directionMap[0][0], String(index));
    }
    vm.runInContext("selectObject('V'); paintCell(0, 0);", context);
    assert.equal(context.directionMap[0][0], '0');
});
