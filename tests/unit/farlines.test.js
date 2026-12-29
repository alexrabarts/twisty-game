// The roads and rivers on the far land (js/world/farlines.js, assets/farlines/*.json, tools/world/farlines.mjs). Held here:
//   - every folder has a file, and its rows are close enough to lie on the land
//   - the road and the river down the valley from Gletsch, in every photo from the Furka, are there; the river is pale
//   - a ribbon is drawn where no tile is, within reach, and never past the triangle limit
import { describe, test, expect } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGame, loadScript, realThree } from '../helpers/load-game.js';
import { joined } from '../../tools/world/farlines.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), THREE = realThree();
const { WorldData } = loadGame();
const { FarLines } = new Function('THREE', 'WorldData', 'LandShade', `${loadScript('world/farlines.js')}\nreturn { FarLines };`)(THREE, WorldData, { patch() {} });
const read = base => JSON.parse(fs.readFileSync(path.join(ROOT, FarLines.fileOf(base)), 'utf8'));

describe('the far roads and rivers', () => {
    test.each(['world/', 'worlds/airolo/', 'worlds/gotthard/', 'worlds/susten/', 'worlds/haslital/', 'worlds/furka/'])('%s: rows on real places, close together', base => {
        const rows = FarLines.decode(read(base));
        expect(rows.length).toBeGreaterThan(1000);
        for (let i = 0; i < rows.length; i++) {
            const r = rows[i];
            expect(Number.isFinite(r.x + r.z) && r.half >= 1.5 && r.half <= 12).toBe(true);
            if (r.next) expect(Math.hypot(rows[i + 1].x - r.x, rows[i + 1].z - r.z)).toBeLessThanOrEqual(FarLines.ROW_M + 1e-6);
        }
        expect(rows[rows.length - 1].next).toBe(false);
    });

    test('the valley under the Furka has its road and its pale river', () => {
        const rows = FarLines.decode(read('worlds/furka/')).filter(r => Math.hypot(r.x + 17500, r.z - 6800) < 1500), grey = String(FarLines.LOOK.road), road = rows.filter(r => String(r.color) === grey), river = rows.filter(r => String(r.color) !== grey);
        expect(road.length).toBeGreaterThan(50);
        expect(river.some(r => r.half > 5 && r.color[0] > 0.3)).toBe(true);
    });

    test('lines that meet end to end are one, and a third at the place keeps them apart', () => {
        const line = (...p) => ({ w: 6, p });
        expect(joined([line([0, 0], [10, 0]), line([20, 0], [10, 0])]).map(l => l.p.length)).toEqual([3]);
        expect(joined([line([0, 0], [10, 0]), line([20, 0], [10, 0]), line([10, 0], [10, 9])]).length).toBe(3);
    });

    test('a ribbon is drawn past the tiles and within reach only', () => {
        const m = WorldData.TILE_M, env = { data: { base: 'worlds/x/', fetchBuffer: () => new Promise(() => {}) }, farUnder: (x, z) => 100 + x * 0.1, tileMeshes: new Map([['0,0', {}]]) }, lines = new FarLines(env);
        const step = 25, n = 400;
        lines.rows = FarLines.decode({ rivers: [], roads: [{ w: 6, p: [10, 10, ...Array.from({ length: n }, () => [step, 0]).flat()] }] });
        for (let k = 0; k < 5; k++) lines.update({ x: 0, z: 0 }, 0.001);
        const { index, attributes: { position, normal } } = lines.mesh.geometry, count = lines.mesh.geometry.drawRange.count;
        const seen = new Set(Array.from(index.array.slice(0, count), v => Math.floor(v / 2))), xs = [...seen].map(i => lines.rows[i].x);
        expect(Math.min(...xs)).toBeGreaterThan(m - step * 2);
        expect(Math.max(...xs)).toBeLessThanOrEqual(FarLines.REACH_M + step);
        expect(position.getY(100)).toBeCloseTo(100 + lines.rows[50].x * 0.1 + FarLines.LIFT_M, 2);
        expect(normal.getX(100)).toBeLessThan(0);
        env.tileMeshes.clear();
        lines.update({ x: 0, z: 0 }, 0.001);
        expect(lines.mesh.geometry.drawRange.count).toBeGreaterThan(count);
        expect(count / 3).toBeLessThanOrEqual(FarLines.TRIANGLES);
    });
});
