import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.Audio = class { play() { return Promise.resolve(); } pause() {} };
globalThis.localStorage = { getItem: () => 'false' };
const listeners = new Map();
globalThis.window = {
  innerWidth: 960, innerHeight: 720,
  addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); },
  removeEventListener(type, fn) { listeners.get(type)?.delete(fn); }
};
function canvas() {
  const draws = [];
  const texts = [];
  const state = { globalAlpha: 1 };
  const stack = [];
  const ctx = new Proxy(state, { get(target, key) {
    if (key in target) return target[key];
    if (key === 'save') return () => stack.push({ ...state });
    if (key === 'restore') return () => { const saved = stack.pop(); for (const k of Object.keys(state)) delete state[k]; Object.assign(state, saved); };
    if (key === 'fillText') return text => texts.push(text);
    if (key === 'fillRect') return (...args) => draws.push({ args, alpha: state.globalAlpha, color: state.fillStyle });
    if (key === 'createRadialGradient' || key === 'createLinearGradient') return () => ({ addColorStop() {} });
    return () => {};
  } });
  return { width: 960, height: 720, draws, texts, getContext: () => ctx };
}
globalThis.document = { documentElement: { dataset: {} }, createElement: () => canvas() };
const { Game } = await import('../js/game.js');
const { createStageZero } = await import('../js/stage-zero.js');
const { parseUserMapData } = await import('../js/user-map.js');
const stage = (floor = 'W') => parseUserMapData({ mapData: {
  width: 4, height: 3,
  color: [['.', '.', '.', '.'], ['.', '.', '.', '.'], [floor, floor, floor, floor]],
  object: [['.', '.', '.', '.'], ['@', '.', '.', '$'], ['#', '#', '#', '#']]
} });

function wallStage(color, x, y) {
  const map = parseUserMapData({ mapData: {
    width: 5, height: 10,
    color: Array.from({ length: 10 }, (_, row) => Array.from({ length: 5 }, (_, col) => row === 9 ? 'W' : row === 7 && col === 2 ? color : '.')),
    object: Array.from({ length: 10 }, (_, row) => Array.from({ length: 5 }, (_, col) => row === 9 ? '#' : row === 7 && col === 2 ? '#' : row === 6 && col === 1 ? '@' : '.'))
  } });
  map.objects.player[0] = { x: (x - 16) / 64, y: (y - 16) / 64 };
  return map;
}

test('side contact near a block top does not grant an airborne jump', () => {
  const game = new Game(canvas(), wallStage('R', 96, 421));
  try {
    for (let i = 0; i < 42; i++) game.update(1 / 60);
    game.setInput('right', true);
    game.update(1 / 60);
    const before = game.getOnlineState();
    assert.equal(before.x, 96, 'player is touching the side of the wall');
    game.jump();
    game.update(1 / 60);
    assert.ok(game.getOnlineState().y > before.y, 'side contact must leave the player falling');
  } finally { game.stop(); }
});

test('pressing into either top corner cannot create a landing or repeated wall jumps', () => {
  for (const side of ['left', 'right']) {
    const game = new Game(canvas(), wallStage('R', side === 'left' ? 96 : 192, 416));
    try {
      for (let i = 0; i < 42; i++) game.update(1 / 60);
      game.setInput(side === 'left' ? 'right' : 'left', true);
      let previousY = game.getOnlineState().y;
      for (let i = 0; i < 10; i++) {
        game.update(1 / 60);
        const current = game.getOnlineState();
        assert.ok(current.y > previousY, 'edge-only contact must keep falling instead of snapping to the top');
        previousY = current.y;
        game.jump();
      }
    } finally { game.stop(); }
  }
});

test('jumping against either side of a tiled wall preserves the full ascent and descent arc', () => {
  for (const side of ['left', 'right']) for (const online of [false, true]) {
    const x = side === 'left' ? 96 : 192;
    const data = wallStage('R', x, 544);
    for (let row = 4; row <= 8; row++) data.map[row][2] = { type: 'block', R: true, G: true, B: true };
    const clear = wallStage('R', x, 544);
    clear.map[7][2] = {};
    const game = new Game(canvas(), data, null, false, online);
    const reference = new Game(canvas(), clear, null, false, online);
    try {
      for (let i = 0; i < 60; i++) { game.update(1 / 60); reference.update(1 / 60); }
      const input = side === 'left' ? 'right' : 'left';
      game.setInput(input, true); reference.setInput(input, true);
      game.jump(); reference.jump();
      let highest = Infinity;
      for (let i = 0; i < 34; i++) {
        game.update(1 / 60); reference.update(1 / 60);
        const state = game.getOnlineState();
        assert.equal(state.x, x, 'the wall still blocks horizontal movement');
        assert.ok(Math.abs(state.y - reference.getOnlineState().y) < 1e-8, 'wall seams must not change vertical motion');
        highest = Math.min(highest, state.y);
      }
      assert.ok(highest < 420, 'the jump reaches its normal apex');
      assert.ok(game.getOnlineState().y > highest, 'the player descends freely along the same wall');
    } finally { game.stop(); reference.stop(); }
  }
});

test('walking continuously in either direction crosses floor seams even across layer changes', () => {
  for (const direction of ['left', 'right']) {
    const data = parseUserMapData({ mapData: {
      width: 48, height: 4,
      color: Array.from({ length: 4 }, (_, y) => Array(48).fill(y === 3 ? 'W' : '.')),
      object: Array.from({ length: 4 }, (_, y) => Array.from({ length: 48 }, (_, x) => y === 3 ? '#' : y === 2 && x === 1 ? '@' : '.'))
    } });
    data.objects.player[0] = { x: ((direction === 'right' ? 96 : 48 * 64 - 128) - 16) / 64, y: 2 };
    const game = new Game(canvas(), data);
    try {
      for (let i = 0; i < 60; i++) game.update(1 / 60);
      let previousX = game.getOnlineState().x;
      game.setInput(direction, true);
      for (let i = 0; i < 120; i++) {
        if (i % 40 === 0) game.cycleLayer();
        game.update(1 / 60);
        const state = game.getOnlineState();
        assert.ok(direction === 'right' ? state.x > previousX : state.x < previousX, 'no frame may stop at a floor seam');
        assert.equal(state.y, 160, 'flat floor support stays level');
        previousX = state.x;
      }
    } finally { game.stop(); }
  }
});

test('layer switching always succeeds; at least half-body materialization kills before collision resolution', () => {
  for (const online of [false, true]) for (const depth of [0, 15.9, 16, 16.1, 32]) {
    const game = new Game(canvas(), wallStage('G', 128, 448 - 32 + depth), null, false, online);
    try {
      for (let i = 0; i < 42; i++) game.update(1 / 60);
      const before = game.getOnlineState();
      // Exercise the actual Enter handler used by keyboard controls.
      for (const handler of listeners.get('keydown')) handler({ code: 'Enter', repeat: false, preventDefault() {} });
      assert.equal(game.getOnlineState().layer, 'G', `switch must work at penetration ${depth}`);
      game.update(1 / 60);
      const after = game.getOnlineState();
      if (depth >= 16) {
        assert.equal(after.y, before.y, 'death returns to spawn and pauses movement for the spawn animation');
        assert.equal(after.x, before.x);
      } else {
        if (depth === 0) assert.equal(after.y, 416, 'actual support on the top still permits landing');
        else {
          assert.ok(after.y > before.y, 'shallow materialization must not lift the player onto the top');
          assert.notEqual(after.x, before.x, 'shallow materialization resolves sideways without a death pause');
        }
      }
      game.cycleLayer();
      assert.equal(game.getOnlineState().layer, 'B', 'subsequent transitions also work');
    } finally { game.stop(); }
  }
});

test('materialization counts coverage across adjacent blocks and ignores inactive blocks', () => {
  for (const neighborColor of ['G', 'B']) {
    const data = wallStage('G', 112, 432);
    data.map[7][1] = { type: 'block', R: false, G: neighborColor === 'G', B: neighborColor === 'B' };
    const game = new Game(canvas(), data);
    try {
      for (let i = 0; i < 42; i++) game.update(1 / 60);
      const before = game.getOnlineState();
      game.cycleLayer();
      assert.equal(game.getOnlineState().layer, 'G');
      game.update(1 / 60);
      if (neighborColor === 'G') {
        assert.equal(game.getOnlineState().y, before.y, 'two 25% overlaps combine to lethal 50% coverage');
      } else {
        assert.notEqual(game.getOnlineState().x, before.x, 'a single 25% overlap resolves normally; inactive coverage is ignored');
      }
    } finally { game.stop(); }
  }
});

test('switching layers preserves coyote jumps briefly after a floor disappears', () => {
  for (const floor of ['W', 'R']) for (const delay of [0, 8]) {
    const game = new Game(canvas(), stage(floor));
    try {
      for (let i = 0; i < 60; i++) game.update(1 / 60);
      const before = game.getOnlineState();
      assert.equal(before.y, 96, 'player has landed on the floor');
      game.cycleLayer();
      assert.equal(game.getOnlineState().layer, 'G');
      for (let i = 0; i < delay; i++) game.update(1 / 60);
      const jumpY = game.getOnlineState().y;
      game.jump();
      game.update(1 / 60);
      if (floor === 'W' || delay === 0) assert.ok(game.getOnlineState().y < jumpY, 'grounded or immediate coyote jump works');
      else assert.ok(game.getOnlineState().y > jumpY, 'disappearing support cannot grant jumps after the coyote window');
    } finally { game.stop(); }
  }
});

test('walking off an edge allows a late jump in both solo and online play', () => {
  for (const online of [false, true]) {
    const data = stage();
    for (let x = 1; x < 4; x++) data.map[2][x] = {};
    const game = new Game(canvas(), data, null, false, online);
    try {
      for (let i = 0; i < 60; i++) game.update(1 / 60);
      game.setInput('right', true);
      for (let i = 0; i < 60 && game.getOnlineState().x < 64; i++) game.update(1 / 60);
      assert.ok(game.getOnlineState().x >= 64, 'the player has fully left the platform');
      game.setInput('right', false);
      game.update(1 / 60);
      const before = game.getOnlineState().y;
      assert.ok(before > 96, 'the player is already falling');
      game.jump();
      game.update(1 / 60);
      assert.ok(game.getOnlineState().y < before, 'coyote jump reverses the fall');
    } finally { game.stop(); }
  }
});

test('opponent renders at 50%, does not change own layer or collide', () => {
  const c = canvas();
  const game = new Game(c, stage(), null, false, true);
  const before = game.getOnlineState();
  game.setOpponent({ x: before.x, y: before.y, layer: 'B' });
  assert.deepEqual(game.getOnlineState(), before);
  game.draw(1 / 60);
  assert.ok(c.draws.some(d => d.alpha === 0.5 && d.color === '#FFFFFF'));
  assert.equal(game.getOnlineState().layer, 'R');
  game.cycleLayer();
  assert.equal(game.getOnlineState().layer, 'G');
  game.setOpponent({ x: NaN, y: 0, layer: 'R' });
  game.draw(1 / 60);
  assert.ok(c.draws.every(d => d.args.every(Number.isFinite)));
  game.stop();
});
test('goal freezes online race and emits exactly one finish', () => {
  let finishes = 0;
  const game = new Game(canvas(), stage(), ended => { if (ended) finishes++; }, false, true);
  game.setInput('right', true);
  for (let i = 0; i < 600 && !finishes; i++) game.update(1 / 60);
  assert.equal(finishes, 1);
  const final = game.getOnlineState();
  for (let i = 0; i < 180; i++) game.update(1 / 60);
  game.cycleLayer();
  assert.equal(finishes, 1);
  assert.deepEqual(game.getOnlineState(), final);
  game.stop();
  assert.ok([...listeners.values()].every(set => set.size === 0));
});

test('map countdown blocks keyboard, touch and physics until released', () => {
  const game = new Game(canvas(), stage(), null, false, true);
  game.setCountdownPaused(true);
  const before = game.getOnlineState();
  game.setInput('right', true);
  game.jump(); game.cycleLayer();
  for (const fn of listeners.get('keydown')) fn({ code: 'KeyD', preventDefault() {} });
  for (let i = 0; i < 180; i++) game.update(1 / 60);
  assert.deepEqual(game.getOnlineState(), before);
  game.setCountdownPaused(false);
  game.setInput('right', true);
  game.update(1 / 60);
  assert.ok(game.getOnlineState().x > before.x);
  game.stop();
});

test('campaign starts at selected stage and reports a clear before transitioning', async () => {
  const { stageArray } = await import('../js/map.js');
  const original = stageArray[1];
  stageArray[1] = stage();
  const cleared = [];
  let game;
  try {
    game = new Game(canvas(), null, null, false, false, { stageIndex: 1, onStageCleared: index => cleared.push(index) });
    assert.equal(game.getOnlineState().x, 16);
    game.setInput('right', true);
    for (let i = 0; i < 600 && !cleared.length; i++) game.update(1 / 60);
    assert.deepEqual(cleared, [1]);
    game.retry();
    game.setInput('right', true);
    for (let i = 0; i < 110; i++) game.update(1 / 60);
    assert.deepEqual(cleared, [1]);
  } finally { game?.stop(); stageArray[1] = original; }
});
test('custom and online maps do not report campaign clears', () => {
  for (const online of [false, true]) {
    const cleared = [];
    const game = new Game(canvas(), stage(), null, false, online, { onStageCleared: index => cleared.push(index) });
    game.setInput('right', true);
    for (let i = 0; i < 200; i++) game.update(1 / 60);
    assert.deepEqual(cleared, []);
    game.stop();
  }
});

test('stage clock excludes countdown and resets on retry; only completed user maps get a best', async () => {
  const { bestTimes } = await import('../js/best-times.js');
  const c = canvas();
  const game = new Game(c, stage(), null, false, false, { recordKey: 'user:90001' });
  const time = () => { c.texts.length = 0; game.draw(0); return Number(c.texts.find(t => t.startsWith('TIME ')).split(' ')[1]); };
  assert.equal(bestTimes.get('user:90001'), null);
  game.setCountdownPaused(true);
  for (let i = 0; i < 60; i++) game.update(1 / 60);
  assert.equal(time(), 0);
  game.setCountdownPaused(false);
  for (let i = 0; i < 90; i++) game.update(1 / 60);
  assert.ok(time() > 0);
  assert.equal(bestTimes.get('user:90001'), null);
  game.retry(); assert.equal(time(), 0);
  game.setInput('right', true);
  for (let i = 0; i < 200 && bestTimes.get('user:90001') === null; i++) game.update(1 / 60);
  const best = bestTimes.get('user:90001');
  assert.ok(best > 0);
  const finished = time();
  for (let i = 0; i < 180; i++) game.update(1 / 60);
  assert.equal(time(), finished);
  game.stop();
});
test('next campaign stage starts at zero instead of carrying the previous timer', async () => {
  const { stageArray } = await import('../js/map.js');
  const originals = [stageArray[0], stageArray[1]];
  stageArray[0] = stage(); stageArray[1] = stage();
  const c = canvas(); let cleared = false;
  const game = new Game(c, null, null, false, false, { onStageCleared() { cleared = true; } });
  try {
    game.setInput('right', true);
    for (let i = 0; i < 600 && !cleared; i++) game.update(1 / 60);
    assert.equal(cleared, true);
    for (let i = 0; i < 65; i++) game.update(1 / 60);
    c.texts.length = 0; game.draw(0);
    assert.ok(c.texts.includes('TIME 0.00 s'));
  } finally { game.stop(); [stageArray[0], stageArray[1]] = originals; }
});

test('custom keyboard bindings control actual movement and layer changes in Game', async () => {
  const { keyBindings } = await import('../js/keybindings.js');
  let game;
  try {
    keyBindings.set('left', 'ArrowLeft'); keyBindings.set('layer', 'Space');
    game = new Game(canvas(), stage());
    for (let i = 0; i < 50; i++) game.update(1 / 60);
    const initial = game.getOnlineState();
    for (const fn of listeners.get('keydown')) fn({ code: 'KeyA', preventDefault() {} });
    game.update(1 / 60);
    assert.equal(game.getOnlineState().x, initial.x);
    for (const fn of listeners.get('keydown')) fn({ code: 'ArrowLeft', preventDefault() {} });
    game.update(1 / 60);
    assert.ok(game.getOnlineState().x < initial.x);
    for (const fn of listeners.get('keyup')) fn({ code: 'ArrowLeft', ctrlKey: true });
    for (const fn of listeners.get('keydown')) fn({ code: 'Space', preventDefault() {} });
    assert.equal(game.getOnlineState().layer, 'G');
    for (const fn of listeners.get('keydown')) fn({ code: 'Enter', preventDefault() {} });
    assert.equal(game.getOnlineState().layer, 'G');
  } finally { game?.stop(); keyBindings.reset(); }
});


test('render interpolation smooths intermediate positions without changing physics; lighting uses quarter pixels', () => {
  const originalCreate = document.createElement;
  let light;
  const centers = [];
  document.createElement = () => {
    if (light) return canvas();
    light = canvas();
    const ctx = light.getContext();
    ctx.createRadialGradient = (...args) => {
      centers.push(args.slice(0, 2));
      return { addColorStop() {} };
    };
    return light;
  };
  let game;
  try {
    game = new Game(canvas(), stage());
    assert.equal(light.width, 480);
    assert.equal(light.height, 360);
    for (let i = 0; i < 50; i++) game.update(1 / 60);
    game.setInput('right', true);
    game.update(1 / 60);
    const state = game.getOnlineState();
    for (const alpha of [0, 0.5, 1]) game.draw(0, alpha);
    assert.deepEqual(game.getOnlineState(), state);
    assert.ok(centers[2][0] > centers[0][0]);
    assert.ok(Math.abs(centers[1][0] - (centers[0][0] + centers[2][0]) / 2) < 1e-9);
    game.retry();
    centers.length = 0;
    game.draw(0, 0);
    game.draw(0, 1);
    assert.deepEqual(centers[0], centers[1]);
  } finally {
    game?.stop();
    document.createElement = originalCreate;
  }
});


test('static vegetation is built once and reused while blocks move on screen', async () => {
  const { Block } = await import('../js/block.js');
  const originalCreate = document.createElement;
  let curves = 0;
  let sprites = 0;
  document.createElement = () => {
    const c = canvas();
    c.getContext().bezierCurveTo = () => curves++;
    return c;
  };
  try {
    const c = canvas();
    c.getContext().drawImage = () => sprites++;
    const block = new Block(c.getContext(), 0, 0, '#FF0000', { R: true });
    block.draw(0, 0, 1);
    const initial = curves;
    assert.ok(initial > 0);
    block.draw(100, 200, 1);
    block.draw(200, 300, 0.75);
    assert.equal(curves, initial);
    assert.equal(sprites, 3);
    assert.equal(block.ctx, c.getContext());
  } finally { document.createElement = originalCreate; }
});


test('blackholes reuse glow assets with no per-frame gradients or blurs and preserve pull strength', async () => {
  const { MiniBlackhole } = await import('../js/mini-blackhole.js');
  const originalCreate = document.createElement;
  let created = 0;
  document.createElement = () => { created++; return canvas(); };
  const c = canvas();
  const ctx = c.getContext();
  const frames = [];
  ctx.createRadialGradient = () => { assert.fail('gradient must be built offscreen'); };
  ctx.drawImage = (...args) => frames.push(args);
  try {
    const hole = new MiniBlackhole(ctx, 0, 0, '#00FFFF', { G: true, B: true });
    hole.draw(0, 0, 1, 0);
    const initialCreated = created;
    assert.ok(initialCreated > 0);
    const firstOrbit = frames[1].slice(1);
    frames.length = 0;
    hole.draw(0, 0, 1, 1);
    new MiniBlackhole(ctx, 100, 100, '#00FFFF', { G: true }).draw(100, 100, 1, 1);
    assert.equal(created, initialCreated);
    assert.notDeepEqual(frames[1].slice(1), firstOrbit);
    assert.equal(Object.hasOwn(ctx, 'shadowBlur'), false);
    const player = { x: 116, y: 16, w: 32, h: 32, vx: 0, vy: 0 };
    hole.pull(player, 1 / 60);
    assert.ok(Math.abs(player.vx + 12000 * (1 - 100 / 224) / 60) < 1e-9);
    assert.equal(player.vy, 0);
  } finally { document.createElement = originalCreate; }
});


test('airflow tiles push through their area without solid collision and respect layer changes', () => {
  function makeStage(color) {
    const map = parseUserMapData({ mapData: {
      width: 6, height: 4,
      color: Array.from({ length: 4 }, () => Array(6).fill(color)),
      object: Array.from({ length: 4 }, (_, y) => Array.from({ length: 6 }, (_, x) => x === 0 && y === 0 ? '@' : '2'))
    } });
    return map;
  }
  // Put the spawn marker over an airflow in the parsed stage to test overlap immediately.
  for (const color of ['W', 'G']) {
    const data = makeStage(color);
    data.objects.player = [{ x: 1, y: 1 }];
    const game = new Game(canvas(), data);
    try {
      for (let i = 0; i < 42; i++) game.update(1 / 60);
      const before = game.getOnlineState();
      game.update(1 / 60);
      const after = game.getOnlineState();
      if (color === 'W') {
        assert.ok(after.x > before.x, 'active airflow pushes horizontally');
        for (let i = 0; i < 10; i++) game.update(1 / 60);
        assert.ok(game.getOnlineState().x > 128, 'player crosses the tile boundary freely');
      } else {
        assert.equal(after.x, before.x, 'green airflow is inactive in red');
        game.cycleLayer();
        game.update(1 / 60);
        assert.ok(game.getOnlineState().x > after.x, 'green layer activates green airflow');
      }
      game.draw();
    } finally { game.stop(); }
  }
});


test('active laser contact respawns the player; changing layer activates a previously safe laser', () => {
  const data = parseUserMapData({ mapData: {
    width: 8, height: 6,
    color: Array.from({ length: 6 }, (_, y) => Array.from({ length: 8 }, (_, x) => y === 2 && x === 0 ? 'G' : y === 5 ? 'W' : '.')),
    object: Array.from({ length: 6 }, (_, y) => Array.from({ length: 8 }, (_, x) => y === 2 && x === 0 ? 'c' : y === 2 && x === 3 ? '@' : y === 5 ? '#' : '.'))
  } });
  const c = canvas();
  const game = new Game(c, data);
  const time = () => { c.texts.length = 0; game.draw(0); return Number(c.texts.find(t => t.startsWith('TIME ')).split(' ')[1]); };
  try {
    for (let i = 0; i < 42; i++) game.update(1 / 60);
    const spawn = game.getOnlineState();
    game.update(1 / 60);
    assert.ok(game.getOnlineState().y > spawn.y, 'inactive green beam is safe in red');
    assert.ok(time() > 0, 'time has started before contact');
    game.cycleLayer();
    game.update(1 / 60);
    assert.equal(game.getOnlineState().y, spawn.y, 'newly active green beam kills immediately');
    assert.equal(time(), 0, 'death resets the attempt timer');
    game.draw();
    game.retry();
    assert.equal(game.getOnlineState().layer, 'R');
  } finally { game.stop(); }
});

test('falling out of the map resets the attempt timer on respawn', () => {
  const data = stage();
  data.map[2] = Array.from({ length: 4 }, () => ({}));
  const c = canvas();
  const game = new Game(c, data);
  const time = () => { c.texts.length = 0; game.draw(0); return Number(c.texts.find(t => t.startsWith('TIME ')).split(' ')[1]); };
  try {
    let previousY = game.getOnlineState().y;
    let respawned = false;
    for (let i = 0; i < 600; i++) {
      const before = time();
      game.update(1 / 60);
      const y = game.getOnlineState().y;
      if (y < previousY) {
        assert.ok(before > 0);
        assert.equal(time(), 0);
        respawned = true;
        break;
      }
      previousY = y;
    }
    assert.equal(respawned, true, 'the player fell past the map boundary and returned to spawn');
    game.update(1 / 60);
    assert.ok(time() > 0, 'a new attempt starts counting from zero');
  } finally { game.stop(); }
});

test('a colored mirror redirects a white laser into the player only in its active layer', () => {
  for (const mirrorColor of ['R', 'G']) {
    const data = parseUserMapData({ mapData: {
      width: 6, height: 5,
      color: Array.from({ length: 5 }, (_, y) => Array.from({ length: 6 }, (_, x) => y === 2 && x === 0 ? 'W' : y === 2 && x === 2 ? mirrorColor : '.')),
      object: Array.from({ length: 5 }, (_, y) => Array.from({ length: 6 }, (_, x) => y === 2 && x === 0 ? 'c' : y === 2 && x === 2 ? 'o' : y === 0 && x === 2 ? '@' : '.'))
    } });
    const game = new Game(canvas(), data);
    try {
      for (let i = 0; i < 42; i++) game.update(1 / 60);
      const before = game.getOnlineState();
      game.update(1 / 60);
      if (mirrorColor === 'R') assert.equal(game.getOnlineState().y, before.y, 'reflected beam returns player to spawn');
      else assert.ok(game.getOnlineState().y > before.y, 'inactive mirror passes the horizontal beam');
      game.draw();
    } finally { game.stop(); }
  }
});

test('pulse blocks support the player and instant upward flashes can hit the shooter', () => {
  for (const direction of [2, 0]) {
    const data = stage();
    data.map[2][0] = { type: 'pulse', R: true, G: true, B: false, direction };
    const c = canvas();
    const game = new Game(c, data);
    const heights = [];
    try {
      for (let i = 0; i < 100; i++) {
        game.update(1 / 60);
        if (i > 60) heights.push(game.getOnlineState().y);
      }
      game.draw(0);
      if (direction === 2) {
        assert.ok(heights.every(y => y === 96), 'sideways pulse leaves the player standing on the solid block');
        game.jump();
        game.update(1 / 60);
        assert.ok(game.getOnlineState().y < 96, 'pulse block grants a normal grounded jump');
      } else {
        assert.ok(heights.some(y => y === 80), 'upward pulse returns the player to the spawn position');
      }
    } finally { game.stop(); }
  }
});

test('NOT output is lethal by default and rear input suppresses it in the actual game', () => {
  for (const input of [false, true]) {
    const data = parseUserMapData({ mapData: {
      width: 6, height: 6,
      color: Array.from({ length: 6 }, (_, y) => Array.from({ length: 6 }, (_, x) => x === 2 && (y === 2 || input && y === 4) ? 'R' : '.')),
      object: Array.from({ length: 6 }, (_, y) => Array.from({ length: 6 }, (_, x) => x === 2 && y === 0 ? '@' : x === 2 && y === 2 ? 'N' : input && x === 2 && y === 4 ? 'L' : '.')),
      direction: Array.from({ length: 6 }, (_, y) => Array.from({ length: 6 }, (_, x) => x === 2 && (y === 2 || y === 4) ? '0' : '.'))
    } });
    const game = new Game(canvas(), data);
    try {
      for (let i = 0; i < 100; i++) game.update(1 / 60);
      if (input) assert.equal(game.getOnlineState().y, 96, 'player lands safely on the gate when its output is off');
      else assert.equal(game.getOnlineState().y, 16, 'default upward output respawns the player');
      game.draw(0);
      game.retry();
      for (let i = 0; i < 100; i++) game.update(1 / 60);
      assert.equal(game.getOnlineState().y, input ? 96 : 16, 'retry restores the circuit consistently');
    } finally { game.stop(); }
  }
});

test('walking onto a lever leaves it off, but jumping and landing activates its laser', () => {
  const data = parseUserMapData({ mapData: {
    width: 5, height: 4,
    color: Array.from({ length: 4 }, (_, y) => Array.from({ length: 5 }, (_, x) => y === 3 || y === 2 && x === 3 ? 'R' : '.')),
    object: Array.from({ length: 4 }, (_, y) => Array.from({ length: 5 }, (_, x) => y === 3 ? x === 2 ? 'V' : '#' : y === 2 && x === 1 ? '@' : y === 2 && x === 3 ? '#' : '.')),
    direction: Array.from({ length: 4 }, (_, y) => Array.from({ length: 5 }, (_, x) => y === 3 && x === 2 ? '0' : '.'))
  } });
  const game = new Game(canvas(), data);
  try {
    for (let i = 0; i < 60; i++) game.update(1 / 60);
    game.setInput('right', true);
    for (let i = 0; i < 20; i++) game.update(1 / 60);
    game.setInput('right', false);
    for (let i = 0; i < 30; i++) game.update(1 / 60);
    assert.deepEqual(game.getOnlineState(), { x: 160, y: 160, layer: 'R' }, 'walking onto the lever does not trigger its upward laser');
    game.jump();
    game.update(1 / 60);
    assert.ok(game.getOnlineState().y < 160);
    for (let i = 0; i < 120; i++) game.update(1 / 60);
    assert.equal(game.getOnlineState().x, 80, 'landing activates the upward laser and returns the player to spawn');
    game.draw(0);
  } finally { game.stop(); }
});

test('delay uses gameplay time, pauses during countdown and makes its beam lethal after 0.1s', () => {
  const data = parseUserMapData({ mapData: {
    width: 6, height: 6,
    color: Array.from({ length: 6 }, (_, y) => Array.from({ length: 6 }, (_, x) => x === 2 && (y === 2 || y === 4) ? 'R' : '.')),
    object: Array.from({ length: 6 }, (_, y) => Array.from({ length: 6 }, (_, x) => x === 2 && y === 0 ? '@' : x === 2 && y === 2 ? 'D' : x === 2 && y === 4 ? 'L' : '.')),
    direction: Array.from({ length: 6 }, (_, y) => Array.from({ length: 6 }, (_, x) => x === 2 && (y === 2 || y === 4) ? '0' : '.'))
  } });
  const c = canvas();
  const game = new Game(c, data, null, false, true);
  try {
    game.setCountdownPaused(true);
    for (let i = 0; i < 60; i++) game.update(1 / 60);
    game.setCountdownPaused(false);
    for (let i = 0; i < 5; i++) game.update(1 / 60);
    assert.ok(game.getOnlineState().y > 16, 'the player can fall through the still-unlit output');
    game.draw(0);
    assert.equal(c.texts.includes('0.1s'), false, 'delay housing uses a gauge without a duration label');
    game.update(1 / 60);
    assert.equal(game.getOnlineState().y, 16, 'six physics frames complete the 0.1s delay and the beam respawns the player');
  } finally { game.stop(); }
});

test('a white delay beam remains visible for 0.1s after changing away from a red input', () => {
  const data = parseUserMapData({ mapData: {
    width: 6, height: 6,
    color: Array.from({ length: 6 }, (_, y) => Array.from({ length: 6 }, (_, x) => y === 2 && x === 0 ? 'R' : y === 2 && x === 2 ? 'W' : '.')),
    object: Array.from({ length: 6 }, (_, y) => Array.from({ length: 6 }, (_, x) => y === 0 && x === 0 ? '@' : y === 2 && x === 0 ? 'L' : y === 2 && x === 2 ? 'D' : '.')),
    direction: Array.from({ length: 6 }, (_, y) => Array.from({ length: 6 }, (_, x) => y === 2 && (x === 0 || x === 2) ? '2' : '.'))
  } });
  const c = canvas(), ctx = c.getContext('2d');
  const game = new Game(c, data, null, false, true);
  const beamVisible = () => {
    let cores = 0;
    ctx.stroke = () => {
      if (Math.abs(ctx.globalAlpha - 0.85) < 1e-8 && Math.abs(ctx.lineWidth - 120 * 0.018) < 1e-8) cores++;
    };
    game.draw(0);
    return cores > 0;
  };
  try {
    game.setCountdownPaused(true); game.setCountdownPaused(false);
    for (let i = 0; i < 12; i++) game.update(1 / 60);
    game.cycleLayer();
    assert.equal(game.getOnlineState().layer, 'G');
    assert.equal(beamVisible(), true, 'the new layer still shows the stored white output');
    for (let i = 0; i < 5; i++) game.update(1 / 60);
    assert.equal(beamVisible(), true);
    game.update(1 / 60);
    assert.equal(beamVisible(), false, 'only the delayed falling edge switches off the output');
  } finally { game.stop(); }
});

test('neon supports jumping while active and stops supporting the player in another layer', () => {
  const data = stage('R');
  for (const tile of data.map[2]) tile.type = 'neon';
  const game = new Game(canvas(), data);
  try {
    for (let i = 0; i < 70; i++) game.update(1 / 60);
    assert.equal(game.getOnlineState().y, 96);
    game.jump(); game.update(1 / 60);
    assert.ok(game.getOnlineState().y < 96);
    for (let i = 0; i < 80; i++) game.update(1 / 60);
    assert.equal(game.getOnlineState().y, 96);
    game.cycleLayer();
    for (let i = 0; i < 5; i++) game.update(1 / 60);
    assert.ok(game.getOnlineState().y > 96);
    game.draw(0);
  } finally { game.stop(); }
});

test('neon glows only in its active layer while the laser still passes through it in other layers', () => {
  const data = parseUserMapData({ mapData: {
    width: 6, height: 6,
    color: Array.from({ length: 6 }, (_, y) => Array.from({ length: 6 }, (_, x) => y === 2 && x === 0 ? 'W' : y === 2 && x === 2 ? 'R' : '.')),
    object: Array.from({ length: 6 }, (_, y) => Array.from({ length: 6 }, (_, x) => y === 0 && x === 0 ? '@' : y === 2 && x === 0 ? 'L' : y === 2 && x === 2 ? 'E' : '.')),
    direction: Array.from({ length: 6 }, (_, y) => Array.from({ length: 6 }, (_, x) => y === 2 && x === 0 ? '2' : '.'))
  } });
  const c = canvas(), ctx = c.getContext('2d');
  const game = new Game(c, data);
  const draw = () => {
    let glows = 0, beams = 0;
    ctx.strokeRect = () => { if (ctx.shadowBlur > 0) glows++; };
    ctx.stroke = () => { if (Math.abs(ctx.globalAlpha - 0.85) < 1e-8 && Math.abs(ctx.lineWidth - 120 * 0.018) < 1e-8) beams++; };
    game.draw(0);
    return { glows, beams };
  };
  try {
    for (let i = 0; i < 70; i++) game.update(1 / 60);
    const red = draw();
    assert.ok(red.glows > 0); assert.ok(red.beams > 0);
    game.cycleLayer();
    const green = draw();
    assert.equal(green.glows, 0, 'inactive neon has no glow');
    assert.ok(green.beams > 0, 'white laser remains visible through inactive neon');
  } finally { game.stop(); }
});

function lightBlockStage(source = true, delay = false) {
  return parseUserMapData({ mapData: {
    width: 6, height: 6,
    color: Array.from({ length: 6 }, (_, y) => Array.from({ length: 6 }, (_, x) => y === 3 && x === 0 && source ? 'R' : y === 3 && (x === 4 || delay && x === 2) ? 'W' : '.')),
    object: Array.from({ length: 6 }, (_, y) => Array.from({ length: 6 }, (_, x) => y === 0 && x === 4 ? '@' : y === 3 && x === 0 && source ? 'L' : y === 3 && x === 4 ? 'T' : y === 3 && x === 2 && delay ? 'D' : '.'))
  } });
}

test('laser-powered blocks support landing and jumping; unlit or inactive blocks are passable', () => {
  for (const source of [true, false]) {
    const game = new Game(canvas(), lightBlockStage(source));
    try {
      for (let i = 0; i < 90; i++) game.update(1 / 60);
      if (source) {
        assert.equal(game.getOnlineState().y, 160);
        game.jump(); game.update(1 / 60);
        assert.ok(game.getOnlineState().y < 160);
        for (let i = 0; i < 60; i++) game.update(1 / 60);
        assert.equal(game.getOnlineState().y, 160);
        game.cycleLayer();
        for (let i = 0; i < 5; i++) game.update(1 / 60);
        assert.ok(game.getOnlineState().y > 160, 'a white platform vanishes when its red beam is absent in green');
      } else assert.ok(game.getOnlineState().y > 160, 'no beam means no collision');
      game.draw(0);
    } finally { game.stop(); }
  }
});

test('Delay output materializes a platform and its delayed falling edge removes floor support', () => {
  const game = new Game(canvas(), lightBlockStage(true, true));
  try {
    for (let i = 0; i < 90; i++) game.update(1 / 60);
    assert.equal(game.getOnlineState().y, 160, 'the delayed beam creates a solid landing');
    game.cycleLayer();
    for (let i = 0; i < 5; i++) game.update(1 / 60);
    assert.equal(game.getOnlineState().y, 160, 'platform persists while the delayed output is still on');
    for (let i = 0; i < 2; i++) game.update(1 / 60);
    assert.ok(game.getOnlineState().y > 160, 'player falls after the delayed output switches off');
    game.retry();
    for (let i = 0; i < 90; i++) game.update(1 / 60);
    assert.equal(game.getOnlineState().y, 160, 'retry rebuilds the powered collision world');
  } finally { game.stop(); }
});

test('circuit housings are under the lighting mask while laser beams remain emissive', () => {
  const data = parseUserMapData({ mapData: {
    width: 6, height: 4,
    color: [['.','.','.','.','.','.'], ['W','R','W','W','W','W'], ['.','.','.','.','.','.'], ['.','.','.','.','.','.']],
    object: [['@','.','.','.','.','.'], ['L','E','N','A','Q','D'], ['.','.','.','.','.','.'], ['.','.','.','.','.','.']]
  } });
  const originalCreate = document.createElement;
  let lightCanvas;
  document.createElement = () => {
    const result = canvas();
    if (!lightCanvas) lightCanvas = result;
    return result;
  };
  let game;
  try {
    const c = canvas(), ctx = c.getContext('2d'), events = [];
    game = new Game(c, data);
    ctx.strokeRect = () => events.push('housing');
    ctx.drawImage = source => { if (source === lightCanvas) events.push('lighting'); };
    ctx.stroke = () => { if (Math.abs(ctx.globalAlpha - 0.85) < 1e-8) events.push('beam'); };
    game.draw(0);
    const mask = events.indexOf('lighting');
    assert.ok(mask > 0);
    assert.ok(events.lastIndexOf('housing') < mask, 'every circuit and neon housing is drawn before the mask');
    assert.ok(events.indexOf('beam') > mask, 'beam visibility is independent of the mask');
  } finally { game?.stop(); document.createElement = originalCreate; }
});

test('a lit active neon illuminates its surroundings beyond the player flashlight; unlit and inactive neon do not', () => {
  const originalCreate = document.createElement;
  const originalWidth = window.innerWidth;
  window.innerWidth = 1920;
  try {
    for (const [object, color, source, expected] of [['E','R','L',2], ['E','G','L',1], ['E','R','P',1], ['T','R','L',1]]) {
      const lights = [];
      let lightCanvas;
      document.createElement = () => {
        const result = canvas();
        if (!lightCanvas) {
          lightCanvas = result;
          result.getContext('2d').createRadialGradient = (...args) => {
            lights.push(args); return { addColorStop() {} };
          };
        }
        return result;
      };
      const data = parseUserMapData({ mapData: {
        width: 24, height: 10,
        color: Array.from({ length: 10 }, (_, y) => Array.from({ length: 24 }, (_, x) => y === 2 && x === 0 ? 'W' : y === 2 && x === 10 ? color : '.')),
        object: Array.from({ length: 10 }, (_, y) => Array.from({ length: 24 }, (_, x) => y === 0 && x === 0 ? '@' : y === 2 && x === 0 ? source : y === 2 && x === 10 ? object : '.'))
      } });
      const game = new Game(canvas(), data);
      try {
        game.draw(0);
        assert.equal(lights.length, expected, `${source} -> ${color} ${object}`);
        if (expected === 2) {
          assert.ok(Math.hypot(lights[1][0] - lights[0][0], lights[1][1] - lights[0][1]) > lights[0][5], 'neon is outside the player light radius');
          assert.ok(lights[1][5] > 64 * 1.125, 'its light reaches surrounding tiles');
          game.cycleLayer(); lights.length = 0; game.draw(0);
          assert.equal(lights.length, 1, 'deactivating the neon removes its independent light');
        }
      } finally { game.stop(); }
    }
  } finally { document.createElement = originalCreate; window.innerWidth = originalWidth; }
});

test('XOR output is lethal for exactly one lit input and turns off when both inputs are lit', () => {
  for (const both of [false, true]) {
    const data = parseUserMapData({ mapData: {
      width: 7, height: 6,
      color: Array.from({ length: 6 }, (_, y) => Array.from({ length: 7 }, (_, x) => y === 2 && (x === 0 || x === 3 || both && x === 6) ? 'R' : '.')),
      object: Array.from({ length: 6 }, (_, y) => Array.from({ length: 7 }, (_, x) => y === 0 && x === 3 ? '@' : y === 2 && x === 3 ? 'X' : y === 2 && (x === 0 || both && x === 6) ? 'L' : '.')),
      direction: Array.from({ length: 6 }, (_, y) => Array.from({ length: 7 }, (_, x) => y === 2 ? x === 3 ? '0' : x === 0 ? '2' : x === 6 ? '6' : '.' : '.'))
    } });
    const game = new Game(canvas(), data);
    try {
      for (let i = 0; i < 100; i++) game.update(1 / 60);
      assert.equal(game.getOnlineState().y, both ? 96 : 16);
      game.draw(0);
    } finally { game.stop(); }
  }
});

test('real stage-1 backwards jump with three airborne changes enters stage zero once', () => {
  let entries = 0;
  const game = new Game(canvas(), null, null, false, false, { stageIndex: 0, onSecretStage: () => entries++ });
  try {
    for (let i = 0; i < 100; i++) game.update(1 / 60);
    game.setInput('left', true);
    game.jump();
    for (let i = 0; i < 30; i++) {
      if ([4, 8, 12].includes(i)) game.cycleLayer();
      game.update(1 / 60);
    }
    assert.equal(entries, 1);
    const frozen = game.getOnlineState();
    for (let i = 0; i < 10; i++) { game.cycleLayer(); game.jump(); game.update(1 / 60); }
    assert.equal(entries, 1);
    assert.deepEqual(game.getOnlineState(), frozen);
  } finally { game.stop(); }
});

test('fragment goals stay playable after collection and clear only on returning to the entrance', () => {
  let cleared = false, campaignClears = 0, entrances = 0, fragments = 0;
  const game = new Game(canvas(), stage(), ended => { if (ended) cleared = true; }, false, false,
    { goalFragment: '#55ff88', onFragmentCollected: () => fragments++, onStageCleared: () => campaignClears++, onSecretStage: () => entrances++ });
  try {
    for (let i = 0; i < 100; i++) game.update(1 / 60);
    assert.equal(cleared, false, 'entrance is inactive before collection');
    game.setInput('right', true);
    for (let i = 0; i < 100 && !fragments; i++) game.update(1 / 60);
    game.setInput('right', false);
    assert.equal(fragments, 1);
    assert.equal(cleared, false, 'fragment is not an immediate exit');
    game.draw(0);
    for (let i = 0; i < 10; i++) game.update(1 / 60);
    assert.equal(fragments, 1);
    game.setInput('left', true);
    for (let i = 0; i < 100 && !cleared; i++) game.update(1 / 60);
    assert.equal(cleared, true);
    assert.equal(campaignClears, 0);
    assert.equal(entrances, 0);
    game.draw(0);
  } finally { game.stop(); }
});
