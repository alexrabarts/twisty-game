/**
 * @jest-environment node
 */
// The welfare corner's toilet and cabin (tools/blender/roadworks_welfare.py, assets/roadworks/toilet.glb and
// cabin.glb), and the road roller (roadworks_roller.py, roller.glb): three levels each, inside the procedural piece's box that the physics and the layout read, within their
// triangle budgets and bytes, every material one sided, and no name in a file but the levels' and the materials' own
// (no maker's name, sign or lettering). The game swaps each in for its procedural piece (Roadworks.dressModel).
import { describe, test, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { modelStats, trianglesOf } from '../../tools/model-stats.mjs';
import { loadGame } from '../helpers/load-game.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const PIECES = {
    toilet: { budget: { lod0: 2600, lod1: 600, lod2: 160 }, bytes: 80000 },
    cabin: { budget: { lod0: 6000, lod1: 1400, lod2: 300 }, bytes: 160000 },
    roller: { budget: { lod0: 15500, lod1: 3200, lod2: 520 }, bytes: 445000 }
};

describe('the welfare corner\'s models and the road roller', () => {
    const { Roadworks } = loadGame(undefined, []);
    const geometries = Roadworks.geometries();

    for (const [kind, spec] of Object.entries(PIECES)) {
        const file = `assets/roadworks/${kind}.glb`;
        const bytes = readFileSync(root + file);
        const doc = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + bytes.readUInt32LE(12))));
        const box = geometries[kind].boundingBox;

        test(`${kind}: the game reads the file the script writes, at three levels within budget`, () => {
            expect(Roadworks.MODELS[kind].file).toBe(file);
            const stats = modelStats(bytes);
            expect(Object.keys(stats.levels).sort()).toEqual(['lod0', 'lod1', 'lod2']);
            for (const [name, level] of Object.entries(stats.levels)) {
                expect(level.nodes).toBe(1);
                expect(level.triangles).toBeLessThanOrEqual(spec.budget[name]);
            }
            expect(stats.levels.lod2.triangles).toBeLessThan(stats.levels.lod1.triangles);
            expect(stats.levels.lod1.triangles).toBeLessThan(stats.levels.lod0.triangles);
            expect(stats.bytes).toBeLessThanOrEqual(spec.bytes);
        });

        test(`${kind}: every level stands inside the procedural piece's box and fills it`, () => {
            for (const [name, tris] of Object.entries(trianglesOf(bytes))) {
                const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
                for (const t of tris) for (let k = 0; k < 9; k++) { lo[k % 3] = Math.min(lo[k % 3], t.p[k]); hi[k % 3] = Math.max(hi[k % 3], t.p[k]); }
                const tol = 0.002;
                expect([name, lo[0] >= box.min.x - tol, lo[1] >= box.min.y - tol, lo[2] >= box.min.z - tol]).toEqual([name, true, true, true]);
                expect([name, hi[0] <= box.max.x + tol, hi[1] <= box.max.y + tol, hi[2] <= box.max.z + tol]).toEqual([name, true, true, true]);
                expect(hi[1] - lo[1]).toBeGreaterThan(0.93 * (box.max.y - box.min.y));
                expect(hi[0] - lo[0]).toBeGreaterThan(0.95 * (box.max.x - box.min.x));
            }
        });

        test(`${kind}: one-sided materials, coloured in the vertex colours, and no name but its own`, () => {
            for (const m of doc.materials) expect([m.name, m.doubleSided === true]).toEqual([m.name, false]);
            for (const mesh of doc.meshes) for (const p of mesh.primitives) expect(p.attributes.COLOR_0).toBeDefined();
            for (const node of doc.nodes) expect(node.name).toMatch(new RegExp(`^(lod[0-2]|${kind}_lod[0-2])$`));
            for (const m of doc.materials) expect(['paint', 'plastic', 'metal', 'lens', 'glass']).toContain(m.name);
        });
    }
});
