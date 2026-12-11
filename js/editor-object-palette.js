export function createObjectPalette(root, onSelect) {
    const tabs = [...root.querySelectorAll('[data-object-tab]')];
    const panels = [...root.querySelectorAll('[data-object-panel]')];
    const tools = panels.map(panel => [...panel.querySelectorAll('[data-object]')]);
    const buttons = [...root.querySelectorAll('[data-object]')];
    const remembered = tools.map(items => items[0].dataset.object);
    let active = 0;

    function activate(index, select = true) {
        active = index;
        tabs.forEach((tab, i) => {
            tab.setAttribute('aria-selected', String(i === index));
            tab.tabIndex = i === index ? 0 : -1;
            panels[i].hidden = i !== index;
        });
        if (select) onSelect(remembered[index]);
    }

    function syncSelection(object) {
        const index = tools.findIndex(items => items.some(button => button.dataset.object === object));
        if (index !== -1) {
            remembered[index] = object;
            if (active !== index) activate(index, false);
        }
        buttons.forEach(button => {
            const selected = button.dataset.object === object;
            button.classList.toggle('selected', selected);
            button.setAttribute('aria-pressed', String(selected));
            button.tabIndex = selected || button.dataset.object === '.' ? 0 : -1;
        });
    }

    function choose(button, focus = false) {
        const object = button.dataset.object;
        syncSelection(object);
        onSelect(object);
        if (focus) {
            button.focus({ preventScroll: true });
            button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
    }

    tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => activate(index));
        tab.addEventListener('keydown', event => {
            let next;
            if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
            if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
            if (event.key === 'Home') next = 0;
            if (event.key === 'End') next = tabs.length - 1;
            if (event.key === 'ArrowDown') {
                event.preventDefault(); event.stopPropagation();
                choose(tools[index].find(button => button.dataset.object === remembered[index]), true);
                return;
            }
            if (next === undefined) return;
            event.preventDefault(); event.stopPropagation();
            activate(next);
            tabs[next].focus({ preventScroll: true });
            tabs[next].scrollIntoView({ block: 'nearest', inline: 'nearest' });
        });
    });

    buttons.forEach(button => {
        button.addEventListener('click', () => choose(button));
        button.addEventListener('keydown', event => {
            const items = tools[active], index = items.indexOf(button);
            if (index === -1) return;
            let next;
            if (event.key === 'ArrowRight') next = Math.min(index + 1, items.length - 1);
            if (event.key === 'ArrowLeft') next = Math.max(index - 1, 0);
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                const down = event.key === 'ArrowDown';
                const rows = items.filter(item => down ? item.offsetTop > button.offsetTop : item.offsetTop < button.offsetTop);
                if (rows.length) {
                    const row = (down ? Math.min : Math.max)(...rows.map(item => item.offsetTop));
                    const target = rows.filter(item => item.offsetTop === row).sort((a, b) =>
                        Math.abs(a.offsetLeft - button.offsetLeft) - Math.abs(b.offsetLeft - button.offsetLeft))[0];
                    next = items.indexOf(target);
                } else next = Math.max(0, Math.min(items.length - 1, index + (down ? 1 : -1)));
            }
            if (event.key === 'Home') next = 0;
            if (event.key === 'End') next = items.length - 1;
            if (next === undefined) return;
            event.preventDefault(); event.stopPropagation();
            choose(items[next], true);
        });
    });
    activate(0, false);
    syncSelection('.');

    return {
        syncSelection,
        handleKey(event) {
            if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.repeat ||
                event.target?.closest?.('input, textarea, select, [contenteditable]')) return;
            if (event.key === 'Backspace') {
                event.preventDefault(); syncSelection('.'); onSelect('.');
            } else if (/^[1-9]$/.test(event.key) && Number(event.key) <= tabs.length) {
                event.preventDefault(); activate(Number(event.key) - 1);
            }
        }
    };
}
