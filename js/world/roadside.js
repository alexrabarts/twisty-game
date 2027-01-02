// Roadside: what grows and what lies beside a world's road near the camera, the 'roadside' effect of js/effects.js.
// The land alone is a smooth sheet with a picture of grass and rock on it. This stands the real shapes on it:
//
//   grass     blades in clumps, thick close by and thinner with distance; each blade that is left grows wider as others
//             go, so the cover stays the same and nothing pops
//   crags     steep banks and rock faces built up of blocks of granite sunk into them, great ones and the ones they broke
//             into, all lying along the same joints and beds, so the face has ledges, corners and shade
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
    // (a crag's blocks are few and seen from far off: larger chunks, fewer draws. 'crag' has the great blocks alone, the
    // only ones drawn far off; 'chip' the smaller ones between them and the grass at their feet)
    CRAG_CHUNK_M: 64,
    STONE_CHUNK_M: 32,
    sizeOf: kind => kind === 'crag' ? Roadside.CRAG_CHUNK_M : kind === 'chip' || kind === 'rock' ? Roadside.STONE_CHUNK_M : Roadside.CHUNK_M,
    // By level: how far each kind goes (m), and the metres between places. `fine` is the reach of the close lattice (the
    // three places in four between those of the wide one). `blades`: the share of a clump's blades kept at all.
    // `seen`: a stone is drawn to this many metres off times the root of its half length (up to its kind's reach), and
    // grows to its size over the second half of the way in. So on the screen all of them grow at one slow speed, a few
    // pixels a second at a ride's pace. At one short reach for all, every block of a crag rose out of the ground at
    // once and near enough to watch, by up to 300 pixels a second
    LEVELS: {
        low: { grass: 42, fine: 0, crag: 240, chip: 130, stone: 120, heap: 36, shrub: 60, flower: 22, blades: 0.5, seen: 150, budgetMs: 1 },
        high: { grass: 110, fine: 34, crag: 400, chip: 180, stone: 170, heap: 55, shrub: 110, flower: 40, blades: 1, seen: 240, budgetMs: 2 }
    },
    GRASS_M: 1,
    // How far short grass comes in over the ride's verge from its outer edge (RoadSurface.VERGE_M wide): up to its gravel
    VERGE_IN_M: 0.55,
    CRAG_M: 2,
    // The metres between the places of the coarse grass (farCells), and those behind the eye that are made in their turn
    FAR_STEP_M: 4,
    // How far a shrub of size 1 reaches from its foot (m)
    SHRUB_WIDE: 0.9,
    BACK_M: 40,
    // A part is whole within FULL_M; past it the share kept falls as (FULL_M / distance) ^ FALL
    FULL_M: 12,
    FALL: 1.15,
    BOULDER_CLEAR_M: 2.2,
    // Patches of broken rock on high ground, as by the road over the Susten: from `aboveM` up (in full from its second
    // number), where the field is over `from` (in full at its second). `stones`: how many more to a place of the
    // lattice, `half` their half length (m), the least and the most; `pale`: the fresh rock's colour in the land's place, so
    // no moss lies on them; `names`: their kinds, which go only as far as a level's `heap` (they are small)
    HEAP: { aboveM: [1350, 1850], from: [0.6, 0.7], stones: 7, half: [0.09, 0.4], pale: [0.5, 0.49, 0.46], names: /^rock[4-6]/ },
    // The slope (0 flat, 1 upright: 1 less the normal's rise) from which a bank is crag, and at which it is all crag
    CRAG_FROM: 0.2,
    CRAG_ALL: 0.36,
    // How much steeper than bare land the greenest must be. More of it takes the crags beside the road apart (0.18 does at
    // the Tremola's s 7000) before the thin strips of blocks on far green hills are gone
    CRAG_GREEN: 0.13,
    // ... and the floor of a wood: the trees hold the soil
    CRAG_WOOD: 0.2,
    CRAG_UPRIGHT: 0.64,
    // The least fall of the land over 16 m (metres a metre) for a crag
    CRAG_WIDE_TAN: 0.55,
    // How far a block's furthest corner may lie from its middle, of its half size
    SLAB_MOST: 1.3,
    // The metres between a crag's great blocks and between the smaller ones
    SLAB_M: 2.4,
    CHIP_M: 1.45,
    // The rock's beds: how thick the great ones are (m; the smaller blocks have half of it) and how far they dip (radians)
    BED_M: 2.2,
    BED_DIP: 0.13,
    // How the blocks lie against their beds. `snap`: the share of the way to the bed each one moves (1: every top on its
    // bed, in level courses). In beds: `rise`, how far its top stands over the land, and `high`, half its height, the
    // least and the most. `tilt` and `turn` (radians): how far it lies off the beds and the joints. `out`: the share of
    // its half depth its middle stands behind its place: the less, the further it laps over the one under it. `big`: how
    // much longer and deeper than its room in the lattice a great block and a smaller one is, so the land under a crag
    // is not seen between them
    BREAK: { snap: 0.3, rise: [0.35, 1.2], high: [0.5, 0.85], tilt: 0.42, turn: 1.0, out: [0.35, 0.8], big: [1.6, 1.4] },
    // On these stages the rock is slate and gneiss: thin pale plates that stand steeply and all lean one way (the photos of
    // the Furka), not blocks. `lean`: how far they lie off upright, `to`: which way along a bank (radians), each with
    // how far one is off the next; `into`: how far that is into the hill for each metre along it; `room`: what a plate's
    // lean takes of the way to a road (m); `deepM`: the most one goes down to reach the land; `tone`: how much paler the
    // stone is
    PLATES: { stages: ['grimsel-furka', 'furka-hospental'], lean: [0.56, 0.2], to: [0.9, 0.35], into: 0.45, room: 0.9, high: 1.25, deepM: 3, tone: [1.0, 0.97, 0.92] },
    // How far one block's size lies from the next (the owner, 2026-12-26: "give the rocks more variation in size"; the
    // lattice alone gave every block about its own room, one size over a whole face). `few`: the share of great ones, and
    // how many times the usual size they are, the least and the most; `rest`: the same for all the others; `part`: how much
    // larger the blocks of one part of a face are than those of another. `longM`: no block's half length is over this,
    // which is the longest that grows into view slowly enough on the low level (tests/unit/roadside.test.js)
    SIZES: { few: 0.12, great: [1.3, 1.8], rest: [0.4, 1.1], part: 0.3, longM: [4.6, 1.5] },
    // No block stands nearer a road's band than this (m)
    SLAB_CLEAR_M: 0.6,
    // Plants leave a face steeper than this bare: on one near upright they are flecks stuck to a wall
    PLANT_STEEP: 0.5,
    // The metres the eye moves before the chunks are listed again, and those that are a jump; the ms given to a first
    // set or the set after a jump, and to a chunk that is missing right by the camera or well inside its reach
    LIST_M: 2,
    JUMP_M: 60,
    FIRST_MS: 500,
    NEAR_MS: 4,
    // The rock is seen from furthest off, so its share of its reach counts for this much of the grass's in the order the
    // chunks are made in. At a ride's pace the time a frame has for them grows, by one share of it every PACE_MS as far as
    // PACE_MOST, and a frame whose world step ran over keeps OVER_SHARE of it: with none the rock of a quick ride came up
    // 8 to 40 m ahead of the bike (the owner, 2026-12-29: "the rocks appear from nowhere")
    FIRST: { far: 0.5, crag: 0.4, chip: 0.6, rock: 0.75 },
    PACE_MS: 25,
    PACE_MOST: 1.2,
    OVER_SHARE: 0.4,
    // (the coarse grass far out has its own share: a chunk takes about 0.12 ms, and behind the close looks of 1 to 2 ms each
    // nearly all the ground ahead was bare at 55 m/s and 25 frames a second)
    FAR_MS: 1.5,
    // A chunk that comes late, inside its kind's reach, rises out of the ground over this (ms), from this deep (m)
    RISE_MS: 900,
    RISE_M: { slab: 2.6, chip: 1.4, rock: 0.9, shrub: 0.8, plant: 0.4 },
    // The room a crag's block keeps from a tunnel's or a gallery's box (m)
    TUBE_CLEAR_M: 0.4,
    // A crag has at least this many great blocks, or smaller ones, each within a chain of LINK_M of the next: fewer on a
    // green hill are slabs somebody left there
    CRAG_LEAST: { crag: 14, chip: 24 },
    CRAG_BESIDE: 3,
    LINK_M: 4.2,
    // Past this a blade and a leaf are one triangle each (m)
    SIMPLE_M: 22,
    // Past this a crag's great block, and a smaller one, is a plain box (m)
    BOX_M: 130,
    CHIP_BOX_M: 60,
    // Past these a loose stone is drawn with fewer faces, and with fewer still (m)
    STONE_M: [18, 50],
    // From this share of the distance at which a plainer shape takes over, a rock turns into it
    TOWARD: 0.45,
    // A block moves to its bed and reaches out from its place: no place is asked for further outside its chunk than this (m)
    PAVED_M: 14,
    // How far past a chunk's sides its places and their corners are looked at (m)
    TUBES_M: 30,
    // How far off a shrub or a stone's shadow begins to come and is whole (m). It was all there or not at 45 m, a chunk at
    // a time, and was seen to jump in. SHADOW_FAR: how much farther a crag's great blocks' go, for their size (times)
    SHADOW_M: 64,
    SHADOW_ALL_M: 38,
    SHADOW_FAR: 2.5,
    // How far off one behind the camera is still drawn for the shadow it throws into view (m)
    BEHIND_M: 30,

    get uniforms() {
        if (!Roadside.shared) {
            Roadside.shared = {
                uRoadsideTime: { value: 0 },
                uRoadsideWind: { value: 0.5 },
                uRoadsideWet: { value: 0 },
                uRoadsideRider: { value: new THREE.Vector4(0, -1e6, 0, 0) },
                uRoadsideEye: { value: new THREE.Vector3() },
                tRockNormal: { value: null },
                tRockGrain: { value: null },
                uRockTone: { value: new THREE.Vector3(1, 1, 1) }
            };
        }
        return Roadside.shared;
    },

    set(game, level) {
        const on = level !== 'off';
        Roadside.level = level;
        const s = Roadside.scatter;
        if (!on || (s && s.level !== level && s.card)) Roadside.drop();
        else if (s && s.level !== level) Roadside.relevel(s, level);
        // (turned on in a world already drawn without it, it grows in its share of the frame, as no first set)
        if (on && !Roadside.on) Roadside.bare = game && game.environment ? game.environment : null;
        Roadside.on = on;
        Roadside.hideTufts(on);
        GroundCover.uniforms.uCoverClumps.value = on ? 0.25 : 1;
        if (on) Roadside.loadRock(game);
    },

    // Another level for what stands: where each plant and stone is does not depend on it, so every chunk is kept and drawn
    // with the new level's shapes and reach; `frame` drops those past it, and makes the missing ones in its share of the
    // frame. Made anew, the first of them held one frame for FIRST_MS
    relevel(s, level) {
        s.level = level;
        s.kit = Roadside.kit(level);
        s.list = s.list && { ...s.list, old: true };
        for (const chunk of s.chunks.values()) for (const mesh of chunk.drawn || []) mesh.material = Roadside.materialOf(s.kit, mesh.userData.kind, chunk.kind);
    },

    materialOf(kit, name, kind) {
        if (Roadside.HEAP.names.test(name)) return kit.material.heap;
        if (/^(rock|slab|chip)/.test(name)) return kit.material[name.slice(0, 4)];
        return name.startsWith('grass') ? kit.material[kind === 'fine' ? 'fine' : 'wide'] : kit.material[name.startsWith('shrub') ? 'shrub' : 'flower'];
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

    // The tall plants of the photos, in their own colours (linear), some to a clump: grass gone to seed, a loose straw plume
    // on a long stalk that stands over the turf; a thistle of the high meadows, a
    // magenta brush on a scaly bulb, knee high; and a large yellow hawkbit. Each on its stem
    TALL: {
        thistle: { stems: 4, high: [0.32, 0.6], head: 0.045, rays: 12, up: 0.95, bulb: 0.02, ray: [0.5, 0.035, 0.36], tip: [0.68, 0.09, 0.52] },
        hawkbit: { stems: 6, high: [0.2, 0.4], head: 0.041, rays: 11, up: 0.22, bulb: 0.011, ray: [0.72, 0.36, 0.005], tip: [0.86, 0.56, 0.012] },
        seed: { stems: 11, high: [0.34, 0.7], grains: 9, ray: [0.13, 0.095, 0.05], tip: [0.235, 0.17, 0.1], stalk: [0.17, 0.155, 0.065] }
    },
    tallGeometry(seed, { stems, high, head, rays, up, bulb, ray, tip, grains = 0, stalk = [0.07, 0.1, 0.035] }) {
        const random = GroundCover.random(seed), raw = Roadside.build(), green = stalk;
        for (let k = 0; k < stems; k++) {
            const r = 0.5 * Math.sqrt(random()), a = random() * 6.283, x = Math.cos(a) * r, z = Math.sin(a) * r, h = high[0] + random() * (high[1] - high[0]), nod = 0.05 * random(), way = random() * 6.283, tx = x + Math.cos(way) * nod, tz = z + Math.sin(way) * nod, big = 0.8 + random() * 0.4;
            const corner = (px, py, pz, sx, sy, sz, c, sway) => { raw.position.push(px, py, pz); raw.side.push(sx, sy, sz); raw.part.push(k / stems, 2, sway); raw.normal.push(0, 1, 0); raw.color.push(...c); };
            // (two thin sheets across each other, so a stem is there from every side)
            for (const [sx, sz] of [[0.0028, 0], [0, 0.0028]]) for (const [e, f] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) corner(f ? tx : x, f ? h : 0, f ? tz : z, sx * e, 0, sz * e, green, f);
            // (a plume: grains up the last third of the stalk, all ways round, the lower ones longer and further out)
            for (let p = 0; p < grains; p++) {
                const t = 0.66 + 0.34 * (p + random() * 0.6) / grains, b = p * 2.4 + random(), l = 0.055 * (1.35 - t) / 0.69 * big, px = x + (tx - x) * t, pz = z + (tz - z) * t;
                corner(px, h * t, pz, 0, -0.004, 0, ray, t);
                for (const [o, e, w] of [[0.3, 0.5, 0.006], [0.42, 1, -0.003]]) corner(px, h * t, pz, Math.cos(b) * l * o - Math.sin(b) * w, l * e, Math.sin(b) * l * o + Math.cos(b) * w, tip, t);
            }
            if (grains) { raw.ends.push(raw.position.length / 3); continue; }
            for (let p = 0; p < 5; p++) {
                const b = p / 5 * 6.283, c = b + 1.257;
                corner(tx, h, tz, 0, -bulb * big, 0, green, 1);
                for (const w of [b, c]) corner(tx, h, tz, Math.cos(w) * bulb * 0.8 * big, bulb * 0.5 * big, Math.sin(w) * bulb * 0.8 * big, green, 1);
            }
            for (let p = 0; p < rays; p++) {
                const b = (p + random() * 0.4) / rays * 6.283, lift = up * (0.75 + 0.5 * random()), out = head * big / Math.hypot(1, lift), w = 0.75 * out * 3.1416 / rays;
                corner(tx, h, tz, 0, bulb * 0.4, 0, ray, 1);
                for (const e of [-1, 1]) corner(tx, h, tz, Math.cos(b) * out - Math.sin(b) * w * e, bulb * 0.4 + out * lift, Math.sin(b) * out + Math.cos(b) * w * e, tip, 1);
            }
            raw.ends.push(raw.position.length / 3);
        }
        return Roadside.finish(raw);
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

    // The shape with where each of its corners lies on the next plainer one (`toward`: the place and the distance at which
    // that one takes over) and which way it faces there (`towardN`). The rock's shader brings it there as the eye goes
    // off, so at the change the two are one shape: the change itself was a jump in one frame, all over a crag (the owner,
    // 2026-12-28: "i see the rocks pop in with more detail"). `place(p, n)` moves a corner; none for the last level
    toward(geometry, far, place = null) {
        const { position, normal } = geometry.attributes, to = new Float32Array(position.count * 4), way = new Float32Array(position.count * 3);
        const p = new THREE.Vector3(), n = new THREE.Vector3();
        for (let i = 0; i < position.count; i++) {
            p.fromBufferAttribute(position, i);
            n.fromBufferAttribute(normal, i);
            if (place) place(p, n);
            to.set([p.x, p.y, p.z, place ? far : 1e9], i * 4);
            way.set([n.x, n.y, n.z], i * 3);
        }
        const out = new THREE.BufferGeometry();
        for (const key of Object.keys(geometry.attributes)) out.setAttribute(key, geometry.attributes[key]);
        out.setAttribute('toward', new THREE.BufferAttribute(to, 4));
        out.setAttribute('towardN', new THREE.BufferAttribute(way, 3));
        out.setIndex(geometry.index);
        out.boundingSphere = geometry.boundingSphere;
        return out;
    },

    // Out from the middle to the surface of a ball of triangles (rockGeometry, GpuStock.ball)
    ontoBall(geometry) {
        const { position, normal } = geometry.attributes, index = geometry.index, cells = new Map(), N = 6;
        const key = (x, y, z) => x * 10000 + y * 100 + z, cell = v => Math.floor((v + 1.0001) * N), corner = [0, 1, 2].map(() => new THREE.Vector3());
        for (let i = 0; i < index.count; i += 3) {
            corner.forEach((c, k) => c.fromBufferAttribute(position, index.getX(i + k)).normalize());
            const lo = ['x', 'y', 'z'].map(a => cell(Math.min(...corner.map(c => c[a])) - 0.06)), hi = ['x', 'y', 'z'].map(a => cell(Math.max(...corner.map(c => c[a])) + 0.06));
            for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
                const k = key(x, y, z);
                if (!cells.has(k)) cells.set(k, []);
                cells.get(k).push(i);
            }
        }
        const [a, b, c] = corner, u = new THREE.Vector3(), v = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Vector3(), r = new THREE.Vector3();
        return (p, n) => {
            d.copy(p).normalize();
            let best = null, least = -Infinity;
            for (const i of cells.get(key(cell(d.x), cell(d.y), cell(d.z))) || []) {
                a.fromBufferAttribute(position, index.getX(i)); b.fromBufferAttribute(position, index.getX(i + 1)); c.fromBufferAttribute(position, index.getX(i + 2));
                u.subVectors(b, a); v.subVectors(c, a);
                q.crossVectors(d, v);
                const det = u.dot(q);
                if (Math.abs(det) < 1e-9) continue;
                r.copy(a).negate();
                const s = r.dot(q) / det;
                r.cross(u);
                const t = d.dot(r) / det, far = v.dot(r) / det, inside = Math.min(s, t, 1 - s - t);
                if (far > 0 && inside > least) { least = inside; best = { i, s, t, far }; }
            }
            // (a corner on the very edge of two faces may miss both by a rounding)
            if (!best || least < -0.02) return;
            p.copy(d).multiplyScalar(best.far);
            n.fromBufferAttribute(normal, index.getX(best.i)).multiplyScalar(1 - best.s - best.t);
            n.addScaledVector(u.fromBufferAttribute(normal, index.getX(best.i + 1)), best.s).addScaledVector(v.fromBufferAttribute(normal, index.getX(best.i + 2)), best.t).normalize();
        };
    },

    // Out from the middle to a block's planes
    ontoPlanes: planes => (p, n) => {
        const d = p.clone().normalize();
        let best = null, least = Infinity;
        for (const plane of planes) { const along = plane.n.dot(d); if (along > 0.05 && plane.d / along < least) { least = plane.d / along; best = plane; } }
        p.copy(d).multiplyScalar(least);
        n.copy(best.n);
    },

    // To the nearest corner of a plain box: the faces that cut a block's corners shrink to nothing there
    ontoCorners(box) {
        const { position } = box.attributes, corners = Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i));
        return p => p.copy(corners.reduce((a, b) => (b.distanceToSquared(p) < a.distanceToSquared(p) ? b : a)));
    },

    // A block of a crag, two units each way: the solid a set of planes leaves, whole faces and sharp corners. Three pairs
    // of joints, each a little off square to the next, then the edges and corners that have broken off.
    // `far`: the three pairs and the greatest break alone
    slabPlanes(seed, far = false, broken = 7) {
        const random = GroundCover.random(seed), planes = [], wild = (v, k) => v + (random() - 0.5) * k;
        const add = (x, y, z, d) => planes.push({ n: new THREE.Vector3(x, y, z).normalize(), d });
        for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) add(wild(x, x ? 0.22 : 0.62), wild(y, x || z ? 0.5 : 0), wild(z, z ? 0.22 : 0.62), 0.86 + random() * 0.12);
        // (sides this far off square throw a corner far out, and a block must keep to the room it was given beside a road)
        const m = new THREE.Matrix3(), p = new THREE.Vector3();
        let most = 0;
        for (const i of [0, 1]) for (const j of [2, 3]) for (const k of [4, 5]) {
            const [a, b, c] = [planes[i], planes[j], planes[k]];
            p.set(a.d, b.d, c.d).applyMatrix3(m.set(...a.n.toArray(), ...b.n.toArray(), ...c.n.toArray()).invert());
            most = Math.max(most, Math.abs(p.x), Math.abs(p.y), Math.abs(p.z));
        }
        for (const plane of planes) plane.d *= Math.min(1, Roadside.SLAB_MOST / most);
        for (let k = 0; k < (far ? 1 : broken); k++) {
            const a = (k + random()) / broken * Math.PI * 2, up = random() * 1.5 - 0.45, d = random();
            // (the first is a great one off the top of its face, which the far shape has too: of plain boxes, a crag across the
            // valley was a wall of tiles. To the left of one shape, to the right of the next)
            if (k === 0) { const side = (seed % 2 ? 1 : -1) * (0.5 + 0.9 * (a * broken / (Math.PI * 2))); add(side, 0.9 + 0.3 * up, -0.35 - 0.5 * d, 0.82 + 0.14 * d); } else add(Math.cos(a), up, Math.sin(a), 1.08 + d * 0.24);
        }
        return planes;
    },

    slabGeometry(seed, far = false, broken = 7) {
        const planes = Roadside.slabPlanes(seed, far, broken);
        const position = [], normal = [], u = new THREE.Vector3(), v = new THREE.Vector3();
        for (const face of planes) {
            // A square on the plane, cut by every other one
            u.set(Math.abs(face.n.y) < 0.9 ? 0 : 1, Math.abs(face.n.y) < 0.9 ? 1 : 0, 0).cross(face.n).normalize();
            v.crossVectors(face.n, u);
            let ring = [[-3, -3], [3, -3], [3, 3], [-3, 3]].map(([a, b]) => new THREE.Vector3().copy(face.n).multiplyScalar(face.d).addScaledVector(u, a).addScaledVector(v, b));
            for (const other of planes) {
                if (other === face) continue;
                const next = [];
                ring.forEach((p, i) => {
                    const q = ring[(i + 1) % ring.length], a = p.dot(other.n) - other.d, b = q.dot(other.n) - other.d;
                    if (a <= 0) next.push(p);
                    if ((a < 0 && b > 0) || (a > 0 && b < 0)) next.push(new THREE.Vector3().lerpVectors(p, q, a / (a - b)));
                });
                ring = next;
                if (ring.length < 3) break;
            }
            for (let i = 1; i + 1 < ring.length; i++) for (const p of [ring[0], ring[i], ring[i + 1]]) { position.push(p.x, p.y, p.z); normal.push(face.n.x, face.n.y, face.n.z); }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
        geometry.computeBoundingSphere();
        return geometry;
    },

    // The corners of a block's foot, in its own frame of two units each way
    feet(shape) {
        const R = Roadside, all = R.feetOf || (R.feetOf = []);
        if (all[shape]) return all[shape];
        const at = R.slabGeometry(501 + shape).attributes.position, found = new Map();
        for (let k = 0; k < at.count; k++) if (at.getY(k) < -0.6) found.set([at.getX(k), at.getY(k), at.getZ(k)].map(v => v.toFixed(2)).join(), new THREE.Vector3().fromBufferAttribute(at, k));
        return (all[shape] = [...found.values()]);
    },

    // Three plates of one block, side by side across it (x), each as high and as long as it broke, two units each way
    platesGeometry(seed) {
        const random = GroundCover.random(seed), position = [], normal = [], p = new THREE.Vector3(), n = new THREE.Vector3();
        let from = -1;
        for (let k = 0; k < 3; k++) {
            const wide = k === 2 ? 1 - from : (0.32 + random() * 0.36) * (1 - from) / (3 - k) * 2, plate = Roadside.slabGeometry(seed * 10 + k, false, 1), top = k === 1 ? 1 : 0.45 + random() * 0.5, end = 0.7 + random() * 0.3;
            const size = [wide * 0.5, (top + 1) / 2, end], middle = [from + wide / 2, (top - 1) / 2, (random() - 0.5) * 2 * (1 - end)];
            for (let i = 0; i < plate.attributes.position.count; i++) {
                p.fromBufferAttribute(plate.attributes.position, i); n.fromBufferAttribute(plate.attributes.normal, i);
                position.push(p.x * size[0] + middle[0], p.y * size[1] + middle[1], p.z * size[2] + middle[2]);
                n.set(n.x / size[0], n.y / size[1], n.z / size[2]).normalize();
                normal.push(n.x, n.y, n.z);
            }
            from += wide;
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
        geometry.computeBoundingSphere();
        return geometry;
    },

    platy: env => !!(env && env.config && Roadside.PLATES.stages.includes(env.config.id)),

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
nonPerturbedNormal = normal;
#ifdef USE_NORMALMAP_TANGENTSPACE
tbn = mat3(tbn[0] * faceDirection, tbn[1] * faceDirection, normal);
#endif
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
        // (uniforms, so both levels' plants share one program and a change of level compiles none)
        const uPlantReach = { value: new THREE.Vector3(from, reach, most) };
        const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
        material.name = name;
        material.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, { uRoadsideTime: Roadside.uniforms.uRoadsideTime, uRoadsideWind: Roadside.uniforms.uRoadsideWind, uRoadsideRider: Roadside.uniforms.uRoadsideRider, uPlantReach });
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', `#include <common>${Roadside.KEEP_GLSL}\nuniform vec3 uPlantReach;`)
                .replace('#include <begin_vertex>', `#include <begin_vertex>
{
    vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 eye = -(viewMatrix[3].xyz * mat3(viewMatrix));
    float d = distance(root, eye);
    float gone = smoothstep(uPlantReach.x, uPlantReach.y, d);
    float mine = roadsideHash(root.xz * 7.3);
    // The parts go one by one with distance, and the last of a kind's reach clump by clump
    float keep = roadsideKeep(d);
    float stands = clamp((keep * 1.12 - part.x) / max(0.12 * keep, 0.001), 0.0, 1.0) * clamp((1.0 - gone) * 1.25 - mine * 0.25, 0.0, 1.0);
    vec3 wide = side * min(uPlantReach.z, 1.0 / sqrt(keep));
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
    // (short grass stands still, and the taller a plant the more it gives)
    transformed.xz += push * part.z * stands * smoothstep(0.45, 1.4, length(instanceMatrix[1].xyz));
}`);
            // Lit as the slope it stands on (its foot is sheared to it), and not as level ground: on a bank turned from the sun
            // the plants were lighter than the bank
            shader.vertexShader = shader.vertexShader.replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
#ifdef USE_INSTANCING
{
    vec3 eastward = instanceMatrix[0].xyz, southward = instanceMatrix[2].xyz;
    vec3 bankUp = normalize(cross(southward, eastward));
    vec3 lean = normalize(vec3(eastward.x, 0.0, eastward.z)) * objectNormal.x + normalize(vec3(southward.x, 0.0, southward.z)) * objectNormal.z;
    transformedNormal = normalMatrix * (lean + bankUp * objectNormal.y);
}
#endif`);
            Roadside.lightPlant(shader);
        };
        material.customProgramCacheKey = () => 'roadside-plant-bank';
        return LandShade.haze(material);
    },

    get TOWARD_GLSL() {
        return `attribute vec4 toward;
attribute vec3 towardN;
float rockOver(float d) { return smoothstep(toward.w * ${GroundCover.float(Roadside.TOWARD)}, toward.w * 0.97, d); }`;
    },

    // A rock's shadow has the shape the rock has: the finer one's lay on the face that had gone over to the plainer.
    // A shadow comes texel by texel as the eye nears (the trees' dither: Scenery.injectFade), and past its reach the
    // thing is a point, which costs the map no pixels
    rockDepth() { return Roadside.depthOf(true); },
    shrubDepth() { return Roadside.depthOf(false); },

    depthOf(rock) {
        const name = rock ? 'roadside-rock-depth' : 'roadside-shrub-depth', held = Roadside.depths || (Roadside.depths = {}), float = GroundCover.float;
        if (held[name]) return held[name];
        const material = held[name] = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
        material.name = name;
        material.onBeforeCompile = shader => {
            // (the camera of this draw is the sun's: the eye is told)
            shader.uniforms.uRoadsideEye = Roadside.uniforms.uRoadsideEye;
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', `#include <common>\n${rock ? Roadside.TOWARD_GLSL : ''}\nuniform vec3 uRoadsideEye;\nvarying float vShadowCut;`)
                .replace('#include <begin_vertex>', `#include <begin_vertex>
{
    float eyeM = distance((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, uRoadsideEye);
    ${rock ? 'transformed = mix(position, toward.xyz, rockOver(eyeM));' : ''}
    float reach = clamp(length(instanceMatrix[0].xyz), 1.0, ${rock ? float(Roadside.SHADOW_FAR) : '1.0'});
    vShadowCut = smoothstep(${float(Roadside.SHADOW_ALL_M)} * reach, ${float(Roadside.SHADOW_M)} * reach, eyeM);
    if (vShadowCut >= 1.0) transformed = vec3(0.0);
}`);
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying float vShadowCut;')
                .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < vShadowCut) discard;`);
        };
        material.customProgramCacheKey = () => name;
        return material;
    },

    // Granite by world position on the three planes, so a crag of many blocks is one face: grain, cracks, the dark of old
    // lichen, rust, and moss and grass on what looks at the sky
    // `crag`: a crag's block and not a loose stone. `reach`: the furthest the kind goes; `seen`: LEVELS; `whole`: the
    // reach of the level's crags, over which every stone goes from the land's look to its own
    // `hill`: a boulder out on the slopes (Scenery.boulderPart): one shape at every distance, and no sinking at a reach
    // `scan`: the pictures of a real broken face, {tBrokenNormal, tBrokenTone}, in place of the drawn grain and its joints
    rockMaterial({ reach, seen, whole }, crag = false, hill = false, scan = null) {
        const u = Roadside.uniforms;
        if (!u.tRockNormal.value) u.tRockNormal.value = Roadside.flat(128, 128, 255);
        if (!u.tRockGrain.value) u.tRockGrain.value = Roadside.flat(188, 188, 188);
        const uRockReach = { value: new THREE.Vector3(reach, seen, whole) };
        const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
        material.name = crag ? 'roadside-crag' : hill ? 'hill-rock' : 'roadside-rock';
        if (crag) material.defines = { CRAG: 1 };
        if (hill) material.defines = scan ? { HILL: 1, SCAN: 1 } : { HILL: 1 };
        material.extensions = { derivatives: true };
        material.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, { uRockReach, tRockNormal: scan ? scan.tBrokenNormal : u.tRockNormal, tRockGrain: scan ? scan.tBrokenTone : u.tRockGrain, uRoadsideWet: u.uRoadsideWet, uRockTone: u.uRockTone, uIndirect: LandShade.uniforms.uIndirect, uLandFloor: LandShade.uniforms.uLandFloor });
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', `#include <common>\n${hill ? '' : Roadside.TOWARD_GLSL}\nuniform vec3 uRockReach;\nvarying vec3 vRockPos;\nvarying vec3 vRockNormal;\nvarying vec3 vRockLand;\nvarying float vRockFoot;\nvarying float vRockOwn;`)
                .replace('#include <begin_vertex>', `#include <begin_vertex>
{
    vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 eye = -(viewMatrix[3].xyz * mat3(viewMatrix));
    mat3 turn = mat3(instanceMatrix);
    vec3 size = vec3(dot(turn[0], turn[0]), dot(turn[1], turn[1]), dot(turn[2], turn[2]));
#ifndef HILL
    float over = rockOver(distance(root, eye));
    transformed = mix(position, toward.xyz, over);
    // Sinks into the ground at the end of its own reach: the small ones first, and no two like ones together
    float mine = fract(dot(root.xz, vec2(0.7548, 0.5698)));
    float ends = min(uRockReach.x, pow(max(size.x, size.z), 0.25) * uRockReach.y) * (0.75 + 0.25 * mine);
    transformed *= 1.0 - smoothstep(ends * 0.5, ends, distance(root, eye));
#endif
    // (from a corner of 256 m near the stone, not from the world's: 50 km out a float's step is 4 mm, a pixel's width at 5 m,
    // and the facets' light and the crystals came out as a weave of squares)
    vRockOwn = fract(dot(root.xz, vec2(0.3183, 0.8147)));
    vRockPos = mat3(modelMatrix) * (turn * transformed) + vec3(root.x - 256.0 * floor(root.x / 256.0), root.y, root.z - 256.0 * floor(root.z / 256.0));
#ifdef CRAG
    // (a block's lower part is in the shade of the one under it)
    vRockFoot = transformed.y * 0.6 + 0.35;
    // (the hill it stands in rises toward its back)
    vRockLand = normalize(vec3(0.0, 1.0, 0.0) - 0.8 * vec3(turn[2].x, 0.0, turn[2].z) / sqrt(size.z));
#else
    vRockFoot = vRockPos.y - root.y;
    vRockLand = vec3(0.0, 1.0, 0.0);
#endif
#ifdef HILL
    vRockNormal = normalize(mat3(modelMatrix) * (turn * (normal / size)));
#else
    vRockNormal = normalize(mat3(modelMatrix) * (turn * (mix(normal, towardN, over) / size)));
#endif
}`);
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', `#include <common>
uniform sampler2D tRockNormal;
uniform sampler2D tRockGrain;
uniform float uIndirect;
uniform float uLandFloor;
uniform float uRoadsideWet;
uniform vec3 uRockTone;
uniform vec3 uRockReach;
varying vec3 vRockPos;
varying vec3 vRockNormal;
varying vec3 vRockLand;
varying float vRockFoot;
varying float vRockOwn;
float rockHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float rockNoise(vec2 p) { vec2 i = floor(p), w = fract(p); w = w * w * (3.0 - 2.0 * w); return mix(mix(rockHash(i), rockHash(i + vec2(1.0, 0.0)), w.x), mix(rockHash(i + vec2(0.0, 1.0)), rockHash(i + vec2(1.0, 1.0)), w.x), w.y); }
// The pieces a face is broken in: (a hash of the piece at p, how far p is from the next one)
vec2 rockPiece(vec2 p) {
    vec2 cell = floor(p), at = p - cell;
    float first = 9.0, second = 9.0, id = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 o = vec2(float(i), float(j)), c = cell + o;
        float h = rockHash(c), d = 0.0;
        vec2 to = abs(o + vec2(h, fract(h * 57.31)) - at);
        // (part of the way to a square's distance: corners, not a honeycomb)
        d = max(to.x, to.y) * 0.6 + (to.x + to.y) * 0.4;
        if (d < first) { second = first; first = d; id = h; } else if (d < second) second = d;
    }
    return vec2(id, second - first);
}`)
                .replace('#include <color_fragment>', `
vec3 rockN = normalize(vRockNormal);
{
    // Most of the face's own facet, so an edge of a block is an edge
    vec3 facet = normalize(cross(dFdx(vRockPos), dFdy(vRockPos)));
    if (dot(facet, rockN) < 0.0) facet = -facet;
    rockN = normalize(mix(rockN, facet, 0.6));
}
vec3 rockTilt = vec3(0.0);
float rockPix = length(fwidth(vRockPos));
// (nearly one direction of the picture on each face: two of them mixed crossed its streaks into a hatch on the Furka's plates)
vec3 rockW = pow(abs(rockN), vec3(14.0));
rockW /= rockW.x + rockW.y + rockW.z;
#ifdef SCAN
// (more of two directions on a slanted face: the scan has no streaks to cross)
rockW = pow(abs(rockN), vec3(6.0));
rockW /= rockW.x + rockW.y + rockW.z;
vec3 rockP = vRockPos * ${(1 / 2.7).toFixed(5)};
#else
vec3 rockP = vRockPos * 0.42;
#endif
// Far off a stone has the colour and the light of the land it stands in, and comes to its own as the eye nears: so it is
// not there of a sudden
float rockFar = 0.85 * smoothstep(uRockReach.z * 0.2, uRockReach.z * 0.65, length(vViewPosition));
{
    vec3 land = vec3(1.0);
#ifdef USE_COLOR
    land = vColor.rgb;
#endif
    float grain = dot(rockW, vec3(texture2D(tRockGrain, rockP.zy).g, texture2D(tRockGrain, rockP.xz).g, texture2D(tRockGrain, rockP.xy).g));
    float close = dot(rockW, vec3(texture2D(tRockGrain, rockP.zy * 3.7).g, texture2D(tRockGrain, rockP.xz * 3.7).g, texture2D(tRockGrain, rockP.xy * 3.7).g));
    vec2 along = vec2(vRockPos.x + vRockPos.z * 0.6, vRockPos.y * 0.8 + vRockPos.z * 0.5);
#ifdef SCAN
    // (in the plane of the face itself: on a wide wall that looked along the slant above, the lichen was drawn out in streaks)
    along = rockW.x > max(rockW.y, rockW.z) ? vRockPos.zy : rockW.y > rockW.z ? vRockPos.xz : vRockPos.xy;
#endif
    float stain = rockNoise(along * 0.7), spots = rockNoise(along * 4.3) * 0.6 + rockNoise(along * 9.7) * 0.4;
    // (what is finer than a pixel far off goes to its mean, or it would sparkle)
    float sharp = 1.0 - smoothstep(45.0, 130.0, length(vViewPosition));
    spots = mix(0.5, spots, sharp);
    close = mix(0.74, close, sharp);
#ifdef SCAN
    // (the scan at its own size, and turned and twice as large under a slow noise, or its pale patch came round each 2.7 m)
    vec3 rockR = vec3(0.47 * rockP.x + 0.31 * rockP.y, 0.47 * rockP.y - 0.31 * rockP.x, 0.56 * rockP.z + 0.3 * rockP.x);
    vec3 broad = rockW.x * texture2D(tRockGrain, rockR.zy).rgb + rockW.y * texture2D(tRockGrain, rockR.xz).rgb + rockW.z * texture2D(tRockGrain, rockR.xy).rgb;
    vec3 tight = rockW.x * texture2D(tRockGrain, rockP.zy).rgb + rockW.y * texture2D(tRockGrain, rockP.xz).rgb + rockW.z * texture2D(tRockGrain, rockP.xy).rgb;
    vec3 stone = mix(tight, broad, smoothstep(0.35, 0.65, rockNoise(along * 0.45 + 31.0))) / 0.42;
    stone = mix(stone * (0.14 + 0.07 * stain), stone * land * 0.24, 0.35);
#else
    vec3 stone = mix(vec3(0.13, 0.127, 0.122), vec3(0.27, 0.262, 0.248), stain * 0.6 + 0.4 * grain);
    // (part of the land's own colour, so a face near and the same face far off are one)
    stone = mix(stone, land * 0.9, 0.3) * (0.42 + 0.66 * grain + 0.45 * (close - 0.5));
#endif
    // (each block a tone of its own: of one tone, a far crag's faces ran together as a wall of tiles)
    stone *= uRockTone * (0.78 + 0.4 * vRockOwn);
    // The crystals of the granite, black mica in pale feldspar, close by
    // (each of the two sizes comes in over the distance at which it grows from one pixel to a few)
    float by = 1.0 - smoothstep(10.0, 42.0, length(vViewPosition)), finest = 1.0 - smoothstep(4.0, 24.0, length(vViewPosition));
#ifndef SCAN
    if (by > 0.0) {
        vec2 g = rockW.x > max(rockW.y, rockW.z) ? vRockPos.zy : rockW.y > rockW.z ? vRockPos.xz : vRockPos.xy;
        stone *= 1.0 + by * (rockNoise(g * 21.0) - 0.5) * 0.5 + finest * (rockNoise(g * 57.0) - 0.5) * 0.7;
    }
    // The rock is broken along its beds and across them, at two sizes. Each piece lies a little off the next, so one takes
    // the light and the next does not, and the joint between them is dark: a block's flat side alone was a sheet of card
    // beside the photos' rock
    vec2 face = rockW.x > max(rockW.y, rockW.z) ? vRockPos.zy : rockW.y > rockW.z ? vRockPos.xz : vRockPos.xy;
    face += (vec2(rockNoise(face * 0.35), rockNoise(face * 0.35 + 17.0)) - 0.5) * 0.45;
    // (the beds lean, the same way through the hill)
    vec2 beds = vec2(face.x * 0.83 + face.y * 0.56, face.y * 0.83 - face.x * 0.56);
    float joints = 1.0 - smoothstep(0.03, 0.2, rockPix);
    if (joints > 0.0) {
        // (some joints are open and dark, most are closed: with all of them drawn it was crazy paving)
        float open = smoothstep(0.42, 0.72, rockNoise(beds * 0.8 + 9.0));
        vec2 piece = rockPiece(beds * vec2(0.5, 2.3));
        float turn = piece.x * 6.2832;
        rockTilt = vec3(cos(turn), 0.6 * sin(turn * 3.0), sin(turn)) * mix(0.2, 0.55, joints * joints) * joints;
        stone *= mix(1.0, 0.9 + 0.2 * fract(piece.x * 13.7), joints) * (1.0 - (0.08 + 0.42 * open) * joints * (1.0 - smoothstep(0.0, 0.05 + 0.05 * open + rockPix * 2.0, piece.y)));
        float small = 1.0 - smoothstep(0.015, 0.06, rockPix);
        if (small > 0.0) {
            piece = rockPiece(beds * vec2(1.7, 5.5) + 5.0);
            turn = piece.x * 6.2832;
            rockTilt += vec3(cos(turn), 0.6 * sin(turn * 3.0), sin(turn)) * 0.28 * small;
            stone *= mix(1.0, 0.9 + 0.18 * fract(piece.x * 13.7), small) * (1.0 - (0.06 + 0.3 * open) * small * (1.0 - smoothstep(0.0, 0.09 + rockPix * 6.0, piece.y)));
        }
    }
#endif
    // The land's light has little fill for a face that looks away from the sun, and beside a pale ledge it went near black:
    // the upright stone is lighter, the level a little darker
    stone *= mix(0.98, 0.78, smoothstep(0.05, 0.75, rockN.y));
    // (wet stone is darker, and a very little warmer than the grey sky that lights it)
    stone *= mix(vec3(1.0), vec3(0.76, 0.74, 0.7), uRoadsideWet);
    // Water has run down the upright faces and left them dark; crusts of pale and of rust lichen
    float streak = smoothstep(0.55, 0.85, rockNoise(vec2((vRockPos.x - vRockPos.z) * 1.9, vRockPos.y * 0.18))) * (1.0 - abs(rockN.y));
    stone *= 1.0 - 0.1 * streak;
    stone = mix(stone, vec3(0.21, 0.215, 0.165), smoothstep(0.62, 0.74, spots) * 0.5);
    stone = mix(stone, vec3(0.17, 0.115, 0.065), smoothstep(0.66, 0.86, rockNoise(along * 1.1 + 40.0)) * 0.35 * spots);
    // What looks at the sky holds soil: moss, then the land's own grass
    float sky = smoothstep(0.66, 0.9, normalize(vRockNormal).y + (spots - 0.5) * 0.3);
    vec3 moss = mix(land, vec3(0.1, 0.125, 0.035), 0.5);
#ifdef HILL
    // (a loose stone has crusts and no turf)
    sky *= 0.3;
#endif
    stone = mix(stone, moss * (0.45 + 0.65 * close) * mix(0.75, 1.15, stain), sky * 0.8 * smoothstep(0.2, 0.6, stain));
    // Earth at the foot, and less sky down there
    stone *= 0.74 + 0.26 * smoothstep(-0.1, 0.55, vRockFoot);
    diffuseColor.rgb = mix(stone, land * 0.8, rockFar);
}`)
                .replace('#include <normal_fragment_maps>', `
{
    float fine = 1.0 - smoothstep(50.0, 140.0, length(vViewPosition));
    vec2 nx = texture2D(tRockNormal, rockP.zy).xy * 2.0 - 1.0, ny = texture2D(tRockNormal, rockP.xz).xy * 2.0 - 1.0, nz = texture2D(tRockNormal, rockP.xy).xy * 2.0 - 1.0;
    vec2 cx = texture2D(tRockNormal, rockP.zy * 3.7).xy * 2.0 - 1.0, cy = texture2D(tRockNormal, rockP.xz * 3.7).xy * 2.0 - 1.0, cz = texture2D(tRockNormal, rockP.xy * 3.7).xy * 2.0 - 1.0;
#ifdef SCAN
    cx *= 0.3; cy *= 0.3; cz *= 0.3;
#endif
    nx += cx * 0.9 * fine; ny += cy * 0.9 * fine; nz += cz * 0.9 * fine;
    vec3 bend = rockW.x * vec3(0.0, nx.y, nx.x) + rockW.y * vec3(ny.x, 0.0, ny.y) + rockW.z * vec3(nz.x, nz.y, 0.0);
    // (a little toward the sky: the game's sun has no light thrown back from the land, and a lit corner stood pale as
    // paper beside a black one)
    normal = normalize((viewMatrix * vec4(normalize(mix(normalize(rockN + rockTilt + vec3(0.0, 0.45, 0.0) + bend * mix(0.5, 1.5, fine)), normalize(vRockLand), rockFar)), 0.0)).xyz);
}`)
                .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
reflectedLight.indirectDiffuse *= uIndirect;
{
    float up = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
    reflectedLight.indirectDiffuse = max(reflectedLight.indirectDiffuse, diffuseColor.rgb * uLandFloor * (0.8 + 0.2 * up));
#ifdef SCAN
    // (the sunlit road throws light up under the arch: in the sky's light alone its lip was a black band)
    reflectedLight.indirectDiffuse *= 1.0 + 1.1 * smoothstep(0.1, 0.8, -up);
#endif
}`);
        };
        material.customProgramCacheKey = () => `roadside-rock-11${crag ? 1 : hill ? (scan ? 3 : 2) : 0}`;
        return LandShade.haze(material);
    },

    // ---- Where things stand

    // How much grass the land's colour says grows here (linear): rock, scree and paving are near grey, grass is not
    green(c) {
        const t = Math.min(1, Math.max(0, (c[2] / Math.max(c[0], 1e-4) - 0.5) / 0.2));
        return 1 - t * t * (3 - 2 * t);
    },

    // How much steeper than bare land this colour's land must be to be crag: grass holds it, and a wood more. (A wood's
    // floor is dark, and as blue as it is red: to `green` alone it is stone, and blocks lay all over woods no steeper than a meadow)
    held(c) {
        const light = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], share = v => Math.min(1, Math.max(0, v));
        const wood = share((0.085 - light) / 0.035) * share((c[1] / Math.max(c[0], 1e-4) - 1.2) / 0.3), grass = Roadside.green(c) * Roadside.CRAG_GREEN;
        return grass + (Roadside.CRAG_WOOD - grass) * wood;
    },

    // How far the land at (x, z) is crag, from its slope and its colour: none at 0, all at 1 and over. Its rim wanders
    // (less where the land is steep all round: there the wander left a smooth grey slope 30 m wide between the blocks)
    cragShare(slope, x, z, c) {
        const R = Roadside, edge = (R.field(x, z, 11, 34) - 0.5) * 0.26 + (R.field(x, z, 27, 35) - 0.5) * 0.2;
        return (slope + edge * (1 - 0.75 * Math.min(1, Math.max(0, (slope - 0.28) / 0.1))) - R.held(c) - R.CRAG_FROM) / (R.CRAG_ALL - R.CRAG_FROM);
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
        const light = v => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
        for (let k = 0; k < 3; k++) { const live = R.OLIVE[k] + (R.FRESH[k] - R.OLIVE[k]) * wet; out[k] = live + (R.STRAW[k] - live) * dry * 0.7; }
        // The land's colour for the most part, and the rest at the land's own light: grass of its own colour and light ended
        // in a line where the bare ground went on (the owner, 26 December 2026)
        const lift = light(c) / Math.max(light(out), 1e-4);
        for (let k = 0; k < 3; k++) out[k] = (out[k] * lift * 0.25 + c[k] * 0.75) * 1.4 * shade;
        return out;
    },

    // A shrub's leaves (linear): a leaf green `leaf` at the light of the ground it stands on, half of it, and the ground's own
    // colour the other half. In a green of their own, whatever they stood on, the shrubs were bright spots on an olive slope
    // (the owner, 31 December 2026)
    LEAF: { green: [0.085, 0.12, 0.045], rose: [0.13, 0.15, 0.05] },
    leafColour(ground, leaf, shade) {
        const light = v => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2], lift = light(ground) / light(leaf);
        return leaf.map((c, k) => (c * lift * 0.5 + ground[k] * 0.5) * 1.35 * shade);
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
        const size = Roadside.sizeOf(job.kind), reach = size * 0.71 + GroundCover.WALL_REACH_M + 1, roads = env.scenery && env.scenery.roads, town = env.town;
        // (no house near enough for a town's paving anywhere in the chunk: TownGround.surfaceAt's own first question)
        const wild = !town || !town.near || !town.near((job.cx + 0.5) * size, (job.cz + 0.5) * size, size * 0.71 + Roadside.PAVED_M + TownGround.RULE.radiusM + 2 * TownGround.RULE.hashM);
        return { wild, rock: job.kind === 'crag' || job.kind === 'chip', open: !roads || roads.clearance((job.cx + 0.5) * size, (job.cz + 0.5) * size, reach) >= reach };
    },

    // What is paved near a chunk, read once for each go at it: the roads' meshes may change between two frames
    paved(env, job) {
        const size = Roadside.sizeOf(job.kind), more = Roadside.PAVED_M;
        job.bank.paved = env.pavedNear ? env.pavedNear(job.cx * size - more, job.cz * size - more, (job.cx + 1) * size + more, (job.cz + 1) * size + more) : null;
        // (and the tunnels' boxes that come near it: a gallery is a box for each of its rows)
        const mid = `${Math.floor((job.cx + 0.5) * size / WorldData.TILE_M)},${Math.floor((job.cz + 0.5) * size / WorldData.TILE_M)}`, by = Roadside.TUBES_M;
        job.bank.tubesOf = env.tubesNear ? mid : null;
        job.bank.tubes = env.tubesNear ? env.tubesNear(mid).filter(({ box: b }) => b[2] > job.cx * size - by && b[0] < (job.cx + 1) * size + by && b[3] > job.cz * size - by && b[1] < (job.cz + 1) * size + by) : null;
    },

    // The steepest of the drawn land over a chunk, from a few looks at it
    steepest(env, job) {
        const size = Roadside.sizeOf(job.kind), m = WorldData.TILE_M, looks = Math.round(size / 3.6);
        let most = 0;
        for (let j = 0; j < looks; j++) for (let i = 0; i < looks; i++) {
            const x = (job.cx + (i + 0.4) / looks) * size, z = (job.cz + (j + 0.4) / looks) * size, held = env.tileMeshes.get(`${Math.floor(x / m)},${Math.floor(z / m)}`);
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
        const R = Roadside, G = GroundCover, size = R.sizeOf(job.kind), step = job.kind === 'rock' ? R.CRAG_M : R.GRASS_M / 2, per = Math.round(size / step);
        const out = R.scratch || (R.scratch = { colour: [0, 0, 0] }), tint = [0, 0, 0], ground = [0, 0, 0];
        if (!job.lists) Object.assign(job, { row: 0, meshes: new Set(), lists: {}, bank: R.bank(env, job), shape: Math.floor(G.hash(job.cx, job.cz, 40) * 12) });
        const into = name => job.lists[name] || (job.lists[name] = R.list());
        R.paved(env, job);
        if (job.kind === 'far') return R.farCells(env, job, out, until);
        for (; job.row < per; job.row++) {
            if (performance.now() > until) return false;
            for (let a = 0; a < per; a++) {
                const ia = job.cx * per + a, ib = job.cz * per + job.row, wide = !(ia & 1) && !(ib & 1);
                if (job.kind !== 'rock' && wide !== (job.kind === 'wide')) continue;
                const h = salt => G.hash(ia, ib, salt), x = (ia + h(41)) * step, z = (ib + h(42)) * step;
                if (job.kind === 'rock') { R.rockAt(env, job, into, out, tint, x, z, h); continue; }
                job.bank.verge = R.VERGE_IN_M;
                const stands = R.site(env, x, z, 0.02, out, job.bank);
                job.bank.verge = 0;
                if (!stands || out.slope > R.PLANT_STEEP) continue;
                job.meshes.add(out.mesh);
                // (the turf of a stand by the road is trodden: short, and nothing taller in it)
                const trodden = GroundCover.trodden(env, x, z);
                const green = R.green(out.colour), steep = Math.min(1, Math.max(0, (out.slope - 0.2) / 0.24));
                // Bare places a few metres across, more of them where the land is poor or steep
                const cover = green * (1 - steep * 0.3) * (1 - 0.8 * R.heap(x, out.y, z)) * Math.min(1, Math.max(0, 0.35 + 1.5 * (R.field(x, z, 3.1, 24) * 0.6 + R.field(x, z, 11, 25) * 0.4) - 0.25));
                // The ground as it is drawn there, with its fields of straw, soil and moss, and not the land's plain colour under
                // them: on a dark field of moss the plants were lighter than what they stood on
                GroundTex.toneAt(out.colour, x, z, out.slope, ground);
                if (h(43) < Math.max(cover, 0.85 * (1 - steep * 0.5) * Math.min(1, 0.35 + green) * (1 - 0.8 * R.heap(x, out.y, z)))) {
                    R.grassColour(ground, x, z, 0.8 + 0.4 * h(44), tint);
                    // (low where the verge is mown and driven over, so the road has no hedge along it)
                    const lush = (0.45 + 1.1 * R.field(x, z, 6, 26)) * (0.7 + 0.3 * Math.min(1, Math.max(0, (out.clear - 0.3) / 3)));
                    const tall = lush * (0.75 + 0.5 * h(48)) * (0.45 + 0.55 * green) * (trodden ? Stands.TRODDEN : 1);
                    // (on WebGPU the graphics card grows the blades from the places: GpuGrass)
                    if (R.scatter.card) (job.cells || (job.cells = [])).push(x, out.y - 0.02, z, out.gx, out.gz, tall, ...out.colour);
                    else R.plant(into(`grass${job.shape % 3}`), x, out.y - 0.02, z, h(46) * 6.283, 0.8 + 0.35 * h(47), tall, out.gx, out.gz, tint);
                }
                if (job.kind !== 'wide' || trodden || out.clear < G.CLEAR_M) continue;
                // Grass gone to seed, in stands a few metres across, off the edge that is mown
                const seed = R.field(x, z, 8, 39);
                if (green > 0.25 && out.clear > 1.1 && seed > 0.5 && h(62) < (seed - 0.42) * 2.6) {
                    const tone = (0.8 + 0.4 * h(63)) * Math.min(1.1, Math.max(0.55, (0.2126 * ground[0] + 0.7152 * ground[1] + 0.0722 * ground[2]) / 0.13));
                    R.plant(into('flower3'), x, out.y - 0.02, z, h(64) * 6.283, 1.1, 0.8 + 0.4 * h(65), out.gx, out.gz, [tone, tone, tone]);
                }
                // Flowers in drifts of one kind
                const drift = R.field(x, z, 7, 27);
                if (green > 0.5 && drift > 0.5 && h(49) < (drift - 0.44) * 3) {
                    const sort = Math.floor(R.field(x, z, 31, 28) * 3.99 + (h(51) < 0.15 ? 1 : 0)) % 4, tall = h(60) < 0.6 && (sort === 3 ? 'flower1' : sort === 1 ? 'flower2' : null), tone = 0.85 + 0.3 * h(61);
                    R.plant(into(tall || 'flower'), x, out.y - 0.02, z, h(50) * 6.283, 1, 1, out.gx, out.gz, tall ? [tone, tone, tone] : R.PETALS[sort]);
                }
                // Shrubs in patches, more of them on a bank than on the flat
                const patch = R.field(x, z, 13, 29) * 0.7 + R.field(x, z, 4, 30) * 0.3;
                // (and nearly closed, taller than a rider, where the map has alder scrub)
                const scrub = !trodden && TerrainMesh.scrubHere(env.data, x, z, out.y);
                if (green > 0.25 && patch > (scrub ? 0.4 : 0.55) - 0.1 * steep && h(52) < (scrub ? 0.38 : 0.34) && G.site(env, x, z, 0.75, out, job.bank)) {
                    const rose = !scrub && R.field(x, z, 17, 31) > 0.5, tone = 0.75 + 0.5 * h(53), big = (0.45 + 1.3 * h(54) * h(58) + 0.35 * h(59)) * (scrub ? 1.7 : 1);
                    // (its twigs clear of a tunnel's wall: the tips of a big one came through into the gallery under the Susten)
                    if (env.tubesNear && TerrainMesh.inTube(env.tubesNear(`${Math.floor(x / WorldData.TILE_M)},${Math.floor(z / WorldData.TILE_M)}`), x, out.y, z, R.SHRUB_WIDE * big)) continue;
                    R.plant(into(`shrub${job.shape % 2}`), x, out.y - 0.06, z, h(56) * 6.283, big, 0.8 + 0.5 * h(57), out.gx, out.gz, R.leafColour(ground, rose ? R.LEAF.rose : R.LEAF.green, tone));
                }
            }
        }
        for (const list of Object.values(job.lists)) { list.matrices = new Float32Array(list.matrices); list.colours = new Float32Array(list.colours); }
        if (R.scatter.card) job.cells = new Float32Array(job.cells || 0);
        return true;
    },

    // The grass of a whole chunk from a place every FAR_STEP_M, for GpuGrass: a sixteenth of the looks the lattice of a metre
    // takes, so a ride at speed has grass to the end of its reach before the closer looks are done
    farCells(env, job, out, until) {
        const R = Roadside, step = R.FAR_STEP_M, per = Math.round(R.CHUNK_M / step);
        job.cells = job.cells || [];
        for (; job.row < per; job.row++) {
            if (performance.now() > until) return false;
            for (let a = 0; a < per; a++) {
                const x = job.cx * R.CHUNK_M + (a + 0.5) * step, z = job.cz * R.CHUNK_M + (job.row + 0.5) * step;
                // (clear of a road by the whole of its square)
                if (!R.site(env, x, z, step / 2, out, job.bank) || out.slope > R.PLANT_STEEP) continue;
                // (and of a tunnel's wall: GroundCover's own metre there is a tuft's, and the grass of a square came through)
                if (env.tubesNear && TerrainMesh.inTube(env.tubesNear(`${Math.floor(x / WorldData.TILE_M)},${Math.floor(z / WorldData.TILE_M)}`), x, out.y, z, step * Math.SQRT1_2)) continue;
                job.meshes.add(out.mesh);
                const green = R.green(out.colour), steep = Math.min(1, Math.max(0, (out.slope - 0.2) / 0.24));
                if (0.85 * (1 - steep * 0.5) * Math.min(1, 0.35 + green) < 0.35) continue;
                job.cells.push(x, out.y - 0.02, z, out.gx, out.gz, (0.45 + 1.1 * R.field(x, z, 6, 26)) * (0.45 + 0.55 * green) * (GroundCover.trodden(env, x, z) ? Stands.TRODDEN : 1), ...out.colour);
            }
        }
        job.cells = new Float32Array(job.cells);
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
        // It lies on the slope, a third of it in the ground
        const up = R.up || (R.up = new THREE.Vector3(0, 1, 0)), lie = R.lie || (R.lie = new THREE.Quaternion());
        const stone = (x, y, z, gx, gz, big, h, shape = job.shape % 4) => {
            q.setFromEuler((R.euler || (R.euler = new THREE.Euler())).set((h(72) - 0.5) * 0.5, h(73) * 6.283, (h(74) - 0.5) * 0.5, 'YXZ'));
            q.premultiply(lie.setFromUnitVectors(up, k.set(-gx, 1, -gz).normalize()));
            p.set(x, y - big * (0.05 + 0.2 * h(75)), z);
            put(`rock${shape}`, k.set(big * (0.9 + 0.5 * h(77)), big * (0.65 + 0.4 * h(78)), big));
        };
        // Loose stones: many under a face, a few anywhere, more where the ground is bare
        const heap = R.heap(x, y, z) * (1 - crag), loose = (0.03 + 0.12 * bare + 0.3 * Math.max(0, run - 0.52) + 0.5 * heap) * (1 - crag);
        if (h(70) < loose) {
            const big = 0.12 + 0.75 * Math.pow(h(71), 3.4);
            // (no boulder on a place from the photos: one lay before somebody asleep there)
            const kept = big > 0.25 && env.scenery && env.scenery.standsOnSight && env.scenery.standsOnSight(x, z, big);
            if (!kept && GroundCover.site(env, x, z, big + (big > 0.25 ? R.BOULDER_CLEAR_M : 0.3), out, job.bank)) stone(x, y, z, gx, gz, big, h);
        }
        // (a patch's own: small ones close together, few at its edge)
        if (heap > 0) for (let n = 0; n < R.HEAP.stones; n++) {
            const own = salt => h(salt + 20 * (n + 1) + 300);
            if (own(1) >= heap) continue;
            const [least, most] = R.HEAP.half, big = least + (most - least) * Math.pow(own(2), 2.2), ax = x + (own(3) - 0.5) * 2.4, az = z + (own(4) - 0.5) * 2.4;
            if (!R.site(env, ax, az, big + (big > 0.25 ? R.BOULDER_CLEAR_M : 0.3), out, job.bank) || out.slope > R.CRAG_ALL) continue;
            job.meshes.add(out.mesh);
            land.splice(0, 3, ...R.HEAP.pale.map(c => c * (0.75 + 0.5 * own(5))));
            stone(ax, out.y, az, out.gx, out.gz, big, salt => own(salt - 66), 4 + job.shape % 3);
        }
    },

    // How much of a patch of broken rock (HEAP) the land at (x, y, z) is, 0 to 1
    heap(x, y, z) {
        const H = Roadside.HEAP, high = Math.min(1, (y - H.aboveM[0]) / (H.aboveM[1] - H.aboveM[0]));
        if (high <= 0) return 0;
        const at = Roadside.field(x, z, 13, 37) * 0.6 + Roadside.field(x, z, 4.3, 38) * 0.4;
        return Math.min(1, Math.max(0, (at - H.from[0]) / (H.from[1] - H.from[0]))) * (0.4 + 0.6 * high);
    },

    // The blocks of a crag's chunk, a row at a time until `until`: the great ones on their wide lattice ('crag') or the
    // smaller ones between them ('chip'). True when it is done
    crag(env, job, until) {
        const R = Roadside, G = GroundCover, size = R.sizeOf(job.kind), chips = job.kind === 'chip';
        if (!job.lists) {
            Object.assign(job, { row: 0, chips, meshes: new Set(), lists: {}, bank: R.bank(env, job), shape: Math.floor(G.hash(job.cx, job.cz, 40) * 12) });
            // Most chunks have no bank
            if (R.steepest(env, job) < R.CRAG_FROM - 0.08) return true;
        }
        R.paved(env, job);
        const per = Math.round(size / (chips ? R.CHIP_M : R.SLAB_M)), step = size / per, salt = chips ? 120 : 90;
        const place = (to, ia, ib) => { const h = k => G.hash(ia, ib, salt + k); R.block(env, to, (ia + 0.15 + 0.7 * h(0)) * step, (ib + 0.15 + 0.7 * h(1)) * step, step, h); };
        for (; job.row < per; job.row++) {
            if (performance.now() > until) return false;
            for (let a = 0; a < per; a++) place(job, job.cx * per + a, job.cz * per + job.row);
        }
        // (the blocks the next chunks have near a group at this one's side)
        if (!job.whole) job.whole = R.whole(job, size, function* (group) {
            const next = { ...job, lists: {}, bank: { ...job.bank, open: false, wild: false }, meshes: new Set() }, asked = new Set(), out = Math.ceil(R.LINK_M * 3 / step);
            for (const { x, z } of group) for (let i = -out; i <= out; i++) for (let j = -out; j <= out; j++) {
                const ia = Math.floor(x / step) + i, ib = Math.floor(z / step) + j, key = ia * 1048576 + ib;
                if ((Math.floor(ia / per) === job.cx && Math.floor(ib / per) === job.cz) || asked.has(key)) continue;
                asked.add(key);
                place(next, ia, ib);
                if (asked.size % 8 === 0) yield;
            }
            return Object.entries(next.lists).filter(([name]) => /^(slab|chip)/.test(name)).flatMap(([, list]) => Array.from({ length: list.matrices.length / 16 }, (_, k) => ({ x: list.matrices[k * 16 + 12], z: list.matrices[k * 16 + 14] })));
        });
        while (!job.whole.next().done) if (performance.now() > until) return false;
        for (const list of Object.values(job.lists)) { list.matrices = new Float32Array(list.matrices); list.colours = new Float32Array(list.colours); }
        return true;
    },

    // Takes the blocks of a crag's chunk that are no crag out of its lists: a group smaller than CRAG_LEAST. A group that
    // comes to the chunk's side is counted with what `beyond` finds of it in the next. In steps, as the
    // rest of a chunk is made
    *whole(job, size, beyond) {
        const R = Roadside, all = [], cells = new Map(), at = (x, z) => Math.floor(x / R.LINK_M) * 65536 + Math.floor(z / R.LINK_M);
        for (const [name, list] of Object.entries(job.lists)) if (/^(slab|chip)/.test(name)) for (let k = 0; k < list.matrices.length / 16; k++) {
            const x = list.matrices[k * 16 + 12], z = list.matrices[k * 16 + 14], cell = at(x, z);
            if (!cells.has(cell)) cells.set(cell, []);
            cells.get(cell).push(all.push({ list, k, x, z, group: -1 }) - 1);
        }
        // (a row one block wide is a line of teeth in the grass: each block has CRAG_BESIDE others round it, or goes)
        const thin = new Set(), round = n => { const a = all[n]; let count = -1; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const m of cells.get(at(a.x + i * R.LINK_M, a.z + j * R.LINK_M)) || []) if (Math.hypot(all[m].x - a.x, all[m].z - a.z) < R.LINK_M) count++; return count; };
        for (let n = 0; n < all.length; n++) {
            let count = round(n);
            if (count >= R.CRAG_BESIDE) continue;
            const a = all[n], u = a.x - job.cx * size, v = a.z - job.cz * size;
            if (Math.min(u, v, size - u, size - v) < R.LINK_M) for (const b of yield* beyond([a])) if (Math.hypot(b.x - a.x, b.z - a.z) < R.LINK_M) count++;
            if (count < R.CRAG_BESIDE) thin.add(n);
        }
        const x0 = job.cx * size + R.LINK_M, z0 = job.cz * size + R.LINK_M, x1 = (job.cx + 1) * size - R.LINK_M, z1 = (job.cz + 1) * size - R.LINK_M, out = new Map();
        for (let from = 0; from < all.length; from++) {
            if (all[from].group >= 0) continue;
            if (thin.has(from)) { const { list, k } = all[from]; all[from].group = from; (out.get(list) || out.set(list, new Set()).get(list)).add(k); continue; }
            const group = [from];
            let edge = false;
            all[from].group = from;
            for (let g = 0; g < group.length; g++) {
                const a = all[group[g]];
                if (a.x < x0 || a.x > x1 || a.z < z0 || a.z > z1) edge = true;
                for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const n of cells.get(at(a.x + i * R.LINK_M, a.z + j * R.LINK_M)) || []) {
                    const b = all[n];
                    if (b.group < 0 && !thin.has(n) && Math.hypot(b.x - a.x, b.z - a.z) < R.LINK_M) { b.group = from; group.push(n); }
                }
            }
            if (group.length >= R.CRAG_LEAST[job.kind]) continue;
            if (edge) {
                const chain = group.map(n => all[n]), rest = yield* beyond(chain);
                for (let g = 0; g < chain.length && chain.length < R.CRAG_LEAST[job.kind]; g++) for (let n = rest.length - 1; n >= 0; n--) if (Math.hypot(rest[n].x - chain[g].x, rest[n].z - chain[g].z) < R.LINK_M) chain.push(...rest.splice(n, 1));
                if (chain.length >= R.CRAG_LEAST[job.kind]) continue;
            }
            for (const n of group) { const { list, k } = all[n]; (out.get(list) || out.set(list, new Set()).get(list)).add(k); }
        }
        for (const [list, gone] of out) {
            list.matrices = list.matrices.filter((v, i) => !gone.has(Math.floor(i / 16)));
            list.colours = list.colours.filter((v, i) => !gone.has(Math.floor(i / 3)));
        }
    },

    // Whether a block lies over a way to a building: a path is narrower than a block is long, and ran between its corners.
    // The block at (x, z) reaches (ax, az) to each side and (dx, dz) down the bank and into it
    overWay(env, x, z, ax, az, dx, dz) {
        const ways = env.access && env.access.access;
        if (!ways || !ways.pathAt) return false;
        const steps = Math.max(1, Math.ceil(Math.hypot(ax, az) / 0.9)), deep = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.9));
        for (let e = -steps; e <= steps; e++) for (let f = -deep; f <= deep; f++) {
            if (ways.pathAt(x + ax * e / steps + dx * f / deep, z + az * e / steps + dz * f / deep, 0.5)) return true;
        }
        return false;
    },

    // One block near (x, z), if the land there is steep enough to be rock. The whole hill is laid in beds (BED_M apart,
    // BED_DIP off level) and jointed one way, and every block lies nearly along them, so together they are one rock and no
    // heap of boulders. But a block goes only part of the way to its bed (BREAK), stands out of the land by an amount of
    // its own and laps over those under it: with every top on its bed the edges ran into long level stripes, like courses
    // laid by a mason (the owner, 2026-12-24)
    block(env, job, x, z, step, h) {
        const R = Roadside, out = R.scratch || (R.scratch = { colour: [0, 0, 0] }), site = (a, b, r) => GroundCover.site(env, a, b, r, out, job.bank);
        const held = env.tileMeshes.get(`${Math.floor(x / WorldData.TILE_M)},${Math.floor(z / WorldData.TILE_M)}`), mesh = held && held.mesh;
        if (!mesh) return;
        const y = TerrainMesh.drawnAt(mesh, x, z);
        // The slope over 4 m, so a crease of the land's 8 m faces turns no block
        const at = (a, b) => { const v = TerrainMesh.drawnAt(mesh, a, b); return Number.isFinite(v) ? v : y; };
        const gx = (at(x + 2, z) - at(x - 2, z)) / 4, gz = (at(x, z + 2) - at(x, z - 2)) / 4, tan = Math.hypot(gx, gz), slope = 1 - 1 / Math.sqrt(1 + tan * tan);
        if (slope > R.CRAG_UPRIGHT || tan < 0.2) return;
        // A crag is part of a hillside: on the short bank of a mound or a road's edge a few blocks are dumped rubble
        if (Math.hypot(at(x + 8, z) - at(x - 8, z), at(x, z + 8) - at(x, z - 8)) / 16 < R.CRAG_WIDE_TAN) return;
        if (typeof Grove !== 'undefined' && env.data && Grove.wooded(env.data.groves, x, z)) return;
        // (the land's shape first: it rules out most places, and costs least to ask)
        if (!site(x, z, 0.25)) return;
        job.meshes.add(mesh);
        const land = [out.colour[0], out.colour[1], out.colour[2]];
        const bed = job.chips ? R.BED_M / 2 : R.BED_M, dip = Math.tan(R.BED_DIP), over = (a, b) => at(a, b) + dip * (0.55 * b - 0.835 * a);
        const nth = Math.round(over(x, z) / bed), ledge = k => GroundCover.hash(nth, job.chips ? 7 : 3, k);
        const steep = Math.min(1, R.cragShare(slope, x, z, land));
        // (or the bank of a cascade, whatever its slope)
        const share = steep < 1 && env.data && env.data.streams && typeof Streams !== 'undefined' ? Math.max(steep, Streams.cascade(env.data.streams, x, z)) : steep;
        // Rock or none: a crag is whole, so the smooth land under it is not seen between its blocks, and no block lies alone
        // on the grass. Its rim is a band as wide as one block
        if (h(2) > (share - 0.3) * 5) return;
        // (here and there the rock is soft for some metres, and grass has it: a patch, not a bed, which is a green stripe)
        if (share < 0.95 && !job.chips && R.field(x, z, 9, 200) > 0.76) return;
        // Some of the way up or down the bank to where the bed's top is a little over half a bed over the land
        const ux = gx / tan, uz = gz / tan, B = R.BREAK, between = ([a, b], t) => a + (b - a) * t;
        const move = B.snap * Math.max(-2.5, Math.min(2.5, ((nth + (ledge(131) - 0.5) * 0.4 - 0.55) * bed - over(x, z)) / tan));
        x += ux * move; z += uz * move;
        if (!site(x, z, 0.25)) return;
        // (shorter toward the edge of the crag, where it runs out into the grass, and now and then one twice as long)
        const grown = (0.7 + 0.3 * share) * (0.75 + 0.4 * h(3) * h(3) + 0.2 * h(4));
        let long = step * grown * (0.5 + 0.4 * h(5) + 0.6 * Math.pow(h(12), 4)), deep = Math.max(step * 0.5 * grown, 0.62 * bed / tan);
        const S = R.SIZES, size = (h(16) < S.few ? between(S.great, h(17)) : between(S.rest, h(17))) * (1 + S.part * 2 * (R.field(x, z, 17, 201) - 0.5));
        // Along the bank, but turned a little toward the rock's own joints, which run one way through the whole hill
        const joint = 0.6, quarter = Math.PI / 2, along = Math.atan2(-ux, uz), off = along - joint, near = joint + Math.round(off / quarter) * quarter;
        const turn = along + (near - along) * 0.25 + (h(6) - 0.5) * B.turn, cx = Math.cos(turn), cz = Math.sin(turn);
        // Room for the whole of it: clear of the road, and no wall, water or paving under either end
        const platy = R.platy(env), room = Math.hypot(long, deep), most = out.clear - R.SLAB_CLEAR_M - (platy ? R.PLATES.room : 0);
        if (most < 0.5) return;
        const room3 = (a, b, r) => { out.probe = true; const is = site(a, b, r); out.probe = false; return is; };
        const free = by => [-1, 0, 1].every(e => [0, 1].every(f => room3(x + (cx * long * e - ux * deep * f) * by, z + (cz * long * e - uz * deep * f) * by, 0.4)))
            && !R.overWay(env, x, z, cx * long * by, cz * long * by, ux * deep * by, uz * deep * by);
        // (as big as there is room for: where the great size does not fit, one that fills its own place in the lattice)
        const usual = B.big[job.chips ? 1 : 0], fits = [usual * size, usual, 1].map(by => Math.min(by, most / room, S.longM[job.chips ? 1 : 0] / long));
        let fit = fits.find((by, n) => (n === 0 || by < fits[n - 1]) && free(by));
        if (fit === undefined) return;
        long *= fit; deep *= fit;
        // (its height goes with its size, less than its length does)
        const tall = Math.sqrt(Math.max(0.6, Math.min(2, fit / usual)));
        fit = Math.min(1, fit) * tall;
        const back = between(B.out, h(15)),
            // (less toward the rim: an outcrop comes up out of its grass. As high there as in its middle it was a row of teeth)
            whole = Math.min(1, Math.max(0, (share - 0.3) / 0.6)), rise = between(B.rise, h(13)) * bed * (0.6 + 0.4 * fit) * (0.3 + 0.7 * whole), top = over(x, z) + rise;
        // (as high as it likes, but at least from its top to well under the land at its face: none hangs in the air)
        const high = Math.max(between(B.high, h(14)) * bed * (0.6 + 0.4 * fit), (rise + deep * (1 - back) * tan + 0.3 * bed) / 1.76);
        const m = R.matrix || (R.matrix = new THREE.Matrix4()), q = R.turn || (R.turn = new THREE.Quaternion()), p = R.place || (R.place = new THREE.Vector3()), k = R.size || (R.size = new THREE.Vector3());
        // The beds dip one way through the hill, each block a little off them
        q.setFromEuler((R.euler || (R.euler = new THREE.Euler())).set((h(8) - 0.5) * B.tilt, -turn, (h(9) - 0.5) * B.tilt, 'YXZ'));
        q.premultiply((R.lie || (R.lie = new THREE.Quaternion())).setFromAxisAngle(k.set(0.55, 0, 0.835), R.BED_DIP));
        // Its face stands out of the land, one more than the next, and its back is in it
        const into = deep * back, px = x + ux * into, pz = z + uz * into;
        p.set(px, top - dip * (0.55 * pz - 0.835 * px) - high * 0.88, pz);
        const size3 = k.set(long, high, deep);
        if (platy) {
            // A plate keeps to the room its block has. It leans along the bank and a little into it, so the edges of the
            // plates are what one sees: flat against the bank they were a smooth pavement
            const P = R.PLATES, way = Math.cos(P.to[0]) * uz + Math.sin(P.to[0]) * ux > 0 ? 1 : -1,
                to = Math.atan2(-(-ux * way + uz * P.into), uz * way + ux * P.into) + (h(8) - 0.5) * P.to[1], ax = Math.cos(to), az = -Math.sin(to);
            q.setFromEuler(R.euler.set(0, to, -(P.lean[0] + (h(9) - 0.5) * P.lean[1]), 'YXZ'));
            size3.set((Math.abs(ax * cx + az * cz) * long + Math.abs(ax * ux + az * uz) * deep) * 0.85, high * P.high, (Math.abs(ax * cz - az * cx) * long + Math.abs(ax * uz - az * ux) * deep) * 0.9);
            p.y = top - dip * (0.55 * pz - 0.835 * px) - size3.y * 0.75;
            // (down along itself until every corner of its foot is in the land)
            const axis = [ax * Math.sin(P.lean[0]), Math.cos(P.lean[0]), az * Math.sin(P.lean[0])], foot = [px - axis[0] * size3.y, p.y - axis[1] * size3.y, pz - axis[2] * size3.y];
            let gap = 0;
            for (const e of [-1, 1]) for (const f of [-1, 1]) {
                const flat = e * size3.x * axis[1], fx = foot[0] + ax * flat - az * f * size3.z, fz = foot[2] + az * flat + ax * f * size3.z;
                gap = Math.max(gap, foot[1] - e * size3.x * Math.sin(P.lean[0]) + 0.35 - at(fx, fz));
            }
            const deeper = Math.min(P.deepM, gap * 0.8);
            size3.y += deeper;
            p.x -= axis[0] * deeper; p.y -= axis[1] * deeper; p.z -= axis[2] * deeper;
        } else {
            // (and every corner of its foot in the land: turned off the bank's line and tilted, its lower end hung over it)
            const foot = R.foot || (R.foot = new THREE.Vector3());
            // (twice: a tilted block's corners move as it grows)
            for (let pass = 0; pass < 2; pass++) {
                let gap = 0;
                for (const corner of R.feet((job.shape + (h(11) < 0.5 ? 1 : 0)) % 4)) {
                    foot.copy(corner).multiply(size3).applyQuaternion(q).add(p);
                    gap = Math.max(gap, foot.y + 0.1 - at(foot.x, foot.z));
                }
                if (gap === 0) break;
                // (its top stays where it is)
                size3.y += gap / 1.76;
                p.y -= gap / 2;
            }
        }
        // (nor through the wall or the roof of a tunnel or a gallery: its foot clear of the box, a block above Handegg stood
        // 2 m inside the gallery)
        const wide = long + deep + R.TUBE_CLEAR_M, tubes = (env.tubesNear ? env.tubesNear(`${Math.floor(px / WorldData.TILE_M)},${Math.floor(pz / WorldData.TILE_M)}`) : [])
            .filter(({ box: b }) => px + wide > b[0] && px - wide < b[2] && pz + wide > b[1] && pz - wide < b[3]);
        if (tubes.length) for (const e of [-1, 0, 1]) for (const f of [-1, 0, 1]) for (let v = -0.88; v <= 1; v += 0.47) {
            if (TerrainMesh.inTube(tubes, px + cx * long * e + ux * deep * f, p.y + v * high, pz + cz * long * e + uz * deep * f, R.TUBE_CLEAR_M)) return;
        }
        m.compose(p, q, size3);
        const name = `${job.chips ? 'chip' : 'slab'}${(job.shape + (h(11) < 0.5 ? 1 : 0)) % 4 + (platy ? 4 : 0)}`, list = job.lists[name] || (job.lists[name] = R.list());
        for (let e = 0; e < 16; e++) list.matrices.push(m.elements[e]);
        list.colours.push(land[0], land[1], land[2]);
        // Grass at its foot, where soil gathers, so it stands in the land and not on it
        if (!job.chips || slope > R.PLANT_STEEP) return;
        const green = R.green(land), tint = [0, 0, 0];
        for (let e = 0; e < 3; e++) {
            if (h(20 + e) > 0.3 + 0.7 * green) continue;
            const t = (h(30 + e) * 2 - 1) * long, back = deep * 0.1 + 0.5 * h(40 + e), gX = x + cx * t - ux * back, gZ = z + cz * t - uz * back;
            if (!site(gX, gZ, 0.05)) continue;
            // (a stone keeps nearer to a tunnel's wall than grass may: the blades came through it into the gallery)
            if (tubes.length && TerrainMesh.inTube(tubes, gX, out.y, gZ, GroundCover.TUBE_CLEAR_M)) continue;
            R.grassColour(out.colour, gX, gZ, 0.75 + 0.4 * h(50 + e), tint);
            const name = `grass${job.shape % 3}`;
            R.plant(job.lists[name] || (job.lists[name] = R.list()), gX, out.y - 0.03, gZ, h(60 + e) * 6.283, 0.9 + 0.4 * h(70 + e), 0.7 + 0.7 * h(80 + e), gx, gz, tint);
        }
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
        kit.geometry.flower1 = R.tallGeometry(302, R.TALL.thistle);
        kit.geometry.flower2 = R.tallGeometry(303, R.TALL.hawkbit);
        kit.geometry.flower3 = R.tallGeometry(304, { ...R.TALL.seed, stems: Math.round(R.TALL.seed.stems * L.blades) });
        // Each stone at three splits, the finest close by; 4 to 6 are a patch's (HEAP), small and sharp, of few faces
        kit.rocks = [0, 1, 2, 3, 4, 5, 6].map(k => {
            const [a, b, c] = (k > 3 ? [1, 0, 0] : level === 'high' ? [8, 4, 1] : [5, 2, 1]).map(split => R.rockGeometry(401 + k, split, k > 3 ? { planes: 2 } : {}));
            return [R.toward(a, R.STONE_M[0], R.ontoBall(b)), R.toward(b, R.STONE_M[1], R.ontoBall(c)), R.toward(c)];
        });
        // (for a crag's great blocks, and for the smaller ones, which change nearer)
        // (0 to 3 are blocks, 4 to 7 the plates of PLATES)
        const blocks = [0, 1, 2, 3, 4, 5, 6, 7].map(k => [false, true].map(far => (k > 3 && !far ? R.platesGeometry(501 + k) : R.slabGeometry(501 + k, far))));
        [kit.slabs, kit.chips] = [R.BOX_M, R.CHIP_BOX_M].map(m => blocks.map(([block, box]) => [R.toward(block, m, R.ontoCorners(box)), R.toward(box)]));
        kit.material.wide = R.plantMaterial('roadside-grass', { reach: L.grass, from: L.grass * 0.6, most: 5 });
        kit.material.fine = R.plantMaterial('roadside-grass-fine', { reach: Math.max(L.fine, 1), from: L.fine * 0.55, most: 5 });
        kit.material.shrub = R.plantMaterial('roadside-shrub', { reach: L.shrub, from: L.shrub * 0.75, most: 4 });
        kit.material.flower = R.plantMaterial('roadside-flower', { reach: L.flower, from: L.flower * 0.6, most: 1.6 });
        const far = { seen: L.seen, whole: L.crag };
        kit.material.rock = R.rockMaterial({ reach: L.stone, ...far });
        kit.material.heap = R.rockMaterial({ reach: L.heap, ...far });
        kit.material.slab = R.rockMaterial({ reach: L.crag, ...far }, true);
        kit.material.chip = R.rockMaterial({ reach: L.chip, ...far }, true);
        return (kits[level] = kit);
    },

    // The geometry a kind is drawn with in a chunk whose nearest point is `d` metres off
    shapeOf(kit, name, d) {
        if (/^(slab|chip)/.test(name)) return kit[name[0] === 's' ? 'slabs' : 'chips'][Number(name.slice(4))][d < (name[0] === 's' ? Roadside.BOX_M : Roadside.CHIP_BOX_M) ? 0 : 1];
        if (name.startsWith('rock')) return kit.rocks[Number(name.slice(4))][d < Roadside.STONE_M[0] ? 0 : d < Roadside.STONE_M[1] ? 1 : 2];
        // (a little over the shader's share, so what the list leaves out has already gone)
        const share = Math.min(1, Roadside.keep(d) * 1.15 + 0.02);
        return Roadside.lod((d > Roadside.SIMPLE_M && kit.geometry[`${name}far`]) || kit.geometry[name], Math.ceil(share * 16) / 16);
    },

    open(env, renderer) {
        const group = new THREE.Group();
        // (the name the probes and the lakes' mirror leave out: an effect with its own measured cost, no load of the world's)
        group.name = 'ground-cover';
        env.group.add(group);
        const card = typeof GpuGrass !== 'undefined' && GpuGrass.on(renderer);
        const kit = Roadside.kit(Roadside.level);
        Roadside.uniforms.uRockTone.value.set(...(Roadside.platy(env) ? Roadside.PLATES.tone : [1, 1, 1]));
        if (card) { GpuGrass.state = GpuGrass.open(renderer, Roadside.level, group); GpuStock.state = GpuStock.open(renderer, kit, Roadside.level, group); }
        return { env, level: Roadside.level, group, kit, chunks: new Map(), job: null, card };
    },

    drop() {
        const s = Roadside.scatter;
        Roadside.scatter = null;
        if (!s) return;
        for (const chunk of s.chunks.values()) Roadside.free(chunk);
        if (s.card) { GpuGrass.drop(); GpuStock.drop(); }
        if (s.group.parent) s.group.parent.remove(s.group);
    },

    free(chunk) {
        for (const held of chunk.held || []) GpuStock.take(held);
        chunk.held = null;
        for (const o of chunk.drawn || []) {
            if (o.parent) o.parent.remove(o);
            o.dispose();
        }
        chunk.drawn = [];
    },

    // A late chunk on its way up
    rise(chunk, now) {
        const t = Math.min(1, Math.max(0, (now - chunk.from) / Roadside.RISE_MS)), left = (1 - t) * (1 - t);
        for (const mesh of chunk.drawn) {
            mesh.matrix.elements[13] = -left * (Roadside.RISE_M[mesh.userData.kind.slice(0, 4)] || (mesh.userData.kind.startsWith('shrub') ? Roadside.RISE_M.shrub : Roadside.RISE_M.plant));
            mesh.matrixWorldNeedsUpdate = true;
        }
        if (t === 1) delete chunk.from;
    },

    // The meshes of a chunk whose places are made
    dress(s, chunk, late) {
        const R = Roadside, size = R.sizeOf(chunk.kind);
        chunk.drawn = [];
        // (on WebGPU they join the lists the graphics card picks from)
        if (s.card) {
            chunk.held = Object.entries(chunk.lists).filter(([, list]) => list.colours.length).map(([name, list]) => GpuStock.put(name, list, late));
            chunk.lists = null;
            return;
        }
        for (const [name, list] of Object.entries(chunk.lists)) {
            const count = list.colours.length / 3;
            if (!count) continue;
            const mesh = new THREE.InstancedMesh(R.shapeOf(s.kit, name, chunk.d), R.materialOf(s.kit, name, chunk.kind), count);
            mesh.instanceMatrix = new THREE.InstancedBufferAttribute(list.matrices, 16);
            mesh.instanceColor = new THREE.InstancedBufferAttribute(list.colours, 3);
            mesh.name = `roadside-${name}`;
            mesh.receiveShadow = true;
            mesh.userData.kind = name;
            if (/^(rock|slab|chip)/.test(name)) mesh.customDepthMaterial = R.rockDepth();
            else if (name.startsWith('shrub')) mesh.customDepthMaterial = R.shrubDepth();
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

    // The chunks within the level's reach of the eye, first those furthest inside their own kind's reach: a crag 200 m off
    // is made before the last of the grass at 100. `far`: how far the grass goes on WebGPU (GpuGrass.reach), whose coarse
    // chunks come before the close looks at the same ground. `way`: the way the eye moves (a unit x and z), if it does: what
    // lies behind it waits
    wanted(L, eye, far = 0, way = null) {
        const out = [], wide = far ? Math.max(L.shrub, Math.min(L.grass, far)) : L.grass;
        for (const [kind, reach] of [['far', far && Math.max(far, wide)], ['wide', wide], ['fine', L.fine], ['rock', L.stone], ['chip', L.chip], ['crag', L.crag]]) {
            if (!reach) continue;
            const size = Roadside.sizeOf(kind);
            for (let cz = Math.floor((eye.z - reach) / size); cz <= Math.floor((eye.z + reach) / size); cz++) {
                for (let cx = Math.floor((eye.x - reach) / size); cx <= Math.floor((eye.x + reach) / size); cx++) {
                    const d = Math.hypot(Math.max(cx * size - eye.x, 0, eye.x - (cx + 1) * size), Math.max(cz * size - eye.z, 0, eye.z - (cz + 1) * size));
                    if (d > reach) continue;
                    const back = way && d > Roadside.BACK_M && ((cx + 0.5) * size - eye.x) * way.x + ((cz + 0.5) * size - eye.z) * way.z < 0;
                    out.push({ key: `${kind}:${cx},${cz}`, kind, cx, cz, d, share: d / reach, rank: (d / reach) * (Roadside.FIRST[kind] || 1) + (back ? 1 : 0) });
                }
            }
        }
        return out.sort((a, b) => a.rank - b.rank);
    },

    // The places the camera cuts to next, whose ground is made before it is there (StopFilm.looks), or null
    looks(game) {
        const film = game.stopScene && game.stopScene.film;
        return (film && film.looks) || null;
    },

    // Once a frame while the effect is on: the chunks round the camera made in the level's share of the frame, nearest
    // first (the first set at once), each drawn with the list its distance needs, those out of view not at all
    frame(game) {
        const R = Roadside, env = game.environment;
        if (!R.on || !env || !env.isWorld || !env.tileMeshes) return;
        // (nor in colours read from ground whose fields were not drawn yet, or are no longer)
        const fields = GroundTex.uniforms.uGround.value > 0;
        if (R.scatter && (R.scatter.env !== env || R.scatter.fields !== fields)) R.drop();
        if (!R.scatter) { R.scatter = R.open(env, game.renderer); R.scatter.fields = fields; }
        R.hideTufts(true);
        const s = R.scatter, L = R.LEVELS[s.level], eye = game.camera.position, size = R.CHUNK_M, u = R.uniforms;
        const now = performance.now(), v = game.vehicle;
        u.uRoadsideTime.value = (now / 1000) % 3600;
        u.uRoadsideEye.value.copy(eye);
        if (v && v.position) u.uRoadsideRider.value.set(v.position.x, v.position.y, v.position.z, Math.min(1, Math.abs(v.speed || 0) / 25));
        const mix = game.weatherSystem && game.weatherSystem.mix ? game.weatherSystem.mix : null;
        u.uRoadsideWind.value = 0.7 + 0.8 * Math.min(1, mix ? (mix.rain || 0) + (mix.snow || 0) : 0);

        // Wet stone is dark stone
        u.uRoadsideWet.value = typeof RoadSurface !== 'undefined' ? Math.min(1, RoadSurface.wetness || 0) : 0;

        // The list of chunks wanted is made again as the eye moves LIST_M
        let list = s.list;
        const moved = list ? Math.hypot(eye.x - list.x, eye.z - list.z) : Infinity;
        const looks = R.looks(game);
        // (a scene's cut is no jump: its frames go on, and what lies next to the lens is made first)
        const ready = !!game.stopScene || !!(list && list.looks);
        if (moved > R.LIST_M || list.old || list.looks !== looks) {
            list = s.list = { x: eye.x, z: eye.z, wanted: R.wanted(L, eye, s.card ? GpuGrass.reach(s.level, game.quality) : 0, moved > 0 && moved < R.JUMP_M ? { x: (eye.x - list.x) / moved, z: (eye.z - list.z) / moved } : null), keys: new Map() };
            for (const w of list.wanted) list.keys.set(w.key, w);
            // (out of sight until the camera is there: a cut to bare ground had its grass over the next two seconds, and
            // the first half second of it in one frame)
            list.looks = looks;
            for (const at of looks || []) for (const w of R.wanted(L, at, s.card ? GpuGrass.reach(s.level, game.quality) : 0)) {
                if (list.keys.has(w.key)) continue;
                const late = { ...w, d: 1e5, share: 1, rank: 3 + w.rank, parked: true };
                list.wanted.push(late);
                list.keys.set(w.key, late);
            }
            for (const [key, chunk] of s.chunks) if (!list.keys.has(key)) { if (chunk.cells && !chunk.parked) GpuGrass.lift(chunk, s.chunks); R.free(chunk); s.chunks.delete(key); }
            if (s.job && !list.keys.has(s.job.key)) s.job = null;
            else if (s.job) s.job.parked = !!list.keys.get(s.job.key).parked;
            if (s.card) GpuGrass.park(s.chunks, chunk => !!list.keys.get(chunk.key).parked);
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
            const first = !ready && (R.bare === env ? moved > R.JUMP_M && !!s.chunks.size : !s.chunks.size || moved > R.JUMP_M);
            let left = false, met = false;
            if (s.card) {
                const end = performance.now() + (first ? R.FIRST_MS : R.FAR_MS);
                for (const w of wanted) {
                    if (w.kind !== 'far') continue;
                    const held = s.chunks.get(w.key);
                    if (held && !held.stale) continue;
                    const job = { ...w };
                    left = true;
                    if (performance.now() > end) break;
                    if (!R.make(env, job, Infinity)) continue;
                    if (held) R.free(held);
                    R.dress(s, job, false);
                    s.chunks.set(w.key, job);
                    if (!job.parked) GpuGrass.lay(job, s.chunks);
                }
            }
            // (a frame whose world step ran over makes few: the two together were the longest frames of a ride)
            const over = !first && env.overran, pace = 1 + Math.min(R.PACE_MOST, Math.abs((v && v.speed) || 0) / R.PACE_MS);
            let until = performance.now() + (first ? R.FIRST_MS : L.budgetMs * pace * (over ? R.OVER_SHARE : 1));
            for (const w of wanted) {
                if (w.kind === 'far') continue;
                const held = s.chunks.get(w.key);
                if (held && !held.stale) continue;
                // The ground right by the camera may not wait
                if (!over && !held && (w.d < 24 || (w.share < 0.5 && w.rank < 1))) until = Math.max(until, now + R.NEAR_MS + (s.card ? R.FAR_MS : 0));
                left = true;
                if (!s.job) s.job = { ...w };
                if (s.job.key !== w.key) continue;
                met = true;
                if (!(w.kind === 'crag' || w.kind === 'chip' ? R.crag : R.make)(env, s.job, until)) break;
                if (held) R.free(held);
                const late = !first && !held && w.share < 0.9;
                R.dress(s, s.job, late);
                if (late && !s.card) s.job.from = now;
                s.chunks.set(w.key, s.job);
                if (s.job.cells && !s.job.parked) GpuGrass.lay(s.job, s.chunks);
                s.job = null;
                if (performance.now() > until) break;
            }
            // (the chunk in hand may be one that is no longer asked for: put it down, or the rest would wait on it for ever)
            if (s.job && !met) s.job = null;
            // Nothing left to make until the eye moves or a tile changes
            s.whole = !left;
        }
        game.camera.updateMatrixWorld();
        if (s.card) { GpuGrass.frame(game); GpuStock.frame(game); return; }
        const frustum = R.frustum || (R.frustum = new THREE.Frustum()), view = R.view || (R.view = new THREE.Matrix4());
        frustum.setFromProjectionMatrix(view.multiplyMatrices(game.camera.projectionMatrix, game.camera.matrixWorldInverse));
        // (the chunks that are made and hold something: most of what is wanted is bare road, meadow or air)
        for (const [key, chunk] of s.chunks) {
            if (!chunk.drawn.length) continue;
            const seen = frustum.intersectsSphere(chunk.sphere);
            if (chunk.from !== undefined) R.rise(chunk, now);
            // (how far off a chunk is changes with the list alone, and so does what is drawn of it)
            if (chunk.at !== list) {
                chunk.at = list;
                const w = list.keys.get(key);
                for (const mesh of chunk.drawn) {
                    const kind = mesh.userData.kind, solid = /^(rock|slab|chip|shrub)/.test(kind);
                    const reach = kind.startsWith('shrub') ? L.shrub : kind.startsWith('flower') ? L.flower : kind.startsWith('chip') ? L.chip : kind.startsWith('slab') ? L.crag : kind.startsWith('grass') ? L.grass : R.HEAP.names.test(kind) ? L.heap : Infinity;
                    mesh.userData.shown = w.d < reach ? (solid && w.d < R.BEHIND_M ? 2 : 1) : 0;
                    mesh.castShadow = solid && w.d < R.SHADOW_M * (kind.startsWith('slab') ? R.SHADOW_FAR : 1);
                    const shape = R.shapeOf(s.kit, kind, w.d);
                    if (mesh.geometry !== shape) mesh.geometry = shape;
                }
            }
            // (a caster just behind the camera still throws its shadow into view)
            for (const mesh of chunk.drawn) mesh.visible = mesh.userData.shown > (seen ? 0 : 1);
        }
    }
};

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { Roadside };
}
