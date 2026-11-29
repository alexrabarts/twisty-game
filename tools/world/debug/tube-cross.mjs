// Usage: node tools/world/debug/tube-cross.mjs <stage> [from s] [to s] [kinds, e.g. cross,portal]
// The world-tunnels sweep of a stage (tests/helpers/world-tunnels.js) as tests/unit/world-tunnels.test.js streams it,
// every 200 m: the counts, then every tube run with a fault of the kinds asked for (cross and portal by default) by
// road, s and place, with its worst place
import { loadStage, settleAt } from './load.mjs';
import { tunnelWindow, tunnelReport } from '../../../tests/helpers/world-tunnels.js';

const [stage, fromText, toText, kindsText] = process.argv.slice(2);
const kinds = (kindsText || process.env.KINDS || 'cross,portal').split(',');
const { game, env } = await loadStage(stage);
const from = fromText ? Number(fromText) : env.startS + 1, to = toText ? Number(toText) : env.endS;
const store = {};
for (let s = from; s < to; s += 200) {
    const p = await settleAt(env, s);
    tunnelWindow(game, env, store, p, { nearM: 500, trace: process.env.TRACE ? (key, kind, record) => { if (kinds.includes(kind) && key.includes(process.env.TRACE)) console.log(key, kind, JSON.stringify(record)); } : null });
}
const found = tunnelReport(store);
console.log(`${stage}: ${found.runs} runs, ${found.portals} portals; inside ${found.inside}, floor ${found.floor}, mouth ${found.mouth}, face ${found.face}, cross ${found.cross}, portal ${found.portal}`);
for (const r of found.list) if (kinds.some(k => r[k] > 0)) console.log(JSON.stringify({ key: r.key, kind: r.kind, s: r.s, x: r.x, z: r.z, lengthM: r.lengthM, ...Object.fromEntries(kinds.map(k => [k, r[k]])), worst: Object.fromEntries(kinds.map(k => [k, r.worst[k]])) }));
