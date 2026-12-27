// The map GpuGrass lays for the graphics card (js/gpu/grass.js): a cell for each half metre round the camera
import * as THREE from 'three';
import { loadScript } from '../helpers/load-game.js';

const GpuGrass = new Function('Roadside', 'THREE', `${loadScript('gpu/grass.js').replace(/if \(typeof module[\s\S]*$/, '')}\nreturn GpuGrass;`)({ CHUNK_M: 16, FAR_STEP_M: 4 }, THREE);
const N = GpuGrass.MAP.low, wrap = v => ((v % N) + N) % N;
const fresh = () => (GpuGrass.state = { side: N, map: { array: new Float32Array(N * N * 8) }, stands: new Map() });
const cell = (s, x, z) => Array.from(s.map.array.subarray((wrap(Math.floor(z * 2)) * N + wrap(Math.floor(x * 2))) * 8).slice(0, 8));
const chunk = (kind, cx, cz, ...places) => ({ kind, cx, cz, cells: new Float32Array(places.flat()) });
const held = (...chunks) => new Map(chunks.map(c => [`${c.kind}:${c.cx},${c.cz}`, c]));
const filled = s => { let n = 0; for (let k = 3; k < s.map.array.length; k += 8) if (s.map.array[k] > 0) n++; return n; };

describe('the grass map', () => {
    test('a place of the wide lattice covers its metre, each cell at the height of the land\'s fall there', () => {
        const s = fresh(), wide = chunk('wide', -1, 0, [-3.75, 100, 2.25, 0.5, 0, 0.8, 0.1, 0.2, 0.3]);
        GpuGrass.lay(wide, held(wide));
        expect(filled(s)).toBe(4);
        expect(cell(s, -3.75, 2.25)[0]).toBeCloseTo(100, 4);
        expect(cell(s, -3.25, 2.75)[0]).toBeCloseTo(100.25, 4);
        expect(cell(s, -3.25, 2.75).slice(3, 6).map(v => +v.toFixed(3))).toEqual([0.8, 0.1, 0.2]);
    });

    test('the close lattice has the say over the three cells beside it, and gives them back', () => {
        const s = fresh(), wide = chunk('wide', 0, 0, [2.1, 50, 2.1, 0, 0, 1, 0, 0, 0]), fine = chunk('fine', 0, 0, [2.6, 51, 2.1, 0, 0, 0.5, 0, 0, 0]);
        GpuGrass.lay(wide, held(wide));
        GpuGrass.lay(fine, held(wide, fine));
        expect(filled(s)).toBe(2);
        expect(cell(s, 2.6, 2.1).slice(0, 4)).toEqual([51, 0, 0, 0.5]);
        // (in the other order too)
        GpuGrass.lay(wide, held(wide, fine));
        expect(filled(s)).toBe(2);
        GpuGrass.lift(fine, held(wide));
        expect(filled(s)).toBe(4);
        expect(cell(s, 2.6, 2.1)[0]).toBe(50);
    });

    test('a coarse place covers its four metres until a closer look is made, and again when that is given up', () => {
        const s = fresh(), far = chunk('far', 0, 0, [6, 50, 6, 0.1, 0, 0.7, 0, 0, 0]), wide = chunk('wide', 0, 0, [2.1, 60, 2.1, 0, 0, 1, 0, 0, 0]);
        GpuGrass.lay(far, held(far));
        expect(filled(s)).toBe(64);
        expect(cell(s, 7.9, 4.1)[0]).toBeCloseTo(50.175, 4);
        GpuGrass.lay(wide, held(far, wide));
        expect(filled(s)).toBe(4);
        expect(cell(s, 2.1, 2.1)[0]).toBe(60);
        // (a coarse one made after the closer look has no say)
        GpuGrass.lay(far, held(far, wide));
        expect(filled(s)).toBe(4);
        GpuGrass.lift(wide, held(far, wide));
        expect(filled(s)).toBe(64);
    });

    test('ground left behind is bare again, so the ground that takes its cells has none of its grass', () => {
        const s = fresh(), wide = chunk('wide', 3, -2, [50.1, 5, -30.4, 0, 0, 1, 0, 0, 0]);
        GpuGrass.lay(wide, held(wide));
        expect(cell(s, 50.1 + N / 2, -30.4)[3]).toBe(1);
        GpuGrass.lift(wide, held());
        expect(filled(s)).toBe(0);
        expect(s.touched.size).toBe(32);
    });

    test('the map holds the reach of the grass and a chunk on every side', () => {
        for (const level of Object.keys(GpuGrass.RINGS)) expect(GpuGrass.MAP[level] * GpuGrass.CELL_M).toBeGreaterThanOrEqual(2 * (GpuGrass.reach(level) + 16) - 0.5);
    });

    // (the furthest ring is 6 to 8% of a frame on a Mac mini)
    test('the furthest ring is drawn from its graphics level up, and no ground is read for it below', () => {
        const Quality = { index: id => ['lowest', 'low', 'medium', 'high', 'full'].indexOf(id) };
        const own = new Function('Roadside', 'Quality', `${loadScript('gpu/grass.js').replace(/if \(typeof module[\s\S]*$/, '')}\nreturn GpuGrass;`)({ CHUNK_M: 16, FAR_STEP_M: 4 }, Quality);
        const reach = kind => [0, 1, 2, 3, 4].map(level => own.reach(kind, { level }));
        expect(reach('high')).toEqual([122, 122, 122, 122, 220]);
        expect(reach('low')).toEqual([46, 46, 46, 112, 112]);
    });

    // (the card writes both in one number: js/gpu/grass.js, the clump's way in the part after the point)
    test('a blade\'s height and its clump\'s way are read back from the one number they are held in', () => {
        for (const tall of [0.1, 0.8, 1.85]) for (const way of [0, 0.25, 0.999]) {
            const held = Math.fround(Math.floor(tall * 200) + way * 0.998);
            expect(Math.abs(Math.floor(held) / 200 - tall)).toBeLessThan(0.0051);
            expect(Math.abs(held - Math.floor(held) - way)).toBeLessThan(0.003);
        }
        expect(loadScript('gpu/grass.js')).toMatch(/float clump = fract\(tint\.a\), tallness = floor\(tint\.a\) \/ 200\.0;/);
    });

    // Short grass stands still and a long blade gives the most, in both renderers
    test('the wind and the riders move a blade by its length, and a short one not at all', () => {
        const G = GpuGrass, source = loadScript('gpu/grass.js');
        const gives = tall => { const t = Math.max(0, Math.min(1, (tall - G.STILL_M) / (G.LOOSE_M - G.STILL_M))); return t * t * (3 - 2 * t); };
        expect(gives(0.2)).toBe(0);
        expect(gives(0.35)).toBeLessThan(0.2);
        expect(gives(0.5)).toBeGreaterThan(gives(0.35));
        expect(gives(0.8)).toBe(1);
        expect(source).toMatch(/transformed\.xz \+= push \* way \* way \* gives;/);
        expect(source).toMatch(/gust \*= gives;/);
        expect(loadScript('world/roadside.js')).toMatch(/smoothstep\(0\.45, 1\.4, length\(instanceMatrix\[1\]\.xyz\)\)/);
    });

    // The grass is coloured by GroundTex.tone, a second writing of what the land's own three shaders do. A number changed in
    // one of them and not in it would part the grass from its ground
    test('the colour the grass takes from the ground is made with the numbers the ground is drawn with', () => {
        const tone = loadScript('world/groundtex.js').match(/    tone\(shader\) \{[\s\S]*?\n    \},\n/)[0];
        const draws = { cover: loadScript('world/groundcover.js'), fields: loadScript('world/groundtex.js').split('    inject(shader) {')[1], land: loadScript('world/landshade.js') };
        const both = [
            ['cover', '* 0.23 + 5.0)'], ['cover', '* 0.071 + 11.0)'], ['cover', '* 0.61 + 3.0)'], ['cover', 'smoothstep(0.4, 0.78, m1 * 0.55 + m2 * 0.45)'], ['cover', 'smoothstep(0.5, 0.8, m2 * 0.6 + m3 * 0.4)'], ['cover', '0.9 + 0.2 * m3'],
            ['fields', 'smoothstep(0.234, 0.427,'], ['fields', '(field.b - '], ['fields', '* 1.3, 0.0, 1.0)'], ['fields', 'field.r * 0.75'], ['fields', 'field.g * 0.35'], ['fields', '* 0.35 * veg'], ['fields', '+ 0.37'.slice(2)], ['fields', '* 0.85 *'],
            ['land', '* 0.45) * 0.4 +'], ['land', '* 0.11) * 0.35 +'], ['land', '* 0.029) * 0.25'], ['land', 'mix(1.0, 0.5 + 1.0 * fine,'], ['land', '0.86 + 0.28 *'], ['land', 'smoothstep(120.0, 1400.0, dist)']
        ];
        expect(both.filter(([where, text]) => !tone.includes(text) || !draws[where].includes(text))).toEqual([]);
    });

    test('a ring is drawn only where a blade of it may be in view', () => {
        const s = fresh(), wide = chunk('wide', 1, 0, [30.1, 0, 2.1, 0, 0, 1, 0, 0, 0]);
        const looking = x => {
            const camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 1000);
            camera.position.set(0, 2, 2);
            camera.lookAt(x, 0, 2);
            camera.updateMatrixWorld();
            return GpuGrass.planes(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        };
        const eye = new THREE.Vector3(0, 2, 2), ask = (near, far, x = 30) => GpuGrass.wanted({ near, far }, s.stands, eye, looking(x));
        GpuGrass.lay(wide, held(wide));
        expect(ask(25, 70)).toBe(true);
        expect(ask(0, 28)).toBe(false);
        expect(ask(33, 70)).toBe(false);
        expect(ask(25, 70, -30)).toBe(false);
        // (a blade reads the map to one side of itself, so one just past the ground's edge counts too)
        expect(ask(0, 29.5)).toBe(true);
        GpuGrass.lift(wide, held());
        expect(s.stands.size).toBe(0);
        expect(ask(25, 70)).toBe(false);
    });
});
