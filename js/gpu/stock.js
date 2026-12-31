// GpuStock: the roadside's stones, crags, shrubs and flowers on WebGPU. Roadside places them chunk by chunk as it always
// has; here they lie in one list on the graphics card for each shape, and a compute pass picks from it, each frame and
// for each level of detail, the ones in view at that distance. So a shape is one draw however many chunks it stands in,
// the level is chosen stone by stone, and only the few close by are drawn as rock with its breaks and layers.
const GpuStock = {
    // Each place: its matrix, its colour, and when it was laid (a late one rises out of the ground: Roadside.RISE_MS)
    FLOATS: 20,
    // Places a list has room for at first (it doubles when a hill needs more)
    ROOM: 2048,
    // How far behind the camera a thing that throws a shadow is still drawn (m)
    BEHIND_M: 30,
    // Frames a new list draws all its levels, wanted or not, so that each has its pipeline before the first stone comes near
    FRESH: 8,

    // The levels of detail of a shape: the geometry, from and to (m), the most drawn at once, whether it throws a shadow
    levels(name, kit, level) {
        const R = Roadside, L = R.LEVELS[level], fine = level === 'high', shape = Number(name.replace(/\D/g, '')) || 0;
        if (/^(slab|chip)/.test(name)) {
            const slab = name[0] === 's', box = slab ? R.BOX_M : R.CHIP_BOX_M, near = (slab ? 34 : 20) * (fine ? 1 : 0.5), blocks = slab ? kit.slabs : kit.chips;
            // (plates are thin enough to need no worn edge)
            if (shape > 3) return [{ geometry: blocks[shape][0], near: 0, far: box, most: 4096, cast: true }, { geometry: blocks[shape][1], near: box, far: slab ? L.crag : L.chip, most: 8192, cast: slab || box < R.SHADOW_M }];
            return [
                { geometry: GpuStock.to(`block${shape}:${near}:${fine}`, () => R.toward(GpuStock.block(501 + shape, fine ? 15 : 8), near, R.ontoPlanes(R.slabPlanes(501 + shape)))), near: 0, far: near, most: 512, cast: true },
                { geometry: blocks[shape][0], near, far: box, most: 4096, cast: true },
                { geometry: blocks[shape][1], near: box, far: slab ? L.crag : L.chip, most: 8192, cast: slab || box < R.SHADOW_M }
            ];
        }
        if (name.startsWith('rock')) {
            const [a, b, c] = kit.rocks[shape];
            // (a patch's small stones have no closer shape)
            if (shape > 3) return [[a, 0, R.STONE_M[0], 2048], [b, R.STONE_M[0], R.STONE_M[1], 4096], [c, R.STONE_M[1], L.heap, 8192]].filter(([, near, far]) => far > near).map(([geometry, near, far, most]) => ({ geometry, near, far, most, cast: near < R.SHADOW_M }));
            return [
                { geometry: GpuStock.to(`stone${shape}:${fine}`, () => R.toward(GpuStock.stone(401 + shape, fine ? 18 : 10), 9, R.ontoBall(a))), near: 0, far: 9, most: 256, cast: true },
                { geometry: a, near: 9, far: R.STONE_M[0], most: 512, cast: true },
                { geometry: b, near: R.STONE_M[0], far: R.STONE_M[1], most: 1024, cast: true },
                { geometry: c, near: R.STONE_M[1], far: L.stone, most: 4096, cast: R.STONE_M[1] < R.SHADOW_M }
            ];
        }
        const shrub = name.startsWith('shrub'), reach = shrub ? L.shrub : name.startsWith('flower') ? L.flower : L.grass, edges = [0, 14, R.SIMPLE_M, 38, 65].filter(d => d < reach);
        return edges.map((near, k) => ({
            geometry: R.lod((near >= R.SIMPLE_M && kit.geometry[`${name}far`]) || kit.geometry[name], Math.min(1, R.keep(near) * 1.15 + 0.02)),
            near, far: edges[k + 1] || reach, most: 4096, cast: shrub && near < R.SHADOW_M
        }));
    },

    // A block of a crag as Roadside.slabGeometry cuts it, from the same planes, so the two change over unseen: its edges
    // chipped and worn, its faces broken along the beds
    blocks: new Map(),
    block(seed, split) {
        const key = `${seed}:${split}`, held = GpuStock.blocks;
        if (!held.has(key)) {
            const planes = Roadside.slabPlanes(seed), noise = GpuStock.noise;
            held.set(key, GpuStock.ball(split, (x, y, z) => {
                let r = 3, next = 3;
                for (const { n, d } of planes) {
                    const along = n.x * x + n.y * y + n.z * z;
                    if (along < 0.05) continue;
                    const at = d / along;
                    if (at < r) { next = r; r = at; } else if (at < next) next = at;
                }
                // (worn where two faces meet, here more and there less)
                const wear = Math.max(0, 1 - (next - r) / 0.16), px = x * r, py = y * r, pz = z * r;
                const bed = py * 2.7 + noise(px, 0, pz) * 1.1, layer = Math.abs(bed - Math.floor(bed) - 0.5) * 2;
                return r - wear * wear * (0.03 + 0.12 * noise(px * 2.1 + 9, py * 2.1, pz * 2.1)) - (layer < 0.2 ? 0.045 * (1 - layer / 0.2) * noise(px * 1.7, py * 5, pz * 1.7 + 5) * 2 : 0)
                    + (noise(px * 3.1, py * 3.1, pz * 3.1) - 0.5) * 0.09 + (noise(px * 8.3, py * 8.3, pz * 8.3) - 0.5) * 0.05;
            }));
        }
        return held.get(key);
    },

    stone(seed, split) {
        const key = `${seed}:${split}`, held = GpuStock.blocks;
        if (!held.has(key)) held.set(key, Roadside.rockGeometry(seed, split));
        return held.get(key);
    },

    // A close shape with the way to the next (Roadside.toward), made once
    to(key, make) {
        const held = GpuStock.blocks;
        if (!held.has(key)) held.set(key, make());
        return held.get(key);
    },

    noise: (x, y, z) => LandShade.glslNoise(x + y * 0.7 + 31, z - y * 0.7 + 17),

    // A ball of 20 (split + 1)^2 triangles pushed out to `radius` in each direction
    ball(split, radius) {
        const solid = new THREE.IcosahedronGeometry(1, split), from = solid.attributes.position, seen = new Map(), points = [], index = [];
        for (let i = 0; i < from.count; i++) {
            const x = from.getX(i), y = from.getY(i), z = from.getZ(i), key = `${Math.round(x * 5000)},${Math.round(y * 5000)},${Math.round(z * 5000)}`;
            if (!seen.has(key)) { const r = radius(x, y, z); seen.set(key, points.length / 3); points.push(x * r, y * r, z * r); }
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

    open(renderer, kit, level, group) {
        const T = THREE.TSL;
        return { renderer, kit, level, group, lists: new Map(), view: T.uniform(new THREE.Matrix4()), eye: T.uniform(new THREE.Vector3()), now: T.uniform(0), began: performance.now() };
    },

    drop() {
        const s = GpuStock.state;
        GpuStock.state = null;
        if (s) for (const list of s.lists.values()) GpuStock.undress(s, list);
    },

    undress(s, list) {
        for (const mesh of list.meshes) { s.group.remove(mesh); mesh.geometry.dispose(); mesh.dispose(); }
        for (const pass of list.passes) pass.dispose();
    },

    // The list of a shape with room for `room` places, what it held before kept
    dress(s, name, room, old) {
        const T = THREE.TSL, G = GpuStock, R = Roadside, F = G.FLOATS / 4, L = R.LEVELS[s.level], solid = /^(rock|slab|chip)/.test(name);
        const array = new Float32Array(room * G.FLOATS);
        if (old) { array.set(old.array); G.undress(s, old); }
        const places = new THREE.StorageBufferAttribute(array, 4), from = T.storage(places, 'vec4', room * F).toReadOnly();
        const list = { name, room, array, places, held: old ? old.held : [], high: old ? old.high : 0, meshes: [], passes: [], picks: [], levels: [], fresh: G.FRESH };
        const levels = G.levels(name, s.kit, s.level), deep = R.RISE_M[name.slice(0, 4)] || (name.startsWith('shrub') ? R.RISE_M.shrub : R.RISE_M.plant);
        const call = new THREE.IndirectStorageBufferAttribute(new Uint32Array(levels.length * 5), 1), most = new THREE.StorageBufferAttribute(new Uint32Array(levels.map(l => Math.min(l.most, room))), 1);
        const calls = T.storage(call, 'uint', levels.length * 5), seen = T.instancedArray(levels.length, 'uint').toAtomic(), mosts = T.storage(most, 'uint', levels.length).toReadOnly();
        list.passes.push(T.Fn(() => { T.atomicStore(seen.element(T.instanceIndex), T.uint(0)); })().compute(levels.length));
        const material = s.kit.material[Roadside.HEAP.names.test(name) ? 'heap' : solid ? name.slice(0, 4) : name.startsWith('shrub') ? 'shrub' : name.startsWith('flower') ? 'flower' : 'wide'];
        levels.forEach((l, k) => {
            const top = Math.min(l.most, room), mats = new THREE.StorageInstancedBufferAttribute(top, 16), hues = new THREE.StorageInstancedBufferAttribute(top, 4);
            const matsOut = T.storage(mats, 'mat4', top), huesOut = T.storage(hues, 'vec4', top);
            const pick = T.Fn(() => {
                const at = T.instanceIndex.mul(T.uint(F)).toVar(), foot = from.element(at.add(T.uint(3))).toVar();
                const d = foot.xyz.distance(s.eye).toVar();
                T.If(foot.w.greaterThan(0.5).and(d.greaterThanEqual(l.near)).and(d.lessThan(l.far)), () => {
                    const a = from.element(at).toVar(), b = from.element(at.add(T.uint(1))).toVar(), c = from.element(at.add(T.uint(2))).toVar();
                    const wide = T.sqrt(T.max(a.dot(a), c.dot(c))).toVar(), size = T.max(wide, b.length()).mul(1.8).add(0.3).toVar();
                    // (as the rock's shader has it: a stone has sunk into the ground by here)
                    const ends = solid ? T.sqrt(wide).mul(L.seen) : T.float(1e6);
                    const shown = s.view.mul(T.vec4(foot.xyz, 1)).toVar(), edge = shown.w.add(size.mul(1.6));
                    const inView = T.abs(shown.x).lessThan(edge).and(T.abs(shown.y).lessThan(edge)).and(shown.w.greaterThan(size.negate()));
                    T.If(d.lessThan(ends).and(l.cast ? inView.or(d.lessThan(G.BEHIND_M)) : inView), () => {
                        const place = T.atomicAdd(seen.element(T.uint(k)), T.uint(1)).toVar();
                        T.If(place.lessThan(T.uint(top)), () => {
                            const hue = from.element(at.add(T.uint(4))).toVar(), left = T.float(1).sub(T.clamp(s.now.sub(hue.w).div(R.RISE_MS), 0, 1)).toVar();
                            matsOut.element(place).assign(T.mat4(a, b, c, T.vec4(foot.x, foot.y.sub(left.mul(left).mul(deep)), foot.z, 1)));
                            huesOut.element(place).assign(hue);
                        });
                    });
                });
            })().compute(room);
            list.picks.push(pick);
            list.passes.push(pick);
            // (the shape's own arrays, with a count of its own)
            const geometry = new THREE.BufferGeometry();
            for (const key of Object.keys(l.geometry.attributes)) geometry.setAttribute(key, l.geometry.attributes[key]);
            geometry.setIndex(l.geometry.index);
            geometry.userData = l.geometry.userData;
            const whole = l.geometry.index ? l.geometry.index.count : l.geometry.attributes.position.count;
            call.array[k * 5] = Math.min(whole, l.geometry.drawRange.count);
            geometry.setIndirect(call, k * 20);
            const mesh = new THREE.InstancedMesh(geometry, material, 1);
            mesh.count = top;
            mesh.instanceMatrix = mats;
            mesh.instanceColor = hues;
            mesh.name = `roadside-${name}`;
            mesh.receiveShadow = true;
            mesh.castShadow = !!l.cast;
            if (solid) mesh.customDepthMaterial = R.rockDepth();
            else if (l.cast) mesh.customDepthMaterial = R.shrubDepth();
            mesh.frustumCulled = false;
            mesh.userData.skipCulling = true;
            mesh.matrixAutoUpdate = false;
            s.group.add(mesh);
            list.meshes.push(mesh);
            // (how far off the largest of `wide` is still drawn: the pick's own rule)
            list.levels.push({ near: l.near, far: l.far, cast: !!l.cast, ends: wide => (solid ? Math.sqrt(wide) * L.seen : Infinity) });
        });
        list.passes.push(T.Fn(() => { calls.element(T.instanceIndex.mul(T.uint(5)).add(T.uint(1))).assign(T.min(T.atomicLoad(seen.element(T.instanceIndex)), mosts.element(T.instanceIndex))); })().compute(levels.length));
        s.lists.set(name, list);
        return list;
    },

    // Lays a chunk's places in the list of their shape and says where; `late`: they rise out of the ground
    put(name, { matrices, colours }, late) {
        const s = GpuStock.state, G = GpuStock, count = colours.length / 3;
        let list = s.lists.get(name), start = list ? G.room(list, count) : 0;
        while (!list || start + count > list.room) { list = G.dress(s, name, list ? list.room * 2 : G.ROOM, list); start = G.room(list, count); }
        const { array } = list, born = late ? performance.now() - s.began : -1e6;
        for (let i = 0; i < count; i++) {
            const at = (start + i) * G.FLOATS;
            array.set(matrices.subarray(i * 16, i * 16 + 16), at);
            array.set([colours[i * 3], colours[i * 3 + 1], colours[i * 3 + 2], born], at + 16);
        }
        const held = { name, start, count, ...G.bounds(matrices, count) };
        list.held.push(held);
        list.held.sort((a, b) => a.start - b.start);
        list.high = Math.max(list.high, start + count);
        G.touch(list, start, count);
        return held;
    },

    // The ball round a chunk's places, and the most of `wide` and `size` among them (as the pick has them)
    bounds(m, count) {
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        let wide = 0, size = 0;
        for (let i = 0; i < count * 16; i += 16) {
            for (let k = 0; k < 3; k++) { const v = m[i + 12 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
            const w = Math.max(Math.hypot(m[i], m[i + 1], m[i + 2]), Math.hypot(m[i + 8], m[i + 9], m[i + 10]));
            wide = Math.max(wide, w);
            size = Math.max(size, Math.max(w, Math.hypot(m[i + 4], m[i + 5], m[i + 6])) * 1.8 + 0.3);
        }
        return { ball: new THREE.Sphere(new THREE.Vector3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2), Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2), wide, size };
    },

    // Shows the levels of a list that some place may be drawn at, and says whether there is one. A draw with nothing in it
    // is not free on WebGPU: some 60 of them took 1.2 to 1.7 ms of a frame's 7
    show(list, eye, frustum) {
        const G = GpuStock, wanted = list.levels.map(() => false), seen = G.seen || (G.seen = new THREE.Sphere());
        for (const h of list.held) {
            const d = h.ball.center.distanceTo(eye), from = d - h.ball.radius, to = d + h.ball.radius;
            // (the pick lets a place in from 1.6 of its size outside the picture)
            seen.center.copy(h.ball.center);
            seen.radius = h.ball.radius + h.size * 1.6 + 1;
            const inView = frustum.intersectsSphere(seen);
            list.levels.forEach((l, k) => { if (to >= l.near && from < Math.min(l.far, l.ends(h.wide)) && (inView || (l.cast && from < G.BEHIND_M))) wanted[k] = true; });
        }
        const fresh = list.fresh > 0;
        if (fresh) list.fresh--;
        list.meshes.forEach((mesh, k) => { mesh.visible = fresh || wanted[k]; });
        return fresh || wanted.includes(true);
    },

    // The first gap that holds `count` places
    room(list, count) {
        let at = 0;
        for (const h of list.held) { if (h.start - at >= count) return at; at = h.start + h.count; }
        return at;
    },

    take(held) {
        const s = GpuStock.state, list = s && s.lists.get(held.name);
        if (!list) return;
        list.held.splice(list.held.indexOf(held), 1);
        for (let i = 0; i < held.count; i++) list.array[(held.start + i) * GpuStock.FLOATS + 15] = 0;
        const last = list.held[list.held.length - 1];
        list.high = last ? last.start + last.count : 0;
        GpuStock.touch(list, held.start, held.count);
    },

    touch(list, start, count) {
        list.places.addUpdateRange(start * GpuStock.FLOATS, count * GpuStock.FLOATS);
        list.places.needsUpdate = true;
    },

    frame(game) {
        const s = GpuStock.state, { camera } = game;
        s.eye.value.copy(camera.position);
        s.now.value = performance.now() - s.began;
        s.view.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        const passes = [], frustum = GpuStock.frustum || (GpuStock.frustum = new THREE.Frustum());
        frustum.setFromProjectionMatrix(s.view.value, camera.coordinateSystem);
        for (const list of s.lists.values()) {
            if (!GpuStock.show(list, camera.position, frustum)) continue;
            for (const pick of list.picks) pick.count = Math.max(1, list.high);
            passes.push(...list.passes);
        }
        if (passes.length) s.renderer.compute(passes);
    }
};

if (typeof module !== 'undefined' && module.exports) module.exports = { GpuStock };
