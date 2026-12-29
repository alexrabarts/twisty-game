/**
 * @jest-environment node
 */
// The asphalt in a junction's corner (RoadMesh.cutQuad, cutRim; WorldData.taper): one sheet cut to a curve, closed at every
// edge, so no triangle of it stands loose over the grass.
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';

const { RoadMesh, WorldData } = loadGame(undefined, []);
const at = (x, z, f, y = 10) => ({ p: [x, y, z], f });
const triangles = out => Array.from({ length: out.positions.length / 9 }, (_, i) => [0, 3, 6].map(k => out.positions.slice(i * 9 + k, i * 9 + k + 3)));
const flat = t => Math.abs(t[0][1] - t[1][1]) < 1e-9 && Math.abs(t[0][1] - t[2][1]) < 1e-9;
const area = t => Math.abs((t[1][0] - t[0][0]) * (t[2][2] - t[0][2]) - (t[2][0] - t[0][0]) * (t[1][2] - t[0][2])) / 2;

describe('the asphalt in a corner', () => {
    test('a quad is kept up to the curve, and no farther', () => {
        const out = { positions: [], shades: [] };
        // (outside from x = 0.5 on)
        RoadMesh.cutQuad(out, at(0, 0, -0.5), at(0, 1, -0.5), at(1, 1, 0.5), at(1, 0, 0.5), [1, 1, 1]);
        const top = triangles(out).filter(flat);
        expect(top.reduce((sum, t) => sum + area(t), 0)).toBeCloseTo(0.5, 9);
        for (const t of top) for (const p of t) expect(p[0]).toBeLessThanOrEqual(0.5 + 1e-9);
    });

    test('its cut edge comes down to where the rim says, along the whole cut', () => {
        const out = { positions: [], shades: [] };
        RoadMesh.cutQuad(out, at(0, 0, -0.5), at(0, 1, -0.5), at(1, 1, 0.5), at(1, 0, 0.5), [1, 1, 1], () => 8.7);
        const low = triangles(out).filter(t => !flat(t)).flat().filter(p => p[1] < 9.9);
        expect(low.length).toBeGreaterThan(0);
        for (const p of low) { expect(p[1]).toBe(8.7); expect(p[0]).toBeCloseTo(0.5, 9); }
        expect(Math.min(...low.map(p => p[2]))).toBeCloseTo(0, 9);
        expect(Math.max(...low.map(p => p[2]))).toBeCloseTo(1, 9);
    });

    test('nothing is drawn outside, and an open side is closed only as far as it lies inside', () => {
        const none = { positions: [], shades: [] };
        RoadMesh.cutQuad(none, at(0, 0, 0.1), at(0, 1, 0.1), at(1, 1, 0.5), at(1, 0, 0.5), [1, 1, 1]);
        RoadMesh.cutRim(none, at(0, 0, 0.1), at(1, 0, 0.5), [1, 1, 1], () => 9);
        expect(none.positions).toHaveLength(0);
        const some = { positions: [], shades: [] };
        RoadMesh.cutRim(some, at(0, 0, -0.25), at(1, 0, 0.75), [1, 1, 1], () => 9);
        const x = triangles(some).flat().map(p => p[0]);
        expect(Math.min(...x)).toBe(0);
        expect(Math.max(...x)).toBeCloseTo(0.25, 9);
    });
});

test('a side road narrows to the next one\'s width at the node they share', () => {
    const n = 21, samples = { x: Float64Array.from({ length: n }, (_, i) => i * 2), z: new Float64Array(n), width: new Float32Array(n).fill(6), flags: new Uint8Array(n) };
    WorldData.taper({ tapers: [{ key: 'b', width: 4, run: WorldData.TAPER_RUN }] }, samples);
    expect(samples.width[n - 1]).toBeCloseTo(4, 5);
    expect(samples.width[0]).toBeCloseTo(6, 5);
    for (let i = 1; i < n; i++) expect(samples.width[i]).toBeLessThanOrEqual(samples.width[i - 1] + 1e-6);
});
