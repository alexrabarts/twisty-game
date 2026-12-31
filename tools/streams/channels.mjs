// The bed of every drawn stream made to run downhill, for each world folder, into its assets/streams/<folder>.json as
// `land`: the land's nodes that change, { "<tx>,<tz>": { k: [index steps], h: [centimetres] } } (Streams.channel lays them
// on a height tile as it is decoded). The land has a node every 8 m, so a brook's narrow bed is not in it: its water,
// laid on the land, climbed every hump between two nodes (the Aare by Räterichsboden). Run it after extract.mjs:
//
//   node tools/streams/channels.mjs [--only <folder>]
//
// The map's own heights of the water are the bed: they fall all the way (levels sees to it), and in a gorge narrower
// than 8 m they are the only trace of it. The nodes round a run move as little as they may to meet them: humps come
// down, hollows come up a little. A node that something stands on or beside
// stays: a road's, a lake's, a way's, a railway's, a house's.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeWorld } from '../world/encode.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TILE_M = 512, CELL_M = 8, SIDE = 65;

//   stepM    the run is read this often (m)
//   mostM    the land over the water comes down at most this far: more is a tunnel, and the water runs under it
//   fillM    a hollow comes up this much at most
//   fallM    the least fall over a metre of stream
//   roadM, wayM, railM, houseM  how near a road's edge, a way, a track or a house a node stays as it is
//   sideM, sideMostM  within the first of a road's edge a node moves no more than the second: its verge and walls follow
//   dryM     where the land that has to stay is this far over the water, the water runs under it (Streams.decode, `under`)
//   riverM, riverDryM  a river this wide is not hidden for less than the second: a gap in it shows more than a rise
export const RULE = Object.freeze({ stepM: 2, mostM: 14, fillM: 1.2, fallM: 0.002, roadM: 3, sideM: 12, sideMostM: 2, wayM: 5, railM: 10, houseM: 6, dryM: 0.4, riverM: 4, riverDryM: 3, passes: 160 });

// The nearest list to `h` (least squares, `w` the weights) that never rises: neighbours that do are given their mean
export function levels(h, w = null) {
  const v = [], n = [], c = [];
  h.forEach((value, i) => {
    v.push(value); n.push(w ? w[i] : 1); c.push(1);
    while (v.length > 1 && v[v.length - 2] < v[v.length - 1]) {
      const b = v.pop(), m = n.pop(), k = c.pop(), last = v.length - 1;
      v[last] = (v[last] * n[last] + b * m) / (n[last] + m); n[last] += m; c[last] += k;
    }
  });
  return v.flatMap((value, i) => Array(c[i]).fill(value));
}

// Sorted rows as spans [first, last]
export function spans(rows) {
  const out = [];
  for (const row of rows) { const last = out[out.length - 1]; if (last && row <= last[1] + 1) last[1] = row; else out.push([row, row]); }
  return out;
}

const undelta = vs => { let v = 0; return vs.map(d => (v += d) / 100); };

export function channels(folder) {
  const dir = path.join(ROOT, folder), base = path.basename(folder), file = path.join(ROOT, 'assets/streams', `${base}.json`), json = JSON.parse(fs.readFileSync(file, 'utf8'));
  const world = decodeWorld(dir), read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
  const Streams = new Function('WorldData', `${fs.readFileSync(path.join(ROOT, 'js/world/streams.js'), 'utf8')};return Streams;`)({ TILE_M });
  const runs = Streams.lateSummer(Streams.decode(json));

  // The nodes by their place in the 8 m grid: the tile's heights with the ways' cuts in them
  const height = new Map(), fixed = new Set(), shy = new Set(), id = (i, j) => (i + 100000) * 1000000 + j + 100000;
  const cuts = new Map(), dirWays = path.join(dir, 'access'), ways = fs.existsSync(dirWays) ? fs.readdirSync(dirWays) : [];
  for (const f of ways.filter(f => /^land-/.test(f))) for (const [key, m] of Object.entries(read(path.join(dirWays, f)).land || {})) cuts.set(key, m);
  for (const [key, t] of world.tiles) {
    const [tx, tz] = key.split(',').map(Number), h = Float64Array.from(t.heights), cut = cuts.get(key);
    if (cut) for (let i = 0, k = 0; i < cut.k.length; i++) { k += cut.k[i]; h[k] = Math.min(h[k], cut.h[i] / 100); fixed.add(id(tx * 64 + (k % SIDE), tz * 64 + Math.floor(k / SIDE))); }
    for (let k = 0; k < h.length; k++) {
      const node = id(tx * 64 + (k % SIDE), tz * 64 + Math.floor(k / SIDE));
      height.set(node, h[k]);
      if (t.zones[k] !== 0) fixed.add(node);
    }
  }
  const hold = (x, z, r, set = fixed) => { for (let i = Math.ceil((x - r) / CELL_M); i <= (x + r) / CELL_M; i++) for (let j = Math.ceil((z - r) / CELL_M); j <= (z + r) / CELL_M; j++) if (Math.hypot(i * CELL_M - x, j * CELL_M - z) <= r) set.add(id(i, j)); };
  const along = (xs, zs, r, set) => { for (let i = 0; i + 1 < xs.length; i++) { const n = Math.max(1, Math.ceil(Math.hypot(xs[i + 1] - xs[i], zs[i + 1] - zs[i]) / 4)); for (let q = 0; q <= n; q++) hold(xs[i] + (xs[i + 1] - xs[i]) * q / n, zs[i] + (zs[i + 1] - zs[i]) * q / n, r, set); } };
  for (const e of world.edges) { const half = Math.max(...e.width) / 2; along(e.x, e.z, half + RULE.roadM); along(e.x, e.z, half + RULE.sideM, shy); }
  for (const f of ways.filter(f => /^p-/.test(f))) for (const p of read(path.join(dirWays, f)).paths || []) along(undelta(p.x), undelta(p.z), RULE.wayM);
  const rail = path.join(ROOT, 'assets/rail', `${base}.json`);
  if (fs.existsSync(rail)) for (const p of read(rail).pieces) along(undelta(p.x), undelta(p.z), RULE.railM);
  for (const b of world.buildings) hold(b.x, b.z, Math.hypot(b.w, b.d) / 2 + RULE.houseM);

  // The three nodes and their shares at (x, z), on the land's own triangles, or null off the tiles
  const at = (x, z) => {
    const i = Math.floor(x / CELL_M), j = Math.floor(z / CELL_M), u = x / CELL_M - i, v = z / CELL_M - j;
    const three = u + v <= 1 ? [[i, j, 1 - u - v], [i + 1, j, u], [i, j + 1, v]] : [[i + 1, j + 1, u + v - 1], [i, j + 1, 1 - u], [i + 1, j, 1 - v]];
    const nodes = three.map(([a, b]) => id(a, b));
    return nodes.every(n => height.has(n)) ? { nodes, w: three.map(t => t[2]) } : null;
  };
  const start = new Map(height), y = p => p.nodes.reduce((sum, n, k) => sum + height.get(n) * p.w[k], 0);
  // Each run in pieces between its lakes, and where the land is not held
  const lines = [];
  for (const run of runs) {
    let line = [];
    const end = () => { if (line.length > 3) lines.push(line); line = []; };
    for (let i = 0; i < run.n; i++) {
      const n = i + 1 < run.n ? Math.max(1, Math.ceil(Math.hypot(run.x[i + 1] - run.x[i], run.z[i + 1] - run.z[i]) / RULE.stepM)) : 1;
      for (let q = 0; q < n; q++) {
        const t = q / n, k = Math.min(run.n - 1, i + 1), x = run.x[i] + (run.x[k] - run.x[i]) * t, z = run.z[i] + (run.z[k] - run.z[i]) * t, p = at(x, z);
        if (!p) { end(); continue; }
        p.map = run.y[i] + (run.y[k] - run.y[i]) * t;
        p.d = line.length ? line[line.length - 1].d + Math.hypot(x - line[line.length - 1].x, z - line[line.length - 1].z) : 0;
        p.x = x; p.z = z; p.row = i; p.run = run;
        p.held = p.nodes.reduce((sum, n, k) => sum + (fixed.has(n) ? 0 : p.w[k] * p.w[k]), 0) < 0.05;
        line.push(p);
      }
    }
    end();
  }
  const rises = () => { let most = 0, sum = 0, rows = 0; for (const line of lines) { let low = Infinity; for (const p of line) { const h = y(p); if (p.under) continue; low = Math.min(low, h); rows++; if (h - low > 0.3 && h - p.aim > 0.3) { sum++; most = Math.max(most, h - low); } } } return { rows, climbing: sum, most: Math.round(most * 10) / 10 }; };
  // (a gorge narrower than the nodes: the land there is not the stream's)
  for (const line of lines) {
    const aim = levels(line.map(p => p.map + p.d * RULE.fallM));
    line.forEach((p, i) => { p.aim = aim[i] - p.d * RULE.fallM; p.deep = y(p) - p.aim > RULE.mostM; });
  }
  // (a river wider than the nodes' step: the land inside its banks comes down too, or a corner of it stood in the water)
  const across = [];
  for (const line of lines) line.forEach((p, i) => {
    const w = p.run.width[p.row], a = line[Math.max(0, i - 2)], b = line[Math.min(line.length - 1, i + 2)], l = Math.hypot(b.x - a.x, b.z - a.z);
    if (w < RULE.riverM || p.deep || !l || i % 2) return;
    for (let off = 2; off <= w / 2; off += 2) for (const side of [-off, off]) {
      const q = at(p.x + (b.z - a.z) / l * side, p.z - (b.x - a.x) / l * side);
      if (q) across.push({ ...q, aim: p.aim });
    }
  });
  const lay = (p, down) => {
    const by = p.aim - y(p);
    if (Math.abs(by) < 0.01 || (down && by > 0)) return;
    let all = 0;
    p.nodes.forEach((n, k) => { if (!fixed.has(n)) all += p.w[k] * p.w[k]; });
    if (all < 0.02) return;
    p.nodes.forEach((n, k) => {
      if (fixed.has(n)) return;
      const was = start.get(n), h = height.get(n) + 0.7 * by * p.w[k] / all, most = shy.has(n) ? RULE.sideMostM : RULE.mostM;
      height.set(n, Math.min(was + Math.min(most, RULE.fillM), Math.max(was - most, h)));
    });
  };
  const before = rises();
  for (let pass = 0; pass < RULE.passes; pass++) {
    if (pass < RULE.passes * 0.7) for (const p of across) lay(p, true);
    for (const line of lines) for (const p of line) if (!p.deep && !p.held) lay(p, false);
  }
  const land = {}, cm = v => Math.round(v * 100);
  let moved = 0;
  for (const [key] of [...world.tiles].sort()) {
    const [tx, tz] = key.split(',').map(Number), k = [], h = [];
    let last = 0;
    for (let q = 0; q < SIDE * SIDE; q++) {
      const n = id(tx * 64 + (q % SIDE), tz * 64 + Math.floor(q / SIDE));
      if (Math.abs(height.get(n) - start.get(n)) < 0.05) continue;
      k.push(q - last); h.push(cm(height.get(n))); last = q; moved++;
    }
    if (k.length) land[key] = { k, h };
  }
  if (process.env.AT) { const [X, Z, R] = process.env.AT.split(',').map(Number); lines.forEach((line, l) => line.forEach((p, i) => { if (i % 3 === 0 && Math.hypot(p.x - X, p.z - Z) < R) console.log(l, i, Math.round(p.x), Math.round(p.z), 'map', p.map.toFixed(1), 'was', p.nodes.reduce((v, n, k) => v + start.get(n) * p.w[k], 0).toFixed(1), 'now', y(p).toFixed(1), p.held ? 'held' : '', p.deep ? 'deep' : ''); })); }
  // Where the water still would climb, it runs under what stands there: the rows of the run as it is decoded
  const under = json.runs.map(() => []);
  let open = 0, hidden = 0;
  for (const line of lines) {
    let low = Infinity;
    for (const p of line) {
      const h = y(p), wide = p.run.width[p.row] >= RULE.riverM, over = h - p.aim > (wide ? RULE.riverDryM : RULE.dryM) && h - low > 0.2;
      p.under = over;
      if (!p.deep && !p.held) low = Math.min(low, h);
      open++;
      if (!over) continue;
      hidden++;
      if (process.env.WHERE && wide) console.log('river', Math.round(p.run.width[p.row]), Math.round(p.x), Math.round(p.z), (h - low).toFixed(1), p.held ? 'held' : '', p.deep ? 'deep' : '');
      const list = under[p.run.of], row = p.run.from + p.row;
      if (list[list.length - 1] !== row) list.push(row);
      if (process.env.WHERE && !p.held && !p.deep) console.log(Math.round(p.x), Math.round(p.z), (h - low).toFixed(1));
    }
  }
  const { land: _, ...rest } = json;
  json.runs.forEach((run, i) => { delete run.under; if (under[i].length) run.under = spans(under[i]); });
  fs.writeFileSync(file, `${JSON.stringify({ ...rest, runs: [] }).slice(0, -3)}[\n${json.runs.map(run => JSON.stringify(run)).join(',\n')}],\n"land":${JSON.stringify(land)}}\n`);
  return { folder, before, after: rises(), moved, hiddenShare: Math.round(hidden / open * 1000) / 1000 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
  const list = ['world', 'worlds/airolo', 'worlds/gotthard', 'worlds/susten', 'worlds/haslital', 'worlds/furka', 'worlds/medel', 'worlds/oberland', 'worlds/grindelwald', 'worlds/scheidegg'];
  for (const folder of only ? [only.replace(/\/$/, '')] : list) console.log(JSON.stringify(channels(folder)));
}
