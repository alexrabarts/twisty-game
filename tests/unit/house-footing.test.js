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
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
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
const worker = process.argv[1] === SELF && process.argv[2];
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

async function readStage(id) {
    const { fetchFn } = diskFetch();
    const boxes = houseWallBoxes(readFileSync, root);
    const real = realHouses();
    const models = { ...modelStandIns(THREE, readFileSync, root), houses: real.filter(h => h.name.startsWith('house_')), sheds: real.filter(h => h.name.startsWith('shed_')) };
    const env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn, models, digest: async () => '0' });
    const seen = new Set();
    const rows = [];
    const p3 = new THREE.Vector3();
    const audit = (c) => {
        const home = c.home, m = c.matrix;
        let q, plinthTop, plinthFoot;
        const box = boxes.get(home.name);
        if (box) {
            q = [[box.x0, box.z0], [box.x1, box.z0], [box.x1, box.z1], [box.x0, box.z1]].map(([x, z]) => { p3.set(x, 0, z).applyMatrix4(m); return [p3.x, p3.z]; });
            p3.set(0, box.y1, 0).applyMatrix4(m); plinthTop = p3.y;
            p3.set(0, box.y0, 0).applyMatrix4(m); plinthFoot = p3.y;
        } else {
            // A hut (or a wall block): a unit cube drawn at its footprint, its walls from its floor
            q = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([x, z]) => { p3.set(x, 0, z).applyMatrix4(m); return [p3.x, p3.z]; });
            plinthTop = plinthFoot = c.foot.floor;
        }
        let sunk = -Infinity, floats = -Infinity, bare = 0, ring = -Infinity, known = 0, low = Infinity;
        for (const p of samples(q, RING_M)) {
            const land = env.ground.tileHeight(p.x, p.z);
            if (land === null || !Number.isFinite(land)) continue;
            if (!p.inside) { ring = Math.max(ring, land - plinthTop); continue; }
            known++;
            low = Math.min(low, land);
            sunk = Math.max(sunk, land - plinthTop);
            const footed = c.foot && within(c.foot.rect, p.x, p.z, 0.05);
            if (!footed) bare++;
            floats = Math.max(floats, (footed ? Math.min(c.foot.bottom, plinthFoot) : plinthFoot) - land);
        }
        // Its cellar door (Scenery.doorOf): no land over its sill along its width or in its swing (doorSunk), its step
        // down to the land (doorFloats), none on water (doorWet)
        let doorSunk = -Infinity, doorFloats = -Infinity, doorWet = false;
        const door = c.door;
        if (door) {
            const f = game.Scenery.faces(c.foot.rect)[door.face];
            const half = door.width / 2 + door.jamb;
            for (let k = -half; k <= half + 1e-6; k += 0.1) {
                for (const d of [0.05, 0.15, 0.6, 0.9, 1.2]) {
                    const x = f.cx + f.ux * (door.u + k) + f.nx * d, z = f.cz + f.uz * (door.u + k) + f.nz * d;
                    const land = env.ground.tileHeight(x, z);
                    if (land === null) continue;
                    doorSunk = Math.max(doorSunk, land - door.sill - (d > 0.7 ? game.Scenery.DOOR.bank : 0));
                    if (d < 0.2) doorFloats = Math.max(doorFloats, Math.min(door.step, door.sill) - 0.15 - land);
                    if (d < 0.7 && env.scenery.wetAt(x, z)) doorWet = true;
                }
            }
        }
        // Its front door (Scenery.frontDoor): on the land (the land in front within STEPS.level of its sill and not over
        // it), or its steps' landing at its sill and their foot on the land (frontSunk, frontFloats)
        let frontSunk = -Infinity, frontFloats = -Infinity, front = null;
        if (c.front) {
            const S = game.Scenery.STEPS, [nx, nz] = c.front.facing, ux = -nz, uz = nx;
            const at = (d, k) => env.ground.tileHeight(c.front.x + nx * d + ux * k, c.front.z + nz * d + uz * k);
            const half = c.front.width / 2;
            if (c.steps && c.steps.blocked) front = 'none';
            else if (!c.steps || !c.steps.flight) {
                front = c.moved ? 'moved' : 'ground';
                if (!(c.steps && c.steps.unknown)) {
                    for (let k = -half; k <= half + 1e-6; k += 0.1) for (const d of [0.3, 0.6]) {
                        const land = at(d, k);
                        if (land === null) continue;
                        frontSunk = Math.max(frontSunk, land - c.front.y);
                        frontFloats = Math.max(frontFloats, c.front.y - S.level - land);
                    }
                } else front = 'unknown';
            } else {
                front = c.moved ? 'moved' : 'steps';
                // (in the flight's own frame: it runs straight out from the landing or along the wall)
                const st = c.steps, fl = st.flightFrame, sx = -fl.t[1], sz = fl.t[0];
                const on = (a, k) => env.ground.tileHeight(fl.origin[0] + fl.t[0] * a + sx * k, fl.origin[1] + fl.t[1] * a + sz * k);
                const end = st.n * st.run, footY = c.front.y - (st.n + 1) * st.rise;
                // (the foot: the highest land across the flight a hand's breadth past the last tread meets the last
                // riser's foot; the blocks go down past the lowest)
                let high = -Infinity;
                for (let k = -fl.w / 2; k <= fl.w / 2 + 1e-6; k += 0.1) {
                    const land = on(end + 0.15, k);
                    if (land !== null) high = Math.max(high, land);
                    for (let j = 1; j <= st.n; j++) {
                        const over = on((j - 0.5) * st.run, k);
                        if (over !== null) frontSunk = Math.max(frontSunk, over - (c.front.y - j * st.rise));
                    }
                }
                if (Number.isFinite(high)) {
                    frontSunk = Math.max(frontSunk, high - footY);
                    frontFloats = Math.max(frontFloats, footY - high);
                }
            }
        }
        // Its wagon door (the barn's, Scenery.wagonDoor): on the land, or its ramp's top falling from the sill with no land
        // over it and its end on the land, or a flight as a front door's (wagonSunk, wagonFloats)
        let wagonSunk = -Infinity, wagonFloats = -Infinity, wagon = null;
        if (c.wagon) {
            const S = game.Scenery.STEPS, w = c.wagon, [nx, nz] = w.facing, ux = -nz, uz = nx;
            const at = (d, k) => env.ground.tileHeight(w.x + nx * d + ux * k, w.z + nz * d + uz * k);
            if (c.ramp && c.ramp.ramp) {
                wagon = 'ramp';
                const rp = c.ramp, endY = w.y - rp.length * rp.grade;
                let high = -Infinity;
                for (let k = -rp.width / 2; k <= rp.width / 2 + 1e-6; k += 0.1) {
                    for (let d = 0.1; d < rp.length; d += 0.1) {
                        const land = at(d, k);
                        if (land !== null) wagonSunk = Math.max(wagonSunk, land - (w.y - d * rp.grade));
                    }
                    const land = at(rp.length, k);
                    if (land !== null) high = Math.max(high, land);
                }
                if (Number.isFinite(high)) wagonFloats = Math.max(wagonFloats, endY - high);
            } else if (c.wagonSteps && c.wagonSteps.flight) {
                wagon = 'steps';
                const st = c.wagonSteps, fl = st.flightFrame, sx = -fl.t[1], sz = fl.t[0];
                const on = (a, k) => env.ground.tileHeight(fl.origin[0] + fl.t[0] * a + sx * k, fl.origin[1] + fl.t[1] * a + sz * k);
                const footY = w.y - (st.n + 1) * st.rise;
                let high = -Infinity;
                for (let k = -fl.w / 2; k <= fl.w / 2 + 1e-6; k += 0.1) {
                    const land = on(st.n * st.run + 0.15, k);
                    if (land !== null) high = Math.max(high, land);
                }
                if (Number.isFinite(high)) {
                    wagonSunk = Math.max(wagonSunk, high - footY);
                    wagonFloats = Math.max(wagonFloats, footY - high);
                }
            } else if (!(c.ramp && c.ramp.unknown)) {
                wagon = 'ground';
                for (let k = -w.width / 2; k <= w.width / 2 + 1e-6; k += 0.1) for (const d of [0.3, 0.6]) {
                    const land = at(d, k);
                    if (land === null) continue;
                    wagonSunk = Math.max(wagonSunk, land - w.y);
                    wagonFloats = Math.max(wagonFloats, w.y - S.level - land);
                }
            } else wagon = 'unknown';
        }
        const r = v => Math.round(v * 100) / 100;
        const s = Math.round(env.route.project(c.x, c.z, null, {}).s);
        // (`footM`: how much footing shows, the plinth's foot over the lowest land under the walls)
        // (the front door's steps in the wagon door's, as far out from the wall as they: their faces in one plane)
        const clash = !!(c.steps && c.steps.flight && c.wagonSteps && c.wagonSteps.flight) && Math.abs(c.steps.landing - c.wagonSteps.landing) < 0.1
            && c.steps.rects.some(p => c.wagonSteps.rects.some(q => game.Scenery.rectsMeet(p, q)));
        rows.push({ clash, wagon, wagonSunkM: r(wagonSunk), wagonFloatM: r(wagonFloats), name: home.name, x: r(c.x), z: r(c.z), s, known, sunkM: r(sunk), floatM: r(floats), bare, ringM: r(ring), footM: r(Number.isFinite(low) ? Math.max(0, plinthFoot - low) : 0), door: door ? door.kind : null, window: !!(door && door.window), doorSunkM: r(doorSunk), doorFloatM: r(doorFloats), doorWet, front, frontSunkM: r(frontSunk), frontFloatM: r(frontFloats), steps: c.steps && c.steps.flight ? c.steps.n : 0 });
    };
    for (let s = env.startS; s <= env.endS + STEP_M / 2; s += STEP_M) {
        const p = env.route.sample(Math.min(s, env.endS), {});
        env.lastBike = { x: p.x, z: p.z };
        await env.streamer.settle({ x: p.x, z: p.z }, s);
        env.streamClockMs += 2 * WorldStreamer.DISPOSE_AFTER_MS;
        await env.streamer.settle({ x: p.x, z: p.z }, s);
        for (const held of env.scenery.perTile.values()) {
            for (const c of (held.candidates && held.candidates.houses) || []) {
                const key = `${c.home.name}|${c.x.toFixed(2)},${c.z.toFixed(2)}`;
                if (seen.has(key)) continue;
                seen.add(key);
                audit(c);
            }
        }
    }
    rows.leftOut = env.scenery.frontsLeftOut ? env.scenery.frontsLeftOut.size : 0;
    rows.unresolved = env.scenery.frontsUnresolved ? env.scenery.frontsUnresolved.size : 0;
    rows.access = !!env.ground.access;
    return rows;
}

function faults(rows) {
    return {
        sunk: rows.filter(r => r.sunkM > TOL_M),
        floats: rows.filter(r => r.floatM > TOL_M),
        bare: rows.filter(r => r.bare > 0),
        ring: rows.filter(r => r.ringM > TOL_M),
        doorSunk: rows.filter(r => r.door && r.doorSunkM > TOL_M),
        doorFloats: rows.filter(r => r.door && r.doorFloatM > TOL_M),
        doorWet: rows.filter(r => r.door && r.doorWet),
        frontSunk: rows.filter(r => r.front && r.frontSunkM > TOL_M),
        frontFloats: rows.filter(r => r.front && r.frontFloatM > TOL_M),
        frontNone: rows.filter(r => r.front === 'none'),
        stepsClash: rows.filter(r => r.clash),
        wagonSunk: rows.filter(r => r.wagon && r.wagonSunkM > TOL_M),
        wagonFloats: rows.filter(r => r.wagon && r.wagonFloatM > TOL_M)
    };
}

const list = (stage, kind, found) => found.map(r => `  ${stage} ${kind} ${r.name} at (${r.x}, ${r.z}) s ${r.s}: land over the plinth ${r.sunkM} m, foot over the land ${r.floatM} m, ${r.bare} of ${r.known} points with no footing, land ${r.ringM} m over the plinth within ${RING_M} m${r.door ? `; its ${r.door} door: land ${r.doorSunkM} m over its sill, its step ${r.doorFloatM} m over the land${r.doorWet ? ', on water' : ''}` : ''}${r.front ? `; its front door (${r.front}, ${r.steps} steps): land ${r.frontSunkM} m over its sill or a tread, ${r.frontFloatM} m under its sill or its foot` : ''}${r.wagon ? `; its wagon door (${r.wagon}): land ${r.wagonSunkM} m over it, ${r.wagonFloatM} m under it` : ''}`).join('\n');

function readInChild(stage) {
    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [SELF, stage], { stdio: ['ignore', 'pipe', 'pipe'] });
        let out = '', err = '';
        child.stdout.on('data', d => { out += d; });
        child.stderr.on('data', d => { err += d; });
        child.on('error', reject);
        child.on('close', code => {
            if (code !== 0) return reject(new Error(`reading ${stage} failed (exit ${code}):\n${err}`));
            try { const got = JSON.parse(out.trim().split('\n').pop()); resolve(Object.assign(got.rows, { leftOut: got.leftOut, unresolved: got.unresolved, access: got.access })); } catch (e) { reject(new Error(`reading ${stage}: no result in its output\n${out}\n${err}`)); }
        });
    });
}

if (worker) {
    // (exit once the whole result is written: a pipe takes a stage's thousand houses in several writes)
    readStage(worker).then(rows => { process.stdout.write(`${JSON.stringify({ rows, leftOut: rows.leftOut, unresolved: rows.unresolved, access: rows.access })}\n`, () => process.exit(0)); }, e => { console.error(e && e.stack ? e.stack : e); process.exit(1); });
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

    describe.each(stages)('the %s stage: every house on its plinth', (stage) => {
        let rows, found;
        beforeAll(async () => {
            rows = await results.get(stage).promise;
            found = faults(rows);
            const doors = kind => rows.filter(r => r.door === kind).length;
            const fronts = kind => rows.filter(r => r.front === kind).length;
            console.log(`house front doors ${stage}: ${fronts('ground')} on the ground, ${fronts('steps')} with steps, ${fronts('moved')} turned to another face, ${fronts('unknown')} not read, ${rows.leftOut} houses left out, ${rows.unresolved} doors on the import's side with no room for steps${rows.access ? ' (the folder has access data)' : ''}; most steps ${Math.max(0, ...rows.map(r => r.steps))}`);
            const wagons = kind => rows.filter(r => r.wagon === kind).length;
            console.log(`house wagon doors ${stage}: ${wagons('ground')} on the ground, ${wagons('ramp')} with a ramp, ${wagons('steps')} with steps`);
            console.log(`house doors ${stage}: ${doors('cellar')} cellar, ${doors('garage')} garage, ${rows.filter(r => r.window).length} windows of ${rows.length} houses`);
            console.log(`house footing ${stage}: ${rows.length} houses, ${Object.entries(found).map(([k, v]) => `${k} ${v.length}`).join(', ')}\n${Object.entries(found).map(([k, v]) => list(stage, k, v)).filter(Boolean).join('\n')}`);
            const bands = [[0, 0.6], [0.6, 1.5], [1.5, 3], [3, Infinity]].map(([a, b]) => rows.filter(r => r.footM >= a && r.footM < b).length);
            const worst = rows.slice().sort((a, b) => b.footM - a.footM).slice(0, 5).map(r => `${r.name} (${r.x}, ${r.z}) s ${r.s} ${r.footM} m`).join('; ');
            console.log(`house footing bands ${stage}: footing shown <0.6 / 0.6-1.5 / 1.5-3 / >3 m: ${bands.join(' / ')}; worst ${worst}`);
        }, 3600000);

        test('its houses were read', () => {
            expect(rows.every(r => r.known > 0)).toBe(true);
        });

        test.each(['sunk', 'floats', 'bare', 'ring', 'doorSunk', 'doorFloats', 'doorWet', 'frontSunk', 'frontFloats', 'frontNone', 'stepsClash', 'wagonSunk', 'wagonFloats'])('no house %s (the table may only shrink)', (kind) => {
            const allowed = (KNOWN[stage] || {})[kind] || 0;
            if (found[kind].length !== allowed) {
                throw new Error(`${stage}: ${found[kind].length} houses ${kind} (the table holds ${allowed}; it may only shrink, so bring it down to what is left)\n${list(stage, kind, found[kind])}`);
            }
            expect(found[kind].length).toBe(allowed);
        });
    });
}
