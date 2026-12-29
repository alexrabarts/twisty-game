// Moves one stop of a built world folder to the place route.json now names for it, with no import: the stop, the
// timing line and the checkpoints of the two stages that meet at it, their board rows, and the folder's seals. No
// height, road or cover file is read again or changed (the game holds the land under a stop's area itself,
// StopArea.pits), so the stop must lie on ground that is near level already.
//
//   node tools/world/movestop.mjs <folder> <stage id> [start]        e.g. worlds/haslital gadmen-innertkirchen
//
// It moves the stop at the stage's end, or with `start` the one at the start of the folder's first stage (its timing
// line then stands at the new turn-in). The stage's `stops.end` (or `stops.start`) in route.json gives the place: its coordinate, or its own `ring` ([[e, n], ...], LV95) for
// an area the map does not hold as a car park (a hotel's forecourt), with `row`, the part of it the bikes stand in,
// and `turnIn`, the point the riders leave the road at. Safe to run again: it gives the same bytes.
// Houses under a place modelled from the photos (js/world/sights.js) are left out: run access.mjs after for the ways.
// A folder with a derived stage (tour.mjs) loses it here: run tour.mjs after.
// Raise both stages' version in tools/world/boards.json and WorldTour.BOARDS first: their timed ride changes.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeWorld, BUILDING_BYTES } from './encode.mjs';
import { rideSamples, placeStations } from './stations.mjs';
import { stageFloors } from './floors.mjs';
import { findStops, handArea } from './stops.mjs';
import { seal } from './tour.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const json = v => Buffer.from(`${JSON.stringify(v)}\n`);
const read = file => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
const r2 = v => Math.round(v * 100) / 100;

// The land of the folder's own full-detail tiles, between their points
export function landAt(world) {
  const { sizeM, cellM } = world.manifest.tiles, n = sizeM / cellM + 1;
  return (x, z) => {
    const i = Math.floor(x / sizeM), j = Math.floor(z / sizeM), tile = world.tiles.get(`${i},${j}`);
    if (!tile) return NaN;
    const h = tile.heights || tile, u = (x - i * sizeM) / cellM, v = (z - j * sizeM) / cellM;
    const a = Math.min(n - 2, Math.floor(u)), b = Math.min(n - 2, Math.floor(v)), p = u - a, q = v - b;
    return (h[b * n + a] * (1 - p) + h[b * n + a + 1] * p) * (1 - q) + (h[(b + 1) * n + a] * (1 - p) + h[(b + 1) * n + a + 1] * p) * q;
  };
}

// Leaves out of the folder's houses those a place modelled from the photos stands on (js/world/sights.js plots): the
// house would be drawn twice. access.mjs must run after, for the ways to the houses left
export function dropBuilt(dir, manifest) {
  const source = fs.readFileSync(path.join(ROOT, 'js', 'world', 'sights.js'), 'utf8');
  const sights = new Function('module', `${source}\nreturn WorldSights;`)(undefined);
  const plots = manifest.stages.flatMap(s => sights.plotsOf(s.id)), file = path.join(dir, 'buildings.bin'), bytes = fs.readFileSync(file), kept = [];
  for (let o = 0; o < bytes.length; o += BUILDING_BYTES) {
    const x = bytes.readInt32LE(o) / 1000, z = bytes.readInt32LE(o + 4) / 1000;
    if (!plots.some(r => { const dx = x - r.x, dz = z - r.z, sin = Math.sin(r.heading), cos = Math.cos(r.heading); return Math.abs(dx * sin + dz * cos) <= r.along / 2 && Math.abs(dx * cos - dz * sin) <= r.across / 2; })) kept.push(bytes.subarray(o, o + BUILDING_BYTES));
  }
  const dropped = bytes.length / BUILDING_BYTES - kept.length;
  if (dropped) fs.writeFileSync(file, Buffer.concat(kept));
  manifest.counts.buildings = kept.length;
  return dropped;
}

export function moveStop(folder, id, at = 'end') {
  const dir = path.join(ROOT, folder), world = decodeWorld(dir), { manifest, ride, edges } = world;
  manifest.stages = manifest.stages.filter(s => !s.base);
  const k = manifest.stages.findIndex(s => s.id === id), def = read('tools/world/route.json').slices[id].stops[at];
  if (at === 'start' && k !== 0) throw new Error(`${id}: only the folder's first stage has a start stop of its own`);
  const { e0, n0 } = manifest.origin, local = ([e, n]) => [r2(e - e0), r2(n0 - n)];
  const [x, z] = local([def.e, def.n]);
  if (!def.ring) throw new Error(`${id}: the stop needs its own ring in route.json (the map's areas are only read by an import)`);
  const samples = rideSamples(edges, ride.path);
  const bounds = manifest.stages.map(({ id: name, from, to }) => ({ id: name, from, to }));
  // The old line first goes to the ride's nearest place to the stop: findStops looks for the way in from the line, and a
  // stop may move kilometres (legs 3 and 4 from Göschenen to Wassen)
  let near = 0;
  for (let i = 1; i < samples.s.length; i++) if (Math.hypot(samples.x[i] - x, samples.z[i] - z) < Math.hypot(samples.x[near] - x, samples.z[near] - z)) near = i;
  if (at === 'end') { bounds[k].to = samples.s[near]; if (bounds[k + 1]) bounds[k + 1].from = samples.s[near]; }
  const { e, n, ...rest } = def;
  const [stop] = findStops({ stopDefs: [{ ...rest, ...handArea(def, local), stage: k, at, x, z }], samples, edges, ride: ride.path, areas: [], bounds, demAt: landAt(world) });
  if (at === 'start') bounds[0].from = r2(stop.s);
  // (a folder imported with no stop at its start gets one here)
  if (at === 'start' && !manifest.stops.some(s => s.id === stop.id)) manifest.stops.unshift(stop);
  else manifest.stops = manifest.stops.map(s => (s.id === stop.id ? stop : s));

  const mapped = manifest.places.filter(p => p.source === 'map');
  const placed = placeStations(samples, bounds, world.junctions.flatMap(j => j.passes.map(p => p.sIn)), { spacingM: manifest.stationSpacingM, places: mapped });
  const stations = [], versions = read('tools/world/boards.json'), rows = {};
  manifest.stages = manifest.stages.map((stage, i) => {
    const picks = placed.perStage[i].s;
    const ids = picks.map((s, j) => {
      const last = stations.at(-1);
      if (last && Math.abs(last.s - s) < 0.01) return last.id;
      stations.push({ id: stations.length, s: r2(s), stage: stage.id, kind: !i && !j ? 'start' : j === picks.length - 1 && i === bounds.length - 1 ? 'end' : !j || j === picks.length - 1 ? 'boundary' : 'gate' });
      return stations.length - 1;
    });
    const length = r2(bounds[i].to - bounds[i].from);
    if (i === k || (at === 'end' && i === k + 1)) rows[`world-${stage.id}-v${versions[stage.id]?.version ?? 1}`] = { kind: 'stage', gates: picks.length - 2, metres: Math.round(length), ...stageFloors(samples, picks) };
    return { ...stage, from: bounds[i].from, to: bounds[i].to, length, gates: picks.length - 2, stations: ids };
  });
  manifest.stationCount = stations.length;
  fs.writeFileSync(path.join(dir, 'ride.json'), json({ ...ride, stages: ride.stages.map(s => { const m = manifest.stages.find(t => t.id === s.id); return { ...s, from: m.from, to: m.to }; }), stations }));
  const built = dropBuilt(dir, manifest);
  seal(dir, manifest, json);

  // A changed course is a new board, and the old board's row goes with it (writeCourses)
  const file = path.join(ROOT, 'functions', 'world-courses.json');
  const moved = Object.keys(rows).map(id => id.replace(/\d+$/, ''));
  const kept = Object.entries(JSON.parse(fs.readFileSync(file, 'utf8'))).filter(([id]) => !moved.includes(id.replace(/\d+$/, '')));
  const courses = { ...Object.fromEntries(kept), ...rows };
  fs.writeFileSync(file, `${JSON.stringify(Object.fromEntries(Object.entries(courses).sort((a, b) => (a[0] < b[0] ? -1 : 1))), null, 2)}\n`);
  return { stop, stages: manifest.stages, rows, dropped: placed.dropped, built };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { stop, stages, rows, dropped, built } = moveStop(process.argv[2], process.argv[3], process.argv[4]);
  console.log(JSON.stringify({ stop, stages: stages.map(s => [s.id, s.from, s.to, s.stations]), rows, dropped, built }, null, 1));
}
