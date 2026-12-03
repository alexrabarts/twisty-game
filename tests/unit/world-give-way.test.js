// Where a side road meets a road with the right of way over it (.agent/system/world.md, "One set of markings where two
// roads meet"): one give-way line along that road's edge, set back and as wide square to the edge whatever the angle
// the side road leaves at; none on a piece of road that lies inside the junction; and the main road's edge line whole
// on the rows of a mouth a side road crosses, left out by the shader over the metres it covers. Built with the real
// RoadMesh on synthetic rows (airolo-lookout j31: a 5 m stub, an 8 m road leaving at 54 degrees, a 3 m road beside).
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';

const game = loadGame();
const { RoadMesh, RoadSurface } = game;

const row = (x, z, heading, over = {}) => ({ x, y: 100, z, heading, width: 6, bits: 0, centre: 1, left: 1, right: 1, ...over });
// A side road from (0, 0) at `heading` (0 is +z), `n` rows `step` metres apart
const road = (heading, n, step = 4, over = {}) => Array.from({ length: n }, (_, i) => row(Math.sin(heading) * i * step, Math.cos(heading) * i * step, heading, over));
// The main road's carriageway: the half plane x < `edge` (its edge along +z), as RoadMesh.ribbon's `yields` reads it
const mainRoad = edge => (x) => (x <= edge ? edge - x : null);
const cutOf = geometry => {
    const a = geometry.attributes.roadPaintCut;
    return Array.from({ length: a.count }, (_, i) => [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)]);
};

describe('the give-way line where a side road meets a road with the right of way', () => {
    test('a square side road: its lines stop at the edge, and the line is not stretched', () => {
        // (leaves along +x, square to the main road whose edge is at x = 2)
        const { geometry } = RoadMesh.ribbon(road(Math.PI / 2, 6), 0, null, true, null, mainRoad(2));
        const cuts = cutOf(geometry);
        for (const [from, , stretch] of cuts) {
            expect(from).toBeGreaterThan(1.5);
            expect(from).toBeLessThan(2.3);
            expect(stretch).toBeCloseTo(1, 1);
        }
    });

    test('a side road that leaves at 30 degrees: the line is stretched along the road by 1 / sin 30', () => {
        const a = Math.PI / 6;
        const { geometry } = RoadMesh.ribbon(road(a, 8), 0, null, true, null, mainRoad(3));
        const stretches = cutOf(geometry).map(c => c[2]);
        for (const s of stretches) expect(s).toBeCloseTo(1 / Math.sin(a), 0);
        // (a line square to the edge 0.3 m wide is 0.6 m along a road at 30 degrees)
        expect(Math.min(...stretches)).toBeGreaterThan(1.8);
    });

    test('a short piece that lies inside the junction draws no give-way line at either end', () => {
        // (5 m along -x from x = 0, the main road's carriageway reaching to x = 8: the whole piece inside it)
        const { geometry } = RoadMesh.ribbon(road(-Math.PI / 2, 3, 2.5), 0, null, true, null, x => (x >= -8 ? x + 8 : null));
        for (const [, , a, b] of cutOf(geometry)) {
            expect(a).toBe(0);
            expect(b).toBe(0);
        }
    });

    test('a road that meets no road with the right of way has no give-way line', () => {
        const { geometry } = RoadMesh.ribbon(road(Math.PI / 2, 6), 0, null, true, null, () => null);
        for (const [, , a, b] of cutOf(geometry)) {
            expect(a).toBe(0);
            expect(b).toBe(0);
        }
    });

    test('the give-way line lies at the edge, as wide as the edge line is set in, square to it', () => {
        const G = RoadSurface.MARKINGS.giveWay;
        expect(G.backM + G.widthM).toBeLessThanOrEqual(RoadSurface.MARKINGS.edge.insetM + G.widthM);
        expect(G.clearM).toBeGreaterThan(0);
    });
});

describe("the main road's edge line at a side road's mouth", () => {
    const E = RoadSurface.EDGE;
    const edgeOf = rows => {
        const { geometry } = RoadMesh.ribbon(rows, 0);
        const e = geometry.attributes.edge;
        return Array.from({ length: rows.length }, (_, k) => [e.getX(k * 7), e.getY(k * 7)]);
    };
    test('whole on the rows where a side road crosses its edge as drawn (the shader leaves it out over those metres)', () => {
        const rows = Array.from({ length: 5 }, (_, i) => ({ ...row(0, i * 4, 0), width: 10, s: i * 4, left: E.broken, mouthL: true, cutL: [5, 4.5, 11, 12] }));
        for (const [l] of edgeOf(rows)) expect(l).toBe(E.solid);
    });
    test('broken across the mouth where no side road crosses at its height', () => {
        const rows = Array.from({ length: 5 }, (_, i) => ({ ...row(0, i * 4, 0), width: 10, s: i * 4, left: E.broken, mouthL: true }));
        for (const [l] of edgeOf(rows)) expect(l).toBe(E.broken);
    });
});
