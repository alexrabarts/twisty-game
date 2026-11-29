// The speed limits, the towns and the passes along a folder's ride, for the road signs (js/world/roadsigns.js).
//   node tools/world/limits.mjs [--folders world/,worlds/airolo/,...] [--cache <dir>]
//
// The limits are OpenStreetMap's (`maxspeed` on the highway ways over the folder's area, from the Overpass API: ODbL,
// credited in the manifest). The raw answer is kept in the cache (cache.mjs: never in the repo) under osm/, by its box,
// so a second run reads the same bytes and writes the same files. The towns and the passes are swissTLM3D's, the data
// the game is built from: a town is a run of the ride inside a settlement's area (tlm_namen_siedlungsname, `Ort`)
// whose limit is the urban one; a pass is a named pass point (tlm_namen_name_pkt, `Pass`) beside the ride.
//
// What it writes into the manifest (the ride's forward frame, as every other distance):
//   limits  { source, osmBase, ride: [[s0, s1, kmh]], sides: { edgeId: [[t0, t1, kmh]] } } (t: metres along the edge
//           from its node a)
//   towns   [{ s0, s1, name }]
//   passes  [{ s, name, heightM }]
// and the OSM credit after the folder's own. Then seals the folder (SHA256SUMS, dataHash) as tour.mjs does.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { decodeWorld } from './encode.mjs';
import { rideSamples } from './stations.mjs';
import { resolveCacheDir, findGpkg } from './cache.mjs';
import { lv95ToWgs84, wgs84ToLv95 } from './dem.mjs';
import { GeoPackage } from './gpkg.mjs';
import { seal, readTour } from './tour.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');

export const OSM_CREDIT = 'Speed limits © OpenStreetMap contributors, ODbL';
export const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
// Overpass answers 406 to a request with no User-Agent
export const USER_AGENT = 'twisty-game-world-importer/1.0 (speed limits for road signs)';

// The rule's numbers:
//   defaults   the Swiss general limits (km/h) by the zone OSM names, and for a way with no tag: urban inside a town,
//              rural outside it
//   reachM     an OSM way counts for a sample of the ride when it passes within this of the road's edge
//   alignCos   and runs with it (the cosine of the angle between them), so a crossing road is not read
//   stepM      the ride is read every stepM metres
//   minRunM    a run of one limit shorter than this joins the longer of its neighbours (a mapped way's end a few metres
//              off a sign)
//   townMinM   a town is at least this long
//   passM      a pass point within this of the ride is the ride's pass
//   marginM    the OSM box reaches this far past the ride's and the side roads' samples
export const LIMIT = Object.freeze({
    defaults: Object.freeze({ urban: 50, rural: 80, motorway: 120, trunk: 100 }),
    reachM: 10, alignCos: 0.8, stepM: 5, minRunM: 120, townMinM: 150, passM: 400, marginM: 300
});

// The highway classes a car may drive (OSM `highway`): the ways read for a limit
export const DRIVEN = Object.freeze(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'service', 'track', 'living_street', 'road', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link']);

// A `maxspeed` value as km/h, or null where it gives none (no tag, `none`, `signals`, `walk`, a value not understood)
export function limitOf(value) {
    if (value === undefined || value === null) return null;
    const text = String(value).split(';')[0].trim();
    const zone = /^CH:(urban|rural|motorway|trunk)$/i.exec(text);
    if (zone) return LIMIT.defaults[zone[1].toLowerCase()];
    const number = /^(\d+(?:\.\d+)?)\s*(mph|km\/h|kmh)?$/i.exec(text);
    if (!number) return null;
    const v = Number(number[1]);
    if (!(v > 0 && v <= 150)) return null;
    return Math.round(number[2] && number[2].toLowerCase() === 'mph' ? v * 1.609344 : v);
}

// The limit a way gives (its `maxspeed`, else the zone of `source:maxspeed` or `zone:maxspeed`), or null
export function wayLimit(tags = {}) {
    for (const key of ['maxspeed', 'source:maxspeed', 'zone:maxspeed']) {
        const v = limitOf(tags[key]);
        if (v !== null) return v;
    }
    return null;
}

// The Overpass query: every driven way with its geometry and tags, and every traffic sign node, in a WGS84 box
export function overpassQuery([south, west, north, east]) {
    const box = [south, west, north, east].map(v => v.toFixed(5)).join(',');
    return `[out:json][timeout:180];(way["highway"~"^(${DRIVEN.join('|')})$"](${box});node["traffic_sign"](${box}););out geom tags;`;
}

// The raw Overpass answer for a box, from the cache or fetched (with retries: the public server answers 429 and 50x
// when it is busy). Kept under <cache>/osm/ by the box, never in the repo
export function overpass(box, { cacheDir = resolveCacheDir(), log = console.error, fetchFn = null } = {}) {
    const dir = path.join(cacheDir, 'osm');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `highways-${box.map(v => v.toFixed(4)).join('_')}.json`);
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
    const query = overpassQuery(box);
    let last = null;
    for (let attempt = 1; attempt <= 6; attempt++) {
        try {
            const text = fetchFn ? fetchFn(query) : execFileSync('curl', ['-sS', '-m', '300', '-A', USER_AGENT, '-w', '\n%{http_code}', '--data-urlencode', `data=${query}`, OVERPASS_URL], { encoding: 'utf8', maxBuffer: 1 << 30 });
            const cut = text.lastIndexOf('\n');
            const code = fetchFn ? 200 : Number(text.slice(cut + 1));
            const body = fetchFn ? text : text.slice(0, cut);
            if (code !== 200) throw new Error(`HTTP ${code}`);
            const json = JSON.parse(body);
            if (!Array.isArray(json.elements)) throw new Error('no elements in the answer');
            fs.writeFileSync(file, body);
            log(`osm: ${json.elements.length} elements for ${box.join(',')} (${json.osm3s && json.osm3s.timestamp_osm_base})`);
            return json;
        } catch (error) {
            last = error;
            log(`osm: attempt ${attempt} failed (${error.message}); trying again`);
            execFileSync('sleep', [String(10 * attempt)]);
        }
    }
    throw new Error(`overpass: no answer for ${box.join(',')}: ${last && last.message}`);
}

const local = ({ e0, n0 }) => (lon, lat) => {
    const { e, n } = wgs84ToLv95(lon, lat);
    return [e - e0, -(n - n0)];
};

// The WGS84 box [south, west, north, east] round the folder's ride and side roads, marginM past them
export function boxOf(world, marginM = LIMIT.marginM) {
    const { e0, n0 } = world.manifest.origin;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const e of world.edges) for (let i = 0; i < e.x.length; i++) {
        x0 = Math.min(x0, e.x[i]); x1 = Math.max(x1, e.x[i]); z0 = Math.min(z0, e.z[i]); z1 = Math.max(z1, e.z[i]);
    }
    const corners = [[x0 - marginM, z0 - marginM], [x1 + marginM, z1 + marginM], [x0 - marginM, z1 + marginM], [x1 + marginM, z0 - marginM]].map(([x, z]) => lv95ToWgs84(x + e0, n0 - z));
    // (rounded out to 0.001 degrees, so the cache file's name is the same for the same ride)
    const lo = v => Math.floor(v * 1000) / 1000, hi = v => Math.ceil(v * 1000) / 1000;
    return [lo(Math.min(...corners.map(c => c.lat))), lo(Math.min(...corners.map(c => c.lon))), hi(Math.max(...corners.map(c => c.lat))), hi(Math.max(...corners.map(c => c.lon)))];
}

// The driven ways as segments in the world's metres, in a 50 m hash: { near(x, z, reach) -> [{ax, az, bx, bz, limit, tags}] }
export function wayIndex(osm, origin) {
    const to = local(origin);
    const cell = 50, hash = new Map(), segments = [];
    for (const el of osm.elements || []) {
        if (el.type !== 'way' || !Array.isArray(el.geometry) || !el.tags || !DRIVEN.includes(el.tags.highway)) continue;
        const limit = wayLimit(el.tags);
        const pts = el.geometry.map(g => to(g.lon, g.lat));
        for (let i = 0; i + 1 < pts.length; i++) {
            const g = { ax: pts[i][0], az: pts[i][1], bx: pts[i + 1][0], bz: pts[i + 1][1], limit, way: el.id, highway: el.tags.highway };
            const ref = segments.push(g) - 1;
            for (let cx = Math.floor(Math.min(g.ax, g.bx) / cell); cx <= Math.floor(Math.max(g.ax, g.bx) / cell); cx++) {
                for (let cz = Math.floor(Math.min(g.az, g.bz) / cell); cz <= Math.floor(Math.max(g.az, g.bz) / cell); cz++) {
                    const key = `${cx},${cz}`;
                    (hash.get(key) || hash.set(key, []).get(key)).push(ref);
                }
            }
        }
    }
    return {
        count: segments.length,
        // The nearest way that runs with heading `heading` (radians, the samples' convention) within `reach` of (x, z):
        // {limit, distance, way} or null
        nearest(x, z, heading, reach) {
            const fx = Math.sin(heading), fz = Math.cos(heading);
            let best = null;
            const seen = new Set();
            for (let cx = Math.floor((x - reach) / cell); cx <= Math.floor((x + reach) / cell); cx++) {
                for (let cz = Math.floor((z - reach) / cell); cz <= Math.floor((z + reach) / cell); cz++) {
                    for (const ref of hash.get(`${cx},${cz}`) || []) {
                        if (seen.has(ref)) continue;
                        seen.add(ref);
                        const g = segments[ref];
                        const dx = g.bx - g.ax, dz = g.bz - g.az, run = Math.hypot(dx, dz);
                        if (run < 1e-6) continue;
                        if (Math.abs((dx * fx + dz * fz) / run) < LIMIT.alignCos) continue;
                        const t = Math.max(0, Math.min(1, ((x - g.ax) * dx + (z - g.az) * dz) / (run * run)));
                        const d = Math.hypot(g.ax + dx * t - x, g.az + dz * t - z);
                        if (d <= reach && (!best || d < best.distance)) best = { limit: g.limit, distance: d, way: g.way };
                    }
                }
            }
            return best;
        }
    };
}

// The traffic sign nodes that state a limit or a town's edge, in the world's metres: [{x, z, kind, value}]. Only read
// to check where the rule puts the signs (the report), never to place one
export function signNodes(osm, origin) {
    const to = local(origin), out = [];
    for (const el of osm.elements || []) {
        if (el.type !== 'node' || !el.tags || !el.tags.traffic_sign) continue;
        const text = el.tags.traffic_sign;
        const [x, z] = to(el.lon, el.lat);
        if (/city_limit/i.test(text)) out.push({ x, z, kind: 'town', value: text });
        else if (/maxspeed|CH:2\.30/i.test(text)) out.push({ x, z, kind: 'limit', value: limitOf(el.tags.maxspeed) ?? text });
    }
    return out;
}

// Whether (x, z) lies in a polygon given as rings of [x, z] (even-odd)
export function inRings(rings, x, z) {
    let inside = false;
    for (const ring of rings) {
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const [xi, zi] = ring[i], [xj, zj] = ring[j];
            if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
        }
    }
    return inside;
}

// The settlements (Ort) and the pass points of swissTLM3D round the ride, in the world's metres
export function tlmNames(gpkg, world) {
    const { e0, n0 } = world.manifest.origin;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const e of world.edges) for (let i = 0; i < e.x.length; i++) {
        x0 = Math.min(x0, e.x[i]); x1 = Math.max(x1, e.x[i]); z0 = Math.min(z0, e.z[i]); z1 = Math.max(z1, e.z[i]);
    }
    const box = [x0 + e0 - 500, n0 - z1 - 500, x1 + e0 + 500, n0 - z0 + 500];
    const ringsOf = geom => {
        const polys = geom.type === 'MultiPolygon' ? geom.coordinates : geom.type === 'Polygon' ? [geom.coordinates] : [];
        return polys.flat().map(ring => ring.map(([e, n]) => [e - e0, -(n - n0)]));
    };
    const towns = gpkg.query('tlm_namen_siedlungsname', box, { where: "t.objektart = 'Ort'" })
        .map(r => ({ name: r.name, rings: ringsOf(r.geom) })).filter(t => t.name && t.rings.length);
    const passes = gpkg.query('tlm_namen_name_pkt', box, { where: "t.objektart = 'Pass'" })
        .map(r => ({ name: r.name, heightM: r.hoehe, x: r.geom.coordinates[0] - e0, z: -(r.geom.coordinates[1] - n0) }));
    return { towns, passes };
}

// The name a sign shows of a name with several languages ("A | B | C"): the one that ends in "pass", else the first;
// without the canton a settlement's name carries to tell it from another of the same name ("Wassen UR")
export function signName(name) {
    const parts = String(name).split('|').map(p => p.trim()).filter(Boolean);
    return (parts.find(p => /pass$/i.test(p)) || parts[0] || '').replace(/\s+[A-Z]{2}$/, '');
}

// Runs of one value along a list of {s, v}: [[s0, s1, v]] with s1 the next run's s0 (the last to `end`). A run shorter
// than minM joins the longer of its two neighbours, the shortest first, until none is left
export function runsOf(points, end, minM = LIMIT.minRunM) {
    const runs = [];
    for (const p of points) {
        const last = runs[runs.length - 1];
        if (last && last[2] === p.v) continue;
        if (last) last[1] = p.s;
        runs.push([p.s, end, p.v]);
    }
    for (;;) {
        let k = -1;
        for (let i = 0; i < runs.length; i++) if (runs.length > 1 && runs[i][1] - runs[i][0] < minM && (k < 0 || runs[i][1] - runs[i][0] < runs[k][1] - runs[k][0])) k = i;
        if (k < 0) break;
        const prev = runs[k - 1], next = runs[k + 1];
        const into = !prev ? next : !next ? prev : (prev[1] - prev[0] >= next[1] - next[0] ? prev : next);
        if (into === prev) prev[1] = runs[k][1]; else next[0] = runs[k][0];
        runs.splice(k, 1);
        // (two neighbours of one value now side by side are one run)
        for (let i = runs.length - 1; i > 0; i--) if (runs[i][2] === runs[i - 1][2]) { runs[i - 1][1] = runs[i][1]; runs.splice(i, 1); }
    }
    const r1 = v => Math.round(v * 10) / 10;
    return runs.map(([a, b, v]) => [r1(a), r1(b), v]);
}

// The limits, towns and passes of one folder: { limits, towns, passes, report }
export function folderLimits(world, osm, names) {
    const origin = world.manifest.origin;
    const ways = wayIndex(osm, origin);
    const samples = rideSamples(world.edges, world.ride.path);
    const L = world.ride.length;
    const count = samples.s.length;
    const at = (s) => {
        let lo = 0, hi = count - 1;
        while (lo < hi - 1) { const mid = (lo + hi) >> 1; if (samples.s[mid] <= s) lo = mid; else hi = mid; }
        const t = samples.s[hi] > samples.s[lo] ? (s - samples.s[lo]) / (samples.s[hi] - samples.s[lo]) : 0;
        let dh = samples.heading[hi] - samples.heading[lo];
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        return { x: samples.x[lo] + (samples.x[hi] - samples.x[lo]) * t, z: samples.z[lo] + (samples.z[hi] - samples.z[lo]) * t, heading: samples.heading[lo] + dh * t, width: samples.width[lo] };
    };
    // The ride read every stepM: the mapped limit, and whether it is in a settlement's area (and which)
    const read = [];
    let tagged = 0;
    for (let s = 0; s <= L; s += LIMIT.stepM) {
        const p = at(s);
        const way = ways.nearest(p.x, p.z, p.heading, p.width / 2 + LIMIT.reachM);
        const town = names.towns.find(t => inRings(t.rings, p.x, p.z));
        if (way && way.limit !== null) tagged++;
        read.push({ s, mapped: way ? way.limit : null, town: town ? town.name : null, x: p.x, z: p.z });
    }
    // A sample with no mapped limit takes the zone's: urban in a settlement's area, rural outside
    const value = r => (r.mapped !== null ? r.mapped : r.town ? LIMIT.defaults.urban : LIMIT.defaults.rural);
    const ride = runsOf(read.map(r => ({ s: r.s, v: value(r) })), Math.round(L * 10) / 10);
    // A town: a run at the urban limit or under it that lies in a settlement's area (most of it), named by that area
    const towns = [];
    for (const [s0, s1, v] of ride) {
        if (v > LIMIT.defaults.urban || s1 - s0 < LIMIT.townMinM) continue;
        const inside = read.filter(r => r.s >= s0 && r.s < s1 && r.town);
        if (inside.length < 0.5 * Math.max(1, (s1 - s0) / LIMIT.stepM)) continue;
        const votes = new Map();
        for (const r of inside) votes.set(r.town, (votes.get(r.town) || 0) + 1);
        const name = signName([...votes].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0]);
        const last = towns[towns.length - 1];
        // (two runs of one town split by a short stretch at another urban limit are one town)
        if (last && last.name === name && s0 - last.s1 < 1) last.s1 = s1;
        else towns.push({ s0, s1, name });
    }
    // The side roads: each edge read every stepM along it from its node a
    const sides = {};
    let sideTagged = 0, sideRead = 0;
    for (const e of world.edges) {
        if (e.onRide || e.x.length < 2) continue;
        const pts = [];
        let t = 0;
        for (let i = 0; i < e.x.length; i++) {
            if (i > 0) t += Math.hypot(e.x[i] - e.x[i - 1], e.z[i] - e.z[i - 1]);
            if (i > 0 && i < e.x.length - 1 && pts.length && t - pts[pts.length - 1].s < LIMIT.stepM) continue;
            const way = ways.nearest(e.x[i], e.z[i], e.heading[i], e.width[i] / 2 + LIMIT.reachM);
            const town = names.towns.some(tw => inRings(tw.rings, e.x[i], e.z[i]));
            sideRead++;
            if (way && way.limit !== null) sideTagged++;
            pts.push({ s: t, v: way && way.limit !== null ? way.limit : town ? LIMIT.defaults.urban : LIMIT.defaults.rural });
        }
        sides[e.id] = runsOf(pts, Math.round(t * 10) / 10);
    }
    // The passes: a pass point within passM of the ride, at the ride's nearest sample
    const passes = [];
    for (const p of names.passes) {
        let best = null;
        for (let i = 0; i < count; i++) {
            const d = Math.hypot(samples.x[i] - p.x, samples.z[i] - p.z);
            if (d <= LIMIT.passM && (!best || d < best.d)) best = { d, i };
        }
        if (best) passes.push({ s: Math.round(samples.s[best.i] * 10) / 10, name: signName(p.name), heightM: Math.round(p.heightM) });
    }
    passes.sort((a, b) => a.s - b.s);
    // The check against the mapped signs: how far each rule-made change of limit or town edge lies from the nearest
    // mapped sign of its kind beside the ride (within 30 m of it)
    const nodes = signNodes(osm, origin).map(n => {
        let best = null;
        for (const r of read) { const d = Math.hypot(r.x - n.x, r.z - n.z); if (!best || d < best.d) best = { d, s: r.s }; }
        return { ...n, s: best ? best.s : null, off: best ? best.d : Infinity };
    }).filter(n => n.off <= 30);
    const near = (list, s) => list.length ? Math.min(...list.map(n => Math.abs(n.s - s))) : null;
    const townNodes = nodes.filter(n => n.kind === 'town'), limitNodes = nodes.filter(n => n.kind === 'limit');
    const report = {
        osmWays: ways.count, rideTagged: `${tagged}/${read.length}`, sideTagged: `${sideTagged}/${sideRead}`,
        townEdges: towns.flatMap(t => [t.s0, t.s1]).map(s => ({ s, mappedSignM: near(townNodes, s) })),
        limitChanges: ride.slice(1).map(r => ({ s: r[0], kmh: r[2], mappedSignM: near(limitNodes, r[0]) })),
        mappedSigns: { town: townNodes.length, limit: limitNodes.length }
    };
    return { limits: { source: 'osm', osmBase: (osm.osm3s && osm.osm3s.timestamp_osm_base) || null, ride, sides }, towns, passes, report };
}

// Writes one folder's limits, towns and passes into its manifest, with the OSM credit, and seals it again
export function writeLimits(dir, { cacheDir = resolveCacheDir(), gpkgFile = null, log = console.error } = {}) {
    const world = decodeWorld(dir);
    const osm = overpass(boxOf(world), { cacheDir, log });
    const file = gpkgFile || findGpkg(path.join(cacheDir, 'tlm'));
    if (!file) throw new Error(`no swissTLM3D GeoPackage under ${path.join(cacheDir, 'tlm')} (node tools/world/cache.mjs tlm)`);
    const gpkg = new GeoPackage(file);
    let names;
    try { names = tlmNames(gpkg, world); } finally { gpkg.close(); }
    const made = folderLimits(world, osm, names);
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    manifest.limits = made.limits;
    manifest.towns = made.towns;
    manifest.passes = made.passes;
    if (!String(manifest.credit || '').includes(OSM_CREDIT)) manifest.credit = `${manifest.credit} · ${OSM_CREDIT}`;
    manifest.sources = { ...(manifest.sources || {}), osm: made.limits.osmBase };
    seal(dir, manifest, v => Buffer.from(`${JSON.stringify(v)}\n`));
    return made;
}

export function main(argv = []) {
    const arg = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
    const folders = arg('--folders') ? arg('--folders').split(',') : Object.keys(readTour().folders());
    const cacheDir = arg('--cache') ? path.resolve(arg('--cache')) : resolveCacheDir();
    for (const folder of folders) {
        const made = writeLimits(path.join(ROOT, folder), { cacheDir });
        const r = made.report;
        console.error(`${folder}: ${made.limits.ride.length} limit runs (${made.limits.ride.map(x => `${Math.round(x[0])}-${Math.round(x[1])}:${x[2]}`).join(' ')}), ${made.towns.length} towns (${made.towns.map(t => `${t.name} ${Math.round(t.s0)}-${Math.round(t.s1)}`).join(', ')}), ${made.passes.length} passes (${made.passes.map(p => `${p.name} ${p.heightM} m at ${Math.round(p.s)}`).join(', ')}); ride tagged ${r.rideTagged}, sides ${r.sideTagged}`);
        console.error(`  check against mapped signs (${r.mappedSigns.town} town, ${r.mappedSigns.limit} limit beside the ride): town edges ${JSON.stringify(r.townEdges.map(e => [Math.round(e.s), e.mappedSignM === null ? null : Math.round(e.mappedSignM)]))}; limit changes ${JSON.stringify(r.limitChanges.map(e => [Math.round(e.s), e.kmh, e.mappedSignM === null ? null : Math.round(e.mappedSignM)]))}`);
    }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    try { main(process.argv.slice(2)); } catch (error) { console.error(error.stack || error.message); process.exit(2); }
}
