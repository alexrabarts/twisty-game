import { describe, test, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { loadScript, realThree } from '../helpers/load-game.js';

const THREE = realThree();
const { WorldFlags, WorldSights } = new Function('THREE', `${loadScript('world/flags.js')}\n${loadScript('world/sights.js')}\nreturn { WorldFlags, WorldSights };`)(THREE);
const file = end => readFileSync(new URL(`../../assets/places/flags.${end}`, import.meta.url));
const bytes = file('bin'), film = { ...JSON.parse(file('json')), points: new Uint16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)) };
const n = film.cells + 1, long = film.frames / film.fps;
const pose = (kind, t) => WorldFlags.pose(film, kind, t, new Float32Array(n * n * 3));
const at = (p, i, k) => [0, 1, 2].map(c => p[(k * n + i) * 3 + c]);

describe('the flags as cloth', () => {
    test('the file holds every kind that a piece asks for, and each piece has a design', () => {
        expect(film.points.length).toBe(Object.keys(film.kinds).length * film.frames * n * n * 3);
        for (const [node, flags] of Object.entries(WorldFlags.PIECES)) for (const [kind, design] of flags) {
            expect([node, kind in film.kinds, typeof WorldFlags.DESIGNS[design]]).toEqual([node, true, 'function']);
            expect(Object.values(WorldSights.SITES).some(site => site.pieces.some(([name]) => name === node))).toBe(true);
        }
    });

    test.each(['mast', 'pole', 'wire'])('%s: what holds it stays still, its free corner moves, and it is stretched nowhere', kind => {
        const first = pose(kind, 0), size = kind === 'mast' ? 1.5 : 1.3;
        let far = 0, most = 0;
        for (let t = 0; t < long; t += 0.1) {
            const p = pose(kind, t);
            for (const [i, k] of kind === 'mast' ? [[0, 0], [0, n - 1]] : [[0, 0], [n - 1, 0]]) expect(Math.hypot(...at(p, i, k).map((v, c) => v - at(first, i, k)[c]))).toBeLessThan(0.002);
            far = Math.max(far, Math.hypot(...at(p, n - 1, n - 1).map((v, c) => v - at(first, n - 1, n - 1)[c])));
            for (let k = 0; k < n; k++) for (let i = 1; i < n; i++) most = Math.max(most, Math.hypot(...at(p, i, k).map((v, c) => v - at(p, i - 1, k)[c])));
        }
        expect(far).toBeGreaterThan(0.2);
        expect(most).toBeLessThan(size / film.cells * 1.35);
    });

    test.each(['mast', 'pole', 'wire'])('%s: the loop has no jump at its seam', kind => {
        const step = t => { const a = pose(kind, t), b = pose(kind, t + 1 / film.fps); let most = 0; for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i] - b[i])); return most; };
        const steps = [];
        for (let j = 0; j < film.frames - 1; j++) steps.push(step((j + 0.001) / film.fps));
        expect(step((film.frames - 1 + 0.001) / film.fps)).toBeLessThanOrEqual(Math.max(...steps));
    });

    test('its normals are of length one and look the way its triangles do', () => {
        const [flag] = WorldFlags.fly(film, [{ node: 'mast_cross', x: 100, y: 5, z: 40, yaw: 0.6 }], new THREE.Group(), { x: 90, y: 4, z: 40 });
        const geometry = flag.mesh.geometry, got = geometry.attributes.normal.array, own = geometry.clone();
        own.computeVertexNormals();
        for (let i = 0; i < got.length; i += 3) expect(got[i] * own.attributes.normal.array[i] + got[i + 1] * own.attributes.normal.array[i + 1] + got[i + 2] * own.attributes.normal.array[i + 2]).toBeGreaterThan(0.5);
        expect(flag.mesh.position.toArray()).toEqual([10, 1, 0]);
    });

    test("the country's flag is a white cross on red, and the thirteen stars are there in the other half's colour", () => {
        const { cross, stars } = WorldFlags.DESIGNS, white = c => c[1] > 128;
        expect([cross(0.5, 0.5), cross(0.5, 0.25), cross(0.25, 0.5), cross(0.25, 0.25), cross(0.5, 0.1)].map(white)).toEqual([true, true, true, false, false]);
        expect([stars(0.1, 0.1), stars(0.9, 0.1), stars(0.21, 0.2), stars(0.79, 0.2)].map(white)).toEqual([true, false, false, true]);
    });
});
