// The roads and rivers of the valleys as lines, for the land past the detailed tiles: assets/farlines/<folder>.json, which
// js/world/farlines.js draws. The world folders are not touched.
//
//   node tools/world/farlines.mjs [--gpkg <file>] [folder ...]      (all six folders when none is named)
//
// { credit, roads: [{ w, p }], rivers: [{ w, m, p }] }: w the width (m), m the share of the water off a glacier, p the
// points as x, z in whole metres, each after the first as steps from the one before. A road's tunnels are left out.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GeoPackage } from './gpkg.mjs';
import { resolveCacheDir, findGpkg } from './cache.mjs';
import { CREDIT, RULE as STREAM, bedAt, iceOf, ringsOf, thin, upstream } from '../streams/extract.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FOLDERS = ['world', 'airolo', 'gotthard', 'susten', 'haslital', 'furka', 'medel', 'oberland', 'grindelwald', 'scheidegg', 'trail'];
// Metres past the outermost tiles that are read, and past them again for the water's net; how far a line may lie from its
// points; the least water (km of stream above) and the least width of a river; the shortest line kept
export const RULE = Object.freeze({ pastM: 2500, netM: 5000, lineM: 2, riverKm: 14, riverM: 3, shortM: 60 });
export const ROADS = Object.freeze({ '4m Strasse': 4.5, '6m Strasse': 6.5, '8m Strasse': 8.5, '10m Strasse': 10.5, Autobahn: 11, Autostrasse: 10 });

const long = p => p.slice(1).reduce((sum, q, i) => sum + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
const flat = p => thin(p.map(q => [q[0], q[1], 0]), RULE.lineM).map(k => p[k]);
function pack(points) {
  const out = [];
  let was = [0, 0];
  for (const p of points) { const q = [Math.round(p[0]), Math.round(p[1])]; out.push(q[0] - was[0], q[1] - was[1]); was = q; }
  return out;
}

// Lines of one kind that meet end to end, and at that place with no third, as one
export function joined(lines) {
  const at = p => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)}`, ends = new Map(), used = new Set(), out = [];
  lines.forEach((l, k) => { for (const p of [l.p[0], l.p[l.p.length - 1]]) { const key = at(p); if (!ends.has(key)) ends.set(key, []); ends.get(key).push(k); } });
  const grow = (points, w) => {
    for (;;) {
      const key = at(points[points.length - 1]), list = ends.get(key), k = list.length === 2 ? list.find(q => !used.has(q)) : undefined;
      if (k === undefined || lines[k].w !== w) return points;
      used.add(k);
      points.push(...(at(lines[k].p[0]) === key ? lines[k].p : lines[k].p.slice().reverse()).slice(1));
    }
  };
  lines.forEach((l, k) => {
    if (used.has(k)) return;
    used.add(k);
    out.push({ w: l.w, p: grow(grow(l.p.slice(), l.w).reverse(), l.w) });
  });
  return out;
}

export function linesOf(gpkg, manifest) {
  const { e0, n0 } = manifest.origin, m = manifest.tiles.sizeM, tx = manifest.tiles.height.map(t => t[0]), tz = manifest.tiles.height.map(t => t[1]);
  const box = more => [e0 + Math.min(...tx) * m - more, n0 - (Math.max(...tz) + 1) * m - more, e0 + (Math.max(...tx) + 1) * m + more, n0 - Math.min(...tz) * m + more];
  const local = p => [p[0] - e0, n0 - p[1], p[2]], [x0, z1, x1, z0] = box(RULE.pastM).map((v, i) => (i % 2 ? n0 - v : v - e0)), inside = p => p[0] >= x0 && p[0] <= x1 && p[1] >= z0 && p[1] <= z1;
  const byId = (a, b) => (a.uuid < b.uuid ? -1 : 1);
  const roads = gpkg.query('tlm_strassen_strasse', box(RULE.pastM), { columns: 't.uuid, t.geom, t.objektart, t.kunstbaute' }).sort(byId)
    .filter(r => ROADS[r.objektart] && !/Tunnel|Galerie|Unterfuehrung/.test(r.kunstbaute)).map(r => ({ w: ROADS[r.objektart], p: r.geom.coordinates.map(local) }));
  const wide = box(RULE.pastM + RULE.netM), keyOf = p => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)}`;
  const net = gpkg.query('tlm_gewaesser_fliessgewaesser', wide, { columns: 't.uuid, t.geom, t.objektart, t.verlauf' }).sort(byId)
    .filter(r => /^(Fliessgewaesser|Seeachse|Trockenrinne)$/.test(r.objektart)).map(r => {
      const points = r.geom.coordinates.map(local);
      return { points, a: keyOf(points[0]), b: keyOf(points[points.length - 1]), km: long(points) / 1000, wet: r.objektart === 'Fliessgewaesser' && /^(Oberirdisch|Wasserfall|Bruecke)$/.test(r.verlauf) };
    });
  const ground = gpkg.query('tlm_bb_bodenbedeckung', wide, { columns: 't.geom, t.objektart', where: "t.objektart IN ('Fliessgewaesser', 'Gletscher')" }), rings = kind => ground.filter(r => r.objektart === kind).flatMap(r => ringsOf(r, local));
  const beds = rings('Fliessgewaesser'), up = upstream(net), ice = iceOf(net, rings('Gletscher')), rivers = [];
  net.forEach((l, k) => {
    if (!l.wet || up[k][1] < RULE.riverKm || !l.points.some(inside) || long(l.points) < 5) return;
    const p = flat(l.points), melt = ice[k][1] * STREAM.ice.km, widths = p.map((q, i) => {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return bedAt(beds, q[0], q[1], -(b[1] - a[1]) / d, (b[0] - a[0]) / d);
    }).sort((a, b) => a - b);
    rivers.push({ w: Math.round(Math.max(RULE.riverM, Math.min(24, widths[widths.length >> 1]) * 0.8)), m: Math.round(20 * melt / (melt + up[k][1])) / 20, p: pack(p) });
  });
  return { credit: CREDIT, roads: joined(roads).filter(l => long(l.p) >= RULE.shortM && l.p.some(inside)).map(l => ({ w: l.w, p: pack(flat(l.p)) })), rivers };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), at = args.indexOf('--gpkg');
  const gpkg = new GeoPackage(at >= 0 ? args.splice(at, 2)[1] : findGpkg(path.join(resolveCacheDir(), 'tlm')));
  for (const folder of args.length ? args : FOLDERS) {
    const dir = folder === 'world' ? 'world' : `worlds/${folder}`, made = linesOf(gpkg, JSON.parse(fs.readFileSync(path.join(ROOT, dir, 'manifest.json'), 'utf8'))), file = path.join(ROOT, 'assets/farlines', `${folder}.json`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(made).replace(/\{"w"/g, '\n{"w"')}\n`);
    console.log(`${folder}: ${made.roads.length} roads, ${made.rivers.length} rivers, ${fs.statSync(file).size} bytes`);
  }
  gpkg.close();
}
