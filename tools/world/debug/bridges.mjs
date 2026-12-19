// Usage: node tools/world/debug/bridges.mjs [stage]
// Every bridge and viaduct run of a stage's ride (row bits & 2): its first and last row, ride km and length
import { loadStage } from './load.mjs';

const stage = process.argv[2] || 'tremola';
const { env } = await loadStage(stage);
const points = env.route.points;
const runs = [];
for (let i = 0; i < points.length; i++) {
    if (!(points[i].bits & 2)) continue;
    let j = i;
    while (j + 1 < points.length && points[j + 1].bits & 2) j++;
    runs.push({ from: i, to: j, s0: Math.round(points[i].s), s1: Math.round(points[j].s), km: ((points[i].s - env.startS) / 1000).toFixed(2), viaduct: !!points[i].viaduct });
    i = j;
}
console.log(`${stage}: start ${Math.round(env.startS)}, end ${Math.round(env.endS)}, ${runs.length} runs`);
for (const r of runs) console.log(JSON.stringify(r));
