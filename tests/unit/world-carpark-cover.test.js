/**
 * @jest-environment node
 */
// No land shows through a car park (the owner, 2026-12-02, of the car park at a pass top: "more coverage so the terrain
// doesn't show through underneath"). Every stage of every shipped data folder is streamed as the page streams it, and
// every car park near its ride is read from the drawn triangles on a grid of GRID_M:
//   area  a stop's area (manifest.stops, StopArea): its outline and its mouth, against the area's own drawn surface
//         ('stop-area')
//   pad   a mapped car park beside the ride (a place of kind `carpark`, WorldPlaces): its hard standing from the
//         carriageway's edge out to the pad's outer edge, against the ride's ribbon drawn there
// A point fails where the land drawn there stands more than TOL_M over the paving:
//   lod0  the tile at full detail, as the streamer holds it
//   lod1  the tile one level coarser, built as the page builds it there, where some point of the stage's ride stands
//         where the streamer draws that tile at level 1
// The count is of grid points. KNOWN holds the counts that fail today and may only shrink.
// Each stage is read in a child node process (`node tests/unit/world-carpark-cover.test.js <stage>` prints its counts
// and the worst points as JSON), as many at a time as there are cores, as world-road-cover does.
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { stagesFor } from '../helpers/world-stages.js';

// Points of land over a car park by stage, lod0 and lod1. May only shrink. Measured 2026-12-02, the same before and
// after the car parks' pits: by a mouth, at the lookout over Airolo (gotthard-north, lookout-andermatt,
// airolo-lookout: up to 0.41 m; the one read there is a piece of the tile's cut along the ride's wall that the pit does
// not hold), at the Susten pass (up to 0.17 m) and at the Grimsel pass (up to 0.38 m)
const KNOWN = {
    'gotthard-north': { lod0: 1, lod1: 0 },
    'airolo-lookout': { lod0: 3, lod1: 0 },
    'lookout-andermatt': { lod0: 1, lod1: 0 },
    'goeschenen-susten': { lod0: 7, lod1: 0 },
    'susten-gadmen': { lod0: 7, lod1: 0 },
    'guttannen-grimsel': { lod0: 7, lod1: 0 },
    'grimsel-furka': { lod0: 13, lod1: 0 }
};

const GRID_M = 1;
const TOL_M = 0.02;
// A car park is read when it lies within this of the stage's ride
const NEAR_M = 150;

const SELF = fileURLToPath(import.meta.url);
const worker = process.argv[1] === SELF && process.argv[2];
const game = worker ? loadGame(undefined, []) : null;
const { THREE, WorldEnvironment, WorldStreamer, TerrainMesh, WorldData } = game || {};
const { fetchFn } = diskFetch();

const grids = new Map();
function gridOf(mesh, cell) {
    const id = `${mesh.geometry.uuid}:${cell}`;
    if (grids.has(id)) return grids.get(id);
    mesh.updateMatrixWorld(true);
    const pos = mesh.geometry.attributes.position, index = mesh.geometry.index, m = mesh.matrixWorld;
    const count = index ? index.count : pos.count, v = new THREE.Vector3();
    const tris = [], hash = new Map();
    for (let i = 0; i + 2 < count; i += 3) {
        const t = new Float64Array(9);
        for (let k = 0; k < 3; k++) { v.fromBufferAttribute(pos, index ? index.getX(i + k) : i + k).applyMatrix4(m); t[k * 3] = v.x; t[k * 3 + 1] = v.y; t[k * 3 + 2] = v.z; }
        if (Math.abs((t[3] - t[0]) * (t[8] - t[2]) - (t[6] - t[0]) * (t[5] - t[2])) < 1e-6) continue;
        const ref = tris.push(t) - 1;
        for (let cx = Math.floor(Math.min(t[0], t[3], t[6]) / cell); cx <= Math.floor(Math.max(t[0], t[3], t[6]) / cell); cx++) {
            for (let cz = Math.floor(Math.min(t[2], t[5], t[8]) / cell); cz <= Math.floor(Math.max(t[2], t[5], t[8]) / cell); cz++) {
                const h = cx * 1048576 + cz;
                (hash.get(h) || hash.set(h, []).get(h)).push(ref);
            }
        }
    }
    const grid = {
        // The highest triangle over (x, z) between `above` and `below`, or -Infinity
        top(x, z, below = Infinity, above = -Infinity) {
            let best = -Infinity;
            for (const ref of hash.get(Math.floor(x / cell) * 1048576 + Math.floor(z / cell)) || []) {
                const t = tris[ref];
                const d = (t[5] - t[8]) * (t[0] - t[6]) + (t[6] - t[3]) * (t[2] - t[8]);
                const a = ((t[5] - t[8]) * (x - t[6]) + (t[6] - t[3]) * (z - t[8])) / d, b = ((t[8] - t[2]) * (x - t[6]) + (t[0] - t[6]) * (z - t[8])) / d, c = 1 - a - b;
                if (a < -1e-9 || b < -1e-9 || c < -1e-9) continue;
                const y = a * t[1] + b * t[4] + c * t[7];
                if (y < below && y > above && y > best) best = y;
            }
            return best;
        }
    };
    grids.set(id, grid);
    return grid;
}

async function readStage(id) {
    const env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn, models: null, digest: async () => '0' });
    env.scenery.buildTile = () => null;
    const route = env.route, TILE = WorldData.TILE_M;
    const [near1, far1] = WorldStreamer.TILE_LOD_M;
    const ridePts = [];
    for (let s = env.startS; s <= env.endS; s += 50) ridePts.push(route.sample(s, {}));
    // (and the ride on past the stage's ends to its stops, which lie past its line)
    const reach = [];
    for (let s = Math.max(0, env.startS - 300); s <= Math.min(route.length, env.endS + 300); s += 25) reach.push(route.sample(s, {}));
    const nearRide = (x, z) => reach.some(p => Math.hypot(p.x - x, p.z - z) < NEAR_M);
    const lod1Seen = new Map();
    const showsLod1 = key => {
        if (!lod1Seen.has(key)) {
            const [tx, tz] = key.split(',').map(Number), box = [tx * TILE, tz * TILE, (tx + 1) * TILE, (tz + 1) * TILE];
            lod1Seen.set(key, ridePts.some(p => { const d = WorldStreamer.distanceToBox(p.x, p.z, box); return d >= near1 && d < far1; }));
        }
        return lod1Seen.get(key);
    };
    const lod1 = new Map();
    const lod1Grid = key => {
        if (!lod1.has(key)) {
            const tile = env.data.tile(key);
            const built = tile ? TerrainMesh.build(tile, null, 1, (x, y, z) => {
                const low = env.rideSurfaceAt(x, z, y);
                return low === null ? y : Math.min(y, low - TerrainMesh.SINK_M);
            }, env.nearTile, null, env.tubesNear(key)) : null;
            lod1.set(key, built ? gridOf(built.mesh, 8) : null);
            if (built) built.mesh.geometry.dispose();
        }
        return lod1.get(key);
    };
    const out = { lots: [], lod0: 0, lod1: 0, worst: [] };
    const note = (lot, kind, x, z, over) => {
        out[kind]++;
        lot[kind]++;
        if (!lot.worst || over > lot.worst.overM) lot.worst = { kind, at: [Math.round(x * 10) / 10, Math.round(z * 10) / 10], overM: Math.round(over * 100) / 100 };
    };
    const landOver = (lot, x, z, surface) => {
        const key = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`;
        const held = env.tileMeshes.get(key);
        // (land is read up to 6 m over the paving: a road or a wall far over it is not on it)
        if (held) {
            const y = gridOf(held.mesh || held, 8).top(x, z, surface + 6);
            if (y > surface + TOL_M) note(lot, 'lod0', x, z, y - surface);
        }
        if (showsLod1(key)) {
            const g = lod1Grid(key);
            const y = g ? g.top(x, z, surface + 6) : -Infinity;
            if (y > surface + TOL_M) note(lot, 'lod1', x, z, y - surface);
        }
    };
    const settle = async (x, z) => {
        const pr = route.project(x, z, null, {});
        const s = Math.max(0, Math.min(route.length, pr ? pr.s : env.startS));
        env.update({ x, z }, s, null, Infinity);
        await env.streamer.settle({ x, z }, s);
    };
    // The stops' areas
    const areaMeshes = new Map();
    for (const mesh of env.stopMeshes || []) if (mesh.isMesh && mesh.name === 'stop-area') areaMeshes.set(mesh.userData.stop, mesh);
    for (const area of env.stopAreas || []) {
        const [x0, z0, x1, z1] = area.box;
        if (!nearRide((x0 + x1) / 2, (z0 + z1) / 2)) continue;
        const mesh = areaMeshes.get(area.stop.id);
        if (!mesh) continue;
        await settle((x0 + x1) / 2, (z0 + z1) / 2);
        const top = gridOf(mesh, 4);
        const lot = { id: area.stop.id, kind: 'area', points: 0, lod0: 0, lod1: 0 };
        out.lots.push(lot);
        for (let x = Math.ceil(x0 / GRID_M) * GRID_M; x <= x1; x += GRID_M) {
            for (let z = Math.ceil(z0 / GRID_M) * GRID_M; z <= z1; z += GRID_M) {
                if (!area.holds(x, z)) continue;
                const want = area.heightAt(x, z);
                const y = top.top(x, z, want + 1, want - 1);
                if (!Number.isFinite(y)) continue;
                lot.points++;
                landOver(lot, x, z, y);
            }
        }
    }
    // The mapped car parks beside the ride
    for (const place of env.places.list.filter(p => p.kind === 'carpark' && p.surface)) {
        const mid = route.sample(place.s + place.length / 2, {});
        await settle(mid.x, mid.z);
        const ribbons = [];
        env.roadGroup.traverse(o => { if (o.isMesh && o.name === 'road-ribbon') ribbons.push(gridOf(o, 4)); });
        const lot = { id: place.id, kind: 'pad', points: 0, lod0: 0, lod1: 0 };
        out.lots.push(lot);
        const loc = {};
        for (let s = place.s + 0.5; s < place.s + place.length; s += GRID_M) {
            const p = route.sample(s, {}), k = route.indexAt(s), row = route.points[k] || {};
            const pad = place.side > 0 ? (row.padP || 0) : (row.padN || 0);
            if (pad < 0.5) continue;
            const half = p.width / 2, cos = Math.cos(p.heading), sin = Math.sin(p.heading);
            for (let o = half + 0.25; o <= half + game.RoadSurface.VERGE_M + pad - 0.25; o += GRID_M) {
                const lat = place.side * o;
                const x = p.x + lat * cos, z = p.z - lat * sin;
                env.ground.locate(x, z, { start: k - 2, end: k + 3 }, loc);
                const want = loc.roadY + game.RoadMesh.LIFT_M;
                let y = -Infinity;
                for (const g of ribbons) y = Math.max(y, g.top(x, z, want + 1, want - 1));
                if (!Number.isFinite(y)) continue;
                lot.points++;
                landOver(lot, x, z, y);
            }
        }
    }
    out.worst = out.lots.filter(l => l.worst).map(l => ({ id: l.id, ...l.worst }));
    return out;
}

function readInChild(stage) {
    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [SELF, stage], { stdio: ['ignore', 'pipe', 'pipe'] });
        let out = '', err = '';
        child.stdout.on('data', d => { out += d; });
        child.stderr.on('data', d => { err += d; });
        child.on('error', reject);
        child.on('close', code => {
            if (code !== 0) return reject(new Error(`reading ${stage} failed (exit ${code}):\n${err}`));
            try { resolve(JSON.parse(out.trim().split('\n').pop())); } catch (e) { reject(new Error(`reading ${stage}: no result in its output\n${out}\n${err}`)); }
        });
    });
}

if (worker) {
    readStage(worker).then(found => { process.stdout.write(`${JSON.stringify(found)}\n`); process.exit(0); }, e => { console.error(e && e.stack ? e.stack : e); process.exit(1); });
} else {
    const stages = stagesFor();
    const slots = process.env.HEAVY_CPUS ? Math.max(3, Number(process.env.HEAVY_CPUS)) : Math.max(1, availableParallelism() - 1);
    const results = new Map();
    let next = 0;
    const run = () => {
        if (next >= stages.length) return;
        const stage = stages[next++];
        results.get(stage).start(readInChild(stage).finally(run));
    };
    for (const stage of stages) {
        let start;
        const promise = new Promise((resolve, reject) => { start = p => p.then(resolve, reject); });
        results.set(stage, { promise, start });
    }
    for (let i = 0; i < Math.min(slots, stages.length); i++) run();

    describe.each(stages)('the car parks of %s', (stage) => {
        let found;
        beforeAll(async () => {
            found = await results.get(stage).promise;
            console.log(`car park cover ${stage}: lod0 ${found.lod0}, lod1 ${found.lod1}\n${found.lots.map(l => `  ${l.id} (${l.kind}, ${l.points} points): lod0 ${l.lod0}, lod1 ${l.lod1}${l.worst ? ` worst ${JSON.stringify(l.worst)}` : ''}`).join('\n')}`);
        }, 3600000);

        test('no land stands over the paving of a car park (the table may only shrink)', () => {
            const known = KNOWN[stage] || { lod0: 0, lod1: 0 };
            for (const kind of ['lod0', 'lod1']) {
                if (found[kind] !== known[kind]) throw new Error(`${stage}: ${found[kind]} points of land over a car park at ${kind} (the table holds ${known[kind]}; it may only shrink, so bring it down to what is left)\n${JSON.stringify(found.worst, null, 1)}`);
            }
            expect(found.lots.every(l => l.points > 0)).toBe(true);
        });
    });
}
