// Moves a side road of a built world folder off the ride it runs beside, with no import: where the map lays the two so
// near each other that no wall fits between them (Räterichsboden's crest road, 3 m over the ride and 0.0 m clear of it).
//
//   node tools/world/aside.mjs <folder> <edge id> <first sample>:<metres clear>[,...]
//
// Each sample named, and those between by the share of the way, stands at least so far clear of the ride's carriageway,
// edge to edge; the samples outside them, the heights and the widths stay.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeWorld, encodeFiles } from './encode.mjs';
import { rideSamples } from './stations.mjs';
import { seal } from './tour.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const json = v => Buffer.from(`${JSON.stringify(v)}\n`);

// How far each sample of `e` moved (m); `ride` the ride's samples {x, z, width}
export function aside(e, ride, marks) {
  const moved = [];
  for (let i = marks[0][0]; i <= marks[marks.length - 1][0]; i++) {
    const k = Math.max(0, marks.findIndex((m, j) => j + 1 < marks.length && i <= marks[j + 1][0])), [i0, c0] = marks[k], [i1, c1] = marks[k + 1];
    const clear = c0 + (c1 - c0) * (i - i0) / (i1 - i0);
    let best = Infinity, dx = 0, dz = 0, half = 0;
    for (let q = 0; q + 1 < ride.x.length; q++) {
      const ax = ride.x[q], az = ride.z[q], bx = ride.x[q + 1] - ax, bz = ride.z[q + 1] - az, l = bx * bx + bz * bz;
      const t = l ? Math.max(0, Math.min(1, ((e.x[i] - ax) * bx + (e.z[i] - az) * bz) / l)) : 0, x = e.x[i] - ax - bx * t, z = e.z[i] - az - bz * t, d = Math.hypot(x, z);
      if (d < best) { best = d; dx = x / (d || 1); dz = z / (d || 1); half = (ride.width[q] + (ride.width[q + 1] - ride.width[q]) * t) / 2; }
    }
    const by = Math.max(0, half + clear + e.width[i] / 2 - best);
    moved.push([i, Math.round(by * 100) / 100]);
    e.x[i] += dx * by; e.z[i] += dz * by;
  }
  const n = e.x.length;
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); e.heading[i] = Math.atan2(e.x[b] - e.x[a], e.z[b] - e.z[a]); }
  e.length = 0;
  for (let i = 0; i + 1 < n; i++) e.length += Math.hypot(e.x[i + 1] - e.x[i], e.z[i + 1] - e.z[i]);
  return moved;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , folder, id, list] = process.argv, dir = path.join(ROOT, folder), world = decodeWorld(dir), { manifest, ride, edges } = world;
  if (edges[id].onRide) throw new Error(`edge ${id} is on the ride`);
  console.log(JSON.stringify(aside(edges[id], rideSamples(edges, ride.path), list.split(',').map(m => m.split(':').map(Number)))));
  const files = encodeFiles({ ...manifest, ...world, ride: ride.path, stages: [], stations: [] });
  for (const [p, buf] of files) if (/^graph\//.test(p) && !fs.readFileSync(path.join(dir, p)).equals(buf)) { fs.writeFileSync(path.join(dir, p), buf); console.log(p); }
  manifest.chunks = JSON.parse(files.get('manifest.json')).chunks;
  seal(dir, manifest, json);
}
