// The lakes past the detailed tiles: assets/farlakes/<folder>.json, which js/world/farlakes.js draws. The far land knows
// forest, rock and ice alone, so the rest of a lake was a meadow. The world folders are not touched.
//
//   node tools/world/farlakes.mjs [--gpkg <file>] [folder ...]      (every folder when none is named)
//
// { credit, lakes: [{ y, p: [shore, island, ...] }] }: y the lake's level (m), each ring its points as x, z in whole
// metres, each after the first as steps from the one before, not closed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GeoPackage } from './gpkg.mjs';
import { resolveCacheDir, findGpkg } from './cache.mjs';
import { CREDIT, ringsOf, thin } from '../streams/extract.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FOLDERS = ['world', 'airolo', 'gotthard', 'susten', 'haslital', 'furka', 'medel', 'oberland', 'grindelwald', 'scheidegg', 'trail'];
// Metres past the outermost tiles that are read; the least lake and island (km2); how far a shore may lie from its points
export const RULE = Object.freeze({ pastM: 14000, lakeKm2: 0.01, isleKm2: 0.004, lineM: 6 });

const areaOf = p => Math.abs(p.reduce((sum, a, i) => { const b = p[(i + 1) % p.length]; return sum + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2e6;
export function pack(ring) {
  // (thinned in two halves: a closed line has no two ends to measure from)
  const half = ring.length >> 1, open = ring.slice(0, -1).map(p => [p[0], p[1], 0]);
  const keep = [...thin(open.slice(0, half + 1), RULE.lineM), ...thin(open.slice(half), RULE.lineM).slice(1).map(k => k + half)];
  const out = [];
  let was = [0, 0];
  for (const k of keep) {
    const q = [Math.round(open[k][0]), Math.round(open[k][1])];
    if (out.length && q[0] === was[0] && q[1] === was[1]) continue;
    out.push(q[0] - was[0], q[1] - was[1]);
    was = q;
  }
  return out;
}

export function lakesOf(gpkg, manifest) {
  const { e0, n0 } = manifest.origin, m = manifest.tiles.sizeM, tx = manifest.tiles.height.map(t => t[0]), tz = manifest.tiles.height.map(t => t[1]), more = RULE.pastM;
  const box = [e0 + Math.min(...tx) * m - more, n0 - (Math.max(...tz) + 1) * m - more, e0 + (Math.max(...tx) + 1) * m + more, n0 - Math.min(...tz) * m + more];
  const local = p => [p[0] - e0, n0 - p[1], p[2]];
  const lakes = gpkg.query('tlm_bb_bodenbedeckung', box, { columns: 't.uuid, t.geom, t.objektart', where: "t.objektart = 'Stehende Gewaesser'" })
    .flatMap(row => ringsOf(row, local)).filter(r => r.km2 >= RULE.lakeKm2).sort((a, b) => b.km2 - a.km2);
  return {
    credit: CREDIT,
    lakes: lakes.map(({ lines: [shore, ...isles] }) => {
      const ys = shore.map(p => p[2]).sort((a, b) => a - b);
      return { y: Math.round(ys[ys.length >> 1] * 100) / 100, p: [shore, ...isles.filter(r => areaOf(r) >= RULE.isleKm2)].map(pack).filter(r => r.length >= 6) };
    }).filter(l => l.p.length)
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), at = args.indexOf('--gpkg');
  const gpkg = new GeoPackage(at >= 0 ? args.splice(at, 2)[1] : findGpkg(path.join(resolveCacheDir(), 'tlm')));
  for (const folder of args.length ? args : FOLDERS) {
    const dir = folder === 'world' ? 'world' : `worlds/${folder}`, made = lakesOf(gpkg, JSON.parse(fs.readFileSync(path.join(ROOT, dir, 'manifest.json'), 'utf8'))), file = path.join(ROOT, 'assets/farlakes', `${folder}.json`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(made).replace(/\{"y"/g, '\n{"y"')}\n`);
    console.log(`${folder}: ${made.lakes.length} lakes, the largest at ${made.lakes[0] && made.lakes[0].y} m, ${fs.statSync(file).size} bytes`);
  }
  gpkg.close();
}
