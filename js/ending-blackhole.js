// Shared by the opening and ending. An art-directed lensing approximation: a hot disk, its folded image, and a dark shadow.
// One camera-facing surface keeps the silhouette intact throughout the camera orbit.
export function createEndingBlackHole(THREE) {
    const material = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: true,
        uniforms: { time: { value: 0 }, energy: { value: 0 }, inclination: { value: .18 } },
        vertexShader: `
            varying vec2 p;
            void main() {
                p = position.xy;
                vec4 center = modelViewMatrix * vec4(0., 0., 0., 1.);
                float scale = length(modelMatrix[0].xyz);
                float distance = max(1., -center.z);
                // Put the apparent horizon in front of the center, preserving its angular size.
                float front = min(3.1 * scale, distance * .45);
                center.xy += position.xy * scale * (distance - front) / distance;
                center.z += front;
                gl_Position = projectionMatrix * center;
            }`,
        fragmentShader: `
            varying vec2 p;
            uniform float time;
            uniform float energy;
            uniform float inclination;
            float hash(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
            float noise(vec2 q) {
                vec2 i = floor(q), f = fract(q);
                f = f * f * (3. - 2. * f);
                return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x),
                    mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
            }
            float flow(float radius, float angle) {
                float orbit = angle - time * (1.6 + energy * .9) / max(.7, radius * .16);
                // Circular coordinates avoid a seam at atan's wrap and carry bright knots around the disk.
                float grain = noise(vec2(cos(orbit), sin(orbit)) * 7. + radius * 3.);
                float ribbons = .5 + .5 * sin(radius * 47. + grain * 3. + orbit * 4.);
                float filaments = .5 + .5 * sin(radius * 113. - orbit * 13. + grain * 5.);
                float spiral = pow(.5 + .5 * sin(orbit * 3. + radius * 2.4), 5.);
                return (.24 + .38 * ribbons + .18 * filaments) * (.45 + spiral * 1.8);
            }
            vec3 heat(float radius) {
                float hot = exp(-max(0., radius - 3.1) * .43);
                return vec3(mix(.5, 1., hot));
            }
            void main() {
                // A slight slant gives the disk a cinematic diagonal without tilting the shadow.
                vec2 q = mat2(.9982, -.06, .06, .9982) * p;
                float r = length(q);
                float aa = max(fwidth(r), .008);
                float shadow = 1. - smoothstep(3.04 - aa, 3.04 + aa, r);
                float tilt = inclination;
                vec2 diskPoint = vec2(q.x, (q.y + .12) / tilt);
                float diskRadius = length(diskPoint);
                float angle = atan(diskPoint.y, diskPoint.x);
                float diskMask = smoothstep(3.12, 3.38, diskRadius)
                    * (1. - smoothstep(8.5, 11., diskRadius));
                // The near side crosses in front; the far side disappears behind the shadow.
                diskMask *= mix(1. - shadow, 1., 1. - smoothstep(-.12, .02, q.y));
                float doppler = 1. + .55 * -q.x / max(diskRadius, 1.);
                float diskLight = diskMask * flow(diskRadius, angle) * doppler
                    * pow(3.2 / max(3.2, diskRadius), 1.35) * 2.8;

                // Fold the far disk up over the horizon, with a fainter secondary image below.
                float lensRadius = length(vec2(q.x, q.y / 1.055));
                float lensDepth = (lensRadius - 3.12) / 1.55;
                float lensMask = smoothstep(0., .07, lensDepth)
                    * (1. - smoothstep(.65, 1., lensDepth));
                float sourceRadius = 3.2 + max(0., lensDepth) * 5.8;
                float upper = smoothstep(-.25, .7, q.y);
                float lensLight = lensMask * flow(sourceRadius, atan(q.y, q.x))
                    * mix(.22, 1.5, upper) * (1. - shadow);

                float ringDistance = abs(r - 3.095);
                float photon = exp(-ringDistance / .024) * 2.4;
                float halo = exp(-ringDistance / .17) * .24
                    + exp(-ringDistance / .64) * .065;
                halo *= 1. - shadow;
                float diskGlow = exp(-abs(q.y + .12) / (.16 + abs(q.x) * .018))
                    * smoothstep(2.9, 3.5, abs(q.x))
                    * (1. - smoothstep(7., 12., abs(q.x))) * .2;
                vec3 radiance = heat(diskRadius) * diskLight
                    + heat(sourceRadius) * lensLight
                    + vec3(1.) * (photon + halo + diskGlow);
                radiance *= 1. + energy * .65;
                // Preserve a black center even at full charge instead of filling it with rainbow light.
                float alpha = max(shadow, clamp(max(radiance.r, max(radiance.g, radiance.b)), 0., 1.));
                if (alpha < .003) discard;
                gl_FragColor = vec4(radiance / max(alpha, .001), alpha);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(25, 25), material);
    mesh.frustumCulled = false;
    const group = new THREE.Group();
    group.add(mesh);
    const viewOffset = new THREE.Vector3();
    return {
        group,
        update(time, energy, camera) {
            material.uniforms.time.value = time;
            material.uniforms.energy.value = energy;
            viewOffset.subVectors(camera.position, group.position);
            material.uniforms.inclination.value = THREE.MathUtils.clamp(
                .13 + Math.abs(viewOffset.y) / Math.max(1, viewOffset.length()) * .48, .14, .34
            );
        }
    };
}
