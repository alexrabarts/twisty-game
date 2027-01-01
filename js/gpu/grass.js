// GpuGrass: the roadside's grass on WebGPU, every blade its own, placed and chosen by the graphics card each frame.
//
// Where grass may stand, how tall and what colour stays Roadside.make's answer, a place every half metre (every metre
// further off). It is laid here as a map: one cell for each half metre round the camera, the cells of a place left
// behind taken by the ground ahead. A compute pass then walks rings of far smaller cells about the camera, one blade to
// each, reads the map under it, and writes out the blades in view. Close by they stand many to a hand's breadth; each
// ring outward has fewer and wider ones, and hands over to the next blade by blade, so no edge is seen.
//
// Positions are kept from a base near the camera: a leg is kilometres from its map's corner, where a 32 bit number no
// longer tells the two sides of a blade apart.
const GpuGrass = {
    // The map: MAP cells of CELL_M each way (it must hold the reach and a chunk on both sides), by the level
    MAP: { high: 1024, low: 512 },
    CELL_M: 0.5,
    // A blade reads the map up to this far from itself (m), so the map's squares do not show in the colour or the height
    BLUR_M: 0.75,
    // Whether a ring is empty is asked of squares this many cells wide
    PATCH: 4,
    // How far outside the picture a blade's foot may be and still be drawn (in the clip space's own measure)
    EDGE: 0.7,
    // Each ring: from and to (m), a blade every `cell` metres each way, its joints, and half its width at the foot (m).
    // `from`: the least graphics level that draws it. The furthest costs 6 to 8% of a frame, so it goes first
    RINGS: {
        high: [
            { near: 0, far: 10, cell: 0.03, joints: 3, half: 0.0085 },
            { near: 9, far: 28, cell: 0.055, joints: 2, half: 0.0154 },
            { near: 25, far: 70, cell: 0.12, joints: 1, half: 0.036 },
            { near: 62, far: 122, cell: 0.28, joints: 1, half: 0.082 },
            { near: 108, far: 220, cell: 0.85, joints: 1, half: 0.24, from: 'full' }
        ],
        low: [
            { near: 0, far: 7, cell: 0.055, joints: 2, half: 0.013 },
            { near: 6, far: 18, cell: 0.105, joints: 1, half: 0.024 },
            { near: 16, far: 46, cell: 0.25, joints: 1, half: 0.055 },
            { near: 40, far: 112, cell: 0.42, joints: 1, half: 0.11, from: 'high' }
        ]
    },
    // Grass grows in clumps about CLUMP_M across: the blades of one lean much the same way, to within SPREAD (radians), and
    // stand much as tall. Leaning each its own way they made an even felt
    CLUMP_M: 0.42,
    SPREAD: 2.4,
    // How far off a blade has a colour of its own (m): whole to the first, none past the second. LIGHT brings a blade that is
    // dark at its foot to the ground's light on the whole
    OWN_M: [12, 70],
    LIGHT: 1.25,
    // How long a blade is that no wind moves, and one that the wind moves in full (m)
    STILL_M: 0.24,
    LOOSE_M: 0.7,
    // The share of a ring's cells the card has room for in view at once: a level camera sees about a fifth
    ROOM: 0.42,

    // The light a blade past the first ring stands in is read once for it, this far up from its foot (m), in the pass that
    // chooses it. (Read at each pixel of each blade it took 1 to 2 ms of a frame at Full.) The first ring keeps the read at
    // each pixel: a bike's own shadow falls there, and the maps this pass sees are the last frame's
    SHADE_UP_M: 0.12,

    // Whether the graphics level in force draws a ring
    draws: (ring, quality) => !ring.from || !quality || quality.level >= Quality.index(ring.from),

    // How far the grass goes (m): no ground is read for a ring that is not drawn
    reach: (level, quality) => Math.max(...GpuGrass.RINGS[level].filter(ring => GpuGrass.draws(ring, quality)).map(ring => ring.far)),

    on: renderer => !!(renderer && renderer.capabilities && renderer.capabilities.isWebGPU),

    // One blade's points: x its side, y the way up it
    bladeGeometry(joints) {
        const p = [], index = [];
        for (let j = 0; j < joints; j++) for (const s of [-1, 1]) p.push(s, j / joints, 0);
        p.push(0, 1, 0);
        for (let j = 0; j + 1 < joints; j++) { const k = j * 2; index.push(k, k + 1, k + 3, k, k + 3, k + 2); }
        index.push(joints * 2 - 2, joints * 2 - 1, joints * 2);
        const geometry = new THREE.InstancedBufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        geometry.setIndex(index);
        return geometry;
    },

    // Drawn as Roadside's clumps are (their light, wind and the air a bike pushes aside), from `blade` (its foot and a
    // number of its own) and `tint` (its colour and how tall grass stands there)
    material(ring) {
        const f = GroundCover.float, G = GpuGrass;
        const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
        material.name = 'gpu-grass';
        material.onBeforeCompile = shader => {
            const { uRoadsideTime, uRoadsideWind, uRoadsideRider } = Roadside.uniforms;
            Object.assign(shader.uniforms, { uRoadsideTime, uRoadsideWind, uRoadsideRider });
            if (ring.near) {
                shader.uniforms.uBladeCasts = G.casts;
                const lit = 'getDirectionalLightInfo( directionalLight, directLight );', chunk = THREE.ShaderChunk.lights_fragment_begin;
                if (!chunk.includes(lit)) throw new Error('GpuGrass: three\'s lights_fragment_begin is not the one the shade was written for');
                shader.fragmentShader = shader.fragmentShader
                    .replace('#include <common>', '#include <common>\nuniform float uBladeCasts;\nvarying float vBladeLit;')
                    .replace('#include <lights_fragment_begin>', chunk.replace(lit, `${lit}\nif (float(UNROLLED_LOOP_INDEX) < uBladeCasts) directLight.color *= vBladeLit;`));
            }
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', `#include <common>
uniform float uRoadsideTime;
uniform float uRoadsideWind;
uniform vec4 uRoadsideRider;
attribute vec4 blade;
attribute vec4 tint;
varying float vBladeLit;
varying float vRoadsideHead;`)
                .replace('#include <color_vertex>', `
float way = position.y;
// (past the first ring its light, in quarters, is held in the whole part)
float own = fract(blade.w);
vBladeLit = floor(blade.w) * 0.25;
float tone = fract(own * 57.31);
float stalk = step(0.982, fract(own * 733.1));
// (the tall share and the clump's way are held in one number)
float clump = fract(tint.a), tallness = floor(tint.a) / 200.0;
float turn = clump * 6.2832 + (fract(own * 419.3) - 0.5) * ${f(G.SPREAD)};
vec2 out2 = vec2(cos(turn), sin(turn));
vec2 across = vec2(-out2.y, out2.x);
vec2 bladeAt = (modelMatrix * vec4(blade.xyz, 1.0)).xz;
// A blade seen on its edge is less than a pixel wide and flickers: it is turned part of the way to the eye
float bladeOff = length(cameraPosition.xz - bladeAt);
// Its colour is its ground's with its tuft's own shade (GpuGrass.colour); from there it is lighter to its head. By OWN_M[1] the
// blade is as light as the ground, so the grass ends in no line (the owner, 26 December 2026)
float ownShare = 1.0 - smoothstep(${f(G.OWN_M[0])}, ${f(G.OWN_M[1])}, bladeOff);
vec3 ownTone = mix(vec3(1.0), vec3(0.94 + 0.12 * way, 1.0, 1.0 - 0.16 * way), 0.25 + 0.75 * ownShare);
float shade = mix(1.0, (0.34 + 0.86 * pow(way, 0.8)) * ${f(G.LIGHT)}, 0.35 + 0.65 * ownShare);
vColor.rgb = mix(tint.rgb * ownTone, vec3(0.4, 0.31, 0.15), stalk * way * ownShare) * shade;
vec2 bladeEye = normalize(cameraPosition.xz - bladeAt + vec2(0.001));
vec2 facing = vec2(-bladeEye.y, bladeEye.x) * (dot(across, vec2(-bladeEye.y, bladeEye.x)) < 0.0 ? -1.0 : 1.0);
vec2 spread = normalize(mix(across, facing, 0.45));
// Gusts that cross the land as fronts, some 45 m apart, bent and broken so no two are alike. The grass bows under one and
// shows its shining side
float front = dot(bladeAt, vec2(0.112, 0.084)) - uRoadsideTime * 1.5 + 1.7 * sin(dot(bladeAt, vec2(-0.031, 0.043)) + uRoadsideTime * 0.17);
float gust = pow(0.5 + 0.5 * sin(front), 3.0) * (0.55 + 0.45 * sin(dot(bladeAt, vec2(0.021, -0.034)) - uRoadsideTime * 0.23));
// Short grass stands still, and the longer a blade the more it gives (the owner, 26 December 2026)
float tall = (0.13 + 0.2 * tone * tone + 0.08 * fract(own * 131.3)) * tallness * (1.0 + 0.9 * stalk);
float gives = smoothstep(${f(G.STILL_M)}, ${f(G.LOOSE_M)}, tall);
gust *= gives;
vColor.rgb += (vColor.rgb * 0.5 + vec3(0.012, 0.014, 0.01)) * way * way * (0.25 + 1.1 * gust * min(1.0, uRoadsideWind)) * (0.2 + 0.8 * ownShare);`)
                .replace('#include <beginnormal_vertex>', `
vec2 level = -out2 * 0.3 + across * position.x * 0.45;
vec3 objectNormal = normalize(vec3(level.x, 1.0, level.y));`)
                .replace('#include <begin_vertex>', `
float lean = tall * (0.25 + 0.75 * fract(own * 23.7));
lean *= 1.0 - 0.6 * stalk;
float narrow = way < 0.35 ? 0.8 + 0.57 * way : 1.0 - pow((way - 0.35) / 0.65, 1.6);
vec3 transformed = blade.xyz;
transformed.y += tall * way - 0.18 * lean * way * way;
transformed.xz += out2 * lean * way * way + spread * position.x * ${f(ring.half)} * narrow;
{
    vec2 at = bladeAt;
    float sway = sin(dot(at, vec2(-0.31, 0.23)) - uRoadsideTime * 2.1);
    float shiver = sin(uRoadsideTime * 7.0 + own * 400.0);
    vec2 push = vec2(0.8, 0.6) * (0.25 + 0.2 * sway + 1.5 * gust) * 0.12 + vec2(shiver, -shiver) * 0.012;
    vec2 away = at - uRoadsideRider.xz;
    float past = uRoadsideRider.w * exp(-dot(away, away) * 0.16);
    push = push * uRoadsideWind + normalize(away + vec2(0.001)) * past * 0.22;
    transformed.xz += push * way * way * gives;
}
vRoadsideHead = 0.0;`);
            Roadside.lightPlant(shader);
        };
        material.customProgramCacheKey = () => `gpu-grass-${ring.half}${ring.near ? '-lit' : ''}`;
        return LandShade.haze(material);
    },

    // The colour of a blade once for all its points, in the pass that chooses it: the colour of the ground it stands on, as
    // that is drawn, and close by a shade of it for each tuft and clump. (Worked out at each point of each blade it took 3
    // to 5 ms of a frame)
    COLOUR: () => `
void main() {
    float ownShare = 1.0 - smoothstep(${GroundCover.float(GpuGrass.OWN_M[0])}, ${GroundCover.float(GpuGrass.OWN_M[1])}, offIn);
    float sortHere = toneNoise(atIn * 0.8 + 37.0), tuftHere = smoothstep(0.3, 0.75, toneNoise(atIn * 1.9));
    vec3 sorts = mix(vec3(0.84, 1.0, 0.74), vec3(1.16, 1.05, 0.94), sortHere * 0.6 + tuftHere * 0.4) * (0.89 + 0.22 * fract(clumpIn * 61.7)) * (0.72 + 0.56 * fract(ownIn * 91.7));
    toned = groundTone(landIn, atIn, riseIn, offIn) * mix(vec3(1.0), sorts, 0.25 + 0.75 * ownShare);
}`,
    colour() {
        const T = THREE.TSL, shader = { uniforms: {} }, tree = GlslNodes.parse(GroundTex.tone(shader) + GpuGrass.COLOUR()), nodes = {};
        // (blended, as the picture that takes its place is: js/gpu/materials.js, standIn)
        const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 128]), 1, 1);
        blank.minFilter = blank.magFilter = THREE.LinearFilter;
        blank.needsUpdate = true;
        for (const [name, u] of Object.entries(shader.uniforms)) nodes[name] = name[0] === 't' ? GpuGrass.own(T.texture(u.value || blank)) : T.uniform(u.value);
        return {
            // (the numbers the land is drawn with this frame)
            update() { for (const [name, u] of Object.entries(shader.uniforms)) if (u.value !== null && nodes[name].value !== u.value) nodes[name].value = u.value; },
            of(names) {
                const toned = T.vec3(0).toVar(), scope = new GlslNodes.Scope({ names: { ...names, toned }, global: (kind, g) => nodes[g.name] }).declare(tree);
                for (const [name, type] of Object.entries({ landIn: 'vec3', atIn: 'vec2', toned: 'vec3' })) scope.types.set(name, type);
                scope.run(tree.functions.get('main')[0].body);
                return toned;
            }
        };
    },

    // A picture bound by itself: three joins two that start as one texture, and the second would go on reading the first's
    own(node) { node.mergeable = false; return node; },

    // How many of the sun's lights cast (the shadow maps in force): the sun alone, or the far cascade's too
    casts: { value: 0 },

    // The sun's light at a place, in quarters, from the shadow maps as they were last drawn, each with the numbers it was
    // drawn with: the near map in its box and the far one past it, as Cascades mixes them
    shade() {
        const T = THREE.TSL, blank = new THREE.DepthTexture(1, 1), move = new THREE.Matrix4();
        const maps = [0, 1].map(() => ({ map: GpuGrass.own(T.texture(blank)), into: T.uniform(new THREE.Matrix4()), size: T.uniform(1), bias: T.uniform(0), dark: T.uniform(0) }));
        const at = (m, p, own) => {
            const c = m.into.mul(T.vec4(p, 1)).xyz.toVar(), lit = T.float(1).toVar();
            const inside = T.min(T.min(c.x, c.x.oneMinus()), T.min(c.y, c.y.oneMinus())).toVar();
            T.If(m.dark.greaterThan(0).and(inside.greaterThan(0)).and(c.z.lessThan(1)), () => {
                // Four texels about a place a little to one side, another for each blade: the edge is as soft as the pixels' own
                const q = T.vec2(c.x, c.y.oneMinus()).mul(m.size).add(T.vec2(T.fract(own.mul(613.1)), T.fract(own.mul(271.9)))).sub(1).toVar();
                const sum = T.float(0).toVar();
                for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
                    const texel = T.ivec2(T.clamp(q.add(T.vec2(x, y)), T.vec2(0), T.vec2(m.size.sub(1))));
                    sum.addAssign(T.select(c.z.add(m.bias).lessThanEqual(m.map.load(texel).r), T.float(0.25), T.float(0)));
                }
                lit.assign(T.mix(T.float(1), sum, m.dark));
            });
            return { lit, rim: T.smoothstep(0, Cascades.FAR_RIM, inside), inside: T.smoothstep(Cascades.RIM[0], Cascades.RIM[1], inside).mul(T.step(c.z, 1)) };
        };
        return {
            of(p, own) {
                const near = at(maps[0], p, own), far = at(maps[1], p, own);
                return T.floor(T.mix(T.mix(T.float(1), far.lit, far.rim), near.lit, near.inside).mul(4).add(0.5));
            },
            update(game, base) {
                const on = game.renderer.shadowMap.enabled, lights = [game.directionalLight, game.distantLight].map(l => (on && l && l.visible && l.castShadow ? l : null));
                GpuGrass.casts.value = lights[0] ? (lights[1] ? 2 : 1) : 0;
                lights.forEach((light, i) => {
                    const m = maps[i], shadow = light && light.shadow, depth = shadow && shadow.map && shadow.map.depthTexture;
                    if (m.map.value !== (depth || blank)) m.map.value = depth || blank;
                    m.dark.value = depth ? shadow.intensity : 0;
                    if (!depth) return;
                    m.size.value = depth.image.width;
                    m.bias.value = shadow.bias;
                    m.into.value.copy(shadow.matrix).multiply(move.makeTranslation(base.x, base.y + GpuGrass.SHADE_UP_M, base.z));
                });
            }
        };
    },

    open(renderer, level, group) {
        const T = THREE.TSL, G = GpuGrass, n = G.MAP[level], rings = G.RINGS[level], colour = G.colour(), shade = G.shade();
        const map = new THREE.StorageBufferAttribute(new Float32Array(n * n * 8), 4);
        const cells = T.storage(map, 'vec4', n * n * 2).toReadOnly();
        const view = T.uniform(new THREE.Matrix4()), eye = T.uniform(new THREE.Vector3()), base = T.uniform(new THREE.Vector3()), corner = T.uniform(new THREE.Vector2());
        const s = { renderer, colour, shade, side: n, map, view, eye, base, corner, passes: [], rings: [], meshes: [], stands: new Map(), fresh: 3, planes: [], sight: new THREE.Matrix4(), origin: new THREE.Vector3(NaN, 0, 0) };
        for (const ring of rings) {
            const side = Math.ceil(ring.far * 2 / ring.cell), count = side * side, room = Math.ceil(count * G.ROOM);
            // (the ring's first cell: which it is of all the world's, so a place always has the same blade, and where)
            const first = T.uniform(new THREE.Vector2()), start = T.uniform(new THREE.Vector2());
            const blades = new THREE.StorageInstancedBufferAttribute(room, 4), tints = new THREE.StorageInstancedBufferAttribute(room, 4);
            const bladesOut = T.storage(blades, 'vec4', room), tintsOut = T.storage(tints, 'vec4', room);
            const geometry = G.bladeGeometry(ring.joints);
            const call = new THREE.IndirectStorageBufferAttribute(new Uint32Array([geometry.index.count, 0, 0, 0, 0]), 1);
            const calls = T.storage(call, 'uint', 5), seen = T.instancedArray(1, 'uint').toAtomic();
            const soft = ring.near ? Math.min(4, ring.near * 0.12) : 1, end = T.uniform(0);
            const clear = T.Fn(() => { T.atomicStore(seen.element(T.uint(0)), T.uint(0)); })().compute(1);
            const pick = T.Fn(() => {
                const i = T.vec2(T.float(T.instanceIndex.mod(T.uint(side))), T.float(T.instanceIndex.div(T.uint(side))));
                const c = T.ivec2(first.add(i));
                const seed = T.uint(c.x).mul(T.uint(73856093)).bitXor(T.uint(c.y).mul(T.uint(19349663))).toVar();
                const a = T.hash(seed), b = T.hash(seed.add(T.uint(7919))), own = T.hash(seed.add(T.uint(104729))).toVar();
                const p = start.add(i.add(T.vec2(a, b)).mul(ring.cell)).toVar();
                const d = p.sub(eye.xz).length().toVar();
                T.If(d.greaterThanEqual(ring.near ? T.float(ring.near).add(own.mul(soft)) : T.float(0)).and(d.lessThan(T.float(ring.far).sub(own.mul(end)))), () => {
                    // The map read a little to one side of the blade, another for each
                    const q = p.add(T.vec2(T.fract(own.mul(311.7)), T.fract(own.mul(173.3))).sub(0.5).mul(G.BLUR_M * 2)).div(G.CELL_M);
                    const k = T.floor(q).toVar(), at = T.ivec2(k.add(corner)).bitAnd(T.ivec2(n - 1, n - 1));
                    const cell = T.uint(at.y.mul(n).add(at.x)).mul(T.uint(2)).toVar();
                    const lie = cells.element(cell).toVar();
                    T.If(lie.w.greaterThan(0), () => {
                        const off = p.sub(k.add(0.5).mul(G.CELL_M));
                        const foot = T.vec3(p.x, lie.x.sub(base.y).add(off.dot(lie.yz)), p.y).toVar();
                        const shown = view.mul(T.vec4(foot, 1)).toVar(), edge = shown.w.add(G.EDGE);
                        T.If(T.abs(shown.x).lessThan(edge).and(T.abs(shown.y).lessThan(edge)).and(shown.w.greaterThan(-G.EDGE)), () => {
                            const place = T.atomicAdd(seen.element(T.uint(0)), T.uint(1)).toVar();
                            T.If(place.lessThan(T.uint(room)), () => {
                                bladesOut.element(place).assign(T.vec4(foot, ring.near ? T.min(own, 0.9999).add(shade.of(foot, own)) : own));
                                // Tussocks some half a metre across: long grass, lighter and drier at its head, with short dark
                                // green between
                                const at2 = p.add(base.xz), tuft = T.smoothstep(-0.35, 0.55, T.mx_noise_float(at2.mul(1.9))).toVar();
                                const own3 = cells.element(cell.add(T.uint(1))).xyz;
                                const rise = T.float(1).sub(T.float(1).div(T.sqrt(lie.yz.dot(lie.yz).add(1)))).toVar();
                                // The clump it is of: the nearest of the points strewn one to a square, and how much taller that one grows
                                const c2 = at2.div(G.CLUMP_M).toVar(), sq = T.floor(c2).toVar(), least = T.float(9).toVar(), mine = T.float(0).toVar();
                                for (let b2 = -1; b2 <= 1; b2++) for (let a2 = -1; a2 <= 1; a2++) {
                                    const o = sq.add(T.vec2(a2, b2)), io = T.ivec2(o);
                                    const h = T.hash(T.uint(io.x).mul(T.uint(73856093)).bitXor(T.uint(io.y).mul(T.uint(83492791)))).toVar();
                                    const away = o.add(T.vec2(h, T.fract(h.mul(57.3)))).sub(c2).length().toVar();
                                    T.If(away.lessThan(least), () => { least.assign(away); mine.assign(h); });
                                }
                                const tall = lie.w.mul(T.mix(0.85, 1.85, tuft)).mul(T.fract(mine.mul(311.1)).mul(0.5).add(0.78));
                                const clump = T.fract(mine.mul(13.7)).mul(0.998).toVar();
                                const toned = colour.of({ landIn: own3.toVar(), atIn: at2.toVar(), riseIn: rise, offIn: d, clumpIn: clump, ownIn: own });
                                tintsOut.element(place).assign(T.vec4(toned, T.floor(T.min(tall.mul(200), 1023)).add(clump)));
                            });
                        });
                    });
                });
            })().compute(count);
            const send = T.Fn(() => { calls.element(T.uint(1)).assign(T.min(T.atomicLoad(seen.element(T.uint(0))), T.uint(room))); })().compute(1);
            geometry.setAttribute('blade', blades);
            geometry.setAttribute('tint', tints);
            geometry.instanceCount = room;
            geometry.setIndirect(call);
            const mesh = new THREE.Mesh(geometry, G.material(ring));
            mesh.name = 'gpu-grass';
            mesh.frustumCulled = false;
            mesh.userData.skipCulling = true;
            mesh.receiveShadow = !ring.near;
            mesh.matrixAutoUpdate = false;
            group.add(mesh);
            s.meshes.push(mesh);
            s.passes.push(clear, pick, send);
            s.rings.push({ ...ring, side, first, start, seen, end, mesh, passes: [clear, pick, send] });
        }
        return s;
    },

    drop() {
        const s = GpuGrass.state;
        GpuGrass.state = null;
        if (!s) return;
        for (const mesh of s.meshes) {
            if (mesh.parent) mesh.parent.remove(mesh);
            mesh.geometry.dispose();
            mesh.material.dispose();
        }
        for (const pass of s.passes) pass.dispose();
    },

    // The map under a chunk's square from what is made there: the coarse places ('far', FAR_STEP_M of ground each), over them
    // the lattice of a metre ('wide', the four half metres of each until the close one has its own say) and the close one
    // between ('fine')
    lay(chunk, chunks) {
        GpuGrass.write(chunk.cx, chunk.cz, kind => (kind === chunk.kind ? chunk : chunks.get(`${kind}:${chunk.cx},${chunk.cz}`)));
    },

    // The chunks the camera left for another place, out of the map, and those of the place it came to, into it: the map goes
    // round on itself, so the two would lie over one another (Roadside.looks; `later`: whether a chunk is of a place to come)
    park(chunks, later) {
        const turned = [...chunks.values()].filter(c => c.cells && !!c.parked !== later(c));
        for (const c of turned) if (!c.parked) { c.parked = true; GpuGrass.lift(c, chunks); }
        for (const c of turned) c.parked = later(c);
        for (const c of turned) if (!c.parked) GpuGrass.lay(c, chunks);
    },

    // A chunk that is given up: its ground is bare, or the coarser places' again
    lift(chunk, chunks) {
        GpuGrass.write(chunk.cx, chunk.cz, kind => (kind === chunk.kind ? null : chunks.get(`${kind}:${chunk.cx},${chunk.cz}`)));
    },

    write(cx, cz, held) {
        const s = GpuGrass.state;
        if (!s) return;
        const { CELL_M: cell } = GpuGrass, n = s.side, { array } = s.map, per = Math.round(Roadside.CHUNK_M / cell);
        const x0 = cx * per, z0 = cz * per, wrap = v => ((v % n) + n) % n;
        const at = (a, b) => (wrap(z0 + b) * n + wrap(x0 + a)) * 8;
        for (let b = 0; b < per; b++) for (let a = 0; a < per; a++) array[at(a, b) + 3] = 0;
        const [far, wide, fine] = ['far', 'wide', 'fine'].map(kind => { const c = held(kind); return c && c.cells && !c.parked ? c.cells : null; });
        const lay = (cells, wideOf) => {
            for (let k = 0; k < cells.length; k += 9) {
                const x = cells[k], y = cells[k + 1], z = cells[k + 2], gx = cells[k + 3], gz = cells[k + 4];
                const a = Math.floor((Math.floor(x / cell) - x0) / wideOf) * wideOf, b = Math.floor((Math.floor(z / cell) - z0) / wideOf) * wideOf;
                for (let j = 0; j < wideOf; j++) for (let i = 0; i < wideOf; i++) {
                    if (a + i < 0 || b + j < 0 || a + i >= per || b + j >= per) continue;
                    const o = at(a + i, b + j);
                    array[o] = y + ((x0 + a + i + 0.5) * cell - x) * gx + ((z0 + b + j + 0.5) * cell - z) * gz;
                    array[o + 1] = gx;
                    array[o + 2] = gz;
                    for (let e = 3; e < 7; e++) array[o + e] = cells[k + e + 2];
                }
            }
        };
        if (wide) lay(wide, fine ? 1 : 2);
        else if (far) lay(far, Math.round(Roadside.FAR_STEP_M / cell));
        if (fine) lay(fine, 1);
        const stands = GpuGrass.stands(array, at, per, x0, z0), key = `${cx},${cz}`;
        if (stands) s.stands.set(key, stands); else s.stands.delete(key);
        s.touched = s.touched || new Set();
        for (let b = 0; b < per; b++) s.touched.add(at(0, b));
    },

    // Where grass stands in a chunk: a box round it all, and one for each PATCH cells square that has any. A blade reads the
    // map a little to one side of itself, so each box is wider than its cells by that, and taller by what the slope adds
    stands(array, at, per, x0, z0) {
        const { CELL_M: cell, PATCH: patch, BLUR_M: wide } = GpuGrass, parts = [], all = new THREE.Box3();
        for (let b = 0; b < per; b += patch) for (let a = 0; a < per; a += patch) {
            const box = new THREE.Box3();
            for (let j = b; j < Math.min(b + patch, per); j++) for (let i = a; i < Math.min(a + patch, per); i++) {
                const o = at(i, j);
                if (!(array[o + 3] > 0)) continue;
                const x = (x0 + i) * cell, z = (z0 + j) * cell, y = array[o], rise = (Math.abs(array[o + 1]) + Math.abs(array[o + 2])) * (wide + cell / 2);
                box.min.set(Math.min(box.min.x, x - wide), Math.min(box.min.y, y - rise), Math.min(box.min.z, z - wide));
                box.max.set(Math.max(box.max.x, x + cell + wide), Math.max(box.max.y, y + rise), Math.max(box.max.z, z + cell + wide));
            }
            if (box.isEmpty()) continue;
            parts.push(box);
            all.union(box);
        }
        return parts.length ? { all, parts } : null;
    },

    // The five planes a blade's foot must be inside of for the pick to take it (it lets one in from EDGE outside the picture)
    planes(sight, into = []) {
        const e = sight.elements, edge = GpuGrass.EDGE;
        [[0, 1], [0, -1], [1, 1], [1, -1], [0, 0]].forEach(([row, sign], k) => {
            const p = into[k] || (into[k] = {});
            p.x = e[3] + sign * e[row]; p.y = e[7] + sign * e[4 + row]; p.z = e[11] + sign * e[8 + row]; p.c = e[15] + sign * e[12 + row] + edge;
        });
        return into;
    },

    // Whether a ring may have a blade in view. The camera rides high enough that the closest ring is often below the
    // picture or all road, and its passes and its draw are not free with nothing in it. It may say yes to a ring that turns
    // out empty, never no to one that is not
    wanted(ring, stands, eye, planes) {
        const near2 = ring.near * ring.near, far2 = ring.far * ring.far;
        const may = b => {
            const x = Math.max(b.min.x - eye.x, 0, eye.x - b.max.x), z = Math.max(b.min.z - eye.z, 0, eye.z - b.max.z);
            if (x * x + z * z >= far2) return false;
            const fx = Math.max(eye.x - b.min.x, b.max.x - eye.x), fz = Math.max(eye.z - b.min.z, b.max.z - eye.z);
            if (fx * fx + fz * fz < near2) return false;
            // The box from above, cut by each plane at the height that leaves the most of it. (Asked one plane at a time, a
            // patch in the picture's corner passed them all with its close side, and only its far side was in view)
            let shape = [b.min.x - eye.x, b.min.z - eye.z, b.max.x - eye.x, b.min.z - eye.z, b.max.x - eye.x, b.max.z - eye.z, b.min.x - eye.x, b.max.z - eye.z];
            for (const p of planes) {
                const c = p.y * (p.y > 0 ? b.max.y : b.min.y) + p.c + p.x * eye.x + p.z * eye.z, kept = [], n = shape.length;
                for (let i = 0; i < n; i += 2) {
                    const x0 = shape[i], z0 = shape[i + 1], x1 = shape[(i + 2) % n], z1 = shape[(i + 3) % n];
                    const d0 = p.x * x0 + p.z * z0 + c, d1 = p.x * x1 + p.z * z1 + c;
                    if (d0 >= 0) kept.push(x0, z0);
                    if ((d0 >= 0) !== (d1 >= 0)) { const t = d0 / (d0 - d1); kept.push(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t); }
                }
                if (!kept.length) return false;
                shape = kept;
            }
            // What is left reaches the ring if its closest point is nearer than the ring's end: a corner, a point of a side,
            // or the camera's own foot inside it
            let left = false, right = false;
            for (let i = 0, n = shape.length; i < n; i += 2) {
                const x0 = shape[i], z0 = shape[i + 1], dx = shape[(i + 2) % n] - x0, dz = shape[(i + 3) % n] - z0;
                const t = Math.max(0, Math.min(1, -(x0 * dx + z0 * dz) / (dx * dx + dz * dz || 1))), px = x0 + dx * t, pz = z0 + dz * t;
                if (px * px + pz * pz < far2) return true;
                if (x0 * dz - z0 * dx > 0) left = true; else right = true;
            }
            return !(left && right);
        };
        for (const { all, parts } of stands.values()) if (may(all) && parts.some(may)) return true;
        return false;
    },

    // Once a frame, the map up to date: the rings moved to the camera, and the blades in view chosen
    frame(game) {
        const s = GpuGrass.state, G = GpuGrass, { camera } = game, eye = camera.position;
        if (s.touched) {
            const row = Math.round(Roadside.CHUNK_M / G.CELL_M) * 8;
            s.map.clearUpdateRanges();
            for (const start of s.touched) s.map.addUpdateRange(start, row);
            s.map.needsUpdate = true;
            s.touched = null;
        }
        const base = s.base.value.set(Math.round(eye.x), Math.round(eye.y), Math.round(eye.z));
        s.eye.value.copy(eye).sub(base);
        s.corner.value.set(base.x / G.CELL_M, base.z / G.CELL_M);
        const place = G.matrix || (G.matrix = new THREE.Matrix4());
        place.makeTranslation(base.x, base.y, base.z);
        s.view.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(place);
        for (const mesh of s.meshes) { mesh.matrix.copy(place); mesh.matrixWorldNeedsUpdate = true; }
        for (const ring of s.rings) {
            const x = Math.floor(eye.x / ring.cell) - ring.side / 2, z = Math.floor(eye.z / ring.cell) - ring.side / 2;
            ring.first.value.set(Math.floor(x), Math.floor(z));
            ring.start.value.set(Math.floor(x) * ring.cell - base.x, Math.floor(z) * ring.cell - base.z);
        }
        s.colour.update();
        s.shade.update(game, base);
        const drawn = s.rings.filter(ring => G.draws(ring, game.quality));
        // (the last ring drawn thins out over its far part; one with another beyond it hands over in a few metres)
        for (const ring of s.rings) {
            ring.end.value = ring === drawn[drawn.length - 1] ? ring.far * 0.4 : Math.min(4, ring.far * 0.12);
        }
        // (every ring in the first frames, so that none is made ready in the middle of a ride)
        const fresh = s.fresh > 0, planes = G.planes(s.sight.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), s.planes);
        if (fresh) s.fresh--;
        const shown = fresh ? drawn : drawn.filter(ring => G.wanted(ring, s.stands, eye, planes));
        for (const ring of s.rings) ring.mesh.visible = shown.includes(ring);
        if (shown.length) s.renderer.compute(shown.flatMap(ring => ring.passes));
    }
};

if (typeof module !== 'undefined' && module.exports) module.exports = { GpuGrass };
