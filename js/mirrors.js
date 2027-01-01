// The wing mirrors of the cars and the bikes. The owner: "allow wing mirrors to break off in a crash and make sure the
// collision box changes as a result".
//
//   box     a mirror stands out past a car's body, so it has a box of its own beside the body's (SPOTS, as the models have
//           them). The bike's bar can meet it with the body still clear: that is a clip, no crash
//   clip    at foldMs or more it breaks off, the bike's own on that side too from ownMs, and the bike wobbles and loses a
//           little pace. Slower, it folds in and nothing is lost
//   gone    a mirror that is off has no box: the same pass again touches nothing. In a crash one breaks where the hit is, or
//           under a bike that slides on it, and the bike's outline is made again without it (Wreck, Tumble.hull)
//   back    with the rest of the damage, when the road is clear after a crash, and on a restart
class Mirrors {
    static get RULE() {
        return { foldMs: 4, ownMs: 9, keep: 0.97, wobble: 0.16, fullMs: 28, headM: 1.75, keepS: 12, most: 10 };
    }

    // The mirror of each kind: how far out its near and its far end are, the heights it spans over the road and how far
    // ahead of the car's middle it is (m)
    static get SPOTS() {
        return Mirrors.spots || (Mirrors.spots = Object.freeze({
            hatchback: Object.freeze({ x: [0.9, 1.02], y: [0.96, 1.07], z: [0.76, 0.88] }),
            estate: Object.freeze({ x: [0.9, 1.02], y: [0.96, 1.07], z: [0.76, 0.88] }),
            van: Object.freeze({ x: [0.92, 1.03], y: [1.08, 1.3], z: [0.94, 1.06] }),
            sports: Object.freeze({ x: [0.94, 1.07], y: [0.91, 1], z: [0.3, 0.45] }),
            camper: Object.freeze({ x: [1.15, 1.36], y: [1.36, 1.82], z: [2.74, 2.86] }),
            coupe90: Object.freeze({ x: [0.83, 0.92], y: [0.93, 1.04], z: [0.35, 0.47] }),
            coupe00: Object.freeze({ x: [0.88, 0.94], y: [0.92, 1.04], z: [0.4, 0.46] }),
            saloon00: Object.freeze({ x: [0.87, 0.96], y: [0.89, 1.01], z: [0.52, 0.62] }),
            saloon05: Object.freeze({ x: [0.89, 0.96], y: [0.94, 1.06], z: [0.41, 0.47] }),
            tourer05: Object.freeze({ x: [0.89, 0.96], y: [0.94, 1.06], z: [0.41, 0.47] }),
            saloon12: Object.freeze({ x: [0.9, 0.98], y: [0.93, 1.05], z: [0.41, 0.47] }),
            tourer12: Object.freeze({ x: [0.9, 0.98], y: [0.93, 1.05], z: [0.41, 0.47] }),
            hatch05: Object.freeze({ x: [0.88, 0.98], y: [0.96, 1.08], z: [0.63, 0.75] }),
            popup: Object.freeze({ x: [0.84, 0.9], y: [0.8, 0.9], z: [-0.01, 0.06] }),
            roadster: Object.freeze({ x: [0.87, 0.94], y: [0.83, 0.94], z: [-0.02, 0.04] }),
            longnose: Object.freeze({ x: [0.88, 0.92], y: [0.85, 0.92], z: [0.04, 0.1] }),
            highrev: Object.freeze({ x: [0.87, 0.93], y: [0.88, 0.98], z: [0.02, 0.08] }),
            flatsix: Object.freeze({ x: [0.9, 0.95], y: [0.93, 1.0], z: [0.22, 0.28] }),
            flatsix96: Object.freeze({ x: [0.88, 0.95], y: [0.91, 1.02], z: [0.22, 0.28] }),
            flatsix84: Object.freeze({ x: [0.82, 0.9], y: [0.91, 1.0], z: [0.22, 0.28] }),
            midlight: Object.freeze({ x: [0.86, 0.93], y: [0.75, 0.85], z: [0.25, 0.31] }),
            tiny: Object.freeze({ x: [0.69, 0.74], y: [0.89, 0.97], z: [0.31, 0.37] }),
            bubble: Object.freeze({ x: [0.82, 0.92], y: [1.01, 1.13], z: [0.47, 0.59] }),
            crossover: Object.freeze({ x: [0.95, 1.05], y: [1.09, 1.23], z: [0.44, 0.54] }),
            offroader: Object.freeze({ x: [0.89, 1.0], y: [1.31, 1.53], z: [0.63, 0.75] }),
            // (over a rider's head)
            coach: Object.freeze({ x: [1.28, 1.52], y: [2.51, 2.97], z: [6.55, 6.64] })
        }));
    }

    static gone(group, side) {
        const gone = group.userData.mirrorsGone;
        return !!(gone && gone[side]);
    }

    static lose(group, side) {
        (group.userData.mirrorsGone || (group.userData.mirrorsGone = {}))[side] = true;
    }

    // The box of a car's mirror on its left (side 1) or its right (-1), as Traffic.box's; null when it is off, the kind has
    // none, or it is over a rider's head
    static boxOf(kind, group, side, out = {}) {
        const spot = Mirrors.SPOTS[kind];
        if (!spot || spot.y[0] > Mirrors.RULE.headM || Mirrors.gone(group, side)) return null;
        const yaw = group.rotation.y, sin = Math.sin(yaw), cos = Math.cos(yaw), x = side * (spot.x[0] + spot.x[1]) / 2, z = (spot.z[0] + spot.z[1]) / 2;
        out.x = group.position.x + cos * x + sin * z;
        out.z = group.position.z - sin * x + cos * z;
        out.yaw = yaw;
        out.halfLength = (spot.z[1] - spot.z[0]) / 2;
        out.halfWidth = (spot.x[1] - spot.x[0]) / 2;
        return out;
    }

    // The player's bike (its box, Traffic.playerBox) against the mirrors of a car whose body it clears: {car, side, own,
    // pace} where one was met, `own` the bike's own side; null where none was
    static clip(car, player, box) {
        const group = car.carGroup, R = Mirrors.RULE;
        if (!group || !group.visible || Math.abs(player.position.y - (group.position.y - 0.32)) > 0.5) return null;
        for (const side of [1, -1]) {
            const mirror = Mirrors.boxOf(car.kind, group, side, Mirrors.sample || (Mirrors.sample = {}));
            if (!mirror || !(Traffic.overlap(box, mirror) > 0)) continue;
            const yaw = player.yawAngle, sin = Math.sin(yaw), cos = Math.cos(yaw), way = group.rotation.y, pace = car.currentSpeed || 0;
            const closing = Math.hypot(sin * player.speed - Math.sin(way) * pace, cos * player.speed - Math.cos(way) * pace);
            if (closing < R.foldMs) return null;
            Mirrors.lose(group, side);
            const own = (mirror.x - player.position.x) * cos - (mirror.z - player.position.z) * sin >= 0 ? 1 : -1;
            player.speed *= R.keep;
            player.contactWobble = (player.contactWobble || 0) - own * R.wobble * Math.min(1, closing / R.fullMs);
            return { car, side, own, pace: closing };
        }
        return null;
    }
}

// The parts of a clip, on their way to the road without a wreck (Wreck.Scene.fly has the rules)
class LooseParts {
    constructor(scene, ground) {
        Object.assign(this, { scene, ground, list: [], t: 0 });
    }

    add(mesh, v) {
        const r = Math.random;
        this.scene.add(mesh);
        this.list.push({ mesh, half: Math.max(0.02, mesh.userData.size * 0.16), v, axis: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), spin: 5 + r() * 12, still: false, t: this.t });
        if (this.list.length > Mirrors.RULE.most) this.drop(this.list.shift());
    }

    step(dt) {
        this.t += dt;
        for (const one of this.list) if (!one.still) Wreck.Scene.prototype.fly.call(this, one, one.mesh.position, one.half, dt);
        while (this.list.length && this.t - this.list[0].t > Mirrors.RULE.keepS) this.drop(this.list.shift());
    }

    drop(one) {
        one.mesh.removeFromParent();
        one.mesh.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
    }

    clear() {
        for (const one of this.list.splice(0)) this.drop(one);
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { Mirrors, LooseParts };
