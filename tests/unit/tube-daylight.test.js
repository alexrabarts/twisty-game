/**
 * @jest-environment node
 */
// Which tubes have lamps, and the daylight in the ones that have none (TubeLining.lit, TubeShade.windowAt,
// .agent/system/world.md "The inside of a tube"): a gallery has no lamps and is lit by the sun through its openings,
// with the pillars' shadows; a tunnel of 200 m or less, or of 300 m or less whose exit is seen from its entrance, has
// none and is dark inside; a longer tunnel keeps its lamps. The count of each on every built leg is a table here:
// a change to it is a change to the rule or to the data, and says so.
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const game = loadGame(undefined, []);
const { THREE, WorldEnvironment, TubeLining, TubeShade } = game;
const O = TubeLining.TUBE.open;

describe('which tubes have lamps', () => {
    test('a gallery none, a short tunnel none, a tunnel whose exit is seen none up to sightM, a long tunnel its lamps', () => {
        const L = TubeLining.LIGHTING;
        expect(TubeLining.lit({ gallery: true, length: 1000 })).toBe(false);
        expect(TubeLining.lit({ length: L.shortM })).toBe(false);
        expect(TubeLining.lit({ length: L.shortM + 1 })).toBe(true);
        expect(TubeLining.lit({ length: L.sightM, sight: true })).toBe(false);
        expect(TubeLining.lit({ length: L.sightM + 1, sight: true })).toBe(true);
        expect(TubeLining.lit({ length: 800 })).toBe(true);
    });

    test('the exit is seen from the entrance on a straight run, not round a bend or over a crest', () => {
        const line = (n, f) => Array.from({ length: n }, (_, i) => ({ x: f(i).x ?? 0, y: f(i).y ?? 0, z: i * 10 }));
        expect(TubeLining.sight(line(25, () => ({})), 6.6)).toBe(true);
        expect(TubeLining.sight(line(25, i => ({ x: 0.04 * (i - 12) ** 2 })), 6.6)).toBe(false);
        expect(TubeLining.sight(line(25, i => ({ y: -0.02 * (i - 12) ** 2 })), 6.6)).toBe(false);
    });

    test('a side road\'s rows: each run judged by its own length', () => {
        const rows = [], along = [];
        const kinds = [0, 0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 0, 4, 4, 0];
        kinds.forEach((bits, i) => { rows.push({ x: 0, y: 0, z: i * 50, width: 6, bits }); along.push(i * 50); });
        // (a 100 m tunnel, a 250 m straight one, a 50 m gallery: none has lamps; the 250 m one bent has)
        expect([...TubeLining.rowLamps(rows, along)].every(v => v === 0)).toBe(true);
        rows.forEach((row, i) => { if (i >= 6 && i <= 11) row.x = 3 * (i - 6) ** 2; });
        const bent = TubeLining.rowLamps(rows, along);
        expect([...bent.slice(6, 12)].every(v => v === 1)).toBe(true);
        expect(bent[2] + bent[13]).toBe(0);
    });
});

describe('the sun in a gallery', () => {
    // A gallery heading north (+z), its openings on the right (+x) 6.6 m out; the sun low in the east (from +x)
    const sun = (x, y, z) => { const l = Math.hypot(x, y, z); return { x: x / l, y: y / l, z: z / l }; };
    const east = sun(1, 0.6, 0);
    const at = (s, lat, h, d = east) => TubeShade.windowAt(s, lat, h, 0, 6.6, 1, d);

    test('the road under an opening is lit, the road behind a pillar is not', () => {
        // (a ray from the road at lat crosses the wall's line t = (6.6 - lat) / 0.86 on, h = 0.51 t up: from lat -3 it
        // crosses at about 5.7 m up, over the head; from lat 0 at about 3.9 m, through the opening)
        let lit = 0, dark = 0;
        for (let s = 0; s < O.everyM; s += 0.1) (at(s, 0, 0) > 0.5 ? lit++ : dark++);
        expect(lit).toBeGreaterThan(dark * 3);
        expect(at(0, 0, 0)).toBeLessThan(0.05);
        expect(at(O.everyM / 2, 0, 0)).toBeGreaterThan(0.95);
        expect(at(O.everyM / 2, -3, 0)).toBeLessThan(0.05);
    });

    test('no sun from the mountain side, none at night, none where the bay is shut', () => {
        expect(at(3, 0, 0, sun(-1, 0.6, 0))).toBe(0);
        expect(at(3, 0, 0, sun(1, -0.1, 0))).toBe(0);
        expect(TubeShade.windowAt(3, 0, 0, 0, 6.6, 0, east)).toBe(0);
        expect(TubeShade.windowAt(3, 0, 0, 0, 0, 1, east)).toBe(0);
    });

    test('the shader holds out the sun by the roof and lets it in through the openings, never a headlight', () => {
        const chunk = THREE.ShaderChunk.lights_fragment_begin;
        const split = TubeShade.splitLights('#include <lights_fragment_begin>\n#include <aomap_fragment>');
        const capture = split.indexOf('vec3 tubeNearDiffuse'), dir = split.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'), spot = split.indexOf('#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )');
        expect(chunk.length).toBeGreaterThan(0);
        expect(spot).toBeGreaterThan(-1);
        expect(capture).toBeGreaterThan(spot);
        expect(dir).toBeGreaterThan(capture);
        expect(TubeShade.LAMPS_GLSL).toContain('float tubeWindow(');
        expect(TubeShade.LAMPS_GLSL).toContain('vec3 tubeBeam(');
    });
});

// The ride's tube runs on every built leg: galleries (no lamps), short tunnels (no lamps) and lit tunnels, each a run of
// one kind (a tube that is a gallery and then a tunnel is two). The Susten summit tunnel is on two legs
const KNOWN = {
    'airolo-lookout': { galleries: 2, dark: 0, lit: 0 },
    'lookout-andermatt': { galleries: 3, dark: 2, lit: 1 },
    'andermatt-goeschenen': { galleries: 5, dark: 3, lit: 1 },
    'goeschenen-susten': { galleries: 2, dark: 5, lit: 1 },
    'susten-gadmen': { galleries: 0, dark: 14, lit: 1 },
    'gadmen-innertkirchen': { galleries: 1, dark: 2, lit: 0 },
    'innertkirchen-guttannen': { galleries: 2, dark: 3, lit: 0 },
    'guttannen-grimsel': { galleries: 2, dark: 2, lit: 2 },
    'grimsel-furka': { galleries: 0, dark: 0, lit: 0 },
    'furka-hospental': { galleries: 0, dark: 0, lit: 0 }
};

describe('the tubes of every built leg', () => {
    test.each(Object.keys(KNOWN))('%s: its galleries and short tunnels have no lamps, its long tunnels do', async (id) => {
        const { fetchFn } = diskFetch();
        const env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn, models: null, digest: async () => '0' });
        const stage = env.stage || { from: 0, to: env.route.length };
        const info = env.tubeInfo();
        const runs = info.runs.filter(r => r.s1 >= stage.from && r.s0 <= stage.to);
        const count = { galleries: 0, dark: 0, lit: 0 };
        for (const r of runs) {
            if (r.gallery) count.galleries++;
            else count[r.lit ? 'lit' : 'dark']++;
            if (!r.gallery) expect(r.lit).toBe(r.length > TubeLining.LIGHTING.sightM || (r.length > TubeLining.LIGHTING.shortM && !r.sight));
        }
        expect(count).toEqual(KNOWN[id]);
        // (each row's lamps are its run's; a lit tunnel's light runs out into a gallery that meets it, within lampsOutM)
        const out = TubeLining.LIGHTING.lampsOutM, along = env.route.sArray;
        info.run.forEach((k, i) => {
            const run = k >= 0 ? info.runs[k] : null;
            const byLit = run && run.gallery && [k - 1, k + 1].some(j => info.runs[j] && info.runs[j].lit && Math.min(Math.abs(along[i] - info.runs[j].s1), Math.abs(along[i] - info.runs[j].s0)) < out);
            if (!byLit) return expect(info.lamps[i]).toBe(run && run.lit ? 1 : 0);
            expect(info.lamps[i]).toBeGreaterThanOrEqual(0);
            expect(info.lamps[i]).toBeLessThan(1);
        });
    }, 600000);
});
