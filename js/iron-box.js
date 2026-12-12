import { BoxCollider } from './engine.js';
import { toGravityRect, fromGravityRect, collisionGravityDirection } from './gravity.js';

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
    getCollisionData() { return { x: this.x, y: this.y, w: this.w, h: this.h, vx: this.vx, vy: this.vy, previousX: this.previousX, previousY: this.previousY,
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

export class HeavyBox extends IronBox {
    constructor(x, y, rgb, tileSize = 64) {
        super(x, y, rgb, tileSize);
        Object.assign(this, { x, y, previousX: x, previousY: y, w: tileSize, h: tileSize, mass: 2 });
    }
}

export class LaserBox extends HeavyBox {
    constructor(x, y, rgb, tileSize = 64) {
        super(x, y, rgb, tileSize);
        this.lethal = true;
    }
}

export function drawLaserBoxField(ctx, x, y, size, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineJoin = 'miter';
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * .2;
    ctx.lineWidth = size * .14;
    ctx.strokeRect(x, y, size, size);
    ctx.globalAlpha = alpha;
    ctx.lineWidth = size * .0625;
    ctx.strokeRect(x, y, size, size);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1, size * .018);
    ctx.strokeRect(x, y, size, size);
    ctx.restore();
}

export function drawLaserBox(ctx, x, y, size, color) {
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#221018';
    ctx.fillRect(x, y, size, size);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, size * .035);
    ctx.strokeRect(x + size * .16, y + size * .16, size * .68, size * .68);
    ctx.beginPath();
    ctx.moveTo(x + size * .56, y + size * .3);
    ctx.lineTo(x + size * .4, y + size * .52);
    ctx.lineTo(x + size * .57, y + size * .52);
    ctx.lineTo(x + size * .44, y + size * .7);
    ctx.stroke();
    drawLaserBoxField(ctx, x, y, size, color);
    ctx.restore();
}

// Sweep relative player/box movement, including exact surface contact. Checking
// overlap alone would miss the contact after solid collision stops the player.
export function laserBoxHitsPlayer(box, player, previous = null) {
    const start = previous || player;
    let enter = 0, leave = 1;
    for (const [axis, size, previousAxis] of [['x', 'w', 'previousX'], ['y', 'h', 'previousY']]) {
        const boxStart = previous ? box[previousAxis] : box[axis];
        const movement = player[axis] - start[axis] - (box[axis] - boxStart);
        const min = boxStart - start[axis] - player[size];
        const max = boxStart + box[size] - start[axis];
        if (Math.abs(movement) < 1e-8) {
            if (min > 1e-7 || max < -1e-7) return false;
        } else {
            const a = min / movement, b = max / movement;
            enter = Math.max(enter, Math.min(a, b));
            leave = Math.min(leave, Math.max(a, b));
            if (enter > leave + 1e-8) return false;
        }
    }
    return enter <= leave + 1e-8;
}

export class MirrorBox extends HeavyBox {
    constructor(x, y, rgb, tileSize = 64) {
        super(x, y, rgb, tileSize);
        this.mirror = true;
        this.direction = rgb.direction ?? 2;
    }
}

export class DiamagneticBox extends HeavyBox {
    constructor(x, y, rgb, tileSize = 64) {
        super(x, y, rgb, tileSize);
        this.magneticShield = true;
    }
}

export function drawMirrorBox(ctx, x, y, size, color, direction = 2) {
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#101d26';
    ctx.fillRect(x, y, size, size);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, size * .035);
    ctx.strokeRect(x + size * .04, y + size * .04, size * .92, size * .92);
    const angle = direction * Math.PI / 8;
    const reach = size * .46 / Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle)));
    ctx.translate(x + size / 2, y + size / 2);
    ctx.rotate(angle);
    ctx.globalAlpha *= .2;
    ctx.fillRect(-reach, -size * .08, reach * 2, size * .16);
    ctx.globalAlpha /= .2;
    ctx.lineWidth = Math.max(2, size * .065);
    ctx.beginPath(); ctx.moveTo(-reach, 0); ctx.lineTo(reach, 0); ctx.stroke();
    ctx.restore();
}

export function drawDiamagneticBox(ctx, x, y, size, color) {
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#201c18';
    ctx.fillRect(x, y, size, size);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, size * .04);
    ctx.strokeRect(x + size * .06, y + size * .06, size * .88, size * .88);
    ctx.beginPath();
    for (const offset of [.34, .66]) {
        ctx.moveTo(x + size * offset, y + size * .2);
        ctx.lineTo(x + size * offset, y + size * .8);
    }
    ctx.moveTo(x + size * .2, y + size * .5);
    ctx.lineTo(x + size * .8, y + size * .5);
    ctx.stroke();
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

function inPlayerGravity(world, player, solids, run) {
    const direction = collisionGravityDirection(player);
    const local = Object.create(IronBoxes.prototype);
    local.boxes = world.boxes.map(box => Object.assign(Object.create(Object.getPrototypeOf(box)),
        box, toGravityRect(box, direction), { gravityDirection: 4, gravityAngle: 0 }));
    const p = { ...toGravityRect(player, direction), gravityDirection: 4, gravityAngle: 0,
        getCollisionData() { return { x: this.x, y: this.y, w: this.w, h: this.h, vx: this.vx, vy: this.vy }; } };
    const result = run(local, p, solids.map(solid => toGravityRect(solid, direction)));
    local.boxes.forEach((box, i) => {
        const converted = fromGravityRect(box, direction);
        for (const key of ['x', 'y', 'vx', 'vy', 'previousX', 'previousY']) world.boxes[i][key] = converted[key];
    });
    const converted = fromGravityRect(p, direction);
    for (const key of ['x', 'y', 'vx', 'vy']) if (Number.isFinite(converted[key])) player[key] = converted[key];
    return result instanceof Set ? new Set([...result].map(box => world.boxes[local.boxes.indexOf(box)])) : result;
}

export class IronBoxes {
    constructor(map, tileSize = 64) {
        this.boxes = [];
        for (let y = 0; y < map.length; y++) for (let x = 0; x < map[y].length; x++) {
            const Box = { ironBox: IronBox, zeroGravityBox: ZeroGravityBox, mirrorBox: MirrorBox, diamagneticBox: DiamagneticBox, laserBox: LaserBox }[map[y][x].type];
            if (Box) this.boxes.push(new Box(x * tileSize, y * tileSize, map[y][x], tileSize));
        }
        this.starts = this.boxes.map(box => ({ x: box.x, y: box.y }));
    }

    reset() {
        this.boxes.forEach((box, i) => {
            Object.assign(box, this.starts[i], { previousX: this.starts[i].x, previousY: this.starts[i].y, vx: 0, vy: 0, alive: true, gravityDirection: 4, gravityAngle: 0 });
        });
    }

    active(layer) { return this.boxes.filter(box => box.isSolid(layer)); }

    laserBlockers(tileSize = 64) {
        return this.boxes.filter(box => box.alive).map(box => ({
            ...box.rgb, ...(box.mirror ? { mirror: true, direction: box.direction } : {}), x: box.x / tileSize, y: box.y / tileSize, w: box.w / tileSize, h: box.h / tileSize
        }));
    }

    touchesLaserBox(player, layer, previous = null) {
        return this.active(layer).some(box => box.lethal && laserBoxHitsPlayer(box, player, previous));
    }

    magneticShields() {
        return this.boxes.filter(box => box.alive && box.magneticShield).map(box => ({
            ...box.rgb, x: box.x, y: box.y, w: box.w, h: box.h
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
        const active = this.active(layer).sort((a, b) => collisionGravityDirection(a) === collisionGravityDirection(b)
            ? toGravityRect(b, collisionGravityDirection(a)).y - toGravityRect(a, collisionGravityDirection(a)).y : b.y - a.y);
        for (const box of active) {
            applyForces(box);
            // The player supports boxes from above their head. Side/bottom contacts
            // are resolved by player movement, never by ejecting a supporting box.
            const direction = collisionGravityDirection(box);
            const localBox = toGravityRect(box, direction);
            const localPlayer = player && toGravityRect(player, direction);
            const head = localPlayer && localBox.y + localBox.h <= localPlayer.y + 1e-7 ? [fromGravityRect({
                ...localPlayer, faces: { left: false, right: false, top: true, bottom: false }
            }, direction)] : [];
            box.update(dt);
            box.resolveCollisions([...solids, ...head, ...active.filter(other => other !== box).map(other => other.getCollisionData())]);
        }
    }

    push(player, previousX, layer, solids, previousY = player.y) {
        if (collisionGravityDirection(player) !== 4) {
            const before = toGravityRect({ x: previousX, y: previousY, w: player.w, h: player.h }, collisionGravityDirection(player));
            return inPlayerGravity(this, player, solids, (world, p, walls) => world.push(p, before.x, layer, walls, before.y));
        }
        const dx = player.x - previousX;
        if (Math.abs(dx) < 1e-8) return false;
        let pushed = false;
        const active = this.active(layer);
        for (const box of active) {
            if (box.zeroGravity || box.lethal) continue;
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
            box.x += amount / (box.mass ?? 1);
            box.resolveCollisions([...solids, ...active.filter(other => other !== box).map(other => other.getCollisionData())]);
            box.vy = vy;
            if (Math.abs(box.x - beforeX) > 1e-8) pushed = true;
        }
        return pushed;
    }

    lift(player, previousY, layer, solids, dt, previousX = player.x) {
        if (collisionGravityDirection(player) !== 4) {
            const before = toGravityRect({ x: previousX, y: previousY, w: player.w, h: player.h }, collisionGravityDirection(player));
            return inPlayerGravity(this, player, solids, (world, p, walls) => world.lift(p, before.y, layer, walls, dt, before.x));
        }
        if (player.vy >= 0) return new Set();
        const active = this.active(layer);
        const carried = new Set(active.filter(box => !box.zeroGravity && !box.lethal && horizontalOverlap(player, box) &&
            previousY >= box.y + box.h - 1e-7 && player.y <= box.y + box.h + 1e-7));
        if (!carried.size) return carried;

        // A loaded jump clears roughly one tile, rather than the normal jump arc.
        const jumpSpeed = HEAD_JUMP_SPEED / Math.sqrt(Math.max(...[...carried].map(box => box.mass ?? 1)));
        if (player.vy < -jumpSpeed) {
            player.vy = -jumpSpeed;
            player.y = previousY + player.vy * dt;
        }
        for (const box of [...carried]) {
            if (player.y > box.y + box.h + 1e-7) carried.delete(box);
        }
        if (!carried.size) return carried;
        let displacement = Math.min(...[...carried].map(box => player.y - box.y - box.h));
        // Lift touching stacks together, respecting ceilings and other solids.
        for (const lower of carried) for (const upper of active) {
            if (!upper.zeroGravity && !upper.lethal && !carried.has(upper) && horizontalOverlap(lower, upper) &&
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
