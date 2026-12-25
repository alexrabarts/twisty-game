// The railways of a world folder: the tracks of swissTLM3D near the folder's land, its railway stations and the train
// services the game runs on them, written into one file beside the folder's data (rail.json).
//   node tools/world/rail.mjs [--folders world/,worlds/susten/,...] [--out <dir>] [--cache <dir>] [--report]
//
// The source is swissTLM3D's public transport layer, the data the game is built from: `tlm_oev_eisenbahn` (the
// centre line of each track: standard or narrow gauge, the rack flag, the structure, the track count) and
// `tlm_oev_haltestelle` ('Haltestelle Bahn', a railway station with its public name). Cable cars ('Uebrige Bahnen'),
// buses, tracks out of service and museum lines are not read. A funicular (`standseilbahn`) is a track of its own
// with a car that runs up and down it.
//
// What it does, in order (rules: .agent/system/world-data.md, "The railways"):
//   1. the rows in the folder's box (its land tiles), joined into pieces at their shared ends (a gauge break, a
//      junction of three tracks or more and an end make a piece's ends), each vertex keeping its row's facts
//   2. each piece resampled every RAIL.stepM metres (and at each change of structure or rack), cut to the land's tiles
//      (a run shorter than RAIL.minRunM dropped), its heights smoothed over RAIL.smoothM (a structure's ends kept)
//   3. where a track crosses a road at its height (a level crossing): the track takes the road's height across the
//      road's band and eases back to its own over RAIL.crossingEaseM
//   4. elsewhere a track is moved square off every road's band (the game's road is wider than the mapped one) by up
//      to RAIL.pushMaxM, eased along the track; what still lies in a band is reported (`blocked`), never left out
//   5. the stations: each mapped railway station snapped to the nearest track of a train service within
//      RAIL.stationSnapM, its platform along that track on the station's side
//   6. the services: the longest run of each connected network of one gauge (sidings left out), with the stations on
//      it, an interval, a top speed (lower on rack) and a dwell
//
// Deterministic: no clock, no random, rows sorted by their TLM id, sorted iteration everywhere. The same cache and the
// same folder give the same bytes. The output never names a maker or an operator.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolveCacheDir, findGpkg } from './cache.mjs';
import { decodeWorld } from './encode.mjs';
import { FLAG as ROAD_FLAG } from './profile.mjs';
import { seal } from './tour.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');

export const RAIL_FILE = 'rail.json';
export const RAIL_FORMAT = 1;
export const TILE_M = 512;

// The facts of a track sample (bits of `f`)
export const RAIL_FLAG = Object.freeze({ tunnel: 1, bridge: 2, gallery: 4, roofed: 8, rack: 16, crossing: 32, double: 64, siding: 128, shallow: 256, laid: 512 });

// The rule's numbers:
//   stepM          a track is resampled every stepM metres
//   minRunM        a run of track in the land's tiles shorter than this is dropped
//   smoothM        the heights are a moving mean over this length (a structure's first and last sample keep theirs)
//   bedHalfM       half the track bed's width by gauge (the ballast's toe), a double track adds trackGapM
//   trackGapM      the distance between the two tracks of a double track, by gauge
//   roadClearM     the bed keeps this clear of a road's band (the carriageway and its verge)
//   vergeM         a road's verge past its carriageway (bench.mjs VERGE_M); tubeWallM a road tube's wall past it
//                  (RoadMesh.TUBE_WALL_M and the wall's depth)
//   separateM      a track this far over or under a road is grade separated from it (a bridge or a tunnel);
//                  overTubeM over a road's tube, underDeckM under a road's bridge (or a track's bridge over a road)
//   laidDeckM      a track laid by a junction this far over the land stands on a deck (the lines whole)
//   sidingClearM   a siding's laid dead end keeps this far from another line's tunnel (the lines whole)
//   crossingDyM    a track that crosses a road within this of its height crosses it on a level crossing
//   crossingEaseM  past a level crossing's band the track eases back to its own height over this length
//   pushMaxM       a track moves at most this far square off a road's band
//   pushEaseM      a push is eased in and out along the track over this length
//   stationSnapM   a station lies within this of its track
//   serviceMinM    a network shorter than this runs no trains (a stub of track cut by the land's edge)
//   platformM      a platform's length by gauge (centred on the station's point along the track)
//   junctionM      a road junction's disc past the widest band that meets there (its gores' paving), which no track may
//                  cross outside a level crossing
//   roofM          a tunnel's roof over the formation by gauge; shallowM: a tunnel sample whose land lies within this of
//                  its roof is `shallow` (the game cuts the land to its box there, as near a portal)
//   pierSpanM      a bridge's piers stand about this far apart, none in a road's band (pierClearM past it)
//   platformW      a platform's width; platformMinM the shortest platform kept where a road or a house shortens it
//   building       a station's building: its size along and across the track, its gap behind the platform, its
//                  clearances from a road's band, a house and another track's bed, and the shifts along the track
//                  tried for a place
//   service        per gauge: the interval between trains each way (s), the top speed (m/s), the speed on rack (m/s),
//                  the dwell at a station (s), the cars of a train
export const RAIL = Object.freeze({
  stepM: 5, minRunM: 40, smoothM: 30,
  bedHalfM: Object.freeze({ standard: 3.0, narrow: 2.4, funicular: 1.6 }),
  trackGapM: Object.freeze({ standard: 4.5, narrow: 3.8, funicular: 3.0 }),
  laidDeckM: 5, sidingClearM: 22, roadClearM: 0.5, vergeM: 1.1, tubeWallM: 2.2, overTubeM: 4, underDeckM: 4.5, separateM: 6, crossingDyM: 2, crossingEaseM: 25,
  pushMaxM: 6, pushEaseM: 40,
  stationSnapM: 40, serviceMinM: 400,
  platformM: Object.freeze({ standard: 160, narrow: 90, funicular: 20 }),
  junctionM: 6,
  batterReachM: 18,
  roofM: Object.freeze({ standard: 7.6, narrow: 6.1, funicular: 5.2 }), shallowM: 4,
  pierSpanM: 28, pierClearM: 1.5,
  platformW: 3.5, platformMinM: 40,
  building: Object.freeze({ along: 14, across: 8.5, gapM: 2.5, roadClearM: 2, houseClearM: 1.5, trackClearM: 1, shifts: Object.freeze([0, 8, -8, 16, -16, 26, -26, 38, -38]) }),
  service: Object.freeze({
    standard: Object.freeze({ intervalS: 420, speed: 26, rackSpeed: 26, dwellS: 35, cars: 6 }),
    narrow: Object.freeze({ intervalS: 540, speed: 16, rackSpeed: 8, dwellS: 30, cars: 3 }),
    funicular: Object.freeze({ intervalS: 300, speed: 5, rackSpeed: 5, dwellS: 40, cars: 1 })
  })
});

const STRUCTURE = Object.freeze({
  Tunnel: RAIL_FLAG.tunnel, Unterfuehrung: RAIL_FLAG.tunnel, 'in Gebaeude': RAIL_FLAG.tunnel,
  Bruecke: RAIL_FLAG.bridge, 'auf Gebaeude': RAIL_FLAG.bridge,
  Galerie: RAIL_FLAG.gallery,
  'Gedeckte Bruecke': RAIL_FLAG.bridge | RAIL_FLAG.roofed
});
const STRUCTURES = RAIL_FLAG.tunnel | RAIL_FLAG.bridge | RAIL_FLAG.gallery | RAIL_FLAG.roofed;

const yes = v => v === 'Wahr' || v === true || v === 1;
const round = (v, k = 100) => Math.round(v * k) / k;

// A swissTLM3D track row as the importer reads it, or null for a row the game does not draw
export function trackOf(row) {
  if (yes(row.ausser_betrieb) || yes(row.museumsbahn)) return null;
  if (row.verkehrsmittel && row.verkehrsmittel !== 'Bahn') return null;
  if (!row.geom || !row.geom.coordinates || row.geom.coordinates.length < 2) return null;
  const funicular = yes(row.standseilbahn);
  const gauge = funicular ? 'funicular' : row.objektart === 'Normalspur' ? 'standard' : row.objektart === 'Schmalspur' ? 'narrow' : null;
  if (!gauge) return null;
  let f = STRUCTURE[row.kunstbaute] || 0;
  if (yes(row.zahnradbahn)) f |= RAIL_FLAG.rack;
  if (Number(row.anzahl_spuren) === 2) f |= RAIL_FLAG.double;
  if (yes(row.anschlussgleis) || yes(row.betriebsbahn)) f |= RAIL_FLAG.siding;
  return { id: Number(row.id), gauge, f, coords: row.geom.coordinates.map(c => [c[0], c[1], c[2] ?? 0]) };
}

// A railway station row, or null for anything else (a cable car's station, a bus stop)
export function stationOf(row) {
  if (row.objektart !== 'Haltestelle Bahn' || !row.name || !row.geom) return null;
  const c = row.geom.type === 'Point' ? row.geom.coordinates : row.geom.coordinates[0];
  return { id: Number(row.id), name: String(row.name).replace(/\s*\(Bahn\)\s*$/, ''), e: c[0], n: c[1], y: c[2] ?? 0 };
}

// The rows joined into pieces: a piece runs through every node two rows of one gauge meet at, and ends at a node of
// one row, of three or more, or where the gauge changes. Each vertex keeps the facts of the row it came from (`f` of
// the segment from it to the next vertex)
export function joinPieces(tracks) {
  const key = c => `${c[0].toFixed(2)},${c[1].toFixed(2)}`;
  const sorted = [...tracks].sort((a, b) => a.id - b.id);
  const ends = new Map();
  for (const t of sorted) for (const c of [t.coords[0], t.coords[t.coords.length - 1]]) {
    const k = key(c);
    if (!ends.has(k)) ends.set(k, []);
    ends.get(k).push(t);
  }
  const through = k => {
    const at = ends.get(k);
    return at.length === 2 && at[0] !== at[1] && at[0].gauge === at[1].gauge;
  };
  const used = new Set();
  const pieces = [];
  const walk = (start, startKey) => {
    const verts = [];
    let t = start, k = startKey;
    for (;;) {
      used.add(t);
      const forward = key(t.coords[0]) === k;
      const cs = forward ? t.coords : [...t.coords].reverse();
      for (let i = verts.length ? 1 : 0; i < cs.length; i++) verts.push({ e: cs[i][0], n: cs[i][1], y: cs[i][2], f: t.f, src: t.id });
      k = key(cs[cs.length - 1]);
      if (!through(k)) break;
      const next = ends.get(k).find(o => o !== t);
      if (used.has(next)) break;
      t = next;
    }
    // (the facts of a segment are its first vertex's: the last vertex takes the segment before it)
    for (let i = verts.length - 1; i > 0; i--) verts[i].f = i === verts.length - 1 ? verts[i - 1].f : verts[i].f;
    return verts;
  };
  for (const t of sorted) {
    if (used.has(t)) continue;
    const k0 = key(t.coords[0]), k1 = key(t.coords[t.coords.length - 1]);
    if (through(k0) && through(k1)) continue;
    pieces.push({ gauge: t.gauge, verts: walk(t, through(k0) ? k1 : k0) });
  }
  // (a closed ring: started at its lowest id)
  for (const t of sorted) if (!used.has(t)) pieces.push({ gauge: t.gauge, verts: walk(t, key(t.coords[0])) });
  return pieces;
}

// A segment's facts for each vertex: the vertex's own (they hold the segment that starts at it)
function resampleVerts(verts, stepM) {
  const d = [0];
  for (let i = 1; i < verts.length; i++) d.push(d[i - 1] + Math.hypot(verts[i].e - verts[i - 1].e, verts[i].n - verts[i - 1].n));
  const total = d[d.length - 1];
  if (!(total > 0)) return [];
  // the runs of one set of facts, along the piece
  const runs = [];
  let from = 0;
  for (let i = 1; i < verts.length; i++) {
    if (i === verts.length - 1 || verts[i].f !== verts[from].f) {
      runs.push({ a: d[from], b: d[i], f: verts[from].f });
      from = i;
    }
  }
  const at = s => {
    let i = 1;
    while (i < d.length - 1 && d[i] < s) i++;
    const t = d[i] > d[i - 1] ? (s - d[i - 1]) / (d[i] - d[i - 1]) : 0;
    const p = verts[i - 1], q = verts[i];
    return { e: p.e + (q.e - p.e) * t, n: p.n + (q.n - p.n) * t, y: p.y + (q.y - p.y) * t };
  };
  const out = [];
  for (const run of runs) {
    const n = Math.max(1, Math.ceil((run.b - run.a) / stepM - 1e-9));
    for (let k = 0; k < n; k++) out.push({ ...at(run.a + ((run.b - run.a) * k) / n), f: run.f, s: run.a + ((run.b - run.a) * k) / n });
  }
  out.push({ ...at(total), f: runs[runs.length - 1].f, s: total });
  return out;
}

// The heights as a moving mean over `windowM`, with the samples at each end of a structure held (a bridge's abutment
// and a portal stand where the data has them)
export function smoothHeights(samples, windowM) {
  const n = samples.length;
  if (n < 3) return samples;
  const held = samples.map((p, i) => i === 0 || i === n - 1 || ((p.f & STRUCTURES) !== (samples[i - 1].f & STRUCTURES)));
  const ys = samples.map(p => p.y);
  const out = samples.map((p, i) => {
    if (held[i]) return p;
    let sum = 0, w = 0;
    for (let j = i; j >= 0 && p.s - samples[j].s <= windowM / 2; j--) { sum += ys[j]; w++; }
    for (let j = i + 1; j < n && samples[j].s - p.s <= windowM / 2; j++) { sum += ys[j]; w++; }
    return { ...p, y: sum / w };
  });
  return out;
}

// The land's height at (x, z) on the folder's height tiles (bilinear), or null off them
export function landHeight(tiles, x, z) {
  const tx = Math.floor(x / TILE_M), tz = Math.floor(z / TILE_M);
  const t = tiles.get(`${tx},${tz}`);
  if (!t) return null;
  const u = (x - tx * TILE_M) / 8, v = (z - tz * TILE_M) / 8;
  const i = Math.min(63, Math.floor(u)), j = Math.min(63, Math.floor(v)), a = u - i, b = v - j;
  const H = (ii, jj) => t.heights[jj * 65 + ii];
  return H(i, j) * (1 - a) * (1 - b) + H(i + 1, j) * a * (1 - b) + H(i, j + 1) * (1 - a) * b + H(i + 1, j + 1) * a * b;
}

// The distance from (x, z) to an oriented building box ({x, z, w, d, heading}), 0 inside
export function houseGap(b, x, z) {
  const fx = Math.sin(b.heading), fz = Math.cos(b.heading);
  const dx = x - b.x, dz = z - b.z;
  const along = Math.abs(dx * fx + dz * fz) - b.d / 2, across = Math.abs(dx * fz - dz * fx) - b.w / 2;
  return Math.hypot(Math.max(0, along), Math.max(0, across));
}

// A folder's land: the set of its height tiles and its box in local metres
export function landOf(manifest) {
  const set = new Set(manifest.tiles.height.map(([tx, tz]) => `${tx},${tz}`));
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [tx, tz] of manifest.tiles.height) {
    x0 = Math.min(x0, tx * TILE_M); x1 = Math.max(x1, (tx + 1) * TILE_M);
    z0 = Math.min(z0, tz * TILE_M); z1 = Math.max(z1, (tz + 1) * TILE_M);
  }
  return { set, box: { x0, x1, z0, z1 }, has: (x, z) => set.has(`${Math.floor(x / TILE_M)},${Math.floor(z / TILE_M)}`) };
}

// The road bands of a decoded folder, for the track's clearances: every segment of every edge with its half band
// (carriageway and verge), its heights and whether it is on a structure
export function roadIndex(edges, cellM = 32) {
  const segs = [];
  const hash = new Map();
  for (const e of [...edges].sort((a, b) => a.id - b.id)) {
    let run = 0;
    for (let i = 0; i + 1 < e.x.length; i++) {
      const len = Math.hypot(e.x[i + 1] - e.x[i], e.z[i + 1] - e.z[i]);
      const ref = segs.length;
      const structure = ((e.flags[i] | e.flags[i + 1]) & (ROAD_FLAG.tunnel | ROAD_FLAG.bridge | ROAD_FLAG.gallery)) !== 0;
      // (a road's tube reaches past its verge to its walls: RoadMesh.TUBE_WALL_M, 1.6 m, and the wall's own depth)
      const tube = ((e.flags[i] | e.flags[i + 1]) & (ROAD_FLAG.tunnel | ROAD_FLAG.gallery)) !== 0;
      const past = tube ? RAIL.tubeWallM : RAIL.vergeM;
      segs.push({ x0: e.x[i], z0: e.z[i], y0: e.y[i], x1: e.x[i + 1], z1: e.z[i + 1], y1: e.y[i + 1], h0: e.width[i] / 2 + past, h1: e.width[i + 1] / 2 + past, edge: e.id, cls: e.cls, ride: !!e.onRide, structure, tube, s0: run, len });
      run += len;
      const ax = Math.floor(Math.min(e.x[i], e.x[i + 1]) / cellM), bx = Math.floor(Math.max(e.x[i], e.x[i + 1]) / cellM);
      const az = Math.floor(Math.min(e.z[i], e.z[i + 1]) / cellM), bz = Math.floor(Math.max(e.z[i], e.z[i + 1]) / cellM);
      for (let cx = ax; cx <= bx; cx++) for (let cz = az; cz <= bz; cz++) {
        const k = `${cx},${cz}`;
        if (!hash.has(k)) hash.set(k, []);
        hash.get(k).push(ref);
      }
    }
  }
  // the road segments near (x, z) with the point of each nearest it: { seg, t, d (to the centre line), y, half, nx, nz
  // (the unit normal from the road toward the point) }
  const near = (x, z, reach) => {
    const out = [];
    const seen = new Set();
    for (let cx = Math.floor((x - reach) / cellM); cx <= Math.floor((x + reach) / cellM); cx++) {
      for (let cz = Math.floor((z - reach) / cellM); cz <= Math.floor((z + reach) / cellM); cz++) {
        for (const ref of hash.get(`${cx},${cz}`) || []) {
          if (seen.has(ref)) continue;
          seen.add(ref);
          const s = segs[ref];
          const dx = s.x1 - s.x0, dz = s.z1 - s.z0, l2 = dx * dx + dz * dz;
          const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - s.x0) * dx + (z - s.z0) * dz) / l2)) : 0;
          const px = s.x0 + dx * t, pz = s.z0 + dz * t;
          const d = Math.hypot(x - px, z - pz);
          if (d > reach) continue;
          const len = Math.sqrt(l2) || 1;
          let nx = -dz / len, nz = dx / len;
          if ((x - px) * nx + (z - pz) * nz < 0) { nx = -nx; nz = -nz; }
          out.push({ seg: s, ref, t, d, y: s.y0 + (s.y1 - s.y0) * t, half: s.h0 + (s.h1 - s.h0) * t, nx, nz });
        }
      }
    }
    return out.sort((a, b) => a.d - b.d || a.ref - b.ref);
  };
  return { segs, near };
}

// The half width of a track's bed at a sample
export function bedHalf(gauge, f) {
  return RAIL.bedHalfM[gauge] + (f & RAIL_FLAG.double ? RAIL.trackGapM[gauge] / 2 : 0);
}

// Does the track segment p-q cross the road segment s in plan? The parameter along each, or null
function crossAt(p, q, s) {
  const rx = q.x - p.x, rz = q.z - p.z, sx = s.x1 - s.x0, sz = s.z1 - s.z0;
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((s.x0 - p.x) * sz - (s.z0 - p.z) * sx) / den;
  const u = ((s.x0 - p.x) * rz - (s.z0 - p.z) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u } : null;
}

// Is a track sample grade separated from a road point: the road in a tube under the track (its roof under the bed),
// the road on a bridge over it, the track on a bridge over the road, or simply far over or under it
function separated(p, road) {
  const dy = p.y - road.y;
  if (Math.abs(dy) >= RAIL.separateM) return true;
  if (road.seg.tube && dy >= RAIL.overTubeM) return true;
  if (road.seg.structure && !road.seg.tube && -dy >= RAIL.underDeckM) return true;
  if (p.f & RAIL_FLAG.bridge && dy >= RAIL.underDeckM) return true;
  return false;
}

// The level crossings of a piece: where a track segment off any structure crosses a road's centre line within
// crossingDyM of its height. The samples inside the road's band (and the bed's half past it) take the road's height,
// and the samples past it ease back over crossingEaseM. Returns the crossings
export function levelCrossings(samples, gauge, roads) {
  const found = [];
  for (let i = 0; i + 1 < samples.length; i++) {
    const p = samples[i], q = samples[i + 1];
    if ((p.f | q.f) & (RAIL_FLAG.tunnel | RAIL_FLAG.bridge | RAIL_FLAG.gallery)) continue;
    const mid = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 };
    for (const r of roads.near(mid.x, mid.z, RAIL.stepM + 2)) {
      if (r.seg.structure) continue;
      const c = crossAt(p, q, r.seg);
      if (!c) continue;
      const ry = r.seg.y0 + (r.seg.y1 - r.seg.y0) * c.u;
      const ty = p.y + (q.y - p.y) * c.t;
      if (Math.abs(ry - ty) > RAIL.crossingDyM) continue;
      const x = p.x + (q.x - p.x) * c.t, z = p.z + (q.z - p.z) * c.t;
      if (found.some(o => Math.hypot(o.x - x, o.z - z) < 4)) continue;
      const half = r.seg.h0 + (r.seg.h1 - r.seg.h0) * c.u;
      const sx = r.seg.x1 - r.seg.x0, sz = r.seg.z1 - r.seg.z0;
      const cos = Math.abs(((q.x - p.x) * sx + (q.z - p.z) * sz) / (Math.hypot(q.x - p.x, q.z - p.z) * Math.hypot(sx, sz) || 1));
      const sin = Math.sqrt(Math.max(0.05, 1 - cos * cos));
      const sl = Math.hypot(sx, sz) || 1;
      found.push({ i, s: p.s + (q.s - p.s) * c.t, x, z, y: ry, half: half / sin + bedHalf(gauge, p.f), roadHalf: half, rx: sx / sl, rz: sz / sl, trackHalf: bedHalf(gauge, p.f), edge: r.seg.edge, ride: r.seg.ride, ref: r.ref });
    }
  }
  for (const c of found) {
    for (const p of samples) {
      const along = Math.abs(p.s - c.s);
      if (along <= c.half) {
        // (the road's height under this sample, read from the road itself)
        const r = roads.near(p.x, p.z, 30).find(o => !o.seg.structure && o.seg.edge === c.edge);
        p.y = r ? r.y : c.y;
        p.f |= RAIL_FLAG.crossing;
      } else if (along <= c.half + RAIL.crossingEaseM && !(p.f & RAIL_FLAG.crossing)) {
        const k = (along - c.half) / RAIL.crossingEaseM;
        const w = k * k * (3 - 2 * k);
        p.y = c.y + (p.y - c.y) * w;
      }
    }
  }
  return found;
}

// The overlap of a track sample with the road bands near it: the worst { over (m the bed reaches into a band),
// nx, nz, road } for a road at its height, or null
export function bandOverlap(p, gauge, roads, { reach = 30, clear = RAIL.roadClearM } = {}) {
  if (p.f & (RAIL_FLAG.tunnel | RAIL_FLAG.crossing)) return null;
  const half = bedHalf(gauge, p.f);
  let worst = null;
  for (const r of roads.near(p.x, p.z, reach)) {
    if (separated(p, r)) continue;
    const over = r.half + half + clear - r.d;
    if (over > 0 && (!worst || over > worst.over)) worst = { over, nx: r.nx, nz: r.nz, road: r.seg.edge, cls: r.seg.cls, ride: r.seg.ride, d: r.d };
  }
  return worst;
}

// Moves a piece square off the road bands its bed reaches into: each sample's push is the most any band asks of it,
// spread along the track over pushEaseM (the most of the pushes in reach, eased by distance), at most pushMaxM.
// Returns { pushed (samples moved), maxPushM }
export function pushOffRoads(samples, gauge, roads) {
  const want = samples.map(p => {
    const o = bandOverlap(p, gauge, roads);
    return o ? { m: Math.min(RAIL.pushMaxM, o.over), nx: o.nx, nz: o.nz } : null;
  });
  if (!want.some(Boolean)) return { pushed: 0, maxPushM: 0 };
  const push = samples.map(() => ({ x: 0, z: 0 }));
  for (let i = 0; i < samples.length; i++) {
    let best = null;
    for (let j = 0; j < samples.length; j++) {
      const w = want[j];
      if (!w) continue;
      const along = Math.abs(samples[i].s - samples[j].s);
      if (along > RAIL.pushEaseM) continue;
      const k = 1 - along / RAIL.pushEaseM;
      const m = w.m * (k * k * (3 - 2 * k));
      if (!best || m > best.m) best = { m, nx: w.nx, nz: w.nz };
    }
    if (best) push[i] = { x: best.nx * best.m, z: best.nz * best.m };
  }
  let pushed = 0, maxPushM = 0;
  samples.forEach((p, i) => {
    const m = Math.hypot(push[i].x, push[i].z);
    if (m < 0.01) return;
    p.x += push[i].x; p.z += push[i].z;
    pushed++;
    maxPushM = Math.max(maxPushM, m);
  });
  return { pushed, maxPushM: round(maxPushM) };
}

// The samples whose bed still reaches into a side road's band within crossingDyM of its height, after the push, laid
// in its paving: each takes the road's height and the crossing flag (no ballast, the rails flush), and its neighbours
// ease to it as at a level crossing. A band of the ride is never one: what reaches into it stays `blocked`. Returns
// the count
export function embedInRoads(samples, gauge, roads) {
  const hits = [];
  samples.forEach((p, i) => {
    if (p.f & (RAIL_FLAG.tunnel | RAIL_FLAG.bridge | RAIL_FLAG.crossing)) return;
    const half = bedHalf(gauge, p.f);
    const r = roads.near(p.x, p.z, 30).find(o => !o.seg.ride && !o.seg.structure && o.d < o.half + half && Math.abs(o.y - p.y) <= RAIL.crossingDyM);
    if (r && !roads.near(p.x, p.z, 30).some(o => o.seg.ride && o.d < o.half + half && Math.abs(o.y - p.y) < RAIL.separateM)) hits.push([i, r.y]);
  });
  for (const [i, y] of hits) { samples[i].y = y; samples[i].f |= RAIL_FLAG.crossing; }
  if (hits.length) {
    const fixed = samples.map(p => !!(p.f & RAIL_FLAG.crossing));
    samples.forEach((p, i) => {
      if (fixed[i]) return;
      let near = null;
      samples.forEach((q, j) => { if (fixed[j] && Math.abs(q.s - p.s) <= RAIL.crossingEaseM && (!near || Math.abs(q.s - p.s) < Math.abs(near.s - p.s))) near = q; });
      if (!near) return;
      const k = Math.abs(near.s - p.s) / RAIL.crossingEaseM, w = k * k * (3 - 2 * k);
      p.y = near.y + (p.y - near.y) * w;
    });
  }
  return hits.length;
}

// The pieces cut to the land's tiles: runs of samples inside the land, of minRunM or more
function cutToLand(samples, land) {
  const runs = [];
  let run = [];
  for (const p of samples) {
    if (land.has(p.x, p.z)) run.push(p);
    else { if (run.length) runs.push(run); run = []; }
  }
  if (run.length) runs.push(run);
  return runs.filter(r => r.length >= 2 && r[r.length - 1].s - r[0].s >= RAIL.minRunM).map(r => {
    const s0 = r[0].s;
    return r.map(p => ({ ...p, s: p.s - s0 }));
  });
}

// The services: for each connected network of one gauge (sidings left out), the longest path between two of its
// ends, as a list of [piece, dir]. A network's path is found from its first end (by piece id) to the end farthest
// from it, then from there to the end farthest again (exact on a tree; on a network with loops, a long path)
export function services(pieces) {
  const main = pieces.filter(pc => !pc.samples.every(p => p.f & RAIL_FLAG.siding));
  const nodes = new Map();
  const link = (k, pc, end) => {
    if (!nodes.has(k)) nodes.set(k, []);
    nodes.get(k).push({ pc, end });
  };
  for (const pc of main) {
    link(pc.a, pc, 0);
    link(pc.b, pc, 1);
  }
  const lengthOf = pc => pc.samples[pc.samples.length - 1].s;
  const farthest = (from, gauge) => {
    const dist = new Map([[from, 0]]);
    const via = new Map();
    const open = [from];
    while (open.length) {
      open.sort((a, b) => dist.get(a) - dist.get(b) || (a < b ? -1 : 1));
      const k = open.shift();
      for (const { pc, end } of nodes.get(k) || []) {
        if (pc.gauge !== gauge) continue;
        const other = end === 0 ? pc.b : pc.a;
        const d = dist.get(k) + lengthOf(pc);
        if (!dist.has(other) || d < dist.get(other) - 1e-6) {
          dist.set(other, d);
          via.set(other, { pc, dir: end === 0 ? 1 : -1, from: k });
          open.push(other);
        }
      }
    }
    let best = from;
    for (const [k, d] of [...dist.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) if (d > dist.get(best)) best = k;
    const path = [];
    for (let k = best; via.has(k); k = via.get(k).from) path.unshift([via.get(k).pc.id, via.get(k).dir]);
    return { end: best, length: dist.get(best), path, reached: new Set(dist.keys()) };
  };
  const out = [];
  const done = new Set();
  for (const pc of [...main].sort((a, b) => a.id - b.id)) {
    if (done.has(pc.a)) continue;
    const first = farthest(pc.a, pc.gauge);
    for (const k of first.reached) done.add(k);
    const second = farthest(first.end, pc.gauge);
    if (!second.path.length || second.length < RAIL.serviceMinM) continue;
    out.push({ gauge: pc.gauge, pieces: second.path, lengthM: round(second.length, 10) });
  }
  return out;
}

// Snaps each station to the nearest sample of a piece on a service within stationSnapM: { name, piece, i, side }
export function placeStations(stations, pieces, routes) {
  const onService = new Set(routes.flatMap(r => r.pieces.map(([id]) => id)));
  const out = [];
  for (const st of [...stations].sort((a, b) => a.id - b.id)) {
    let best = null;
    for (const pc of pieces) {
      if (!onService.has(pc.id)) continue;
      pc.samples.forEach((p, i) => {
        if (p.f & (RAIL_FLAG.tunnel | RAIL_FLAG.bridge | RAIL_FLAG.gallery)) return;
        const d = Math.hypot(p.x - st.x, p.z - st.z);
        if (d <= RAIL.stationSnapM && (!best || d < best.d - 1e-9)) best = { d, pc, i };
      });
    }
    if (!best) continue;
    if (out.some(o => o.name === st.name && o.piece === best.pc.id)) continue;
    const p = best.pc.samples[best.i], q = best.pc.samples[Math.min(best.i + 1, best.pc.samples.length - 1)], o = best.pc.samples[Math.max(best.i - 1, 0)];
    const hx = q.x - o.x, hz = q.z - o.z;
    // (the side of the track the station's point lies on: +1 left of the piece's direction, -1 right; on the line, left)
    const cross = hx * (st.z - p.z) - hz * (st.x - p.x);
    out.push({ name: st.name, piece: best.pc.id, i: best.i, side: cross < -0.5 ? -1 : 1, gauge: best.pc.gauge });
  }
  return out;
}

// The railways of one folder from its source rows. `world` is the decoded folder (decodeWorld), `rows` the track rows
// and `stationRows` the station rows in the folder's box (trackOf, stationOf read them). Returns the rail data and
// a report
export function buildRail({ world, rows, stationRows, whole = false }) {
  const { manifest } = world;
  const land = landOf(manifest);
  const toLocal = (e, n) => ({ x: e - manifest.origin.e0, z: -(n - manifest.origin.n0) });
  const tracks = rows.map(trackOf).filter(Boolean);
  const roads = roadIndex(world.edges);
  const report = { rows: rows.length, tracks: tracks.length, pieces: 0, crossings: [], pushed: 0, maxPushM: 0, blocked: [], embedded: 0 };
  let pieces = [];
  for (const raw of joinPieces(tracks)) {
    const resampled = resampleVerts(raw.verts, RAIL.stepM).map(p => ({ ...toLocal(p.e, p.n), y: p.y, f: p.f, s: p.s }));
    for (const run of cutToLand(resampled, land)) {
      const samples = smoothHeights(run, RAIL.smoothM);
      pieces.push({ gauge: raw.gauge, samples });
    }
  }
  // (each piece's ends keyed as the data has them, before any push moves them: services() joins pieces by these)
  const endKey = p => `${p.x.toFixed(1)},${p.z.toFixed(1)}`;
  pieces.forEach((pc, id) => { pc.id = id; pc.a = endKey(pc.samples[0]); pc.b = endKey(pc.samples[pc.samples.length - 1]); });
  const crossingList = [];
  for (const pc of pieces) {
    const crossings = levelCrossings(pc.samples, pc.gauge, roads);
    for (const c of crossings) {
      report.crossings.push({ piece: pc.id, s: round(c.s, 10), x: round(c.x, 10), z: round(c.z, 10), edge: c.edge, ride: c.ride });
      crossingList.push({ piece: pc.id, x: round(c.x), z: round(c.z), y: round(c.y), rx: round(c.rx, 1e4), rz: round(c.rz, 1e4), half: round(c.roadHalf), trackHalf: round(c.trackHalf), ride: c.ride });
    }
    const pushed = pushOffRoads(pc.samples, pc.gauge, roads);
    report.pushed += pushed.pushed;
    report.maxPushM = Math.max(report.maxPushM, pushed.maxPushM);
    // (the length along the piece is the length as moved)
    for (let i = 1; i < pc.samples.length; i++) pc.samples[i].s = pc.samples[i - 1].s + Math.hypot(pc.samples[i].x - pc.samples[i - 1].x, pc.samples[i].z - pc.samples[i - 1].z);
    // what still lies in a side road's band at its height is laid in the road's paving (a yard's crossing, a station's
    // forecourt): the track takes the road's height there, as on a level crossing. Never on the ride
    report.embedded += embedInRoads(pc.samples, pc.gauge, roads);
    pc.samples.forEach((p, i) => {
      const o = bandOverlap(p, pc.gauge, roads, { clear: 0 });
      if (o) report.blocked.push({ piece: pc.id, i, s: round(p.s, 10), x: round(p.x, 10), z: round(p.z, 10), overM: round(o.over), road: o.road, cls: o.cls, ride: o.ride });
    });
  }
  // a bed that runs through a road junction's disc cannot be cleared of it (the track and the road share the corridor,
  // 22 samples of susten lie in a side road's paving): the samples in the disc are dropped, the run each side of the
  // gap kept when it is minRunM or more, so the land is never benched over a road's mouth
  // (`whole`: they are kept and flagged `laid`: drawn and ridden by the trains, and the page shapes no land to them)
  if (whole) {
    const at = new Set(clearances(pieces, world, roads, RAIL.batterReachM, true).junctions.map(j => `${j.piece}:${j.s}`));
    for (const pc of pieces) for (const p of pc.samples) if (at.has(`${pc.id}:${round(p.s, 10)}`)) p.f |= RAIL_FLAG.laid;
    // (over ground that falls away under it, a deck: the map ends a bridge a sample or two short beside some junctions, as
    // the Göschenen viaduct's)
    for (const pc of pieces) for (const p of pc.samples) {
      const g = p.f & RAIL_FLAG.laid && !(p.f & (RAIL_FLAG.tunnel | RAIL_FLAG.crossing)) ? landHeight(world.tiles, p.x, p.z) : null;
      if (g !== null && p.y - g > RAIL.laidDeckM) p.f |= RAIL_FLAG.bridge;
    }
    // (in the junction's own paving, at its height, the rails lie flush as on a crossing)
    const hubs = (world.nodes || []).filter(n => n.degree >= 3).map(n => ({ x: n.x, z: n.z, y: n.y, half: Math.max(0, ...roads.near(n.x, n.z, 2).map(r => r.half)) }));
    for (const pc of pieces) for (const p of pc.samples) {
      if (p.f & RAIL_FLAG.laid && !(p.f & RAIL_FLAG.bridge) && hubs.some(n => Math.hypot(n.x - p.x, n.z - p.z) < n.half + 2 && Math.abs(n.y - p.y) < RAIL.crossingDyM)) p.f |= RAIL_FLAG.crossing;
    }
    trimSidings(pieces);
  } else pieces = cutAtJunctions(pieces, world, roads);
  report.pieces = pieces.length;
  // a tunnel's samples where the land comes within shallowM of its roof
  for (const pc of pieces) for (const p of pc.samples) {
    if (!(p.f & RAIL_FLAG.tunnel)) continue;
    const g = landHeight(world.tiles, p.x, p.z);
    if (g !== null && g < p.y + RAIL.roofM[pc.gauge] + RAIL.shallowM) p.f |= RAIL_FLAG.shallow;
  }
  for (const pc of pieces) pc.piers = bridgePiers(pc, roads, world.buildings || []);
  const checks = clearances(pieces, world, roads);
  report.houses = checks.houses;
  report.junctions = checks.junctions;
  report.tubes = checks.tubes;
  const routes = services(pieces);
  const stations = placeStations(stationRows.map(stationOf).filter(Boolean).map(st => ({ ...st, ...toLocal(st.e, st.n) })), pieces, routes);
  // the stations on each service, in its order
  const pieceAt = new Map(pieces.map(pc => [pc.id, pc]));
  routes.forEach(route => {
    let s0 = 0;
    route.stops = [];
    for (const [id, dir] of route.pieces) {
      const pc = pieceAt.get(id);
      const len = pc.samples[pc.samples.length - 1].s;
      stations.forEach((st, k) => {
        if (st.piece !== id) return;
        const s = pc.samples[st.i].s;
        route.stops.push({ station: k, s: round(s0 + (dir === 1 ? s : len - s), 10) });
      });
      s0 += len;
    }
    route.stops.sort((a, b) => a.s - b.s);
    const svc = RAIL.service[route.gauge];
    route.intervalS = svc.intervalS;
    route.speed = svc.speed;
    route.rackSpeed = svc.rackSpeed;
    route.dwellS = svc.dwellS;
    route.cars = svc.cars;
  });
  for (const st of stations) Object.assign(st, platformOf(st, pieceAt.get(st.piece), pieces, roads, world.buildings || []));
  report.stations = stations.map(st => ({ name: st.name, platformM: st.platformM, building: !!st.building }));
  return { rail: encodeRail({ pieces, routes, stations, crossings: crossingList }), report };
}

// A siding's laid end that no other track carries on from, taken back while it lies beside another line's tunnel: its bed
// cut the earth off the tunnel's roof, as at Airolo, where the line goes in under a roundabout
export function trimSidings(pieces) {
  const F = RAIL_FLAG, tunnels = pieces.flatMap(pc => pc.samples.filter(p => p.f & F.tunnel).map(p => ({ id: pc.id, x: p.x, z: p.z })));
  for (const pc of pieces) for (const end of [0, 1]) {
    const at = () => pc.samples[end ? pc.samples.length - 1 : 0];
    if (pieces.some(o => o !== pc && o.samples.some(p => Math.hypot(p.x - at().x, p.z - at().z) < 2))) continue;
    let cut = false;
    while (pc.samples.length > 3 && at().f & F.siding && at().f & F.laid && tunnels.some(t => t.id !== pc.id && Math.hypot(t.x - at().x, t.z - at().z) < RAIL.sidingClearM)) { end ? pc.samples.pop() : pc.samples.shift(); cut = true; }
    if (!cut) continue;
    if (!end) { const s0 = pc.samples[0].s; for (const p of pc.samples) p.s -= s0; pc.a = `${at().x.toFixed(1)},${at().z.toFixed(1)}`; } else pc.b = `${at().x.toFixed(1)},${at().z.toFixed(1)}`;
  }
}

// The pieces without the samples in a road junction's disc (clearances), each remaining run of minRunM or more a piece
// of its own with its ends keyed again
export function cutAtJunctions(pieces, world, roads) {
  // (the bed's batter reaches about 24 m from the track, so the cut keeps the track that far from a mouth, over or
  // under the road too: a gallery or a bridge deck across a mouth is a deck in it)
  const bad = new Set(clearances(pieces, world, roads, RAIL.batterReachM, true).junctions.map(j => `${j.piece}:${j.s}`));
  if (!bad.size) return pieces;
  const out = [];
  for (const pc of pieces) {
    let run = [];
    const flush = () => {
      if (run.length >= 2 && run[run.length - 1].s - run[0].s >= RAIL.minRunM) {
        const s0 = run[0].s;
        out.push({ ...pc, samples: run.map(p => ({ ...p, s: p.s - s0 })) });
      }
      run = [];
    };
    for (const p of pc.samples) {
      if (bad.has(`${pc.id}:${round(p.s, 10)}`)) flush();
      else run.push(p);
    }
    flush();
  }
  const endKey = p => `${p.x.toFixed(1)},${p.z.toFixed(1)}`;
  out.forEach((pc, id) => { pc.id = id; pc.a = endKey(pc.samples[0]); pc.b = endKey(pc.samples[pc.samples.length - 1]); });
  return out;
}

// A bridge's piers: in each run of bridge samples, one about every pierSpanM, kept out of every road's band (and
// pierClearM past it) and every building, moved along the deck to the nearest clear place within a third of a span.
// Returns metres along the piece
export function bridgePiers(pc, roads, buildings) {
  const out = [];
  const n = pc.samples.length;
  for (let i = 0; i < n - 1; i++) {
    if (!(pc.samples[i].f & RAIL_FLAG.bridge) || (i > 0 && pc.samples[i - 1].f & RAIL_FLAG.bridge)) continue;
    let j = i;
    while (j < n - 1 && pc.samples[j].f & RAIL_FLAG.bridge) j++;
    const s0 = pc.samples[i].s, s1 = pc.samples[j].s, span = s1 - s0;
    const count = Math.floor(span / RAIL.pierSpanM);
    for (let k = 1; k <= count; k++) {
      const want = s0 + (span * k) / (count + 1);
      const clear = s => {
        const p = pointAlong(pc.samples, s);
        if (roads.near(p.x, p.z, 30).some(r => r.d < r.half + RAIL.pierClearM + 1)) return false;
        return !buildings.some(b => houseGap(b, p.x, p.z) < 1.5);
      };
      let got = null;
      for (let d = 0; d <= RAIL.pierSpanM / 3 && got === null; d += 1) for (const sgn of [1, -1]) if (got === null && want + sgn * d > s0 + 4 && want + sgn * d < s1 - 4 && clear(want + sgn * d)) got = want + sgn * d;
      if (got !== null) out.push(round(got, 10));
    }
    i = j;
  }
  return out;
}

// A point at metres `s` along samples
function pointAlong(samples, s) {
  let i = 1;
  while (i < samples.length - 1 && samples[i].s < s) i++;
  const p = samples[i - 1], q = samples[i];
  const t = q.s > p.s ? Math.max(0, Math.min(1, (s - p.s) / (q.s - p.s))) : 0;
  return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t, hx: q.x - p.x, hz: q.z - p.z, f: p.f };
}

// What a track's bed meets that it may not: a house (its box within the bed's half), a road junction's disc (a node of
// three roads or more, away from a level crossing) and a road's tube (a tunnel or gallery of a road within the bed's
// half, at its height). Each a list of {piece, s}
export function clearances(pieces, world, roads, extraM = 0, anyLevel = false) {
  const houses = [], junctions = [], tubes = [];
  const hubs = (world.nodes || []).filter(n => n.degree >= 3);
  // (the widest band that meets at a node)
  const hubHalf = n => Math.max(0, ...roads.near(n.x, n.z, 2).map(r => r.half));
  for (const pc of pieces) {
    for (const p of pc.samples) {
      if (p.f & RAIL_FLAG.tunnel) continue;
      const half = bedHalf(pc.gauge, p.f);
      if ((world.buildings || []).some(b => b.kind !== 4 && houseGap(b, p.x, p.z) < half)) houses.push({ piece: pc.id, s: round(p.s, 10) });
      if (!(p.f & RAIL_FLAG.crossing) && hubs.some(n => Math.hypot(n.x - p.x, n.z - p.z) < hubHalf(n) + RAIL.junctionM + extraM + half && (anyLevel || Math.abs(n.y - p.y) < RAIL.separateM))) junctions.push({ piece: pc.id, s: round(p.s, 10) });
      const tube = roads.near(p.x, p.z, 20).find(r => r.seg.tube && r.d < r.half + half && p.y > r.y - 1 && p.y < r.y + 7);
      if (tube) tubes.push({ piece: pc.id, s: round(p.s, 10), road: tube.seg.edge, ride: tube.seg.ride, roadS: round(tube.seg.s0 + tube.seg.len * tube.t, 10), x: round(p.x, 10), z: round(p.z, 10), overM: round(p.y - tube.y, 10) });
    }
  }
  return { houses, junctions, tubes };
}

// A station's platform and building: the platform on the station's side, else the other where that side holds less
// that it may not stand on (a road's band, a house, a tube), cut to its longest clear run (platformMinM or more, else
// none); the building behind it, at the first shift along the track whose footprint keeps clear of every road, house
// and track. Returns {side, platformM, platformS (metres along the piece of its middle), building}
export function platformOf(st, pc, pieces, roads, buildings) {
  const centre = pc.samples[st.i].s, half = RAIL.platformM[st.gauge] / 2;
  const edgeOf = f => (st.gauge === 'standard' ? 1.7 : 1.35) + (f & RAIL_FLAG.double ? RAIL.trackGapM[st.gauge] / 2 : 0);
  const blockedAt = (s, side) => {
    const p = pointAlong(pc.samples, s);
    if (p.f & (RAIL_FLAG.tunnel | RAIL_FLAG.bridge | RAIL_FLAG.gallery | RAIL_FLAG.crossing)) return true;
    const l = Math.hypot(p.hx, p.hz) || 1, nx = -p.hz / l * side, nz = p.hx / l * side;
    for (const off of [edgeOf(p.f), edgeOf(p.f) + RAIL.platformW / 2, edgeOf(p.f) + RAIL.platformW]) {
      const x = p.x + nx * off, z = p.z + nz * off;
      if (roads.near(x, z, 30).some(r => r.d < r.half + 0.3 && Math.abs(r.y - p.y) < RAIL.separateM)) return true;
      if (buildings.some(b => houseGap(b, x, z) < 0.5)) return true;
    }
    return false;
  };
  const runOf = side => {
    let bestRun = null, from = null;
    const s0 = Math.max(0, centre - half), s1 = Math.min(pc.samples[pc.samples.length - 1].s, centre + half);
    for (let s = s0; s <= s1 + 1e-6; s += 2) {
      const ok = !blockedAt(Math.min(s, s1), side);
      if (ok && from === null) from = s;
      if ((!ok || s + 2 > s1 + 1e-6) && from !== null) {
        const to = ok ? Math.min(s, s1) : s - 2;
        if (!bestRun || to - from > bestRun.to - bestRun.from) bestRun = { from, to };
        from = null;
      }
    }
    return bestRun && bestRun.to - bestRun.from >= RAIL.platformMinM ? bestRun : null;
  };
  let side = st.side, run = runOf(side);
  const other = runOf(-side);
  if (!run || (other && other.to - other.from > run.to - run.from + 20)) { side = -side; run = other; }
  if (!run) return { side: st.side, platformM: 0, platformS: round(centre, 10), building: null };
  const mid = (run.from + run.to) / 2;
  const b = RAIL.building;
  let building = null;
  for (const shift of b.shifts) {
    const s = mid + shift;
    if (s < run.from || s > run.to) continue;
    const p = pointAlong(pc.samples, s);
    const l = Math.hypot(p.hx, p.hz) || 1, nx = -p.hz / l * side, nz = p.hx / l * side;
    const off = edgeOf(p.f) + RAIL.platformW + b.gapM + b.across / 2;
    const box = { x: p.x + nx * off, z: p.z + nz * off, w: b.across, d: b.along, heading: Math.atan2(p.hx, p.hz) };
    const corners = [];
    for (const u of [-0.5, 0, 0.5]) for (const v of [-0.5, 0, 0.5]) corners.push([box.x + Math.sin(box.heading) * u * b.along + Math.cos(box.heading) * v * b.across, box.z + Math.cos(box.heading) * u * b.along - Math.sin(box.heading) * v * b.across]);
    const clear = corners.every(([x, z]) => !roads.near(x, z, 30).some(r => r.d < r.half + b.roadClearM && Math.abs(r.y - p.y) < RAIL.separateM))
      && !buildings.some(o => corners.some(([x, z]) => houseGap(o, x, z) < b.houseClearM) || houseGap(box, o.x, o.z) < b.houseClearM)
      && !pieces.some(o => o.samples.some(q => !(q.f & RAIL_FLAG.tunnel) && houseGap(box, q.x, q.z) < bedHalf(o.gauge, q.f) + b.trackClearM));
    if (clear) { building = { x: round(box.x), z: round(box.z), heading: round(box.heading, 1e4), along: b.along, across: b.across }; break; }
  }
  return { side, platformM: round(run.to - run.from, 10), platformS: round(mid, 10), building };
}

// The rail data as the file holds it: each piece's samples as integers (x, z, y in centimetres, first absolute then
// differences; `f` the flags), the services and the stations
export function encodeRail({ pieces, routes, stations, crossings = [] }) {
  const delta = vs => vs.map((v, i) => (i === 0 ? v : v - vs[i - 1]));
  return {
    format: RAIL_FORMAT,
    source: 'swissTLM3D 2026-02 (tlm_oev_eisenbahn, tlm_oev_haltestelle)',
    stepM: RAIL.stepM,
    pieces: pieces.map(pc => ({
      id: pc.id,
      gauge: pc.gauge,
      x: delta(pc.samples.map(p => Math.round(p.x * 100))),
      z: delta(pc.samples.map(p => Math.round(p.z * 100))),
      y: delta(pc.samples.map(p => Math.round(p.y * 100))),
      f: pc.samples.map(p => p.f),
      piers: pc.piers || []
    })),
    routes: routes.map((r, id) => ({ id, gauge: r.gauge, pieces: r.pieces, lengthM: r.lengthM, stops: r.stops, intervalS: r.intervalS, speed: r.speed, rackSpeed: r.rackSpeed, dwellS: r.dwellS, cars: r.cars })),
    crossings,
    stations: stations.map(st => ({ name: st.name, piece: st.piece, i: st.i, side: st.side, gauge: st.gauge, platformM: st.platformM ?? RAIL.platformM[st.gauge], platformS: st.platformS, platformW: RAIL.platformW, building: st.building || null }))
  };
}

// The rail file read back: each piece's samples in metres (the runtime's js/world/rail.js reads the same form)
export function decodeRail(rail) {
  const undelta = vs => { let v = 0; return vs.map(d => (v += d) / 100); };
  return {
    ...rail,
    pieces: rail.pieces.map(pc => {
      const x = undelta(pc.x), z = undelta(pc.z), y = undelta(pc.y);
      return { id: pc.id, gauge: pc.gauge, piers: pc.piers || [], samples: x.map((_, i) => ({ x: x[i], z: z[i], y: y[i], f: pc.f[i] })) };
    })
  };
}

export const railBytes = rail => Buffer.from(`${JSON.stringify(rail)}\n`);

// The source rows of a folder from swissTLM3D: every track and station whose box meets the folder's land
export async function railRows(gpkgFile, manifest) {
  const { GeoPackage } = await import('./gpkg.mjs');
  const land = landOf(manifest);
  const e0 = manifest.origin.e0 + land.box.x0, e1 = manifest.origin.e0 + land.box.x1;
  const n0 = manifest.origin.n0 - land.box.z1, n1 = manifest.origin.n0 - land.box.z0;
  const g = new GeoPackage(gpkgFile);
  try {
    const rows = g.query('tlm_oev_eisenbahn', [e0, n0, e1, n1]).sort((a, b) => a.id - b.id);
    const stationRows = g.query('tlm_oev_haltestelle', [e0, n0, e1, n1]).filter(r => r.objektart === 'Haltestelle Bahn').sort((a, b) => a.id - b.id);
    return { rows, stationRows };
  } finally {
    g.close();
  }
}

// Writes one folder's rail file (into `out`, else the folder itself) and points its manifest at it, then seals it.
// A folder with no track in its land gets no file, and a pointer left from before is taken out
export function writeRail(dir, rail, { out = dir } = {}) {
  const file = path.join(out, RAIL_FILE);
  const manifestFile = path.join(out, 'manifest.json');
  if (out !== dir) {
    fs.mkdirSync(out, { recursive: true });
    fs.cpSync(dir, out, { recursive: true });
  }
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  if (rail.pieces.length) {
    const bytes = railBytes(rail);
    fs.writeFileSync(file, bytes);
    manifest.rail = { file: RAIL_FILE, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), pieces: rail.pieces.length, routes: rail.routes.length, stations: rail.stations.length };
  } else {
    fs.rmSync(file, { force: true });
    delete manifest.rail;
  }
  seal(out, manifest, v => Buffer.from(`${JSON.stringify(v)}\n`));
  return manifest.rail || null;
}

// The lines whole, one file a folder (`--whole`): a folder's own rail file has no track within batterReachM of a road
// junction, which took it off most level crossings and out of three stations. The page reads these (WorldRail.fetch)
const WHOLE_DIR = 'assets/rail';

async function main(argv) {
  const opt = name => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : null; };
  const folders = (opt('folders') || 'world/,worlds/airolo/,worlds/gotthard/,worlds/susten/,worlds/haslital/').split(',').filter(Boolean);
  const cache = opt('cache') ? path.resolve(opt('cache')) : resolveCacheDir();
  if (path.resolve(cache).startsWith(ROOT + path.sep)) throw new Error(`the cache may not be inside the repo: ${cache}`);
  const gpkg = findGpkg(path.join(cache, 'tlm'));
  if (!gpkg) throw new Error(`no swissTLM3D GeoPackage under ${path.join(cache, 'tlm')} (node tools/world/cache.mjs tlm)`);
  const outRoot = opt('out');
  for (const folder of folders) {
    const dir = path.resolve(ROOT, folder);
    const world = decodeWorld(dir);
    const { rows, stationRows } = await railRows(gpkg, world.manifest);
    if (argv.includes('--whole')) {
      const { rail } = buildRail({ world, rows, stationRows, whole: true }), dir = path.join(ROOT, WHOLE_DIR);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${path.basename(path.resolve(ROOT, folder))}.json`), railBytes(rail));
      console.log(`${folder}: whole, ${rail.pieces.length} pieces, ${rail.routes.length} services, ${rail.stations.length} stations, ${rail.crossings.length} level crossings`);
      continue;
    }
    const { rail, report } = buildRail({ world, rows, stationRows });
    const out = outRoot ? path.resolve(outRoot, folder) : dir;
    const pointer = writeRail(dir, rail, { out });
    const km = rail.pieces.reduce((sum, pc) => sum + pc.x.length * RAIL.stepM, 0) / 1000;
    console.log(`${folder}: ${report.tracks} tracks, ${rail.pieces.length} pieces (about ${km.toFixed(1)} km), ${rail.routes.length} services, ${rail.stations.length} stations (${rail.stations.map(s => s.name).join(', ')}), ${report.crossings.length} level crossings, ${report.pushed} samples pushed (most ${report.maxPushM} m), ${report.embedded} laid in a side road's paving, ${report.blocked.length} samples in a road band, ${report.houses.length} by a house, ${report.junctions.length} at a junction, ${report.tubes.length} in a road's tube${pointer ? `, ${fs.statSync(path.join(out, RAIL_FILE)).size} B` : ''}`);
    if (argv.includes('--report')) console.log(JSON.stringify({ crossings: report.crossings, blocked: report.blocked.slice(0, 60), houses: report.houses, junctions: report.junctions, tubes: report.tubes, stations: report.stations }));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exit(1); });
}
