// Usage: node tools/world/debug/town-cost.mjs <stage> [from s past the start] [span m]
// What the town ground (js/world/townground.js) costs the streaming of a stretch: the stretch is streamed as
// tests/unit/world-road-signs.test.js streams it (every 150 m, settled twice, the signs updated), twice with the
// town ground and twice without it (env.town dropped after load), each from a fresh load, and the times printed
import { loadStage } from './load.mjs';

const [stage = 'goeschenen-susten', fromText = '0', spanText = '1500'] = process.argv.slice(2);
for (const off of [true, false, true, false]) {
    const { env, game } = await loadStage(stage);
    if (off) { env.town = null; env.ground.town = null; }
    const from = env.startS + Number(fromText), to = Math.min(env.endS, from + Number(spanText));
    const t0 = Date.now();
    for (let s = from; s <= to; s += 150) {
        const p = env.route.sample(s, {});
        env.lastBike = { x: p.x, z: p.z };
        await env.streamer.settle({ x: p.x, z: p.z }, s);
        env.streamClockMs += 2 * game.WorldStreamer.DISPOSE_AFTER_MS;
        await env.streamer.settle({ x: p.x, z: p.z }, s);
        env.roadSigns.update({ x: p.x, z: p.z }, true);
    }
    console.log(`${stage} s ${Math.round(from)} to ${Math.round(to)}, town ground ${off ? 'off' : 'on'}: ${Date.now() - t0} ms`);
}
