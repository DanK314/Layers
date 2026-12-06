export function createObjectPalette(root, onSelect) {
    const tabs = [...root.querySelectorAll('[data-object-tab]')];
    const panels = [...root.querySelectorAll('[data-object-panel]')];
    const remembered = panels.map(panel => panel.querySelector('[data-object]').dataset.object);

    function activate(index, select = true) {
        tabs.forEach((tab, i) => {
            tab.setAttribute('aria-selected', String(i === index));
            tab.tabIndex = i === index ? 0 : -1;
            panels[i].hidden = i !== index;
        });
        if (select) onSelect(remembered[index]);
    }

    tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => activate(index));
        tab.addEventListener('keydown', event => {
            let next;
            if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
            if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
            if (event.key === 'Home') next = 0;
            if (event.key === 'End') next = tabs.length - 1;
            if (next === undefined) return;
            event.preventDefault();
            activate(next);
            tabs[next].focus();
        });
    });

    root.querySelectorAll('[data-object]').forEach(button => {
        button.addEventListener('click', () => {
            const index = panels.findIndex(panel => panel.contains(button));
            if (index !== -1) remembered[index] = button.dataset.object;
            onSelect(button.dataset.object);
        });
    });
    activate(0, false);

    return {
        handleKey(event) {
            if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
                event.target?.closest?.('input, textarea, select, [contenteditable]')) return;
            if (event.key === 'Backspace') {
                event.preventDefault();
                onSelect('.');
            } else if (/^[1-9]$/.test(event.key) && Number(event.key) <= tabs.length) {
                event.preventDefault();
                activate(Number(event.key) - 1);
            }
        }
    };
}
