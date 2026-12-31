/**
 * @jest-environment node
 */
// The stone walls and the steel rail along the road's edge are solid (Scenery.edgeAt, EdgeStyles.LINKS `solid`), on the
// real Vehicle: a glance brushes, head-on is a crash named for what was hit, a bike in the air passes over, and a kerb
// is ridden through. The rails and the fences give way (Barrier)
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { samplesOf, fakeData, allTiles, straight } from '../helpers/world-synthetic.js';

const printed = [];
const { THREE, Vehicle, WorldPhysics, WorldRoute, WorldGround, RoadClearance, Scenery, EdgeStyles, CHARACTERS } = loadGame(undefined, printed);
const DT = 1 / 60, HALF = 5, X = HALF + RoadClearance.verge() + Scenery.STONE_OUT_M;

// A straight road along +z with a row of `link` along its +x edge
function world(link) {
    const route = new WorldRoute(samplesOf(straight(3000), {}), {});
    const ground = new WorldGround(route, fakeData({ tiles: allTiles(-1, 0, -1, 6), zone: x => (Math.abs(x) <= HALF ? 1 : 0) }));
    const y = 100 - Scenery.STONE_SINK_M, sites = [];
    for (let z = 0; z < 400; z += Scenery.STONE_GAP_M) sites.push({ x: X, y, z, next: { x: X, y: 100, z: z + Scenery.STONE_GAP_M }, link });
    const scenery = { perTile: new Map([['0,0', { stoneSites: sites }]]), houseAt: () => null };
    scenery.edgeAt = Scenery.prototype.edgeAt;
    return { physics: WorldPhysics, route, ground, scenery };
}

function ride(link, { angle, speed, x = HALF - 0.5, up = 0, seconds = 1.2 }) {
    const env = world(link), v = new Vehicle(new THREE.Scene(), null, CHARACTERS[0], CHARACTERS[0].bikes[0], { model: false });
    v.environment = env;
    v.assistLevel = 'off';
    v.position.set(x, 100 + up, 40);
    v.yawAngle = angle * Math.PI / 180;
    v.speed = speed;
    v.findNearestRoadSegment();
    let most = -Infinity;
    for (let i = 0; i < seconds / DT && !v.crashed; i++) {
        v.update(DT, 0, 0, 0, 0);
        most = Math.max(most, v.position.x);
    }
    return { crashed: v.crashed, why: printed.slice(-3).join(' '), most, brushes: v.brushes || 0 };
}

describe('the guard of the road\'s edge', () => {
    test.each([['blocks', 'wall'], ['rubble', 'wall'], ['wBeam', 'guardrail'], ['tubes', 'railing'], ['timberRails', 'fence']])('%s stops a bike', (link, label) => {
        expect(EdgeStyles.LINKS[link].solid).toBe(label);
        const glance = ride(link, { angle: 5, speed: 15 });
        expect(glance.crashed).toBe(false);
        expect(glance.brushes).toBeGreaterThan(0);
        expect(glance.most).toBeLessThan(X);
        const square = ride(link, { angle: 80, speed: 20 });
        expect(square.crashed).toBe(true);
        expect(square.why).toContain(`Rode into a ${label}`);
        expect(square.most).toBeLessThan(X + 0.3);
    });

    test.each(['kerb'])('%s does not', (link) => {
        expect(ride(link, { angle: 80, speed: 20, seconds: 0.3 }).most).toBeGreaterThan(X + 1);
    });

    test('a bike over its top is not in it, and past the ends of the row there is nothing', () => {
        const { scenery } = world('blocks'), top = 100 + EdgeStyles.LINKS.blocks.bars[0][0];
        expect(scenery.edgeAt(X, 40, 0.3, top - 0.05)).toBeTruthy();
        expect(scenery.edgeAt(X, 40, 0.3, top + 0.05)).toBe(null);
        expect(scenery.edgeAt(X, 403, 0.3, 100)).toBe(null);
        expect(scenery.edgeAt(X - 1, 40, 0.3, 100)).toBe(null);
    });
});
