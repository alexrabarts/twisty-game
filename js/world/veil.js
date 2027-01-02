// Veil: a high waterfall in the air. Streams (js/world/streams.js) lays water on the land, and a fall of a few metres is
// well drawn so; the Staubbach was not. It leaves its cliff at the lip, falls nearly 300 m free, and by half way it is no
// water any more but a veil: heads of it that run down with a tail behind each, torn sideways by the wind, and spray at
// the foot. Drawn as a strip on the rock it was a band of white paint.
//
//   find    the mapped falls of a run that are high enough, and the rows of the run that belong to them
//   path    where the water falls: out from the lip and never back into the rock, a row every few metres
//   ribbon  one strip of triangles a fall, turned about its own line to the eye, so a veil has no edge-on side
//   shader  the pattern runs in seconds since the lip, not in metres: slow at the top, and as fast as spray falls below
class Veil {
    // A mapped fall of this much (m). Lower ones are Streams' strips, which stand off the rock a little
    static get DROP_M() { return 150; }
    static get RULE() {
        return {
            // the rows down a fall and the points across
            rows: 56, parts: 6,
            // spray falls no faster than this (m/s)
            fastMs: 27,
            // the water stands off the rock (m) at the lip and at the foot
            offM: [0.8, 4],
            // half its width at the lip (m), and the share of the fall's mapped width it has below
            halfM: 1.7, wide: 1,
            // the ribbon is this much wider than the water, for the spray that drifts off it
            spray: 3,
            // how far the foot is blown along the cliff (m)
            windM: 7,
            fadeM: [2400, 3200]
        };
    }

    // { run, from, to, top, foot, drop, width } of each high fall of the runs
    static find(runs) {
        const out = [];
        for (const run of runs) for (let i = 0; i < run.n; i++) {
            if (!run.fall[i] || run.slope[i] < 1.2) continue;
            let to = i;
            while (to + 1 < run.n && run.slope[to + 1] >= 1.2) to++;
            const drop = run.y[i] - run.y[to];
            if (drop >= Veil.DROP_M) out.push({ run, from: i, to, top: [run.x[i], run.y[i], run.z[i]], foot: [run.x[to], run.y[to], run.z[to]], drop, width: run.width[to] });
            i = to;
        }
        return out;
    }

    // The rows a veil stands for: Streams leaves their strip out (`run.veiled`)
    static mark(falls) {
        for (const { run, from, to } of falls) {
            run.veiled = run.veiled || new Uint8Array(run.n);
            run.veiled.fill(1, from, to + 1);
        }
        return falls;
    }

    // Seconds since the lip after `m` metres
    static seconds(m) {
        const v = Veil.RULE.fastMs, until = v * v / 19.62;
        return m < until ? Math.sqrt(m / 4.905) : v / 9.81 + (m - until) / v;
    }

    // The fall's line, one place a row: { x, y, z, t, fx, fz }, or null where the land is not here yet. `land(x, z)`
    static path(fall, land) {
        const R = Veil.RULE, [x0, , z0] = fall.top, [x1, y1, z1] = fall.foot, top = land(x0, z0);
        if (top === null || land(x1, z1) === null) return null;
        // (the lip as the land is drawn there, as the brook above it is)
        const y0 = Math.min(fall.top[1], top), long = Math.hypot(x1 - x0, z1 - z0) || 1, fx = (x1 - x0) / long, fz = (z1 - z0) / long, rows = [];
        let out = 0;
        for (let k = 0; k <= R.rows; k++) {
            const t = k / R.rows, y = y0 + (y1 - y0) * t;
            // (out until the rock is under it; the foot's own place is as far as it may go)
            while (out < long) {
                const h = land(x0 + fx * out, z0 + fz * out);
                if (h === null || h <= y + 0.3) break;
                out += 0.5;
            }
            const off = out + R.offM[0] + (R.offM[1] - R.offM[0]) * t;
            rows.push({ x: x0 + fx * off, y, z: z0 + fz * off, t, fx, fz });
        }
        // (the face's own steps evened out, but never into it: each row at least where it was)
        for (let pass = 0; pass < 6; pass++) {
            const was = rows.map(r => (r.x - x0) * fx + (r.z - z0) * fz);
            for (let k = 1; k < rows.length - 1; k++) {
                const d = Math.max(was[k], (was[k - 1] + was[k + 1]) / 2);
                rows[k].x = x0 + fx * d; rows[k].z = z0 + fz * d;
            }
        }
        return rows;
    }

    static geometry(fall, rows) {
        const R = Veil.RULE, positions = [], veil = [], wind = [], index = [], [ox, oy, oz] = fall.foot, across = R.parts + 1, below = fall.width * R.wide;
        for (const r of rows) {
            const half = R.halfM + (below - R.halfM) * Math.pow(r.t, 0.65), fell = Veil.seconds((rows[0].y - r.y));
            for (let c = 0; c < across; c++) {
                positions.push(r.x - ox, r.y - oy, r.z - oz);
                veil.push(c * 2 / R.parts - 1, half, r.t, fell);
                // (along the cliff)
                wind.push(-r.fz, r.fx);
            }
        }
        for (let k = 0; k + 1 < rows.length; k++) for (let c = 0; c < R.parts; c++) {
            const a = k * across + c, b = a + across;
            index.push(a, b, a + 1, a + 1, b, b + 1);
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute('aVeil', new THREE.Float32BufferAttribute(veil, 4));
        geometry.setAttribute('aWind', new THREE.Float32BufferAttribute(wind, 2));
        geometry.setIndex(index);
        geometry.computeBoundingSphere();
        geometry.boundingSphere.radius += below * R.spray + R.windM;
        return geometry;
    }

    static get SHADER() {
        const R = Veil.RULE, f = v => (Number.isInteger(v) ? `${v}.0` : `${v}`);
        return {
            vertexShader: `
attribute vec4 aVeil;
attribute vec2 aWind;
uniform float uStreamTime;
uniform float uStreamPixel;
varying vec4 vVeil;
varying vec2 vVeilFar;
void main() {
    vec3 at = (modelMatrix * vec4(position, 1.0)).xyz;
    vec2 eye = cameraPosition.xz - at.xz;
    float far = length(vec3(eye, cameraPosition.y - at.y));
    // The wind leans on it more the longer it has fallen, in gusts that run down it
    float gust = sin(uStreamTime * 0.37699 - aVeil.w * 0.5) * 0.6 + sin(uStreamTime * 0.87965 - aVeil.w * 0.9) * 0.25;
    at.xz += aWind * aVeil.z * aVeil.z * ${f(R.windM)} * (0.7 + gust);
    // Turned to the eye about its own line, and never thinner than a pixel and a half
    vec2 side = normalize(vec2(eye.y, -eye.x) + vec2(1e-4, 0.0));
    if (dot(side, aWind) < 0.0) side = -side;
    float half_ = max(aVeil.y, far * uStreamPixel * 0.75);
    at.xz += side * aVeil.x * half_ * ${f(R.spray)};
    vec4 view = viewMatrix * vec4(at, 1.0);
    gl_Position = projectionMatrix * view;
    // (drawn a little nearer the eye, in its own place on the screen: a rib of the cliff beside it cut its edge off)
    vec4 pulled = projectionMatrix * vec4(view.xyz * 0.96, 1.0);
    gl_Position.z = pulled.z / pulled.w * gl_Position.w;
    vVeil = vec4(aVeil.x * aVeil.y * ${f(R.spray)}, aVeil.y, aVeil.z, aVeil.w);
    vVeilFar = vec2(far, aVeil.y / half_);
}`,
            fragmentShader: `
uniform sampler2D tWaves;
uniform float uStreamTime;
uniform vec3 uVeil;
varying vec4 vVeil;
varying vec2 vVeilFar;
void main() {
    float x = vVeil.x, halfW = vVeil.y, t = vVeil.z, run = vVeil.w - uStreamTime;
    // Threads, drawn out down the fall, and the heads of water that run down it with their tails above them. Each
    // reads its own part of the picture, and slides a little to the side as it falls
    float thread = texture2D(tWaves, vec2(x * 0.085 + 0.13, run * 0.1)).b;
    float fine = texture2D(tWaves, vec2(x * 0.21 - 0.31, run * 0.19 + 0.4)).b;
    float heads = texture2D(tWaves, vec2(x * 0.031 + 0.57 + 0.03 * sin(run * 0.9), run * 0.21 + 0.23)).b;
    float slow = texture2D(tWaves, vec2(x * 0.019 + 0.77, run * 0.0575)).b;
    float torn = smoothstep(0.04, 0.5, t);
    // Its edge: nearly straight at the lip, and below in tongues as the heads come by
    float edge = halfW * (1.0 + torn * (0.9 * (heads - 0.5) + 0.7 * (slow - 0.5)));
    float body = 1.0 - smoothstep(edge * (1.0 - 0.3 - 0.5 * torn), edge * (1.05 + 0.25 * torn), abs(x));
    float water = smoothstep(0.24, 0.72, thread * 0.45 + heads * 0.4 + fine * 0.15 + 0.16 * (1.0 - torn));
    float thick = body * mix(1.0, 0.1 + 1.1 * water, 0.35 + 0.65 * torn) * (1.0 - 0.45 * smoothstep(0.6, 1.0, t));
    // The spray that drifts off it on the wind's side, thicker to the foot
    float lee = x / (halfW * ${f(R.spray)});
    float drift = (1.0 - smoothstep(0.1, 1.0, lee > 0.0 ? lee : -lee * 1.9)) * smoothstep(0.12, 0.8, t) * (0.1 + 0.9 * slow) * (0.6 + 0.8 * heads) * 0.62;
    float ends = smoothstep(0.0, 0.012, t) * (1.0 - smoothstep(0.93, 1.0, t));
    float alpha = (1.0 - (1.0 - 0.94 * thick) * (1.0 - drift)) * ends * mix(1.0, vVeilFar.y, 0.8) * (1.0 - smoothstep(${f(R.fadeM[0])}, ${f(R.fadeM[1])}, vVeilFar.x));
    if (alpha < 0.004) discard;
    // (the thick of it is the whitest; spray lets the cliff's own dark through and is a little blue)
    vec3 tone = uVeil * mix(vec3(0.80, 0.86, 0.94), vec3(1.0), smoothstep(0.1, 0.7, thick)) * (0.82 + 0.3 * fine);
    gl_FragColor = vec4(tone, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`
        };
    }

    static material() {
        if (Veil.shared) return Veil.shared;
        const u = Streams.uniforms;
        if (!u.tWaves.value) u.tWaves.value = Water.waveTexture();
        Veil.shared = new THREE.ShaderMaterial({ uniforms: { uStreamTime: u.uStreamTime, uStreamPixel: u.uStreamPixel, tWaves: u.tWaves, uVeil: { value: new THREE.Color(1, 1, 1) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...Veil.SHADER });
        return Veil.shared;
    }

    // The fall's mesh, or null while its land is not here
    static mesh(fall, land) {
        const rows = Veil.path(fall, land);
        if (!rows) return null;
        const mesh = new THREE.Mesh(Veil.geometry(fall, rows), Veil.material());
        mesh.name = 'streams:veil';
        mesh.position.set(...fall.foot);
        mesh.updateMatrixWorld();
        // (after the streams and before the mist at its foot)
        mesh.renderOrder = 0;
        mesh.userData.skipCulling = true;
        mesh.userData.triangles = mesh.geometry.index.count / 3;
        return mesh;
    }

    static keyOf([x, , z]) { return `${Math.floor(x / WorldData.TILE_M)},${Math.floor(z / WorldData.TILE_M)}`; }

    // Once a frame (Streams.frame): a veil hangs while the land of its lip and its foot is drawn. One is built a frame
    static frame(env, state) {
        if (!state.high || !state.high.length) return;
        const hung = state.veils || (state.veils = new Map());
        let built = false;
        for (const fall of state.high) {
            const here = env.tileMeshes.has(Veil.keyOf(fall.top)) && env.tileMeshes.has(Veil.keyOf(fall.foot)), mesh = hung.get(fall);
            if (!here && mesh) {
                state.group.remove(mesh);
                mesh.geometry.dispose();
                hung.delete(fall);
            }
            if (!here || mesh || built) continue;
            const made = Veil.mesh(fall, (x, z) => env.ground.tileHeight(x, z));
            if (!made) continue;
            built = true;
            hung.set(fall, made);
            state.group.add(made);
        }
    }

    // White water in the sun, and the sky's own colour in the shade
    static light(game) {
        if (!Veil.shared) return;
        const sun = game.directionalLight, sky = game.hemisphereLight || game.ambientLight, c = Veil.shared.uniforms.uVeil.value.setRGB(0, 0, 0);
        if (sun) c.add(Streams.tint(sun, 0.3));
        if (sky) c.add(Streams.tint(sky, 0.6));
        if (!sun && !sky) c.setRGB(0.8, 0.84, 0.88);
    }

    static clear(state) {
        for (const mesh of state.veils ? state.veils.values() : []) mesh.geometry.dispose();
        state.veils = null;
    }
}
