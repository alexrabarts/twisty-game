// The map GpuGrass lays for the graphics card (js/gpu/grass.js): a cell for each half metre round the camera
import { loadScript } from '../helpers/load-game.js';

const GpuGrass = new Function('Roadside', `${loadScript('gpu/grass.js').replace(/if \(typeof module[\s\S]*$/, '')}\nreturn GpuGrass;`)({ CHUNK_M: 16 });
const N = GpuGrass.MAP.low, wrap = v => ((v % N) + N) % N;
const fresh = () => (GpuGrass.state = { side: N, map: { array: new Float32Array(N * N * 8) } });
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
        const own = new Function('Roadside', 'Quality', `${loadScript('gpu/grass.js').replace(/if \(typeof module[\s\S]*$/, '')}\nreturn GpuGrass;`)({ CHUNK_M: 16 }, Quality);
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
        expect(loadScript('gpu/grass.js')).toMatch(/float tallness = floor\(tint\.a\) \/ 200\.0;\nfloat turn = fract\(tint\.a\)/);
    });
});
