// StuckWatch: knows a bike that is stuck. No THREE and no DOM, so the node harness runs it. A rider who asks for the
// throttle and gets nowhere is stuck, whatever holds the bike: a wall, a bank it slides back down, a ditch. The game puts
// the bike back on the road (Game.watchStuck), as the C key and the pause panel's button do
class StuckWatch {
    static get RULE() {
        // The throttle asked for this long (s) with the bike still within nearM of where that began. A brake over
        // brakeMost with it is a burnout, and a gap in the throttle up to gapS does not start the clock again
        return Object.freeze({ afterS: 3, nearM: 2.5, throttle: 0.4, brakeMost: 0.2, gapS: 0.6 });
    }

    constructor() { this.reset(); }

    reset() {
        this.at = null;
        this.s = 0;
        this.gap = 0;
    }

    // One physics step. `free`: the bike is the rider's to move (not crashed, held or flown over). True once when stuck
    step(place, throttle, brake, free, dt) {
        const rule = StuckWatch.RULE;
        if (!free || brake > rule.brakeMost) { this.reset(); return false; }
        if (!this.at || Math.hypot(place.x - this.at.x, place.y - this.at.y, place.z - this.at.z) > rule.nearM) {
            this.at = { x: place.x, y: place.y, z: place.z };
            this.s = 0;
        }
        if (throttle < rule.throttle) {
            this.gap += dt;
            if (this.gap > rule.gapS) this.s = 0;
            return false;
        }
        this.gap = 0;
        this.s += dt;
        if (this.s < rule.afterS) return false;
        this.reset();
        return true;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { StuckWatch };
