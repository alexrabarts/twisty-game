// SideRide: a side road ridden in a timed ride, with no THREE and no DOM so the node harness runs it. The clock runs on,
// the camera follows the bike (WorldCamera.onTrack), a crash puts the rider back on that road, and Game.updateTrack
// asks these two:
//   - The edge of the map. The detailed land is the data's height tiles (manifest `tiles.height`); past them the far
//     land has no physics. Inside the land's outline by SOFT_M the bike is slowed as on deep grass; by HARD_M (or
//     outside it) it is put back where it last was on the road, turned round.
//   - Whether a side road that meets the ride again further on has cost what it skipped (`fair`): then the time still
//     counts. A road that is a short cut, or that goes past a timing line, keeps the ride going but no time.
class SideRide {
    static get RULE() { return Object.freeze({ softM: 150, hardM: 40, drag: 0.8, fairShare: 0.9 }); }

    // Metres past the ride's carriageway from which a side road is one: the paving of a junction is not
    static get PAST_M() { return 4; }

    // A bike that turns into a side road is on it from the turn: its heading this far (rad) off the ride's, and the place
    // aheadM on along its way on that road and off the ride. (From PAST_M on alone, the view looked back over the bike's
    // shoulder for two seconds in a sharp turn off, leg 2 km 2.6)
    static get TURN() { return Object.freeze({ rad: 0.7, aheadM: 6 }); }

    // Metres over or under the side road's surface the bike may be and still be on it: a road under a bridge is not
    static get LEVEL_M() { return 2; }

    // Metres off the ride's carriageway past which the bike's place on the ride is found again over the whole ride
    static get FAR_M() { return 20; }

    // `tiles`: the detailed land's tiles, [[tx, tz]] (WorldData.TILE_M square)
    constructor(tiles, tileM) {
        this.tileM = tileM;
        this.tiles = new Set((tiles || []).map(([tx, tz]) => `${tx},${tz}`));
    }

    // Metres from (x, z) to the nearest ground with no detailed land (0 on such ground): the 5 by 5 tiles round it
    edgeDistance(x, z) {
        const m = this.tileM, tx = Math.floor(x / m), tz = Math.floor(z / m);
        if (!this.tiles.has(`${tx},${tz}`)) return 0;
        let least = Infinity;
        for (let i = -2; i <= 2; i++) {
            for (let k = -2; k <= 2; k++) {
                if (this.tiles.has(`${tx + i},${tz + k}`)) continue;
                const x0 = (tx + i) * m, z0 = (tz + k) * m;
                const dx = Math.max(x0 - x, 0, x - (x0 + m)), dz = Math.max(z0 - z, 0, z - (z0 + m));
                least = Math.min(least, Math.hypot(dx, dz));
            }
        }
        return least;
    }

    // The zone at (x, z) ('in', 'soft' or 'hard') and the drag (1/s) the soft zone puts on the bike's speed: more the
    // nearer the hard line
    edge(x, z) {
        const R = SideRide.RULE, d = this.edgeDistance(x, z);
        const zone = d <= R.hardM ? 'hard' : d <= R.softM ? 'soft' : 'in';
        return { zone, drag: zone === 'soft' ? R.drag * (1 - (d - R.hardM) / (R.softM - R.hardM)) : 0, distance: d };
    }

    // Whether the ride skipped from `fromS` to `toS` was paid for by `riddenM` of side road, with no timing line on it.
    // `next` is the s of the next timing line
    static fair(fromS, toS, riddenM, next) {
        return riddenM >= (toS - fromS) * SideRide.RULE.fairShare && !(Number.isFinite(next) && next <= toS);
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { SideRide };
