// A big jump as a film shows it (Game.stepJumpCine): the world runs slow while the bike is in the air, the camera swings
// round to its side and low, and two black bars come in. It goes back as the bike flies, so the place it took off from
// stays in the picture with it; all of it is back before the wheels are down, so the landing is
// ridden from the chase camera at full speed. The race clock runs with the world (Game.startTime moves on by the time
// the slowing takes), so a jump costs a rider no time and wins none
class JumpCine {
    // BIG_M: how high over the ground under it a flight must rise to be one (the owner, 2026-12-28: "any time we do a
    // big jump (measure distance off ground?)"), and LEAST_S how much of it must be left. The world's pace is what
    // makes the rest of the flight last SHOW_S, between SLOWEST and FASTEST. IN_S and OUT_S: how long the camera takes
    // to the side and back, by the clock on the wall; BACK_S: how long before the landing (the bike's time) it starts
    // back. The shot: AWAY_M off, from FROM_DEG to TO_DEG round from straight ahead of the bike, UP_M over it
    static get TUNING() {
        return { BIG_M: 1.2, TRAIL_M: 4, TRAIL_REST_S: 60, LEAST_S: 0.4, SHOW_S: 3.2, SLOWEST: 0.22, FASTEST: 0.6, IN_S: 0.45, OUT_S: 0.4, BACK_S: 0.16, AWAY_M: 5.6, FROM_DEG: 38, TO_DEG: 104, UP_M: -0.35, OVER_GROUND_M: 0.45, FOV: 46,
            // The bike is the middle of the picture, and the place it took off from is held in this share of its height
            // and width, from no further than MOST_M; the eye goes up by RISE of what it goes back
            HIGH: 0.7, WIDE: 0.9, MOST_M: 90, RISE: 0.12 };
    }

    // The flight ahead of a bike in the air: {s (seconds to the landing), most (its greatest height over the ground)}.
    // `ground(x, z)` the ground's height; no landing within `limit` seconds counts as one there
    static flight(v, ground, gravity = 9.81, limit = 6) {
        const sin = Math.sin(v.yawAngle), cos = Math.cos(v.yawAngle), step = 1 / 30;
        let y = v.position.y, vy = v.jumpVelocityY || 0, most = 0;
        for (let t = step; t <= limit; t += step) {
            vy -= gravity * step;
            y += vy * step;
            const under = ground(v.position.x + sin * v.speed * t, v.position.z + cos * v.speed * t);
            if (!Number.isFinite(under)) return { s: t, most };
            if (y <= under) return { s: t, most };
            most = Math.max(most, y - under);
        }
        return { s: limit, most };
    }

    // How high a flight of this bike must rise for its film. A mountain bicycle jumps all the time (the owner, 2027-01-01:
    // "don't go slow motion on every jump with the mtb as that will be a common occurrence"): only a great one, and none
    // within TRAIL_REST_S of the film before (`sinceS`)
    static bigFor(v, sinceS = Infinity) {
        const T = JumpCine.TUNING;
        if (!(v.pedals && v.pedals.roams)) return T.BIG_M;
        return sinceS < T.TRAIL_REST_S ? Infinity : T.TRAIL_M;
    }

    // The scene of a flight that is a big jump, else null. `clear(eye, at)`: whether nothing stands between; with no
    // side clear the shot is from the one the ground is lower on, and CineView takes it over or round what is there.
    // `bigM`: how high the flight must rise (bigFor)
    static begin(v, { ground, clear, bigM = JumpCine.TUNING.BIG_M }) {
        const T = JumpCine.TUNING, flight = JumpCine.flight(v, ground);
        const over = v.position.y - ground(v.position.x, v.position.z);
        if (!(Math.max(flight.most, over) >= bigM) || flight.s < T.LEAST_S) return null;
        return new JumpCine(v, flight, { ground, clear });
    }

    constructor(v, flight, { ground, clear }) {
        const T = JumpCine.TUNING;
        Object.assign(this, { flight, ground, t: 0, w: 0, rate: 1, down: false, done: false });
        // (it is judged a moment into the flight: where the wheels left the ground is that far behind)
        const gone = (v.airTime || 0) * (v.speed || 0), x = v.position.x - Math.sin(v.yawAngle) * gone, z = v.position.z - Math.cos(v.yawAngle) * gone, y0 = ground(x, z);
        this.off = { x, y: Number.isFinite(y0) ? Math.max(y0, v.position.y - 3) : v.position.y, z };
        this.pace = Math.max(T.SLOWEST, Math.min(T.FASTEST, flight.s / T.SHOW_S));
        // (the side the lower ground is on first: the bike stands against the hill or the sky, and the eye is free)
        const y = side => { const e = this.eyeAt(v, side, 0.5); return ground(e.x, e.z); };
        const sides = y(1) <= y(-1) ? [1, -1] : [-1, 1];
        this.side = sides.find(side => [0, 0.5, 1].every(u => { const e = this.eyeAt(v, side, u); return e.y - v.position.y < 3 && clear(e, v.position); })) || sides[0];
    }

    // The eye at share `u` of the shot, on the bike's right (1) or left (-1)
    eyeAt(v, side, u) {
        const T = JumpCine.TUNING, deg = T.FROM_DEG + (T.TO_DEG - T.FROM_DEG) * u, a = v.yawAngle - side * deg * Math.PI / 180;
        const x = v.position.x + Math.sin(a) * T.AWAY_M, z = v.position.z + Math.cos(a) * T.AWAY_M, under = this.ground(x, z);
        return { x, z, y: Math.max(v.position.y + 0.6 + T.UP_M, Number.isFinite(under) ? under + T.OVER_GROUND_M : -Infinity) };
    }

    // One frame of `dt` seconds by the clock on the wall: the world's rate for the next one, and the shot's share `w`
    step(dt, v) {
        const T = JumpCine.TUNING;
        this.t += dt * this.rate;
        const left = v.isJumping && !v.crashed ? JumpCine.flight(v, this.ground).s : 0;
        if (left <= T.BACK_S) this.down = true;
        this.u = Math.min(1, this.t / Math.max(0.1, this.flight.s));
        const ease = 1 - Math.exp(-dt / 0.09);
        this.rate += ((this.down ? 1 : this.pace) - this.rate) * ease;
        this.w = Math.max(0, Math.min(1, this.w + (this.down ? -dt / T.OUT_S : dt / T.IN_S)));
        if (!v.isJumping || v.crashed) this.rate = 1;
        this.done = this.down && this.w <= 0 && !(v.isJumping && this.rate < 0.98);
    }

    // Where the shot stands and looks: at the rider (the owner, 2026-12-29: "keep the camera centered on the rider"), as
    // far off as the place the bike took off from needs to stay in the picture
    shot(v, aspect) {
        const T = JumpCine.TUNING, p = v.position, off = this.off, near = this.eyeAt(v, this.side, this.u);
        const mid = { x: p.x, y: p.y + 0.6, z: p.z };
        const dx = near.x - p.x, dz = near.z - p.z, flat = Math.hypot(dx, dz) || 1, half = Math.tan(T.FOV * Math.PI / 360);
        const cast = [{ x: p.x, y: p.y + 0.6, z: p.z, r: 1.3 }, { ...off, r: 0.8 }];
        const back = Math.max(T.AWAY_M, Math.min(T.MOST_M, CineView.need(cast, mid, { dx: -dx / flat, dy: -T.RISE, dz: -dz / flat }, half * T.HIGH, half * aspect * T.WIDE)));
        const x = mid.x + dx / flat * back, z = mid.z + dz / flat * back, under = this.ground(x, z);
        const y = Math.max(near.y + (back - T.AWAY_M) * T.RISE, Number.isFinite(under) ? under + T.OVER_GROUND_M : -Infinity);
        return { mid, eye: { x, y, z } };
    }

    // The camera, after the chase camera has placed it: round the bike to the shot's own place by the share w, never
    // through the bike (the angle, the distance and the height each go over)
    place(camera, v) {
        if (!this.w) return;
        const T = JumpCine.TUNING, w = this.w * this.w * (3 - 2 * this.w), at = v.renderPosition || v.position;
        const view = { position: at, yawAngle: v.yawAngle }, { eye, mid } = this.shot(view, camera.aspect);
        const from = { a: Math.atan2(camera.position.x - at.x, camera.position.z - at.z), r: Math.hypot(camera.position.x - at.x, camera.position.z - at.z), y: camera.position.y - at.y };
        const to = { a: Math.atan2(eye.x - at.x, eye.z - at.z), r: Math.hypot(eye.x - at.x, eye.z - at.z), y: eye.y - at.y };
        // (round by the shot's own side, whichever way is nearer)
        const turn = Math.atan2(Math.sin(to.a - from.a), Math.cos(to.a - from.a));
        const a = from.a + turn * w, r = from.r + (to.r - from.r) * w;
        const was = (this.was || (this.was = new THREE.Quaternion())).copy(camera.quaternion);
        camera.position.set(at.x + Math.sin(a) * r, at.y + from.y + (to.y - from.y) * w, at.z + Math.cos(a) * r);
        const under = this.ground(camera.position.x, camera.position.z);
        if (Number.isFinite(under)) camera.position.y = Math.max(camera.position.y, under + T.OVER_GROUND_M);
        camera.up.set(0, 1, 0);
        const aim = this.aim = { x: at.x + (mid.x - at.x) * w, y: at.y + 0.6 + (mid.y - at.y - 0.6) * w, z: at.z + (mid.z - at.z) * w };
        camera.lookAt(aim.x, aim.y, aim.z);
        const look = (this.look || (this.look = new THREE.Quaternion())).copy(camera.quaternion);
        camera.quaternion.copy(was).slerp(look, Math.min(1, w * 1.6));
        camera.fov += (T.FOV - camera.fov) * w;
        camera.updateProjectionMatrix();
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { JumpCine };
