// Takes the ride of a built world folder along another road between two nodes it already passes, with no import: a road
// the map has, straight on, where the import's way went round by the ramps beside it. The roads and the land stay as they
// are; what changes is which roads the ride uses, the junctions between the two nodes, and every distance past them.
//
//   node tools/world/straighten.mjs <folder> <stage id> <from node> <to node> <edge id>[,<edge id>...]
//
// The edges are ridden in the order given. Stops, stations and places keep their place on the ground. Raise the stage's
// version in tools/world/boards.json and WorldTour.BOARDS first (its timed ride changes); after it: ghost-gates.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeWorld, encodeFiles, NODE_FLAG } from './encode.mjs';
import { buildJunctions } from './junctions.mjs';
import { rideSamples } from './stations.mjs';
import { stageFloors } from './floors.mjs';
import { seal } from './tour.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const json = v => Buffer.from(`${JSON.stringify(v)}\n`);
const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;

// The road before the turn is bent towards the way the ride took: the roads from the one before it to the last of the new
// ones are drawn again as one curve between their two ends, as wide as the ride's own, and the side roads at the nodes
// between are eased to them. Heights stay as they are along it
function smooth({ edges, nodes }, before, instead, after) {
  const uses = [before, ...instead], points = [];
  for (const u of uses) {
    const e = edges[u.edgeId], n = e.x.length;
    for (let k = points.length ? 1 : 0; k < n; k++) { const i = u.dir === 1 ? k : n - 1 - k; points.push({ x: e.x[i], z: e.z[i] }); }
  }
  const e = edges[after.edgeId], n = e.x.length, on = i => { const k = after.dir === 1 ? i : n - 1 - i; return { x: e.x[k], z: e.z[k] }; };
  const p = points[0], q = points[points.length - 1], chord = Math.hypot(q.x - p.x, q.z - p.z);
  const way = (a, b) => { const l = Math.hypot(b.x - a.x, b.z - a.z); return { x: (b.x - a.x) / l * chord, z: (b.z - a.z) / l * chord }; };
  const out = way(p, points[2]), into = way(on(0), on(4));
  const at = t => {
    const a = 2 * t ** 3 - 3 * t ** 2 + 1, b = t ** 3 - 2 * t ** 2 + t, c = -2 * t ** 3 + 3 * t ** 2, d = t ** 3 - t ** 2;
    return { x: a * p.x + b * out.x + c * q.x + d * into.x, z: a * p.z + b * out.z + c * q.z + d * into.z };
  };
  const lengths = uses.map(u => edges[u.edgeId].length), all = lengths.reduce((a, b) => a + b, 0), wide = edges[before.edgeId].width[0];
  let run = 0;
  uses.forEach((u, k) => {
    const e = edges[u.edgeId], count = e.x.length;
    for (let j = 0; j < count; j++) {
      const i = u.dir === 1 ? j : count - 1 - j, c = at((run + lengths[k] * j / (count - 1)) / all);
      e.x[i] = c.x; e.z[i] = c.z; e.width[i] = wide;
    }
    run += lengths[k];
    e.length = 0;
    for (let i = 0; i + 1 < count; i++) e.length += Math.hypot(e.x[i + 1] - e.x[i], e.z[i + 1] - e.z[i]);
    for (let i = 0; i < count; i++) { const a = Math.max(0, i - 1), b = Math.min(count - 1, i + 1); e.heading[i] = Math.atan2(e.x[b] - e.x[a], e.z[b] - e.z[a]); }
  });
  const own = new Set(uses.map(u => u.edgeId));
  for (const u of uses.slice(0, -1)) {
    const e = edges[u.edgeId], id = u.dir === 1 ? e.b : e.a, i = u.dir === 1 ? e.x.length - 1 : 0, dx = e.x[i] - nodes[id].x, dz = e.z[i] - nodes[id].z;
    nodes[id].x = e.x[i]; nodes[id].z = e.z[i];
    for (const side of edges) for (const near of [0, 1]) {
      if (own.has(side.id) || (near ? side.b : side.a) !== id) continue;
      const last = side.x.length - 1;
      for (let j = 0; j <= last; j++) { const t = near ? j / last : 1 - j / last; side.x[j] += dx * t; side.z[j] += dz * t; }
    }
  }
}

// The ride's new path, and how a distance of the old ride reads on the new one
export function reroute(world, from, to, ids) {
  const { edges, nodes, ride } = world, uses = ride.path;
  const start = u => (u.dir === 1 ? edges[u.edgeId].a : edges[u.edgeId].b), end = u => (u.dir === 1 ? edges[u.edgeId].b : edges[u.edgeId].a);
  const first = uses.findIndex(u => start(u) === from), last = uses.findIndex((u, i) => i >= first && end(u) === to);
  if (first < 0 || last < 0) throw new Error(`the ride does not go from node ${from} to node ${to}`);
  let at = from;
  const instead = ids.map(edgeId => {
    const e = edges[edgeId];
    if (!e || (e.a !== at && e.b !== at)) throw new Error(`edge ${edgeId} does not leave node ${at}`);
    if (uses.some(u => u.edgeId === edgeId)) throw new Error(`edge ${edgeId} is on the ride already`);
    const dir = e.a === at ? 1 : -1;
    at = dir === 1 ? e.b : e.a;
    return { edgeId, dir };
  });
  if (at !== to) throw new Error(`the edges end at node ${at}, not ${to}`);

  const long = list => list.reduce((sum, u) => sum + edges[u.edgeId].length, 0);
  const left = uses.slice(first, last + 1), s0 = left[0].sStart, s1 = s0 + long(left), was = long([uses[first - 1], ...left]);
  const plain = ({ edgeId, dir }) => ({ edgeId, dir });
  const path_ = [...uses.slice(0, first), ...instead, ...uses.slice(last + 1)].map(plain);

  const on = new Set(path_.map(u => u.edgeId));
  for (const u of left) if (!on.has(u.edgeId)) edges[u.edgeId].onRide = false;
  for (const u of instead) edges[u.edgeId].onRide = true;
  const between = new Set([...left, ...instead].flatMap(u => [edges[u.edgeId].a, edges[u.edgeId].b]));
  smooth(world, uses[first - 1], instead, uses[last + 1]);
  const shift = long([uses[first - 1], ...instead]) - was;
  const passed = new Set(path_.flatMap(u => [edges[u.edgeId].a, edges[u.edgeId].b]));
  for (const n of between) nodes[n].flags = passed.has(n) ? nodes[n].flags | NODE_FLAG.onRide : nodes[n].flags & ~NODE_FLAG.onRide;
  return { path: path_, between, s0, s1, shift, up: s => (!Number.isFinite(s) || s <= s0 ? s : s >= s1 ? r2(s + shift) : r2(s0 + (s - s0) * (s1 + shift - s0) / (s1 - s0))) };
}

export function run(folder, stageId, from, to, ids) {
  const dir = path.join(ROOT, folder), world = decodeWorld(dir), { manifest, ride, nodes, edges } = world;
  const made = reroute(world, from, to, ids), { up } = made;

  // The junctions at the nodes between the two by the importer's rule, with the names they had; the others as they were
  const degree = nodes.map(() => 0);
  for (const e of edges) { degree[e.a]++; degree[e.b]++; }
  const spaced = edges.map(e => ({ ...e, spacing: e.length / Math.max(1, e.x.length - 1) })), was = new Map(world.junctions.map(j => [j.node, j]));
  const junctions = buildJunctions({ nodes, edges: spaced, ride: made.path, degree }).flatMap(row => {
    const old = was.get(row.node);
    if (made.between.has(row.node)) return [{ ...row, name: old?.name ?? row.name ?? null, nearestWaypoint: old?.nearestWaypoint ?? null }];
    return old ? [{ ...old, passes: old.passes.map(p => ({ ...p, sIn: up(p.sIn) })) }] : [];
  });

  const files = encodeFiles({ ...manifest, ...world, ride: made.path, junctions, stages: [], stations: [] });
  for (const f of fs.readdirSync(path.join(dir, 'graph'))) if (/^e-\d+\.bin$/.test(f) && !files.has(`graph/${f}`)) fs.rmSync(path.join(dir, 'graph', f));
  for (const [p, buf] of files) if (/^graph\//.test(p)) fs.writeFileSync(path.join(dir, p), buf);
  const now = JSON.parse(files.get('manifest.json')), rode = JSON.parse(files.get('ride.json'));

  const row = o => ({ ...o, ...('s' in o ? { s: up(o.s) } : {}), ...('s0' in o ? { s0: up(o.s0) } : {}), ...('s1' in o ? { s1: up(o.s1) } : {}) });
  const stages = list => list.map(s => ({ ...s, from: up(s.from), to: up(s.to), ...('length' in s ? { length: r2(up(s.to) - up(s.from)) } : {}) }));
  for (const k of ['stops', 'places', 'structures', 'landmarks', 'passes', 'towns']) if (manifest[k]) manifest[k] = manifest[k].map(row);
  for (const k of ['chunks', 'junctions', 'counts', 'roadClasses']) manifest[k] = now[k];
  if (manifest.limits) manifest.limits.ride = manifest.limits.ride.map(([a, b, v]) => [r1(up(a)), r1(up(b)), v]);
  manifest.stages = stages(manifest.stages);
  const stations = ride.stations.map(row);
  fs.writeFileSync(path.join(dir, 'ride.json'), json({ ...ride, path: rode.path, length: rode.length, stages: stages(ride.stages), stations }));
  seal(dir, manifest, json);

  // A changed course is a new board, and the old board's row goes with it
  const stage = manifest.stages.find(s => s.id === stageId), picks = stage.stations.map(id => stations.find(s => s.id === id).s);
  const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'world', 'boards.json'), 'utf8'))[stageId]?.version ?? 1;
  const file = path.join(ROOT, 'functions', 'world-courses.json'), own = new RegExp(`^world-${stageId}-v\\d+$`);
  const kept = Object.entries(JSON.parse(fs.readFileSync(file, 'utf8'))).filter(([id]) => !own.test(id));
  const course = { kind: 'stage', gates: picks.length - 2, metres: Math.round(stage.length), ...stageFloors(rideSamples(edges, made.path), picks) };
  fs.writeFileSync(file, `${JSON.stringify(Object.fromEntries([...kept, [`world-${stageId}-v${version}`, course]].sort((a, b) => (a[0] < b[0] ? -1 : 1))), null, 2)}\n`);
  return { from: made.s0, to: r2(made.s1), shift: r2(made.shift), junctions: junctions.length, course };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , folder, stage, from, to, ids] = process.argv;
  console.log(JSON.stringify(run(folder, stage, Number(from), Number(to), ids.split(',').map(Number)), null, 1));
}
