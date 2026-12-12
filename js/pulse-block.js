import { toGravityRect, collisionGravityDirection } from './gravity.js';
import { traceLasers, laserHitsPlayer } from './laser.js';

export const PULSE_DURATION = 0.1; // Full beam flash, in seconds.
const CHANNELS = ['R', 'G', 'B'];

// Landing sources: pulses flash their whole route, while levers latch on/off.
export class PulseBlocks {
    constructor(map, tileSize = 64) {
        this.map = map;
        this.tileSize = tileSize;
        this.blocks = [];
        for (let y = 0; y < map.length; y++) for (let x = 0; x < map[y].length; x++) {
            const tile = map[y][x];
            if (tile.type !== 'pulse' && tile.type !== 'lever') continue;
            const routes = Object.fromEntries(CHANNELS.map(layer =>
                [layer, tile[layer] ? traceLasers(map, layer, { x, y }) : []]));
            this.blocks.push({ x, y, id: `${x},${y}`, tile, routes });
        }
        this.reset();
    }

    reset() {
        this.enabled = new Map();
        this.latched = new Set();
        this.contacts = new Set();
        this.activePaths = { R: [], G: [], B: [] };
    }

    isEnabled(x, y) {
        return this.enabled.has(`${x},${y}`) || this.latched.has(`${x},${y}`);
    }

    setBlockers(blockers) {
        const signature = JSON.stringify(blockers);
        if (signature === this.blockerSignature) return;
        this.blockerSignature = signature;
        for (const block of this.blocks) {
            block.routes = Object.fromEntries(CHANNELS.map(layer => [layer,
                block.tile[layer] ? traceLasers(this.map, layer, block, blockers) : []]));
        }
        this.activePaths = Object.fromEntries(CHANNELS.map(layer => [layer,
            this.blocks.filter(block => this.isEnabled(block.x, block.y)).flatMap(block => block.routes[layer])]));
    }

    update(player, layer, deltaTime = 0, previous = player) {
        const contacts = new Set();
        let changed = false;
        for (const [id, remaining] of this.enabled) {
            const next = remaining - Math.max(0, deltaTime);
            if (next <= 1e-8) {
                this.enabled.delete(id);
                changed = true;
            } else this.enabled.set(id, next);
        }
        for (const block of this.blocks) {
            const x = block.x * this.tileSize, y = block.y * this.tileSize;
            const direction = collisionGravityDirection(player);
            const p = toGravityRect(player, direction);
            const tile = toGravityRect({ x, y, w: this.tileSize, h: this.tileSize }, direction);
            const before = toGravityRect({ ...previous, w: player.w, h: player.h }, direction);
            const onTop = player.isGrounded && block.tile[layer] &&
                Math.abs(p.y + p.h - tile.y) < 1e-7 &&
                Math.min(p.x + p.w, tile.x + tile.w) - Math.max(p.x, tile.x) > 1e-7;
            if (!onTop) continue;
            contacts.add(block);
            if (!this.contacts.has(block)) {
                if (block.tile.type === 'lever') {
                    // Walking onto a neighboring tile is not a landing.
                    if (before.y + before.h >= tile.y - 1e-7) continue;
                    if (this.latched.has(block.id)) this.latched.delete(block.id);
                    else this.latched.add(block.id);
                } else this.enabled.set(block.id, PULSE_DURATION);
                changed = true;
            }
        }
        this.contacts = contacts;
        if (changed) {
            const active = this.blocks.filter(block => this.isEnabled(block.x, block.y));
            this.activePaths = Object.fromEntries(CHANNELS.map(channel =>
                [channel, active.flatMap(block => block.routes[channel])]));
        }
    }

    paths(layer) {
        return this.activePaths[layer];
    }

    hitsPlayer(player, previous, layer) {
        return this.paths(layer).some(path => path.segments.some(segment =>
            laserHitsPlayer(segment, player, previous, this.tileSize)));
    }
}
