// TreeLeaves: leaves and needles on the trees near the camera. A tree's near shape (assets/trees) is a few
// hundred flat faces. It stays as the inside of the crown, and here its foliage faces are strewn with leaves, each a
// small folded shape with its own turn and tone: a broadleaf's leaves, a conifer's needles in short tufts.
//
// One geometry holds a species' leaves in a shuffled order. So a tree further off draws the first few of the same leaves,
// each wider, and no leaf jumps as a tree comes near (the vertex shader takes the rest in one by one).
//
// On WebGPU the graphics card chooses the trees (js/gpu/forest.js). On WebGL TreeLeaves.frame does, out of the trees the
// scenery draws at its near level: the WEBGL.most nearest of them, so a thick wood costs no more than a thin one.
//
// Past the leaves every tree has sprays: some hundred larger tufts on the outline of its middle shape, which grow in
// as the leaves go. They thin out and widen with distance in the same way, by a rule that knows nothing of the level the
// tree itself is drawn at. So a tree that changes its level does it under sprays that stay as they are.
const TreeLeaves = {
    // How far (m) all the leaves are drawn, and how far any are, at the full tree detail (GpuForest.frame scales both)
    NEAR_M: 30,
    FAR_M: 95,
    // The share of a tree's leaves left at NEAR_M and at FAR_M
    LEFT: [0.36, 0.16],
    // By kind: how many leaves a tree has, a leaf's length and half its width (m), how far they stand off the crown's
    // face (m), and how much each turns its own way. `draw` and `dark`: how far the crown's own faces are drawn in toward
    // the trunk under the leaves, and what is left of their light
    KINDS: {
        conifer: { count: 15000, long: 0.3, half: 0.013, off: 0.05, wild: 0.55, fold: 0.1, draw: 0.62, dark: 0.5 },
        broadleaf: { count: 11000, long: 0.17, half: 0.055, off: 0.18, wild: 0.9, fold: 0.35, draw: 0.95, dark: 0.55 },
        bush: { count: 2600, long: 0.075, half: 0.02, off: 0.04, wild: 0.9, fold: 0.3, draw: 0.92, dark: 0.6 }
    },
    // The sprays: how many a tree has of them, their length and half width (m), and the rest as KINDS
    SPRAYS: {
        conifer: { count: 1500, long: 0.62, half: 0.075, off: 0.06, wild: 0.5, fold: 0.3 },
        broadleaf: { count: 1800, long: 0.42, half: 0.13, off: 0.2, wild: 0.9, fold: 0.4 },
        bush: { count: 160, long: 0.2, half: 0.06, off: 0.04, wild: 0.9, fold: 0.3 }
    },
    // How far (m) a tree has all its sprays and how far it has any, at the full tree detail; the power they thin out by
    // between; and the shares drawn as one mesh each, with the most trees of a species in it
    SPRAY: { allM: 60, farM: 480, power: 1.7, shares: [1, 0.6, 0.34, 0.18, 0.09], room: [320, 480, 800, 1350, 1350], least: 16 },
    // A leaf's corners: along it (0 to 1), aside (in half widths and in lengths) and lifted (half widths), and its faces.
    // A broadleaf's is folded at the middle; a conifer's is two needles from one foot
    SHAPES: {
        needles: { corners: [[0, -1, 0, 0], [0, 1, 0, 0], [0.95, 0, -0.3, 0], [0, -1, 0, 0], [0, 1, 0, 0], [1, 0, 0.22, 0.5]], faces: [0, 1, 2, 3, 4, 5] },
        leaf: { corners: [[0, 0, 0, 0], [0.42, -1, 0, 1], [0.42, 1, 0, 1], [1, 0, 0, -1]], faces: [0, 1, 3, 0, 3, 2] },
        // (a spray: three points from one foot, the middle one the longest)
        spray: { corners: [[0, -1, 0, 0], [0, 1, 0, 0], [1, 0, 0, -0.5], [0.35, 0, 0, 1], [0.74, 0, -0.42, 0], [0.7, 0, 0.45, 0]], faces: [0, 1, 2, 0, 3, 4, 3, 1, 5] }
    },
    // (x: all of the sprays, y: any)
    spread: { value: new THREE.Vector2(60, 480) },
    reach: { value: new THREE.Vector2(1, 2) },
    made: new Map(),

    // Every leaf of a species, from the foliage faces of its near shape: a leaf's foot (position), its light's direction
    // (normal: the crown's more than its own, so a crown is lit as one), its colour, and `leaf`: from the foot to the
    // point, and the leaf's place in the order
    geometry(shape, spray = false) {
        const held = TreeLeaves.made.get(TreeLeaves.nameOf(shape, spray));
        return held || Scenery.drain(TreeLeaves.geometrySteps(shape, spray));
    },
    nameOf: (shape, spray) => (spray ? `${shape.name}:spray` : shape.name),

    // The same in steps: a whole species at once is a long frame in the middle of a ride
    *geometrySteps(shape, spray = false) {
        const L = TreeLeaves, k = (spray ? L.SPRAYS : L.KINDS)[shape.kind], faces = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
        let whole = 0;
        for (const { geometry } of Scenery.levelsOf(shape)[spray ? 'mid' : 'near']) {
            const { position, color } = geometry.attributes, index = geometry.index;
            if (!color) continue;
            for (let i = 0; i < (index ? index.count : position.count); i += 3) {
                const [p, q, r] = [0, 1, 2].map(n => (index ? index.getX(i + n) : i + n));
                const hue = [0, 1, 2].map(n => (color.getComponent(p, n) + color.getComponent(q, n) + color.getComponent(r, n)) / 3);
                // (wood has none: Vegetation.recolour tells it the same way)
                if (hue[1] <= hue[0] * 1.15) continue;
                a.fromBufferAttribute(position, p); b.fromBufferAttribute(position, q); c.fromBufferAttribute(position, r);
                const side = b.clone().sub(a), far = c.clone().sub(a), normal = side.clone().cross(far), area = normal.length() / 2;
                if (!(area > 1e-6)) continue;
                faces.push({ from: a.clone(), side, far, normal: normal.normalize(), hue, upto: whole += area });
            }
        }
        const random = n => Scenery.hash(n, 17, 311), count = faces.length ? k.count : 0;
        const { corners, faces: ends } = L.SHAPES[spray ? 'spray' : shape.kind === 'conifer' ? 'needles' : 'leaf'], per = corners.length;
        const at = new Float32Array(count * per * 3), light = new Float32Array(count * per * 3), tint = new Float32Array(count * per * 3), leaf = new Float32Array(count * per * 4), index = [];
        const foot = new THREE.Vector3(), out = new THREE.Vector3(), way = new THREE.Vector3(), across = new THREE.Vector3(), up = new THREE.Vector3(), point = new THREE.Vector3();
        const middle = shape.kind === 'conifer' ? 0 : Scenery.boxOf(shape).max.y * 0.55;
        for (let i = 0; i < count; i++) {
            if (i % 100 === 99) yield;
            const r = n => random(i * 16 + n), aim = r(0) * whole;
            let low = 0, high = faces.length - 1;
            while (low < high) { const mid = (low + high) >> 1; if (faces[mid].upto < aim) low = mid + 1; else high = mid; }
            const face = faces[low];
            let u = r(1), v = r(2);
            if (u + v > 1) { u = 1 - u; v = 1 - v; }
            foot.copy(face.from).addScaledVector(face.side, u).addScaledVector(face.far, v);
            // Out from the trunk for a conifer, from the crown's middle for the rest
            out.set(foot.x, shape.kind === 'conifer' ? 0 : foot.y - middle, foot.z).normalize();
            up.copy(face.normal);
            if (up.dot(out) < 0 && (shape.kind !== 'conifer' || up.y < 0)) up.negate();
            foot.addScaledVector(up, k.off * r(3));
            way.set(r(4) - 0.5, r(5) - 0.5, r(6) - 0.5).multiplyScalar(2 * k.wild).add(out);
            // (needles lie along their bough and droop at its end; leaves hang from the crown's face)
            if (shape.kind === 'conifer') way.addScaledVector(up, -way.dot(up) * 0.6).y -= 0.15;
            else way.addScaledVector(up, 0.25).y -= 0.35;
            way.normalize();
            across.crossVectors(way, up);
            if (across.lengthSq() < 1e-4) across.set(1, 0, 0);
            across.normalize();
            point.crossVectors(across, way).normalize();
            const size = 0.65 + 0.7 * r(7), long = k.long * size, half = k.half * size, tone = 0.72 + 0.62 * r(8), warm = 0.94 + 0.16 * r(9);
            const mine = up.clone().lerp(out, 0.45).addScaledVector(point, 0.45).normalize();
            corners.forEach(([along, wide, splay, high], n) => {
                const p = i * per + n, aside = wide * half + splay * long, lift = high * half * k.fold - along * along * long * 0.1;
                at.set([foot.x, foot.y, foot.z], p * 3);
                light.set([mine.x + across.x * aside * 4, mine.y + across.y * aside * 4, mine.z + across.z * aside * 4], p * 3);
                const shade = tone * (0.8 + 0.3 * along);
                tint.set([face.hue[0] * shade * warm, face.hue[1] * shade, face.hue[2] * shade * (2 - warm)], p * 3);
                leaf.set([0, 1, 2].map(e => way.getComponent(e) * along * long + across.getComponent(e) * aside + point.getComponent(e) * lift).concat((i + 0.5) / count), p * 4);
            });
            for (const n of ends) index.push(i * per + n);
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(light, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(tint, 3));
        geometry.setAttribute('leaf', new THREE.BufferAttribute(leaf, 4));
        geometry.setIndex(index);
        geometry.userData.linearColors = true;
        L.made.set(L.nameOf(shape, spray), geometry);
        return geometry;
    },

    // The indices of the leaves a level draws: all of them, or those left past NEAR_M
    count: (geometry, far) => (far ? Math.ceil(geometry.index.count / 6 * TreeLeaves.LEFT[0]) * 6 : geometry.index.count),

    // The share of the leaves drawn at a distance, and how much each grows to cover for the rest (the shader's own)
    keep(d, near, far) {
        const [a, b] = TreeLeaves.LEFT, s = (p, q) => { const t = Math.min(1, Math.max(0, (d - p) / (q - p))); return t * t * (3 - 2 * t); };
        return d < near ? 1 + (a - 1) * s(near * 0.3, near) : a + (b - a) * s(near, far);
    },

    // The share of a tree's sprays drawn at a distance (the shader's own), and the first distance (m) at which a share is
    // enough: a mesh of that share draws from there
    keepSprays: (d, all) => Math.min(1, Math.pow(all / Math.max(d, 1e-3), TreeLeaves.SPRAY.power)),
    sprayFrom: (share, all) => (share >= 1 ? 0 : all / Math.pow(share, 1 / TreeLeaves.SPRAY.power)),

    // How far the sprays reach at a tree detail (0 to 1: the quality level's most near trees)
    spreadAt(detail) {
        const { allM, farM } = TreeLeaves.SPRAY;
        TreeLeaves.spread.value.set(Math.max(1e-3, allM * detail), Math.max(2e-3, detail ? farM * (0.4 + 0.6 * detail) : 0));
    },

    // The near shape as it stands under its leaves: its foliage faces told from its wood
    inside: new Map(),
    inner(part, kind) {
        const L = TreeLeaves;
        if (!L.inside.has(part.geometry)) {
            const { color, position } = part.geometry.attributes, green = new Float32Array(position.count), geometry = new THREE.BufferGeometry();
            for (let i = 0; i < position.count; i++) green[i] = color && color.getY(i) > color.getX(i) * 1.15 ? 1 : 0;
            for (const key of Object.keys(part.geometry.attributes)) geometry.setAttribute(key, part.geometry.attributes[key]);
            geometry.setAttribute('foliage', new THREE.BufferAttribute(green, 1));
            geometry.setIndex(part.geometry.index);
            geometry.userData = part.geometry.userData;
            L.inside.set(part.geometry, geometry);
        }
        return { geometry: L.inside.get(part.geometry), material: L.innerMaterial(kind) };
    },

    innerMaterial(kind) {
        const L = TreeLeaves, f = GroundCover.float, k = L.KINDS[kind], name = `inner-${kind}`;
        if (L.materials[name]) return L.materials[name];
        const material = LandShade.patch(new THREE.MeshLambertMaterial({ name: `gpu-${name}`, vertexColors: true, flatShading: true, side: THREE.DoubleSide }));
        material.userData.vegetation = kind;
        const before = material.onBeforeCompile, key = material.customProgramCacheKey();
        material.onBeforeCompile = (shader, renderer) => {
            before.call(material, shader, renderer);
            shader.uniforms.uLeafReach = L.reach;
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nuniform vec2 uLeafReach;\nattribute float foliage;')
                .replace('#include <begin_vertex>', `#include <begin_vertex>
{
    float leafD = distance((modelMatrix * vec4(fadeInstance[3].xyz, 1.0)).xyz, cameraPosition);
    float under = foliage * (1.0 - smoothstep(uLeafReach.y * 0.55, uLeafReach.y * 0.95, leafD));
    transformed.xz *= mix(1.0, ${f(k.draw)}, under);
    vColor.rgb *= mix(1.0, ${f(Scenery.onCard() ? k.dark : L.WEBGL.dark)}, under);${Scenery.onCard() ? '' : '\n    vUnder = under;'}
}`);
            if (Scenery.onCard()) return;
            shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUnder;');
            shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUnder;')
                .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= mix(${f(Vegetation.SKY[kind] || 1)}, ${f(Vegetation.SKY[kind] || L.WEBGL.skyUnder)}, vUnder);`);
        };
        material.customProgramCacheKey = () => `${key}|under-leaves-${kind}`;
        return (L.materials[name] = material);
    },

    // On WebGL: how far all the leaves are drawn and how far any are (m), and the most trees that have them, for the
    // quality levels' most near trees (Quality treeNear). A level with fewer near trees than the least has none. `dark`:
    // the light left to the crown's own faces: with fewer leaves over them than WebGPU has, more of them is seen. `sky`, `skyUnder`: how much more
    // of the sky's light the leaves and those faces take, as light comes through a crown and a flat face lets none in
    WEBGL: { dark: 0.85, sky: { conifer: 1.25, broadleaf: 1.9, bush: 1.5 }, skyUnder: 1.4, nearM: 22, farM: 75, most: 16, least: 32, stepMs: 1.5, easeS: 0.6 },
    state: null,

    // Once a frame, before the draw (Effects.frame)
    frame(game, now = performance.now()) {
        const L = TreeLeaves, W = L.WEBGL, env = game.environment, scenery = env && env.isWorld ? env.scenery : null;
        if (Scenery.onCard()) return;
        if (L.state && L.state.scenery !== scenery) L.drop();
        if (!scenery || !scenery.forest || !scenery.forestMeshes) return;
        if (!L.state) {
            L.state = { scenery, group: new THREE.Group(), meshes: new Map(), sprays: new Map(), far: 0, last: now };
            L.state.group.name = 'tree-leaves';
            for (const mesh of L.warm()) { mesh.visible = false; mesh.count = 0; L.state.group.add(mesh); }
            scenery.forest.add(L.state.group);
        }
        L.sprays(L.state, scenery, game.camera.position);
        const s = L.state, on = scenery.treeNear >= W.least, eye = game.camera.position, trees = [], until = performance.now() + W.stepMs;
        const dt = Math.min(0.1, Math.max(0, (now - s.last) / 1000));
        s.last = now;
        for (const shape of scenery.set().trees) {
            const parts = Scenery.levelsOf(shape).near.map((part, k) => scenery.forestMeshes.get(`${shape.name}:near:${k}`));
            if (!on || !parts[0] || !shape.lods || !L.KINDS[shape.kind] || !L.ready(shape, until)) continue;
            // (the crown under the leaves, which is as it was where the leaves do not reach)
            parts.forEach((mesh, k) => { if (mesh && !mesh.userData.leafy) L.under(mesh, Scenery.levelsOf(shape).near[k], shape.kind); });
            const { array } = parts[0].instanceMatrix, box = Scenery.boxOf(shape);
            for (let n = 0; n < parts[0].count; n++) {
                const d = Math.hypot(array[n * 16 + 12] - eye.x, array[n * 16 + 13] - eye.y, array[n * 16 + 14] - eye.z);
                if (d < W.farM) trees.push({ d, n, shape, from: parts[0], r: box.max.y * Math.abs(array[n * 16 + 5]) });
            }
        }
        trees.sort((a, b) => a.d - b.d);
        // (the reach goes to the first tree past the most, a little each frame: leaves grow in and never appear)
        const aim = !on ? 0 : trees.length > W.most ? trees[W.most].d : W.farM;
        s.far += (aim - s.far) * (1 - Math.exp(-dt / W.easeS));
        if (s.far < 0.5) s.far = on ? 0.5 : 0;
        L.reach.value.set(Math.max(1e-3, Math.min(W.nearM, s.far * 0.4)), Math.max(2e-3, s.far));
        for (const pair of s.meshes.values()) for (const mesh of pair) mesh.userData.drawn = 0;
        for (const { d, n, shape, from, r } of trees) {
            if (d >= s.far) break;
            const at = n * 16, { array } = from.instanceMatrix;
            if (!scenery.inView(array[at + 12], array[at + 13] + r / 2, array[at + 14], r)) continue;
            const mesh = L.pair(s, shape)[d < L.reach.value.x ? 0 : 1], slot = mesh.userData.drawn;
            if (slot >= mesh.instanceMatrix.count) continue;
            mesh.userData.drawn++;
            mesh.instanceMatrix.array.set(array.subarray(at, at + 16), slot * 16);
            mesh.instanceColor.array.set(from.instanceColor.array.subarray(n * 3, n * 3 + 3), slot * 3);
        }
        for (const pair of s.meshes.values()) for (const mesh of pair) {
            mesh.count = mesh.userData.drawn;
            mesh.visible = mesh.count > 0;
            if (mesh.visible) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
        }
    },

    // The sprays of every tree the scenery draws in view, near, mid or far: each takes its place, tint and share of a fade
    // (Scenery.slotFade) from the tree's own. A tree between two levels stands in both, in complementary pixels, and so
    // do its sprays, which are the same
    sprays(s, scenery, eye) {
        const L = TreeLeaves, S = L.SPRAY, on = scenery.treeNear >= S.least, until = performance.now() + 0.7;
        L.spreadAt(on ? scenery.treeNear / Scenery.TREE_NEAR_CAP : 0);
        const { x: all, y: far } = L.spread.value, from = S.shares.map(share => L.sprayFrom(share, all));
        for (const meshes of s.sprays.values()) for (const mesh of meshes) mesh.userData.drawn = 0;
        for (const shape of on ? scenery.set().trees : []) {
            if (!shape.lods || !L.SPRAYS[shape.kind] || !L.ready(shape, until, true)) continue;
            const box = Scenery.boxOf(shape), meshes = L.sprayMeshes(s, shape);
            for (const level of Scenery.TREE_LEVELS) {
                const trees = scenery.forestMeshes.get(`${shape.name}:${level}:0`);
                if (!trees || !trees.count) continue;
                const { array } = trees.instanceMatrix, tints = trees.instanceColor.array;
                for (let n = 0; n < trees.count; n++) {
                    const at = n * 16, d = Math.hypot(array[at + 12] - eye.x, array[at + 13] - eye.y, array[at + 14] - eye.z);
                    // (where the leaves have not begun to go there are none)
                    if (d >= far || d <= L.reach.value.y * 0.5) continue;
                    const r = box.max.y * Math.abs(array[at + 5]);
                    if (!scenery.inView(array[at + 12], array[at + 13] + r / 2, array[at + 14], r)) continue;
                    let k = from.length - 1;
                    while (d < from[k]) k--;
                    const mesh = meshes[k], slot = mesh.userData.drawn;
                    if (slot >= mesh.instanceMatrix.count) continue;
                    mesh.userData.drawn++;
                    const to = mesh.instanceMatrix.array, hue = mesh.instanceColor.array;
                    for (let e = 0; e < 16; e++) to[slot * 16 + e] = array[at + e];
                    for (let e = 0; e < 3; e++) hue[slot * 3 + e] = tints[n * 3 + e];
                }
            }
        }
        for (const meshes of s.sprays.values()) for (const mesh of meshes) {
            mesh.count = mesh.userData.drawn;
            mesh.visible = mesh.count > 0;
            // (only the trees drawn go to the card: the meshes have room for a whole window of one species)
            if (mesh.visible) for (const attribute of [mesh.instanceMatrix, mesh.instanceColor]) {
                attribute.clearUpdateRanges();
                attribute.addUpdateRange(0, mesh.count * attribute.itemSize);
                attribute.needsUpdate = true;
            }
        }
    },

    // A species' spray meshes, one for each share of them (SPRAY.shares)
    sprayMeshes(s, shape) {
        const L = TreeLeaves;
        if (!s.sprays.has(shape.name)) s.sprays.set(shape.name, L.SPRAY.shares.map((share, k) => {
            const mesh = L.mesh(L.geometry(shape, true), L.sprayCount(L.geometry(shape, true), share), L.material(shape.kind, true), L.SPRAY.room[k]);
            mesh.name = `sprays:${shape.name}:${k}`;
            s.group.add(mesh);
            return mesh;
        }));
        return s.sprays.get(shape.name);
    },

    // The indices of the first `share` of the sprays
    sprayCount: (geometry, share) => Math.ceil(geometry.index.count / 9 * share) * 9,

    // One small mesh for each material of the leaves and the crowns under them, `matrix` its place: drawn before the ride
    // (Scenery.warmGroup), and kept in the scene for a change to a level with leaves (QualityWarm reads the scene's)
    warm(matrix = new THREE.Matrix4()) {
        const L = TreeLeaves, one = size => new THREE.BufferAttribute(new Float32Array(3 * size), size);
        return Object.keys(L.KINDS).flatMap(kind => [['leaf', 4, L.material(kind)], ['leaf', 4, L.material(kind, true)], ['foliage', 1, L.innerMaterial(kind)]].map(([own, size, material]) => {
            const geometry = new THREE.BufferGeometry();
            for (const [name, n] of [['position', 3], ['normal', 3], ['color', 3], [own, size]]) geometry.setAttribute(name, one(n));
            geometry.setIndex([0, 1, 2]);
            geometry.userData.linearColors = true;
            const mesh = Scenery.fading(new THREE.InstancedMesh(geometry, material, 1));
            mesh.setMatrixAt(0, matrix);
            mesh.setColorAt(0, new THREE.Color(1, 1, 1));
            mesh.name = `leaves:warm:${kind}:${own}`;
            mesh.receiveShadow = true;
            mesh.frustumCulled = false;
            Object.assign(mesh.userData, { world: 'scenery', skipCulling: true });
            return mesh;
        }));
    },

    // Whether a species' leaves are made; if not, some more of them until `until`
    ready(shape, until, spray = false) {
        const L = TreeLeaves, name = L.nameOf(shape, spray);
        if (L.made.has(name)) return L.made.get(name).index.count > 0;
        const jobs = L.jobs || (L.jobs = new Map()), job = jobs.get(name) || L.geometrySteps(shape, spray);
        jobs.set(name, job);
        while (performance.now() < until) if (job.next().done) { jobs.delete(name); break; }
        return false;
    },

    under(mesh, part, kind) {
        const { geometry, material } = TreeLeaves.inner(part, kind);
        mesh.geometry = geometry;
        mesh.material = material;
        Scenery.fading(mesh);
        mesh.userData.leafy = true;
    },

    // A species' two meshes: every leaf, and the first of them for the trees further off
    pair(s, shape) {
        const L = TreeLeaves;
        if (!s.meshes.has(shape.name)) s.meshes.set(shape.name, [false, true].map(far => {
            const mesh = L.mesh(L.geometry(shape), L.count(L.geometry(shape), far), L.material(shape.kind), L.WEBGL.most * 2);
            mesh.name = `leaves:${shape.name}:${far ? 'far' : 'near'}`;
            s.group.add(mesh);
            return mesh;
        }));
        return s.meshes.get(shape.name);
    },

    // The first `count` indices of a geometry on each of `room` trees at the most
    mesh(whole, count, material, room) {
        const geometry = new THREE.BufferGeometry();
        for (const key of Object.keys(whole.attributes)) geometry.setAttribute(key, whole.attributes[key]);
        geometry.setIndex(whole.index);
        geometry.setDrawRange(0, count);
        geometry.userData = whole.userData;
        const mesh = Scenery.fading(new THREE.InstancedMesh(geometry, material, room));
        mesh.setColorAt(0, new THREE.Color(1, 1, 1));
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        Object.assign(mesh.userData, { world: 'scenery', skipCulling: true, drawn: 0 });
        return mesh;
    },

    drop() {
        const s = TreeLeaves.state;
        TreeLeaves.state = null;
        // (the leaves themselves are kept for the next leg, whose trees are the same species)
        s.group.traverse(o => { if (o.isInstancedMesh) o.dispose(); });
        if (s.group.parent) s.group.parent.remove(s.group);
    },

    materials: {},
    material(kind, spray = false) {
        const L = TreeLeaves, f = GroundCover.float, name = spray ? `sprays-${kind}` : kind;
        if (L.materials[name]) return L.materials[name];
        const material = LandShade.patch(new THREE.MeshLambertMaterial({ name: `gpu-${spray ? 'sprays' : 'leaves'}-${kind}`, vertexColors: true, side: THREE.DoubleSide }));
        material.userData.vegetation = kind;
        const before = material.onBeforeCompile, key = material.customProgramCacheKey();
        material.onBeforeCompile = (shader, renderer) => {
            before.call(material, shader, renderer);
            shader.uniforms.uLeafReach = L.reach;
            if (spray) shader.uniforms.uSprayReach = L.spread;
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', `#include <common>\nuniform vec2 uLeafReach;${spray ? '\nuniform vec2 uSprayReach;' : ''}\nattribute vec4 leaf;`)
                .replace('#include <begin_vertex>', `#include <begin_vertex>
{
    float leafD = distance((modelMatrix * vec4(fadeInstance[3].xyz, 1.0)).xyz, cameraPosition);
${spray ? `    float leafKeep = min(1.0, pow(uSprayReach.x / max(leafD, 0.001), ${f(L.SPRAY.power)}));
    float leafSize = clamp((leafKeep - leaf.w) / (0.12 * leafKeep), 0.0, 1.0) * min(2.4, inversesqrt(leafKeep)) * smoothstep(0.55, 0.95, leafD / uLeafReach.y) * (1.0 - smoothstep(0.7, 1.0, leafD / uSprayReach.y));` : `    float leafKeep = leafD < uLeafReach.x ? mix(1.0, ${f(L.LEFT[0])}, smoothstep(uLeafReach.x * 0.3, uLeafReach.x, leafD)) : mix(${f(L.LEFT[0])}, ${f(L.LEFT[1])}, smoothstep(uLeafReach.x, uLeafReach.y, leafD));
    float leafSize = clamp((leafKeep - leaf.w) / (0.12 * leafKeep), 0.0, 1.0) * min(2.6, inversesqrt(leafKeep)) * (1.0 - smoothstep(0.75, 1.0, leafD / uLeafReach.y));`}
    float leafBeat = uWindTime * 5.0 + leaf.w * 900.0;
    vec3 leafBlown = vec3(sin(leafBeat), cos(leafBeat * 1.31), sin(leafBeat * 0.83)) * length(leaf.xyz) * 0.16 * uWindForce;
    transformed += (leaf.xyz + leafBlown) * leafSize;
}`);
            // (a leaf is lit the same on both its faces, and glows with the sun behind it)
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normal * faceDirection;\nnonPerturbedNormal = normal;')
                .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
reflectedLight.directDiffuse *= 1.0 + 0.8 * pow(max(0.0, dot(normalize(-vViewPosition), directionalLights[0].direction)), 3.0);
#endif${Scenery.onCard() ? '' : `
reflectedLight.indirectDiffuse *= ${f(L.WEBGL.sky[kind])};`}`);
        };
        material.customProgramCacheKey = () => `${key}|${spray ? 'sprays' : 'leaves'}`;
        return (L.materials[name] = material);
    }
};

if (typeof module !== 'undefined' && module.exports) module.exports = { TreeLeaves };
