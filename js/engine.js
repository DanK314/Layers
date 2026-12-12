import { gravityFrame, bodyGravityFrame, collisionGravityDirection, toGravityRect, fromGravityRect } from './gravity.js';

// Only the outside boundary of adjoining solids is collidable. Build this once
// per static world/layer so tile seams cannot become floors, walls or ceilings.
export function createCollisionWorld(boxes) {
    const edges = { left: new Map(), right: new Map(), top: new Map(), bottom: new Map() };
    const add = (map, coordinate, box) => {
        if (!map.has(coordinate)) map.set(coordinate, []);
        map.get(coordinate).push(box);
    };
    for (const box of boxes) {
        add(edges.left, box.x, box); add(edges.right, box.x + box.w, box);
        add(edges.top, box.y, box); add(edges.bottom, box.y + box.h, box);
    }
    function covered(neighbors = [], start, end, axis, size) {
        const intervals = neighbors.map(box => [box[axis], box[axis] + box[size]])
            .filter(([a, b]) => b > start && a < end).sort((a, b) => a[0] - b[0]);
        let reach = start;
        for (const [a, b] of intervals) {
            if (a > reach + 1e-8) return false;
            reach = Math.max(reach, b);
            if (reach >= end - 1e-8) return true;
        }
        return false;
    }
    return boxes.map(box => ({ ...box, faces: {
        left: !covered(edges.right.get(box.x), box.y, box.y + box.h, 'y', 'h'),
        right: !covered(edges.left.get(box.x + box.w), box.y, box.y + box.h, 'y', 'h'),
        top: !covered(edges.bottom.get(box.y), box.x, box.x + box.w, 'x', 'w'),
        bottom: !covered(edges.top.get(box.y + box.h), box.x, box.x + box.w, 'x', 'w')
    } }));
}

export class BoxCollider {
    constructor(x, y, w, h) {
        this.x = x;
        this.y = y;
        this.w = w;
        this.h = h;

        this.vx = 0;
        this.vy = 0;
        this.gravityDirection = 4;
        this.gravityAngle = 0;
        this.previousX = x;
        this.previousY = y;

        this.setting = {
            gravity: true,
            friction: true,
            collides: true
        };
    }

    setGravityDirection(direction) {
        if (![0, 2, 4, 6].includes(direction)) throw new Error('Gravity must use a cardinal direction.');
        if (this.gravityDirection === direction) return false;
        this.gravityDirection = direction;
        // Change only the force/view direction; retain world-space momentum.
        this.gravityAngle = gravityFrame(direction).angle;
        return true;
    }

    resetGravity() {
        this.gravityDirection = 4; this.gravityAngle = 0;
    }

    isCollidingWith(other) {
        return (
            this.x < other.x + other.w &&
            this.x + this.w > other.x &&
            this.y < other.y + other.h &&
            this.y + this.h > other.y
        );
    }

    resolveCollision(other) {
        return this.resolveCollisions([other])[0];
    }

    resolveCollisions(others) {
        if (!this.setting.collides) return [];
        const collisionDirection = collisionGravityDirection(this);
        if (collisionDirection !== 4) {
            const local = new BoxCollider(0, 0, this.w, this.h);
            Object.assign(local, toGravityRect(this, collisionDirection), { gravityDirection: 4, gravityAngle: 0 });
            const contacts = local.resolveCollisions(others.map(other => toGravityRect(other, collisionDirection)));
            const world = fromGravityRect(local, collisionDirection);
            this.x = world.x; this.y = world.y; this.vx = world.vx; this.vy = world.vy;
            return contacts;
        }
        if (others.length && !others[0].faces) others = createCollisionWorld(others);
        const epsilon = 1e-8;
        let x = this.previousX, y = this.previousY;
        let dx = this.x - x, dy = this.y - y;
        const contacts = [];

        // Shallow materialization is resolved sideways; deep materialization is
        // handled by the game's death check before this movement step.
        for (const other of others) {
            const overlapX = Math.min(x + this.w, other.x + other.w) - Math.max(x, other.x);
            const overlapY = Math.min(y + this.h, other.y + other.h) - Math.max(y, other.y);
            if (overlapX <= epsilon || overlapY <= epsilon) continue;
            // A moving box reaching feet from below is a floor contact, not
            // sideways materialization. Preserve horizontal movement.
            if (Number.isFinite(other.previousY) && y + this.h <= other.previousY + epsilon) {
                y = other.y - this.h;
                contacts.push('top');
                continue;
            }
            const left = x + this.w / 2 < other.x + other.w / 2;
            x = left ? other.x - this.w : other.x + other.w;
            dx = 0;
            this.vx = 0;
            contacts.push(left ? 'left' : 'right');
        }

        // Sweep against the whole world. Resolving one tile at a time can turn
        // a stacked wall seam into a ceiling before its side is resolved.
        // Each hit removes one motion axis, so at most two hits plus a slide remain.
        for (let step = 0; step < 3; step++) {
            if (Math.abs(dx) < epsilon && Math.abs(dy) < epsilon) break;
            let hit = null;
            for (const other of others) {
                let enterX = -Infinity, exitX = Infinity;
                let enterY = -Infinity, exitY = Infinity;
                if (Math.abs(dx) < epsilon) {
                    if (Math.min(x + this.w, other.x + other.w) - Math.max(x, other.x) <= epsilon) continue;
                } else {
                    const a = (other.x - x - this.w) / dx;
                    const b = (other.x + other.w - x) / dx;
                    enterX = Math.min(a, b); exitX = Math.max(a, b);
                }
                if (Math.abs(dy) < epsilon) {
                    if (Math.min(y + this.h, other.y + other.h) - Math.max(y, other.y) <= epsilon) continue;
                } else {
                    const a = (other.y - y - this.h) / dy;
                    const b = (other.y + other.h - y) / dy;
                    enterY = Math.min(a, b); exitY = Math.max(a, b);
                }
                const time = Math.max(enterX, enterY);
                const exit = Math.min(exitX, exitY);
                // Tangential corner contact while moving away is not a hit.
                if (time < -epsilon || time > 1 + epsilon || exit <= Math.max(0, time) + epsilon) continue;
                // Equal-time corners resolve sideways, preventing false landings.
                let horizontal = enterX >= enterY - epsilon;
                const horizontalFace = dx > 0 ? 'left' : 'right';
                const verticalFace = dy > 0 ? 'top' : 'bottom';
                if (!other.faces[horizontal ? horizontalFace : verticalFace]) {
                    // At an internal corner the other axis may be the actual
                    // outer surface (for example, the top of a tiled floor).
                    if (Math.abs(enterX - enterY) > epsilon || !other.faces[horizontal ? verticalFace : horizontalFace]) continue;
                    horizontal = !horizontal;
                }
                if (!hit || time < hit.time - epsilon || Math.abs(time - hit.time) <= epsilon && horizontal && !hit.horizontal) {
                    hit = { time: Math.max(0, Math.min(1, time)), horizontal, other };
                }
            }
            if (!hit) { x += dx; y += dy; break; }
            x += dx * hit.time;
            y += dy * hit.time;
            if (hit.horizontal) {
                const left = dx > 0;
                x = left ? hit.other.x - this.w : hit.other.x + hit.other.w;
                dy *= 1 - hit.time;
                dx = 0;
                this.vx = 0;
                contacts.push(left ? 'left' : 'right');
            } else {
                const top = dy > 0;
                y = top ? hit.other.y - this.h : hit.other.y + hit.other.h;
                dx *= 1 - hit.time;
                dy = 0;
                this.vy = 0;
                contacts.push(top ? 'top' : 'bottom');
            }
        }
        this.x = x; this.y = y;
        return contacts;
    }

    update(deltaTime = 1 / 60) {

        this.previousX = this.x;
        this.previousY = this.y;

        if (this.setting.gravity) {
            const gravity = 2400;

            const frame = bodyGravityFrame(this);
            this.vx += frame.gx * gravity * deltaTime;
            this.vy += frame.gy * gravity * deltaTime;
        }

        if (this.setting.friction) {
            const friction = 12;

            const frame = bodyGravityFrame(this);
            const tangent = this.vx * frame.rx + this.vy * frame.ry;
            const drag = tangent * (1 - Math.max(0, 1 - friction * deltaTime));
            this.vx -= frame.rx * drag;
            this.vy -= frame.ry * drag;
        }

        this.x += this.vx * deltaTime;
        this.y += this.vy * deltaTime;
    }
}
export class BoxDrawer {
    constructor(
        ctx,
        color,
        effect = {}
    ) {
        this.ctx = ctx;

        this.color = color;

        this.opts = {
            glow: false,
            glowColor: "#FFFFFF",
            ...effect
        };
    }

    draw(x, y, w, h) {
        const ctx = this.ctx;

        ctx.save();

        if (this.opts.glow) {
            ctx.shadowColor = this.opts.glowColor;
            ctx.shadowBlur = 24;
        }

        ctx.fillStyle = this.color;
        ctx.fillRect(x, y, w, h);

        ctx.restore();
    }

    setGlowColor(color) {
        this.opts.glowColor = color;
    }
}
