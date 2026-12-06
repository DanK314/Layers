// These effects belong to the existing hexagonal arrival portal on the planet.
export function createArrivalPortalEffects(THREE, portal) {
    const glow = color => new THREE.MeshBasicMaterial({ color, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const rings = [0, 1].map(index => {
        const ring = new THREE.Mesh(new THREE.RingGeometry(2.52 + index * .22, 2.55 + index * .22, 6),
            glow(index ? 0xddaaff : 0x8befff));
        ring.position.z = .03;
        portal.add(ring);
        return ring;
    });
    const particles = new Float32Array(96 * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(particles, 3));
    const sparks = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xbbefff,
        size: .035, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    portal.add(sparks);
    return {
        update(time, pose) {
            const windup = 1 - pose.opening;
            portal.scale.set(.012 + pose.opening * .988, .12 + Math.sqrt(pose.opening) * .88, 1);
            rings.forEach((ring, index) => {
                ring.rotation.z = Math.PI / 6 + (index ? -1 : 1) * (windup * Math.PI + time * .12);
                ring.scale.setScalar(1 + windup * (1.2 + index * .4));
                ring.material.opacity = pose.portalOpacity * (.3 + windup * .6);
            });
            for (let i = 0; i < 96; i++) {
                const angle = i * 2.39996 + time * (i % 2 ? -.6 : .6);
                const phase = (i * .618034 + time * .4) % 1;
                const radius = 2.45 + phase * (.35 + windup * 2);
                particles[i * 3] = Math.cos(angle) * radius;
                particles[i * 3 + 1] = Math.sin(angle) * radius;
                particles[i * 3 + 2] = .08 + phase * .25;
            }
            geometry.attributes.position.needsUpdate = true;
            sparks.material.opacity = pose.portalOpacity * (.25 + windup * .75);
        }
    };
}
