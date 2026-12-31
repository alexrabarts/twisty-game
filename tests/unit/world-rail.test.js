/**
 * @jest-environment node
 */
// The railways (js/world/rail.js, railmesh.js, railtrains.js, railworld.js; tools/world/rail.mjs; .agent/system/world.md,
// "The railways"). The owner: "I want to add trains and stations".
//   - the importer is deterministic and keeps its rules on the mini fixture (tools/world/rail-synthetic.mjs: a level
//     crossing on the ride, a tunnel, a bridge with its piers, a rack section, two stations with platforms and buildings)
//   - the land meets the track bed: no land over the ballast's top across the bed, no gap under the bed's edge deeper
//     than its skirt, no land over a bridge's soffit, the land cut to the tubes' boxes in a tunnel near its portal
//   - no track runs through a road's band (a level crossing or a side road's paving aside), a house (the buildings the
//     tracks run through are sheds), a road's tube or a junction's disc
//   - the trains follow their line (every car on it, its cars a car's length apart), stand at each station for the
//     dwell, keep to the rack's speed on a rack
//   - a folder with no rail file has no railways and its land is untouched
// Every folder with a rail file is read the same way; KNOWN holds the places that fail today and may only shrink.
import { describe, test, expect, beforeAll } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { decodeWorld } from '../../tools/world/encode.mjs';
import { buildRail, writeRail, railBytes, RAIL, RAIL_FLAG } from '../../tools/world/rail.mjs';
import { syntheticRailRows } from '../../tools/world/rail-synthetic.mjs';

const game = loadGame(undefined, []);
const { THREE, WorldEnvironment, WorldRail, RailMesh, TerrainMesh, WorldData } = game;
const MINI = 'tests/fixtures/world/mini/';
const ROOT = path.resolve(new URL('../..', import.meta.url).pathname);

// The fixture's rail, made the same way twice
let mini, again;
beforeAll(() => {
    const world = decodeWorld(path.join(ROOT, MINI));
    mini = buildRail({ world, ...syntheticRailRows(world) });
    again = buildRail({ world: decodeWorld(path.join(ROOT, MINI)), ...syntheticRailRows(world) });
});

// The streamer class (the land's level-of-detail rings)
const WorldStreamerOf = g => g.WorldStreamer;

// A world whose manifest names `rail` (the fixture with its made-up rail, served beside its own files)
async function loadWith(id, base, rail) {
    const scene = new THREE.Scene();
    const disk = diskFetch().fetchFn;
    const fetchFn = async (url) => {
        if (rail && url === `${base}manifest.json`) {
            const manifest = JSON.parse(new TextDecoder().decode(await (await disk(url)).arrayBuffer()));
            manifest.rail = { file: 'rail.json' };
            const bytes = new TextEncoder().encode(JSON.stringify(manifest));
            return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer };
        }
        if (rail && url === `${base}rail.json`) {
            const bytes = new TextEncoder().encode(JSON.stringify(rail));
            return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer };
        }
        return disk(url);
    };
    const env = await WorldEnvironment.load(scene, { id, search: `?worldData=${base}`, fetchFn, models: null, digest: async () => '0' });
    return env;
}

// Every tile the railways cross, held (and shaped as it is decoded)
async function holdTiles(env) {
    const keys = new Set(), m = WorldData.TILE_M;
    for (const pc of env.rail.rail.pieces) for (let i = 0; i < pc.n; i++) for (const dx of [-24, 0, 24]) for (const dz of [-24, 0, 24]) keys.add(`${Math.floor((pc.x[i] + dx) / m)},${Math.floor((pc.z[i] + dz) / m)}`);
    await Promise.all([...keys].map(k => env.data.ensureTile(k).catch(() => null)));
}

// The drawn land at (x, z) (the tile's land, cut to the walls), or null off the tiles held
function landAt(env, x, z) {
    const m = WorldData.TILE_M, key = `${Math.floor(x / m)},${Math.floor(z / m)}`;
    const tile = env.data.tile(key);
    return tile ? TerrainMesh.heightAt(tile, x, z, env.cutsOf(key)) : null;
}

// The places the land does not meet the bed: `over` (land over the ballast's top across the bed), `gap` (land at the
// bed's edge deeper under the formation than the bed's embankment reaches, RailMesh.EMBANK_M), `deck` (land over a bridge's soffit), `tube`
// (a tunnel's track near its portal with no box round it). A sample next to a road's band or a level crossing is the
// road's: its land is the road's
function bedFaults(env) {
    const rail = env.rail.rail, F = WorldRail.FLAG, out = { over: [], gap: [], deck: [], tube: [] };
    const zoneAt = (x, z) => {
        const m = WorldData.TILE_M, tile = env.data.tile(`${Math.floor(x / m)},${Math.floor(z / m)}`);
        if (!tile) return -1;
        const i = Math.round((x - tile.tx * m) / 8), j = Math.round((z - tile.tz * m) / 8);
        return tile.zones[j * 65 + i];
    };
    for (const pc of rail.pieces) {
        for (let i = 0; i + 1 < pc.n; i++) {
            const f = pc.f[i];
            for (const t of [0.25, 0.75]) {
                const fr = RailMesh.frame(pc, i, t);
                const here = `${pc.id}:${Math.round(pc.s[i] + (pc.s[i + 1] - pc.s[i]) * t)}`;
                if (f & F.tunnel) {
                    // (a tunnel's segment within PORTAL_BOX_M of a portal has its box: the land is cut to it)
                    const sHere = pc.s[i] + (pc.s[i + 1] - pc.s[i]) * t;
                    const tubeAt = k => k >= 0 && k < pc.n - 1 && (pc.f[k] & (F.tunnel | F.gallery)) !== 0;
                    let near = false;
                    for (let k = Math.max(1, i - 6); k <= Math.min(pc.n - 2, i + 6); k++) if (tubeAt(k) !== tubeAt(k - 1) && Math.abs(pc.s[k] - pc.s[i]) < WorldRail.PORTAL_BOX_M - 6) near = true;
                    if (near && sHere >= 0) {
                        const m = WorldData.TILE_M, key = `${Math.floor(fr.x / m)},${Math.floor(fr.z / m)}`;
                        if (env.data.tile(key) && !TerrainMesh.inTube(env.tubesNear(key), fr.x, fr.y + 1, fr.z)) out.tube.push(here);
                    }
                    continue;
                }
                if (f & F.crossing) continue;
                // (in front of a portal the land is cut to the mouth's box, as at a road's tube)
                const key = `${Math.floor(fr.x / WorldData.TILE_M)},${Math.floor(fr.z / WorldData.TILE_M)}`;
                if (TerrainMesh.inTube(env.sideTubes.get('rail') || [], fr.x, fr.y + 0.5, fr.z)) continue;
                const half = WorldRail.bedHalf(pc, i), top = pc.section.topHalf;
                const form = pc.formation[i] + (pc.formation[i + 1] - pc.formation[i]) * t;
                // (a road's ground beside the bed is the road's: a node of its band, its wall or its drop)
                const roads = [-half, 0, half].some(u => { const z = zoneAt(fr.x + fr.rx * u, fr.z + fr.rz * u); return z > 0 && z !== 2; });
                if (roads) continue;
                if (f & F.bridge) {
                    // (within the abutment's reach of a bridge's end the land meets the abutment, not the soffit)
                    const s = pc.s[i] + (pc.s[i + 1] - pc.s[i]) * t;
                    let a = i, b = i;
                    while (a > 0 && pc.f[a - 1] & F.bridge) a--;
                    while (b < pc.n - 1 && pc.f[b] & F.bridge) b++;
                    if (s - pc.s[a] < RailMesh.ABUTMENT_M + 1 || pc.s[b] - s < RailMesh.ABUTMENT_M + 1) continue;
                    const land = landAt(env, fr.x, fr.z);
                    if (land !== null && land > fr.y - WorldRail.DECK_M) out.deck.push(here);
                    continue;
                }
                for (const u of [-top, 0, top]) {
                    const land = landAt(env, fr.x + fr.rx * u, fr.z + fr.rz * u);
                    if (land !== null && land > fr.y + pc.section.ballastY + 0.02) { out.over.push(here); break; }
                }
                for (const u of [-half, half]) {
                    const land = landAt(env, fr.x + fr.rx * u, fr.z + fr.rz * u);
                    if (land !== null && land < fr.y + form - RailMesh.EMBANK_M) { out.gap.push(here); break; }
                }
            }
        }
    }
    return out;
}

// The land drawn inside a rail tube's box (the rail's own: WorldRail.tubeSegments): each tile's land at full detail is
// built as the game builds it (cut to the boxes, TerrainMesh.tubeClip), and every point of each box's floor, every
// metre along and every half metre across, is read: a triangle of land over it between 0.3 m over the floor and 0.3 m
// under the roof is land in the tube (`inside`, as tests/helpers/world-tunnels.js reads a road's tube)
function tubeFaults(env) {
    const out = [], m = WorldData.TILE_M, built = new Map();
    const trianglesOf = key => {
        if (built.has(key)) return built.get(key);
        if (!env.data.tile(key)) { built.set(key, null); return null; }
        env.buildTile(key, 0);
        const mesh = env.tileMeshes.get(key).mesh;
        const pos = mesh.geometry.attributes.position, index = mesh.geometry.index, tris = [], hash = new Map();
        for (let i = 0; i + 2 < (index ? index.count : pos.count); i += 3) {
            const t = [0, 1, 2].map(k => { const n = index ? index.getX(i + k) : i + k; return [pos.getX(n), pos.getY(n), pos.getZ(n)]; });
            const ref = tris.push(t) - 1;
            for (let cx = Math.floor(Math.min(t[0][0], t[1][0], t[2][0]) / 4); cx <= Math.floor(Math.max(t[0][0], t[1][0], t[2][0]) / 4); cx++) for (let cz = Math.floor(Math.min(t[0][2], t[1][2], t[2][2]) / 4); cz <= Math.floor(Math.max(t[0][2], t[1][2], t[2][2]) / 4); cz++) (hash.get(`${cx},${cz}`) || hash.set(`${cx},${cz}`, []).get(`${cx},${cz}`)).push(ref);
        }
        const grid = { tris, hash };
        built.set(key, grid);
        return grid;
    };
    const ys = (grid, x, z) => {
        const found = [];
        for (const ref of grid.hash.get(`${Math.floor(x / 4)},${Math.floor(z / 4)}`) || []) {
            const [a, b, c] = grid.tris[ref];
            const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
            if (Math.abs(d) < 1e-9) continue;
            const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d, w = 1 - u - v;
            if (u < -1e-9 || v < -1e-9 || w < -1e-9) continue;
            found.push(u * a[1] + v * b[1] + w * c[1]);
        }
        return found;
    };
    for (const seg of env.rail.rail.tubeSegments()) {
        if (seg.mouth) continue;
        const [la, ra, rb, lb] = [seg.la, seg.ra, seg.rb, seg.lb];
        const len = Math.hypot(lb[0] - la[0], lb[2] - la[2]), wide = Math.hypot(ra[0] - la[0], ra[2] - la[2]);
        for (let a = 0.25; a < len; a += 1) for (let b = 0.5; b < wide - 0.25; b += 0.5) {
            const t = a / len, u = b / wide;
            const x = la[0] + (lb[0] - la[0]) * t + ((ra[0] - la[0]) + ((rb[0] - lb[0]) - (ra[0] - la[0])) * t) * u;
            const z = la[2] + (lb[2] - la[2]) * t + ((ra[2] - la[2]) + ((rb[2] - lb[2]) - (ra[2] - la[2])) * t) * u;
            const floor = la[1] + (lb[1] - la[1]) * t;
            const grid = trianglesOf(`${Math.floor(x / m)},${Math.floor(z / m)}`);
            if (!grid) continue;
            if (ys(grid, x, z).some(y => y > floor + 0.3 && y < floor + seg.roof - 0.3)) { out.push(`${Math.round(x)},${Math.round(z)}`); break; }
        }
    }
    return out;
}

// Where the physics does not stand on the drawn ballast: the railway's mesh is built round each station (RailMesh, the
// near level within DETAIL_M), and across every open segment within 50 m of it (its middle, the ballast's top either
// side, the shoulders' middles) the drawn bed's top (its highest triangle there no higher than the ballast's top: not
// a sleeper or a rail) is read against the physics' ground (WorldGround.tileHeight). More than 0.1 m apart is a fault
function ballastFaults(env) {
    const out = [], rail = env.rail.rail, F = WorldRail.FLAG;
    for (const st of rail.stations) {
        const draw = new RailMesh(rail, { landAt: (x, z) => env.rail.landAt(x, z), sheds: env.rail.sheds, crossings: env.rail.crossings });
        const built = draw.build(st.x, st.z), p = built.positions.concat(built.track.positions), hash = new Map();
        for (let t = 0; t < p.length; t += 9) {
            const xs = [p[t], p[t + 3], p[t + 6]], zs = [p[t + 2], p[t + 5], p[t + 8]];
            for (let cx = Math.floor(Math.min(...xs) / 2); cx <= Math.floor(Math.max(...xs) / 2); cx++) for (let cz = Math.floor(Math.min(...zs) / 2); cz <= Math.floor(Math.max(...zs) / 2); cz++) (hash.get(`${cx},${cz}`) || hash.set(`${cx},${cz}`, []).get(`${cx},${cz}`)).push(t);
        }
        const drawnAt = (x, z, cap) => {
            let best = null;
            for (const t of hash.get(`${Math.floor(x / 2)},${Math.floor(z / 2)}`) || []) {
                const a = [p[t], p[t + 1], p[t + 2]], b = [p[t + 3], p[t + 4], p[t + 5]], c = [p[t + 6], p[t + 7], p[t + 8]];
                const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
                if (Math.abs(d) < 1e-9) continue;
                const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d, w = 1 - u - v;
                if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
                const y = u * a[1] + v * b[1] + w * c[1];
                if (y <= cap && (best === null || y > best)) best = y;
            }
            return best;
        };
        for (const pc of rail.pieces) {
            for (let i = 0; i + 1 < pc.n; i++) {
                if (pc.f[i] & (F.tunnel | F.crossing | F.bridge)) continue;
                if (Math.hypot(pc.x[i] - st.x, pc.z[i] - st.z) > 50) continue;
                const fr = RailMesh.frame(pc, i, 0.5), top = pc.section.topHalf, half = WorldRail.bedHalf(pc, i);
                for (const u of [0, -top * 0.8, top * 0.8, -(top + half) / 2, (top + half) / 2]) {
                    const x = fr.x + fr.rx * u, z = fr.z + fr.rz * u;
                    // (where another track's bed or a platform is over this point, that is what is drawn there)
                    if (rail.near(x, z, 8).some(o => o.pc.id !== pc.id && o.d < WorldRail.bedHalf(o.pc, o.i))) continue;
                    // (the drawn top is the bed's or the land's, whichever is higher: land over a shoulder is what is seen)
                    const bed = drawnAt(x, z, fr.y + pc.section.ballastY + 0.02), land = landAt(env, x, z), ground = env.ground.tileHeight(x, z);
                    if (bed === null || ground === null) continue;
                    const drawn = land === null ? bed : Math.max(bed, land);
                    if (Math.abs(ground - drawn) > 0.1) { out.push(`${pc.id}:${Math.round(pc.s[i])}:${u.toFixed(1)}:${(ground - drawn).toFixed(2)}`); break; }
                }
            }
        }
    }
    return out;
}

// The places a track runs where it may not: `band` (in a road's carriageway at its height, off a crossing), `house` (in a
// house's box), `tube` (in a road's tube's box), `junction` (within a junction's disc)
function clearFaults(env) {
    const rail = env.rail.rail, F = WorldRail.FLAG, out = { band: [], house: [], tube: [] };
    const roadTubes = [...env.rideTubes(), ...[...env.sideTubes.entries()].filter(([k]) => k !== 'rail').map(([, v]) => v).flat()];
    for (const pc of rail.pieces) {
        for (let i = 0; i < pc.n; i++) {
            if (pc.f[i] & F.tunnel) continue;
            const here = `${pc.id}:${Math.round(pc.s[i])}`;
            const x = pc.x[i], z = pc.z[i], y = pc.y[i];
            if (!(pc.f[i] & F.crossing) && env.carriageways.standsIn(x, z, y - 0.5, y + 4, null, WorldRail.bedHalf(pc, i) + 1.0) !== null) out.band.push(here);
            if ((env.data.buildings || []).some(b => b.kind !== 4 && Math.abs((x - b.x) * Math.sin(b.heading) + (z - b.z) * Math.cos(b.heading)) < b.d / 2 && Math.abs((x - b.x) * Math.cos(b.heading) - (z - b.z) * Math.sin(b.heading)) < b.w / 2)) out.house.push(here);
            if (TerrainMesh.inTube(roadTubes, x, y + 0.5, z)) out.tube.push(here);
        }
    }
    return out;
}

describe('the importer on the mini fixture', () => {
    test('is deterministic: the same folder gives the same bytes', () => {
        expect(railBytes(again.rail).equals(railBytes(mini.rail))).toBe(true);
    });

    test('finds the level crossing on the ride, the structures, the rack and the stations', () => {
        const { rail, report } = mini;
        expect(report.crossings.filter(c => c.ride)).toHaveLength(1);
        expect(rail.crossings).toHaveLength(1);
        const flags = rail.pieces.flatMap(pc => pc.f);
        for (const bit of [RAIL_FLAG.tunnel, RAIL_FLAG.bridge, RAIL_FLAG.rack, RAIL_FLAG.crossing]) expect(flags.some(f => f & bit)).toBe(true);
        expect(rail.pieces.some(pc => pc.piers.length >= 1)).toBe(true);
        expect(rail.stations.map(st => st.name).sort()).toEqual(['Mini Nord', 'Mini Sud']);
        for (const st of rail.stations) {
            expect(st.platformM).toBeGreaterThanOrEqual(RAIL.platformMinM);
            expect(st.building).not.toBeNull();
        }
        expect(rail.routes.map(r => r.gauge).sort()).toEqual(['narrow', 'standard']);
        for (const r of rail.routes) expect(r.stops.length).toBe(1);
    });

    test('keeps every track clear of the roads, the houses, the tubes and the junctions', () => {
        const { report } = mini;
        expect(report.blocked).toEqual([]);
        expect(report.tubes).toEqual([]);
        expect(report.junctions).toEqual([]);
    });

    test('writes the file beside the folder and points the manifest at it; again, the same bytes', () => {
        const out = fs.mkdtempSync(path.join(os.tmpdir(), 'rail-'));
        try {
            const dir = path.join(ROOT, MINI);
            const pointer = writeRail(dir, mini.rail, { out });
            expect(pointer.file).toBe('rail.json');
            const sums = fs.readFileSync(path.join(out, 'SHA256SUMS'), 'utf8');
            expect(sums).toMatch(/ {2}rail\.json\n/);
            const first = fs.readFileSync(path.join(out, 'manifest.json'));
            writeRail(out, mini.rail);
            expect(fs.readFileSync(path.join(out, 'manifest.json')).equals(first)).toBe(true);
        } finally {
            fs.rmSync(out, { recursive: true, force: true });
        }
    });
});

describe('the railways in the mini fixture world', () => {
    let env, plain;
    beforeAll(async () => {
        env = await loadWith('mini-1', MINI, mini.rail);
        await holdTiles(env);
        plain = await loadWith('mini-1', MINI, null);
    }, 120000);

    test('a folder with no rail file has none, and its land is untouched', async () => {
        expect(plain.rail).toBeNull();
        await holdTiles(env);
        await Promise.all([...env.data.tiles.keys()].map(k => plain.data.ensureTile(k).catch(() => null)));
        let changed = 0;
        for (const key of [...env.data.tiles.keys()]) {
            const a = env.data.tiles.get(key), b = plain.data.tiles.get(key);
            if (!a || !b) continue;
            for (let n = 0; n < a.heights.length; n++) if (a.heights[n] !== b.heights[n]) { changed++; if (a.zones[n] !== 0 && a.zones[n] !== 2) throw new Error(`a road's node moved at ${key}:${n}`); }
        }
        // (the railway's own folder: its land moved under the bed, and only there)
        expect(changed).toBeGreaterThan(0);
    });

    test('the land meets the track bed', () => {
        const faults = bedFaults(env);
        expect(faults).toEqual({ over: [], gap: [], deck: [], tube: [] });
    });

    test('the physics stands on the drawn ballast', () => {
        expect(ballastFaults(env)).toEqual([]);
    });

    test('no land is drawn inside a rail tube', () => {
        expect(tubeFaults(env)).toEqual([]);
    });

    // Past its lining a tunnel is not drawn, so a box there cuts the land open over nothing: the sky showed through the
    // hillside at Andermatt, where the line runs close under the grass (`shallow`)
    test('the land is cut to a tunnel only where its portal draws a lining, however near the grass it runs', () => {
        const F = WorldRail.FLAG, n = 40, zero = () => new Array(n).fill(0);
        const f = zero().map((_, i) => (i >= 10 && i < 30 ? F.tunnel | F.shallow : 0));
        const pc = { ...env.rail.rail.pieces[0], id: 'made', n, x: zero(), y: zero(), z: zero().map((_, i) => i * 6), s: zero().map((_, i) => i * 6), heading: zero(), formation: zero(), f };
        const boxes = WorldRail.prototype.tubeSegments.call({ pieces: [pc] }).filter(b => !b.mouth).map(b => Math.round(b.la[2] / 6));
        expect(boxes).toEqual([10, 11, 12, 27, 28, 29]);
        expect(RailMesh.LINING_M).toBe(WorldRail.PORTAL_BOX_M);
    });

    test('a car past the lining of every portal is not drawn, and one in the mouth is', () => {
        const F = WorldRail.FLAG, made = Object.create(WorldRail.prototype);
        made.routes = [{ id: 'r', gauge: 'narrow', path: { length: 600 } }];
        const at = WorldRail.pointAt;
        WorldRail.pointAt = (path, s) => ({ f: s > 200 && s < 400 ? F.tunnel : 0, heading: 0 });
        try {
            expect([150, 205, 300, 395, 450].map(s => made.buried('r', 1, s))).toEqual([false, false, true, false, false]);
        } finally { WorldRail.pointAt = at; }
    });

    test('no track runs through a road, a house or a road\'s tube', () => {
        expect(clearFaults(env)).toEqual({ band: [], house: [], tube: [] });
    });

    test('the track, its structures and its stations are drawn, and the window counts them', () => {
        const st = env.rail.rail.stations[0];
        const draw = new RailMesh(env.rail.rail, { landAt: (x, z) => env.rail.landAt(x, z), sheds: env.rail.sheds, crossings: env.rail.crossings });
        const built = draw.build(st.x, st.z), detail = draw.detail(st.x, st.z);
        for (const part of ['bed', 'sleepers', 'rails', 'wires', 'platform', 'building']) expect(draw.tally[part]).toBeGreaterThan(0);
        env.rail.settle({ x: st.x, z: st.z });
        expect(env.rail.triangles).toBeGreaterThanOrEqual(built.triangles + detail.positions.length / 9);
        const counted = env.counts().triangles;
        expect(counted).toBeGreaterThan(0);
        // the railway pays from the land's outer ring, never from the trees and the houses (RailWorld.payLand: owed its
        // mesh, its trains and its work on the land; the rule on every row of a ride is world-rail-window.test.js)
        expect(env.rail.landOwed).toBeGreaterThanOrEqual(env.rail.meshTriangles);
        expect(plain.streamer.tileLodM).toBeNull();
    });

    // The owner, 2026-12-27: a black strip of track ahead of the bike. The sleepers in relief stood between the painted
    // ones and hid the ballast, and they stayed where the big mesh was last made
    test('the sleepers in relief lie on the painted ones, and go with the bike', () => {
        const rail = env.rail.rail, st = rail.stations[0];
        const o = rail.near(st.x, st.z, 200).find(n => !(n.pc.f[n.i] & (WorldRail.FLAG.tunnel | WorldRail.FLAG.crossing)) && n.pc.s[n.i + 1] - n.pc.s[n.i] > 2);
        const { pc, i } = o, spacing = pc.section.sleeper[3], out = { positions: [], colours: [] };
        new RailMesh(rail).sleepers(out, pc, i, false);
        const a = RailMesh.frame(pc, i), p = out.positions;
        expect(p.length).toBeGreaterThan(0);
        for (let k = 0; k < p.length; k += 18) {
            // (the middle of a top's two opposite corners, along the segment; painted at the middle of each spacing)
            const x = (p[k] + p[k + 6]) / 2 - a.x, z = (p[k + 2] + p[k + 8]) / 2 - a.z;
            const s = pc.s[i] + x * Math.sin(a.heading) + z * Math.cos(a.heading), off = s / spacing - Math.floor(s / spacing);
            expect(Math.abs(off - 0.5) * spacing).toBeLessThan(0.05);
        }
        env.rail.settle({ x: st.x, z: st.z });
        const first = env.rail.detailMesh;
        expect(first).toBeTruthy();
        env.rail.updateDetail({ x: st.x + RailMesh.DETAIL_STEP_M - 1, z: st.z });
        expect(env.rail.detailMesh).toBe(first);
        env.rail.updateDetail({ x: st.x + RailMesh.DETAIL_STEP_M + 1, z: st.z });
        expect(env.rail.detailMesh).not.toBe(first);
        expect(env.rail.detailAt.x).toBeCloseTo(st.x + RailMesh.DETAIL_STEP_M + 1, 6);
    });

    test('the trains follow their line, stand at the stations and keep to the rack\'s speed', () => {
        const rail = env.rail.rail;
        expect(rail.routes.length).toBe(2);
        for (const route of rail.routes) {
            for (const run of route.runs) {
                // each stop: the head stands still for the dwell there
                for (const stop of (run.dir === 1 ? route.stops : route.stops.map(s => route.path.length + route.trainM - s))) {
                    const k = run.s.findIndex(s => Math.abs(s - stop) < 0.5);
                    expect(k).toBeGreaterThan(0);
                    const t0 = run.t[k], t1 = t0 + route.dwellS;
                    expect(Math.abs(WorldRail.headAt(run, t0 + 0.5) - stop)).toBeLessThan(0.6);
                    expect(Math.abs(WorldRail.headAt(run, t1 - 0.5) - stop)).toBeLessThan(0.6);
                }
                // the speed between samples, never over the line's (the rack's on a rack)
                for (let k = 1; k < run.s.length; k++) {
                    const ds = run.s[k] - run.s[k - 1], dt = run.t[k] - run.t[k - 1];
                    if (dt <= 0) continue;
                    const p = WorldRail.pathAt(route.path, run.s[k - 1], run.dir);
                    const limit = p.f & WorldRail.FLAG.rack ? route.rackSpeed : route.speed;
                    expect(ds / dt).toBeLessThanOrEqual(Math.max(limit, WorldRail.CREEP) + 1e-6 + (ds < 6 ? limit : 0));
                }
            }
        }
        // every car on its line, a car's length from the next
        let seen = 0;
        for (let time = 0; time < 1800; time += 7) {
            for (const train of rail.trainsAt(time)) {
                const route = rail.routes.find(r => r.id === train.route);
                train.cars.forEach((car, k) => {
                    const near = rail.near(car.x, car.z, 3).filter(o => route.path.gauge === o.pc.gauge);
                    expect(near.length).toBeGreaterThan(0);
                    expect(near[0].d).toBeLessThan(0.5);
                    if (k > 0) {
                        const prev = train.cars[k - 1];
                        expect(Math.abs(Math.hypot(car.x - prev.x, car.z - prev.z) - WorldRail.CAR[route.gauge].length)).toBeLessThan(1.5);
                    }
                    seen++;
                });
            }
        }
        expect(seen).toBeGreaterThan(100);
        // and drawn near the camera
        const car = rail.trainsAt(env.rail.clock)[0];
        if (car) {
            env.rail.trains.update(env.rail.clock, car.cars[0].x, car.cars[0].z);
            expect(env.rail.trains.drawn).toBeGreaterThan(0);
        }
    });
});

// Every shipped folder that holds a rail file (tools/world/rail.mjs writes one; none is committed until the folders'
// re-import has landed): the same rules on the real tracks. KNOWN by folder: {over, gap, deck, tube, band, house, roadTube}
const KNOWN = {
    // Andermatt's yard and the line to the Oberalp: a track the importer could not move clear of a side road's band
    'worlds/gotthard/': { over: 1, band: 2 },
    // Andermatt's yard (over, band), the end of the Göschenen viaduct (gap) and four short bridges' middles held by the
    // track beside them. The land under the steep lines is held now (WorldRail.shapeTile's railBed): 85 gaps were here,
    // and 173 under the funicular Handegg to Gelmersee
    'worlds/susten/': { over: 1, gap: 2, deck: 4, band: 2 }
};
const FOLDERS = { 'world/': 'tremola', 'worlds/airolo/': 'airolo-lookout', 'worlds/gotthard/': 'gotthard-north', 'worlds/susten/': 'andermatt-goeschenen', 'worlds/haslital/': 'gadmen-innertkirchen', 'worlds/furka/': 'grimsel-furka' };

describe.each(Object.entries(FOLDERS))('the railways of %s', (base, id) => {
    const has = (() => { try { return !!JSON.parse(fs.readFileSync(path.join(ROOT, base, 'manifest.json'), 'utf8')).rail; } catch { return false; } })();
    const maybe = has ? test : test.skip;
    let env;
    beforeAll(async () => {
        if (!has) return;
        env = await loadWith(id, base, null);
        await holdTiles(env);
    }, 300000);

    // The game draws the lines whole (WorldRail.wholeOf); the folder's own file has no track near a road junction, and
    // at 14 of 22 level crossings the rails stopped about 30 m each side of the road
    maybe('run through every level crossing and carry their services end to end', () => {
        const rail = env.rail.rail, crossings = env.rail.crossings, own = JSON.parse(fs.readFileSync(path.join(ROOT, base, 'rail.json'), 'utf8'));
        // (the track 14 m each side of the crossing: a road's half and the importer's old cut lie within it)
        const broken = crossings.filter(c => {
            const o = rail.near(c.x, c.z, 3)[0];
            if (!o) return true;
            const h = o.pc.heading[o.i];
            return ![-14, -7, 7, 14].every(u => rail.near(c.x + Math.sin(h) * u, c.z + Math.cos(h) * u, 3).length);
        }).map(c => `${Math.round(c.x)},${Math.round(c.z)}`);
        expect(broken).toEqual([]);
        expect(crossings.length).toBeGreaterThanOrEqual(own.crossings.length);
        expect(rail.stations.length).toBeGreaterThanOrEqual(own.stations.length);
    });

    maybe('meet the land and keep clear of the roads, the houses and the tubes', () => {
        const bed = bedFaults(env), clear = clearFaults(env);
        const inside = tubeFaults(env), ballast = ballastFaults(env);
        const counts = { over: bed.over.length, gap: bed.gap.length, deck: bed.deck.length, tube: bed.tube.length, inside: inside.length, ballast: ballast.length, band: clear.band.length, house: clear.house.length, roadTube: clear.tube.length };
        const known = KNOWN[base] || {};
        const places = { ...bed, inside, ballast, band: clear.band, house: clear.house, roadTube: clear.tube };
        const over = Object.keys(counts).filter(k => counts[k] > (known[k] || 0)).map(k => ({ [k]: counts[k], known: known[k] || 0, at: places[k].slice(0, 16) }));
        expect({ counts, over }).toEqual({ counts, over: [] });
    });
});

describe('the stretches the data calls open under a hill or over a gorge', () => {
    const F = WorldRail.FLAG;
    const rails = ['susten', 'furka', 'haslital', 'oberland'].map(name => new WorldRail(WorldRail.decode(JSON.parse(fs.readFileSync(path.join(ROOT, `assets/rail/${name}.json`), 'utf8')))));
    // The flags along the one piece both ends lie on, null where no folder has it
    const flagsOf = ([ax, az, bx, bz]) => {
        for (const rail of rails) for (const a of rail.near(ax, az, 1)) for (const b of rail.near(bx, bz, 1)) {
            if (a.pc !== b.pc) continue;
            const [i, j] = [a, b].map(o => o.i + (o.t > 0.5 ? 1 : 0)).sort((p, q) => p - q);
            if (j > i) return Array.from(a.pc.f.slice(i, j));
        }
        return null;
    };

    test('each is found in the shipped lines and lies in a tunnel, or on a bridge', () => {
        // (the last sample of the twin of a longer tunnel may be open with it: WorldRail.joinTunnels)
        const missed = [...WorldRail.UNDER_HILL.map(at => [F.tunnel, at]), ...WorldRail.OVER_GORGE.map(at => [F.bridge, at])].filter(([flag, at]) => {
            const flags = flagsOf(at);
            return !flags || flags.filter(f => f & flag).length < flags.length * 0.8;
        });
        expect(missed).toEqual([]);
    });
});

describe('the shipped lines as they are drawn', () => {
    const F = WorldRail.FLAG;
    const rails = ['susten', 'furka', 'haslital'].map(name => [name, new WorldRail(WorldRail.decode(JSON.parse(fs.readFileSync(path.join(ROOT, `assets/rail/${name}.json`), 'utf8'))))]);

    // (a stretch in the bed of another track is not drawn: WorldRail.hideDoubled)
    // (a far span started only at every FAR_STEP samples: a bridge that began between two of them lost its first metres,
    // and its deck ended in the air)
    test('every bridge and every open stretch is drawn whole, however far the eye', () => {
        const missed = [];
        for (const [name, rail] of rails) for (const pc of rail.pieces) {
            const mid = Math.floor(pc.n / 2), draw = new RailMesh(rail), h = pc.heading[mid];
            for (const off of [0, 150, 260, 600, 1100]) {
                const cx = pc.x[mid] + Math.cos(h) * off, cz = pc.z[mid] - Math.sin(h) * off;
                const bed = new Array(pc.n - 1).fill(0), deck = new Array(pc.n - 1).fill(0);
                const mark = list => (out, piece, i, j = i + 1) => { for (let k = i; k < j; k++) list[k]++; };
                draw.bed = mark(bed); draw.bedFar = mark(bed); draw.rails = (out, piece, i) => { if (pc.f[i] & F.crossing) bed[i]++; };
                draw.deck = (out, piece, i, j, near) => { for (let k = i; k < j; k++) { deck[k]++; if (near) bed[k]++; } };
                for (const part of ['cutting', 'sleepers', 'rack', 'gallery', 'wires', 'bedEnd', 'buffer', 'pier', 'abutment', 'portal']) draw[part] = () => {};
                draw.cx = cx; draw.cz = cz;
                draw.piece({ positions: [], colours: [] }, pc, cx, cz);
                for (let i = 0; i + 1 < pc.n; i++) {
                    const d = Math.hypot((pc.x[i] + pc.x[i + 1]) / 2 - cx, (pc.z[i] + pc.z[i + 1]) / 2 - cz);
                    if (d >= RailMesh.FAR_M || pc.f[i] & (F.tunnel | F.under)) continue;
                    if (bed[i] !== 1 || (pc.f[i] & F.bridge && deck[i] !== 1)) missed.push(`${name} ${pc.id}:${i} at ${Math.round(d)} m: bed ${bed[i]}, deck ${deck[i]}`);
                }
            }
        }
        expect(missed.slice(0, 20)).toEqual([]);
    });

    test('no two tracks beside one another lay their ballast over one another in one plane', () => {
        const over = [];
        for (const [name, rail] of rails) {
            const draw = new RailMesh(rail);
            for (const pc of rail.pieces) for (let i = 1; i + 1 < pc.n; i += 2) {
                if (pc.f[i] & (F.tunnel | F.crossing | F.under)) continue;
                const fr = RailMesh.frame(pc, i), [lo, hi] = draw.clip(pc, i);
                for (const u of [lo + 0.05, (lo + hi) / 2, hi - 0.05]) {
                    if (hi - lo < 0.15) break;
                    const [x, , z] = RailMesh.at(fr, u, 0);
                    for (const near of rail.near(x, z, 3)) {
                        const q = near.pc;
                        if (q === pc || q.f[near.i] & (F.tunnel | F.crossing | F.under) || near.t <= 0.02 || near.t >= 0.98) continue;
                        const y = q.y[near.i] + (q.y[near.i + 1] - q.y[near.i]) * near.t + q.section.ballastY;
                        if (Math.abs(y - fr.y - pc.section.ballastY) > 0.05) continue;
                        const at = RailMesh.frame(q, near.i, near.t), v = (x - at.x) * at.rx + (z - at.z) * at.rz, [a, b] = draw.clip(q, near.i), [c, d] = draw.clip(q, near.i + 1);
                        if (v > Math.max(a, c) + 0.1 && v < Math.min(b, d) - 0.1) over.push(`${name} ${pc.id}:${i} u ${u.toFixed(2)} on ${q.id}:${near.i}`);
                    }
                }
            }
        }
        expect(over).toEqual([]);
    });
});
