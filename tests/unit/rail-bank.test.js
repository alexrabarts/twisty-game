import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';

const { WorldRail, RailMesh } = loadGame();

// A straight track along z at height 0, a sample every 5 m, over the land `landAt`: what is drawn at its right edge
const built = (landAt) => {
    const n = 21, col = f => Float64Array.from({ length: n }, (_, i) => f(i));
    const pc = { id: 0, n, x: col(() => 0), y: col(() => 0), z: col(i => i * 5), s: col(i => i * 5), f: new Uint16Array(n), heading: col(() => 0), section: WorldRail.SECTION.narrow, formation: col(() => -0.5) };
    const draw = new RailMesh({ pieces: [pc], stations: [] }, { landAt, roads: () => {} });
    const out = { positions: [], colours: [] };
    for (let i = 0; i < n - 1; i++) draw.bed(out, pc, i);
    const half = WorldRail.bedHalf(pc, 0), rows = p => Array.from({ length: p.length / 3 }, (_, i) => p.slice(3 * i, 3 * i + 3));
    return { half, bank: rows(draw.bank.positions), wall: rows(out.positions).filter(p => Math.abs(Math.abs(p[0]) - half) < 0.01) };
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
});
