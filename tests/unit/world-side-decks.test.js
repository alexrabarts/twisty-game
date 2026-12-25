/**
 * @jest-environment node
 */
// No raised side road shows its bare asphalt from below: under every row the map calls a bridge, where the land lies
// OPEN_M or more under it, a deck's underside stands over the land (a ray up from under the road meets the road works
// before the road). The motorway at Wassen has two carriageways that overlap by up to half a road; the higher one had
// no deck at all (RoadMesh.sideStructuresSteps `slim`). Read at the row's middle and a quarter of its width either side.
// KNOWN holds what is still open and may only shrink.
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { ALL_STAGES, stagesFor } from '../helpers/world-stages.js';

const game = loadGame(undefined, []);
const { THREE, WorldEnvironment, WorldStreamer } = game;
const OPEN_M = 3;
// (low places at the motorway's junctions, where three roads meet about level)
// (guttannen-grimsel: a ramp whose edge reaches 1 m over the ride, 2.5 m under it: a deck there would stand in the
// ride's headroom)
const KNOWN = { 'goeschenen-susten': 3, 'guttannen-grimsel': 1 };

describe('every raised side road stands on a deck', () => {
    for (const id of stagesFor(ALL_STAGES)) {
        test(`${id}: no bare road from below`, async () => {
            const { fetchFn } = diskFetch();
            const env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn, models: null, digest: async () => '0' });
            env.scenery.buildTile = () => null;
            const ray = new THREE.Raycaster(), up = new THREE.Vector3(0, 1, 0), from = new THREE.Vector3();
            const open = [], seen = new Set();
            let read = 0;
            for (let s = env.startS + 1; s < env.endS; s += WorldStreamer.PLACE_M * 0.75) {
                const p = env.route.sample(s, {});
                env.update(p, s, null, Infinity);
                await env.streamer.settle(p, s);
                const works = [];
                for (const list of [env.sideMeshes, env.roadMeshes]) for (const g of list.values()) g.traverse(o => { if (o.isMesh && o.name === 'road-works') { o.updateMatrixWorld(true); works.push(o); } });
                for (const mesh of works) if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
                for (const group of env.sideMeshes.values()) for (const road of group.userData.roads || []) {
                    const { sides, edge } = road.userData;
                    for (let k = 1; k + 1 < sides.length; k++) {
                        const side = sides[k];
                        if (!(side.bits & 2) || side.bits & 5 || !(sides[k - 1].bits & sides[k + 1].bits & 2)) continue;
                        const key = `${edge}:${side.i}`;
                        if (seen.has(key)) continue;
                        seen.add(key);
                        for (const u of [0.25, 0.5, 0.75]) {
                            const [x, y, z] = [0, 1, 2].map(n => side.l[n] + (side.r[n] - side.l[n]) * u);
                            const land = env.ground.tileHeight(x, z, false);
                            if (!Number.isFinite(land) || y - land < OPEN_M) continue;
                            read++;
                            from.set(x, y - 2, z);
                            ray.set(from, up);
                            ray.far = 2.1;
                            const near = works.filter(o => { const b = o.geometry.boundingBox; return x > b.min.x - 1 && x < b.max.x + 1 && z > b.min.z - 1 && z < b.max.z + 1; });
                            if (!ray.intersectObjects(near, false).length) open.push({ edge, row: side.i, u, overM: Math.round(y - land) });
                        }
                    }
                }
            }
            if (open.length) console.log(id, `${open.length} of ${read}`, JSON.stringify(open.slice(0, 20)));
            expect(open.length).toBeLessThanOrEqual(KNOWN[id] || 0);
        }, 1800000);
    }
});
