import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';

const { WorldRail, RailMesh, RoadMesh } = loadGame();

// A straight narrow-gauge piece along z, a sample every 3 m, with a road `gap` m over the rail between z 140 and 150
const straight = gap => {
    const n = 101, col = f => Float64Array.from({ length: n }, (_, i) => f(i));
    const pc = { id: 0, n, x: col(() => 0), y: col(() => 0), z: col(i => i * 3), s: col(i => i * 3), f: new Uint16Array(n), heading: col(() => 0), section: WorldRail.SECTION.narrow };
    const draw = new RailMesh({ pieces: [pc], stations: [] }, { roads: (x, z, margin, fn) => { if (z > 140 - margin && z < 150 + margin) fn({ y: gap }); } });
    draw.cx = 0;
    draw.cz = 150;
    return { pc, draw, line: WorldRail.SECTION.narrow.wired };
};

describe('the overhead line under a road', () => {
    test('comes down under the deck of a low bridge', () => {
        const { pc, draw } = straight(5.4);
        for (let i = 47; i <= 50; i++) expect(draw.lineTop(pc, i)).toBeLessThan(5.4 - RoadMesh.DECK_M);
    });

    test('goes back to its own height along the track, with no step', () => {
        const { pc, draw, line } = straight(5.4);
        expect(draw.lineTop(pc, 5)).toBeGreaterThan(line.catenaryY);
        for (let i = 0; i + 1 < pc.n; i++) expect(Math.abs(draw.lineTop(pc, i + 1) - draw.lineTop(pc, i))).toBeLessThanOrEqual(3 * RailMesh.LINE_FALL + 1e-9);
    });

    test('keeps its own height under a high bridge and where no road crosses', () => {
        const { pc, draw } = straight(9);
        expect(draw.lineTop(pc, 48)).toBe(Infinity);
    });
});
