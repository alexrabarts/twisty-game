// Usage: node tools/world/debug/side-rows.mjs <stage> <junction id, e.g. j175> <side edge id> [reach m]
// A side road's drawn rows near a junction, the bike put down there: for each row within `reach` (40 m) of the node its
// distance from the node, bits (1 tunnel, 2 bridge, 4 gallery), fill and held, both edges' heights and how far each
// stands over the land drawn under it (the land the structures read, ground.tileHeight).
import { loadStage, settleAt, r2 } from './load.mjs';

const [stage, id, edgeText, reachText = '40'] = process.argv.slice(2);
if (!stage || !id || !edgeText) { console.error('usage: node tools/world/debug/side-rows.mjs <stage> <j175> <edge> [reach]'); process.exit(2); }
const { env } = await loadStage(stage);
const j = env.graph.junctions.find(j => String(j.id) === id || String(j.id) === id.slice(1));
const edge = Number(edgeText), reach = Number(reachText);
await settleAt(env, j.passes[0].sIn);
const nx = env.data.nodes.x[j.node], nz = env.data.nodes.z[j.node];
const land = (x, z) => env.ground.tileHeight(x, z, false);
const roads = [];
env.sideGroup.traverse(o => { if (o.userData && o.userData.edge === edge && o.userData.sides) roads.push(o); });
for (const road of roads) {
    console.log(`${road.name}: ${road.userData.sides.length} rows`);
    road.userData.sides.forEach((side, k) => {
        const row = road.userData.rows[side.i] || road.userData.rows[k] || {};
        const d = Math.hypot((side.l[0] + side.r[0]) / 2 - nx, (side.l[2] + side.r[2]) / 2 - nz);
        if (d > reach) return;
        const over = p => { const g = land(p[0], p[2]); return g === null ? null : r2(p[1] - g); };
        console.log(`  k ${k} d ${r2(d)} bits ${side.bits} fill ${!!(side.fill || row.fill)} held ${!!row.held} l (${r2(side.l[0])}, ${r2(side.l[1])}, ${r2(side.l[2])}) over ${over(side.l)}  r (${r2(side.r[0])}, ${r2(side.r[1])}, ${r2(side.r[2])}) over ${over(side.r)}`);
    });
}
