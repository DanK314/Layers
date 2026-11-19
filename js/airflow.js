// Shared direction vectors and symbols for gameplay, drawing and editor controls.
export const AIRFLOW_DIRECTIONS = Object.freeze([
    { code: '0', label: 'Up', arrow: '↑', x: 0, y: -1 },
    { code: '1', label: 'Up right', arrow: '↗', x: Math.SQRT1_2, y: -Math.SQRT1_2 },
    { code: '2', label: 'Right', arrow: '→', x: 1, y: 0 },
    { code: '3', label: 'Down right', arrow: '↘', x: Math.SQRT1_2, y: Math.SQRT1_2 },
    { code: '4', label: 'Down', arrow: '↓', x: 0, y: 1 },
    { code: '5', label: 'Down left', arrow: '↙', x: -Math.SQRT1_2, y: Math.SQRT1_2 },
    { code: '6', label: 'Left', arrow: '←', x: -1, y: 0 },
    { code: '7', label: 'Up left', arrow: '↖', x: -Math.SQRT1_2, y: -Math.SQRT1_2 }
].map(Object.freeze));

export function airflowDirection(code) {
    return AIRFLOW_DIRECTIONS.find(direction => direction.code === code);
}

export function drawAirflow(ctx, x, y, size, color, code, time = 0) {
    const direction = airflowDirection(code);
    if (!direction) return;
    ctx.save();
    ctx.translate(x + size / 2, y + size / 2);
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * 0.06;
    ctx.fillStyle = color;
    ctx.fillRect(-size * 0.42, -size * 0.42, size * 0.84, size * 0.84);
    // Open corners mark the field without making it look like a solid block.
    ctx.globalAlpha = alpha * 0.3;
    ctx.lineWidth = Math.max(1, size * 0.018);
    ctx.beginPath();
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        ctx.moveTo(sx * size * 0.27, sy * size * 0.42);
        ctx.lineTo(sx * size * 0.42, sy * size * 0.42);
        ctx.lineTo(sx * size * 0.42, sy * size * 0.27);
    }
    ctx.stroke();

    ctx.rotate(Math.atan2(direction.y, direction.x));
    ctx.lineWidth = Math.max(1, size * 0.04);
    // Repeated chevrons read as a current even in the static editor preview.
    for (let i = 0; i < 3; i++) {
        const cx = (i - 1) * size * 0.18;
        ctx.globalAlpha = alpha * (0.3 + i * 0.3);
        ctx.beginPath();
        ctx.moveTo(cx - size * 0.08, -size * 0.14);
        ctx.lineTo(cx + size * 0.06, 0);
        ctx.lineTo(cx - size * 0.08, size * 0.14);
        ctx.stroke();
    }
    for (let i = 0; i < 4; i++) {
        const progress = (time * 0.85 + i * 0.27) % 1;
        const px = (progress - 0.5) * size * 0.56;
        const py = (i % 2 ? -1 : 1) * size * (0.23 + (i % 3) * 0.035);
        ctx.globalAlpha = alpha * Math.sin(progress * Math.PI) * 0.5;
        ctx.lineWidth = Math.max(1, size * 0.022);
        ctx.beginPath();
        ctx.moveTo(px - size * 0.09, py);
        ctx.lineTo(px + size * 0.03, py);
        ctx.stroke();
    }
    ctx.restore();
}

export class Airflow {
    static STRENGTH = 24000;
    static MAX_SPEED = 1600;
    w = 64;
    h = 64;

    constructor(ctx, x, y, color, rgb, direction) {
        Object.assign(this, { ctx, x, y, color, rgb, direction });
    }

    isActive(layer) { return Boolean(this.rgb[layer]); }

    overlaps(player) {
        return player.x < this.x + this.w && player.x + player.w > this.x &&
            player.y < this.y + this.h && player.y + player.h > this.y;
    }

    draw(x, y, scale, time) {
        drawAirflow(this.ctx, x, y, this.w * scale, this.color, this.direction, time);
    }
}

// Apply a single combined force at tile seams, regardless of how many tiles overlap.
export function applyAirflows(airflows, player, layer, deltaTime) {
    let x = 0, y = 0;
    for (const flow of airflows) {
        if (!flow.isActive(layer) || !flow.overlaps(player)) continue;
        const direction = airflowDirection(flow.direction);
        x += direction.x;
        y += direction.y;
    }
    const length = Math.hypot(x, y);
    if (length < 1e-8) return;
    x /= length;
    y /= length;
    const speed = player.vx * x + player.vy * y;
    const impulse = Math.max(0, Math.min(Airflow.STRENGTH * deltaTime, Airflow.MAX_SPEED - speed));
    player.vx += x * impulse;
    player.vy += y * impulse;
}
