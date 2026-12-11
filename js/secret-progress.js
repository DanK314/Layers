export const SECRET_PROGRESS_KEY = 'layer-s-secret-fragments-v1';
export const SECRET_FRAGMENT_IDS = ['logo', 'yellow', 'green', 'blue', 'magenta', 'cyan'];

// Separate from the six trial rewards in the portal room.
export function createSecretProgress(storage = () => window.localStorage) {
    let fragments = new Set();
    let saved = true;
    function read() {
        const value = JSON.parse(storage().getItem(SECRET_PROGRESS_KEY));
        return Array.isArray(value) ? value.filter(id => SECRET_FRAGMENT_IDS.includes(id)) : [];
    }
    try { fragments = new Set(read()); } catch {}
    return {
        has: id => fragments.has(id),
        get count() { return fragments.size; },
        get saved() { return saved; },
        collect(id) {
            if (!SECRET_FRAGMENT_IDS.includes(id)) return false;
            try { for (const previous of read()) fragments.add(previous); } catch {}
            const fresh = !fragments.has(id);
            fragments.add(id);
            try {
                storage().setItem(SECRET_PROGRESS_KEY, JSON.stringify([...fragments]));
                saved = true;
            } catch { saved = false; }
            return fresh;
        }
    };
}

export function resetGameStorage(storage = () => window.localStorage) {
    const target = storage();
    const keys = [];
    for (let i = 0; i < target.length; i++) {
        const key = target.key(i);
        if (key?.startsWith('layer-s-')) keys.push(key);
    }
    for (const key of keys) target.removeItem(key);
}

export function resetDescription(count) {
    return `Reset stage progress, best times, settings and saved editor maps${count > 0 ? ', including collected color fragments' : ''}? This cannot be undone.`;
}

export function createRapidToggleTracker({ gap = 550, required = 8 } = {}) {
    let last = -Infinity, count = 0;
    return {
        push(now) {
            count = now - last <= gap && now >= last ? count + 1 : 1;
            last = now;
            const result = { count, triggered: count >= required };
            if (result.triggered) { count = 0; last = -Infinity; }
            return result;
        }
    };
}
