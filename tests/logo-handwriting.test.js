import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

test('handwriting draws separate strokes in order, lifts between strokes, and finishes before departure', async () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const tags = [...html.matchAll(/<path data-paint-stroke[^>]+>/g)].map(match => match[0]);
    assert.equal(tags.map(tag => tag.match(/data-letter="([^"]+)"/)[1]).join(''), 'LLAAYYEEEERRR::S');
    const strokes = tags.map((tag, index) => ({ style: {},
        dataset: { letter: tag.match(/data-letter="([^"]+)"/)[1], stand: tag.match(/data-stand="([^"]+)"/)[1] },
        getTotalLength: () => 70,
        getPointAtLength: length => ({ x: 50 + index * 27, y: 65 + length }) }));
    const nodes = new Map();
    const scene = { querySelectorAll: () => strokes, querySelector(selector) {
        if (!nodes.has(selector)) nodes.set(selector, { style: {}, attrs: {}, setAttribute(name, value) { this.attrs[name] = value; } });
        return nodes.get(selector);
    } };
    let tick, now = 0, sounds = 0;
    const context = vm.createContext({ performance: { now: () => now },
        window: { requestAnimationFrame(fn) { tick = fn; return 1; }, cancelAnimationFrame() {} }, scene,
        onStroke() { sounds++; } });
    const source = readFileSync(new URL('../js/logo-handwriting.js', import.meta.url), 'utf8').replace('export function', 'function');
    vm.runInContext(source + '\nglobalThis.playback = playLogoHandwriting(scene, { onStroke });', context);
    let partiallyDrawn = false, betweenStrokes = false;
    for (now = 0; now < 18000; now += 20) {
        tick(now);
        const offsets = strokes.map(stroke => Number(stroke.style.strokeDashoffset));
        const active = offsets.filter(value => value > 0 && value < 1);
        assert.ok(active.length <= 1, 'only one stroke can be painted at a time');
        const firstUnfinished = offsets.findIndex(value => value > 0);
        if (firstUnfinished >= 0) assert.ok(offsets.slice(firstUnfinished + 1).every(value => value === 1), 'later strokes stay hidden');
        if (active.length) partiallyDrawn = true;
        if (offsets[0] === 0 && offsets[1] === 1) betweenStrokes = true;
        assert.doesNotMatch(nodes.get('.repair-upper-arm').style.transform, /NaN/);
    }
    await context.playback.finished;
    assert.equal(partiallyDrawn, true);
    assert.equal(betweenStrokes, true);
    assert.equal(sounds, strokes.length);
    assert.ok(strokes.every(stroke => stroke.style.strokeDashoffset === '0'));
    assert.equal(nodes.get('.repair-person').style.opacity, '0');
});
