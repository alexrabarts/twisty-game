// The houses of the valleys that the import leaves out (it keeps those within BUILDING_RANGE_M of the ride), and every
// church: assets/towns/<folder>.bin, which js/world/fartowns.js draws as plain houses. The world folders are not touched.
//
//   node tools/world/fartowns.mjs [--gpkg <file>] [folder ...]      (all six folders when none is named)
//
// A row is buildings.bin's own (16 bytes: x, z in mm; w, d in 0.1 m; heading in 1e-4 rad; height in 0.5 m; kind). The
// kinds are buildings.mjs's, with CHURCH and TOWER. A house that stands too near a road of the game, which is wider than
// the mapped one, is moved off it or left out (clearOfRoads).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GeoPackage } from './gpkg.mjs';
import { KIND, orientedBox, clearOfRoads } from './buildings.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SOURCE = path.join(os.homedir(), 'Library/Caches/twisty-world/tlm/SWISSTLM3D_2026_LV95_LN02.gpkg');
const FOLDERS = ['world', 'airolo', 'gotthard', 'susten', 'haslital', 'furka', 'medel', 'oberland', 'grindelwald', 'scheidegg', 'trail'];
export const FAR_KIND = Object.freeze({ ...KIND, church: 5, tower: 6 });
const KIND_OF = { Gebaeude: FAR_KIND.house, Kapelle: FAR_KIND.chapel, 'Sakrales Gebaeude': FAR_KIND.church, 'Sakraler Turm': FAR_KIND.tower };
// Metres past the outermost height tiles that are read; how near the ride the import has the houses itself, and how near a
// church may stand; the least house drawn (square metres); the open ground a road keeps; how near a church its tower stands. wallM: two walls
// that face one way are at least this far apart (partWalls), read between houses squareRad or less off square; no house is
// made narrower than leastSideM for it
const RULE = Object.freeze({ pastM: 2000, rideM: 200, churchM: 40, leastM2: 30, clearM: 1.5, towerM: 45, towerSizeM: 4.6, wallM: 0.5, squareRad: 0.06, leastSideM: 4 });

function heightOf(kind, area) {
  if (kind === FAR_KIND.tower) return 21;
  if (kind === FAR_KIND.church) return 10;
  if (kind === FAR_KIND.chapel) return 7;
  return area > 600 ? 9 : Math.min(13, 6 + Math.floor(area / 60) * 1.5);
}

// A building by the metre its middle is in
const spot = (x, z) => `${Math.round(x)},${Math.round(z)}`;
export function decode(file) {
  const out = [];
  for (let o = 0; o + 16 <= file.length; o += 16) out.push({ x: file.readInt32LE(o) / 1000, z: file.readInt32LE(o + 4) / 1000, w: file.readUInt16LE(o + 8) / 10, d: file.readUInt16LE(o + 10) / 10, heading: file.readInt16LE(o + 12) / 1e4, h: file[o + 14] / 2, kind: file[o + 15] });
  return out;
}

// The roads as runs of samples, and the points of the ride itself
function samplesOf(dir, manifest) {
  const runs = [], ride = [], edges = fs.readFileSync(path.join(dir, 'graph/edges.bin')), onRide = new Set();
  for (let o = 0; o < edges.length; o += 24) if (edges.readUInt8(o + 23) & 1) for (let i = 0; i < edges.readUInt16LE(o + 20); i++) onRide.add(edges.readUInt32LE(o + 16) + i);
  let run = null;
  for (const meta of manifest.chunks) {
    const buffer = fs.readFileSync(path.join(dir, meta.file)), bytes = buffer.length / meta.count;
    for (let j = 0; j < meta.count; j++) {
      const o = j * bytes, x = buffer.readInt32LE(o) / 1000, z = buffer.readInt32LE(o + 4) / 1000, width = buffer.readUInt8(o + 14) / 10;
      if (onRide.has(meta.first + j)) ride.push([x, z]);
      // (in a tunnel no house is in its way)
      if (buffer.readUInt8(o + 15) & 1) { run = null; continue; }
      const n = run ? run.x.length - 1 : -1;
      if (!run || Math.hypot(run.x[n] - x, run.z[n] - z) > 12) runs.push(run = { id: runs.length, x: [], z: [], width: [] });
      run.x.push(x); run.z.push(z); run.width.push(width);
    }
  }
  return { runs, ride };
}

export function townsOf(rows, toLocal, ride, runs, own = new Set()) {
  const cell = RULE.rideM, grid = new Map();
  ride.forEach(([x, z]) => { const k = `${Math.floor(x / cell)},${Math.floor(z / cell)}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push([x, z]); });
  const past = (x, z) => {
    let best = Infinity;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of grid.get(`${Math.floor(x / cell) + i},${Math.floor(z / cell) + j}`) ?? []) best = Math.min(best, Math.hypot(p[0] - x, p[1] - z));
    return best;
  };
  const found = [];
  for (const r of rows) {
    const kind = KIND_OF[r.objektart];
    if (!kind) continue;
    const parts = r.geom.type === 'Polygon' ? [r.geom.coordinates] : r.geom.type === 'MultiPolygon' ? r.geom.coordinates : [];
    for (const rings of parts) {
      const b = orientedBox(rings[0].map(toLocal)), sacred = kind >= FAR_KIND.church;
      if (!b || (!sacred && b.area < RULE.leastM2) || past(b.x, b.z) <= (sacred ? RULE.churchM : RULE.rideM)) continue;
      // (gotthard's own file reaches along more roads than its ride)
      if (own.has(spot(b.x, b.z))) continue;
      found.push({ x: b.x, z: b.z, w: Math.min(b.w, 200), d: Math.min(b.d, 200), heading: b.heading, h: heightOf(kind, b.area), kind });
    }
  }
  // A church the map gives no tower gets one at the end of its nave
  const towers = found.filter(b => b.kind === FAR_KIND.tower);
  for (const b of found.filter(q => q.kind === FAR_KIND.church)) {
    if (b.w * b.d < 90 || towers.some(t => Math.hypot(t.x - b.x, t.z - b.z) < RULE.towerM)) continue;
    const long = b.d >= b.w, way = long ? b.heading : b.heading + Math.PI / 2, off = (long ? b.d : b.w) / 2 - RULE.towerSizeM / 2, side = (long ? b.w : b.d) / 2 + RULE.towerSizeM / 2 - 0.3;
    found.push({ x: b.x + Math.sin(way) * off + Math.cos(way) * side, z: b.z + Math.cos(way) * off - Math.sin(way) * side, w: RULE.towerSizeM, d: RULE.towerSizeM, heading: b.heading, h: heightOf(FAR_KIND.tower), kind: FAR_KIND.tower });
  }
  const sorted = found.sort((a, b) => a.x - b.x || a.z - b.z || a.w - b.w);
  return clearOfRoads(sorted, runs, RULE.clearM);
}

// The four walls of a house: the way each faces, how far out it stands, and the run it covers along itself
const wallsOf = b => [0, 1, 2, 3].map(i => {
  const way = b.heading + i * Math.PI / 2, nx = Math.sin(way), nz = Math.cos(way), deep = (i % 2 ? b.w : b.d) / 2, half = (i % 2 ? b.d : b.w) / 2;
  const along = b.x * nz - b.z * nx;
  return { i, nx, nz, out: b.x * nx + b.z * nz + deep, from: along - half, to: along + half };
});

// The pairs of walls of `a` and `b` that would fight for one depth: facing one way, nearly in one plane, side by side.
// (a house with wings is several polygons, or a box over its neighbour's: the owner's screenshot below Airolo, 2026-12-30)
export function sharedWalls(a, b, apart = RULE.wallM) {
  const out = [], off = (a.heading - b.heading) / (Math.PI / 2);
  if (Math.hypot(a.x - b.x, a.z - b.z) > (Math.hypot(a.w, a.d) + Math.hypot(b.w, b.d)) / 2 + 1) return out;
  if (Math.abs(off - Math.round(off)) * Math.PI / 2 > RULE.squareRad) return out;
  const theirs = wallsOf(b);
  for (const p of wallsOf(a)) for (const q of theirs) {
    if (p.nx * q.nx + p.nz * q.nz < 0.9) continue;
    // (each read in the first one's frame, at the middle of the second's wall)
    const deep = (q.i % 2 ? b.w : b.d) / 2, x = b.x + q.nx * deep, z = b.z + q.nz * deep, half = (q.i % 2 ? b.d : b.w) / 2;
    const gap = x * p.nx + z * p.nz - p.out, mid = x * p.nz - z * p.nx;
    if (Math.abs(gap) < apart - 0.02 && Math.min(p.to, mid + half) - Math.max(p.from, mid - half) > 0.2) out.push({ wall: p.i, other: q.i, gap });
  }
  return out;
}

// Each such wall of the smaller house drawn back behind the larger one's. `fixed`: houses that stay as they are
export function partWalls(list, fixed = []) {
  const cell = 40, reach = b => Math.hypot(b.w, b.d) / 2 + 1, grid = new Map(), all = [...fixed, ...list], kept = new Set(fixed);
  const cells = b => { const r = reach(b), out = []; for (let i = Math.floor((b.x - r) / cell); i <= Math.floor((b.x + r) / cell); i++) for (let j = Math.floor((b.z - r) / cell); j <= Math.floor((b.z + r) / cell); j++) out.push(`${i},${j}`); return out; };
  const size = new Map(all.map(b => [b, b.w * b.d]));
  for (const b of all) for (const k of cells(b)) { if (!grid.has(k)) grid.set(k, []); grid.get(k).push(b); }
  let moved = 0;
  // (largest first, each against those already settled; a few rounds, as a wall drawn back can come level with another's)
  const order = new Map([...fixed, ...[...list].sort((a, b) => size.get(b) - size.get(a) || a.x - b.x || a.z - b.z)].map((b, i) => [b, i]));
  for (const b of order.keys()) {
    if (kept.has(b)) continue;
    const near = [...new Set(cells(b).flatMap(k => grid.get(k)))].filter(o => order.get(o) < order.get(b));
    let changed = false;
    for (let round = 0; round < 6; round++) {
      let more = false;
      for (const o of near) for (const { wall, gap } of sharedWalls(b, o)) {
        // (0.02 over: the file keeps 0.1 m of a side)
        const back = Math.ceil((RULE.wallM - gap) * 10) / 10, side = wall % 2 ? 'w' : 'd';
        if (b[side] - back < RULE.leastSideM) continue;
        const way = b.heading + wall * Math.PI / 2;
        b[side] -= back; b.x -= Math.sin(way) * back / 2; b.z -= Math.cos(way) * back / 2;
        more = changed = true;
        break;
      }
      if (!more) break;
    }
    if (changed) moved++;
  }
  return moved;
}

export function encode(list) {
  const out = Buffer.alloc(list.length * 16);
  list.forEach((b, i) => {
    const o = i * 16;
    out.writeInt32LE(Math.round(b.x * 1000), o); out.writeInt32LE(Math.round(b.z * 1000), o + 4);
    out.writeUInt16LE(Math.round(b.w * 10), o + 8); out.writeUInt16LE(Math.round(b.d * 10), o + 10);
    out.writeInt16LE(Math.round(Math.atan2(Math.sin(b.heading), Math.cos(b.heading)) * 1e4), o + 12);
    out.writeUInt8(Math.round(b.h * 2), o + 14); out.writeUInt8(b.kind, o + 15);
  });
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), at = args.indexOf('--gpkg');
  const file = at >= 0 ? args.splice(at, 2)[1] : SOURCE;
  const gpkg = new GeoPackage(file);
  for (const folder of args.length ? args : FOLDERS) {
    const dir = path.join(ROOT, folder === 'world' ? 'world' : `worlds/${folder}`), manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    const { e0, n0 } = manifest.origin, m = manifest.tiles.sizeM, tx = manifest.tiles.height.map(t => t[0]), tz = manifest.tiles.height.map(t => t[1]);
    const box = [e0 + Math.min(...tx) * m - RULE.pastM, n0 - (Math.max(...tz) + 1) * m - RULE.pastM, e0 + (Math.max(...tx) + 1) * m + RULE.pastM, n0 - Math.min(...tz) * m + RULE.pastM];
    const rows = gpkg.query('tlm_bauten_gebaeude_footprint', box);
    const { runs, ride } = samplesOf(dir, manifest), own = decode(fs.readFileSync(path.join(dir, 'buildings.bin')));
    const { buildings, nudged, dropped } = townsOf(rows, ([e, n]) => [e - e0, -(n - n0)], ride, runs, new Set(own.map(b => spot(b.x, b.z))));
    const parted = partWalls(buildings, own.filter(b => b.kind === KIND.house || b.kind === KIND.shed));
    const out = path.join(ROOT, 'assets/towns', `${folder}.bin`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, encode(buildings));
    const count = k => buildings.filter(b => b.kind === k).length;
    console.log(`${folder}: ${buildings.length} buildings (${count(FAR_KIND.church)} churches, ${count(FAR_KIND.tower)} towers, ${nudged} moved off a road, ${dropped} left out, ${parted} drawn back from a neighbour's wall), ${fs.statSync(out).size} bytes`);
  }
  gpkg.close();
}
