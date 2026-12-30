// The road signs (js/world/roadsigns.js) and the speed limits they read (tools/world/limits.mjs). The limit mapping and
// the runs are pure. Each stage of the tour and the legs before it is ridden in node with the streamer, every sign is
// placed as the bike comes near it, and every sign placed is measured again: off every road's band (the plate's ends
// too), out of every side road's mouth (a give-way sign beside its own side road, its plate clear of that road's band
// and of the ride's), on the drawn ground (not floating, not buried), and a curve sign before the bends it warns of in
// the way its traffic runs, a tunnel sign before the portal. A stage ridden either way (the Gotthard leg and leg 2) has
// the same signs, each for the other way of the traffic.
import { describe, test, expect, beforeAll } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { stagesFor, ALL_STAGES } from '../helpers/world-stages.js';
import { limitOf, wayLimit, runsOf, signName, LIMIT } from '../../tools/world/limits.mjs';

const game = loadGame();
const { THREE, WorldEnvironment, WorldStreamer, RoadSigns, RoadClearance } = game;
const R = RoadSigns.RULE;
// The most a post's foot may stand off the drawn ground under it
const GROUND_M = 0.1;

describe('the speed limit of an OpenStreetMap way', () => {
    test('the Swiss zones are their general limits, and a number is itself', () => {
        expect(limitOf('CH:rural')).toBe(80);
        expect(limitOf('CH:urban')).toBe(50);
        expect(limitOf('CH:motorway')).toBe(120);
        expect(limitOf('CH:trunk')).toBe(100);
        expect(limitOf('60')).toBe(60);
        expect(limitOf('30 km/h')).toBe(30);
        expect(limitOf('50;30')).toBe(50);
        expect(limitOf('30 mph')).toBe(48);
    });

    test('no limit where the tag gives none', () => {
        for (const v of [undefined, null, '', 'none', 'signals', 'walk', 'variable', '0', '900']) expect(limitOf(v)).toBeNull();
    });

    test('a way with no maxspeed takes its zone from source:maxspeed', () => {
        expect(wayLimit({ highway: 'primary', maxspeed: '60', 'source:maxspeed': 'CH:rural' })).toBe(60);
        expect(wayLimit({ highway: 'primary', 'source:maxspeed': 'CH:urban' })).toBe(50);
        expect(wayLimit({ highway: 'unclassified' })).toBeNull();
    });

    test('the defaults for a way with no tag are the Swiss ones: 50 in a town, 80 outside', () => {
        expect(LIMIT.defaults.urban).toBe(50);
        expect(LIMIT.defaults.rural).toBe(80);
    });

    test('runs of one limit: a short run joins the longer neighbour, and two of one value become one', () => {
        const at = (s, v) => ({ s, v });
        const pts = [at(0, 80), at(100, 80), at(200, 60), at(250, 80), at(400, 80), at(500, 50), at(900, 50)];
        expect(runsOf(pts, 1000, 120)).toEqual([[0, 500, 80], [500, 1000, 50]]);
        expect(runsOf([at(0, 50)], 300, 120)).toEqual([[0, 300, 50]]);
    });

    test('a sign shows a pass\'s name in the language that names it a pass, and a place\'s without its canton', () => {
        expect(signName('Passo del San Gottardo | Gotthardpass | Col du St-Gothard')).toBe('Gotthardpass');
        expect(signName('Wassen UR')).toBe('Wassen');
        expect(signName('Andermatt')).toBe('Andermatt');
    });
});

describe('the data of every folder', () => {
    test('each shipped manifest has the limits along its ride, its towns, its passes and the OpenStreetMap credit', async () => {
        const { fetchFn } = diskFetch();
        for (const base of Object.keys(game.WorldData.FOLDERS)) {
            const m = JSON.parse(Buffer.from(await (await fetchFn(`${base}manifest.json`)).arrayBuffer()).toString('utf8'));
            expect(m.credit).toContain('Speed limits © OpenStreetMap contributors, ODbL');
            expect(m.limits.ride.length).toBeGreaterThan(0);
            // (the runs cover the ride from its start to its end, one after the other)
            expect(m.limits.ride[0][0]).toBe(0);
            for (let i = 1; i < m.limits.ride.length; i++) expect(m.limits.ride[i][0]).toBeCloseTo(m.limits.ride[i - 1][1], 1);
            expect(m.limits.ride[m.limits.ride.length - 1][1]).toBeCloseTo(m.limits.ride.reduce((a, r) => Math.max(a, r[1]), 0), 1);
            for (const [, , v] of m.limits.ride) expect([20, 30, 40, 50, 60, 70, 80, 100, 120]).toContain(v);
            expect(Object.keys(m.limits.sides).length).toBeGreaterThan(0);
            for (const t of m.towns) expect(t.s1 - t.s0).toBeGreaterThanOrEqual(LIMIT.townMinM);
            for (const p of m.passes) expect(p.heightM).toBeGreaterThan(1500);
        }
    });
});

// Rides a stage and places its signs: { env, signs (placed), plan }
async function rideSigns(id, stepM = 150) {
    const env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn: diskFetch().fetchFn, models: null, digest: async () => '0' });
    const signs = env.roadSigns;
    for (let s = env.startS; s <= env.endS + stepM; s += stepM) {
        const p = env.route.sample(Math.min(s, env.endS), {});
        env.lastBike = { x: p.x, z: p.z };
        await env.streamer.settle({ x: p.x, z: p.z }, s);
        env.streamClockMs += 2 * WorldStreamer.DISPOSE_AFTER_MS;
        await env.streamer.settle({ x: p.x, z: p.z }, s);
        signs.update({ x: p.x, z: p.z }, true);
        // (each sign is measured on the ground as it is while its tile is here)
        for (const q of signs.signs) {
            if (!q.place || q.measured) continue;
            const loc = {};
            q.measured = { ground: env.ground.groundY(q.place.x, q.place.z, null, false, loc) };
            if (q.place.post) {
                q.measured.post = env.ground.groundY(q.place.post.x, q.place.post.z, null, false, {});
                const i = env.route.indexAt(q.place.s), pts = env.route.points;
                q.measured.bridge = !!(pts[i].flags.bridge && pts[Math.min(pts.length - 1, i + 1)].flags.bridge);
            }
            // (and the marker stones of its tile, as the rule puts them: Scenery.stoneSites)
            q.measured.marks = env.roadSigns.nearMarker(q.place.x, q.place.z);
        }
    }
    await env.data.ensureChunks(env.data.manifest.chunks.map((_, k) => k));
    return { env, plan: signs.signs, signs: signs.signs.filter(q => q.place && q.measured) };
}

const near = (from, to, signs) => signs.filter(q => q.kind !== 'giveway' && q.place.s >= from - 1 && q.place.s <= to + 1);

describe.each(stagesFor(ALL_STAGES))('the road signs of %s', (id) => {
    let read;
    beforeAll(async () => { read = await rideSigns(id); }, 900000);

    test('the stage has warnings of its bends and a give-way on its side roads, and each kind is drawn with few triangles', () => {
        const { env, signs } = read;
        const from = env.startS, to = env.endS;
        const mine = near(from, to, signs);
        expect(mine.filter(q => q.kind === 'curve').length).toBeGreaterThan(0);
        // (a give-way of the stage's own span, where it has a paved side road)
        const own = read.plan.filter(q => q.kind === 'giveway').map(q => env.route.project(q.near.x, q.near.z, null).s).filter(s => s >= from && s <= to);
        expect(signs.some(q => q.kind === 'giveway') || !own.length).toBe(true);
        // A sign is under a hundred triangles (a board on two posts with their collars the most)
        const out = { positions: [], uvs: [], colors: [] };
        for (const face of ['curve-left', 'giveway', 'limit-80', 'tunnel', 'town-in:A', 'pass:A:2000']) {
            const before = out.positions.length;
            RoadSigns.signGeometry(out, { face }, { x: 0, y: 0, z: 0, heading: 0 }, null);
            expect((out.positions.length - before) / 9).toBeLessThanOrEqual(96);
        }
    });

    test('no sign stands in a road\'s band: its post and both ends of its plate keep clear of every band', () => {
        const { env, signs } = read;
        const roads = new RoadClearance(env.route, env.data);
        const bad = [];
        for (const q of signs) {
            const plate = RoadSigns.plateOf(q.face), p = q.place;
            const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
            if (p.mount) {
                // A mounted plate is over its structure, never over a carriageway: its inner edge 0.3 m past the road's
                const at = env.route.project(p.x, p.z, null, {});
                if (!(Math.abs(at.lateral) - plate.w / 2 >= at.width / 2 + 0.3 - 0.05)) bad.push(`${q.key} mounted ${Math.abs(at.lateral).toFixed(2)} m out on a road ${at.width.toFixed(1)} m wide`);
                continue;
            }
            for (const lx of [-plate.w / 2, 0, plate.w / 2]) {
                const x = p.x + fz * lx, z = p.z - fx * lx;
                const c = roads.clearance(x, z, 5);
                if (c < R.clearM - 0.01) bad.push(`${q.key} at (${x.toFixed(1)}, ${z.toFixed(1)}): ${c.toFixed(2)} m`);
            }
        }
        expect(bad).toEqual([]);
    });

    test('no sign stands on a leg\'s stop or in the way in to it', () => {
        const { env, signs } = read;
        expect(signs.filter(q => env.stopAreas.some(area => area.holds(q.place.x, q.place.z, 1))).map(q => q.key)).toEqual([]);
    });

    test('no sign stands in a side road\'s mouth; a give-way sign stands beside its own side road, clear of the ride', () => {
        const { env, signs } = read;
        const roads = new RoadClearance(env.route, env.data);
        const bad = [];
        for (const q of signs) {
            const p = q.place, plate = RoadSigns.plateOf(q.face);
            if (q.kind === 'giveway') {
                const ride = roads.clearance(p.x, p.z, 10, () => true);
                if (ride < plate.w / 2 + R.giveWayClearM - 0.01) bad.push(`${q.key}: ${ride.toFixed(2)} m from the ride`);
                const own = roads.clearance(p.x, p.z, 10, edgeId => edgeId !== q.edgeId, true);
                if (own < plate.w / 2 + R.clearM - 0.01) bad.push(`${q.key}: ${own.toFixed(2)} m from its own road`);
            } else {
                const sides = roads.clearanceOfSides(p.x, p.z, R.mouthM);
                if (sides < R.mouthM - 0.01) bad.push(`${q.key} at s ${Math.round(p.s)}: a side road ${sides.toFixed(2)} m off`);
            }
        }
        expect(bad).toEqual([]);
    });

    test('no sign floats or is buried: its post stands on the drawn ground', () => {
        const bad = read.signs.filter(q => !q.place.mount && !(Math.abs(q.place.y - q.measured.ground) <= GROUND_M)).map(q => `${q.key}: post at ${q.place.y.toFixed(2)}, ground ${q.measured.ground}`);
        // (a mounted sign's post stands on a wall's coping, as the physics reads it, or hangs from a bridge's deck)
        for (const q of read.signs.filter(q => q.place.mount)) {
            const p = q.place;
            if (p.mount === 'wall' && !(Math.abs(p.foot - q.measured.post) <= GROUND_M)) bad.push(`${q.key}: wall post at ${p.foot.toFixed(2)}, coping ${q.measured.post}`);
            if (p.mount === 'bridge' && !(q.measured.bridge)) bad.push(`${q.key}: a bridge mount with no bridge there`);
        }
        expect(bad).toEqual([]);
    });

    test('no sign stands within markM of a marker stone or post of the road\'s edge', () => {
        const { env, signs } = read;
        const bad = signs.filter(q => !q.place.mount && q.measured.marks).map(q => `${q.key} at s ${q.place.s === null ? '-' : Math.round(q.place.s)}`);
        // (every stone drawn on the ride, too: those the window chose as the bike passed)
        for (const q of signs) {
            for (const held of env.scenery.perTile.values()) for (const st of held.stoneSites || []) {
                if (Math.hypot(st.x - q.place.x, st.z - q.place.z) < R.markM - 0.01) bad.push(`${q.key}: a stone ${Math.hypot(st.x - q.place.x, st.z - q.place.z).toFixed(2)} m off`);
            }
        }
        expect(bad).toEqual([]);
    });

    test('every sign stands on the right of its traffic and faces it', () => {
        const { env, signs } = read;
        const bad = [];
        for (const q of signs.filter(q => q.kind !== 'giveway')) {
            const p = env.route.sample(q.place.s, {});
            const at = env.route.project(q.place.x, q.place.z, null, {});
            // (lateral +1 is the ride's left: the right of the traffic that runs the ride's way is -1)
            if (Math.sign(at.lateral) !== -q.dir) bad.push(`${q.key}: on the ${at.lateral > 0 ? 'left' : 'right'} of the ride`);
            const face = Math.cos(q.place.heading - p.heading);
            if (!(q.dir === 1 ? face < -0.99 : face > 0.99)) bad.push(`${q.key}: faces ${q.place.heading.toFixed(2)} on a road heading ${p.heading.toFixed(2)}`);
        }
        expect(bad).toEqual([]);
    });

    test('a curve sign stands before the bends it warns of, in the way its traffic runs; a tunnel sign before its portal', () => {
        const bad = [];
        for (const q of read.signs.filter(q => q.warns)) {
            const s = q.place.s, w = q.warns;
            const ahead = q.dir === 1 ? w.s0 - s : s - w.s1;
            const most = (R.approachM[q.kind] || 0) + R.slideM[q.kind] + R.spacingM * 2;
            if (!(ahead >= R.nearM - 0.5 && ahead <= most)) bad.push(`${q.key}: ${ahead.toFixed(1)} m before what it warns of (${Math.round(w.s0)} to ${Math.round(w.s1)})`);
        }
        expect(bad).toEqual([]);
    });

    test('each hairpin of the stage is warned of in both ways, but where no place beside the road was free', () => {
        const { env, plan, signs } = read;
        const pins = env.route.hairpins().filter(h => h.apex >= env.startS + R.endsM && h.apex <= env.endS - R.endsM);
        const curves = plan.filter(q => q.kind === 'curve');
        let warned = 0, total = 0;
        for (const h of pins) for (const dir of [1, -1]) {
            const by = curves.find(q => q.dir === dir && q.warns.s0 <= h.apex && q.warns.s1 >= h.apex);
            // (nor is one whose sign belongs in a roadworks site, which has its own: RoadSigns.RULE worksM)
            if (by && !signs.includes(by) && env.roadSigns.shut.some(v => by.s >= v.s0 - R.worksM && by.s <= v.s1 + R.worksM)) continue;
            // (a hairpin in a town is not signed, as no bend in a town is)
            if (!by && (env.data.manifest.towns || []).some(t => h.apex >= t.s0 && h.apex <= t.s1)) continue;
            total++;
            if (by && signs.includes(by)) warned++;
        }
        // (a sign whose every place within its slide is a wall, a bridge, a gallery or a mouth is left out: in the
        // Schöllenen gorge most are)
        if (total >= 6) expect(warned / total).toBeGreaterThan(0.5);
    });
});

describe('a sign hit falls over and crashes the bike', () => {
    let read;
    beforeAll(async () => { read = await rideSigns('tremola'); }, 900000);

    test('a bike at a sign\'s post crashes with the sign as its cause; the sign tips away from it onto the ground, is drawn alone, and stands again on a new ride', () => {
        const { env } = read;
        const signs = env.roadSigns;
        const q = read.signs.find(o => !o.place.mount && RoadSigns.postsOf(o, o.place).length && o.kind !== 'giveway');
        const post = RoadSigns.postsOf(q, q.place)[0];
        signs.update({ x: q.place.x, z: q.place.z }, true);
        expect(signs.drawn.some(d => d.q === q)).toBe(true);
        const road = env.route.sample(q.place.s, {});
        const bike = (cine = null) => ({ position: new THREE.Vector3(post.x, q.place.y + 0.5, post.z), yawAngle: road.heading, crashed: false, cine, worldCrash(cause) { this.crashed = true; this.crashCause = cause; } });
        // A scene's bike knocks nothing
        const scene = bike({ trips: 0 });
        signs.ride(scene, 1 / 60);
        expect(scene.crashed).toBe(false);
        expect(q.knock).toBeFalsy();
        // (determinism: the fall is the same whatever Math.random gives; three names the new mesh with it, which
        // places nothing)
        const random = Math.random;
        const fallWith = (value) => {
            Math.random = () => value;
            try {
                const w = bike();
                signs.ride(w, 1 / 60);
                return { crashed: w.crashed, knock: q.knock && { heading: q.knock.heading, rest: q.knock.rest, fallS: q.knock.fallS } };
            } finally { Math.random = random; }
        };
        const first = fallWith(0.1);
        signs.reset();
        expect(fallWith(0.9)).toEqual(first);
        signs.reset();
        const v = bike();
        signs.ride(v, 1 / 60);
        expect(v.crashed).toBe(true);
        expect(v.crashCause).toBe('Hit a road sign');
        expect(q.knock).toBeTruthy();
        expect(q.knock.heading).toBe(road.heading);
        expect(q.knock.rest).toBeGreaterThan(0.4);
        expect(q.knock.rest).toBeLessThan(Math.PI / 2);
        // Out of the one mesh, into its own
        expect(signs.mesh ? signs.mesh.userData.signs.length : 0).toBe(signs.drawn.filter(d => !d.q.knock).length);
        const fallen = signs.fallen.get(q);
        expect(fallen && fallen.parent).toBe(signs.group);
        for (let i = 0; i < 120; i++) signs.ride(null, 1 / 60);
        expect(q.knock.t).toBeGreaterThanOrEqual(q.knock.fallS);
        // Lying on the drawn ground: no vertex under it by more than a few centimetres
        fallen.updateMatrixWorld(true);
        const pos = fallen.geometry.attributes.position, p = new THREE.Vector3();
        let under = 0;
        for (let i = 0; i < pos.count; i += 7) {
            p.fromBufferAttribute(pos, i).applyMatrix4(fallen.matrix);
            const loc = env.ground.locate(p.x, p.z, { start: env.route.indexAt(q.place.s) - 4, end: env.route.indexAt(q.place.s) + 4 });
            const g = env.ground.drawnY(loc);
            if (Number.isFinite(g)) under = Math.max(under, g - p.y);
        }
        expect(under).toBeLessThan(0.15);
        // Down for the rest of the ride: a second pass does not crash on it
        const again = bike();
        signs.ride(again, 1 / 60);
        expect(again.crashed).toBe(false);
        // A new ride stands it again
        signs.reset();
        expect(q.knock).toBeFalsy();
        expect(signs.fallen).toBeNull();
        expect(signs.mesh.userData.signs).toContain(q.key);
    });
});

describe('a stage ridden either way: the Gotthard leg and leg 2', () => {
    let up, down;
    beforeAll(async () => {
        up = await rideSigns('gotthard-north');
        down = await rideSigns('lookout-andermatt');
    }, 1800000);

    test('the same signs stand in the same places, each for its way of the traffic', () => {
        const twin = q => down.signs.find(o => o.face === q.face && Math.hypot(o.place.x - q.place.x, o.place.z - q.place.z) < 0.3);
        // Every sign of one stands in the other, but near the ends: the stages' ends differ, and a sign near one end of
        // one is past the end of the other (or in its start's stop)
        // (a stage's roadworks sites stand at its own checkpoints, which the two stages do not share: a sign there may
        // have had to slide in one and not in the other)
        const L = up.env.route.length;
        const sites = [...up.env.roadworks.sites.map(w => [w.s0, w.s1]), ...down.env.roadworks.sites.map(w => [L - w.s1, L - w.s0])];
        const inner = q => q.kind === 'giveway' || (q.place.s > up.env.startS + 300 && q.place.s < up.env.endS - 300 && !sites.some(([a, b]) => q.s > a - 150 && q.s < b + 150));
        const missing = up.signs.filter(inner).filter(q => !twin(q)).map(q => `${q.key} at (${q.place.x.toFixed(1)}, ${q.place.z.toFixed(1)})`);
        expect(missing).toEqual([]);
        for (const q of up.signs.filter(inner)) if (q.kind !== 'giveway') expect(twin(q).dir).toBe(-q.dir);
    });

    test('a town board says in where the traffic comes into the town, out where it leaves, both ways', () => {
        for (const { env, signs } of [up, down]) {
            for (const t of env.data.manifest.towns) {
                const boards = signs.filter(q => q.kind === 'town');
                const ins = boards.filter(q => q.face === `town-in:${t.name}`), outs = boards.filter(q => q.face === `town-out:${t.name}`);
                for (const q of ins) expect(q.dir === 1 ? q.place.s <= t.s0 + 1 : q.place.s >= t.s1 - 1).toBe(true);
                for (const q of outs) expect(q.dir === 1 ? q.place.s <= t.s1 + 1 : q.place.s >= t.s0 - 1).toBe(true);
                expect(ins.length + outs.length).toBeGreaterThan(0);
            }
        }
    });
});

describe('the faces of the warning triangles', () => {
    test.each([['one bend', false], ['two bends', true]])('%s: the whole arrow lies in the white, clear of the red border', (_, double) => {
        const bend = RoadSigns.bend(double), tall = RoadSigns.PLATES.curve.h / RoadSigns.PLATES.curve.w;
        const points = bend.head.map(([x, y]) => [x, y, 0]);
        let p = bend.from;
        for (const [a, b, c] of bend.curves) {
            for (let k = 0; k <= 20; k++) {
                const t = k / 20, u = 1 - t;
                points.push([...[0, 1].map(i => u * u * u * p[i] + 3 * u * u * t * a[i] + 3 * u * t * t * b[i] + t * t * t * c[i]), bend.width / 2]);
            }
            p = c;
        }
        // (the line's half width counts to its side; its foot is cut square)
        for (const [x, y, half] of points) {
            expect(y).toBeGreaterThan(RoadSigns.TRIANGLE_WHITE * 0.65 + 0.02);
            expect(RoadSigns.whiteHalf(Math.min(1, y + (half / tall) * 0.5)) - Math.abs(x) - half).toBeGreaterThan(0.02);
        }
    });
});
