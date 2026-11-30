// The cable cars a world folder shows (js/world/cablecars.js), from swissTLM3D 2026-02, into <folder>/cablecars.json:
//   node tools/world/cablecars.mjs [--folders world/,worlds/airolo/,...] [--cache <dir>] [--dry]
//
// What it reads (the cache's GeoPackage, cache.mjs: never in the repo):
//   tlm_oev_uebrige_bahn            each line: its kind (`objektart`), `ausser_betrieb` (closed), `betriebsbahn` (a
//                                   service line) and its 3D line: the two ends lie in the stations, every vertex
//                                   between them is a pylon's saddle (its height the rope's there) or a point inside a
//                                   station (a run of short, level segments: a middle station)
//   tlm_oev_haltestelle             the stations ('Uebrige Bahnen'): a stop beside a run of vertices makes it a station
//   tlm_bauten_gebaeude_footprint   the station's building: the footprint the line's end lies in
//   tlm_oev_eisenbahn               the rails, which no pylon or station stands on
// and the folder's own data (decodeWorld): the drawn land (its height tiles, far.bin less its sinks, the far levels),
// every road's band (the ride and the side roads, with their tunnels and galleries), the junctions and the houses.
// swissALTI3D (the cache's 2 m tiles where it holds them, else the 50 m pool) gives the ground under each mapped
// pylon, so a pylon keeps its mapped height over the land as drawn.
//
// Which lines: a line with a point within REACH.landM of the ride is in the land window; one farther out, up to
// REACH.farM, only when a station or a pylon's top is seen from the ride over the drawn land (REACH.eyeM over the road,
// read every REACH.rideStepM along it). Past about 5 km a cabin is under a pixel and a 30 m pylon two or three, and a
// rope is seen at all only with the sun on it: the game fades every rope and pylon by its width in pixels
// (WorldCableCars), so what stands near the edge of the reach is faint and adds nothing past it.
//
// Same cache, same bytes: no clock, no random, sorted iteration. Then the folder's manifest names the file
// (`cableCars: { file, lines, buildings }`, the mapped buildings that are a station and that the game draws as one) and
// the folder is sealed again (SHA256SUMS, dataHash) as tour.mjs does. A re-import writes a new manifest, which no longer
// names the file: the game then draws no cable cars there until this tool runs again.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeWorld } from './encode.mjs';
import { resolveCacheDir, findGpkg } from './cache.mjs';
import { GeoPackage } from './gpkg.mjs';
import { Dem } from './dem.mjs';
import { seal, readTour } from './tour.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const TILE_M = 512, TILE_N = 65, CELL_M = 8;

export const FORMAT = 1;
export const FILE = 'cablecars.json';

// swissTLM3D's kinds as the game's. A lift (an inclined lift) and a conveyor belt are not drawn
export const KIND_OF = Object.freeze({ Luftseilbahn: 'tram', Gondelbahn: 'gondola', Sesselbahn: 'chair', Skilift: 'drag', Transportseil: 'goods' });

// Each kind: `gauge` the metres between its two ropes (a tram's two track ropes, a loop's up and down rope); `sag` the
// sag at mid span as a share of the span; `hang` the metres from the rope down to a cabin's floor; `clear` the least
// metres between a cabin's floor and the land; `maxSpan` the longest span with no pylon (a longer one gets pylons by
// rule); `foot` a pylon's radius on the ground; `minH`, `maxH` a pylon's height; `cable` the rope's height over a
// station's floor; `station` [across, along, height] of a station the map has no building for; `stationM` the metres
// from a line's end within which a vertex is the station's own
export const KINDS = Object.freeze({
    tram: Object.freeze({ gauge: 10, sag: 0.035, hang: 8.5, clear: 2, maxSpan: Infinity, foot: 3, minH: 8, maxH: 60, cable: 9, station: [16, 22, 12], stationM: 30 }),
    gondola: Object.freeze({ gauge: 6, sag: 0.02, hang: 4.4, clear: 1.5, maxSpan: 400, foot: 1.4, minH: 6, maxH: 45, cable: 5.5, station: [14, 34, 8], stationM: 70 }),
    chair: Object.freeze({ gauge: 5, sag: 0.015, hang: 2.9, clear: 0.8, maxSpan: 260, foot: 1.2, minH: 5, maxH: 30, cable: 4.5, station: [11, 16, 6], stationM: 30 }),
    drag: Object.freeze({ gauge: 2.4, sag: 0.008, hang: 2.2, clear: 0.3, maxSpan: 160, foot: 0.8, minH: 4, maxH: 14, cable: 3.5, station: [4, 5, 3], stationM: 12 }),
    goods: Object.freeze({ gauge: 1.6, sag: 0.03, hang: 2.4, clear: 0.5, maxSpan: Infinity, foot: 0.8, minH: 4, maxH: 30, cable: 3.5, station: [5, 7, 4], stationM: 15 })
});

// The reach, and the clearances every pylon and station keeps: `roadM` past a road's verge (its band: half its width
// and the 1.1 m verge), `junctionM` from a junction node, `houseM` from a house's walls, `railM` from a rail's line;
// `roadOverM` the least metres from a cabin's floor down to a road it passes over; a cabin comes down to its platform
// in a station, so its floor's clearance over the land grows from none `approachM` off a station to the kind's
// `clear` `approachM + rampM` off it, and the rope keeps `ropeClearM` over the land everywhere; a pylon may stand up
// to `raise` times its kind's tallest where the land as drawn needs it (the far land is coarse, and its vertices are
// raised toward the highest ground round them); a station's rope (and its platform) may stand up to `stationRaiseM`
// over its kind's height where a road or a bank under its approach needs it, as a raised station's does; every
// clearance is laid `slackM` wider than the rule, which the tests read between the importer's samples
export const REACH = Object.freeze({ landM: 1500, farM: 5000, eyeM: 2, rideStepM: 200, rayStepM: 40, ownM: 120 });
export const CLEAR = Object.freeze({ roadM: 3, vergeM: 1.1, junctionM: 15, houseM: 1.5, railM: 5, roadOverM: 4.5, approachM: 10, rampM: 60, ropeClearM: 1, raise: 1.5, stationRaiseM: 10, slackM: 0.3, slideM: 48, slideStepM: 4, minGapM: 25 });
// The metres a pylon's or a station's foot goes under the drawn land (under the lower of a tile and the far grid under
// it, so it stands on either); more where only the far land is drawn, which is coarse
export const SKIRT = Object.freeze({ tileM: 2, farM: 8 });

const r1 = v => Math.round(v * 10) / 10;
const r2 = v => Math.round(v * 100) / 100;
const r3 = v => Math.round(v * 1000) / 1000;
const hyp = (ax, az, bx, bz) => Math.hypot(bx - ax, bz - az);

// The land as the game draws it, and the roads, houses, junctions and rails, of one decoded folder
export function landOf(world) {
    const tiles = new Map();
    for (const [key, t] of world.tiles) {
        const [tx, tz] = key.split(',').map(Number);
        tiles.set(key, { tx, tz, heights: t.heights, zones: t.zones });
    }
    // A tile's height on the two triangles the game draws (TerrainMesh.heightAt: split along the 01-10 diagonal)
    const tileAt = (x, z) => {
        const tx = Math.floor(x / TILE_M), tz = Math.floor(z / TILE_M);
        const t = tiles.get(`${tx},${tz}`);
        if (!t) return null;
        const fx = (x - tx * TILE_M) / CELL_M, fz = (z - tz * TILE_M) / CELL_M;
        const i = Math.max(0, Math.min(TILE_N - 2, Math.floor(fx))), j = Math.max(0, Math.min(TILE_N - 2, Math.floor(fz)));
        const u = Math.max(0, Math.min(1, fx - i)), v = Math.max(0, Math.min(1, fz - j));
        const h = t.heights;
        const h00 = h[j * TILE_N + i], h10 = h[j * TILE_N + i + 1], h01 = h[(j + 1) * TILE_N + i], h11 = h[(j + 1) * TILE_N + i + 1];
        return u + v <= 1 ? h00 + u * (h10 - h00) + v * (h01 - h00) : h11 + (1 - u) * (h01 - h11) + (1 - v) * (h10 - h11);
    };
    const grid = (g, values, x, z, none = null) => {
        if (!g) return none;
        const fx = (x - g.x0) / g.cell, fz = (z - g.z0) / g.cell;
        const i = Math.floor(fx), j = Math.floor(fz);
        if (i < 0 || j < 0 || i + 1 >= g.nx || j + 1 >= g.nz) return none;
        const at = (a, b) => values[b * g.nx + a];
        const v = [at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)];
        if (v.some(h => h === -32768)) return none;
        const u = fx - i, w = fz - j;
        return (v[0] * (1 - u) + v[1] * u) * (1 - w) + (v[2] * (1 - u) + v[3] * u) * w;
    };
    const far = world.far, sink = world.farSink;
    // The far grid as drawn: far.bin less its sink (8 m where no sink file), then each far level past the one within it
    const farAt = (x, z) => {
        const y = grid(far, far.data, x, z);
        if (y !== null) return y - (sink ? grid(far, sink, x, z, 8) : 8);
        for (const level of world.farLevels || []) {
            const h = grid(level, level.heights, x, z);
            if (h !== null) return h;
        }
        return null;
    };
    // The drawn land: the tile where the folder has one, else the far land; `low` the lower of the two (the tile is
    // drawn only while it is near the bike, the far grid under it otherwise)
    const drawn = (x, z) => { const t = tileAt(x, z); return t !== null ? t : farAt(x, z); };
    const low = (x, z) => { const t = tileAt(x, z), f = farAt(x, z); return t === null ? f : f === null ? t : Math.min(t, f); };

    // Every road's band: a spatial hash of segments with their half band (half the width and the verge)
    const CELL = 64, bands = new Map();
    const add = (key, item) => { if (!bands.has(key)) bands.set(key, []); bands.get(key).push(item); };
    for (const e of world.edges) {
        for (let k = 0; k + 1 < e.x.length; k++) {
            const ax = e.x[k], az = e.z[k], bx = e.x[k + 1], bz = e.z[k + 1];
            const half = Math.max(e.width[k], e.width[k + 1]) / 2 + CLEAR.vergeM;
            const item = { ax, az, bx, bz, ay: e.y[k], by: e.y[k + 1], half, edge: e.id, ride: e.onRide, tube: ((e.flags[k] | e.flags[k + 1]) & 5) !== 0 };
            const x0 = Math.floor((Math.min(ax, bx) - half) / CELL), x1 = Math.floor((Math.max(ax, bx) + half) / CELL);
            const z0 = Math.floor((Math.min(az, bz) - half) / CELL), z1 = Math.floor((Math.max(az, bz) + half) / CELL);
            for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) add(`${i},${j}`, item);
        }
    }
    const segDist = (s, x, z) => {
        const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz;
        const t = l2 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)) : 0;
        return { d: hyp(x, z, s.ax + dx * t, s.az + dz * t), y: s.ay + (s.by - s.ay) * t };
    };
    // The roads within `r` of (x, z) past their band: [{ d (from the band's edge), y, ride, tube }]
    const roadsNear = (x, z, r) => {
        const out = [], seen = new Set();
        const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL);
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const s of bands.get(`${i},${j}`) || []) {
            if (seen.has(s)) continue;
            seen.add(s);
            const { d, y } = segDist(s, x, z);
            if (d - s.half <= r) out.push({ d: d - s.half, y, ride: s.ride, tube: s.tube, edge: s.edge });
        }
        return out;
    };
    const junctions = world.nodes.filter(n => n.degree >= 3);
    const houses = world.buildings;
    // How far (x, z) is inside or out of a house's walls (negative inside)
    const houseGap = (b, x, z) => {
        const dx = x - b.x, dz = z - b.z, c = Math.cos(b.heading), s = Math.sin(b.heading);
        const across = Math.abs(dx * c - dz * s) - b.w / 2, along = Math.abs(dx * s + dz * c) - b.d / 2;
        return across > 0 || along > 0 ? Math.hypot(Math.max(0, across), Math.max(0, along)) : Math.max(across, along);
    };
    const ride = [];
    for (const e of world.edges) if (e.onRide) for (let k = 0; k < e.x.length; k++) ride.push([e.x[k], e.z[k], e.y[k]]);
    return { tileAt, farAt, drawn, low, roadsNear, junctions, houses, houseGap, ride, hasTile: (x, z) => tiles.has(`${Math.floor(x / TILE_M)},${Math.floor(z / TILE_M)}`) };
}

// Why a foot of radius `r` at (x, z) may not stand there: a road's band, a junction, a house or a rail; null when clear
export function blocked(land, rails, x, z, r, { skip = null } = {}) {
    const road = land.roadsNear(x, z, r + CLEAR.roadM)[0];
    if (road) return road.tube ? 'tube' : 'road';
    if (land.junctions.some(n => hyp(x, z, n.x, n.z) < r + CLEAR.junctionM)) return 'junction';
    for (const b of land.houses) {
        if (skip && skip.has(b)) continue;
        if (Math.abs(b.x - x) + Math.abs(b.z - z) > b.w + b.d + r + 10) continue;
        if (land.houseGap(b, x, z) < r + CLEAR.houseM) return 'house';
    }
    for (const line of rails) for (let k = 0; k + 1 < line.length; k++) {
        const [ax, az] = line[k], [bx, bz] = line[k + 1];
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
        const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
        if (hyp(x, z, ax + dx * t, az + dz * t) < r + CLEAR.railM) return 'rail';
    }
    return null;
}

// The point of a polygon ring nearest (x, z), and whether (x, z) is inside it
const inRing = (ring, x, z) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const ringGap = (ring, x, z) => {
    if (inRing(ring, x, z)) return 0;
    let best = Infinity;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [ax, az] = ring[j], [bx, bz] = ring[i], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
        const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
        best = Math.min(best, hyp(x, z, ax + dx * t, az + dz * t));
    }
    return best;
};

// A line's vertices cut into its stations and its pylons. A station is a line's end with the vertices within its
// kind's `stationM` of it, or a run of two or more short level segments between (a middle station: the rope runs on
// through it), or a mapped stop beside a vertex. Returns [{ role: 'station'|'pylon', pts: [[x, z, y]] }] in order
export function splitLine(pts, kind, stops = []) {
    const K = KINDS[kind];
    const n = pts.length;
    const along = [0];
    for (let k = 1; k < n; k++) along.push(along[k - 1] + hyp(pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1]));
    const total = along[n - 1], reach = Math.min(K.stationM, total / 2);
    // Each vertex's station: 'a' the first end's, 'b' the last end's, 'm' a middle station's, null a pylon
    const label = new Array(n).fill(null);
    label[0] = 'a';
    label[n - 1] = 'b';
    const flat = (a, b) => hyp(pts[a][0], pts[a][1], pts[b][0], pts[b][1]) < 40 && Math.abs(pts[a][2] - pts[b][2]) < 1;
    for (let k = 1; k < n - 1; k++) {
        if (along[k] <= reach && label[k - 1] === 'a') label[k] = 'a';
        else if (total - along[k] <= reach) label[k] = 'b';
        // (level and short on both sides, or beside a mapped stop: inside a middle station)
        else if ((flat(k - 1, k) && flat(k, k + 1)) || stops.some(s => hyp(s[0], s[1], pts[k][0], pts[k][1]) < 25)) label[k] = 'm';
    }
    const out = [];
    for (let k = 0; k < n; k++) {
        const last = out[out.length - 1];
        if (label[k] && last && last.label === label[k] && label[k - 1] === label[k]) last.pts.push(pts[k]);
        else out.push({ role: label[k] ? 'station' : 'pylon', label: label[k], pts: [pts[k]] });
    }
    return out.map(({ role, pts: p }) => ({ role, pts: p }));
}

// The rope's height at t (0 to 1) of a span from y0 to y1 with `sag` metres at its middle (a parabola: the catenary
// of a rope this taut, within centimetres)
export const ropeY = (y0, y1, sag, t) => y0 + (y1 - y0) * t - 4 * sag * t * (1 - t);

// The two lanes' offsets across a line's point k (the mean of its spans' normals), unit
function across(points, k) {
    const a = points[Math.max(0, k - 1)], b = points[Math.min(points.length - 1, k + 1)];
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    return [dz / l, -dx / l];
}

// The worst of a span's checks at its sag: the least margin of a cabin's floor over the land (and over a road), with
// where; both lanes. Negative is a fault
export function spanMargin(land, points, k, sag, kind, { roads = true } = {}) {
    const K = KINDS[kind], a = points[k], b = points[k + 1];
    const L = hyp(a.x, a.z, b.x, b.z), steps = Math.max(2, Math.ceil(L / 2));
    const na = across(points, k), nb = across(points, k + 1);
    let worst = { margin: Infinity, t: 0.5, what: null };
    for (let i = 1; i < steps; i++) {
        const t = i / steps, y = ropeY(a.y, b.y, sag, t);
        const fromEnd = Math.min(t * L, (1 - t) * L);
        const fromStation = Math.min(a.station ? t * L : Infinity, b.station ? (1 - t) * L : Infinity);
        const ramp = Math.max(0, Math.min(1, (fromStation - CLEAR.approachM) / CLEAR.rampM));
        for (const side of [-1, 1]) {
            const ox = (na[0] * (1 - t) + nb[0] * t) * side * K.gauge / 2, oz = (na[1] * (1 - t) + nb[1] * t) * side * K.gauge / 2;
            const x = a.x + (b.x - a.x) * t + ox, z = a.z + (b.z - a.z) * t + oz;
            const g = land.drawn(x, z);
            if (g === null) continue;
            const m = Math.min(y - g - CLEAR.ropeClearM, y - K.hang - g - K.clear * ramp + (1 - ramp) * K.hang) - CLEAR.slackM;
            if (m < worst.margin) worst = { margin: m, t, what: 'land', fromEnd };
            if (roads) for (const r of land.roadsNear(x, z, 0)) {
                if (r.tube) continue;
                const mr = y - K.hang - r.y - CLEAR.roadOverM - CLEAR.slackM;
                if (mr < worst.margin) worst = { margin: mr, t, what: 'road', fromEnd };
            }
        }
    }
    return worst;
}

// The real ground under (x, z): swissALTI3D's 2 m where the cache holds it, else the 50 m pool's mean
function realGround(dem, pool, x, z, origin) {
    const e = x + origin.e0, n = origin.n0 - z;
    if (dem) {
        const y = dem.sample(e, n);
        if (Number.isFinite(y)) return y;
    }
    return pool ? pool(e, n) : NaN;
}

// Where along a line a foot may stand near `t0` of span k (0 to 1): sliding along the span both ways by `slideStepM`
// up to `slideM`, keeping CLEAR.minGapM off the span's ends. { x, z, t } or null
function clearSpot(land, rails, a, b, t0, r) {
    const L = hyp(a.x, a.z, b.x, b.z);
    for (let d = 0; d <= CLEAR.slideM; d += CLEAR.slideStepM) {
        for (const s of d ? [1, -1] : [1]) {
            const t = t0 + (s * d) / L;
            if (t * L < CLEAR.minGapM || (1 - t) * L < CLEAR.minGapM) continue;
            const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
            if (!blocked(land, rails, x, z, r)) return { x, z, t };
        }
    }
    return null;
}

// One line's stations, pylons and spans, laid on the folder's land. `raw` { id, kind, closed, service, pts (local
// [x, z, y]) }; `src` the source's footprints, stops, rails and real ground. Returns the line, or { dropped: reason }
export function layLine(raw, land, src, origin) {
    const kind = raw.kind, K = KINDS[kind];
    const parts = splitLine(raw.pts, kind, src.stops);
    const stationsOut = [], skip = new Set(), report = { moved: 0, gone: 0, rule: 0, flat: 0, faults: [] };
    // The stations: a box on the line's heading, from the map's footprint where the end lies in one
    const head = (p, q) => Math.atan2(q[0] - p[0], q[1] - p[1]);
    const points = [];
    parts.forEach((part, index) => {
        const first = part.pts[0], last = part.pts[part.pts.length - 1];
        const x = part.pts.reduce((s, p) => s + p[0], 0) / part.pts.length, z = part.pts.reduce((s, p) => s + p[1], 0) / part.pts.length;
        const prev = parts[Math.max(0, index - 1)].pts, next = parts[Math.min(parts.length - 1, index + 1)].pts;
        const heading = head(index === 0 ? first : prev[prev.length - 1], index === parts.length - 1 ? last : next[0]);
        if (part.role === 'pylon') {
            const ground = realGround(src.dem, src.pool, x, z, origin);
            const height = Math.max(K.minH, Math.min(K.maxH, Number.isFinite(ground) ? first[2] - ground : K.minH * 2));
            points.push({ x, z, heading, height, station: false, source: 'map' });
            return;
        }
        const role = index === 0 || index === parts.length - 1 ? 'end' : 'middle';
        const span = hyp(first[0], first[1], last[0], last[1]);
        // (the footprint the station's points lie in, or the nearest within 15 m of one)
        let ring = null, gap = 15;
        for (const r of src.footprints(x, z, 60)) {
            const g = Math.min(...part.pts.map(p => ringGap(r, p[0], p[1])));
            if (g < gap) { gap = g; ring = r; }
        }
        const c = Math.cos(heading), s = Math.sin(heading);
        let box;
        if (ring) {
            // (the footprint's extent along and across the line, about its own middle)
            const u = ring.map(p => (p[0] - x) * s + (p[1] - z) * c), v = ring.map(p => (p[0] - x) * c - (p[1] - z) * s);
            const along = [Math.min(...u), Math.max(...u)], wide = [Math.min(...v), Math.max(...v)];
            const d = Math.min(70, Math.max(K.station[1] / 2, along[1] - along[0])), w = Math.min(40, Math.max(K.station[0] / 2, wide[1] - wide[0]));
            const mu = (along[0] + along[1]) / 2, mv = (wide[0] + wide[1]) / 2;
            box = { x: x + mu * s + mv * c, z: z + mu * c - mv * s, w, d, mapped: true };
        } else {
            const d = Math.max(K.station[1], span + 6);
            // (an end station reaches back past its end: the bullwheel is in its far end)
            const back = role === 'end' ? (index === 0 ? -1 : 1) * (d / 2 - Math.min(d / 2, 4 + span / 2)) : 0;
            box = { x: x + back * s, z: z + back * c, w: K.station[0], d, mapped: false };
        }
        // (the houses of the folder that stand in the station's box: the game draws the station in their place)
        for (const b of land.houses) {
            const dx = b.x - box.x, dz = b.z - box.z;
            if (Math.abs(dx * c - dz * s) <= box.w / 2 + 2 && Math.abs(dx * s + dz * c) <= box.d / 2 + 2) skip.add(b);
        }
        stationsOut.push({ index: points.length, box, heading, role, span });
        points.push({ x, z, heading, station: true, box, role, mapped: !!ring });
    });
    if (points.length < 2) return { dropped: 'one point' };
    // An end station's rope ends in the middle of its building along the line (the map's end lies on its wall): a
    // loop's wheel and a tram's berth are inside it
    for (const k of [0, points.length - 1]) {
        const p = points[k], q = points[k === 0 ? 1 : k - 1];
        const ux = p.x - q.x, uz = p.z - q.z, l = Math.hypot(ux, uz) || 1;
        const along = ((p.box.x - p.x) * ux + (p.box.z - p.z) * uz) / l;
        p.x += (ux / l) * along;
        p.z += (uz / l) * along;
    }

    // A station's floor: the highest land under its walls; its foot the lowest under them, past both the tile and the
    // far grid; its rope at `cable` over the floor
    for (const p of points) {
        if (!p.station) continue;
        const b = p.box, c = Math.cos(p.heading), s = Math.sin(p.heading);
        const at = [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]].map(([i, j]) => [b.x + (i * b.w / 2) * c + (j * b.d / 2) * s, b.z - (i * b.w / 2) * s + (j * b.d / 2) * c]);
        const high = Math.max(...at.map(([x, z]) => land.drawn(x, z)).filter(Number.isFinite));
        const lowY = Math.min(...at.map(([x, z]) => land.low(x, z)).filter(Number.isFinite));
        if (!Number.isFinite(high)) return { dropped: 'station off the land' };
        p.floor = high - 0.1;
        p.foot = lowY - (land.hasTile(b.x, b.z) ? SKIRT.tileM : SKIRT.farM);
        // (a service line's cabin is 0.6 times the size: WorldCableCars.SERVICE)
        p.y = p.floor + K.cable * (raw.service ? 0.6 : 1);
        const why = blocked(land, src.rails, b.x, b.z, 0, { skip });
        p.blocked = why;
    }

    // The pylons the map has: a pylon in a road's band, a junction, a house or on a rail slides along its line to the
    // nearest clear place (keeping its height over the land), or goes; its top is its height over the drawn land
    for (let k = 1; k < points.length - 1; k++) {
        const p = points[k];
        if (p.station) continue;
        if (blocked(land, src.rails, p.x, p.z, K.foot)) {
            const a = points[k - 1], b = points[k + 1];
            // (try along each of the two spans it joins)
            const spot = clearSpot(land, src.rails, p, b, 0, K.foot) || clearSpot(land, src.rails, p, a, 0, K.foot);
            if (spot) { p.x = spot.x; p.z = spot.z; p.source = 'moved'; report.moved++; }
            else { p.gone = true; report.gone++; }
        }
    }
    for (let k = points.length - 2; k > 0; k--) if (points[k].gone) points.splice(k, 1);
    const footOf = p => {
        const g = land.drawn(p.x, p.z), l = land.low(p.x, p.z);
        return { g, foot: Math.min(g, l) - (land.hasTile(p.x, p.z) ? SKIRT.tileM : SKIRT.farM) };
    };
    for (const p of points) {
        if (p.station) continue;
        const { g, foot } = footOf(p);
        if (!Number.isFinite(g)) return { dropped: 'pylon off the land' };
        p.ground = g;
        p.foot = foot;
        p.y = g + p.height;
    }

    // The spans: a span longer than the kind's longest, or whose straight rope would bring a cabin's floor nearer the
    // land or a road than the kind allows, gets a pylon by rule at its worst place (slid clear), as high as that place
    // needs; then each span takes the kind's sag, less where the land or a road under it needs less
    for (let pass = 0; pass < 24; pass++) {
        let added = false;
        for (let k = 0; k + 1 < points.length && !added; k++) {
            const a = points[k], b = points[k + 1], L = hyp(a.x, a.z, b.x, b.z);
            const straight = spanMargin(land, points, k, 0, kind);
            const long = L > K.maxSpan;
            if (!long && straight.margin >= 0) continue;
            if (!long && straight.fromEnd < CLEAR.minGapM) continue;
            const t0 = long ? 0.5 : straight.t;
            const spot = clearSpot(land, src.rails, a, b, t0, K.foot);
            if (!spot) continue;
            const g = land.drawn(spot.x, spot.z);
            const chord = a.y + (b.y - a.y) * spot.t;
            const need = straight.margin < 0 ? chord - straight.margin + 1 : chord;
            const height = Math.max(K.minH, Math.min(K.maxH, need - g));
            const heading = Math.atan2(b.x - a.x, b.z - a.z);
            const p = { x: spot.x, z: spot.z, heading, height, station: false, source: 'rule' };
            const f = footOf(p);
            p.ground = f.g; p.foot = f.foot; p.y = f.g + height;
            points.splice(k + 1, 0, p);
            report.rule++;
            added = true;
        }
        if (!added) break;
    }
    // A span still short of its clearance raises the pylons at its ends (the nearer the fault, the more), up to
    // CLEAR.raise of the kind's tallest over the land
    for (let pass = 0; pass < 12; pass++) {
        let raised = false;
        for (let k = 0; k + 1 < points.length; k++) {
            const m = spanMargin(land, points, k, 0, kind);
            if (m.margin >= 0) continue;
            const a = points[k], b = points[k + 1], need = -m.margin + 0.25;
            // (a station's platform rises with its rope where a road or a bank under its approach needs it)
            const ends = [[a, 1 - m.t], [b, m.t]].filter(([p]) => !p.station || m.fromEnd < CLEAR.approachM + CLEAR.rampM);
            const weight = ends.reduce((w, [, f]) => w + f, 0);
            for (const [p, f] of ends) {
                const room = p.station ? p.floor + K.cable * (raw.service ? 0.6 : 1) + CLEAR.stationRaiseM - p.y : K.maxH * CLEAR.raise - (p.y - p.ground);
                const up = Math.min(room, weight > 0 ? (need * f) / (weight * Math.max(f, 0.2)) : 0);
                if (up > 0.01) { p.y += up; p.raised = true; raised = true; }
            }
        }
        if (!raised) break;
    }
    const sags = [];
    for (let k = 0; k + 1 < points.length; k++) {
        const a = points[k], b = points[k + 1], L = hyp(a.x, a.z, b.x, b.z);
        let sag = K.sag * L;
        for (let i = 0; i < 10 && spanMargin(land, points, k, sag, kind).margin < 0; i++) sag *= 0.7;
        if (spanMargin(land, points, k, sag, kind).margin < 0) { sag = 0; report.flat++; }
        const m = spanMargin(land, points, k, sag, kind);
        if (m.margin < 0) report.faults.push({ span: k, what: m.what, margin: r2(m.margin), at: r1(m.t * L) });
        sags.push(r2(sag));
    }
    // A pylon turned to the rope's way through it: the mean of its two spans
    for (let k = 1; k + 1 < points.length; k++) {
        const p = points[k];
        if (p.station) continue;
        const a = points[k - 1], b = points[k + 1];
        const h1 = Math.atan2(p.x - a.x, p.z - a.z), h2 = Math.atan2(b.x - p.x, b.z - p.z);
        p.heading = Math.atan2(Math.sin(h1) + Math.sin(h2), Math.cos(h1) + Math.cos(h2));
    }
    // Valley and mountain: the lower end and the higher
    const ends = [points[0], points[points.length - 1]];
    const valley = ends[0].floor <= ends[1].floor ? 0 : 1;
    ends[valley].role = 'valley';
    ends[1 - valley].role = 'mountain';
    report.raised = points.filter(p => p.raised).length;
    return {
        line: {
            id: raw.id, kind, closed: !!raw.closed, service: !!raw.service,
            points: points.map(p => p.station
                ? { station: p.role, x: r2(p.x), z: r2(p.z), y: r2(p.y), heading: r3(p.heading), floor: r2(p.floor), foot: r2(p.foot), box: { x: r2(p.box.x), z: r2(p.box.z), w: r1(p.box.w), d: r1(p.box.d) }, mapped: p.mapped }
                : { pylon: p.source, x: r2(p.x), z: r2(p.z), y: r2(p.y), heading: r3(p.heading), foot: r2(p.foot) }),
            sags
        },
        skip: [...skip],
        report: { ...report, stationsBlocked: points.filter(p => p.station && p.blocked).map(p => p.blocked) }
    };
}

// Whether a line is seen from the ride: a station or a pylon's top within REACH.farM of a ride point REACH.rideStepM
// apart, with the drawn land under the line between them all the way
export function seenFromRide(land, line) {
    const targets = line.points.map(p => [p.x, p.z, p.station ? p.floor + 4 : p.y]);
    const ride = [];
    let last = null;
    for (const p of land.ride) if (!last || hyp(last[0], last[1], p[0], p[1]) >= REACH.rideStepM) { ride.push(p); last = p; }
    for (const [ex, ez, ey0] of ride) {
        const ey = ey0 + REACH.eyeM;
        for (const [tx, tz, ty] of targets) {
            const d = hyp(ex, ez, tx, tz);
            if (d > REACH.farM) continue;
            const steps = Math.max(2, Math.ceil(d / REACH.rayStepM));
            let clear = true;
            // (not the last REACH.ownM before the target: it stands on its own hill)
            for (let i = 1; i < steps && clear && (1 - i / steps) * d > REACH.ownM; i++) {
                const t = i / steps, g = land.drawn(ex + (tx - ex) * t, ez + (tz - ez) * t);
                if (g !== null && g > ey + (ty - ey) * t) clear = false;
            }
            if (clear) return true;
        }
    }
    return false;
}

// The least horizontal distance from a raw line to the ride
function rideDistance(land, pts) {
    let best = Infinity;
    for (const [x, z] of pts) for (let k = 0; k < land.ride.length; k += 4) best = Math.min(best, hyp(x, z, land.ride[k][0], land.ride[k][1]));
    return best;
}

// Every line of `src` the folder shows, laid on its land. Pure: the same source and world give the same result
export function buildCableCars(world, src) {
    const land = landOf(world);
    const origin = world.manifest.origin;
    const lines = [], skip = new Set(), report = [];
    for (const raw of src.lines.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
        if (!KINDS[raw.kind] || raw.pts.length < 2) continue;
        const d = rideDistance(land, raw.pts);
        if (d > REACH.farM) continue;
        const laid = layLine(raw, land, src, origin);
        if (laid.dropped) { report.push({ id: raw.id, kind: raw.kind, dropped: laid.dropped, d: Math.round(d) }); continue; }
        const seen = d <= REACH.landM || seenFromRide(land, laid.line);
        if (!seen) { report.push({ id: raw.id, kind: raw.kind, dropped: 'not seen', d: Math.round(d) }); continue; }
        lines.push(laid.line);
        for (const b of laid.skip) skip.add(b);
        report.push({ id: raw.id, kind: raw.kind, d: Math.round(d), ...laid.report });
    }
    const buildings = world.buildings.filter(b => skip.has(b)).map(b => [r3(b.x), r3(b.z)]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return { file: { format: FORMAT, source: 'swissTLM3D 2026-02', reach: { landM: REACH.landM, farM: REACH.farM }, lines }, buildings, report };
}

// The source from the GeoPackage and the cache's elevation, in the folder's local metres
export async function sourceFromGpkg(gpkg, world, { cacheDir }) {
    const o = world.manifest.origin;
    const local = p => [p[0] - o.e0, o.n0 - p[1], p[2]];
    const ride = [];
    for (const e of world.edges) if (e.onRide) for (let k = 0; k < e.x.length; k++) ride.push([e.x[k], e.z[k]]);
    const xs = ride.map(p => p[0]), zs = ride.map(p => p[1]);
    const R = REACH.farM + 500;
    const bbox = [o.e0 + Math.min(...xs) - R, o.n0 - Math.max(...zs) - R, o.e0 + Math.max(...xs) + R, o.n0 - Math.min(...zs) + R];
    const lines = [];
    for (const row of gpkg.query('tlm_oev_uebrige_bahn', bbox)) {
        const kind = KIND_OF[row.objektart];
        if (!kind) continue;
        const c = row.geom.coordinates, pts = (typeof c[0][0] === 'number' ? c : c.flat()).map(local);
        const id = row.uuid ? String(row.uuid).replace(/[{}-]/g, '').slice(0, 8).toUpperCase() : String(row.id);
        lines.push({ id, kind, closed: row.ausser_betrieb === 'Wahr', service: row.betriebsbahn === 'Wahr', pts });
    }
    const stops = gpkg.query('tlm_oev_haltestelle', bbox, { where: "objektart = 'Uebrige Bahnen'" }).map(r => local(r.geom.coordinates));
    const rails = gpkg.query('tlm_oev_eisenbahn', bbox).map(r => { const c = r.geom.coordinates; return (typeof c[0][0] === 'number' ? c : c.flat()).map(local); });
    const footprints = (x, z, r) => gpkg.query('tlm_bauten_gebaeude_footprint', [x + o.e0 - r, o.n0 - z - r, x + o.e0 + r, o.n0 - z + r])
        .map(row => row.geom.type === 'MultiPolygon' ? row.geom.coordinates[0][0] : row.geom.coordinates[0])
        .map(ring => ring.map(p => local(p)));
    // The real ground: the 2 m tiles the cache holds under the lines, else the 50 m pool
    const dem = new Dem(path.join(cacheDir, 'alti3d', '2m'));
    for (const l of lines) for (const p of l.pts) await dem.preload([p[0] + o.e0 - 4, o.n0 - p[1] - 4, p[0] + o.e0 + 4, o.n0 - p[1] + 4]);
    const poolDir = path.join(cacheDir, 'alti3d', 'far50'), pools = new Map();
    const pool = (e, n) => {
        const ke = Math.floor(e / 1000), kn = Math.floor(n / 1000), key = `${ke}-${kn}`;
        if (!pools.has(key)) {
            const file = path.join(poolDir, `${key}.bin`);
            pools.set(key, fs.existsSync(file) ? new Float32Array(new Uint8Array(fs.readFileSync(file)).buffer, 0, 400) : null);
        }
        const mean = pools.get(key);
        if (!mean) return NaN;
        const i = Math.min(19, Math.floor((e - ke * 1000) / 50)), j = Math.min(19, Math.floor(((kn + 1) * 1000 - n) / 50));
        return mean[j * 20 + i];
    };
    return { lines, stops, rails, footprints, dem, pool };
}

// Writes one folder's cablecars.json, names it in the manifest with the stations' buildings, and seals the folder
export async function writeCableCars(dir, { cacheDir = resolveCacheDir(), gpkgFile = null, dry = false } = {}) {
    const world = decodeWorld(dir);
    const file = gpkgFile || findGpkg(path.join(cacheDir, 'tlm'));
    if (!file) throw new Error(`no swissTLM3D GeoPackage under ${path.join(cacheDir, 'tlm')} (node tools/world/cache.mjs tlm)`);
    const gpkg = new GeoPackage(file);
    let made;
    try { made = buildCableCars(world, await sourceFromGpkg(gpkg, world, { cacheDir })); } finally { gpkg.close(); }
    if (dry) return made;
    fs.writeFileSync(path.join(dir, FILE), `${JSON.stringify(made.file)}\n`);
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    manifest.cableCars = { file: FILE, lines: made.file.lines.length, buildings: made.buildings };
    seal(dir, manifest, v => Buffer.from(`${JSON.stringify(v)}\n`));
    return made;
}

export async function main(argv = []) {
    const arg = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
    const folders = arg('--folders') ? arg('--folders').split(',') : Object.keys(readTour().folders());
    const cacheDir = arg('--cache') ? path.resolve(arg('--cache')) : resolveCacheDir();
    const dry = argv.includes('--dry');
    for (const folder of folders) {
        const made = await writeCableCars(path.join(ROOT, folder), { cacheDir, dry });
        const kinds = {};
        for (const l of made.file.lines) kinds[l.kind] = (kinds[l.kind] || 0) + 1;
        console.error(`${folder}: ${made.file.lines.length} lines ${JSON.stringify(kinds)}, ${made.buildings.length} station buildings`);
        for (const r of made.report) console.error(`  ${r.id} ${r.kind} ${r.d} m${r.dropped ? ` dropped: ${r.dropped}` : ` moved ${r.moved} gone ${r.gone} rule ${r.rule} raised ${r.raised} flat ${r.flat}${r.faults.length ? ` faults ${JSON.stringify(r.faults)}` : ''}${r.stationsBlocked.length ? ` stations ${r.stationsBlocked.join(',')}` : ''}`}`);
    }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    main(process.argv.slice(2)).catch(error => { console.error(error.stack || error.message); process.exit(2); });
}
