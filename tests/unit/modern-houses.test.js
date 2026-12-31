// The modern houses of the valley's towns (assets/village/modern.glb, tools/blender/modern_houses.py; Scenery.MODERN):
// each has the walls and the door of the common house it stands in for, or the ways, the steps and the footings made
// for that one would miss it, and none stands outside its town, in an old street or on a plot too small for it
import { describe, test, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { loadGame } from '../helpers/load-game.js';

const root = new URL('../../', import.meta.url);
const { Scenery } = loadGame();
const M = Scenery.MODERN;

function read(file) {
    const glb = readFileSync(new URL(file, root)), json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12))), out = new Map();
    const at = name => json.nodes.find(n => n.name === name).translation;
    for (const node of json.nodes.filter(n => n.mesh !== undefined && /^house_[a-z]+$/.test(n.name))) {
        const min = at(`${node.name}:walls_min`), max = at(`${node.name}:walls_max`);
        out.set(node.name, { walls: [...min, ...max], triangles: json.meshes[node.mesh].primitives.reduce((n, p) => n + json.accessors[p.indices].count / 3, 0) });
    }
    return out;
}

describe('the modern houses', () => {
    const common = read('assets/village/houses.glb'), own = read(M.file);

    test('each has the walls and the door of the house it stands in for, and costs no more', () => {
        expect([...own.keys()].sort()).toEqual(Object.values(M.houses).sort());
        for (const [base, name] of Object.entries(M.houses)) {
            own.get(name).walls.forEach((v, k) => expect(v).toBeCloseTo(common.get(base).walls[k], 2));
            expect(own.get(name).triangles).toBeLessThanOrEqual(common.get(base).triangles);
            const { x, width, sill, wagon } = Scenery.FRONT_DOORS[base], mine = Scenery.FRONT_DOORS[name];
            expect([mine.x, mine.width, mine.wagon]).toEqual([x, width, wagon]);
            expect(Math.abs(mine.sill - sill)).toBeLessThan(0.03);
        }
    });

    test('they stand in the towns alone, in the share each town names', () => {
        for (const town of M.towns) {
            const stage = town.stages[0], [cx, cz] = town.at;
            let all = 0, modern = 0;
            for (let i = -60; i <= 60; i++) for (let j = -60; j <= 60; j++) {
                const x = cx + i * 40, z = cz + j * 40, inside = Math.hypot(x - cx, z - cz) < town.r;
                const old = town.old && Math.hypot(x - town.old[0], z - town.old[1]) < town.old[2];
                const name = Scenery.modernName({ name: 'house_farm' }, x, z, 150, stage);
                if (!inside || old) expect(name).toBeNull();
                else { all++; if (name) modern++; }
            }
            expect(Math.abs(modern / all - town.share)).toBeLessThan(0.06);
            expect(Scenery.modernName({ name: 'house_farm' }, cx, cz, 150, 'grimsel-furka')).toBeNull();
        }
    });

    test('no block of flats on a cottage\'s plot, and a cottage stays one', () => {
        const [town] = M.towns, stage = town.stages[0];
        for (let i = 0; i < 400; i++) {
            const x = town.at[0] + i * 2, z = town.at[1];
            expect(Scenery.modernName({ name: 'house_inn' }, x, z, 80, stage)).toBeNull();
            expect(Scenery.modernName({ name: 'house_cottage' }, x, z, 150, stage)).toBeNull();
        }
    });
});
