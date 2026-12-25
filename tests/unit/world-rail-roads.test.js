/**
 * @jest-environment node
 */
import { readFileSync, readdirSync } from 'fs';
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { decodeWorld } from '../../tools/world/encode.mjs';

const { WorldRail, RailMesh, WorldData, TerrainMesh } = loadGame(undefined, ['WorldRail', 'RailMesh', 'WorldData', 'TerrainMesh']);

// The whole railway of each folder at its near level, and no part of it in a road: a bank ran down over half the ride
// below the Schoellenen gallery, and the headwall of the tunnel under the ride at Wassen stood up through its asphalt
const FOLDERS = ['world', ...readdirSync('worlds').map(name => `worlds/${name}`)].filter(dir => { try { return !!JSON.parse(readFileSync(`${dir}/manifest.json`)).rail; } catch { return false; } });

// How low over a road's surface a part of the railway counts as standing in it, and how far inside its edge
const LOW_M = 2.7, IN_M = 0.3;
// The track laid in a junction's paving inside a road's tunnel at Andermatt, and the road that goes aslant under the
// Oberalp line above Naetschen (its mapped bridge lies one sample along the track from the road)
const KNOWN = { 'worlds/gotthard': ['bed 243'], 'worlds/susten': ['bed 945'] };

describe.each(FOLDERS)('the railway of %s', dir => {
    test('stands in no road', async () => {
        const name = dir.replace('worlds/', ''), rail = new WorldRail(WorldRail.decode(JSON.parse(readFileSync(`assets/rail/${name}.json`))));
        const data = new WorldData({ base: `${dir}/`, fetchFn: diskFetch().fetchFn });
        await data.load();
        data.reshape?.(tile => rail.shapeTile(tile));
        await Promise.all(data.manifest.tiles.height.map(([tx, tz]) => data.ensureTile(`${tx},${tz}`)));
        const landAt = (x, z) => { const t = data.tile(`${Math.floor(x / 512)},${Math.floor(z / 512)}`); return t ? TerrainMesh.heightAt(t, x, z) : null; };
        // Every road a point a metre, by cells of 8 m
        const cells = new Map();
        for (const e of decodeWorld(`${dir}/`).edges) for (let k = 0; k + 1 < e.x.length; k++) {
            const n = Math.max(1, Math.ceil(Math.hypot(e.x[k + 1] - e.x[k], e.z[k + 1] - e.z[k])));
            for (let q = 0; q < n; q++) {
                const t = q / n, x = e.x[k] + (e.x[k + 1] - e.x[k]) * t, z = e.z[k] + (e.z[k + 1] - e.z[k]) * t, key = `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
                (cells.get(key) || cells.set(key, []).get(key)).push({ x, z, y: e.y[k] + (e.y[k + 1] - e.y[k]) * t, half: e.width[k] / 2, road: e.id });
            }
        }
        const roads = (x, z, margin, fn) => {
            const cx = Math.floor(x / 8), cz = Math.floor(z / 8), best = new Map();
            for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gz = cz - 1; gz <= cz + 1; gz++) for (const r of cells.get(`${gx},${gz}`) || []) {
                const depth = r.half - Math.hypot(r.x - x, r.z - z), held = best.get(r.road);
                if (depth >= -margin && (!held || depth > held.depth)) best.set(r.road, { road: r.road, depth, y: r.y });
            }
            best.forEach(fn);
        };
        class Near extends RailMesh {}
        const levels = ['NEAR_M', 'FAR_M', 'DETAIL_M'].map(key => [key, Object.getOwnPropertyDescriptor(RailMesh, key)]);
        for (const [key] of levels) Object.defineProperty(RailMesh, key, { configurable: true, get: () => (key === 'DETAIL_M' ? -1 : 1e9) });
        const faults = new Map(), mesh = new Near(rail, { landAt, roads });
        const read = (part, list, from) => {
            for (let t = from; t < list.length; t += 9) {
                const p = k => [list[t + k], list[t + k + 1], list[t + k + 2]], a = p(0), b = p(3), c = p(6);
                const n = Math.min(30, Math.ceil(Math.max(Math.hypot(...b.map((v, k) => v - a[k])), Math.hypot(...c.map((v, k) => v - a[k]))) / 0.7));
                for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
                    const [x, y, z] = a.map((v, k) => v + ((b[k] - v) * i + (c[k] - v) * j) / (n || 1));
                    roads(x, z, 0, r => { if (r.depth > IN_M && y - r.y > 0.25 && y - r.y < LOW_M) faults.set(`${part} ${r.road}`, { in: +r.depth.toFixed(1), at: [x, y, z].map(v => +v.toFixed(1)) }); });
                }
            }
        };
        for (const part of ['bed', 'bedEnd', 'deck', 'pier', 'abutment', 'portal', 'gallery', 'platform', 'buffer']) {
            const build = mesh[part];
            mesh[part] = (out, ...args) => {
                const from = out.positions.length, bank = mesh.bank.positions.length;
                build.call(mesh, out, ...args);
                read(part, out.positions, from);
                read(part, mesh.bank.positions, bank);
            };
        }
        try { mesh.build(0, 0); } finally { for (const [key, was] of levels) Object.defineProperty(RailMesh, key, was); }
        for (const id of KNOWN[dir] || []) { expect([...faults.keys()]).toContain(id); faults.delete(id); }
        expect([...faults]).toEqual([]);
    }, 120000);
});

describe('one track in a road', () => {
    const track = f => new WorldRail({ pieces: [{ id: 0, gauge: 'standard', x: Float64Array.from([0, 0, 0, 0, 0]), z: Float64Array.from([0, 5, 10, 15, 20]), y: new Float64Array(5).fill(100), f: Int32Array.from(f), piers: [] }], routes: [], stations: [] });
    const F = WorldRail.FLAG;

    test('a level crossing lies on the road, over its camber', () => {
        const road = x => 100.3 - Math.abs(x) * 0.03;
        const mesh = new RailMesh(track(new Array(5).fill(F.crossing)), { surfaceAt: road }), out = mesh.build(0, 10);
        const low = [];
        // (the overhead wires left out)
        out.positions.forEach((v, k) => { if (k % 3 === 0 && out.positions[k + 1] < 103) low.push(out.positions[k + 1] - road(v)); });
        expect(low.length).toBeGreaterThan(100);
        expect(Math.min(...low)).toBeGreaterThan(0.01);
        expect(Math.max(...low)).toBeLessThan(0.06);
    });

    test('a tunnel whose roof stands over the land is covered with earth down to it, and one deep in the hill is not', () => {
        const bank = land => { const mesh = new RailMesh(track([0, 0, F.tunnel, F.tunnel, F.tunnel]), { landAt: () => land }); mesh.build(0, 10); return mesh.bank.positions; };
        expect(bank(130)).toHaveLength(0);
        const heights = bank(101).filter((_, k) => k % 3 === 1);
        expect(Math.max(...heights)).toBeGreaterThan(104);
        expect(Math.min(...heights)).toBeLessThan(101.1);
    });
});

// (the bank left of every track was black: its faces pointed down, and it is lit by them)
test('every face of a bank points up, with its own colours', () => {
    const bank = { positions: [0, 0, 0, 4, 0, 0, 4, -2, 4, 0, 0, 0, 4, -2, 4, 4, 0, 0], shades: [1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 1, 0] };
    RailMesh.faceUp(bank);
    const { positions: p, shades: c } = bank;
    for (let k = 0; k < p.length; k += 9) expect((p[k + 5] - p[k + 2]) * (p[k + 6] - p[k]) - (p[k + 3] - p[k]) * (p[k + 8] - p[k + 2])).toBeGreaterThan(0);
    for (let k = 0; k < p.length; k += 3) if (p[k + 1] < 0) expect(c.slice(k, k + 3)).toEqual([0, 0, 1]);
});
