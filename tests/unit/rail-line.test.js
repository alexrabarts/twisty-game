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

    test('is straight from mast to mast in a bend, near the track all the way, and the carrier hangs over the contact wire', () => {
        const n = 101, R = 150, step = 3, col = f => Float64Array.from({ length: n }, (_, i) => f(i));
        const pc = { id: 0, n, x: col(i => R * (1 - Math.cos(i * step / R))), y: col(() => 0), z: col(i => R * Math.sin(i * step / R)), s: col(i => i * step), f: new Uint16Array(n), heading: col(i => i * step / R), section: WorldRail.SECTION.narrow };
        const draw = new RailMesh({ pieces: [pc], stations: [] }, {});
        const masts = draw.spansOf(pc).filter(m => m.mast);
        for (let k = 0; k + 1 < masts.length; k++) {
            const [a, b, m] = [masts[k].s, masts[k + 1].s, (masts[k].s + masts[k + 1].s) / 2].map(s => draw.lineAt(pc, s, 0));
            expect(Math.hypot((a.x + b.x) / 2 - m.x, (a.z + b.z) / 2 - m.z)).toBeLessThan(1e-6);
            expect(m.carrier).toBeGreaterThan(m.contact + 0.1);
            expect(m.carrier).toBeLessThan(a.carrier);
        }
        for (let i = 0; i < n; i++) { const p = draw.lineAt(pc, pc.s[i], 0); expect(Math.hypot(p.x - pc.x[i], p.z - pc.z[i])).toBeLessThan(RailMesh.SPAN_OFF_M + RailMesh.STAGGER_M + 0.1); }
    });
});

describe('the land of a track high over a road', () => {
    // A track along z at x = 200, its bed `high` m over flat land, whose nodes at x = 224 and over are a road's own bank
    const shaped = high => {
        const n = 171, col = f => Float64Array.from({ length: n }, (_, i) => f(i));
        const pc = { id: 0, n, x: col(() => 200), y: col(() => high), z: col(i => i * 3), s: col(i => i * 3), f: new Uint16Array(n), heading: col(() => 0), formation: col(() => 0), section: WorldRail.SECTION.narrow };
        const rail = Object.assign(Object.create(WorldRail.prototype), { near: () => Array.from({ length: n - 1 }, (_, i) => ({ pc, i })) });
        const zones = new Uint8Array(65 * 65).map((_, k) => k % 65 >= 28 ? 2 : 0), tile = { tx: 0, tz: 0, heights: new Float32Array(65 * 65), zones };
        rail.shapeTile(tile);
        return Array.from(tile.heights.slice(32 * 65, 33 * 65));
    };

    test('has no fill on the road\'s bank that ends as a spike', () => {
        const row = shaped(30);
        expect(row[25]).toBeCloseTo(30, 3);
        expect(Math.max(...row.slice(28))).toBeLessThanOrEqual(WorldRail.CELL_M * WorldRail.BATTER);
    });

    test('has one on it where the fill is low enough to run out', () => {
        expect(Math.max(...shaped(12).slice(28))).toBeGreaterThan(0);
    });
});
