// The streams and the falls (js/world/streams.js, tools/streams/extract.mjs). Held here:
//   - the size of a stream comes from the water above it: the net is summed down hill, and shared where it parts
//   - lines join into runs down the main stream, and a line is moved to the low ground beside it
//   - every shipped world folder has its file, and every stream in it runs down
//   - each pair of rows is drawn by one tile, so two tiles neither share a piece nor leave one out
//   - the water goes under a road and shows under a bridge; nothing grows or stands in it
//   - the pattern runs down the stream, faster where it is steep; a fall is white and a flat river is not
//   - every level of the effect row is a level of the streams
import { describe, test, expect } from '@jest/globals';
import fs from 'node:fs';
import { TextDecoder } from 'node:util';
import { loadScript, realThree } from '../helpers/load-game.js';
import { bedAt, upstream, chain, thin, settle, fileOf, FOLDERS } from '../../tools/streams/extract.mjs';

const THREE = realThree();
const { WorldData } = new Function(`${loadScript('world/data.js')}\nreturn { WorldData };`)();
const Streams = new Function('THREE', 'WorldData', 'TextDecoder', `${loadScript('world/streams.js')}\nreturn Streams;`)(THREE, WorldData, TextDecoder);
const { Effects } = new Function('THREE', `${loadScript('effects.js')}\nreturn { Effects };`)({ ShaderChunk: { lights_fragment_begin: THREE.ShaderChunk.lights_fragment_begin }, Vector2: THREE.Vector2, Color: THREE.Color });

// A run in the file's form from points in metres
const run = (points, up = [4, 4], falls = []) => {
    const p = [];
    let was = [0, 0, 0];
    for (const [x, z, y] of points) { const q = [x, z, y].map(v => Math.round(v * 10)); p.push(q[0] - was[0], q[1] - was[1], q[2] - was[2]); was = q; }
    return { up, falls, p };
};

describe('the net', () => {
    // Two brooks meet and the river parts in two
    const lines = [{ a: 'p', b: 'm', km: 3 }, { a: 'q', b: 'm', km: 1 }, { a: 'm', b: 'n', km: 2 }, { a: 'n', b: 'r', km: 1 }, { a: 'n', b: 's', km: 1 }];

    test('the water above a point is summed down the net and shared where it parts', () => {
        const up = upstream(lines);
        expect(up[2]).toEqual([4, 6]);
        expect(up[3]).toEqual([3, 4]);
        expect(up[4]).toEqual([3, 4]);
    });

    test('a ring in the net ends', () => {
        const up = upstream([{ a: 'a', b: 'b', km: 1 }, { a: 'b', b: 'a', km: 1 }]);
        expect(up.flat().every(Number.isFinite)).toBe(true);
    });

    test('the run goes on from the stream with the most water, and every line is in one run', () => {
        const runs = chain(lines, upstream(lines));
        expect(runs).toContainEqual([0, 2, 3]);
        expect(runs.flat().sort()).toEqual([0, 1, 2, 3, 4]);
    });

    test('a straight line keeps its two ends, and a marked point', () => {
        const line = [0, 1, 2, 3, 4].map(k => [k * 10, 0, -k]);
        expect(thin(line, 0.5)).toEqual([0, 4]);
        expect(thin(line, 0.5, new Set([2]))).toEqual([0, 2, 4]);
    });

    test('a line up the bank is moved to the valley floor, its ends held', () => {
        const land = (x, z) => Math.abs(z - 6) * 0.5, line = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => [k * 20, 0, 5]);
        const low = settle(line, new Set([4]), land);
        const middle = low.points[low.marks.get(4)];
        expect(middle[1]).toBeGreaterThan(4);
        expect(middle[1]).toBeLessThan(7);
        expect(low.points[0]).toEqual([0, 0, 5]);
        expect(low.points[low.points.length - 1][1]).toBe(0);
    });
});

describe('the shipped files', () => {
    test.each([...FOLDERS])('%s has its streams, and they run down', folder => {
        expect(Streams.fileOf(folder)).toBe(fileOf(folder));
        const runs = Streams.decode(JSON.parse(fs.readFileSync(new URL(`../../${fileOf(folder)}`, import.meta.url), 'utf8')));
        expect(runs.length).toBeGreaterThan(50);
        let up = 0;
        for (const r of runs) {
            for (let i = 1; i < r.n; i++) if (r.y[i] > r.y[i - 1] + 0.25) up++;
            expect(r.travel.every((t, i) => i === 0 || t >= r.travel[i - 1])).toBe(true);
            // (a river with a mapped bed is as wide as its bed, the others by the stream above them)
            expect(r.width.every((w, i) => w > 0.69 && w <= Math.max(16, Streams.BED.mostM * Streams.BED.wet + 1e-4))).toBe(true);
            expect(r.milk.every(m => m >= 0 && m <= 1)).toBe(true);
        }
        expect(up).toBe(0);
    });

    // The photos from the Furka road: a white river winds down the valley at Gletsch, a dozen metres wide
    test('the Rhone at Gletsch is as wide as its mapped bed and milky from its glacier, the Reuss at Andermatt is clear', () => {
        const near = (folder, x, z, reach) => Streams.decode(JSON.parse(fs.readFileSync(new URL(`../../${fileOf(folder)}`, import.meta.url), 'utf8')))
            .flatMap(r => Array.from({ length: r.n }, (_, i) => i).filter(i => Math.hypot(r.x[i] - x, r.z[i] - z) < reach && r.km[i] > 5).map(i => ({ width: r.width[i], milk: r.milk[i] })));
        const rhone = near('worlds/furka/', -16480, 7340, 250), reuss = near('worlds/gotthard/', -93, -961, 200);
        expect(rhone.length).toBeGreaterThan(20);
        expect(Math.max(...rhone.map(r => r.width))).toBeGreaterThan(12);
        expect(Math.min(...rhone.map(r => r.milk))).toBeGreaterThan(0.5);
        expect(reuss.length).toBeGreaterThan(5);
        expect(Math.max(...reuss.map(r => r.milk))).toBeLessThan(0.15);
    });

    test('a bed is measured straight across the river, inside its polygon', () => {
        const square = [[0, 0], [100, 0], [100, 12], [0, 12], [0, 0]], bed = { lines: [square], x0: 0, x1: 100, z0: 0, z1: 12 };
        expect(bedAt([bed], 50, 5, 0, 1)).toBeCloseTo(12);
        expect(bedAt([bed], 50, 17, 0, 1)).toBeCloseTo(12);
        expect(bedAt([bed], 50, 40, 0, 1)).toBe(0);
        expect(bedAt([], 50, 5, 0, 1)).toBe(0);
    });

    test('every world folder of the game has a file', () => {
        const worlds = new URL('../../worlds/', import.meta.url);
        expect([...FOLDERS].sort()).toEqual(['world/', ...fs.readdirSync(worlds).filter(f => fs.existsSync(new URL(`${f}/manifest.json`, worlds))).map(f => `worlds/${f}/`)].sort());
    });
});

// (the owner, 26 December 2026: "the water still looks tiled. add a noise map to it to smooth it out?")
test('the river reads the wave picture by a noise map that does not repeat, so its tiles do not show', () => {
    const { fragment, colour } = Streams.SHADER, n = 128, noise = Streams.noiseField(n);
    expect(noise).toHaveLength(n * n * 4);
    expect(Buffer.from(Streams.noiseField(n)).equals(Buffer.from(noise))).toBe(true);
    // No shift of the map up to half its side matches itself, along it or across
    for (let shift = 1; shift <= n / 2; shift++) for (const step of [shift, shift * n]) {
        let sum = 0;
        for (let k = 0; k < n * n; k++) sum += (noise[k * 4] - 127.5) * (noise[(k + step) % (n * n) * 4] - 127.5);
        expect(Math.abs(sum / (n * n) / (255 * 255 / 12))).toBeLessThan(0.1);
    }
    // Every close pattern goes through it: the two sheets, the stones, the boulders and their tails
    expect(fragment.match(/streamAny\(/g).length + colour.match(/streamAny\(/g).length).toBe(7);
    expect(colour).not.toMatch(/texture2D\(tWaves, vStreamAt.xy \* 0\.(23|41)/);
});

// (two sheets that slid down the bed as they were carried the same light and dark patches from end to end)
test('no patch of the water\'s pattern rides the river: each lives a few seconds, and runs faster in the middle', () => {
    const { fragment, colour } = Streams.SHADER;
    const lives = [...colour.matchAll(/streamSheet\(.*, ([\d.]+), (broad.*)\)(?:\.b)?;/g)];
    expect(lives).toHaveLength(3);
    for (const [, rate, own] of lives) {
        // (a whole number of lives over the clock's 400 s, or the pattern jumps when it starts again)
        expect(Math.abs(rate * 400 - Math.round(rate * 400))).toBeLessThan(1e-9);
        expect(1 / rate).toBeLessThanOrEqual(4);
        // (well under a life's difference from one side of the water to the other: with several the pattern folds into rings)
        expect(Number(own.match(/^broad \* ([\d.]+)/)[1])).toBeLessThan(1);
    }
    for (const [, u, v] of colour.matchAll(/uStreamTime \* vec2\((-?[\d.]+), (-?[\d.]+)\)/g)) for (const n of [u, v]) expect(Math.abs(n * 400 - Math.round(n * 400))).toBeLessThan(1e-9);
    expect(fragment).toContain('1.0 - abs(1.0 - 2.0 * a)');
    expect(colour).not.toMatch(/vFlow\.x - uStreamTime/);
    expect(colour).toMatch(/float pace = .*across \* across/);
});

// (the owner, 31 December 2026: "water flowing downstream has movement but not direction...make it look like it's flowing downstream")
test('every pattern of the water is carried down the stream, and lies along it', () => {
    const { colour, vertex, begin } = Streams.SHADER;
    const sheets = [...colour.matchAll(/streamSheet\((.*?), vec2\(([\d.]+), ([\d.]+)\), vec2\((.*?), (.*?)\), ([\d.]+), /g)];
    expect(sheets).toHaveLength(3);
    for (const [, at, u, v, du, dv] of sheets) {
        // (the second sheet is read across and along, the others along and across)
        const turned = at.startsWith('at.yx'), [down, side] = turned ? [dv, du] : [du, dv];
        expect(down).toMatch(/pace/);
        expect(side).toBe('0.0');
        // Longer down the stream than across it, but for the heaps of a rapid
        if (!/churn \* vec2/.test(at)) expect(turned ? v / u : u / v).toBeLessThan(0.6);
    }
    // The way down is a quarter turn from the strip's way across: a strip laid across a stream that runs to +z
    expect(vertex).toContain('attribute vec4 aStrip');
    expect(begin).toContain('vec4(streamPlace.xz, aStrip.xy)');
    expect(colour).toContain('vec2 along = normalize(vec2(vStreamAt.w, -vStreamAt.z))');
});

describe('a stream as drawn', () => {
    const line = [[100, 100, 60], [300, 100, 58], [500, 100, 40], [530, 100, 10], [900, 100, 8]];
    const runs = Streams.decode({ runs: [run(line, [4, 4], [[2, 3]])] });
    const tiles = Streams.byTile(runs), all = () => 1, land = () => 5;

    // (the height on a railway bridge is its deck's: the Reuss climbed 70 m to the track at Wassen and fell off it again)
    test('the water runs on under a railway bridge, and does not climb to its deck', () => {
        const Rail = { FLAG: { tunnel: 1, bridge: 2 }, DECK_M: 1, BRIDGE_UNDER_M: 0.5, bedHalf: () => 3 };
        const Under = new Function('THREE', 'WorldData', 'WorldRail', `${loadScript('world/streams.js')}\nreturn Streams;`)(THREE, WorldData, Rail);
        Under.material = () => new THREE.MeshBasicMaterial();
        const bed = x => 60 - x * 0.02, deck = 130, on = x => x > 200 && x < 212;
        const ground = { tileHeight: (x, z, cut = true, under = false) => (on(x) && !under ? deck : bed(x)) };
        const rail = { near: x => (x > 185 && x < 227 ? [{ pc: { f: [Rail.FLAG.bridge] }, i: 0, y: deck, d: Math.abs(x - 206) }] : []) };
        const mesh = Under.buildMesh({ ground, rail: { rail } }, { runs, tiles }, '0,0'), p = mesh.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) expect(Math.abs(p.getY(i) - bed(p.getX(i)))).toBeLessThan(1);
    });

    test('each pair of rows is one tile\'s', () => {
        const pairs = [...tiles.values()].flat().map(([, a, b]) => b - a).reduce((x, y) => x + y, 0);
        expect(pairs).toBe(runs[0].n - 1);
        expect([...tiles.keys()].sort()).toEqual(['0,0', '1,0']);
    });

    test('two tiles meet: the last row of one is the first of the next', () => {
        const a = Streams.strip(0, 0, tiles.get('0,0'), runs, land, all), b = Streams.strip(1, 0, tiles.get('1,0'), runs, land, all);
        const last = a.positions.slice(-9), first = b.positions.slice(0, 9);
        for (let k = 0; k < 9; k++) expect(last[k]).toBeCloseTo(first[k] + (k % 3 === 0 ? WorldData.TILE_M : 0), 3);
    });

    test('the strip lies on the land and faces up', () => {
        const slope = (x, z) => 50 - x * 0.05 + z * 0.02, a = Streams.strip(0, 0, tiles.get('0,0'), runs, slope, all), p = a.positions;
        for (let v = 0; v < p.length / 3; v++) {
            const over = p[v * 3 + 1] - slope(p[v * 3], p[v * 3 + 2]);
            expect(over).toBeGreaterThan(0.04);
            expect(over).toBeLessThan(1.6);
            expect(a.normals[v * 3 + 1]).toBeGreaterThan(0);
        }
        const [i, j, k] = a.index, at = v => new THREE.Vector3(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]);
        expect(at(j).sub(at(i)).cross(at(k).sub(at(i))).y).toBeGreaterThan(0);
    });

    test('no water where the road is, and none drawn for a stream all under one', () => {
        const a = Streams.strip(0, 0, tiles.get('0,0'), runs, land, x => (x > 200 && x < 220 ? 0 : 1));
        const covers = [];
        for (let v = 0; v < a.positions.length / 3; v++) if (a.positions[v * 3] > 201 && a.positions[v * 3] < 219) covers.push(a.strip[v * 4 + 3]);
        expect(covers.length).toBeGreaterThan(3);
        expect(covers.every(c => c === 0)).toBe(true);
        expect(Streams.strip(0, 0, tiles.get('0,0'), runs, land, () => 0)).toBeNull();
    });

    // (measured at the river's middle only, 2.5 m of the Aare lay over the edge of the ride at Guttannen)
    test('a road along one side of the water keeps that side dry and leaves the other', () => {
        const a = Streams.strip(0, 0, tiles.get('0,0'), runs, land, (x, z) => (z > 100.4 ? 0 : 1)), dry = [], wet = [];
        for (let v = 0; v < a.positions.length / 3; v++) if (a.positions[v * 3] > 150 && a.positions[v * 3] < 250) (a.positions[v * 3 + 2] > 100.4 ? dry : wet).push(a.strip[v * 4 + 3]);
        expect(dry.length).toBeGreaterThan(3);
        expect(dry.every(c => c === 0)).toBe(true);
        expect(wet.length).toBeGreaterThan(3);
        expect(wet.every(c => c === 1)).toBe(true);
    });

    // The Reuss in the Schoellenen: corners of the land came up between the rows of a river 16 m wide
    test('no hump of the land comes up through the middle of a river', () => {
        const bumps = (x, z) => 5 + 0.7 * Math.max(0, 1 - Math.hypot(((x % 16) + 16) % 16 - 8, ((z % 16) + 16) % 16 - 8) / 5);
        const r = Streams.decode({ runs: [run([[20, 100], [50, 103], [80, 100], [110, 97], [140, 100]].map(([x, z]) => [x, z, 5]), [300, 300])] });
        const a = Streams.strip(0, 0, Streams.byTile(r).get('0,0'), r, bumps, () => 1), P = a.positions, F = a.flow;
        let through = 0;
        for (let t = 0; t < a.index.length; t += 3) for (const w of [[1 / 3, 1 / 3, 1 / 3], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6]]) {
            const of = (list, size, k) => w.reduce((sum, v, c) => sum + v * list[a.index[t + c] * size + k], 0);
            if (Math.abs(of(F, 4, 1)) < 6 && bumps(of(P, 3, 0), of(P, 3, 2)) > of(P, 3, 1) + 0.05) through++;
        }
        expect(through).toBe(0);
    });

    test('foam runs on down from a rapid and thins out, and never takes white from a slope', () => {
        const n = 12, run = { n, x: Float32Array.from({ length: n }, (_, i) => i * 6), z: new Float32Array(n), slope: Float32Array.from({ length: n }, (_, i) => (i === 3 ? 0.3 : 0.01)) };
        const white = Streams.whites(run);
        expect(white[3]).toBeCloseTo(Streams.whiteOf(0.3), 5);
        expect(white[2]).toBeCloseTo(Streams.whiteOf(0.01), 5);
        for (let i = 4; i < n; i++) expect(white[i]).toBeLessThanOrEqual(white[i - 1]);
        expect(white[5]).toBeGreaterThan(0.2);
        expect(white[11]).toBeLessThan(0.1);
    });

    test('a fall is white and fast, a flat river neither', () => {
        const r = runs[0], at = x => r.x.findIndex(v => v >= x);
        expect(Streams.whiteOf(r.slope[at(515)])).toBeGreaterThan(0.95);
        expect(Streams.whiteOf(r.slope[at(200)])).toBeLessThan(0.1);
        expect(Streams.speedOf(1.8, 2)).toBeGreaterThan(3 * Streams.speedOf(0.01, 2));
    });

    test('a steep, wide stream spreads and runs between bare banks; a brook and a flat river do not', () => {
        const [steep, brook, flat] = [[4, 25], [1.5, 25], [4, 2]].map(([km, drop]) => Streams.decode({ runs: [run([[0, 0, drop], [50, 0, 0]], [km, km])] }));
        const at = (runs, z) => Streams.cascade({ runs, hash: Streams.hashOf(runs) }, 25, z), mid = r => r[0].width[Math.floor(r[0].n / 2)];
        expect(mid(steep)).toBeCloseTo(Streams.widthOf(4) + Streams.spreadOf(0.5, Streams.widthOf(4)), 1);
        expect(mid(brook)).toBeCloseTo(Streams.widthOf(1.5), 3);
        expect(mid(flat)).toBeCloseTo(Streams.widthOf(4), 3);
        expect(Streams.spreadOf(1, 15)).toBe(1);
        expect(at(steep, 4)).toBeGreaterThan(0.4);
        expect(at(steep, 4)).toBe(at(steep, -4));
        expect(at(steep, 14)).toBe(0);
        expect(at(brook, 3)).toBe(0);
        expect(at(flat, 3)).toBe(0);
        expect(Streams.cascade(null, 25, 3)).toBe(0);
    });

    test('the mapped fall throws mist at its foot; a low one does not', () => {
        const [foot] = Streams.feet(runs);
        expect(foot.drop).toBeGreaterThan(20);
        expect(foot.x).toBeGreaterThan(520);
        expect(foot.x).toBeLessThan(545);
        expect(Streams.feet(Streams.decode({ runs: [run([[0, 0, 5], [4, 0, 0], [50, 0, 0]], [4, 4], [[0, 1]])] }))).toHaveLength(0);
    });

    // (the Staubbach, 297 m: laid flat on the land it hid in its own rock)
    test('a high fall widens as it falls and hangs off its rock; a low one does neither', () => {
        const high = [[0, 100, 260], [90, 100, 255], [100, 100, 60], [200, 100, 58]], low = [[0, 100, 70], [90, 100, 68], [100, 100, 50], [200, 100, 48]];
        const wall = top => (x => (x < 90 ? top : x > 100 ? 40 : top + (40 - top) * (x - 90) / 10));
        const [a, b] = [[high, 240], [low, 58]].map(([line, top]) => { const r = Streams.decode({ runs: [run(line, [4, 4], [[1, 2]])] }), t = Streams.byTile(r); return { r: r[0], strip: Streams.strip(0, 0, t.get('0,0'), r, wall(top), all) }; });
        const foot = r => r.x.findIndex(x => x >= 99);
        expect(a.r.width[foot(a.r)]).toBeGreaterThan(a.r.width[0] + 4);
        expect(b.r.width[foot(b.r)]).toBeLessThan(a.r.width[foot(a.r)]);
        const p = a.strip.positions, land = wall(240);
        let hung = 0;
        for (let v = 0; v < p.length / 3; v++) if (p[v * 3] > 92 && p[v * 3] < 108 && p[v * 3 + 1] > land(p[v * 3]) + 1.5) hung++;
        expect(hung).toBeGreaterThan(3);
        for (let v = 0; v < p.length / 3; v++) expect(p[v * 3 + 1]).toBeLessThan(244);
    });

    test('nothing stands in the water', () => {
        const held = { runs, hash: Streams.hashOf(runs) }, half = Streams.widthOf(4) / 2;
        expect(Streams.wet(held, 200, 100 + half * 0.9)).toBe(true);
        expect(Streams.wet(held, 200, 100 + half + 0.5)).toBe(false);
        expect(Streams.wet(held, 200, 100 + half + 0.5, 1)).toBe(true);
        expect(Streams.wet(null, 200, 100)).toBe(false);
    });

    test('a world with no file rides without', async () => {
        const warn = console.warn;
        console.warn = () => {};
        try { expect(await Streams.fetch({ base: 'tests/x/', fetchBuffer: async () => { throw new Error('404'); } })).toBeNull(); } finally { console.warn = warn; }
    });
});

// (the owner, 26 December 2026: "too many for a late-summer setting", and "stuck on")
describe('late summer', () => {
    const decode = runs => Streams.decode({ runs });
    const flat = (z, from = 0, to = 200) => [[from, z, 10], [to, z, 9]];

    test('a brook with little stream above it is dry; one that gathers starts where there is enough', () => {
        expect(Streams.lateSummer(decode([run(flat(0), [0.4, 2.5])]))).toHaveLength(0);
        const [kept] = Streams.lateSummer(decode([run(flat(0), [1, 5])]));
        expect(kept.km[0]).toBeGreaterThanOrEqual(Streams.LATE_KM[0]);
        expect(kept.x[0]).toBeGreaterThan(90);
        expect(kept.x[kept.n - 1]).toBeCloseTo(200, 3);
        for (const key of ['x', 'z', 'y', 'fall', 'sx', 'sz', 'width', 'slope', 'travel', 'km']) expect(kept[key]).toHaveLength(kept.n);
    });

    test('a mapped fall keeps its water with less above it', () => {
        expect(Streams.lateSummer(decode([run([[0, 0, 60], [40, 0, 58], [50, 0, 20], [90, 0, 18]], [2, 2.2], [[1, 2]])]))).toHaveLength(1);
        expect(Streams.lateSummer(decode([run([[0, 0, 60], [40, 0, 58], [50, 0, 20], [90, 0, 18]], [2, 2.2])]))).toHaveLength(0);
    });

    test('every world keeps its rivers and loses most of its brooks', () => {
        for (const folder of FOLDERS) {
            const all = decode(JSON.parse(fs.readFileSync(new URL(`../../${fileOf(folder)}`, import.meta.url), 'utf8')).runs), kept = Streams.lateSummer(all);
            expect(kept.length).toBeGreaterThan(8);
            expect(kept.length).toBeLessThan(all.length * 0.45);
            expect(Math.max(...kept.map(r => Math.max(...r.width)))).toBeCloseTo(Math.max(...all.map(r => Math.max(...r.width))), 5);
        }
    });

    test('a brook runs into the river, fades out over its edge and takes its colour', () => {
        const river = run([[0, -200, 5], [0, 200, 4]], [100, 100]), brook = run([[90, 0, 12], [0, 0, 5]], [5, 5]);
        const [wide, small] = Streams.lateSummer(decode([river, brook]));
        const end = small.x[small.n - 1];
        expect(end).toBeGreaterThan(0);
        expect(end).toBeLessThan(wide.width[0] * (Streams.MEET.in + 0.02));
        expect(small.into.run).toBe(0);
        const runs = [{ ...wide, milk: wide.width.map(() => 0.8) }, small], edge = wide.width[0] * Streams.MEET.edge, at = d => Streams.meet(runs, small, d, 0);
        expect(at(edge + 0.5).cover).toBe(1);
        expect(at(end).cover).toBeLessThan(0.05);
        expect(at(edge - 0.1).milk).toBeCloseTo(0.8);
        expect(at(edge + Streams.MEET.milkM + 1).milk).toBe(0);
    });

    test('a tree keeps out of a dry brook\'s bed, and grass grows in it', async () => {
        const text = JSON.stringify({ runs: [run(flat(0), [0.4, 0.6]), run(flat(100), [9, 9])] });
        const held = await Streams.fetch({ base: 'tests/x/', fetchBuffer: async () => Buffer.from(text) });
        expect(Streams.wet(held, 100, 0)).toBe(false);
        expect(Streams.wet(held.beds, 100, 0)).toBe(true);
        expect(Streams.wet(held, 100, 100)).toBe(true);
    });

    test('the water stops within a metre or two at a road, not over a whole row', () => {
        const runs = decode([run(flat(100, 100, 300), [9, 9])]), tiles = Streams.byTile(runs), road = x => Math.max(0, Math.min(1, (Math.abs(x - 210) - 4) / 1.5));
        const a = Streams.strip(0, 0, tiles.get('0,0'), runs, () => 5, road), seen = [];
        for (let v = 0; v < a.positions.length / 3; v++) if (a.positions[v * 3] > 200 && a.positions[v * 3] < 220) seen.push(a.positions[v * 3]);
        const xs = [...new Set(seen.map(x => Math.round(x * 100) / 100))].sort((p, q) => p - q);
        for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeLessThanOrEqual(Streams.EDGE_ROW_M + 0.05);
    });
});

test('every level of the effect row is a level of the streams', () => {
    const row = Effects.LIST.find(e => e.id === 'streams');
    for (const level of row.levels) expect(level in Streams.LEVELS).toBe(true);
    expect(Object.keys(Streams.LEVELS).sort()).toEqual([...row.levels].sort());
});

test('the shader patches chunks that three has', () => {
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    const Water = { waveTexture: () => null };
    const S = new Function('THREE', 'WorldData', 'Water', `${loadScript('world/streams.js')}\nreturn Streams;`)(THREE, WorldData, Water);
    S.material().onBeforeCompile(shader);
    expect(shader.fragmentShader).toContain('streamFoam');
    expect(shader.vertexShader).toContain('streamPull');
});

// (the Aare by Räterichsboden climbed 9 m over a hump of the land: its gorge is narrower than the land's 8 m grid)
describe('water runs downhill', () => {
    test('the land is laid to a stream\'s bed on a tile as it is decoded', () => {
        const tile = { tx: 2, tz: -3, heights: new Float32Array(65 * 65).fill(100) };
        expect(Streams.channel({ '2,-3': { k: [5, 60], h: [9120, 9050] } }, tile)).toBe(2);
        expect([tile.heights[4], tile.heights[5], tile.heights[65]].map(v => Math.round(v * 10) / 10)).toEqual([100, 91.2, 90.5]);
        expect(Streams.channel({}, tile)).toBe(0);
    });

    test('a run is not drawn where it passes under a road or a house\'s ground', () => {
        const line = run([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(i => [100 + i * 6, 100, 500 - i]));
        const all = Streams.decode({ runs: [line] }), some = Streams.decode({ runs: [{ ...line, under: [[4, 7]] }] });
        expect(Array.from(some[0].under).slice(0, 10)).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 0, 0]);
        const seen = runs => {
            const { positions, strip } = Streams.strip(0, 0, Streams.byTile(runs).get('0,0'), runs, () => 5, () => 1);
            let most = 0;
            for (let v = 0; v < positions.length / 3; v++) if (positions[v * 3] > runs[0].x[4] - 0.1 && positions[v * 3] < runs[0].x[7] + 0.1) most = Math.max(most, strip[v * 4 + 3]);
            return most;
        };
        expect([seen(all), seen(some)]).toEqual([1, 0]);
    });
});
