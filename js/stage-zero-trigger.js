// A real jump from the stage-1 starting ledge, three airborne layer presses,
// and a near-full-height leap behind the spawn. Walking off never arms it.
export function createStageZeroTrigger() {
    let jump = null;
    return {
        reset() { jump = null; },
        jump(player, spawn) {
            jump = Math.abs(player.x + player.w / 2 - spawn.x) <= 80 &&
                Math.abs(player.y - spawn.y) <= 48
                ? { x: player.x, y: player.y, peak: player.y, changes: 0 } : null;
        },
        cycle(player) { if (jump && !player.isGrounded) jump.changes++; },
        update(player) {
            if (!jump) return false;
            if (player.isGrounded) { jump = null; return false; }
            jump.peak = Math.min(jump.peak, player.y);
            if (jump.changes >= 3 && jump.y - jump.peak >= 112 && player.x <= jump.x - 64) {
                jump = null;
                return true;
            }
            return false;
        }
    };
}
