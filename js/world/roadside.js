// Roadside: what grows and what lies beside a world's road near the camera, the 'roadside' effect of js/effects.js.
// The land alone is a smooth sheet with a picture of grass and rock on it. This stands the real shapes on it:
//
//   grass     blades in clumps, thick close by and thinner with distance; each blade that is left grows wider as others
//             go, so the cover stays the same and nothing pops
//   crags     every steep bank and rock face drawn again as broken granite: a fine mesh over the land, pushed out block by
//             block along the rock's joints, so the face has ledges, corners and shade, and runs out into the grass
//   boulders  loose granite on open ground, most of it under the steep faces it fell from
//   shrubs    low leafy mounds (alpine rose, juniper) in patches
//   flowers   in drifts through the grass
//
// Where a thing may stand is GroundCover.site's rule: never on a road, a verge, paving, a wall's coping, water or a
// tunnel. Nothing here is solid, as nothing of the ground cover is: a crag stands only on a bank too steep to ride, and
// a loose stone that a wheel would meet keeps BOULDER_CLEAR_M from every road.
//
// The land is cut into chunks. Each chunk has one instanced mesh for each kind, so the camera's frustum leaves out what
// is behind the rider. A kind's geometry has its parts (blades, leaves) in the order they are given up, and a chunk
// further off draws the same instances with a shorter list (Roadside.lod): a change of list is not seen, because the
// shader has by then shrunk what the shorter list leaves out.
const Roadside = {
    CHUNK_M: 16,
    // (the crags' sheets are few triangles each: larger chunks, fewer draws)
    CRAG_CHUNK_M: 32,
    sizeOf: kind => kind === 'crag' ? Roadside.CRAG_CHUNK_M : Roadside.CHUNK_M,
    // By level: how far each kind goes (m), and the metres between places. `fine` is the reach of the close lattice (the
    // three places in four between those of the wide one). `blades`: the share of a clump's blades kept at all
    LEVELS: {
        low: { grass: 42, fine: 0, crag: 90, stone: 45, shrub: 60, flower: 22, blades: 0.5, budgetMs: 1, steps: [0.5, 1, 1], stepM: [14, 36] },
        high: { grass: 110, fine: 34, crag: 200, stone: 90, shrub: 110, flower: 40, blades: 1, budgetMs: 2, steps: [0.25, 0.5, 1], stepM: [30, 80] }
    },
    GRASS_M: 1,
    CRAG_M: 2,
    // A part is whole within FULL_M; past it the share kept falls as (FULL_M / distance) ^ FALL
    FULL_M: 12,
    FALL: 1.15,
    BOULDER_CLEAR_M: 2.2,
    // The slope (0 flat, 1 upright: 1 less the normal's rise) from which a bank is crag, and at which it is all crag
    CRAG_FROM: 0.2,
    CRAG_ALL: 0.36,
    CRAG_UPRIGHT: 0.64,
    // How far the rock stands out of the bank (m), and how far under the land its sheet lies where there is none
    CRAG_OUT_M: 1.15,
    CRAG_UNDER_M: 0.3,
    CRAG_LOOK_M: 2,
    // The most one cell of the sheet may fall, in its own widths (half that for a wide cell)
    CRAG_DROP: 6,
    // The metres the eye moves before the chunks are listed again; the ms given to a first set, and to a chunk that is
    // missing right by the camera
    LIST_M: 2,
    FIRST_MS: 220,
    NEAR_MS: 4,
    // Past this a blade and a leaf are one triangle each (m)
    SIMPLE_M: 22,
    // How far off a shrub, a stone or a crag still throws a shadow (m)
    SHADOW_M: 45,

    get uniforms() {
        if (!Roadside.shared) {
            Roadside.shared = {
                uRoadsideTime: { value: 0 },
                uRoadsideWind: { value: 0.5 },
                uRoadsideWet: { value: 0 },
                uRoadsideRider: { value: new THREE.Vector4(0, -1e6, 0, 0) },
                tRockNormal: { value: null },
                tRockGrain: { value: null }
            };
        }
        return Roadside.shared;
    },

    set(game, level) {
        const on = level !== 'off';
        Roadside.level = level;
        if (!on || (Roadside.scatter && Roadside.scatter.level !== level)) Roadside.drop();
        Roadside.on = on;
        Roadside.hideTufts(on);
        GroundCover.uniforms.uCoverClumps.value = on ? 0.25 : 1;
        if (on) Roadside.loadRock(game);
    },

    // The few leaf plants the scenery stands along the road give way to these (the material is made with the first of them)
    hideTufts(on) {
        if (typeof Scenery !== 'undefined' && Scenery.tuftMaterial) Scenery.tuftMaterial.visible = !on;
    },

    // The two pictures of broken granite (tools/blender/rockface_detail.py). Until they are here a stone has its shape
    // and its colour and no grain
    loadRock(game) {
        if (Roadside.loading || typeof SceneAssets === 'undefined' || !SceneAssets.loadImage) return;
        Roadside.loading = Promise.all(['assets/rockface/normal.webp', 'assets/rockface/detail.webp'].map(url => SceneAssets.loadImage(url))).then(images => {
            const anisotropy = game && game.renderer && game.renderer.capabilities ? Math.min(8, game.renderer.capabilities.getMaxAnisotropy()) : 1;
            [Roadside.uniforms.tRockNormal, Roadside.uniforms.tRockGrain].forEach((uniform, k) => {
                const texture = new THREE.Texture(images[k]);
                texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
                texture.anisotropy = anisotropy;
                texture.needsUpdate = true;
                const flat = uniform.value;
                uniform.value = texture;
                if (flat) flat.dispose();
            });
        }).catch(error => {
            Roadside.loading = null;
            console.warn('Roadside: the rock pictures did not load, the stones stay plain:', error);
        });
    },

    // One pixel, for a sampler with no picture yet
    flat(r, g, b) {
        const texture = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
        texture.needsUpdate = true;
        return texture;
    },

    // The share of a chunk's parts kept `d` metres off; the shader reads the same rule (Roadside.KEEP_GLSL)
    keep(d) {
        return Math.min(1, Math.pow(Roadside.FULL_M / Math.max(d, 0.001), Roadside.FALL));
    },

    // ---- Shapes

    // The vertices of parts in the order they are given up. `side` is the half width a vertex stands from its part's
    // own line, which the shader widens; `part` its rank in the clump, its height share and how far it bends
    build() {
        return { position: [], side: [], part: [], normal: [], color: [], ends: [] };
    },

    // (the triangles of a part share their corners: the vertices are most of what the plants cost, on a phone's small
    // frame as on a large one)
    finish(raw) {
        const geometry = new THREE.BufferGeometry(), names = ['position', 'side', 'part', 'normal', 'color'], kept = [], index = [];
        for (let p = 0, from = 0; p < raw.ends.length; from = raw.ends[p++]) {
            const seen = new Map();
            for (let v = from; v < raw.ends[p]; v++) {
                const key = names.map(name => raw[name].slice(v * 3, v * 3 + 3).join()).join();
                if (!seen.has(key)) { seen.set(key, kept.length); kept.push(v); }
                index.push(seen.get(key));
            }
        }
        for (const name of names) geometry.setAttribute(name, new THREE.Float32BufferAttribute(kept.flatMap(v => raw[name].slice(v * 3, v * 3 + 3)), 3));
        geometry.setIndex(index);
        geometry.userData.linearColors = true;
        geometry.userData.ends = raw.ends;
        return geometry;
    },

    // The geometry's first parts as a geometry of its own, over the same buffers: what is left at a share `keep`
    lod(geometry, share) {
        const ends = geometry.userData.ends;
        const parts = Math.max(1, Math.min(ends.length, Math.ceil(ends.length * share)));
        const held = geometry.userData.lods || (geometry.userData.lods = new Map());
        if (!held.has(parts)) {
            const less = new THREE.BufferGeometry();
            for (const name of Object.keys(geometry.attributes)) less.setAttribute(name, geometry.attributes[name]);
            less.setIndex(geometry.index);
            less.setDrawRange(0, ends[parts - 1]);
            less.userData = { linearColors: true };
            held.set(parts, less);
        }
        return held.get(parts);
    },

    // One leaf or blade: a strip from its foot to a point. `lean` is how far the tip goes out along (dx, dz)
    blade(raw, { x, z, y = 0, dx, dz, h, lean, half, rank, tone, joints = 2, stiff = 0 }) {
        // Across the blade, level
        const ax = -dz, az = dx;
        const at = t => ({ x: x + dx * lean * t * t, y: y + h * t * (1 - 0.18 * lean * t / Math.max(h, 0.01)), z: z + dz * lean * t * t, w: half * (t < 0.35 ? 0.8 + 0.57 * t : 1 - Math.pow((t - 0.35) / 0.65, 1.6)) });
        const put = (p, s, t) => {
            raw.position.push(p.x, p.y, p.z);
            raw.side.push(ax * p.w * s, 0, az * p.w * s);
            raw.part.push(rank, t, (1 - stiff) * t * t);
            // Lit mostly as the ground is, turned a little to each side of the blade so a clump is not one flat tone
            const nx = -dx * 0.3 + ax * s * 0.45, nz = -dz * 0.3 + az * s * 0.45, l = Math.hypot(nx, 1, nz);
            raw.normal.push(nx / l, 1 / l, nz / l);
            // Dark at the foot, where the other blades shade it
            const shade = tone * (0.34 + 0.86 * Math.pow(t, 0.8));
            raw.color.push(shade * (0.94 + 0.12 * t), shade, shade * (1 - 0.16 * t));
        };
        for (let j = 0; j < joints; j++) {
            const a = at(j / joints), b = at((j + 1) / joints), t0 = j / joints, t1 = (j + 1) / joints;
            if (j === joints - 1) { put(a, -1, t0); put(a, 1, t0); put(b, 0, 1); } else {
                put(a, -1, t0); put(a, 1, t0); put(b, 1, t1);
                put(a, -1, t0); put(b, 1, t1); put(b, -1, t1);
            }
        }
    },

    // A clump of grass over a disc of 0.8 m: its blades lean together a little (the wind and the slope lay them), long
    // ones among short. `far`: the same blades, each one triangle
    grassGeometry(seed, share = 1, far = false) {
        const random = GroundCover.random(seed), raw = Roadside.build(), blades = Math.round(64 * share);
        const lay = random() * Math.PI * 2;
        for (let b = 0; b < blades; b++) {
            const r = 0.8 * Math.sqrt(random()), a = random() * Math.PI * 2, turn = lay + (random() - 0.5) * 4.4;
            const long = random(), h = 0.13 + 0.2 * long * long + 0.08 * random();
            Roadside.blade(raw, { x: Math.cos(a) * r, z: Math.sin(a) * r, dx: Math.cos(turn), dz: Math.sin(turn), h, lean: h * (0.25 + 0.75 * random()), half: (0.0095 + 0.008 * random()) * (far ? 1.35 : 1), rank: b / blades, tone: 0.72 + 0.56 * random(), joints: far ? 1 : b < blades * 0.4 ? 3 : 2 });
            raw.ends.push(raw.position.length / 3);
        }
        return Roadside.finish(raw);
    },

    // A shrub: leaves over a lumpy mound a metre across, the ones inside dark. `far`: the same leaves, each one triangle
    shrubGeometry(seed, far = false) {
        const random = GroundCover.random(seed), raw = Roadside.build(), leaves = 420;
        const lobes = Array.from({ length: 6 }, (_, k) => ({ x: k ? (random() - 0.5) * 0.75 : 0, z: k ? (random() - 0.5) * 0.75 : 0, r: 0.24 + random() * 0.2, h: 0.3 + random() * 0.3 }));
        for (let k = 0; k < leaves; k++) {
            const lobe = lobes[Math.floor(random() * lobes.length)];
            const a = random() * Math.PI * 2, up = Math.pow(random(), 0.7), round = Math.sqrt(1 - up * up), deep = 0.78 + 0.22 * Math.sqrt(random());
            const nx = Math.cos(a) * round, nz = Math.sin(a) * round;
            const x = lobe.x + nx * lobe.r * deep, z = lobe.z + nz * lobe.r * deep, y = up * lobe.h * deep;
            const turn = a + (random() - 0.5) * 2.2, length = 0.06 + random() * 0.05, half = 0.014 + random() * 0.012;
            const ax = -Math.sin(turn), az = Math.cos(turn), ox = Math.cos(turn), oz = Math.sin(turn), rise = 0.3 + 0.7 * random();
            const tone = (0.3 + 0.95 * Math.pow(y / 0.6, 0.7)) * (deep - 0.35) * 1.5 * (0.8 + 0.4 * random());
            const put = (px, py, pz, s, t) => {
                raw.position.push(px, py, pz);
                raw.side.push(ax * half * s, 0.3 * half * s, az * half * s);
                raw.part.push(k / leaves, 0.35 + 0.65 * y, 0.12 * y);
                const l = Math.hypot(nx, up + 0.55, nz);
                raw.normal.push(nx / l, (up + 0.55) / l, nz / l);
                raw.color.push(tone * (0.92 + 0.2 * t), tone * (0.95 + 0.12 * t), tone * 0.9);
            };
            const mx = x + ox * length * 0.5, my = y + rise * length * 0.5, mz = z + oz * length * 0.5;
            if (far) { put(x, y, z, 1.1, 0.2); put(x, y, z, -1.1, 0.2); put(x + ox * length, y + rise * length, z + oz * length, 0, 1); raw.ends.push(raw.position.length / 3); continue; }
            put(x, y, z, 0, 0); put(mx, my, mz, 1, 0.5); put(mx, my, mz, -1, 0.5);
            put(mx, my, mz, -1, 0.5); put(mx, my, mz, 1, 0.5); put(x + ox * length, y + rise * length, z + oz * length, 0, 1);
            raw.ends.push(raw.position.length / 3);
        }
        return Roadside.finish(raw);
    },

    // A few flowers on their stalks: the stalk takes the grass's green, the head the instance's colour (`part` y over 1)
    flowerGeometry(seed) {
        const random = GroundCover.random(seed), raw = Roadside.build(), heads = 9;
        for (let k = 0; k < heads; k++) {
            const r = 0.55 * Math.sqrt(random()), a = random() * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.16 + random() * 0.2;
            const size = 0.02 + random() * 0.016, tilt = (random() - 0.5) * 0.5, turn = random() * 6.28;
            const petal = (px, py, pz, tone) => {
                raw.position.push(x, h, z);
                raw.side.push(px, py, pz);
                raw.part.push(k / heads, 2, 1);
                raw.normal.push(0, 1, 0);
                raw.color.push(tone, tone, tone);
            };
            for (let p = 0; p < 5; p++) {
                const b = turn + p / 5 * Math.PI * 2, c = b + 0.95;
                petal(0, 0, 0, 0.65);
                petal(Math.cos(b) * size, tilt * Math.cos(b) * size + 0.006, Math.sin(b) * size, 1.05);
                petal(Math.cos(c) * size, tilt * Math.cos(c) * size + 0.006, Math.sin(c) * size, 1);
            }
            raw.ends.push(raw.position.length / 3);
        }
        return Roadside.finish(raw);
    },

    // Broken granite. Rock of this kind parts along three sets of joints near to square with each other, so a block is a
    // rough box with corners knocked off: the shape is what a handful of planes leave, each a little out of true, and
    // then the faces are roughened. `split` is the faces along each edge of the solid it starts from
    rockGeometry(seed, split, { flat = 1, planes = 7 } = {}) {
        const random = GroundCover.random(seed);
        const cuts = [];
        const add = (x, y, z, d, wild) => {
            const n = new THREE.Vector3(x + (random() - 0.5) * wild, y + (random() - 0.5) * wild, z + (random() - 0.5) * wild).normalize();
            cuts.push([n.x, n.y, n.z, d]);
        };
        for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) add(x, y, z, 0.62 + random() * 0.2, 0.34);
        // The corners and edges knocked off
        for (let k = 0; k < planes; k++) {
            const a = random() * Math.PI * 2, up = random() * 1.1 - 0.15;
            add(Math.cos(a), up, Math.sin(a), 0.72 + random() * 0.2, 0.3);
        }
        const noise = (x, y, z) => LandShade.glslNoise(x + y * 0.7 + 31, z - y * 0.7 + 17);
        const solid = new THREE.IcosahedronGeometry(1, split);
        const from = solid.attributes.position, index = [], seen = new Map(), points = [];
        for (let i = 0; i < from.count; i++) {
            const x = from.getX(i), y = from.getY(i), z = from.getZ(i), key = `${Math.round(x * 5000)},${Math.round(y * 5000)},${Math.round(z * 5000)}`;
            if (!seen.has(key)) {
                let r = 1.25;
                for (const c of cuts) { const along = c[0] * x + c[1] * y + c[2] * z; if (along > 0.05) r = Math.min(r, c[3] / along); }
                const px = x * r, py = y * r, pz = z * r;
                // Steps where a slab has come away along the beds, and the roughness of a break
                const bed = py * 3.1 + noise(px * 1.3, 0, pz * 1.3) * 1.2, step = Math.abs(bed - Math.floor(bed) - 0.5) * 2;
                const rough = (noise(px * 3.3, py * 3.3, pz * 3.3) - 0.5) * 0.11 + (noise(px * 8, py * 8, pz * 8) - 0.5) * 0.045 - (step < 0.16 ? 0.05 * (1 - step / 0.16) : 0);
                const k = r + rough;
                seen.set(key, points.length / 3);
                points.push(x * k, y * k * flat, z * k);
            }
            index.push(seen.get(key));
        }
        solid.dispose();
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
        geometry.setIndex(index);
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        return geometry;
    },

    // ---- Materials

    get KEEP_GLSL() {
        const f = GroundCover.float;
        return `
uniform float uRoadsideTime;
uniform float uRoadsideWind;
uniform vec4 uRoadsideRider;
attribute vec3 side;
attribute vec3 part;
varying float vRoadsideHead;
float roadsideHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float roadsideKeep(float d) { return min(1.0, pow(${f(Roadside.FULL_M)} / max(d, 0.001), ${f(Roadside.FALL)})); }`;
    },

    // The land's own light on a plant (GroundCover.grow says why a two-sided blade is not turned over), and the sun that
    // comes through a blade from behind
    lightPlant(shader) {
        Object.assign(shader.uniforms, { uIndirect: LandShade.uniforms.uIndirect, uLandFloor: LandShade.uniforms.uLandFloor });
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform float uIndirect;\nuniform float uLandFloor;\nvarying float vRoadsideHead;')
            .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
#if defined(DOUBLE_SIDED) && !defined(FLAT_SHADED)
normal = normal * faceDirection;
geometryNormal = normal;
#endif`)
            .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{
    float through = pow(max(0.0, dot(normalize(-vViewPosition), directionalLights[0].direction)), 3.0);
    reflectedLight.directDiffuse *= 1.0 + 0.9 * through;
}
#endif
reflectedLight.indirectDiffuse *= uIndirect;
{
    float up = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
    reflectedLight.indirectDiffuse = max(reflectedLight.indirectDiffuse, diffuseColor.rgb * uLandFloor * (0.8 + 0.2 * up));
}`);
    },

    // `reach`: where the kind ends; `from`, for a fine lattice, where it starts to go; `most`: the widest a part grows
    plantMaterial(name, { reach, from, most }) {
        const f = GroundCover.float;
        const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
        material.name = name;
        material.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, { uRoadsideTime: Roadside.uniforms.uRoadsideTime, uRoadsideWind: Roadside.uniforms.uRoadsideWind, uRoadsideRider: Roadside.uniforms.uRoadsideRider });
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', `#include <common>${Roadside.KEEP_GLSL}`)
                .replace('#include <begin_vertex>', `#include <begin_vertex>
{
    vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 eye = -(viewMatrix[3].xyz * mat3(viewMatrix));
    float d = distance(root, eye);
    float gone = smoothstep(${f(from)}, ${f(reach)}, d);
    float mine = roadsideHash(root.xz * 7.3);
    // The parts go one by one with distance, and the last of a kind's reach clump by clump
    float keep = roadsideKeep(d);
    float stands = clamp((keep * 1.12 - part.x) / max(0.12 * keep, 0.001), 0.0, 1.0) * clamp((1.0 - gone) * 1.25 - mine * 0.25, 0.0, 1.0);
    vec3 wide = side * min(${f(most)}, 1.0 / sqrt(keep));
    // The heads of the flowers keep their size
    vRoadsideHead = step(1.5, part.y);
    transformed = (transformed + wide) * stands;
    // Wind: slow gusts that cross the land, and a quick shiver of each blade; and the air a passing bike pushes aside
    vec2 at = root.xz + position.xz;
    float gust = sin(dot(at, vec2(0.11, 0.17)) - uRoadsideTime * 1.3) * 0.6 + sin(dot(at, vec2(-0.31, 0.23)) - uRoadsideTime * 2.1) * 0.4;
    float shiver = sin(uRoadsideTime * 7.0 + mine * 40.0 + part.x * 60.0);
    vec2 push = vec2(0.8, 0.6) * (0.35 + 0.65 * gust) * 0.12 + vec2(shiver, -shiver) * 0.012;
    vec2 away = at - uRoadsideRider.xz;
    float past = uRoadsideRider.w * exp(-dot(away, away) * 0.16);
    push = push * uRoadsideWind + normalize(away + vec2(0.001)) * past * 0.22;
    transformed.xz += push * part.z * stands;
}`);
            Roadside.lightPlant(shader);
        };
        material.customProgramCacheKey = () => `roadside-plant-${reach}-${from}-${most}`;
        return LandShade.haze(material);
    },

    // Granite by world position on the three planes, so a crag of many blocks is one face: grain, cracks, the dark of old
    // lichen, rust, and moss and grass on what looks at the sky
    // `crag`: the sheet over a bank, whose vertices carry the land's colour and how far they stand out of it (`foot`)
    rockMaterial(reach, crag = false) {
        const f = GroundCover.float, u = Roadside.uniforms;
        if (!u.tRockNormal.value) u.tRockNormal.value = Roadside.flat(128, 128, 255);
        if (!u.tRockGrain.value) u.tRockGrain.value = Roadside.flat(188, 188, 188);
        const material = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: crag });
        material.name = crag ? 'roadside-crag' : 'roadside-rock';
        if (crag) material.defines = { CRAG: 1 };
        material.extensions = { derivatives: true };
        material.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, { tRockNormal: u.tRockNormal, tRockGrain: u.tRockGrain, uRoadsideWet: u.uRoadsideWet, uIndirect: LandShade.uniforms.uIndirect, uLandFloor: LandShade.uniforms.uLandFloor });
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nvarying vec3 vRockPos;\nvarying vec3 vRockNormal;\nvarying float vRockFoot;\n#ifdef CRAG\nattribute float foot;\n#endif')
                .replace('#include <begin_vertex>', `#include <begin_vertex>
{
    vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 eye = -(viewMatrix[3].xyz * mat3(viewMatrix));
#ifndef CRAG
    // Sinks into the ground at the end of its reach
    transformed *= 1.0 - smoothstep(${f(reach * 0.8)}, ${f(reach)}, distance(root, eye));
#else
    transformed.y -= 2.5 * smoothstep(${f(reach * 0.75)}, ${f(reach)}, distance((modelMatrix * vec4(position, 1.0)).xyz, eye));
#endif
    vRockPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#ifdef CRAG
    vRockFoot = foot;
#else
    vRockFoot = vRockPos.y - root.y;
#endif
    mat3 turn = mat3(instanceMatrix);
    vec3 size = vec3(dot(turn[0], turn[0]), dot(turn[1], turn[1]), dot(turn[2], turn[2]));
    vRockNormal = normalize(mat3(modelMatrix) * (turn * (normal / size)));
}`);
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', `#include <common>
uniform sampler2D tRockNormal;
uniform sampler2D tRockGrain;
uniform float uIndirect;
uniform float uLandFloor;
uniform float uRoadsideWet;
varying vec3 vRockPos;
varying vec3 vRockNormal;
varying float vRockFoot;
float rockHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float rockNoise(vec2 p) { vec2 i = floor(p), w = fract(p); w = w * w * (3.0 - 2.0 * w); return mix(mix(rockHash(i), rockHash(i + vec2(1.0, 0.0)), w.x), mix(rockHash(i + vec2(0.0, 1.0)), rockHash(i + vec2(1.0, 1.0)), w.x), w.y); }`)
                .replace('#include <color_fragment>', `
vec3 rockN = normalize(vRockNormal);
{
    // Most of the face's own facet, so an edge of a block is an edge
    vec3 facet = normalize(cross(dFdx(vRockPos), dFdy(vRockPos)));
    if (dot(facet, rockN) < 0.0) facet = -facet;
    rockN = normalize(mix(rockN, facet, 0.85));
}
vec3 rockW = pow(abs(rockN), vec3(4.0));
rockW /= rockW.x + rockW.y + rockW.z;
vec3 rockP = vRockPos * 0.42;
{
    vec3 land = vec3(1.0);
#ifdef USE_COLOR
    land = vColor.rgb;
#endif
    float grain = dot(rockW, vec3(texture2D(tRockGrain, rockP.zy).g, texture2D(tRockGrain, rockP.xz).g, texture2D(tRockGrain, rockP.xy).g));
    float close = dot(rockW, vec3(texture2D(tRockGrain, rockP.zy * 3.7).g, texture2D(tRockGrain, rockP.xz * 3.7).g, texture2D(tRockGrain, rockP.xy * 3.7).g));
    vec2 along = vec2(vRockPos.x + vRockPos.z * 0.6, vRockPos.y * 0.8 + vRockPos.z * 0.5);
    float stain = rockNoise(along * 0.7), spots = rockNoise(along * 4.3) * 0.6 + rockNoise(along * 9.7) * 0.4;
    // (what is finer than a pixel far off goes to its mean, or it would sparkle)
    float sharp = 1.0 - smoothstep(45.0, 130.0, length(vViewPosition));
    spots = mix(0.5, spots, sharp);
    close = mix(0.74, close, sharp);
    vec3 stone = mix(vec3(0.13, 0.127, 0.122), vec3(0.27, 0.262, 0.248), stain * 0.6 + 0.4 * grain);
    // (part of the land's own colour, so a face near and the same face far off are one)
    stone = mix(stone, land * 0.9, 0.3) * (0.42 + 0.66 * grain + 0.45 * (close - 0.5));
    // The crystals of the granite, black mica in pale feldspar, close by
    float by = 1.0 - smoothstep(6.0, 26.0, length(vViewPosition));
    if (by > 0.0) {
        vec2 g = rockW.x > max(rockW.y, rockW.z) ? vRockPos.zy : rockW.y > rockW.z ? vRockPos.xz : vRockPos.xy;
        stone *= 1.0 + by * ((rockNoise(g * 21.0) - 0.5) * 0.5 + (rockNoise(g * 57.0) - 0.5) * 0.7);
    }
    // A crack here and there runs down through the beds
    float crack = abs(rockNoise(vec2((vRockPos.x + vRockPos.z) * 0.55 + rockNoise(along * 1.4) * 0.7, vRockPos.y * 0.13)) - 0.5);
    stone *= mix(1.0, 0.45 + 0.55 * smoothstep(0.0, 0.03, crack), sharp);
    // The upright faces between two ledges see half the sky. In the stone and not the light, so a headlight square on
    // the bank does not wash the steps out
    stone *= mix(0.6, 1.08, smoothstep(0.05, 0.75, rockN.y));
    // (wet stone is darker, and warmer than the grey sky that lights it)
    stone *= mix(vec3(1.0), vec3(0.68, 0.61, 0.52), uRoadsideWet);
    // Water has run down the upright faces and left them dark; crusts of pale and of rust lichen
    float streak = smoothstep(0.55, 0.85, rockNoise(vec2((vRockPos.x - vRockPos.z) * 1.9, vRockPos.y * 0.18))) * (1.0 - abs(rockN.y));
    stone *= 1.0 - 0.45 * streak;
    stone = mix(stone, vec3(0.21, 0.215, 0.165), smoothstep(0.62, 0.74, spots) * 0.5);
    stone = mix(stone, vec3(0.17, 0.115, 0.065), smoothstep(0.66, 0.86, rockNoise(along * 1.1 + 40.0)) * 0.35 * spots);
    // What looks at the sky holds soil: moss, then the land's own grass
    float sky = smoothstep(0.66, 0.9, normalize(vRockNormal).y + (spots - 0.5) * 0.3);
    vec3 moss = mix(land, vec3(0.1, 0.125, 0.035), 0.5);
#ifdef CRAG
    // The sheet comes out of the ground as earth and grass, not as a cut edge
    sky = max(sky, 0.8 - 0.8 * smoothstep(0.0, 0.16, vRockFoot + (spots - 0.5) * 0.16));
#endif
    stone = mix(stone, moss * (0.5 + 0.8 * close), sky * 0.88);
    // Earth at the foot, and less sky down there
    stone *= 0.62 + 0.38 * smoothstep(-0.1, 0.55, vRockFoot);
    diffuseColor.rgb = stone;
}`)
                .replace('#include <normal_fragment_maps>', `
{
    float fine = 1.0 - smoothstep(50.0, 140.0, length(vViewPosition));
    vec2 nx = texture2D(tRockNormal, rockP.zy).xy * 2.0 - 1.0, ny = texture2D(tRockNormal, rockP.xz).xy * 2.0 - 1.0, nz = texture2D(tRockNormal, rockP.xy).xy * 2.0 - 1.0;
    vec2 cx = texture2D(tRockNormal, rockP.zy * 3.7).xy * 2.0 - 1.0, cy = texture2D(tRockNormal, rockP.xz * 3.7).xy * 2.0 - 1.0, cz = texture2D(tRockNormal, rockP.xy * 3.7).xy * 2.0 - 1.0;
    nx += cx * 0.9 * fine; ny += cy * 0.9 * fine; nz += cz * 0.9 * fine;
    vec3 bend = rockW.x * vec3(0.0, nx.y, nx.x) + rockW.y * vec3(ny.x, 0.0, ny.y) + rockW.z * vec3(nz.x, nz.y, 0.0);
    normal = normalize((viewMatrix * vec4(normalize(rockN + bend * mix(0.5, 1.5, fine)), 0.0)).xyz);
}`)
                .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
reflectedLight.indirectDiffuse *= uIndirect;
{
    float up = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
    reflectedLight.indirectDiffuse = max(reflectedLight.indirectDiffuse, diffuseColor.rgb * uLandFloor * (0.8 + 0.2 * up));
}`);
        };
        material.customProgramCacheKey = () => `roadside-rock-${reach}-${crag ? 1 : 0}`;
        return LandShade.haze(material);
    },

    // ---- Where things stand

    // How much grass the land's colour says grows here (linear): rock, scree and paving are near grey, grass is not
    green(c) {
        const t = Math.min(1, Math.max(0, (c[2] / Math.max(c[0], 1e-4) - 0.5) / 0.2));
        return 1 - t * t * (3 - 2 * t);
    },

    // A field over the land, 0 to 1, the same every time
    field(x, z, scale, salt) {
        return LandShade.noise(x, z, scale, salt);
    },

    // The colours a clump is mixed from (linear): a wet green, the dull olive of the high meadow, and straw
    FRESH: [0.105, 0.175, 0.035],
    OLIVE: [0.155, 0.17, 0.052],
    STRAW: [0.36, 0.28, 0.12],
    PETALS: [[0.78, 0.76, 0.7], [0.8, 0.55, 0.03], [0.3, 0.12, 0.55], [0.72, 0.16, 0.34]],

    grassColour(c, x, z, shade, out) {
        const R = Roadside, dry = Math.min(1, Math.max(0, (R.field(x, z, 9, 21) * 0.6 + R.field(x, z, 2.3, 22) * 0.4 - 0.42) * 2.2)), wet = R.field(x, z, 23, 23);
        for (let k = 0; k < 3; k++) {
            const live = R.OLIVE[k] + (R.FRESH[k] - R.OLIVE[k]) * wet, own = live + (R.STRAW[k] - live) * dry * 0.7;
            // Half the land's own colour, so the cover runs on into the ground past its reach
            out[k] = (own * 0.55 + c[k] * 1.25 * 0.45) * shade;
        }
        return out;
    },

    // The place (x, z) with the land's fall there: GroundCover.site's answer and the drawn ground's slope each way
    site(env, x, z, radius, out, bank) {
        if (!GroundCover.site(env, x, z, radius, out, bank)) return null;
        const at = (a, b) => TerrainMesh.drawnAt(out.mesh, a, b);
        out.gx = (at(x + 0.5, z) - at(x - 0.5, z));
        out.gz = (at(x, z + 0.5) - at(x, z - 0.5));
        if (!Number.isFinite(out.gx) || !Number.isFinite(out.gz)) return null;
        out.slope = 1 - 1 / Math.sqrt(1 + out.gx * out.gx + out.gz * out.gz);
        return out;
    },

    // What GroundCover.site need not ask at each place of a chunk: whether any road comes near it at all
    bank(env, job) {
        const size = Roadside.sizeOf(job.kind), reach = size * 0.71 + GroundCover.WALL_REACH_M + 1, roads = env.scenery && env.scenery.roads;
        return { rock: job.kind === 'crag', open: !roads || roads.clearance((job.cx + 0.5) * size, (job.cz + 0.5) * size, reach) >= reach };
    },

    // The steepest of the drawn land over a chunk, from a few looks at it
    steepest(env, job) {
        const size = Roadside.CRAG_CHUNK_M, m = WorldData.TILE_M;
        let most = 0;
        for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) {
            const x = (job.cx + (i + 0.4) / 9) * size, z = (job.cz + (j + 0.4) / 9) * size, held = env.tileMeshes.get(`${Math.floor(x / m)},${Math.floor(z / m)}`);
            if (!held || !held.mesh) continue;
            job.meshes.add(held.mesh);
            const y = TerrainMesh.drawnAt(held.mesh, x, z), gx = TerrainMesh.drawnAt(held.mesh, x + 1, z) - y, gz = TerrainMesh.drawnAt(held.mesh, x, z + 1) - y;
            const slope = 1 - 1 / Math.sqrt(1 + gx * gx + gz * gz);
            if (slope > most) most = slope;
        }
        return most;
    },

    list() {
        return { matrices: [], colours: [] };
    },

    // A plant stands upright with its foot sheared to the slope, so no blade hangs over a bank
    plant(list, x, y, z, turn, size, tall, gx, gz, colour) {
        const c = Math.cos(turn) * size, s = Math.sin(turn) * size;
        list.matrices.push(c, c * gx - s * gz, -s, 0, 0, size * tall, 0, 0, s, s * gx + c * gz, c, 0, x, y, z, 1);
        list.colours.push(colour[0], colour[1], colour[2]);
    },

    // The work of one chunk, a row at a time until `until`; true when it is done. `kind`: 'wide' (the grass of the wide
    // lattice, the flowers, the shrubs), 'fine' (the grass between) or 'rock'
    make(env, job, until) {
        const R = Roadside, G = GroundCover, size = R.CHUNK_M, step = job.kind === 'rock' ? R.CRAG_M : R.GRASS_M / 2, per = Math.round(size / step);
        const out = R.scratch || (R.scratch = { colour: [0, 0, 0] }), tint = [0, 0, 0];
        if (!job.lists) Object.assign(job, { row: 0, meshes: new Set(), lists: {}, bank: R.bank(env, job), shape: Math.floor(G.hash(job.cx, job.cz, 40) * 12) });
        const into = name => job.lists[name] || (job.lists[name] = R.list());
        for (; job.row < per; job.row++) {
            if (performance.now() > until) return false;
            for (let a = 0; a < per; a++) {
                const ia = job.cx * per + a, ib = job.cz * per + job.row, wide = !(ia & 1) && !(ib & 1);
                if (job.kind !== 'rock' && wide !== (job.kind === 'wide')) continue;
                const h = salt => G.hash(ia, ib, salt), x = (ia + h(41)) * step, z = (ib + h(42)) * step;
                if (job.kind === 'rock') { R.rockAt(env, job, into, out, tint, x, z, h); continue; }
                if (!R.site(env, x, z, 0.02, out, job.bank)) continue;
                job.meshes.add(out.mesh);
                const green = R.green(out.colour), steep = Math.min(1, Math.max(0, (out.slope - 0.2) / 0.24));
                // Bare places a few metres across, more of them where the land is poor or steep
                const cover = green * (1 - steep * 0.3) * Math.min(1, Math.max(0, 0.35 + 1.5 * (R.field(x, z, 3.1, 24) * 0.6 + R.field(x, z, 11, 25) * 0.4) - 0.25));
                if (h(43) < Math.max(cover, 0.85 * (1 - steep * 0.5) * Math.min(1, 0.35 + green))) {
                    R.grassColour(out.colour, x, z, 0.8 + 0.4 * h(44), tint);
                    const lush = 0.6 + 0.8 * R.field(x, z, 6, 26);
                    R.plant(into(`grass${job.shape % 3}`), x, out.y - 0.02, z, h(46) * 6.283, 0.8 + 0.35 * h(47), lush * (0.75 + 0.5 * h(48)) * (0.45 + 0.55 * green), out.gx, out.gz, tint);
                }
                if (job.kind !== 'wide') continue;
                // Flowers in drifts of one kind
                const drift = R.field(x, z, 7, 27);
                if (green > 0.5 && drift > 0.56 && h(49) < (drift - 0.5) * 2.4) R.plant(into('flower'), x, out.y - 0.02, z, h(50) * 6.283, 1, 1, out.gx, out.gz, R.PETALS[Math.floor(R.field(x, z, 31, 28) * 3.99 + (h(51) < 0.15 ? 1 : 0)) % 4]);
                // Shrubs in patches, more of them on a bank than on the flat
                const patch = R.field(x, z, 13, 29) * 0.7 + R.field(x, z, 4, 30) * 0.3;
                if (green > 0.25 && patch > 0.55 - 0.1 * steep && h(52) < 0.34 && G.site(env, x, z, 0.75, out, job.bank)) {
                    const rose = R.field(x, z, 17, 31) > 0.5, tone = 0.75 + 0.5 * h(53), big = 0.45 + 1.3 * h(54) * h(58) + 0.35 * h(59), near = R.grassColour(out.colour, x, z, 1, tint), mix = (c, k) => (c * tone) * 0.6 + near[k] * 0.4;
                    R.plant(into(`shrub${job.shape % 2}`), x, out.y - 0.06, z, h(56) * 6.283, big, 0.8 + 0.5 * h(57), out.gx, out.gz, (rose ? [0.13, 0.165, 0.05] : [0.075, 0.12, 0.05]).map(mix));
                }
            }
        }
        for (const list of Object.values(job.lists)) { list.matrices = new Float32Array(list.matrices); list.colours = new Float32Array(list.colours); }
        return true;
    },

    // A loose stone, on land that is not itself crag
    rockAt(env, job, into, out, tint, x, z, h) {
        const R = Roadside;
        // (the smallest first: most places have no stone, and a block takes only the room it finds)
        if (!R.site(env, x, z, 0.35, out, job.bank)) return;
        job.meshes.add(out.mesh);
        const bare = 1 - R.green(out.colour), slope = out.slope;
        const crag = Math.min(1, Math.max(0, (slope - R.CRAG_FROM) / (R.CRAG_ALL - R.CRAG_FROM)));
        const run = R.field(x, z, 9, 32) * 0.6 + R.field(x, z, 3.7, 33) * 0.4;
        const m = R.matrix || (R.matrix = new THREE.Matrix4()), q = R.turn || (R.turn = new THREE.Quaternion()), p = R.place || (R.place = new THREE.Vector3()), k = R.size || (R.size = new THREE.Vector3());
        const land = [out.colour[0], out.colour[1], out.colour[2]], y = out.y, gx = out.gx, gz = out.gz;
        const put = (name, scale) => {
            m.compose(p, q, scale);
            const list = into(name);
            for (let e = 0; e < 16; e++) list.matrices.push(m.elements[e]);
            list.colours.push(land[0], land[1], land[2]);
        };
        // Loose stones: many under a face, a few anywhere, more where the ground is bare
        const loose = (0.03 + 0.12 * bare + 0.3 * Math.max(0, run - 0.52)) * (1 - crag);
        if (h(70) >= loose) return;
        const big = 0.12 + 0.75 * Math.pow(h(71), 3.4);
        if (!GroundCover.site(env, x, z, big + (big > 0.25 ? R.BOULDER_CLEAR_M : 0.3), out, job.bank)) return;
        // It lies on the slope, a third of it in the ground
        const up = R.up || (R.up = new THREE.Vector3(0, 1, 0)), lie = R.lie || (R.lie = new THREE.Quaternion());
        q.setFromEuler((R.euler || (R.euler = new THREE.Euler())).set((h(72) - 0.5) * 0.5, h(73) * 6.283, (h(74) - 0.5) * 0.5, 'YXZ'));
        q.premultiply(lie.setFromUnitVectors(up, k.set(-gx, 1, -gz).normalize()));
        p.set(x, y - big * (0.05 + 0.2 * h(75)), z);
        put(`rock${job.shape % 4}`, k.set(big * (0.9 + 0.5 * h(77)), big * (0.65 + 0.4 * h(78)), big));
    },

    // How far the rock stands out at a place, 0 to 1. Three sets of joints cut it into blocks, each block pushed out by
    // its own amount, in two sizes: buttresses metres across, and the ledges and corners on them. The joints wander, so
    // no line runs straight across a face
    relief(x, y, z, step = 0.25) {
        const n = LandShade.glslNoise, hash = GroundCover.hash, wide = step >= 1;
        const a = x * 0.82 + z * 0.57 + (n(y * 0.5 + 3, z * 0.5) - 0.5) * 0.5, c = z * 0.82 - x * 0.57 + (n(x * 0.5 + 11, y * 0.5) - 0.5) * 0.5;
        // The joints: blocks of uneven length, each slipped up or down against the next. A sheet of wide triangles holds
        // only the great ones
        const length = wide ? 6.5 : 3.1, high = wide ? 3.4 : 1.75;
        const i = Math.floor(a / length + 0.35 * hash(Math.floor(c / length), 3, 82)), k = Math.floor(c / length);
        // (dipping one way, and no two of a height)
        const up = y + x * 0.26 - z * 0.17 + (n(x * 0.07, z * 0.07 + 7) - 0.5) * 5, beds = up / high + (n(up * 0.42, 3) - 0.5) * 1.5 + hash(i, k, 81);
        // The beds: up through one the face stands upright and then lies back to a ledge, so the slope goes up in steps
        const bed = Math.floor(beds), f = beds - bed, ramp = step < 0.4 ? 0.34 : 0.42, t = Math.min(1, Math.max(0, (f - 0.3) / ramp)), stair = t * t * (3 - 2 * t) - f;
        const block = hash(i + k * 131, bed, 83) - 0.5;
        // Here a face of many ledges, there one whole slab
        const broken = Math.min(1, Math.max(0.12, (n(a * 0.16 + 21, c * 0.16 + y * 0.2) - 0.3) * 2.4));
        // Some blocks have broken again
        const again = step < 0.4 && hash(i * 7 + bed, k, 84) > 0.45 ? hash(Math.floor(a / 0.9), Math.floor(beds * 2.2) + Math.floor(c / 0.9) * 57, 85) - 0.5 : 0;
        return 0.5 + stair * 1.15 * broken + block * (0.2 + 0.34 * broken) + again * 0.16 * broken + (n(a * 0.5 + 5, c * 0.5 + y * 0.4) - 0.5) * 0.3 + (wide ? 0 : (n(a * 2.7 + c * 2, y * 2.7) - 0.5) * 0.07);
    },

    // The land's rule for rock on a lattice CRAG_LOOK_M apart over a chunk (its nodes and the edge's): how much crag, the
    // room to the nearest road, and the colour, read between the nodes. The slope is taken over 4 m, so a crease between
    // two of the land's 8 m faces is no straight edge of a crag
    look(env, job, i, j) {
        const R = Roadside, w = R.CRAG_LOOK_M, x = job.cx * R.CRAG_CHUNK_M + i * w, z = job.cz * R.CRAG_CHUNK_M + j * w, out = R.scratch || (R.scratch = { colour: [0, 0, 0] });
        const k = (j * job.side + i) * 7, into = job.look;
        if (!GroundCover.site(env, x, z, 0.25, out, job.bank)) { into[k] = -4; into[k + 1] = 0; return; }
        job.meshes.add(out.mesh);
        const at = (a, b) => { const y = TerrainMesh.drawnAt(out.mesh, a, b); return Number.isFinite(y) ? y : out.y; };
        const gx = (at(x + 2, z) - at(x - 2, z)) / 4, gz = (at(x, z + 2) - at(x, z - 2)) / 4, slope = 1 - 1 / Math.sqrt(1 + gx * gx + gz * gz);
        const edge = (R.field(x, z, 9, 34) - 0.5) * 0.14, bare = 1 - R.green(out.colour);
        // (a face near upright takes no sheet, which would hang on it as a curtain: it runs out under the land there. Nor
        // does its foot or its top, where the slope over 4 m is half of it: the sheet stood there in single teeth)
        const steep = Math.max(Math.abs(at(x + 2, z) - out.y), Math.abs(out.y - at(x - 2, z)), Math.abs(at(x, z + 2) - out.y), Math.abs(out.y - at(x, z - 2))) / 2;
        const upright = slope > R.CRAG_UPRIGHT || 1 - 1 / Math.sqrt(1 + steep * steep) > R.CRAG_UPRIGHT;
        into[k] = upright ? -0.6 : Math.min(1.15, Math.max(-0.6, (slope + edge + (bare - 1) * 0.13 - R.CRAG_FROM) / (R.CRAG_ALL - R.CRAG_FROM)));
        into[k + 1] = Math.min(1, Math.max(0, (out.clear - 0.4) / 2.4));
        into[k + 2] = gx; into[k + 3] = gz;
        into[k + 4] = out.colour[0]; into[k + 5] = out.colour[1]; into[k + 6] = out.colour[2];
        if (into[k] > 0.05) job.any = true;
    },

    // The crag sheet of a chunk: the land's own surface at `step` metres, pushed out along its normal where the bank is
    // steep. False while it is not done; done, `geometry` is null for a chunk with no steep land. Where the bank is only
    // just steep the proudest blocks alone break through the grass, and the sheet between them runs on under the land,
    // so it has no edge in view
    crag(env, job, until) {
        const R = Roadside, size = R.CRAG_CHUNK_M, w = R.CRAG_LOOK_M;
        // (looked at before from further off, and no bank here)
        if (job.looked && !job.any) { job.geometry = null; return true; }
        if (!job.look) {
            const side = size / w + 1;
            Object.assign(job, { side, row: 0, meshes: new Set(), lists: {}, bank: R.bank(env, job), any: false, at: null });
            // Most chunks have no bank
            if (R.steepest(env, job) < R.CRAG_FROM - 0.08) { job.looked = true; job.geometry = null; return true; }
            job.look = new Float32Array(side * side * 7);
        }
        for (; !job.looked && job.row < job.side; job.row++) {
            if (performance.now() > until) return false;
            for (let i = 0; i < job.side; i++) R.look(env, job, i, job.row);
        }
        const step = job.step, n = Math.round(size / step) + 1, side = job.side, look = job.look;
        if (!job.at) {
            job.looked = true;
            if (!job.any) { job.look = null; job.geometry = null; return true; }
            job.row = 0;
            job.at = { pos: new Float32Array(n * n * 3), col: new Float32Array(n * n * 3), foot: new Float32Array(n * n).fill(-1) };
        }
        const { pos, col, foot } = job.at, v = R.between || (R.between = new Float32Array(7)), m = WorldData.TILE_M;
        for (; job.row < n; job.row++) {
            if (performance.now() > until) return false;
            for (let i = 0; i < n; i++) {
                const k = job.row * n + i, x = job.cx * size + i * step, z = job.cz * size + job.row * step;
                const fi = Math.min(side - 1.001, i * step / w), fj = Math.min(side - 1.001, job.row * step / w), a = Math.floor(fi), b = Math.floor(fj), p = fi - a, q = fj - b;
                for (let c = 0; c < 7; c++) v[c] = (look[(b * side + a) * 7 + c] * (1 - p) + look[(b * side + a + 1) * 7 + c] * p) * (1 - q) + (look[((b + 1) * side + a) * 7 + c] * (1 - p) + look[((b + 1) * side + a + 1) * 7 + c] * p) * q;
                pos[k * 3] = x; pos[k * 3 + 2] = z;
                if (v[0] < -0.5) continue;
                // (a node on the edge of a tile is read from the tile it is on the near side of)
                const held = env.tileMeshes.get(`${Math.floor((x - 1e-4 * (i === n - 1 ? 1 : -1)) / m)},${Math.floor((z - 1e-4 * (job.row === n - 1 ? 1 : -1)) / m)}`);
                const y = held && held.mesh ? TerrainMesh.drawnAt(held.mesh, x, z) : NaN;
                if (!Number.isFinite(y)) continue;
                const proud = R.CRAG_OUT_M * (v[0] * 1.15 + R.relief(x, y, z, step) * 1.25 - 1.12);
                const rise = proud > 0 ? proud * v[1] - 0.04 * (1 - v[1]) : Math.max(-R.CRAG_UNDER_M, proud);
                const l = Math.sqrt(1 + v[2] * v[2] + v[3] * v[3]);
                pos[k * 3] = x - v[2] / l * rise; pos[k * 3 + 1] = y + rise / l; pos[k * 3 + 2] = z - v[3] / l * rise;
                foot[k] = rise;
                col[k * 3] = v[4]; col[k * 3 + 1] = v[5]; col[k * 3 + 2] = v[6];
            }
        }
        job.at = null;
        const index = [], under = -R.CRAG_UNDER_M * 0.9;
        for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < n; i++) {
            const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
            if (Math.min(foot[a], foot[b], foot[c], foot[d]) <= -1 || Math.max(foot[a], foot[b], foot[c], foot[d]) < under) continue;
            // (on a face near upright a wide triangle is a shard as tall as the bank: the bank itself is left to be seen)
            const ya = pos[a * 3 + 1], yb = pos[b * 3 + 1], yc = pos[c * 3 + 1], yd = pos[d * 3 + 1];
            if (Math.max(ya, yb, yc, yd) - Math.min(ya, yb, yc, yd) > step * (step < 1 ? R.CRAG_DROP : R.CRAG_DROP / 2)) continue;
            index.push(a, c, b, b, c, d);
        }
        if (!index.length) { job.geometry = null; return true; }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
        geometry.setAttribute('foot', new THREE.BufferAttribute(foot, 1));
        geometry.setIndex(index);
        geometry.computeVertexNormals();
        geometry.userData.linearColors = true;
        job.geometry = geometry;
        return true;
    },

    // ---- The scatter

    // The shapes and materials of a level, made once for each
    kit(level) {
        const R = Roadside, L = R.LEVELS[level], kits = R.kits || (R.kits = {});
        if (kits[level]) return kits[level];
        const kit = { geometry: {}, material: {}, reach: {} };
        for (const far of [false, true]) {
            for (let k = 0; k < 3; k++) kit.geometry[`grass${k}${far ? 'far' : ''}`] = R.grassGeometry(101 + k, L.blades, far);
            for (let k = 0; k < 2; k++) kit.geometry[`shrub${k}${far ? 'far' : ''}`] = R.shrubGeometry(201 + k, far);
        }
        kit.geometry.flower = R.flowerGeometry(301);
        // Each stone at three splits, the finest close by
        kit.rocks = [0, 1, 2, 3].map(k => (level === 'high' ? [8, 4, 1] : [5, 2, 1]).map(split => R.rockGeometry(401 + k, split)));
        kit.material.wide = R.plantMaterial('roadside-grass', { reach: L.grass, from: L.grass * 0.6, most: 5 });
        kit.material.fine = R.plantMaterial('roadside-grass-fine', { reach: Math.max(L.fine, 1), from: L.fine * 0.55, most: 5 });
        kit.material.shrub = R.plantMaterial('roadside-shrub', { reach: L.shrub, from: L.shrub * 0.75, most: 4 });
        kit.material.flower = R.plantMaterial('roadside-flower', { reach: L.flower, from: L.flower * 0.6, most: 1.6 });
        kit.material.rock = R.rockMaterial(L.stone);
        kit.material.crag = R.rockMaterial(L.crag, true);
        return (kits[level] = kit);
    },

    // The geometry a kind is drawn with in a chunk whose nearest point is `d` metres off
    shapeOf(kit, name, d) {
        if (name.startsWith('rock')) return kit.rocks[Number(name.slice(4))][d < 14 ? 0 : d < 45 ? 1 : 2];
        // (a little over the shader's share, so what the list leaves out has already gone)
        const share = Math.min(1, Roadside.keep(d) * 1.15 + 0.02);
        return Roadside.lod((d > Roadside.SIMPLE_M && kit.geometry[`${name}far`]) || kit.geometry[name], Math.ceil(share * 16) / 16);
    },

    open(env) {
        const group = new THREE.Group();
        // (the name the probes and the lakes' mirror leave out: an effect with its own measured cost, no load of the world's)
        group.name = 'ground-cover';
        env.group.add(group);
        return { env, level: Roadside.level, group, kit: Roadside.kit(Roadside.level), chunks: new Map(), job: null };
    },

    drop() {
        const s = Roadside.scatter;
        Roadside.scatter = null;
        if (!s) return;
        for (const chunk of s.chunks.values()) Roadside.free(chunk);
        if (s.group.parent) s.group.parent.remove(s.group);
    },

    free(chunk) {
        for (const o of chunk.drawn || []) {
            if (o.parent) o.parent.remove(o);
            if (o.userData.kind === 'crag') o.geometry.dispose();
            o.dispose();
        }
        chunk.drawn = [];
    },

    // The meshes of a chunk whose places are made
    dress(s, chunk) {
        const R = Roadside, size = R.CHUNK_M;
        chunk.drawn = [];
        if (chunk.kind === 'crag') {
            if (!chunk.geometry) { chunk.sphere = new THREE.Sphere(); return; }
            // (one instance, so the stones and the sheet are one shader)
            const mesh = new THREE.InstancedMesh(chunk.geometry, s.kit.material.crag, 1);
            mesh.setMatrixAt(0, new THREE.Matrix4());
            Object.assign(mesh, { name: 'roadside-crag', receiveShadow: true, frustumCulled: false, matrixAutoUpdate: false });
            Object.assign(mesh.userData, { kind: 'crag', skipCulling: true });
            chunk.geometry.computeBoundingSphere();
            chunk.sphere = chunk.geometry.boundingSphere;
            s.group.add(mesh);
            chunk.drawn.push(mesh);
            return;
        }
        for (const [name, list] of Object.entries(chunk.lists)) {
            const count = list.colours.length / 3;
            if (!count) continue;
            const rock = name.startsWith('rock');
            const material = rock ? s.kit.material.rock : name.startsWith('grass') ? s.kit.material[chunk.kind] : s.kit.material[name.startsWith('shrub') ? 'shrub' : 'flower'];
            const mesh = new THREE.InstancedMesh(R.shapeOf(s.kit, name, chunk.d), material, count);
            mesh.instanceMatrix = new THREE.InstancedBufferAttribute(list.matrices, 16);
            mesh.instanceColor = new THREE.InstancedBufferAttribute(list.colours, 3);
            mesh.name = `roadside-${name}`;
            mesh.receiveShadow = true;
            mesh.userData.kind = name;
            // The frustum reads the geometry's sphere, which knows one instance: the chunk is tested here instead
            mesh.frustumCulled = false;
            mesh.userData.skipCulling = true;
            mesh.matrixAutoUpdate = false;
            s.group.add(mesh);
            chunk.drawn.push(mesh);
        }
        let lo = Infinity, hi = -Infinity;
        for (const list of Object.values(chunk.lists)) for (let k = 13; k < list.matrices.length; k += 16) { lo = Math.min(lo, list.matrices[k]); hi = Math.max(hi, list.matrices[k]); }
        chunk.sphere = new THREE.Sphere(new THREE.Vector3((chunk.cx + 0.5) * size, Number.isFinite(lo) ? (lo + hi) / 2 : 0, (chunk.cz + 0.5) * size), Math.hypot(size * 0.75, Number.isFinite(lo) ? (hi - lo) / 2 + 3 : 0));
        chunk.lists = null;
    },

    // The chunks within the level's reach of the eye, the nearest first
    wanted(L, eye) {
        const out = [];
        for (const [kind, reach] of [['wide', L.grass], ['fine', L.fine], ['rock', L.stone], ['crag', L.crag]]) {
            if (!reach) continue;
            const size = Roadside.sizeOf(kind);
            for (let cz = Math.floor((eye.z - reach) / size); cz <= Math.floor((eye.z + reach) / size); cz++) {
                for (let cx = Math.floor((eye.x - reach) / size); cx <= Math.floor((eye.x + reach) / size); cx++) {
                    const d = Math.hypot(Math.max(cx * size - eye.x, 0, eye.x - (cx + 1) * size), Math.max(cz * size - eye.z, 0, eye.z - (cz + 1) * size));
                    if (d <= reach) out.push({ key: `${kind}:${cx},${cz}`, kind, cx, cz, d, step: kind === 'crag' ? L.steps[d < L.stepM[0] ? 0 : d < L.stepM[1] ? 1 : 2] : 0 });
                }
            }
        }
        return out.sort((a, b) => a.d - b.d);
    },

    // Once a frame while the effect is on: the chunks round the camera made in the level's share of the frame, nearest
    // first (the first set at once), each drawn with the list its distance needs, those out of view not at all
    frame(game) {
        const R = Roadside, env = game.environment;
        if (!R.on || !env || !env.isWorld || !env.tileMeshes) return;
        if (R.scatter && R.scatter.env !== env) R.drop();
        if (!R.scatter) R.scatter = R.open(env);
        R.hideTufts(true);
        const s = R.scatter, L = R.LEVELS[s.level], eye = game.camera.position, size = R.CHUNK_M, u = R.uniforms;
        const now = performance.now(), v = game.vehicle;
        u.uRoadsideTime.value = (now / 1000) % 3600;
        if (v && v.position) u.uRoadsideRider.value.set(v.position.x, v.position.y, v.position.z, Math.min(1, Math.abs(v.speed || 0) / 25));
        const mix = game.weatherSystem && game.weatherSystem.mix ? game.weatherSystem.mix : null;
        u.uRoadsideWind.value = 0.7 + 0.8 * Math.min(1, mix ? (mix.rain || 0) + (mix.snow || 0) : 0);

        // Wet stone is dark stone
        u.uRoadsideWet.value = typeof RoadSurface !== 'undefined' ? Math.min(1, RoadSurface.wetness || 0) : 0;

        // The list of chunks wanted is made again as the eye moves LIST_M
        let list = s.list;
        if (!list || Math.hypot(eye.x - list.x, eye.z - list.z) > R.LIST_M) {
            list = s.list = { x: eye.x, z: eye.z, wanted: R.wanted(L, eye), keys: new Set() };
            for (const w of list.wanted) list.keys.add(w.key);
            for (const [key, chunk] of s.chunks) if (!list.keys.has(key)) { R.free(chunk); s.chunks.delete(key); }
            if (s.job && !list.keys.has(s.job.key)) s.job = null;
            s.whole = false;
        }
        // (a chunk read from a tile that has since been built again is made again; the old stays until then)
        if (s.tiles !== env.tileMeshes.size || (s.look = (s.look || 0) + 1) % 30 === 0) {
            s.tiles = env.tileMeshes.size;
            for (const chunk of s.chunks.values()) if (!chunk.stale) for (const mesh of chunk.meshes) if (!mesh.parent) { chunk.stale = true; s.whole = false; break; }
        }
        const wanted = list.wanted;
        if (!s.whole) {
            // A ride's start or a jump gets its nearest ground at once and the rest over the next second or two
            let until = now + (s.chunks.size ? L.budgetMs : R.FIRST_MS), left = false, met = false;
            for (const w of wanted) {
                const held = s.chunks.get(w.key);
                // (a crag come nearer is made again finer, from the look it has; one left behind keeps what it has)
                if (held && !held.stale && !(w.step < held.step)) continue;
                // The ground right by the camera may not wait
                if (!left && w.d < 24 && !held) until = Math.max(until, now + R.NEAR_MS);
                left = true;
                if (!s.job) s.job = held && !held.stale && held.looked ? { ...w, side: held.side, look: held.look, looked: true, any: held.any, meshes: held.meshes, lists: {}, bank: held.bank, at: null } : { ...w };
                if (s.job.key !== w.key) continue;
                met = true;
                if (!(w.kind === 'crag' ? R.crag : R.make)(env, s.job, until)) break;
                if (held) R.free(held);
                R.dress(s, s.job);
                s.chunks.set(w.key, s.job);
                s.job = null;
                if (performance.now() > until) break;
            }
            // (the chunk in hand may be one that is no longer asked for: put it down, or the rest would wait on it for ever)
            if (s.job && !met) s.job = null;
            // Nothing left to make until the eye moves or a tile changes
            s.whole = !left;
        }
        const frustum = R.frustum || (R.frustum = new THREE.Frustum()), view = R.view || (R.view = new THREE.Matrix4());
        game.camera.updateMatrixWorld();
        frustum.setFromProjectionMatrix(view.multiplyMatrices(game.camera.projectionMatrix, game.camera.matrixWorldInverse));
        for (const w of wanted) {
            const chunk = s.chunks.get(w.key);
            if (!chunk) continue;
            const seen = frustum.intersectsSphere(chunk.sphere);
            for (const mesh of chunk.drawn) {
                const kind = mesh.userData.kind, solid = kind === 'crag' || /^(rock|shrub)/.test(kind);
                const reach = kind.startsWith('shrub') ? L.shrub : kind === 'flower' ? L.flower : Infinity;
                // (a caster just behind the camera still throws its shadow into view)
                mesh.castShadow = solid && w.d < R.SHADOW_M;
                mesh.visible = w.d < reach && (seen || (solid && w.d < 20));
                if (!mesh.visible || kind === 'crag') continue;
                const shape = R.shapeOf(s.kit, kind, w.d);
                if (mesh.geometry !== shape) mesh.geometry = shape;
            }
        }
    }
};

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { Roadside };
}
