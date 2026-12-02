// The roadworks' verge pieces on every stage (js/world/roadworks.js): the entry boards and the traffic lights stand on
// the drawn verge clear of every wall, railing, parapet and drop by a margin (Roadworks.vergeRoom, vergeFit); each
// light stands at its stop line on the right of its traffic, in front of that way's entry boards, with its stop line
// painted across its lane, and the rider sees it from the approach. Every stage is ridden in node with the streamer,
// each site's verge fitted once its land is here, and every piece measured again with the physics' own zones.
import { describe, test, expect, beforeAll } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { stagesFor, ALL_STAGES } from '../helpers/world-stages.js';

const game = loadGame();
const { THREE, WorldEnvironment, Roadworks, Route } = game;

// The least gap a piece's box keeps to a wall, a railing, a parapet or a drop, and to an edge post or stone
const MARGIN_M = 0.03;
const STONE_M = 0.1;
// The approach a light is read from: it shows from every place of the approach out to this far, on its traffic's lane
const SIGHT_M = 40;

async function measure(id) {
    const env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn: diskFetch().fetchFn, models: null, digest: async () => '0' });
    const works = env.roadworks, ground = env.ground, route = env.route;
    const out = { id, checkpoints: env.checkpoints.length, sites: works.sites.length, bad: [], pieces: 0, steppedIn: [], leftLights: [], oneBoard: 0, none: 0, sight: [] };
    for (const site of works.sites) {
        for (const s of [site.s0, (site.s0 + site.s1) / 2, site.s1]) {
            const p = route.sample(s, {});
            env.lastBike = { x: p.x, z: p.z };
            env.update(p, s, null, Infinity);
            await env.streamer.settle(p, s);
            works.place(p.x, p.z);
        }
        const stones = [];
        for (const held of env.scenery.perTile.values()) for (const st of held.stoneSites || []) stones.push(st);
        for (const e of site.elements) {
            if (!e.verge) continue;
            if (e.hidden) { out.none++; continue; }
            out.pieces++;
            if (e.kind === 'gate1') out.oneBoard++;
            const c = Math.cos(e.yaw), sn = Math.sin(e.yaw);
            const index = route.indexAt(e.s);
            const half = route.sample(e.s, {}).width / 2;
            let inner = Infinity;
            for (const lx of [e.box.x0 - MARGIN_M, e.box.x1 + MARGIN_M]) for (const lz of [e.box.z0 - MARGIN_M, 0, e.box.z1 + MARGIN_M]) {
                const x = e.x + lx * c + lz * sn, z = e.z - lx * sn + lz * c;
                const loc = ground.locate(x, z, { start: index - 3, end: index + 3 });
                const h = loc.width / 2, reach = Math.abs(loc.lateral);
                inner = Math.min(inner, reach - h);
                if (reach <= h) continue;
                const zone = ground.zoneAt(loc, h), band = ground.wallBand(loc, h);
                if (zone.kind === 'wall' || zone.kind === 'fall' || (band && reach >= band.from)) {
                    out.bad.push(`${e.kind} at s ${e.s.toFixed(1)} (${Math.sign(e.lat) === site.side ? 'closed' : 'open'} side): a corner in ${band && reach >= band.from ? 'a wall\'s coping' : `a ${zone.kind}`}, ${(reach - h).toFixed(2)} m past the edge`);
                }
            }
            // (on the carriageway only on the closed lane's side, where the verge holds no room for it)
            const closedSide = Math.sign(e.lat) === site.side;
            if (inner < -1e-6) {
                if (!closedSide) out.bad.push(`${e.kind} at s ${e.s.toFixed(1)}: ${(-inner).toFixed(2)} m into the open side's lane`);
                else out.steppedIn.push(`${e.kind} at s ${e.s.toFixed(1)}`);
            }
            for (const st of stones) {
                const local = Roadworks.local(e, st.x, st.z);
                const gap = Math.hypot(Math.max(e.box.x0 - local.c, 0, local.c - e.box.x1), Math.max(e.box.z0 - local.a, 0, local.a - e.box.z1));
                if (gap < STONE_M) out.bad.push(`${e.kind} at s ${e.s.toFixed(1)}: an edge post or stone ${gap.toFixed(2)} m off`);
            }
        }
        // Each light: at its stop line, on its traffic's right (or left where the right has no room), in front of its
        // way's entry boards, its stop line across its lane
        for (const light of site.lights) {
            const e = light.element, d = light.direction;
            const at = route.project(e.x, e.z, { index: route.indexAt(e.s) }, {});
            if (Math.abs(e.s - (d > 0 ? site.stopIn : site.stopOut)) > 1e-6) out.bad.push(`light ${d} at s ${e.s}: not at its stop line`);
            if (Math.sign(at.lateral) !== -d) out.leftLights.push(`site ${site.id} way ${d}`);
            const boards = site.elements.filter(o => (o.kind === 'gate' || o.kind === 'gate1') && o.yaw === e.yaw);
            for (const b of boards) if ((b.s - e.s) * d < Roadworks.GATE_AFTER_M - 1e-6) out.bad.push(`light ${d} at s ${e.s.toFixed(1)}: boards at ${b.s.toFixed(1)} are not past it`);
            const line = site.elements.find(o => o.kind === 'stopLine' && Math.abs(o.s - e.s) < 1e-6 && Math.sign(o.lat) === -d);
            if (!line) out.bad.push(`light ${d} at s ${e.s.toFixed(1)}: no stop line across its lane`);
            // Seen from its approach: from every place out to SIGHT_M back along its lane, the line from the rider's
            // eye to the lamps clears the drawn ground, and the light is within 40 degrees of the way the road runs
            // (from 15 m on: nearer, a light on the left is beside the rider, not ahead)
            let seen = 15;
            for (let back = 15; back <= 80; back += 5) {
                const sEye = e.s - d * back;
                if (sEye < 0 || sEye > route.length) break;
                const q = route.sample(sEye, {});
                const lat = -d * q.width / 4;
                const eye = { x: q.x + lat * Math.cos(q.heading), y: q.y + 1.4, z: q.z - lat * Math.sin(q.heading) };
                const lamp = { x: e.x, y: e.y + Roadworks.LAMP_Y[1], z: e.z };
                const way = d > 0 ? q.heading : q.heading + Math.PI;
                const bearing = Math.atan2(lamp.x - eye.x, lamp.z - eye.z);
                const off = Math.abs(Math.atan2(Math.sin(bearing - way), Math.cos(bearing - way)));
                let clear = off < 40 * Math.PI / 180;
                for (let k = 1; k < 30 && clear; k++) {
                    const t = k / 30, x = eye.x + (lamp.x - eye.x) * t, z = eye.z + (lamp.z - eye.z) * t, y = eye.y + (lamp.y - eye.y) * t;
                    const loc = ground.locate(x, z, { start: route.indexAt(Math.min(sEye, e.s)) - 4, end: route.indexAt(Math.max(sEye, e.s)) + 4 });
                    const g = ground.drawnY(loc);
                    if (Number.isFinite(g) && g > y) clear = false;
                }
                if (!clear) { if (back === 15) seen = 0; break; }
                seen = back;
            }
            out.sight.push(seen);
            // (a light just past a hairpin is seen from the hairpin on: the run of road back to a bend of 30 m radius)
            let run = 0;
            while (run < SIGHT_M && Math.abs(route.curvatureAt(e.s - d * (run + 4), 8)) < 1 / 30) run += 5;
            if (seen < Math.min(SIGHT_M, run) - 5) out.bad.push(`light ${d} at s ${e.s.toFixed(1)}: seen only from ${seen} m back`);
        }
    }
    return out;
}

const STAGES = stagesFor(ALL_STAGES);
describe.each(STAGES.map(id => [id]))('%s', (id) => {
    let r;
    beforeAll(async () => { r = await measure(id); }, 1800000);

    test('about half the checkpoints carry works, never two side by side', () => {
        console.log(`${id}: ${r.checkpoints} checkpoints, ${r.sites} roadworks sites; verge pieces ${r.pieces} (one board ${r.oneBoard}, left out ${r.none}); stepped onto the closed lane ${r.steppedIn.length}; lights on the left ${r.leftLights.length}; sight ${r.sight.join(',')}`);
        if (r.checkpoints) {
            expect(r.sites).toBeGreaterThanOrEqual(Math.max(1, Math.floor(r.checkpoints / 2)));
            expect(r.sites).toBeLessThanOrEqual(Math.ceil(r.checkpoints / 2));
        }
    });

    test('every verge piece stands clear of every wall, railing, parapet, drop and edge post, and out of the open lane; each light at its stop line in front of its boards, seen from its approach', () => {
        expect(r.bad).toEqual([]);
    });
});

describe('the rule for a verge with no room', () => {
    test('three boards where they fit, one where only one does, none on an open side with no room; the closed side steps onto its lane', () => {
        const side = (room, closed = false) => [{ sign: Route.LEFT, closed, room }];
        expect(Roadworks.vergeFit('gate', side(2)).kind).toBe('gate');
        expect(Roadworks.vergeFit('gate', side(2)).out).toBeCloseTo(Roadworks.GROUP_OUT_M);
        expect(Roadworks.vergeFit('gate', side(0.3)).kind).toBe('gate1');
        expect(Roadworks.vergeFit('gate', side(0.1))).toBeNull();
        const stepped = Roadworks.vergeFit('gate', side(0.1, true));
        expect(stepped.kind).toBe('gate');
        expect(stepped.out).toBeLessThan(0.1);
        // A light: its right, else its left, else the closed lane's edge
        const right = { sign: Route.RIGHT, closed: false, room: 0.2 }, left = { sign: Route.LEFT, closed: true, room: 2 };
        expect(Roadworks.vergeFit('light', [right, left]).sign).toBe(Route.LEFT);
        expect(Roadworks.vergeFit('light', [{ ...right, room: 2 }, left]).sign).toBe(Route.RIGHT);
        expect(Roadworks.vergeFit('light', [right, { ...left, room: 0.1 }]).sign).toBe(Route.LEFT);
    });
});
