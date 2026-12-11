export const VOLUME_KEY = 'layer-s-volume-v1';

export function createAudioSettings(storage = () => globalThis.localStorage) {
    let volume = 1;
    const listeners = new Set();
    try {
        const raw = storage().getItem(VOLUME_KEY);
        const saved = raw === null || raw === undefined || raw.trim() === '' ? NaN : Number(raw);
        if (Number.isFinite(saved) && saved >= 0 && saved <= 1) volume = saved;
    } catch {}
    return {
        get volume() { return volume; },
        setVolume(value) {
            if (!Number.isFinite(value)) return false;
            volume = Math.max(0, Math.min(1, value));
            let saved = true;
            try { storage().setItem(VOLUME_KEY, String(volume)); } catch { saved = false; }
            listeners.forEach(listener => listener(volume));
            return saved;
        },
        subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); }
    };
}

export const audioSettings = createAudioSettings();
