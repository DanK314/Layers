import { BoxCollider } from './engine.js';

const channels = ['R', 'G', 'B'];
const HEAD_JUMP_SPEED = 580;
const horizontalOverlap = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1e-7;
const overlaps = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1e-7 &&
    Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1e-7;

export function drawIronBox(ctx, x, y, size, color) {
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#161a20';
    ctx.fillRect(x, y, size, size);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, size * .045);
    const inset = size * .07;
    ctx.strokeRect(x + inset, y + inset, size - inset * 2, size - inset * 2);
    ctx.beginPath();
    ctx.moveTo(x + size * .2, y + size * .2);
    ctx.lineTo(x + size * .8, y + size * .8);
    ctx.moveTo(x + size * .8, y + size * .2);
    ctx.lineTo(x + size * .2, y + size * .8);
    ctx.stroke();
    ctx.fillStyle = color;
    for (const dx of [.16, .78]) for (const dy of [.16, .78]) {
        ctx.fillRect(x + size * dx, y + size * dy, size * .06, size * .06);
    }
    ctx.restore();
}

export class IronBox extends BoxCollider {
    constructor(x, y, rgb, tileSize = 64) {
        super(x + tileSize * .05, y + tileSize * .05, tileSize * .9, tileSize * .9);
        this.rgb = { ...rgb };
        this.priority = channels.filter(channel => rgb[channel]).length;
        this.color = `rgb(${channels.map(channel => rgb[channel] ? 255 : 0).join(',')})`;
        this.alive = true;
    }

    isSolid(layer) { return this.alive && Boolean(this.rgb[layer]); }
    getCollisionData() { return { x: this.x, y: this.y, w: this.w, h: this.h, vx: this.vx, vy: this.vy, previousY: this.previousY,
        faces: { left: true, right: true, top: true, bottom: true } }; }
}

export function drawZeroGravityBox(ctx, x, y, size, color) {
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#111820';
    ctx.fillRect(x, y, size, size);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, size * .04);
    ctx.strokeRect(x + size * .04, y + size * .04, size * .92, size * .92);
    ctx.strokeRect(x + size * .14, y + size * .14, size * .72, size * .72);
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size * .18, 0, Math.PI * 2);
    ctx.stroke();
    for (const sign of [-1, 1]) {
        const cy = y + size * (.5 + sign * .32);
        ctx.beginPath();
        ctx.moveTo(x + size * .4, cy - sign * size * .07);
        ctx.lineTo(x + size * .5, cy);
        ctx.lineTo(x + size * .6, cy - sign * size * .07);
        ctx.stroke();
    }
    ctx.restore();
}

export class ZeroGravityBox extends IronBox {
    constructor(x, y, rgb, tileSize = 64) {
        super(x, y, rgb, tileSize);
        Object.assign(this, { x, y, previousX: x, previousY: y, w: tileSize, h: tileSize, zeroGravity: true });
        this.setting.gravity = false;
        this.setting.friction = false;
    }

    update(dt = 1 / 60) {
        const drag = Math.exp(-12 * Math.max(0, dt));
        this.vx *= drag;
        this.vy *= drag;
        super.update(dt);
    }
}

export class IronBoxes {
    constructor(map, tileSize = 64) {
        this.boxes = [];
        for (let y = 0; y < map.length; y++) for (let x = 0; x < map[y].length; x++) {
            const Box = map[y][x].type === 'zeroGravityBox' ? ZeroGravityBox : map[y][x].type === 'ironBox' ? IronBox : null;
            if (Box) this.boxes.push(new Box(x * tileSize, y * tileSize, map[y][x], tileSize));
        }
        this.starts = this.boxes.map(box => ({ x: box.x, y: box.y }));
    }

    reset() {
        this.boxes.forEach((box, i) => {
            Object.assign(box, this.starts[i], { previousX: this.starts[i].x, previousY: this.starts[i].y, vx: 0, vy: 0, alive: true });
        });
    }

    active(layer) { return this.boxes.filter(box => box.isSolid(layer)); }

    laserBlockers(tileSize = 64) {
        return this.boxes.filter(box => box.alive).map(box => ({
            ...box.rgb, x: box.x / tileSize, y: box.y / tileSize, w: box.w / tileSize, h: box.h / tileSize
        }));
    }

    materialize(layer) {
        const active = this.active(layer), destroyed = new Set();
        // Decide all overlaps before deleting anything, so map order cannot pick a winner.
        for (let i = 0; i < active.length; i++) for (let j = i + 1; j < active.length; j++) {
            const a = active[i], b = active[j];
            if (!overlaps(a, b)) continue;
            if (a.priority <= b.priority) destroyed.add(a);
            if (b.priority <= a.priority) destroyed.add(b);
        }
        for (const box of destroyed) box.alive = false;
        return [...destroyed];
    }

    update(dt, layer, solids, applyForces = () => {}, player = null) {
        // Lower boxes settle first, then serve as supports for the boxes above.
        const active = this.active(layer).sort((a, b) => b.y - a.y);
        for (const box of active) {
            applyForces(box);
            // The player supports boxes from above their head. Side/bottom contacts
            // are resolved by player movement, never by ejecting a supporting box.
            const head = player && box.y + box.h <= player.y + 1e-7 ? [{
                ...player.getCollisionData(), faces: { left: false, right: false, top: true, bottom: false }
            }] : [];
            box.update(dt);
            box.resolveCollisions([...solids, ...head, ...active.filter(other => other !== box).map(other => other.getCollisionData())]);
        }
    }

    push(player, previousX, layer, solids, previousY = player.y) {
        const dx = player.x - previousX;
        if (Math.abs(dx) < 1e-8) return false;
        let pushed = false;
        const active = this.active(layer);
        for (const box of active) {
            if (box.zeroGravity) continue;
            // Falling onto a top edge is a landing, even if gravity has already
            // advanced the player's feet a little into the box this frame.
            if (previousY + player.h <= box.y + 1e-7) continue;
            if (Math.min(player.y + player.h, box.y + box.h) - Math.max(player.y, box.y) <= 1e-7) continue;
            const wasBeside = dx > 0 ? previousX + player.w <= box.x + 1e-7 : previousX >= box.x + box.w - 1e-7;
            const crossed = dx > 0 ? player.x + player.w > box.x : player.x < box.x + box.w;
            if (!wasBeside || !crossed) continue;
            const amount = dx > 0 ? player.x + player.w - box.x : player.x - box.x - box.w;
            const vy = box.vy;
            const beforeX = box.x;
            box.previousX = box.x; box.previousY = box.y;
            box.x += amount;
            box.resolveCollisions([...solids, ...active.filter(other => other !== box).map(other => other.getCollisionData())]);
            box.vy = vy;
            if (Math.abs(box.x - beforeX) > 1e-8) pushed = true;
        }
        return pushed;
    }

    lift(player, previousY, layer, solids, dt) {
        if (player.vy >= 0) return new Set();
        const active = this.active(layer);
        const carried = new Set(active.filter(box => !box.zeroGravity && horizontalOverlap(player, box) &&
            previousY >= box.y + box.h - 1e-7 && player.y <= box.y + box.h + 1e-7));
        if (!carried.size) return carried;

        // A loaded jump clears roughly one tile, rather than the normal jump arc.
        if (player.vy < -HEAD_JUMP_SPEED) {
            player.vy = -HEAD_JUMP_SPEED;
            player.y = previousY + player.vy * dt;
        }
        for (const box of [...carried]) {
            if (player.y > box.y + box.h + 1e-7) carried.delete(box);
        }
        if (!carried.size) return carried;
        let displacement = Math.min(...[...carried].map(box => player.y - box.y - box.h));
        // Lift touching stacks together, respecting ceilings and other solids.
        for (const lower of carried) for (const upper of active) {
            if (!upper.zeroGravity && !carried.has(upper) && horizontalOverlap(lower, upper) &&
                Math.abs(upper.y + upper.h - lower.y) < 1e-7) carried.add(upper);
        }
        const obstacles = [...solids, ...active.filter(box => !carried.has(box)).map(box => box.getCollisionData())];
        for (const box of carried) {
            const sweep = new BoxCollider(box.x, box.y, box.w, box.h);
            sweep.y += displacement;
            sweep.resolveCollisions(obstacles);
            displacement = Math.max(displacement, sweep.y - box.y);
        }
        const requestedY = player.y;
        for (const box of carried) {
            box.y += displacement;
            box.vy = player.vy;
        }
        const bottom = Math.max(...[...carried].filter(box => horizontalOverlap(player, box)).map(box => box.y + box.h));
        // If a ceiling prevented the lift, normal player collision stops the jump.
        if (bottom > requestedY + 1e-7) {
            for (const box of carried) box.vy = 0;
            return new Set();
        }
        return carried;
    }
}
