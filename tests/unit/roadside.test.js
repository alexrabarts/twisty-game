// The roadside effect (js/world/roadside.js). Held here:
//   - its shapes are the same on every page (seeded, no image file), stand on the ground and stay low
//   - far off fewer blades are drawn, never more, and the plants take the haze of a world
//   - the chunks asked for lie within the level's reach, those furthest inside their kind's reach first
//   - no stone comes in fast: at a ride's pace a block grows by a few pixels a second
//   - a crag's block is a closed solid, and none is set on level land or within reach of a road
//   - the queue never stands still: a chunk in hand that is no longer asked for is put down and the rest are made
//   - its row of Effects.LIST: off in Low, the low level at a phone's levels but the lowest, and the high one from Full up
// The drawn result is the browser probes'
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { loadGame, loadScript } from '../helpers/load-game.js';

const game = loadGame(undefined, []);
const { THREE, LandShade } = game;
const { GroundCover, Roadside } = new Function('THREE', 'LandShade', `${loadScript('world/groundcover.js')}\n${loadScript('world/groundtex.js')}\n${loadScript('world/roadside.js')}\nreturn { GroundCover, Roadside };`)(THREE, LandShade);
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

    // (each kind by its own share of its reach, the rock before the rest: Roadside.FIRST)
    test('the chunks asked for are within reach, those furthest inside it first', () => {
        for (const level of ['low', 'high']) {
            const L = Roadside.LEVELS[level], wanted = Roadside.wanted(L, { x: 5, y: 0, z: -7 });
            expect(new Set(wanted.map(w => w.key)).size).toBe(wanted.length);
            const reach = { wide: L.grass, fine: L.fine, rock: L.stone, chip: L.chip, crag: L.crag }, share = w => w.d / reach[w.kind] * (Roadside.FIRST[w.kind] || 1);
            wanted.forEach((w, k) => {
                expect(w.d).toBeLessThanOrEqual(reach[w.kind]);
                if (k) expect(share(w)).toBeGreaterThanOrEqual(share(wanted[k - 1]) - 1e-9);
            });
            // The rock at the end of its reach comes before the grass at the end of its own
            const last = kind => wanted.findLastIndex(w => w.kind === kind);
            expect(last('crag')).toBeLessThan(last('wide'));
        }
        expect(Roadside.wanted(Roadside.LEVELS.low, { x: 0, y: 0, z: 0 }).some(w => w.kind === 'fine')).toBe(false);
    });

    // (on WebGPU: at a ride's pace the far grass came after everything else and was never made)
    test('coarse grass to the whole reach comes before the closer look at the same ground, and the ground behind waits', () => {
        const L = Roadside.LEVELS.high, wanted = Roadside.wanted(L, { x: 8, y: 0, z: 8 }, 220, { x: 1, z: 0 }), at = key => wanted.findIndex(w => w.key === key);
        expect(Math.max(...wanted.filter(w => w.kind === 'far').map(w => w.d))).toBeGreaterThan(200);
        expect(Math.max(...wanted.filter(w => w.kind === 'wide').map(w => w.d))).toBeLessThanOrEqual(Math.max(L.grass, L.shrub));
        for (const cx of [0, 3, 6]) expect(at(`far:${cx},0`)).toBeLessThan(at(`wide:${cx},0`));
        expect(at('far:-8,0')).toBeGreaterThan(at('far:12,0'));
        expect(at('wide:1,0')).toBeLessThan(at('crag:-4,0'));
    });

    test('a stone grows slowly as the eye nears it, whatever its size', () => {
        // The shader's rule (rockMaterial), read at 22 m/s on a screen 1080 px high with a lens of 60 degrees. With one
        // reach of 40 to 120 m for all, grown to over its last fifth, this read 75 px a second on High and 300 on Low
        const px = 1080 / 2 / Math.tan(Math.PI / 6), smooth = t => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
        for (const level of ['low', 'high']) {
            const L = Roadside.LEVELS[level];
            for (const [reach, sizes] of [[L.crag, [1.2, 1.7, 2.4, 3.5, 4.6]], [L.chip, [0.4, 0.6, 1, 1.4, 1.5]], [L.stone, [0.12, 0.3, 0.6, 0.87]]]) for (const half of sizes) for (const mine of [0.75, 1]) {
                const ends = Math.min(reach, Math.sqrt(half) * L.seen) * mine, long = d => 2 * half * (1 - smooth((d - ends * 0.5) / (ends * 0.5)));
                for (let d = ends; d > ends * 0.4; d -= 0.5) expect((long(d - 0.5) - long(d)) * 2 / d * px * 22).toBeLessThan(level === 'high' ? 15 : 27);
            }
            const vertex = Roadside.kit(level).material.slab, shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '' };
            vertex.onBeforeCompile(shader);
            expect(shader.vertexShader).toContain('min(uRockReach.x, pow(max(size.x, size.z), 0.25) * uRockReach.y) * (0.75 + 0.25 * mine)');
            expect(shader.uniforms.uRockReach.value.toArray()).toEqual([L.crag, L.seen, L.crag]);
            expect(shader.vertexShader).toContain('smoothstep(ends * 0.5, ends,');
        }
    });

    test('another level keeps every chunk, and draws it with the new level\'s materials, which are the same programs', () => {
        const low = Roadside.kit('low'), high = Roadside.kit('high');
        for (const name of Object.keys(high.material)) expect(low.material[name].customProgramCacheKey()).toBe(high.material[name].customProgramCacheKey());
        const mesh = (kind, material) => ({ userData: { kind }, material });
        const wide = { kind: 'wide', drawn: [mesh('grass1', high.material.wide), mesh('shrub0', high.material.shrub), mesh('flower', high.material.flower)] };
        const rest = { kind: 'crag', drawn: [mesh('slab2', high.material.slab)] }, chunks = new Map([['wide:0,0', wide], ['crag:0,0', rest]]);
        const scatter = { level: 'high', kit: high, chunks, list: { x: 0, z: 0 } };
        Roadside.relevel(scatter, 'low');
        expect(scatter.level).toBe('low');
        expect(scatter.chunks.size).toBe(2);
        expect(scatter.list.old).toBe(true);
        expect(wide.drawn.map(m => m.material)).toEqual([low.material.wide, low.material.shrub, low.material.flower]);
        expect(rest.drawn[0].material).toBe(low.material.slab);
    });

    test('a block of a crag is a closed solid of its own size', () => {
        for (let k = 0; k < 8; k++) {
            const geometry = Roadside.slabGeometry(501 + (k & 3), k > 3), p = geometry.attributes.position, n = geometry.attributes.normal, size = box(geometry);
            expect(finite(geometry)).toBe(true);
            // Every face looks outward, and by the divergence theorem the faces close round a volume
            let area = [0, 0, 0], volume = 0;
            const [a, b, c, m] = [0, 0, 0, 0].map(() => new THREE.Vector3());
            for (let i = 0; i < p.count; i += 3) {
                a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); m.fromBufferAttribute(n, i);
                const cross = b.sub(a).cross(c.sub(a));
                expect(cross.dot(m)).toBeGreaterThan(-1e-9);
                expect(a.dot(m)).toBeGreaterThan(0);
                area = [area[0] + cross.x, area[1] + cross.y, area[2] + cross.z];
                volume += a.dot(cross) / 6;
            }
            for (const v of area) expect(Math.abs(v)).toBeLessThan(1e-4);
            expect(volume).toBeGreaterThan(2);
            for (const axis of ['x', 'y', 'z']) { expect(size.max[axis]).toBeLessThan(1.35); expect(size.min[axis]).toBeGreaterThan(-1.35); }
        }
    });

    test('the plates of a block are three closed solids that fill the room of one', () => {
        for (let k = 0; k < 4; k++) {
            const geometry = Roadside.platesGeometry(505 + k), p = geometry.attributes.position, n = geometry.attributes.normal, size = box(geometry), v = [0, 1, 2].map(() => new THREE.Vector3()), m = new THREE.Vector3();
            expect(finite(geometry)).toBe(true);
            expect(p.count / 3).toBeLessThan(90);
            let area = [0, 0, 0];
            for (let i = 0; i < p.count; i += 3) {
                v.forEach((c, j) => c.fromBufferAttribute(p, i + j)); m.fromBufferAttribute(n, i);
                const cross = v[1].sub(v[0]).cross(v[2].sub(v[0]));
                expect(cross.dot(m)).toBeGreaterThan(-1e-9);
                area = [area[0] + cross.x, area[1] + cross.y, area[2] + cross.z];
            }
            for (const a of area) expect(Math.abs(a)).toBeLessThan(1e-4);
            for (const axis of ['x', 'y', 'z']) { expect(size.max[axis]).toBeGreaterThan(0.7); expect(size.min[axis]).toBeLessThan(-0.7); expect(size.max[axis]).toBeLessThan(1.35); expect(size.min[axis]).toBeGreaterThan(-1.35); }
        }
    });

    test('blocks stand on a steep bank, none on level land, and none reaches a road', () => {
        const site = GroundCover.site;
        const run = (tan, road, kind = /^(slab|chip)/, config = undefined) => {
            const jobs = ['crag', 'chip'].map(name => ({ kind: name, cx: 0, cz: 0 })), height = (x, z) => z * tan, mesh = {};
            const land = new Function('GroundCover', 'LandShade', 'THREE', 'TerrainMesh', 'WorldData', `${loadScript('world/roadside.js')}\nreturn Roadside;`)(GroundCover, LandShade, THREE, { drawnAt: (m, x, z) => height(x, z) }, { TILE_M: 1024 });
            GroundCover.site = (env, x, z, r, out) => { out.y = height(x, z); out.mesh = mesh; out.clear = z - road; out.colour = [0.3, 0.3, 0.3]; out.slope = 1 - 1 / Math.hypot(1, tan); return out.clear < r ? null : out; };
            for (const job of jobs) land.crag({ config, tileMeshes: new Map([['0,0', { mesh }]]), scenery: null }, job, Infinity);
            return jobs.flatMap(job => Object.keys(job.lists).filter(name => kind.test(name)).map(name => job.lists[name])).flatMap(list => Array.from({ length: list.matrices.length / 16 }, (_, k) => new THREE.Matrix4().fromArray(list.matrices, k * 16)));
        };
        try {
            expect(run(0.1, -100).length).toBe(0);
            const blocks = run(1.2, 6);
            expect(blocks.length).toBeGreaterThan(100);
            const p = new THREE.Vector3(), solid = Roadside.slabGeometry(501).attributes.position;
            for (const m of blocks) for (let i = 0; i < solid.count; i++) expect(p.fromBufferAttribute(solid, i).applyMatrix4(m).z).toBeGreaterThan(6);
            // The heights are staggered: the tops are spread over the whole of a bed, not gathered at one height in it
            // (on level courses, as until 2026-12-24, `gathered` is 0.75; now 0.14; 0 is an even spread)
            const great = run(1.2, -100, /^slab/), dip = Math.tan(Roadside.BED_DIP);
            let c = 0, d = 0;
            for (const { elements: e } of great) {
                const angle = 2 * Math.PI * (e[13] + Math.hypot(e[4], e[5], e[6]) * 0.88 + dip * (0.55 * e[14] - 0.835 * e[12])) / Roadside.BED_M;
                c += Math.cos(angle); d += Math.sin(angle);
            }
            const gathered = Math.hypot(c, d) / great.length;
            expect(great.length).toBeGreaterThan(40);
            // Their sizes differ (SIZES). Of ten blocks the longest but one is three times the shortest but one; until
            // 2026-12-26 it was 2.1 times
            const sizes = great.map(m => Math.hypot(m.elements[0], m.elements[1], m.elements[2])).sort((a, b) => a - b), at = share => sizes[Math.floor(sizes.length * share)];
            expect(at(0.9) / at(0.1)).toBeGreaterThan(3);
            expect(sizes[sizes.length - 1]).toBeGreaterThan(2 * at(0.5));
            expect(sizes[sizes.length - 1]).toBeLessThanOrEqual(Roadside.SIZES.longM[0] + 1e-6);
            // They lap over each other: nearly every block has a corner inside another
            const back = great.map(m => m.clone().invert());
            const corners = great.map(m => Array.from({ length: solid.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(solid, i).applyMatrix4(m)));
            const lapped = great.filter((_, i) => back.some((inside, k) => k !== i && corners[i].some(v => { p.copy(v).applyMatrix4(inside); return Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) < 0.85; }))).length / great.length;
            // And none hangs: the lowest edge of its face is under the land
            const hung = corners.filter(list => { const foot = list.reduce((low, v) => (v.y - v.z * 1.2 < low.y - low.z * 1.2 ? v : low)); const face = list.filter(v => v.z < foot.z + 0.05); return Math.min(...face.map(v => v.y - v.z * 1.2)) > 0; }).length;
            expect(gathered).toBeLessThan(0.3);
            expect(lapped).toBeGreaterThan(0.8);
            expect(hung).toBe(0);
            // (nor does any corner of a foot: the lower end of a block turned off the bank's line was up to 3.7 m over the
            // land, until 2026-12-31)
            for (const shape of [0, 1, 2, 3]) for (const m of run(1.2, -100, new RegExp(`^(slab|chip)${shape}$`))) {
                for (const corner of Roadside.feet(shape)) { p.copy(corner).applyMatrix4(m); expect(p.y - p.z * 1.2).toBeLessThan(0.15); }
            }
            // On the Furka the rock is plates: they all lean one way, clear of the road, and none hangs
            const plates = run(1.2, 6, /^(slab|chip)[4-7]$/, { id: Roadside.PLATES.stages[0] }), plate = Roadside.platesGeometry(505).attributes.position;
            expect(run(1.2, 6, /^(slab|chip)[0-3]$/, { id: Roadside.PLATES.stages[0] }).length).toBe(0);
            expect(plates.length).toBeGreaterThan(100);
            for (const m of plates) {
                const list = Array.from({ length: plate.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(plate, i).applyMatrix4(m));
                expect(Math.min(...list.map(v => v.z))).toBeGreaterThan(6);
                expect(Math.min(...list.map(v => v.y - v.z * 1.2))).toBeLessThan(0);
                const { elements: e } = m, up = Math.acos(e[5] / Math.hypot(e[4], e[5], e[6]));
                expect(Math.abs(up - Roadside.PLATES.lean[0])).toBeLessThanOrEqual(Roadside.PLATES.lean[1] / 2 + 1e-6);
            }
            expect(new Set(plates.map(m => Math.sign(m.elements[4]))).size).toBe(1);
        } finally { GroundCover.site = site; }
    });

    test('a few blocks alone on a hill are no crag, a whole one and one that goes on in the next chunk are', () => {
        const at = places => { const list = { matrices: [], colours: [] }; for (const [x, z] of places) { list.matrices.push(...new THREE.Matrix4().makeTranslation(x, 0, z).elements); list.colours.push(x, 0, z); } return list; };
        const left = (places, next = []) => { const job = { kind: 'crag', cx: 0, cz: 0, lists: { slab0: at(places.filter((p, k) => k % 2)), slab1: at(places.filter((p, k) => !(k % 2))), grass0: at([[1, 1]]) } }; Array.from(Roadside.whole(job, 64, function* () { return next.map(([x, z]) => ({ x, z })); })); expect(job.lists.grass0.colours.length).toBe(3); for (const l of Object.values(job.lists)) expect(l.matrices.length / 16).toBe(l.colours.length / 3); return ['slab0', 'slab1'].reduce((n, k) => n + job.lists[k].colours.length / 3, 0); };
        const block = (x, z, n) => Array.from({ length: n }, (_, k) => [x + (k % 4) * 2.4, z + Math.floor(k / 4) * 2.4]);
        expect(left(block(30, 30, 5))).toBe(0);
        expect(left(block(30, 30, 20))).toBe(20);
        expect(left(block(1, 30, 5))).toBe(0);
        expect(left(block(1, 30, 5), block(-20, 30, 40))).toBe(0);
        expect(left(block(1, 30, 8), block(-8, 30, 16))).toBe(8);
        // (nor is a row one block wide: teeth in the grass)
        expect(left(Array.from({ length: 20 }, (_, k) => [8 + k * 2.4, 30]))).toBe(0);
        expect(left([...block(10, 10, 20), ...block(40, 40, 6)])).toBe(20);
    });

    test('a wood holds its soil on a slope where bare land is crag', () => {
        const spots = Array.from({ length: 400 }, (_, k) => [(k % 20) * 37, Math.floor(k / 20) * 41]), share = (slope, c) => spots.filter(([x, z]) => Roadside.cragShare(slope, x, z, c) > 0.5).length / spots.length;
        const wood = [0.0194, 0.0395, 0.0152], bare = [0.14, 0.13, 0.11];
        expect(share(0.33, bare)).toBeGreaterThan(0.7);
        expect(share(0.33, wood)).toBeLessThan(0.1);
        expect(share(0.6, wood)).toBe(1);
        // (and all of a steep face is)
        expect(share(0.42, bare)).toBe(1);
    });

    test('a chunk that comes late rises out of the ground and ends where it stands', () => {
        const chunk = { from: 1000, drawn: ['slab0', 'chip1', 'rock2', 'shrub0', 'grass1'].map(kind => { const m = new THREE.Object3D(); m.userData.kind = kind; return m; }) };
        let last = -Infinity;
        for (const now of [1000, 1300, 1700]) {
            Roadside.rise(chunk, now);
            for (const m of chunk.drawn) expect(m.matrix.elements[13]).toBeLessThan(0);
            expect(chunk.drawn[0].matrix.elements[13]).toBeGreaterThan(last);
            last = chunk.drawn[0].matrix.elements[13];
        }
        Roadside.rise(chunk, 1000 + Roadside.RISE_MS);
        for (const m of chunk.drawn) expect(Math.abs(m.matrix.elements[13])).toBe(0);
        expect(chunk.from).toBeUndefined();
    });

    test('a bridge high over a place leaves the place free, a low one and a road on a terrace above do not', () => {
        const { RoadClearance } = new Function(`${loadScript('world/scenery.js')}\nreturn { RoadClearance };`)();
        // A side road, then the ride itself, which passes over its own lower leg
        const side = (bits, y) => {
            const roads = new RoadClearance({ points: [] }, null);
            roads.add({ edgeId: 1, x0: -50, z0: 0, x1: 50, z1: 0, h0: 4, h1: 4, over: RoadClearance.over([bits, bits], [y, y + 1], 0) });
            return roads.clearance(0, 6, 12, null, false, null, 5);
        };
        const ride = (bits, y, viaduct = false) => {
            const verge = RoadClearance.verge(), point = x => ({ x, z: 0, y, bits, viaduct, width: 2 * (4 - verge), heading: Math.PI / 2 });
            return new RoadClearance({ points: [point(-50), point(50)] }, null).clearance(0, 6, 12, null, false, null, 5);
        };
        for (const band of [side, ride]) {
            expect(band(2, 20)).toBe(12);
            expect(band(2, 3)).toBeCloseTo(2);
            expect(band(0, 20)).toBeCloseTo(2);
        }
        expect(ride(2, 20, true)).toBeCloseTo(2);
    });

    test('a scene that cuts to a far place has the ground there asked for before it, last and out of sight', () => {
        const camera = new THREE.PerspectiveCamera(), looks = [{ x: 5000, z: 0 }], real = { make: Roadside.make, crag: Roadside.crag };
        const world = { camera, environment: { isWorld: true, group: new THREE.Group(), tileMeshes: new Map() }, vehicle: null, weatherSystem: null, stopScene: { film: { looks } } };
        Object.assign(Roadside, { level: 'high', on: true, make: () => false, crag: () => false });
        try {
            Roadside.frame(world);
            const { wanted } = Roadside.scatter.list, there = wanted.filter(w => w.parked), first = wanted.findIndex(w => w.parked);
            expect(there.length).toBeGreaterThan(100);
            expect(wanted.slice(first).every(w => w.parked)).toBe(true);
            expect(there.every(w => w.d > 1000)).toBe(true);
            // The camera is there: the same ground, now near
            camera.position.x = 5000;
            Roadside.frame(world);
            const keys = new Set(Roadside.scatter.list.wanted.filter(w => !w.parked).map(w => w.key));
            expect(there.every(w => keys.has(w.key))).toBe(true);
        } finally { Object.assign(Roadside, real, { scatter: null, on: false }); }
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
            // A crag held, and the same crag in hand once more
            const crag = s.list.wanted.find(w => w.kind === 'crag');
            s.chunks.set(crag.key, { ...crag, drawn: [], meshes: new Set(), sphere: new THREE.Sphere() });
            s.job = { ...crag };
            for (let k = 0; k < 20000 && !s.whole; k++) Roadside.frame(world);
            expect(s.whole).toBe(true);
            expect(s.job).toBe(null);
            expect(s.list.wanted.every(w => s.chunks.has(w.key))).toBe(true);
        });

        // On WebGPU: behind the close looks, and with its time counted from the frame's start, 85 to 99.6% of the ground
        // ahead was bare at 55 m/s
        test('the coarse grass far out is made while the close looks still wait, however long the list took', () => {
            const camera = new THREE.PerspectiveCamera(), was = { make: Roadside.make, crag: Roadside.crag, wanted: Roadside.wanted };
            const world = { camera, environment: { isWorld: true, group: new THREE.Group(), tileMeshes: new Map() }, vehicle: null, weatherSystem: null };
            const wait = ms => { const end = performance.now() + ms; while (performance.now() < end); };
            globalThis.GpuGrass = { on: () => false, reach: () => 220, lay() {}, lift() {}, park() {}, frame() {} };
            globalThis.GpuStock = { on: () => false, frame() {} };
            try {
                Roadside.level = 'high';
                Roadside.on = true;
                Roadside.frame(world);
                const s = Roadside.scatter;
                s.card = true;
                s.whole = false;
                s.job = null;
                s.chunks.clear();
                s.list.old = true;
                Roadside.bare = world.environment;
                Roadside.wanted = (...a) => { const list = was.wanted.apply(Roadside, a); wait(Roadside.FAR_MS * 2); return list; };
                Roadside.crag = () => false;
                Roadside.make = (env, job, until) => { if (job.kind !== 'far') { while (performance.now() < until); return false; } Object.assign(job, { lists: {}, meshes: new Set(), cells: new Float32Array(0) }); return true; };
                for (let k = 0; k < 40; k++) { s.list.old = true; Roadside.frame(world); }
                const far = s.list.wanted.filter(w => w.kind === 'far');
                expect(far.length).toBeGreaterThan(500);
                expect(far.filter(w => !s.chunks.has(w.key))).toEqual([]);
                expect(s.list.wanted.some(w => w.kind === 'wide' && !s.chunks.has(w.key))).toBe(true);
            } finally {
                Object.assign(Roadside, was);
                delete globalThis.GpuGrass;
                delete globalThis.GpuStock;
            }
        });
    });

    test('patches of broken rock lie on high ground alone, over a small part of it, in few faces', () => {
        const H = Roadside.HEAP, share = y => { let n = 0; for (let i = 0; i < 100; i++) for (let j = 0; j < 100; j++) if (Roadside.heap(i * 5, y, j * 5) > 0) n++; return n / 10000; };
        expect(share(H.aboveM[0] - 1)).toBe(0);
        expect(share(2200)).toBeGreaterThan(0.04);
        expect(share(2200)).toBeLessThan(0.3);
        for (const level of ['low', 'high']) for (const k of [4, 5, 6]) {
            expect(Roadside.kit(level).rocks[k][0].index.count / 3).toBeLessThanOrEqual(80);
            expect(Roadside.materialOf(Roadside.kit(level), `rock${k}`, 'rock')).toBe(Roadside.kit(level).material.heap);
        }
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

describe('the shadow of a stone or a shrub', () => {
    test('comes over a stretch of the way, and a great block\'s from farther off', () => {
        expect(Roadside.SHADOW_M - Roadside.SHADOW_ALL_M).toBeGreaterThan(20);
        for (const material of [Roadside.rockDepth(), Roadside.shrubDepth()]) {
            const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <clipping_planes_fragment>' };
            material.onBeforeCompile(shader);
            expect(shader.uniforms.uRoadsideEye).toBe(Roadside.uniforms.uRoadsideEye);
            expect(shader.vertexShader).toContain('vShadowCut = smoothstep(');
            expect(shader.fragmentShader).toContain('< vShadowCut) discard;');
        }
        expect(Roadside.rockDepth()).not.toBe(Roadside.shrubDepth());
        expect(Roadside.rockDepth().customProgramCacheKey()).not.toBe(Roadside.shrubDepth().customProgramCacheKey());
    });
});
