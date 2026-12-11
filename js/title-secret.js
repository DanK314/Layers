import { createSecretProgress, createRapidToggleTracker, SECRET_FRAGMENT_IDS } from './secret-progress.js';
import { playLogoHandwriting } from './logo-handwriting.js';
import { audioSettings } from './audio-settings.js';

export function setupTitleSecret() {
    const progress = createSecretProgress();
    const tracker = createRapidToggleTracker();
    const title = document.getElementById('title-screen');
    const logo = document.getElementById('logo');
    const fragment = document.getElementById('logo-fragment');
    const counter = document.getElementById('secret-progress');
    const scene = document.getElementById('logo-repair');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let state = 'idle', wobble, wobbleTimer;

    function render() {
        counter.hidden = progress.count === 0;
        // Leave no secret-related text in the accessible tree before discovery.
        counter.textContent = progress.count ? `◈ ${progress.count} / ${SECRET_FRAGMENT_IDS.length}` : '';
        if (progress.count) {
            counter.setAttribute('aria-label', `${progress.count} of ${SECRET_FRAGMENT_IDS.length} color fragments collected${progress.saved ? '' : '. Could not save; this session only'}`);
        } else counter.removeAttribute('aria-label');
    }

    function placeScene() {
        const rect = logo.getBoundingClientRect();
        // The image retains its layout box after falling away.
        const width = Math.min(rect.width, window.innerWidth - 24);
        scene.style.width = `${width}px`;
        scene.style.left = `${Math.max(12, Math.min(rect.left, window.innerWidth - width - 12))}px`;
        scene.style.top = `${Math.max(0, rect.top + rect.height / 2 - width * 0.2)}px`;
    }

    async function animateLogo(frames, options) {
        const animation = logo.animate(frames, options);
        try { await animation.finished; } catch {}
        animation.cancel();
    }

    async function drop() {
        state = 'dropping';
        window.clearTimeout(wobbleTimer);
        wobble?.cancel();
        // Close settings so the discovery is visible; the title shortcut works too.
        const settings = document.getElementById('settings-dialog');
        if (settings.open) settings.close();
        const rect = logo.getBoundingClientRect();
        fragment.style.left = `${rect.left + rect.width / 2}px`;
        fragment.style.top = `${Math.max(28, Math.min(window.innerHeight - 50, rect.top + rect.height / 2))}px`;
        // Place it behind the sign before it moves: the fall uncovers it.
        fragment.hidden = false;
        fragment.disabled = true;
        fragment.setAttribute('aria-hidden', 'true');
        fragment.classList.add('covered');
        logo.style.transformOrigin = '18% 18%';
        await animateLogo([
            { transform: 'rotate(-3deg)', opacity: 1, offset: 0 },
            { transform: 'rotate(14deg)', opacity: 1, offset: 0.18, easing: 'ease-out' },
            { transform: 'rotate(7deg)', opacity: 1, offset: 0.32, easing: 'ease-in-out' },
            { transform: 'rotate(19deg)', opacity: 1, offset: 0.46, easing: 'ease-out' },
            { transform: 'translateY(8px) rotate(16deg)', opacity: 1, offset: 0.62, easing: 'cubic-bezier(.55,0,1,.55)' },
            { transform: `translateY(${window.innerHeight + rect.height}px) rotate(35deg)`, opacity: 1, offset: 1 }
        ], { duration: 2400, easing: 'linear' });
        logo.style.visibility = 'hidden';
        logo.style.transformOrigin = '';
        state = 'waiting';
        fragment.disabled = false;
        fragment.removeAttribute('aria-hidden');
        fragment.classList.remove('covered');
        fragment.focus({ preventScroll: true });
    }

    async function collect() {
        if (state !== 'waiting') return;
        state = 'repairing';
        fragment.hidden = true;
        progress.collect('logo');
        render();
        placeScene();
        scene.hidden = false;
        scene.classList.remove('repaired');
        scene.classList.add('repairing');
        // Audio is unlocked by the collection gesture; each pen-down gets a hiss.
        let audio;
        let buffer;
        try {
            const Audio = window.AudioContext || window.webkitAudioContext;
            audio = new Audio();
            void audio.resume().catch(() => {});
            buffer = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
            const samples = buffer.getChannelData(0);
            for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
        } catch {}
        const writing = playLogoHandwriting(scene, {
            reduced: reduced.matches,
            onStroke(duration) {
                if (!audio || !buffer) return;
                const source = audio.createBufferSource(), gain = audio.createGain();
                source.buffer = buffer;
                gain.gain.setValueAtTime(0, audio.currentTime);
                gain.gain.linearRampToValueAtTime(0.025 * audioSettings.volume, audio.currentTime + 0.025);
                gain.gain.linearRampToValueAtTime(0, audio.currentTime + duration);
                source.connect(gain).connect(audio.destination);
                source.start(audio.currentTime, 0, duration);
            }
        });
        // Keep the character and each story beat visible even with reduced motion.
        await writing.finished;
        if (audio) void audio.close().catch(() => {});
        scene.classList.remove('repairing');
        scene.classList.add('repaired');
        state = 'repaired';
        // The sprayed replacement deliberately lasts only until reload.
        if (!title.classList.contains('hidden') && !document.querySelector('dialog[open]')) {
            document.querySelector('[data-menu="color-textures"]').focus({ preventScroll: true });
        }
    }

    fragment.addEventListener('click', () => void collect());
    window.addEventListener('resize', () => {
        if (!scene.hidden) placeScene();
        if (state === 'waiting') {
            const rect = logo.getBoundingClientRect();
            fragment.style.left = `${rect.left + rect.width / 2}px`;
            fragment.style.top = `${Math.max(28, Math.min(window.innerHeight - 50, rect.top + rect.height / 2))}px`;
        }
    });
    render();
    return {
        progress,
        refresh: render,
        toggle() {
            if (state !== 'idle') return;
            const hit = tracker.push(performance.now());
            if (hit.triggered) {
                void drop();
            } else if (hit.count >= 3 && !reduced.matches) {
                wobble?.cancel();
                const angle = Math.min(hit.count - 2, 5);
                wobble = logo.animate([
                    { transform: 'rotate(0)' }, { transform: `rotate(${angle}deg)` },
                    { transform: `rotate(${-angle}deg)` }, { transform: 'rotate(0)' }
                ], { duration: 280 });
                window.clearTimeout(wobbleTimer);
                wobbleTimer = window.setTimeout(() => wobble?.cancel(), 550);
            }
        }
    };
}
