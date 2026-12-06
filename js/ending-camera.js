// One scene clock drives the projectile, impact, release, and final collapse.
export const LASER_FIRE_TIME = 5;
export const BURST_TIME = 8;
export const RESCUE_START = 1.25;
export const RESCUE_INTERVAL = .24;
export const RESCUE_COUNT = 36; // 35 trapped travelers plus the protagonist on the planet.
export const CLOSEUP_COUNT = 5;
export const RESCUE_FOCUS_INDICES = Array.from({ length: CLOSEUP_COUNT },
    (_, slot) => Math.round(slot * (RESCUE_COUNT - 2) / (CLOSEUP_COUNT - 1)));
export const MONTAGE_END = BURST_TIME + RESCUE_START + RESCUE_INTERVAL * CLOSEUP_COUNT;
export const LAST_RESCUE_TIME = BURST_TIME + RESCUE_START + (CLOSEUP_COUNT - 1) * RESCUE_INTERVAL;
export const HOLE_COLLAPSE_TIME = LAST_RESCUE_TIME + .55;
export const HOLE_GONE_TIME = HOLE_COLLAPSE_TIME + 1;
export const GROUP_TIME = HOLE_GONE_TIME + .25;
export const CREDITS_START = GROUP_TIME + 5;
export const CREDITS_ROLL_DURATION = 12;
export const CREDITS_END = CREDITS_START + CREDITS_ROLL_DURATION + 2;
export const LASER_ORIGIN = [-6.8, -3.85, 16.7];
export const LASER_TARGET = [0, 0, 3.1];

const clamp = value => Math.max(0, Math.min(1, value));
const mix = (a, b, t) => a + (b - a) * t;
const ease = value => { const t = clamp(value); return t * t * (3 - 2 * t); };

export function blackHolePose(time) {
    const collapse = ease((time - HOLE_COLLAPSE_TIME) / (HOLE_GONE_TIME - HOLE_COLLAPSE_TIME));
    const impact = time >= BURST_TIME ? Math.exp(-(time - BURST_TIME) * 5) : 0;
    return { visible: time < HOLE_GONE_TIME, collapse,
        scale: Math.max(.001, (1 + impact * .08) * (1 - collapse)) };
}

export function laserPose(time) {
    const progress = clamp((time - LASER_FIRE_TIME) / (BURST_TIME - LASER_FIRE_TIME));
    const point = fraction => LASER_ORIGIN.map((value, i) => mix(value, LASER_TARGET[i], fraction));
    return {
        active: time >= LASER_FIRE_TIME && time < BURST_TIME,
        impacted: time >= BURST_TIME,
        charge: ease((time - 1.5) / (LASER_FIRE_TIME - 1.5)),
        progress, head: point(progress), tail: point(Math.max(0, progress - .32))
    };
}

const shots = [
    { time: 0, position: [-11, 5, 34], target: [-4, -2, 9], fov: 52, roll: 0 },
    { time: 2, position: [-11, -1.8, 24], target: [-7, -4, 17], fov: 48, roll: -.035 },
    { time: LASER_FIRE_TIME, position: [-8.8, -2.65, 23.2], target: LASER_ORIGIN, fov: 54, roll: -.04 }
];

export function approachCamera(time) {
    if (time >= LASER_FIRE_TIME && time < BURST_TIME) {
        const { head, progress } = laserPose(time);
        return {
            position: [head[0] - 2 + progress * 2.8, head[1] + 1.2, head[2] + 6.5],
            target: head.map((value, i) => mix(value, 0, progress * .6)),
            fov: mix(54, 62, progress), roll: mix(-.04, .025, progress)
        };
    }
    if (time >= BURST_TIME) {
        const pullback = ease((time - BURST_TIME) / RESCUE_START);
        return {
            position: [.8, 1.2, 9.6].map((value, i) => mix(value, [2, 2.5, 17][i], pullback)),
            target: [0, 0, mix(1.24, 0, pullback)], fov: mix(62, 58, pullback),
            roll: mix(.025, 0, pullback)
        };
    }
    const end = shots.findIndex(shot => shot.time > time);
    if (end === 0) return shots[0];
    const a = shots[end - 1], b = shots[end];
    const t = ease((time - a.time) / (b.time - a.time));
    return {
        position: a.position.map((value, i) => mix(value, b.position[i], t)),
        target: a.target.map((value, i) => mix(value, b.target[i], t)),
        fov: mix(a.fov, b.fov, t), roll: mix(a.roll, b.roll, t)
    };
}

export function rescueReleaseTime(index) {
    const slot = Math.round(index * (CLOSEUP_COUNT - 1) / (RESCUE_COUNT - 2));
    return RESCUE_START + slot * RESCUE_INTERVAL;
}

export function rescueShot(time) {
    const elapsed = time - BURST_TIME - RESCUE_START;
    if (elapsed < 0 || time >= MONTAGE_END) return null;
    const slot = Math.min(CLOSEUP_COUNT - 1, Math.floor(elapsed / RESCUE_INTERVAL));
    return { index: RESCUE_FOCUS_INDICES[slot], slot,
        progress: clamp((elapsed - slot * RESCUE_INTERVAL) / RESCUE_INTERVAL) };
}
