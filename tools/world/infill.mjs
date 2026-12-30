// Adds the mapped buildings an import left out for standing too near a road (ROAD_CLEAR_M of buildings.mjs): in a village
// they are the main street. Each keeps its place in the map; the side toward a road the game draws wider than the map's
// is cut back to CLOSE_M of its band. The new rows go after the folder's own in buildings.bin, so the access file's
// numbers and every other row stay as they are.
//
//   node tools/world/infill.mjs [folder…]        e.g. medel gotthard; none: every folder of worlds/
//
// Safe to run again: the manifest's `infill` holds what it did ({from: its first row, joined: [[row, kind]]}), which is
// taken back first. Not after an import of the folder, which writes a file without its rows.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GeoPackage } from './gpkg.mjs';
import { KIND, buildingsFromRows, boxesOverlap, boxDistance, roadBands, CLOSE_M, NUDGE_MAX_M } from './buildings.mjs';
import { decodeWorld } from './encode.mjs';
import { rideSamples } from './stations.mjs';
import { drawnWetAt } from './verify.mjs';
import { ACCESS, accessBytes, doorSides, sidesOf, landUnder, riseUnder, ridgeRound, landZone } from './access.mjs';
import { RAIL_FLAG } from './rail.mjs';
import { seal } from './tour.mjs';
import { loadGame } from '../../tests/helpers/load-game.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE = path.join(os.homedir(), 'Library/Caches/twisty-world/tlm/SWISSTLM3D_2026_LV95_LN02.gpkg');
// A row of the file is a survey building when it lies within sameM of it (an import moves one up to 4 m) with the same
// sides to sizeM; the least side and the least share of its plan a building keeps when it is cut back; how deep two
// neighbours' boxes may lie in each other (a terrace's do, as boxes round their outlines); the room round a stop's yard,
// a way, a track's middle and a thing placed from the photos, and the ground a pylon takes; the share of a new building's plan under which a neighbour
// that lies in it is its annex
const RULE = Object.freeze({ sameM: 6, sizeM: 0.35, leastM: 4.5, leastShare: 0.4, sharedM: 0.8, stopM: 2, wayM: 0.8, railM: 3.2, sightM: 1.5, pylonM: 6, clearedM: 0.02, annexShare: 0.6 });

const row = b => ({ x: Math.round(b.x * 1000) / 1000, z: Math.round(b.z * 1000) / 1000, w: Math.round(b.w * 10) / 10, d: Math.round(b.d * 10) / 10, heading: Math.round(Math.atan2(Math.sin(b.heading), Math.cos(b.heading)) * 1e4) / 1e4, h: Math.round(b.h * 2) / 2, kind: b.kind });

// The box cut back from every band to `clear` metres, a side at a time, each time the side that costs the least of its
// plan; null when too little is left
export function cutBack(original, bands, clear = CLOSE_M, rule = RULE) {
  let b = { ...original };
  for (let step = 0; step < 12; step++) {
    const worst = bands.clearance(b);
    if (worst.gap >= clear) return b;
    const need = clear - worst.gap + rule.clearedM + 0.05;
    const dx = worst.x - b.x, dz = worst.z - b.z, fx = Math.sin(b.heading), fz = Math.cos(b.heading);
    const along = dx * fx + dz * fz, across = dx * fz - dz * fx;
    // (a road point beside the box is cleared by its own side alone, one past a corner by either)
    const cuts = [];
    const cut = (axis, sign, by) => {
      const c = { ...b, [axis]: b[axis] - by }, ux = axis === 'd' ? fx : fz, uz = axis === 'd' ? fz : -fx;
      c.x -= sign * ux * by / 2;
      c.z -= sign * uz * by / 2;
      if (Math.min(c.w, c.d) >= Math.min(rule.leastM, original.w, original.d)) cuts.push(c);
    };
    if (Math.abs(along) >= b.d / 2 - 1e-6 || Math.abs(across) < b.w / 2) cut('d', Math.sign(along) || 1, need + Math.max(0, b.d / 2 - Math.abs(along)) * (worst.gap < 0 ? 0 : 1));
    if (Math.abs(across) >= b.w / 2 - 1e-6 || Math.abs(along) < b.d / 2) cut('w', Math.sign(across) || 1, need + Math.max(0, b.w / 2 - Math.abs(across)) * (worst.gap < 0 ? 0 : 1));
    // (over a band the cheaper cut may leave it over the band still: the next step cuts on)
    const best = cuts.sort((p, q) => bands.clearance(q).gap - bands.clearance(p).gap || q.w * q.d - p.w * p.d)[0];
    if (!best || best.w * best.d < rule.leastShare * original.w * original.d) return null;
    b = best;
  }
  return null;
}

const shrunk = (b, by) => ({ ...b, w: Math.max(0.5, b.w - by), d: Math.max(0.5, b.d - by) });

// The box cut back until it lies clear of `other`, by the side that costs the least; null when too little is left
export function cutFrom(b, other, original, rule = RULE) {
  const o = shrunk(other, rule.sharedM), fx = Math.sin(b.heading), fz = Math.cos(b.heading);
  let best = null;
  for (const [axis, sign] of [['d', 1], ['d', -1], ['w', 1], ['w', -1]]) {
    const ux = axis === 'd' ? fx : fz, uz = axis === 'd' ? fz : -fx;
    for (let by = 0.5; b[axis] - by >= Math.min(rule.leastM, original.w, original.d); by += 0.5) {
      const c = { ...b, [axis]: b[axis] - by, x: b.x - sign * ux * by / 2, z: b.z - sign * uz * by / 2 };
      if (boxesOverlap(o, shrunk(c, rule.sharedM))) continue;
      if (!best || c.w * c.d > best.w * best.d) best = c;
      break;
    }
  }
  return best && best.w * best.d >= rule.leastShare * original.w * original.d ? best : null;
}

// The survey's buildings that `kept` has no row for, each cut back or left out: {added, joined, left: {why: count}}.
// `joined`: the rows of `kept` that are an annex in a building added (the import had left the house out and kept its
// shed), which is drawn as one with it
export function missingOf(survey, kept, bands, refuse = () => null, rule = RULE) {
  const cell = 64, grid = new Map(), key = (x, z) => `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
  const put = b => { const k = key(b.x, b.z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(b); };
  const about = b => { const out = [], n = 1 + Math.ceil(Math.max(b.w, b.d) / 2 / cell); for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) out.push(...(grid.get(key(b.x + i * cell, b.z + j * cell)) || [])); return out; };
  kept.filter(b => b.kind !== KIND.joined).forEach(put);
  const added = [], joined = new Set(), left = {};
  const no = why => { left[why] = (left[why] || 0) + 1; };
  for (const original of survey) {
    // (a big wall is mapped by the outline of its run, not as a body: only a house is added)
    if (original.kind === KIND.wall) continue;
    const near = about(original);
    if (near.some(k => Math.hypot(k.x - original.x, k.z - original.z) < rule.sameM && Math.abs(k.w - original.w) < rule.sizeM && Math.abs(k.d - original.d) < rule.sizeM)) continue;
    // (one that lies in the drawn road for the most part stands back from it first, as far as an import may move one)
    const at = bands.clearance(original), long = Math.hypot(at.ux, at.uz) || 1, off = Math.sign((original.x - at.x) * at.uz - (original.z - at.z) * at.ux) || 1;
    let cut = null;
    for (let by = 0; by <= NUDGE_MAX_M && !cut; by += 1) cut = cutBack({ ...original, x: original.x + off * at.uz / long * by, z: original.z - off * at.ux / long * by }, bands, CLOSE_M, rule);
    if (!cut) { no('in the road'); continue; }
    const area = original.w * original.d, meets = c => near.filter(k => !joined.has(k) && boxesOverlap(shrunk(k, rule.sharedM), shrunk(c, rule.sharedM)));
    const annexes = meets(cut).filter(k => k.w * k.d < rule.annexShare * cut.w * cut.d && boxDistance(cut, k.x, k.z) < 0);
    let kept1 = cut;
    for (const k of meets(cut)) if (kept1 && !annexes.includes(k) && boxesOverlap(shrunk(k, rule.sharedM), shrunk(kept1, rule.sharedM))) kept1 = cutFrom(kept1, k, original, rule);
    if (!kept1 || kept1.w * kept1.d < rule.leastShare * area) { no('in a neighbour'); continue; }
    const b = row(kept1);
    // (an annex the cuts have brought to the edge of it is a neighbour again)
    const inside = annexes.filter(k => boxesOverlap(shrunk(k, rule.sharedM), shrunk(b, rule.sharedM)));
    const why = refuse(b);
    if (why) { no(why); continue; }
    for (const k of inside) joined.add(k);
    added.push(b);
    put(b);
  }
  return { added, joined, left };
}

export function encodeRows(list) {
  const out = Buffer.alloc(list.length * 16);
  list.forEach((b, i) => {
    const o = i * 16;
    out.writeInt32LE(Math.round(b.x * 1000), o); out.writeInt32LE(Math.round(b.z * 1000), o + 4);
    out.writeUInt16LE(Math.round(b.w * 10), o + 8); out.writeUInt16LE(Math.round(b.d * 10), o + 10);
    out.writeInt16LE(Math.round(b.heading * 1e4), o + 12);
    out.writeUInt8(Math.round(b.h * 2), o + 14); out.writeUInt8(b.kind, o + 15);
  });
  return out;
}

const points = b => {
  const fx = Math.sin(b.heading), fz = Math.cos(b.heading), out = [], n = Math.max(2, Math.ceil(b.d / 1.5)), m = Math.max(2, Math.ceil(b.w / 1.5));
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const a = (i / n - 0.5) * b.d, c = (j / m - 0.5) * b.w; out.push([b.x + fx * a + fz * c, b.z + fz * a - fx * c]); }
  return out;
};
const inRing = (ring, x, z) => { let is = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, az] = ring[i], [bx, bz] = ring[j]; if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) is = !is; } return is; };

function infill(folder, gpkg, { WorldSights, StandsData, Scenery }) {
  const dir = path.join(ROOT, 'worlds', folder), world = decodeWorld(dir), { manifest } = world, { e0, n0 } = manifest.origin;
  const s = rideSamples(world.edges, world.ride.path);
  const box = [Math.min(...s.x) - 250, Math.min(...s.z) - 250, Math.max(...s.x) + 250, Math.max(...s.z) + 250];
  const survey = buildingsFromRows(gpkg.query('tlm_bauten_gebaeude_footprint', [box[0] + e0, n0 - box[3], box[2] + e0, n0 - box[1]]), ([e, n]) => [e - e0, n0 - n], s);
  // The bands: the roads, the pads of the stopping places beside the ride, the ways to the buildings and the tracks
  const line = (id, pts, width) => ({ id, x: pts.map(p => p[0]), z: pts.map(p => p[1]), width: pts.map(() => width) });
  const pads = manifest.places.map(p => {
    const pts = [];
    for (let i = 0; i < s.s.length; i++) if (s.s[i] >= p.s - (p.taper || 0) && s.s[i] <= p.s + p.length + (p.taper || 0)) { const off = p.side * (s.width[i] / 2 + p.depth / 2); pts.push([s.x[i] + Math.cos(s.heading[i]) * off, s.z[i] - Math.sin(s.heading[i]) * off]); }
    return line(`place ${p.id}`, pts, p.depth);
  });
  const access = manifest.access ? manifest.access.files.map(f => [f, JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))]) : [];
  const doors = access.find(([, v]) => v.buildings), kinds = doors ? doors[1].kinds : {};
  const sum = list => { let v = 0; return list.map(d => (v += d) / 100); };
  const ways = access.flatMap(([, v]) => v.paths || []).map(p => { const x = sum(p.x), z = sum(p.z); return line(`way ${p.id}`, x.map((q, i) => [q, z[i]]), kinds[p.kind].width + 2 * (RULE.wayM - CLOSE_M)); });
  const tracks = [];
  if (manifest.rail) for (const pc of JSON.parse(fs.readFileSync(path.join(dir, 'rail.json'), 'utf8')).pieces) {
    const x = sum(pc.x), z = sum(pc.z);
    let run = [];
    const end = () => { if (run.length > 1) tracks.push(line(`rail ${pc.id}`, run, 2 * (RULE.railM - CLOSE_M))); run = []; };
    x.forEach((q, i) => { if (pc.f[i] & RAIL_FLAG.tunnel) end(); else run.push([q, z[i]]); });
    end();
  }
  const bands = roadBands([...world.edges, ...pads, ...ways, ...tracks].filter(e => e.x.length > 1));
  const things = manifest.stages.flatMap(st => [...WorldSights.plotsOf(st.id), ...WorldSights.solidsOf(st.id)]).map(t => ({ x: t.x, z: t.z, heading: t.heading, d: t.along + 2 * RULE.sightM, w: t.across + 2 * RULE.sightM }));
  for (const [x, z, heading, along, across] of StandsData) things.push({ x, z, heading, d: along + 6, w: across + 6 });
  // A cable car's stations, drawn as their own models (the import left their buildings out for that), and its pylons
  const cable = manifest.cableCars ? JSON.parse(fs.readFileSync(path.join(dir, 'cablecars.json'), 'utf8')).lines.flatMap(l => l.points.map(p => (p.station ? { ...p.box, heading: p.heading } : { x: p.x, z: p.z, heading: 0, w: RULE.pylonM, d: RULE.pylonM }))) : [];
  const refuse = b => {
    const pts = points(b);
    for (const stop of manifest.stops) if (pts.some(([x, z]) => inRing(stop.ring, x, z)) || stop.ring.some(([x, z]) => boxDistance(b, x, z) < RULE.stopM)) return 'in a stop';
    if (things.some(t => boxesOverlap(t, b))) return 'in a thing from the photos';
    if (cable.some(t => boxesOverlap(t, b))) return 'at a cable car';
    if (pts.some(([x, z]) => drawnWetAt(world, x, z))) return 'on water';
    if (!Number.isFinite(landUnder(world.tiles, b).high)) return 'off the land';
    // (a long one stands as a row of houses, each on a floor of its own)
    if (Scenery.rowOf(b).some(p => riseUnder(world.tiles, p) > ACCESS.footingMaxM || ridgeRound(world.tiles, p) > ACCESS.ridgeM)) return 'on too steep a slope';
    return null;
  };
  const before = manifest.infill || { from: world.buildings.length, joined: [] }, count = before.from;
  for (const [i, kind] of before.joined) world.buildings[i].kind = kind;
  const own = world.buildings.slice(0, count);
  const { added, joined, left } = missingOf(survey, own, bands, refuse);
  if (added.length) {
    const file = path.join(dir, 'buildings.bin'), rows = fs.readFileSync(file).subarray(0, count * 16);
    own.forEach((b, i) => rows.writeUInt8(joined.has(b) ? KIND.joined : b.kind, i * 16 + 15));
    fs.writeFileSync(file, Buffer.concat([rows, encodeRows(added)]));
    // Each one's front door on the side nearest a road, as the houses of the street have theirs
    if (doors) {
      doors[1].buildings = doors[1].buildings.filter(q => q.b < count);
      const roads = roadBands(world.edges);
      added.forEach((b, i) => {
        const can = doorSides(b), at = roads.clearance(b);
        if (!Number.isFinite(at.gap) || at.gap > 12) return;
        const side = sidesOf(b).filter(q => can[q.side]).sort((p, q) => Math.hypot(p.x - at.x, p.z - at.z) - Math.hypot(q.x - at.x, q.z - at.z))[0];
        if (!side) return;
        const land = landUnder(world.tiles, b), r2 = v => Math.round(v * 100) / 100;
        doors[1].buildings.push({ b: count + i, reach: 'road', door: { side: side.side, facing: r2(side.facing), x: r2(side.x + side.nx * 0.6), z: r2(side.z + side.nz * 0.6), y: r2(land.sides[side.side]), plinthM: r2(Math.max(0, land.floor - land.sides[side.side])), path: null }, garage: null });
      });
      fs.writeFileSync(path.join(dir, doors[0]), accessBytes(doors[1]));
      manifest.access.buildings = doors[1].buildings.length;
    }
    manifest.counts.buildings = count + added.length;
    manifest.infill = { from: count, joined: own.flatMap((b, i) => (joined.has(b) ? [[i, b.kind]] : [])) };
    seal(dir, manifest, v => Buffer.from(`${JSON.stringify(v)}\n`));
  }
  const cut = added.filter(b => !survey.some(q => Math.abs(q.x - b.x) < 0.01 && Math.abs(q.z - b.z) < 0.01)).length;
  console.log(`${folder}: the survey has ${survey.length} buildings, the folder had ${count}; ${added.length} added (${cut} cut back from a road or a neighbour), ${joined.size} of its own joined to one of them, left out: ${JSON.stringify(left)}`);
  return added;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const game = loadGame(undefined, []), gpkg = new GeoPackage(SOURCE);
  const StandsData = new Function(`${fs.readFileSync(path.join(ROOT, 'js/world/stands-data.js'), 'utf8')}\nreturn StandsData;`)();
  const WorldSights = game.WorldSights || new Function('THREE', `${fs.readFileSync(path.join(ROOT, 'js/world/sights.js'), 'utf8')}\nreturn WorldSights;`)(game.THREE);
  for (const folder of process.argv.length > 2 ? process.argv.slice(2) : fs.readdirSync(path.join(ROOT, 'worlds')).sort()) infill(folder, gpkg, { WorldSights, StandsData, Scenery: game.Scenery });
  gpkg.close();
}
