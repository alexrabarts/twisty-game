// Lays a stretch of a folder's whole rail lines (assets/rail/<folder>.json) anew, in place: the samples from one to
// another of one piece on a line drawn by hand through a few points, everything else as it stands. For a place where the
// importer had pushed a track off a side road into the ride and laid it as a level crossing that no road crosses.
//
//   node tools/world/railline.mjs <folder> <piece> <first sample> <last sample> <x,z,y> <x,z,y> ...
//
// The points are what the line passes through between the two samples, which stay where they are; the flags of the
// samples between lose `crossing` and `bridge`, and keep the rest.
import fs from 'node:fs';
import { RAIL_FLAG } from './rail.mjs';

const undelta = vs => { let v = 0; return vs.map(d => (v += d)); };
const delta = vs => vs.map((v, i) => v - (i ? vs[i - 1] : 0));

// `count` + 1 points spaced evenly along a centripetal curve through `points` ([x, z, y])
export function layLine(points, count) {
  const at = k => points[Math.max(0, Math.min(points.length - 1, k))], fine = [];
  for (let k = 0; k + 1 < points.length; k++) for (let m = 0; m < 40; m++) {
    const t = m / 40, p = [at(k - 1), at(k), at(k + 1), at(k + 2)];
    fine.push([0, 1, 2].map(c => 0.5 * (2 * p[1][c] + (p[2][c] - p[0][c]) * t + (2 * p[0][c] - 5 * p[1][c] + 4 * p[2][c] - p[3][c]) * t * t + (3 * p[1][c] - p[0][c] - 3 * p[2][c] + p[3][c]) * t ** 3)));
  }
  fine.push(points.at(-1));
  const s = [0];
  for (let k = 1; k < fine.length; k++) s.push(s[k - 1] + Math.hypot(fine[k][0] - fine[k - 1][0], fine[k][1] - fine[k - 1][1]));
  const out = [];
  for (let k = 0, i = 0; k <= count; k++) {
    const want = (s.at(-1) * k) / count;
    while (i < s.length - 2 && s[i + 1] < want) i++;
    const t = Math.min(1, (want - s[i]) / (s[i + 1] - s[i] || 1));
    out.push([0, 1, 2].map(c => fine[i][c] + (fine[i + 1][c] - fine[i][c]) * t));
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [folder, piece, first, last, ...through] = process.argv.slice(2), a = Number(first), b = Number(last);
  const file = `assets/rail/${folder}.json`, text = fs.readFileSync(file, 'utf8'), rail = JSON.parse(text);
  const pc = rail.pieces.find(p => p.id === Number(piece));
  if (!pc || !(b > a + 1) || b >= pc.x.length || !through.length) throw new Error('usage: railline.mjs <folder> <piece> <first> <last> <x,z,y> ...');
  const x = undelta(pc.x), z = undelta(pc.z), y = undelta(pc.y), own = k => [x[k] / 100, z[k] / 100, y[k] / 100];
  const line = layLine([own(a), ...through.map(p => p.split(',').map(Number)), own(b)], b - a);
  let moved = 0;
  for (let k = a + 1; k < b; k++) {
    const [nx, nz, ny] = line[k - a];
    moved = Math.max(moved, Math.hypot(nx - x[k] / 100, nz - z[k] / 100));
    x[k] = Math.round(nx * 100); z[k] = Math.round(nz * 100); y[k] = Math.round(ny * 100);
    pc.f[k] &= ~(RAIL_FLAG.crossing | RAIL_FLAG.bridge);
  }
  pc.x = delta(x); pc.z = delta(z); pc.y = delta(y);
  fs.writeFileSync(file, JSON.stringify(rail) + (text.endsWith('\n') ? '\n' : ''));
  console.log(`${file}: piece ${piece}, samples ${a + 1} to ${b - 1} laid anew, ${moved.toFixed(1)} m at the most`);
}
