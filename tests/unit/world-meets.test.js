/**
 * @jest-environment node
 */
// Where two roads meet or run beside each other, on every stage of every world, each leg ridden the way the menu rides
// it (tests/helpers/world-meets.js reads the drawn triangles round every junction node: the ride's and a side road's
// with another side road, which free roam rides). The rules are the builders' (.agent/system/world.md, "Where two
// roads meet"): no land sunk and no gap between two roads less than 4 m apart, no road edge in the air over it, no hole
// a chase camera sees through, no wall's end standing proud by a mouth, no step where two carriageways meet, no loose
// paving, one set of markings (no line of a road drawn over a carriageway with the right of way over it) and no land in
// a junction's paving.
//
// KNOWN: the junction nodes that fail today, by stage and kind. A count that rises or falls fails, so the table only
// shrinks, and it must end empty; a new world passes with no entry.
import { describe, test, expect, beforeAll } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { ALL_STAGES, stagesFor } from '../helpers/world-stages.js';
import { meetWindow, meetReport, MEET_KINDS } from '../helpers/world-meets.js';

const game = loadGame(undefined, []);
const { THREE, WorldEnvironment } = game;

// The junction nodes of a side road with another side road read: within this of the ride (seen from it, and the first
// ones a rider in free roam meets)
const SIDE_NODE_M = 250;

// (measured when the check was first run, 2026-11-27, on the builders of 4abac70; `proud` again on 2026-11-28 with the
// check reading a wall's end, not the side of its top: every row before was that; gotthard-north's landIn 16 to 15 on
// 2026-11-29: the Andermatt car park's mouth paved by its area, StopArea; markings 12 to 9 at andermatt-goeschenen, 30 to 29
// at goeschenen-susten and 2 to 0 at gadmen-innertkirchen on 2026-11-30: no edge lines on a side road in a town, TownGround;
// on 2026-12-01 airolo-lookout's ledges 8 to 7, goeschenen-susten's steps 11 to 9 and overlaps 20 to 18, the bands 6 to 5 at
// gadmen-innertkirchen and 2 to 1 at innertkirchen-guttannen: a ramp into a node of three roads done before the node;
// on 2026-12-05 gadmen-innertkirchen's ledges 2 to 3 (j91, 0.31 m against 0.30: side road 420's depth by the graph)
// with its loose 6 to 5 and landIn 4 to 3, the owner accepting the trade; and with it airolo-lookout's overlaps 13 to 12
// and furka-hospental's see 5 to 4; and on 2026-12-17 `see` 3 fewer to 1 fewer on eight stages: each ray to the side of a place aimed
// under the top at its own place, world-meets.js;
// on 2026-12-25 fifteen fewer over eight stages, after the walk of the whole course; on 2026-12-26 forty or so fewer over
// eleven, a corner's asphalt cut as one shape and closed at its edges; on 2026-12-27 nineteen fewer over eight, the roads
// brought to one width where they meet, and a line's road told by its width there and not by its class)
export const KNOWN = Object.freeze({
    'tremola': { bands: 10, ledges: 10, see: 4, steps: 12, overlaps: 15, loose: 4, markings: 10, landIn: 5 },
    'gotthard-north': { bands: 4, ledges: 7, see: 4, steps: 9, overlaps: 7, loose: 7, markings: 1, landIn: 2 },
    'airolo-lookout': { bands: 4, ledges: 7, see: 2, steps: 7, overlaps: 12, loose: 3, markings: 4, landIn: 3 },
    'lookout-andermatt': { bands: 7, ledges: 5, see: 3, proud: 1, steps: 11, overlaps: 8, loose: 7, markings: 1, landIn: 2 },
    'andermatt-goeschenen': { bands: 10, ledges: 2, see: 5, proud: 1, steps: 10, overlaps: 14, loose: 2, markings: 3, landIn: 3 },
    'goeschenen-susten': { bands: 9, ledges: 8, see: 4, steps: 4, overlaps: 18, loose: 1, markings: 28, landIn: 1 },
    'susten-gadmen': { bands: 1, ledges: 2, see: 1, loose: 1 },
    'gadmen-innertkirchen': { bands: 5, ledges: 1, see: 7, steps: 4, overlaps: 2, loose: 2 },
    'innertkirchen-guttannen': { bands: 1, ledges: 2, loose: 6, landIn: 1 },
    'guttannen-grimsel': { bands: 4, ledges: 1, see: 5, steps: 4, overlaps: 2, loose: 5, landIn: 3 },
    // legs 9 and 10 (worlds/furka), their first count (2026-11-30)
    'grimsel-furka': { ledges: 1, see: 1, loose: 2 },
    'furka-hospental': { bands: 2, ledges: 7, see: 4, steps: 2, loose: 3 }
});

const list = (items, n = 12) => items.slice(0, n).map(i => JSON.stringify(i)).join('\n');

for (const stage of stagesFor(ALL_STAGES)) describe(`the ${stage} stage: where two roads meet`, () => {
    let found;
    beforeAll(async () => {
        const { fetchFn } = diskFetch();
        const env = await WorldEnvironment.load(new THREE.Scene(), { id: stage, fetchFn, models: null, digest: async () => '0' });
        env.scenery.buildTile = () => null;
        const data = env.data, route = env.route;
        const nodes = [];
        for (const j of env.graph.junctions) {
            const pass = j.passes[0];
            if (!pass || pass.sIn < env.startS - 1 || pass.sIn > env.endS + 1) continue;
            nodes.push({ node: j.node, s: pass.sIn, ride: true, junction: j.id });
        }
        const rideNodes = new Set(nodes.map(n => n.node));
        const p = {};
        for (let i = 0; i < data.nodes.count; i++) {
            if (data.nodes.degree[i] < 3 || rideNodes.has(i)) continue;
            if (env.graph.edgesAt(i).some(e => e.onRide)) continue;
            const at = route.project(data.nodes.x[i], data.nodes.z[i], null, p);
            if (!at || at.distance > SIDE_NODE_M || at.s < env.startS || at.s > env.endS) continue;
            nodes.push({ node: i, s: at.s, ride: false });
        }
        // (MEET_ONLY=<j12,n345,...> narrows a run to some junctions or nodes, for looking into one)
        const only = process.env.MEET_ONLY ? new Set(process.env.MEET_ONLY.split(',')) : null;
        const store = {};
        for (const n of nodes.sort((a, b) => a.s - b.s)) {
            if (only && !only.has(`n${n.node}`) && !only.has(String(n.junction)) && !only.has(`j${n.junction}`)) continue;
            const s = Math.max(env.startS + 1, Math.min(env.endS - 1, n.s));
            const at = n.ride ? route.sample(s, {}) : { x: data.nodes.x[n.node], y: data.nodes.y[n.node], z: data.nodes.z[n.node] };
            env.update(at, s, null, Infinity);
            await env.streamer.settle(at, s);
            meetWindow(game, env, store, [n]);
        }
        found = meetReport(store);
        console.log(`${stage}: ${found.nodes} junction nodes read; ${MEET_KINDS.map(k => `${k} ${found[k].length}`).join(', ')}\n${MEET_KINDS.filter(k => found[k].length).map(k => `${k}:\n${list(found[k], 40)}`).join('\n')}`);
    }, 3600000);

    test('every kind holds its known count of junction nodes, and no more', () => {
        const known = KNOWN[stage] || {};
        const faults = [];
        for (const kind of MEET_KINDS) if (found[kind].length !== (known[kind] || 0)) faults.push(`${kind}: ${found[kind].length} junction nodes (known ${known[kind] || 0})\n${list(found[kind])}`);
        if (faults.length) throw new Error(faults.join('\n'));
        expect(found.nodes).toBeGreaterThan(0);
    });
});
