// The villages of the valleys (js/world/fartowns.js, assets/towns/*.bin). Held here, on the shipped files:
//   - every house and church stands clear of every road of the game, and away from the ride's own houses
//   - Airolo, which the lookout looks down on, has its houses, its church and a tower
//   - a house is four walls and a roof on its own footprint, and only the world's own houses fold away near the bike
import { describe, test, expect } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGame, loadScript, realThree } from '../helpers/load-game.js';
import { partWalls, sharedWalls } from '../../tools/world/fartowns.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { WorldData } = loadGame();
const { FarTowns } = new Function('THREE', 'WorldData', 'LandShade', `${loadScript('world/fartowns.js')}\nreturn { FarTowns };`)(realThree(), WorldData, undefined);
const FOLDERS = ['world', 'airolo', 'gotthard', 'susten', 'haslital', 'furka'];
const dirOf = folder => (folder === 'world' ? 'world' : `worlds/${folder}`);
const read = file => { const b = fs.readFileSync(path.join(ROOT, file)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const K = FarTowns.KIND;

describe('the towns the map has and the ride does not', () => {
    test.each(FOLDERS)('%s: clear of every road and of the houses the world has itself', folder => {
        const list = FarTowns.decode(read(FarTowns.fileOf(`${dirOf(folder)}/`)));
        expect(list.length).toBeGreaterThan(1000);
        const M = 64, grid = new Map(), key = (x, z) => `${Math.floor(x / M)},${Math.floor(z / M)}`;
        const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, dirOf(folder), 'manifest.json'), 'utf8'));
        for (const meta of manifest.chunks) {
            const v = new DataView(read(`${dirOf(folder)}/${meta.file}`)), bytes = v.byteLength / meta.count;
            for (let o = 0; o < v.byteLength; o += bytes) {
                if (v.getUint8(o + 15) & 1) continue;
                const p = { x: v.getInt32(o, true) / 1000, z: v.getInt32(o + 4, true) / 1000, half: v.getUint8(o + 14) / 20 }, k = key(p.x, p.z);
                if (!grid.has(k)) grid.set(k, []);
                grid.get(k).push(p);
            }
        }
        const own = new Set(FarTowns.decode(read(`${dirOf(folder)}/buildings.bin`)).filter(b => b.kind !== K.wall).map(b => `${Math.round(b.x)},${Math.round(b.z)}`));
        const over = [];
        for (const b of list) {
            if (own.has(`${Math.round(b.x)},${Math.round(b.z)}`)) over.push({ twice: b });
            const c = Math.cos(b.heading), s = Math.sin(b.heading), r = Math.ceil((Math.max(b.w, b.d) + 10) / M);
            for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (const p of grid.get(key(b.x + i * M, b.z + j * M)) ?? []) {
                const dx = p.x - b.x, dz = p.z - b.z, u = Math.max(0, Math.abs(dx * c - dz * s) - b.w / 2), w = Math.max(0, Math.abs(dx * s + dz * c) - b.d / 2);
                if (Math.hypot(u, w) < p.half) over.push({ road: p, house: b });
            }
        }
        expect(over.slice(0, 5)).toEqual([]);
    });

    test('Airolo has its houses, a church and a tower', () => {
        const near = FarTowns.decode(read(FarTowns.fileOf('worlds/airolo/'))).filter(b => Math.hypot(b.x - 1600, b.z - 11450) < 700);
        expect(near.length).toBeGreaterThan(200);
        expect(near.some(b => b.kind === K.church)).toBe(true);
        expect(near.some(b => b.kind === K.tower)).toBe(true);
    });
});

describe('a house', () => {
    const house = { x: 100, z: 200, w: 10, d: 14, heading: 0.4, h: 8, kind: K.house };

    test('its walls stand on its footprint, its roof at most a metre past it, its foot in the land', () => {
        const made = FarTowns.geometry([house], 0, 0, () => 500), P = made.positions, c = Math.cos(house.heading), s = Math.sin(house.heading);
        let low = Infinity, high = -Infinity;
        for (let i = 0; i < P.length; i += 3) {
            const dx = P[i] - house.x, dz = P[i + 2] - house.z, room = made.walls[i] < -50 ? 1 : 1e-6;
            expect(Math.abs(dx * c - dz * s)).toBeLessThanOrEqual(house.w / 2 + room);
            expect(Math.abs(dx * s + dz * c)).toBeLessThanOrEqual(house.d / 2 + room);
            low = Math.min(low, P[i + 1]); high = Math.max(high, P[i + 1]);
        }
        expect(low).toBe(500 - FarTowns.FOOT_M);
        expect(high).toBeGreaterThan(508);
        expect(P.length / 9).toBeLessThanOrEqual(FarTowns.HOUSE_TRIANGLES);
    });

    test('only the world\'s own houses fold away near the bike', () => {
        expect(FarTowns.geometry([house], 0, 0, () => 0).mids[2]).toBe(0);
        expect(FarTowns.geometry([{ ...house, near: true }], 0, 0, () => 0).mids[2]).toBe(1);
    });

    test('those drawn are the nearest, within the triangles they may take', () => {
        const T = Object.assign(Object.create(FarTowns.prototype), { blocks: new Map(), group: { remove() {}, add() {} }, tiles: new Map() });
        const each = 200;
        for (let i = 0; i < 40; i++) T.tiles.set(`${i},0`, Array.from({ length: each }, () => house));
        T.choose({ x: 0, z: 0 });
        expect(T.wanted.map(b => b.tx)).toEqual(Array.from({ length: Math.min(9, Math.floor(FarTowns.TRIANGLES / (each * FarTowns.HOUSE_TRIANGLES))) }, (_, i) => i));
    });

    test('a place with no height has no house, and a wall is none', () => {
        expect(FarTowns.geometry([house], 0, 0, () => null)).toBeNull();
        expect(FarTowns.byTile([{ ...house, kind: K.wall }]).size).toBe(0);
    });
});

describe('two walls in one plane', () => {
    test('a house over its neighbour is drawn back behind the larger one, and one apart from it stays', () => {
        const large = { x: 0, z: 0, w: 20, d: 24, heading: 0.4 }, over = { x: 0, z: 0, w: 12, d: 12, heading: 0.4 + Math.PI };
        // (its front 5 cm in front of the large one's)
        over.x = Math.sin(0.4) * 6.05; over.z = Math.cos(0.4) * 6.05;
        const apart = { x: 60, z: 0, w: 10, d: 10, heading: 0.4 }, was = { ...apart }, first = { ...large };
        expect(sharedWalls(over, large)).toHaveLength(1);
        expect(partWalls([large, over, apart])).toBe(1);
        expect(sharedWalls(over, large)).toEqual([]);
        expect(large).toEqual(first);
        expect(apart).toEqual(was);
        expect(over.d).toBeCloseTo(11.4, 1);
    });

    // (what is left: houses too small to be drawn back, or held between two others; 241 to 5643 a folder before)
    test.each(FOLDERS)('%s: few houses share one', folder => {
        const list = FarTowns.decode(read(FarTowns.fileOf(`${dirOf(folder)}/`))).sort((a, b) => a.x - b.x);
        let found = 0;
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length && list[j].x - list[i].x < 120; j++) if (Math.abs(list[j].z - list[i].z) < 120) found += sharedWalls(list[i], list[j]).length;
        expect(found / list.length).toBeLessThan(0.03);
    });
});
