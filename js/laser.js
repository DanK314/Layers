// Legacy direction codes remain readable alongside the separate direction layer.
import { LASER_CODES, MIRROR_CODES, directionalTile } from './map-direction.js';
export { LASER_CODES, MIRROR_CODES } from './map-direction.js';
export const OPTICAL_CODES = LASER_CODES + MIRROR_CODES;
const EPS = 1e-8;
export const LASER_WIDTH = 4; // World pixels, including the lethal core.
const RGB = { '.': '', R: 'R', G: 'G', B: 'B', Y: 'RG', M: 'RB', C: 'GB', W: 'RGB' };

export function opticalTile(code, direction) {
    const tile = directionalTile(code, direction);
    return tile?.type === 'laser' || tile?.type === 'mirror' || tile?.type === 'pulse' || ['not', 'and', 'or', 'xor', 'lever', 'delay', 'prism', 'magnet', 'mirrorBox', 'gravityController'].includes(tile?.type) ? tile : null;
}

export function tileColor(tile) {
    return `#${tile.R ? 'FF' : '00'}${tile.G ? 'FF' : '00'}${tile.B ? 'FF' : '00'}`;
}

export function opticsMap(map) {
    return map.object.map((row, y) => row.map((code, x) => {
        const channels = RGB[map.color[y][x]] || '';
        return { R: channels.includes('R'), G: channels.includes('G'), B: channels.includes('B'),
            ...(opticalTile(code, map.direction?.[y][x]) || { type: code === 'B' ? 'laserBox' : code === 'J' ? 'diamagneticBox' : code === 'K' ? 'diamagnetic' : code === '#' ? 'block' : code === 'Z' ? 'zeroGravityBox' : code === 'I' ? 'ironBox' : code === 'E' ? 'neon' : code === 'T' ? 'lightBlock' : undefined }) };
    }));
}

function vector(direction) {
    const angle = direction * Math.PI / 4 - Math.PI / 2;
    return { x: Math.round(Math.cos(angle) * 1e10) / 1e10,
        y: Math.round(Math.sin(angle) * 1e10) / 1e10 };
}

// Cardinal gates receive on the rear face; diagonal gates receive on their two rear faces.
function receivesInput(direction, x, y, point, ray) {
    const forward = vector(direction);
    if (ray.x * forward.x + ray.y * forward.y <= EPS) return false;
    const rearX = forward.x > EPS ? Math.abs(point.x - x) < EPS : forward.x < -EPS ? Math.abs(point.x - x - 1) < EPS : false;
    const rearY = forward.y > EPS ? Math.abs(point.y - y) < EPS : forward.y < -EPS ? Math.abs(point.y - y - 1) < EPS : false;
    return rearX || rearY;
}

function gateInput(tile, x, y, point, ray) {
    if (tile.type === 'magnet') return `magnet:${x},${y}`;
    const id = `${x},${y}`;
    if (tile.type === 'not' || tile.type === 'delay') return receivesInput(tile.direction, x, y, point, ray) ? id : null;
    if (tile.type !== 'and' && tile.type !== 'or' && tile.type !== 'xor') return null;
    // The two side faces are separate inputs, perpendicular to the output.
    for (const [port, turn] of [['A', 2], ['B', 6]]) {
        if (receivesInput((tile.direction + turn) % 8, x, y, point, ray)) return `${id}:${port}`;
    }
    return null;
}

function prismOutputs(tile, x, y, point, ray, incoming) {
    const forward = tile.direction;
    if (receivesInput(forward, x, y, point, ray)) return [(forward + 6) % 8, (forward + 2) % 8];
    if (receivesInput((forward + 2) % 8, x, y, point, ray) ||
        receivesInput((forward + 6) % 8, x, y, point, ray)) return [(forward + 4) % 8, incoming];
    return [];
}

// Mirror angle is its surface, clockwise from horizontal, in 22.5 degree steps.
export function reflectedDirection(direction, mirror) {
    return ((mirror - direction + 4) % 8 + 8) % 8;
}

// Trace against real mirror surfaces, including off-center hits after shallow turns.
// Grid traversal visits both neighboring cells at diagonal corners (no corner gaps).
export function traceLasers(map, layer, emitter = null, blockers = null) {
    const height = map.length, width = map[0]?.length || 0;
    const boxes = (blockers ?? map.flatMap((row, y) => row.flatMap((tile, x) =>
        ['zeroGravityBox', 'diamagneticBox', 'mirrorBox', 'laserBox'].includes(tile.type) ? [{ ...tile, mirror: tile.type === 'mirrorBox', x, y, w: 1, h: 1 }] :
        tile.type === 'ironBox' ? [{ ...tile, x: x + .05, y: y + .05, w: .9, h: .9 }] : [])))
        .filter(box => box[layer]);
    const byCell = new Map();
    for (const box of boxes) {
        for (let y = Math.max(0, Math.floor(box.y)); y <= Math.min(height - 1, Math.floor(box.y + box.h)); y++) {
            for (let x = Math.max(0, Math.floor(box.x)); x <= Math.min(width - 1, Math.floor(box.x + box.w)); x++) {
                const key = `${x},${y}`;
                if (!byCell.has(key)) byCell.set(key, []);
                byCell.get(key).push(box);
            }
        }
    }
    const boxHit = (origin, ray, exit, x, y) => {
        let nearest = Infinity;
        for (const box of byCell.get(`${x},${y}`) || []) {
            if (box.mirror) continue;
            let enter = 0, leave = exit;
            for (const [axis, size] of [['x', 'w'], ['y', 'h']]) {
                if (Math.abs(ray[axis]) < EPS) {
                    if (origin[axis] < box[axis] - EPS || origin[axis] > box[axis] + box[size] + EPS) { leave = -1; break; }
                } else {
                    const a = (box[axis] - origin[axis]) / ray[axis];
                    const b = (box[axis] + box[size] - origin[axis]) / ray[axis];
                    enter = Math.max(enter, Math.min(a, b));
                    leave = Math.min(leave, Math.max(a, b));
                }
            }
            if (enter <= leave + EPS && leave >= -EPS) nearest = Math.min(nearest, Math.max(0, enter));
        }
        return nearest;
    };
    const movingMirrorHit = (origin, ray, exit, x, y) => {
        let hit = null;
        for (const box of byCell.get(`${x},${y}`) || []) {
            if (!box.mirror) continue;
            const angle = box.direction * Math.PI / 8;
            const mx = Math.cos(angle), my = Math.sin(angle);
            const denominator = ray.x * my - ray.y * mx;
            if (Math.abs(denominator) <= EPS) continue;
            const cx = box.x + box.w / 2 - origin.x, cy = box.y + box.h / 2 - origin.y;
            const distance = (cx * my - cy * mx) / denominator;
            if (distance <= EPS || distance > exit + EPS || hit && distance >= hit.distance) continue;
            const along = (origin.x + ray.x * distance - box.x - box.w / 2) * mx +
                (origin.y + ray.y * distance - box.y - box.h / 2) * my;
            const reach = .46 * Math.min(Math.abs(mx) < EPS ? Infinity : box.w / Math.abs(mx),
                Math.abs(my) < EPS ? Infinity : box.h / Math.abs(my));
            if (Math.abs(along) <= reach + EPS) hit = { distance, direction: box.direction };
        }
        return hit;
    };
    const paths = [];
    const tileAt = (x, y) => map[y]?.[x];
    const blocks = (x, y) => {
        const tile = tileAt(x, y);
        return tile?.[layer] && (tile.type === 'diamagnetic' || tile.type === 'block' || tile.type === 'laser' || tile.type === 'pulse' || ['not', 'and', 'or', 'xor', 'lever', 'delay', 'magnet'].includes(tile.type));
    };
    const sources = emitter ? [emitter] : map.flatMap((row, y) =>
        row.flatMap((tile, x) => tile.type === 'laser' && tile[layer] ? [{ x, y }] : []));
    for (const { x: sx, y: sy } of sources) {
        const source = map[sy][sx];
        if (!source[layer] || (emitter ? sx !== emitter.x || sy !== emitter.y : source.type !== 'laser')) continue;
        const ray = vector(source.direction);
        const edge = 0.5 / Math.max(Math.abs(ray.x), Math.abs(ray.y));
        const start = { x: sx + 0.5 + ray.x * edge, y: sy + 0.5 + ray.y * edge };
        const segments = [];
        const inputs = [];
        const cornerBlocked = (x, y, ray) => {
            let blocked = false;
            for (const [nx, ny] of [[x + Math.sign(ray.x), y], [x, y + Math.sign(ray.y)]]) {
                if (!blocks(nx, ny)) continue;
                blocked = true;
                if (tileAt(nx, ny).type === 'magnet') inputs.push(`magnet:${nx},${ny}`);
            }
            return blocked;
        };
        const seen = new Set();
        // A diagonal emitter also cannot shoot through two touching block corners.
        if (ray.x && ray.y && cornerBlocked(sx, sy, ray)) {
            paths.push(inputs.length ? { color: tileColor(source), segments, inputs } : { color: tileColor(source), segments });
            continue;
        }
        const branches = [{ origin: start, direction: source.direction,
            x: Math.floor(start.x + ray.x * EPS), y: Math.floor(start.y + ray.y * EPS), ignorePrism: null }];
        while (branches.length) {
            let { origin, direction, x, y, ignorePrism } = branches.pop();
            let ray = vector(direction);
            let lastSegment = null;
            const add = point => {
                if (Math.hypot(point.x - origin.x, point.y - origin.y) > EPS) {
                    const last = lastSegment;
                    if (last) {
                        const dx = point.x - origin.x, dy = point.y - origin.y;
                        const lx = last.x2 - last.x1, ly = last.y2 - last.y1;
                        if (Math.abs(lx * dy - ly * dx) < EPS && lx * dx + ly * dy > 0) {
                            last.x2 = point.x; last.y2 = point.y;
                            return;
                        }
                    }
                    segments.push(lastSegment = { x1: origin.x, y1: origin.y, x2: point.x, y2: point.y });
                }
            };
            while (x >= 0 && y >= 0 && x < width && y < height) {
                // Numerical guard only: never truncate a legitimate path by reflection count.
                const state = `${x},${y},${direction},${origin.x.toFixed(8)},${origin.y.toFixed(8)},${ignorePrism === `${x},${y}`}`;
                if (seen.has(state)) break;
                seen.add(state);
                if (blocks(x, y)) {
                    const target = tileAt(x, y);
                    const port = gateInput(target, x, y, origin, ray);
                    if (port) inputs.push(port);
                    add(origin);
                    break;
                }
                const tx = ray.x > EPS ? (x + 1 - origin.x) / ray.x : ray.x < -EPS ? (x - origin.x) / ray.x : Infinity;
                const ty = ray.y > EPS ? (y + 1 - origin.y) / ray.y : ray.y < -EPS ? (y - origin.y) / ray.y : Infinity;
                const exit = Math.min(tx, ty);
                const obstacleDistance = boxHit(origin, ray, exit, x, y);
                // Stop at the actual moving 0.9-tile body, before mirrors or gates.
                if (obstacleDistance <= EPS) {
                    add({ x: origin.x + ray.x * obstacleDistance, y: origin.y + ray.y * obstacleDistance });
                    break;
                }
                const movingMirror = movingMirrorHit(origin, ray, exit, x, y);
                const opticalDistance = Math.min(obstacleDistance, movingMirror?.distance ?? Infinity);
                const tile = tileAt(x, y);
                if (tile?.type === 'prism' && tile[layer] && ignorePrism !== `${x},${y}`) {
                    const outputs = prismOutputs(tile, x, y, origin, ray, direction);
                    // The fourth, closed face absorbs light at the tile boundary.
                    if (!outputs.length) { add(origin); break; }
                    const distance = (x + 0.5 - origin.x) * ray.x + (y + 0.5 - origin.y) * ray.y;
                    if (distance > EPS && distance <= exit + EPS && distance < opticalDistance - EPS) {
                        const hit = { x: origin.x + ray.x * distance, y: origin.y + ray.y * distance };
                        add(hit);
                        if (Math.abs(distance - tx) < EPS && Math.abs(distance - ty) < EPS &&
                            cornerBlocked(x, y, ray)) break;
                        for (const outgoing of outputs) {
                            const vectorOut = vector(outgoing);
                            branches.push({ origin: hit, direction: outgoing,
                                x: Math.floor(hit.x + vectorOut.x * EPS), y: Math.floor(hit.y + vectorOut.y * EPS),
                                ignorePrism: `${x},${y}` });
                        }
                        break;
                    }
                }
                if (tile?.type === 'mirror' && tile[layer]) {
                    const angle = tile.direction * Math.PI / 8;
                    const mx = Math.cos(angle), my = Math.sin(angle);
                    const denominator = ray.x * my - ray.y * mx;
                    if (Math.abs(denominator) > EPS) {
                        const cx = x + 0.5 - origin.x, cy = y + 0.5 - origin.y;
                        const distance = (cx * my - cy * mx) / denominator;
                        if (distance > EPS && distance <= exit + EPS && distance < opticalDistance - EPS) {
                            const hit = { x: origin.x + ray.x * distance, y: origin.y + ray.y * distance };
                            add(hit);
                            if (Math.abs(distance - tx) < EPS && Math.abs(distance - ty) < EPS &&
                                cornerBlocked(x, y, ray)) break;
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
                if (movingMirror && movingMirror.distance < obstacleDistance - EPS) {
                    const distance = movingMirror.distance;
                    const hit = { x: origin.x + ray.x * distance, y: origin.y + ray.y * distance };
                    add(hit);
                    if (Math.abs(distance - tx) < EPS && Math.abs(distance - ty) < EPS &&
                        cornerBlocked(x, y, ray)) break;
                    origin = hit;
                    direction = reflectedDirection(direction, movingMirror.direction);
                    ray = vector(direction);
                    x = Math.floor(origin.x + ray.x * EPS);
                    y = Math.floor(origin.y + ray.y * EPS);
                    continue;
                }
                if (obstacleDistance <= exit + EPS) {
                    add({ x: origin.x + ray.x * obstacleDistance, y: origin.y + ray.y * obstacleDistance });
                    break;
                }
                const point = { x: origin.x + ray.x * exit, y: origin.y + ray.y * exit };
                add(point);
                const crossX = Math.abs(tx - exit) < EPS, crossY = Math.abs(ty - exit) < EPS;
                if (crossX && crossY && cornerBlocked(x, y, ray)) break;
                origin = point;
                if (crossX) x += Math.sign(ray.x);
                if (crossY) y += Math.sign(ray.y);
                if (ignorePrism !== `${x},${y}`) ignorePrism = null;
            }
        }
        paths.push(inputs.length ? { color: tileColor(source), segments, inputs } : { color: tileColor(source), segments });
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

function drawCircuitFrame(ctx, size, inset = 0.4) {
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * 0.25; // 75% transparent; ports and symbols keep their contrast.
    ctx.strokeRect(-size * inset, -size * inset, size * inset * 2, size * inset * 2);
    ctx.globalAlpha = alpha;
}

export function drawOpticalTile(ctx, x, y, size, color, type, direction, enabled = false, progress = null) {
    ctx.save();
    ctx.translate(x + size / 2, y + size / 2);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(1, size * 0.035);
    if (type === 'prism') {
        ctx.rotate(direction * Math.PI / 4 - Math.PI / 2);
        const alpha = ctx.globalAlpha;
        ctx.beginPath();
        ctx.moveTo(-size * 0.34, -size * 0.34);
        ctx.lineTo(size * 0.34, 0); ctx.lineTo(-size * 0.34, size * 0.34);
        ctx.closePath();
        ctx.globalAlpha = alpha * 0.12; ctx.fill();
        ctx.globalAlpha = alpha * 0.25; ctx.stroke();
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.moveTo(-size * 0.4, 0); ctx.lineTo(0, 0);
        ctx.lineTo(0, -size * 0.36);
        ctx.moveTo(0, 0); ctx.lineTo(0, size * 0.36);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-size * 0.25, -size * 0.07); ctx.lineTo(-size * 0.15, 0); ctx.lineTo(-size * 0.25, size * 0.07);
        for (const side of [-1, 1]) {
            ctx.moveTo(-size * 0.07, side * size * 0.27); ctx.lineTo(0, side * size * 0.36); ctx.lineTo(size * 0.07, side * size * 0.27);
        }
        ctx.stroke();
        ctx.lineWidth = Math.max(2, size * 0.07);
        ctx.beginPath(); ctx.moveTo(size * 0.4, -size * 0.2); ctx.lineTo(size * 0.4, size * 0.2); ctx.stroke();
    } else if (type === 'mirror') {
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
    } else if (type === 'delay') {
        const alpha = ctx.globalAlpha;
        ctx.globalAlpha = alpha * 0.12;
        ctx.fillRect(-size * 0.4, -size * 0.4, size * 0.8, size * 0.8);
        ctx.globalAlpha = alpha;
        drawCircuitFrame(ctx, size);
        ctx.rotate(direction * Math.PI / 4 - Math.PI / 2);
        // Local +X is the output, so the gauge fills from input to output in every orientation.
        ctx.strokeRect(-size * 0.27, -size * 0.065, size * 0.54, size * 0.13);
        const fill = progress === null ? (enabled ? 1 : 0) : progress;
        if (fill > 0) ctx.fillRect(-size * 0.27, -size * 0.065, size * 0.54 * fill, size * 0.13);
        ctx.lineWidth = Math.max(2, size * 0.05);
        ctx.beginPath();
        ctx.moveTo(-size * 0.4, -size * 0.17); ctx.lineTo(-size * 0.4, size * 0.17);
        ctx.moveTo(size * 0.31, -size * 0.08); ctx.lineTo(size * 0.46, 0); ctx.lineTo(size * 0.31, size * 0.08);
        ctx.stroke();
    } else if (type === 'and' || type === 'or' || type === 'xor') {
        const alpha = ctx.globalAlpha;
        ctx.globalAlpha = alpha * (enabled ? 0.25 : 0.1);
        ctx.fillRect(-size * 0.4, -size * 0.4, size * 0.8, size * 0.8);
        ctx.globalAlpha = alpha;
        drawCircuitFrame(ctx, size);
        ctx.rotate(direction * Math.PI / 4 - Math.PI / 2);
        ctx.beginPath();
        if (type === 'and') {
            ctx.moveTo(-size * 0.22, -size * 0.2);
            ctx.lineTo(0, -size * 0.2);
            ctx.bezierCurveTo(size * 0.3, -size * 0.2, size * 0.3, size * 0.2, 0, size * 0.2);
            ctx.lineTo(-size * 0.22, size * 0.2);
        } else {
            ctx.moveTo(-size * 0.26, -size * 0.21);
            ctx.quadraticCurveTo(size * 0.03, -size * 0.23, size * 0.26, 0);
            ctx.quadraticCurveTo(size * 0.03, size * 0.23, -size * 0.26, size * 0.21);
            ctx.quadraticCurveTo(-size * 0.08, 0, -size * 0.26, -size * 0.21);
        }
        ctx.closePath(); ctx.stroke();
        if (type === 'xor') {
            ctx.beginPath();
            ctx.moveTo(-size * 0.34, -size * 0.21);
            ctx.quadraticCurveTo(-size * 0.16, 0, -size * 0.34, size * 0.21);
            ctx.stroke();
        }
        ctx.lineWidth = Math.max(2, size * 0.055);
        ctx.beginPath();
        for (const side of [-1, 1]) {
            ctx.moveTo(-size * 0.17, side * size * 0.4); ctx.lineTo(size * 0.11, side * size * 0.4);
            ctx.moveTo(-size * 0.03, side * size * 0.4); ctx.lineTo(-size * 0.03, side * size * 0.22);
        }
        ctx.stroke();
        ctx.lineWidth = Math.max(1, size * 0.035);
        ctx.beginPath();
        ctx.moveTo(size * 0.22, 0); ctx.lineTo(size * 0.46, 0);
        ctx.moveTo(size * 0.36, -size * 0.08); ctx.lineTo(size * 0.46, 0); ctx.lineTo(size * 0.36, size * 0.08);
        ctx.stroke();
        ctx.beginPath(); ctx.arc(size * 0.27, 0, size * 0.045, 0, Math.PI * 2);
        if (enabled) ctx.fillStyle = '#ffffff';
        ctx.fill();
    } else if (type === 'lever') {
        const alpha = ctx.globalAlpha;
        ctx.globalAlpha = alpha * 0.12;
        ctx.fillRect(-size * 0.4, -size * 0.4, size * 0.8, size * 0.8);
        ctx.globalAlpha = alpha;
        drawCircuitFrame(ctx, size);
        ctx.lineWidth = Math.max(2, size * 0.05);
        ctx.beginPath();
        ctx.moveTo(-size * 0.3, -size * 0.45); ctx.lineTo(size * 0.3, -size * 0.45);
        ctx.moveTo(0, size * 0.15); ctx.lineTo(size * (enabled ? 0.18 : -0.18), -size * 0.16);
        ctx.stroke();
        ctx.beginPath(); ctx.arc(size * (enabled ? 0.18 : -0.18), -size * 0.16, size * 0.07, 0, Math.PI * 2);
        if (enabled) ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.rotate(direction * Math.PI / 4 - Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(size * 0.3, -size * 0.08); ctx.lineTo(size * 0.44, 0); ctx.lineTo(size * 0.3, size * 0.08);
        ctx.stroke();
    } else if (type === 'not') {
        const alpha = ctx.globalAlpha;
        ctx.globalAlpha = alpha * 0.12;
        ctx.fillRect(-size * 0.4, -size * 0.4, size * 0.8, size * 0.8);
        ctx.globalAlpha = alpha;
        drawCircuitFrame(ctx, size);
        ctx.rotate(direction * Math.PI / 4 - Math.PI / 2);
        // Rear receiver, NOT triangle and output bubble distinguish the two ports.
        ctx.lineWidth = Math.max(2, size * 0.055);
        ctx.beginPath();
        ctx.moveTo(-size * 0.4, -size * 0.19); ctx.lineTo(-size * 0.4, size * 0.19);
        ctx.moveTo(-size * 0.4, 0); ctx.lineTo(-size * 0.22, 0);
        ctx.stroke();
        ctx.lineWidth = Math.max(1, size * 0.035);
        ctx.beginPath();
        ctx.moveTo(-size * 0.22, -size * 0.2);
        ctx.lineTo(size * 0.12, 0); ctx.lineTo(-size * 0.22, size * 0.2);
        ctx.closePath(); ctx.stroke();
        ctx.beginPath(); ctx.arc(size * 0.2, 0, size * 0.07, 0, Math.PI * 2); ctx.stroke();
        if (enabled) { ctx.fillStyle = '#ffffff'; ctx.fill(); }
        ctx.beginPath();
        ctx.moveTo(size * 0.27, 0); ctx.lineTo(size * 0.46, 0);
        ctx.moveTo(size * 0.37, -size * 0.08); ctx.lineTo(size * 0.46, 0); ctx.lineTo(size * 0.37, size * 0.08);
        ctx.stroke();
    } else {
        if (type === 'pulse') {
            const opacity = enabled ? 0.35 : 0.12;
            ctx.globalAlpha *= opacity;
            ctx.fillRect(-size / 2, -size / 2, size, size);
            ctx.globalAlpha /= opacity;
            ctx.fillStyle = enabled ? '#ffffff' : color;
            ctx.fillRect(-size * 0.4, -size * 0.47, size * 0.8, size * 0.07);
            ctx.fillStyle = color;
        }
        ctx.globalAlpha *= 0.18;
        ctx.fillRect(-size * 0.4, -size * 0.4, size * 0.8, size * 0.8);
        ctx.globalAlpha /= 0.18;
        drawCircuitFrame(ctx, size, 0.38);
        ctx.rotate(direction * Math.PI / 4 - Math.PI / 2);
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.15, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(size * 0.1, -size * 0.13); ctx.lineTo(size * 0.34, 0);
        ctx.lineTo(size * 0.1, size * 0.13); ctx.stroke();
    }
    ctx.restore();
}

export const LASER_DELAY = 0.1;
const NO_PULSES = [];
const CHANNELS = ['R', 'G', 'B'];

export class LaserCircuit {
    constructor(map, activeLayer = null) {
        // A running game has one active world; delay memory survives changing that world.
        this.activeLayer = activeLayer;
        this.map = map;
        this.blockers = null;
        this.paths = { R: [], G: [], B: [] };
        this.layers = this.traceLayers();
        this.reset();
    }

    traceLayers() {
        const map = this.map;
        return Object.fromEntries(CHANNELS.map(layer => {
            const gates = new Map();
            for (let y = 0; y < map.length; y++) for (let x = 0; x < map[y].length; x++) {
                const tile = map[y][x];
                if (!['not', 'and', 'or', 'xor', 'delay'].includes(tile.type) || !tile[layer]) continue;
                const id = `${x},${y}`;
                gates.set(id, { id, type: tile.type, paths: traceLasers(map, layer, { x, y }, this.blockers),
                    ports: tile.type === 'not' || tile.type === 'delay' ? [id] : [`${id}:A`, `${id}:B`], incoming: [] });
            }
            for (const gate of gates.values()) {
                for (const port of gate.paths.flatMap(path => path.inputs || [])) {
                    const target = port.split(':')[0];
                    if (gates.has(target)) gates.get(target).incoming.push({ source: gate.id, port });
                }
            }
            return [layer, { gates, base: traceLasers(map, layer, null, this.blockers) }];
        }));
    }

    setBlockers(blockers) {
        const signature = JSON.stringify(blockers);
        if (signature === this.blockerSignature) return;
        this.blockerSignature = signature;
        this.blockers = blockers;
        this.layers = this.traceLayers();
        this.previousPulses = {};
    }

    reset() {
        this.states = { R: new Map(), G: new Map(), B: new Map() };
        this.sharedStates = new Map();
        this.previousPulses = {};
        this.feedback = {};
        this.time = 0;
        this.currentSources = {};
        this.sharedDelays = new Map();
        this.delays = Object.fromEntries(CHANNELS.map(layer => [layer, new Map(
            [...this.layers[layer].gates.values()].filter(gate => gate.type === 'delay')
                .map(gate => {
                    let delay = this.activeLayer === null ? null : this.sharedDelays.get(gate.id);
                    if (!delay) {
                        delay = { input: false, output: false, events: [] };
                        if (this.activeLayer !== null) this.sharedDelays.set(gate.id, delay);
                    }
                    return [gate.id, delay];
                })
        )]));
        this.solve();
    }

    setActiveLayer(layer, sources = this.currentSources) {
        if (!CHANNELS.includes(layer) || layer === this.activeLayer) return;
        this.activeLayer = layer;
        this.currentSources = sources;
        this.solve(this.currentSources, true);
    }

    update(sources = {}, deltaTime = 0) {
        const target = this.time + (Number.isFinite(deltaTime) ? Math.max(0, deltaTime) : 0);
        // Process edges at their exact due times, including several delay blocks in one frame.
        while (true) {
            let due = Infinity;
            for (const layer of CHANNELS) for (const delay of this.delays[layer].values()) {
                if (delay.events.length) due = Math.min(due, delay.events[0].due);
            }
            if (due > target + EPS) break;
            this.time = due;
            for (const layer of CHANNELS) for (const delay of this.delays[layer].values()) {
                while (delay.events.length && delay.events[0].due <= due + EPS) delay.output = delay.events.shift().value;
            }
            this.solve(this.currentSources, true);
        }
        this.time = Math.max(this.time, target);
        this.currentSources = sources;
        this.solve(sources);
    }

    solve(pulses = {}, force = false) {
        for (const layer of CHANNELS) {
            // A game advances one physical circuit in the active world. Gates
            // retain their memory when their color also exists in another layer.
            if (this.activeLayer !== null && layer !== this.activeLayer) continue;
            const extra = pulses[layer] || NO_PULSES;
            if (!force && this.previousPulses[layer] === extra && !this.feedback[layer]) continue;
            this.previousPulses[layer] = extra;
            const { gates, base } = this.layers[layer];
            const external = [...base, ...extra];
            const lit = new Set(external.flatMap(path => path.inputs || []));
            const evaluate = (gate, state) => {
                const inputs = gate.ports.map(port => lit.has(port) || gate.incoming.some(edge => edge.port === port && state.get(edge.source)));
                return gate.type === 'not' ? !inputs[0] : gate.type === 'and' ? inputs.every(Boolean) : gate.type === 'xor' ? inputs[0] !== inputs[1] : inputs.some(Boolean);
            };
            const forced = new Map(), pending = new Map(), dependents = new Map();
            for (const gate of gates.values()) {
                // Known external inputs and unwired ports can determine a gate before its dependencies.
                const fixed = gate.ports.map(port => lit.has(port) ? true : gate.incoming.some(edge => edge.port === port) ? null : false);
                let value = gate.type === 'delay' ? this.delays[layer].get(gate.id).output : null;
                if (gate.type === 'not' && fixed[0] !== null) value = !fixed[0];
                if (gate.type === 'and' && fixed.includes(false)) value = false;
                if (gate.type === 'and' && fixed.every(v => v === true)) value = true;
                if (gate.type === 'or' && fixed.includes(true)) value = true;
                if (gate.type === 'or' && fixed.every(v => v === false)) value = false;
                if (gate.type === 'xor' && fixed.every(v => v !== null)) value = fixed[0] !== fixed[1];
                if (value !== null) forced.set(gate.id, value);
                const dependencies = new Set(value !== null ? [] : gate.incoming.filter(edge => !lit.has(edge.port)).map(edge => edge.source));
                pending.set(gate.id, dependencies);
                for (const source of dependencies) {
                    if (!dependents.has(source)) dependents.set(source, []);
                    dependents.get(source).push(gate.id);
                }
            }
            const queue = [...pending].filter(([, dependencies]) => dependencies.size === 0).map(([id]) => id);
            const next = new Map();
            // Every feed-forward chain settles in the same update.
            for (let cursor = 0; cursor < queue.length; cursor++) {
                const id = queue[cursor], gate = gates.get(id);
                next.set(id, forced.has(id) ? forced.get(id) : evaluate(gate, next));
                for (const target of dependents.get(id) || []) {
                    const dependencies = pending.get(target);
                    dependencies.delete(id);
                    if (dependencies.size === 0) queue.push(target);
                }
            }
            this.feedback[layer] = next.size !== gates.size;
            const memory = this.activeLayer === null ? this.states[layer] : this.sharedStates;
            const previous = new Map([...gates.values()].map(gate => [gate.id, memory.get(gate.id) ?? gate.type === 'not']));
            for (const [id, value] of next) previous.set(id, value);
            // Feedback uses each freshly computed output immediately, rather
            // than switching every gate from the same stale snapshot.
            for (const gate of gates.values()) if (!next.has(gate.id)) {
                const value = evaluate(gate, previous);
                next.set(gate.id, value);
                previous.set(gate.id, value);
            }
            for (const gate of gates.values()) {
                if (gate.type !== 'delay') continue;
                if (this.activeLayer !== null && layer !== this.activeLayer) continue;
                const delay = this.delays[layer].get(gate.id);
                const input = lit.has(gate.id) || gate.incoming.some(edge => next.get(edge.source));
                if (input !== delay.input) {
                    delay.input = input;
                    delay.events.push({ due: this.time + LASER_DELAY, value: input });
                }
            }
            this.states[layer] = next;
            if (this.activeLayer !== null) for (const [id, value] of next) this.sharedStates.set(id, value);
            this.paths[layer] = [...external, ...[...gates.values()].filter(gate => next.get(gate.id)).flatMap(gate => gate.paths)];
        }
        // A colored delay that disappears also loses its input, while its timer keeps running.
        if (this.activeLayer !== null) for (const [id, delay] of this.sharedDelays) {
            if (!this.delays[this.activeLayer].has(id) && delay.input) {
                delay.input = false;
                delay.events.push({ due: this.time + LASER_DELAY, value: false });
            }
        }
    }

    delayProgress(x, y, layer) {
        const event = this.delays[layer].get(`${x},${y}`)?.events[0];
        return event ? Math.max(0, Math.min(1, 1 - (event.due - this.time) / LASER_DELAY)) : null;
    }

    isEnabled(x, y, layer) {
        return this.states[layer].get(`${x},${y}`) || false;
    }
}

export function createLaserPreview() {
    let signature, parsed;
    const paths = new Map();
    return (map, layer) => {
        const next = JSON.stringify([map.color, map.object, map.direction]);
        if (next !== signature) {
            signature = next;
            parsed = new LaserCircuit(opticsMap(map));
            paths.clear();
        }
        if (!paths.has(layer)) paths.set(layer, parsed.paths[layer]);
        return paths.get(layer);
    };
}
