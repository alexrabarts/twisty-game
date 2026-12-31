/**
 * @jest-environment node
 */
// The cable cars (tools/world/cablecars.mjs, js/world/cablecars.js; .agent/system/world.md, "Cable cars").
//   - the importer, on the mini fixture with lines made up for it: the same source gives the same bytes; a line out of
//     reach is left out; a mapped pylon in a road's band or a house slides along its line to a clear place; a span longer
//     than its kind allows gets pylons by rule; every pylon and station stands clear of the roads, the junctions, the
//     houses and the tubes, its foot under the drawn land; every span keeps a cabin's floor its kind's clearance over the
//     land and 4.5 m over a road; a station in a mapped building takes the building's place
//   - the runtime's motion: each lane runs half the gauge off the line; every cabin is on its rope; a loop runs at its
//     speed with its cabins evenly spaced; a tram's two cabins shuttle opposite each other, stop at each end and never
//     pass their speed; stations and pylons are solid
//   - every shipped folder whose manifest names a cable-car file, read through the game's own data code: the same
//     clearances and footing on the land as drawn (TerrainMesh.heightAt), every rope 1 m or more over the drawn land and
//     every cabin's floor 4.5 m over a road; the stations' buildings are left out of the houses. KNOWN holds each line's
//     places that fail today (on the far land, raised toward its peaks and coarse); a count may only shrink.
import { describe, test, expect, beforeAll } from '@jest/globals';
import fs from 'node:fs';
import { loadGame, loadScript } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { decodeWorld } from '../../tools/world/encode.mjs';
import { buildCableCars, landOf, blocked, spanMargin, ropeY, KINDS, SKIRT, CLEAR } from '../../tools/world/cablecars.mjs';

const game = loadGame(undefined, []);
const { THREE, WorldData, TerrainMesh, ModelFade } = game;
const WorldCableCars = new Function('THREE', 'LandShade', 'ModelFade', `${loadScript('world/cablecars.js')}\nreturn WorldCableCars;`)(THREE, game.LandShade, ModelFade);

const MINI = 'tests/fixtures/world/mini';
// id: the samples of its spans where the rope stands under 1 m over the drawn land, today
const KNOWN = {};

// A made-up source on the mini fixture: the real ground is the drawn land, and no rails
function source(world) {
    const land = landOf(world);
    const g = (x, z) => land.drawn(x, z);
    const ride = land.ride;
    // (a ride sample to put a pylon on, the ride's heading there, and a house beside the ride)
    const at = Math.floor(ride.length * 0.35), onRide = ride[at], next = ride[at + 4];
    const hx = next[0] - onRide[0], hz = next[1] - onRide[1], hl = Math.hypot(hx, hz);
    const ax = hz / hl, az = -hx / hl;
    const across = d => [onRide[0] + ax * d, onRide[1] + az * d];
    const house = world.buildings[0];
    const p = (x, z, up) => [x, z, g(x, z) + up];
    const lines = [
        // a gondola across the ride, a mapped pylon on its carriageway
        { id: 'G0000001', kind: 'gondola', pts: [p(...across(-220), 5), p(...across(-110), 16), p(...across(1), 16), p(...across(120), 16), p(...across(240), 5)] },
        // a goods line out of a house beside the ride (a station the map has), away from the ride
        { id: 'S0000006', kind: 'goods', service: true, pts: [p(house.x, house.z, 3), p(house.x + 300, house.z - 40, 3)] },
        // a chair with one long span: pylons by rule
        { id: 'C0000002', kind: 'chair', pts: [p(300, -300, 4), p(300, -1000, 4)] },
        // a tram with one long span and no pylon between
        { id: 'T0000003', kind: 'tram', pts: [p(600, -500, 9), p(900, -1300, 9)] },
        // a drag lift that is closed
        { id: 'D0000004', kind: 'drag', closed: true, pts: [p(-300, -800, 3), p(-300, -650, 8), p(-300, -500, 3)] },
        // a line far out of reach
        { id: 'F0000005', kind: 'gondola', pts: [[20000, 20000, 1500], [20500, 20500, 1800]] }
    ];
    const c = Math.cos(house.heading), sn = Math.sin(house.heading);
    const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([i, j]) => [house.x + (i * house.w / 2) * c + (j * house.d / 2) * sn, house.z - (i * house.w / 2) * sn + (j * house.d / 2) * c]);
    return {
        lines, stops: [], rails: [], dem: null, pool: (e, n) => g(e - world.manifest.origin.e0, world.manifest.origin.n0 - n),
        footprints: (x, z, r) => (Math.hypot(x - house.x, z - house.z) < r + 10 ? [ring] : []),
        house, onRide
    };
}

describe('the importer, on the mini fixture', () => {
    let world, land, src, made;
    beforeAll(() => {
        world = decodeWorld(MINI);
        land = landOf(world);
        src = source(world);
        made = buildCableCars(world, src);
    });

    test('the same source gives the same file', () => {
        const again = buildCableCars(decodeWorld(MINI), source(decodeWorld(MINI)));
        expect(JSON.stringify(again.file)).toBe(JSON.stringify(made.file));
        expect(JSON.stringify(again.buildings)).toBe(JSON.stringify(made.buildings));
    });

    test('a line out of reach is left out, the rest are in', () => {
        expect(made.file.lines.map(l => l.id).sort()).toEqual(['C0000002', 'D0000004', 'G0000001', 'S0000006', 'T0000003']);
    });

    test('a pylon in a road band slides along its line; a long span gets pylons by rule', () => {
        const gondola = made.file.lines.find(l => l.id === 'G0000001');
        expect(gondola.points.filter(p => p.pylon === 'moved').length).toBeGreaterThanOrEqual(1);
        const chair = made.file.lines.find(l => l.id === 'C0000002');
        expect(chair.points.filter(p => p.pylon === 'rule').length).toBeGreaterThanOrEqual(2);
        for (let k = 0; k + 1 < chair.points.length; k++) expect(Math.hypot(chair.points[k + 1].x - chair.points[k].x, chair.points[k + 1].z - chair.points[k].z)).toBeLessThanOrEqual(KINDS.chair.maxSpan + 1e-6);
    });

    test('every pylon and station stands clear and on the land', () => {
        const houses = new Set(made.buildings.map(([x, z]) => `${x},${z}`));
        const skip = new Set(world.buildings.filter(b => houses.has(`${Math.round(b.x * 1000) / 1000},${Math.round(b.z * 1000) / 1000}`)));
        for (const line of made.file.lines) {
            const K = KINDS[line.kind];
            for (const p of line.points) {
                if (p.station) {
                    expect(blocked(land, [], p.box.x, p.box.z, 0, { skip })).toBeNull();
                    const g = land.drawn(p.box.x, p.box.z);
                    expect(p.floor).toBeGreaterThanOrEqual(g - 0.15);
                    expect(p.foot).toBeLessThanOrEqual(land.low(p.box.x, p.box.z) - SKIRT.tileM + 1e-6);
                    continue;
                }
                expect({ id: line.id, at: [p.x, p.z], why: blocked(land, [], p.x, p.z, K.foot) }).toEqual({ id: line.id, at: [p.x, p.z], why: null });
                const g = land.drawn(p.x, p.z);
                expect(p.foot).toBeLessThanOrEqual(Math.min(g, land.low(p.x, p.z)) - SKIRT.tileM + 0.01);
                expect(p.y - g).toBeGreaterThanOrEqual(K.minH - 0.01);
                expect(p.y - g).toBeLessThanOrEqual(K.maxH * CLEAR.raise + 0.01);
            }
        }
    });

    test('every span keeps its clearance over the land and the roads at its sag', () => {
        for (const line of made.file.lines) {
            const points = line.points.map(p => ({ ...p, station: !!p.station }));
            line.sags.forEach((sag, k) => {
                const m = spanMargin(land, points, k, sag, line.kind);
                expect({ id: line.id, span: k, ok: m.margin >= -1e-6, m }).toMatchObject({ id: line.id, span: k, ok: true });
                expect(sag).toBeGreaterThanOrEqual(0);
            });
        }
        // (the tram's long span keeps a sag)
        expect(made.file.lines.find(l => l.id === 'T0000003').sags.some(s => s > 1)).toBe(true);
    });

    test('a station in a mapped building takes its place', () => {
        expect(made.buildings).toContainEqual([src.house.x, src.house.z]);
        const station = made.file.lines.find(l => l.id === 'S0000006').points[0];
        expect(station.mapped).toBe(true);
    });

    test('the rope sags as a parabola between its saddles', () => {
        expect(ropeY(10, 20, 3, 0)).toBe(10);
        expect(ropeY(10, 20, 3, 1)).toBe(20);
        expect(ropeY(10, 20, 3, 0.5)).toBeCloseTo(12, 9);
    });
});

describe('the runtime\'s motion', () => {
    let world, cars;
    beforeAll(() => {
        world = decodeWorld(MINI);
        const made = buildCableCars(world, source(world));
        cars = new WorldCableCars(null, made.file, null);
    });

    test('each lane runs half the gauge off the line', () => {
        for (const line of cars.lines) {
            const K = KINDS[line.kind];
            line.points.forEach((p, k) => {
                for (const lane of [line.left, line.right]) {
                    const d = Math.min(...lane.map(q => Math.hypot(q[0] - p.x, q[2] - p.z)));
                    expect(d).toBeCloseTo(K.gauge / 2, 1);
                }
            });
        }
    });

    test('every cabin is on its rope, at every time', () => {
        for (const line of cars.lines) {
            for (let t = 0; t < 400; t += 7.3) {
                for (const at of cars.cabinsAt(line, t)) {
                    // (nearest to the lane polylines the ropes are drawn from, and the bullwheel's turn)
                    let best = Infinity, allow = 0.05;
                    for (const lane of [line.left, line.right]) for (let k = 0; k + 1 < lane.length; k++) {
                        const a = lane[k], b = lane[k + 1], dx = b[0] - a[0], dz = b[2] - a[2], l2 = dx * dx + dz * dz;
                        const u = l2 ? Math.max(0, Math.min(1, ((at.x - a[0]) * dx + (at.z - a[2]) * dz) / l2)) : 0;
                        const d = Math.hypot(at.x - a[0] - dx * u, at.z - a[2] - dz * u, at.y - (a[1] + (b[1] - a[1]) * u));
                        if (d >= best) continue;
                        best = d;
                        // (the path is a polyline of PATH_STEP_M chords, which cuts a pylon's saddle by about a quarter
                        // of a chord times the saddle's turn)
                        const turn = j => {
                            if (j <= 0 || j + 1 >= lane.length) return 0;
                            const p = lane[j - 1], q = lane[j], r = lane[j + 1];
                            const v1 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v2 = [r[0] - q[0], r[1] - q[1], r[2] - q[2]];
                            const c = (v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]) / (Math.hypot(...v1) * Math.hypot(...v2) || 1);
                            return Math.acos(Math.max(-1, Math.min(1, c)));
                        };
                        allow = 0.05 + (WorldCableCars.PATH_STEP_M / 3) * Math.max(turn(k), turn(k + 1));
                    }
                    const end = Math.min(...[line.points[0], line.points[line.points.length - 1]].map(p => Math.hypot(at.x - p.x, at.z - p.z)));
                    // (round a station's wheel a cabin is off the lanes, within half the gauge of the station)
                    if (end > line.K.gauge / 2 + 1) expect({ id: line.id, t, on: best <= allow }).toEqual({ id: line.id, t, on: true });
                }
            }
        }
    });

    test('a loop runs at its speed, its cabins evenly spaced', () => {
        const line = cars.lines.find(l => l.kind === 'gondola');
        const L = line.paths[0].length, n = line.cabins.length;
        expect(n).toBeGreaterThanOrEqual(2);
        const us = line.cabins.map(c => WorldCableCars.cabinU(c, L, 10)).sort((a, b) => a - b);
        for (let k = 1; k < n; k++) expect(us[k] - us[k - 1]).toBeCloseTo(L / n, 6);
        const c = line.cabins[0];
        const du = (WorldCableCars.cabinU(c, L, 11) - WorldCableCars.cabinU(c, L, 10) + L) % L;
        expect(du).toBeCloseTo(line.K.speed, 6);
    });

    test('a tram\'s two cabins shuttle opposite each other, stop at each end and never pass their speed', () => {
        const line = cars.lines.find(l => l.kind === 'tram');
        const [a, b] = line.cabins, L = line.paths[0].length;
        let stoppedLow = 0, stoppedHigh = 0, last = null;
        for (let t = 0; t < 600; t += 0.25) {
            const ua = WorldCableCars.cabinU(a, L, t), ub = WorldCableCars.cabinU(b, L, t);
            expect(ua + ub).toBeCloseTo(L, 6);
            expect(ua).toBeGreaterThanOrEqual(-1e-9);
            expect(ua).toBeLessThanOrEqual(L + 1e-9);
            if (ua === 0) stoppedLow++;
            if (Math.abs(ua - L) < 1e-9) stoppedHigh++;
            if (last !== null) expect(Math.abs(ua - last) / 0.25).toBeLessThanOrEqual(a.speed + 1e-6);
            last = ua;
        }
        expect(stoppedLow).toBeGreaterThan(0);
        expect(stoppedHigh).toBeGreaterThan(0);
    });

    test('a closed line has no cabins; stations and pylons are solid', () => {
        expect(cars.lines.find(l => l.id === 'D0000004').cabins.length).toBe(0);
        const line = cars.lines.find(l => l.kind === 'gondola');
        const pylon = line.points.find(p => !p.station), station = line.points[0];
        expect(cars.at(pylon.x, pylon.z)).toMatchObject({ label: 'pylon' });
        expect(cars.at(station.box.x, station.box.z)).toMatchObject({ label: 'cable car station' });
        expect(cars.at(pylon.x + 30, pylon.z + 30)).toBeNull();
    });

    test('the near mesh holds the near lines whole and the rest as station boxes', () => {
        const line = cars.lines.find(l => l.kind === 'gondola');
        const camera = new THREE.PerspectiveCamera(60, 1, 0.25, 60000);
        camera.position.set(line.points[1].x, line.points[1].y, line.points[1].z);
        cars.update(0, camera, 800);
        const near = cars.mesh.geometry.attributes.position.count;
        expect(cars.near.map(n => n.line)).toContain(line);
        camera.position.set(50000, 2000, 50000);
        cars.nearAt = -Infinity;
        cars.update(1, camera, 800);
        expect(cars.near.length).toBe(0);
        expect(cars.mesh.geometry.attributes.position.count).toBeLessThan(near);
        expect(cars.mesh.geometry.attributes.position.count).toBeGreaterThan(0);
        // (moving vertices carry their path; still ones none)
        const path = cars.sticks.geometry.attributes.aPath;
        let moving = 0;
        for (let i = 0; i < path.count; i++) if (path.getW(i) > 0.5) moving++;
        expect(moving).toBeGreaterThan(0);
    });
});

// The shipped folders that name a cable-car file in their manifest
const FOLDERS = ['world/', 'worlds/airolo/', 'worlds/gotthard/', 'worlds/susten/', 'worlds/haslital/', 'worlds/furka/'].filter(f => {
    try { return !!JSON.parse(fs.readFileSync(`${f}manifest.json`, 'utf8')).cableCars; } catch { return false; }
});

describe.each(FOLDERS.length ? FOLDERS : ['(none)'])('the shipped cable cars of %s', folder => {
    if (folder === '(none)') {
        test('no shipped folder names a cable-car file yet', () => expect(FOLDERS).toEqual([]));
        return;
    }
    let data, file, edges, nodes;
    beforeAll(async () => {
        const { fetchFn } = diskFetch();
        data = new WorldData({ base: folder, fetchFn });
        await data.load();
        // (every road's samples, read a few chunks at a time: the data holds WorldData.MAX_CHUNKS at once)
        const all = data.manifest.chunks.map((_, k) => k);
        const copy = s => s && { x: Float64Array.from(s.x), z: Float64Array.from(s.z), y: Float64Array.from(s.y), width: Float32Array.from(s.width), flags: Uint8Array.from(s.flags) };
        const samples = new Map();
        for (let i = 0; i < all.length; i += 32) {
            await data.ensureChunks(all.slice(i, i + 32));
            for (const e of data.edges) if (!samples.has(e.id)) { const s = data.edgeSamples(e.id); if (s) samples.set(e.id, copy(s)); }
        }
        await data.ensureBuildings();
        await Promise.all(data.manifest.tiles.height.map(([tx, tz]) => data.ensureTile(`${tx},${tz}`)));
        file = JSON.parse(fs.readFileSync(`${folder}${data.manifest.cableCars.file}`, 'utf8'));
        edges = data.edges.map(e => ({ e, s: samples.get(e.id) }));
        expect(edges.every(({ s }) => s)).toBe(true);
        nodes = decodeWorld(folder).nodes.filter(n => n.degree >= 3);
    }, 300000);
    const land = (x, z) => {
        const m = WorldData.TILE_M, tile = data.tile(`${Math.floor(x / m)},${Math.floor(z / m)}`);
        return tile ? TerrainMesh.heightAt(tile, x, z) : null;
    };
    // The nearest road band's edge from (x, z) (negative inside it), with that road's height and whether it is a tube
    const road = (x, z) => {
        let best = { d: Infinity };
        for (const { s } of edges) {
            for (let k = 0; k + 1 < s.x.length; k++) {
                const ax = s.x[k], az = s.z[k], dx = s.x[k + 1] - ax, dz = s.z[k + 1] - az;
                if (Math.abs(ax - x) + Math.abs(az - z) > 400) continue;
                const l2 = dx * dx + dz * dz, t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
                const d = Math.hypot(x - ax - dx * t, z - az - dz * t) - (Math.max(s.width[k], s.width[k + 1]) / 2 + CLEAR.vergeM);
                if (d < best.d) best = { d, y: s.y[k] + (s.y[k + 1] - s.y[k]) * t, tube: ((s.flags[k] | s.flags[k + 1]) & 5) !== 0 };
            }
        }
        return best;
    };

    test('the stations\' buildings are not houses', () => {
        const left = new Set(data.manifest.cableCars.buildings.map(([x, z]) => `${Math.round(x * 1000)},${Math.round(z * 1000)}`));
        for (const b of data.buildings) expect(left.has(`${Math.round(b.x * 1000)},${Math.round(b.z * 1000)}`)).toBe(false);
    });

    test('every pylon and station stands clear of the roads, junctions, houses and tubes, on the land as drawn', () => {
        const faults = [];
        for (const line of file.lines) {
            const K = KINDS[line.kind];
            for (const p of line.points) {
                const x = p.station ? p.box.x : p.x, z = p.station ? p.box.z : p.z, r = p.station ? 0 : K.foot;
                const rd = road(x, z);
                if (rd.d < r + CLEAR.roadM && !(p.station && p.mapped)) faults.push({ id: line.id, at: [x, z], why: rd.tube ? 'tube' : 'road', d: rd.d });
                if (!p.station && nodes.some(n => Math.hypot(n.x - x, n.z - z) < r + CLEAR.junctionM)) faults.push({ id: line.id, at: [x, z], why: 'junction' });
                for (const b of data.buildings) {
                    const dx = x - b.x, dz = z - b.z, c = Math.cos(b.heading), s = Math.sin(b.heading);
                    if (Math.abs(dx * c - dz * s) < b.w / 2 + r + (p.station ? 0 : CLEAR.houseM) && Math.abs(dx * s + dz * c) < b.d / 2 + r + (p.station ? 0 : CLEAR.houseM)) faults.push({ id: line.id, at: [x, z], why: 'house' });
                }
                const g = land(x, z);
                if (g === null) continue;
                if (p.foot > g + 1e-3) faults.push({ id: line.id, at: [x, z], why: 'foot over the land', by: p.foot - g });
                if (p.station && p.floor < g - 0.5) faults.push({ id: line.id, at: [x, z], why: 'land through the floor', by: g - p.floor });
                if (!p.station && p.y - g < K.minH - 0.5) faults.push({ id: line.id, at: [x, z], why: 'pylon too short', by: p.y - g });
            }
        }
        expect(faults).toEqual([]);
    });

    test('every rope keeps over the drawn land, every cabin over the roads', () => {
        const found = {};
        for (const line of file.lines) {
            const K = KINDS[line.kind], pts = line.points;
            let under = 0;
            for (let k = 0; k + 1 < pts.length; k++) {
                const a = pts[k], b = pts[k + 1], L = Math.hypot(b.x - a.x, b.z - a.z);
                const n = (q, j) => { const p0 = pts[Math.max(0, j - 1)], p1 = pts[Math.min(pts.length - 1, j + 1)], dx = p1.x - p0.x, dz = p1.z - p0.z, l = Math.hypot(dx, dz) || 1; return [dz / l, -dx / l]; };
                const na = n(a, k), nb = n(b, k + 1);
                for (let t = 4 / L; t < 1; t += 4 / L) {
                    const y = ropeY(a.y, b.y, line.sags[k], t);
                    for (const side of [-1, 1]) {
                        const x = a.x + (b.x - a.x) * t + (na[0] * (1 - t) + nb[0] * t) * side * K.gauge / 2;
                        const z = a.z + (b.z - a.z) * t + (na[1] * (1 - t) + nb[1] * t) * side * K.gauge / 2;
                        const g = land(x, z);
                        if (g !== null && y - g < CLEAR.ropeClearM - 0.05) under++;
                        const rd = road(x, z);
                        if (rd.d < 0 && !rd.tube) expect({ id: line.id, k, t, x, z, y, road: rd.y, over: y - K.hang - rd.y >= CLEAR.roadOverM - 0.05 }).toMatchObject({ id: line.id, k, t, over: true });
                    }
                }
            }
            if (under) found[line.id] = under;
        }
        for (const [id, count] of Object.entries(found)) expect({ id, count, within: count <= (KNOWN[id] || 0) }).toEqual({ id, count, within: true });
    });

    // (a mapped building that a line ends in may lie on a road: a goods line's house lay across the ride above Wassen)
    test('no station, as drawn, stands on a road, and a rope set over keeps off the land', () => {
        const faults = [];
        for (const line of new WorldCableCars(null, file, null).lines) {
            line.points.forEach((p, k) => {
                if (!p.station) return;
                const c = Math.cos(p.heading), s = Math.sin(p.heading), off = (p.box.x - p.x) * c - (p.box.z - p.z) * s;
                const w = Math.max(p.box.w, line.kind === 'chair' ? p.box.w : line.K.gauge + 3) / 2, d = p.box.d / 2, nose = Math.min(line.nose, d * 0.4);
                const j0 = k > 0 ? -d - nose : -d, j1 = k < line.points.length - 1 ? d + nose : d;
                let worst = Infinity;
                const read = (i, j) => {
                    const r = road(p.box.x - c * off + i * c + j * s, p.box.z + s * off - i * s + j * c);
                    // (a canopy may reach over a road that runs far enough below it)
                    if (Math.abs(j) > d && r.y < p.floor - CLEAR.roadOverM) return;
                    worst = Math.min(worst, r.d + CLEAR.vergeM);
                };
                for (let i = -w; i <= w; i += 1) { read(i, j0); read(i, j1); }
                for (let j = j0; j <= j1; j += 1) { read(-w, j); read(w, j); }
                if (worst < 0) faults.push({ id: line.id, station: p.station, over: -worst });
            });
            if (!WorldCableCars.FITTED[line.id]) continue;
            for (const [x, y, z] of line.right) { const g = land(x, z); if (g !== null && y < g + CLEAR.ropeClearM) faults.push({ id: line.id, rope: y - g, at: [x, z] }); }
        }
        expect(faults).toEqual([]);
    });

    test('the runtime builds every line, with its cabins on their ropes', () => {
        const cars = new WorldCableCars(null, file, null);
        expect(cars.lines.length).toBe(file.lines.length);
        for (const line of cars.lines) for (const at of cars.cabinsAt(line, 33)) expect(Number.isFinite(at.x + at.y + at.z)).toBe(true);
        const camera = new THREE.PerspectiveCamera(60, 1, 0.25, 60000);
        for (const line of cars.lines) {
            camera.position.set(line.points[0].x, line.points[0].y, line.points[0].z);
            cars.nearAt = -Infinity;
            cars.update(0.5, camera, 800);
            expect(cars.mesh.geometry.attributes.position.count).toBeGreaterThan(0);
        }
    });
});
