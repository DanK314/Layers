import test from 'node:test';
import assert from 'node:assert/strict';
import { createObjectPalette } from '../js/editor-object-palette.js';

function setup() {
    let focused;
    const element = object => ({ dataset: { object }, events: {}, attrs: {}, hidden: false, scrollTop: 0,
        classList: { toggle() {} }, addEventListener(type, fn) { this.events[type] = fn; },
        setAttribute(key, value) { this.attrs[key] = value; },
        focus() { focused = this; }, scrollIntoView() { this.scrolled = true; }
    });
    const tools = [['#', '^', 'E', 'T'], ['I'], ['H', 'K']].map(codes => codes.map(element));
    const tabs = tools.map(() => element());
    const panels = tools.map(items => ({ hidden: false, scrollTop: 0, querySelectorAll: () => items }));
    const eraser = element('.');
    const root = { querySelectorAll(selector) {
        return selector === '[data-object-tab]' ? tabs : selector === '[data-object-panel]' ? panels : [...tools.flat(), eraser];
    } };
    const selected = [];
    const palette = createObjectPalette(root, code => { selected.push(code); palette.syncSelection(code); });
    const press = (element, key) => element.events.keydown({ key, preventDefault() {}, stopPropagation() {} });
    return { palette, tools, tabs, panels, selected, press, get focused() { return focused; } };
}

test('tabs retain their last selected tool and scroll position without moving focus on clicks', () => {
    const s = setup();
    s.tabs[2].events.click(); s.tools[2][1].events.click();
    s.panels[2].scrollTop = 40;
    s.tabs[0].events.click(); s.tabs[2].events.click();
    assert.equal(s.selected.at(-1), 'K');
    assert.equal(s.panels[2].scrollTop, 40);
    assert.equal(s.tools[2][1].attrs['aria-pressed'], 'true');
    assert.equal(s.focused, undefined);
});

test('arrow keys enter the remembered tool and select tools with visible keyboard focus', () => {
    const s = setup();
    s.tabs[2].events.click(); s.press(s.tabs[2], 'ArrowDown');
    assert.equal(s.focused, s.tools[2][0]);
    s.press(s.tools[2][0], 'ArrowDown');
    assert.equal(s.selected.at(-1), 'K');
    assert.equal(s.focused, s.tools[2][1]);
    assert.equal(s.tools[2][1].scrolled, true);
    s.press(s.tools[2][1], 'Home');
    assert.equal(s.selected.at(-1), 'H');
});

test('shortcuts select categories and eraser while preserving text editing and ignoring key repeats', () => {
    const s = setup();
    s.palette.handleKey({ key: '3', preventDefault() {} });
    assert.equal(s.selected.at(-1), 'H');
    const count = s.selected.length;
    s.palette.handleKey({ key: '1', repeat: true });
    s.palette.handleKey({ key: '1', target: { closest: () => ({}) } });
    assert.equal(s.selected.length, count);
    s.palette.handleKey({ key: 'Backspace', preventDefault() {} });
    assert.equal(s.selected.at(-1), '.');
});


test('vertical arrow keys keep the column in a multi-column tool grid', () => {
    const s = setup();
    s.tools[0].forEach((button, i) => { button.offsetTop = Math.floor(i / 2) * 64; button.offsetLeft = (i % 2) * 90; });
    s.tools[0][0].events.click();
    s.press(s.tools[0][0], 'ArrowDown');
    assert.equal(s.selected.at(-1), 'E');
    s.press(s.tools[0][2], 'ArrowUp');
    assert.equal(s.selected.at(-1), '#');
});
