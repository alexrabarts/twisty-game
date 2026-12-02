/**
 * @jest-environment node
 */
// Where a world car rides across the road. The owner (2026-12-02, a Tremola-type road about 6.5 m wide with no centre
// line, just after a roadworks exit): "review the position that cars drive on the road. they are not in the centre of
// the lane." The oncoming car ran with its wheels on the edge of the road by the retaining wall.
//
// A car of each direction, and each other kind of Traffic.KINDS in one direction, rides every stage of every world (tests/helpers/world-stages.js; WORLD_STAGES narrows them)
// at 60 frames a second by Car.update, alone on the road. Each frame its body's centre (the car's origin: the model is
// centred on it, tests/unit/carmodels.test.js) is read across the road from the route's own projection, and compared
// with the centre of its own lane: half of its half of the carriageway (a quarter of the width at that place, both
// lanes of a world road are one lane each way), or through a roadworks site the open lane's middle (Roadworks.laneLat),
// blended as Roadworks.laneShare says. Each frame is filed by place: straight, bend, hairpin, roadworks, tunnel or
// gallery, bridge, and by width (narrow under 7 m); a bend by the road's own turn over 16 m.
//
// The guard (by place, over every stage):
// - on a straight, the car is on its lane's centre: mean within STRAIGHT_MEAN_M, worst within STRAIGHT_MAX_M;
// - everywhere, its body keeps EDGE_M inside the carriageway's edge (never on the verge);
// - its body does not cross the centre line except in a hairpin, where the line is cut as a car cuts it
//   (CENTRE_SLACK_M) and on a road too narrow for a car's lane (its half narrower than the body);
// - in a bend it is never more than BEND_MAX_M off the lane centre, and on average BEND_INWARD_M or more toward the
//   bend's inside.
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { stagesFor } from '../helpers/world-stages.js';

const game = loadGame(undefined, []);
const { THREE, Route, WorldEnvironment, Traffic, Roadworks } = game;
const DT = 1 / 60;

const STRAIGHT_MEAN_M = 0.1;
const STRAIGHT_MAX_M = 0.3;
const BEND_MAX_M = 1.0;
// In a bend the car keeps a little toward its inside: at least this on average (WorldRoute.laneBend)
const BEND_INWARD_M = 0.05;
const EDGE_M = 0.15;
const WIDE_EDGE_M = 0.1;
const CENTRE_SLACK_M = 0.6;
// The radius under which a bend is a hairpin, and over which the road is straight (metres)
const HAIRPIN_R = 20;
const STRAIGHT_R = 300;
const NARROW_M = 7;

const round = (x, n = 2) => Math.round(x * 10 ** n) / 10 ** n;

function placeOf(env, s, curvature) {
    const route = env.route, works = env.roadworks;
    const site = works ? works.siteAt(s) : null;
    if (site && site.laneLat !== undefined && Roadworks.laneShare(site, s) > 0) return Roadworks.laneShare(site, s) < 1 ? 'works blend' : 'works lane';
    const p = route.sample(s, {});
    const flags = route.points[Math.min(route.points.length - 1, route.indexAt(s))].flags;
    if (flags.tunnel || flags.gallery) return 'tunnel';
    if (flags.bridge) return 'bridge';
    const r = Math.abs(curvature) > 1e-9 ? 1 / Math.abs(curvature) : Infinity;
    if (r < HAIRPIN_R) return 'hairpin';
    if (r < STRAIGHT_R) return 'bend';
    return p.width < NARROW_M ? 'straight narrow' : 'straight';
}

// The lateral of the centre of a car's own lane at s going in `direction`, and the road's width there
function laneCentre(env, s, direction) {
    const route = env.route, works = env.roadworks;
    const width = route.sample(s, {}).width;
    const own = Route.keepRight(direction) * width / 4;
    const site = works ? works.siteAt(s) : null;
    const want = site && site.laneLat !== undefined ? own + (site.laneLat - own) * Roadworks.laneShare(site, s) : own;
    return { want, width };
}

// Rides one car of `direction` over the stage; returns the frames as {place, s, dev (toward its verge +), body edges}
function ride(env, Car, direction, kind = null) {
    const route = env.route;
    const start = route.fromUnits(env.startSegment || 0), end = route.fromUnits(env.endSegment !== undefined ? env.endSegment : route.unitCount - 1);
    const car = new Car(new THREE.Scene(), env, { direction, speed: 22, startSegment: 0, kind });
    // (its kind's own line, as Traffic.worldCar gives it: Traffic.lineFor)
    if (kind) car.kindLine = Traffic.lineFor(route, kind, direction);
    const halfWidth = car.size.width / 2;
    const u0 = route.toUnits(direction > 0 ? start + 5 : end - 5);
    car.currentSegment = Math.floor(u0);
    car.segmentProgress = u0 - car.currentSegment;
    car.updatePosition();
    const frames = [];
    const p = {};
    let hint = null, lastS = direction > 0 ? start : end;
    for (let f = 0; f < 60 * 3000; f++) {
        car.update(DT);
        if (!car.carGroup.visible) break;
        const g = car.carGroup.position;
        const at = route.project(g.x, g.z, hint, p);
        hint = { index: at.index };
        const s = at.s;
        if (direction > 0 ? s < lastS - 50 : s > lastS + 50) break;
        lastS = s;
        if (s < start + 5 || s > end - 5) continue;
        const { want, width } = laneCentre(env, s, direction);
        const side = Route.keepRight(direction);
        const half = width / 2;
        // (toward the car's own verge is +)
        const dev = side * (at.lateral - want);
        const outer = side * at.lateral + halfWidth;
        const inner = side * at.lateral - halfWidth;
        // the inside of the bend for this car: + where the bend turns toward its verge
        const k = route.curvatureAt(s - 8, 16);
        // (toward the inside of the road's bend is +: the inside is toward +lateral where the road turns that way)
        const inward = Math.sign(k) * (at.lateral - want);
        frames.push({ place: placeOf(env, s, k), s, dev, inward, edgeRoom: half - outer, inner, width, halfWidth });
    }
    return frames;
}

function summary(frames) {
    const by = new Map();
    for (const fr of frames) {
        if (!by.has(fr.place)) by.set(fr.place, []);
        by.get(fr.place).push(fr);
    }
    const out = {};
    for (const [place, list] of by) {
        const abs = list.map(fr => Math.abs(fr.dev));
        const worst = list.reduce((a, b) => (Math.abs(b.dev) > Math.abs(a.dev) ? b : a));
        const tightest = list.reduce((a, b) => (b.edgeRoom < a.edgeRoom ? b : a));
        out[place] = {
            n: list.length,
            mean: round(list.reduce((a, b) => a + b.dev, 0) / list.length),
            meanAbs: round(abs.reduce((a, b) => a + b, 0) / list.length),
            inward: round(list.reduce((a, b) => a + b.inward, 0) / list.length),
            worst: round(worst.dev), worstS: Math.round(worst.s), worstW: round(worst.width, 1),
            edgeRoom: round(tightest.edgeRoom), edgeS: Math.round(tightest.s),
            inner: round(list.reduce((a, b) => Math.min(a, b.inner), Infinity))
        };
    }
    return out;
}

describe('a world car rides the centre of its own lane', () => {
    const all = [];
    for (const [stage, id] of stagesFor().entries()) {
        test(`${id}: on its lane centre on a straight, never on the verge, over the centre line only in a hairpin`, async () => {
            const { fetchFn } = diskFetch();
            const env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn, models: null, digest: async () => '0' });
            env.scenery.buildTile = () => null;
            const traffic = new Traffic(new THREE.Scene(), env);
            const Car = traffic.cars[0].constructor;
            const bad = [];
            // (a car each way, and each other kind of Traffic.KINDS one way, the way turned by the stage)
            const rides = [['hatchback', 1], ['hatchback', -1]];
            Object.keys(Traffic.KINDS).filter(kind => kind !== 'hatchback').forEach((kind, k) => rides.push([kind, (k + stage) % 2 ? -1 : 1]));
            for (const [kind, direction] of rides) {
                // (the coach takes the whole road through a tight bend, Traffic.wideZones: it is held to its lane on a
                // straight and to the road everywhere, not to its half)
                const wide = !!Traffic.KINDS[kind].wide;
                const frames = ride(env, Car, direction, kind === 'hatchback' ? null : kind);
                // (a wide kind eases toward the middle for a bend it takes across it, from `blendM` before the zone: those
                // frames are the wide approach, held to the road and not to its lane's centre, Traffic.wideZones)
                if (wide) {
                    const zones = Traffic.wideZones(env.route, kind, direction) || [], blend = Traffic.KINDS[kind].wide.blendM;
                    for (const fr of frames) if (fr.place === 'straight' && zones.some(z => fr.s >= z.s0 - blend && fr.s <= z.s1 + blend)) fr.place = 'wide approach';
                }
                all.push(...frames);
                const table = summary(frames);
                console.log(`LANE ${id} ${kind} ${direction > 0 ? 'up' : 'down'} ${frames.length}\n${Object.entries(table).map(([k, v]) => `${k.padEnd(16)} ${JSON.stringify(v)}`).join('\n')}`);
                expect(frames.length).toBeGreaterThan(1000);
                for (const fr of frames) {
                    const straight = fr.place === 'straight' || fr.place === 'straight narrow';
                    const why = [];
                    if (straight && Math.abs(fr.dev) > STRAIGHT_MAX_M) why.push('off centre on a straight');
                    if (!wide && fr.place !== 'works lane' && fr.place !== 'works blend' && Math.abs(fr.dev) > BEND_MAX_M) why.push('off centre in a bend');
                    // (a coach's long box swings out in a 7 m bend: the room it keeps there is the 0.03 m its line allows, less a little)
                    if (fr.edgeRoom < (wide ? WIDE_EDGE_M : EDGE_M)) why.push('on the verge');
                    // (a lane narrower than the body cannot keep it off the centre line; a hairpin is cut)
                    const roomy = fr.width / 2 >= 2 * fr.halfWidth + EDGE_M;
                    if (!wide && roomy && !fr.place.startsWith('works') && fr.inner < (fr.place === 'hairpin' ? -CENTRE_SLACK_M : 0)) why.push('over the centre line');
                    if (why.length && bad.length < 40) bad.push({ id, kind, direction, s: Math.round(fr.s), place: fr.place, why: why.join(', '), dev: round(fr.dev), edgeRoom: round(fr.edgeRoom), inner: round(fr.inner), width: round(fr.width, 1) });
                }
                for (const [place, row] of Object.entries(table)) {
                    if (place.startsWith('straight') && Math.abs(row.mean) > STRAIGHT_MEAN_M) bad.push({ id, kind, direction, place, why: 'mean off centre', mean: row.mean });
                    if (!wide && place === 'bend' && row.inward < BEND_INWARD_M) bad.push({ id, kind, direction, place, why: 'not toward the inside of its bends', inward: row.inward });
                }
            }
            if (bad.length) throw new Error(`${bad.length} frames off the lane:\n${bad.map(b => JSON.stringify(b)).join('\n')}`);
        }, 3600000);
    }
    test('every stage together', () => {
        if (!all.length) return;
        const table = summary(all);
        console.log(`LANE all\n${Object.entries(table).map(([k, v]) => `${k.padEnd(16)} ${JSON.stringify(v)}`).join('\n')}`);
    });
});
