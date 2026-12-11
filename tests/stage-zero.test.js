import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createSecretProgress } from '../js/secret-progress.js';
import { createStageZeroTrigger } from '../js/stage-zero-trigger.js';
import { createStageZero, stageZeroLayout } from '../js/stage-zero.js';

test('secret entrance needs a full backwards jump and three changes within the same jump', () => {
    const spawn = { x: 96, y: 928 };
    const player = { x: 80, y: 928, w: 32, isGrounded: false };
    const trigger = createStageZeroTrigger();
    trigger.jump(player, spawn);
    trigger.cycle(player); trigger.cycle(player); trigger.cycle(player);
    player.y = 850; player.x = 0;
    assert.equal(trigger.update(player), false, 'short jump is insufficient');
    player.y = 795;
    assert.equal(trigger.update(player), true);
    assert.equal(trigger.update(player), false, 'fires only once');
    player.x = 80; player.y = 928;
    trigger.jump(player, spawn); trigger.cycle(player); trigger.cycle(player);
    player.x = -20; player.y = 795;
    assert.equal(trigger.update(player), false, 'two changes do not unlock it');
    player.isGrounded = true; trigger.update(player);
    player.isGrounded = false; trigger.cycle(player);
    assert.equal(trigger.update(player), false, 'landing discards previous input');
    player.x = 80; player.y = 928;
    trigger.jump(player, spawn); trigger.cycle(player); trigger.cycle(player); trigger.cycle(player);
    player.x = 200; player.y = 795;
    assert.equal(trigger.update(player), false, 'forwards jumps do not unlock it');
    trigger.reset(); player.x = -20;
    assert.equal(trigger.update(player), false);
});

test('stage zero preserves the supplied 15 by 32 map, airflow, spikes and endpoints', () => {
    const map = createStageZero();
    assert.equal(map.objects.player.length, 1);
    assert.equal(map.objects.goal.length, 1);
    const spawn = map.objects.player[0], goal = map.objects.goal[0];
    assert.deepEqual(spawn, { x: 14, y: 30 });
    assert.deepEqual(goal, { x: 7, y: 2 });
    for (const layer of ['color', 'object', 'direction']) {
        const rows = stageZeroLayout[layer].trim().split('\n');
        assert.equal(rows.length, 32);
        assert.ok(rows.every(row => row.length === 15));
    }
    assert.equal(map.map[15][6].type, 'airflow');
    assert.equal(map.map[15][6].direction, '0');
    assert.equal(map.map[20][9].type, 'spike');
    for (const point of [spawn, goal]) {
        assert.equal(map.map[point.y + 1][point.x].type, 'block');
        assert.equal(map.map[point.y][point.x].type, undefined);
    }
    assert.ok(map.map.at(-1).every(tile => tile.type === 'block'));
});

test('secret clear saves the green fragment, updates the title and returns to stage 1 without campaign credit', async () => {
    const data = new Map();
    const storage = () => ({ getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) });
    const progress = createSecretProgress(storage);
    let refreshes = 0, normalClears = 0;
    const instances = [];
    class FakeGame {
        constructor(canvas, map, cleared, sky, online, options) { Object.assign(this, { map, cleared, options }); instances.push(this); }
        stop() {} run() {} freezeRace() { this.frozen = true; }
    }
    const label = { hidden: true, textContent: '' };
    const source = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
    const context = vm.createContext({ Game: FakeGame, createStageZero, STAGE_ZERO_FRAGMENT: 'green', canvas: {},
        gameStarted: true, game: new FakeGame(), gameScreen: { classList: { add() {}, remove() {}, toggle() {} } },
        titleSecret: { progress, refresh() { refreshes++; } }, onCampaignStageCleared() { normalClears++; },
        document: { getElementById: () => label }, window: { pageTransitions: { swap: async change => change() }, setTimeout: fn => fn() } });
    vm.runInContext(source.slice(source.indexOf('let stageZeroActive'), source.indexOf('function showTitleScreen(')), context);
    const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
    context.enterStageZero(); await settle();
    assert.equal(label.textContent, 'STAGE 0');
    assert.equal(label.hidden, false);
    const trial = instances.at(-1);
    trial.cleared(false); await settle();
    assert.equal(progress.count, 0);
    trial.options.onFragmentCollected(); await settle();
    assert.equal(progress.has('green'), true);
    assert.equal(createSecretProgress(storage).count, 1);
    assert.equal(refreshes, 1);
    assert.equal(normalClears, 0);
    assert.equal(label.hidden, false, 'collecting the fragment does not leave the map');
    assert.match(label.textContent, /RETURN TO THE ENTRANCE/);
    assert.equal(instances.at(-1), trial);
    trial.cleared(true); await settle();
    assert.equal(label.hidden, true);
    assert.equal(instances.at(-1).map, null);
    assert.equal(instances.at(-1).options.stageIndex, 0);
    context.enterStageZero(); await settle();
    instances.at(-1).options.onFragmentCollected();
    instances.at(-1).cleared(true); await settle();
    assert.equal(progress.count, 1, 'revisiting cannot award duplicate fragments');
});
