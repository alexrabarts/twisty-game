/**
 * @jest-environment node
 */
// The ghost's trace (js/world/ghosttrace.js): packed and read back to the centimetre and the tenth of a degree, small
// enough for 10 minutes, sampled every 100 ms of the ride clock whatever the frame rate, a restart kept as the
// place the bike was put down, and the rule the server judges a trace by: a ride that matches its run passes, a
// teleport, a skipped gate, a wrong duration and another bike fail. From version 2 a restart adds nothing to the race
// clock (a crash's pick-up is in the samples, Vehicle.PICKUP); a version 1 trace, recorded when it added 5 s unseen,
// still reads and replays with its ghost standing for them. The server's copy is the same file.
import { describe, test, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { loadGhostTrace } from '../helpers/ghost.js';

const GhostTrace = loadGhostTrace();
const root = new URL('../../', import.meta.url);

// The 5 s a restart added to the race clock of a version 1 trace
const OLD_PENALTY = 5000;

// A ride along +x on a gentle wave at `speed` m/s, frames of `frameMs`, with a restart `back` metres behind where the
// bike was at each of `restartsAt` (ride-clock ms). `version` 1 rides with the 5 s a restart added then. Returns the
// recorder's trace and the run it rode
function ride({ length = 3000, speed = 30, frameMs = 1000 / 60, restartsAt = [], back = 40, bike = 'cb500', jitter = 0, version = GhostTrace.VERSION } = {}) {
    const penalty = version === 1 ? OLD_PENALTY : 0;
    const rec = new GhostTrace.Recorder({ boardId: 'world-test-v1', rider: 'tim', bike });
    let ms = 0, x = 0, restarts = 0, k = 0;
    const gates = [];
    const course = { start: [0, 0, 0], gates: [[1000, 0, 0], [2000, 0, 0]], finish: [length, 0, 0] };
    const pose = () => ({ x, y: 2 * Math.sin(x / 50), z: 3 * Math.sin(x / 200), yaw: Math.PI / 2 + 0.1 * Math.cos(x / 200), pitch: 0.02, roll: 0.3 * Math.sin(x / 80) });
    // (the game's first frame is at the clock's start: GO, or the move out of a bay)
    rec.step(0, pose());
    while (x < length) {
        const dt = frameMs * (1 + jitter * Math.sin(k++ * 1.7));
        ms += dt;
        x += speed * dt / 1000;
        let restarted = false;
        if (restarts < restartsAt.length && ms >= restartsAt[restarts]) {
            x -= back;
            restarts++;
            restarted = true;
        }
        const race = ms + restarts * penalty;
        for (const g of [1000, 2000]) if (gates.length < 2 && x >= g && g === [1000, 2000][gates.length]) gates.push(Math.round(race));
        if (x >= length) break;
        rec.step(ms, pose(), restarted);
    }
    // (the finish's frame is past the line by its own step, as a game frame is)
    const finishTime = Math.round(ms + restarts * penalty);
    const trace = rec.finish(ms, pose(), { timeMs: finishTime, gates });
    trace.version = version;
    return { trace, course, run: { boardId: 'world-test-v1', finishTime, restarts, checkpointTimes: gates, bike } };
}

describe('GhostTrace', () => {
    test('the server\'s copy is the same file', () => {
        expect(readFileSync(new URL('functions/lib/ghosttrace.js', root), 'utf8')).toBe(readFileSync(new URL('js/world/ghosttrace.js', root), 'utf8'));
    });

    test('packs and reads back to the centimetre and the tenth of a degree', () => {
        const { trace } = ride({ restartsAt: [40000] });
        const back = GhostTrace.unpack(GhostTrace.pack(trace));
        for (const key of ['boardId', 'rider', 'bike', 'timeMs', 'restarts']) expect(back[key]).toBe(trace[key]);
        expect(back.endMs).toBe(Math.round(trace.endMs));
        expect(back.gates).toEqual(trace.gates);
        expect(back.events).toEqual(trace.events);
        expect(back.x.length).toBe(trace.x.length);
        for (const [key, unit] of GhostTrace.CHANNELS) {
            const worst = Math.max(...trace[key].map((v, i) => Math.abs(v - back[key][i])));
            expect(worst).toBeLessThanOrEqual(unit / 2 + 1e-9);
        }
        // Read twice, the same bytes: the trace is stable through the server
        expect(Array.from(GhostTrace.pack(back))).toEqual(Array.from(GhostTrace.pack(trace)));
        expect(Array.from(GhostTrace.fromBase64(GhostTrace.toBase64(GhostTrace.pack(trace))))).toEqual(Array.from(GhostTrace.pack(trace)));
    });

    test('ten minutes pack to 20 to 40 KB', () => {
        // 10 min at 30 m/s with a lean that swings and a road that rises and turns
        const { trace } = ride({ length: 18000, speed: 30, jitter: 0.4 });
        const bytes = GhostTrace.pack(trace);
        console.log(`a 10-minute trace: ${trace.x.length} samples, ${bytes.length} bytes (${(bytes.length / trace.x.length).toFixed(2)} a sample)`);
        expect(trace.endMs).toBeGreaterThan(590000);
        expect(bytes.length).toBeLessThan(40000);
        expect(bytes.length).toBeLessThan(GhostTrace.MAX_BYTES);
    });

    test('a sample every 100 ms of the ride clock whatever the frames, and one at the finish', () => {
        for (const frameMs of [1000 / 30, 1000 / 60, 1000 / 144, 250]) {
            const { trace } = ride({ length: 500, frameMs, jitter: 0.3 });
            expect(trace.x.length).toBe(GhostTrace.expectedCount(trace.endMs));
            // Each sample is the bike where it was at its time: x = speed x time on this ride
            for (let i = 0; i < trace.x.length; i++) expect(Math.abs(trace.x[i] - 30 * GhostTrace.sampleMs(trace, i) / 1000)).toBeLessThan(0.01);
        }
    });

    test('a restart starts a new run: the ghost lies where it was, then goes on from where it was put down at once', () => {
        const { trace, run } = ride({ restartsAt: [40000], back: 40 });
        const r = GhostTrace.restarts(trace)[0];
        expect([trace.version, GhostTrace.VERSION, trace.restarts]).toEqual([2, 2, 1]);
        const before = GhostTrace.pose(trace, r.ms - 1, {}).x, after = GhostTrace.pose(trace, r.ms, {}).x;
        expect(before - after).toBeGreaterThan(35);
        // The race clock is the ride clock: every second the ghost shows is a second of its time
        expect(GhostTrace.penaltyOf(trace)).toBe(0);
        for (const ms of [r.ms - 1000, r.ms + 1000, r.ms + 6000, trace.endMs]) {
            expect(GhostTrace.rideMs(trace, ms)).toBe(ms);
            expect(GhostTrace.raceMs(trace, ms)).toBe(ms);
        }
        expect(trace.endMs).toBe(run.finishTime);
    });

    test('a version 1 trace reads back as version 1, and its ghost stands for the 5 s its restart added', () => {
        const { trace, run } = ride({ restartsAt: [40000], back: 40, version: 1 });
        const back = GhostTrace.unpack(GhostTrace.pack(trace));
        expect([back.version, GhostTrace.penaltyOf(back)]).toEqual([1, OLD_PENALTY]);
        const r = GhostTrace.restarts(back)[0];
        expect(GhostTrace.rideMs(back, r.ms + 1000)).toBe(r.ms);
        expect(GhostTrace.rideMs(back, r.ms + OLD_PENALTY + 1000)).toBe(r.ms + 1000);
        expect(GhostTrace.raceMs(back, back.endMs)).toBe(run.finishTime);
        // A version the game never wrote does not read
        const bytes = GhostTrace.pack(trace);
        bytes[2] = 3;
        expect(() => GhostTrace.unpack(bytes)).toThrow(/version 3/);
    });

    test('the Hermite curve meets the samples and lies between them', () => {
        const { trace } = ride({ length: 400 });
        const p = {};
        for (let i = 1; i + 2 < trace.x.length; i += 7) {
            GhostTrace.pose(trace, i * 100, p);
            expect(p.x).toBeCloseTo(trace.x[i], 6);
            GhostTrace.pose(trace, i * 100 + 50, p);
            expect(p.x).toBeGreaterThan(trace.x[i]);
            expect(p.x).toBeLessThan(trace.x[i + 1]);
            expect(p.speed).toBeCloseTo(30, 0);
        }
    });

    describe('validate', () => {
        const judge = (made, change = () => {}) => {
            const trace = GhostTrace.quantised(made.trace);
            const run = { ...made.run };
            change(trace, run);
            return GhostTrace.validate(trace, run, made.course);
        };

        test('a trace of its run passes, with restarts too, and an old version by its own clock', () => {
            expect(judge(ride())).toBeNull();
            expect(judge(ride({ restartsAt: [20000, 50000] }))).toBeNull();
            expect(judge(ride({ restartsAt: [20000, 50000], version: 1 }))).toBeNull();
        });

        test('a new trace whose run holds 5 s a restart that its rider was never seen to spend fails', () => {
            expect(judge(ride({ restartsAt: [20000] }), (t, run) => { run.finishTime += OLD_PENALTY; t.timeMs = run.finishTime; })).toMatch(/runs/);
            // and so does an old trace whose run left them out
            expect(judge(ride({ restartsAt: [20000], version: 1 }), (t, run) => { run.finishTime -= OLD_PENALTY; t.timeMs = run.finishTime; })).toMatch(/runs/);
        });

        test('a teleport fails', () => {
            expect(judge(ride(), (t) => { for (let i = 500; i < t.x.length; i++) t.x[i] += 60; })).toMatch(/moves/);
        });

        test('a skipped gate fails', () => {
            // The bike goes round gate 1: 200 m off it while the run says it passed
            expect(judge(ride(), (t) => { for (let i = 0; i < t.x.length; i++) if (Math.abs(t.x[i] - 1000) < 300) t.z[i] += 0.2 * (300 - Math.abs(t.x[i] - 1000)) ** 1.2; })).toMatch(/gate 1/);
            // or claims to have passed it long before it was there
            expect(judge(ride(), (t, run) => { run.checkpointTimes = [run.checkpointTimes[0] - 4000, run.checkpointTimes[1]]; t.gates = run.checkpointTimes.slice(); })).toMatch(/gate 1/);
        });

        test('a wrong duration fails', () => {
            expect(judge(ride(), (t, run) => { run.finishTime -= 3000; t.timeMs = run.finishTime; })).toMatch(/runs/);
            expect(judge(ride(), (t, run) => { run.finishTime -= 3000; })).toMatch(/time/);
            expect(judge(ride(), (t) => { for (const key of ['x', 'y', 'z', 'yaw', 'pitch', 'roll']) t[key].splice(100, 30); })).toMatch(/samples/);
        });

        test('another bike, another board, a hidden restart or a start away from the line fail', () => {
            expect(judge(ride(), (t, run) => { run.bike = 'gs1250'; })).toMatch(/bike/);
            expect(judge(ride(), (t, run) => { run.boardId = 'world-other-v1'; })).toMatch(/board/);
            expect(judge(ride({ restartsAt: [40000] }), (t, run) => { run.restarts = 0; t.restarts = 0; })).toMatch(/restarts/);
            expect(judge(ride(), (t) => { for (let i = 0; i < t.x.length; i++) t.z[i] += 400; })).toMatch(/starts/);
        });

        test('bytes that are not a trace do not read', () => {
            const bytes = GhostTrace.pack(ride({ length: 300 }).trace);
            expect(() => GhostTrace.unpack(bytes.slice(0, bytes.length - 3))).toThrow();
            expect(() => GhostTrace.unpack(Uint8Array.from([1, 2, 3]))).toThrow();
            expect(() => GhostTrace.fromBase64('not base64!')).toThrow();
        });
    });
});
