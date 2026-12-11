import test from 'node:test';
import assert from 'node:assert/strict';
import { createAudioSettings, VOLUME_KEY, audioSettings } from '../js/audio-settings.js';

test('master volume persists mute and percentages, clamps input, and survives unavailable storage', () => {
    const data = new Map();
    const storage = () => ({ getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) });
    const settings = createAudioSettings(storage);
    assert.equal(settings.volume, 1);
    settings.setVolume(0.35);
    assert.equal(createAudioSettings(storage).volume, 0.35);
    let changed;
    const unsubscribe = settings.subscribe(value => changed = value);
    settings.setVolume(0);
    assert.equal(changed, 0);
    assert.equal(createAudioSettings(storage).volume, 0);
    unsubscribe();
    settings.setVolume(3);
    assert.equal(settings.volume, 1);
    assert.equal(changed, 0);
    assert.equal(settings.setVolume(NaN), false);
    for (const invalid of ['', 'false', '-1', '2', 'null']) {
        data.set(VOLUME_KEY, invalid);
        assert.equal(createAudioSettings(storage).volume, 1);
    }
    const blocked = createAudioSettings(() => { throw Error('blocked'); });
    assert.equal(blocked.setVolume(0.5), false);
    assert.equal(blocked.volume, 0.5);
});

test('the actual jump sound uses master volume and mute', async () => {
    const sounds = [];
    globalThis.Audio = class { constructor() { sounds.push(this); } play() { return Promise.resolve(); } pause() {} };
    globalThis.localStorage = { getItem: () => null, setItem() {} };
    globalThis.document = { documentElement: { dataset: {} } };
    globalThis.window = { addEventListener() {}, removeEventListener() {} };
    const { Player } = await import('../js/player.js');
    const player = new Player({}, 0, 0);
    try {
        audioSettings.setVolume(0.4);
        player.setGrounded(true);
        player.jump();
        assert.ok(Math.abs(sounds.at(-1).volume - 0.04) < 1e-9);
        audioSettings.setVolume(0);
        player.setGrounded(true);
        player.jump();
        assert.equal(sounds.at(-1).volume, 0);
    } finally { player.dispose(); audioSettings.setVolume(1); }
});
