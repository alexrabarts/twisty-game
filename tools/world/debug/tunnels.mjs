// Usage: node tools/world/debug/tunnels.mjs <stage> <from s> <to s> [kind, e.g. inside]
// The world-tunnels report for a stretch of a stage, read every 200 m as tests/unit/world-tunnels.test.js reads it:
// each run with faults, and every fault of the kind asked for (`inside` by default), with what stands there
import { loadStage, r2 } from './load.mjs';
import { tunnelWindow, tunnelReport } from '../../../tests/helpers/world-tunnels.js';

const [stage, fromText, toText, kind = 'inside'] = process.argv.slice(2);
const { game, env } = await loadStage(stage);
const store = {};
for (let s = Number(fromText); s <= Number(toText); s += 200) {
    const p = env.route.sample(s, {});
    env.update(p, s, null, Infinity);
    await env.streamer.settle(p, s);
    tunnelWindow(game, env, store, p, { nearM: 500 });
}
const found = tunnelReport(store);
console.log(`${found.inside} inside, ${found.floor} floor, ${found.mouth} mouth, ${found.face} face, ${found.cross} cross, ${found.portal} portal`);
for (const r of found.list.filter(r => r[kind] > 0)) console.log(JSON.stringify({ key: r.key, kind: r.kind, s: r.s, x: r.x, z: r.z, lengthM: r.lengthM, [kind]: r[kind], worst: r.worst[kind] }));
