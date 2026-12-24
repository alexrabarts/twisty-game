// The streams, rivers and waterfalls beside each world folder's ride, from swissTLM3D (tlm_gewaesser_fliessgewaesser),
// into assets/streams/<folder>.json for js/world/streams.js. Reads a folder's ride and land and writes nothing into it: run
// it again after the land is imported again.
//   node tools/streams/extract.mjs [--only <folder>]
//
// The map gives a stream's line and height but not its size. The size comes from the water above it: `up`, the
// kilometres of mapped stream that drain into a point, summed down the whole net round the ride (Streams.widthOf reads it).
// A dry gully (Trockenrinne) counts by DRY of its length and is not written.
//
// The game's land has a node every 8 m, so the mapped line can lie some metres up the bank of the valley drawn: each line
// is moved across itself to the low ground beside it (settle).
//
// The file: { credit, runs: [{ up: [first, last], falls: [[i, j]], p: [x, z, y, dx, dz, dy, ...] }] }, the points in
// decimetres of the world's own metres, each after the first as the step from the one before, in the way the water runs;
// `falls` the spans of points the map calls a waterfall.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GeoPackage } from '../world/gpkg.mjs';
import { resolveCacheDir, findGpkg } from '../world/cache.mjs';
import { decodeWorld } from '../world/encode.mjs';
import { rideSamples } from '../world/stations.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const TABLE = 'tlm_gewaesser_fliessgewaesser';
export const FOLDERS = Object.freeze(['world/', 'worlds/airolo/', 'worlds/gotthard/', 'worlds/susten/', 'worlds/haslital/', 'worlds/furka/']);
export const CREDIT = '© swisstopo';

// The rule's numbers:
//   netM     the net is read this far past the ride, so a stream knows the water above it
//   nearM    every stream within this of the ride is kept
//   farM     and out to this, one that shows as a white line on a mountainside: `steep` in the mean, `farKm` above it
//   minKm    less water above than this is a trickle, kept only within `trickleM`
//   lineM    a point is dropped where the line without it stays within this of it (in all three directions)
//   settle   the most a line is moved across itself (m), and what a metre squared of it costs in metres of height
//   shortM   a run shorter than this is dropped
export const RULE = Object.freeze({ netM: 9000, nearM: 900, farM: 2200, steep: 0.35, farKm: 1.2, minKm: 0.3, trickleM: 250, lineM: 0.6, shortM: 15, settle: Object.freeze({ reachM: 12, cost: 0.012, stepM: 8 }) });
const DRY = 0.3;
const SHOWN = new Set(['Oberirdisch', 'Wasserfall', 'Bruecke']);

export const fileOf = folder => `assets/streams/${folder.replace(/\/$/, '').replace(/^worlds\//, '')}.json`;

// The kilometres of stream above each line's two ends. `lines`: [{ a, b, km }], a and b the keys of its first and last
// point, the water running from a to b. Where a stream parts, each branch takes an equal share
export function upstream(lines) {
  const into = new Map(), out = new Map();
  const add = (map, key, k) => { const list = map.get(key); if (list) list.push(k); else map.set(key, [k]); };
  lines.forEach((l, k) => { add(out, l.a, k); add(into, l.b, k); });
  const up = lines.map(() => [0, 0]), waits = lines.map(l => (into.get(l.a) || []).length), ready = [];
  waits.forEach((n, k) => { if (n === 0) ready.push(k); });
  const done = new Uint8Array(lines.length);
  const settle = k => {
    done[k] = 1;
    const l = lines[k], shares = (out.get(l.a) || [k]).length;
    up[k][0] = (into.get(l.a) || []).reduce((sum, q) => sum + (done[q] ? up[q][1] : 0), 0) / shares;
    up[k][1] = up[k][0] + l.km;
    for (const q of out.get(l.b) || []) if (--waits[q] === 0) ready.push(q);
  };
  for (let i = 0; i < ready.length; i++) settle(ready[i]);
  // (a ring in the net never comes ready: its lines take what has reached them)
  for (let k = 0; k < lines.length; k++) if (!done[k]) { settle(k); }
  return up;
}

// The lines joined end to end into runs: at a meeting the run goes on from the stream with the most water into the one
// that carries it away, so the water's pattern is whole down the main stream
export function chain(lines, up) {
  const into = new Map(), out = new Map();
  const best = (map, key, k, value) => { const held = map.get(key); if (held === undefined || value > held[1]) map.set(key, [k, value]); };
  lines.forEach((l, k) => { best(into, l.b, k, up[k][1]); best(out, l.a, k, up[k][1]); });
  const next = lines.map((l, k) => { const o = out.get(l.b), i = into.get(l.b); return o && i && i[0] === k ? o[0] : -1; });
  const headed = new Set(next.filter(k => k >= 0)), used = new Uint8Array(lines.length), runs = [];
  const walk = k => { const run = []; while (k >= 0 && !used[k]) { used[k] = 1; run.push(k); k = next[k]; } if (run.length) runs.push(run); };
  lines.forEach((l, k) => { if (!headed.has(k)) walk(k); });
  lines.forEach((l, k) => walk(k));
  return runs;
}

// The points of a line that matter (Douglas and Peucker, in three dimensions); `keep` are never dropped
export function thin(points, tolerance, keep = new Set()) {
  const held = new Uint8Array(points.length);
  held[0] = held[points.length - 1] = 1;
  for (const k of keep) held[k] = 1;
  const cut = (a, b) => {
    if (b - a < 2) return;
    const p = points[a], q = points[b], d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], dd = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
    let worst = -1, at = 0;
    for (let k = a + 1; k < b; k++) {
      const r = points[k], t = dd ? Math.max(0, Math.min(1, ((r[0] - p[0]) * d[0] + (r[1] - p[1]) * d[1] + (r[2] - p[2]) * d[2]) / dd)) : 0;
      const off = Math.hypot(r[0] - p[0] - t * d[0], r[1] - p[1] - t * d[1], r[2] - p[2] - t * d[2]);
      if (off > worst) { worst = off; at = k; }
    }
    if (worst > tolerance) { held[at] = 1; cut(a, at); cut(at, b); }
  };
  const fixed = [];
  held.forEach((h, k) => { if (h) fixed.push(k); });
  for (let i = 1; i < fixed.length; i++) cut(fixed[i - 1], fixed[i]);
  return [...held.keys()].filter(k => held[k]);
}

// The land's height at (x, z) between a folder's nodes, or null off its tiles
export function landOf(tiles) {
  const n = 65, cell = 8, m = 512;
  return (x, z) => {
    const tx = Math.floor(x / m), tz = Math.floor(z / m), tile = tiles.get(`${tx},${tz}`);
    if (!tile) return null;
    const u = (x - tx * m) / cell, v = (z - tz * m) / cell, i = Math.min(n - 2, Math.floor(u)), j = Math.min(n - 2, Math.floor(v)), h = tile.heights;
    const a = u - i, b = v - j, at = j * n + i;
    return (h[at] * (1 - a) + h[at + 1] * a) * (1 - b) + (h[at + n] * (1 - a) + h[at + n + 1] * a) * b;
  };
}

// A line moved across itself to the low ground beside it, evenly along its way, its two ends held. `marks` are the
// points that must stay points; returns { points, marks } with the marks' new places
export function settle(points, marks, land, { reachM, cost, stepM } = RULE.settle) {
  const out = [], kept = new Map();
  points.forEach((p, k) => {
    if (marks.has(k)) kept.set(k, out.length);
    out.push(p);
    const q = points[k + 1];
    if (!q) return;
    const parts = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / stepM));
    for (let i = 1; i < parts; i++) out.push([0, 1, 2].map(c => p[c] + (q[c] - p[c]) * i / parts));
  });
  const n = out.length, across = out.map((p, k) => {
    const a = out[Math.max(0, k - 1)], b = out[Math.min(n - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  });
  let shift = out.map((p, k) => {
    let best = 0, least = Infinity;
    for (let o = -reachM; o <= reachM; o += 2) {
      const y = land(p[0] + across[k][0] * o, p[1] + across[k][1] * o);
      if (y === null) return 0;
      const value = y + cost * o * o;
      if (value < least) { least = value; best = o; }
    }
    return best;
  });
  for (let pass = 0; pass < 3; pass++) shift = shift.map((v, k) => (shift[Math.max(0, k - 1)] + v * 2 + shift[Math.min(n - 1, k + 1)]) / 4);
  return { points: out.map((p, k) => { const o = shift[k] * Math.min(1, k / 3, (n - 1 - k) / 3); return [p[0] + across[k][0] * o, p[1] + across[k][1] * o, p[2]]; }), marks: kept, shift };
}

const lengthOf = pts => { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return l; };

// A hash of the ride's points, for the distance from any point to the ride (up to `reach`)
function rideDistance(samples, reach) {
  const cell = 250, hash = new Map();
  for (let i = 0; i < samples.x.length; i += 4) {
    const key = `${Math.floor(samples.x[i] / cell)},${Math.floor(samples.z[i] / cell)}`;
    if (!hash.has(key)) hash.set(key, []);
    hash.get(key).push(i);
  }
  const R = Math.ceil(reach / cell);
  return (x, z) => {
    let best = Infinity;
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
    for (let r = 0; r <= R; r++) {
      if (best < (r - 1) * cell) break;
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
        if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue;
        for (const i of hash.get(`${cx + a},${cz + b}`) || []) best = Math.min(best, Math.hypot(samples.x[i] - x, samples.z[i] - z));
      }
    }
    return best;
  };
}

export function streamsOf(gpkg, dir) {
  const world = decodeWorld(dir), o = world.manifest.origin;
  const samples = rideSamples(world.edges, world.ride.path), land = landOf(world.tiles);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < samples.x.length; i++) {
    x0 = Math.min(x0, samples.x[i]); x1 = Math.max(x1, samples.x[i]); z0 = Math.min(z0, samples.z[i]); z1 = Math.max(z1, samples.z[i]);
  }
  const M = RULE.netM;
  const rows = gpkg.query(TABLE, [o.e0 + x0 - M, o.n0 - z1 - M, o.e0 + x1 + M, o.n0 - z0 + M], { columns: 't.uuid, t.geom, t.objektart, t.verlauf' })
    .filter(r => /^(Fliessgewaesser|Seeachse|Trockenrinne)$/.test(r.objektart)).sort((a, b) => (a.uuid < b.uuid ? -1 : 1));
  const keyOf = p => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)}`;
  const lines = rows.map(r => {
    const points = r.geom.coordinates.map(p => [p[0] - o.e0, o.n0 - p[1], p[2]]);
    return { points, a: keyOf(points[0]), b: keyOf(points[points.length - 1]), km: lengthOf(points) / 1000 * (r.objektart === 'Trockenrinne' ? DRY : 1), wet: r.objektart === 'Fliessgewaesser' && SHOWN.has(r.verlauf), fall: r.verlauf === 'Wasserfall' };
  });
  const up = upstream(lines), distance = rideDistance(samples, RULE.farM);
  const kept = [], keptUp = [];
  lines.forEach((l, k) => {
    if (!l.wet) return;
    let near = Infinity;
    for (let i = 0; i < l.points.length; i += 3) near = Math.min(near, distance(l.points[i][0], l.points[i][1]));
    near = Math.min(near, distance(l.points[l.points.length - 1][0], l.points[l.points.length - 1][1]));
    const water = up[k][1], steep = Math.abs(l.points[0][2] - l.points[l.points.length - 1][2]) / Math.max(1, lengthOf(l.points));
    const shows = near <= RULE.nearM ? water >= RULE.minKm || near <= RULE.trickleM || l.fall : near <= RULE.farM && (l.fall || (steep >= RULE.steep && water >= RULE.farKm));
    if (shows) { kept.push(l); keptUp.push(up[k]); }
  });
  const runs = [];
  for (const run of chain(kept, keptUp)) {
    const points = [], marks = new Set(), spans = [];
    for (const k of run) {
      const from = Math.max(0, points.length - 1);
      points.push(...kept[k].points.slice(points.length ? 1 : 0));
      if (kept[k].fall) { spans.push([from, points.length - 1]); marks.add(from); marks.add(points.length - 1); }
    }
    if (lengthOf(points) < RULE.shortM && !spans.length) continue;
    const low = settle(points, marks, land), held = thin(low.points, RULE.lineM, new Set(low.marks.values())), at = new Map(held.map((k, i) => [k, i]));
    const p = [];
    let was = [0, 0, 0];
    for (const k of held) { const q = low.points[k].map(v => Math.round(v * 10)); p.push(q[0] - was[0], q[1] - was[1], q[2] - was[2]); was = q; }
    const round = v => Math.round(v * 100) / 100;
    runs.push({ up: [round(keptUp[run[0]][0]), round(keptUp[run[run.length - 1]][1])], falls: spans.map(([a, b]) => [at.get(low.marks.get(a)), at.get(low.marks.get(b))]), p });
  }
  return { credit: CREDIT, runs };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
  const gpkg = new GeoPackage(findGpkg(path.join(resolveCacheDir(), 'tlm')));
  for (const folder of FOLDERS) {
    if (only && folder !== only) continue;
    const made = streamsOf(gpkg, path.join(ROOT, folder)), file = path.join(ROOT, fileOf(folder));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(made).replace(/\{"up"/g, '\n{"up"')}\n`);
    const points = made.runs.reduce((n, r) => n + r.p.length / 3, 0), falls = made.runs.reduce((n, r) => n + r.falls.length, 0);
    console.log(`${fileOf(folder)}: ${made.runs.length} runs, ${points} points, ${falls} falls, most water ${Math.max(...made.runs.map(r => r.up[1]))} km, ${fs.statSync(file).size} bytes`);
  }
  gpkg.close();
}
