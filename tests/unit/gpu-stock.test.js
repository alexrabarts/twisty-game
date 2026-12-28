// The lists GpuStock keeps for the graphics card (js/gpu/stock.js): where a chunk's places lie, and the finer shapes
import { loadScript } from '../helpers/load-game.js';

const cut = f => loadScript(f).replace(/if \(typeof module[\s\S]*$/, '');
const { THREE, GpuStock, Roadside } = new Function('self', `${loadScript('vendor/three-gpu.js')}\nconst WorldData = { TILE_N: 65, CELL_M: 8, TILE_M: 512 };\n${['world/landshade.js', 'world/groundcover.js', 'world/roadside.js', 'gpu/stock.js'].map(cut).join('\n')}\nreturn { THREE, GpuStock, Roadside };`)(globalThis);
const kit = Roadside.kit('high');
const open = () => { GpuStock.ROOM = 8; GpuStock.state = GpuStock.open(null, kit, 'high', new THREE.Group()); return GpuStock.state; };
const places = (n, x) => ({ matrices: new Float32Array(Array.from({ length: n }, (_, i) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x + i, 0, 0, 1]).flat()), colours: new Float32Array(n * 3).fill(0.5) });
const shown = list => { const out = []; for (let i = 0; i < list.room; i++) if (list.array[i * 20 + 15] === 1) out.push(list.array[i * 20 + 12]); return out; };

describe('the lists of stones and plants', () => {
    test('a chunk joins a gap others left, and what is given up is no longer there', () => {
        const s = open(), a = GpuStock.put('slab0', places(3, 10)), b = GpuStock.put('slab0', places(3, 20)), list = s.lists.get('slab0');
        expect(shown(list)).toEqual([10, 11, 12, 20, 21, 22]);
        GpuStock.take(a);
        expect(shown(list)).toEqual([20, 21, 22]);
        expect(GpuStock.put('slab0', places(2, 30)).start).toBe(0);
        GpuStock.take(b);
        expect([shown(list), list.high]).toEqual([[30, 31], 2]);
    });

    test('a list that is full grows and keeps what it holds, with one draw for each level of detail', () => {
        const s = open();
        GpuStock.put('chip1', places(6, 0));
        GpuStock.put('chip1', places(20, 100));
        const list = s.lists.get('chip1');
        expect(list.room).toBeGreaterThanOrEqual(26);
        expect(shown(list)).toHaveLength(26);
        expect(s.group.children).toHaveLength(3);
        GpuStock.drop();
        expect(s.group.children).toHaveLength(0);
    });

    // (three's frustum, so the test reads what the game reads)
    test('a level is drawn where a place may be in it, and is left out where none is', () => {
        const s = open(), camera = new THREE.PerspectiveCamera(70, 1.6, 0.1, 5000), frustum = new THREE.Frustum();
        GpuStock.put('slab0', places(3, 0));
        const list = s.lists.get('slab0'), L = Roadside.LEVELS.high;
        const at = (x, y, z, look) => {
            camera.position.set(x, y, z);
            camera.lookAt(...look);
            camera.updateMatrixWorld();
            frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
            const any = GpuStock.show(list, camera.position, frustum), on = list.meshes.map(m => m.visible);
            expect(any).toBe(on.includes(true));
            return on;
        };
        // New: all are drawn, whatever is near
        for (let i = 0; i < GpuStock.FRESH; i++) expect(at(0, 0, 3000, [0, 0, 0])).toEqual([true, true, true]);
        expect(at(0, 0, 3000, [0, 0, 0])).toEqual([false, false, false]);
        expect(at(0, 0, 10, [0, 0, 0])).toEqual([true, false, false]);
        expect(at(0, 0, 34, [0, 0, 0])).toEqual([true, true, false]);
        expect(at(0, 0, Roadside.BOX_M + 20, [0, 0, 0])).toEqual([false, false, true]);
        expect(at(0, 0, Math.min(L.crag, L.seen) + 20, [0, 0, 0])).toEqual([false, false, false]);
        // Behind the eye: close by for its shadow, further off not at all
        expect(at(0, 0, 10, [0, 0, 100])).toEqual([true, false, false]);
        expect(at(0, 0, 60, [0, 0, 100])).toEqual([false, false, false]);
        GpuStock.drop();
    });

    // The pick on the card draws no place that `show` has left out: its rule again, place by place
    test('no place the card would draw is in a level that is left out', () => {
        const s = open(), camera = new THREE.PerspectiveCamera(70, 1.6, 0.1, 5000), frustum = new THREE.Frustum(), view = new THREE.Matrix4();
        let seed = 7;
        const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        const rows = Array.from({ length: 12 }, () => { const w = 0.3 + 4 * rnd(); return [w, 0, 0, 0, 0, 0.3 + 3 * rnd(), 0, 0, 0, 0, w, 0, 60 * rnd(), 10 * rnd(), 60 * rnd(), 1]; });
        GpuStock.put('slab1', { matrices: new Float32Array(rows.flat()), colours: new Float32Array(36) });
        const list = s.lists.get('slab1'), L = Roadside.LEVELS.high;
        list.fresh = 0;
        let drawn = 0, left = 0;
        for (let n = 0; n < 4000; n++) {
            const reach = 20 + 400 * rnd(), a = 6.283 * rnd(), b = 6.283 * rnd();
            camera.position.set(30 + reach * Math.cos(a), 30 * rnd(), 30 + reach * Math.sin(a));
            camera.lookAt(camera.position.x + Math.cos(b), camera.position.y + rnd() - 0.5, camera.position.z + Math.sin(b));
            camera.updateMatrixWorld();
            view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
            frustum.setFromProjectionMatrix(view);
            GpuStock.show(list, camera.position, frustum);
            for (const r of rows) {
                const foot = new THREE.Vector3(r[12], r[13], r[14]), d = foot.distanceTo(camera.position), wide = r[0], size = Math.max(wide, r[5]) * 1.8 + 0.3;
                const c = new THREE.Vector4(foot.x, foot.y, foot.z, 1).applyMatrix4(view), edge = c.w + size * 1.6;
                const inView = Math.abs(c.x) < edge && Math.abs(c.y) < edge && c.w > -size;
                list.levels.forEach((l, k) => {
                    if (!(d >= l.near && d < l.far && d < Math.sqrt(wide) * L.seen && (inView || (l.cast && d < GpuStock.BEHIND_M)))) return;
                    drawn++;
                    expect(list.meshes[k].visible).toBe(true);
                });
            }
            left += list.meshes.filter(m => !m.visible).length;
        }
        expect(drawn).toBeGreaterThan(1000);
        expect(left).toBeGreaterThan(1000);
        GpuStock.drop();
    });

    test.each(['slab0', 'chip2', 'rock1', 'shrub0', 'flower', 'grass0'])('the levels of %s follow on each other out to its reach', name => {
        const levels = GpuStock.levels(name, kit, 'high'), L = Roadside.LEVELS.high;
        levels.forEach((l, k) => expect(l.near).toBe(k ? levels[k - 1].far : 0));
        expect(levels[levels.length - 1].far).toBe({ slab: L.crag, chip: L.chip, rock: L.stone, shru: L.shrub, flow: L.flower, gras: L.grass }[name.slice(0, 4)]);
    });

    test('a worn block keeps within the planes the plain one is cut by, near enough to change over unseen', () => {
        for (let k = 0; k < 4; k++) {
            const planes = Roadside.slabPlanes(501 + k), pos = GpuStock.block(501 + k, 8).attributes.position, out = [];
            for (let i = 0; i < pos.count; i++) out.push(Math.max(...planes.map(({ n, d }) => n.x * pos.getX(i) + n.y * pos.getY(i) + n.z * pos.getZ(i) - d)));
            expect(Math.max(...out)).toBeLessThan(0.08);
            expect(out.reduce((a, b) => a + Math.abs(b), 0) / out.length).toBeLessThan(0.08);
        }
    });

    // The change of a shape was seen as a pop: by the distance of the change a rock has the shape of the next level
    test.each(['slab0', 'slab1', 'slab2', 'slab3', 'chip0', 'chip3', 'rock0', 'rock1', 'rock2', 'rock3'])('at each change of level the two shapes of %s are one', name => {
        const levels = GpuStock.levels(name, kit, 'high'), dirs = [];
        for (let i = 0; i < 160; i++) { const y = 1 - (i + 0.5) / 80, a = i * 2.39996, r = Math.sqrt(1 - y * y); dirs.push(new THREE.Vector3(r * Math.cos(a), y, r * Math.sin(a))); }
        const ray = new THREE.Ray(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), hit = new THREE.Vector3();
        const out = (geometry, key) => dirs.map(d => {
            const at = geometry.attributes[key], order = geometry.index;
            let far = 0;
            ray.set(new THREE.Vector3(), d);
            for (let i = 0; i < (order ? order.count : at.count); i += 3) {
                [a, b, c].forEach((v, k) => v.fromBufferAttribute(at, order ? order.getX(i + k) : i + k));
                if (ray.intersectTriangle(a, b, c, false, hit)) far = Math.max(far, hit.length());
            }
            return far;
        });
        levels.slice(0, -1).forEach((l, k) => {
            expect(l.geometry.attributes.toward.getW(0)).toBeCloseTo(l.far);
            const apart = (x, y) => x.reduce((sum, v, i) => sum + Math.abs(v - y[i]), 0) / dirs.length;
            const next = out(levels[k + 1].geometry, 'position'), before = apart(out(l.geometry, 'position'), next), after = apart(out(l.geometry, 'toward'), next);
            // eslint-disable-next-line no-console
            if (process.env.SAY) console.log(name, k, before.toFixed(4), after.toFixed(4));
            expect(after).toBeLessThan(0.012);
            // (it has not begun to turn where the level itself begins)
            expect(l.near).toBeLessThanOrEqual(l.far * Roadside.TOWARD + 1.5);
        });
        expect(levels[levels.length - 1].geometry.attributes.toward.getW(0)).toBeGreaterThan(1e8);
    });
});
