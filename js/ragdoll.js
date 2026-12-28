// A rider who has come off, as a loose body: eleven points (the head, the chest, the hips, and each elbow, hand, knee
// and foot) held apart by the lengths between them, thrown by the crash and stopped by the ground, each on its own.
// It drives the rider's own rig (Vehicle.rigLimb), the player's and the crew's alike.
//
// It goes where it is thrown: over a bonnet, along the road, against a car's side (`solid`). The player's fall reads its
// middle and holds that out of the walls and the houses (Vehicle.stepRiderFall), and moves the doll by what that takes
const Ragdoll = (() => {
    // The points, in the order of Vehicle.riderProbes: 0 head, 1 chest, 2 hips, then the right (-1) and left arm's elbow
    // and hand, then the legs' knee and foot
    const HEAD = 0, CHEST = 1, HIPS = 2, ARM = [3, 5], LEG = [7, 9];
    const TUNING = {
        gravity: 9.81, passes: 10, dragS: 0.12,
        // On the ground a point keeps this much of its bounce, and its slide dies by grip x gravity
        bounce: 0.18, grip: 0.75,
        // For the first moments the rider holds the pose he sat in, and then goes limp
        braceS: 0.22,
        // The most a point goes in a second (a stop, for a step that went wrong)
        mostMs: 32,
        weights: [5, 22, 18, 2, 1.5, 2, 1.5, 5, 3, 5, 3], radius: [0.15, 0.16, 0.15, 0.06, 0.05, 0.06, 0.05, 0.075, 0.08, 0.075, 0.08]
    };
    const V = () => new THREE.Vector3();
    let scratch = null;
    const s = () => scratch || (scratch = { a: V(), b: V(), c: V(), x: V(), y: V(), z: V(), m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: V() });

    class Doll {
        // `rig`: {group, rider, arms, legs, helmet, lean}: the drawn rider, its limbs and how far its torso leans in its own
        // shape. `v` the speed it leaves with, `spin` its turn (rad/s, the world's axes), `ground(x, z)`
        constructor(rig, { v, spin, ground, solid = null }) {
            this.rig = rig;
            // `solid(p, radius)` puts a point out of what was hit; true when it lies on it, 'side' when it was put out of its side
            this.solid = solid;
            this.spin = spin.clone();
            // (what he may have at most: nothing he lands on throws him faster or higher than he came)
            this.most = { along: Math.hypot(v.x, v.z) + 1, up: Math.max(1.5, v.y) };
            this.ground = ground;
            this.t = 0;
            this.points = Array.from({ length: 11 }, () => ({ p: V(), was: V(), on: false }));
            this.mass = TUNING.weights.reduce((sum, w) => sum + w, 0);
            this.read();
            const mid = this.middle(V()), r = V(), turn = V();
            for (const point of this.points) {
                r.subVectors(point.p, mid);
                turn.crossVectors(spin, r).add(v);
                point.was.copy(turn);
            }
            // (`was` holds the speed until the first step knows its length)
            this.fresh = true;
            this.links = [];
            const link = (i, j, stiff = 1, least = 1, most = 1) => {
                const far = this.points[i].p.distanceTo(this.points[j].p);
                this.links.push({ i, j, least: far * least, most: far * most, stiff });
            };
            link(CHEST, HIPS);
            link(HEAD, CHEST);
            // The neck gives, but the head neither folds into the chest nor goes round behind it
            link(HEAD, HIPS, 0.5, 0.86, 1.04);
            this.brace = [];
            for (const [k, limb] of [...ARM.entries()].map(([k, i]) => [k, { i, root: CHEST, set: rig.arms }]).concat([...LEG.entries()].map(([k, i]) => [k, { i, root: HIPS, set: rig.legs }]))) {
                const l = limb.set[k ? 1 : -1], a = l.root.distanceTo(l.middle), b = l.middle.distanceTo(l.end);
                this.links.push({ i: limb.i, j: limb.i + 1, least: b, most: b, stiff: 1 });
                this.links.push({ root: k ? 1 : -1, of: limb.root, j: limb.i, least: a, most: a, stiff: 1 });
                // An elbow and a knee open to straight and close until the two halves meet, no more
                this.links.push({ root: k ? 1 : -1, of: limb.root, j: limb.i + 1, least: (a + b) * 0.38, most: (a + b) * 0.995, stiff: 0.8 });
            }
            // (the shoulders and the hips' sockets, in the torso's own axes: they turn with it)
            this.sockets = { [CHEST]: rig.arms, [HIPS]: rig.legs };
            // The knees keep apart, and each knee stays in front of the hips
            this.links.push({ i: LEG[0], j: LEG[1], least: 0.16, most: 0.85, stiff: 0.5 });
            this.links.push({ i: CHEST, j: LEG[0], least: 0.32, most: 9, stiff: 0.5 }, { i: CHEST, j: LEG[1], least: 0.32, most: 9, stiff: 0.5 });
            this.pose = this.points.map(point => V().subVectors(point.p, mid));
            this.right = V().set(1, 0, 0).applyQuaternion(rig.rider.getWorldQuaternion(new THREE.Quaternion()));
        }

        middle(out) {
            out.set(0, 0, 0);
            this.points.forEach((point, i) => out.addScaledVector(point.p, TUNING.weights[i] / this.mass));
            return out;
        }

        // The points where the rig is drawn now
        read() {
            const { rider, arms, legs, helmet, lean } = this.rig, up = V().set(0, Math.cos(lean), Math.sin(lean)), P = this.points;
            rider.updateWorldMatrix(true, false);
            P[HEAD].p.copy(helmet ? (helmet.parent === rider ? helmet.position : helmet.parent.position) : up.clone().multiplyScalar(0.42));
            P[CHEST].p.copy(up).multiplyScalar(0.16);
            P[HIPS].p.copy(up).multiplyScalar(-0.17);
            for (const [k, side] of [[0, -1], [1, 1]]) {
                P[ARM[k]].p.copy(arms[side].mid()); P[ARM[k] + 1].p.copy(arms[side].at());
                P[LEG[k]].p.copy(legs[side].mid()); P[LEG[k] + 1].p.copy(legs[side].at());
            }
            for (const point of P) point.p.applyMatrix4(rider.matrixWorld);
        }

        // The torso's axes: its spine up, its right from the last step's kept square to it and turned by the limbs' roots
        axes() {
            const w = s(), P = this.points;
            w.y.subVectors(P[CHEST].p, P[HIPS].p).normalize();
            // (the arms and the legs drag their side of the torso round with them, a little a step)
            w.a.subVectors(P[ARM[1]].p, P[ARM[0]].p).add(w.b.subVectors(P[LEG[1]].p, P[LEG[0]].p));
            w.x.copy(this.right).addScaledVector(w.a, 0.06);
            w.x.addScaledVector(w.y, -w.x.dot(w.y));
            if (w.x.lengthSq() < 1e-6) w.x.set(w.y.y, -w.y.x, 0);
            this.right.copy(w.x.normalize());
            w.z.crossVectors(w.x, w.y);
            return w;
        }

        // Where a limb's root is: its place in the rider's shape, turned with the torso
        socket(of, side, out) {
            const w = s(), root = this.sockets[of][side].root, lean = this.rig.lean, cos = Math.cos(lean), sin = Math.sin(lean);
            const base = this.points[HIPS].p, up = root.y * cos + root.z * sin + 0.17, front = -root.y * sin + root.z * cos;
            return out.copy(base).addScaledVector(w.x, root.x).addScaledVector(w.y, up).addScaledVector(w.z, front);
        }

        // One step of `dt` seconds
        step(dt) {
            const T = TUNING, P = this.points, w = s();
            if (!(dt > 0)) return;
            this.t += dt;
            if (this.fresh) {
                for (const point of P) point.was.multiplyScalar(-dt).add(point.p);
                this.fresh = false;
                this.dt = dt;
            }
            // (a point's speed is the step it last made: a step of another length is another share of it)
            const pace = dt / this.dt;
            this.dt = dt;
            const drag = Math.exp(-T.dragS * dt) * pace, most = T.mostMs * dt;
            for (const point of P) {
                w.a.subVectors(point.p, point.was).multiplyScalar(drag);
                const far = w.a.length();
                if (far > most) w.a.multiplyScalar(most / far);
                point.was.copy(point.p);
                point.p.add(w.a);
                point.p.y -= T.gravity * dt * dt;
            }
            const brace = Math.max(0, 1 - this.t / T.braceS) * (1 - Math.pow(0.75, dt * 60));
            if (brace > 0) {
                // (the pose turns with him as he is thrown)
                const turn = this.spin.length() * dt;
                if (turn > 0) for (const at of this.pose) at.applyAxisAngle(w.b.copy(this.spin).normalize(), turn);
                this.middle(w.c);
                P.forEach((point, i) => point.p.lerp(w.b.addVectors(w.c, this.pose[i]), brace));
            }
            for (let n = 0; n < T.passes; n++) {
                this.axes();
                for (const link of this.links) this.hold(link);
                P.forEach((point, i) => this.land(point, T.radius[i], dt, n === T.passes - 1));
            }
            w.c.set(0, 0, 0);
            P.forEach(({ p, was }, i) => w.c.addScaledVector(w.b.subVectors(p, was), T.weights[i] / this.mass / dt));
            const fast = Math.hypot(w.c.x, w.c.z), less = fast > this.most.along ? 1 - this.most.along / fast : 0, high = Math.max(0, w.c.y - this.most.up);
            if (less || high) for (const { was } of P) { was.x += w.c.x * less * dt; was.z += w.c.z * less * dt; was.y += high * dt; }
            this.most.up = Math.min(this.most.up, Math.max(1.5, w.c.y));
        }

        // Every point moved by (x, z), out of a wall; `stop` takes his speed with it
        shift(x, z, stop) {
            for (const { p, was } of this.points) {
                p.x += x; p.z += z;
                if (stop) { was.x = p.x - (p.x - x - was.x) * 0.1; was.z = p.z - (p.z - z - was.z) * 0.1; }
                else { was.x += x; was.z += z; }
            }
        }

        // The speed of his middle along the ground (m/s)
        pace() {
            let x = 0, z = 0;
            this.points.forEach(({ p, was }, i) => { x += (p.x - was.x) * TUNING.weights[i]; z += (p.z - was.z) * TUNING.weights[i]; });
            return Math.hypot(x, z) / this.mass / Math.max(1e-6, this.dt || 1 / 60);
        }

        hold(link) {
            const w = s(), P = this.points, B = P[link.j], wb = 1 / TUNING.weights[link.j];
            const rooted = link.root !== undefined, i = rooted ? link.of : link.i, wa = 1 / TUNING.weights[i];
            const at = rooted ? this.socket(link.of, link.root, w.a) : w.a.copy(P[i].p);
            w.b.subVectors(B.p, at);
            const far = w.b.length();
            if (!(far > 1e-6) || (far >= link.least && far <= link.most)) return;
            const want = far < link.least ? link.least : link.most;
            w.b.multiplyScalar((far - want) / far * link.stiff / (wa + wb));
            P[i].p.addScaledVector(w.b, wa);
            B.p.addScaledVector(w.b, -wb);
        }

        land(point, radius, dt, last) {
            const T = TUNING, met = this.solid ? this.solid(point.p, radius) : false;
            const y = met === true ? point.p.y : this.ground(point.p.x, point.p.z) + radius;
            if (!Number.isFinite(y)) return;
            if (met !== true && point.p.y >= y) { if (last) point.on = false; return; }
            const down = point.p.y - point.was.y;
            point.p.y = y;
            if (!last) return;
            point.on = true;
            // (the speed it keeps is the step it made: up by the bounce, and along by what the ground leaves of it)
            point.was.y = y + (down < -T.gravity * dt * 0.1 ? down * T.bounce : 0);
            const sx = point.p.x - point.was.x, sz = point.p.z - point.was.z, slid = Math.hypot(sx, sz), stop = T.grip * T.gravity * dt * dt * 3;
            const keep = slid > stop ? (slid - stop) / slid : 0;
            point.was.x = point.p.x - sx * keep;
            point.was.z = point.p.z - sz * keep;
        }

        // The rig drawn as the points are
        draw() {
            const { group, rider, arms, legs, helmet, lean } = this.rig, P = this.points, w = this.axes();
            // (the riding lean is in the rider's own shape: its spine is `lean` forward of its y axis)
            w.q.setFromRotationMatrix(w.m.makeBasis(w.x, w.y, w.z));
            const turn = this.turn || (this.turn = new THREE.Quaternion()), tilt = this.tilt || (this.tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -lean));
            turn.copy(w.q).multiply(tilt);
            w.p.copy(P[HIPS].p).addScaledVector(w.y, 0.17);
            group.updateWorldMatrix(true, false);
            rider.position.copy(group.worldToLocal(w.p));
            rider.quaternion.copy(group.getWorldQuaternion(w.q).invert().multiply(turn));
            rider.updateMatrixWorld(true);
            const into = w.m.copy(rider.matrixWorld).invert(), ends = this.ends || (this.ends = [V(), V(), V(), V()]), bend = this.bend || (this.bend = V());
            let n = 0;
            for (const [set, at] of [[arms, ARM], [legs, LEG]]) for (const [k, side] of [[0, -1], [1, 1]]) {
                const limb = set[side], end = ends[n++].copy(P[at[k] + 1].p).applyMatrix4(into);
                // (the way its middle joint stands off the line from the root to the end)
                bend.copy(P[at[k]].p).applyMatrix4(into).sub(limb.root);
                w.a.subVectors(end, limb.root).normalize();
                bend.addScaledVector(w.a, -bend.dot(w.a));
                if (bend.lengthSq() < 1e-4) bend.copy(limb.toward);
                limb.place(end, null, 0, null, bend);
            }
            if (helmet && helmet.parent === rider) {
                // The head on its neck, turned to where it hangs
                if (!this.head) this.head = { p: helmet.position.clone(), q: helmet.quaternion.clone() };
                w.a.copy(this.head.p).normalize();
                w.b.copy(P[HEAD].p).applyMatrix4(into).normalize();
                helmet.quaternion.setFromUnitVectors(w.a, w.b).multiply(this.head.q);
                helmet.position.copy(w.b).multiplyScalar(this.head.p.length());
            }
        }

        // The rider as he was built
        rest() {
            const { arms, legs, helmet } = this.rig;
            if (this.head) { helmet.position.copy(this.head.p); helmet.quaternion.copy(this.head.q); this.head = null; }
            for (const set of [arms, legs]) for (const side of [-1, 1]) set[side].rest();
        }
    }

    const fits = (rig) => !!(rig.rider && rig.group && rig.arms && rig.legs && [-1, 1].every(side => rig.arms[side] && rig.legs[side]));

    // The turn a rider is thrown with (rad/s): over the bars by what the front stopped of him, over the low side by the
    // lean. `heading` his way, `low` the limbs' x sign of the side he goes down to
    function spin({ kind, speed, closing = 0, heading, low }, out = V()) {
        const sin = Math.sin(heading), cos = Math.cos(heading);
        const over = kind === 'front' ? Math.min(6.5, 1.2 + closing * 0.3) : kind === 'highside' ? 2.2 : 0.4;
        const roll = kind === 'highside' ? -4.5 : kind === 'lowside' ? 3 : 1.2;
        const pace = Math.min(1, speed / 12);
        // (pitch over about the rider's left, roll about the way he goes)
        return out.set((cos * over - sin * roll * low) * pace, 0, (-sin * over - cos * roll * low) * pace);
    }

    // Slower than this he only topples, and the keyed fall draws that better
    const LEAST_MS = 5;
    return { Doll, TUNING, spin, fits, LEAST_MS };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = { Ragdoll };
