// One engine, sounded from its parts (.agent/system/sound.md). The page loads this file as an AudioWorklet module, so it
// runs on the audio thread and knows nothing of the page; a test or a tool runs the class by itself.
//
// Each cylinder fires at its own angle of the 720 degrees of a cycle. Its exhaust valve lets a pulse into its own pipe; the
// pulse runs down the pipe, meets the other cylinders' at the collector, sends a part of itself back up every pipe, and
// leaves through the silencer. Its intake valve draws a gulp through the runner and the airbox. The block ticks and knocks.
// Pitch, howl, burble and beat all come out of that: none of them is written down.
//
// A motor (Sound.MOTORS):
// `fire` the angle at which each cylinder fires; `cc` the whole engine; `idle` and `top` rpm;
// `pipes` which cylinders share a collector ([[0, 1], [2, 3]]: two pairs, each with a silencer of its own);
// `primary` and `tail` metres of pipe before and after the collector;
// `can` the frequency over which the silencer swallows (Hz), `open` 0 to 1 how much it lets past;
// `box` the airbox's own note (Hz), `runner` the metres of the intake runner, `induction` the intake's level;
// `rough` how much one firing differs from the next; `mech` the level of the valve gear; `diesel` 0 to 1 the knock;
// `pops` how readily unburnt fuel goes off in the pipe on a closed throttle;
// `deep` 0 to 1 how far it is a car: metres of pipe under a floor, silencers as big as a bike's engine and a body round it
// all leave the low end and take the edge that an open pipe beside a rider's knee has;
// `banks` how loud each silencer is to the ear (two banks that are not equal bring out the half orders: the growl of a six)
//
// A real engine is 30 dB louder flat out than at idle, more than a game's speakers or a rider's ears leave room for, and
// one engine is louder than the next. So the model rides its own level: LEVEL.share of the way (in dB) to LEVEL.rms, with
// LEVEL.s seconds of memory, short enough that a gear change still jumps
class EngineModel {
    constructor(rate, motor) {
        this.rate = rate;
        this.seed = 22222;
        this.set(motor);
    }

    set(motor) {
        const rate = this.rate, m = this.motor = motor, n = m.fire.length;
        // (hot gas: the speed of sound in it)
        const gas = 540;
        this.angle = 0;
        this.rpm = m.idle;
        this.load = 0;
        this.wander = 0;
        const line = metres => {
            const samples = Math.max(2, metres / gas * rate), size = Math.ceil(samples) + 2;
            return { down: new Float64Array(size), up: new Float64Array(size), size, whole: Math.floor(samples), part: samples - Math.floor(samples), at: 0 };
        };
        this.cylinders = m.fire.map((angle, i) => ({
            fire: angle, was: 0, charge: 0.3, spread: (m.levels ? m.levels[i] : 1), line: line(m.primary * (1 + (m.uneven || 0) * (i % 2 ? 1 : -1))), loss: 0, flow: 0
        }));
        this.groups = m.pipes.map(members => ({ members, line: line(m.tail), loss: 0, end: 0, was: 0, low1: 0, low2: 0, body: new Float64Array(Math.max(4, Math.round(0.34 / 380 * rate))), bodyAt: 0, bodyLow: 0, burst: 0, pop: 0 }));
        const size = m.cc / n;
        // A big cylinder empties more slowly, and moves more air
        this.width = 0.01 + 0.012 * Math.min(1.6, size / 400);
        this.push = Math.pow(size / 300, 0.35);
        this.box = EngineModel.band(rate, m.box, 1.6);
        this.runner = EngineModel.band(rate, 343 / (4 * m.runner), 3);
        this.tick = EngineModel.band(rate, 3100, 1.4);
        this.block = EngineModel.band(rate, m.diesel ? 1250 : 900, 1.1);
        // (the silencer's shell and the bodywork ring where the ear hears best: an engine at work has an edge there)
        const deep = this.deep = m.deep || 0;
        this.shell = EngineModel.band(rate, (1150 - 120 * Math.min(3, m.cc / 600)) * (1 - 0.62 * deep), 0.7);
        // (the boom of the body over the exhaust)
        this.hull = deep ? EngineModel.band(rate, 145, 0.8) : null;
        this.ring = 0;
        this.thump = 0;
        this.breath = 0;
        this.dc = 0;
        this.dcWas = 0;
        this.air1 = 0;
        this.air2 = 0;
        this.power = EngineModel.LEVEL.rms ** 2 / 16;
        this.gain = 0;
        this.out = 0;
    }

    // A two-pole resonance with its peak at 1
    static band(rate, hz, q) {
        const w = 2 * Math.PI * Math.min(hz, rate * 0.45) / rate, a = Math.sin(w) / (2 * q);
        return { b: a / (1 + a), a1: -2 * Math.cos(w) / (1 + a), a2: (1 - a) / (1 + a), x1: 0, x2: 0, y1: 0, y2: 0 };
    }

    static ringOf(f, x) {
        const y = f.b * (x - f.x2) - f.a1 * f.y1 - f.a2 * f.y2;
        f.x2 = f.x1; f.x1 = x; f.y2 = f.y1; f.y1 = y;
        return y;
    }

    random() {
        this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
        return this.seed / 2147483648 - 1;
    }

    // Fills `out` with the engine's next samples, its revs and load going evenly from where they were to `rpm` and `load`
    process(out, rpm, load) {
        const m = this.motor, rate = this.rate, n = out.length, cylinders = this.cylinders, groups = this.groups;
        const rpmStep = (rpm - this.rpm) / n, loadStep = (load - this.load) / n;
        const count = cylinders.length;
        // What does not change within a block
        const share = Math.min(1.1, Math.max(0, (rpm - m.idle) / (m.top - m.idle)));
        const cut = m.can * (0.5 + 1.5 * load + 0.8 * share);
        const low = 1 - Math.exp(-2 * Math.PI * cut / rate);
        // (an open pipe's end sounds by how fast its flow changes: +6 dB for each octave, level with the flow at 420 Hz)
        const deep = this.deep, change = rate / (2 * Math.PI * 420) * (1 - 0.72 * deep), flowing = 0.16 + 0.75 * deep;
        const air = 1 - Math.exp(-2 * Math.PI * (1500 + 1900 * load * (0.5 + m.open)) * (1 - 0.35 * deep) / rate);
        const steep = 0.4 + 2.2 * load;
        // Off the throttle at speed the fuel is cut: the engine only pumps, and now and then fuel left in the pipe goes off
        const overrun = load < 0.04 && share > 0.12;
        const slow = Math.min(1, m.idle / Math.max(300, rpm));
        const ripple = 0.16 * slow * slow / count;
        const width = this.width * (1.5 + 0.3 * share - 0.6 * load), breathe = 0.02 + 0.16 * load;
        const mech = m.mech * (0.1 + 0.25 * share);
        // (the idle hunts a little, as no governor is perfect)
        this.wander += (this.random() * 0.05 - this.wander) * Math.min(1, n / rate * 4);
        const hunt = 1 + this.wander * slow * m.rough * 4;
        const fall = Math.exp(-1 / (0.0016 * rate)), thumpFall = Math.exp(-1 / (0.0022 * rate));
        const popFall = Math.exp(-1 / (0.0085 * rate)), popRise = 1 - Math.exp(-1 / (0.001 * rate));
        const LEVEL = EngineModel.LEVEL;
        // (a car at idle is a murmur under its floor)
        const want = Math.pow(LEVEL.rms / Math.sqrt(this.power + 1e-6), LEVEL.share) * (1 - 0.3 * deep * slow * (1 - load));
        let level = this.gain, heard = 0;
        const levelStep = (want - level) / n;
        for (let i = 0; i < n; i++) {
            this.rpm += rpmStep;
            this.load += loadStep;
            // The crank runs ahead after a firing and drags over a compression, most at idle and with few cylinders
            let turn = 0;
            for (let c = 0; c < count; c++) {
                const at = (this.angle - cylinders[c].fire + 1440) % 720;
                turn += at < 180 ? 1 - at / 180 : at > 540 ? -(at - 540) / 180 : 0;
            }
            this.angle += this.rpm * 6 / rate * hunt * (1 + ripple * turn);
            if (this.angle >= 720) this.angle -= 720;
            let gulp = 0;
            const noise = this.random();
            this.breath += (noise - this.breath) * 0.35;
            for (let c = 0; c < count; c++) {
                const cylinder = cylinders[c], at = (this.angle - cylinder.fire + 1440) % 720;
                if (at < cylinder.was) {
                    // It fires: how much burns this time
                    const uneven = 1 + this.random() * m.rough * (0.35 + 0.65 * (1 - this.load));
                    cylinder.charge = (overrun ? 0.3 : 0.36 + 0.64 * this.load) * uneven * cylinder.spread;
                    this.thump += cylinder.charge * (0.5 + 1.8 * (m.diesel || 0));
                    this.ring += mech * 0.6;
                }
                // (a tick as each valve shuts)
                if ((cylinder.was < 372 && at >= 372) || (cylinder.was < 590 && at >= 590)) this.ring += mech * (0.7 + 0.3 * noise);
                cylinder.was = at;
                // Out: the hot charge bursts through the opening valve, then the piston pushes the rest
                let flow = 0, valve = 0.93;
                if (at > 128 && at < 372) {
                    const x = (at - 128) / 244, burst = x / width;
                    flow = this.push * (cylinder.charge * burst * Math.exp(1 - burst) + 0.11 * (0.3 + cylinder.charge) * Math.sin(Math.PI * x));
                    flow *= 1 + this.breath * breathe * 2.2;
                    valve = 0.93 - 0.4 * Math.sin(Math.PI * x);
                }
                cylinder.flow = flow;
                cylinder.valve = valve;
                if (at > 350 && at < 590) gulp += Math.sin(Math.PI * (at - 350) / 240) * (0.12 + 0.88 * this.load);
            }
            let sound = 0;
            for (let g = 0; g < groups.length; g++) {
                const group = groups[g], members = group.members, tail = group.line;
                // At the collector the pipes share one pressure
                const area = 1.7;
                const j = tail.at, t0 = (j - tail.whole + tail.size) % tail.size, t1 = (t0 - 1 + tail.size) % tail.size;
                const back = tail.up[t0] * (1 - tail.part) + tail.up[t1] * tail.part;
                let sum = back * area;
                for (let k = 0; k < members.length; k++) {
                    const cylinder = cylinders[members[k]], pipe = cylinder.line, a = pipe.at;
                    const r0 = (a - pipe.whole + pipe.size) % pipe.size, r1 = (r0 - 1 + pipe.size) % pipe.size;
                    cylinder.came = pipe.down[r0] * (1 - pipe.part) + pipe.down[r1] * pipe.part;
                    cylinder.home = pipe.up[r0] * (1 - pipe.part) + pipe.up[r1] * pipe.part;
                    sum += cylinder.came;
                }
                const pressure = 2 * sum / (members.length + area);
                for (let k = 0; k < members.length; k++) {
                    const cylinder = cylinders[members[k]], pipe = cylinder.line, a = pipe.at;
                    cylinder.loss += (cylinder.home - cylinder.loss) * 0.55;
                    pipe.down[a] = cylinder.flow + cylinder.loss * cylinder.valve;
                    pipe.up[a] = (pressure - cylinder.came) * 0.9;
                    pipe.at = a + 1 === pipe.size ? 0 : a + 1;
                }
                if (overrun && group.burst < 0.002 && this.random() > 1 - 2 * (m.pops || 0) * share * 26 / rate) group.burst = 0.1 + 0.22 * Math.abs(this.random());
                // (it swells for a millisecond and dies in ten)
                group.burst *= popFall;
                group.pop += (group.burst - group.pop) * popRise;
                // A strong pulse steepens on its way: that is the rasp of an open throttle
                let into = pressure - back + group.pop * (0.7 * this.breath + 0.3 * noise) * 1.6;
                into = Math.tanh(into * steep) / steep;
                tail.down[j] = into;
                const arrived = tail.down[t0] * (1 - tail.part) + tail.down[t1] * tail.part;
                group.loss += (arrived - group.loss) * 0.4;
                tail.up[j] = -0.62 * group.loss;
                tail.at = j + 1 === tail.size ? 0 : j + 1;
                // The silencer: what is over its limit is swallowed but for what it lets straight past, its body rings a
                // little, and the open air hears the change of the flow and not the flow
                const left = arrived - 0.62 * group.loss + this.breath * Math.abs(arrived) * breathe;
                group.low1 += (left - group.low1) * low;
                group.low2 += (group.low1 - group.low2) * low;
                const body = group.body, b = group.bodyAt;
                group.bodyLow += (body[b] - group.bodyLow) * 0.5;
                const past = m.open * (0.12 + 0.4 * this.load);
                const through = group.low2 * (1 - past) + left * past - group.bodyLow * 0.35;
                body[b] = through;
                group.bodyAt = b + 1 === body.length ? 0 : b + 1;
                sound += (through * flowing + (through - group.was) * change) * (m.banks ? m.banks[g] : 1);
                group.was = through;
            }
            // In: the runner's and the airbox's own notes, and the rush of the air
            const draw = gulp * (1 + this.breath * 0.9 * this.load);
            const intake = EngineModel.ringOf(this.box, draw) * 1.1 + EngineModel.ringOf(this.runner, draw) * 1.6;
            // The block: the valve gear's ticks and the knock of each firing
            this.ring *= fall;
            this.thump *= thumpFall;
            const metal = EngineModel.ringOf(this.tick, noise * this.ring) * 2.4 + EngineModel.ringOf(this.block, noise * this.thump) * (0.1 + 0.9 * (m.diesel || 0));
            const edge = EngineModel.ringOf(this.shell, sound) * (0.5 + 1.7 * this.load);
            const boom = this.hull ? EngineModel.ringOf(this.hull, sound) * deep * 1.5 : 0;
            const all = sound + boom + edge + intake * m.induction * (0.25 + 0.75 * this.load) + metal;
            // The bodywork and the helmet between the engine and the ear take the top; and no constant pressure in open air
            this.air1 += (all - this.air1) * air;
            this.air2 += (this.air1 - this.air2) * air;
            this.dc = this.air2 - this.dcWas + 0.9985 * this.dc;
            this.dcWas = this.air2;
            heard += this.dc * this.dc;
            level += levelStep;
            // (the last word is a soft limit: a pop is never a click at full scale)
            out[i] = Math.tanh(this.dc * level);
        }
        this.power += (heard / n - this.power) * (1 - Math.exp(-n / (LEVEL.s * rate)));
        this.rpm = rpm;
        this.load = load;
        this.gain = want;
        return out;
    }
}

EngineModel.LEVEL = Object.freeze({ rms: 0.115, share: 0.85, s: 0.15 });

if (typeof registerProcessor === 'function') {
    registerProcessor('engine-model', class extends AudioWorkletProcessor {
        static get parameterDescriptors() {
            return [{ name: 'rpm', defaultValue: 1200, minValue: 0, maxValue: 20000, automationRate: 'k-rate' }, { name: 'load', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }];
        }

        constructor(options) {
            super();
            this.model = null;
            this.on = false;
            // (the engines of the others run at half the rate, their top octave being lost in the distance)
            this.half = !!(options.processorOptions && options.processorOptions.half);
            this.held = 0;
            const take = data => {
                if (data.motor) this.model = new EngineModel(this.half ? sampleRate / 2 : sampleRate, data.motor);
                if ('on' in data) this.on = !!data.on;
            };
            if (options.processorOptions) take(options.processorOptions);
            this.port.onmessage = event => take(event.data);
        }

        // (one that nobody hears costs nothing)
        process(inputs, outputs, params) {
            const out = outputs[0][0];
            if (!this.model || !this.on || !out) return true;
            if (!this.half) {
                this.model.process(out, params.rpm[0], params.load[0]);
                return true;
            }
            const n = out.length / 2, some = this.some && this.some.length === n ? this.some : (this.some = new Float32Array(n));
            this.model.process(some, params.rpm[0], params.load[0]);
            for (let i = 0; i < n; i++) {
                out[2 * i] = (this.held + some[i]) / 2;
                out[2 * i + 1] = this.held = some[i];
            }
            return true;
        }
    });
}
if (typeof globalThis !== 'undefined' && typeof registerProcessor !== 'function') globalThis.EngineModel = EngineModel;
