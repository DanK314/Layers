import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { stage, MapParser } from '../js/map.js';
import { directionLayer, directionalCell, normalizeDirectionalMap } from '../js/map-direction.js';
import { opticsMap, traceLasers, createLaserPreview } from '../js/laser.js';
import { parseUserMapData } from '../js/user-map.js';
import { createEditorAutosave, validateDraft } from '../js/editor-autosave.js';
import { copyRegion, pasteRegion } from '../js/editor-clipboard.js';
import { fillRectangle } from '../js/editor-rectangle.js';
import { createEditorHistory } from '../js/editor-history.js';
import { createMapVerification } from '../js/map-verification.js';
import worker from '../server/map-worker.js';

const editor = readFileSync(new URL('../js/editor.js', import.meta.url), 'utf8');
const parse = map => MapParser.parse({ ...map, color: map.color.map(row => row.join('')).join('\n'), object: map.object.map(row => row.join('')).join('\n') });
const basic = () => ({ width: 5, height: 1, color: [['W', 'W', 'R', 'B', 'W']], object: [['@', 'F', 'L', 'M', '$']] });

test('every official map parses with direction omitted, and new types have defaults', () => {
    assert.equal(stage.length, 50);
    for (const map of stage) {
        assert.equal(map.direction, undefined);
        assert.doesNotThrow(() => MapParser.parse(map));
    }
    const tiles = parse(basic()).map[0];
    assert.equal(tiles[1].direction, '0');
    assert.equal(tiles[2].direction, 2);
    assert.equal(tiles[3].direction, 2);
    assert.doesNotThrow(() => parseUserMapData({ mapData: basic() }));
    assert.doesNotThrow(() => validateDraft({ ...basic(), version: 1 }));
});

test('separate direction accepts numeric or character arrays and dots use defaults', () => {
    const map = basic(); map.direction = [['.', 7, '5', 6, '.']];
    const tiles = parse(map).map[0];
    assert.deepEqual(tiles.slice(1, 4).map(t => t.direction), ['7', 5, 6]);
    assert.equal(parseUserMapData({ mapData: map }).map[0][3].direction, 6);
    assert.deepEqual(directionLayer('.756.', 5, 1), [['.', '7', '5', '6', '.']]);
    map.direction = [['.', '.', '.', '.', '.']];
    assert.deepEqual(parse(map), parse(basic()));
});

test('all old encoded directions survive migration and still produce identical game data', () => {
    const codes = '01234567abcdefghijklmnop';
    const old = { width: codes.length, height: 1, color: [[...codes].map(() => 'W')], object: [[...codes]] };
    const migrated = normalizeDirectionalMap(old);
    assert.equal(migrated.object[0].join(''), 'F'.repeat(8) + 'L'.repeat(8) + 'M'.repeat(8));
    assert.equal(migrated.direction[0].join(''), '01234567'.repeat(3));
    assert.deepEqual(parse(old), parse(migrated));
    assert.deepEqual(normalizeDirectionalMap(migrated), migrated);
    for (const layer of ['R', 'G', 'B']) assert.deepEqual(traceLasers(opticsMap(old), layer), traceLasers(opticsMap(migrated), layer));
});

test('invalid explicit direction layers are rejected at parser, user map, draft and Worker boundaries', async () => {
    for (const direction of [null, [], [['.']], [['.', '8', '.', '.', '.']], [['.', -1, '.', '.', '.']], [['.', 1.5, '.', '.', '.']], [['.', null, '.', '.', '.']], [['.', {}, '.', '.', '.']]]) {
        const map = { ...basic(), direction };
        assert.throws(() => parse(map));
        assert.throws(() => parseUserMapData({ mapData: map }));
        assert.throws(() => validateDraft({ ...map, version: 1 }));
        const response = await worker.fetch(new Request('https://maps.example/api/maps', { method: 'POST', body: JSON.stringify({ title: 'Invalid direction', mapData: map }) }), { DB: { prepare() { throw new Error('Invalid maps must not reach the database'); } } });
        assert.equal(response.status, 400);
        assert.match(JSON.stringify(await response.json()), /방향/);
    }
});

test('map code export and both direction input formats round trip without executing code', () => {
    const map = normalizeDirectionalMap({ ...basic(), direction: [['.', '7', '1', '6', '.']] });
    const context = vm.createContext({ directionLayer, MAP_WIDTH: map.width, MAP_HEIGHT: map.height, colorMap: map.color, objectMap: map.object, directionMap: map.direction });
    vm.runInContext(editor.slice(editor.indexOf('function createMapCode('), editor.indexOf('function validateMap(')) + '\nglobalThis.api = { createMapCode, parseMapCode };', context);
    const exported = context.api.createMapCode();
    assert.deepEqual(JSON.parse(JSON.stringify(context.api.parseMapCode(exported))), map);
    const arrayCode = exported.replace(/direction:\s*`[\s\S]*?`/, 'direction: [[".", 7, 1, 6, "."]]');
    assert.deepEqual(JSON.parse(JSON.stringify(context.api.parseMapCode(arrayCode))), map);
    assert.throws(() => context.api.parseMapCode(exported.replace(/direction:\s*`[\s\S]*?`/, 'direction: (() => 7)()')));
});

test('painting direction alone changes clipboard, undo history, verification and preview paths', () => {
    const map = normalizeDirectionalMap(basic());
    const history = createEditorHistory(map);
    const verification = createMapVerification();
    verification.complete(verification.begin(map), map);
    const preview = createLaserPreview();
    const oldPaths = preview(map, 'R');
    assert.equal(fillRectangle(map, { x: 2, y: 0 }, { x: 2, y: 0 }, 'L', 'R', 6), true);
    assert.equal(map.direction[0][2], '6');
    assert.equal(verification.isVerified(map), false);
    assert.notEqual(preview(map, 'R'), oldPaths);
    history.record(map);
    assert.equal(history.undo().direction[0][2], '2');
    assert.equal(history.redo().direction[0][2], '6');
    const clip = copyRegion(map, { x: 1, y: 0 }, { x: 3, y: 0 });
    const target = normalizeDirectionalMap(basic());
    pasteRegion(target, clip, { x: 1, y: 0 });
    assert.deepEqual(target, map);
    clip.direction[0][1] = '0';
    assert.equal(target.direction[0][2], '6', 'pasting does not alias clipboard data');
    fillRectangle(target, { x: 1, y: 0 }, { x: 3, y: 0 }, '.', 'W');
    assert.deepEqual(target.direction[0].slice(1, 4), ['.', '.', '.']);
});

test('autosave restores explicit directions and preserves old drafts for migration', () => {
    let stored;
    const map = normalizeDirectionalMap(basic()); map.direction[0][1] = '5';
    const autosave = createEditorAutosave({ getMap: () => map, onStatus() {}, storage: () => ({ getItem: () => stored, setItem: (key, value) => { stored = value; } }), delay: 10000 });
    autosave.changed(); autosave.flush();
    assert.deepEqual(autosave.restore(), map);
    stored = JSON.stringify({ ...basic(), version: 1 });
    assert.equal(autosave.restore().direction, undefined);
    assert.equal(normalizeDirectionalMap(autosave.restore()).direction[0][2], '2');
});

test('actual code and local save/load handlers migrate old maps and retain separate directions', () => {
    const old = { ...basic(), object: [['@', '7', 'b', 'p', '$']] };
    let stored = JSON.stringify(old), load, save, loadCode;
    const context = vm.createContext({ MAP_WIDTH: 1, MAP_HEIGHT: 1, colorMap: [['.']], objectMap: [['.']], directionMap: [['.']],
        directionLayer, normalizeDirectionalMap, mapWidthInput: {}, mapHeightInput: {}, loadCodeError: { hidden: true },
        loadCodeInput: { value: '' }, loadCodeDialog: { closed: false, close() { this.closed = true; } },
        loadButton: { addEventListener(type, handler) { load = handler; } },
        saveButton: { addEventListener(type, handler) { save = handler; } },
        submitLoadCodeButton: { addEventListener(type, handler) { loadCode = handler; } },
        localStorage: { getItem: () => stored, setItem: (key, value) => { stored = value; } },
        finishPointerInteraction() {}, recenterMapView() {}, draw() {}, mapChanged() {}, recordHistory() {}, setTimeout() {},
        alert(message) { throw new Error(message); }, console });
    vm.runInContext(editor.slice(editor.indexOf('function createMapCode('), editor.indexOf('function validateMap(')), context);
    vm.runInContext(editor.slice(editor.indexOf('saveButton.addEventListener('), editor.indexOf('loadButton.addEventListener(')), context);
    vm.runInContext(editor.slice(editor.indexOf('loadButton.addEventListener('), editor.indexOf('loadCodeButton.addEventListener(')), context);
    vm.runInContext(editor.slice(editor.indexOf('submitLoadCodeButton.addEventListener('), editor.indexOf('const GAME_URL')), context);
    load(); save();
    const migrated = normalizeDirectionalMap(old);
    assert.deepEqual(JSON.parse(stored), migrated);
    context.loadCodeInput.value = 'width: 5, height: 1, color: `WWRBW`, object: `@FLM$`, direction: [[".", 6, 4, 0, "."]]';
    loadCode();
    assert.equal(context.loadCodeError.hidden, true, context.loadCodeError.textContent);
    assert.equal(context.loadCodeDialog.closed, true);
    save();
    assert.deepEqual(JSON.parse(stored).direction, [['.', '6', '4', '0', '.']]);
    context.loadCodeInput.value = 'width: 5, height: 1, color: `WWRBW`, object: `@7bp$`';
    loadCode(); save();
    assert.deepEqual(JSON.parse(stored), migrated);
});

test('actual brush writes canonical types and directions; resize preserves, extends and crops directions', () => {
    const context = vm.createContext({ directionalCell });
    const brush = editor.slice(editor.indexOf('function paintCell('), editor.indexOf('canvas.addEventListener(', editor.indexOf('function paintCell(')));
    const resize = editor.slice(editor.indexOf('function createColorMap('), editor.indexOf('function resizeCanvas('));
    vm.runInContext(`let MAP_WIDTH = 2, MAP_HEIGHT = 1;
        let colorMap = [['W','W']], objectMap = [['F','M']], directionMap = [['0','2']];
        let selectedObject = '7', selectedColor = 'W';
        const mapWidthInput = {}, mapHeightInput = {};
        function draw() {} function mapChanged() {} function finishPointerInteraction() {}
        function recenterMapView() {} function recordHistory() {} function getSafeMapSize(value) { return Number(value); }
        ${brush}\n${resize}
        paintCell(0,0);
        resizeMaps(3,2);
        globalThis.expanded = { object: objectMap, direction: directionMap };
        resizeMaps(1,1);
        globalThis.cropped = { object: objectMap, direction: directionMap };`, context);
    assert.deepEqual(JSON.parse(JSON.stringify(context.expanded)), { object: [['F','M','.'],['.','.','.']], direction: [['7','2','.'],['.','.','.']] });
    assert.deepEqual(JSON.parse(JSON.stringify(context.cropped)), { object: [['F']], direction: [['7']] });
});
