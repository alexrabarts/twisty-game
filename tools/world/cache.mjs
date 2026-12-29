// Data cache for the world importer. Raw swisstopo data never enters the repo:
// the cache directory is resolved here and refused when it sits inside the repo root.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { wgs84ToLv95 } from './dem.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const TLM_NAME = 'swisstlm3d_2026-02_2056_5728.gpkg.zip';
export const TLM_URL = `https://data.geo.admin.ch/ch.swisstopo.swisstlm3d/swisstlm3d_2026-02/${TLM_NAME}`;
export const TLM_BYTES = 4795840706;
const STAC_ALTI = 'https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissalti3d/items';

function isInside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function resolveCacheDir(env = process.env, repoRoot = REPO_ROOT) {
  const dir = path.resolve(env.TWISTY_WORLD_CACHE || path.join(os.homedir(), 'Library', 'Caches', 'twisty-world'));
  // realpath of the nearest existing ancestor, so a symlink cannot smuggle the cache into the repo
  let probe = dir;
  while (!fs.existsSync(probe)) probe = path.dirname(probe);
  const real = path.join(fs.realpathSync(probe), path.relative(probe, dir));
  if (isInside(real, fs.realpathSync(repoRoot)) || isInside(dir, repoRoot)) {
    throw new Error(`cache directory ${dir} is inside the repo (${repoRoot}); refusing`);
  }
  return dir;
}

async function remoteLength(url) {
  const res = await fetch(url, { method: 'HEAD' });
  if (!res.ok) throw new Error(`HEAD ${url}: ${res.status}`);
  return Number(res.headers.get('content-length'));
}

// Streams url into dest, resuming from the bytes already on disk with a Range request.
export async function downloadResumable(url, dest, expectedBytes, log = () => {}) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const total = expectedBytes ?? await remoteLength(url);
  if (expectedBytes != null) {
    const remote = await remoteLength(url);
    if (remote !== expectedBytes) throw new Error(`${url}: content-length ${remote}, expected ${expectedBytes}`);
  }
  const part = `${dest}.part`;
  if (fs.existsSync(dest) && fs.statSync(dest).size === total) return dest;
  for (let attempt = 0; attempt < 20; attempt++) {
    const have = fs.existsSync(part) ? fs.statSync(part).size : 0;
    if (have === total) break;
    if (have > total) { fs.rmSync(part); continue; }
    try {
      const res = await fetch(url, { headers: have ? { Range: `bytes=${have}-` } : {} });
      if (have && res.status !== 206) { fs.rmSync(part); continue; }
      if (!res.ok) throw new Error(`GET ${url}: ${res.status}`);
      const out = fs.createWriteStream(part, { flags: have ? 'a' : 'w' });
      let written = have, lastLog = Date.now();
      for await (const chunk of res.body) {
        if (!out.write(chunk)) await new Promise(r => out.once('drain', r));
        written += chunk.length;
        if (Date.now() - lastLog > 30000) { log(`${path.basename(dest)} ${(written / 1e6).toFixed(0)}/${(total / 1e6).toFixed(0)} MB`); lastLog = Date.now(); }
      }
      await new Promise((r, j) => out.end(e => (e ? j(e) : r())));
    } catch (err) {
      log(`download interrupted (${err.message}); resuming`);
      await new Promise(r => setTimeout(r, 2000));
    }
  }
  const size = fs.existsSync(part) ? fs.statSync(part).size : 0;
  if (size !== total) throw new Error(`${dest}: got ${size} bytes, expected ${total}`);
  fs.renameSync(part, dest);
  return dest;
}

export async function ensureTlm(cacheDir = resolveCacheDir(), log = console.error) {
  const dir = path.join(cacheDir, 'tlm');
  const zip = path.join(dir, TLM_NAME);
  await downloadResumable(TLM_URL, zip, TLM_BYTES, log);
  const marker = path.join(dir, '.unzipped');
  if (!fs.existsSync(marker)) {
    log('unzipping');
    // ditto fails on this archive (no pkzip signature at the offset it expects); unzip reads it
    const r = spawnSync('unzip', ['-o', '-q', zip, '-d', dir], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error('unzip failed');
    fs.writeFileSync(marker, new Date().toISOString());
  }
  return findGpkg(dir);
}

export function findGpkg(dir) {
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (e.name.endsWith('.gpkg')) return p;
    }
  }
  throw new Error(`no .gpkg under ${dir}`);
}

// The catalogue answers `{"message":"Service Unavailable"}` while it is down: asked again for a while, then said plainly
async function catalogue(url, tries = 3, waitMs = 2000) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url).catch(error => ({ ok: false, status: error.message }));
    const page = res.ok ? await res.json() : null;
    if (Array.isArray(page?.features)) return page;
    if (attempt >= tries) throw new Error(`${url}: no catalogue page (${res.status})`);
    await new Promise(r => setTimeout(r, waitMs * attempt));
  }
}

// Walks the swissALTI3D STAC items for an LV95-derived WGS84 bbox [w,s,e,n], following rel=next.
export async function listAlti3dTiles(bboxWgs84, fetchJson = catalogue) {
  let url = `${STAC_ALTI}?bbox=${bboxWgs84.join(',')}&limit=100`;
  const best = new Map();
  while (url) {
    const page = await fetchJson(url);
    for (const f of page.features) {
      const [, year, key] = f.id.match(/^swissalti3d_(\d{4})_(\d+-\d+)$/) ?? [];
      if (!key) continue;
      const asset = Object.entries(f.assets).find(([n]) => /_2_2056_5728\.tif$/.test(n));
      if (!asset) continue;
      const prev = best.get(key);
      if (!prev || Number(year) > prev.year) best.set(key, { key, year: Number(year), name: asset[0], href: asset[1].href });
    }
    url = page.links.find(l => l.rel === 'next')?.href ?? null;
  }
  return [...best.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
}

// The files stand at fixed addresses, one per flight year and square kilometre, whether the catalogue answers or not:
// while it is down each square of the box is asked for by name, the newest year first
export async function probeAlti3dTiles([w, s, e, n], log = console.error, { years = [2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019], concurrency = 24 } = {}) {
  const corners = [[w, s], [w, n], [e, s], [e, n]].map(([lon, lat]) => wgs84ToLv95(lon, lat));
  const km = (axis, round, pick) => round(pick(...corners.map(c => c[axis])) / 1000);
  const keys = [];
  for (let E = km('e', Math.floor, Math.min); E < km('e', Math.ceil, Math.max); E++) for (let N = km('n', Math.floor, Math.min); N < km('n', Math.ceil, Math.max); N++) keys.push(`${E}-${N}`);
  log(`alti3d: the catalogue is down; asking for ${keys.length} squares by name`);
  const found = [];
  const exists = async href => {
    for (let attempt = 1; ; attempt++) {
      const res = await fetch(href, { method: 'HEAD' }).catch(error => ({ status: error.message }));
      if (res.status === 200 || res.status === 404) return res.status === 200;
      if (attempt >= 5) throw new Error(`HEAD ${href}: ${res.status}`);
      await new Promise(r => setTimeout(r, 1000 * attempt));
    }
  };
  const work = async () => {
    for (let key = keys.pop(); key; key = keys.pop()) {
      for (const year of years) {
        const id = `swissalti3d_${year}_${key}`, name = `${id}_2_2056_5728.tif`, href = `https://data.geo.admin.ch/ch.swisstopo.swissalti3d/${id}/${name}`;
        if (await exists(href)) { found.push({ key, year, name, href }); break; }
      }
    }
  };
  await Promise.all(Array.from({ length: concurrency }, work));
  return found.sort((a, b) => (a.key < b.key ? -1 : 1));
}

async function alti3dTiles(bbox, log) {
  return listAlti3dTiles(bbox).catch(error => { log(error.message); return probeAlti3dTiles(bbox, log); });
}

export async function ensureAlti3d(bboxWgs84, cacheDir = resolveCacheDir(), log = console.error) {
  const dir = path.join(cacheDir, 'alti3d', '2m');
  const tiles = await alti3dTiles(bboxWgs84, log);
  const missing = tiles.filter(t => !fs.existsSync(path.join(dir, t.name)));
  const work = async () => {
    for (let t = missing.pop(); t; t = missing.pop()) await downloadResumable(t.href, path.join(dir, t.name), undefined, log);
  };
  await Promise.all(Array.from({ length: 6 }, work));
  return tiles.map(t => path.join(dir, t.name));
}

// The far land needs swissALTI3D at about 50 m, out to tens of kilometres. A 2 m tile is about 1.2 MB, so the whole
// box would be gigabytes; each COG carries a 4 m overview, and only that is read (HTTP ranges), pooled to 50 m and
// kept. Per 1 km tile `far50/<E>-<N>.bin`: 20 x 20 Float32 mean, then 20 x 20 Float32 max, rows north to south.
// NaN where the tile has no data.
export const FAR_POOL_M = 50;
export const FAR_POOL_N = 1000 / FAR_POOL_M;

export function poolOverview(data, w, h, noData) {
  const n = FAR_POOL_N;
  const mean = new Float32Array(n * n).fill(NaN), max = new Float32Array(n * n).fill(NaN);
  const sum = new Float64Array(n * n), count = new Uint32Array(n * n);
  for (let r = 0; r < h; r++) {
    const pr = Math.min(n - 1, Math.floor((r * n) / h));
    for (let c = 0; c < w; c++) {
      const v = data[r * w + c];
      if (v === noData || !(v > -500)) continue;
      const k = pr * n + Math.min(n - 1, Math.floor((c * n) / w));
      sum[k] += v;
      count[k]++;
      if (!(max[k] >= v)) max[k] = v;
    }
  }
  for (let k = 0; k < n * n; k++) if (count[k]) mean[k] = sum[k] / count[k];
  return { mean, max };
}

export async function ensureAlti3dFar(bboxWgs84, cacheDir = resolveCacheDir(), log = console.error, { concurrency = 12 } = {}) {
  const dir = path.join(cacheDir, 'alti3d', 'far50');
  fs.mkdirSync(dir, { recursive: true });
  const tiles = (await alti3dTiles(bboxWgs84, log)).filter(t => !fs.existsSync(path.join(dir, `${t.key}.bin`)));
  log(`alti3d far: ${tiles.length} tiles to read`);
  const { fromUrl } = await import('geotiff');
  let next = 0, done = 0;
  const work = async () => {
    while (next < tiles.length) {
      const t = tiles[next++];
      for (let attempt = 0; ; attempt++) {
        try {
          const tiff = await fromUrl(t.href, { allowFullFile: false });
          const count = await tiff.getImageCount();
          const image = await tiff.getImage(count > 1 ? 1 : 0);
          const data = await image.readRasters({ interleave: true });
          const { mean, max } = poolOverview(data, image.getWidth(), image.getHeight(), image.getGDALNoData());
          const out = Buffer.alloc(mean.byteLength * 2);
          Buffer.from(mean.buffer).copy(out, 0);
          Buffer.from(max.buffer).copy(out, mean.byteLength);
          fs.writeFileSync(path.join(dir, `${t.key}.bin.part`), out);
          fs.renameSync(path.join(dir, `${t.key}.bin.part`), path.join(dir, `${t.key}.bin`));
          break;
        } catch (error) {
          if (attempt >= 4) throw new Error(`${t.href}: ${error.message}`);
          await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
        }
      }
      if (++done % 200 === 0) log(`alti3d far: ${done}/${tiles.length}`);
    }
  };
  await Promise.all(Array.from({ length: concurrency }, work));
  return dir;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === 'tlm') console.log(await ensureTlm());
  else if (cmd === 'alti3d' && args.length === 4) console.log((await ensureAlti3d(args.map(Number))).join('\n'));
  else if (cmd === 'alti3d-far' && args.length === 4) console.log(await ensureAlti3dFar(args.map(Number)));
  else { console.error('usage: cache.mjs tlm | alti3d <west> <south> <east> <north> | alti3d-far <west> <south> <east> <north>'); process.exit(2); }
}
