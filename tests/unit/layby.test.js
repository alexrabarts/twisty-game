/** @jest-environment node */
// The lay-by under the Susten (StopArea.WAYSIDE): ground the survey has and the world's 8 m grid does not. The ride
// opens onto it, nothing stands across its way in, its land is raised to it and its stone edge reaches the land
import { describe, test, expect, beforeAll } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const S = 25987;
let env, area, THREE, StopArea;

beforeAll(async () => {
    let WorldEnvironment;
    ({ THREE, WorldEnvironment, StopArea } = loadGame(undefined, ['StopArea']));
    env = await WorldEnvironment.load(new THREE.Scene(), { id: 'goeschenen-susten', fetchFn: diskFetch().fetchFn, models: null, digest: async () => '0' });
    const p = env.route.sample(S, {});
    env.update(p, S, null, Infinity);
    await env.streamer.settle(p, S);
    area = env.stopAreas.find(a => a.stop.id === 'susten-layby');
}, 120000);

describe('the lay-by under the Susten', () => {
    test('it is beside the Susten\'s ride, and every wayside area is a filled one', () => {
        expect(area).toBeDefined();
        expect(StopArea.wayside(env.route, null).map(a => a.stop.id)).toContain('susten-layby');
        expect(StopArea.WAYSIDE.every(stop => stop.fill)).toBe(true);
    });

    test('a bike rides off the road onto it with no step, and stays on it', () => {
        const p = env.route.sample(S, {}), cos = Math.cos(p.heading), sin = Math.sin(p.heading);
        let last = null;
        for (let r = 3; r <= 13; r += 0.25) {
            const y = env.ground.groundY(p.x - r * cos, p.z + r * sin, null);
            expect(Number.isFinite(y)).toBe(true);
            if (last !== null) expect(Math.abs(y - last)).toBeLessThan(0.08);
            last = y;
        }
        expect(area.holds(p.x - 12 * cos, p.z + 12 * sin)).toBe(true);
    });

    test('no wall, post or barrier stands across the way in', () => {
        const styles = env.roadStyles(), rows = area.openRows(env.route);
        expect(rows.length).toBeGreaterThan(4);
        for (const { i, sign } of rows) {
            expect(styles[i][sign > 0 ? 'mouthR' : 'mouthL']).toBe(true);
            expect(env.ground.wallTop(i, sign)).toBeFalsy();
            expect(env.scenery.stoneSpot(env.route.points[i].s, sign)).toBe(null);
        }
    });

    test('its stone edge goes down into the land all round', () => {
        const face = env.stopMeshes.find(m => m.name === 'stop-wall' && m.userData.stop === 'susten-layby').geometry.attributes.position;
        let foot = 0;
        for (let k = 0; k < face.count; k++) {
            const x = face.getX(k), y = face.getY(k), z = face.getZ(k);
            if (y > area.heightAt(x, z) - 1) continue;
            foot++;
            expect(y).toBeLessThan(area.landY(x, z));
        }
        expect(foot).toBeGreaterThan(8);
    });
});
