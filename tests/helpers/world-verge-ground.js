// (read once: in jest each read of a global is a slow lookup, load-game.js)
const { Math } = globalThis;

// The ground under every verge. A road's verge (the ribbon's outer strips) is drawn with ragged holes, its gravel and
// grass cut out by the shader (RoadSurface `roadCutout`), so what shows through is what lies under it: close under, that is ground;
// lower, it is a dark gap, and the verge reads as transparent (the owner's pictures, leg 2 km 2.6 and 3.6, 2026-12-30).
//
// vergeGroundWindow(game, env, store, centre, rules) reads every near ribbon in the streamed window, the ride's and
// the side roads', at the middle of each verge strip between two rows: the highest solid surface under it (land at full
// detail, road works, a town's paving, another road's carriageway) and how far it lies under. Strips the shader does not draw (a junction's mouth, a side
// road's crossing) and those on a bridge or in a tunnel (drawn solid) are left out. vergeGroundReport(store) gives the
// places more than `gapM` down, once each by 5 m of ground, deepest first.
export const VERGE_GROUND_RULES = { gapM: 0.2, across: [0.35, 0.7], aroundM: 260, hiddenM: 1.5 };

export function vergeGroundWindow(game, env, store, centre, rules = VERGE_GROUND_RULES) {
    const { THREE } = game, v = new THREE.Vector3();
    store.places = store.places || new Map();
    store.read = store.read || new Set();
    const cell = 4, hash = new Map(), tris = [];
    const near = (x, z, more = 0) => Math.hypot(x - centre.x, z - centre.z) < rules.aroundM + more;
    const add = (mesh, keep = null) => {
        mesh.updateMatrixWorld(true);
        const pos = mesh.geometry.attributes.position, index = mesh.geometry.index, n = index ? index.count : pos.count;
        for (let i = 0; i + 2 < n; i += 3) {
            if (keep && !keep(i)) continue;
            const t = new Float64Array(9);
            for (let k = 0; k < 3; k++) { v.fromBufferAttribute(pos, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld); t[k * 3] = v.x; t[k * 3 + 1] = v.y; t[k * 3 + 2] = v.z; }
            if (!near(t[0], t[2], 30) || Math.abs((t[3] - t[0]) * (t[8] - t[2]) - (t[6] - t[0]) * (t[5] - t[2])) < 1e-6) continue;
            const ref = tris.push(t) - 1;
            for (let cx = Math.floor(Math.min(t[0], t[3], t[6]) / cell); cx <= Math.floor(Math.max(t[0], t[3], t[6]) / cell); cx++) {
                for (let cz = Math.floor(Math.min(t[2], t[5], t[8]) / cell); cz <= Math.floor(Math.max(t[2], t[5], t[8]) / cell); cz++) {
                    const h = cx * 65536 + cz;
                    (hash.get(h) || hash.set(h, []).get(h)).push(ref);
                }
            }
        }
    };
    const top = (x, z, under) => {
        let best = null;
        for (const ref of hash.get(Math.floor(x / cell) * 65536 + Math.floor(z / cell)) || []) {
            const t = tris[ref], d = (t[5] - t[8]) * (t[0] - t[6]) + (t[6] - t[3]) * (t[2] - t[8]);
            const a = ((t[5] - t[8]) * (x - t[6]) + (t[6] - t[3]) * (z - t[8])) / d, b = ((t[8] - t[2]) * (x - t[6]) + (t[0] - t[6]) * (z - t[8])) / d, c = 1 - a - b;
            if (a < -1e-9 || b < -1e-9 || c < -1e-9) continue;
            const y = a * t[1] + b * t[4] + c * t[7];
            if (y <= under && (best === null || y > best)) best = y;
        }
        return best;
    };
    for (const built of env.tileMeshes.values()) {
        const mesh = built.mesh || built;
        if (mesh && mesh.isMesh && /lod0$/.test(mesh.name)) add(mesh);
    }
    if (env.town && env.town.mesh) add(env.town.mesh);
    const ribbons = [];
    const road = (group, owner) => group.traverse(o => {
        if (!o.isMesh || o.name === 'tube-fittings') return;
        const g = o.geometry;
        if (!g.userData.near) { add(o); return; }
        // A ribbon's quads are two triangles each, W - 1 to a row: all but its two outer strips are solid
        const W = g.userData.columns;
        add(o, i => { const j = Math.floor(i / 6) % (W - 1); return j > 0 && j < W - 2; });
        ribbons.push({ mesh: o, W, owner });
    });
    for (const [index, group] of env.roadMeshes) road(group, `ride ${index}`);
    for (const [key, group] of env.sideMeshes) road(group, `side ${key}`);
    const p = [0, 1, 2, 3].map(() => new THREE.Vector3());
    for (const { mesh, W, owner } of ribbons) {
        const g = mesh.geometry, A = g.attributes, index = g.index;
        for (let q = 0; q < index.count / 6; q++) {
            const j = q % (W - 1);
            if (j > 0 && j < W - 2) continue;
            const a = index.getX(q * 6), b = a + 1, c = a + W, d = a + W + 1;
            // (bridge or tunnel: solid; a mouth: not drawn)
            const mouth = i => (j === 0 ? A.edge.getZ(i) : A.edge.getW(i));
            if (Math.max(A.road.getW(a), A.road.getW(c)) > 0.02 || Math.max(mouth(a), mouth(c)) > 0.05) continue;
            [a, b, c, d].forEach((i, k) => p[k].fromBufferAttribute(A.position, i).applyMatrix4(mesh.matrixWorld));
            const cut = j === 0 ? A.roadCutL : A.roadCutR;
            for (const u of rules.across) {
                const o = j === 0 ? 1 - u : u, at = k => (p[0].getComponent(k) * (1 - o) + p[1].getComponent(k) * o + p[2].getComponent(k) * (1 - o) + p[3].getComponent(k) * o) / 2;
                const x = at(0), y = at(1), z = at(2);
                if (!near(x, z)) continue;
                const m = (A.uv.getY(a) + A.uv.getY(c)) / 2;
                const lo = cut.getX(a) + (cut.getY(a) - cut.getX(a)) * u, hi = cut.getZ(a) + (cut.getW(a) - cut.getZ(a)) * u;
                if (hi > lo && m > lo && m < hi) continue;
                const key = `${Math.round(x / 5)}|${Math.round(z / 5)}`;
                store.read.add(key);
                const under = top(x, z, y + 0.3);
                // (a verge the land or a tunnel's earth roof lies over shows no gap)
                if (under === null ? top(x, z, Infinity) !== null : top(x, z, y + rules.hiddenM) > under) continue;
                const gap = under === null ? 9 : y - under;
                if (gap <= rules.gapM) continue;
                const old = store.places.get(key);
                if (!old || gap > old.gapM) store.places.set(key, { road: owner, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, z: Math.round(z * 10) / 10, across: u, gapM: Math.round(gap * 100) / 100 });
            }
        }
    }
}

export function vergeGroundReport(store) {
    return [...(store.places || new Map()).values()].sort((a, b) => b.gapM - a.gapM);
}
