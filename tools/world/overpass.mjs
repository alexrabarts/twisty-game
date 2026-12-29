// Where swissTLM3D gives a crossing to the road below (an `Unterfuehrung`) and nothing to the road above, the road above
// stands on a solid bank, and its wall is drawn across the road below. This makes the road above a bridge over the span
// and the road below an open one, in the flags of a built folder's samples, with no import. The land under it is the lower
// road's already. The places are the `overpasses` of structures.json.
//
//   node tools/world/overpass.mjs <folder>        e.g. worlds/oberland; again after an import of that folder
//
// Safe to run again: it gives the same bytes.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeWorld } from './encode.mjs';
import { rideSamples } from './stations.mjs';
import { seal } from './tour.mjs';
import { structureRuns } from './import.mjs';
import { FLAG } from './profile.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const SAMPLE_BYTES = 16;
// Two roads at one place are one over the other from this much between them (m)
const APART_M = 3;

export function openUnder(folder, places = JSON.parse(fs.readFileSync(path.join(HERE, 'structures.json'), 'utf8')).overpasses) {
  const dir = path.join(ROOT, folder), world = decodeWorld(dir), { manifest, edges } = world, done = [];
  const buffers = manifest.chunks.map(c => fs.readFileSync(path.join(dir, c.file)));
  const roofed = FLAG.tunnel | FLAG.gallery, first = [];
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
  }
  if (!done.length) return done;
  manifest.chunks.forEach((c, k) => fs.writeFileSync(path.join(dir, c.file), buffers[k]));
  manifest.structures = structureRuns(rideSamples(edges, world.ride.path));
  seal(dir, manifest, v => Buffer.from(`${JSON.stringify(v)}\n`));
  return done;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) { console.error('overpass.mjs <folder>'); process.exit(1); }
  const done = openUnder(process.argv[2]);
  console.log(done.join('\n') || 'nothing to change');
}
