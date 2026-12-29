// What the cameras of the big jumps and the crashes share (JumpCine, CrashCine): how far back all that belongs in the
// picture needs them, and the last word on where they stand (CineView.keep): the rider is always in the picture, with
// nothing between. In a tunnel or a gallery the camera stays in it; under the open sky it goes up until it sees over what
// stands in the way
class CineView {
    static get RULE() {
        return {
            // Of the picture's half height and half width, how far out the rider may be (the bars take some of the height)
            high: 0.6, wide: 0.82,
            // The way up is tried in steps of LIFT_DEG as far as MOST_DEG; the way round in a tunnel in steps of TURN_DEG
            liftDeg: 7, mostDeg: 77, turnDeg: 15,
            // In a tunnel: a way with this much room will do (m), and a way in use is left once it has less than `leastM`
            roomM: 6, leastM: 3.2,
            // Kept off the land, the walls and the roof (m); the way is read in steps of `stepM`, no more than `steps`
            clearM: 0.35, stepM: 0.7, steps: 36,
            // How fast it goes up and round (a second), and down again; how long a lower way must be free before it is taken
            upRate: 9, downRate: 2, waitS: 0.5,
            // Nearer than the shot asked for, it sees wider instead, up to this (degrees)
            mostFov: 80,
            // A house has no height of its own here: over this from the ground the way is free (m)
            houseM: 9
        };
    }

    // How far from `at` an eye that looks at it along (dx, dy, dz) must be to hold every one of `cast` ({x, y, z, r}) in
    // `tall` and `wide` (tangents of the half angles used)
    static need(cast, at, { dx, dy, dz }, tall, wide) {
        const far = Math.hypot(dx, dy, dz) || 1, flat = Math.hypot(dx, dz) || 1;
        let need = 0;
        for (const one of cast) {
            const x = one.x - at.x, y = one.y - at.y, z = one.z - at.z, deep = (x * dx + y * dy + z * dz) / far;
            const across = Math.abs(x * dz - z * dx) / flat, up = Math.abs(y * flat / far - (x * dx + z * dz) / flat * dy / far);
            need = Math.max(need, (across + one.r) / wide - deep, (up + Math.min(one.r, 1.4)) / tall - deep);
        }
        return need;
    }

    // The world as the camera meets it. `inside(at)`: whether a place is in a tunnel or a gallery; `shut(a, b, home,
    // inside)`: whether something stands between two places a step apart, for a rider at `home`
    static worldOf(env) {
        const clear = CineView.RULE.clearM, ground = (x, z) => env.ground.groundY(x, z, null);
        const roof = (x, z, y) => (env.tubeRoofY ? env.tubeRoofY(x, z, y) : Infinity);
        return {
            inside: at => Number.isFinite(roof(at.x, at.z, at.y)),
            shut: (a, b, home, inside) => {
                const land = ground(b.x, b.z), over = roof(b.x, b.z, home.y);
                if (inside && !Number.isFinite(over)) return true;
                if (b.y > over - clear) return true;
                if (Number.isFinite(land) && b.y < land + clear) return true;
                if (!inside && env.overheadY && b.y > env.overheadY(b.x, b.z, home.y) - clear) return true;
                const house = env.scenery && env.scenery.houseAt ? env.scenery.houseAt(b.x, b.z, clear) : null;
                if (house && b.y < (Number.isFinite(house.top) ? house.top + clear : (Number.isFinite(land) ? land : home.y) + CineView.RULE.houseM)) return true;
                return typeof DroneWorld !== 'undefined' && !!DroneWorld.hit(env, a, b, clear * 0.6);
            }
        };
    }

    constructor(world) {
        Object.assign(this, { world, lift: 0, turn: 0, share: 1, wantLift: 0, wantTurn: 0, freeS: 0, started: false });
    }

    // The share of the way from the rider out to `r` metres, round by `a` and up by `e` (radians), that is free
    free(home, a, e, r, inside) {
        const R = CineView.RULE, n = Math.max(2, Math.min(R.steps, Math.ceil(r / R.stepM))), flat = Math.cos(e) * r, up = Math.sin(e) * r;
        let from = home;
        for (let k = 1; k <= n; k++) {
            const f = k / n, to = { x: home.x + Math.sin(a) * flat * f, y: home.y + up * f, z: home.z + Math.cos(a) * flat * f };
            // (the first metre is the rider's own place: a wall leant against does not shut every way)
            if (f * r > 1 && this.world.shut(from, to, home, inside)) return (k - 1) / n;
            from = to;
        }
        return 1;
    }

    // One frame, after the shot has placed the camera. `home` the rider {x, y, z}, `look` what the shot looks at, `w` how
    // far the shot is in (0 to 1)
    keep(camera, home, look, w, dt) {
        const R = CineView.RULE, rad = Math.PI / 180, inside = this.world.inside(home);
        const ox = camera.position.x - home.x, oy = camera.position.y - home.y, oz = camera.position.z - home.z, r = Math.hypot(ox, oy, oz);
        if (!(r > 0.5)) return;
        const a = Math.atan2(ox, oz), e = Math.asin(Math.max(-1, Math.min(1, oy / r)));
        let share = 1;
        if (inside) {
            this.wantLift = 0;
            // (level with the tunnel, not up at its roof)
            const level = Math.max(-0.05, Math.min(0.22, e)), room = turn => this.free(home, a + turn, level, r, true);
            const enough = Math.min(1, R.roomM / r), least = Math.min(1, R.leastM / r);
            share = room(this.wantTurn);
            if (share < (this.wantTurn || this.started ? least : enough)) {
                let best = { turn: this.wantTurn, share };
                for (let deg = R.turnDeg; deg <= 180 && best.share < enough; deg += R.turnDeg) for (const side of [1, -1]) {
                    const turn = side * deg * rad, s = room(turn);
                    if (s > best.share) best = { turn, share: s };
                    if (best.share >= enough) break;
                }
                this.wantTurn = best.turn;
                share = best.share;
            }
            this.level = level - e;
        } else {
            this.wantTurn = 0;
            this.level = 0;
            const most = R.mostDeg * rad, at = lift => this.free(home, a, Math.min(most, e + lift), r, false);
            let best = null;
            for (let deg = 0; best === null && (deg === 0 || e + (deg - R.liftDeg) * rad < most); deg += R.liftDeg) if (at(deg * rad) >= 1) best = deg * rad;
            if (best === null) { share = at(this.wantLift); this.freeS = 0; }
            else if (best >= this.wantLift) { this.wantLift = best; this.freeS = 0; }
            else {
                // (down again only once the lower way has been free for a while: a row of trees passes one by one)
                this.freeS += dt;
                if (this.freeS > R.waitS || at(this.wantLift) < 1) { this.wantLift = best; this.freeS = 0; }
            }
        }
        const go = (from, to, rate) => from + (to - from) * (1 - Math.exp(-dt * rate));
        this.lift = go(this.lift, this.wantLift, this.wantLift > this.lift ? R.upRate : R.downRate);
        const round = Math.atan2(Math.sin(this.wantTurn - this.turn), Math.cos(this.wantTurn - this.turn));
        this.turn = go(this.turn, this.turn + round, R.upRate);
        // (what is in the way is never looked at through: in at once, out slowly)
        const near = Math.max(Math.min(1, 1.6 / r), share * (share < 1 ? 0.92 : 1));
        this.share = near < this.share ? near : go(this.share, near, R.downRate);
        this.started = true;
        const moved = Math.abs(this.lift) > 1e-3 || Math.abs(this.turn) > 1e-3 || this.share < 0.999 || inside;
        if (moved) {
            const up = Math.min(R.mostDeg * rad, e + this.lift + (this.level || 0)), out = r * this.share, round = a + this.turn;
            camera.position.set(home.x + Math.sin(round) * Math.cos(up) * out, home.y + Math.sin(up) * out, home.z + Math.cos(round) * Math.cos(up) * out);
            this.aim(camera, look, w);
            if (this.share < 0.999) {
                const wide = Math.atan(Math.tan(camera.fov * rad / 2) / this.share) * 2 / rad;
                camera.fov += (Math.max(camera.fov, Math.min(R.mostFov, wide)) - camera.fov) * w;
                camera.updateProjectionMatrix();
            }
        }
        // The rider in the picture, whatever else must leave it
        for (let k = 1; k <= 5 && !this.shows(camera, home); k++) this.aim(camera, home, k / 5);
        camera.updateMatrixWorld();
    }

    aim(camera, at, share) {
        const was = (this.was || (this.was = new THREE.Quaternion())).copy(camera.quaternion), to = this.to || (this.to = new THREE.Quaternion());
        camera.up.set(0, 1, 0);
        camera.lookAt(at.x, at.y, at.z);
        to.copy(camera.quaternion);
        camera.quaternion.copy(was).slerp(to, share);
    }

    shows(camera, at) {
        const p = (this.p || (this.p = new THREE.Vector3())).set(at.x - camera.position.x, at.y - camera.position.y, at.z - camera.position.z);
        p.applyQuaternion((this.back || (this.back = new THREE.Quaternion())).copy(camera.quaternion).conjugate());
        const t = Math.tan(camera.fov * Math.PI / 360);
        return p.z < 0 && Math.abs(p.y / -p.z) <= t * CineView.RULE.high && Math.abs(p.x / -p.z) <= t * camera.aspect * CineView.RULE.wide;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { CineView };
