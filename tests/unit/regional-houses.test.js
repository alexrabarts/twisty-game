// The houses of two valleys (assets/village/oberland.glb and uri.glb, tools/blender/regional_houses.py), which stand in
// for a common house on the mapped buildings of their valley (Scenery.REGIONS): each has the walls, the eaves and the
// door of the one it replaces, or the ways, the steps and the footings made for that one would miss it
import { readFileSync } from 'node:fs';
import { loadGame } from '../helpers/load-game.js';

const root = new URL('../../', import.meta.url);
const { Scenery } = loadGame();

// Each house of a file: its size with the eaves, its walls' plan and its triangles
function read(file) {
    const glb = readFileSync(new URL(file, root)), json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12))), out = new Map();
    const at = name => json.nodes.find(n => n.name === name).translation;
    for (const node of json.nodes.filter(n => n.mesh !== undefined && /^house_[a-z]+$/.test(n.name))) {
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        let triangles = 0;
        for (const p of json.meshes[node.mesh].primitives) {
            const a = json.accessors[p.attributes.POSITION], unit = node.scale ? node.scale[0] : 1;
            triangles += json.accessors[p.indices].count / 3;
            for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], a.min[k] * unit); hi[k] = Math.max(hi[k], a.max[k] * unit); }
        }
        const min = at(`${node.name}:walls_min`), max = at(`${node.name}:walls_max`);
        out.set(node.name, { lo, hi, triangles, walls: [min[0], min[2], max[0], max[2]] });
    }
    return out;
}

const common = read('assets/village/houses.glb');

describe.each(Scenery.REGIONS.map(r => [r.file, r]))('%s', (file, region) => {
    const own = read(file);

    test('each house stands on the plan of the one it replaces, its door in the same place', () => {
        expect([...own.keys()].sort()).toEqual(Object.values(region.houses).sort());
        for (const [base, name] of Object.entries(region.houses)) {
            const a = common.get(base), b = own.get(name);
            b.walls.forEach((v, k) => expect(v).toBeCloseTo(a.walls[k], 2));
            // (the gutters and the verge's boards hang a little otherwise under another pitch)
            for (const k of [0, 2]) expect(Math.abs((b.hi[k] - b.lo[k]) - (a.hi[k] - a.lo[k]))).toBeLessThan(0.35);
            const door = Scenery.FRONT_DOORS[base], mine = Scenery.FRONT_DOORS[name];
            expect([mine.x, mine.width]).toEqual([door.x, door.width]);
            expect(Math.abs(mine.sill - door.sill)).toBeLessThan(0.03);
            expect(b.triangles).toBeLessThanOrEqual(5000);
        }
    });

    test('its stages find it, and a stage has one valley', () => {
        for (const id of region.stages) expect(Scenery.regionOf(id)).toEqual(expect.objectContaining({ file }));
        expect(region.at.every(([x, z, name]) => region.holds(x, z) && own.has(name))).toBe(true);
    });

    test('a pick inside the valley is the valley\'s own house, outside it and for the others the common one', () => {
        const home = name => ({ name }), houses = new Map([...own.keys()].map(n => [n, home(n)]));
        const scenery = { models: { local: { region, houses } } }, pick = (h, x, z) => Scenery.prototype.localHome.call(scenery, h, x, z);
        const [x, z] = file.includes('oberland') ? [-20000, -9000] : [500, -400], away = file.includes('oberland') ? [500, -400] : [-20000, -9000];
        for (const [base, name] of Object.entries(region.houses)) {
            const h = home(base);
            expect(pick(h, x, z).name).toBe(name);
            expect(pick(h, ...away)).toBe(h);
        }
        const inn = home('house_inn');
        expect(pick(inn, x, z)).toBe(inn);
        for (const [ax, az, name] of region.at) expect(pick(inn, ax + 1, az).name).toBe(name);
        expect(Scenery.prototype.localHome.call({ models: null }, inn, x, z)).toBe(inn);
    });
});
