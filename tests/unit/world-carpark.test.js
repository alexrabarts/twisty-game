/**
 * @jest-environment node
 */
// The car parks on the stops' areas (js/world/carpark.js, `.agent/system/world.md`, "Car parks"), on every stage: each
// area's bays lie in its outline, clear of the ride's carriageway, the way in and the group's slots, none over
// another; its vehicles stand in bays, on the area's surface, none on the road, none over another or over a prop, and
// every one is solid to the bike; the paint lies on the drawn surface; the same layout and the same vehicles on every
// load (seeded by the area)
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { stagesFor } from '../helpers/world-stages.js';

const game = loadGame(undefined, []);
const { THREE, WorldEnvironment, CarPark, ParkedCars, StopArea } = game;

const overlap = (a, b) => {
    // Two rects {x, z, heading, along, across}: separated on one of their four axes, or overlapping
    const axes = [a.heading, a.heading + Math.PI / 2, b.heading, b.heading + Math.PI / 2];
    const corners = r => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([su, sv]) => {
        const fx = Math.sin(r.heading), fz = Math.cos(r.heading);
        return [r.x + fx * su * r.along / 2 + fz * sv * r.across / 2, r.z + fz * su * r.along / 2 - fx * sv * r.across / 2];
    });
    const ca = corners(a), cb = corners(b);
    for (const h of axes) {
        const ax = Math.sin(h), az = Math.cos(h);
        const pa = ca.map(([x, z]) => x * ax + z * az), pb = cb.map(([x, z]) => x * ax + z * az);
        if (Math.max(...pa) <= Math.min(...pb) + 1e-6 || Math.max(...pb) <= Math.min(...pa) + 1e-6) return false;
    }
    return true;
};

describe.each(stagesFor())('the car parks of %s', (id) => {
    test('bays in rows clear of the road and the riders, vehicles in them, solid, on the ground', async () => {
        const { fetchFn } = diskFetch();
        const env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn, models: null, digest: async () => '0' });
        env.scenery.buildTile = () => null;
        const park = env.carPark;
        expect(park).toBeTruthy();
        const lines = [];
        for (const lot of park.lots) {
            const { area, plan } = lot;
            const bays = plan.bays;
            const slots = area.stop.slots || [];
            for (const b of bays) {
                // In the outline, off the carriageway by ROAD_CLEAR_M, clear of the slots
                for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
                    const fx = Math.sin(b.heading), fz = Math.cos(b.heading);
                    const x = b.x + fx * su * b.lengthM / 2 + fz * sv * b.widthM / 2, z = b.z + fz * su * b.lengthM / 2 - fx * sv * b.widthM / 2;
                    expect(StopArea.inside(area.ring, x, z)).toBe(true);
                    expect(area.roadOut(x, z)).toBeGreaterThanOrEqual(CarPark.ROAD_CLEAR_M);
                }
                // (a bike's place in a car bay shares it: the bay then holds no vehicle, below)
                for (const s of slots) if (!s.bay) expect(Math.hypot(s.x - b.x, s.z - b.z)).toBeGreaterThan(((CarPark.lookOf(area.stop) || {}).slotClearM || CarPark.SLOT_CLEAR_M) - Math.hypot(b.widthM, b.lengthM) / 2);
            }
            for (let i = 0; i < bays.length; i++) for (let j = i + 1; j < bays.length; j++) {
                const a = bays[i], c = bays[j];
                expect(overlap({ ...a, along: a.lengthM - 0.02, across: a.widthM - 0.02 }, { ...c, along: c.lengthM - 0.02, across: c.widthM - 0.02 })).toBe(false);
            }
            const vehicles = park.parked.vehicles.filter(v => v.area === area.stop.id);
            const coaches = vehicles.filter(v => v.kind === 'coach').length;
            lines.push(`${area.stop.id}: ${bays.length} bays (${bays.filter(b => b.kind === 'coach').length} coach), ${vehicles.length} vehicles (${coaches} coaches), ${plan.lines.length} lines`);
            // A car park with room has bays and a believable share of them taken
            if (bays.length >= 6) {
                expect(vehicles.length).toBeGreaterThanOrEqual(Math.floor(bays.length * 0.3));
                expect(vehicles.length).toBeLessThanOrEqual(bays.length);
            }
            for (const v of vehicles) {
                // On the area's surface, off the carriageway
                // (each wheel within 4 cm of the area: the vehicle is rigid, the area bends a little under it)
                const size = ParkedCars.size(v.kind), up = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(v.pitch, v.heading, v.roll, 'YXZ'));
                for (const [along, across] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
                    const x = Math.sin(v.heading) * along * size[2] * 0.3 + Math.cos(v.heading) * across * size[0] * 0.4;
                    const z = Math.cos(v.heading) * along * size[2] * 0.3 - Math.sin(v.heading) * across * size[0] * 0.4;
                    expect(Math.abs(v.y - (up.x * x + up.z * z) / up.y - (area.heightAt(v.x + x, v.z + z) + StopArea.UP_M))).toBeLessThan(0.04);
                }
                expect(area.roadOut(v.x, v.z)).toBeGreaterThan(CarPark.ROAD_CLEAR_M);
                // (no carriageway of the world, the ride's or a side road's, within 1 m of its middle)
                let road = false;
                env.carriageways.each(v.x, v.z, 1, r => { if (r.depth >= -1) road = true; });
                expect(road).toBe(false);
                // Solid
                const hit = env.scenery.houseAt(v.x, v.z, 0);
                expect(hit && /parked/.test(hit.label)).toBe(true);
            }
        }
        // No vehicle over another or over a prop
        const solids = park.solids;
        for (let i = 0; i < solids.length; i++) for (let j = i + 1; j < solids.length; j++) if (overlap(solids[i], solids[j])) throw new Error(`${JSON.stringify(solids[i])} overlaps ${JSON.stringify(solids[j])}`);
        // The same on another load
        const again = new CarPark(env.stopAreas, new THREE.Group(), park.roads);
        expect(again.parked.vehicles.map(v => [v.kind, v.color, Math.round(v.x * 100)])).toEqual(park.parked.vehicles.map(v => [v.kind, v.color, Math.round(v.x * 100)]));
        // The paint on the drawn surface
        for (const lot of park.lots) {
            const g = CarPark.linesGeometry(lot.plan.lines, (x, z) => lot.area.heightAt(x, z));
            for (let k = 0; k < g.positions.length; k += 9 * 7) {
                const x = g.positions[k], y = g.positions[k + 1], z = g.positions[k + 2];
                expect(Math.abs(y - (lot.area.heightAt(x, z) + StopArea.UP_M + CarPark.LINE.liftM))).toBeLessThan(0.005);
            }
        }
        console.log(`car parks of ${id}:\n${lines.join('\n')}\nparked: ${park.parked.vehicles.length}, low model triangles ${[...park.parked.far.values()].map(m => `${m.name} ${m.userData.triangles}`).join(', ')}`);
        expect(ParkedCars.NEAR_MOST).toBeLessThanOrEqual(4);
        env.dispose && env.dispose();
    }, 600000);
});
