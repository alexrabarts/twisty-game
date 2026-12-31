import { describe, test, expect } from '@jest/globals';
import fs from 'node:fs';
import { loadGame } from '../helpers/load-game.js';

const { WorldRail, RailMesh } = loadGame(undefined, []);
const files = fs.readdirSync('assets/rail').filter(f => f.endsWith('.json'));

// The nearest drawn track's middle to (x, z) at that height
function offTrack(rail, p) {
    let best = Infinity;
    for (const o of rail.near(p.x, p.z, 6)) {
        if (Math.abs(o.y - p.y) > 1 || o.pc.f[o.i] & WorldRail.FLAG.under) continue;
        const fr = RailMesh.frame(o.pc, o.i, o.t);
        const across = (p.x - fr.x) * fr.rx + (p.z - fr.z) * fr.rz, along = Math.hypot(p.x - fr.x, p.z - fr.z);
        for (const u of RailMesh.tracks(o.pc, o.i, o.t)) best = Math.min(best, Math.hypot(across - u, Math.sqrt(Math.max(0, along * along - across * across))));
    }
    return best;
}

describe('the trains run on the drawn tracks', () => {
    test.each(files)('%s: every bogie, both ways, the whole line', file => {
        const rail = new WorldRail(WorldRail.decode(JSON.parse(fs.readFileSync(`assets/rail/${file}`, 'utf8'))));
        // (two pieces of one line meet up to 1.9 m aside of one another at a few joints: a bogie crosses such a step
        // within JOINT_M, and nowhere else is it off the rails)
        const STEP_M = 3, JOINT_M = 15, off = [];
        for (const route of rail.routes) for (const dir of [1, -1]) {
            let from = null;
            for (let s = 0; s <= route.path.length; s += STEP_M) {
                const p = WorldRail.pathAt(route.path, s, dir), d = offTrack(rail, p);
                if (d <= 0.45) { from = null; continue; }
                from ??= s;
                if (s - from >= JOINT_M || d > 1.95) off.push({ route: route.id, dir, s, d: +d.toFixed(2), x: Math.round(p.x), z: Math.round(p.z) });
            }
        }
        expect(off).toEqual([]);
    });

    test('two trains that meet on a double track keep to their own', () => {
        const n = 41, x = new Float64Array(n), z = Float64Array.from({ length: n }, (_, i) => i * 5), y = new Float64Array(n);
        const rail = new WorldRail({ pieces: [{ id: 0, gauge: 'narrow', x, y, z, f: new Int32Array(n).fill(WorldRail.FLAG.double), piers: [] }], routes: [{ id: 0, gauge: 'narrow', pieces: [[0, 1]], cars: 1, stops: [], intervalS: 600, speed: 10, rackSpeed: 5, dwellS: 5 }] });
        const path = rail.routes[0].path, a = WorldRail.pathAt(path, 100, 1), b = WorldRail.pathAt(path, 100, -1);
        // (+x is the left of a train that goes along +z)
        expect(a.x).toBeCloseTo(1.9);
        expect(b.x).toBeCloseTo(-1.9);
    });
});

describe('a short bridge and the room under a track', () => {
    const line = f => {
        const n = 12, x = Float64Array.from({ length: n }, (_, i) => i * 5), y = new Float64Array(n).fill(20), z = new Float64Array(n);
        return new WorldRail({ pieces: [{ id: 0, gauge: 'narrow', x, y, z, f: Int32Array.from(f), piers: [] }], routes: [] });
    };
    const B = WorldRail.FLAG.bridge;

    test('one under CULVERT_M is bed, a longer one stays a bridge', () => {
        expect([...line([0, 0, 0, B, 0, 0, 0, 0, 0, 0, 0, 0]).pieces[0].f].some(f => f & B)).toBe(false);
        expect([...line([0, 0, 0, B, B, B, 0, 0, 0, 0, 0, 0]).pieces[0].f].filter(f => f & B)).toHaveLength(3);
    });

    test('the underside is DECK_M under the rails, and nowhere beside the bed', () => {
        const rail = line(new Array(12).fill(0));
        expect(rail.soffitOver(20, 0, 10)).toBeCloseTo(20 - WorldRail.DECK_M);
        expect(rail.soffitOver(20, 8, 10)).toBe(Infinity);
        expect(rail.soffitOver(20, 0, 30)).toBe(Infinity);
    });
});
