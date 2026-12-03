// Usage: node tools/world/debug/rows-near.mjs <stage> <ride s> <x,z> [reach m]
// Every side road's drawn row within `reach` (4 m) of a point, the bike put down at ride s: the road's edge id, the
// piece (stub or road), the row's place, height, own height and flags
import { loadStage, settleAt, r2 } from './load.mjs';

const [stage, sText, xzText, reachText = '4'] = process.argv.slice(2);
const { env } = await loadStage(stage);
await settleAt(env, Number(sText));
const [x, z] = xzText.split(',').map(Number), reach = Number(reachText);
env.sideGroup.traverse(o => {
    if (!o.userData || !o.userData.rows || o.userData.edge === undefined) return;
    o.userData.rows.forEach((row, k) => {
        const d = Math.hypot(row.x - x, row.z - z);
        if (d > reach) return;
        console.log(`edge ${o.userData.edge} ${o.name} k ${k}/${o.userData.rows.length} d ${r2(d)} (${r2(row.x)}, ${r2(row.y)}, ${r2(row.z)}) own ${row.own === undefined ? '-' : r2(row.own)} width ${row.width}${row.held ? ' held' : ''}${row.fill ? ' fill' : ''}${row.keep ? ' keep' : ''}${row.onNode !== undefined ? ' onNode' : ''}`);
    });
});
