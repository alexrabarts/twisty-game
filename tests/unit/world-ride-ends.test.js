// The roads that go on from the two ends of a world's ride (js/world/environment.js buildSideSteps): each runs away from
// the ride's end, row after row, does not turn back over itself, and gives no way to the ride it goes on from
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { stagesFor } from '../helpers/world-stages.js';

// One leg of each world
const LEGS = stagesFor(['tremola', 'airolo-lookout', 'gotthard-north', 'susten-gadmen', 'gadmen-innertkirchen', 'grimsel-furka']);

(LEGS.length ? test.each(LEGS) : test.skip.each(['none']))('%s: the roads at either end of the ride run on from it', async (id) => {
    const game = loadGame(undefined, []);
    const env = await game.WorldEnvironment.load(new game.THREE.Scene(), { id, fetchFn: diskFetch().fetchFn, models: null, digest: async () => '0' });
    const folds = [], gives = [];
    let seen = 0;
    for (const s of [0, env.route.length]) {
        const p = env.route.sample(s, {});
        env.update(p, s, null, Infinity);
        await env.streamer.settle(p, s);
        for (const group of env.sideMeshes.values()) for (const road of group.userData.roads) {
            const { rows, edge } = road.userData;
            if (!rows.some(row => Math.hypot(row.x - p.x, row.z - p.z) < 15)) continue;
            seen++;
            const end = [...env.rideEnds()].find(([node]) => [env.data.edges[edge].a, env.data.edges[edge].b].includes(node));
            if (end && rows.some(row => Math.hypot(row.x - end[1].row.x, row.z - end[1].row.z) < 0.1)) {
                const way = env.sideYields(edge);
                // (the ride's own end, where its carriageway still lies; where another side road joins too, it may give way to that)
                for (const back of [0, 0.5, 2]) {
                    const x = end[1].row.x - back * Math.sin(end[1].row.heading), z = end[1].row.z - back * Math.cos(end[1].row.heading), others = [];
                    env.carriageways.each(x, z, 0, r => { if (r.depth >= 0 && r.road !== edge) others.push(r.road); });
                    if (others.every(road => road === -1) && way(x, end[1].row.y, z) !== null) gives.push(`road ${edge}, ${back} m before s ${end[1].s.toFixed(0)}`);
                }
            }
            for (let i = 1; i < rows.length; i++) {
                const a = rows[i - 1], b = rows[i], dx = b.x - a.x, dz = b.z - a.z;
                const on = Math.min(...[a, b].map(row => dx * Math.sin(row.heading) + dz * Math.cos(row.heading)));
                if (on < 0) folds.push(`road ${edge} row ${i}: ${on.toFixed(2)} m along its heading, ${Math.hypot(b.x - p.x, b.z - p.z).toFixed(1)} m from s ${s.toFixed(0)}`);
            }
        }
    }
    expect(seen).toBeGreaterThan(0);
    expect(folds).toEqual([]);
    expect(gives).toEqual([]);
}, 120000);
