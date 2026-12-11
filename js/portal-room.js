import { Game } from './game.js';
import { createPortalProgress } from './portal-progress.js';
import { portalLevels, parsePortalLevel } from './portal-levels.js';

const $ = id => document.getElementById(id);
const progress = createPortalProgress();
const colors = ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff'];
const vertices = Array.from({ length: 6 }, (_, i) => {
    const angle = (i * 60 - 90) * Math.PI / 180;
    return [400 + Math.cos(angle) * 110, 300 + Math.sin(angle) * 110];
});
const parts = [], rays = [], nodes = [];
let game = null, activeLevel = null, returning = false, changing = false;
const svg = (tag, attributes) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
    return node;
};

portalLevels.forEach((level, i) => {
    const a = vertices[i], b = vertices[(i + 1) % 6];
    const angle = (i * 60 - 60) * Math.PI / 180;
    const x = 400 + Math.cos(angle) * 275, y = 300 + Math.sin(angle) * 235;
    const ray = svg('line', { x1: (a[0] + b[0]) / 2, y1: (a[1] + b[1]) / 2, x2: x, y2: y, class: 'portal-ray' });
    const part = svg('polygon', { points: `400,300 ${a.join(',')} ${b.join(',')}`, class: 'fragment' });
    const button = document.createElement('button');
    button.className = 'trial-node';
    button.style.left = `${x / 8}%`;
    button.style.top = `${y / 6}%`;
    button.innerHTML = `${level.name}<small>ENTER TRIAL</small>`;
    [ray, part, button].forEach(node => node.style.setProperty('--fragment-color', colors[i]));
    button.addEventListener('click', () => void startTrial(level.id));
    $('portal-rays').append(ray); $('portal-fragments').append(part); $('trial-nodes').append(button);
    rays.push(ray); parts.push(part); nodes.push(button);
});

function render(freshId = null) {
    portalLevels.forEach(({ id }, i) => {
        const collected = progress.has(id);
        [parts[i], rays[i], nodes[i]].forEach(node => node.classList.toggle('collected', collected));
        parts[i].classList.toggle('just-collected', freshId === id);
        nodes[i].querySelector('small').textContent = collected ? 'RESTORED · REPLAY' : 'ENTER TRIAL';
        nodes[i].setAttribute('aria-label', `100-${id}, ${collected ? 'fragment restored, replay' : 'enter trial'}`);
    });
    $('fragment-count').textContent = `${progress.count} / 6`;
    $('enter-portal').disabled = !progress.open;
    $('portal-label').textContent = progress.open ? 'ENTER' : 'SEALED';
    $('save-status').textContent = progress.saved ? 'Progress is saved on this browser.' : 'Storage is unavailable. Keep this page open to retain fragments.';
    if (progress.open) $('room-status').textContent = 'The hexagon is complete. Enter the portal.';
}

async function swap(change) {
    if (changing) return;
    changing = true;
    try { await window.pageTransitions.swap(change); }
    finally { changing = false; }
}

async function startTrial(id) {
    if (changing || game) return;
    await swap(() => {
        activeLevel = id; returning = false;
        $('portal-room').hidden = true; $('trial-screen').hidden = false;
        $('trial-name').textContent = `100-${id}`;
        $('trial-name').style.color = colors[id - 1];
        game = new Game($('trial-canvas'), parsePortalLevel(id), cleared => {
            if (cleared) void returnToRoom(true);
        }, false, false, { recordKey: `portal-trial:${id}` });
        game.run();
        $('return-room').focus();
    });
}

async function returnToRoom(cleared = false) {
    if (!game || returning || changing) return;
    returning = true;
    const id = activeLevel;
    game.freezeRace();
    const fresh = cleared && progress.collect(id);
    await swap(() => {
        game.stop(); game = null; activeLevel = null;
        $('trial-screen').hidden = true; $('portal-room').hidden = false;
        $('room-status').textContent = cleared ? (fresh ? `Fragment 100-${id} restored.` : `100-${id} complete. Its fragment is already restored.`) : 'Choose a trial to recover its fragment.';
        render(fresh ? id : null);
        nodes[id - 1].focus();
    });
    returning = false;
}

$('return-room').addEventListener('click', () => void returnToRoom());
$('retry-trial').addEventListener('click', () => { if (!changing && !returning) game?.retry(); });
$('enter-portal').addEventListener('click', () => {
    if (!progress.open || changing) return;
    changing = true;
    void window.pageTransitions.navigate('./ending.html');
});

document.querySelectorAll('[data-control]').forEach(button => {
    const action = button.dataset.control;
    button.addEventListener('pointerdown', event => {
        event.preventDefault();
        if (!game || returning || changing) return;
        button.setPointerCapture(event.pointerId);
        button.classList.add('pressed');
        if (action === 'left' || action === 'right') game.setInput(action, true);
        else if (action === 'jump') game.jump();
        else game.cycleLayer();
    });
    const release = () => {
        button.classList.remove('pressed');
        if (action === 'left' || action === 'right') game?.setInput(action, false);
    };
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
});
window.addEventListener('pagehide', () => game?.stop());
window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    // Back/forward cache restores navigation locks and disposed game controls too.
    // Recreate an interrupted trial so its keyboard handlers are attached again.
    const id = activeLevel;
    game = null;
    activeLevel = null;
    returning = false;
    changing = false;
    render();
    if (id !== null) void startTrial(id);
});
render();
