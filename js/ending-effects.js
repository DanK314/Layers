import { LASER_FIRE_TIME, LASER_ORIGIN, LASER_TARGET, laserPose } from './ending-camera.js';

export function createEndingEffects(THREE, scene) {
    const smooth = (a, b, t) => THREE.MathUtils.smoothstep(t, a, b);
    const glow = (color, opacity) => new THREE.MeshBasicMaterial({
        color, opacity, transparent: true, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.DoubleSide
    });
    const axis = new THREE.Vector3(0, 1, 0);
    const direction = new THREE.Vector3();
    const head = new THREE.Vector3(), tail = new THREE.Vector3();
    const laser = new THREE.Group();
    const cylinder = new THREE.CylinderGeometry(1, 1, 1, 16);
    const beamLayers = [[.028, 0xffffff, 1], [.085, 0xffffff, .6], [.23, 0xffffff, .1]];
    const beams = beamLayers.map(([radius, color, opacity]) => {
        const beam = new THREE.Mesh(cylinder, glow(color, opacity));
        beam.userData.radius = radius;
        laser.add(beam);
        return beam;
    });
    const helix = new THREE.CatmullRomCurve3(Array.from({ length: 121 }, (_, i) => {
        const phase = i / 120;
        const angle = phase * Math.PI * 8;
        return new THREE.Vector3(Math.cos(angle) * .18, phase - .5, Math.sin(angle) * .18);
    }));
    const coils = [0, 1].map(i => {
        const coil = new THREE.Mesh(new THREE.TubeGeometry(helix, 180, .013, 6, false), glow(0xffffff, i ? .5 : .8));
        laser.add(coil);
        return coil;
    });
    const tip = new THREE.Mesh(new THREE.SphereGeometry(.14, 20, 12), glow(0xffffff, 1));
    laser.add(tip);
    const pressureRings = Array.from({ length: 5 }, () => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(.32, .012, 6, 48), glow(0xffffff, .65));
        ring.rotation.x = Math.PI / 2;
        laser.add(ring);
        return ring;
    });
    const ionData = new Float32Array(120 * 3);
    const ionGeometry = new THREE.BufferGeometry();
    ionGeometry.setAttribute('position', new THREE.BufferAttribute(ionData, 3));
    const ions = new THREE.Points(ionGeometry, new THREE.PointsMaterial({
        color: 0xffffff, size: .035, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    ions.frustumCulled = false;
    laser.add(ions);
    scene.add(laser);
    const afterimage = new THREE.Mesh(cylinder, glow(0xffffff, .1));
    scene.add(afterimage);
    const origin = new THREE.Vector3().fromArray(LASER_ORIGIN);
    const muzzle = new THREE.Group();
    muzzle.position.fromArray(LASER_ORIGIN);
    const chargeAim = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1),
        new THREE.Vector3().fromArray(LASER_TARGET).sub(origin).normalize());
    muzzle.quaternion.copy(chargeAim);
    const chargeOrb = new THREE.Mesh(new THREE.SphereGeometry(.2, 24, 16), glow(0xffffff, 1));
    muzzle.add(chargeOrb);
    const shellMaterial = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { time: { value: 0 }, charge: { value: 0 } },
        vertexShader: `varying vec3 n; varying vec3 v; varying vec3 p;
            void main(){p=position;n=normalize(normalMatrix*normal);
            vec4 mv=modelViewMatrix*vec4(position,1.);v=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
        fragmentShader: `varying vec3 n; varying vec3 v; varying vec3 p;
            uniform float time; uniform float charge;
            void main(){
                float rim=pow(1.-abs(dot(normalize(n),normalize(v))),2.5);
                float veins=pow(.5+.5*sin(p.y*24.+sin(p.x*18.+time*3.)*2.-time*6.),9.);
                float light=rim*(.35+charge*.65)+veins*.35*charge;
                gl_FragColor=vec4(vec3(1.),light*.7);
            }`
    });
    const chargeShell = new THREE.Mesh(new THREE.SphereGeometry(.5, 40, 24), shellMaterial);
    muzzle.add(chargeShell);
    const chargeRings = Array.from({ length: 6 }, (_, index) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(.72 + index * .14, .012, 8, 96, Math.PI * 1.65), glow(0xffffff, .6));
        muzzle.add(ring);
        return ring;
    });
    const chargeData = new Float32Array(144 * 3);
    const streakData = new Float32Array(144 * 6);
    const chargeGeometry = new THREE.BufferGeometry();
    chargeGeometry.setAttribute('position', new THREE.BufferAttribute(chargeData, 3));
    const streakGeometry = new THREE.BufferGeometry();
    streakGeometry.setAttribute('position', new THREE.BufferAttribute(streakData, 3));
    const chargeParticles = new THREE.Points(chargeGeometry, new THREE.PointsMaterial({
        color: 0xffffff, size: .032, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    const chargeStreaks = new THREE.LineSegments(streakGeometry, new THREE.LineBasicMaterial({
        color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    chargeParticles.frustumCulled = chargeStreaks.frustumCulled = false;
    muzzle.add(chargeParticles, chargeStreaks);
    scene.add(muzzle);
    // The firing shock expands independently while the charging field contracts away.
    const discharge = new THREE.Group();
    discharge.position.copy(origin);
    discharge.quaternion.copy(chargeAim);
    const dischargeRings = [0, 1, 2].map(index => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1, .014, 8, 96), glow(0xffffff, .6));
        ring.position.z = index * .15;
        discharge.add(ring);
        return ring;
    });
    scene.add(discharge);

    return {
        update(time) {
            const pose = laserPose(time);
            laser.visible = pose.active;
            afterimage.visible = pose.active;
            if (pose.active) {
                head.fromArray(pose.head); tail.fromArray(pose.tail);
                direction.subVectors(head, tail);
                const length = Math.max(.025, direction.length());
                laser.position.copy(head).add(tail).multiplyScalar(.5);
                if (direction.lengthSq() > 0) laser.quaternion.setFromUnitVectors(axis, direction.normalize());
                beams.forEach(beam => beam.scale.set(beam.userData.radius, length, beam.userData.radius));
                coils.forEach((coil, i) => {
                    coil.scale.y = length;
                    coil.rotation.y = time * (i ? -9 : 12) + i * Math.PI;
                });
                tip.position.y = length / 2;
                tip.scale.set(1, 1.8, 1);
                pressureRings.forEach((ring, i) => {
                    const phase = (i / 5 + time * 1.5) % 1;
                    ring.position.y = (phase - .5) * length;
                    ring.scale.setScalar(.5 + (1 - phase) * 1.2);
                    ring.material.opacity = Math.sin(phase * Math.PI) * .6;
                });
                for (let i = 0; i < 120; i++) {
                    const phase = (i * .618034 + time * .9) % 1;
                    const angle = i * 2.39996 + time * 4;
                    const radius = .2 + (1 - phase) * .65;
                    ionData[i * 3] = Math.cos(angle) * radius;
                    ionData[i * 3 + 1] = (phase - .5) * length;
                    ionData[i * 3 + 2] = Math.sin(angle) * radius;
                }
                ionGeometry.attributes.position.needsUpdate = true;
                direction.subVectors(head, origin);
                afterimage.position.copy(head).add(origin).multiplyScalar(.5);
                afterimage.scale.set(.035, Math.max(.001, direction.length()), .035);
                if (direction.lengthSq() > 0) afterimage.quaternion.setFromUnitVectors(axis, direction.normalize());
            }
            muzzle.visible = time > 1.5 && time < LASER_FIRE_TIME + .35;
            const chargeAge = Math.max(0, time - 1.5);
            const compression = smooth(LASER_FIRE_TIME - .7, LASER_FIRE_TIME, time);
            const fade = 1 - smooth(LASER_FIRE_TIME, LASER_FIRE_TIME + .35, time);
            muzzle.scale.setScalar((.25 + pose.charge * .75) * fade);
            const spin = chargeAge * 1.1 + Math.pow(chargeAge, 3) * .32;
            chargeRings.forEach((ring, i) => {
                const sign = i % 2 ? -1 : 1;
                ring.rotation.set(Math.sin(spin * .45 + i) * (1 - compression) * .8,
                    Math.cos(spin * .35 + i) * (1 - compression) * .8,
                    sign * spin + i * Math.PI / 3);
                ring.scale.setScalar(1.5 - pose.charge * .5 - compression * .4);
                ring.position.z = (i - 2.5) * (.05 + compression * .12);
                ring.material.opacity = .2 + pose.charge * .5;
            });
            chargeOrb.scale.setScalar((.3 + pose.charge * 1.8) * (1 - compression * .35));
            chargeShell.scale.setScalar((.25 + pose.charge * 1.3) * (1 - compression * .35));
            shellMaterial.uniforms.time.value = time;
            shellMaterial.uniforms.charge.value = pose.charge;
            const intake = chargeAge * .45 + chargeAge * chargeAge * .13;
            for (let i = 0; i < 144; i++) {
                const phase = (i * .754877666 + intake) % 1;
                const radius = .2 + (1 - phase) * (3 - compression * .9);
                const angle = i * 2.39996 + spin * .45 + phase * Math.PI * 2;
                const depth = Math.sin(i * 1.73) * .5;
                const x = Math.cos(angle) * radius;
                const y = Math.sin(angle) * radius;
                const z = depth * radius;
                chargeData.set([x, y, z], i * 3);
                streakData.set([x, y, z,
                    Math.cos(angle - .08) * (radius + .1 + pose.charge * .18),
                    Math.sin(angle - .08) * (radius + .1 + pose.charge * .18),
                    depth * (radius + .15)], i * 6);
            }
            chargeGeometry.attributes.position.needsUpdate = true;
            streakGeometry.attributes.position.needsUpdate = true;
            chargeParticles.material.opacity = .15 + pose.charge * .65;
            chargeStreaks.material.opacity = .08 + pose.charge * .3;
            const firingAge = time - LASER_FIRE_TIME;
            discharge.visible = firingAge >= 0 && firingAge < .65;
            dischargeRings.forEach((ring, i) => {
                const age = Math.max(0, firingAge - i * .07);
                ring.visible = firingAge >= i * .07;
                ring.scale.setScalar(.3 + age * (6 + i * 2));
                ring.material.opacity = (1 - smooth(0, .5, age)) * .65;
            });
        }
    };
}
