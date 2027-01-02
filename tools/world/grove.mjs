// Reads the bushes, the small pines, the red heath and the pale blocks of one place from swisstopo's aerial picture
// (SWISSIMAGE, open data) into assets/groves/<id>.json: a hillside's plants stand where they stand, where a cover cell
// of 16 m could only scatter them (js/world/grove.js draws them as the other trees and stones are drawn).
//
//   node tools/world/grove.mjs <id> <x0> <z0> <x1> <z1> [--wood] [--plants]      game metres (Susten origin: e 2688000, n 1165000)
// `--wood`: a forest, whose crowns are any green that is not a meadow's, larger than a mountain pine's, and no heath.
//
// With them the land's own heights there, a node every 8 m from the 2 m survey (swissALTI3D, open data; its tiles in the
// cache), in decimetres: what Grove.shape lays where the folder's nodes lost a small hill.
//
// Only places and sizes are kept, no picture. The picture stays in the cache. macOS: sips unpacks it.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Dem } from './dem.mjs';

const args = process.argv.slice(2), wood = args.includes('--wood'), [id, ...nums] = args.filter(a => !a.startsWith('--')), [x0, z0, x1, z1] = nums.map(Number);
if (!id || nums.length !== 4 || !(x1 > x0 && z1 > z0)) throw new Error('node tools/world/grove.mjs <id> <x0> <z0> <x1> <z1>');
const E = 2688000, N = 1165000, STEP = 0.25, W = Math.round((x1 - x0) / STEP), H = Math.round((z1 - z0) / STEP);
const dir = path.join(os.homedir(), 'Library/Caches/twisty-world/groves');
fs.mkdirSync(dir, { recursive: true });
const picture = path.join(dir, `${id}-${[x0, z0, x1, z1].join('_')}.picture`), bmp = `${picture}.bmp`;
if (!fs.existsSync(picture)) {
    const url = `https://wms.geo.admin.ch/?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ch.swisstopo.swissimage&STYLES=&CRS=EPSG:2056&BBOX=${x0 + E},${N - z1},${x1 + E},${N - z0}&WIDTH=${W}&HEIGHT=${H}&FORMAT=image/png`;
    const answer = await fetch(url);
    if (!answer.ok || !/png/.test(answer.headers.get('content-type') || '')) throw new Error(`the map service answered ${answer.status}`);
    fs.writeFileSync(picture, Buffer.from(await answer.arrayBuffer()));
}
execFileSync('sips', ['-s', 'format', 'bmp', picture, '--out', bmp], { stdio: 'ignore' });
const b = fs.readFileSync(bmp), at = b.readUInt32LE(10), w = b.readInt32LE(18), hh = b.readInt32LE(22), bytes = b.readUInt16LE(28) / 8, h = Math.abs(hh), row = Math.ceil(w * bytes / 4) * 4;
const pix = (i, j) => { const o = at + (hh > 0 ? h - 1 - j : j) * row + i * bytes; return [b[o + 2], b[o + 1], b[o]]; };
// The classes, a cell of CELL px: dark green crowns, red heath, pale bare stone
const CELL = 2, cw = Math.floor(w / CELL), ch = Math.floor(h / CELL), masks = { pine: new Float32Array(cw * ch), red: new Float32Array(cw * ch), stone: new Float32Array(cw * ch) };
for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
    let r = 0, g = 0, l = 0;
    for (let v = 0; v < CELL; v++) for (let u = 0; u < CELL; u++) { const p = pix(i * CELL + u, j * CELL + v); r += p[0]; g += p[1]; l += p[2]; }
    r /= CELL * CELL; g /= CELL * CELL; l /= CELL * CELL;
    const light = (r + g + l) / 3, k = j * cw + i;
    masks.pine[k] = light < (wood ? 104 : 78) && g >= r - 4 && g > l + 2 ? 1 : 0;
    masks.red[k] = !wood && light > 55 && light < 125 && r > g + 9 ? 1 : 0;
    masks.stone[k] = light > 165 && Math.abs(r - l) < 34 ? 1 : 0;
}
// Discs laid from the largest down where a class fills them, none over another
const size = STEP * CELL, taken = new Uint8Array(cw * ch), out = { pine: [], red: [], stone: [] };
const sum = mask => { const s = new Float64Array((cw + 1) * (ch + 1)); for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) s[(j + 1) * (cw + 1) + i + 1] = mask[j * cw + i] + s[j * (cw + 1) + i + 1] + s[(j + 1) * (cw + 1) + i] - s[j * (cw + 1) + i]; return s; };
for (const [kind, radii, fill] of [['pine', wood ? [3.6, 2.8, 2.2] : [3.4, 2.6, 2, 1.5], 0.66], ['stone', [2.6, 1.8, 1.2, 0.8], 0.72], ['red', [2.4, 1.6], 0.6]]) {
    const s = sum(masks[kind]);
    for (const radius of radii) {
        const q = Math.round(radius / size);
        for (let j = q; j < ch - q; j += 2) for (let i = q; i < cw - q; i += 2) {
            const a = i - q, c = j - q, d = i + q, e = j + q, n = (d - a) * (e - c);
            if ((s[e * (cw + 1) + d] - s[c * (cw + 1) + d] - s[e * (cw + 1) + a] + s[c * (cw + 1) + a]) / n < fill || taken[j * cw + i]) continue;
            let free = true;
            for (let v = -q; v <= q && free; v += 2) for (let u = -q; u <= q; u += 2) if (u * u + v * v <= q * q && taken[(j + v) * cw + i + u]) { free = false; break; }
            if (!free) continue;
            const keep = Math.round(q * 0.85);
            for (let v = -keep; v <= keep; v++) for (let u = -keep; u <= keep; u++) if (u * u + v * v <= keep * keep) taken[(j + v) * cw + i + u] = 1;
            out[kind].push([Math.round((x0 + i * size) * 10) / 10, Math.round((z0 + j * size) * 10) / 10, radius]);
        }
    }
}
const dem = new Dem(path.join(os.homedir(), 'Library/Caches/twisty-world/alti3d/2m')), C = 8;
const lx = Math.ceil(x0 / C) * C, lz = Math.ceil(z0 / C) * C, nx = Math.floor((x1 - lx) / C) + 1, nz = Math.floor((z1 - lz) / C) + 1, y = [];
await dem.preload([x0 + E, N - z1, x1 + E, N - z0]);
for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const v = dem.sample(lx + i * C + E, N - (lz + j * C));
    if (!Number.isFinite(v)) throw new Error(`no survey height at ${lx + i * C}, ${lz + j * C}`);
    y.push(Math.round(v * 10));
}
fs.mkdirSync('assets/groves', { recursive: true });
// (`--plants`: a place whose land the folder has right)
const land = args.includes('--plants') ? '' : `"land":{"x":${lx},"z":${lz},"nx":${nx},"y":[${y.join(',')}]},\n`, lines = Object.entries(out).map(([kind, list]) => `"${kind}":[${list.map(p => `[${p.join(',')}]`).join(',')}]`);
fs.writeFileSync(`assets/groves/${id}.json`, `{"source":"swisstopo SWISSIMAGE","box":[${[x0, z0, x1, z1].join(',')}],\n${land}${lines.join(',\n')}}\n`);
console.log(id, Object.fromEntries(Object.entries(out).map(([k, l]) => [k, l.length])), fs.statSync(`assets/groves/${id}.json`).size, 'bytes');
