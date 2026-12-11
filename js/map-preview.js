import { neonLightCells } from "./neon.js";
import { opticsMap, LaserCircuit, drawLaserPaths } from "./laser.js";
import { drawEditorMapCell } from './editor-map-renderer.js';
import { magnetPowered } from './magnet.js';
import { loadMap } from "./map-api.js";
import { parseUserMapData } from "./user-map.js";

const LAYERS = { R: "R", G: "G", B: "B", Y: "RG", M: "RB", C: "GB", W: "RGB" };

export function drawMapPreview(canvas, map, layer = "ALL") {
    const ctx = canvas.getContext("2d");
    canvas.width = 960;
    canvas.height = 600;
    const tile = Math.min(80, 912 / map.width, 552 / map.height);
    const left = (canvas.width - map.width * tile) / 2;
    const top = (canvas.height - map.height * tile) / 2;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const circuit = new LaserCircuit(opticsMap(map));
    const neonLights = Object.fromEntries(['R', 'G', 'B'].map(active => [active, neonLightCells(circuit.paths[active])]));
    for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
            const color = map.color[y][x];
            const channels = layer === 'ALL' ? ['R', 'G', 'B'] : [layer];
            const lit = channels.some(active => LAYERS[color]?.includes(active) &&
                (map.object[y][x] === 'H' ? magnetPowered(circuit.paths[active], x, y) : neonLights[active].has(`${x},${y}`)));
            drawEditorMapCell(ctx, {
                x: left + x * tile, y: top + y * tile, size: tile,
                color, object: map.object[y][x], direction: map.direction?.[y]?.[x], lit,
                alpha: layer === 'ALL' || LAYERS[color]?.includes(layer) ? 1 : 0.18
            });
        }
    }
    for (const active of layer === 'ALL' ? ['R', 'G', 'B'] : [layer]) {
        ctx.save();
        if (layer === 'ALL') ctx.globalAlpha = 0.45;
        drawLaserPaths(ctx, circuit.paths[active], tile, left, top);
        ctx.restore();
    }
}

export function createMapPreview(root, { onSelect, getBestTime = () => null, onOpen, onClose }) {
    const canvas = root.querySelector("[data-preview-canvas]");
    const title = root.querySelector("[data-preview-title]");
    const details = root.querySelector("[data-preview-meta]");
    const status = root.querySelector("[data-preview-status]");
    const play = root.querySelector("[data-preview-play]");
    const back = root.querySelector("[data-preview-back]");
    const layers = [...root.querySelectorAll("[data-preview-layer]")];
    let controller = null;
    let current = null;
    let mapData = null;
    let selectedLayer = "ALL";
    let selecting = false;
    const cache = new Map();

    function controls() {
        play.disabled = !mapData || selecting;
        back.disabled = selecting;
        for (const button of layers) {
            button.disabled = !mapData || selecting;
            button.setAttribute("aria-pressed", String(button.dataset.previewLayer === selectedLayer));
        }
    }
    function cancel() {
        controller?.abort();
        controller = null;
        current = null;
        mapData = null;
        root.hidden = true;
    }
    async function open(map, loadedResponse = null) {
        cancel();
        const request = controller = new AbortController();
        const timeout = setTimeout(() => request.abort(), 15000);
        current = map;
        selectedLayer = "ALL";
        root.hidden = false;
        canvas.hidden = true;
        title.textContent = map.title;
        details.textContent = `#${map.id}`;
        status.textContent = "Loading map preview…";
        controls();
        onOpen();
        try {
            const response = loadedResponse || cache.get(map.id) || await loadMap(map.id, { signal: request.signal });
            if (controller !== request || request.signal.aborted) return;
            parseUserMapData(response);
            if (!cache.has(map.id)) {
                if (cache.size >= 20) cache.delete(cache.keys().next().value);
                cache.set(map.id, response);
            }
            mapData = response.mapData;
            title.textContent = response.title || map.title;
            details.textContent = `#${map.id} · ${mapData.width} × ${mapData.height} tiles`;
            const best = getBestTime(map.id);
            details.textContent += ` · BEST ${best === null ? '—' : best.toFixed(2) + ' s'}`;
            canvas.setAttribute("aria-label", `Preview of ${response.title || map.title}. ${mapData.width} by ${mapData.height} tiles. A circle marks the start; an outlined square marks the goal.`);
            drawMapPreview(canvas, mapData, selectedLayer);
            canvas.hidden = false;
            status.textContent = "●: Start · □: Goal · ◆: Spikes · ⊠: Iron boxes";
            controls();
        } catch (error) {
            if (controller !== request) return;
            mapData = null;
            canvas.hidden = true;
            status.textContent = request.signal.aborted ? "The preview took too long to load. Return to the list and try again." : `Could not load preview: ${error.message}`;
            controls();
        } finally { clearTimeout(timeout); }
    }
    for (const button of layers) {
        button.addEventListener("click", () => {
            if (!mapData || selecting) return;
            selectedLayer = button.dataset.previewLayer;
            drawMapPreview(canvas, mapData, selectedLayer);
            controls();
        });
    }
    play.addEventListener("click", async () => {
        if (!current || !mapData || selecting) return;
        const id = current.id;
        selecting = true;
        controls();
        try { await onSelect(id); }
        finally { selecting = false; controls(); }
    });
    back.addEventListener("click", () => {
        if (selecting) return;
        cancel();
        onClose();
    });
    return { open, cancel, clearCache: () => cache.clear() };
}
