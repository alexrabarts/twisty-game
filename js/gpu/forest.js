// GpuForest: a world's trees on WebGPU. On WebGL the window draws at most Scenery.TREE_CAP trees, ranked again on the CPU
// for every few metres. Here every tree of every tile lies in one list on the graphics card for each species, and a
// compute pass picks from it, each frame, the ones in view and the level of detail each is drawn at. So there is no cap
// to rank under, and a wood holds the trees a wood has: `grow` adds those the land cover's one tree to a cell leaves out.
//
// A tree changes its level over a band of distance, the two levels in complementary pixels (Scenery.injectFade), so
// none of them pops and nothing needs to remember a fade.
const GpuForest = {
    // The renderer whose card holds the trees (GpuRenderer.create), null on WebGL
    renderer: null,
    state: null,
    FLOATS: 20,
    ROOM: 4096,
    // The most trees of a species drawn at each level
    MOST: { near: 1024, mid: 6144, far: 32768, leaves: 256, leavesFar: 1024 },
    // How far the near and the mid level reach (m) at the full share, and the share of that a change of level takes
    NEAR_M: 95,
    MID_M: 330,
    BAND: 0.04,
    // How far behind the camera a near tree is still drawn, for its shadow (m)
    BEHIND_M: 45,
    FADE_MS: 600,
    // The places a cell of wood (16 m) is given trees at, each way, and the share of them that has one: a thicket's and a
    // glade's (they change over about GLADE_M), and an open wood's against a closed one's
    SPLIT: 3,
    FILL: [0.12, 0.8],
    GLADE_M: 55,
    OPEN: 0.22,

    on: () => !!GpuForest.renderer,

    // A smooth 0 to 1 over the land, about `m` metres across
    field(x, z, m, salt) {
        const u = x / m, v = z / m, i = Math.floor(u), j = Math.floor(v), s = t => t * t * (3 - 2 * t), a = s(u - i), b = s(v - j);
        const h = (p, q) => Scenery.hash(i + p, j + q, salt);
        return (h(0, 0) * (1 - a) + h(1, 0) * a) * (1 - b) + (h(0, 1) * (1 - a) + h(1, 1) * a) * b;
    },

    // The trees of a tile that its cover's one to a cell leaves out, a row of cells at a time: a species' name -> its rows
    *grow(scenery, tile, cover) {
        const G = GpuForest, H = Scenery.hash, out = new Map();
        if (!cover) return out;
        const n = WorldData.COVER_N, cell = WorldData.TILE_M / n, step = cell / G.SPLIT, { ground } = scenery;
        const kinds = { conifer: scenery.shapesOf('conifer'), broadleaf: scenery.shapesOf('broadleaf') };
        for (let cj = 0; cj < n; cj++) {
            yield;
            for (let ci = 0; ci < n; ci++) {
                const cls = cover[cj * n + ci];
                if (cls !== 1 && cls !== 2) continue;
                for (let k = 0; k < G.SPLIT * G.SPLIT; k++) {
                    const ix = (tile.tx * n + ci) * G.SPLIT + k % G.SPLIT, iz = (tile.tz * n + cj) * G.SPLIT + Math.floor(k / G.SPLIT);
                    const x = (ix + H(ix, iz, 72)) * step, z = (iz + H(ix, iz, 73)) * step;
                    const thick = G.field(x, z, G.GLADE_M, 70), fill = G.FILL[0] + (G.FILL[1] - G.FILL[0]) * thick;
                    if (H(ix, iz, 71) >= fill * (cls === 2 ? G.OPEN : 1)) continue;
                    if (ground.town && ground.town.pavedShare(x, z) > 0) continue;
                    const y = ground.tileHeight(x, z);
                    if (y === null || y > 2300) continue;
                    // (the kinds stand in groups: a stand of broadleaf in the spruce, not one tree in three)
                    const kind = y > 1750 || G.field(x, z, 90, 74) * 0.7 + H(ix, iz, 74) * 0.3 < 0.6 ? 'conifer' : 'broadleaf';
                    if (!kinds[kind].length) continue;
                    const shape = Scenery.pickShape(kinds[kind], H(ix, iz, 75), y);
                    // (young trees among the old, more of them where the wood is thin)
                    const scale = 0.45 + 0.85 * Math.pow(H(ix, iz, 76), 0.55 + 0.5 * (1 - thick)), width = 0.86 + 0.28 * H(ix, iz, 78);
                    if (!scenery.clear(x, z, Scenery.planRadius(shape) * scale * Math.max(1, width), Scenery.CLEAR_M.tree)) continue;
                    if (!out.has(shape.name)) out.set(shape.name, []);
                    G.row(out.get(shape.name), x, y - 0.2, z, H(ix, iz, 77) * Math.PI * 2, scale, width, Scenery.treeTint(H(ix, iz, 79), H(ix, iz, 80)), H(ix, iz, 81));
                }
            }
        }
        return out;
    },

    // A tree as the card reads it: its matrix with its rank (0 to 1, what a smaller share leaves out first) in the first
    // column's last place, then its tint
    row(list, x, y, z, turn, scale, width, tint, rank) {
        const c = Math.cos(turn), s = Math.sin(turn), w = scale * width;
        list.push(c * w, 0, -s * w, rank, 0, scale, 0, 0, s * w, 0, c * w, 0, x, y, z, 1, tint[0], tint[1], tint[2], 0);
    },

    // All the rows of a tile, by species
    rows(held) {
        const G = GpuForest, out = new Map();
        for (const [name, list] of held.wood || []) out.set(name, list.slice());
        for (const q of held.treeSites || []) {
            if (!out.has(q.shape.name)) out.set(q.shape.name, []);
            G.row(out.get(q.shape.name), q.x, q.y - 0.2, q.z, q.turn, q.scale, q.width, q.tint, 0);
        }
        return out;
    },

    open(scenery) {
        const T = THREE.TSL, u = value => T.uniform(value);
        const group = new THREE.Group();
        group.name = 'gpu-forest';
        scenery.forest.add(group);
        return { scenery, group, lists: new Map(), tiles: new Map(), shapes: new Map(), began: performance.now(), stale: true, view: u(new THREE.Matrix4()), eye: u(new THREE.Vector3()), now: u(0), near: u(1), mid: u(1), share: u(1), leaves: u(0), leavesFar: u(0) };
    },

    drop() {
        const s = GpuForest.state;
        GpuForest.state = null;
        if (!s) return;
        for (const list of s.lists.values()) GpuForest.undress(s, list);
        if (s.group.parent) s.group.parent.remove(s.group);
    },

    undress(s, list) {
        for (const mesh of list.meshes) { s.group.remove(mesh); mesh.geometry.dispose(); mesh.dispose(); }
        for (const pass of list.passes) pass.dispose();
    },

    // The list of a species with room for `room` trees, what it held before kept
    dress(s, shape, room, old) {
        const T = THREE.TSL, G = GpuForest, F = G.FLOATS / 4, array = new Float32Array(room * G.FLOATS);
        if (old) { array.set(old.array); G.undress(s, old); }
        const places = new THREE.StorageBufferAttribute(array, 4), from = T.storage(places, 'vec4', room * F).toReadOnly();
        const list = { shape, room, array, places, held: old ? old.held : [], high: old ? old.high : 0, meshes: [], passes: [], picks: [] };
        const lods = Scenery.levelsOf(shape), box = Scenery.boxOf(shape), tall = box.max.y - box.min.y, wide = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
        // (a species made at one level is drawn at that one, at every distance)
        const levels = lods.near === lods.far ? [{ name: 'far', first: true, last: true }] : [{ name: 'near', first: true }, { name: 'mid' }, { name: 'far', last: true }];
        // Leaves over the near level (js/gpu/leaves.js), which stays: all of them close by, the first of them further off
        const leafy = levels.length > 1 && GpuLeaves.geometry(shape);
        if (leafy && leafy.index.count) {
            lods.near = lods.near.map(part => GpuLeaves.inner(part, shape.kind));
            for (const name of ['leaves', 'leavesFar']) {
                lods[name] = [{ geometry: leafy, material: GpuLeaves.material(shape.kind), count: GpuLeaves.count(leafy, name === 'leavesFar') }];
                levels.push({ name, leaf: true });
            }
        }
        const parts = levels.flatMap((l, k) => lods[l.name].map(part => ({ part, level: k })));
        const call = new THREE.IndirectStorageBufferAttribute(new Uint32Array(parts.length * 5), 1), calls = T.storage(call, 'uint', parts.length * 5);
        const seen = T.instancedArray(levels.length, 'uint').toAtomic();
        list.passes.push(T.Fn(() => { T.atomicStore(seen.element(T.instanceIndex), T.uint(0)); })().compute(levels.length));
        levels.forEach((l, k) => {
            const top = Math.min(G.MOST[l.name], room), mats = new THREE.StorageInstancedBufferAttribute(top, 16), hues = new THREE.StorageInstancedBufferAttribute(top, 4);
            const matsOut = T.storage(mats, 'mat4', top), huesOut = T.storage(hues, 'vec4', top), cast = l.name === 'near';
            const from0 = l.first || l.name === 'leaves' ? T.float(0) : l.leaf ? s.leaves : l.name === 'mid' ? s.near : s.mid;
            const to = l.last ? T.float(1e6) : l.leaf ? (l.name === 'leaves' ? s.leaves : s.leavesFar) : l.name === 'near' ? s.near : s.mid;
            const pick = T.Fn(() => {
                const at = T.instanceIndex.mul(T.uint(F)).toVar(), foot = from.element(at.add(T.uint(3))).toVar(), a = from.element(at).toVar();
                const d = foot.xyz.distance(s.eye).toVar();
                // (each level is drawn from the start of the band at its near end to the end of the band at its far one)
                T.If(foot.w.greaterThan(0.5).and(a.w.lessThanEqual(s.share)).and(d.greaterThanEqual(from0.mul(l.leaf ? 1 : 1 - G.BAND))).and(d.lessThan(to)), () => {
                    const b = from.element(at.add(T.uint(1))).toVar(), c = from.element(at.add(T.uint(2))).toVar();
                    const size = T.max(a.xyz.length().mul(wide * 0.6), b.y.mul(tall * 0.6)).add(0.5).toVar();
                    const shown = s.view.mul(T.vec4(foot.x, foot.y.add(b.y.mul(tall * 0.5)), foot.z, 1)).toVar(), edge = shown.w.add(size.mul(1.7));
                    const inView = T.abs(shown.x).lessThan(edge).and(T.abs(shown.y).lessThan(edge)).and(shown.w.greaterThan(size.negate()));
                    T.If(cast ? inView.or(d.lessThan(G.BEHIND_M)) : inView, () => {
                        const place = T.atomicAdd(seen.element(T.uint(k)), T.uint(1)).toVar();
                        T.If(place.lessThan(T.uint(top)), () => {
                            const hue = from.element(at.add(T.uint(4))).toVar();
                            // The cut of Scenery.injectFade: under 0 as it leaves for the next level, over 0 as it comes
                            const cut = T.float(0).toVar();
                            if (!l.last && !l.leaf) cut.assign(T.clamp(d.div(to).sub(1 - G.BAND).div(G.BAND), 0, 1).negate());
                            if (!l.first && !l.leaf) T.If(d.lessThan(from0), () => { cut.assign(T.max(T.float(1).sub(d.div(from0).sub(1 - G.BAND).div(G.BAND)), 1e-4)); });
                            T.If(cut.equal(0), () => { cut.assign(T.clamp(T.float(1).sub(s.now.sub(hue.w).div(G.FADE_MS)), 0, 1)); });
                            matsOut.element(place).assign(T.mat4(T.vec4(a.xyz, cut), T.vec4(b.xyz, 0), T.vec4(c.xyz, 0), T.vec4(foot.xyz, 1)));
                            huesOut.element(place).assign(T.vec4(hue.xyz, 1));
                        });
                    });
                });
            })().compute(room);
            list.picks.push(pick);
            list.passes.push(pick);
            parts.forEach(({ part, level }, n) => {
                if (level !== k) return;
                const geometry = new THREE.BufferGeometry();
                for (const key of Object.keys(part.geometry.attributes)) geometry.setAttribute(key, part.geometry.attributes[key]);
                geometry.setIndex(part.geometry.index);
                geometry.userData = part.geometry.userData;
                call.array[n * 5] = part.count || (part.geometry.index ? part.geometry.index.count : part.geometry.attributes.position.count);
                geometry.setIndirect(call, n * 20);
                const mesh = Scenery.fading(new THREE.InstancedMesh(geometry, part.material, 1));
                mesh.count = top;
                mesh.instanceMatrix = mats;
                mesh.instanceColor = hues;
                mesh.name = `${l.leaf ? 'leaves' : 'trees'}:${shape.name}:${l.name}`;
                mesh.castShadow = cast;
                mesh.receiveShadow = cast || !!l.leaf;
                mesh.frustumCulled = false;
                mesh.userData.world = 'scenery';
                mesh.userData.skipCulling = true;
                mesh.matrixAutoUpdate = false;
                s.group.add(mesh);
                list.meshes.push(mesh);
            });
            const ours = parts.map((p, n) => (p.level === k ? n : -1)).filter(n => n >= 0);
            list.passes.push(T.Fn(() => { for (const n of ours) calls.element(T.uint(n * 5 + 1)).assign(T.min(T.atomicLoad(seen.element(T.uint(k))), T.uint(top))); })().compute(1));
        });
        s.lists.set(shape.name, list);
        return list;
    },

    put(s, shape, rows, born) {
        const G = GpuForest, count = rows.length / G.FLOATS;
        let list = s.lists.get(shape.name), start = list ? GpuStock.room(list, count) : 0;
        while (!list || start + count > list.room) { list = G.dress(s, shape, list ? list.room * 2 : G.ROOM, list); start = GpuStock.room(list, count); }
        list.array.set(rows, start * G.FLOATS);
        for (let i = 0; i < count; i++) list.array[(start + i) * G.FLOATS + 19] = born;
        const held = { name: shape.name, start, count };
        list.held.push(held);
        list.held.sort((a, b) => a.start - b.start);
        list.high = Math.max(list.high, start + count);
        GpuStock.touch(list, start, count);
        return held;
    },

    take(s, held) {
        const list = s.lists.get(held.name);
        list.held.splice(list.held.indexOf(held), 1);
        for (let i = 0; i < held.count; i++) list.array[(held.start + i) * GpuForest.FLOATS + 15] = 0;
        const last = list.held[list.held.length - 1];
        list.high = last ? last.start + last.count : 0;
        GpuStock.touch(list, held.start, held.count);
    },

    // The tiles that came, went or were built again since the last look (Scenery.rankTrees says when)
    sync(s, first) {
        const G = GpuForest, { scenery } = s;
        if (!s.shapes.size) for (const shape of scenery.set().trees) s.shapes.set(shape.name, shape);
        for (const [key, tile] of s.tiles) {
            const now = scenery.perTile.get(key);
            if (now && now.treeSites === tile.sites) continue;
            for (const held of tile.held) G.take(s, held);
            tile.gone = true;
        }
        for (const [key, held] of scenery.perTile) {
            const old = s.tiles.get(key);
            if (old && !old.gone) continue;
            // (a tile built again stood here already: its trees do not come in anew)
            const born = first || old ? -1e6 : performance.now() - s.began;
            s.tiles.set(key, { sites: held.treeSites, held: [...G.rows(held)].map(([name, rows]) => G.put(s, s.shapes.get(name), rows, born)) });
        }
        for (const [key, tile] of s.tiles) if (tile.gone) s.tiles.delete(key);
    },

    // Once a frame, before the draw (Effects.frame)
    frame(game) {
        const G = GpuForest, env = game.environment, scenery = env && env.isWorld ? env.scenery : null;
        if (G.state && G.state.scenery !== scenery) G.drop();
        if (!G.on() || !scenery || !scenery.forest) return;
        const first = !G.state;
        if (first) G.state = G.open(scenery);
        const s = G.state, { camera } = game;
        if (s.stale) { s.stale = false; G.sync(s, first); }
        const near = Math.min(1, scenery.treeNear / Scenery.TREE_NEAR_CAP), share = scenery.treeShare;
        s.near.value = G.NEAR_M * (0.3 + 0.7 * near);
        s.mid.value = G.MID_M * (0.35 + 0.65 * share);
        s.share.value = share;
        s.leaves.value = GpuLeaves.reach.value.x = GpuLeaves.NEAR_M * near;
        s.leavesFar.value = GpuLeaves.reach.value.y = GpuLeaves.FAR_M * near;
        s.eye.value.copy(camera.position);
        s.now.value = performance.now() - s.began;
        s.view.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        const passes = [];
        for (const list of s.lists.values()) {
            for (const pick of list.picks) pick.count = Math.max(1, list.high);
            passes.push(...list.passes);
        }
        if (passes.length) G.renderer.compute(passes);
    }
};

if (typeof module !== 'undefined' && module.exports) module.exports = { GpuForest };
