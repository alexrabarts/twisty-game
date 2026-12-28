// The solid guards of the road's edge (Scenery.edgeAt) on the shipped worlds: a wall or a rail runs from post to post,
// and none of that length lies in a road, or on a way in or out of a stop
import { jest } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { stagesFor } from '../helpers/world-stages.js';

jest.setTimeout(900000);
const { THREE, WorldEnvironment, WorldData, EndShot, EdgeStyles, Scenery } = loadGame(undefined, []);

test.each(stagesFor().flat())('the walls and rails of %s leave every road and every stop open', async (id) => {
    const { fetchFn } = diskFetch();
    const env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn, models: null, digest: async () => '0' });
    env.scenery.buildTile = () => null;
    const m = WorldData.TILE_M, points = env.route.points, seen = new Set(), styles = {}, across = [];
    const sitesAt = (x, z) => {
        const out = [];
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
            const tx = Math.floor(x / m) + a, tz = Math.floor(z / m) + b;
            out.push(...env.scenery.stoneSites({ tx, tz, key: `${tx},${tz}` }));
        }
        return out;
    };
    for (let i = 0; i < points.length; i++) {
        const p = points[i], tx = Math.floor(p.x / m), tz = Math.floor(p.z / m), key = `${tx},${tz}`;
        if (seen.has(key)) continue;
        seen.add(key);
        env.update({ x: p.x, z: p.z }, p.s, null, Infinity);
        await env.streamer.settle({ x: p.x, z: p.z }, p.s);
        for (const q of env.scenery.stoneSites({ tx, tz, key })) {
            if (!q.next || !EdgeStyles.LINKS[q.link] || !EdgeStyles.LINKS[q.link].solid) continue;
            styles[q.style] = (styles[q.style] || 0) + 1;
            let worst = 0;
            for (let t = 0; t <= 1; t += 0.1) {
                env.carriageways.each(q.x + (q.next.x - q.x) * t, q.z + (q.next.z - q.z) * t, 1, r => { worst = Math.max(worst, r.depth); });
            }
            if (worst > 0) across.push(`${q.style} at ${q.x.toFixed(1)}, ${q.z.toFixed(1)} (s ${(q.s || 0).toFixed(0)}) ${worst.toFixed(2)} m in`);
        }
    }
    const shut = [];
    for (const area of env.stopAreas || []) {
        const stop = area.stop;
        if (stop.stage && stop.stage !== id) continue;
        env.update({ x: stop.x, z: stop.z }, stop.s, null, Infinity);
        await env.streamer.settle({ x: stop.x, z: stop.z }, stop.s);
        const guards = { perTile: new Map([['all', { stoneSites: sitesAt(stop.x, stop.z) }]]) };
        const at = (x, z) => Scenery.prototype.edgeAt.call(guards, x, z, 0.3);
        const ways = [];
        if (stop.wayFrom !== undefined && (stop.slots || []).length) {
            const { bays, approach } = EndShot.bays(stop, stop.slots.length);
            for (let k = 0; k < bays.length; k++) ways.push([`the way in ${k}`, approach(k)]);
        }
        for (const name of ['path', 'out']) if (Array.isArray(stop[name])) ways.push([name, stop[name].map(q => (Array.isArray(q) ? { x: q[0], z: q[1] } : q))]);
        for (const [name, way] of ways) {
            for (let i = 0; i + 1 < way.length; i++) for (let t = 0; t <= 1; t += 0.05) {
                const x = way[i].x + (way[i + 1].x - way[i].x) * t, z = way[i].z + (way[i + 1].z - way[i].z) * t;
                if (Number.isFinite(x) && at(x, z)) { shut.push(`${stop.id}: ${name} at ${x.toFixed(1)}, ${z.toFixed(1)}`); t = 2; }
            }
        }
    }
    console.log(`edge guards ${id}: ${JSON.stringify(styles)}; in a road ${across.length}; ways shut ${shut.length}`);
    expect([across, shut]).toEqual([[], []]);
    env.dispose && env.dispose();
});
