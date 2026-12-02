// Usage: node tools/world/debug/bridge-ends.mjs [stage] [from s] [to s]
// The bridge-ends sweep of a stage (tests/helpers/world-bridge-ends.js), streamed every 300 m as
// tests/unit/world-bridge-ends.test.js reads it: the counts, then the places, worst first
import { loadStage, settleAt } from './load.mjs';
import { bridgeEndsWindow, bridgeEndsReport } from '../../../tests/helpers/world-bridge-ends.js';

const [stageText, fromText, toText] = process.argv.slice(2);
const stage = stageText || 'tremola';
const { game, env } = await loadStage(stage);
const W = 300, from = fromText ? Number(fromText) : env.startS, to = toText ? Number(toText) : env.endS;
const store = {};
for (let s = from; s < to; s += W) {
    await settleAt(env, Math.min(env.endS - 1, s + W / 2));
    bridgeEndsWindow(game, env, store, s, Math.min(s + W, to));
}
const r = bridgeEndsReport(store);
console.log(`${stage}: ${r.ends} bridge ends, ${r.voids.length} voids, ${r.faces.length} faces, ${r.seams.length} seams`);
for (const key of ['voids', 'faces', 'seams']) for (const place of r[key].slice(0, 40)) console.log(key, JSON.stringify(place));
