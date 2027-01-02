// A rider who has come off, as a loose body: eleven points (the head, the chest, the hips, and each elbow, hand, knee
// and foot) held apart by the lengths between them, thrown by the crash and stopped by the ground, each on its own.
// It drives the rider's own rig (Vehicle.rigLimb), the player's and the crew's alike.
//
// It goes where it is thrown: over a bonnet, along the road, against a car's side (`solids`). The player's fall reads its
// middle and holds that out of the walls and the houses (Vehicle.stepRiderFall), and moves the doll by what that takes
const Ragdoll = (() => {
    // The points, in the order of Vehicle.riderProbes: 0 head, 1 chest, 2 hips, then the right (-1) and left arm's elbow
    // and hand, then the legs' knee and foot
    const HEAD = 0, CHEST = 1, HIPS = 2, ARM = [3, 5], LEG = [7, 9];
    const TUNING = {
        gravity: 9.81, passes: 10, dragS: 0.12,
        // On the ground a point keeps this much of its bounce, and its slide dies by grip x gravity
        // (a trunk that rolls is no wheel: it loses `rolls` x gravity all the same)
        bounce: 0.18, grip: 0.95, rolls: 0.7,
        // His clothes and limbs drag the whole of him: this much of gravity more while any of him is down, which turns him
        // over no faster as more grip at the place that touches would
        drags: 0.8,
        // For the first moments the rider holds the pose he sat in, and then goes limp
        braceS: 0.22,
        // Against a bike or another rider: what comes back of a knock, and the grip; one who starts in it (he sat on it)
        // is let out at leaveMs once he has had leaveS to get clear by himself
        knock: 0.1, rub: 0.4, leaveS: 0.5, leaveMs: 1.5,
        // How a joint may go, and what it bears before it breaks (N m s of twist, gathered over jointS), on an arm of `arm` m. A hinge (elbow,
        // knee): how far past straight, and how far to a side when straight and the more when bent, as the limb turns in
        // its socket (all as sines). A socket (shoulder, hip): the least and the most its upper half points to the front,
        // out from the body and in across it. A pass turns one back by turnMs at the most, and it comes back at backMs
        jointS: 0.03, hold: 0.7, backMs: 1.5, turnMs: 2,
        // The blow at a limb's end counts over blowMs (m/s in a step), on an arm of armM; and how much a twist counts
        blowMs: 1, armM: 0.25, twist: 0.35,
        // Nothing breaks in one who goes slower than this (m/s), and for paceS after he was faster it still can
        breakMs: 14, paceS: 0.25,
        joints: {
            elbow: { arm: 0.3, past: 0.05, side: 0.2, turns: 0.95, bears: 8.8 }, knee: { arm: 0.4, past: 0.05, side: 0.1, turns: 0.5, bears: 30 },
            shoulder: { arm: 0.3, back: -0.7, out: 1, across: -0.65, bears: 22 }, hip: { arm: 0.4, back: -0.3, out: 0.75, across: -0.35, bears: 42 }
        },
        // His muscles work against his limbs' flying about: how fast they take a limb's own speed off it (1/s: head, arms,
        // legs), how hard they pull it back in front of him (1/s2) and the most they manage (m/s2), so a fast turn still
        // throws the limbs out. All of it for tenseS, then less over easeS, down to `limp` of it
        muscle: { slows: [9, 6, 7], pulls: [70, 45, 45], most: [40, 18, 22], tenseS: 1, easeS: 1.4, limp: 0.25 },
        // Limbs as he holds them, in the torso's axes (out, up, to the front), the upper half and the lower
        held: { arm: [[0.4, -0.7, 0.6], [-0.35, 0.15, 0.92]], leg: [[0.2, -0.75, 0.62], [0.05, -0.92, -0.38]] },
        // His arms go up before his face as he falls, the elbows ahead of him and the hands before the helmet: from fromS on,
        // whole after riseS, for as long as he goes faster than slowMs. A pull with a most to it, so a hard fall still
        // throws them aside
        guard: { arm: [[0.3, 0.3, 0.9], [-0.42, 0.9, 0.1]], fromS: 0.08, riseS: 0.4, slowMs: 3, pull: 70, most: 28 },
        // A blow to the head: what it changes of the head's speed within windowS, over the time a helmet takes to crush
        // (crushS), in g. Over `outG` he is unconscious: no muscle works from there on
        headBlow: { windowS: 0.02, crushS: 0.01, outG: 120 },
        // His trunk's turn about his own spine: its inertia (kg m2), the most of it (rad/s), and how it dies (1/s)
        trunk: 1.1, rollMost: 14, rollDies: 0.4,
        // The most a point goes in a second (a stop, for a step that went wrong)
        mostMs: 32,
        // On a car: what comes back of a blow and the most of it (m/s), the grip of its glass and of its paint, and how fast up it throws him (m/s): a
        // share of the blow, and the most
        springs: 0.22, springMs: 1.6, glass: 0.12, paint: 0.2, upShare: 0.45, upMs: 5,
        // What a wall gives back of a limb that meets it (m/s)
        wallMs: 0.6,
        // How much of the speed into a wall is lost along it as well
        wallRub: 0.4,
        // The ground's rise at a place is read this far to each side of it (m)
        riseM: 0.2,
        weights: [5, 22, 18, 2, 1.5, 2, 1.5, 5, 3, 5, 3], radius: [0.15, 0.16, 0.15, 0.06, 0.05, 0.06, 0.05, 0.075, 0.08, 0.075, 0.08]
    };
    // Where a body touches a bike: its points, and the middles of the back, the thighs and the shins ([a, b])
    const FEELS = [...Array.from({ length: 11 }, (_, i) => [i, i]), [CHEST, HIPS], [HIPS, 7], [HIPS, 9], [7, 8], [9, 10]];
    const V = () => new THREE.Vector3();
    let scratch = null;
    const s = () => scratch || (scratch = { a: V(), b: V(), c: V(), x: V(), y: V(), z: V(), m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: V() });

    class Doll {
        // `rig`: {group, rider, arms, legs, helmet, lean}: the drawn rider, its limbs and how far its torso leans in its own
        // shape. `v` the speed it leaves with, `spin` its turn (rad/s, the world's axes), `ground(x, z)`
        constructor(rig, { v, spin, ground, solid = null }) {
            this.rig = rig;
            // The cars he can run into: each `solid(p, radius, speed, key)` says the way out of it, or null (Wreck.solidOf)
            this.solids = solid ? [solid] : [];
            // What he cannot go through (CrashWalls): every place of him is held out of it, not his middle alone
            this.walls = null;
            // How much more than a road the ground at (x, z) holds him (Vehicle.groundHolds)
            this.holds = null;
            // The bikes he can run into (Wreck.thing), and which of his places have been clear of each
            this.things = [];
            this.clear = new Map();
            this.spin = spin.clone();
            // (what he may have at most: nothing he lands on throws him faster or higher than he came)
            this.most = { along: Math.hypot(v.x, v.z) + 1, up: Math.max(1.5, v.y) };
            this.ground = ground;
            this.t = 0;
            // The hardest blow to his head so far (g), and whether it knocked him out
            this.headG = 0;
            this.out = false;
            this.jolt = V();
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
            // Each limb's two joints, and what is on them now. One that starts past its limit (a rider hung off to a side)
            // has that for its limit
            this.joints = [];
            for (const [at, of, upper, lower] of [[ARM, CHEST, 'shoulder', 'elbow'], [LEG, HIPS, 'hip', 'knee']]) for (const [k, side] of [[0, -1], [1, 1]]) {
                this.joints.push({ mid: at[k], of, side, name: upper, rule: TUNING.joints[upper], load: 0, took: 0, broken: false, slack: null });
                this.joints.push({ mid: at[k], of, side, name: lower, rule: TUNING.joints[lower], hinge: lower === 'knee' ? -1 : 1, load: 0, took: 0, broken: false, slack: null });
            }
            // (the shoulders and the hips' sockets, in the torso's own axes: they turn with it)
            this.sockets = { [CHEST]: rig.arms, [HIPS]: rig.legs };
            // The knees keep apart, and each knee stays in front of the hips
            this.links.push({ i: LEG[0], j: LEG[1], least: 0.16, most: 0.85, stiff: 0.5 });
            this.links.push({ i: CHEST, j: LEG[0], least: 0.32, most: 9, stiff: 0.5 }, { i: CHEST, j: LEG[1], least: 0.32, most: 9, stiff: 0.5 });
            this.pose = this.points.map(point => V().subVectors(point.p, mid));
            this.right = V().set(1, 0, 0).applyQuaternion(rig.rider.getWorldQuaternion(new THREE.Quaternion()));
            this.rightWas = this.right.clone();
            this.roll = V().subVectors(this.points[CHEST].p, this.points[HIPS].p).normalize().dot(spin);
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
                (point.came || (point.came = V())).copy(w.a);
                point.p.y -= T.gravity * dt * dt;
            }
            this.rightWas.copy(this.right);
            this.right.applyAxisAngle(w.b.subVectors(P[CHEST].p, P[HIPS].p).normalize(), this.roll * dt);
            this.muscles(dt);
            for (const point of P) (point.pre || (point.pre = V())).copy(point.p);
            const brace = this.out ? 0 : Math.max(0, 1 - this.t / T.braceS) * (1 - Math.pow(0.75, dt * 60));
            if (brace > 0) {
                // (the pose turns with him as he is thrown)
                const turn = this.spin.length() * dt;
                if (turn > 0) for (const at of this.pose) at.applyAxisAngle(w.b.copy(this.spin).normalize(), turn);
                this.middle(w.c);
                P.forEach((point, i) => point.p.lerp(w.b.addVectors(w.c, this.pose[i]), brace));
            }
            if (this.walls) this.walls.near(P[HIPS].p.x, P[HIPS].p.y, P[HIPS].p.z);
            for (let n = 0; n < T.passes; n++) {
                this.axes();
                for (const link of this.links) this.hold(link);
                this.limit();
                for (const thing of this.things) this.touch(thing, dt, n === T.passes - 1);
                P.forEach((point, i) => this.land(point, T.radius[i], dt, n === T.passes - 1));
            }
            this.axes();
            const turned = w.a.crossVectors(w.b.copy(this.rightWas).addScaledVector(w.y, -w.b.dot(w.y)).normalize(), this.right).dot(w.y);
            this.roll = Math.max(-T.rollMost, Math.min(T.rollMost, Math.asin(Math.max(-1, Math.min(1, turned))) / dt * Math.exp(-T.rollDies * dt) + (this.rubbed || 0)));
            this.rubbed = 0;
            this.strain(dt);
            this.feel(dt);
            w.c.set(0, 0, 0);
            P.forEach(({ p, was }, i) => w.c.addScaledVector(w.b.subVectors(p, was), T.weights[i] / this.mass / dt));
            const fast = Math.hypot(w.c.x, w.c.z), less = fast > this.most.along ? 1 - this.most.along / fast : 0, high = Math.max(0, w.c.y - this.most.up);
            const down = fast > 0 && P.some(point => point.on), slow = down ? Math.min(1, T.drags * (this.holds ? this.holds(P[HIPS].p.x, P[HIPS].p.z) : 1) * T.gravity * dt / fast) : 0;
            if (slow) for (const { was } of P) { was.x += w.c.x * slow * dt; was.z += w.c.z * slow * dt; }
            if (less || high) for (const { was } of P) { was.x += w.c.x * less * dt; was.z += w.c.z * less * dt; was.y += high * dt; }
            this.most.up = Math.min(this.most.up, Math.max(1.5, w.c.y));
        }

        // Each limb and the head slowed against the trunk, and pulled back to how he holds them, as far as his strength goes.
        // What they take, the trunk and the rest of him give: no push and no turn comes of it
        muscles(dt) {
            if (this.out) return;
            const T = TUNING, M = T.muscle, P = this.points, m = this.pull || (this.pull = { x: V(), y: V(), z: V(), turn: V(), mid: V(), r: V(), rel: V(), to: V(), root: V(), gain: V(), push: V(), was: P.map(() => V()), I: new THREE.Matrix3() });
            const w = this.axes(), strong = M.limp + (1 - M.limp) * Math.exp(-Math.max(0, this.t - M.tenseS) / M.easeS);
            m.x.copy(w.x); m.y.copy(w.y); m.z.copy(w.z);
            const hips = P[HIPS], chest = P[CHEST], long = Math.max(0.1, m.r.subVectors(chest.p, hips.p).length());
            // (how the trunk turns: its spine's swing and its own roll)
            m.turn.crossVectors(m.y, m.rel.subVectors(chest.came, hips.came)).divideScalar(long * dt).addScaledVector(m.y, this.roll);
            this.middle(m.mid);
            m.gain.set(0, 0, 0); m.push.set(0, 0, 0);
            const G = T.guard, fast = this.pace() * (this.t > dt ? 1 : 0), up = Math.max(0, Math.min(1, (this.t - G.fromS) / G.riseS)) * Math.min(1, fast / G.slowMs);
            const work = (i, part, to, pull = M.pulls[part], can = M.most[part]) => {
                const point = P[i], n = part, most = can * strong * dt;
                m.rel.copy(point.came).divideScalar(dt).sub(m.r.crossVectors(m.turn, m.r.subVectors(point.p, hips.p))).sub(m.was[0].copy(hips.came).divideScalar(dt));
                m.rel.multiplyScalar(-(1 - Math.exp(-M.slows[n] * strong * dt)));
                m.to.copy(to).sub(point.p).multiplyScalar(pull * dt * strong);
                if (m.to.length() > most) m.to.setLength(most);
                m.rel.add(m.to);
                point.p.addScaledVector(m.rel, dt);
                m.push.addScaledVector(m.rel, T.weights[i]);
                m.gain.add(m.r.subVectors(point.p, m.mid).cross(m.rel).multiplyScalar(T.weights[i]));
            };
            const way = (out, [x, y, z], side) => out.copy(m.x).multiplyScalar(x * side).addScaledVector(m.y, y).addScaledVector(m.z, z).normalize();
            work(HEAD, 0, m.root.copy(chest.p).addScaledVector(m.y, this.links[1].most));
            const at = m.was[1], next = m.was[2], aim = m.was[3], pull = M.pulls[1] + (G.pull - M.pulls[1]) * up, can = M.most[1] + (G.most - M.most[1]) * up;
            const arms = (half, side) => way(next, T.held.arm[half], side).lerp(way(aim, G.arm[half], side), up).normalize();
            for (const joint of this.joints) {
                if (joint.hinge) continue;
                const { mid, of, side } = joint, arm = of === CHEST, held = T.held.leg, part = arm ? 1 : 2, lower = this.joints[this.joints.indexOf(joint) + 1];
                if (!joint.long) joint.long = [this.links.find(l => l.root === side && l.of === of && l.j === mid).most, this.links.find(l => l.i === mid && l.j === mid + 1).most];
                w.x.copy(m.x); w.y.copy(m.y); w.z.copy(m.z);
                this.socket(of, side, m.root);
                // (nothing pulls over a joint that is broken)
                if (!joint.broken) work(mid, part, at.copy(m.root).addScaledVector(arm ? arms(0, side) : way(next, held[0], side), joint.long[0]), ...(arm ? [pull, can] : []));
                if (!joint.broken && !lower.broken) work(mid + 1, part, at.copy(P[mid].p).addScaledVector(arm ? arms(1, side) : way(next, held[1], side), joint.long[1]), ...(arm ? [pull, can] : []));
            }
            // The push back is on the trunk, and the turn first on its roll, then on all of him
            const back = -dt / (T.weights[CHEST] + T.weights[HIPS]);
            for (const point of [chest, hips]) {
                point.p.addScaledVector(m.push, back);
                m.gain.add(m.r.subVectors(point.p, m.mid).cross(m.rel.copy(m.push).multiplyScalar(back / dt)).multiplyScalar(T.weights[point === chest ? CHEST : HIPS]));
            }
            const about = m.gain.dot(m.y);
            this.roll -= about / T.trunk;
            m.gain.addScaledVector(m.y, -about);
            const e = m.I.elements.fill(0);
            P.forEach(({ p }, i) => {
                const k = T.weights[i], { x, y, z } = m.r.subVectors(p, m.mid);
                e[0] += k * (y * y + z * z); e[4] += k * (x * x + z * z); e[8] += k * (x * x + y * y);
                e[1] -= k * x * y; e[2] -= k * x * z; e[5] -= k * y * z;
            });
            e[0] += 0.3; e[4] += 0.3; e[8] += 0.3; e[3] = e[1]; e[6] = e[2]; e[7] = e[5];
            m.turn.copy(m.gain).applyMatrix3(m.I.invert());
            for (const { p } of P) p.addScaledVector(m.r.subVectors(p, m.mid).cross(m.turn), dt);
        }

        // How hard his head is hit
        feel(dt) {
            const K = TUNING.headBlow, head = this.points[HEAD], w = s();
            this.jolt.multiplyScalar(Math.exp(-dt / K.windowS)).add(w.a.subVectors(head.p, head.was).sub(head.came).divideScalar(dt));
            const g = this.jolt.length() / K.crushS / TUNING.gravity;
            this.headG = Math.max(this.headG, g);
            if (g > K.outG) this.out = true;
        }

        // Against a bike: what of him is in one of its boxes is put out of the nearest face, and on the step's last pass
        // the two share the knock by their weights, so he stops on it and it is pushed by him
        touch(thing, dt, last) {
            const T = TUNING, P = this.points, w = s(), at = w.p, n = w.b, back = w.q.copy(thing.q).invert();
            let clear = this.clear.get(thing.key);
            if (!clear) this.clear.set(thing.key, clear = { free: new Uint8Array(FEELS.length), met: FEELS.map(() => null) });
            FEELS.forEach(([i, j], k) => {
                const a = P[i], b = P[j], radius = Math.min(T.radius[i], T.radius[j]);
                at.addVectors(a.p, b.p).multiplyScalar(0.5).sub(thing.at).applyQuaternion(back);
                let deep = 0;
                for (const [x, y, z, l, h, d] of thing.boxes) {
                    const dx = at.x - x, dy = at.y - y, dz = at.z - z;
                    const ox = l + radius - Math.abs(dx), oy = h + radius - Math.abs(dy), oz = d + radius - Math.abs(dz);
                    if (ox <= 0 || oy <= 0 || oz <= 0) continue;
                    const least = Math.min(ox, oy, oz);
                    if (least <= deep) continue;
                    deep = least;
                    n.set(least === ox ? Math.sign(dx) || 1 : 0, least === oy && least !== ox ? Math.sign(dy) || 1 : 0, least !== ox && least !== oy ? Math.sign(dz) || 1 : 0);
                }
                if (deep > 0) {
                    n.applyQuaternion(thing.q);
                    const free = clear.free[k];
                    if (free || this.t > T.leaveS) {
                        const by = free ? deep : Math.min(deep, T.leaveMs * dt / T.passes);
                        a.p.addScaledVector(n, by);
                        if (b !== a) b.p.addScaledVector(n, by);
                        if (free) (clear.met[k] || (clear.met[k] = V())).copy(n), clear.on = clear.on || {}, clear.on[k] = true;
                    }
                } else if (!last) clear.free[k] = clear.free[k] || (this.t > 0.02 ? 1 : 0);
                if (!last || !clear.on || !clear.on[k]) return;
                clear.on[k] = false;
                this.share(thing, a, b, i === j ? T.weights[i] : (T.weights[i] + T.weights[j]) / 2, clear.met[k], dt);
            });
        }

        share(thing, a, b, kg, n, dt) {
            const T = TUNING, w = s(), where = w.a.addVectors(a.p, b.p).multiplyScalar(0.5), mine = w.x.addVectors(a.pre, b.pre).sub(a.was).sub(b.was).multiplyScalar(0.5 / dt), its = thing.speed(where, w.y);
            const rel = w.z.subVectors(mine, its), into = rel.dot(n);
            let much = 0;
            if (into < 0) {
                // (hit by what is faster than he is, he may go as fast as that)
                this.most.along = Math.max(this.most.along, Math.hypot(its.x, its.z));
                much = -into * (1 + (into < -1 ? T.knock : 0)) / (1 / kg + thing.gives(where, n));
                thing.push(where, w.c.copy(n).multiplyScalar(-much));
            }
            // What he goes on with: out of it no faster than the knock sends him, and rubbed along it
            const along = rel.addScaledVector(n, -into), slides = along.length(), out = mine.dot(n) + much / kg;
            const less = slides > 1e-4 ? Math.min(slides / (1 / kg + thing.gives(where, n)) * 0.5, T.rub * much) / slides : 0;
            if (less > 0) thing.push(where, w.c.copy(along).multiplyScalar(less));
            for (const point of b === a ? [a] : [a, b]) {
                const step = w.c.subVectors(point.p, point.was), off = step.dot(n);
                // (what the push out of it added is no speed of his)
                if (off > out * dt) step.addScaledVector(n, out * dt - off);
                step.addScaledVector(along, -less / kg * dt);
                point.was.copy(point.p).sub(step);
                // (his speed from here on is that step: another touch in the same step reads it so)
                point.pre.copy(point.p);
            }
        }

        // A place of him in a wall is put out of it, and keeps little of the speed that gives it. True when it lies on its top
        stop(point, radius, dt) {
            const { p, was } = point, hit = this.walls.at(p.x, p.y, p.z, radius);
            if (!hit) return false;
            const { nx, ny, nz, deep } = hit;
            p.x += nx * deep; p.y += ny * deep; p.z += nz * deep;
            if (ny) return true;
            const over = (p.x - was.x) * nx + (p.z - was.z) * nz - TUNING.wallMs * dt;
            if (over > 0) { was.x += nx * over; was.z += nz * over; }
            return 'side';
        }

        // Every point moved by (x, z), out of a wall; `stop` takes his speed into it, and what rubbing along it costs. (It
        // took nine tenths of all his speed: he stopped dead at a wall that he only brushed, and the bike went on along it)
        shift(x, z, stop) {
            const far = Math.hypot(x, z), nx = far > 1e-9 ? x / far : 0, nz = far > 1e-9 ? z / far : 0;
            for (const { p, was } of this.points) {
                let vx = p.x - was.x, vz = p.z - was.z;
                p.x += x; p.z += z;
                if (stop) {
                    const into = -(vx * nx + vz * nz);
                    if (into > 0) {
                        vx += nx * into; vz += nz * into;
                        const along = Math.hypot(vx, vz), left = along > 1e-9 ? Math.max(0, 1 - TUNING.wallRub * into / along) : 0;
                        vx *= left; vz *= left;
                    }
                }
                was.x = p.x - vx; was.z = p.z - vz;
            }
        }

        // The speed of his middle along the ground (m/s)
        pace() {
            const { x, z } = this.way(this.along || (this.along = V()));
            return Math.hypot(x, z);
        }

        // That speed as the way he goes
        way(out) {
            let x = 0, z = 0;
            this.points.forEach(({ p, was }, i) => { x += (p.x - was.x) * TUNING.weights[i]; z += (p.z - was.z) * TUNING.weights[i]; });
            const s = this.mass * Math.max(1e-6, this.dt || 1 / 60);
            return out.set(x / s, 0, z / s);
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

        // Every whole joint kept in the way a body's goes: what is past it is turned back, and what that takes is counted
        limit() {
            const T = TUNING, P = this.points, w = this.axes(), j = this.own || (this.own = { x: V(), y: V(), z: V(), root: V(), up: V(), low: V(), front: V(), side: V(), off: V(), off2: V() });
            j.x.copy(w.x); j.y.copy(w.y); j.z.copy(w.z);
            for (const joint of this.joints) {
                if (joint.broken) continue;
                const { mid, of, side, rule, hinge } = joint, M = P[mid], E = P[mid + 1];
                this.socket(of, side, j.root);
                const a = j.up.subVectors(M.p, j.root).length();
                if (!(a > 1e-4)) continue;
                j.up.divideScalar(a);
                const slack = joint.slack || (joint.slack = [0, 0, 0]), first = this.t <= this.dt * 1.01;
                let sure = 1;
                // (one limit: how far past it he is along the unit `way`, turned back by the two ends' weights)
                const keep = (n, past, way, arm, tip, base) => {
                    if (first) slack[n] = Math.max(slack[n], past);
                    const over = past - slack[n];
                    if (!(over > 0)) return;
                    const wt = 1 / T.weights[tip], wb = 1 / T.weights[base], back = Math.min(Math.min(over, 1) * arm * sure, T.turnMs * this.dt) * T.hold / (wt + wb);
                    P[tip].p.addScaledVector(way, -back * wt);
                    P[base].p.addScaledVector(way, back * wb);
                    joint.took += back * arm;
                    // (it stops him and turns him back at backMs: put right in one short step, he would be thrown by it)
                    const far = P[tip], near = P[base], comes = j.off2.subVectors(near.p, near.was).sub(far.p).add(far.was).dot(way), extra = comes - T.backMs * this.dt;
                    if (!(extra > 0)) return;
                    far.was.addScaledVector(way, -extra * wt / (wt + wb));
                    near.was.addScaledVector(way, extra * wb / (wt + wb));
                };
                if (!hinge) {
                    const front = j.up.dot(j.z), out = j.up.dot(j.x) * side;
                    keep(0, rule.back - front, j.off.copy(j.z).negate(), a, mid, of);
                    keep(1, out - rule.out, j.off.copy(j.x).multiplyScalar(side), a, mid, of);
                    keep(2, rule.across - out, j.off.copy(j.x).multiplyScalar(-side), a, mid, of);
                    continue;
                }
                const b = j.low.subVectors(E.p, M.p).length();
                // The hinge's axis is the torso's right, square to the limb's upper half: a limb straight out to a side has none
                j.side.copy(j.x).addScaledVector(j.up, -j.x.dot(j.up));
                const square = j.side.length();
                if (!(b > 1e-4) || square < 0.35) continue;
                j.low.divideScalar(b);
                j.side.divideScalar(square);
                // (the axis is poorly known near there, so the limit comes in by degrees)
                sure = Math.min(1, (square - 0.35) / 0.3);
                // (the way an elbow folds; a knee folds the other)
                j.front.crossVectors(j.up, j.side).multiplyScalar(hinge);
                const folds = j.low.dot(j.front), aside = j.low.dot(j.side), sign = aside < 0 ? -1 : 1;
                keep(0, -folds - rule.past, j.off.copy(j.front).negate(), b, mid + 1, mid);
                keep(1, Math.abs(aside) - rule.side - rule.turns * Math.max(0, folds), j.off.copy(j.side).multiplyScalar(sign), b, mid + 1, mid);
            }
        }

        // What each joint had to bear in this step: over what it can, it breaks, and nothing but its skin holds it then
        strain(dt) {
            const T = TUNING, fade = Math.exp(-dt / T.jointS);
            // (put out of a car's side in one step he is not stopped harder than he came: along, or down from a height)
            const P = this.points, w = s(), fastest = Math.hypot(this.most.along, 5);
            // (his own way, not what put him out of a car's side in this step)
            w.b.set(0, 0, 0);
            P.forEach((point, i) => w.b.addScaledVector(point.came, T.weights[i] / this.mass / dt));
            this.lately = Math.max(w.b.length(), (this.lately === undefined ? this.most.along - 1 : this.lately) * Math.exp(-dt / T.paceS));
            for (const joint of this.joints) {
                // (and the blow: what stopped or threw its far end in this step goes through it, on a short arm)
                const at = P[joint.mid + (joint.hinge ? 1 : 0)], blow = Math.min(fastest, w.a.subVectors(at.p, at.was).sub(at.came).length() / dt);
                joint.took *= T.twist;
                // (a car stops it all at once: that blow counts whole, and not over again as a twist)
                const knock = at.knock > 0 ? Math.max(0, Math.min(fastest, at.knock) - T.blowMs) * T.weights[joint.mid + (joint.hinge ? 1 : 0)] * T.armM : 0;
                if (!knock) joint.took += Math.max(0, blow - T.blowMs) * T.weights[joint.mid + (joint.hinge ? 1 : 0)] * T.armM * dt;
                // (no more than his pace can put on it: a leg he only lies on is twisted for long, and does not break)
                const most = 2 * fastest * T.weights[joint.mid + (joint.hinge ? 1 : 0)] * joint.rule.arm * dt / T.jointS;
                joint.load = joint.load * fade + Math.min(joint.took / dt, most) + knock;
                joint.took = 0;
                if (joint.broken || !(joint.load > joint.rule.bears) || this.lately < T.breakMs) continue;
                joint.broken = true;
                // (a broken elbow or knee closes as far as the flesh lets it)
                if (joint.hinge) for (const link of this.links) if (link.root === joint.side && link.of === joint.of && link.j === joint.mid + 1) link.least *= 0.35;
            }
            for (const point of P) point.knock = 0;
        }

        // A place of him on a car: out by the side it came in through, off it with a little of the speed it hit with, and along it
        // with nearly all of the rest. So a bonnet carries him on to the windscreen, and that throws him up and over
        against(solid, i, point, radius, dt, last) {
            const T = TUNING, w = s(), met = point.met || (point.met = []), was = met[i] && met[i].t === this.t ? met[i] : null;
            const speed = w.a.subVectors(point.pre || point.p, point.was).divideScalar(dt), hit = solid(point.p, radius, speed, was ? was.key : -1);
            if (hit) {
                const into = -((speed.x - hit.vx) * hit.n.x + speed.y * hit.n.y + (speed.z - hit.vz) * hit.n.z);
                const one = was || (met[i] = { n: V() });
                if (!was) { one.t = this.t; one.into = Math.max(0, into); one.leaves = Math.max(0, -into); }
                one.key = hit.key; one.vx = hit.vx; one.vz = hit.vz; one.glass = hit.glass; one.n.copy(hit.n);
                point.p.addScaledVector(hit.n, hit.deep);
            }
            const one = met[i];
            if (!last || !one || one.t !== this.t) return;
            const rel = w.b.subVectors(point.p, point.was).divideScalar(dt);
            rel.x -= one.vx; rel.z -= one.vz;
            // (what put him out of it is no speed of his: he leaves by the blow's spring, or as he was leaving)
            const off = rel.dot(one.n), out = one.into > 1 ? Math.min(T.springMs, one.into * T.springs) : Math.max(0, Math.min(off, one.leaves + 0.3));
            rel.addScaledVector(one.n, -off);
            const slides = rel.length(), keep = slides > 1e-6 ? Math.max(0, slides - (one.glass ? T.glass : T.paint) * (one.into + T.gravity * dt)) / slides : 0;
            rel.multiplyScalar(keep).addScaledVector(one.n, out);
            rel.x += one.vx; rel.z += one.vz;
            point.was.copy(point.p).addScaledVector(rel, -dt);
            point.knock = Math.max(point.knock || 0, one.into);
            // (met by what comes at him, he may go as fast as that, and up as high as the blow sends him)
            this.most.along = Math.max(this.most.along, Math.hypot(one.vx, one.vz));
            this.most.up = Math.max(this.most.up, Math.min(T.upMs, one.into * T.upShare));
            // (the hardest he hits a windscreen, for whoever cracks it: Wreck.crack)
            if (one.glass && one.into > (this.struck ? this.struck.into : 1)) this.struck = { into: one.into, i, p: V().copy(point.p).addScaledVector(one.n, -radius), n: V().copy(one.n) };
        }

        land(point, radius, dt, last) {
            const T = TUNING, w = s();
            this.solids.forEach((solid, i) => this.against(solid, i, point, radius, dt, last));
            const met = (this.walls ? this.stop(point, radius, dt) : false);
            const y = met === true ? point.p.y : this.ground(point.p.x, point.p.z) + radius;
            if (!Number.isFinite(y)) return;
            if (met !== true && point.p.y >= y) { if (last) point.on = false; return; }
            const down = point.p.y - point.was.y;
            point.p.y = y;
            if (!last) return;
            point.on = true;
            // The ground's rise where he touches it. He goes on along the slope: a rise read as flat ground was a new fall
            // on every step, whose grip stopped him dead on any bank while the bike slid on
            const top = met === true, e = T.riseM, px = point.p.x, pz = point.p.z;
            let gx = top ? 0 : (this.ground(px + e, pz) - this.ground(px - e, pz)) / (2 * e), gz = top ? 0 : (this.ground(px, pz + e) - this.ground(px, pz - e)) / (2 * e);
            if (!Number.isFinite(gx + gz)) gx = gz = 0;
            const tilt = Math.sqrt(1 + gx * gx + gz * gz), falls = point.pre ? point.pre.y - point.was.y : 0;
            let sx = px - point.was.x, sz = pz - point.was.z;
            // (how fast he comes on to it, square to it, and what is left of his way along it)
            const into = Math.max(0, (gx * sx - falls + gz * sz) / tilt);
            sx -= gx / tilt * into; sz -= gz / tilt * into;
            // The road's grip: by his weight on it, and by how hard he comes down on it. It holds the place that touches and
            // the rest of him goes on, which is what tips him over; and the trunk rolls on its side
            const holds = this.holds ? this.holds(px, pz) : 1, bounce = down - (gx * sx + gz * sz);
            const stop = T.grip * holds * Math.max(T.gravity * dt * dt * 3, into * (1 + T.bounce));
            const trunk = point === this.points[CHEST] || point === this.points[HIPS], spine = trunk ? w.b.subVectors(this.points[CHEST].p, this.points[HIPS].p).normalize() : null;
            const turn = trunk ? this.roll * dt * radius : 0, cx = trunk ? spine.z * turn : 0, cz = trunk ? -spine.x * turn : 0;
            const slips = Math.hypot(sx + cx, sz + cz), kg = trunk ? T.weights[point === this.points[CHEST] ? CHEST : HIPS] : 0;
            const less = slips > 1e-9 ? Math.min(stop, slips / (1 + kg * radius * radius / T.trunk)) / slips : 0;
            const fx = -(sx + cx) * less, fz = -(sz + cz) * less;
            const rx = sx + fx, rz = sz + fz, still = trunk ? Math.max(0, 1 - T.rolls * holds * T.gravity * dt * dt * 3 / Math.max(1e-9, Math.hypot(rx, rz))) : 1;
            point.was.x = px - rx * still;
            point.was.z = pz - rz * still;
            // (up by the bounce, and up or down the slope with the way he goes on)
            const climbs = (gx * rx + gz * rz) * still;
            point.was.y = y - climbs + (bounce < -T.gravity * dt * 0.1 ? bounce * T.bounce : 0);
            this.most.up = Math.max(this.most.up, Math.min(T.upMs, climbs / dt));
            if (trunk) this.rubbed = (this.rubbed || 0) + kg * radius * (spine.z * fx - spine.x * fz) / dt / T.trunk;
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
            // (a rider who is one skin over joints has them follow: Cyclists.Rider)
            if (this.rig.drawn) this.rig.drawn();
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
        // (slow, he slides off it; it takes speed to turn him over)
        const pace = Math.min(1, speed / 16) ** 2;
        // (pitch over about the rider's left, roll about the way he goes)
        return out.set((cos * over - sin * roll * low) * pace, 0, (-sin * over - cos * roll * low) * pace);
    }

    // Slower than this he only topples, and the keyed fall draws that better
    const LEAST_MS = 5;
    // Two loose riders: what of one is in the other is put apart, by their weights, and the knock is shared
    function meet(one, two) {
        const T = TUNING, w = s(), n = w.a, dt = one.dt;
        if (!(dt > 0) || one.points[CHEST].p.distanceTo(two.points[CHEST].p) > 2.4) return;
        for (const i of [HEAD, CHEST, HIPS, 7, 8, 9, 10]) for (const j of [HEAD, CHEST, HIPS, 7, 8, 9, 10]) {
            const a = one.points[i], b = two.points[j], reach = T.radius[i] + T.radius[j], far = n.subVectors(a.p, b.p).length();
            if (far >= reach || far < 1e-5) continue;
            n.divideScalar(far);
            one.most.along = two.most.along = Math.max(one.most.along, two.most.along);
            const wa = 1 / T.weights[i], wb = 1 / T.weights[j], into = w.b.subVectors(a.p, a.was).dot(n) - w.c.subVectors(b.p, b.was).dot(n), by = (reach - far) / (wa + wb), hit = into < 0 ? -into / (wa + wb) : 0;
            for (const [point, sign, weight] of [[a, 1, wa], [b, -1, wb]]) {
                point.p.addScaledVector(n, sign * by * weight);
                // (put apart without speed, and the knock on top)
                point.was.addScaledVector(n, sign * (by - hit) * weight);
            }
        }
    }

    return { meet, Doll, TUNING, spin, fits, LEAST_MS };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = { Ragdoll };
