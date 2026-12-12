const FRAMES = {
    0: { gx: 0, gy: -1, rx: -1, ry: 0, angle: Math.PI },
    2: { gx: 1, gy: 0, rx: 0, ry: -1, angle: Math.PI / 2 },
    4: { gx: 0, gy: 1, rx: 1, ry: 0, angle: 0 },
    6: { gx: -1, gy: 0, rx: 0, ry: 1, angle: -Math.PI / 2 }
};
export const gravityFrame = (direction = 4) => FRAMES[direction] || FRAMES[4];
export function bodyGravityFrame(body) {
    if (!Number.isFinite(body.gravityAngle)) return gravityFrame(body.gravityDirection);
    const angle = body.gravityAngle;
    const quarter = Math.round(angle / (Math.PI / 2));
    if (Math.abs(angle - quarter * Math.PI / 2) < 1e-10) return { ...gravityFrame(((4 - quarter * 2) % 8 + 8) % 8), angle };
    return { gx: Math.sin(angle), gy: Math.cos(angle), rx: Math.cos(angle), ry: -Math.sin(angle), angle };
}
export function collisionGravityDirection(body) {
    return Number.isFinite(body.gravityAngle) ? ((4 - Math.round(body.gravityAngle / (Math.PI / 2)) * 2) % 8 + 8) % 8 : body.gravityDirection ?? 4;
}
export function toGravityVector(x, y, direction = 4) {
    const f = gravityFrame(direction);
    return { x: x * f.rx + y * f.ry, y: x * f.gx + y * f.gy };
}
export function fromGravityVector(x, y, direction = 4) {
    const f = gravityFrame(direction);
    return { x: x * f.rx + y * f.gx, y: x * f.ry + y * f.gy };
}
const normals = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
function transformRect(rect, direction, inverse) {
    const convert = inverse ? fromGravityVector : toGravityVector;
    const f = gravityFrame(direction);
    const center = convert(rect.x + rect.w / 2, rect.y + rect.h / 2, direction);
    const w = Math.abs(f.rx) * rect.w + Math.abs(f.ry) * rect.h;
    const h = Math.abs(f.gx) * rect.w + Math.abs(f.gy) * rect.h;
    const out = { ...rect, x: center.x - w / 2, y: center.y - h / 2, w, h };
    if (Number.isFinite(rect.vx) && Number.isFinite(rect.vy)) {
        const v = convert(rect.vx, rect.vy, direction); out.vx = v.x; out.vy = v.y;
    }
    if (Number.isFinite(rect.previousX) || Number.isFinite(rect.previousY)) {
        const p = convert((rect.previousX ?? rect.x) + rect.w / 2, (rect.previousY ?? rect.y) + rect.h / 2, direction);
        out.previousX = p.x - w / 2; out.previousY = p.y - h / 2;
    }
    if (rect.faces) {
        out.faces = {};
        for (const [name, [x, y]] of Object.entries(normals)) {
            const n = convert(x, y, direction);
            const face = Object.keys(normals).find(key => normals[key][0] === n.x && normals[key][1] === n.y);
            out.faces[face] = rect.faces[name];
        }
    }
    return out;
}
export const toGravityRect = (rect, direction = 4) => transformRect(rect, direction, false);
export const fromGravityRect = (rect, direction = 4) => transformRect(rect, direction, true);
export function isGravitySupport(body, solid) {
    const direction = collisionGravityDirection(body);
    const p = toGravityRect(body, direction), b = toGravityRect(solid, direction);
    return Math.min(p.x + p.w, b.x + b.w) - Math.max(p.x, b.x) > 1e-8 && Math.abs(p.y + p.h - b.y) < 1e-7;
}
// Sweep the body's full width along gravity and stop at the nearest solid face.
export function teleportToGravitySurface(body, solids) {
    const direction = collisionGravityDirection(body);
    const p = toGravityRect(body, direction);
    let nearest = null;
    for (const solid of solids) {
        const wall = toGravityRect(solid, direction);
        if (wall.faces?.top === false) continue;
        if (Math.min(p.x + p.w, wall.x + wall.w) - Math.max(p.x, wall.x) <= 1e-8) continue;
        const distance = wall.y - (p.y + p.h);
        if (distance < -1e-7 || nearest && distance >= nearest.distance) continue;
        nearest = { distance: Math.max(0, distance), surface: solid };
    }
    if (!nearest) return null;
    const target = fromGravityRect({ x: p.x, y: p.y + nearest.distance, w: p.w, h: p.h }, direction);
    body.x = target.x; body.y = target.y;
    return nearest;
}

export class GravityControllers {
    constructor(map, tileSize = 64) {
        this.tiles = map.flatMap((row, y) => row.flatMap((tile, x) => tile.type === 'gravityController'
            ? [{ ...tile, x: x * tileSize, y: y * tileSize, w: tileSize, h: tileSize }] : []));
        this.contacts = new WeakMap();
    }
    reset() { this.contacts = new WeakMap(); }
    apply(body, layer) {
        const touching = this.tiles.filter(t => {
            if (!t[layer]) return false;
            const insetX = t.w * .1, insetY = t.h * .1;
            return Math.min(body.x + body.w, t.x + t.w - insetX) - Math.max(body.x, t.x + insetX) >= -1e-7 &&
                Math.min(body.y + body.h, t.y + t.h - insetY) - Math.max(body.y, t.y + insetY) >= -1e-7;
        });
        const old = this.contacts.get(body) || new Set();
        this.contacts.set(body, new Set(touching));
        const entered = touching.find(tile => !old.has(tile));
        if (!entered) return false;
        body.setGravityDirection(entered.direction);
        return true;
    }
}
export function drawGravityController(ctx, x, y, size, color, direction = 4) {
    ctx.save(); ctx.shadowBlur = 0;
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * .16; ctx.fillStyle = color; ctx.fillRect(x, y, size, size);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, size * .035);
    ctx.setLineDash([size * .12, size * .08]);
    ctx.strokeRect(x + size * .05, y + size * .05, size * .9, size * .9);
    ctx.setLineDash([]);
    ctx.translate(x + size / 2, y + size / 2);
    ctx.rotate((direction - 4) * Math.PI / 4);
    ctx.lineWidth = Math.max(2, size * .07);
    ctx.beginPath(); ctx.moveTo(0, -size * .16); ctx.lineTo(0, size * .27);
    ctx.moveTo(-size * .15, size * .1); ctx.lineTo(0, size * .27); ctx.lineTo(size * .15, size * .1); ctx.stroke();
    ctx.restore();
}
