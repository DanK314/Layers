import { IronBox } from './iron-box.js';

export const MAGNET_LINE_WIDTH = 1; // One tile wide, with no forward distance limit.
export const MAGNET_STRENGTH = 12000;

export function magnetPowered(paths, x, y) {
    return paths.some(path => path.inputs?.includes(`magnet:${x},${y}`));
}

export function magnetReach(magnet, layer, shields, tileSize = 64) {
    const angle = magnet.direction * Math.PI / 4 - Math.PI / 2;
    const nx = Math.cos(angle), ny = Math.sin(angle), half = tileSize * MAGNET_LINE_WIDTH / 2;
    let reach = Infinity;
    for (const shield of shields) {
        if (!shield[layer]) continue;
        let polygon = [[shield.x, shield.y], [shield.x + shield.w, shield.y],
            [shield.x + shield.w, shield.y + shield.h], [shield.x, shield.y + shield.h]].map(([x, y]) => {
            const dx = x - magnet.x - tileSize / 2, dy = y - magnet.y - tileSize / 2;
            return [dx * nx + dy * ny, -dx * ny + dy * nx];
        });
        // Clip the shield to the one-tile strip, including diagonal directions.
        for (const sign of [-1, 1]) {
            const clipped = [];
            for (let i = 0; i < polygon.length; i++) {
                const a = polygon[i], b = polygon[(i + 1) % polygon.length];
                const insideA = sign * a[1] <= half, insideB = sign * b[1] <= half;
                if (insideA) clipped.push(a);
                if (insideA !== insideB) {
                    const t = (sign * half - a[1]) / (b[1] - a[1]);
                    clipped.push([a[0] + (b[0] - a[0]) * t, sign * half]);
                }
            }
            polygon = clipped;
        }
        const area = polygon.reduce((sum, a, i) => {
            const b = polygon[(i + 1) % polygon.length];
            return sum + a[0] * b[1] - b[0] * a[1];
        }, 0);
        if (Math.abs(area) < 1e-8 || Math.max(...polygon.map(point => point[0])) <= tileSize / 2) continue;
        reach = Math.min(reach, Math.max(tileSize / 2, Math.min(...polygon.map(point => point[0]))));
    }
    return reach;
}

export function applyMagnetForce(magnet, box, layer, dt, powered, tileSize = 64, shields = []) {
    if (!(box instanceof IronBox) || box.magneticShield || !box.isSolid(layer) || !magnet[layer]) return;
    const dx = box.x + box.w / 2 - magnet.x - tileSize / 2;
    const dy = box.y + box.h / 2 - magnet.y - tileSize / 2;
    const angle = magnet.direction * Math.PI / 4 - Math.PI / 2;
    const forwardX = Math.round(Math.cos(angle) * 1e10) / 1e10;
    const forwardY = Math.round(Math.sin(angle) * 1e10) / 1e10;
    const forward = dx * forwardX + dy * forwardY;
    const sideways = Math.abs(dx * forwardY - dy * forwardX);
    const boxHalfWidth = (Math.abs(forwardY) * box.w + Math.abs(forwardX) * box.h) / 2;
    if (forward <= 0 || sideways >= MAGNET_LINE_WIDTH * tileSize / 2 + boxHalfWidth - 1e-8) return;
    if (forward >= magnetReach(magnet, layer, shields, tileSize) - 1e-8) return;
    const polarity = powered ? -1 : 1;
    const nx = forwardX * polarity, ny = forwardY * polarity;
    const speed = box.vx * nx + box.vy * ny;
    const mass = box.mass ?? 1;
    const impulse = Math.max(0, Math.min((box.zeroGravity ? 3000 : MAGNET_STRENGTH / mass) * dt,
        (box.zeroGravity ? 240 : 900 / mass) - speed));
    box.vx += nx * impulse;
    box.vy += ny * impulse;
}

export function drawMagnet(ctx, x, y, size, color, direction, powered, showRange = false, reach = Infinity) {
    ctx.save();
    ctx.translate(x + size / 2, y + size / 2);
    ctx.rotate(direction * Math.PI / 4 - Math.PI / 2);
    ctx.shadowBlur = 0;
    if (showRange) {
        ctx.save();
        ctx.globalAlpha *= .12;
        const halfWidth = size * MAGNET_LINE_WIDTH / 2;
        const length = Math.min(reach, Math.hypot(x, y) + Math.hypot(ctx.canvas?.width || 0, ctx.canvas?.height || 0) + size);
        ctx.fillStyle = color;
        ctx.fillRect(size * .5, -halfWidth, length - size * .5, halfWidth * 2);
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(1, size * .035);
        ctx.setLineDash([size * .2, size * .15]);
        ctx.beginPath();
        ctx.moveTo(size * .5, -halfWidth); ctx.lineTo(length, -halfWidth);
        ctx.moveTo(size * .5, halfWidth); ctx.lineTo(length, halfWidth); ctx.stroke();
        ctx.restore();
    }
    ctx.fillStyle = '#101418';
    ctx.fillRect(-size * .46, -size * .46, size * .92, size * .92);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, size * .035);
    ctx.strokeRect(-size * .46, -size * .46, size * .92, size * .92);
    // Horseshoe opening and field chevron point along the selected direction.
    ctx.lineWidth = size * .13;
    ctx.beginPath();
    ctx.moveTo(size * .19, -size * .24); ctx.lineTo(-size * .23, -size * .24);
    ctx.lineTo(-size * .23, size * .24); ctx.lineTo(size * .19, size * .24); ctx.stroke();
    ctx.fillStyle = powered ? '#FFFFFF' : color;
    ctx.fillRect(size * .08, -size * .305, size * .14, size * .13);
    ctx.fillRect(size * .08, size * .175, size * .14, size * .13);
    const tip = powered ? .24 : .39, tail = powered ? .38 : .25;
    ctx.lineWidth = Math.max(1, size * .04);
    ctx.beginPath(); ctx.moveTo(size * tail, -size * .09);
    ctx.lineTo(size * tip, 0); ctx.lineTo(size * tail, size * .09); ctx.stroke();
    ctx.restore();
}
