import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { OPTICAL_CODES, opticalTile, opticsMap, traceLasers, reflectedDirection, laserHitsPlayer, createLaserPreview } from '../js/laser.js';
import { MapParser } from '../js/map.js';
import { validateDraft } from '../js/editor-autosave.js';
import { copyRegion, pasteRegion } from '../js/editor-clipboard.js';
import { fillRectangle } from '../js/editor-rectangle.js';
import { createEditorHistory } from '../js/editor-history.js';
import worker from '../server/map-worker.js';
import { normalizeDirectionalMap } from '../js/map-direction.js';

const blank = (w = 9, h = 9) => Array.from({ length: h }, () => Array.from({ length: w }, () => ({})));
const source = (direction = 2) => ({ type: 'laser', direction, R: true, G: true, B: true });
const mirror = (direction, channels = 'RGB') => ({ type: 'mirror', direction, R: channels.includes('R'), G: channels.includes('G'), B: channels.includes('B') });
const last = path => path.segments.at(-1);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);

test('all eight emission directions reach the boundary and retain source color', () => {
    for (let direction = 0; direction < 8; direction++) {
        const map = blank(); map[4][4] = source(direction);
        const [path] = traceLasers(map, 'R');
        const end = last(path);
        const angle = direction * Math.PI / 4 - Math.PI / 2;
        const dx = Math.cos(angle), dy = Math.sin(angle);
        near(end.x2, 4.5 + dx * 4.5 / Math.max(Math.abs(dx), Math.abs(dy)));
        near(end.y2, 4.5 + dy * 4.5 / Math.max(Math.abs(dx), Math.abs(dy)));
        assert.equal(path.color, '#FFFFFF');
        assert.equal(path.segments.length, 1, 'straight runs are merged');
    }
});

test('eight mirror angles reflect to eight directions; reflection is reversible', () => {
    for (let angle = 0; angle < 8; angle++) {
        const map = blank(); map[4][0] = source(); map[4][4] = mirror(angle);
        const path = traceLasers(map, 'R')[0];
        const out = reflectedDirection(2, angle);
        const expected = out * Math.PI / 4 - Math.PI / 2;
        near(Math.atan2(last(path).y2 - last(path).y1, last(path).x2 - last(path).x1), Math.atan2(Math.sin(expected), Math.cos(expected)));
        for (let direction = 0; direction < 8; direction++) {
            assert.equal(reflectedDirection((reflectedDirection(direction, angle) + 4) % 8, angle), (direction + 4) % 8);
        }
    }
});

test('color changes turn sources off, pass through mirrors, and change blocker solidity', () => {
    const map = blank(); map[4][0] = source(); map[4][4] = mirror(6, 'R');
    const red = traceLasers(map, 'R')[0], green = traceLasers(map, 'G')[0];
    near(last(red).x2, 4.5); near(last(red).y2, 0);
    near(last(green).x2, 9); near(last(green).y2, 4.5);
    assert.equal(red.color, green.color, 'mirror does not recolor the beam');
    map[4][2] = { type: 'block', G: true };
    near(last(traceLasers(map, 'G')[0]).x2, 2);
    near(last(traceLasers(map, 'R')[0]).y2, 0);
    map[4][0].G = false;
    assert.equal(traceLasers(map, 'G').length, 0);
});

test('diagonal beams stop on block corners from every direction, including beside the emitter', () => {
    for (const direction of [1, 3, 5, 7]) {
        const map = blank(); map[4][4] = source(direction);
        const dx = direction < 4 ? 1 : -1;
        map[4][4 + dx] = { type: 'block', R: true };
        assert.equal(traceLasers(map, 'R')[0].segments.length, 0);
        delete map[4][4 + dx].R;
        assert.ok(traceLasers(map, 'R')[0].segments.length);
    }
    const map = blank(); map[0][0] = source(3);
    map[1][2] = { type: 'block', R: true };
    const end = last(traceLasers(map, 'R')[0]);
    near(end.x2, 2); near(end.y2, 2);
});

test('a reflected beam stops on returning to its emitter', () => {
    const map = blank(); map[2][1] = source();
    map[2][5] = mirror(2); // east -> south
    map[6][5] = mirror(6); // south -> west
    map[6][1] = mirror(2); // west -> north, returning to source
    const path = traceLasers(map, 'R')[0];
    assert.equal(path.segments.length, 4);
    near(last(path).x2, 1.5); near(last(path).y2, 3);
});

test('thin beams hit body edges and fast swept motion, without diagonal bounding-box false hits', () => {
    const beam = { x1: 0, y1: 2, x2: 8, y2: 2 };
    const p = { x: 80, y: 130, w: 32, h: 32 };
    assert.equal(laserHitsPlayer(beam, p), true, 'beam radius reaches the body');
    p.y = 180;
    assert.equal(laserHitsPlayer(beam, p), false);
    assert.equal(laserHitsPlayer(beam, p, { x: 80, y: 50 }), true, 'fast crossing cannot tunnel');
    assert.equal(laserHitsPlayer({ x1: 0, y1: 0, x2: 8, y2: 8 }, { x: 64, y: 320, w: 32, h: 32 }), false);
});

test('optical direction cells survive map code, drafts, rectangles, clipboard and history', () => {
    const map = { width: 16, height: 1, color: [Array(16).fill('W')], object: [[...OPTICAL_CODES]] };
    const parsed = MapParser.parse({ ...map, color: 'W'.repeat(16), object: OPTICAL_CODES });
    assert.deepEqual(parsed.map[0].map(t => [t.type, t.direction]), [...OPTICAL_CODES].map(c => { const t = opticalTile(c); return [t.type, t.direction]; }));
    assert.deepEqual(validateDraft({ ...map, version: 1 }), map);
    const editor = readFileSync(new URL('../js/editor.js', import.meta.url), 'utf8');
    const context = vm.createContext({});
    vm.runInContext(editor.slice(editor.indexOf('function parseMapCode('), editor.indexOf('function validateMap(')) + '\nglobalThis.parse = parseMapCode;', context);
    assert.deepEqual(JSON.parse(JSON.stringify(context.parse(`width: 16, height: 1, color: \`${'W'.repeat(16)}\`, object: \`${OPTICAL_CODES}\``))), map);
    const target = { ...map, color: [Array(16).fill('.')], object: [Array(16).fill('.')] };
    const history = createEditorHistory(target);
    pasteRegion(target, copyRegion(map, { x: 0, y: 0 }, { x: 15, y: 0 }), { x: 0, y: 0 });
    history.record(target);
    assert.deepEqual(target, map);
    history.undo();
    assert.deepEqual(history.redo(), map);
    fillRectangle(target, { x: 0, y: 0 }, { x: 15, y: 0 }, 'p', 'B');
    assert.ok(target.object[0].every(c => c === 'p'));
});

test('preview cache refreshes when painting or loading and keeps layer-specific paths', () => {
    const map = { width: 4, height: 1, color: [['W', '.', 'R', '.']], object: [['c', '.', 'm', '.']] };
    const preview = createLaserPreview();
    const first = preview(map, 'R');
    assert.equal(preview(map, 'R'), first);
    assert.notEqual(preview(map, 'G'), first);
    map.object[0][2] = '#';
    const edited = preview(map, 'R');
    assert.notEqual(edited, first);
    assert.deepEqual(edited, traceLasers(opticsMap(map), 'R'));
});

test('editor switches picker types, remembers each orientation and preserves airflow selection', () => {
    const editor = readFileSync(new URL('../js/editor.js', import.meta.url), 'utf8');
    const laserDirectionButtons = [...'abcdefgh'].map(code => ({ dataset: { laserDirection: code }, setAttribute(name, value) { this[name] = value; } }));
    const mirrorAngleButtons = [...'ijklmnop'].map(code => ({ dataset: { mirrorAngle: code }, setAttribute(name, value) { this[name] = value; } }));
    const opticalPicker = { hidden: true, scrollIntoView() {} }, airflowPicker = { hidden: true };
    const context = vm.createContext({ opticalTile, opticalPicker, airflowPicker, opticalTitle: {}, laserDirections: {}, mirrorAngles: {}, laserDirectionButtons, mirrorAngleButtons,
        airflowDirection: code => code === '0' ? {} : undefined, airflowButtons: [], objectButtons: [], OBJECTS: { '#': {} } });
    vm.runInContext(`let selectedObject, selectedAirflowDirection = '0', selectedLaserDirection = 'c', selectedMirrorDirection = 'k';
        ${editor.slice(editor.indexOf('function selectObject('), editor.indexOf('airflowButtons.forEach(button => button.addEventListener'))}
        selectObject('laser'); selectObject('h'); selectObject('mirror'); selectObject('p'); selectObject('laser');`, context);
    assert.equal(vm.runInContext('selectedObject', context), 'h');
    assert.equal(laserDirectionButtons[7]['aria-pressed'], 'true');
    assert.equal(opticalPicker.hidden, false);
    assert.equal(context.mirrorAngles.hidden, true);
    vm.runInContext("selectObject('mirror');", context);
    assert.equal(vm.runInContext('selectedObject', context), 'p');
    assert.equal(mirrorAngleButtons[7]['aria-pressed'], 'true');
    vm.runInContext("selectObject('airflow');", context);
    assert.equal(opticalPicker.hidden, true);
    assert.equal(airflowPicker.hidden, false);
    vm.runInContext("selectObject('#');", context);
    assert.equal(airflowPicker.hidden, true);
});

test('Worker accepts all optical cells and preserves them through upload and download', async t => {
    const db = new DatabaseSync(':memory:'); t.after(() => db.close());
    db.exec('CREATE TABLE maps (id INTEGER PRIMARY KEY, title TEXT, data TEXT, created_at INTEGER, request_token TEXT); CREATE TABLE upload_limits (ip_hash TEXT PRIMARY KEY, last_upload INTEGER, attempt_token TEXT);');
    const env = { IP_HASH_SECRET: 'test-only-secret', DB: { prepare(sql) { return { bind(...values) {
        const statement = db.prepare(sql);
        return { run: async () => ({ meta: statement.run(...values) }), first: async () => statement.get(...values) ?? null };
    } }; } } };
    const cells = [...`@${OPTICAL_CODES}PNVAQDSETX$`];
    const mapData = { width: cells.length, height: 1, color: [cells.map(() => 'W')], object: [cells] };
    const response = await worker.fetch(new Request('https://maps.example/api/maps', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1' }, body: JSON.stringify({ title: 'Optical test', mapData }) }), env);
    assert.equal(response.status, 201, JSON.stringify(await response.clone().json()));
    const saved = await response.json();
    const downloaded = await (await worker.fetch(new Request(`https://maps.example/api/maps/${saved.mapId}`), env)).json();
    assert.deepEqual(downloaded.mapData, mapData);
    const separated = normalizeDirectionalMap(mapData);
    const newResponse = await worker.fetch(new Request('https://maps.example/api/maps', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.2' }, body: JSON.stringify({ title: 'Separated directions', mapData: separated }) }), env);
    assert.equal(newResponse.status, 201);
    const newSaved = await newResponse.json();
    const newDownloaded = await (await worker.fetch(new Request(`https://maps.example/api/maps/${newSaved.mapId}`), env)).json();
    assert.deepEqual(newDownloaded.mapData, separated);
});
