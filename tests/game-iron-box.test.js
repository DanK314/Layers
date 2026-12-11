import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.Audio = class { play() { return Promise.resolve(); } pause() {} };
globalThis.localStorage = { getItem: () => null };
globalThis.window = { innerWidth: 960, innerHeight: 720, addEventListener() {}, removeEventListener() {} };
const context = new Proxy({}, { get: (target, name) => target[name] ?? (() => {}) });
const canvas = () => ({ getContext: () => context });
globalThis.document = { documentElement: { dataset: {} }, createElement: canvas };
const { Game } = await import('../js/game.js');
const { MapParser } = await import('../js/map.js');

const step = (game, count = 120) => { for (let i = 0; i < count; i++) game.update(1 / 60); };

test('game player lands on an active iron box and falls through it in another layer', () => {
    const stage = MapParser.parse({ width: 5, height: 4,
        color: '.....\n.R...\n.....\nWWWWW', object: '.@...\n.I...\n.....\n#####' });
    const game = new Game(canvas(), stage);
    try {
        step(game);
        assert.ok(Math.abs(game.getOnlineState().y - (192 - 57.6 - 32)) < 1e-7);
        game.cycleLayer();
        step(game);
        assert.equal(game.getOnlineState().y, 160);
        game.retry();
        step(game);
        assert.ok(Math.abs(game.getOnlineState().y - (192 - 57.6 - 32)) < 1e-7);
    } finally { game.stop(); }
});

test('game movement pushes an iron box instead of treating it as a fixed wall', () => {
    const stage = MapParser.parse({ width: 8, height: 4,
        color: '........\n........\n.R......\nWWWWWWWW', object: '........\n........\n@I......\n########' });
    const game = new Game(canvas(), stage);
    try {
        step(game);
        game.setInput('right', true);
        step(game, 20);
        assert.ok(game.getOnlineState().x > 67.2);
    } finally { game.stop(); }
});

test('holding either direction pushes steadily without losing all speed on every contact', () => {
    for (const direction of ['left', 'right']) {
        const row = direction === 'right' ? '@I..................' : '..................I@';
        const stage = MapParser.parse({ width: 20, height: 4,
            color: `${'.'.repeat(20)}\n${'.'.repeat(20)}\n${'R'.repeat(20)}\n${'W'.repeat(20)}`,
            object: `${'.'.repeat(20)}\n${'.'.repeat(20)}\n${row}\n${'#'.repeat(20)}` });
        const game = new Game(canvas(), stage);
        try {
            step(game);
            const start = game.getOnlineState().x;
            game.setInput(direction, true);
            step(game, 60);
            const distance = Math.abs(game.getOnlineState().x - start);
            assert.ok(distance > 150, `push should cover more than 150px in one second, got ${distance}`);
            assert.ok(distance < 220, 'iron boxes should still feel heavier than walking freely');
        } finally { game.stop(); }
    }
});

test('jumping with a box on the player head reaches about one tile without losing the box', () => {
    const stage = MapParser.parse({ width: 5, height: 4,
        color: '.....\n.R...\n.....\nWWWWW', object: '.....\n.I...\n.@...\n#####' });
    const game = new Game(canvas(), stage);
    try {
        step(game);
        const start = game.getOnlineState().y;
        game.jump();
        let peak = start;
        for (let i = 0; i < 50; i++) {
            game.update(1 / 60);
            const { x, y } = game.getOnlineState();
            assert.ok(Math.abs(x - 80) < 1e-7, 'the carried box must not eject the player sideways');
            peak = Math.min(peak, y);
        }
        assert.ok(start - peak >= 60, `loaded jump should rise about one tile, got ${start - peak}`);
        assert.ok(start - peak <= 85, 'carrying a box reduces jump height');
        step(game);
        assert.equal(game.getOnlineState().y, start);
    } finally { game.stop(); }
});

test('iron boxes survive a laser through their body and still support the player', () => {
    const stage = MapParser.parse({ width: 5, height: 4,
        color: '.....\n..R..\nR....\nWWWWW', object: '..@..\n..I..\nL....\n#####' });
    const game = new Game(canvas(), stage);
    try {
        step(game, 240);
        assert.ok(Math.abs(game.getOnlineState().y - (192 - 57.6 - 32)) < 1e-7,
            'the laser must not destroy the supporting box');
    } finally { game.stop(); }
});

test('active iron boxes shield the player from lasers and inactive boxes let them through', () => {
    const stage = MapParser.parse({ width: 5, height: 4,
        color: '.....\n.....\nWR...\nWWWWW', object: '.....\n.....\nLI@..\n#####' });
    const game = new Game(canvas(), stage);
    try {
        step(game, 180);
        assert.equal(game.getOnlineState().y, 160, 'the player remains safe behind the active box');
        game.cycleLayer(); game.update(1 / 60);
        assert.equal(game.getOnlineState().y, 144, 'the unblocked white laser respawns the player');
    } finally { game.stop(); }
});

test('magnets collide with the player in active layers and never apply force to the player', () => {
    const stage = MapParser.parse({ width: 8, height: 4,
        color: '........\n........\n..R.....\nWWWWWWWW', object: '........\n........\n@.H.....\n########' });
    const game = new Game(canvas(), stage);
    try {
        step(game);
        assert.equal(game.getOnlineState().x, 16, 'repulsion must not move the player');
        game.setInput('right', true); step(game, 60);
        assert.equal(game.getOnlineState().x, 96, 'the magnet is a solid full tile');
        game.cycleLayer(); step(game, 30);
        assert.ok(game.getOnlineState().x > 192, 'inactive magnets are passable');
    } finally { game.stop(); }
});

test('a box moving sideways under the player never drags or ejects them sideways', () => {
    const stage = MapParser.parse({ width: 12, height: 4,
        color: '............\n............\nR.R.........\nWWWWWWWWWWWW',
        object: '............\n..@.........\nH.I.........\n############' });
    stage.objects.player[0].y = (128 + 3.2 - 32 - 16) / 64;
    const game = new Game(canvas(), stage);
    try {
        const x = game.getOnlineState().x;
        for (let i = 0; i < 120; i++) {
            game.update(1 / 60);
            assert.equal(game.getOnlineState().x, x);
        }
    } finally { game.stop(); }
});

test('game zero-g boxes float as platforms and cannot be pushed or lifted', () => {
    for (const object of ['.@...\n.Z...\n.....\n#####', '.....\n.....\n@Z...\n#####', '.....\n.Z...\n.@...\n#####']) {
        const stage = MapParser.parse({ width: 5, height: 4,
            color: '.....\n.R...\n.R...\nWWWWW', object });
        const game = new Game(canvas(), stage);
        try {
            step(game);
            if (object.startsWith('.@')) {
                assert.equal(game.getOnlineState().y, 32, 'box remains floating at y=64');
                game.cycleLayer(); step(game);
                assert.equal(game.getOnlineState().y, 160);
            } else if (object.includes('@Z')) {
                game.setInput('right', true); step(game, 60);
                assert.equal(game.getOnlineState().x, 32, 'player cannot push past full-tile box');
            } else {
                game.jump();
                let peak = Infinity;
                for (let i = 0; i < 30; i++) { game.update(1 / 60); peak = Math.min(peak, game.getOnlineState().y); }
                assert.equal(peak, 128, 'box underside stops the jump without lifting');
            }
        } finally { game.stop(); }
    }
});
