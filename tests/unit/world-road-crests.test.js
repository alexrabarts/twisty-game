/**
 * @jest-environment node
 */
// The road's crests on every shipped ride (Vehicle.worldContact, LanePilot.crests; .agent/system/handling.md, "Off the
// ground"). The ground carries a world bike only while its curve asks no more than gravity of it, so a fast crest can
// throw the bike. On the shipped roads the careful rider at the drive tests' riding pace (20 m/s, slowed for the bends
// by the speed advice) leaves the road only at the places listed here, and lands clean there; and the group's pilot
// knows the same places: only those are under 25 m/s in its crest limit.
import { describe, test, expect, beforeAll } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { rideSpan, advisedPace } from '../helpers/world-rider.js';
import { ALL_STAGES, stagesFor } from '../helpers/world-stages.js';

const PACE = 20;
// The places (ride distance, m) where a bike at PACE leaves the road, by stage. Each is a step in the data's grade where
// a structure ends: at Susten s 3 895 the grade falls from -2% to -15% in 2 m at a gallery's mouth. May only shrink
const KNOWN = {
    'andermatt-goeschenen': [3896], 'goeschenen-susten': [3896], 'susten-gadmen': [3896]
};
// The places under 25 m/s in the pilot's crest limit (the default bike's give), by stage: each at the end of a bridge,
// a tunnel or a gallery, where the data's grade steps. The rider at PACE keeps its wheels on the ground at all but the
// Susten gallery's (the limit is planned at crestShare of the throw). May only shrink
const SUSTEN = [444, 3895], HASLITAL = [9592, 27860];
const KNOWN_PILOT = {
    'airolo-lookout': [5165],
    'andermatt-goeschenen': SUSTEN, 'goeschenen-susten': SUSTEN, 'susten-gadmen': SUSTEN,
    'gadmen-innertkirchen': HASLITAL, 'innertkirchen-guttannen': HASLITAL, 'guttannen-grimsel': HASLITAL,
    'grimsel-furka': [34030], 'furka-hospental': [34030]
};
const NEAR_M = 12;

const game = loadGame(undefined, []);
const stages = stagesFor(ALL_STAGES);
const envs = {};
// One ride for each distinct road: legs of one folder that ride it the same way share it
const roads = [];

beforeAll(async () => {
    for (const id of stages) {
        const { fetchFn } = diskFetch();
        const env = await game.WorldEnvironment.load(new game.THREE.Scene(), { id, fetchFn, models: null, digest: async () => '0' });
        env.scenery.buildTile = () => null;
        envs[id] = env;
        const start = env.route.sample(0, {});
        const key = `${env.route.length.toFixed(1)}:${start.x.toFixed(1)}:${start.z.toFixed(1)}`;
        const road = roads.find(r => r.key === key);
        if (road) road.ids.push(id);
        else roads.push({ key, ids: [id], env });
    }
}, 600000);

const near = (list, s) => (list || []).some(k => Math.abs(k - s) <= NEAR_M);

describe('the road throws a bike only at the listed places', () => {
    test(`the careful rider at ${PACE} m/s leaves each road only there, and lands clean`, async () => {
        const bad = [], seen = [];
        for (const { ids, env } of roads) {
            const known = KNOWN[ids[0]];
            const flights = [];
            let flight = null;
            const r = await rideSpan(game, env, {
                s0: 30, s1: env.route.length - 30, speed: advisedPace(game, env, PACE), most: 60 * 4000, watch: (v) => {
                    if (v.isJumping && !flight) flight = { s: Math.round(v.projection.s), speed: v.speed };
                    if (!v.isJumping && flight) { flights.push({ ...flight, ...v.lastLanding }); flight = null; }
                }
            });
            if (r.crashed || r.cut) bad.push(`${ids.join('/')}: ${r.cause} at s ${r.s}`);
            for (const f of flights) {
                seen.push(`${ids[0]} ${f.s} (${f.airS.toFixed(2)} s at ${f.speed.toFixed(1)} m/s)`);
                if (!near(known, f.s)) bad.push(`${ids.join('/')}: a flight at s ${f.s}, ${f.airS.toFixed(2)} s at ${f.speed.toFixed(1)} m/s, not listed`);
                if (f.crash || f.rough) bad.push(`${ids.join('/')}: the landing at s ${f.s} was ${f.crash || 'rough'}`);
            }
        }
        console.log(`flights at ${PACE} m/s: ${seen.join(', ') || 'none'}`);
        if (bad.length) throw new Error(bad.join('\n'));
    }, 3600000);

    test('the pilot of the group knows the same places, and only those, under 25 m/s', () => {
        const bad = [];
        const travel = new game.Vehicle(new game.THREE.Scene()).airTravel();
        for (const { ids, env } of roads) {
            const table = game.LanePilot.crests(env.route);
            const places = [];
            for (let i = 0; i < table.n; i++) {
                const s = i * table.step;
                if (game.LanePilot.crestLimit(table, s, travel) < 25 && !places.some(p => Math.abs(p - s) < 10)) places.push(s);
            }
            const known = KNOWN_PILOT[ids[0]] || [];
            for (const s of places) if (!near(known, s)) bad.push(`${ids.join('/')}: a crest under 25 m/s at s ${s}, not listed`);
        }
        if (bad.length) throw new Error(bad.join('\n'));
    });

    test('a crew pilot slows for the listed crest and keeps its wheels on the ground there', async () => {
        const id = ['susten-gadmen', 'goeschenen-susten', 'andermatt-goeschenen'].find(k => envs[k]);
        if (!id) return;
        const env = envs[id], route = env.route, s = 3895;
        const v = new game.Vehicle(new game.THREE.Scene());
        v.environment = env;
        v.assistLevel = 'off';
        const start = route.sample(s - 150, {});
        v.position.set(start.x, start.y, start.z);
        v.yawAngle = start.heading;
        v.findNearestRoadSegment();
        v.speed = 20;
        await env.streamer.settle({ x: start.x, z: start.z }, s - 150);
        const pilot = new game.LanePilot(game.LanePilot.lane(route, 1));
        pilot.reset(route.toUnits(s - 150));
        const out = {};
        let flew = false, least = Infinity;
        for (let i = 0; i < 60 * 20 && v.projection.s < s + 30 && !v.crashed; i++) {
            pilot.drive(v, { speed: 20, offset: 0, bends: true, dt: 1 / 60 }, out);
            v.update(1 / 60, out.steer, out.throttle, out.brake, 0);
            if (v.isJumping) flew = true;
            if (Math.abs(v.projection.s - s) < 3) least = Math.min(least, v.speed);
        }
        expect(v.crashed).toBe(false);
        expect(flew).toBe(false);
        expect(least).toBeLessThan(15);
    }, 600000);
});
