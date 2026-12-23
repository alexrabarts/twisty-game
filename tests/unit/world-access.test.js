/**
 * @jest-environment node
 */
// The ways to the buildings (tools/world/access.mjs, js/world/access.js; .agent/system/world.md, "Every building has a
// way to it"). The owner: "we need to make sure that all buildings have some connection to the nearest road ... if
// there is a garage in the apron then it needs a path to that as well as the front door."
//   - the importer is deterministic and keeps its rules on the mini fixture
//   - every building the game draws is reached (by a road at its door or by a path made), each left out with why
//   - no path is steeper than its kind's grade, and none runs through a building, a wall, a drop or water
//   - the land meets each path: no land over its ribbon or verge, none far under its edge
//   - the physics rides the bed: the ground under a path is its bed, ridden as a road, with the track's surface
//   - a garage door is named only where a drive reaches its sill or a road passes it
// Every shipped folder is read the same way: its access.json where the manifest names one, else the file made here
// from the folder (without the mapped ways, which only make a path cheaper where the map has one). KNOWN holds the
// places that fail today and may only shrink.
import { describe, test, expect, beforeAll } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { decodeWorld } from '../../tools/world/encode.mjs';
import { buildAccess, decodeAccess, accessBytes, accessFiles, readAccess, landHeight, ACCESS, ACCESS_FILE, MODELS, doorSides } from '../../tools/world/access.mjs';

const game = loadGame(undefined, []);
const { THREE, WorldEnvironment, WorldAccess, AccessWorld, WorldData, TerrainMesh } = game;
const ROOT = path.resolve(new URL('../..', import.meta.url).pathname);
const MINI = 'tests/fixtures/world/mini/';
const NOT_DRAWN = /^not drawn/;

// The access of a folder: its own file where the manifest names one, else made from the folder
function accessOf(base) {
    const dir = path.join(ROOT, base);
    return readAccess(dir) || buildAccess({ world: decodeWorld(dir) }).access;
}

// A world whose manifest names `access` (served beside the folder's own files)
async function loadWith(id, base, access) {
    const scene = new THREE.Scene();
    const disk = diskFetch().fetchFn;
    const serve = text => { const bytes = new TextEncoder().encode(text); return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer }; };
    const fetchFn = async (url) => {
        if (access && url === `${base}manifest.json`) {
            const manifest = JSON.parse(new TextDecoder().decode(await (await disk(url)).arrayBuffer()));
            manifest.access = { file: ACCESS_FILE };
            return serve(JSON.stringify(manifest));
        }
        if (access && url === `${base}${ACCESS_FILE}`) return serve(JSON.stringify(access));
        return disk(url);
    };
    return WorldEnvironment.load(scene, { id, search: `?worldData=${base}`, fetchFn, models: null, digest: async () => '0' });
}

// Every tile a path crosses, held (and shaped as it is decoded)
async function holdTiles(env) {
    const keys = new Set(), m = WorldData.TILE_M;
    for (const p of env.access.access.paths) for (let i = 0; i < p.n; i++) for (const dx of [-12, 0, 12]) for (const dz of [-12, 0, 12]) keys.add(`${Math.floor((p.x[i] + dx) / m)},${Math.floor((p.z[i] + dz) / m)}`);
    await Promise.all([...keys].map(k => env.data.ensureTile(k).catch(() => null)));
}

// Points along a path every `step` metres: {x, z, y, lx, lz} (lx, lz: the unit to its left)
function along(p, step) {
    const out = [];
    const total = p.s[p.n - 1];
    let i = 0;
    for (let s = 0; s <= total + 1e-6; s += step) {
        while (i < p.n - 2 && p.s[i + 1] < s) i++;
        const run = p.s[i + 1] - p.s[i], t = run > 0 ? Math.min(1, (s - p.s[i]) / run) : 0;
        const len = Math.hypot(p.x[i + 1] - p.x[i], p.z[i + 1] - p.z[i]) || 1;
        out.push({ s, x: p.x[i] + (p.x[i + 1] - p.x[i]) * t, z: p.z[i] + (p.z[i + 1] - p.z[i]) * t, y: p.y[i] + (p.y[i + 1] - p.y[i]) * t, lx: (p.z[i + 1] - p.z[i]) / len, lz: -(p.x[i + 1] - p.x[i]) / len });
    }
    return out;
}

const zoneAt = (env, x, z) => {
    const m = WorldData.TILE_M, tile = env.data.tile(`${Math.floor(x / m)},${Math.floor(z / m)}`);
    if (!tile) return -1;
    const i = Math.round((x - tile.tx * m) / 8), j = Math.round((z - tile.tz * m) / 8);
    return tile.zones[j * 65 + i];
};
// (a node of the land's triangle under (x, z) the importer gave a road, a wall, a drop or water: the land there is not
// the path's to move)
const fixedNear = (env, x, z) => {
    const m = WorldData.TILE_M, tile = env.data.tile(`${Math.floor(x / m)},${Math.floor(z / m)}`);
    if (!tile) return true;
    const u = (x - tile.tx * m) / 8, v = (z - tile.tz * m) / 8, i = Math.min(63, Math.floor(u)), j = Math.min(63, Math.floor(v));
    const tri = u - i + (v - j) <= 1 ? [[i, j], [i + 1, j], [i, j + 1]] : [[i + 1, j + 1], [i, j + 1], [i + 1, j]];
    return tri.some(([a, b]) => [1, 3, 4, 5].includes(tile.zones[b * 65 + a]));
};

describe('the importer on the mini fixture', () => {
    let world, made;
    beforeAll(() => {
        world = decodeWorld(path.join(ROOT, MINI));
        made = buildAccess({ world });
    });

    test('is deterministic: the same folder gives the same bytes', () => {
        const again = buildAccess({ world: decodeWorld(path.join(ROOT, MINI)) });
        expect(accessBytes(again.access).equals(accessBytes(made.access))).toBe(true);
    });

    test('names every building but a wall, and reaches each one drawn', () => {
        const kept = world.buildings.map((b, i) => [b, i]).filter(([b]) => b.kind !== 4).map(([, i]) => i);
        expect(made.access.buildings.map(r => r.b)).toEqual(kept);
        for (const r of made.access.buildings) {
            if (r.reach === 'none') expect(r.why).toMatch(NOT_DRAWN);
            else if (r.reach === 'attached') expect(made.access.buildings.some(h => h.b === r.via && h.reach !== 'none')).toBe(true);
            else expect(r.door).not.toBeNull();
        }
        expect(made.access.paths.length).toBeGreaterThan(0);
    });

    test('puts each front door on a side the model drawn there turns its front to', () => {
        // (the models' footprints as the game reads them: the mesh's bounds at the node's scale)
        const glb = fs.readFileSync(path.join(ROOT, 'assets/village/houses.glb')), json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)));
        const sizes = name => json.nodes.filter(n => n.mesh !== undefined && new RegExp(`^${name}_[a-z]+$`).test(n.name)).sort((p, q) => p.name.localeCompare(q.name)).map(n => {
            const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
            for (const prim of json.meshes[n.mesh].primitives) { const a = json.accessors[prim.attributes.POSITION]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], a.min[k]); hi[k] = Math.max(hi[k], a.max[k]); } }
            const unit = n.scale ? n.scale[0] : 1;
            return [(hi[0] - lo[0]) * unit, (hi[2] - lo[2]) * unit];
        });
        for (const [set, name] of [['houses', 'house'], ['sheds', 'shed']]) {
            const want = sizes(name).sort((p, q) => p[0] - q[0] || p[1] - q[1]), have = [...MODELS[set].sizes].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
            expect(have.length).toBe(want.length);
            have.forEach((h, k) => { expect(h[0]).toBeCloseTo(want[k][0], 1); expect(h[1]).toBeCloseTo(want[k][1], 1); });
        }
        const S = game.Scenery;
        expect([MODELS.houses.low, MODELS.houses.high, MODELS.sheds.low, MODELS.sheds.high]).toEqual([S.HOUSE_SCALE_MIN, S.HOUSE_SCALE_MAX, S.SHED_SCALE_MIN, S.SHED_SCALE_MAX]);
        // Every model Scenery.housePose may draw a building with door as: its front faces the door
        const sheds = MODELS.sheds.sizes.map(size => ({ footprint: { size, centre: [0, 0] } }));
        const self = { plain: () => ({ houses: [{ plain: true }], walls: [{}] }), models: { sheds } };
        const turnOf = a => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        let doors = 0, fallback = 0;
        for (const r of made.access.buildings) {
            if (!r.door) continue;
            const b = { ...world.buildings[r.b], facing: r.door.facing };
            if (!doorSides(b)[r.door.side]) { fallback++; continue; }
            for (const size of MODELS.houses.sizes) {
                for (const shed of [0, 1]) {
                    self.models.sheds = [sheds[shed]];
                    const pose = S.prototype.housePose.call(self, b, { footprint: { size, centre: [0, 0] } });
                    if (pose.home.plain) continue;
                    const off = turnOf(pose.turn - (r.door.facing - Math.PI));
                    // (the record's facing is rounded to the centiradian)
                    expect(Math.min(off, 2 * Math.PI - off)).toBeLessThan(0.006);
                }
            }
            doors++;
        }
        expect(doors).toBeGreaterThan(0);
        // (a door off those sides only where no side the models can face finds a way)
        expect(fallback).toBe(0);
    });

    test('no file of it passes 256 KB, and its files read back as made', () => {
        const files = accessFiles(made.access);
        for (const v of files.values()) expect(accessBytes(v).length).toBeLessThan(256 * 1024);
        const parts = [...files.values()];
        expect(parts.flatMap(p => p.paths || []).sort((a, b) => a.id - b.id)).toEqual(made.access.paths);
    });

    test('a path starts at its door and ends on a road or another path', () => {
        const access = decodeAccess(made.access);
        for (const p of access.paths) {
            const rec = access.buildings.find(r => r.b === p.from.b);
            const door = p.from.door === 'garage' ? rec.garage : rec.door;
            expect(Math.hypot(p.x[0] - door.x, p.z[0] - door.z)).toBeLessThan(0.01);
            expect(p.to.edge !== undefined || p.to.path !== undefined || p.to.paved).toBe(true);
        }
    });
});

// The faults of a folder's paths, with the counts that fail today (KNOWN: may only shrink)
const FOLDERS = { 'world/': 'tremola', 'worlds/airolo/': 'airolo-lookout', 'worlds/gotthard/': 'gotthard-north', 'worlds/susten/': 'andermatt-goeschenen', 'worlds/haslital/': 'gadmen-innertkirchen' };
const KNOWN = {
    'world/': { none: 5, blocked: 1, over: 0, gap: 0, ground: 0 },
    'worlds/airolo/': { none: 8, blocked: 0, over: 0, gap: 0, ground: 0 },
    'worlds/gotthard/': { none: 3, blocked: 0, over: 0, gap: 0, ground: 0 },
    'worlds/susten/': { none: 25, blocked: 2, over: 0, gap: 0, ground: 0 },
    'worlds/haslital/': { none: 28, blocked: 1, over: 0, gap: 0, ground: 0 }
};

describe.each(Object.entries(FOLDERS))('the ways to the buildings of %s', (base, id) => {
    let json, access, env, world;
    beforeAll(async () => {
        json = accessOf(base);
        access = decodeAccess(json);
        world = decodeWorld(path.join(ROOT, base));
        env = await loadWith(id, base, json);
        await holdTiles(env);
    }, 240000);

    test('every building the game draws is reached', () => {
        const byStage = {};
        for (const r of json.buildings) {
            const st = byStage[r.reach] || (byStage[r.reach] = 0);
            byStage[r.reach] = st + 1;
        }
        const left = json.buildings.filter(r => r.reach === 'none' && !NOT_DRAWN.test(r.why));
        // (each one left says why, and where: its building's place)
        const list = left.map(r => `${r.b} (${Math.round(world.buildings[r.b].x)}, ${Math.round(world.buildings[r.b].z)}): ${r.why}`);
        if (left.length !== KNOWN[base].none) console.log(`${base}: ${JSON.stringify(byStage)}; ${left.length} left out:\n${list.join('\n')}`);
        expect(left.length).toBeLessThanOrEqual(KNOWN[base].none);
        for (const r of json.buildings) if (r.reach === 'path') expect(access.paths[r.door.path].from.b).toBe(r.b);
    });

    test('each house of the game has its own record: its door stands at its own wall', () => {
        let doors = 0;
        const off = [];
        for (const b of env.data.buildings) {
            if (!b.access || !b.access.door) continue;
            doors++;
            if (Math.hypot(b.access.door.x - b.x, b.access.door.z - b.z) > Math.hypot(b.w, b.d) / 2 + ACCESS.yardMaxM + 1) off.push(b.index);
        }
        expect(doors).toBeGreaterThan(0);
        expect(off).toEqual([]);
    });

    test('no path is steeper than its kind\'s grade over any metre', () => {
        let worst = { over: 0 };
        for (const p of env.access.access.paths) {
            const cap = json.kinds[p.kind].grade;
            const pts = along(p, 1);
            for (let k = 1; k < pts.length; k++) {
                const over = Math.abs(pts[k].y - pts[k - 1].y) / (pts[k].s - pts[k - 1].s) - cap;
                if (over > worst.over) worst = { over, path: p.id, s: pts[k].s };
            }
        }
        expect(worst.over).toBeLessThan(0.02);
    });

    test('no path runs through a building, a wall, a drop or water', () => {
        const faults = [];
        for (const p of env.access.access.paths) {
            for (const pt of along(p, 0.5)) {
                // (past its first metre: a path starts at its own building's door)
                if (pt.s < 1) continue;
                const b = world.buildings.findIndex(h => {
                    const fx = Math.sin(h.heading), fz = Math.cos(h.heading), dx = pt.x - h.x, dz = pt.z - h.z;
                    return Math.abs(dx * fx + dz * fz) < h.d / 2 && Math.abs(dx * fz - dz * fx) < h.w / 2;
                });
                const road = env.access.access.paths[p.id].to.edge !== undefined && pt.s > p.s[p.n - 1] - 4;
                const zone = zoneAt(env, pt.x, pt.z);
                if (b >= 0 || (!road && (zone === 3 || zone === 4 || zone === 5))) { faults.push(`${p.id}@${Math.round(pt.s)}: ${b >= 0 ? `building ${b}` : `zone ${zone}`}`); break; }
            }
        }
        if (faults.length !== KNOWN[base].blocked) console.log(`${base} paths through (${faults.length}): ${faults.slice(0, 30).join(', ')}`);
        expect(faults.length).toBeLessThanOrEqual(KNOWN[base].blocked);
    });

    test('the land meets each path: none over it, and each side closed down to it', () => {
        const over = [], gap = [];
        // (over: land over the ribbon as drawn, LIFT_M over the bed)
        const m = WorldData.TILE_M;
        const land = (x, z) => { const key = `${Math.floor(x / m)},${Math.floor(z / m)}`; const tile = env.data.tile(key); return tile ? TerrainMesh.heightAt(tile, x, z, env.cutsOf(key)) : null; };
        for (const p of env.access.access.paths) {
            // (across the carriageway: the verge fades into the land over it)
            let o = false;
            for (const pt of along(p, 1)) {
                for (const u of [-p.half, -p.half / 2, 0, p.half / 2, p.half]) {
                    if (fixedNear(env, pt.x + pt.lx * u, pt.z + pt.lz * u)) continue;
                    const y = land(pt.x + pt.lx * u, pt.z + pt.lz * u);
                    if (y === null) continue;
                    if (!o && y > pt.y + WorldAccess.LIFT_M) { over.push(`${p.id}@${Math.round(pt.s)}`); o = true; }
                }
            }
        }
        // Every row's sides closed down to the land as drawn: a bank whose foot is in the land, or a face down to it
        // (AccessWorld.closure; the land under a carriageway on a steep side can lie well under it: the 8 m triangles
        // cannot follow a way's edge across a slope, and the bank or the face hides the gap)
        for (const p of env.access.access.paths) {
            for (const row of AccessWorld.rowsOf(p)) {
                for (const sign of [-1, 1]) {
                    const c = AccessWorld.closure(row, sign, env.access.landAt);
                    const [x, , z] = c.kind === 'wall' ? c.top : c.foot;
                    const y = env.access.landAt(x, z);
                    if (y !== null && y < c.foot[1] - 0.01) { gap.push(`${p.id}@${Math.round(row.s)}`); break; }
                }
            }
        }
        if (over.length !== KNOWN[base].over || gap.length !== KNOWN[base].gap) console.log(`${base} land over (${over.length}): ${over.slice(0, 30).join(', ')}; under the edge (${gap.length}): ${gap.slice(0, 30).join(', ')}`);
        expect(over.length).toBeLessThanOrEqual(KNOWN[base].over);
        expect(gap.length).toBeLessThanOrEqual(KNOWN[base].gap);
    });

    // The road's height went on over the land for ever past the ride's last point: 27 m over the valley at the Gotthard's lookout
    test('past the ride\'s ends the ground is the land', () => {
        const points = env.route.points, n = points.length;
        for (const [a, b] of [[points[1], points[0]], [points[n - 2], points[n - 1]]]) {
            const len = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / len, uz = (b.z - a.z) / len;
            for (let d = 20; d <= 120; d += 5) {
                const x = b.x + ux * d, z = b.z + uz * d, land = env.ground.tileHeight(x, z), loc = env.ground.locate(x, z, null, {});
                // (another road's ribbon, or the ride itself come round again, is the ground there)
                if (land === null || env.ground.sideRoadY(x, z) !== null || Math.abs(loc.along) < d - 5) continue;
                expect(Math.abs(env.ground.groundY(x, z) - land)).toBeLessThan(0.3);
            }
        }
    });

    test('the physics rides the bed as a road, on the track\'s surface', () => {
        const faults = [];
        let tracks = 0;
        for (const p of env.access.access.paths) {
            for (const pt of along(p, 5)) {
                if (fixedNear(env, pt.x, pt.z) || pt.s < 2 || pt.s > p.s[p.n - 1] - 3) continue;
                // (where two ribbons lie on each other the higher is drawn, and ridden)
                const y = env.ground.groundY(pt.x, pt.z), bed = env.access.access.bedAt(pt.x, pt.z);
                if (Math.abs(y - bed) > 0.05 || bed < pt.y - 0.01) { faults.push(`${p.id}@${Math.round(pt.s)}: ${(y - pt.y).toFixed(2)}`); break; }
                expect(env.ground.kindAt(pt.x, pt.z)).toBe('road');
                // (the surface of the ribbon on top there: where a drive lies over a track's edge, the drive's)
                const surface = env.ground.surfaceAt(pt.x, pt.z, pt.y), top = env.access.access.pathAt(pt.x, pt.z, 0.3);
                const want = top.p.surface === 'asphalt' ? null : top.p.surface;
                if ((surface && surface.name) !== want) { faults.push(`${p.id}@${Math.round(pt.s)}: ${surface && surface.name} for ${want}`); break; }
                if (want) tracks++;
            }
        }
        if (faults.length !== KNOWN[base].ground) console.log(`${base} ground off the bed (${faults.length}): ${faults.slice(0, 30).join(', ')}`);
        expect(faults.length).toBeLessThanOrEqual(KNOWN[base].ground);
        expect(tracks).toBeGreaterThan(0);
    });

    test('a garage is named reached only where a drive or a road reaches its sill', () => {
        for (const r of json.buildings) {
            if (!r.garage) continue;
            expect(r.garage.plinthM).toBeGreaterThanOrEqual(ACCESS.garageMinM);
            if (r.garage.reach === 'path') {
                const p = access.paths[r.garage.path];
                expect(p.kind).toBe('drive');
                expect(p.from).toEqual({ b: r.b, door: 'garage' });
                expect(Math.abs(p.y[0] - r.garage.y)).toBeLessThan(ACCESS.grade.drive * 3);
            }
        }
    });

    test('the ribbons round a village are one mesh within its share', () => {
        const rec = json.buildings.find(r => r.reach === 'path');
        env.access.settle({ x: rec.door.x, z: rec.door.z });
        expect(env.access.mesh).not.toBeNull();
        expect(env.access.group.children.map(m => m.name).filter(n => n !== 'access-walls').sort()).toEqual(['access-banks', 'access-paths']);
        expect(env.access.triangles).toBeGreaterThan(0);
        expect(env.access.triangles).toBeLessThan(40000);
        expect(env.counts().triangles).toBeGreaterThan(env.access.triangles);
    });
});

describe('a folder with no access file', () => {
    test('has no paths and its land is untouched', async () => {
        const env = await loadWith('mini-1', MINI, null);
        expect(env.access).toBeNull();
        expect(env.ground.access).toBeUndefined();
    });
});

// (the land read the importer's way and the runtime's agree off every path)
test('the importer reads the land on the triangles the game draws', () => {
    const world = decodeWorld(path.join(ROOT, MINI));
    const [key, tile] = [...world.tiles.entries()][0];
    const [tx, tz] = key.split(',').map(Number);
    for (const [u, v] of [[3.3, 5.1], [100.7, 33.2], [250, 511]]) {
        const x = tx * 512 + u, z = tz * 512 + v;
        expect(landHeight(world.tiles, x, z)).toBeCloseTo(TerrainMesh.heightAt({ ...tile, tx, tz }, x, z, null), 4);
    }
});
