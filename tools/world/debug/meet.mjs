// Usage: node tools/world/debug/meet.mjs <stage> <j12,n415,...>
// The world-meets report for some junctions (`j<id>`) or side-road nodes (`n<node>`) of a stage, each read as
// tests/unit/world-meets.test.js reads it (the bike, or the free-roam rider, put down at the node); prints each node's
// place and every fault in full.
import { loadStage, r2 } from './load.mjs';
import { meetWindow, meetReport, MEET_KINDS } from '../../../tests/helpers/world-meets.js';

const [stage, ids] = process.argv.slice(2);
if (!stage || !ids) { console.error('usage: node tools/world/debug/meet.mjs <stage> <j12,n415>'); process.exit(2); }
const { game, env } = await loadStage(stage);
const data = env.data, route = env.route, store = {};
for (const id of ids.split(',')) {
    let n;
    if (id.startsWith('j')) {
        const j = env.graph.junctions.find(j => String(j.id) === id || String(j.id) === id.slice(1));
        if (!j) { console.log(`${id}: no such junction`); continue; }
        n = { node: j.node, s: j.passes[0].sIn, ride: true, junction: j.id };
    } else {
        const node = Number(id.slice(1)), at = route.project(data.nodes.x[node], data.nodes.z[node], null);
        n = { node, s: at.s, ride: false };
    }
    const s = Math.max(env.startS + 1, Math.min(env.endS - 1, n.s));
    const at = n.ride ? route.sample(s, {}) : { x: data.nodes.x[n.node], y: data.nodes.y[n.node], z: data.nodes.z[n.node] };
    env.update(at, s, null, Infinity);
    await env.streamer.settle(at, s);
    const edges = env.graph.edgesAt(n.node).map(e => `${e.id}${e.onRide ? '(ride)' : ''}`);
    console.log(`${id}: node ${n.node} at (${r2(data.nodes.x[n.node])}, ${r2(data.nodes.y[n.node])}, ${r2(data.nodes.z[n.node])}) s ${r2(n.s)} edges ${edges.join(' ')}`);
    meetWindow(game, env, store, [n]);
}
const found = meetReport(store);
for (const kind of MEET_KINDS) {
    console.log(`${kind}: ${found[kind].length}`);
    for (const item of found[kind]) console.log('  ' + JSON.stringify(item));
}
