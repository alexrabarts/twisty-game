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
});
