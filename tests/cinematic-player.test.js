import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER_CUBE_SIZE, PLAYER_CUBE_HALF, PORTAL_EXIT_DURATION, portalExitPose } from '../js/cinematic-player.js';

test('portal exit starts behind the aperture and settles on the original ending position', () => {
    const surfaceY = -5;
    const start = portalExitPose(0, surfaceY);
    assert.ok(start.z + PLAYER_CUBE_HALF < 15);
    assert.equal(start.portalOpacity, 0);
    assert.equal(start.opening, 0);
    assert.equal(start.playerVisible, false);
    assert.equal(start.settle, 0);
    let previous = start;
    for (let time = .05; time < PORTAL_EXIT_DURATION; time += .05) {
        const pose = portalExitPose(time, surfaceY);
        assert.ok(pose.z >= previous.z);
        assert.ok(pose.y <= previous.y);
        assert.ok(pose.y >= surfaceY + PLAYER_CUBE_HALF);
        previous = pose;
    }
    const end = portalExitPose(PORTAL_EXIT_DURATION, surfaceY);
    assert.equal(end.x, -7);
    assert.equal(end.z, 17);
    assert.equal(end.y, surfaceY + PLAYER_CUBE_HALF);
    assert.equal(end.rotationY, 0);
    assert.equal(end.portalOpacity, 0);
    assert.equal(end.settle, 1);
    assert.equal(PLAYER_CUBE_SIZE, PLAYER_CUBE_HALF * 2);
});

test('the arrival portal fully opens before the protagonist emerges', () => {
    const ready = portalExitPose(1.3, -5);
    assert.equal(ready.opening, 1);
    assert.equal(ready.portalOpacity, 1);
    assert.equal(ready.playerVisible, false);
    assert.equal(portalExitPose(1.4, -5).playerVisible, true);
    assert.equal(portalExitPose(PORTAL_EXIT_DURATION, -5).portalOpacity, 0);
});
