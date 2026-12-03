/**
 * @jest-environment node
 */
// Every stopping place of every stage meets the road cleanly (tests/helpers/world-place-clean.js reads the drawn
// triangles; .agent/system/world.md, "A stopping place meets the road"). The owner, 2026-11-27, at the start of leg 2:
// "all the junctions around these car parks are a bit of a mess. clean them up."
//
// For every pull-in on the ride's verge (manifest.places with a surface) and every stop's area (manifest.stops) of the
// stage: one paved surface from the carriageway's edge into the place (no strip of grass, land or verge between, no
// step, no hole), no wall or parapet standing in the opening, no land over the paving, and a stop's outline down to
// the land with no open edge. KNOWN holds the counts that fail today: they may only fall.
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { stagesFor } from '../helpers/world-stages.js';
import { placeWindow, placeReport, placeCounts } from '../helpers/world-place-clean.js';

const game = loadGame(undefined, []);
const { THREE, WorldEnvironment } = game;

// The counts each stage may still show, by kind (0 where it is not named). Measured lines (or outline points), not
// places: a count may only fall. Before StopArea (origin/alex/andermatt-world at d9f1e2dc) the same check read, by
// stage, slivers/steps/gaps: gotthard-north 107/56/257, tremola 0/0/210, airolo-lookout 10/13/106, lookout-andermatt
// 108/55/257, andermatt-goeschenen 0/0/65, goeschenen-susten 0/12/105, susten-gadmen 1/18/129, gadmen-innertkirchen
// 0/0/117, innertkirchen-guttannen 10/12/52, guttannen-grimsel 10/14/54 (walls, holes and cover 0). What is left:
//   - steps of 0.13 to 0.4 m at the outer edge of a pull-in that is a stop's own place or lies beside one (p47 at the
//     Susten pass, p56, p57, and a hand-laid place) and at a mouth's ends (Andermatt, the lookout, the Susten pass)
//   - the lookout's end of the Airolo leg (airolo-lookout-end): its ride ends at the turn-in, so the area's far side has
//     no ride to ease to: steps up to 0.75 m and 6 points of open edge up to 1.15 m
//   - one line of verge at the Susten pass's mouth end, Innertkirchen's and Guttannen's car parks
const KNOWN = {
    'gotthard-north': { steps: 3 },
    'airolo-lookout': { steps: 6, gaps: 6 },
    'lookout-andermatt': { steps: 4 },
    'goeschenen-susten': { steps: 10 },
    'susten-gadmen': { slivers: 1, steps: 16 },
    'innertkirchen-guttannen': { slivers: 1, steps: 1 },
    'guttannen-grimsel': { slivers: 1, steps: 3 },
    // leg 10 (worlds/furka), its first count (2026-11-30): p38 at s 21 450 to 21 490, a layby whose opening the ride's
    // wall crosses (up to 0.7 m), and steps at p38, p51 and p56
    'furka-hospental': { steps: 14, walls: 30 }
};
const KINDS = ['slivers', 'steps', 'holes', 'walls', 'cover', 'gaps'];

const list = (items, n = 10) => items.slice(0, n).map(i => JSON.stringify(i)).join('\n');

describe.each(stagesFor())('the stopping places of %s', (id) => {
    test('meet the road as one paved surface, with no wall in the opening, no land over them and no open edge', async () => {
        const { fetchFn } = diskFetch();
        const env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn, models: null, digest: async () => '0' });
        env.scenery.buildTile = () => null;
        const store = {};
        const { from, to } = env.stage;
        const places = env.places.list.filter(p => p.surface).map(place => ({ kind: 'pull-in', place, s: place.s + place.length / 2 }));
        const seen = new Set();
        for (const stop of env.stops) {
            if (!stop.plane || !Array.isArray(stop.ring)) continue;
            if (!(stop.at === 'start' || stop.at === 'end' || (stop.s >= from && stop.s <= to))) continue;
            const key = `${stop.x},${stop.z}`;
            if (seen.has(key)) continue;
            seen.add(key);
            places.push({ kind: 'stop', stop, s: env.route.project(stop.x, stop.z, null, {}).s });
        }
        for (const place of places) {
            const s = Math.max(0, Math.min(env.route.length, place.s));
            const at = place.kind === 'stop' ? { x: place.stop.x, z: place.stop.z } : env.route.sample(s, {});
            env.update(at, s, null, Infinity);
            await env.streamer.settle(at, s);
            if (store.grids && store.grids.size > 300) store.grids.clear();
            placeWindow(game, env, store, place);
        }
        const report = placeReport(store), counts = placeCounts(report);
        console.log(`${id}: ${report.places.length} places ${JSON.stringify(counts)}\n${KINDS.filter(k => report[k].length).map(k => `${k}:\n${list(report[k], 6)}`).join('\n')}`);
        const known = KNOWN[id] || {};
        const over = KINDS.filter(k => counts[k] > (known[k] || 0));
        if (over.length) throw new Error(`${id}: ${over.map(k => `${counts[k]} ${k} (known ${known[k] || 0})`).join(', ')}\n${over.map(k => `${k}:\n${list(report[k])}`).join('\n')}`);
        expect(report.places.length).toBeGreaterThan(0);
        env.dispose && env.dispose();
    }, 1800000);
});
