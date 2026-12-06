import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { PulseBlocks, PULSE_DURATION } from '../js/pulse-block.js';
import { opticsMap, traceLasers, opticalTile } from '../js/laser.js';
import { MapParser } from '../js/map.js';
import { normalizeDirectionalMap } from '../js/map-direction.js';
import { validateDraft } from '../js/editor-autosave.js';
import { fillRectangle } from '../js/editor-rectangle.js';

function setup(color = 'Y', direction = '2') {
    const raw = { width: 8, height: 4,
        color: Array.from({ length: 4 }, () => Array(8).fill('.')),
        object: Array.from({ length: 4 }, () => Array(8).fill('.')),
        direction: Array.from({ length: 4 }, () => Array(8).fill('.')) };
    raw.color[2][1] = color; raw.object[2][1] = 'P'; raw.direction[2][1] = direction;
    const map = opticsMap(raw);
    const player = { x: 80, y: 96, w: 32, h: 32, isGrounded: true };
    return { raw, map, player, system: new PulseBlocks(map) };
}

test('landing flashes the whole beam instantly, then turns it off without repeating', () => {
    const { system, player } = setup();
    player.isGrounded = false;
    system.update(player, 'R', 1 / 60);
    assert.equal(system.paths('R').length, 0);
    player.isGrounded = true;
    system.update(player, 'R', 1 / 60);
    assert.equal(system.isEnabled(1, 2), true);
    const path = system.paths('R')[0];
    assert.equal(path.segments[0].x1, 2);
    assert.equal(path.segments.at(-1).x2, 8, 'far end lights on the same frame');
    system.update(player, 'G', PULSE_DURATION / 2);
    assert.equal(system.paths('R')[0], path, 'layer change does not retrigger');
    system.update(player, 'R', PULSE_DURATION / 2);
    assert.equal(system.isEnabled(1, 2), false);
    assert.equal(system.paths('R').length, 0);
    assert.equal(system.paths('G').length, 0);
    for (let i = 0; i < 60; i++) system.update(player, 'R', 1 / 60);
    assert.equal(system.paths('R').length, 0, 'standing does not repeat');
    player.isGrounded = false;
    system.update(player, 'R', 1 / 60);
    player.isGrounded = true;
    system.update(player, 'R', 1 / 60);
    assert.equal(system.isEnabled(1, 2), true, 'landing again flashes again');
});

test('pulse keeps block color and all channels regardless of the active layer', () => {
    const { system, player } = setup();
    system.update(player, 'B');
    assert.equal(system.isEnabled(1, 2), false, 'inactive block cannot be stepped on');
    system.update(player, 'G');
    assert.equal(system.paths('R')[0].color, '#FFFF00');
    assert.equal(system.paths('G')[0].color, '#FFFF00');
    assert.equal(system.paths('B').length, 0);
    assert.equal(system.hitsPlayer(player, player, 'R'), false, 'sideways beam clears the player on top');
});

test('pulse flashes use ordinary reflection and layer-specific blockers', () => {
    const { map, player } = setup();
    map[2][4] = { type: 'mirror', direction: 6, R: true };
    map[2][6] = { type: 'block', G: true };
    const system = new PulseBlocks(map);
    assert.equal(traceLasers(map, 'R').length, 0, 'pulse blocks start switched off');
    system.update(player, 'R');
    const red = system.paths('R')[0], green = system.paths('G')[0];
    assert.equal(red.segments.at(-1).x2, 4.5);
    assert.equal(red.segments.at(-1).y2, 0, 'red beam reflects up to the map edge');
    assert.equal(green.segments.at(-1).y2, 2.5, 'green passes inactive mirror');
    assert.equal(green.segments.at(-1).x2, 6);
});

test('the far end is lethal immediately, expires with the flash, and resets on retry', () => {
    const { system, player } = setup('R');
    const target = { x: 420, y: 145, w: 32, h: 32 };
    system.update(player, 'R', 1 / 60);
    assert.equal(system.hitsPlayer(target, target, 'R'), true);
    assert.equal(system.hitsPlayer(target, target, 'G'), false);
    player.isGrounded = false;
    system.update(player, 'R', PULSE_DURATION);
    assert.equal(system.hitsPlayer(target, target, 'R'), false);
    player.isGrounded = true;
    system.update(player, 'R', 1 / 60);
    assert.equal(system.hitsPlayer(target, target, 'R'), true);
    system.reset();
    assert.equal(system.hitsPlayer(target, target, 'R'), false);
    assert.equal(system.isEnabled(1, 2), false);
    system.update(player, 'R', 1 / 60);
    assert.equal(system.isEnabled(1, 2), true, 'retry also clears the landing latch');
});

test('pulse blocks preserve color and direction through parser, draft and rectangle tools', () => {
    const { raw } = setup('C', '7');
    const normalized = normalizeDirectionalMap(raw);
    assert.deepEqual(validateDraft({ ...normalized, version: 1 }), normalized);
    const parsed = MapParser.parse({ ...raw, color: raw.color.map(r => r.join('')).join('\n'), object: raw.object.map(r => r.join('')).join('\n') });
    assert.deepEqual(parsed.map[2][1], { R: false, G: true, B: true, type: 'pulse', direction: 7 });
    fillRectangle(raw, { x: 2, y: 1 }, { x: 4, y: 2 }, 'P', 'M', '5');
    assert.equal(raw.direction[1][3], '5');
    assert.equal(raw.object[1][3], 'P');
});

test('actual editor pulse picker keeps the selected direction for brush and rectangle painting', () => {
    const editor = readFileSync(new URL('../js/editor.js', import.meta.url), 'utf8');
    const buttons = [...'abcdefgh'].map(code => ({ dataset: { laserDirection: code }, setAttribute() {}, addEventListener(_, fn) { this.click = fn; } }));
    const context = vm.createContext({ opticalTile, directionalCell: (object, direction) => ({ object, direction }),
        opticalPicker: { scrollIntoView() {} }, opticalTitle: {}, laserDirections: {}, mirrorAngles: {},
        laserDirectionButtons: buttons, mirrorAngleButtons: [], airflowDirection: () => null, airflowPicker: {}, airflowButtons: [], objectButtons: [], OBJECTS: {},
        objectMap: [['.']], directionMap: [['.']], colorMap: [['.']], draw() {}, mapChanged() {} });
    vm.runInContext(`let selectedObject, selectedAirflowDirection, selectedLaserDirection = 'c', selectedMirrorDirection = 'k', selectedPulseDirection = '2', selectedColor = 'Y';
        ${editor.slice(editor.indexOf('function selectObject('), editor.indexOf("mirrorAngleButtons.forEach(button => button.addEventListener"))}
        ${editor.slice(editor.indexOf('function paintCell('), editor.indexOf('canvas.addEventListener(', editor.indexOf('function paintCell(')))}
        selectObject('P');`, context);
    buttons[6].click();
    vm.runInContext('paintCell(0, 0);', context);
    assert.equal(context.directionMap[0][0], '6');
    assert.equal(context.objectMap[0][0], 'P');
    assert.equal(context.opticalTitle.textContent, 'PULSE DIRECTION');
});
