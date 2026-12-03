// Usage: node tools/world/debug/node.mjs <stage> <node,...>
// Each graph node's place and degree, and every edge at it: its other node and that node's degree, its width and
// length, and whether it is a ride junction's side road (its junction node)
import { loadStage, r2 } from './load.mjs';

const [stage, ids] = process.argv.slice(2);
const { env } = await loadStage(stage);
const d = env.data.nodes, stubs = env.graph.sideStubs();
for (const node of ids.split(',').map(Number)) {
    console.log(`node ${node} (${r2(d.x[node])}, ${r2(d.y[node])}, ${r2(d.z[node])}) degree ${d.degree[node]}`);
    for (const e of env.graph.edgesAt(node)) {
        const q = env.graph.samples(e.id);
        let m = 0;
        if (q) for (let j = 1; j < q.x.length; j++) m += Math.hypot(q.x[j] - q.x[j - 1], q.z[j] - q.z[j - 1]);
        const far = e.a === node ? e.b : e.a;
        console.log(`  edge ${e.id}${e.onRide ? ' (ride)' : ''} to ${far} (degree ${d.degree[far]}) width ${q ? q.width[0] : '?'} length ${r2(m)}${stubs.has(e.id) ? ` stub of node ${stubs.get(e.id)}` : ''}`);
    }
}
