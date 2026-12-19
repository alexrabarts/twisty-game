// Usage: REPLAY=1 node tools/world/debug/land-grid.mjs <stage> <ride s> <x,z> [half m] [step m]
// The land's height (WorldEnvironment.landAt) on a grid round a point, after the spikes test's windows up to ride s
import { loadStage, settleAt, r2 } from './load.mjs';

const [stage, sText, xzText, halfText = '3', stepText = '1'] = process.argv.slice(2);
const { env } = await loadStage(stage);
if (process.env.REPLAY) {
    for (let w = env.startS; w < Number(sText) + 300; w += 300) {
        const p = env.route.sample(w + 150, {});
        env.update(p, w, null, Infinity);
        await env.streamer.settle(p, w + 150);
    }
} else await settleAt(env, Number(sText));
const [x, z] = xzText.split(',').map(Number), half = Number(halfText), step = Number(stepText);
for (let dz = -half; dz <= half + 1e-9; dz += step) {
    const row = [];
    for (let dx = -half; dx <= half + 1e-9; dx += step) { const y = env.landAt(x + dx, z + dz); row.push(y === null ? '  null ' : r2(y).toFixed(2).padStart(7)); }
    console.log(`z ${r2(z + dz)}:`, row.join(' '));
}
