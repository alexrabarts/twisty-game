// GhostTrace: a timed world ride kept as the bike's pose over time, for a ghost to ride it again (js/world/ghost.js).
//
// The pose is kept, not the inputs. The game is not deterministic (the traffic and the roadworks' wobble draw from
// Math.random, the bike is held while the land streams in, browsers differ in Math.sin and Math.exp), and the handling
// changes often: inputs played again would ride somewhere else.
//
// One sample every SAMPLE_MS of the ride clock: the drawn
// bike's place in the world's metres and its turn (yaw, pitch and roll in the bike group's own order, YXZ). The last
// sample is at the finish (`endMs`). A restart puts the bike down elsewhere: its first sample there starts a new run
// of samples, and the restart's own time on the ride clock is kept (`events`), so the race clock of every sample is
// known to the millisecond. From version 2 the ride clock is the race clock: a crash costs the time the rider is seen
// to spend picking the bike up (Vehicle.PICKUP), which the samples hold. A version 1 trace was recorded when a restart
// added 5 s to the race clock that the samples did not show (PENALTY_MS): it is still read, and its ghost stands where
// it was put down for those 5 s.
//
// Packed: centimetres and tenths of a degree, each channel as its second difference from the sample before (the first
// two of a run as the value and its first difference), zigzag varints, channel after channel. About 6 bytes a sample:
// 30 to 40 KB for 10 minutes.
//
// The same file is the server's (functions/lib/ghosttrace.js is a copy; tests/unit/ghost-trace.test.js fails when they
// differ), so the game and the server read a trace and judge it by one rule (validate).
(function (root) {
    const DEG = Math.PI / 180;

    const GhostTrace = {
        VERSION: 2,
        // The versions read, and the race clock's seconds a restart added in each (unseen: the ghost stands for them)
        PENALTY_MS: Object.freeze({ 1: 5000, 2: 0 }),
        SAMPLE_MS: 100,
        // The most a packed trace may be (bytes), and its text for the server (base64)
        MAX_BYTES: 72000,
        // Centimetres, and tenths of a degree
        POS_UNIT: 0.01,
        ANGLE_UNIT: 0.1 * DEG,
        // events[].kind
        CRASH: 1,
        RESTART: 2,
        MAGIC: [0x47, 0x54],

        // The rules validate() holds a trace to: m/s between two samples (FLOOR_SPEED of functions/lib/boards.js and
        // a little), metres of slack on each step (the centimetres and a frame's jitter), the most a restart may move
        // the bike, how near the first sample is to the start line (a bay lies beside the ride past it), how near the
        // bike is to a timing line at the time it was passed there (the road's half width and the station's reach,
        // WorldRun.STATION_REACH_M, and a frame at speed), and how far the trace's clock may be from the run's
        RULE: Object.freeze({ maxSpeed: 85, stepSlackM: 0.5, restartMostM: 3000, startReachM: 250, gateReachM: 30, roamReachM: 120, clockMs: 50 }),

        // A new trace: `meta` {boardId, rider, bike}
        create(meta = {}) {
            return {
                version: GhostTrace.VERSION,
                boardId: String(meta.boardId || ''),
                rider: String(meta.rider || ''),
                bike: String(meta.bike || ''),
                timeMs: 0,
                endMs: 0,
                restarts: 0,
                gates: [],
                events: [],
                x: [], y: [], z: [], yaw: [], pitch: [], roll: []
            };
        },

        count(trace) { return trace.x.length; },

        // The ride-clock time of sample i (ms): every SAMPLE_MS, the last one at the finish
        sampleMs(trace, i) {
            const n = trace.x.length;
            return i >= n - 1 ? trace.endMs : i * GhostTrace.SAMPLE_MS;
        },

        // How many samples a trace that ends at endMs holds: one every SAMPLE_MS from 0, and the finish
        expectedCount(endMs) {
            return Math.floor(endMs / GhostTrace.SAMPLE_MS) + 2;
        },

        // The restarts in order, each {i, ms}: i is the first sample after it
        restarts(trace) {
            return trace.events.filter(e => e.kind === GhostTrace.RESTART);
        },

        // The race clock's ms a restart added when this trace was recorded (PENALTY_MS by its version)
        penaltyOf(trace) {
            const ms = GhostTrace.PENALTY_MS[trace.version || GhostTrace.VERSION];
            if (ms === undefined) throw new Error(`ghost trace: version ${trace.version} is not read`);
            return ms;
        },

        // The race clock at ride-clock time `ms`: every restart before it adds its penalty (none from version 2)
        raceMs(trace, ms, penaltyMs = GhostTrace.penaltyOf(trace)) {
            let race = ms;
            for (const r of GhostTrace.restarts(trace)) if (r.ms <= ms) race += penaltyMs;
            return race;
        },

        // The ride-clock time at race-clock time `race`. While a restart's penalty runs on the race clock the ghost
        // stands where it was put down (a version 1 trace; from version 2 the two clocks are one)
        rideMs(trace, race, penaltyMs = GhostTrace.penaltyOf(trace)) {
            let paid = 0;
            for (const r of GhostTrace.restarts(trace)) {
                if (race < r.ms + paid) return race - paid;
                if (race < r.ms + paid + penaltyMs) return r.ms;
                paid += penaltyMs;
            }
            return race - paid;
        },

        // Whether samples i and i + 1 are in one run (no restart between them)
        joined(trace, i) {
            for (const e of trace.events) if (e.kind === GhostTrace.RESTART && e.i === i + 1) return false;
            return true;
        },

        // The pose at ride-clock time `ms` into `out` {x, y, z, yaw, pitch, roll, speed}: a Hermite curve through the
        // places (the tangents from the samples either side, in one run), the angles straight between their samples
        // (the game turns them into quaternions and slerps: GhostRider). Before a restart the bike stays where it lay,
        // and from the restart's time it stands where it was put down
        pose(trace, ms, out = {}) {
            const n = trace.x.length;
            if (n === 0) return null;
            const step = GhostTrace.SAMPLE_MS;
            let i = Math.max(0, Math.min(n - 1, Math.floor(ms / step)));
            if (i >= n - 1) i = n - 1;
            if (i === n - 1 || !GhostTrace.joined(trace, i)) {
                // (the last sample, or the gap of a restart: the restart's time chooses the side)
                let at = i;
                if (i < n - 1) {
                    const r = trace.events.find(e => e.kind === GhostTrace.RESTART && e.i === i + 1);
                    if (r && ms >= r.ms) at = i + 1;
                }
                return GhostTrace.copy(trace, at, out, 0);
            }
            const t0 = GhostTrace.sampleMs(trace, i), t1 = GhostTrace.sampleMs(trace, i + 1);
            const span = t1 - t0;
            const f = span > 0 ? Math.max(0, Math.min(1, (ms - t0) / span)) : 0;
            const before = i > 0 && GhostTrace.joined(trace, i - 1) ? i - 1 : i;
            const after = i + 2 < n && GhostTrace.joined(trace, i + 1) ? i + 2 : i + 1;
            const h = (key) => {
                const a = trace[key];
                const p0 = a[i], p1 = a[i + 1];
                // Catmull-Rom tangents over each sample's own spacing
                const m0 = (a[i + 1] - a[before]) / Math.max(1, GhostTrace.sampleMs(trace, i + 1) - GhostTrace.sampleMs(trace, before)) * span;
                const m1 = (a[after] - a[i]) / Math.max(1, GhostTrace.sampleMs(trace, after) - GhostTrace.sampleMs(trace, i)) * span;
                const f2 = f * f, f3 = f2 * f;
                return (2 * f3 - 3 * f2 + 1) * p0 + (f3 - 2 * f2 + f) * m0 + (-2 * f3 + 3 * f2) * p1 + (f3 - f2) * m1;
            };
            out.x = h('x');
            out.y = h('y');
            out.z = h('z');
            for (const key of ['yaw', 'pitch', 'roll']) out[key] = trace[key][i] + (trace[key][i + 1] - trace[key][i]) * f;
            out.speed = span > 0 ? Math.hypot(trace.x[i + 1] - trace.x[i], trace.z[i + 1] - trace.z[i]) / (span / 1000) : 0;
            out.i = i;
            out.f = f;
            return out;
        },

        copy(trace, i, out, speed) {
            out.x = trace.x[i];
            out.y = trace.y[i];
            out.z = trace.z[i];
            out.yaw = trace.yaw[i];
            out.pitch = trace.pitch[i];
            out.roll = trace.roll[i];
            out.speed = speed;
            out.i = i;
            out.f = 0;
            return out;
        },

        // An angle carried on from `last` without a jump of a whole turn (the yaw of a ride round many hairpins)
        unwrap(angle, last) {
            if (!Number.isFinite(last)) return angle;
            return last + Math.atan2(Math.sin(angle - last), Math.cos(angle - last));
        },

        // The packed bytes of a trace
        pack(trace) {
            const out = [];
            const byte = b => out.push(b & 0xff);
            // Unsigned varint by arithmetic, not bit operators: a centimetre count passes 2^31 nowhere, but its zigzag
            // may near it
            const uint = (v) => {
                if (!Number.isSafeInteger(v) || v < 0) throw new Error(`ghost trace: ${v} is not a whole number`);
                while (v >= 128) {
                    byte((v % 128) + 128);
                    v = Math.floor(v / 128);
                }
                byte(v);
            };
            const int = v => uint(v >= 0 ? v * 2 : -v * 2 - 1);
            const text = (s) => {
                const bytes = GhostTrace.utf8(s);
                if (bytes.length > 255) throw new Error('ghost trace: a name is too long');
                byte(bytes.length);
                bytes.forEach(byte);
            };
            GhostTrace.MAGIC.forEach(byte);
            byte(trace.version || GhostTrace.VERSION);
            text(trace.boardId);
            text(trace.rider);
            text(trace.bike);
            uint(Math.round(trace.timeMs));
            uint(Math.round(trace.endMs));
            uint(trace.restarts);
            uint(trace.gates.length);
            let last = 0;
            for (const g of trace.gates) {
                int(Math.round(g) - last);
                last = Math.round(g);
            }
            const n = trace.x.length;
            uint(n);
            uint(trace.events.length);
            let lastI = 0, lastMs = 0;
            for (const e of trace.events) {
                byte(e.kind);
                int(e.i - lastI);
                int(Math.round(e.ms) - lastMs);
                lastI = e.i;
                lastMs = Math.round(e.ms);
            }
            const breaks = new Set(GhostTrace.restarts(trace).map(e => e.i));
            for (const [key, unit] of GhostTrace.CHANNELS) {
                const a = trace[key];
                let p1 = 0, p2 = 0, run = 0;
                for (let i = 0; i < n; i++) {
                    if (breaks.has(i)) run = 0;
                    const q = Math.round(a[i] / unit);
                    int(run === 0 ? q : run === 1 ? q - p1 : q - 2 * p1 + p2);
                    p2 = p1;
                    p1 = q;
                    run++;
                }
            }
            return Uint8Array.from(out);
        },

        // A trace from packed bytes. Throws on bytes that are not one
        unpack(bytes) {
            const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
            let at = 0;
            const byte = () => {
                if (at >= b.length) throw new Error('ghost trace: the bytes end early');
                return b[at++];
            };
            const uint = () => {
                let v = 0, scale = 1;
                for (let k = 0; k < 8; k++) {
                    const c = byte();
                    v += (c % 128) * scale;
                    if (c < 128) return v;
                    scale *= 128;
                }
                throw new Error('ghost trace: a number is too long');
            };
            const int = () => {
                const z = uint();
                return z % 2 === 0 ? z / 2 : -(z + 1) / 2;
            };
            const text = () => {
                const length = byte();
                const part = [];
                for (let k = 0; k < length; k++) part.push(byte());
                return GhostTrace.fromUtf8(part);
            };
            if (byte() !== GhostTrace.MAGIC[0] || byte() !== GhostTrace.MAGIC[1]) throw new Error('ghost trace: not a trace');
            const version = byte();
            if (GhostTrace.PENALTY_MS[version] === undefined) throw new Error(`ghost trace: version ${version} is not read`);
            const trace = GhostTrace.create({ boardId: text(), rider: text(), bike: text() });
            trace.version = version;
            trace.timeMs = uint();
            trace.endMs = uint();
            trace.restarts = uint();
            const gates = uint();
            if (gates > 1000) throw new Error('ghost trace: too many gates');
            let last = 0;
            for (let k = 0; k < gates; k++) {
                last += int();
                trace.gates.push(last);
            }
            const n = uint();
            // (a sample takes a byte a channel at the least: the count cannot pass what the bytes hold)
            if (n > b.length) throw new Error('ghost trace: more samples than bytes');
            const events = uint();
            if (events > n + 1) throw new Error('ghost trace: more events than samples');
            let lastI = 0, lastMs = 0;
            for (let k = 0; k < events; k++) {
                const kind = byte();
                lastI += int();
                lastMs += int();
                trace.events.push({ kind, i: lastI, ms: lastMs });
            }
            const breaks = new Set(GhostTrace.restarts(trace).map(e => e.i));
            for (const [key, unit] of GhostTrace.CHANNELS) {
                const a = trace[key];
                let p1 = 0, p2 = 0, run = 0;
                for (let i = 0; i < n; i++) {
                    if (breaks.has(i)) run = 0;
                    const d = int();
                    const q = run === 0 ? d : run === 1 ? p1 + d : d + 2 * p1 - p2;
                    a.push(q * unit);
                    p2 = p1;
                    p1 = q;
                    run++;
                }
            }
            if (at !== b.length) throw new Error('ghost trace: bytes left over');
            return trace;
        },

        // A trace as it reads back from its own bytes (the centimetres and tenths of a degree)
        quantised(trace) {
            return GhostTrace.unpack(GhostTrace.pack(trace));
        },

        utf8(s) {
            if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(String(s)));
            return Array.from(Buffer.from(String(s), 'utf8'));
        },

        fromUtf8(bytes) {
            if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(Uint8Array.from(bytes));
            return Buffer.from(bytes).toString('utf8');
        },

        toBase64(bytes) {
            if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
            let s = '';
            for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
            return btoa(s);
        },

        fromBase64(text) {
            if (typeof text !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) throw new Error('ghost trace: not base64');
            if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(text, 'base64'));
            const s = atob(text);
            const out = new Uint8Array(s.length);
            for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
            return out;
        },

        // Why a trace does not belong to a run, or null when it does. `run`: {boardId, finishTime, restarts,
        // checkpointTimes, bike}; the race clock's ms a restart added are the trace's version's (penaltyOf: none from
        // version 2, so a ride's time is the time its ghost is seen to ride); `course`: {start: [x, y, z], gates: [[x, y, z], ...], finish: [x, y, z]}, the
        // timing lines' places on the ride (functions/world-gates.json). The trace starts at the start (in a bay or on
        // the line), its clock is the run's, it is at each timing line at the time the run passed it, and the bike
        // never moves faster than a bike can except where it was put down after a restart
        validate(trace, run, course, rule = GhostTrace.RULE) {
            const n = trace.x.length;
            if (GhostTrace.PENALTY_MS[trace.version] === undefined) return `the trace's version ${trace.version} is not read`;
            const penalty = GhostTrace.penaltyOf(trace);
            if (trace.boardId !== run.boardId) return `the trace is of board ${trace.boardId}, the run of ${run.boardId}`;
            if (run.bike !== undefined && trace.bike !== run.bike) return `the trace is of bike ${trace.bike}, the run of ${run.bike}`;
            if (trace.timeMs !== run.finishTime) return `the trace's time ${trace.timeMs} ms is not the run's ${run.finishTime} ms`;
            if (trace.restarts !== run.restarts) return `the trace has ${trace.restarts} restarts, the run ${run.restarts}`;
            const restarts = GhostTrace.restarts(trace);
            if (restarts.length !== run.restarts) return `the trace records ${restarts.length} restarts, the run ${run.restarts}`;
            const times = run.checkpointTimes || [];
            if (trace.gates.length !== times.length || trace.gates.some((g, k) => g !== times[k])) return 'the trace\'s gate times are not the run\'s';
            if (!course || !Array.isArray(course.gates) || course.gates.length !== times.length) return 'no timing lines for this board';
            if (Math.abs(trace.endMs + penalty * run.restarts - run.finishTime) > rule.clockMs) return `the trace runs ${trace.endMs} ms and ${run.restarts} restarts, the run ${run.finishTime} ms`;
            if (n !== GhostTrace.expectedCount(trace.endMs)) return `the trace has ${n} samples, a ride of ${trace.endMs} ms has ${GhostTrace.expectedCount(trace.endMs)}`;
            for (const key of ['x', 'y', 'z', 'yaw', 'pitch', 'roll']) if (trace[key].some(v => !Number.isFinite(v))) return `the trace's ${key} is not a number`;
            let lastI = 0, lastMs = -1;
            for (const e of trace.events) {
                if (e.i < lastI || e.i > n - 1 || e.ms < lastMs || e.ms > trace.endMs) return 'the trace\'s events are out of order';
                if (e.kind === GhostTrace.RESTART && (e.i < 1 || e.ms > GhostTrace.sampleMs(trace, e.i) || e.ms < GhostTrace.sampleMs(trace, e.i - 1))) return 'a restart is not between its samples';
                lastI = e.i;
                lastMs = e.ms;
            }
            const far = (i, p) => Math.hypot(trace.x[i] - p[0], trace.z[i] - p[2]);
            if (far(0, course.start) > rule.startReachM) return `the trace starts ${far(0, course.start).toFixed(0)} m from the start`;
            for (let i = 0; i + 1 < n; i++) {
                const d = Math.hypot(trace.x[i + 1] - trace.x[i], trace.y[i + 1] - trace.y[i], trace.z[i + 1] - trace.z[i]);
                if (!GhostTrace.joined(trace, i)) {
                    if (d > rule.restartMostM) return `a restart moves the bike ${d.toFixed(0)} m`;
                    continue;
                }
                const dt = (GhostTrace.sampleMs(trace, i + 1) - GhostTrace.sampleMs(trace, i)) / 1000;
                if (d > rule.maxSpeed * dt + rule.stepSlackM) return `the bike moves ${d.toFixed(1)} m in ${dt.toFixed(2)} s at ${(GhostTrace.sampleMs(trace, i) / 1000).toFixed(1)} s`;
            }
            const at = {};
            // (a bike that goes where it likes, `run.roams`, may have left a timing line out: only its finish has a place, and
            // that is the line or the road past it)
            for (let k = 0; k < times.length && !run.roams; k++) {
                const ms = GhostTrace.rideMs(trace, times[k], penalty);
                GhostTrace.pose(trace, ms, at);
                const gate = course.gates[k];
                const d = Math.hypot(at.x - gate[0], at.z - gate[2]);
                if (d > rule.gateReachM) return `at gate ${k + 1}'s time the bike is ${d.toFixed(0)} m from it`;
            }
            if (far(n - 1, course.finish) > (run.roams ? rule.roamReachM : rule.gateReachM)) return `the trace ends ${far(n - 1, course.finish).toFixed(0)} m from the finish`;
            return null;
        },

        // Records a trace from a ride's frames on the ride clock (the race clock: a restart adds nothing to it). `pose` {x, y, z, yaw, pitch,
        // roll} is the drawn bike's. Each sample time is met by a straight line between the frames either side of
        // it; a restart (`restarted` on the first frame after it) starts a new run, and its time is the frame's
        Recorder: class {
            constructor(meta) {
                this.trace = GhostTrace.create(meta);
                this.next = 0;
                this.last = null;
                this.lastMs = 0;
                this.done = false;
                this.angles = { yaw: NaN, pitch: NaN, roll: NaN };
            }

            // One frame: the ride clock `ms`, the pose, and whether a restart came since the frame before
            step(ms, pose, restarted = false, crashed = false) {
                if (this.done || !Number.isFinite(ms)) return;
                const now = this.turned(pose);
                const trace = this.trace;
                // (an event's time: this frame's, but no later than the next sample, which is the first after it)
                const at = Math.max(Math.round(this.lastMs), Math.min(Math.round(ms), this.next));
                if (restarted && this.last) {
                    // The bike was put down elsewhere: the next sample is its first there
                    trace.events.push({ kind: GhostTrace.RESTART, i: trace.x.length, ms: at });
                    trace.restarts++;
                    this.last = null;
                }
                if (crashed && !this.wasCrashed) trace.events.push({ kind: GhostTrace.CRASH, i: trace.x.length, ms: at });
                this.wasCrashed = crashed;
                while (this.next <= ms) {
                    // (the first frame of a run stands for every sample time up to it)
                    const f = this.last && ms > this.lastMs ? (this.next - this.lastMs) / (ms - this.lastMs) : 1;
                    this.push(this.last ? GhostTrace.Recorder.mix(this.last, now, f) : now);
                    this.next += GhostTrace.SAMPLE_MS;
                }
                this.last = now;
                this.lastMs = ms;
            }

            // The finish at ride-clock time endMs: the last sample there. `run` {timeMs, gates}
            finish(endMs, pose, run = {}) {
                if (this.done) return this.trace;
                this.step(endMs, pose);
                const trace = this.trace;
                // (samples taken past the finish's own time, by a frame later than it, are not the ride's)
                const keep = Math.floor(endMs / GhostTrace.SAMPLE_MS) + 1;
                for (const key of ['x', 'y', 'z', 'yaw', 'pitch', 'roll']) trace[key].length = Math.min(trace[key].length, keep);
                this.push(this.turned(pose));
                trace.endMs = Math.round(endMs);
                trace.timeMs = Math.round(run.timeMs !== undefined ? run.timeMs : endMs);
                trace.gates = (run.gates || []).map(Math.round);
                trace.events = trace.events.filter(e => e.i < trace.x.length);
                this.done = true;
                return trace;
            }

            // The pose's angles carried on from the last sample's
            turned(pose) {
                const out = { x: pose.x, y: pose.y, z: pose.z };
                for (const key of ['yaw', 'pitch', 'roll']) {
                    out[key] = GhostTrace.unwrap(pose[key] || 0, this.angles[key]);
                    this.angles[key] = out[key];
                }
                return out;
            }

            push(p) {
                const trace = this.trace;
                for (const key of ['x', 'y', 'z', 'yaw', 'pitch', 'roll']) trace[key].push(p[key]);
            }

            static mix(a, b, f) {
                const out = {};
                for (const key of ['x', 'y', 'z', 'yaw', 'pitch', 'roll']) out[key] = a[key] + (b[key] - a[key]) * f;
                return out;
            }
        }
    };

    GhostTrace.CHANNELS = Object.freeze([
        ['x', GhostTrace.POS_UNIT], ['y', GhostTrace.POS_UNIT], ['z', GhostTrace.POS_UNIT],
        ['yaw', GhostTrace.ANGLE_UNIT], ['pitch', GhostTrace.ANGLE_UNIT], ['roll', GhostTrace.ANGLE_UNIT]
    ]);

    if (typeof module !== 'undefined' && module.exports) module.exports = GhostTrace;
    else root.GhostTrace = GhostTrace;
})(typeof globalThis !== 'undefined' ? globalThis : this);
