/**
 * @jest-environment node
 */
// No house fights its footing in the depth buffer (the owner, 2026-12-05, a shed's stone base flickering by the road:
// "what's it called when two surfaces are on the same plane and interfere? ... can we create a test for z-fighting?").
// A building stands on a footing of stone (Scenery.footing, Scenery.footingMesh): a box under its walls from under the
// lowest land up to the foot of its walls (Scenery.footTop). It ran FOOTING_OVER_M over the floor, into the walls. Where the box's sides lie in the plane of the model's
// own walls (its plinth, or a hut's timber), the two faces fight over that band and flicker as the camera moves.
// model-coplanar.test.js reads each file alone and never sees the footing, so this reads each building of
// assets/village/houses.glb, and the procedural hut, with its footing as the game builds it, by the same rule
// (tools/model-stats.mjs `coplanar`) at the distance the game draws a house. A fight is settled only where the
// footing is drawn pushed back in the depth (Scenery.FOOTING_OFFSET) and its face lies in the building's plane or
// behind it, so the building's face wins.
import { describe, test, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { trianglesOf, coplanar } from '../../tools/model-stats.mjs';
import { loadGame } from '../helpers/load-game.js';
import { houseWallBoxes } from '../helpers/world-clearance.js';

const root = new URL('../../', import.meta.url);
const { THREE, Scenery } = loadGame(undefined, []);

// As far as the game draws a house (model-coplanar's village)
const DRAW_M = 1000;
// How far under its floor the footing reaches in the test: a storey down a slope, past the plinth's foot
const DOWN_M = 2;

// A footing's triangles under walls {x0, x1, z0, z1} (the model's own metres, floor at y 0), as Scenery.footingMesh
// builds it, as one material
const footingTris = (w, top = Scenery.FOOTING_OVER_M) => {
    const rect = { x: (w.x0 + w.x1) / 2, z: (w.z0 + w.z1) / 2, heading: 0, along: w.z1 - w.z0, across: w.x1 - w.x0 };
    const geometry = Scenery.footingMesh([{ rect, bottom: -DOWN_M, top }], 'footing').geometry;
    const pos = geometry.attributes.position.array, index = geometry.index ? geometry.index.array : null;
    const n = index ? index.length : pos.length / 3, at = (i) => { const k = (index ? index[i] : i) * 3; return [pos[k], pos[k + 1], pos[k + 2]]; };
    const out = [];
    for (let i = 0; i + 2 < n; i += 3) out.push({ p: [...at(i), ...at(i + 1), ...at(i + 2)], m: 'footing', two: false, name: 'footing' });
    return out;
};
const bounds = (tris) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const t of tris) for (let k = 0; k < 9; k++) { lo[k % 3] = Math.min(lo[k % 3], t.p[k]); hi[k % 3] = Math.max(hi[k % 3], t.p[k]); }
    return { lo, hi };
};

// A fight the footing's material settles: it is drawn pushed back (polygonOffset, positive units: Scenery.FOOTING_OFFSET)
// and its face lies in the plane of the building's face or behind it, so the building's face wins at every distance.
// Pulled forward, or standing in front of the building's face, it is a fight. `own` the building's triangles
const settled = (f, own, foot) => {
    const m = Scenery.footingMaterial();
    if (!m.polygonOffset || !(m.polygonOffsetUnits > 0) || m.polygonOffsetFactor < 0) return false;
    const other = f.a === 'footing' ? f.b : f.a;
    if (f.a !== 'footing' && f.b !== 'footing') return false;
    // The plane's offset along the face's normal turned out of the building (away from its middle)
    const box = bounds(own), mid = [0, 1, 2].map(k => (box.lo[k] + box.hi[k]) / 2);
    let n = f.normal;
    if ((f.at[0] - mid[0]) * n[0] + (f.at[2] - mid[2]) * n[2] < 0) n = n.map(v => -v);
    const along = (tris, key) => {
        let most = -Infinity;
        for (const t of tris) {
            if ((t.name || t.m) !== key) continue;
            for (let k = 0; k < 3; k++) {
                const p = [t.p[k * 3], t.p[k * 3 + 1], t.p[k * 3 + 2]];
                // (only the corners on this plane, near the place)
                const d = (p[0] - f.at[0]) * n[0] + (p[1] - f.at[1]) * n[1] + (p[2] - f.at[2]) * n[2];
                if (Math.abs(d) < 0.5 && Math.hypot(p[0] - f.at[0], p[1] - f.at[1], p[2] - f.at[2]) < 30) most = Math.max(most, d);
            }
        }
        return most;
    };
    return along(foot, 'footing') <= along(own, other) + 1e-6;
};

// (the building's own faces against each other are model-coplanar.test.js's to judge)
const withFooting = (own, foot) => coplanar([...own, ...foot], DRAW_M).filter(f => f.a === 'footing' || f.b === 'footing');
const list = (found) => found.map(f => `  ${f.a} over ${f.b}: ${f.area} m2 at ${f.at.join(', ')} (normal ${f.normal.join(', ')}), ${f.gap} m apart, needs ${f.need} m`).join('\n');
const judge = (key, found) => {
    if (found.length) throw new Error(`${key}: ${found.length} places where the footing fights the building's own faces in the depth buffer\n${list(found)}`);
    expect(found).toEqual([]);
};

describe('a building on its footing', () => {
    const walls = houseWallBoxes(readFileSync, root);
    const levels = trianglesOf(readFileSync(fileURLToPath(new URL('assets/village/houses.glb', root))), { split: 'node' });

    test('the footing stands under the walls the file gives', () => {
        expect(walls.size).toBeGreaterThan(0);
        const w = walls.get('house_chalet'), b = bounds(footingTris(w));
        expect(b.lo[0]).toBeCloseTo(w.x0, 2);
        expect(b.hi[0]).toBeCloseTo(w.x1, 2);
        expect(b.lo[2]).toBeCloseTo(w.z0, 2);
        expect(b.hi[2]).toBeCloseTo(w.z1, 2);
        expect(b.hi[1]).toBeCloseTo(Scenery.FOOTING_OVER_M, 3);
    });

    for (const [name, w] of houseWallBoxes(readFileSync, root)) {
        test(`${name}: no face of its own fights its footing`, () => {
            const own = levels[name];
            expect(own && own.length).toBeTruthy();
            const foot = footingTris(w);
            judge(name, withFooting(own, foot).filter(f => !settled(f, own, foot)));
        }, 120000);
    }

    test('pulled forward, as it was (-4), the footing fights every building', () => {
        const m = Scenery.footingMaterial(), was = m.polygonOffsetUnits;
        m.polygonOffsetUnits = -4;
        try {
            for (const [name, w] of walls) {
                const own = levels[name], foot = footingTris(w);
                expect(withFooting(own, foot).filter(f => !settled(f, own, foot)).length).toBeGreaterThan(0);
            }
        } finally {
            m.polygonOffsetUnits = was;
        }
    });

    // A hut is the unit hut (Scenery.hutParts) drawn at its footprint, and its walls are that footprint
    test('the plain hut: no face of its own fights its footing', () => {
        const size = [4, 3.2, 5];
        const own = [];
        for (const part of Scenery.hutParts()) {
            const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
            const pos = g.attributes.position.array, key = part.material.name || part.material.uuid;
            for (let t = 0; t + 8 < pos.length; t += 9) own.push({ p: Array.from(pos.slice(t, t + 9), (v, i) => v * size[i % 3]), m: key, two: part.material.side === THREE.DoubleSide, name: key });
        }
        const w = { x0: -size[0] / 2, x1: size[0] / 2, z0: -size[2] / 2, z1: size[2] / 2 };
        const foot = footingTris(w);
        judge('plain_hut', withFooting(own, foot).filter(f => !settled(f, own, foot)));
    });

    // The owner, 2026-12-31: "z-fighting on the skirts/bases of buildings before the detailed model loaded in", and "on
    // the band at the top of the skirt in fine detail". The far level's walls stand in the footing's plane, and a house
    // drawn at half its size has a plinth lower than the footing reached
    describe.each([['near', 1], ['near', 0.46], ['far', 1], ['far', 0.46]])('%s, at %f of its size', (level, scale) => {
        const partTris = parts => parts.flatMap((part, k) => {
            const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry, pos = g.attributes.position, out = [];
            const at = i => [pos.getX(i) * scale, pos.getY(i) * scale, pos.getZ(i) * scale];
            for (let i = 0; i + 2 < pos.count; i += 3) out.push({ p: [...at(i), ...at(i + 1), ...at(i + 2)], m: `part${k}`, two: false, name: `part${k}` });
            return out;
        });
        const shared = (w, own, top) => {
            // The most of the walls' own height that stands in the footing's planes under its top
            let most = 0;
            for (const t of own) for (const [axis, plane] of [[0, w.x0 * scale], [0, w.x1 * scale], [2, w.z0 * scale], [2, w.z1 * scale]]) {
                if (![0, 3, 6].every(k => Math.abs(t.p[k + axis] - plane) < 0.004)) continue;
                most = Math.max(most, Math.min(top, Math.max(t.p[1], t.p[4], t.p[7])) - Math.min(t.p[1], t.p[4], t.p[7]));
            }
            return most;
        };
        test('no wall stands in the plane of its footing under the footing\'s top', () => {
            for (const [name, w] of walls) {
                const geometry = new THREE.BufferGeometry();
                geometry.setAttribute('position', new THREE.Float32BufferAttribute(levels[name].flatMap(t => t.p), 3));
                geometry.computeVertexNormals();
                geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 3).fill(0.5), 3));
                const home = { name, wallBox: w, parts: [{ geometry, material: new THREE.MeshStandardMaterial({ vertexColors: true }) }] };
                const own = partTris(Scenery.houseLevels(home)[level]), top = Scenery.footTop(home, 0, scale);
                expect(shared(w, own, top)).toBeLessThanOrEqual(Scenery.FOOTING_LAP_M + 1e-6);
                // (as it was, the far walls fight it at any size)
                if (level === 'far') expect(shared(w, own, Scenery.FOOTING_OVER_M)).toBeGreaterThan(0.3);
                // and no gap is left between the two
                expect(top).toBeGreaterThan(Math.min(...own.flatMap(t => [t.p[1], t.p[4], t.p[7]])));
            }
        }, 120000);
    });
});
