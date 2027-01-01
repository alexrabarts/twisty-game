import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';

const { WorldRail, RailMesh } = loadGame();

// A straight track along z at height 0, a sample every 5 m, over the land `landAt`: what is drawn at its right edge
const built = (landAt, roads = () => {}) => {
    const n = 21, col = f => Float64Array.from({ length: n }, (_, i) => f(i));
    const pc = { id: 0, n, x: col(() => 0), y: col(() => 0), z: col(i => i * 5), s: col(i => i * 5), f: new Uint16Array(n), heading: col(() => 0), section: WorldRail.SECTION.narrow, formation: col(() => -0.5) };
    const draw = new RailMesh({ pieces: [pc], stations: [] }, { landAt, roads });
    const out = { positions: [], colours: [] };
    for (let i = 0; i < n - 1; i++) draw.bed(out, pc, i);
    const half = WorldRail.bedHalf(pc, 0), rows = p => Array.from({ length: p.length / 3 }, (_, i) => p.slice(3 * i, 3 * i + 3));
    return { half, drawn: rows(out.positions), bank: rows(draw.bank.positions), wall: rows(out.positions).filter(p => Math.abs(Math.abs(p[0]) - half) < 0.01) };
};

describe('the side of a bed over lower land', () => {
    test('a bank goes down into land that takes it', () => {
        const land = () => -3, { bank, half } = built(land);
        const feet = bank.filter(p => Math.abs(p[0]) > half + 0.1);
        expect(feet.length).toBeGreaterThan(0);
        for (const p of feet) expect(p[1]).toBeLessThanOrEqual(land(p[0], p[2]));
    });

    // Oberalp to Disentis km 7.2: the banks ended in the air over a slope as steep as they were
    test('on a slope as steep as the bank, a wall holds it and no bank is laid', () => {
        const { bank, wall, half } = built(x => -2 - Math.max(0, Math.abs(x) - 2) * 1.2);
        expect(bank).toHaveLength(0);
        for (let z = 0; z <= 100; z += 5) expect(Math.min(...wall.filter(p => Math.abs(p[2] - z) < 0.01).map(p => p[1]))).toBeLessThan(-2 - (half - 2) * 1.2);
    });

    test('over land with teeth, the wall goes down past the lowest of them', () => {
        const teeth = z => (Math.floor(z / 8) % 2 ? -9 : -0.6), { wall } = built((x, z) => teeth(z) - Math.max(0, Math.abs(x) - 2) * 1.2);
        for (let z = 20; z <= 80; z += 5) expect(Math.min(...wall.filter(p => Math.abs(p[2] - z) < 0.01).map(p => p[1]))).toBeLessThan(-9);
    });

    // A road 3.2 m under the bed goes across it at z 50, in the open or in its own tunnel
    const across = (y, tube) => (x, z, margin, fn) => { const depth = 4 - Math.abs(z - 50); if (depth >= -margin) fn({ road: 1, depth, y, x, z: 50, tube }); };
    const over = drawn => Math.min(...drawn.filter(p => Math.abs(p[2] - 50) < 3.5).map(p => p[1]));

    test('a road under it in the open has its room below the deck', () => {
        const { drawn } = built(() => -0.1, across(-3.6, false));
        expect(over(drawn)).toBeGreaterThan(-3.6 + 2.7);
    });

    // Wassen: the end faces of an opening stood in the ride's tunnel 10 m under a siding
    test('a road in its own tunnel under it makes no opening', () => {
        const land = () => -0.6, low = d => Math.min(...d.map(p => p[1]));
        expect(low(built(land, across(-9, true)).drawn)).toBeCloseTo(low(built(land).drawn), 6);
        expect(low(built(land, across(-9, false)).drawn)).toBeLessThan(-6);
    });
});

// The lake road before Interlaken: the earth over a tunnel's mouth ran out 10 m over a hillside as steep as itself and ended in the air
describe('the earth over a tunnel\'s mouth', () => {
    const over = land => {
        const n = 21, col = f => Float64Array.from({ length: n }, (_, i) => f(i));
        const pc = { id: 0, n, x: col(() => 0), y: col(() => 0), z: col(i => i * 5), s: col(i => i * 5), f: new Uint16Array(n).fill(WorldRail.FLAG.tunnel), heading: col(() => 0), section: WorldRail.SECTION.narrow, formation: col(() => -0.5) };
        const draw = new RailMesh({ pieces: [pc], stations: [] }, { landAt: land, roads: () => {} }), out = { positions: [], colours: [] }, half = WorldRail.tubeHalf(pc, 4);
        draw.bank = { positions: [], shades: [] };
        draw.cover(out, pc, 4, 1, half, pc.section.roof);
        const rows = p => Array.from({ length: p.length / 3 }, (_, i) => p.slice(3 * i, 3 * i + 3));
        return { edge: half + 0.3, bank: rows(draw.bank.positions), wall: rows(out.positions) };
    };

    test('lies as a bank on land that takes it, with no wall', () => {
        const { bank, wall, edge } = over((x, z) => (z > 45 ? 20 : 1));
        expect(Math.max(...bank.map(p => Math.abs(p[0])))).toBeGreaterThan(edge + 3);
        expect(wall).toHaveLength(0);
    });

    test('is held by a wall down to the land where the hill falls away faster', () => {
        const land = (x, z) => (z > 45 ? 20 : 2 - x * 1.2), { bank, wall, edge } = over(land);
        expect(Math.max(...bank.map(p => p[0]))).toBeCloseTo(edge, 6);
        for (let z = 20; z < 45; z += 5) {
            const side = wall.filter(p => Math.abs(p[0] - edge) < 0.01 && Math.abs(p[2] - z) < 0.01).map(p => p[1]);
            expect(Math.min(...side)).toBeLessThan(land(edge, z));
            expect(Math.max(...side)).toBeGreaterThan(land(edge, z) + 3);
        }
    });
});

// Brienz: the walls of a cutting stood up from a tunnel's lining to the land over the tube, and their tops lay across the ride
test('a tunnel\'s lining has no walls of a cutting, open track deep in the land has', () => {
    const tops = tunnel => {
        const n = 5, col = f => Float64Array.from({ length: n }, (_, i) => f(i));
        const pc = { id: 0, n, x: col(() => 0), y: col(() => 0), z: col(i => i * 5), s: col(i => i * 5), f: new Uint16Array(n).fill(tunnel ? WorldRail.FLAG.tunnel : 0), heading: col(() => 0), section: WorldRail.SECTION.narrow, formation: col(() => -0.5) };
        const draw = new RailMesh({ pieces: [pc], stations: [] }, { landAt: () => 7, roads: () => {} }), out = { positions: [], colours: [] };
        draw.bed(out, pc, 1);
        return out.positions.filter((_, i) => i % 3 === 1).filter(y => y > 6).length;
    };
    expect(tops(false)).toBeGreaterThan(0);
    expect(tops(true)).toBe(0);
});

// Oberalp to Disentis km 7.3: each stretch of the wall found the road's edge by itself, to half a metre, and where two
// met there was a gap from the road to the bank
test('a wall along a road that comes nearer is one smooth face with no gap, and never in the road', () => {
    const n = 21, col = f => Float64Array.from({ length: n }, (_, i) => f(i)), edge = z => 6.2 - z * 0.017;
    const roads = (x, z, margin, fn) => { const depth = x - edge(z); if (depth >= -margin) fn({ road: 1, depth, y: -5, x, z }); };
    const pc = { id: 0, n, x: col(() => 0), y: col(() => 0), z: col(i => i * 5), s: col(i => i * 5), f: new Uint16Array(n), heading: col(() => 0), section: WorldRail.SECTION.narrow, formation: col(() => -0.5) };
    const draw = new RailMesh({ pieces: [pc], stations: [] }, { landAt: () => -5, roads }), out = { positions: [], colours: [] };
    draw.strips = [];
    for (let i = 0; i < n - 1; i++) draw.bed(out, pc, i);
    draw.banks(out);
    const p = k => out.positions.slice(3 * k, 3 * k + 3), walls = (out.stones || []).map(w => [p(w.at), p(w.at + 1)]).filter(([a]) => a[0] > 0).sort((a, b) => Math.min(a[0][2], a[1][2]) - Math.min(b[0][2], b[1][2]));
    expect(walls.length).toBeGreaterThan(3);
    let at = null;
    for (const w of walls) {
        const [a, b] = w[0][2] < w[1][2] ? w : [w[1], w[0]];
        if (at) expect(Math.hypot(a[0] - at[0], a[2] - at[2])).toBeLessThan(1e-6);
        for (const q of [a, b]) { expect(q[0]).toBeLessThan(edge(q[2]) - 0.55); expect(q[0]).toBeGreaterThan(edge(q[2]) - 1.1); }
        at = b;
    }
    expect(at[2]).toBeCloseTo(100, 6);
    // (the masonry in a mesh of its own, its light the way out of the wall)
    const { rest, mesh } = RailMesh.wallMesh(out);
    expect(rest.positions.length + mesh.geometry.attributes.position.count * 3).toBe(out.positions.length);
});
