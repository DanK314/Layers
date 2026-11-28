import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage = { getItem: () => 'false' };
globalThis.document = { documentElement: { dataset: {} } };
const listeners = new Map();
globalThis.window = {
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); }
};
globalThis.Audio = class { play() { return Promise.resolve(); } pause() {} };
const { Player } = await import('../js/player.js');

test('jump requires landing again, including repeated presses in midair', () => {
    let jumps = 0;
    const p = new Player({}, 0, 0, () => jumps++);
    try {
        p.jump();
        assert.equal(jumps, 0);
        p.setGrounded(true); p.jump();
        assert.equal(jumps, 1);
        assert.equal(p.vy, -820);
        p.vy = 200;
        p.jump(); p.jump();
        assert.equal(p.vy, 200);
        assert.equal(jumps, 1);
        p.setGrounded(true); p.jump();
        assert.equal(jumps, 2);
        p.respawn(); p.jump();
        assert.equal(jumps, 2);
    } finally { p.dispose(); }
});

test('leaving a platform allows one jump within 40ms, through touch or keyboard', () => {
    for (const keyboard of [false, true]) {
        let jumps = 0;
        const p = new Player({}, 0, 0, () => jumps++);
        try {
            p.setGrounded(true);
            p.setGrounded(false);
            p.update(0.039);
            const jump = () => {
                if (keyboard) {
                    for (const handler of listeners.get('keydown')) handler({ code: 'KeyW', repeat: false, preventDefault() {} });
                } else p.jump();
            };
            jump();
            assert.equal(jumps, 1);
            assert.equal(p.vy, -820);
            assert.equal(p.isGrounded, false);
            p.vy = 200;
            jump();
            assert.equal(jumps, 1, 'the coyote jump is consumed immediately');
            assert.equal(p.vy, 200);
        } finally { p.dispose(); }
    }
});

test('coyote time expires after 40ms and does not refresh without landing', () => {
    for (const step of [1 / 60, 1 / 120]) {
        let jumps = 0;
        const p = new Player({}, 0, 0, () => jumps++);
        try {
            p.setGrounded(true);
            for (let elapsed = 0; elapsed < 0.041; elapsed += step) {
                p.setGrounded(false);
                p.update(step);
            }
            p.vy = 200;
            p.jump();
            assert.equal(jumps, 0);
            assert.equal(p.vy, 200);
            p.setGrounded(true);
            p.jump();
            assert.equal(jumps, 1, 'landing restores jumping');
        } finally { p.dispose(); }
    }
});

test('respawn clears unused coyote time', () => {
    let jumps = 0;
    const p = new Player({}, 0, 0, () => jumps++);
    try {
        p.setGrounded(true);
        p.setGrounded(false);
        p.update(0.02);
        p.respawn();
        p.jump();
        assert.equal(jumps, 0);
        assert.equal(p.vy, 0);
    } finally { p.dispose(); }
});
