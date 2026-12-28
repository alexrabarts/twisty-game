// Lengthens the ride of a built world folder at its start along road another folder already rides, with no import:
// the neighbour's own shape of that road, the land laid to it, the junctions on it and the houses beside it are taken
// over, and every distance along the ride moves up by the length added.
//
//   node tools/world/leadin.mjs <folder> <neighbour> <uses>      e.g. worlds/gotthard worlds/susten 20
//
// The two rides must start at one node and leave it opposite ways: the neighbour's first <uses> path rows, ridden the
// other way, become the new start. Both folders come from the same map, so each of those roads is in both; they differ
// only where an import widened and smoothed a ride. After it: limits.mjs, rail.mjs and access.mjs for the folder
// (each reads the ride or the houses), movestop.mjs for the stop at the new start, then tour.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeWorld, encodeFiles, NODE_FLAG } from './encode.mjs';
import { boxDistance } from './buildings.mjs';
import { buildJunctions } from './junctions.mjs';
import { seal } from './tour.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const json = v => Buffer.from(`${JSON.stringify(v)}\n`);
const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
// Metres from the added road within which the land is the neighbour's, and its houses are taken
const LAND_M = 45, HOUSES_M = 260;
// The furthest apart one node may lie in the two folders
const MATCH_M = 3;

const flip = e => ({ ...e, x: [...e.x].reverse(), z: [...e.z].reverse(), y: [...e.y].reverse(), width: [...e.width].reverse(), flags: [...e.flags].reverse(), heading: [...e.heading].reverse().map(h => Math.atan2(Math.sin(h + Math.PI), Math.cos(h + Math.PI))) });
const lineDistance = (e, x, z) => {
  let best = Infinity;
  for (let i = 0; i + 1 < e.x.length; i++) {
    const dx = e.x[i + 1] - e.x[i], dz = e.z[i + 1] - e.z[i], run = dx * dx + dz * dz;
    const t = run ? Math.max(0, Math.min(1, ((x - e.x[i]) * dx + (z - e.z[i]) * dz) / run)) : 0;
    best = Math.min(best, Math.hypot(e.x[i] + dx * t - x, e.z[i] + dz * t - z));
  }
  return best;
};

export function leadIn(world, other, uses) {
  const { nodes, edges } = world, lead = other.ride.path.slice(0, uses);
  // The neighbour's node or edge as this folder's: the same place, and between the same places
  // (one to one, the closest pairs first: the ends of a 2 m link are nearer to each other's place than a ride's node is
  // to the side road's node it was drawn from)
  const nodeOf = new Map(), edgeOf = new Map(), pairs = [], used = new Set();
  other.nodes.forEach((n, id) => nodes.forEach((m, k) => { const d = Math.hypot(m.x - n.x, m.z - n.z); if (d <= MATCH_M) pairs.push([d, id, k]); }));
  for (const [, id, k] of pairs.sort((p, q) => p[0] - q[0])) if (!nodeOf.has(id) && !used.has(k)) { nodeOf.set(id, k); used.add(k); }
  const node = id => {
    if (!nodeOf.has(id)) throw new Error(`node ${id} of the neighbour has no match`);
    return nodeOf.get(id);
  };
  const edge = id => {
    if (!edgeOf.has(id)) {
      const e = other.edges[id], ends = [node(e.a), node(e.b)], m = e.x.length >> 1;
      const found = edges.filter(g => (g.a === ends[0] && g.b === ends[1]) || (g.a === ends[1] && g.b === ends[0]))
        .map(g => [lineDistance(g, e.x[m], e.z[m]), g]).sort((p, q) => p[0] - q[0])[0];
      if (!found || found[0] > 3) throw new Error(`edge ${id} of the neighbour (${e.cls}) has no match`);
      edgeOf.set(id, { id: found[1].id, turned: found[1].a !== ends[0] });
    }
    return edgeOf.get(id);
  };

  const wasRide = new Set(world.ride.path.map(u => u.edgeId));
  const added = lead.map(u => ({ use: u, to: edge(u.edgeId) }));
  for (const { to } of added) if (wasRide.has(to.id)) throw new Error(`edge ${to.id} is on the ride already`);
  const path_ = [...added].reverse().map(({ use, to }) => ({ edgeId: to.id, dir: (to.turned ? 1 : -1) * use.dir }));

  // The road's shape, and that of the side roads which leave it: the neighbour's
  const nodeIds = new Set(lead.flatMap(u => [other.edges[u.edgeId].a, other.edges[u.edgeId].b]));
  const onLead = new Set(lead.map(u => u.edgeId));
  // (the node both rides start at stays as it is: this folder's ride is drawn through it already)
  const start = lead[0].dir === 1 ? other.edges[lead[0].edgeId].a : other.edges[lead[0].edgeId].b;
  const taken = [];
  for (const e of other.edges) {
    if (!onLead.has(e.id) && ![e.a, e.b].some(id => nodeIds.has(id) && id !== start)) continue;
    let to;
    try { to = edge(e.id); } catch (error) { if (onLead.has(e.id)) throw error; continue; }
    if (wasRide.has(to.id)) continue;
    const { x, z, y, width, flags, heading, length } = to.turned ? flip(e) : e;
    Object.assign(edges[to.id], { x, z, y, width, flags, heading, length, onRide: onLead.has(e.id) });
    taken.push(edges[to.id]);
  }
  const startNode = node(start);
  for (const id of nodeIds) {
    const k = node(id), n = other.nodes[id];
    if (k !== startNode) Object.assign(nodes[k], { x: n.x, y: n.y, z: n.z });
    nodes[k].flags |= NODE_FLAG.onRide;
  }
  // (a taken side road's far end stays at this folder's node: eased onto it over its own length)
  for (const e of taken) for (const [k, i] of [[e.a, 0], [e.b, e.x.length - 1]]) {
    const n = nodes[k], dx = n.x - e.x[i], dz = n.z - e.z[i], dy = n.y - e.y[i];
    if (Math.hypot(dx, dz, dy) < 0.002) continue;
    const count = e.x.length - 1;
    for (let j = 0; j <= count; j++) { const t = i ? j / count : 1 - j / count; e.x[j] += dx * t; e.z[j] += dz * t; e.y[j] += dy * t; }
  }

  const shift = path_.reduce((s, u) => s + edges[u.edgeId].length, 0);

  // The land: the neighbour's within LAND_M of the added road, where that is nearer than the old ride
  const own = path_.map(u => edges[u.edgeId]), old = [...wasRide].map(id => edges[id]);
  const { sizeM, cellM } = world.manifest.tiles, n = sizeM / cellM + 1;
  let land = 0;
  for (const [key, tile] of world.tiles) {
    const from = other.tiles.get(key), [i, j] = key.split(',').map(Number);
    if (!from || !own.some(e => e.x.some((x, k) => x > i * sizeM - LAND_M && x < (i + 1) * sizeM + LAND_M && e.z[k] > j * sizeM - LAND_M && e.z[k] < (j + 1) * sizeM + LAND_M))) continue;
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      const x = i * sizeM + a * cellM, z = j * sizeM + b * cellM, at = b * n + a;
      const d = Math.min(...taken.map(e => lineDistance(e, x, z)));
      if (d > LAND_M || d > Math.min(...old.slice(0, 12).map(e => lineDistance(e, x, z)))) continue;
      if (Math.abs(tile.heights[at] - from.heights[at]) > 0.05 || tile.zones[at] !== from.zones[at]) land++;
      tile.heights[at] = from.heights[at];
      tile.zones[at] = from.zones[at];
    }
  }

  // The junctions: those on the added road by the importer's rule, with the neighbour's names; the others as they were
  const spaced = edges.map(e => ({ ...e, spacing: e.length / Math.max(1, e.x.length - 1) })), degree = nodes.map(() => 0);
  for (const e of edges) { degree[e.a]++; degree[e.b]++; }
  const ownRide = path_.concat(world.ride.path.map(({ edgeId, dir }) => ({ edgeId, dir })));
  const named = new Map([...other.junctions.map(j => [nodeOf.get(j.node), j]), ...world.junctions.map(j => [j.node, j])]);
  const kept_ = new Map(world.junctions.map(j => [j.node, j])), touched = new Set([...nodeIds].map(node));
  const junctions = buildJunctions({ nodes, edges: spaced, ride: ownRide, degree }).map(row => {
    if (!touched.has(row.node) && kept_.has(row.node)) { const was = kept_.get(row.node); return { ...was, passes: was.passes.map(q => ({ ...q, sIn: r2(q.sIn + shift) })) }; }
    const from = named.get(row.node);
    return { ...row, name: from?.name ?? null, nearestWaypoint: from?.nearestWaypoint ?? null };
  });
  const fresh = junctions.filter(j => touched.has(j.node));

  // The houses: this folder's that keep off the wider road, and the neighbour's beside it that this one has not
  const offRoad = b => !own.some(e => e.x.some((x, k) => boxDistance(b, x, e.z[k]) < e.width[k] / 2 + 0.3));
  const kept = world.buildings.filter(offRoad);
  const near = b => own.some(e => e.x.some((x, k) => k % 3 === 0 && Math.hypot(x - b.x, e.z[k] - b.z) < HOUSES_M));
  const more = other.buildings.filter(b => near(b) && offRoad(b) && !kept.some(q => Math.hypot(q.x - b.x, q.z - b.z) < 3));
  return { shift, path: path_, junctions, buildings: [...kept, ...more], counts: { land, taken: taken.length, junctions: fresh.length, dropped: world.buildings.length - kept.length, houses: more.length } };
}

export function run(folder, neighbour, uses) {
  const dir = path.join(ROOT, folder), world = decodeWorld(dir), other = decodeWorld(path.join(ROOT, neighbour));
  const { manifest, ride } = world;
  const made = leadIn(world, other, uses), up = s => (Number.isFinite(s) ? r2(s + made.shift) : s);
  const files = encodeFiles({ ...manifest, ...world, ride: made.path.concat(ride.path), junctions: made.junctions, buildings: made.buildings, stages: [], stations: [] });

  // Only what changed is written: the roads, the land, the houses and the lists (the far land and the cover stay)
  for (const f of fs.readdirSync(path.join(dir, 'graph'))) if (/^e-\d+\.bin$/.test(f) && !files.has(`graph/${f}`)) fs.rmSync(path.join(dir, 'graph', f));
  for (const [p, buf] of files) if (/^(graph|height)\/|^buildings\.bin$/.test(p)) fs.writeFileSync(path.join(dir, p), buf);
  const now = JSON.parse(files.get('manifest.json')), rode = JSON.parse(files.get('ride.json'));
  const s2 = o => ({ ...o, ...('s' in o ? { s: up(o.s) } : {}), ...('s0' in o ? { s0: up(o.s0), s1: up(o.s1) } : o.s1 !== undefined ? { s1: up(o.s1) } : {}) });
  const stages = list => list.map(s => ({ ...s, from: up(s.from), to: up(s.to) }));
  for (const k of ['stops', 'places', 'structures', 'landmarks', 'passes', 'towns']) if (manifest[k]) manifest[k] = manifest[k].map(s2);
  manifest.places = manifest.places.filter(p => p.stop !== `${manifest.stages[0].id}-start`);
  for (const k of ['chunks', 'junctions', 'counts', 'roadClasses']) manifest[k] = now[k];
  if (manifest.limits) manifest.limits.ride = manifest.limits.ride.map(([a, b, v]) => [r1(a + made.shift), r1(b + made.shift), v]);
  manifest.stages = stages(manifest.stages);
  fs.writeFileSync(path.join(dir, 'ride.json'), json({ ...ride, path: rode.path, length: rode.length, stages: stages(ride.stages), stations: ride.stations.map(s2) }));
  seal(dir, manifest, json);
  return { shift: made.shift, ...made.counts };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(run(process.argv[2], process.argv[3], Number(process.argv[4])));
