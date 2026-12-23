// The roadside effect (js/world/roadside.js). Held here:
//   - its shapes are the same on every page (seeded, no image file), stand on the ground and stay low
//   - far off fewer blades are drawn, never more, and the plants take the haze of a world
//   - the chunks asked for lie within the level's reach, the nearest first, and a crag's sheet is finer close by
//   - the queue never stands still: a chunk in hand that is no longer asked for is put down and the rest are made
//   - its row of Effects.LIST: off in Low, the low level at a phone's levels but the lowest, and the high one from Full up
// The drawn result is the browser probes'
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { loadGame, loadScript } from '../helpers/load-game.js';

const game = loadGame(undefined, []);
const { THREE, LandShade } = game;
const { GroundCover, Roadside } = new Function('THREE', 'LandShade', `${loadScript('world/groundcover.js')}\n${loadScript('world/roadside.js')}\nreturn { GroundCover, Roadside };`)(THREE, LandShade);
const { Effects } = new Function('THREE', `${loadScript('effects.js')}\nreturn { Effects };`)({ ShaderChunk: { lights_fragment_begin: '' }, Vector3: THREE.Vector3 });

const box = geometry => { geometry.computeBoundingBox(); return geometry.boundingBox; };
const finite = geometry => Array.from(geometry.attributes.position.array).every(Number.isFinite);

describe('the roadside', () => {
    test('its shapes are the same on every page and stand on the ground', () => {
        const makes = [() => Roadside.grassGeometry(101, 1), () => Roadside.shrubGeometry(201), () => Roadside.flowerGeometry(301), () => Roadside.rockGeometry(401, 4)];
        for (const make of makes) {
            const a = make(), b = make();
            expect(finite(a)).toBe(true);
            expect(Buffer.from(a.attributes.position.array.buffer).equals(Buffer.from(b.attributes.position.array.buffer))).toBe(true);
        }
        for (const make of makes.slice(0, 3)) {
            const size = box(make());
            expect(Math.abs(size.min.y)).toBeLessThan(0.2);
            expect(size.max.y).toBeLessThan(1.6);
        }
    });

    test('fewer blades are kept the further off, and never more than all', () => {
        let last = 1;
        for (let d = 0; d < 150; d += 5) {
            const kept = Roadside.keep(d);
            expect(kept).toBeLessThanOrEqual(last);
            expect(kept).toBeGreaterThan(0);
            last = kept;
        }
    });

    test('the plants and the rock take the haze', () => {
        const kit = Roadside.kit('high');
        for (const material of Object.values(kit.material)) expect(material.userData.haze).toBe(true);
    });

    test('the chunks asked for are within reach, the nearest first, and a crag is finer close by', () => {
        for (const level of ['low', 'high']) {
            const L = Roadside.LEVELS[level], wanted = Roadside.wanted(L, { x: 5, y: 0, z: -7 });
            expect(new Set(wanted.map(w => w.key)).size).toBe(wanted.length);
            const reach = { wide: L.grass, fine: L.fine, rock: L.stone, crag: L.crag };
            wanted.forEach((w, k) => {
                expect(w.d).toBeLessThanOrEqual(reach[w.kind]);
                if (k) expect(w.d).toBeGreaterThanOrEqual(wanted[k - 1].d);
            });
            const steps = wanted.filter(w => w.kind === 'crag').map(w => w.step);
            expect(steps[0]).toBe(L.steps[0]);
            expect(steps).toEqual([...steps].sort((a, b) => a - b));
        }
        expect(Roadside.wanted(Roadside.LEVELS.low, { x: 0, y: 0, z: 0 }).some(w => w.kind === 'fine')).toBe(false);
    });

    test('a crag is looked at over the whole of its own chunk', () => {
        const site = GroundCover.site, at = [];
        GroundCover.site = (env, x, z) => { at.push([x, z]); return null; };
        try {
            const size = Roadside.CRAG_CHUNK_M, side = size / Roadside.CRAG_LOOK_M + 1, job = { cx: -3, cz: 2, side, look: new Float32Array(side * side * 7), bank: {} };
            for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) Roadside.look({}, job, i, j);
            expect(at[0]).toEqual([-3 * size, 2 * size]);
            expect(at[at.length - 1]).toEqual([-2 * size, 3 * size]);
        } finally { GroundCover.site = site; }
    });

    describe('its queue', () => {
        const real = {};
        beforeEach(() => {
            for (const name of ['make', 'crag', 'dress', 'free', 'loadRock']) real[name] = Roadside[name];
            // One chunk a call, and a crag needs two: the first call always leaves it in hand
            Roadside.make = () => true;
            Roadside.crag = (env, job) => { job.calls = (job.calls || 0) + 1; return job.calls > 1; };
            Roadside.dress = (s, chunk) => { chunk.drawn = []; chunk.meshes = new Set(); chunk.sphere = new THREE.Sphere(); };
            Roadside.free = () => {};
            Roadside.loadRock = () => {};
        });
        afterEach(() => { Object.assign(Roadside, real); Roadside.scatter = null; Roadside.on = false; });

        test('a chunk in hand that is no longer asked for does not hold up the rest', () => {
            const camera = new THREE.PerspectiveCamera();
            const world = { camera, environment: { isWorld: true, group: new THREE.Group(), tileMeshes: new Map() }, vehicle: null, weatherSystem: null };
            Roadside.level = 'high';
            Roadside.on = true;
            Roadside.frame(world);
            const s = Roadside.scatter;
            // A crag held at its finest, and the same crag in hand once more
            const crag = s.list.wanted.find(w => w.kind === 'crag');
            s.chunks.set(crag.key, { ...crag, step: 0, drawn: [], meshes: new Set(), sphere: new THREE.Sphere() });
            s.job = { ...crag };
            for (let k = 0; k < 20000 && !s.whole; k++) Roadside.frame(world);
            expect(s.whole).toBe(true);
            expect(s.job).toBe(null);
            expect(s.list.wanted.every(w => s.chunks.has(w.key))).toBe(true);
        });
    });

    test('its row: off in Low, low at a phone\'s levels but the lowest, high from Full up', () => {
        const row = Effects.LIST.find(effect => effect.id === 'roadside');
        expect(Effects.problems(row)).toEqual([]);
        expect(row.presets).toEqual({ low: 'off', balanced: 'low', high: 'high' });
        const at = share => Effects.resolve({ roadside: 'high' }, share).roadside;
        expect(at(0.2)).toBe('off');
        expect(at(0.25)).toBe('low');
        expect(at(0.4)).toBe('high');
        expect(at(0.7)).toBe('high');
        expect(at(99)).toBe('high');
    });
});
