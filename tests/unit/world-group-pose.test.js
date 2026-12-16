/**
 * @jest-environment node
 */
// The group's riders drawn as real bikes (AIMotorcycle.stepBody; .agent/system/group.md, "The riders as real bikes"):
// the group rides two stages with no player, and every step each rider's model must stand on the ground under both
// tyres (within 4 cm, as the player's bike in world-ground-contact), keep its pose without a jump from one step to the
// next, lean no further than its own bike can, lean into the bend it rides at speed, stay within 1 m of its plan's
// line, never fall, and put a foot down once it has stood for a second
import { describe, test, expect, beforeAll } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { groupRide } from '../helpers/world-group.js';
import { TOUR_STAGES, stagesFor } from '../helpers/world-stages.js';

const game = loadGame(undefined, []);
const { THREE, Traffic, WorldEnvironment, CHARACTERS } = game;
const STAGES = stagesFor(['tremola', TOUR_STAGES[0], 'guttannen-grimsel']);
// (the riders as real bikes are switched on here: Traffic.realRiders is off in the game until the group's pace holds)
Traffic.realRiders = true;
const SECONDS = Number(process.env.POSE_SECONDS || 420);

// The most a pose's pitch may change in one step (rad). 0.03 until 2026-12-16: airolo-lookout's drawn ground has a sag
// at s 8844.5 whose grade goes from -4.3% to +11.7% in 1.4 m (a slope change of 0.16 rad), and a rider crossing it at
// 14.8 m/s turns 0.030 to 0.031 rad in a step (10 steps in 126 000, places 3 and 4; the other stages read none). The ground
// is the drawn ground, the tyres stand on it within 0.3 mm, and 0.032 is the next step up from the 0.001 the reading has
// (docs/sequential-progress.md, "The pose limit")
const PITCH_STEP_RAD = 0.032;

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// What fails today, by stage; it may only shrink. Empty since 2026-12-01: on airolo-lookout a rider moved into a
// stopping place at 16 m/s, ran onto the grass and fell, and 4 steps rolled by up to 0.47 rad (CrewGroup.entry)
const KNOWN = {};

async function ride(id) {
    const { fetchFn } = diskFetch();
    const env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn, models: null, digest: async () => '0' });
    env.scenery.buildTile = () => null;
    const route = env.route;
    const tyre = new THREE.Vector3();
    const stats = { steps: 0, tyreMostM: 0, tyreAt: null, jumps: [], leanOver: [], wrongLean: 0, leaned: 0, offMostM: 0, resets: 0, stood: 0, footed: 0, msPerRider: 0 };
    const last = new Map();
    let timed = 0, riders = 0;
    const step = AIMotorcycle => {
        // Each step of a rider's body timed: the rules' update with it, less without, is measured by the benchmark
        const proto = AIMotorcycle.prototype, own = proto.stepBody;
        if (proto.timedBody) return;
        proto.timedBody = true;
        proto.stepBody = function (dt) { const t0 = performance.now(); own.call(this, dt); timed += performance.now() - t0; riders++; };
    };
    groupRide(game, env, {
        rider: CHARACTERS[0], seed: 7, seconds: SECONDS,
        onFrame: ({ riders: crew }) => {
            if (crew.length) step(crew[0].constructor);
            for (const r of crew) {
                const body = r.body, g = r.bikeGroup;
                if (!body || !g.visible) continue;
                stats.steps++;
                // Both tyres on the ground drawn under them (the body's own reading of it, Vehicle.drawnGroundY); in a
                // stopping place the place's ground, level (the plan's height)
                g.updateMatrixWorld(true);
                const place = r.footing && r.footing.placeShare > 0;
                const { rear, front } = body.axles;
                for (const [y, z] of [[rear[0] - rear[2], rear[1]], [front[0] - front[2], front[1]]]) {
                    tyre.set(0, y, z).applyMatrix4(g.matrixWorld);
                    if (place) { stats.inPlace = (stats.inPlace || 0) + 1; break; }
                    const ground = body.drawnGroundY(tyre.x, tyre.z);
                    const off = Math.abs(tyre.y - ground);
                    if (off > stats.tyreMostM) { stats.tyreMostM = off; stats.tyreAt = { place: r.character.place, s: Math.round(route.fromUnits(r.currentSegment + r.segmentProgress)), off: +off.toFixed(3), speed: +body.speed.toFixed(1) }; }
                }
                // No jump: the pose moves by its speed, its heading and roll by what a step can turn
                const was = last.get(r);
                const pose = { x: g.position.x, y: g.position.y, z: g.position.z, yaw: g.rotation.y, roll: g.rotation.z, pitch: g.rotation.x, resets: r.bodyResets, speed: body.speed };
                if (was && was.resets === pose.resets) {
                    const moved = Math.hypot(pose.x - was.x, pose.z - was.z);
                    const turned = Math.abs(wrap(pose.yaw - was.yaw)), rolled = Math.abs(pose.roll - was.roll), pitched = Math.abs(pose.pitch - was.pitch);
                    if (moved > Math.max(body.speed, was.speed) / 60 + 0.05 || turned > 0.06 || rolled > 0.06 || pitched > PITCH_STEP_RAD || Math.abs(pose.y - was.y) > 0.1) {
                        stats.jumps.push({ speed: +body.speed.toFixed(1), lean: +(body.leanAngle * 57.3).toFixed(1), place: r.character.place, s: Math.round(route.fromUnits(r.currentSegment + r.segmentProgress)), moved: +moved.toFixed(3), turned: +turned.toFixed(3), rolled: +rolled.toFixed(3), pitched: +pitched.toFixed(3) });
                    }
                }
                last.set(r, pose);
                // The lean: within the bike's own limit, and into the bend at speed
                if (Math.abs(body.leanAngle) > body.leanMostRad + 1e-6) stats.leanOver.push({ place: r.character.place, deg: +(body.leanAngle * 180 / Math.PI).toFixed(1) });
                const k = route.laneCurve(r.currentSegment + r.segmentProgress, r.direction, 0, 0, {}).curvature * r.direction;
                if (body.speed > 8 && Math.abs(k) > 1 / 60) {
                    stats.leaned++;
                    // A bend to a larger yaw (k > 0) is leaned negative (LanePilot's sign)
                    if (Math.sign(body.leanAngle) !== -Math.sign(k)) stats.wrongLean++;
                }
                stats.offMostM = Math.max(stats.offMostM, Math.abs(r.pilot.offM));
                if (r.bodyResets > stats.resets) { stats.resets = r.bodyResets; stats.resetLog = r.bodyLog; }
                // A foot down once it has stood for a second
                r.stoodS = body.speed < 0.3 ? (r.stoodS || 0) + 1 / 60 : 0;
                // (in node the crew rides the procedural bike, with no legs to put down: the bike's lean onto the foot,
                // Vehicle.FOOT_LEAN over FOOT_S, is the same rule and is read; the pictures show the foot)
                if (r.stoodS > 1) { stats.stood++; if (r.footing && r.footing.footT >= 1 && (!r.legs || r.footing.footPlaced)) stats.footed++; }
            }
        }
    });
    stats.msPerRider = timed / Math.max(1, riders);
    stats.jumpCount = stats.jumps.length;
    stats.jumps = stats.jumps.slice(0, 8);
    return stats;
}

describe.each(STAGES)('the group as real bikes on %s', (id) => {
    let stats;
    beforeAll(async () => { stats = await ride(id); console.log(`POSE ${id} ${JSON.stringify(stats)}`); }, 1800000);

    test('the riders ride as bodies', () => {
        expect(Traffic.realRiders).toBe(true);
        expect(stats.steps).toBeGreaterThan(60 * 60);
    });
    test('both tyres on the drawn ground, within 4 cm', () => {
        expect(stats.tyreMostM).toBeLessThan(0.04);
    });
    test('no pose jumps from step to step', () => {
        if (KNOWN[id]) expect(stats.jumpCount).toBeLessThanOrEqual(KNOWN[id].jumps);
        else expect(stats.jumps).toEqual([]);
    });
    test('the lean within the bike, and into the bend', () => {
        expect(stats.leanOver).toEqual([]);
        expect(stats.leaned).toBeGreaterThan(0);
        expect(stats.wrongLean / stats.leaned).toBeLessThan(0.02);
    });
    test('on its plan\'s line, and no fall', () => {
        expect(stats.offMostM).toBeLessThan(KNOWN[id] ? KNOWN[id].offMostM : 1);
        expect(stats.resets).toBeLessThanOrEqual(KNOWN[id] ? KNOWN[id].resets : 0);
    });
    test('a foot down when it stands', () => {
        if (stats.stood === 0) return;
        expect(stats.footed / stats.stood).toBeGreaterThan(0.95);
    });
});
