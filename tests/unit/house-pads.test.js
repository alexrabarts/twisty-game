// A house of the map is set on a level plot (tools/world/bench.mjs `houses`): the land within its footprint and
// HOUSE_RING_M round it, and a cell's diagonal more, is laid at the pad's level, the mean of the land under the footprint
// and its ring, cut on the uphill side and filled on the downhill side; past the pad the cut rises back to the land at
// 1:1 and the fill falls to it at the roads' batter (1:1.5); a road's strip and earthwork keep their land, and a cut
// deeper than HOUSE_CUT_MAX_M leaves the house on its slope. A synthetic straight road on a hillside, with houses above
// it and beside it.
import { describe, test, expect } from '@jest/globals';
import { createBencher, TILE_M, CELL_M, TILE_N, EARTHWORK_M, HOUSE_CUT_MAX_M, BATTER } from '../../tools/world/bench.mjs';

const RING_M = 1.5;
const FLAT_M = RING_M + CELL_M * Math.SQRT2;

// A road along x at z = 0, 6 m wide, on land rising across it at `slope`
function world(slope) {
    const n = 101;
    const edge = {
        x: Float64Array.from({ length: n }, (_, i) => 100 + i * 4), z: new Float64Array(n), y: new Float64Array(n).fill(1000),
        heading: new Float64Array(n).fill(Math.PI / 2), width: new Float32Array(n).fill(6), flags: new Uint8Array(n),
        spacing: 4, cls: '4m Strasse', onRide: true, length: 400
    };
    return { edges: [edge], demAt: (x, z) => 1000 + slope * z };
}

// The height of node (gi, gj) as the bencher writes it into its tile
function nodeOf(bencher, gi, gj) {
    const tx = Math.floor(gi / (TILE_N - 1)), tz = Math.floor(gj / (TILE_N - 1));
    const t = bencher.tile(tx, tz);
    return t.heights[(gj - tz * (TILE_N - 1)) * TILE_N + (gi - tx * (TILE_N - 1))];
}

// How far (x, z) lies outside a footprint
function outside(h, x, z) {
    const dx = x - h.x, dz = z - h.z, s = Math.sin(h.heading), c = Math.cos(h.heading);
    return Math.hypot(Math.max(0, Math.abs(dx * s + dz * c) - h.d / 2), Math.max(0, Math.abs(dx * c - dz * s) - h.w / 2));
}

describe('a house on a slope is set on a level pad', () => {
    // 50 m up a 0.3 slope from the road: well past its earthwork
    const house = { x: 300, z: 60, w: 9, d: 14, heading: 0.4, kind: 1 };
    const { edges, demAt } = world(0.3);
    const plain = createBencher({ edges, demAt });
    const padded = createBencher({ edges, demAt, houses: [house] });
    const nodes = [];
    for (let gi = Math.floor((house.x - 50) / CELL_M); gi <= Math.ceil((house.x + 50) / CELL_M); gi++) {
        for (let gj = Math.floor((house.z - 50) / CELL_M); gj <= Math.ceil((house.z + 50) / CELL_M); gj++) {
            nodes.push({ gi, gj, out: outside(house, gi * CELL_M, gj * CELL_M), before: nodeOf(plain, gi, gj), after: nodeOf(padded, gi, gj) });
        }
    }
    // The pad's level: the mean of the land under the footprint and its ring (on a plane, the land at its middle), raised
    // as far as holds the cut at the pad's uphill edge to HOUSE_CUT_MAX_M
    const mean = demAt(house.x, house.z);
    const level = nodes.filter(n => n.out === 0)[0].after;

    test('the level is the mean of the land under the plot, raised no more than holds the uphill cut', () => {
        expect(level).toBeGreaterThanOrEqual(mean - 1e-3);
        const high = Math.max(...nodes.filter(n => n.out <= FLAT_M).map(n => n.before));
        expect(level).toBeCloseTo(Math.max(mean, high - HOUSE_CUT_MAX_M), 2);
    });

    test('the bencher counts the pad', () => {
        expect(padded.houses).toMatchObject({ cut: 1, filled: 1, skipped: 0 });
    });

    test('every node within the footprint, its ring and a cell\'s diagonal more is at the level: cut uphill, filled downhill', () => {
        const flat = nodes.filter(n => n.out <= FLAT_M);
        expect(flat.length).toBeGreaterThan(6);
        // (at the level within the ring; at the pad's edge a node stands up to 1.5 m off it where a bank holds it to the
        // land beside it, 8 m on: the ring's triangles stay level, below)
        for (const n of flat) expect(Math.abs(n.after - level)).toBeLessThanOrEqual(n.out <= RING_M ? 0.05 : 1.5);
        expect(flat.some(n => n.before > level + 1)).toBe(true);
        expect(flat.some(n => n.before < level - 1)).toBe(true);
    });

    test('past the pad the cut rises back to the land no steeper than 1:1 and the fill falls to it no steeper than 1:1.5', () => {
        const at = new Map(nodes.map(n => [`${n.gi},${n.gj}`, n]));
        let fills = 0;
        for (const n of nodes) {
            if (n.out <= FLAT_M) continue;
            if (n.after > n.before + 1e-3) fills++;
            // (between the land and the pad's level)
            expect(Math.min(n.before, level) - 1e-3).toBeLessThanOrEqual(n.after);
            expect(n.after).toBeLessThanOrEqual(Math.max(n.before, level + 0.5) + 1e-3);
            for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
                const m = at.get(`${n.gi + a},${n.gj + b}`);
                if (!m) continue;
                if (n.after < n.before - 1e-3) expect(m.after - n.after).toBeLessThanOrEqual(CELL_M + 1e-3);
                if (n.after > n.before + 1e-3) expect(n.after - m.after).toBeLessThanOrEqual(CELL_M * BATTER + 1e-3);
            }
        }
        expect(fills).toBeGreaterThan(0);
    });

    test('the land within the ring is the level, read anywhere on the drawn triangles: no fall for a footing to take', () => {
        const t = new Map();
        const at = (x, z) => {
            const fx = x / CELL_M, fz = z / CELL_M, gi = Math.floor(fx), gj = Math.floor(fz), u = fx - gi, v = fz - gj;
            const h = (a, b) => { const k = `${a},${b}`; if (!t.has(k)) t.set(k, nodeOf(padded, a, b)); return t.get(k); };
            return u + v <= 1 ? h(gi, gj) * (1 - u - v) + h(gi + 1, gj) * u + h(gi, gj + 1) * v : h(gi + 1, gj + 1) * (u + v - 1) + h(gi, gj + 1) * (1 - u) + h(gi + 1, gj) * (1 - v);
        };
        let worst = 0;
        for (let x = house.x - 15; x <= house.x + 15; x += 0.5) for (let z = house.z - 15; z <= house.z + 15; z += 0.5) {
            if (outside(house, x, z) <= RING_M) worst = Math.max(worst, Math.abs(at(x, z) - level));
        }
        expect(worst).toBeLessThanOrEqual(0.05);
    });
});

describe('a pad keeps off a road\'s earthwork, and a deep cut leaves the house on its slope', () => {
    test('a house beside the road cuts no node within the strip and its earthwork', () => {
        const house = { x: 300, z: 14, w: 9, d: 14, heading: 0, kind: 1 };
        const { edges, demAt } = world(0.3);
        const plain = createBencher({ edges, demAt });
        const padded = createBencher({ edges, demAt, houses: [house] });
        let cut = 0;
        for (let gi = Math.floor(250 / CELL_M); gi <= Math.ceil(350 / CELL_M); gi++) {
            for (let gj = -4; gj <= 8; gj++) {
                const before = nodeOf(plain, gi, gj), after = nodeOf(padded, gi, gj);
                if (Math.abs(gj * CELL_M) <= 3 + 1.1 + 0.5 + EARTHWORK_M) expect(after).toBe(before);
                else if (after < before) cut++;
            }
        }
        expect(cut).toBeGreaterThan(0);
    });

    // Where a pad reaches a node that keeps its height (the road's earthwork here, up the slope from a house under the
    // road), its bank rises to that node's land at 1:1: cut to the pad's level next to it, a drawn triangle stood
    // steeper (world-spikes `setback`)
    test('the bank rises to a node that keeps its height no steeper than 1:1 across any drawn triangle', () => {
        const house = { x: 300, z: -40, w: 9, d: 14, heading: 0, kind: 1 };
        const { edges, demAt } = world(0.6);
        const plain = createBencher({ edges, demAt });
        const padded = createBencher({ edges, demAt, houses: [house] });
        expect(padded.houses.cut).toBe(1);
        let pairs = 0;
        for (let gi = Math.floor(260 / CELL_M); gi <= Math.ceil(340 / CELL_M); gi++) {
            for (let gj = -10; gj <= 0; gj++) {
                const y = nodeOf(padded, gi, gj);
                if (!(y < nodeOf(plain, gi, gj))) continue;
                for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
                    const other = nodeOf(padded, gi + a, gj + b);
                    if (other === nodeOf(plain, gi + a, gj + b)) pairs++;
                    expect(other - y).toBeLessThanOrEqual(CELL_M + 1e-3);
                }
            }
        }
        // (and no filled node stands more than a cell's run at the batter over a node beside it)
        for (let gi = Math.floor(260 / CELL_M); gi <= Math.ceil(340 / CELL_M); gi++) {
            for (let gj = -10; gj <= 0; gj++) {
                const y = nodeOf(padded, gi, gj);
                if (!(y > nodeOf(plain, gi, gj))) continue;
                for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
                    expect(y - nodeOf(padded, gi + a, gj + b)).toBeLessThanOrEqual(CELL_M * BATTER + 1e-3);
                }
            }
        }
        expect(pairs).toBeGreaterThan(0);
    });

    test(`a cut deeper than ${HOUSE_CUT_MAX_M} m leaves the land as it was`, () => {
        // A big house far up a 0.9 slope: the pad's uphill side would go 10 m and more into the hill
        const house = { x: 300, z: 120, w: 12, d: 18, heading: 0, kind: 1 };
        const { edges, demAt } = world(0.9);
        const plain = createBencher({ edges, demAt });
        const padded = createBencher({ edges, demAt, houses: [house] });
        expect(padded.houses).toMatchObject({ cut: 0, skipped: 1 });
        for (let gi = 30; gi <= 45; gi++) for (let gj = 10; gj <= 20; gj++) expect(nodeOf(padded, gi, gj)).toBe(nodeOf(plain, gi, gj));
    });

    test('a wall of the map cuts nothing', () => {
        const { edges, demAt } = world(0.3);
        const padded = createBencher({ edges, demAt, houses: [{ x: 300, z: 60, w: 2, d: 30, heading: 0, kind: 4 }] });
        expect(padded.houses).toMatchObject({ cut: 0, skipped: 0 });
    });
});
