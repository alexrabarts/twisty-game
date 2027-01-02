/** @jest-environment node */
// The hairpin on the Susten's west side as the photos show it: a car park inside the bend and a lay-by outside it
// (StopArea.WAYSIDE), what stands round them (RimWorks), the bare rock mouths of the tunnels (RockMouth) and the plants
// read from the aerial picture (Grove)
import { describe, test, expect, beforeAll } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const game = loadGame();
const { THREE, WorldEnvironment, RockMouth, Grove, RimWorks, RoadMesh, RoadSurface } = game;
const S = 32205;
let env;
const area = id => env.stopAreas.find(a => a.stop.id === id);

beforeAll(async () => {
    env = await WorldEnvironment.load(new THREE.Scene(), { id: 'susten-gadmen', fetchFn: diskFetch().fetchFn, models: null, digest: async () => '0' });
    const p = env.route.sample(S, {});
    env.update(p, S, null, Infinity);
    await env.streamer.settle(p, S);
}, 120000);

describe('the Susten hairpin', () => {
    test('a bike rides from the road out to the granite wall with no step, over the kerb', () => {
        const p = env.route.sample(32208, {}), cos = Math.cos(p.heading), sin = Math.sin(p.heading), rim = area('susten-hairpin-rim');
        let last = null;
        for (let r = 3; r <= 10; r += 0.25) {
            const x = p.x - r * cos, z = p.z + r * sin, y = env.ground.groundY(x, z, null);
            expect(Number.isFinite(y)).toBe(true);
            if (last !== null) expect(Math.abs(y - last)).toBeLessThan(0.08);
            last = y;
        }
        expect(rim.holds(p.x - 9 * cos, p.z + 9 * sin)).toBe(true);
    });

    test('the edge line is broken where the lay-by opens, and its paving does not lie on the carriageway', () => {
        const styles = env.roadStyles(), rim = area('susten-hairpin-rim'), rows = rim.openRows(env.route);
        expect(rows.length).toBeGreaterThan(5);
        for (const { i, sign } of rows) expect(styles[i][sign > 0 ? 'right' : 'left']).toBe(RoadSurface.EDGE.open);
        for (const [x, z] of rim.ring) expect(env.route.project(x, z, null, {}).lateral + env.route.sample(S, {}).width / 2).toBeLessThan(0.05);
    });

    test('the wall is solid from end to end, and no post stands in the road', () => {
        const walls = env.rimWorks.solids.filter(w => w.label === 'granite wall');
        expect(walls.length).toBeGreaterThan(12);
        for (const [line] of [area('susten-hairpin-rim').stop.works.walls]) for (let k = 1; k < line.length; k++) for (let t = 0; t <= 1; t += 0.1) {
            expect(env.rimWorks.at(line[k - 1][0] + (line[k][0] - line[k - 1][0]) * t, line[k - 1][1] + (line[k][1] - line[k - 1][1]) * t, 0.2)).not.toBeNull();
        }
        // (the wall of the bend 7 km on, where the road is narrower, is measured from that road's own edge: below)
        for (const w of env.rimWorks.solids.filter(w => w.label !== 'rubble wall')) expect(Math.abs(env.route.project(w.x, w.z, null, {}).lateral) - 5).toBeGreaterThan(0.2);
    });

    test('a mouth in bare rock reaches the land on both sides, and leaves the road its room', () => {
        // a road along +z on a hillside that falls to one side: 8 m down at 20 m out
        const groundAt = (x, z) => (Math.abs(x) < 7 ? 0 : x > 0 ? -(x - 7) * 0.6 : 3);
        const mouth = RockMouth.build({ l: [-6, 0, 0], r: [6, 0, 0], heading: 0, roof: 6.5, lines: [[[-6, 0, 0], [6, 0, 0]], [[-6, 0, -8], [6, 0, -8]]], groundAt });
        let low = Infinity;
        for (let k = 0; k < mouth.positions.length; k += 3) {
            const [x, y, z] = [0, 1, 2].map(c => mouth.positions[k + c] + mouth.at[c]);
            expect([x, y, z].every(Number.isFinite)).toBe(true);
            if (Math.abs(x) < 4.6 && y < 4.2) throw new Error(`rock in the road at ${[x, y, z].map(v => v.toFixed(2))}`);
            if (x > 15 && x < 17) low = Math.min(low, y - groundAt(x, z));
        }
        expect(low).toBeLessThan(0);
        // (5,024 with the squares split in four: at 1,256 its flat facets showed from the saddle)
        expect(mouth.positions.length / 9).toBeLessThan(5100);
    });

    // The arch ended at the road's height: over a slope that falls away beside the road its foot stood in the air, and one
    // saw in under the tunnel's floor past the end of the road's wall (susten-gadmen, s 32 548)
    test('the feet of an arch go down to the land where it falls away beside the road', () => {
        const groundAt = (x, z) => (x > 5 ? -2.5 - (x - 5) * 0.5 : 0);
        const mouth = RockMouth.build({ l: [-6, 0, 0], r: [6, 0, 0], heading: 0, roof: 6.5, lines: [[[-6, 0, 0], [6, 0, 0]], [[-6, 0, -8], [6, 0, -8]]], groundAt });
        const at = k => [0, 1, 2].map(c => mouth.positions[k + c] + mouth.at[c]);
        for (let x = 5; x < 14; x++) {
            let low = Infinity;
            for (let k = 0; k < mouth.positions.length; k += 3) { const p = at(k); if (p[0] >= x - 0.3 && p[0] <= x + 1.3) low = Math.min(low, p[1] - groundAt(p[0], p[2])); }
            expect(low).toBeLessThan(0);
        }
    });

    test('the rock over an arch runs on into the slope that rises beside it, and falls away toward the valley', () => {
        // a hill that goes up 1 in 1 on the right from the road's edge, and a valley on the left
        const groundAt = (x, z) => (Math.abs(x) < 7 ? 0 : x > 0 ? x - 7 : (x + 7) * 0.8);
        const mouth = RockMouth.build({ l: [-6, 0, 0], r: [6, 0, 0], heading: 0, roof: 6.5, lines: [[[-6, 0, 0], [6, 0, 0]], [[-6, 0, -8], [6, 0, -8]]], groundAt });
        const top = (from, to) => { let most = -Infinity; for (let k = 0; k < mouth.positions.length; k += 3) { const x = mouth.positions[k] + mouth.at[0]; if (x > from && x < to) most = Math.max(most, mouth.positions[k + 1] + mouth.at[1]); } return most; };
        const crown = top(-2, 2);
        expect(crown).toBeGreaterThan(7);
        for (let x = 4; x < 13; x++) expect(top(x, x + 2)).toBeGreaterThan(crown - 1.2);
        expect(top(-17, -14)).toBeLessThan(crown - 5);
    });

    test('the grove stands beside the road and never on it, and the same way each time', () => {
        const key = [...env.data.groves[0].tiles.keys()].find(k => env.data.tile(k)), tile = env.data.tile(key);
        const read = () => { const it = Grove.sites(env.scenery, tile); let r; do r = it.next(); while (!r.done); return r.value; };
        const sites = read();
        expect(read().map(s => [s.x, s.y, s.z, s.scale])).toEqual(sites.map(s => [s.x, s.y, s.z, s.scale]));
        for (const s of sites) for (const a of ['susten-hairpin-park', 'susten-hairpin-rim']) expect(area(a) && area(a).paved(s.x, s.z)).toBe(false);
    });
});

// The walled bend 7 km on, as a photo from its yard shows it. Last, as it turns the window's second place to it
describe('the walled bend', () => {
    const AT = { x: -15993, z: -12233 };
    beforeAll(async () => {
        const p = env.route.sample(S, {});
        env.also = { x: -13545, z: -11222, next: AT };
        env.update(p, S, null, Infinity);
        for (let k = 0; k < 4; k++) { await env.streamer.settle(p, S); env.update(p, S, null, Infinity); }
    }, 120000);

    test('held as the second place a film shows, its land and its road stand in detail while the bike is at the hairpin', () => {
        expect(env.streamer.alsoReady(130, AT)).toBe(true);
        const near = env.streamer.sections.filter(({ bbox }) => game.WorldStreamer.distanceToBox(AT.x, AT.z, bbox) < 130);
        expect(near.length).toBeGreaterThan(0);
        for (const { index } of near) expect(env.streamer.roads.get(index).lod).toBe(0);
    });

    test('its mortared wall is solid all round the bend and keeps off the carriageway', () => {
        const walls = env.rimWorks.solids.filter(w => w.label === 'rubble wall'), at = {};
        expect(walls.length).toBeGreaterThan(10);
        for (const w of walls) { env.route.project(w.x, w.z, null, at); expect(Math.abs(at.lateral) - at.width / 2).toBeGreaterThan(0.1); }
    });

    test('a bike rides from the road on to the yard with no step', () => {
        const p = env.route.sample(39625, {}), yard = area('susten-loop-yard'), cos = Math.cos(p.heading), sin = Math.sin(p.heading);
        let last = null, on = false;
        for (let r = 2; r <= 12; r += 0.25) {
            const x = p.x + r * cos, z = p.z - r * sin, y = env.ground.groundY(x, z, null);
            if (last !== null) expect(Math.abs(y - last)).toBeLessThan(0.1);
            last = y;
            on = on || yard.holds(x, z);
        }
        expect(on).toBe(true);
    });

    test('a slope grown over in the aerial picture has no bare blocks: the forest, and the bank above the hairpin', () => {
        const { groves } = env.data;
        expect(Grove.wooded(groves, -16050, -12220)).toBe(true);
        expect(Grove.wooded(groves, -13470, -11230)).toBe(true);
        expect(Grove.wooded(groves, -13600, -11150)).toBe(false);
    });
});
