// The group as real bikes, measured (not wired into the game): N real Vehicles ride a world stage at the fixed 1/60
// step, each under a LanePilot (js/world/lanepilot.js) on its lane line at the group's pace, and the tool reports the
// time each step of each bike costs, how far each bike leaves its lane line (all of the ride, and in the hairpins) and
// whether any falls. `.agent/system/group.md`, "The riders as real bikes" has the numbers.
//   node tools/group-physics-bench.mjs [--world tremola] [--n 3,6,10] [--from s] [--to s] [--cruise 22] [--json]
//   node tools/group-physics-bench.mjs --page-script <file> [--n 3,6,10] [--from s] [--to s]
//     writes a script for `node tools/terrain-check.mjs world-look --world tremola --gpu [--phone] --script <file>`,
//     which rides the same convoy in the page and times it there
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const option = name => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const flag = name => args.includes(`--${name}`);

// The convoy: one self-contained function, run in node and passed into the page with toString(). `ctx` holds
// Vehicle, CHARACTERS, THREE and LanePilot; `settle(x, z, s)` streams the world in round a place (async).
// The pace is the group's (Traffic GROUP): its bends at `lateral` m/s^2 (LANE_DRIVE.bike 4 x gripMost 2.45, held
// under the bike's own lean limit), braked for at `plan` m/s^2 (planMost), `cruise` on the straights
async function benchConvoy(ctx, env, { n, s0, s1, cruise = 22, gapM = 14, lateral = 9.8, plan = 7.35, leanShare = 0.8, walkShare = 0.65, settle, now, trace = null }) {
    const { Vehicle, CHARACTERS, THREE, LanePilot } = ctx;
    const route = env.route, DT = 1 / 60, G = 9.81;
    const line = {};
    const kAt = s => Math.abs(route.laneCurve(route.toUnits(s), 1, 0, 0, line).curvature);
    // The pace of a bike by ride distance: the speed of each bend in the next 120 m, braked for. A bend is held under
    // `leanShare` of the bike's own lean limit, braked for at no more than its own least brake (its brake at full lean:
    // Vehicle.worldBrakeLeast). Bikes with the same limits share one
    const length = Math.ceil(s1 - s0 + 200 + n * gapM), base = s0 - 10;
    const curv = new Float32Array(length + 130);
    for (let i = 0; i < curv.length; i++) curv[i] = Math.max(1e-4, kAt(base + i));
    // A lane line tighter than the bike's lean can turn (radiusFloor, with a margin) is ridden at walking pace, where the
    // handlebar turns it (turnBlendSpeed): the inside lane of a hairpin of the Tremola is 3.3 m in radius
    const floor = env.physics.radiusFloor * 1.3, walk = walkShare * env.physics.turnBlendSpeed;
    const paces = new Map(), limits = [];
    const paceFor = v => {
        const capTan = Math.tan(Math.min(v.leanMostRad || Infinity, env.physics.leanCapDeg * Math.PI / 180));
        const bendA = Math.min(lateral, leanShare * G * capTan);
        const brakeA = typeof v.worldBrakeLeast === 'function' ? Math.min(plan, v.worldBrakeLeast(v.worldMultipliers())) : plan;
        const key = `${bendA.toFixed(3)}:${brakeA.toFixed(3)}`;
        if (!paces.has(key)) {
            limits.push({ bendA: +bendA.toFixed(2), brakeA: +brakeA.toFixed(2) });
            const corner = new Float32Array(curv.length), pace = new Float32Array(length);
            for (let i = 0; i < corner.length; i++) corner[i] = Math.min(cruise, Math.sqrt(bendA / curv[i]), 1 / curv[i] < floor ? walk : Infinity);
            for (let i = 0; i < length; i++) {
                let most = cruise;
                for (let d = 0; d <= 120; d += 2) most = Math.min(most, Math.sqrt(corner[i + d] * corner[i + d] + 2 * 0.8 * brakeA * d));
                pace[i] = Math.max(4, most);
            }
            paces.set(key, s => pace[Math.max(0, Math.min(length - 1, Math.round(s - base)))]);
        }
        return paces.get(key);
    };
    const bikes = [];
    for (let i = 0; i < n; i++) {
        const character = CHARACTERS[i % CHARACTERS.length];
        const v = new Vehicle(new THREE.Scene(), null, character, null);
        v.environment = env;
        // (no hairpin assist: its line capture steers toward the road's own line, against the pilot's)
        v.assistLevel = 'off';
        const s = s0 + (n - 1 - i) * gapM;
        const at = route.laneCurve(route.toUnits(s), 1, 0, 0, {});
        v.position.set(at.x, route.sample(s, {}).y, at.z);
        v.yawAngle = at.heading;
        v.findNearestRoadSegment();
        const paceAt = paceFor(v);
        v.speed = paceAt(s);
        bikes.push({ v, paceAt, pins: [], pilot: new LanePilot(LanePilot.lane(route, 1)), order: { speed: 0, offset: 0 }, out: {}, fell: null, outTicks: 0, most: 0, mostBend: 0, sumSq: 0, count: 0, done: false });
    }
    const lead = () => bikes.reduce((a, b) => (!b.done && (!a || b.v.projection.s > a.v.projection.s) ? b : a), null);
    let settled = -Infinity, steps = 0, ms = 0, worstStepMs = 0, ticks = 0;
    for (; ticks < 60 * 1200; ticks++) {
        const first = lead();
        if (!first) break;
        const fs = first.v.projection.s;
        if (Math.abs(fs - settled) > 80) { await settle(first.v.position.x, first.v.position.z, fs); settled = fs; }
        const t0 = now();
        let live = 0;
        for (const b of bikes) {
            if (b.done) continue;
            const v = b.v;
            b.order.speed = b.paceAt(v.projection.index >= 0 ? v.projection.s : s0);
            b.pilot.drive(v, b.order, b.out);
            v.update(DT, b.out.steer, b.out.throttle, b.out.brake, 0);
            live++;
        }
        const took = now() - t0;
        ms += took;
        steps += live;
        if (took > worstStepMs) worstStepMs = took;
        for (const b of bikes) {
            if (b.done) continue;
            const v = b.v, s = v.projection.s;
            const off = Math.abs(b.pilot.offM);
            b.most = Math.max(b.most, off);
            if (kAt(s) > 1 / 25) b.mostBend = Math.max(b.mostBend, off);
            // Each hairpin (the line tighter than 1/15 m), the most the bike was off within 15 m of it
            {
                const pins = b.pins, tight = kAt(s) > 1 / 15;
                if (tight && (!pins.length || s - pins[pins.length - 1].end > 30)) pins.push({ s: Math.round(s), end: s, most: 0 });
                const pin = pins[pins.length - 1];
                if (pin && tight) pin.end = s;
                if (pin && s - pin.end < 15) pin.most = Math.max(pin.most, off);
            }
            if (off > b.most - 1e-9 && off > 0.3) b.worst = { s: Math.round(s), off: +off.toFixed(2), signed: +b.pilot.offM.toFixed(2), speed: +v.speed.toFixed(1), pace: +b.order.speed.toFixed(1), k: +kAt(s).toFixed(3), leanDeg: +(v.leanAngle * 180 / Math.PI).toFixed(1), steer: +b.out.steer.toFixed(2), headDeg: +(b.pilot.headErr * 180 / Math.PI).toFixed(1) };
            b.sumSq += off * off;
            // Out of its own half of the road: over the centre line or the edge by more than 0.1 m (its box 0.8 m wide)
            // (the lane line's own lateral is + to Route.LEFT, as the pilot's offset is)
            const q = v.projection, half = q.width / 2, own = Math.sign(b.pilot.line.lateral) || 1;
            const lat = (b.pilot.line.lateral + b.pilot.offM) * own;
            if (q.index >= 0 && (lat < 0.4 - 0.1 || lat > half - 0.4 + 0.1)) b.outTicks++;
            b.count++;
            if (trace && b === bikes[0] && ticks % 6 === 0) trace(`s ${s.toFixed(1)} off ${b.pilot.offM.toFixed(2)} head ${(b.pilot.headErr * 57.3).toFixed(1)} v ${v.speed.toFixed(1)} pace ${b.order.speed.toFixed(1)} k ${kAt(s).toFixed(3)} lean ${(v.leanAngle * 57.3).toFixed(1)} steer ${b.out.steer.toFixed(2)} thr ${b.out.throttle.toFixed(2)} brk ${b.out.brake.toFixed(2)} runoff ${!!v.runoff} lat ${v.projection.lateral.toFixed(2)} w ${v.projection.width.toFixed(1)} bar ${((v.handlebarAngle || 0) * 57.3).toFixed(1)} yaw ${(v.yawAngle * 57.3).toFixed(1)} slide ${(v.slideAngle || 0).toFixed(2)} wheelie ${!!v.isWheelie} jump ${!!v.isJumping}`);
            if (v.crashed) { b.fell = { s: Math.round(s), cause: v.crashCause || v.crashWhy || 'crash', speed: Math.round(v.speed * 10) / 10 }; b.done = true; }
            else if (s >= s1) b.done = true;
        }
    }
    return {
        n, s0, s1, ticks,
        msPerBikeStep: ms / Math.max(1, steps),
        msPerStep: ms / Math.max(1, ticks),
        worstStepMs,
        mostOffM: Math.max(...bikes.map(b => b.most)),
        mostOffBendM: Math.max(...bikes.map(b => b.mostBend)),
        rmsOffM: Math.sqrt(bikes.reduce((a, b) => a + b.sumSq, 0) / Math.max(1, bikes.reduce((a, b) => a + b.count, 0))),
        outShare: bikes.reduce((a, b) => a + b.outTicks, 0) / Math.max(1, bikes.reduce((a, b) => a + b.count, 0)),
        hairpins: bikes[0].pins.length, hairpinMostM: Math.max(0, ...bikes.flatMap(b => b.pins.map(p => p.most))), hairpinsOver: bikes.flatMap((b, i) => b.pins.filter(p => p.most > 0.5).map(p => `${i}@${p.s}:${p.most.toFixed(2)}`)), limits,
        falls: bikes.filter(b => b.fell).map(b => b.fell),
        worst: bikes.map(b => b.worst || null),
        reached: bikes.map(b => Math.round(b.v.projection.s))
    };
}

const counts = (option('n') || '3,6,10').split(',').map(Number);
const lanePilotSource = readFileSync(path.join(ROOT, 'js/world/lanepilot.js'), 'utf8');

if (option('page-script')) {
    // The body of an async function given game: the same convoy in the page, timed by performance.now()
    const body = `
const LanePilot = new Function(${JSON.stringify(lanePilotSource)} + '\\nreturn LanePilot;')();
const benchConvoy = ${benchConvoy.toString()};
// The game's own loop stops: it would stream the world back round the player's bike
cancelAnimationFrame(game.animationFrameId);
window.requestAnimationFrame = () => 0;
const env = game.environment;
const s0 = ${Number(option('from') || NaN)}, s1 = ${Number(option('to') || NaN)};
const from = Number.isFinite(s0) ? s0 : env.startS + 60, to = Number.isFinite(s1) ? s1 : Math.min(env.endS, from + 3000);
const results = [];
const ctx = { Vehicle, CHARACTERS: game.CHARACTERS || CHARACTERS, THREE, LanePilot };
for (const n of ${JSON.stringify(counts)}) {
    for (let round = 0; round < 2; round++) {
        const r = await benchConvoy(ctx, env, { n, s0: from, s1: to, now: () => performance.now(),
            settle: async (x, z, s) => { env.update({ x, y: 0, z }, s, null, Infinity); await env.streamer.settle({ x, z }, s); } });
        r.round = round;
        results.push(r);
    }
}
return { results, quality: game.quality ? { level: game.quality.level } : null, ua: navigator.userAgent.slice(0, 60) };
`;
    writeFileSync(option('page-script'), body);
    console.log(`wrote ${option('page-script')}`);
} else {
    const { loadGame } = await import('../tests/helpers/load-game.js');
    const { diskFetch } = await import('../tests/helpers/world-fetch.js');
    const game = loadGame();
    const { THREE, WorldEnvironment, Vehicle, CHARACTERS } = game;
    const LanePilot = new Function(`${lanePilotSource}\nreturn LanePilot;`)();
    // --rule '{"trimGain": 12}' rides the pilot with some of its numbers changed
    if (option('rule')) { const rule = { ...LanePilot.RULE, ...JSON.parse(option('rule')) }; Object.defineProperty(LanePilot, 'RULE', { get: () => rule }); }
    const { fetchFn } = diskFetch();
    const id = option('world') || 'tremola';
    const env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn, models: null, digest: async () => '0' });
    env.scenery.buildTile = () => null;
    const from = Number(option('from') || env.startS + 60);
    const to = Number(option('to') || Math.min(env.endS - 50, from + 100000));
    const rows = [];
    for (const n of counts) {
        for (let round = 0; round < 2; round++) {
            const r = await benchConvoy({ Vehicle, CHARACTERS, THREE, LanePilot }, env, {
                n, s0: from, s1: to, cruise: Number(option('cruise') || 22), leanShare: Number(option('lean-share') || 0.8), walkShare: Number(option('walk-share') || 0.65), trace: flag('trace') ? line => console.log(line) : null, now: () => performance.now(),
                settle: async (x, z, s) => { env.update({ x, y: 0, z }, s, null, Infinity); await env.streamer.settle({ x, z }, s); }
            });
            r.round = round;
            rows.push(r);
            if (!flag('json')) console.log(`${id} N=${n} round ${round}: ${r.msPerBikeStep.toFixed(3)} ms/bike-step, ${r.msPerStep.toFixed(3)} ms/step (${(100 * r.msPerStep / 16.7).toFixed(1)}% of 16.7 ms), worst step ${r.worstStepMs.toFixed(1)} ms, lane off most ${r.mostOffM.toFixed(2)} m, in hairpins ${r.mostOffBendM.toFixed(2)} m, rms ${r.rmsOffM.toFixed(2)} m, out of its half ${(100 * r.outShare).toFixed(2)}% of steps, hairpins ${r.hairpins} (most ${r.hairpinMostM.toFixed(2)} m; over 0.5 m: ${r.hairpinsOver.join(' ')}), falls ${JSON.stringify(r.falls)}, paces ${JSON.stringify(r.limits)}, reached ${r.reached.join(',')}`);
            if (flag('worst')) console.log(JSON.stringify(r.worst));
        }
    }
    if (flag('json')) console.log(JSON.stringify(rows));
}
