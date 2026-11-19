// Legacy direction codes remain readable alongside the separate direction layer.
import { LASER_CODES, MIRROR_CODES, directionalTile } from './map-direction.js';
export { LASER_CODES, MIRROR_CODES } from './map-direction.js';
export const OPTICAL_CODES = LASER_CODES + MIRROR_CODES;
const EPS = 1e-8;
export const LASER_WIDTH = 4; // World pixels, including the lethal core.
const RGB = { '.': '', R: 'R', G: 'G', B: 'B', Y: 'RG', M: 'RB', C: 'GB', W: 'RGB' };

export function opticalTile(code, direction) {
    const tile = directionalTile(code, direction);
    return tile?.type === 'laser' || tile?.type === 'mirror' ? tile : null;
}

export function tileColor(tile) {
    return `#${tile.R ? 'FF' : '00'}${tile.G ? 'FF' : '00'}${tile.B ? 'FF' : '00'}`;
}

export function opticsMap(map) {
    return map.object.map((row, y) => row.map((code, x) => {
        const channels = RGB[map.color[y][x]] || '';
        return { R: channels.includes('R'), G: channels.includes('G'), B: channels.includes('B'),
            ...(opticalTile(code, map.direction?.[y][x]) || { type: code === '#' ? 'block' : undefined }) };
    }));
}

function vector(direction) {
    const angle = direction * Math.PI / 4 - Math.PI / 2;
    return { x: Math.round(Math.cos(angle) * 1e10) / 1e10,
        y: Math.round(Math.sin(angle) * 1e10) / 1e10 };
}

// Mirror angle is its surface, clockwise from horizontal, in 22.5 degree steps.
export function reflectedDirection(direction, mirror) {
    return ((mirror - direction + 4) % 8 + 8) % 8;
}

// Trace against real mirror surfaces, including off-center hits after shallow turns.
// Grid traversal visits both neighboring cells at diagonal corners (no corner gaps).
export function traceLasers(map, layer) {
    const height = map.length, width = map[0]?.length || 0;
    const paths = [];
    const tileAt = (x, y) => map[y]?.[x];
    const blocks = (x, y) => {
        const tile = tileAt(x, y);
        return tile?.[layer] && (tile.type === 'block' || tile.type === 'laser');
    };
    for (let sy = 0; sy < height; sy++) for (let sx = 0; sx < width; sx++) {
        const source = map[sy][sx];
        if (source.type !== 'laser' || !source[layer]) continue;
        let direction = source.direction;
        let ray = vector(direction);
        const edge = 0.5 / Math.max(Math.abs(ray.x), Math.abs(ray.y));
        let origin = { x: sx + 0.5 + ray.x * edge, y: sy + 0.5 + ray.y * edge };
        let x = Math.floor(origin.x + ray.x * EPS), y = Math.floor(origin.y + ray.y * EPS);
        const segments = [];
        const seen = new Set();
        const add = point => {
            if (Math.hypot(point.x - origin.x, point.y - origin.y) > EPS) {
                const last = segments.at(-1);
                if (last) {
                    const dx = point.x - origin.x, dy = point.y - origin.y;
                    const lx = last.x2 - last.x1, ly = last.y2 - last.y1;
                    if (Math.abs(lx * dy - ly * dx) < EPS && lx * dx + ly * dy > 0) {
                        last.x2 = point.x; last.y2 = point.y;
                        return;
                    }
                }
                segments.push({ x1: origin.x, y1: origin.y, x2: point.x, y2: point.y });
            }
        };
        // A diagonal emitter also cannot shoot through two touching block corners.
        if (ray.x && ray.y && (blocks(sx + Math.sign(ray.x), sy) || blocks(sx, sy + Math.sign(ray.y)))) {
            paths.push({ color: tileColor(source), segments });
            continue;
        }
        while (x >= 0 && y >= 0 && x < width && y < height) {
            // Numerical guard only: never truncate a legitimate path by reflection count.
            const state = `${x},${y},${direction},${origin.x.toFixed(8)},${origin.y.toFixed(8)}`;
            if (seen.has(state)) break;
            seen.add(state);
            if (blocks(x, y)) { add(origin); break; }
            const tx = ray.x > EPS ? (x + 1 - origin.x) / ray.x : ray.x < -EPS ? (x - origin.x) / ray.x : Infinity;
            const ty = ray.y > EPS ? (y + 1 - origin.y) / ray.y : ray.y < -EPS ? (y - origin.y) / ray.y : Infinity;
            const exit = Math.min(tx, ty);
            const tile = tileAt(x, y);
            if (tile?.type === 'mirror' && tile[layer]) {
                const angle = tile.direction * Math.PI / 8;
                const mx = Math.cos(angle), my = Math.sin(angle);
                const denominator = ray.x * my - ray.y * mx;
                if (Math.abs(denominator) > EPS) {
                    const cx = x + 0.5 - origin.x, cy = y + 0.5 - origin.y;
                    const distance = (cx * my - cy * mx) / denominator;
                    if (distance > EPS && distance <= exit + EPS) {
                        const hit = { x: origin.x + ray.x * distance, y: origin.y + ray.y * distance };
                        add(hit);
                        if (Math.abs(distance - tx) < EPS && Math.abs(distance - ty) < EPS &&
                            (blocks(x + Math.sign(ray.x), y) || blocks(x, y + Math.sign(ray.y)))) break;
                        origin = hit;
                        direction = reflectedDirection(direction, tile.direction);
                        ray = vector(direction);
                        // A hit on a cell boundary belongs to the outgoing cell.
                        x = Math.floor(origin.x + ray.x * EPS);
                        y = Math.floor(origin.y + ray.y * EPS);
                        continue;
                    }
                }
            }
            const point = { x: origin.x + ray.x * exit, y: origin.y + ray.y * exit };
            add(point);
            const crossX = Math.abs(tx - exit) < EPS, crossY = Math.abs(ty - exit) < EPS;
            if (crossX && crossY && (blocks(x + Math.sign(ray.x), y) || blocks(x, y + Math.sign(ray.y)))) break;
            origin = point;
            if (crossX) x += Math.sign(ray.x);
            if (crossY) y += Math.sign(ray.y);
        }
        paths.push({ color: tileColor(source), segments });
    }
    return paths;
}

// SAT against the player's swept rectangle prevents tunneling across thin beams.
export function laserHitsPlayer(segment, player, previous = player, tileSize = 64) {
    const ax = segment.x1 * tileSize, ay = segment.y1 * tileSize;
    const bx = segment.x2 * tileSize, by = segment.y2 * tileSize;
    const dx = player.x - previous.x, dy = player.y - previous.y;
    const axes = [[1, 0], [0, 1], [-(by - ay), bx - ax], [-dy, dx]];
    for (const [nx, ny] of axes) {
        if (Math.abs(nx) + Math.abs(ny) < EPS) continue;
        const beamMin = Math.min(ax * nx + ay * ny, bx * nx + by * ny);
        const beamMax = Math.max(ax * nx + ay * ny, bx * nx + by * ny);
        const center = (previous.x + player.w / 2) * nx + (previous.y + player.h / 2) * ny;
        const radius = Math.abs(nx) * player.w / 2 + Math.abs(ny) * player.h / 2 + LASER_WIDTH / 2 * Math.hypot(nx, ny);
        const movement = dx * nx + dy * ny;
        if (beamMax < center - radius + Math.min(0, movement) || beamMin > center + radius + Math.max(0, movement)) return false;
    }
    return true;
}

export function drawLaserPaths(ctx, paths, tileSize, offsetX = 0, offsetY = 0) {
    ctx.save();
    ctx.lineCap = 'butt';
    for (const path of paths) {
        if (!path.segments.length) continue;
        ctx.beginPath();
        for (const s of path.segments) {
            ctx.moveTo(offsetX + s.x1 * tileSize, offsetY + s.y1 * tileSize);
            ctx.lineTo(offsetX + s.x2 * tileSize, offsetY + s.y2 * tileSize);
        }
        const alpha = ctx.globalAlpha;
        ctx.strokeStyle = path.color;
        ctx.globalAlpha = alpha * 0.16;
        ctx.lineWidth = tileSize * 0.16;
        ctx.stroke();
        ctx.globalAlpha = alpha;
        ctx.lineWidth = tileSize * LASER_WIDTH / 64;
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.globalAlpha = alpha * 0.85;
        ctx.lineWidth = tileSize * 0.018;
        ctx.stroke();
        ctx.globalAlpha = alpha;
    }
    ctx.restore();
}

export function drawOpticalTile(ctx, x, y, size, color, type, direction) {
    ctx.save();
    ctx.translate(x + size / 2, y + size / 2);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(1, size * 0.035);
    if (type === 'mirror') {
        ctx.lineWidth = Math.max(2, size * 0.065);
        const angle = direction * Math.PI / 8;
        const reach = size * 0.48 / Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle)));
        ctx.rotate(angle);
        ctx.globalAlpha *= 0.18;
        ctx.fillRect(-reach, -size * 0.085, reach * 2, size * 0.17);
        ctx.globalAlpha /= 0.18;
        ctx.beginPath();
        ctx.moveTo(-reach, 0); ctx.lineTo(reach, 0); ctx.stroke();
        ctx.fillRect(-reach, -size * 0.085, size * 0.05, size * 0.17);
        ctx.fillRect(reach - size * 0.05, -size * 0.085, size * 0.05, size * 0.17);
    } else {
        ctx.globalAlpha *= 0.18;
        ctx.fillRect(-size * 0.4, -size * 0.4, size * 0.8, size * 0.8);
        ctx.globalAlpha /= 0.18;
        ctx.strokeRect(-size * 0.38, -size * 0.38, size * 0.76, size * 0.76);
        ctx.rotate(direction * Math.PI / 4 - Math.PI / 2);
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.15, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(size * 0.1, -size * 0.13); ctx.lineTo(size * 0.34, 0);
        ctx.lineTo(size * 0.1, size * 0.13); ctx.stroke();
    }
    ctx.restore();
}

export function createLaserPreview() {
    let signature, parsed;
    const paths = new Map();
    return (map, layer) => {
        const next = JSON.stringify([map.color, map.object, map.direction]);
        if (next !== signature) {
            signature = next;
            parsed = opticsMap(map);
            paths.clear();
        }
        if (!paths.has(layer)) paths.set(layer, traceLasers(parsed, layer));
        return paths.get(layer);
    };
}
