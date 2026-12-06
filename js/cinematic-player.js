// Keep the traveler a true cube in both cinematics, including contact offsets.
export const PLAYER_CUBE_SIZE = 0.75;
export const PLAYER_CUBE_HALF = PLAYER_CUBE_SIZE / 2;
export const PORTAL_EXIT_DURATION = 5.6;
const smooth = (a, b, t) => {
    const v = Math.max(0, Math.min(1, (t - a) / (b - a)));
    return v * v * (3 - 2 * v);
};

export function portalExitPose(time, surfaceY) {
    const opening = smooth(.15, 1.3, time);
    const emerge = smooth(1.4, 4.2, time);
    const settle = smooth(4.2, PORTAL_EXIT_DURATION, time);
    return {
        x: -7,
        y: surfaceY + PLAYER_CUBE_HALF + (1 - emerge) * 1.4,
        z: 14.45 + emerge * 2.55,
        rotationY: (1 - emerge) * Math.PI * 0.5,
        opening,
        playerVisible: time >= 1.4,
        portalOpacity: smooth(0, .45, time) * (1 - smooth(4.1, 5.3, time)),
        settle
    };
}
