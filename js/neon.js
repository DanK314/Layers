const EPS = 1e-8;

// Visit the cells occupied by beam centerlines, including reflected and split paths.
export function neonLightCells(paths) {
    const cells = new Set();
    for (const path of paths) for (const s of path.segments) {
        const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
        const length = Math.hypot(dx, dy);
        if (length < EPS) continue;
        const stepX = Math.sign(dx), stepY = Math.sign(dy);
        let x = Math.floor(s.x1 + dx / length * EPS), y = Math.floor(s.y1 + dy / length * EPS);
        let crossX = stepX ? (x + (stepX > 0 ? 1 : 0) - s.x1) / dx : Infinity;
        let crossY = stepY ? (y + (stepY > 0 ? 1 : 0) - s.y1) / dy : Infinity;
        const intervalX = stepX ? Math.abs(1 / dx) : Infinity;
        const intervalY = stepY ? Math.abs(1 / dy) : Infinity;
        while (true) {
            cells.add(`${x},${y}`);
            const next = Math.min(crossX, crossY);
            if (next >= 1 - EPS) break;
            if (Math.abs(crossX - next) < EPS) { x += stepX; crossX += intervalX; }
            if (Math.abs(crossY - next) < EPS) { y += stepY; crossY += intervalY; }
        }
    }
    return cells;
}

export function createNeonLighting() {
    let previous, cells;
    return paths => {
        if (previous !== paths) { previous = paths; cells = neonLightCells(paths); }
        return cells;
    };
}

export function drawNeonBlock(ctx, x, y, size, color, lit = false) {
    ctx.save();
    const alpha = ctx.globalAlpha;
    ctx.shadowBlur = 0;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha * (lit ? 0.7 : 0.06);
    ctx.fillRect(x, y, size, size);
    ctx.globalAlpha = alpha * (lit ? 1 : 0.75);
    ctx.lineWidth = Math.max(2, size * (lit ? 0.08 : 0.05));
    if (lit) { ctx.shadowColor = color; ctx.shadowBlur = size * 0.5; }
    const inset = size * 0.045;
    ctx.strokeRect(x + inset, y + inset, size - inset * 2, size - inset * 2);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1, size * (lit ? 0.025 : 0.015));
    ctx.globalAlpha = alpha * (lit ? 1 : 0.4);
    ctx.strokeRect(x + inset, y + inset, size - inset * 2, size - inset * 2);
    ctx.restore();
}

export function drawLightBlock(ctx, x, y, size, color, powered = false) {
    ctx.save();
    const alpha = ctx.globalAlpha;
    const inset = size * 0.045;
    ctx.shadowBlur = 0;
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha * (powered ? 0.36 : 0.12);
    ctx.fillRect(x, y, size, size);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, size * 0.05);
    ctx.globalAlpha = alpha * (powered ? 1 : 0.75);
    if (!powered) ctx.setLineDash([size * 0.12, size * 0.07]);
    if (powered) { ctx.shadowColor = color; ctx.shadowBlur = size * 0.3; }
    ctx.strokeRect(x + inset, y + inset, size - inset * 2, size - inset * 2);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1, size * 0.015);
    ctx.globalAlpha = alpha * (powered ? 0.95 : 0.4);
    ctx.strokeRect(x + inset, y + inset, size - inset * 2, size - inset * 2);
    ctx.setLineDash([]);
    // A subtle interior hatch keeps the unpowered footprint visible without a glow.
    ctx.globalAlpha = alpha * (powered ? 0.18 : 0.12);
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
        ctx.moveTo(x + size * (0.12 + i * 0.18), y + size * 0.75);
        ctx.lineTo(x + size * (0.26 + i * 0.18), y + size * 0.48);
    }
    ctx.stroke();
    ctx.globalAlpha = alpha * (powered ? 1 : 0.7);
    ctx.lineWidth = Math.max(2, size * 0.03);
    ctx.beginPath();
    for (const center of [0.25, 0.5, 0.75]) {
        ctx.moveTo(x + size * (center - 0.06), y + size * 0.14);
        ctx.lineTo(x + size * (center + 0.06), y + size * 0.14);
    }
    ctx.stroke();
    ctx.restore();
}
