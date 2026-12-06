import test from 'node:test';
import assert from 'node:assert/strict';
import { BURST_TIME, LASER_FIRE_TIME, LASER_ORIGIN, LASER_TARGET, RESCUE_START, RESCUE_INTERVAL,
    RESCUE_COUNT, CLOSEUP_COUNT, RESCUE_FOCUS_INDICES, MONTAGE_END, LAST_RESCUE_TIME, HOLE_COLLAPSE_TIME, HOLE_GONE_TIME, GROUP_TIME, CREDITS_START, CREDITS_ROLL_DURATION, CREDITS_END,
    approachCamera, rescueShot, rescueReleaseTime, laserPose, blackHolePose } from '../js/ending-camera.js';

test('all 35 trapped travelers return, but only five receive close-ups before the 36-person reunion', () => {
    assert.equal(RESCUE_COUNT, 36);
    assert.equal(CLOSEUP_COUNT, 5);
    assert.equal(new Set(RESCUE_FOCUS_INDICES).size, 5);
    assert.equal(rescueShot(BURST_TIME), null);
    const seen = [];
    for (let slot = 0; slot < CLOSEUP_COUNT; slot++) {
        const time = BURST_TIME + RESCUE_START + (slot + .5) * RESCUE_INTERVAL;
        const shot = rescueShot(time);
        seen.push(shot.index);
        assert.equal(shot.slot, slot);
        assert.ok(Math.abs(shot.progress - .5) < 1e-10);
        assert.ok(time - BURST_TIME >= rescueReleaseTime(shot.index));
    }
    assert.deepEqual(seen, RESCUE_FOCUS_INDICES);
    assert.ok(seen.every(index => index >= 0 && index < 35));
    for (let index = 0; index < RESCUE_COUNT - 1; index++) {
        assert.ok(rescueReleaseTime(index) >= RESCUE_START);
        assert.ok(rescueReleaseTime(index) < GROUP_TIME - BURST_TIME);
    }
    assert.equal(rescueShot(MONTAGE_END), null);
    assert.equal(rescueShot(GROUP_TIME), null);
    assert.ok(Math.abs(CREDITS_START - GROUP_TIME - 5) < 1e-10);
    assert.equal(CREDITS_ROLL_DURATION, 12);
    assert.ok(Math.abs(CREDITS_END - CREDITS_START - CREDITS_ROLL_DURATION - 2) < 1e-10);
});

test('the projectile reaches the horizon exactly when the black hole is hit, without a waiting phase', () => {
    assert.equal(laserPose(LASER_FIRE_TIME - .001).active, false);
    assert.deepEqual(laserPose(LASER_FIRE_TIME).head, LASER_ORIGIN);
    let previous = 0;
    for (let time = LASER_FIRE_TIME; time < BURST_TIME; time += .01) {
        const pose = laserPose(time);
        assert.equal(pose.active, true);
        assert.equal(pose.impacted, false);
        assert.ok(pose.progress >= previous);
        previous = pose.progress;
    }
    const impact = laserPose(BURST_TIME);
    assert.equal(impact.active, false);
    assert.equal(impact.impacted, true);
    impact.head.forEach((value, index) => assert.ok(Math.abs(value - LASER_TARGET[index]) < 1e-10));
});

test('the camera follows the laser with continuous launch and impact handoffs', () => {
    const start = approachCamera(0);
    assert.deepEqual(start.position, [-11, 5, 34]);
    assert.deepEqual(start.target, [-4, -2, 9]);
    let previous = start;
    for (let time = .01; time <= BURST_TIME + RESCUE_START; time += .01) {
        const pose = approachCamera(time);
        assert.ok([...pose.position, ...pose.target, pose.fov, pose.roll].every(Number.isFinite));
        assert.ok(Math.hypot(...pose.position.map((value, i) => value - previous.position[i])) < .15);
        assert.ok(Math.hypot(...pose.target.map((value, i) => value - previous.target[i])) < .15);
        previous = pose;
    }
    for (const time of [5.5, 6.5, 7.5]) {
        const camera = approachCamera(time), beam = laserPose(time);
        assert.ok(Math.abs(camera.position[2] - beam.head[2] - 6.5) < 1e-10);
    }
    assert.ok(approachCamera(BURST_TIME).position[2] < 10);
});


test('the black hole survives the impact and every release, then collapses before the reunion', () => {
    assert.equal(blackHolePose(BURST_TIME).visible, true);
    assert.ok(blackHolePose(BURST_TIME).scale >= 1);
    for (let index = 0; index < RESCUE_COUNT - 1; index++) {
        const time = BURST_TIME + rescueReleaseTime(index);
        assert.equal(blackHolePose(time).visible, true);
        assert.equal(blackHolePose(time).collapse, 0);
    }
    assert.ok(HOLE_COLLAPSE_TIME > LAST_RESCUE_TIME + .5);
    const halfway = blackHolePose((HOLE_COLLAPSE_TIME + HOLE_GONE_TIME) / 2);
    assert.ok(halfway.scale > 0 && halfway.scale < 1);
    assert.equal(halfway.visible, true);
    assert.equal(blackHolePose(HOLE_GONE_TIME).visible, false);
    assert.ok(GROUP_TIME > HOLE_GONE_TIME);
    // Replay returns to the intact horizon.
    assert.equal(blackHolePose(0).scale, 1);
    assert.equal(blackHolePose(0).visible, true);
});
