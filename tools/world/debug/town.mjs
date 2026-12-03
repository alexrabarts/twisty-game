// Usage: node tools/world/debug/town.mjs <stage> [from s] [to s]
// The towns' ground of a stage (js/world/townground.js): the ride's sidewalk runs (s, side, width, rows), how many
// of their segments were read clear, and every 50 m the level and the paving beside the ride, and the physics' height
// and zone on the sidewalk
import { loadStage, settleAt, r2 } from './load.mjs';

const [stage, fromText, toText] = process.argv.slice(2);
if (!stage) { console.error('usage: node tools/world/debug/town.mjs <stage> [from s] [to s]'); process.exit(2); }
const t0 = Date.now();
const { env } = await loadStage(stage);
const town = env.town, points = env.route.points;
const want = town.wants();
const from = fromText ? Number(fromText) : env.startS, to = toText ? Number(toText) : env.endS;
console.log(`${stage}: loaded in ${Date.now() - t0} ms, ${town.buildings.length} buildings`);
for (const k of [0, 1]) {
    let i = 0;
    while (i < points.length) {
        if (!want[i * 2 + k] || points[i].s < from || points[i].s > to) { i++; continue; }
        let j = i;
        while (j < points.length && want[j * 2 + k]) j++;
        console.log(`run ${k ? 'left (+lat)' : 'right (-lat)'} s ${r2(points[i].s)} to ${r2(points[j - 1].s)} width ${want[i * 2 + k]}`);
        i = j;
    }
}
const W = 300;
let read = 0, clear = 0;
const loc = {};
for (let s = Math.max(env.startS, from); s < Math.min(env.endS, to); s += W) {
    const p = await settleAt(env, s + W / 2);
    town.update(p, true);
    for (let at = s; at < Math.min(s + W, to); at += 50) {
        const q = env.route.sample(at, {});
        const nx = Math.cos(q.heading), nz = -Math.sin(q.heading);
        const line = [`s ${at}`];
        for (const sign of [-1, 1]) {
            const x = q.x + nx * sign * (q.width / 2 + 1), z = q.z + nz * sign * (q.width / 2 + 1);
            const surface = town.surfaceAt(x, z, {});
            const y = env.ground.groundY(x, z, null, false, loc);
            const zone = env.ground.zoneAt(loc, loc.width / 2);
            line.push(`${sign > 0 ? 'L' : 'R'} d ${r2(town.density(x, z))} level ${surface.level} paved ${r2(surface.share)} kind ${surface.kind} y-road ${r2(y - loc.roadY)} zone ${zone.kind}${zone.paved ? ' paved' : ''}`);
        }
        console.log(line.join(' | '));
    }
}
for (let k = 0; k < town.gate.length; k++) if (town.gate[k] !== -1) { read++; if (town.gate[k] === 1) clear++; }
console.log(`segments read ${read}, clear ${clear}; triangles drawn now ${town.triangles}; in ${Date.now() - t0} ms`);
