// Draws the two arms of a hairpin of a built world folder's ride apart, with no import: where the map lays them so near
// each other that the upper one's wall stands on the lower one's edge (the Furka's first hairpin down to Hospental, 7 m
// apart at their middles and 7 m wide).
//
//   node tools/world/spread.mjs <folder> <edge id> <sample>-<sample> <sample>-<sample> <metres between the middles>
//
// Both arms move by half, eased along the road, and the bend between them is drawn in by as much as keeps the road's
// length: every distance along the ride, the stage's records and its gates stay. Heights and widths stay too.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeWorld, encodeFiles } from './encode.mjs';
import { seal } from './tour.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const json = v => Buffer.from(`${JSON.stringify(v)}\n`);
const EASE = 7;
const lengthOf = (x, z) => { let l = 0; for (let i = 0; i + 1 < x.length; i++) l += Math.hypot(x[i + 1] - x[i], z[i + 1] - z[i]); return l; };
const least = (x, z, [a, b], [c, d]) => { let m = Infinity; for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) m = Math.min(m, Math.hypot(x[i] - x[j], z[i] - z[j])); return m; };
// The tightest bend's radius over samples a to b
export const radius = (x, z, a, b) => {
  let r = Infinity;
  for (let i = a + 2; i <= b - 2; i++) {
    const [p, q, s] = [i - 2, i, i + 2].map(k => [x[k], z[k]]), l = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1]);
    const area = Math.abs((q[0] - p[0]) * (s[1] - p[1]) - (s[0] - p[0]) * (q[1] - p[1]));
    if (area > 1e-6) r = Math.min(r, l(p, q) * l(q, s) * l(p, s) / (2 * area));
  }
  return r;
};

export function spread(e, one, two, metres) {
  const X = Float64Array.from(e.x), Z = Float64Array.from(e.z), n = X.length, was = lengthOf(X, Z);
  let x = X, z = Z;
  for (let round = 0; round < 40 && least(x, z, one, two) < metres - 0.02; round++) {
    const dx = new Float64Array(n), dz = new Float64Array(n);
    for (const [arm, other] of [[one, two], [two, one]]) for (let i = arm[0]; i <= arm[1]; i++) {
      let best = Infinity, k = other[0];
      for (let j = other[0]; j <= other[1]; j++) { const d = Math.hypot(x[i] - x[j], z[i] - z[j]); if (d < best) { best = d; k = j; } }
      const by = Math.max(0, metres - best) / 2;
      dx[i] = (x[i] - x[k]) / best * by; dz[i] = (z[i] - z[k]) / best * by;
    }
    const nx = Float64Array.from(x), nz = Float64Array.from(z);
    for (let i = 1; i + 1 < n; i++) {
      let w = 0, sx = 0, sz = 0;
      for (let k = -EASE; k <= EASE; k++) { const j = i + k, u = (1 + Math.cos(Math.PI * k / (EASE + 1))) / 2; w += u; if (j >= 0 && j < n) { sx += dx[j] * u; sz += dz[j] * u; } }
      // (the edge's ends are other edges' too)
      const end = Math.min(1, Math.min(i, n - 1 - i) / EASE);
      nx[i] += sx / w * end; nz[i] += sz / w * end;
    }
    x = nx; z = nz;
  }
  // The bend drawn towards the neck, most at its middle, until the road is as long as it was
  const [a, b] = one[0] < two[0] ? [one[1], two[0]] : [two[1], one[0]], m = Math.round((a + b) / 2);
  const ax = (x[a] + x[b]) / 2 - x[m], az = (z[a] + z[b]) / 2 - z[m], al = Math.hypot(ax, az);
  const drawn = by => [x, z].map((v, k) => v.map((p, i) => i > a && i < b ? p + (k ? az : ax) / al * by * (1 - Math.cos(2 * Math.PI * (i - a) / (b - a))) / 2 : p));
  let lo = -6, hi = 6;
  for (let k = 0; k < 50; k++) { const mid = (lo + hi) / 2, [px, pz] = drawn(mid); if (lengthOf(px, pz) > was) lo = mid; else hi = mid; }
  [x, z] = drawn(lo);
  const report = { apart: [least(X, Z, one, two), least(x, z, one, two)], length: [was, lengthOf(x, z)], radius: [radius(X, Z, a - 10, b + 10), radius(x, z, a - 10, b + 10)], bend: lo, most: Math.max(...x.map((v, i) => Math.hypot(v - X[i], z[i] - Z[i]))) };
  for (let i = 0; i < n; i++) { e.x[i] = x[i]; e.z[i] = z[i]; }
  for (let i = 0; i < n; i++) { const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1); e.heading[i] = Math.atan2(x[q] - x[p], z[q] - z[p]); }
  return report;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , folder, id, one, two, metres] = process.argv, dir = path.join(ROOT, folder), world = decodeWorld(dir), { manifest, ride, edges } = world;
  const range = t => t.split('-').map(Number);
  console.log(JSON.stringify(spread(edges[id], range(one), range(two), Number(metres))));
  if (process.env.DRY) process.exit(0);
  const files = encodeFiles({ ...manifest, ...world, ride: ride.path, stages: [], stations: [] });
  for (const [p, buf] of files) if (/^graph\//.test(p) && !fs.readFileSync(path.join(dir, p)).equals(buf)) { fs.writeFileSync(path.join(dir, p), buf); console.log(p); }
  manifest.chunks = JSON.parse(files.get('manifest.json')).chunks;
  seal(dir, manifest, json);
}
