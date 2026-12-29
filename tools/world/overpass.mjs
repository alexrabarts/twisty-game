// Where swissTLM3D gives a crossing to the road below (an `Unterfuehrung`) and nothing to the road above, the road above
// stands on a solid bank, and its wall is drawn across the road below. This makes the road above a bridge over the span
// and the road below an open one, in the flags of a built folder's samples, with no import. The land points of the old
// bank that hold grass over the lower road's edge go down to that road. The places are the `overpasses` of structures.json.
//
//   node tools/world/overpass.mjs <folder>        e.g. worlds/oberland; again after an import of that folder
//
// Safe to run again: it gives the same bytes.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeWorld, heightFile } from './encode.mjs';
import { rideSamples } from './stations.mjs';
import { seal } from './tour.mjs';
import { structureRuns } from './import.mjs';
import { FLAG } from './profile.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const SAMPLE_BYTES = 16;
// Two roads at one place are one over the other from this much between them (m)
const APART_M = 3;
// The land lies this far under the lower road, out to this far past its edge (m), read at every STEP_M
const LAND = Object.freeze({ underM: 0.12, pastM: 0.6, stepM: 0.5 });

// Lowers the points of the drawn triangles (split along the 01-10 diagonal, as TerrainMesh draws them) that stand over
// the road's rows `low`; returns what it did and leaves the changed tiles' bytes in `tiles`
function lowerLand(world, dir, low, tiles) {
  const { sizeM, cellM } = world.manifest.tiles, n = sizeM / cellM + 1, done = [];
  for (let k = 0; k + 1 < low.length; k++) {
    const a = low[k], b = low[k + 1];
    if (b.e !== a.e || b.i !== a.i + 1) continue;
    const at = q => ({ x: q.e.x[q.i], z: q.e.z[q.i], y: q.e.y[q.i], w: q.e.width[q.i], h: q.e.heading[q.i] }), p = at(a), r = at(b);
    for (let t = 0; t <= 1; t += 0.25) {
      const half = (p.w + (r.w - p.w) * t) / 2 + LAND.pastM, y = p.y + (r.y - p.y) * t - LAND.underM;
      for (let o = -half; o <= half; o += LAND.stepM) {
        const x = p.x + (r.x - p.x) * t + o * Math.cos(p.h), z = p.z + (r.z - p.z) * t - o * Math.sin(p.h);
        const i = Math.floor(x / sizeM), j = Math.floor(z / sizeM), name = heightFile(i, j);
        const u = (x - i * sizeM) / cellM, v = (z - j * sizeM) / cellM, c = Math.floor(u), d = Math.floor(v), fu = u - c, fv = v - d;
        if (c < 1 || d < 1 || c > n - 3 || d > n - 3) throw new Error('an overpass at a tile edge: lower the neighbour tile too');
        const bytes = tiles.get(name) || fs.readFileSync(path.join(dir, name)), base = bytes.readFloatLE(0);
        const read = q => base + bytes.readInt16LE(4 + q * 2) / 10;
        const n10 = d * n + c + 1, n01 = (d + 1) * n + c, own = fu + fv < 1 ? d * n + c : (d + 1) * n + c + 1;
        const land = fu + fv < 1 ? read(own) * (1 - fu - fv) + read(n10) * fu + read(n01) * fv : read(own) * (fu + fv - 1) + read(n10) * (1 - fv) + read(n01) * (1 - fu);
        if (land <= y + 0.05) continue;
        for (const q of [own, n10, n01]) {
          const to = Math.floor((y - base) * 10), was = bytes.readInt16LE(4 + q * 2);
          if (to < 0) throw new Error('an overpass lower than its tile');
          if (was <= to) continue;
          bytes.writeInt16LE(to, 4 + q * 2);
          tiles.set(name, bytes);
          done.push(`${name}: point ${q % n},${Math.floor(q / n)} ${(base + was / 10).toFixed(1)} to ${(base + to / 10).toFixed(1)}`);
        }
      }
    }
  }
  return done;
}

export function openUnder(folder, places = JSON.parse(fs.readFileSync(path.join(HERE, 'structures.json'), 'utf8')).overpasses) {
  const dir = path.join(ROOT, folder), world = decodeWorld(dir), { manifest, edges } = world, done = [];
  const buffers = manifest.chunks.map(c => fs.readFileSync(path.join(dir, c.file)));
  const tiles = new Map(), roofed = FLAG.tunnel | FLAG.gallery, first = [];
  edges.reduce((sum, e, k) => (first[k] = sum, sum + e.x.length), 0);
  for (const place of places.filter(p => p.folder === folder.replace(/\/$/, ''))) {
    const near = [];
    edges.forEach((e, k) => {
      for (let i = 0; i < e.x.length; i++) {
        const d = Math.hypot(e.x[i] - (place.lv95[0] - manifest.origin.e0), e.z[i] + (place.lv95[1] - manifest.origin.n0));
        if (d <= place.halfM) near.push({ e, k, i, d });
      }
    });
    const least = near.reduce((a, b) => (b.d < a.d ? b : a)).d + 4, ys = near.filter(q => q.d <= least).map(q => q.e.y[q.i]), low = Math.min(...ys), high = Math.max(...ys);
    if (high - low < APART_M) throw new Error(`${place.name}: no two roads one over the other there`);
    for (const { e, k, i } of near) {
      const over = Math.abs(e.y[i] - high) < Math.abs(e.y[i] - low), was = e.flags[i], now = over ? (was & ~roofed) | FLAG.bridge : was & ~roofed;
      if (now === was) continue;
      e.flags[i] = now;
      const at = first[k] + i, c = manifest.chunks.findIndex(chunk => at >= chunk.first && at < chunk.first + chunk.count);
      buffers[c].writeUInt8(now, (at - manifest.chunks[c].first) * SAMPLE_BYTES + 15);
      done.push(`${place.name}: edge ${k} sample ${i} ${was} to ${now}`);
    }
    done.push(...lowerLand(world, dir, near.filter(({ e, i }) => Math.abs(e.y[i] - high) >= Math.abs(e.y[i] - low)), tiles));
  }
  if (!done.length) return done;
  manifest.chunks.forEach((c, k) => fs.writeFileSync(path.join(dir, c.file), buffers[k]));
  for (const [name, bytes] of tiles) fs.writeFileSync(path.join(dir, name), bytes);
  manifest.structures = structureRuns(rideSamples(edges, world.ride.path));
  seal(dir, manifest, v => Buffer.from(`${JSON.stringify(v)}\n`));
  return done;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) { console.error('overpass.mjs <folder>'); process.exit(1); }
  const done = openUnder(process.argv[2]);
  console.log(done.join('\n') || 'nothing to change');
}
