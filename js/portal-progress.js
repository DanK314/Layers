export const PORTAL_PROGRESS_KEY = 'layer-s-portal-room-v1';

export function createPortalProgress(storage = () => window.localStorage) {
    let fragments = new Set();
    let saved = true;
    try {
        const data = JSON.parse(storage().getItem(PORTAL_PROGRESS_KEY));
        if (Array.isArray(data)) fragments = new Set(data.filter(id => Number.isInteger(id) && id >= 1 && id <= 6));
    } catch {}
    return {
        has: id => fragments.has(id),
        get count() { return fragments.size; },
        get open() { return fragments.size === 6; },
        get saved() { return saved; },
        collect(id) {
            if (!Number.isInteger(id) || id < 1 || id > 6) return false;
            const fresh = !fragments.has(id);
            fragments.add(id);
            try { storage().setItem(PORTAL_PROGRESS_KEY, JSON.stringify([...fragments])); saved = true; }
            catch { saved = false; }
            return fresh;
        }
    };
}
