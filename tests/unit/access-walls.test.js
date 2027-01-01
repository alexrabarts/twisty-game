// A way to a house that a dry-stone wall holds up is solid to what comes at it from below, and no hindrance to a bike on
// the way itself (AccessWorld.solidAt, asked through Scenery.edgeAt)
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';

const { AccessWorld, WorldAccess, Scenery } = loadGame();

// A straight way along z, 3 m wide, at height 100, its rows 3 m apart; the land `deep` metres under it on both sides
const way = deep => {
    const rows = Array.from({ length: 8 }, (_, k) => ({ x: 0, y: 100, z: k * 3, heading: 0, width: 3 }));
    const world = Object.create(AccessWorld.prototype);
    world.solids = AccessWorld.bank(rows, () => 100 - deep).solids;
    return world;
};

describe('the walls under the ways to the houses', () => {
    test('a wall is met from the land below it, on both sides of the way', () => {
        const world = way(12);
        for (const side of [-1, 1]) expect(world.solidAt(side * 1.6, 10, 0.3, 89)).toMatchObject({ label: 'wall' });
        expect(world.solidAt(4, 10, 0.3, 89)).toBe(null);
        expect(world.solidAt(1.6, 40, 0.3, 89)).toBe(null);
    });
    test('a bike on the way rides along its edge', () => {
        for (const x of [-1.5, 0, 1.5]) expect(way(12).solidAt(x, 10, 0.3, 99.9)).toBe(null);
    });
    test('a bike on a road far below the land at the wall is not in it', () => {
        expect(way(12).solidAt(1.6, 10, 0.3, 70)).toBe(null);
    });
    test('a bank that runs out into the land is ridden over', () => {
        expect(way(0.3).solids).toEqual([]);
    });
    test('the edge of the road asks for them', () => {
        const scenery = { perTile: new Map(), edgeAt: Scenery.prototype.edgeAt, ways: way(12) };
        expect(scenery.edgeAt(1.6, 10, 0.3, 89)).toBeTruthy();
        scenery.ways = null;
        expect(scenery.edgeAt(1.6, 10, 0.3, 89)).toBe(null);
    });
});
