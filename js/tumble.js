// A crashed bike as a solid thing on the road (Wreck): it has weight, it turns about its own middle, and what is lowest on
// its drawn model carries it. Nothing of it may go under the ground: every step it is lifted by what is too deep.
const Tumble = (() => {
    const RULE = {
        gravity: 9.81,
        // The middle of the weight over the tyres' foot (m), and how the weight lies about it: the turning radius squared
        // nose over tail, round, and over its side (m2)
        middleM: 0.52, about: [0.3, 0.27, 0.09],
        // On the road: how much of a knock comes back, the grip of metal on it, and of a wheel that rolls
        bounce: 0.12, grip: 0.9, roll: 0.03,
        // The turning dies by this a second in the air, and by the second on the ground
        dieS: [0.25, 2.2],
        // A light thing (`light`, a bicycle): the air on it (a metre: half the air's weight x its area / its own), and what it
        // loses a second to what it catches in while it touches the ground
        light: { air: 0.017, catchS: 3 },
        // At a front-on hit the rear comes up at no more than this (rad/s): the weight then rises to under the point where
        // it would go over the front wheel, and it drops back
        noseRad: 2.3, noseShare: 0.13, frontM: 0.68, stepS: 1 / 120, passes: 5, skinM: 0.006, climbM: 0.01,
        // On its side the bars fall over to their stop (rad), the lower end ahead, at this share a second
        lock: 0.56, barS: 5,
        // A rail gives way (Barrier) to a place of it that goes into it at over railMs (m/s), against a bike of railKg; the rub along it, and
        // the share of its height off the bike's middle that turns the bike
        railMs: 0.6, railKg: 200, railRub: 0.3, railRolls: 0.2
    };
    const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
    let ways = null;

    // The outermost points of the drawn meshes, in the group's own axes: enough for a thing that lies on a road
    function hull(group, meshes) {
        if (!ways) {
            // (spread evenly over the ball)
            ways = [];
            for (let i = 0, n = 150; i < n; i++) {
                const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996323;
                ways.push(r * Math.cos(a), y, r * Math.sin(a));
            }
        }
        group.updateWorldMatrix(true, true);
        const inverse = new THREE.Matrix4().copy(group.matrixWorld).invert(), into = new THREE.Matrix4(), p = V(), all = [];
        for (const mesh of meshes) {
            const P = mesh.geometry.attributes.position, index = mesh.geometry.index;
            into.multiplyMatrices(inverse, mesh.matrixWorld);
            // (a part that has come off is still in the list of points, but no triangle has it)
            const used = index ? new Uint8Array(P.count) : null;
            if (used) for (let i = 0; i < index.count; i++) used[index.getX(i)] = 1;
            for (let i = 0; i < P.count; i++) {
                if (used && !used[i]) continue;
                p.fromBufferAttribute(P, i).applyMatrix4(into);
                // (a lamp's beam or a shadow is no part of it)
                if (Math.abs(p.x) < 0.75 && Math.abs(p.z) < 1.4 && p.y > -0.1 && p.y < 1.7) all.push(p.x, p.y, p.z);
            }
        }
        const best = new Float64Array(ways.length / 3).fill(-Infinity), at = new Int32Array(best.length).fill(-1);
        for (let i = 0; i < all.length; i += 3) {
            const x = all[i], y = all[i + 1], z = all[i + 2];
            for (let w = 0; w < best.length; w++) {
                const far = x * ways[w * 3] + y * ways[w * 3 + 1] + z * ways[w * 3 + 2];
                if (far > best[w]) { best[w] = far; at[w] = i; }
            }
        }
        return [...new Set(at)].filter(i => i >= 0).map(i => new THREE.Vector3(all[i], all[i + 1], all[i + 2]));
    }

    // How far the lowest of `points` is over the ground (under it: negative) with the group as it stands
    function clearance(points, position, quaternion, ground, p = V()) {
        let least = Infinity;
        for (const point of points) {
            p.copy(point).applyQuaternion(quaternion).add(position);
            const y = ground(p.x, p.z);
            if (Number.isFinite(y)) least = Math.min(least, p.y - y);
        }
        return least;
    }

    class Body {
        // `points` the hull; it leaves the pose the group has, with speed `v` and turn `spin` (rad/s, the world's axes)
        constructor(group, points, { v, spin, ground, grip = RULE.grip, front = null }) {
            this.grip = grip;
            const own = new THREE.Vector3(0, RULE.middleM, 0);
            Object.assign(this, { own, ground, turn: new THREE.Quaternion(),
                q: group.quaternion.clone(), v: v.clone(), w: spin.clone(), touches: 0 });
            this.outline(points, front);
            this.c = own.clone().applyQuaternion(this.q).add(group.position);
            // What it cannot go through (CrashWalls), and how far that has moved it along the ground in the last step
            this.walls = null;
            // How much more than a road the ground at (x, z) holds it (Vehicle.groundHolds)
            this.holds = null;
            this.put = { x: 0, z: 0 };
            // The hardest knock since it was last asked for (knocked): how fast that place met what it hit, where, and which way out
            this.knock = null;
            Object.assign(this, { r: V(), at: V(), n: V(0, 1, 0), t: V(), k: V(), a: V(), b: V(), forward: V(), up: V(), back: new THREE.Quaternion() });
        }

        // The points it can touch the ground with, in the group's axes. `front`: the ones that turn with the bars, about
        // `axis` through `point`, drawn at the bar's angle `bar`
        outline(points, front = null) {
            const row = p => ({ r: p.clone().sub(this.own), wheel: p.y < 0.2, rear: p.z < 0 });
            this.points = points.map(row);
            this.front = front && front.points.length ? { axis: front.axis, point: front.point.clone().sub(this.own), at: front.bar, rows: front.points.map(p => { const one = row(p); one.rest = one.r.clone(); return one; }) } : null;
            if (!this.front) return;
            this.points.push(...this.front.rows);
            if (this.bar === undefined) this.bar = front.bar;
            this.steer(this.bar);
        }

        // The bars turned to `bar` (rad): what goes round with them touches the ground where it is now
        steer(bar) {
            const { front, turn } = this;
            this.bar = bar;
            if (!front) return;
            turn.setFromAxisAngle(front.axis, bar - front.at);
            for (const one of front.rows) one.r.copy(one.rest).sub(front.point).applyQuaternion(turn).add(front.point);
        }

        // The turn (rad/s) that a push of `out` (kg taken out) at `r` gives
        spun(r, push, out) {
            const { back } = this;
            out.crossVectors(r, push).applyQuaternion(back.copy(this.q).invert());
            out.x /= RULE.about[0]; out.y /= RULE.about[1]; out.z /= RULE.about[2];
            return out.applyQuaternion(this.q);
        }

        // Up until nothing of it is under the ground
        lift() {
            const over = clearance(this.points.map(point => point.r), this.c, this.q, this.ground);
            if (over < 0 && over > -0.8) this.c.y -= over;
        }

        // One step of `dt`. The caller has carried it along the ground by (dx, dz); `v` is read and changed
        step(dt, dx, dz) {
            const n = Math.max(1, Math.ceil(dt / RULE.stepS - 1e-6));
            this.put.x = this.put.z = 0;
            const lies = this.front ? this.lies() : 0;
            if (lies) this.steer(this.bar + (lies * RULE.lock - this.bar) * (1 - Math.exp(-RULE.barS * dt)));
            for (let i = 0; i < n; i++) this.part(dt / n, dx / n, dz / n);
        }

        part(dt, dx, dz) {
            const { c, q, v, w, at, r, t, k, a, b } = this, G = this.ground, far = 0.6;
            v.y -= RULE.gravity * dt;
            c.x += dx; c.z += dz; c.y += v.y * dt;
            const rate = w.length();
            if (rate > 1e-6) q.premultiply(this.turn.setFromAxisAngle(a.copy(w).divideScalar(rate), rate * dt)).normalize();
            const here = G(c.x, c.z), slope = (p, m) => (Number.isFinite(p) && Number.isFinite(m) && Math.abs(p - m) < 1.2 ? (m - p) / (2 * far) : 0);
            if (!Number.isFinite(here)) return;
            this.n.set(slope(G(c.x + far, c.z), G(c.x - far, c.z)), 1, slope(G(c.x, c.z + far), G(c.x, c.z - far))).normalize();
            this.forward.set(0, 0, 1).applyQuaternion(q);
            const upright = this.up.set(0, 1, 0).applyQuaternion(q).y > 0.6;
            // What is on the ground now, and how deep the deepest is
            const down = this.down || (this.down = []);
            down.length = 0;
            let deep = 0;
            for (const point of this.points) {
                at.copy(point.r).applyQuaternion(q);
                if (at.y + c.y - here > 0.5 + Math.abs(at.x) + Math.abs(at.z)) continue;
                const y = G(c.x + at.x, c.z + at.z), over = c.y + at.y - y;
                // (a wall's top or another road under it is not what it lies on)
                if (!(over < RULE.skinM) || over < -0.8) continue;
                down.push({ x: at.x, y: at.y, z: at.z, rolls: upright && point.wheel && point.rear, tyre: point.wheel });
                deep = Math.max(deep, -over);
            }
            this.touches = down.length;
            const grip = this.grip * (down.length && this.holds ? this.holds(c.x, c.z) : 1);
            if (this.walls) this.against(down, dt);
            for (let pass = 0; pass < RULE.passes && down.length; pass++) for (const one of down) {
                r.set(one.x, one.y, one.z);
                a.crossVectors(w, r).add(v);
                const n = one.n || this.n, into = a.dot(n);
                if (into >= 0) continue;
                if (!pass && !one.tyre && -into > (this.knock ? this.knock.into : 0)) this.knock = { into: -into, p: V(one.x + c.x, one.y + c.y, one.z + c.z), n: n.clone() };
                const take = (way, speed) => speed / (1 + b.crossVectors(this.spun(r, way, k), r).dot(way));
                const push = take(n, -into * (1 + (into < -0.8 ? RULE.bounce : 0)));
                this.push(r, n, push);
                // The grip, against the way the point slides
                a.crossVectors(w, r).add(v);
                t.copy(a).addScaledVector(n, -a.dot(n));
                if (one.rolls) t.addScaledVector(this.forward, -(1 - RULE.roll) * t.dot(this.forward));
                const slides = t.length();
                if (slides < 1e-4) continue;
                t.divideScalar(-slides);
                this.push(r, t, Math.min(take(t, slides), grip * push));
            }
            w.multiplyScalar(Math.exp(-(down.length ? RULE.dieS[1] : RULE.dieS[0]) * dt));
            // (what weighs little for its size is held by the air, and by the grass and stones that its bars and spokes catch in)
            if (this.light) v.multiplyScalar(Math.exp(-(RULE.light.air * v.length() + (down.length ? RULE.light.catchS : 0)) * dt));
            if (deep > 0) c.y += deep;
        }

        // The places of it that are in a wall push it back as those on the road do, and it is put out by the deepest. A rail
        // that gives way (Barrier) goes back before it instead, and takes from its speed what the force of that takes
        against(down, dt) {
            const { c, q, at, walls, put, a, b, r, t, w, v } = this;
            let held = false;
            walls.near(c.x, c.y, c.z);
            if (!walls.list.length) return;
            for (let go = 0; go < 3; go++) {
                let deep = 0, x = 0, y = 0, z = 0, rail = null;
                for (const point of this.points) {
                    at.copy(point.r).applyQuaternion(q);
                    const hit = walls.at(at.x + c.x, at.y + c.y, at.z + c.z);
                    if (!hit) continue;
                    if (hit.yields && -a.crossVectors(w, at).add(v).dot(t.set(hit.nx, 0, hit.nz)) > RULE.railMs) {
                        if (!rail || hit.deep > rail.deep) rail = { yields: hit.yields, deep: hit.deep, nx: hit.nx, nz: hit.nz, x: at.x, y: at.y, z: at.z };
                        continue;
                    }
                    if (!go) down.push({ x: at.x, y: at.y, z: at.z, n: V(hit.nx, hit.ny, hit.nz), rolls: false, tyre: point.wheel });
                    if (hit.deep > deep) { deep = hit.deep; x = hit.nx; y = hit.ny; z = hit.nz; }
                }
                if (rail && rail.deep > 1e-3) {
                    // (the beam lies along the whole side of it, its posts lean with it: it does not roll the bike over itself)
                    r.set(rail.x, rail.y * RULE.railRolls, rail.z);
                    const n = V(rail.nx, 0, rail.nz), rest = rail.yields.push(rail.x + c.x, rail.z + c.z, -rail.nx, -rail.nz, rail.deep);
                    if (!held && rest < rail.deep) {
                        held = true;
                        const take = (way, speed) => speed / (1 + b.crossVectors(this.spun(r, way, this.k), r).dot(way));
                        const much = Math.min(take(n, -a.crossVectors(w, r).add(v).dot(n)), rail.yields.newtons / RULE.railKg * dt);
                        this.push(r, n, much);
                        // (and it scrapes along it)
                        a.crossVectors(w, r).add(v);
                        t.copy(a).addScaledVector(n, -a.dot(n));
                        const slides = t.length();
                        if (slides > 1e-3) { t.divideScalar(-slides); this.push(r, t, Math.min(take(t, slides), RULE.railRub * much)); }
                    }
                    // (as far as it goes, it stops what is left as a wall does)
                    if (rest > Math.max(deep, 1e-3)) {
                        down.push({ x: rail.x, y: rail.y * RULE.railRolls, z: rail.z, n, rolls: false });
                        deep = rest; x = rail.nx; y = 0; z = rail.nz;
                    }
                }
                if (deep < 1e-4) { if (rail) continue; return; }
                // (onto a wall's top it climbs no faster than this: put up on it at once, it hopped along the wall in the air)
                if (y > 0.5) deep = Math.min(deep, RULE.climbM);
                c.x += x * deep; c.y += y * deep; c.z += z * deep;
                put.x += x * deep; put.z += z * deep;
            }
        }

        // How fast a push at the place `at` moves that place, along `n`, for each kg s of it on a body of `kg`
        gives(at, n, kg) {
            const r = this.r.subVectors(at, this.c);
            return (1 + this.b.crossVectors(this.spun(r, n, this.k), r).dot(n)) / kg;
        }

        // The hardest knock since the last call, or null
        knocked() {
            const { knock } = this;
            this.knock = null;
            return knock;
        }

        speedAt(at, out) { return out.crossVectors(this.w, this.r.subVectors(at, this.c)).add(this.v); }

        push(r, way, much) {
            this.v.addScaledVector(way, much);
            this.w.addScaledVector(this.spun(r, way, this.k), much);
        }

        // The group where the body is
        draw(group) {
            group.quaternion.copy(this.q);
            group.position.copy(this.own).applyQuaternion(this.q).negate().add(this.c);
        }

        // The side it lies on: 1 its right, -1 its left (Vehicle.crashAngle's sign), 0 while it stands
        lies() {
            const side = this.up.set(1, 0, 0).applyQuaternion(this.q).y;
            return Math.abs(side) < 0.5 ? 0 : Math.sign(side);
        }
    }

    // The speed and the turn a hit gives a bike: its nose down when it was stopped front on (`into`, 0 to 1), over to `side`, round by `spin`
    function thrown(group, { into, closing, side, spin }) {
        const out = new THREE.Vector3(Math.max(0, into) * Math.min(RULE.noseRad, closing * RULE.noseShare), 0, side * (1.1 + (1 - Math.max(0, into)) * 1.4));
        out.applyQuaternion(group.quaternion);
        // (it turns about its front wheel's foot, so its middle goes up with it)
        const foot = new THREE.Vector3(0, RULE.middleM, -RULE.frontM * Math.max(0, into)).applyQuaternion(group.quaternion);
        return { v: new THREE.Vector3().crossVectors(out, foot), spin: out.add(new THREE.Vector3(0, spin, 0)) };
    }

    return { Body, RULE, hull, clearance, thrown };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = { Tumble };
