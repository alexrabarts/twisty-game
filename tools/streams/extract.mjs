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
// A river wide enough for the map to draw its bed (tlm_bb_bodenbedeckung, Fliessgewaesser) takes its width from there, and
// water that comes off a glacier is milky with ground rock: `milk`, by how much ice drains into it for its stream.
//
// The file: { credit, runs: [{ up: [first, last], falls: [[i, j]], bed: [...], milk: [[i, share]], p: [x, z, y, dx, dz, dy, ...] }] },
// the points in decimetres of the world's own metres, each after the first as the step from the one before, in the way
// the water runs; `falls` the spans of points the map calls a waterfall; `bed` the mapped bed's width at each point in
// decimetres (0 where it has none), left out of a run without one; `milk` the share of glacier water from point i on,
// left out of a run without a glacier.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GeoPackage } from '../world/gpkg.mjs';
import { resolveCacheDir, findGpkg } from '../world/cache.mjs';
import { decodeWorld } from '../world/encode.mjs';
import { rideSamples } from '../world/stations.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const TABLE = 'tlm_gewaesser_fliessgewaesser', COVER = 'tlm_bb_bodenbedeckung';
export const FOLDERS = Object.freeze(['world/', 'worlds/airolo/', 'worlds/gotthard/', 'worlds/susten/', 'worlds/haslital/', 'worlds/furka/', 'worlds/medel/', 'worlds/oberland/', 'worlds/grindelwald/', 'worlds/scheidegg/', 'worlds/trail/']);
export const CREDIT = '© swisstopo';

// The rule's numbers:
//   netM     the net is read this far past the ride, so a stream knows the water above it
//   nearM    every stream within this of the ride is kept
//   farM     and out to this, one that shows as a white line on a mountainside: `steep` in the mean, `farKm` above it
//   minKm    less water above than this is a trickle, kept only within `trickleM`
//   lineM    a point is dropped where the line without it stays within this of it (in all three directions)
//   settle   the most a line is moved across itself (m), and what a metre squared of it costs in metres of height
//   shortM   a run shorter than this is dropped
//   bedM     how far from the line its bed's edge is looked for (m), the least bed that is written, and the most its land may
//            rise or fall from its middle to its side
//   ice      a stream that starts within `reachM` of a glacier takes its water; a square kilometre of ice counts as
//            `km` of clear stream when the two meet
export const RULE = Object.freeze({ netM: 9000, nearM: 900, farM: 2200, steep: 0.35, farKm: 1.2, minKm: 0.3, trickleM: 250, lineM: 0.6, shortM: 15, settle: Object.freeze({ reachM: 12, cost: 0.012, stepM: 8 }),
  bedM: Object.freeze([30, 2, 0.9]), ice: Object.freeze({ reachM: 250, km: 6 }) });
const DRY = 0.3;
const SHOWN = new Set(['Oberirdisch', 'Wasserfall', 'Bruecke']);

export const fileOf = folder => `assets/streams/${folder.replace(/\/$/, '').replace(/^worlds\//, '')}.json`;

// The kilometres of stream above each line's two ends. `lines`: [{ a, b, km }], a and b the keys of its first and last
// point, the water running from a to b. Where a stream parts, each branch takes an equal share. `of` is what a line adds
export function upstream(lines, of = l => l.km) {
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
    up[k][1] = up[k][0] + of(l);
    for (const q of out.get(l.b) || []) if (--waits[q] === 0) ready.push(q);
  };
  for (let i = 0; i < ready.length; i++) settle(ready[i]);
  // (a ring in the net never comes ready: its lines take what has reached them)
  for (let k = 0; k < lines.length; k++) if (!done[k]) { settle(k); }
  return up;
}

// The rings of a map row's polygons, in the world's own metres, with their box
export function ringsOf(row, toLocal) {
  const parts = row.geom.type === 'Polygon' ? [row.geom.coordinates] : row.geom.type === 'MultiPolygon' ? row.geom.coordinates : [];
  return parts.map(rings => {
    const lines = rings.map(ring => ring.map(toLocal)), xs = lines[0].map(p => p[0]), zs = lines[0].map(p => p[1]);
    let area = 0;
    for (let i = 0; i + 1 < lines[0].length; i++) area += xs[i] * zs[i + 1] - xs[i + 1] * zs[i];
    return { lines, km2: Math.abs(area) / 2e6, x0: xs.reduce((a, b) => Math.min(a, b)), x1: xs.reduce((a, b) => Math.max(a, b)), z0: zs.reduce((a, b) => Math.min(a, b)), z1: zs.reduce((a, b) => Math.max(a, b)) };
  });
}

// The width of the bed at (x, z) across (sx, sz): the stretch of the crossing line inside the polygons that holds the
// point, or the nearest within a third of the reach; 0 with none. `beds` from ringsOf
export function bedAt(beds, x, z, sx, sz, reach = RULE.bedM[0]) {
  let best = 0, off = reach / 3;
  for (const b of beds) {
    if (x < b.x0 - reach || x > b.x1 + reach || z < b.z0 - reach || z > b.z1 + reach) continue;
    const hits = [];
    for (const ring of b.lines) for (let i = 0; i + 1 < ring.length; i++) {
      const ax = ring[i][0] - x, az = ring[i][1] - z, dx = ring[i + 1][0] - ring[i][0], dz = ring[i + 1][1] - ring[i][1];
      const pa = ax * sz - az * sx, pb = (ax + dx) * sz - (az + dz) * sx;
      if ((pa <= 0) === (pb <= 0)) continue;
      const t = pa / (pa - pb);
      hits.push((ax + dx * t) * sx + (az + dz * t) * sz);
    }
    hits.sort((p, q) => p - q);
    for (let i = 0; i + 1 < hits.length; i += 2) {
      const away = hits[i] > 0 ? hits[i] : hits[i + 1] < 0 ? -hits[i + 1] : 0;
      if (away < off || (away === 0 && off === 0)) { off = away; best = Math.min(reach, hits[i + 1]) - Math.max(-reach, hits[i]); }
    }
  }
  return best;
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

// The ice above each line's two ends (square kilometres): each glacier's shared among the streams that start by it
export function iceOf(lines, glaciers) {
  const into = new Set(lines.map(l => l.b)), heads = lines.filter(l => !into.has(l.a)), own = new Map(), R = RULE.ice.reachM;
  for (const g of glaciers) {
    const by = heads.filter(l => {
      const [x, z] = l.points[0];
      if (x < g.x0 - R || x > g.x1 + R || z < g.z0 - R || z > g.z1 + R) return false;
      return g.lines[0].some(p => Math.hypot(p[0] - x, p[1] - z) < R);
    });
    for (const l of by) own.set(l, (own.get(l) || 0) + g.km2 / by.length);
  }
  return upstream(lines, l => own.get(l) || 0);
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
  const box = [o.e0 + x0 - M, o.n0 - z1 - M, o.e0 + x1 + M, o.n0 - z0 + M], local = p => [p[0] - o.e0, o.n0 - p[1]];
  const ground = gpkg.query(COVER, box, { columns: 't.geom, t.objektart', where: "t.objektart IN ('Fliessgewaesser', 'Gletscher')" });
  const beds = ground.filter(r => r.objektart === 'Fliessgewaesser').flatMap(r => ringsOf(r, local));
  const up = upstream(lines), ice = iceOf(lines, ground.filter(r => r.objektart === 'Gletscher').flatMap(r => ringsOf(r, local))), distance = rideDistance(samples, RULE.farM);
  const kept = [], keptUp = [], keptIce = [];
  lines.forEach((l, k) => {
    if (!l.wet) return;
    let near = Infinity;
    for (let i = 0; i < l.points.length; i += 3) near = Math.min(near, distance(l.points[i][0], l.points[i][1]));
    near = Math.min(near, distance(l.points[l.points.length - 1][0], l.points[l.points.length - 1][1]));
    const water = up[k][1], steep = Math.abs(l.points[0][2] - l.points[l.points.length - 1][2]) / Math.max(1, lengthOf(l.points));
    const shows = near <= RULE.nearM ? water >= RULE.minKm || near <= RULE.trickleM || l.fall : near <= RULE.farM && (l.fall || (steep >= RULE.steep && water >= RULE.farKm));
    if (shows) { kept.push(l); keptUp.push(up[k]); keptIce.push(ice[k]); }
  });
  const runs = [];
  for (const run of chain(kept, keptUp)) {
    const points = [], marks = new Set(), spans = [], starts = [];
    let way = 0;
    for (const k of run) {
      const from = Math.max(0, points.length - 1);
      starts.push([k, way]);
      way += lengthOf(kept[k].points);
      points.push(...kept[k].points.slice(points.length ? 1 : 0));
      if (kept[k].fall) { spans.push([from, points.length - 1]); marks.add(from); marks.add(points.length - 1); }
    }
    if (lengthOf(points) < RULE.shortM && !spans.length) continue;
    const low = settle(points, marks, land), held = thin(low.points, RULE.lineM, new Set(low.marks.values())), at = new Map(held.map((k, i) => [k, i]));
    const bed = held.map(k => {
      const a = low.points[Math.max(0, k - 1)], b = low.points[Math.min(low.points.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [x, z] = low.points[k], sx = -(b[1] - a[1]) / l, sz = (b[0] - a[0]) / l, y = land(x, z);
      let w = bedAt(beds, x, z, sx, sz);
      // (no wider than the ground is level across it: the game's land has a node every 8 m, and a bed laid over a bank
      // of it showed water up the slope)
      const tilts = half => [-1, 1].some(s => { const h = land(x + sx * half * s, z + sz * half * s); return h !== null && Math.abs(h - y) > RULE.bedM[2]; });
      while (y !== null && w >= RULE.bedM[1] && tilts(w / 2)) w -= 1;
      return w < RULE.bedM[1] ? 0 : Math.round(w * 10);
    });
    const p = [];
    let was = [0, 0, 0];
    for (const k of held) { const q = low.points[k].map(v => Math.round(v * 10)); p.push(q[0] - was[0], q[1] - was[1], q[2] - was[2]); was = q; }
    const round = v => Math.round(v * 100) / 100, first = run[0], last = run[run.length - 1];
    starts.forEach(s => { s[1] /= way || 1; });
    // The share of melt water from the point each of the run's lines starts at: it steps where a stream joins
    const milk = [];
    for (const [k, at] of starts) {
      const melt = keptIce[k][1] * RULE.ice.km, share = melt ? round(melt / (melt + keptUp[k][1])) : 0, i = held.findIndex(h => h >= at * (low.points.length - 1));
      if (!milk.length || Math.abs(milk[milk.length - 1][1] - share) >= 0.03) milk.push([i, share]);
    }
    runs.push({ up: [round(keptUp[first][0]), round(keptUp[last][1])], falls: spans.map(([a, b]) => [at.get(low.marks.get(a)), at.get(low.marks.get(b))]), ...(bed.some(w => w) ? { bed } : {}), ...(milk.some(m => m[1] > 0.02) ? { milk } : {}), p });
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
