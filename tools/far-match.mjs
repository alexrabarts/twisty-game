#!/usr/bin/env node
// How alike each model's detailed level and its far level look where the game swaps them (tests/helpers/far-match.js):
// the worst and mean outline IoU over the views, the worst luminance and hue difference and the far level's edge energy over the
// near one's (detail), worst pair first.
//   node tools/far-match.mjs [--groups house,hut,tree,vehicle,bike] [--json <file>] [--views]
import { writeFileSync } from 'node:fs';
import { compare } from '../tests/helpers/far-match.js';
import { worldPairs, carPairs, bikePairs } from '../tests/helpers/far-pairs.js';

const argv = process.argv.slice(2);
const option = name => { const at = argv.indexOf(`--${name}`); return at >= 0 ? argv[at + 1] : undefined; };
const groups = (option('groups') || 'house,hut,tree,vehicle,bike').split(',');

const pairs = [];
if (groups.some(g => ['house', 'hut', 'tree'].includes(g))) pairs.push(...(await worldPairs()).pairs);
if (groups.includes('vehicle')) pairs.push(...(await carPairs()).pairs);
if (groups.includes('bike')) pairs.push(...(await bikePairs()).pairs);
const rows = pairs.filter(p => groups.includes(p.group)).map(p => {
    const r = compare(p.near, p.far, p.distance);
    return { group: p.group, name: p.name, distance: p.distance, nearTriangles: p.nearTriangles, farTriangles: p.farTriangles, ...r };
});
rows.sort((a, b) => a.iou - b.iou);
const pct = v => `${(v * 100).toFixed(1)}%`;
console.log('pair'.padEnd(34), 'd m'.padStart(5), 'tris near/far'.padStart(14), 'IoU min'.padStart(8), 'IoU mean'.padStart(9), 'lum worst'.padStart(10), 'lum mean'.padStart(9), 'hue'.padStart(6), 'detail'.padStart(7));
for (const r of rows) console.log(`${r.group}:${r.name}`.padEnd(34), String(r.distance).padStart(5), `${r.nearTriangles}/${r.farTriangles}`.padStart(14), r.iou.toFixed(3).padStart(8), r.meanIou.toFixed(3).padStart(9), pct(r.lum).padStart(10), pct(r.meanLum).padStart(9), r.hue.toFixed(1).padStart(6), r.detail.toFixed(2).padStart(7));
if (argv.includes('--views')) for (const r of rows) for (const v of r.views) console.log(`${r.group}:${r.name}@${r.distance}`, v.az, v.el, v.iou.toFixed(3), pct(v.tone.front.lum), pct(v.tone.back.lum));
if (option('json')) writeFileSync(option('json'), JSON.stringify(rows.map(({ views, ...r }) => r), null, 1));
