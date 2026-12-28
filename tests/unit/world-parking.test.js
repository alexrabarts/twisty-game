// The places the group parks in (tools/world/parking.mjs writes them, EndShot.places reads them): on the stop, clear of
// each other and of everything solid there, each with a way in that meets nothing; where a car park has painted bays the
// bikes share those, and no vehicle stands in a bay they take. What is drawn at a stop is solid to a ridden bike.
import { jest } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { stagesFor } from '../helpers/world-stages.js';

jest.setTimeout(600000);
const { THREE, WorldEnvironment, StopArea, EndShot, Vehicle, StopFurniture } = loadGame(undefined, []);
const stages = stagesFor().flat();
const load = async (id) => {
    const { fetchFn } = diskFetch();
    const env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn, models: null, digest: async () => '0' });
    env.scenery.buildTile = () => null;
    return env;
};
// A bike's box, a little inside its own size
const box = p => ({ x: p.x, z: p.z, heading: p.heading, along: 2, across: 0.6 });

test('two boxes meet only where they lie over each other', () => {
    const rail = { x: 0, z: 0, heading: 0, along: 4, across: 0.2 };
    expect(StopFurniture.meet(rail, { x: 1.5, z: 0, heading: 0, along: 4, across: 1.8 })).toBe(false);
    expect(StopFurniture.meet(rail, { x: 0.9, z: 0, heading: 0, along: 4, across: 1.8 })).toBe(true);
    expect(StopFurniture.meet(rail, { x: 1.5, z: 0, heading: Math.PI / 2, along: 4, across: 1.8 })).toBe(true);
});

test.each(stages)('the group of %s parks where there is room', async (id) => {
    const env = await load(id);
    for (const area of env.stopAreas) {
        const stop = area.stop, slots = stop.slots || [];
        if (!slots.length || !slots[0].way || (stop.stage && stop.stage !== id)) continue;
        env.update({ x: stop.x, z: stop.z }, stop.s, null, Infinity);
        await env.streamer.settle({ x: stop.x, z: stop.z }, stop.s);
        const at = `${stop.id}`;
        expect([at, slots.length]).toEqual([at, 8]);
        for (const [i, slot] of slots.entries()) {
            expect([at, i, StopArea.inside(area.ring, slot.x, slot.z)]).toEqual([at, i, true]);
            for (const s of env.carPark ? env.carPark.solids : []) if (StopFurniture.meet(box(slot), s)) throw new Error(`${at}: place ${i} in a ${s.label}`);
            for (let j = i + 1; j < slots.length; j++) if (StopFurniture.meet(box(slot), box(slots[j]))) throw new Error(`${at}: places ${i} and ${j}`);
        }
        for (const [i, slot] of (stop.leave || []).entries()) {
            for (const s of env.carPark ? env.carPark.solids : []) if (StopFurniture.meet(box(slot), s)) throw new Error(`${at}: a rider ready to go, ${i}, in a ${s.label}`);
        }
        // Its way in, from the point of the stop's path, meets nothing solid
        if (stop.wayFrom === undefined) continue;
        const { bays, approach } = EndShot.bays(stop, slots.length);
        expect(bays.map(b => [b.x, b.z])).toEqual(slots.map(b => [b.x, b.z]));
        for (let k = 0; k < bays.length; k++) {
            const way = approach(k);
            for (let i = 0; i + 1 < way.length; i++) {
                const a = way[i], b = way[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.3));
                for (let j = 0; j <= n; j++) {
                    const hit = env.scenery.houseAt(a.x + (b.x - a.x) * j / n, a.z + (b.z - a.z) * j / n, 0.25);
                    if (hit) throw new Error(`${at}: the way to place ${k} meets a ${hit.label || 'building'} at ${(a.x + (b.x - a.x) * j / n).toFixed(1)}, ${(a.z + (b.z - a.z) * j / n).toFixed(1)}`);
                }
            }
        }
    }
    env.dispose && env.dispose();
});

const lookout = stages.includes('gotthard-north') ? test : test.skip;
lookout('what stands at the lookout stops a bike', async () => {
    const env = await load('gotthard-north'), at = { x: -840, z: 10554 }, s = 15237;
    env.update(at, s, null, Infinity);
    await env.streamer.settle(at, s);
    const near = env.carPark.solids.filter(w => Math.hypot(w.x - at.x, w.z - at.z) < 60);
    // (every kind is there: a rail beside a parked car once lost its box to the car's length)
    expect([...new Set(near.map(w => w.label))]).toEqual(expect.arrayContaining(['parked sidecar outfit', 'parked car', 'waste bin', 'info board', 'guard rail', 'railing', 'sign post', 'pole', 'retaining wall']));
    // (none on a road: a pole stood in the lane the next leg sets off on)
    for (const w of near) { let depth = -Infinity; env.carriageways.each(w.x, w.z, 1, r => { depth = Math.max(depth, r.depth); }); expect([w.label, w.x, w.z, depth < 0]).toEqual([w.label, w.x, w.z, true]); }
    const through = [];
    for (const w of near) for (const side of [1, -1]) {
        const h = w.heading + side * Math.PI / 2, from = w.across / 2 + 4, x = w.x - Math.sin(h) * from, z = w.z - Math.cos(h) * from;
        if (env.scenery.houseAt(x, z, 0.8)) continue;
        const bike = new Vehicle(new THREE.Scene());
        bike.environment = env;
        bike.position.set(x, env.ground.groundY(x, z, null), z);
        bike.yawAngle = h;
        bike.speed = 8;
        bike.findNearestRoadSegment();
        for (let k = 0; k < 60 && !bike.crashed; k++) {
            bike.update(1 / 60, 0, 0.5, 0, 0);
            if (((bike.position.x - w.x) * Math.sin(h) + (bike.position.z - w.z) * Math.cos(h)) > w.across / 2 + 0.2) { through.push(`${w.label} ${w.x.toFixed(1)}, ${w.z.toFixed(1)}`); break; }
        }
    }
    expect(through).toEqual([]);
});
