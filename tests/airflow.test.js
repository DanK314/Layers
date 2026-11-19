import { opticalTile } from '../js/laser.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { Airflow, AIRFLOW_DIRECTIONS, airflowDirection, applyAirflows } from '../js/airflow.js';
import { MapParser } from '../js/map.js';
import { validateDraft } from '../js/editor-autosave.js';
import { createEditorHistory } from '../js/editor-history.js';
import { copyRegion, pasteRegion } from '../js/editor-clipboard.js';

const flow = (direction, x = 0, rgb = { R: true }) => new Airflow(null, x, 0, '#ffffff', rgb, direction);
const player = () => ({ x: 16, y: 16, w: 32, h: 32, vx: 0, vy: 0 });

test('all eight directions push with equal strength and no position correction', () => {
    for (const direction of AIRFLOW_DIRECTIONS) {
        const p = player();
        applyAirflows([flow(direction.code)], p, 'R', 1 / 60);
        assert.ok(Math.abs(Math.hypot(p.vx, p.vy) - 400) < 1e-8);
        assert.ok(Math.abs(p.vx - direction.x * 400) < 1e-8);
        assert.ok(Math.abs(p.vy - direction.y * 400) < 1e-8);
        assert.deepEqual([p.x, p.y], [16, 16]);
    }
});

test('inactive layers and outside tiles apply no force; seams never multiply force', () => {
    const p = player();
    applyAirflows([flow('2', 64), flow('2', 0, { G: true })], p, 'R', 1 / 60);
    assert.equal(p.vx, 0);
    p.x = 48;
    applyAirflows([flow('2'), flow('2', 64)], p, 'R', 1 / 60);
    assert.equal(p.vx, 400);
    p.vx = 0;
    applyAirflows([flow('2'), flow('6', 64)], p, 'R', 1 / 60);
    assert.equal(p.vx, 0);
    p.x = 64;
    applyAirflows([flow('2')], p, 'R', 1 / 60);
    assert.equal(p.vx, 0, 'touching the edge alone does not activate a flow');
});

test('continuous airflow overcomes gravity, caps added speed and preserves faster momentum', () => {
    const p = player();
    for (let i = 0; i < 120; i++) applyAirflows([flow('0')], p, 'R', 1 / 60);
    assert.equal(p.vy, -Airflow.MAX_SPEED);
    p.vy = -2000;
    applyAirflows([flow('0')], p, 'R', 1 / 60);
    assert.equal(p.vy, -2000);
    p.vy = 100;
    applyAirflows([flow('0')], p, 'R', 1 / 60);
    p.vy += 2400 / 60;
    assert.ok(p.vy < 0);
});

test('direction cells survive parser, autosave, clipboard, history and code import', () => {
    const map = { width: 8, height: 1, color: [Array(8).fill('W')], object: [[...'01234567']] };
    assert.deepEqual(validateDraft({ ...map, version: 1 }), map);
    const parsed = MapParser.parse({ ...map, color: 'WWWWWWWW', object: '01234567' });
    assert.deepEqual(parsed.map[0].map(tile => [tile.type, tile.direction]), [...'01234567'].map(code => ['airflow', code]));
    const copied = copyRegion(map, { x: 0, y: 0 }, { x: 7, y: 0 });
    const target = { ...map, object: [Array(8).fill('.')], color: [Array(8).fill('.')] };
    pasteRegion(target, copied, { x: 0, y: 0 });
    assert.deepEqual(target, map);
    const history = createEditorHistory(map);
    history.record({ ...map, object: [Array(8).fill('.')] });
    assert.deepEqual(history.undo().object, map.object);
    const source = readFileSync(new URL('../js/editor.js', import.meta.url), 'utf8');
    const start = source.indexOf('function parseMapCode(');
    const end = source.indexOf('function validateMap(', start);
    const context = vm.createContext({});
    vm.runInContext(source.slice(start, end) + '\nglobalThis.parse = parseMapCode;', context);
    const code = 'width: 8, height: 1, color: `WWWWWWWW`, object: `01234567`';
    assert.deepEqual(JSON.parse(JSON.stringify(context.parse(code))), map);
});

test('editor shows directions only for airflow and remembers the last direction', () => {
    const source = readFileSync(new URL('../js/editor.js', import.meta.url), 'utf8');
    const picker = { hidden: true };
    const buttons = ['#', 'airflow'].map(object => ({ dataset: { object }, classList: { toggle(name, value) { this.selected = value; } } }));
    const directions = AIRFLOW_DIRECTIONS.map(d => ({ dataset: { airflowDirection: d.code }, setAttribute(name, value) { this[name] = value; } }));
    const context = vm.createContext({ opticalTile, opticalPicker: {}, opticalTitle: {}, laserDirections: {}, mirrorAngles: {}, laserDirectionButtons: [], mirrorAngleButtons: [], airflowPicker: picker, objectButtons: buttons, airflowButtons: directions, airflowDirection, OBJECTS: { '#': {} } });
    vm.runInContext('let selectedObject, selectedAirflowDirection = "0";\n' + source.slice(source.indexOf('function selectObject('), source.indexOf('airflowButtons.forEach(button => button.addEventListener')), context);
    vm.runInContext('selectObject("airflow"); selectObject("3");', context);
    assert.equal(picker.hidden, false);
    assert.equal(directions[3]['aria-pressed'], 'true');
    assert.equal(buttons[1].classList.selected, true);
    vm.runInContext('selectObject("#");', context);
    assert.equal(picker.hidden, true);
    vm.runInContext('selectObject("airflow");', context);
    assert.equal(vm.runInContext('selectedObject', context), '3');
});
