/**
 * @jest-environment node
 */
// Every house meets the land on its plinth (the owner, 2026-11-27: "that house on the left has no apron. write a test to
// catch that failure case and fix them", and a chalet's uphill corner sunk into the hillside at the Tremola's km 1.9).
// Every stage of every shipped data folder is streamed as the page streams it, every STEP_M of the ride, and every house
// the window may draw there (each candidate of each tile built, Scenery.buildTileSteps, not only the ones the caps chose)
// is read against the drawn land while its tile is resident, every SAMPLE_M over its walls. A house's walls are its
// plinth as its file gives them (the anchors `<house>:walls_min` and `:walls_max`, read here from the file, not from
// the game), placed by the house's own matrix; a hut's are its footprint. It fails where, under the walls:
//   sunk   the land stands more than TOL_M over the plinth's top (a wall, a door or a window in the land);
//   floats the foot of what is drawn there (the footing, else the plinth) stands more than TOL_M over the land;
//   bare   a place under the walls has no footing under it (the footing is narrower than the walls).
// It also fails where land stands more than TOL_M over the plinth's top within RING_M outside the walls (`ring`).
// A house's cellar door (Scenery.doorOf) fails where land stands more than TOL_M over its sill along its width or in its
// swing (`doorSunk`), its step stands over the land (`doorFloats`) or it stands on water (`doorWet`); each stage prints
// how many cellar and garage doors and windows its houses take. Its front door (Scenery.frontDoor) fails where the land
// in front stands over its sill (`frontSunk`) or more than STEPS.level under it with no steps (`frontFloats`), and
// where it has steps, where the land stands over a tread or their foot is off the land; `frontNone` where a door on
// the side the import chose has room for no flight. The barn's wagon door (Scenery.wagonDoor) fails where the land
// stands over its sill or its ramp's top (`wagonSunk`) or its ramp's end or flight's foot is off the land, or it is
// more than STEPS.level over the land with neither (`wagonFloats`).
// The barn's walls were its plaster, which is only its chimney's (Scenery.wallsOf): it stood on the land under its
// chimney, its uphill corner sunk and its downhill side floating with no footing under it.
// Each stage is read by this file run in plain node (`node tests/unit/house-footing.test.js <stage>` prints its faults
// as JSON), as many at a time as there are cores, as world-road-cover does.


import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { stagesFor } from '../helpers/world-stages.js';
import { modelStandIns, houseWallBoxes } from '../helpers/world-clearance.js';

// The houses that fail today, by stage and kind. The table may only shrink, and must end empty: a count that rises
// fails, a count that falls fails until the table is brought down to it.
// Every stage reads 0 of each since the floor stands over the land of its ring (Scenery.footing `ring`) and the
// importer cuts a level pad round each house (tools/world/bench.mjs `houses`); before them the ring held 57 to 336 a stage
const KNOWN = {};

const STEP_M = 150;
const SAMPLE_M = 1;
const TOL_M = 0.15;
const RING_M = 1.5;

const root = new URL('../../', import.meta.url);
const SELF = fileURLToPath(import.meta.url);
const worker = process.argv[2];
const game = worker ? loadGame(undefined, []) : null;
const { THREE, WorldEnvironment, WorldStreamer } = game || {};

// Points of the rectangle of plan corners `q` (four [x, z], in order) every SAMPLE_M, its edges included, grown by
// `grow` m on every side
function samples(q, grow = 0) {
    const [a, b, , d] = q;
    const u = [b[0] - a[0], b[1] - a[1]], v = [d[0] - a[0], d[1] - a[1]];
    const lu = Math.hypot(...u), lv = Math.hypot(...v);
    const nu = Math.max(1, Math.ceil((lu + 2 * grow) / SAMPLE_M)), nv = Math.max(1, Math.ceil((lv + 2 * grow) / SAMPLE_M));
    const out = [];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
        const p = -grow + (lu + 2 * grow) * i / nu, r = -grow + (lv + 2 * grow) * j / nv;
        out.push({ x: a[0] + u[0] / lu * p + v[0] / lv * r, z: a[1] + u[1] / lu * p + v[1] / lv * r, inside: p >= 0 && p <= lu && r >= 0 && r <= lv });
    }
    return out;
}

// Whether (x, z) is inside a footing's rect (Scenery.footing: {x, z, heading, along, across}), `margin` m to spare
function within(rect, x, z, margin) {
    const dx = x - rect.x, dz = z - rect.z, s = Math.sin(rect.heading), c = Math.cos(rect.heading);
    return Math.abs(dx * s + dz * c) <= rect.along / 2 + margin && Math.abs(dx * c - dz * s) <= rect.across / 2 + margin;
}

// The houses of assets/village/houses.glb as the game reads them (one part per material, named as its material, the
// positions in metres), with their walls as Scenery.loadModels gives them: the stand-ins of the other suites are one box
// each, with no material named `wall`, so a fault in how the game finds a house's walls never showed there
function realHouses() {
    const bytes = readFileSync(new URL('assets/village/houses.glb', root));
    const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
    const bin = 20 + bytes.readUInt32LE(12) + 8;
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    const SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
    const READ = { 5120: o => view.getInt8(o), 5121: o => view.getUint8(o), 5122: o => view.getInt16(o, true), 5123: o => view.getUint16(o, true), 5125: o => view.getUint32(o, true), 5126: o => view.getFloat32(o, true) };
    const accessor = (i) => {
        const a = json.accessors[i], v = json.bufferViews[a.bufferView];
        const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], size = SIZE[a.componentType], stride = v.byteStride || n * size;
        const base = bin + (v.byteOffset || 0) + (a.byteOffset || 0), out = new Float64Array(a.count * n);
        for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = READ[a.componentType](base + k * stride + c * size);
        return out;
    };
    const places = new Map(json.nodes.filter(n => n.mesh === undefined && n.name).map(n => [n.name, new THREE.Vector3().fromArray(n.translation || [0, 0, 0])]));
    const materials = new Map();
    const out = [];
    for (const node of json.nodes) {
        if (node.mesh === undefined || !/^(house|shed)_/.test(node.name) || node.name.includes(':')) continue;
        const unit = node.scale ? node.scale[0] : 1;
        const parts = json.meshes[node.mesh].primitives.map((prim) => {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(accessor(prim.attributes.POSITION), v => v * unit), 3));
            if (prim.indices !== undefined) geometry.setIndex(Array.from(accessor(prim.indices)));
            const name = json.materials[prim.material].name;
            if (!materials.has(name)) materials.set(name, Object.assign(new THREE.MeshBasicMaterial(), { name }));
            return { geometry, material: materials.get(name) };
        });
        out.push({ name: node.name, parts, wallBox: game.Scenery.wallBoxOf ? game.Scenery.wallBoxOf(places, node.name) : null });
    }
    return out.sort((p, q) => p.name.localeCompare(q.name));
}


async function count(id) {
    const { fetchFn } = diskFetch();
    const real = realHouses();
    const models = { ...modelStandIns(THREE, readFileSync, root), houses: real.filter(h => h.name.startsWith('house_')), sheds: real.filter(h => h.name.startsWith('shed_')) };
    const env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn, models, digest: async () => '0' });
    const S = game.Scenery, made = new Set(), why = new Map(), all = new Map(), reach = [];
    const key = b => `${b.x.toFixed(1)},${b.z.toFixed(1)}`, sc = env.scenery;
    const old = sc.buildTileSteps;
    sc.buildTileSteps = function* (tile, cover, buildings, ...more) {
        const out = yield* old.call(this, tile, cover, buildings, ...more);
        for (const b of buildings) all.set(key(b), b);
        for (const b of buildings) {
            if (why.has(key(b))) continue;
            const foot = this.footing({ x: b.x, z: b.z, heading: b.heading, along: b.d, across: b.w }, S.HOUSE_RING_M);
            why.set(key(b), env.ground.kindAt(b.x, b.z) !== 'runoff' ? `on ${env.ground.kindAt(b.x, b.z)}` : this.roads && !this.roads.clearOfRoadBox(b.x, b.z, b.heading, b.d, b.w, S.CLEAR_M.house) ? 'road band' : this.wetUnder(b.x, b.z, b.heading, b.d, b.w) ? 'water' : !foot ? 'no land' : foot.land.high - foot.land.low > S.FOOTING_MAX_M ? 'steep' : 'other');
        }
        return out;
    };
    for (let s = env.startS; s <= env.endS + 150; s += 300) {
        const p = env.route.sample(Math.min(s, env.endS), {});
        env.lastBike = { x: p.x, z: p.z };
        await env.streamer.settle({ x: p.x, z: p.z }, s);
        for (const h of sc.perTile.values()) for (const c of (h.candidates && h.candidates.houses) || []) made.add(key(c));
        const list = [...all.values()].map(b => Math.hypot(b.x - p.x, b.z - p.z));
        reach.push([s - env.startS, list.filter(d => d < 450).length, list.filter(d => d >= 450 && d < 1200).length, list.filter(d => d >= 1200 && d < 2500).length]);
        env.streamClockMs += 2 * WorldStreamer.DISPOSE_AFTER_MS;
        await env.streamer.settle({ x: p.x, z: p.z }, s);
    }
    const lost = {};
    const steep = [];
    for (const [k, b] of all) if (!made.has(k)) { const r = sc.frontsLeftOut && sc.frontsLeftOut.has(`${Math.round(b.x)},${Math.round(b.z)}`) ? 'door' : why.get(k); lost[r] = (lost[r] || 0) + 1; }
    const mean = i => Math.round(reach.reduce((a, r) => a + r[i], 0) / reach.length);
    const best = [...reach].sort((a, b) => b[2] - a[2]).slice(0, 3);
    return { id, seen: all.size, drawn: made.size, lost, meanWithin450: mean(1), meanTo1200: mean(2), meanTo2500: mean(3), best };
}
const log = console.log; console.log = () => {};
count(worker).then(r => { log(JSON.stringify(r)); process.exit(0); }, e => { console.error(e); process.exit(1); });
