import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
import { PLAYER_CUBE_SIZE, PLAYER_CUBE_HALF, PORTAL_EXIT_DURATION, portalExitPose } from './js/cinematic-player.js';
import { BURST_TIME, RESCUE_START, RESCUE_COUNT, LASER_FIRE_TIME, HOLE_GONE_TIME, GROUP_TIME, CREDITS_START, CREDITS_ROLL_DURATION, CREDITS_END, approachCamera, rescueShot, rescueReleaseTime, laserPose, blackHolePose } from './js/ending-camera.js';

import { createEndingBlackHole } from './js/ending-blackhole.js';
import { createEndingEffects } from './js/ending-effects.js';
import { createArrivalPortalEffects } from './js/arrival-portal.js';

// The original 35 trapped travelers return to the protagonist on the planet.
const palette = [0xff2020, 0x20ff50, 0x2080ff, 0xffff20, 0xff20ff, 0x20ffff, 0xffffff];
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('ending-canvas'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x020309);
const camera = new THREE.PerspectiveCamera(52, 1, .1, 600);
scene.add(new THREE.AmbientLight(0x8499cc, 1.2));
const light = new THREE.PointLight(0xffffff, 95, 100);
light.position.set(0, 3, 5);
scene.add(light);
// Reuse the opening planet: the same radius, crater texture, material, and position.
const planetGeometry =
    new THREE.SphereGeometry(
        18,
        64,
        32
    );

const planetTextureCanvas =
    document.createElement("canvas");

planetTextureCanvas.width =
    1024;

planetTextureCanvas.height =
    512;

const planetTextureContext =
    planetTextureCanvas.getContext("2d");

planetTextureContext.fillStyle =
    "#686868";

planetTextureContext.fillRect(
    0,
    0,
    planetTextureCanvas.width,
    planetTextureCanvas.height
);

for (let i = 0; i < 1100; i++) {

    const shade =
        54 + Math.floor(Math.random() * 126);

    planetTextureContext.fillStyle =
        `rgba(${shade}, ${shade}, ${shade}, 0.44)`;

    planetTextureContext.beginPath();
    planetTextureContext.arc(
        Math.random() * 1024,
        Math.random() * 512,
        12 + Math.random() * 32,
        0,
        Math.PI * 2
    );
    planetTextureContext.fill();
}

for (let i = 0; i < 10000; i++) {

    const shade =
        72 + Math.floor(Math.random() * 112);

    planetTextureContext.fillStyle =
        `rgba(${shade}, ${shade}, ${shade}, 0.48)`;

    planetTextureContext.beginPath();
    planetTextureContext.arc(
        Math.random() * 1024,
        Math.random() * 512,
        1 + Math.random() * 7,
        0,
        Math.PI * 2
    );
    planetTextureContext.fill();
}

const planetTexture =
    new THREE.CanvasTexture(
        planetTextureCanvas
    );

planetTexture.colorSpace =
    THREE.SRGBColorSpace;

const planetMaterial =
    new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: planetTexture,
        roughness: 0.86,
        metalness: 0.05,
        emissive: 0xffffff,
        emissiveMap: planetTexture,
        emissiveIntensity: 0.42
    });

const planet =
    new THREE.Mesh(
        planetGeometry,
        planetMaterial
    );

planet.receiveShadow =
    true;

planet.scale.set(
    1,
    1,
    1
);

planet.position.set(
    0,
    -20,
    10
);

scene.add(planet);

function getPlanetSurfaceY(x, z) {

    const radius =
        18;

    const localZ =
        z - planet.position.z;

    const horizontalDistanceSquared =
        x * x +
        localZ * localZ;

    const height =
        Math.sqrt(
            Math.max(
                0,
                radius * radius -
                horizontalDistanceSquared
            )
        );

    return planet.position.y + height;
}



const sunlight = new THREE.DirectionalLight(0xffffff, 2.2);
sunlight.position.set(-24, 32, 28);
scene.add(sunlight);
const blackHole = createEndingBlackHole(THREE);
const hole = blackHole.group;
scene.add(hole);
const additive = color => new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
const playerMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.8, roughness: .22, metalness: .25 });
const player = new THREE.Mesh(new THREE.BoxGeometry(PLAYER_CUBE_SIZE, PLAYER_CUBE_SIZE, PLAYER_CUBE_SIZE), playerMaterial);
scene.add(player);
// The same point-up regular hexagon as the portal room, now in world space.
const exitPortal = new THREE.Group();
exitPortal.position.set(-7, getPlanetSurfaceY(-7, 17) + PLAYER_CUBE_HALF + 1.4, 15);
const portalSurface = new THREE.Mesh(new THREE.CircleGeometry(2.25, 6), new THREE.MeshBasicMaterial({
    color: 0x050812, side: THREE.DoubleSide, transparent: true, depthWrite: true
}));
portalSurface.rotation.z = Math.PI / 6;
exitPortal.add(portalSurface);
const fragmentColors = [0xff0000, 0xffff00, 0x00ff00, 0x00ffff, 0x0000ff, 0xff00ff];
fragmentColors.forEach((color, i) => {
    const point = (radius, corner) => {
        const angle = corner * Math.PI / 3 + Math.PI / 6;
        return [Math.cos(angle) * radius, Math.sin(angle) * radius, .01];
    };
    const a = point(2.25, i), b = point(2.34, i);
    const c = point(2.34, i + 1), d = point(2.25, i + 1);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
    const edge = new THREE.Mesh(geometry, additive(color));
    exitPortal.add(edge);
});
scene.add(exitPortal);
const arrivalPortalEffects = createArrivalPortalEffects(THREE, exitPortal);
const aura = new THREE.Mesh(new THREE.SphereGeometry(.85, 24, 16), additive(0xffffff));
aura.material.opacity = .08;
player.add(aura);
const starsData = new Float32Array(2400 * 3);
for (let i = 0; i < starsData.length; i += 3) {
    const v = new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize().multiplyScalar(90 + Math.random() * 150);
    v.toArray(starsData, i);
}
const starsGeometry = new THREE.BufferGeometry();
starsGeometry.setAttribute('position', new THREE.BufferAttribute(starsData, 3));
const stars = new THREE.Points(starsGeometry, new THREE.PointsMaterial({ color: 0xbacfff, size: .18, transparent: true, opacity: .8 }));
scene.add(stars);
const cubes = [];
const cubeGeometry = new THREE.BoxGeometry(.7, .7, .7);
for (let i = 0; i < RESCUE_COUNT - 1; i++) {
    const color = palette[i % palette.length];
    const cube = new THREE.Mesh(cubeGeometry, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: .65, roughness: .3, metalness: .2 }));
    // The explosion throws the cubes upward before the planet pulls them back.
    const angle = i * 2.39996;
    cube.userData.launchVelocity = new THREE.Vector3(Math.cos(angle) * (1.5 + i % 5), 2.5 + (Math.sin(angle) + 1) * 1.8, 1.8 + (i % 7) * .35);
    cube.userData.velocity = cube.userData.launchVelocity.clone();
    cube.userData.landed = false;
    cube.userData.bounces = 0;
    cube.userData.spin = new THREE.Vector3(Math.random(), Math.random(), Math.random());
    scene.add(cube);
    cubes.push(cube);
}
const fallingBodies = cubes;
const reunitedBodies = [...cubes, player];
const endingEffects = createEndingEffects(THREE, scene);
fallingBodies.forEach((body, index) => {
    body.userData.releaseTime = rescueReleaseTime(index);
});
// Fixed simulation steps keep gravity and ground contact consistent at every frame rate.
let cubeTime = 0;
const gravityDirection = new THREE.Vector3();
const contactNormal = new THREE.Vector3();
const localNormal = new THREE.Vector3();
const inverseRotation = new THREE.Quaternion();
const up = new THREE.Vector3(0, 1, 0);
function resetCubes() {
    cubeTime = 0;
    for (const cube of fallingBodies) {
        cube.position.set(0, 0, 3.8);
        cube.rotation.set(0, 0, 0);
        cube.userData.velocity.copy(cube.userData.launchVelocity);
        cube.userData.landed = false;
        cube.userData.bounces = 0;
    }
}
function updateCubes(time, visible) {
    if (visible && cubeTime === 0) cubes.forEach(cube => cube.position.set(0, 0, 3.8));
    const step = 1 / 120;
    while (cubeTime + step <= Math.min(time, 24)) {
        cubeTime += step;
        for (const cube of fallingBodies) {
            const data = cube.userData;
            if (cubeTime < data.releaseTime) continue;
            if (data.landed) continue;
            gravityDirection.subVectors(planet.position, cube.position).normalize();
            data.velocity.addScaledVector(gravityDirection, 4.5 * step);
            data.velocity.multiplyScalar(Math.exp(-.12 * step));
            cube.position.addScaledVector(data.velocity, step);
            cube.rotation.x += data.spin.x * step * 2;
            cube.rotation.y += data.spin.y * step * 2;
            cube.rotation.z += data.spin.z * step * 2;
            contactNormal.subVectors(cube.position, planet.position);
            const distance = contactNormal.length();
            contactNormal.normalize();
            // Project the oriented cube onto the surface normal to keep its corners above ground.
            inverseRotation.copy(cube.quaternion).invert();
            localNormal.copy(contactNormal).applyQuaternion(inverseRotation);
            const halfWidth = .35;
            const halfHeight = halfWidth;
            const support = halfWidth * (Math.abs(localNormal.x) + Math.abs(localNormal.z)) + halfHeight * Math.abs(localNormal.y);
            if (distance < 18 + support) {
                cube.position.copy(planet.position).addScaledVector(contactNormal, 18 + support);
                const inwardSpeed = data.velocity.dot(contactNormal);
                if (inwardSpeed < 0) {
                    data.velocity.addScaledVector(contactNormal, -1.28 * inwardSpeed);
                    data.velocity.multiplyScalar(.6);
                    data.bounces++;
                }
                if (data.bounces >= 3 || data.velocity.length() < .8) {
                    data.landed = true;
                    data.velocity.set(0, 0, 0);
                    cube.quaternion.setFromUnitVectors(up, contactNormal);
                    cube.rotateY(data.spin.y * Math.PI * 2);
                    cube.position.copy(planet.position).addScaledVector(contactNormal, 18 + halfHeight);
                }
            }
        }
    }
    for (const cube of fallingBodies) {
        const age = time - cube.userData.releaseTime;
        cube.visible = visible && age >= 0;
        cube.scale.setScalar(smooth(0, .09, age));
    }
}
const debrisCount = 1600;
const debrisData = new Float32Array(debrisCount * 3);
const velocities = [];
for (let i = 0; i < debrisCount; i++) velocities.push(new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize().multiplyScalar(5 + Math.random() * 16));
const debrisGeometry = new THREE.BufferGeometry();
debrisGeometry.setAttribute('position', new THREE.BufferAttribute(debrisData, 3));
const debris = new THREE.Points(debrisGeometry, new THREE.PointsMaterial({ color: 0xffffff, size: .09, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
scene.add(debris);
const waves = [0, 1, 2].map(i => {
    const wave = new THREE.Mesh(new THREE.TorusGeometry(1, .018, 8, 160), additive(0xffffff));
    wave.rotation.set(i * .6, i * .4, 0);
    scene.add(wave);
    return wave;
});
const flash = document.getElementById('flash');
const conclusion = document.getElementById('conclusion');
const credits = document.getElementById('credits');
const creditsRoll = document.getElementById('credits-roll');
const smooth = (a, b, t) => { const v = THREE.MathUtils.clamp((t - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
let elapsed = 0;
let finished = false;
const groupBounds = new THREE.Box3();
const groupCenter = new THREE.Vector3();
const groupSize = new THREE.Vector3();
const cameraTarget = new THREE.Vector3();
function aimCamera(position, target, fov, roll = 0) {
    camera.position.set(...position);
    camera.up.set(0, 1, 0);
    camera.lookAt(...target);
    camera.rotateZ(roll);
    camera.fov = fov;
    camera.updateProjectionMatrix();
}

function updateStoryCamera(t, charge, exploded) {
    const shot = rescueShot(t);
    if (shot) {
        // Five selected travelers get close-ups; all 35 still emerge and reach the reunion.
        const body = fallingBodies[shot.index];
        fallingBodies.forEach(candidate => { candidate.visible = candidate === body; });
        const side = shot.slot % 2 === 0 ? 1 : -1;
        const sweep = (shot.progress - .5) * side;
        cameraTarget.copy(body.position);
        const distance = 3.8 / Math.min(1, camera.aspect);
        aimCamera(
            [cameraTarget.x + sweep * .9, cameraTarget.y + .65, cameraTarget.z + distance],
            cameraTarget.toArray(), 45, side * .035 * (1 - shot.progress)
        );
        return;
    }
    if (t >= GROUP_TIME) {
        // Fit every body, including the last arrival, inside the letterboxed viewport.
        groupBounds.makeEmpty();
        reunitedBodies.forEach(body => groupBounds.expandByPoint(body.position));
        groupBounds.getCenter(groupCenter);
        groupBounds.getSize(groupSize);
        const reveal = smooth(GROUP_TIME, GROUP_TIME + 2.2, t);
        const verticalFov = THREE.MathUtils.degToRad(48);
        const distance = Math.max(
            (groupSize.y + 3) / (.72 * 2 * Math.tan(verticalFov / 2)),
            (groupSize.x + 4) / (camera.aspect * .8 * 2 * Math.tan(verticalFov / 2))
        ) + groupSize.z / 2;
        const orbit = Math.sin((t - GROUP_TIME) * .12) * 1.1;
        aimCamera(
            [groupCenter.x + orbit, groupCenter.y + distance * .75 + reveal * 2,
                groupCenter.z + distance * .85 + reveal * 2],
            groupCenter.toArray(), 48
        );
        return;
    }
    const pose = approachCamera(t);
    const position = [...pose.position];
    if (t >= BURST_TIME) {
        const shake = exploded ? .16 * (1 - smooth(BURST_TIME, BURST_TIME + RESCUE_START, t)) : charge * .055;
        position[0] += Math.sin(t * 67) * shake;
        position[1] += Math.cos(t * 59) * shake;
    }
    aimCamera(position, pose.target, pose.fov, pose.roll);
}
function frame(time) {
    if (time >= PORTAL_EXIT_DURATION) {
        exitPortal.visible = false;
        storyFrame(time - PORTAL_EXIT_DURATION);
        return;
    }
    const surfaceY = getPlanetSurfaceY(-7, 17);
    const pose = portalExitPose(time, surfaceY);
    exitPortal.visible = pose.portalOpacity > 0;
    exitPortal.children.forEach(mesh => { mesh.material.opacity = pose.portalOpacity; });
    arrivalPortalEffects.update(time, pose);
    player.position.set(pose.x, pose.y, pose.z);
    player.rotation.set(0, pose.rotationY, 0);
    player.scale.setScalar(1);
    playerMaterial.color.setHex(0xffffff);
    playerMaterial.emissive.setHex(0xffffff);
    playerMaterial.emissiveIntensity = 1.8;
    aura.material.color.setHex(0xffffff);
    aura.material.opacity = .04;
    aura.scale.setScalar(1);
    hole.visible = true;
    hole.scale.setScalar(1);
    updateCubes(0, false);
    debris.visible = false;
    waves.forEach(wave => { wave.visible = false; });
    flash.style.opacity = '0';
    light.color.setHex(0xffffff);
    light.intensity = 95;
    player.visible = pose.playerVisible;
    player.scale.setScalar(1);
    const emerge = smooth(1.4, 4.2, time);
    aimCamera(
        [THREE.MathUtils.lerp(-10.5, -11, pose.settle) + Math.sin(emerge * Math.PI) * 1.8,
            THREE.MathUtils.lerp(surfaceY + 2, 5, pose.settle),
            THREE.MathUtils.lerp(23, 34, pose.settle)],
        [THREE.MathUtils.lerp(-7, -4, pose.settle),
            THREE.MathUtils.lerp(surfaceY + 1.4, -2, pose.settle),
            THREE.MathUtils.lerp(15, 9, pose.settle)],
        THREE.MathUtils.lerp(48, 52, pose.settle), -.025 * Math.sin(emerge * Math.PI)
    );
    blackHole.update(time, 0, camera);
    endingEffects.update(-1, camera);
    renderer.render(scene, camera);
}
function storyFrame(t) {
    const beamPose = laserPose(t);
    const charge = beamPose.charge;
    const burst = Math.max(0, t - BURST_TIME);
    const exploded = beamPose.impacted;
    const holeState = blackHolePose(t);
    hole.visible = holeState.visible;
    hole.scale.setScalar(holeState.scale);
    // The protagonist stays planted on the surface and fires toward the horizon.
    player.position.set(-7, getPlanetSurfaceY(-7, 17) + PLAYER_CUBE_HALF, 17);
    player.rotation.set(0, -.4 - smooth(1.5, LASER_FIRE_TIME, t) * .3, 0);
    player.visible = true;
    player.scale.setScalar(1);
    playerMaterial.color.setHex(0xffffff);
    playerMaterial.emissive.setHex(0xffffff);
    playerMaterial.emissiveIntensity = 1.8 + (exploded ? 0 : charge * 1.8);
    aura.material.color.setHex(0xffffff);
    aura.scale.setScalar(1 + (exploded ? 0 : charge * .3));
    aura.material.opacity = exploded ? .04 : .035 + charge * .025;
    updateCubes(burst, exploded);
    if (!exploded) {
        player.visible = true;
        player.scale.setScalar(1);
    }
    debris.visible = exploded && burst < 8;
    if (debris.visible) {
        for (let i = 0; i < debrisCount; i++) velocities[i].clone().multiplyScalar(burst).toArray(debrisData, i * 3);
        debrisGeometry.attributes.position.needsUpdate = true;
        debris.material.opacity = 1 - smooth(1, 7, burst);
    }
    waves.forEach((wave, i) => {
        const age = burst - i * .18;
        wave.visible = exploded && age > 0 && age < 4;
        wave.scale.setScalar(Math.max(.001, 1 + age * (12 + i * 3)));
        wave.material.opacity = 1 - smooth(0, 4, age);
    });
    // The impact triggers one soft flash, synchronized to the projectile arrival.
    const impactFlash = exploded ? .65 * (1 - smooth(0, .6, burst)) : 0;
    const collapseFlash = t >= HOLE_GONE_TIME ? .28 * (1 - smooth(HOLE_GONE_TIME, HOLE_GONE_TIME + .4, t)) : 0;
    flash.style.opacity = String(Math.max(impactFlash, collapseFlash));
    light.color.setHex(0xffffff);
    light.intensity = exploded ? 150 * Math.exp(-burst * .4) + 35 : 95 + charge * 120;
    updateStoryCamera(t, charge, exploded);
    blackHole.update(t, charge, camera);
    endingEffects.update(t, camera);
    stars.rotation.y = t * .006;
    // Drive the roll from the scene clock so tab suspension and Replay stay synchronized.
    const creditsVisible = t >= CREDITS_START && t < CREDITS_END;
    credits.classList.toggle('visible', creditsVisible);
    credits.setAttribute('aria-hidden', String(!creditsVisible));
    if (creditsVisible) {
        const progress = THREE.MathUtils.clamp((t - CREDITS_START) / CREDITS_ROLL_DURATION, 0, 1);
        const viewport = credits.clientHeight;
        const destination = viewport / 2 - creditsRoll.offsetHeight + creditsRoll.lastElementChild.offsetHeight / 2;
        creditsRoll.style.transform = `translateY(${THREE.MathUtils.lerp(viewport, destination, progress)}px)`;
        credits.style.opacity = String(smooth(CREDITS_START, CREDITS_START + 1.2, t) * (1 - smooth(CREDITS_END - 2, CREDITS_END, t)));
    }
    if (t >= CREDITS_END && !finished) {
        finished = true;
        conclusion.classList.add('visible');
        conclusion.setAttribute('aria-hidden', 'false');
        document.getElementById('replay').focus({ preventScroll: true });
    }
    renderer.render(scene, camera);
}
function resize() {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
}
window.addEventListener('resize', resize);
window.addEventListener('keydown', event => {
    if (event.key === 'Escape') void window.pageTransitions.navigate('./index.html');
});
document.getElementById('replay').addEventListener('click', () => {
    elapsed = 0;
    resetCubes();
    credits.classList.remove('visible');
    credits.setAttribute('aria-hidden', 'true');
    credits.style.opacity = '';
    finished = false;
    conclusion.classList.remove('visible');
    conclusion.setAttribute('aria-hidden', 'true');
    document.querySelector('.skip').focus({ preventScroll: true });
});
resize();
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
    const delta = Math.min(clock.getDelta(), .05);
    if (!document.hidden) elapsed += delta;
    frame(elapsed);
});

