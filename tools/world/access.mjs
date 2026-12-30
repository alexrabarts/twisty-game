// The way to every building of a world folder: for each mapped building the game draws (a house, a chapel, a shed; not
// a wall) its door, and where no road reaches that door an access path from it to the nearest road of the graph, or to
// a path made before it, written into files beside the folder's data (access/: writeAccess).
//   node tools/world/access.mjs [--folders world/,worlds/susten/,...] [--out <dir>] [--cache <dir>] [--no-ways] [--report]
//
// What it does, for each folder (rules: .agent/system/world-data.md, "Access to the buildings"):
//   1. the land as the folder draws it (its 8 m height tiles and their zones), its roads (the graph's edges, each
//      sample's own width), its buildings, its railways (rail.json, where the folder has one) and the ways
//      swissTLM3D maps that the graph leaves out (`1m Weg`, `2m Weg` and their fragments: footpaths and cart tracks)
//   2. each building's doors: a point ACCESS.doorOutM out from the middle of each side of its box (only its long sides
//      where the box is clearly longer one way: the house models have their door on a long side). The front door is
//      the one the search below reaches most cheaply, a side with a high plinth (the land falls away under it) costing
//      more; a road band within ACCESS.reachedM of a door point reaches it already and no path is made
//   3. from the doors, a least-cost search over a grid of ACCESS.gridM to the nearest road band (not on a bridge or in
//      a tube, and met at ACCESS.joinMinDeg or more to its line) or to a path made before it that takes its kind. The
//      cost of a step grows with its grade (none over the kind's cap), with the land's fall across it, and with a turn;
//      a mapped way costs less, an earlier path less still. Nothing crosses a building (grown by ACCESS.houseClearM),
//      a wall or a drop of the land's zones, water or a railway's bed
//   4. the kind: a paved drive to a house, a gravel track to a shed or a lone farmhouse or past ACCESS.driveMaxM, a
//      footpath where only a footway's grade fits (or to a chapel); a garage in a tall downhill plinth (a side whose
//      land lies ACCESS.garageMinM or more under the floor) gets a drive of its own to its door's sill where one fits
//   5. each path smoothed, laid every metre, its heights the land's, smoothed and held to the kind's grade, its ends at
//      the door's land and at the road's surface
//
// Deterministic: no clock, no random, sorted iteration, the buildings taken nearest a road first. The same folder and
// the same source give the same bytes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { decodeWorld } from './encode.mjs';
import { TILE_M, TILE_N, CELL_M, ZONE, COVER_WATER } from './bench.mjs';
import { KIND } from './buildings.mjs';
import { seal } from './tour.mjs';
import { RAIL_FILE, decodeRail } from './rail.mjs';
import { resolveCacheDir, findGpkg } from './cache.mjs';
import { TownGround, townLevelAt, townYardM } from './townground.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
// (one file holding the whole, as a test serves it: js/world/access.js reads it as it reads the files)
export const ACCESS_FILE = 'access.json';

export const ACCESS = Object.freeze({
  gridM: 2,
  // The furthest a door's search looks, in metres from the building
  reachM: 240,
  // A door point stands this far out from its wall (the house's ring of 1.5 m, bench.mjs HOUSE_RING_M, and a half)
  doorOutM: 2,
  // ... or from the yard's edge the town lays round it (TownGround.yardM: 3 m at a village's edge, 4 m on a street
  // and at a farmstead); a core's paving reaches the door
  yardMaxM: 4,
  // A road band this near a door point, its height within reachedRiseM, reaches the door already
  reachedM: 2.5,
  reachedRiseM: 1.5,
  // The steepest grade of each kind's bed, and its width
  grade: Object.freeze({ drive: 0.14, track: 0.15, foot: 0.28 }),
  width: Object.freeze({ drive: 3, track: 2.6, foot: 1.2 }),
  // Each kind's surface (js/world/surfaces.js classes; asphalt is plain)
  surface: Object.freeze({ drive: 'asphalt', track: 'gravel', foot: 'gravel' }),
  // A house's wheeled way longer than this is a track
  driveMaxM: 120,
  // A house with no other house within loneM whose way is longer than loneTrackM is a farm: a track
  loneM: 40,
  loneTrackM: 40,
  // Buildings and the search: other buildings are kept this far off
  houseClearM: 0.3,
  // ... and a way's edge (its half width) keeps houseEdgeM off every building but its own, looked for within houseRoomM
  houseEdgeM: 0.3,
  houseRoomM: 2.5,
  // A house that lost its ground to a way is looked round again with every other way this far off (buildAccess), so often
  shunM: 9,
  rounds: 12,
  patientRounds: 9,
  // Straight on past the ride's ends the game's ground is the road's (WorldGround.locate), however far: no way there
  pastEndM: 130, pastEndHalfM: 8,
  // A way comes level with the ride this far out from its band, its own half width added, and crosses no nearer than
  // that but to join it, at hugCost: one climbed the last metres inside the verge, up to 1 m under it
  levelM: 0.7, hugM: 2.5, hugCost: 6,
  ridgeM: 0.1,
  stopClearM: 6,
  // The land beside the ride a way may not pull down: by `undercutM` or more, to `undercutM` or more under the road, out
  // to `undercutReachM` past the verge or a stopping place; the ways then keep `undercutClearM` off it
  undercutM: 0.25, undercutReachM: 3, undercutClearM: 3, doorLiftM: 0.3,
  // Within this of the ride's edge a way lies on the highest of the land across it: the land there may not be cut to it
  rideLandM: 14,
  // The verge a way's ribbon draws either side (js/world/access.js WorldAccess.VERGE_M)
  joinVergeM: 1.1,
  attachedM: 0.6,
  // A side of a box whose land lies this far under the house's floor has a garage door in its plinth (the doors' rule)
  garageMinM: 2.6,
  garageReachM: 160,
  // A long side: the box is this much longer one way than the other
  longRatio: 1.2,
  // A door on a short side, and a door whose land lies under the floor, cost this much more (metres of path)
  shortSideCost: 12,
  plinthCost: 8,
  // The step costs: the grade's share of its cap squared, the land's fall across the step, a turn (a metre for each
  // radian); a mapped way's and an earlier path's cells cost this share of open ground
  gradeCost: 3,
  crossCost: 2,
  turnCost: 1,
  turnMaxDeg: Object.freeze({ drive: 110, track: 110, foot: 150 }),
  // A door point off its side's middle costs this much a metre (the model's door is about the middle)
  offMiddleCost: 0.5,
  wayShare: 0.6,
  // A cell within besideM of a road it cannot join (more than reachedRiseM over or under it) costs besideCost times more
  besideM: 10,
  besideCost: 4,
  pathShare: 0.35,
  // A path meets a road's line at no less than this angle
  joinMinDeg: 35,
  // Heights along a path: smoothed over this many metres either way
  smoothM: 3,
  // The file keeps a way's points within thinM across and thinY in height of the line, at most thinRunM apart
  thinM: 0.12,
  thinY: 0.04,
  thinRunM: 12,
  // The paths' files cover squares this many metres across
  chunkM: 1024,
  // The house a footprint shows is left out where its land rises more than this under it (Scenery.FOOTING_MAX_M)
  footingMaxM: 4.5,
  // The ride's verge (bench.mjs VERGE_M) is part of its band to a path that meets it
  rideVergeM: 1.1
});

const RANK = Object.freeze({ foot: 0, track: 1, drive: 2 });
const NOT_DRAWN = /^not drawn/;
const SAMPLE_ROOFED = 1 | 4;
const SAMPLE_BRIDGE = 2;
const HASH_M = 32;

// ---- the land, the roads, the obstacles of a folder ----

// The land's height at (x, z) on the triangles the game draws (TerrainMesh: each 8 m cell split from its (i + 1, j)
// corner to its (i, j + 1)), or NaN off the folder's tiles
export function landHeight(tiles, x, z) {
  const tx = Math.floor(x / TILE_M), tz = Math.floor(z / TILE_M);
  const tile = tiles.get(`${tx},${tz}`);
  if (!tile) return NaN;
  const u = (x - tx * TILE_M) / CELL_M, v = (z - tz * TILE_M) / CELL_M;
  const N = TILE_N, last = N - 2;
  const i = Math.min(last, Math.floor(u)), j = Math.min(last, Math.floor(v)), a = u - i, b = v - j, h = tile.heights;
  return a + b <= 1 ? h[j * N + i] + (h[j * N + i + 1] - h[j * N + i]) * a + (h[(j + 1) * N + i] - h[j * N + i]) * b
    : h[(j + 1) * N + i + 1] + (h[(j + 1) * N + i] - h[(j + 1) * N + i + 1]) * (1 - a) + (h[j * N + i + 1] - h[(j + 1) * N + i + 1]) * (1 - b);
}

// The zone of the node nearest (x, z), or -1 off the tiles
export function landZone(tiles, x, z) {
  const tx = Math.floor(x / TILE_M), tz = Math.floor(z / TILE_M);
  const tile = tiles.get(`${tx},${tz}`);
  if (!tile) return -1;
  const i = Math.round((x - tx * TILE_M) / CELL_M), j = Math.round((z - tz * TILE_M) / CELL_M);
  return tile.zones[j * TILE_N + i];
}

function coverAt(cover, x, z) {
  const tx = Math.floor(x / TILE_M), tz = Math.floor(z / TILE_M);
  const g = cover.get(`${tx},${tz}`);
  if (!g) return 0;
  const n = Math.round(Math.sqrt(g.length)), cell = TILE_M / n;
  return g[Math.min(n - 1, Math.floor((z - tz * TILE_M) / cell)) * n + Math.min(n - 1, Math.floor((x - tx * TILE_M) / cell))];
}

// Segments in a hash of HASH_M cells: near(x, z, r) gives every segment whose box comes within r
function segmentHash(segments, reachOf) {
  const hash = new Map();
  segments.forEach((s, ref) => {
    const r = reachOf(s);
    for (let cx = Math.floor((Math.min(s.x0, s.x1) - r) / HASH_M); cx <= Math.floor((Math.max(s.x0, s.x1) + r) / HASH_M); cx++) {
      for (let cz = Math.floor((Math.min(s.z0, s.z1) - r) / HASH_M); cz <= Math.floor((Math.max(s.z0, s.z1) + r) / HASH_M); cz++) {
        const k = cx * 65536 + cz;
        (hash.get(k) ?? hash.set(k, []).get(k)).push(ref);
      }
    }
  });
  return (x, z) => hash.get(Math.floor(x / HASH_M) * 65536 + Math.floor(z / HASH_M)) ?? [];
}

const project = (s, x, z) => {
  const dx = s.x1 - s.x0, dz = s.z1 - s.z0, run = dx * dx + dz * dz;
  const t = run === 0 ? 0 : Math.max(0, Math.min(1, ((x - s.x0) * dx + (z - s.z0) * dz) / run));
  return { t, d: Math.hypot(s.x0 + dx * t - x, s.z0 + dz * t - z) };
};

// The roads of the graph: road(x, z) gives the band holding (x, z) as {y, heading, edge, open} (open: not on a bridge
// or in a tube, where a path may join it), or null; gap(x, z) the distance from (x, z) to the nearest band's edge
function roadIndex(edges, reach = ACCESS.reachedM + 2) {
  const segs = [];
  for (const e of [...edges].sort((a, b) => a.id - b.id)) {
    for (let i = 0; i + 1 < e.x.length; i++) {
      const extra = e.onRide ? ACCESS.rideVergeM : 0;
      segs.push({ x0: e.x[i], z0: e.z[i], x1: e.x[i + 1], z1: e.z[i + 1], y0: e.y[i], y1: e.y[i + 1], h0: e.width[i] / 2 + extra, h1: e.width[i + 1] / 2 + extra, edge: e.id, ride: e.onRide, open: !((e.flags[i] | e.flags[i + 1]) & (SAMPLE_ROOFED | SAMPLE_BRIDGE)), roofed: !!((e.flags[i] | e.flags[i + 1]) & SAMPLE_ROOFED) });
    }
  }
  const near = segmentHash(segs, s => Math.max(s.h0, s.h1) + reach);
  const best = (x, z) => {
    let out = null;
    for (const ref of near(x, z)) {
      const s = segs[ref];
      const { t, d } = project(s, x, z);
      const gap = d - (s.h0 + (s.h1 - s.h0) * t);
      if (!out || gap < out.gap - 1e-9 || (Math.abs(gap - out.gap) <= 1e-9 && ref < out.ref)) out = { gap, ref, s, t };
    }
    return out;
  };
  return {
    road(x, z) {
      const b = best(x, z);
      if (!b || b.gap > 0) return null;
      const { s, t } = b;
      return { y: s.y0 + (s.y1 - s.y0) * t, heading: Math.atan2(s.x1 - s.x0, s.z1 - s.z0), edge: s.edge, ride: s.ride, open: s.open, roofed: s.roofed };
    },
    near: (x, z) => { const b = best(x, z); return b ? { gap: b.gap, y: b.s.y0 + (b.s.y1 - b.s.y0) * b.t, edge: b.s.edge, open: b.s.open } : null; },
    // The distance from (x, z) to the nearest carriageway's edge (the ride's verge left out): negative on it
    carriage(x, z) {
      let out = Infinity;
      for (const ref of near(x, z)) {
        const s = segs[ref];
        const { t, d } = project(s, x, z);
        out = Math.min(out, d - (s.h0 + (s.h1 - s.h0) * t) + (s.ride ? ACCESS.rideVergeM : 0));
      }
      return out;
    }
  };
}

// Signed distance from (x, z) to an oriented box grown by `grow`: negative inside
function boxGap(b, x, z, grow = 0) {
  const fx = Math.sin(b.heading), fz = Math.cos(b.heading);
  const dx = x - b.x, dz = z - b.z;
  const along = Math.abs(dx * fx + dz * fz) - b.d / 2 - grow, across = Math.abs(dx * fz - dz * fx) - b.w / 2 - grow;
  return Math.hypot(Math.max(along, 0), Math.max(across, 0)) + Math.min(Math.max(along, across), 0);
}

// (x, z) moved straight out of a building's box by its nearest side, to `gap` off it
function pushed(b, x, z, gap) {
  const fx = Math.sin(b.heading), fz = Math.cos(b.heading), dx = x - b.x, dz = z - b.z;
  let along = dx * fx + dz * fz, across = dx * fz - dz * fx;
  if (Math.abs(along) - b.d / 2 > Math.abs(across) - b.w / 2) along = Math.sign(along) * (b.d / 2 + gap);
  else across = Math.sign(across) * (b.w / 2 + gap);
  return [b.x + along * fx + across * fz, b.z + along * fz - across * fx];
}

function boxIndex(buildings) {
  const hash = new Map();
  buildings.forEach((b, i) => {
    const r = Math.hypot(b.w, b.d) / 2 + ACCESS.houseRoomM + 1;
    for (let cx = Math.floor((b.x - r) / HASH_M); cx <= Math.floor((b.x + r) / HASH_M); cx++) {
      for (let cz = Math.floor((b.z - r) / HASH_M); cz <= Math.floor((b.z + r) / HASH_M); cz++) {
        const k = cx * 65536 + cz;
        (hash.get(k) ?? hash.set(k, []).get(k)).push(i);
      }
    }
  });
  return {
    // The building whose box (grown by `grow`) holds (x, z), or -1
    at(x, z, grow = ACCESS.houseClearM) {
      for (const i of hash.get(Math.floor(x / HASH_M) * 65536 + Math.floor(z / HASH_M)) ?? []) if (boxGap(buildings[i], x, z, grow) <= 0) return i;
      return -1;
    },
    box: i => buildings[i],
    // The buildings within `reach` of (x, z): [[index, gap]]
    near(x, z, reach) {
      const out = [];
      for (const i of hash.get(Math.floor(x / HASH_M) * 65536 + Math.floor(z / HASH_M)) ?? []) { const gap = boxGap(buildings[i], x, z); if (gap < reach) out.push([i, gap]); }
      return out;
    }
  };
}

// The railways' beds (rail.json): bed(x, z) is true on a track's bed out of its tunnels
function railIndex(rail) {
  const segs = [];
  if (rail) {
    for (const pc of rail.pieces) {
      const half = pc.gauge === 'standard' ? 3.5 : pc.gauge === 'narrow' ? 2.9 : 2.1;
      for (let i = 0; i + 1 < pc.samples.length; i++) {
        const a = pc.samples[i], b = pc.samples[i + 1];
        if ((a.f | b.f) & 1) continue;
        segs.push({ x0: a.x, z0: a.z, x1: b.x, z1: b.z, half });
      }
    }
  }
  const near = segmentHash(segs, s => s.half + 1);
  return { bed: (x, z) => near(x, z).some(ref => project(segs[ref], x, z).d <= segs[ref].half) };
}

// The mapped ways the graph leaves out, as cells of the search's grid within a metre of their line
function wayCells(ways) {
  const cells = new Set();
  const g = ACCESS.gridM;
  for (const w of ways) {
    for (let i = 0; i + 1 < w.length; i++) {
      const [x0, z0] = w[i], [x1, z1] = w[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / (g / 2)));
      for (let k = 0; k <= n; k++) {
        const x = x0 + ((x1 - x0) * k) / n, z = z0 + ((z1 - z0) * k) / n;
        cells.add(cellKey(Math.round(x / g), Math.round(z / g)));
      }
    }
  }
  return cells;
}

const cellKey = (i, j) => (i + 32768) * 65536 + (j + 32768);

// ---- the doors ----

// The models a building is drawn as (Scenery.housePose): each footprint's front along x and its depth along z, in metres
// with the eaves (assets/village/houses.glb, as Scenery.footprintOf reads it), and the scales a house and a shed are
// drawn at (Scenery.HOUSE_SCALE_MIN/MAX, SHED_SCALE_MIN/MAX). tests/unit/world-access.test.js holds them to Scenery's
export const MODELS = Object.freeze({
  houses: { low: 0.45, high: 1.2, sizes: [[16.95, 11.89], [15.82, 10.96], [12.79, 10.91], [16.03, 10.88], [15.49, 10.47]] },
  sheds: { low: 0.6, high: 1.4, sizes: [[6.63, 5.65], [7.33, 6.08]] }
});

// The sides a front door may be on: those the model drawn there can turn its front to. Scenery.housePose turns a
// model's front to the door's facing where it fits that way, else to the way it fits best, and then its door stood on
// another side than the way's end. The model is chosen at run time, so a side is kept only where no model fits the
// other way alone; where no side is kept (no model fits either way), every side is
export function doorSides(b) {
  const fit = (size, front, deep, high) => Math.min(high, front / size[0], deep / size[1]);
  const ok = [0, 1, 2, 3].map(side => {
    const front = side % 2 ? b.d : b.w, deep = side % 2 ? b.w : b.d;
    return Object.values(MODELS).every(set => set.sizes.every(size => fit(size, front, deep, set.high) >= set.low || fit(size, deep, front, set.high) < set.low));
  });
  return ok.some(Boolean) ? ok : [true, true, true, true];
}

// The four sides of a box: each side's middle, its outward heading (atan2(dx, dz)), its length and whether it is long
export function sidesOf(b) {
  const fx = Math.sin(b.heading), fz = Math.cos(b.heading), rx = Math.cos(b.heading), rz = -Math.sin(b.heading);
  const long = b.d > b.w * ACCESS.longRatio ? 'along' : b.w > b.d * ACCESS.longRatio ? 'across' : 'both';
  return [
    { side: 0, nx: fx, nz: fz, out: b.d / 2, length: b.w, axis: 'along' },
    { side: 1, nx: rx, nz: rz, out: b.w / 2, length: b.d, axis: 'across' },
    { side: 2, nx: -fx, nz: -fz, out: b.d / 2, length: b.w, axis: 'along' },
    { side: 3, nx: -rx, nz: -rz, out: b.w / 2, length: b.d, axis: 'across' }
  ].map(s => ({ ...s, facing: Math.atan2(s.nx, s.nz), long: long === 'both' || (long === 'along' ? s.axis === 'across' : s.axis === 'along'), x: b.x + s.nx * s.out, z: b.z + s.nz * s.out, tx: -s.nz, tz: s.nx }));
}

// The land under a building and along each side: {floor, high, low, sides: [mean land along each side's foot]}. The
// floor stands on the highest land under its walls and the ring round them (Scenery.footing, HOUSE_RING_M)
// The land's rise between a house's walls, read to the walls themselves (Scenery.seat's reading, on the mapped box)
export function riseUnder(tiles, b, bed = null) {
  const step = bed ? 0.5 : 1;
  const fs_ = Math.sin(b.heading), fc = Math.cos(b.heading), n = Math.max(2, Math.ceil(b.d / step)), m = Math.max(2, Math.ceil(b.w / step));
  let high = -Infinity, low = Infinity;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    const p = b.d * (i / n - 0.5), q = b.w * (j / m - 0.5), x = b.x + p * fs_ + q * fc, z = b.z + p * fc - q * fs_, land = landHeight(tiles, x, z);
    const way = bed ? bed(x, z) : null, y = way === null ? land : Math.max(land, way);
    if (Number.isFinite(y)) { high = Math.max(high, y); low = Math.min(low, y); }
  }
  return high - low;
}

// How far the land within 1.5 m of a house's walls stands over the highest the game reads there, a point a metre
export function ridgeRound(tiles, b) {
  const fs_ = Math.sin(b.heading), fc = Math.cos(b.heading), D = b.d + 3, W = b.w + 3;
  const top = step => {
    const n = Math.ceil(D / step), m = Math.ceil(W / step);
    let high = -Infinity;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
      const p = D * (i / n - 0.5), q = W * (j / m - 0.5), y = landHeight(tiles, b.x + p * fs_ + q * fc, b.z + p * fc - q * fs_);
      if (Number.isFinite(y)) high = Math.max(high, y);
    }
    return high;
  };
  return top(0.25) - top(1);
}

export function landUnder(tiles, b) {
  const fs_ = Math.sin(b.heading), fc = Math.cos(b.heading);
  const at = (p, q) => landHeight(tiles, b.x + p * fs_ + q * fc, b.z + p * fc - q * fs_);
  let high = -Infinity, low = Infinity, top = -Infinity;
  const ring = 1.5;
  for (let p = -b.d / 2 - ring; p <= b.d / 2 + ring + 1e-6; p += 1) {
    for (let q = -b.w / 2 - ring; q <= b.w / 2 + ring + 1e-6; q += 1) {
      const y = at(p, q);
      if (!Number.isFinite(y)) continue;
      high = Math.max(high, y);
      if (Math.abs(p) <= b.d / 2 && Math.abs(q) <= b.w / 2) { low = Math.min(low, y); top = Math.max(top, y); }
    }
  }
  const sides = sidesOf(b).map(s => {
    let sum = 0, n = 0;
    for (let u = -s.length / 2; u <= s.length / 2 + 1e-6; u += 1) {
      const y = landHeight(tiles, s.x + s.nx * 0.5 + s.tx * u, s.z + s.nz * 0.5 + s.tz * u);
      if (Number.isFinite(y)) { sum += y; n++; }
    }
    return n ? sum / n : NaN;
  });
  return { floor: high - 0.1, high, low, rise: top - low, sides };
}

// ---- the search ----

const MOVES = (() => {
  const out = [];
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
    if ((a === 0 && b === 0) || (Math.abs(a) === 2 && Math.abs(b) !== 1) || (Math.abs(b) === 2 && Math.abs(a) !== 1)) continue;
    out.push([a, b, Math.hypot(a, b), Math.atan2(a, b)]);
  }
  return out;
})();

// A binary heap of [cost, key] ordered by cost, then by key, so the search is the same however ties fall
class Heap {
  constructor() { this.c = []; this.k = []; }
  get size() { return this.c.length; }
  less(i, j) { return this.c[i] < this.c[j] || (this.c[i] === this.c[j] && this.k[i] < this.k[j]); }
  swap(i, j) { [this.c[i], this.c[j]] = [this.c[j], this.c[i]]; [this.k[i], this.k[j]] = [this.k[j], this.k[i]]; }
  push(cost, key) {
    this.c.push(cost); this.k.push(key);
    for (let i = this.c.length - 1; i > 0;) { const p = (i - 1) >> 1; if (!this.less(i, p)) break; this.swap(i, p); i = p; }
  }
  pop() {
    const out = [this.c[0], this.k[0]];
    const c = this.c.pop(), k = this.k.pop();
    if (this.c.length) {
      this.c[0] = c; this.k[0] = k;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < this.c.length && this.less(l, m)) m = l;
        if (r < this.c.length && this.less(r, m)) m = r;
        if (m === i) break;
        this.swap(i, m); i = m;
      }
    }
    return out;
  }
}

// The world a search reads, built once for a folder: cell(i, j) is {x, z, y, blocked, road, way, path, why}
// Where the ways pulled the land beside the ride down ([[x, z], ...]): the game holds a road over fallen ground on a wall,
// and a drive close under the ride's edge stood 157 rows of new wall along it
export function undercuts(world, shaped, bed) {
  const out = [];
  let last = -1;
  for (const { at, x, z, y, was } of rideside(world)) {
    if (at === last) continue;
    const now = landHeight(shaped, x, z);
    if (!(was - now > ACCESS.undercutM) || now > y - ACCESS.undercutM || bed(x, z) !== null) continue;
    out.push([x, z]);
    last = at;
  }
  return out;
}

// The points beside the ride undercuts reads, each side of every sample from the verge or the stopping place outward:
// [{at (the sample and side), x, z, y (the road's), was (the land's)}], once for a world
const RIDESIDE = new WeakMap();
function rideside(world) {
  if (RIDESIDE.has(world)) return RIDESIDE.get(world);
  const out = [], places = world.manifest?.places ?? [];
  let at = 0;
  for (const use of world.ride?.path ?? []) {
    const e = world.edges[use.edgeId], n = e.x.length;
    for (let q = 0; q < n; q++) {
      const p = use.dir === 1 ? q : n - 1 - q, a = Math.max(0, Math.min(n - 1, p - use.dir)), b = Math.max(0, Math.min(n - 1, p + use.dir));
      const len = Math.hypot(e.x[b] - e.x[a], e.z[b] - e.z[a]) || 1, lx = (e.z[b] - e.z[a]) / len, lz = -(e.x[b] - e.x[a]) / len, s = use.sStart + (q * e.length) / Math.max(1, n - 1);
      for (const side of [1, -1]) {
        at++;
        const pad = places.reduce((m, pl) => (pl.side === side && s > pl.s - (pl.taper || 0) && s < pl.s + pl.length + (pl.taper || 0) ? Math.max(m, pl.depth) : m), 0);
        for (let d = 1.5; d <= ACCESS.undercutReachM; d += 1.5) {
          const u = side * (e.width[p] / 2 + pad + d), x = e.x[p] + lx * u, z = e.z[p] + lz * u, was = landHeight(world.tiles, x, z);
          if (Number.isFinite(was)) out.push({ at, x, z, y: e.y[p], was });
        }
      }
    }
  }
  RIDESIDE.set(world, out);
  return out;
}

// The ride's two ends, each with the unit way out of it: [{x, z, ux, uz}]
function rideEnds(world) {
  const uses = world.ride?.path ?? [];
  if (!uses.length) return [];
  const line = use => { const e = world.edges[use.edgeId], pts = Array.from(e.x, (x, i) => [x, e.z[i]]); return use.dir === 1 ? pts : pts.reverse(); };
  const first = line(uses[0]), last = line(uses[uses.length - 1]);
  return [[first[1], first[0]], [last[last.length - 2], last[last.length - 1]]].map(([a, b]) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { x: b[0], z: b[1], ux: (b[0] - a[0]) / len, uz: (b[1] - a[1]) / len };
  });
}

// Whether (x, z) lies in a closed ring of [x, z] or within `past` metres of it
function inRing(ring, x, z, past) {
  let inside = false;
  for (let k = 0, m = ring.length - 1; k < ring.length; m = k++) {
    const [ax, az] = ring[k], [bx, bz] = ring[m];
    if (project({ x0: ax, z0: az, x1: bx, z1: bz }, x, z).d < past) return true;
    if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

export function makeField({ world, ways, rail, paved, shun = new Set(), keep = [] }) {
  const kept = new Set();
  for (const [x, z] of keep) {
    const r = ACCESS.undercutClearM, k = ACCESS.gridM;
    for (let i = Math.ceil((x - r) / k); i * k <= x + r; i++) for (let j = Math.ceil((z - r) / k); j * k <= z + r; j++) if (Math.hypot(i * k - x, j * k - z) <= r) kept.add(cellKey(i, j));
  }
  const g = ACCESS.gridM;
  const roads = roadIndex(world.edges), ride = roadIndex(world.edges.filter(e => e.onRide), ACCESS.rideLandM), banks = roadIndex(world.edges, ACCESS.rideLandM);
  const boxes = boxIndex(world.buildings);
  const rails = railIndex(rail);
  const ends = rideEnds(world);
  const stops = (world.manifest?.stops ?? []).filter(st => st.ring).map(st => ({ x: st.x, z: st.z, ring: st.ring, r: Math.max(...st.ring.map(q => Math.hypot(q[0] - st.x, q[1] - st.z))) + ACCESS.stopClearM }));
  const mapped = wayCells(ways);
  const pathCells = new Map();
  const cache = new Map();
  const cell = (i, j) => {
    const key = cellKey(i, j);
    let c = cache.get(key);
    if (c) return c;
    const x = i * g, z = j * g;
    const road = roads.road(x, z);
    const y = road ? road.y : landHeight(world.tiles, x, z);
    let why = null;
    if (!Number.isFinite(y)) why = 'off the land';
    else if (road) why = road.open ? null : 'a bridge or a tube';
    else {
      const zone = landZone(world.tiles, x, z);
      if (zone === ZONE.wall || zone === ZONE.drop) why = 'a wall';
      else if (zone === ZONE.water || coverAt(world.cover, x, z) === COVER_WATER) why = 'water';
      else if (boxes.at(x, z) >= 0) why = 'a building';
      // (the buildings near enough to narrow a way: a wider way keeps further off them, search)
      else if (rails.bed(x, z)) why = 'a railway';
      // (a stop's paved ground lies over the land at its own level: a path under it was 2.3 m down)
      else if (stops.some(st => (x - st.x) ** 2 + (z - st.z) ** 2 < st.r ** 2 && inRing(st.ring, x, z, ACCESS.stopClearM))) why = "a stop's ground";
      else if (kept.has(key)) why = "under the ride's edge";
      else if (ends.some(e => { const u = (x - e.x) * e.ux + (z - e.z) * e.uz, v = Math.abs((x - e.x) * e.uz - (z - e.z) * e.ux); return u > 0 && u < ACCESS.pastEndM && v < ACCESS.pastEndHalfM; })) why = "past the ride's end";
    }
    // (beside a road it cannot join there, over or under its wall: a way kept there ran along the wall for hundreds of
    // metres)
    let beside = false;
    if (!road && why === null) { const near = roads.near(x, z); beside = !!near && near.gap <= ACCESS.besideM && Math.abs(near.y - y) > ACCESS.reachedRiseM; }
    const by = why === null && !road ? ride.near(x, z) : null, hug = !!by && by.gap < ACCESS.hugM;
    c = { hug, i, j, x, z, y, key, blocked: why !== null, why, houses: why === null ? boxes.near(x, z, ACCESS.houseRoomM) : [], shun: why === null && shun.size ? boxes.near(x, z, ACCESS.shunM).map(([h]) => h).filter(h => shun.has(h)) : [], road: road && road.open ? road : null, paved: !road && paved ? paved(x, z) : false, way: mapped.has(key), beside };
    cache.set(key, c);
    return c;
  };
  return { cell, roads, ride, banks, boxes, pathCells, landY: (x, z) => landHeight(world.tiles, x, z) };
}

// A least-cost way from the door points `starts` ([{x, z, y, bias, tag}]) to a road band or a path of rank `rank` or
// more: {cells, start, end: {road | path | paved}, cost} or null
export function search(field, starts, kind, reach, centre, own = -1) {
  // (a wheeled way may end on any earlier wheeled way: a drive kept off the tracks that drives had become ran down the
  // same slope beside them)
  const g = ACCESS.gridM, cap = ACCESS.grade[kind], rank = Math.min(RANK[kind], RANK.track), room = ACCESS.width[kind] / 2 + ACCESS.houseEdgeM;
  const cost = new Map(), from = new Map(), dirOf = new Map(), startOf = new Map();
  const heap = new Heap();
  const joinMin = Math.sin((ACCESS.joinMinDeg * Math.PI) / 180), turnMax = (ACCESS.turnMaxDeg[kind] * Math.PI) / 180;
  for (const st of starts) {
    const c = field.cell(Math.round(st.x / g), Math.round(st.z / g));
    // (a door point on a road's band that did not reach it stands over or under it: a wall between)
    if (c.blocked || c.road) continue;
    // (nor a door point whose way to its cell crosses a building: a terrace's neighbour)
    if ([0.25, 0.5, 0.75, 1].some(t => field.boxes.at(st.x + (c.x - st.x) * t, st.z + (c.z - st.z) * t, 0.05) >= 0)) continue;
    if (cost.has(c.key) && cost.get(c.key) <= st.bias) continue;
    cost.set(c.key, st.bias);
    startOf.set(c.key, st);
    from.set(c.key, null);
    heap.push(st.bias, c.key);
  }
  const done = new Set();
  while (heap.size) {
    const [k, key] = heap.pop();
    if (done.has(key) || k > cost.get(key)) continue;
    done.add(key);
    const i = Math.floor(key / 65536) - 32768, j = (key % 65536) - 32768;
    const a = field.cell(i, j);
    const joined = field.pathCells.get(key);
    if (from.get(key) !== null && (a.road || a.paved || (joined && joined.rank >= rank))) {
      const cells = [];
      for (let at = key; at !== null; at = from.get(at)) cells.push(field.cell(Math.floor(at / 65536) - 32768, (at % 65536) - 32768));
      cells.reverse();
      let first = cells[0].key;
      return { cells, start: startOf.get(first), cost: k, end: a.road ? { road: a.road } : a.paved ? { paved: true } : { path: joined.id } };
    }
    // (a road cell is a goal, never a way through)
    if (a.road && from.get(key) !== null) continue;
    for (const [di, dj, len, heading] of MOVES) {
      const b = field.cell(i + di, j + dj);
      if (b.blocked || done.has(b.key)) continue;
      if (Math.hypot(b.x - centre.x, b.z - centre.z) > reach) continue;
      if (b.houses.some(([h, gap]) => h !== own && gap < room)) continue;
      if (b.shun.some(h => h !== own)) continue;
      const run = len * g;
      // (from a door its own land, not the cell's middle)
      const fromY = from.get(key) === null ? startOf.get(key).y ?? a.y : a.y;
      // (onto an earlier path its bed's height, not the land's)
      const onPath = field.pathCells.get(b.key);
      const joins = onPath && onPath.rank >= rank;
      const grade = Math.abs((joins ? onPath.y : b.y) - fromY) / run;
      if (grade > cap) continue;
      if (b.road) {
        const across = Math.abs(Math.sin(heading - b.road.heading));
        if (across < joinMin) continue;
      }
      // (and the step itself clear of every building's box: between two open cells it clipped a corner, and a way was
      // drawn through a house)
      if ([0.25, 0.5, 0.75].some(t => field.boxes.at(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, 0.05) >= 0)) continue;
      // (the cells between on a knight's move are passable too)
      if (Math.abs(di) + Math.abs(dj) === 3 && (field.cell(i + Math.sign(di), j + Math.sign(dj)).blocked || field.cell(i + (Math.abs(di) === 2 ? Math.sign(di) : 0), j + (Math.abs(dj) === 2 ? Math.sign(dj) : 0)).blocked)) continue;
      const prev = dirOf.get(key);
      let turn = 0;
      if (prev !== undefined) {
        turn = Math.abs(Math.atan2(Math.sin(heading - prev), Math.cos(heading - prev)));
        if (turn > turnMax) continue;
      }
      // The land's fall across the step: the land a cell either side of its middle
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, nx = Math.cos(heading), nz = -Math.sin(heading);
      const l = field.landY(mx + nx * g, mz + nz * g), r = field.landY(mx - nx * g, mz - nz * g);
      const cross = Number.isFinite(l) && Number.isFinite(r) ? Math.abs(l - r) / (2 * g) : 0;
      let share = 1 + ACCESS.gradeCost * (grade / cap) ** 2 + ACCESS.crossCost * cross;
      if (joins) share *= ACCESS.pathShare;
      else if (b.way) share *= ACCESS.wayShare;
      if (b.beside && !joins) share *= ACCESS.besideCost;
      if (b.hug) share *= ACCESS.hugCost;
      const next = k + run * share + ACCESS.turnCost * turn;
      if (next < (cost.get(b.key) ?? Infinity)) {
        cost.set(b.key, next);
        from.set(b.key, key);
        dirOf.set(b.key, heading);
        heap.push(next, b.key);
      }
    }
  }
  return null;
}

// ---- a path's line and heights ----

function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let worst = -1, at = -1;
    for (let k = a + 1; k < b; k++) {
      const d = project({ x0: pts[a][0], z0: pts[a][1], x1: pts[b][0], z1: pts[b][1] }, pts[k][0], pts[k][1]).d;
      if (d > worst) { worst = d; at = k; }
    }
    if (worst > tol) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return pts.filter((_, k) => keep[k]);
}

function chaikin(pts, rounds) {
  let out = pts;
  for (let r = 0; r < rounds; r++) {
    const next = [out[0]];
    for (let k = 0; k + 1 < out.length; k++) {
      const [x0, z0] = out[k], [x1, z1] = out[k + 1];
      if (k > 0) next.push([0.75 * x0 + 0.25 * x1, 0.75 * z0 + 0.25 * z1]);
      if (k + 1 < out.length - 1) next.push([0.25 * x0 + 0.75 * x1, 0.25 * z0 + 0.75 * z1]);
    }
    next.push(out[out.length - 1]);
    out = next;
  }
  return out;
}

function resample(pts, step) {
  const out = [pts[0]];
  let carry = 0;
  for (let k = 0; k + 1 < pts.length; k++) {
    const [x0, z0] = pts[k], [x1, z1] = pts[k + 1];
    const len = Math.hypot(x1 - x0, z1 - z0);
    let at = step - carry;
    while (at < len - 1e-6) { out.push([x0 + ((x1 - x0) * at) / len, z0 + ((z1 - z0) * at) / len]); at += step; }
    carry = len - (at - step);
  }
  const last = pts[pts.length - 1], prev = out[out.length - 1];
  if (Math.hypot(last[0] - prev[0], last[1] - prev[1]) > step * 0.3) out.push(last);
  else out[out.length - 1] = last;
  return out;
}

// The line of a found way: from the door point through the cells, simplified where every metre of the shortcut stays
// on open cells, rounded, laid every metre, and ended at the road band's edge (a little into it) or on the path joined
function lineOf(field, found, door, own) {
  const g = ACCESS.gridM;
  const raw = [[door.x, door.z], ...found.cells.slice(1).map(c => [c.x, c.z])];
  const clear = (a, b) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
    for (let k = 1; k < n; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / n, z = a[1] + ((b[1] - a[1]) * k) / n;
      const c = field.cell(Math.round(x / g), Math.round(z / g));
      if (c.blocked) return false;
    }
    return true;
  };
  let line = simplify(raw, 0.9);
  // (a shortcut that crosses a blocked cell keeps the cells between)
  const safe = [line[0]];
  for (let k = 1; k < line.length; k++) {
    const a = safe[safe.length - 1], b = line[k];
    if (clear(a, b)) { safe.push(b); continue; }
    const ia = raw.findIndex(p => p[0] === a[0] && p[1] === a[1]), ib = raw.findIndex(p => p[0] === b[0] && p[1] === b[1]);
    for (let m = ia + 1; m <= ib; m++) safe.push(raw[m]);
  }
  line = resample(chaikin(safe, 2), 1);
  // (a rounded line that clips a blocked cell, a building's corner or a wall's node between the cells it was made from
  // goes back to the cells themselves, laid every metre)
  // (its own house's wall is where it starts, so there that house alone may be cut, by 0.3 m)
  const clips = pts => pts.some(([x, z], k) => k > 0 && [0, 0.25, 0.5, 0.75].some(t => field.boxes.near(x + (pts[k - 1][0] - x) * t, z + (pts[k - 1][1] - z) * t, 0.01).some(([i, gap]) => gap <= (k === 1 && t > 0 && i === own ? -0.3 : 0))));
  const onBlocked = pts => pts.some(([x, z], k) => k > 0 && (field.cell(Math.round(x / g), Math.round(z / g)).blocked || field.boxes.at(x, z, 0.05) >= 0));
  if (onBlocked(line) || clips(line)) line = resample(raw, 1);
  // (from its door by the first cell too, where the line past it cut a house's corner)
  if (clips(line) && Math.hypot(found.cells[0].x - raw[0][0], found.cells[0].z - raw[0][1]) > 0.1) line = [raw[0], ...resample([[found.cells[0].x, found.cells[0].z], ...raw.slice(1)], 1)];
  // (and pushed off a neighbour's corner that it still cuts, by more than the file's thinning gives back)
  if (clips(line)) line = line.flatMap(([x, z], k) => {
    const from = line[k - 1];
    if (!from) return [[x, z]];
    return [0.25, 0.5, 0.75, 1].flatMap(t => {
      const px = from[0] + (x - from[0]) * t, pz = from[1] + (z - from[1]) * t;
      const hit = field.boxes.near(px, pz, ACCESS.thinM).find(([i]) => i !== own);
      return hit ? [pushed(field.boxes.box(hit[0]), px, pz, ACCESS.thinM * 2)] : t === 1 ? [[x, z]] : [];
    });
  });
  // A way to a road ends on its carriageway's edge, so its mouth is drawn over the road's verge
  if (found.end.road) {
    const gap = p => field.roads.carriage(p[0], p[1]);
    const k = line.findIndex(p => gap(p) <= 0);
    if (k > 0) {
      let a = line[k - 1], b = line[k];
      for (let q = 0; q < 12; q++) { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (gap(m) <= 0) b = m; else a = m; }
      line = [...line.slice(0, k), b];
    } else if (k < 0 && line.length > 1) {
      const [x0, z0] = line[line.length - 2], [x1, z1] = line[line.length - 1];
      const len = Math.hypot(x1 - x0, z1 - z0) || 1;
      for (let u = 0.25; u <= 4; u += 0.25) {
        const p = [x1 + ((x1 - x0) * u) / len, z1 + ((z1 - z0) * u) / len];
        if (gap(p) <= 0) { line.push(p); break; }
      }
    }
    if (line.length > 1 && Math.hypot(line[line.length - 1][0] - line[line.length - 2][0], line[line.length - 1][1] - line[line.length - 2][1]) < 0.3) line.splice(line.length - 2, 1);
  }
  return line;
}

// The heights of a line: the land (the road's surface on its band), smoothed over ACCESS.smoothM, the ends held, and no
// step steeper than the kind's grade where the ends allow it (held from both ends)
function heightsOf(field, line, kind, endY, startY) {
  const g = ACCESS.gridM;
  const bands = line.map(([x, z]) => field.roads.road(x, z));
  const raw = line.map(([x, z], k) => {
    const y = bands[k] ? bands[k].y : field.landY(x, z);
    return Number.isFinite(y) ? y : field.cell(Math.round(x / g), Math.round(z / g)).y;
  });
  // (beside a road, whose land stays, the highest land across the way)
  const across = ACCESS.width[kind] / 2 + LAND.pastM;
  const high = line.map(([x, z], k) => {
    const near = bands[k] ? null : field.banks.near(x, z);
    if (!near || near.gap > ACCESS.rideLandM) return -Infinity;
    const [ax, az] = line[Math.max(0, k - 1)], [bx, bz] = line[Math.min(line.length - 1, k + 1)], len = Math.hypot(bx - ax, bz - az) || 1;
    let top = -Infinity;
    for (let u = -across; u <= across + 1e-6; u += across / 2) { const y = field.landY(x + ((bz - az) / len) * u, z - ((bx - ax) / len) * u); if (Number.isFinite(y)) top = Math.max(top, y); }
    return top + LAND.underM + 0.04;
  });
  const n = raw.length, w = ACCESS.smoothM;
  const y = raw.map((_, k) => {
    let s = 0, m = 0;
    for (let q = Math.max(0, k - w); q <= Math.min(n - 1, k + w); q++) { s += raw[q]; m++; }
    return s / m;
  });
  // (its mouth on a road's band, the ride's verge too, is at the road's height: the points from the first on the band
  // that runs to the end)
  let last = n - 1;
  const level = line.map(([x, z], k) => { const near = bands[k] ? null : field.ride.near(x, z); return near && near.gap < ACCESS.width[kind] / 2 + ACCESS.levelM ? near.y : null; });
  while (last > 1 && (bands[last - 1] || (level[last - 1] !== null && bands[n - 1]?.ride))) last--;
  for (let k = last; k < n; k++) y[k] = bands[k] ? bands[k].y : level[k] ?? endY;
  const end = y[last];
  const cap = ACCESS.grade[kind];
  const run = k => Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]);
  // (the road's or the joined path's end is held; the door's end comes within the grade of it, the land at the door
  // laid to it)
  let length = 0;
  for (let k = 1; k <= last; k++) length += run(k);
  y[0] = Math.min(end + cap * length, Math.max(end - cap * length, startY));
  for (let pass = 0; pass < 4; pass++) {
    for (let k = 1; k < last; k++) y[k] = Math.min(y[k - 1] + cap * run(k), Math.max(y[k - 1] - cap * run(k), y[k]));
    for (let k = last - 1; k > 0; k--) y[k] = Math.min(y[k + 1] + cap * run(k + 1), Math.max(y[k + 1] - cap * run(k + 1), y[k]));
  }
  // (then up over the land that stays, and the way either side of there with it at the kind's grade, as far as its two
  // ends allow: what is within the grade everywhere stays so)
  const low = high.slice(), cap0 = new Float64Array(n);
  for (let k = 1; k < n; k++) low[k] = Math.max(low[k], low[k - 1] - cap * run(k));
  for (let k = n - 2; k >= 0; k--) low[k] = Math.max(low[k], low[k + 1] - cap * run(k + 1));
  cap0[0] = 0;
  for (let k = 1; k < n; k++) cap0[k] = cap0[k - 1] + cap * run(k);
  // (the door's own end by a step at most)
  y[0] = Math.max(y[0], Math.min(low[0], y[0] + ACCESS.doorLiftM, y[last] + cap0[last]));
  for (let k = 1; k < last; k++) y[k] = Math.max(y[k], Math.min(low[k], y[0] + cap0[k], y[last] + cap0[last] - cap0[k]));
  return y;
}

// ---- the whole folder ----

// The ride's s at each building, for the report by stage
function rideIndex(world) {
  const pts = [];
  for (const use of world.ride.path) {
    const e = world.edges[use.edgeId];
    const n = e.x.length;
    for (let q = 0; q < n; q += 4) {
      const k = use.dir === 1 ? q : n - 1 - q;
      pts.push({ x: e.x[k], z: e.z[k], s: use.sStart + (use.dir === 1 ? q : q) * (e.length / Math.max(1, n - 1)) });
    }
  }
  return (x, z) => {
    let best = null;
    for (const p of pts) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (!best || d < best.d) best = { d, s: p.s }; }
    const stage = world.ride.stages.find(st => best.s >= st.from && best.s <= st.to) ?? world.ride.stages[world.ride.stages.length - 1];
    return { s: best.s, stage: stage.id, distM: Math.sqrt(best.d) };
  };
}

const round2 = v => Math.round(v * 100) / 100;
const deltas = vs => { let last = 0; return vs.map(v => { const c = Math.round(v * 100); const d = c - last; last = c; return d; }); };

// The access of one folder. `world` is the decoded folder (decodeWorld), `ways` the mapped ways the graph leaves out
// ([[x, z], ...] lines in local metres), `rail` the folder's decoded rail data or null, `paved(x, z)` whether a place
// is in a paved core (the town's ground), or null. Returns {access, report}
export function buildAccess(options) {
  options = { ...options, world: railed(options.world, options.rail) };
  // A house whose ground the ways take (report.unseated) is one the game would leave out. The ways are found again
  // clear of it, all but its own; where its own still takes it, a footpath, and where that does too, no way
  const shun = new Set(), narrow = new Set(), bare = new Set();
  // Places where the land beside the ride stands over a way ([x, z]): the ways are found again clear of them, and past
  // the patient rounds the house whose way it is gets a footpath, then none
  const keep = [];
  const clear = (stuck, last) => { for (const { x, z } of stuck) { if (!last) keep.push([x, z]); } if (last) for (const b of new Set(stuck.map(q => q.b))) (narrow.has(b) ? bare : narrow).add(b); };
  let made = null;
  for (let round = 0; round < ACCESS.rounds; round++) {
    made = waysOf({ ...options, shun, narrow, bare, keep, sweeps: LAND.roundSweeps });
    if (!made.report.unseated.length && !made.report.stuck.length) break;
    clear(made.report.stuck, round >= ACCESS.patientRounds);
    for (const b of made.report.unseated) {
      // (each round moves other ways a little, onto other houses: past the first few a house goes straight to the end)
      const last = round >= ACCESS.patientRounds && shun.has(b);
      (last || narrow.has(b) ? bare : shun.has(b) ? narrow : shun).add(b);
    }
  }
  // (what the rounds left is given up on first: the houses behind it then got no second try of their own)
  for (let k = 0; k < 6 && (made.report.unseated.length || made.report.stuck.length); k++) {
    clear(made.report.stuck, true);
    for (const b of made.report.unseated) { shun.add(b); bare.add(b); }
    made = waysOf({ ...options, shun, narrow, bare, keep, sweeps: LAND.roundSweeps });
  }
  // (a house given up on while the others' ways still moved gets another try now that they stand)
  const taken = new Set(made.report.unseated);
  for (const b of [...bare]) {
    bare.delete(b);
    // (and a second and a third, each clear of where the last one failed)
    const held = keep.length, shunned = [];
    for (let t = 0; ; t++) {
      const { stuck, unseated } = waysOf({ ...options, shun, narrow, bare, keep, sweeps: LAND.roundSweeps }).report, fresh = unseated.filter(q => !taken.has(q));
      if (stuck.length <= made.report.stuck.length && !fresh.length) break;
      if (t < 2 && !fresh.includes(b)) { for (const { x, z } of stuck) keep.push([x, z]); for (const q of fresh) if (!shun.has(q)) { shun.add(q); shunned.push(q); } continue; }
      keep.length = held;
      for (const q of shunned) shun.delete(q);
      bare.add(b);
      break;
    }
  }
  // (the rounds lay the land roughly, the last way of it in full, and once more where that took a house's ground)
  for (let k = 0; ; k++) {
    made = waysOf({ ...options, shun, narrow, bare, keep, sweeps: LAND.sweeps });
    if ((!made.report.unseated.length && !made.report.stuck.length) || k === 5) return made;
    clear(made.report.stuck, true);
    for (const b of made.report.unseated) { shun.add(b); bare.add(b); }
  }
}

function waysOf({ world, ways = [], rail = null, paved = undefined, town = true, shun, narrow, bare, keep = [], sweeps }) {
  // The town's ground (js/world/townground.js, the rule the runtime lays): a core is paved wall to wall where its land is
  // near level, so its paving is the way there; a village street's, an edge's and a farmstead's yard round each house is laid by the town's
  // ground, and a way starts at the yard's edge, or by the door where the land falls too much for a yard
  const levelAt = town ? (x, z) => townLevelAt(world.buildings, x, z) : () => null;
  const falls = new Map(), fallAt = (x, z) => {
    const fall = TownGround.fallFrom((a, b) => { const y = landHeight(world.tiles, a, b); return Number.isFinite(y) ? y : null; }, x, z, falls);
    return fall === null ? Infinity : fall;
  };
  if (paved === undefined) {
    const cells = new Map();
    paved = town ? (x, z) => {
      const key = cellKey(Math.round(x / ACCESS.gridM), Math.round(z / ACCESS.gridM));
      if (!cells.has(key)) cells.set(key, TownGround.coreHolds(world.buildings, x, z, fallAt(x, z)));
      return cells.get(key);
    } : null;
  }
  const field = makeField({ world, ways, rail, paved, shun, keep });
  const g = ACCESS.gridM;
  const at = rideIndex(world);
  const records = [];
  const paths = [];
  // The buildings a path is made for, nearest a road first (then by index)
  const order = [];
  world.buildings.forEach((b, index) => {
    if (b.kind === KIND.wall) return;
    const near = field.roads.near(b.x, b.z);
    order.push({ index, gap: near ? Math.max(0, near.gap - Math.max(b.w, b.d) / 2) : Infinity });
  });
  order.sort((p, q) => p.gap - q.gap || p.index - q.index);
  const houses = world.buildings.map((b, index) => ({ b, index })).filter(h => h.b.kind === KIND.house);
  const lone = b => !houses.some(h => h.b !== b && Math.hypot(h.b.x - b.x, h.b.z - b.z) < ACCESS.loneM);

  // Where a way joins an earlier one it ends on that one's carriageway's edge, and over its last metres, where its
  // ribbon and verge lie on the other's, it takes that one's bed, so the two meet at one height
  const meet = (line, ys, end) => {
    if (end.path === undefined) return [line, ys];
    const q = paths[end.path], half = ACCESS.width[q.kind] / 2;
    const nearest = (x, z) => {
      let best = { d: Infinity, y: 0 };
      for (let k = 0; k + 1 < q.x.length; k++) {
        const s = { x0: q.x[k], z0: q.z[k], x1: q.x[k + 1], z1: q.z[k + 1] };
        const { t, d } = project(s, x, z);
        if (d < best.d) best = { d, y: q.y[k] + (q.y[k + 1] - q.y[k]) * t };
      }
      return best;
    };
    const k = line.findIndex(([x, z]) => nearest(x, z).d <= half);
    let out = k > 0 ? line.slice(0, k + 1) : line, y = k > 0 ? ys.slice(0, k + 1) : ys.slice();
    if (out.length < 2) { out = line.slice(0, 2); y = ys.slice(0, 2); }
    const reach = half + ACCESS.joinVergeM + ACCESS.width.drive / 2;
    for (let m = out.length - 1; m > 0; m--) {
      const n = nearest(out[m][0], out[m][1]);
      if (n.d > reach) break;
      y[m] = n.y;
    }
    return [out, y];
  };

  const addPath = (kind, rawLine, rawYs, from, end) => {
    const [line, ys] = meet(rawLine, rawYs, end);
    // (and no step over the kind's grade anywhere: held back from its end, where it meets the road or the way it joins)
    const cap = ACCESS.grade[kind];
    for (let k = line.length - 2; k >= 0; k--) {
      const run = Math.hypot(line[k + 1][0] - line[k][0], line[k + 1][1] - line[k][1]);
      ys[k] = Math.min(ys[k + 1] + cap * run, Math.max(ys[k + 1] - cap * run, ys[k]));
    }
    const id = paths.length;
    const length = line.reduce((s, p, k) => (k ? s + Math.hypot(p[0] - line[k - 1][0], p[1] - line[k - 1][1]) : 0), 0);
    paths.push({ id, kind, x: line.map(p => p[0]), z: line.map(p => p[1]), y: ys, from, to: end.road ? { edge: end.road.edge } : end.paved ? { paved: true } : { path: end.path }, lengthM: length });
    // (its cells take later paths: a neighbour's way joins it)
    const half = ACCESS.width[kind] / 2;
    for (const [k, [x, z]] of line.entries()) {
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        const ci = Math.round(x / g) + di, cj = Math.round(z / g) + dj;
        if (Math.hypot(ci * g - x, cj * g - z) > half + g * 0.75) continue;
        const key = cellKey(ci, cj), had = field.pathCells.get(key);
        if (!had || had.rank < RANK[kind]) field.pathCells.set(key, { id, rank: RANK[kind], y: ys[k] });
      }
    }
    return id;
  };

  const make = (starts, kinds, centre, reach, own) => {
    for (const kind of kinds) {
      const found = search(field, starts, kind, reach, centre, own);
      if (found) return { found, kind };
    }
    return null;
  };

  for (const { index } of order) {
    const b = world.buildings[index];
    const place = at(b.x, b.z);
    const land = landUnder(world.tiles, b);
    const rec = { b: index, kind: b.kind, stage: place.stage, s: Math.round(place.s), reach: 'none', why: null, door: null, garage: null };
    records.push(rec);
    if (!Number.isFinite(land.high)) { rec.why = 'off the land'; continue; }
    // (the game's own rules: Scenery.buildTileSteps, footing. A drive to a house it leaves out ends in bare grass)
    if (landZone(world.tiles, b.x, b.z) !== ZONE.terrain) { rec.why = 'not drawn: its middle stands on a road\'s own ground'; continue; }
    if (riseUnder(world.tiles, b) > ACCESS.footingMaxM) { rec.why = 'not drawn: its land rises more than the footing takes'; continue; }
    if (bare.has(index)) { rec.why = 'a way there would take the ground it stands on'; continue; }
    const sides = sidesOf(b);
    // (the front door only on a side the model can face: doorSides)
    const turnable = doorSides(b), fronts = sides.filter(s => turnable[s.side]);
    // A side's door points: its middle, and on a long enough side a third of the way either side of it (a terrace's
    // neighbour can stand at the middle of a side)
    // (out from the wall by the yard the town lays round it, or the house's own ring where it lays none)
    const out = Math.max(ACCESS.doorOutM, town && !TownGround.yardHolds(fallAt(b.x, b.z)) ? 0 : Math.min(townYardM(levelAt(b.x, b.z)), ACCESS.yardMaxM));
    const door = (s, u = 0) => ({ x: s.x + s.nx * out + s.tx * u, z: s.z + s.nz * out + s.tz * u, u });
    const doors = s => (s.length >= 5 ? [0, -0.3 * s.length, 0.3 * s.length] : [0]).map(u => door(s, u));
    const plinth = s => Math.max(0, land.floor - land.sides[s.side]);
    // A road band within reach of a door point (or the paved core) reaches the building already
    const reached = fronts.flatMap(s => doors(s).map(p => {
      const near = field.roads.near(p.x, p.z);
      const ok = near && near.gap <= ACCESS.reachedM && near.open && Math.abs(near.y - land.sides[s.side]) <= ACCESS.reachedRiseM;
      const core = paved && paved(p.x, p.z);
      return ok || core ? { s, p, near, core, plinth: plinth(s) } : null;
    })).filter(Boolean).sort((p, q) => (p.s.long ? 0 : 1) - (q.s.long ? 0 : 1) || p.plinth - q.plinth || p.s.side - q.s.side || Math.abs(p.p.u) - Math.abs(q.p.u) || p.p.u - q.p.u);
    const doorRec = (s, p, y, pathId) => ({ side: s.side, facing: round2(s.facing), x: round2(p.x), z: round2(p.z), y: round2(y), plinthM: round2(plinth(s)), path: pathId });
    if (reached.length) {
      const r = reached[0];
      rec.reach = r.core ? 'paved' : 'road';
      rec.door = doorRec(r.s, r.p, r.core ? land.sides[r.s.side] : r.near.y, null);
    } else {
      const starts = list => list.flatMap(s => doors(s).map(p => ({ ...p, y: landHeight(world.tiles, p.x, p.z), side: s, bias: (s.long ? 0 : ACCESS.shortSideCost) + ACCESS.plinthCost * plinth(s) + Math.abs(p.u) * ACCESS.offMiddleCost })));
      const kinds = b.kind === KIND.chapel || narrow.has(index) ? ['foot'] : ['drive', 'foot'];
      // (from every side where none the model can face finds a way: a way to the house beats none, as before doorSides)
      const made = make(starts(fronts), kinds, b, ACCESS.reachM, index) || (fronts.length < sides.length ? make(starts(sides), kinds, b, ACCESS.reachM, index) : null);
      if (!made) { rec.why = 'no way within reach at a footway\'s grade clear of walls, water and buildings'; }
      else {
        const s = made.found.start.side, at = made.found.start;
        const line = lineOf(field, made.found, at, index);
        const endY = heightsEnd(field, made.found, paths);
        const startY = landHeight(world.tiles, line[0][0], line[0][1]);
        const length = line.reduce((q, p, k) => (k ? q + Math.hypot(p[0] - line[k - 1][0], p[1] - line[k - 1][1]) : 0), 0);
        let kind = made.kind;
        // (a drive that ends on a track is the track's branch)
        const ontoTrack = made.found.end.path !== undefined && paths[made.found.end.path] && paths[made.found.end.path].kind === 'track';
        if (kind === 'drive' && (b.kind === KIND.shed || ontoTrack || length > ACCESS.driveMaxM || (lone(b) && length > ACCESS.loneTrackM))) kind = 'track';
        const ys = heightsOf(field, line, kind, endY, startY);
        const id = addPath(kind, line, ys, { b: index, door: 'front' }, made.found.end);
        rec.reach = 'path';
        rec.door = doorRec(s, at, paths[id].y[0], id);
      }
    }
    // A garage in a tall plinth on the downhill side: a drive of its own to its sill
    if (b.kind === KIND.house && rec.door) {
      const low = sides.filter(s => s.side !== rec.door.side && s.length >= 3.5 && plinth(s) >= ACCESS.garageMinM).sort((p, q) => plinth(q) - plinth(p) || p.side - q.side)[0];
      if (low) {
        const p = door(low);
        const sill = landHeight(world.tiles, p.x, p.z);
        const near = field.roads.near(p.x, p.z);
        let pathId = null, reachedBy = null;
        if (near && near.open && near.gap <= ACCESS.reachedM && Math.abs(near.y - sill) <= ACCESS.reachedRiseM) reachedBy = 'road';
        else if (!narrow.has(index)) {
          const found = search(field, [{ ...p, y: sill, side: low, bias: 0 }], 'drive', ACCESS.garageReachM, b, index);
          if (found) {
            const line = lineOf(field, found, p, index);
            const endY = heightsEnd(field, found, paths);
            pathId = addPath('drive', line, heightsOf(field, line, 'drive', endY, sill), { b: index, door: 'garage' }, found.end);
            reachedBy = 'path';
          }
        }
        rec.garage = { side: low.side, facing: round2(low.facing), x: round2(p.x), z: round2(p.z), y: round2(pathId !== null ? paths[pathId].y[0] : sill), plinthM: round2(plinth(low)), reach: reachedBy, path: pathId };
      }
    }
  }
  // A building built on to one that is reached (a terrace's house, an annex: its boxes within ACCESS.attachedM) is
  // reached through it, at the door of the one it is built on to
  const byIndex = new Map(records.map(r => [r.b, r]));
  for (let changed = true; changed;) {
    changed = false;
    for (const r of records) {
      if (r.reach !== 'none' || NOT_DRAWN.test(r.why ?? '')) continue;
      const b = world.buildings[r.b];
      const edge = sidesOf(b).flatMap(sd => [-0.5, 0, 0.5].map(f => [sd.x + sd.tx * f * sd.length, sd.z + sd.tz * f * sd.length]));
      const host = [...new Set(edge.flatMap(([x, z]) => field.boxes.near(x, z, ACCESS.attachedM).map(([i]) => i)))].filter(i => i !== r.b && byIndex.get(i) && ['road', 'path', 'paved', 'attached'].includes(byIndex.get(i).reach)).sort((p, q) => p - q)[0];
      if (host === undefined) continue;
      r.reach = 'attached';
      r.why = null;
      r.via = host;
      changed = true;
    }
  }
  records.sort((p, q) => p.b - q.b);
  const report = reportOf(records, paths, world, field, ways);
  const access = {
    version: 1,
    kinds: Object.fromEntries(Object.keys(RANK).map(k => [k, { width: ACCESS.width[k], surface: ACCESS.surface[k], grade: ACCESS.grade[k] }])),
    paths: paths.map(p => { const k = thin(p); return { id: p.id, kind: p.kind, from: p.from, to: p.to, x: deltas(k.map(i => p.x[i])), z: deltas(k.map(i => p.z[i])), y: deltas(k.map(i => p.y[i])) }; }),
    buildings: records.map(r => ({ b: r.b, reach: r.reach, ...(r.why ? { why: r.why } : {}), ...(r.via !== undefined ? { via: r.via } : {}), door: r.door, garage: r.garage }))
  };
  // (from the ways as the file keeps them, the ones the game lays)
  const garages = records.filter(r => r.garage && r.garage.reach === 'path').map(r => ({ ...r.garage, box: world.buildings[r.b] }));
  const laid = landMoves(world, decodeAccess(access).paths, { garages, sweeps });
  access.land = laid.land;
  report.land = { moved: laid.moved, deepestM: round2(laid.deepest), overM: round2(laid.worst), sweeps: laid.sweeps };
  // The houses the moved land no longer holds
  const shaped = new Map([...world.tiles].map(([key, t]) => {
    const heights = Float64Array.from(t.heights), m = laid.land[key];
    if (m) { let k = 0; m.k.forEach((d, i) => { heights[k += d] = m.h[i] / 100; }); }
    return [key, { ...t, heights }];
  }));
  // (as the game reads the ground there: a way's bed on its bank, where its verge cuts a house's corner, stands over the
  // land and counts in the rise under the walls)
  const laidWays = new WorldAccess(decodeAccess(access)), bed = (x, z) => laidWays.bedAt(x, z);
  report.undercut = undercuts(world, shaped, bed);
  report.stuck = laid.stuck;
  report.unseated = records.filter(r => {
    if (NOT_DRAWN.test(r.why || '')) return false;
    // (a house whose own land rises more already is the game's to leave out, or to draw smaller than its box)
    const b = world.buildings[r.b], rise = riseUnder(shaped, b, bed);
    if (rise > ACCESS.footingMaxM && rise > riseUnder(world.tiles, b) + 0.05) return true;
    // (nor one whose floor the land beside its walls now stands over between the metres the game reads it at)
    const over = ridgeRound(shaped, b);
    return over > ACCESS.ridgeM && over > ridgeRound(world.tiles, b) + 0.02;
  }).map(r => r.b);
  return { access, report };
}

// The points of a way the file keeps: those a straight line between the kept ones misses by more than
// ACCESS.thinM across or ACCESS.thinY in height (the runtime reads straight lines between them), at most thinRunM apart
function thin(p) {
  const keep = new Uint8Array(p.x.length);
  keep[0] = keep[p.x.length - 1] = 1;
  const stack = [[0, p.x.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    if (b - a < 2) continue;
    let worst = 0, at = -1;
    const run = Math.hypot(p.x[b] - p.x[a], p.z[b] - p.z[a]);
    for (let k = a + 1; k < b; k++) {
      const { t, d } = project({ x0: p.x[a], z0: p.z[a], x1: p.x[b], z1: p.z[b] }, p.x[k], p.z[k]);
      const dy = Math.abs(p.y[a] + (p.y[b] - p.y[a]) * t - p.y[k]);
      const miss = Math.max(d / ACCESS.thinM, dy / ACCESS.thinY, run > ACCESS.thinRunM ? 2 : 0);
      if (miss > worst) { worst = miss; at = k; }
    }
    if (worst > 1) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return [...keep.keys()].filter(k => keep[k]);
}

// The height where a found way ends: the road's surface, or the joined path's bed at its point nearest the way's end
function heightsEnd(field, found, paths) {
  const last = found.cells[found.cells.length - 1];
  if (found.end.road) return found.end.road.y;
  if (found.end.path === undefined) return last.y;
  const p = paths[found.end.path];
  let best = 0, d = Infinity;
  for (let k = 0; k < p.x.length; k++) { const q = Math.hypot(p.x[k] - last.x, p.z[k] - last.z); if (q < d) { d = q; best = k; } }
  return p.y[best];
}

function reportOf(records, paths, world, field, ways) {
  const byStage = {};
  const ways1 = wayCells(ways);
  for (const r of records) {
    const st = byStage[r.stage] || (byStage[r.stage] = { buildings: 0, road: 0, paved: 0, path: 0, attached: 0, none: 0, notDrawn: 0, mappedWayAtDoor: 0, garages: 0, garagesReached: 0, left: [] });
    st.buildings++;
    if (r.reach === 'none' && /^not drawn/.test(r.why)) st.notDrawn++;
    else st[r.reach]++;
    if (r.door && r.reach === 'path') {
      // (the door's own mapped way: a way of the map within reach of the door point, not drawn by the graph)
      const g = ACCESS.gridM;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) if (ways1.has(cellKey(Math.round(r.door.x / g) + di, Math.round(r.door.z / g) + dj))) { st.mappedWayAtDoor++; di = dj = 2; }
    }
    if (r.garage) { st.garages++; if (r.garage.reach) st.garagesReached++; }
    if (r.reach === 'none' && !/^not drawn/.test(r.why)) st.left.push({ b: r.b, s: r.s, why: r.why });
  }
  const kinds = {};
  for (const p of paths) { const k = kinds[p.kind] || (kinds[p.kind] = { paths: 0, m: 0 }); k.paths++; k.m += p.lengthM; }
  for (const k of Object.values(kinds)) k.m = Math.round(k.m);
  let steepest = 0;
  for (const p of paths) for (let k = 1; k < p.x.length; k++) steepest = Math.max(steepest, Math.abs(p.y[k] - p.y[k - 1]) / Math.max(1e-6, Math.hypot(p.x[k] - p.x[k - 1], p.z[k] - p.z[k - 1])) - ACCESS.grade[p.kind]);
  return { byStage, kinds, overGradeM: round2(Math.max(0, steepest)) };
}

// The world with its land laid to its railway's beds, as the game lays it before the ways (WorldEnvironment: RailWorld's
// shaper runs first). Read without it, a bed's batter stood over ways beside the line
const WorldAccess = new Function(`${fs.readFileSync(path.join(ROOT, 'js', 'world', 'access.js'), 'utf8')}\nreturn WorldAccess;`)();
const WorldRail = new Function(`${fs.readFileSync(path.join(ROOT, 'js', 'world', 'rail.js'), 'utf8')}\nreturn WorldRail;`)();
function railed(world, rail) {
  if (!rail) return world;
  // (the importer's pieces are lists of samples, the game's a column each: rail.mjs decodeRail, WorldRail.decode)
  const column = (pc, k) => Float64Array.from(pc.samples, q => q[k]);
  const line = new WorldRail({ ...rail, pieces: rail.pieces.map(pc => pc.samples ? { ...pc, x: column(pc, 'x'), z: column(pc, 'z'), y: column(pc, 'y'), f: Int32Array.from(pc.samples, q => q.f) } : pc) });
  line.hubs = world.nodes.filter(n => n.degree >= 3).map(n => ({ x: n.x, z: n.z }));
  const tiles = new Map([...world.tiles].map(([key, t]) => {
    const [tx, tz] = key.split(',').map(Number), tile = { key, tx, tz, heights: Float32Array.from(t.heights), zones: t.zones };
    line.shapeTile(tile);
    return [key, { ...t, heights: tile.heights }];
  }));
  return { ...world, tiles };
}

// ---- the land laid to the ways ----

// The land's nodes moved so that no land stands over a way: {"tx,tz": {k: [node indices, each from the one before], h:
// [heights in cm]}}. Every half metre along a way, across its carriageway and WorldAccess.CUT_PAST_M past it, the land's
// triangle there may stand no higher than LAND.underM under the bed. Where it does, its three nodes go down by the least
// that brings it there, each by its share, over and over until all hold: on a slope that is about the fall across the
// way, where a cut of whole triangles to the bed dug up to 10 m. No node goes under the lowest
// bed over its triangles. The nodes that hold a house or a road's edge give way
// LAND.stiff as easily, so a house keeps its footing and a road its shoulder; those the importer gave a road, a wall, a
// drop or water never move. Worked over the whole folder at once, so tiles that share a node agree on it
export const LAND = Object.freeze({ underM: 0.12, pastM: 0.3, stepM: 0.5, stiff: 0.08, roadEdgeM: 9, garageM: 4, sweeps: 1500, roundSweeps: 150, lastSweeps: 60, tilesAFile: 40, holdsM: 0.01, rideDipM: 0.1, overM: 0.5, edgeM: 3, rideM: 32, steep: 1.5 });

export function landMoves(world, paths, { garages = [], sweeps = LAND.sweeps } = {}) {
  const S = TILE_N - 1, tiles = new Map();
  for (const [key, t] of world.tiles) tiles.set(key, t);
  // A node's copies: on its own tile and on those that share its edge
  const copies = (gi, gj) => {
    const out = [];
    for (const tx of gi % S === 0 ? [gi / S - 1, gi / S] : [Math.floor(gi / S)]) {
      for (const tz of gj % S === 0 ? [gj / S - 1, gj / S] : [Math.floor(gj / S)]) {
        const t = tiles.get(`${tx},${tz}`);
        if (t) out.push({ key: `${tx},${tz}`, t, k: (gj - tz * S) * TILE_N + gi - tx * S });
      }
    }
    return out;
  };
  const nodes = new Map();
  const node = (gi, gj) => {
    const id = `${gi},${gj}`;
    let n = nodes.get(id);
    if (n) return n;
    const at = copies(gi, gj);
    if (!at.length) { nodes.set(id, null); return null; }
    const fixed = at.some(c => c.t.zones && [ZONE.road, ZONE.wall, ZONE.drop, ZONE.water].includes(c.t.zones[c.k]));
    const y = at[0].t.heights[at[0].k];
    n = { at, was: y, y, floor: y, give: fixed ? 0 : 1 };
    nodes.set(id, n);
    return n;
  };
  const cornersOf = (x, z) => {
    const u = x / CELL_M, v = z / CELL_M, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    return a + b <= 1 ? [[i, j, 1 - a - b], [i + 1, j, a], [i, j + 1, b]] : [[i + 1, j + 1, a + b - 1], [i, j + 1, 1 - a], [i + 1, j, 1 - b]];
  };
  const holds = [];
  const hold = (x, z, top, b = null) => {
    const c = cornersOf(x, z).map(([i, j, w]) => ({ n: node(i, j), w }));
    if (!c.every(e => e.n)) return;
    holds.push({ c, top, x, z, b, bed: top + LAND.underM });
    // (a triangle with every node at the bed clears it: none need ever go lower than its lowest hold)
    for (const { n } of c) n.floor = Math.min(n.floor, top);
  };
  // The land before a garage's door, from the house's wall to where its drive starts, at the door's sill
  for (const g of garages) {
    const nx = Math.sin(g.facing), nz = Math.cos(g.facing), b = g.box, fs_ = Math.sin(b.heading), fc = Math.cos(b.heading);
    for (let d = -LAND.garageM; d <= 0.5; d += LAND.stepM) for (let u = -1.6; u <= 1.6 + 1e-6; u += 0.8) {
      const x = g.x + nx * d + nz * u, z = g.z + nz * d - nx * u, dx = x - b.x, dz = z - b.z;
      if (Math.abs(dx * fs_ + dz * fc) < b.d / 2 && Math.abs(dx * fc - dz * fs_) < b.w / 2) continue;
      hold(x, z, g.y);
    }
  }
  const stiffen = (x, z) => { for (const [i, j] of cornersOf(x, z)) { const n = node(i, j); if (n && n.give) n.give = LAND.stiff; } };
  for (const p of paths) {
    const half = ACCESS.width[p.kind] / 2 + LAND.pastM;
    for (let k = 0; k + 1 < p.x.length; k++) {
      const dx = p.x[k + 1] - p.x[k], dz = p.z[k + 1] - p.z[k], len = Math.hypot(dx, dz);
      if (!len) continue;
      for (let q = 0, n = Math.ceil(len / LAND.stepM); q <= n; q++) {
        const x = p.x[k] + (dx * q) / n, z = p.z[k] + (dz * q) / n, top = p.y[k] + ((p.y[k + 1] - p.y[k]) * q) / n - LAND.underM;
        for (let u = -half; u <= half + 1e-6; u += half / 4) {
          hold(x + (dz / len) * u, z - (dx / len) * u, top, p.from.b);
        }
      }
    }
  }
  // (only what a way can move: the rest of the land is left alone)
  for (const b of world.buildings) {
    if (b.kind === KIND.wall) continue;
    const fs_ = Math.sin(b.heading), fc = Math.cos(b.heading);
    for (let p = -b.d / 2; p <= b.d / 2 + 1e-6; p += Math.min(2, b.d / 2)) for (let q = -b.w / 2; q <= b.w / 2 + 1e-6; q += Math.min(2, b.w / 2)) stiffen(b.x + p * fs_ + q * fc, b.z + p * fc - q * fs_);
  }
  const roads = roadIndex(world.edges), ride = roadIndex(world.edges.filter(e => e.onRide), LAND.rideM);
  for (const [id, n] of nodes) {
    // (a node a house already holds too: skipped, it was cut from under the road beside the house)
    if (!n || !n.give) continue;
    const [i, j] = id.split(',').map(Number), near = roads.near(i * CELL_M, j * CELL_M);
    if (!near || near.gap >= LAND.roadEdgeM) continue;
    const housed = n.give !== 1;
    n.give = LAND.stiff;
    // (a side road's edge in sight of the ride: its wall ends where the land met it, and a dip there left the end open)
    if (!housed && ride.near(i * CELL_M, j * CELL_M)) n.floor = Math.max(n.floor, n.was - LAND.rideDipM);
    // (and none beside a road goes further under it than a verge's slope closes)
    else if (near.gap < LAND.edgeM) n.floor = Math.max(n.floor, Math.min(n.was, near.y - LAND.overM));
  }
  // (the land the ride's edge falls to stays, but for a dip no wall comes of: pulled down, the game holds the road there on a wall)
  for (const { x, z, y, was } of rideside(world)) {
    if (was > y + ACCESS.undercutM) continue;
    for (const [i, j] of cornersOf(x, z)) { const n = nodes.get(`${i},${j}`); if (n && n.give) { n.give = LAND.stiff; n.floor = Math.max(n.floor, n.was - LAND.rideDipM); } }
  }
  // (Hildreth's method: each hold keeps what it has pushed and gives it back where a later one makes it needless, so the
  // end is the least move that keeps them all, whatever their order. A hold that nodes which may not move stand in the way
  // of is held as far as the rest can go)
  const fixedFloor = n => (n.give ? n.floor : n.y);
  for (const h of holds) {
    h.den = h.c.reduce((sum, { n, w }) => sum + w * w * n.give, 0);
    h.top = Math.max(h.top, h.c.reduce((sum, { n, w }) => sum + fixedFloor(n) * w, 0));
    h.push = 0;
  }
  const live = holds.filter(h => h.den > 1e-9), free = [...nodes.values()].filter(n => n && n.give && n.floor < n.was);
  for (const n of free) n.push = 0;
  let worst = 0, sweep = 0;
  for (; sweep < sweeps; sweep++) {
    worst = 0;
    for (const h of live) {
      const [a, b, c] = h.c, over = a.n.y * a.w + b.n.y * b.w + c.n.y * c.w - h.top;
      const push = Math.max(0, h.push + over / h.den), d = push - h.push;
      worst = Math.max(worst, over);
      if (d === 0) continue;
      h.push = push;
      for (const { n, w } of h.c) n.y -= d * w * n.give;
    }
    for (const n of free) {
      const push = Math.max(0, n.push + n.floor - n.y), d = push - n.push;
      n.push = push;
      n.y += d;
    }
    if (worst < LAND.holdsM) break;
  }
  // (what the sweeps left standing over a way is taken down hold by hold: never back up, so it ends)
  for (let k = 0; k < LAND.lastSweeps; k++) {
    worst = 0;
    for (const { c, top } of live) {
      let y = 0, den = 0;
      for (const { n, w } of c) { y += n.y * w; if (n.y > fixedFloor(n)) den += w * w * n.give; }
      if (y - top <= LAND.holdsM || den < 1e-9) continue;
      worst = Math.max(worst, y - top);
      for (const { n, w } of c) if (n.y > fixedFloor(n)) n.y = Math.max(n.floor, n.y - ((y - top) * w * n.give) / den);
    }
    if (worst === 0) break;
  }
  // Where land that may not move still stands over a way's bed: [{x, z, b (the way's house)}]
  const stuck = holds.filter(h => h.b !== null && h.c.reduce((sum, { n, w }) => sum + n.y * w, 0) > h.bed + LAND.holdsM).map(h => ({ x: h.x, z: h.z, b: h.b, over: h.c.reduce((sum, { n, w }) => sum + n.y * w, 0) - h.bed }));
  // (and where a cut leaves a face of land beside the ride too steep to draw but as a stretched one: the test's own rule)
  const pulled = new Map();
  for (const h of holds) if (h.b !== null) for (const { n } of h.c) if (n.was - n.y >= 0.005 && !pulled.has(n)) pulled.set(n, h);
  const slopeOf = (o, p, q, of) => Math.hypot(of(p) - of(o), of(q) - of(o)) / CELL_M;
  const seen = new Set();
  for (const [id, n] of nodes) {
    if (!n || !pulled.has(n)) continue;
    const [i, j] = id.split(',').map(Number);
    if (!ride.near(i * CELL_M, j * CELL_M)) continue;
    for (const [oi, oj, d] of [[i, j, 1], [i - 1, j, 1], [i, j - 1, 1], [i, j, -1], [i + 1, j, -1], [i, j + 1, -1]]) {
      const key = `${oi},${oj},${d}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const [o, p, q] = [node(oi, oj), node(oi + d, oj), node(oi, oj + d)];
      if (!o || !p || !q || slopeOf(o, p, q, m => m.was) > LAND.steep || slopeOf(o, p, q, m => m.y) <= LAND.steep) continue;
      const h = pulled.get(n);
      stuck.push({ x: h.x, z: h.z, b: h.b, over: 0, steep: true });
    }
  }
  const land = {};
  let moved = 0, deepest = 0;
  for (const n of nodes.values()) {
    if (!n || n.was - n.y < 0.005) continue;
    moved++;
    deepest = Math.max(deepest, n.was - n.y);
    for (const { key, k } of n.at) (land[key] || (land[key] = [])).push([k, Math.floor(n.y * 100)]);
  }
  const out = {};
  for (const key of Object.keys(land).sort()) {
    const list = land[key].sort((a, b) => a[0] - b[0]);
    out[key] = { k: list.map((e, i) => (i ? e[0] - list[i - 1][0] : e[0])), h: list.map(e => e[1]) };
  }
  return { land: out, stuck, moved, deepest, worst, sweeps: sweep };
}

// The file read back in metres (js/world/access.js reads the same form)
export function decodeAccess(access) {
  const undelta = vs => { let v = 0; return vs.map(d => (v += d) / 100); };
  return { ...access, paths: access.paths.map(p => ({ ...p, x: undelta(p.x), z: undelta(p.z), y: undelta(p.y) })) };
}

export const accessBytes = access => Buffer.from(`${JSON.stringify(access)}\n`);

// The mapped ways of a folder's land that the graph leaves out: footpaths and cart tracks (no stair), in local metres
export async function wayRows(gpkgFile, manifest) {
  const { GeoPackage } = await import('./gpkg.mjs');
  const xs = manifest.tiles.height.map(t => t[0]), zs = manifest.tiles.height.map(t => t[1]);
  const x0 = Math.min(...xs) * TILE_M, x1 = (Math.max(...xs) + 1) * TILE_M, z0 = Math.min(...zs) * TILE_M, z1 = (Math.max(...zs) + 1) * TILE_M;
  const { e0, n0 } = manifest.origin;
  const gp = new GeoPackage(gpkgFile);
  try {
    const rows = gp.query('tlm_strassen_strasse', [e0 + x0, n0 - z1, e0 + x1, n0 - z0]).filter(r => /\bweg|wegfragment/i.test(String(r.objektart)) && !/treppe/i.test(String(r.kunstbaute ?? ''))).sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
    const lines = [];
    for (const r of rows) {
      const parts = r.geom.type === 'LineString' ? [r.geom.coordinates] : r.geom.type === 'MultiLineString' ? r.geom.coordinates : [];
      for (const pts of parts) lines.push(pts.map(p => [p[0] - e0, -(p[1] - n0)]));
    }
    return lines;
  } finally {
    gp.close();
  }
}

// The files of a folder's access: `access/doors.json` (the kinds and the buildings' records) and the paths in files of
// ACCESS.chunkM squares by their first point (`access/p-<cx>_<cz>.json`), so no file passes the folder's 256 KB a file
export function accessFiles(access) {
  const files = new Map();
  files.set('access/doors.json', { version: access.version, kinds: access.kinds, buildings: access.buildings });
  // (the land's moved nodes, tile by tile in files of LAND.tilesAFile, for the same limit)
  const keys = Object.keys(access.land || {});
  for (let i = 0; i < keys.length; i += LAND.tilesAFile) files.set(`access/land-${i / LAND.tilesAFile}.json`, { land: Object.fromEntries(keys.slice(i, i + LAND.tilesAFile).map(k => [k, access.land[k]])) });
  const chunks = new Map();
  for (const p of access.paths) {
    const key = `${Math.floor(p.x[0] / 100 / ACCESS.chunkM)}_${Math.floor(p.z[0] / 100 / ACCESS.chunkM)}`.replace(/-/g, 'm');
    (chunks.get(key) ?? chunks.set(key, []).get(key)).push(p);
  }
  for (const key of [...chunks.keys()].sort()) files.set(`access/p-${key}.json`, { paths: chunks.get(key) });
  return files;
}

// Writes one folder's access files (into `out`, else the folder itself) and points its manifest at them, then seals it
export function writeAccess(dir, access, { out = dir } = {}) {
  if (out !== dir) {
    fs.mkdirSync(out, { recursive: true });
    fs.cpSync(dir, out, { recursive: true });
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8'));
  fs.rmSync(path.join(out, 'access'), { recursive: true, force: true });
  fs.mkdirSync(path.join(out, 'access'), { recursive: true });
  const files = accessFiles(access);
  for (const [name, value] of files) fs.writeFileSync(path.join(out, name), accessBytes(value));
  manifest.access = { files: [...files.keys()], paths: access.paths.length, buildings: access.buildings.length };
  seal(out, manifest, v => Buffer.from(`${JSON.stringify(v)}\n`));
  return manifest.access;
}

// A folder's access read back from its files (the form buildAccess returns), or null where it has none
export function readAccess(dir) {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  if (!manifest.access) return null;
  const parts = manifest.access.files.map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  const doors = parts.find(p => p.buildings);
  return { ...doors, paths: parts.flatMap(p => p.paths || []).sort((a, b) => a.id - b.id), land: Object.assign({}, ...parts.map(p => p.land || {})) };
}

// The access of the folder at `dir`, its ways read from `gpkg` (or none)
export async function accessOf(dir, { gpkg = null, paved = undefined } = {}) {
  const world = decodeWorld(dir);
  const ways = gpkg ? await wayRows(gpkg, world.manifest) : [];
  const railFile = path.join(dir, RAIL_FILE);
  const rail = world.manifest.rail && fs.existsSync(railFile) ? decodeRail(JSON.parse(fs.readFileSync(railFile, 'utf8'))) : null;
  return buildAccess({ world, ways, rail, paved });
}

async function main(argv) {
  const opt = name => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : null; };
  const folders = (opt('folders') || 'world/,worlds/airolo/,worlds/gotthard/,worlds/susten/,worlds/haslital/').split(',').filter(Boolean);
  let gpkg = null;
  if (!argv.includes('--no-ways')) {
    const cache = opt('cache') ? path.resolve(opt('cache')) : resolveCacheDir();
    if (path.resolve(cache).startsWith(ROOT + path.sep)) throw new Error(`the cache may not be inside the repo: ${cache}`);
    gpkg = findGpkg(path.join(cache, 'tlm'));
    if (!gpkg) throw new Error(`no swissTLM3D GeoPackage under ${path.join(cache, 'tlm')} (node tools/world/cache.mjs tlm), or pass --no-ways`);
  }
  const outRoot = opt('out');
  for (const folder of folders) {
    const dir = path.resolve(ROOT, folder);
    const { access, report } = await accessOf(dir, { gpkg });
    const out = outRoot ? path.resolve(outRoot, folder) : dir;
    if (!argv.includes('--dry')) writeAccess(dir, access, { out });
    const most = Math.max(...[...accessFiles(access).values()].map(v => accessBytes(v).length));
    const kinds = Object.entries(report.kinds).map(([k, v]) => `${v.paths} ${k} (${v.m} m)`).join(', ');
    console.log(`${folder}: ${access.buildings.length} buildings, ${access.paths.length} paths: ${kinds || 'none'}; steepest over its grade by ${report.overGradeM}; largest file ${most} B; land: ${JSON.stringify(report.land)}; houses it no longer holds: ${report.unseated.length} (${report.unseated.slice(0, 20).join(' ')})`);
    for (const [stage, st] of Object.entries(report.byStage)) console.log(`  ${stage}: ${st.buildings} buildings: ${st.road} reached by a road, ${st.paved} in a paved core, ${st.path} by a path made (${st.mappedWayAtDoor} with a mapped way at the door), ${st.attached} built on to one reached, ${st.none} drawn and left (${[...new Set(st.left.map(l => l.why))].join('; ') || 'none'}), ${st.notDrawn} not drawn; ${st.garages} garages, ${st.garagesReached} with a drive`);
    if (argv.includes('--report')) console.log(JSON.stringify(report));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => { console.error(error.stack || error.message); process.exit(1); });
}
