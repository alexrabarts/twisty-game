// LeanTest: a blind test of a change to the handling, for one player in one browser (`?test=lean`). The change: when the
// bike is about to run off the road and the rider steers away from that edge, it leans faster, as if he turned harder.
//
// Two settings, called 1 and 2, one of them the plain bike. Which is which is drawn when the test starts and not said until
// the player asks for the result. The setting changes every BLOCK_M of the road and swaps from one ride to the next, so both
// settings get every part of a road. Counts are kept for each setting, in this browser only. A ride in the test submits no
// time: the bike is not the one the board's other times were ridden on.
class LeanTest {
    static get KEY() { return 'twistyLeanTest'; }
    static get OPEN_KEY() { return 'KeyJ'; }
    static get BLOCK_M() { return 1000; }
    static get ENOUGH() { return 20; }

    // The help itself (Vehicle.runningOff): `gain` is how much faster the bike leans at the most (3 is four times as fast), and
    // the bike's path is read `aheadS` ahead. A path that passes `clearM` inside the edge starts the help, and one `fullM`
    // further out has all of it
    static get RULE() { return Object.freeze({ gain: 3, aheadS: 1.6, stepS: 0.16, clearM: 0.6, fullM: 1.2 }); }

    // A close call (Vehicle.saveCall: full steering on the plain bike runs off too) starts at `asked`, and is lost when the bike is off the road or down within `withinS`
    static get SAVE() { return Object.freeze({ asked: 0.3, over: 0.05, withinS: 3 }); }

    static blank() { return { metres: 0, seconds: 0, asked: 0, lost: 0, off: 0, crashes: 0 }; }

    // The test kept in the store, or null. `search` starts it ('lean') or ends it ('off')
    static open(asked, store, random = Math.random) {
        const read = () => { try { return JSON.parse(store.getItem(LeanTest.KEY) || 'null'); } catch (error) { console.warn('Lean test: not read:', error); return null; } };
        if (asked === 'off') { try { store.removeItem(LeanTest.KEY); } catch (error) { console.warn('Lean test: not cleared:', error); } return null; }
        const kept = store ? read() : null;
        if (!kept && asked !== 'lean') return null;
        return new LeanTest(kept, store, random);
    }

    constructor(kept, store, random = Math.random) {
        this.store = store;
        this.random = random;
        // (counts of a help of another strength say nothing of this one)
        if (kept && kept.counts && kept.counts.length === 2 && kept.gain === LeanTest.RULE.gain) this.state = kept;
        else this.begin();
        this.setting = 0;
        this.clearRide();
    }

    // A new draw, with nothing counted
    begin() {
        this.state = { gain: LeanTest.RULE.gain, helped: this.random() < 0.5 ? 0 : 1, rides: 0, counts: [LeanTest.blank(), LeanTest.blank()], votes: [0, 0, 0], shown: false };
        this.save();
    }

    save() {
        try { if (this.store) this.store.setItem(LeanTest.KEY, JSON.stringify(this.state)); } catch (error) { console.warn('Lean test: not kept:', error); }
    }

    clearRide() { this.wasOff = false; this.wasDown = false; this.asking = null; this.block = null; }

    // A ride starts (a restart of the leg too)
    ride() {
        this.clearRide();
        this.state.rides++;
        this.save();
    }

    // The setting (0 or 1) of the road at s on this ride
    settingAt(s) { return (Math.floor(s / LeanTest.BLOCK_M) + this.state.rides) & 1; }

    get helps() { return this.setting === this.state.helped; }

    // Before the bike's step. The setting changes only with the bike near upright and in no trouble: a change in a bend
    // would be felt as a fault of the bike
    before(vehicle) {
        const at = vehicle.projection;
        if (at && Number.isFinite(at.s)) {
            const want = this.settingAt(at.s);
            if (this.block === null || want !== this.setting && !this.asking && Math.abs(vehicle.leanAngle) < 0.12) { this.setting = want; this.block = want; }
        }
        vehicle.saveLean = { ...LeanTest.RULE, on: this.helps };
    }

    // After it: what is counted. Trouble is read the same way in both settings
    after(vehicle, dt) {
        const count = this.state.counts[this.setting], save = LeanTest.SAVE, off = !!vehicle.runoff && !vehicle.crashed, down = !!vehicle.crashed;
        if (!down) { count.metres += Math.max(0, vehicle.speed) * dt; count.seconds += dt; }
        const share = vehicle.saveCall || 0;
        if (!this.asking && share >= save.asked && !off && !down) { this.asking = { count, t: 0 }; count.asked++; }
        if (off && !this.wasOff) count.off++;
        if (down && !this.wasDown) count.crashes++;
        if (this.asking) {
            this.asking.t += dt;
            if (off || down) { this.asking.count.lost++; this.asking = null; }
            else if (this.asking.t >= save.withinS || share < save.over && this.asking.t > 1) this.asking = null;
        }
        if (off !== this.wasOff || down !== this.wasDown) this.save();
        this.wasOff = off;
        this.wasDown = down;
    }

    // The player's choice: 0 or 1 for a setting, 2 for no difference
    vote(which) { this.state.votes[which]++; this.save(); }

    show() { this.state.shown = true; this.save(); }

    // Whether each setting has had close calls enough to compare
    enough() { return this.state.counts.every(c => c.asked >= LeanTest.ENOUGH); }

    // The result in rows: [what, setting 1, setting 2]
    rows() {
        const [a, b] = this.state.counts, per = (n, c) => c.metres > 100 ? (n / c.metres * 10000).toFixed(1) : '–';
        const saved = c => c.asked ? `${c.asked - c.lost} of ${c.asked}` : '–';
        return [
            ['Ridden', ...[a, b].map(c => `${(c.metres / 1000).toFixed(1)} km`)],
            ['Close calls saved', saved(a), saved(b)],
            ['Off the road, per 10 km', per(a.off, a), per(b.off, b)],
            ['Crashes, per 10 km', per(a.crashes, a), per(b.crashes, b)],
            ['Average speed', ...[a, b].map(c => c.seconds > 5 ? `${Math.round(c.metres / c.seconds * 2.23694)} mph` : '–')],
            ['Your votes', String(this.state.votes[0]), String(this.state.votes[1])]
        ];
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { LeanTest };
