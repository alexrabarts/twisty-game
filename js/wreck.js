// A crash as it plays out (Game.beginWreck; .agent/system/world.md, "A crash"). When the player's bike hits something,
// CrashPhysics says what each side takes from it, and this moves and marks them: a car is shoved and spun and brakes to
// a stop, a rider of the group who is hit hard enough goes down, panels fold, glass cracks, parts fly (Damage), riders
// are loose bodies (Ragdoll) and the people in a car are thrown in their belts. A film camera and a slow world show it
// (CrashCine). All of it is put back under the black before the rider picks the bike up, and everything is whole again
const Wreck = (() => {
    const RULE = {
        // The share of his own speed a rider leaves the bike with, in a hit at 10 m/s and in one at 25
        keeps: [0.66, 0.84],
        // A windscreen cracks from a rider who hits it at screenMs (m/s, straight into it), as from a dent of screenM (m)
        screenMs: 4, screenM: 0.25,
        // A bike to a rider who falls on it, in its own axes: the middle and half the size of its tank, engine and seat,
        // its two wheels, its bars and its tail (m)
        bikeBoxes: [[0, 0.62, -0.05, 0.17, 0.32, 0.6], [0, 0.32, 0.7, 0.07, 0.31, 0.33], [0, 0.32, -0.68, 0.09, 0.32, 0.33], [0, 0.98, 0.42, 0.34, 0.05, 0.07], [0, 0.85, -0.78, 0.1, 0.07, 0.24]],
        // The most sparks at once, and how much of a second each one's streak is
        sparks: 160, streakS: 0.016,
        // A car brakes and scrubs sideways to a stop (m/s2), its spin dying away (a share a second), and goes no further
        // off its line than aside (m)
        brake: 6.5, scrub: 9, spinFade: 2.2, aside: 1.6,
        // One who comes up to a crash sees it from seeM and brakes at hard (m/s2)
        seeM: 60, hard: 11,
        // The grip of another's bike on its side: it stops in the picture
        grip: 1,
        // A rider of the group goes down when the hit changes his speed by this much (m/s); his bike slides at this
        // much of gravity, and is on its side after downS
        fallMs: 3.5, slide: 0.8, downS: 0.42,
        // Parts and shards: the most of each, by how bad it was; how they bounce; and what a slide keeps
        parts: 9, shards: 46, lensShards: 14, bounce: 0.34, rub: 5.5,
        // A crash with nothing hit: the bike is marked by its slide over this speed (m/s)
        slideMs: 5,
        // A bike that tumbles is broken by the ground as by a car: a knock over fromMs (m/s, that place of it into the ground)
        // dents it by perMs for each m/s over it, at most mostM, and breaks up to `parts` off it; `gapS` between two, `most` in all
        // Between knocks the road tears at what it slides on: over slideMs, about every slideM metres, by a dent of tearM
        tumble: { fromMs: 2.4, perMs: 0.022, leastM: 0.045, mostM: 0.16, parts: 3, gapS: 0.16, most: 8, slideMs: 6, slideM: 5, tearM: 0.05 },
        // Under this closing speed and this pace (m/s) a hit only stops the bike, and it is dropped where it stands
        dropMs: 9.5,
        // Into a rail that gives way: the shares of a wall's stop, turn and dent it has at the first touch, and its own dropMs
        rail: { stops: 0.12, turns: 0.35, dents: 0.35, dropMs: 5 },
        // The belt: how far it lets a chest go ahead and to a side, and the seat back (m), and how hard it holds then (a
        // second); how strongly a chest and a head come back up (1/s2) and how that dies away (1/s); how far an arm can
        // go to the dashboard and to the door (m), and how far a neck bends (rad)
        belt: { ahead: 0.16, side: 0.16, back: 0.03, stiff: 45, chest: 26, head: 60, die: 4, dash: 0.62, door: 0.34, neck: 0.75,
            // (how far off the cabin's inside they keep: m)
            room: { head: 0.06, elbow: 0.06, hand: 0.12 } },
        // The ends of a bike that stands: its wheels' and its bars', from its middle on the road (m)
        ends: [[0, 0.32, 1.02], [0, 0.32, -1.02], [0.38, 1, 0.42], [-0.38, 1, 0.42]],
        // What stands by the road (Scene.standing): how far past its own ends whatever moves looks for it (m, and s of its pace),
        // from what pace (m/s); what of a rider's weight and way a standing bike or somebody takes who is hit by him, and how
        // one on their feet goes up (m/s: at least, and a share of the way) and turns over (rad/s a m/s, and at most)
        stands: { m: 0.55, s: 0.05, fromMs: 1.2, body: 80, share: 0.55, up: [0.3, 0.13], upMost: 2.4, turn: 0.45, turnMost: 4.5 },
        // The strip of the road the camera keeps in the picture (m, from its edge to the strip's middle)
        roadIn: 1.2,
        // At rest under these (m/s, rad/s)
        stillMs: 0.35, stillSpin: 0.3
    };
    const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
    const groupOf = (other) => other && (other.carGroup || other.bikeGroup || other.group);

    class Scene {
        // `ground(x, z)` the ground's height; `other` the car or the rider that was hit ({carGroup} or {bikeGroup}), if
        // any; `traffic` what the wreck may run into
        constructor(v, { scene, ground, other = null, wall = false, traffic = null }) {
            Object.assign(this, { v, scene, ground, other, traffic, t: 0, pieces: [], shards: null, bodies: [], people: [], made: new Set(), done: false, severity: 0, closing: 0 });
            // (three takes its ids from Math.random, which the traffic's own draws read)
            const random = Math.random;
            let state = 48271;
            this.random = () => (state = (state * 16807) % 2147483647) / 2147483647;
            Math.random = this.random;
            try { this.begin(wall); } finally { Math.random = random; }
        }

        begin(wall) {
            // (what the traffic's own crash left about here is this one's from now on)
            if (this.traffic && this.traffic.wrecks) this.traffic.wrecks.hand(this);
            const { v, other } = this, lies = other && this.bodies.find(one => one.other === other), group = lies ? lies.group : groupOf(other), hit = v.riderHit;
            const heading = Number.isFinite(v.rodeYaw) ? v.rodeYaw : v.yawAngle, speed = Math.abs(Number.isFinite(v.rodeSpeed) ? v.rodeSpeed : v.speed) || 0;
            const sin = Math.sin(heading), cos = Math.cos(heading), length = CrashPhysics.KINDS.bike.length;
            // What the bikes and the riders cannot go through, for each its own: the walls and the houses about it, and the
            // trunk or the rock that was hit
            const block = !group && v.riderBlock && v.riderBlock.on ? v.riderBlock : null, post = block && { x: block.x, z: block.z, r: block.r };
            const known = typeof CrashWalls !== 'undefined' && v.environment && v.environment.route && !v.fallingOffCliff;
            this.wallsOf = (own) => (known ? new CrashWalls(v, own ? post : null) : null);
            if (known) {
                v.wreckWalls = () => this.wallsOf(true);
                // The road stops a bike by its middle: its nose is through the wall by then, and is taken back out
                const put = this.wallsOf(true).clear(RULE.ends.map(([x, y, z]) => V(x * cos + z * sin, y, z * cos - x * sin)), v.position);
                v.position.x += put.x; v.position.z += put.z;
                v.group.position.x += put.x; v.group.position.z += put.z;
                v.group.updateMatrixWorld(true);
                // (a rider whose fall began in the bike's own step, before this, goes with it)
                const rf = v.riderFall;
                if (rf && rf.on) {
                    rf.p.x += put.x; rf.p.z += put.z;
                    if (rf.doll) { rf.doll.shift(put.x, put.z, false); rf.doll.walls = v.wreckWalls(); }
                }
            }
            this.mark = v.damage || (v.damage = new Damage.Body(v.group, (o) => o === v.rider || o.userData.ghost));
            this.speed = speed;
            if (!group && !(wall && hit && hit.on)) {
                if (v.fallingOffCliff) return;
                // (however slow, it lies on what is lowest on it)
                if (v.fall && !v.fall.body) Object.assign(v.fall, { hull: Tumble.hull(v.group, this.mark.meshes()), ground: this.ground, walls: this.wallsOf(true), loose: this.loose() });
                if (speed < RULE.slideMs) return;
                // Nothing was hit: the bike goes along the road on its side
                this.sliding = true;
                this.severity = Math.max(0, Math.min(0.45, (speed - 8) / 60));
                return;
            }
            const player = CrashPhysics.body('bike', { x: v.position.x, z: v.position.z, vx: sin * speed, vz: cos * speed,
                kg: Vehicle.bikeKgOf(v.model) + Vehicle.riderKgOf(v.character) });
            const kind = this.struck = !group ? 'wall' : Scene.kindOf(other);
            // Where they met: the bike's end or side that faces the thing, and the thing's own side that faces the bike
            let nx, nz, x, z, their;
            if (group) {
                const yaw = group.rotation.y, fx = Math.sin(yaw), fz = Math.cos(yaw), pace = other.currentSpeed || other.speed || 0;
                their = CrashPhysics.body(kind, { x: group.position.x, z: group.position.z, vx: fx * pace, vz: fz * pace, kg: Scene.kgOf(other, kind) });
                ({ nx, nz, x, z } = CrashPhysics.face(player, heading, their, yaw));
                // (a thin thing by the road, a fence or a board, can be behind the bike's middle by now: it is met by the nose all the same)
                if (other.sent && sin * nx + cos * nz > -0.3) { nx = -sin; nz = -cos; x = v.position.x + sin * length / 2; z = v.position.z + cos * length / 2; }
            } else {
                nx = hit.nx; nz = hit.nz;
                const s = sin * nx + cos * nz < 0 ? 1 : -1, square = Math.min(1, Math.abs(sin * nx + cos * nz) * 2);
                x = v.position.x + sin * s * length / 2 * square - nx * 0.35;
                z = v.position.z + cos * s * length / 2 * square - nz * 0.35;
                their = CrashPhysics.body('wall', { x, z });
            }
            const out = this.out = Scene.meets(CrashPhysics.hit(player, their, { x, z, nx, nz }), other);
            // (a rail that gives way never pushes harder than it takes to bend it: it dents the bike less, and stops it over the
            // way it goes back, step by step: Tumble.Body.against)
            const soft = !group && hit.yields ? RULE.rail : null;
            if (soft) { out.a.dvx *= soft.stops; out.a.dvz *= soft.stops; out.a.spin *= soft.turns; out.a.crush *= soft.dents; }
            this.closing = out.closing;
            if (!(out.closing > 0)) { this.sliding = speed >= RULE.slideMs; this.severity = this.sliding ? Math.max(0, Math.min(0.45, (speed - 8) / 60)) : 0; return; }
            this.severity = CrashPhysics.severity(Math.max(out.a.crush, out.b.crush));
            const at = this.at = V(x, v.position.y + 0.62, z), n = V(nx, 0, nz);

            // At a crawl it is no crash to speak of: the bike stops against it and is dropped, and its rider goes down with it
            if (out.closing < (soft || RULE).dropMs && speed < RULE.dropMs) {
                this.dropped = v.dropped = true;
                this.severity = 0;
                if (v.velocity && v.velocity.set) v.velocity.set((player.vx + out.a.dvx) * 0.4, 0, (player.vz + out.a.dvz) * 0.4);
                v.fall = { kind: 'tip', t: 0, from: v.leanAngle || 0, heading: v.yawAngle, yaw: 0, down: 0, hull: Tumble.hull(v.group, this.mark.meshes()), ground: this.ground, walls: this.wallsOf(true), loose: this.loose() };
                if (group) this.shove(other, group, kind, their, out, at, n, 0);
                return;
            }

            // The bike goes on with what the hit left it, hops and swings round; its rider has his own way (Vehicle.beginRiderFall)
            if (v.velocity && v.velocity.set && !v.fallingOffCliff) {
                v.velocity.set(player.vx + out.a.dvx, 0, player.vz + out.a.dvz);
                const left = out.a.dvx * cos - out.a.dvz * sin;
                if (Math.abs(left) > 0.8) v.crashAngle = left > 0 ? -Math.abs(v.crashAngle || 0.5) : Math.abs(v.crashAngle || 0.5);
                const into = -(sin * nx + cos * nz);
                v.fall = { kind: 'lowside', t: 0, from: v.leanAngle || 0, heading: v.yawAngle, yaw: 0, down: 0, x: v.position.x, z: v.position.z, thrown:
                    { into, closing: out.closing * (soft ? soft.turns : 1), side: v.crashAngle > 0 ? 1 : -1, spin: Math.max(-7, Math.min(7, out.a.spin)) } };
            }

            const spray = out.a.crush > 0.03, parts = Math.round(RULE.parts * this.severity);
            if (spray) {
                const mine = this.mark.hit({ point: V(x, v.position.y + 0.6, z), dir: n.clone(), depth: out.a.crush, parts: Math.ceil(parts * 0.6) });
                this.throwOut(mine, V(v.velocity.x, 0, v.velocity.z), n);
            }
            // (its outline as the hit has left it)
            if (v.fall && v.fall.thrown) v.fall.jam = { front: this.mark.bent(v.frontWheel), rear: this.mark.bent(v.rearWheel) };
            if (v.fall && v.fall.thrown) v.fall.body = Scene.tumble(v.group, this.mark, v.fall.thrown, v.velocity, this.ground, undefined, v);
            if (v.fall && v.fall.body) { v.fall.body.walls = this.wallsOf(true); v.fall.body.holds = this.holds(); }
            if (group) {
                this.shove(other, group, kind, their, out, at, n, parts);
                // The rider keeps his own way until something takes it from him, and the bike's nose going down lifts him
                const over = Math.max(0, -(sin * nx + cos * nz)), solid = this.solidOf(group, kind);
                // (the harder the bike is stopped the less it holds of him: he leaves it with most of his own speed)
                const [least, most] = RULE.keeps, keeps = least + (most - least) * Math.max(0, Math.min(1, (out.closing - 10) / 15));
                v.wreckMet = { vx: player.vx * keeps + out.a.dvx * 0.1, vz: player.vz * keeps + out.a.dvz * 0.1, vy: 0.2 + over * Math.min(1.9, out.closing * 0.07), solid };
            }
            if (spray && !(other && other.person)) for (const way of group ? [1, -1] : [1]) this.sparks(group ? at : at.clone().addScaledVector(n, 0.45), n.clone().multiplyScalar(way), Math.round(44 * this.severity), V(v.velocity.x, 0, v.velocity.z).multiplyScalar(0.5));
        }

        // How the ground holds what slides (Vehicle.groundHolds)
        holds() { return typeof this.v.groundHolds === 'function' ? (x, z) => this.v.groundHolds(x, z) : null; }

        // The outline of a bike as [its points, the points that turn with its bars (Tumble.Body.outline)]. `rider`: the
        // Vehicle whose front end turns
        static outline(group, mark, rider = null) {
            if (mark.points) return [mark.points, null];
            const rig = rider && rider.steerRig, all = mark.meshes();
            if (!rig) return [Tumble.hull(group, all), null];
            const turns = new Set();
            for (const { part } of rig.parts) part.traverse(o => turns.add(o));
            const front = all.filter(mesh => turns.has(mesh));
            return [Tumble.hull(group, all.filter(mesh => !turns.has(mesh))), front.length ? { points: Tumble.hull(group, front), axis: rig.axis, point: rig.point, bar: rider.drawnBar || 0 } : null];
        }

        // A bike that was laid down on its side becomes a body of its own as it lands (Vehicle.stepFall), so what is lowest
        // on it carries it: held at a right angle it hung in the air on its bar's end and never lay on its wheels
        loose() {
            return (spin, down) => {
                const { v } = this, [points, front] = Scene.outline(v.group, this.mark, v);
                if (points.length < 8) return null;
                const body = new Tumble.Body(v.group, points, { v: V(v.velocity.x, down, v.velocity.z), spin, ground: this.ground, grip: Vehicle.FALL.slideG, front });
                body.lift();
                body.walls = this.wallsOf(true);
                body.holds = this.holds();
                return body;
            };
        }

        static tumble(group, mark, thrown, v, ground, grip, rider = null) {
            const [points, front] = Scene.outline(group, mark, rider), turned = Tumble.thrown(group, thrown);
            if (points.length < 8) return null;
            const body = new Tumble.Body(group, points, { v: V(v.x, 0, v.z).add(turned.v), spin: turned.spin, ground, grip, front });
            // (what the hit bent down stands on the road from the first frame)
            body.lift();
            body.draw(group);
            return body;
        }

        // The other one: its damage, its way to a stop, and the people on it
        // (`sure`: a bike that runs into what lies on the road goes down, however little it was slowed)
        shove(other, group, kind, their, out, at, n, parts, sure = false) {
            // (a rider of the group is its own rig, a bike of the traffic has it a level down, in a stand on a car's group)
            const crew = kind !== 'bike' ? null : other.arms ? other : other.rider && other.rider.arms ? other.rider : null;
            const b = out.b, dv = Math.hypot(b.dvx, b.dvz), rider = crew && crew.rider;
            if (other.person) { this.knock(other, b.dvx, b.dvz); return; }
            // (one that lies there already is only hit again)
            const lies = this.bodies.find(one => one.other === other);
            if (lies) { this.take(lies, b); if (b.crush > 0.03) this.dent(lies, at, n.clone().negate(), b.crush, parts); return; }
            const falls = kind === 'bike' ? sure || other.frail || dv >= RULE.fallMs : true;
            if (!falls) { other.currentSpeed = Math.max(0, (other.currentSpeed || 0) - dv); return; }
            const stood = crew && crew !== other ? { stand: crew.bikeGroup, on: group, p: crew.bikeGroup.position.clone(), q: crew.bikeGroup.rotation.clone() } : null;
            if (stood) {
                if (other.waveArm) other.waveArm.pose(0, 0);
                this.scene.attach(stood.stand);
                group = stood.stand;
                group.rotation.reorder('YXZ');
            }
            // (a bicycle weighs too little to be crushed far: its wheel buckles at any blow)
            if (b.crush > 0.02 || other.frail) {
                const mark = other.damage && other.damage.root === group ? other.damage : (other.damage = new Damage.Body(group, (o) => o === rider, kind));
                const lift = Math.min(kind === 'coach' ? 0.9 : 0.62, other.tall ? other.tall * 0.6 : 9);
                const theirs = mark.hit({ point: at.clone().setY(group.position.y - (kind === 'bike' ? 0 : 0.32) + lift), dir: n.clone().negate(), depth: b.crush, pace: dv, parts: Math.ceil(parts * 0.6), broad: kind === 'bike' ? 1 : 1.6 });
                this.throwOut(theirs, V(their.vx + b.dvx, 0, their.vz + b.dvz), n.clone().negate());
            }
            const one = { other, group, kind, crew, stood, vx: their.vx + b.dvx, vz: their.vz + b.dvz, spin: Math.max(-6, Math.min(6, b.spin)), t: 0,
                from: { x: group.position.x, y: group.position.y, z: group.position.z, yaw: group.rotation.y, order: group.rotation.order, rx: group.rotation.x, rz: group.rotation.z }, dv };
            // (what stood by the road goes no faster than its kind does, and over if it is light: Struck)
            if (other.sent) [one.vx, one.vz] = other.sent(one.vx, one.vz);
            one.met = new Map();
            one.ground = this.ground(one.from.x, one.from.z);
            // (Traffic leaves it alone until it is put back)
            other.wrecked = true;
            one.pace = other.currentSpeed;
            other.currentSpeed = 0;
            if (rider && typeof Ragdoll !== 'undefined') {
                // Its rider comes off with his own speed and the shove
                const rig = { group, rider, arms: crew.arms, legs: crew.legs, helmet: crew.helmet, lean: (crew.riderSpec && crew.riderSpec.torsoLean || 0) + (crew.riderBaseRotX || 0), drawn: crew.drawn ? () => crew.drawn() : null };
                const left = b.dvx * Math.cos(group.rotation.y) - b.dvz * Math.sin(group.rotation.y);
                one.low = left >= 0 ? 1 : -1;
                if (Ragdoll.fits(rig)) {
                    group.updateMatrixWorld(true);
                    one.rest = { p: rider.position.clone(), q: rider.quaternion.clone() };
                    one.slide = V(their.vx + b.dvx * 0.7, 0, their.vz + b.dvz * 0.7);
                    one.doll = new Ragdoll.Doll(rig, { v: V(one.slide.x, Math.min(2.2, 0.2 + dv * 0.18), one.slide.z), ground: this.ground,
                        spin: Ragdoll.spin({ kind: 'lowside', speed: Math.hypot(one.vx, one.vz) + 4, heading: group.rotation.y, low: one.low }) });
                    if (crew.fell) crew.fell(one.doll);
                }
            } else if (kind === 'bike') one.low = b.dvx * Math.cos(group.rotation.y) - b.dvz * Math.sin(group.rotation.y) >= 0 ? 1 : -1;
            else {
                if (other.waveArm) other.waveArm.pose(0, 0);
                one.belts = Belt.of(group, { vx: their.vx, vz: their.vz }, 0, kind);
            }
            if (kind === 'bike') {
                const pace = Math.hypot(one.vx - their.vx, one.vz - their.vz), yaw = group.rotation.y;
                const mark = other.damage || (other.damage = new Damage.Body(group, (o) => o === rider));
                one.body = Scene.tumble(group, mark, { into: pace > 0 ? -(b.dvx * Math.sin(yaw) + b.dvz * Math.cos(yaw)) / pace : 0, closing: out.closing, side: -one.low, spin: one.spin }, { x: one.vx, z: one.vz }, this.ground, RULE.grip);
                if (one.body && other.frail) one.body.light = true;
                if (one.body) one.body.walls = this.wallsOf(false);
                if (one.doll) one.doll.walls = this.wallsOf(false);
                for (const loose of [one.body, one.doll]) if (loose) loose.holds = this.holds();
            } else one.tilt = this.tilt(one.from, one.from.yaw, kind);
            this.bodies.push(one);
        }

        // Nobody is folded as metal is: what the two share is a push
        static meets(out, other) {
            if (other && other.person) out.b.crush = 0;
            return out;
        }

        // Somebody on their feet (Bystander), sent off at (dvx, dvz): a loose body at once. They are hit under their middle, so
        // the feet go the way of the hit and the head comes back over them
        knock(other, dvx, dvz) {
            if (other.wrecked || typeof Ragdoll === 'undefined') return;
            const S = RULE.stands, dv = Math.hypot(dvx, dvz), turn = dv > 0 ? Math.min(S.turnMost, dv * S.turn) / dv : 0;
            other.wrecked = true;
            this.made.add(other);
            const doll = new Ragdoll.Doll(other.rig(), { v: V(dvx, Math.min(S.upMost, S.up[0] + dv * S.up[1]), dvz), spin: V(-dvz * turn, 0, dvx * turn), ground: this.ground });
            doll.walls = this.wallsOf(false);
            doll.holds = this.holds();
            this.people.push({ other, doll });
        }

        // What stands by the road and gives way (`strike`: a parked vehicle, a bin, a person) is there for whatever comes at it
        // in the crash, as the traffic is: made a thing of its own just before it is reached (Struck, Bystander)
        standing(movers) {
            const { v } = this, S = RULE.stands, scenery = v.environment && v.environment.scenery, props = scenery && scenery.props;
            if (!props || typeof props.at !== 'function') return;
            const ask = (x, z, margin) => {
                const w = props.at(x, z, margin);
                return w && w !== true && typeof w.strike === 'function' ? w : null;
            };
            for (const { p, vx, vz, yaw, length } of movers) {
                const pace = Math.hypot(vx, vz);
                if (!(pace > S.fromMs)) continue;
                for (const end of [0, 0.5, -0.5]) {
                    const w = ask(p.x + Math.sin(yaw) * length * end + vx * S.s, p.z + Math.cos(yaw) * length * end + vz * S.s, S.m), thing = w && this.stood(w);
                    if (thing && !thing.wrecked && !this.near.includes(thing)) this.near.push(thing);
                }
            }
            // A rider who flies or slides into a standing bike or into somebody takes it along
            const rf = v.riderFall, dolls = [...this.bodies, ...this.people].map(one => one.doll);
            if (rf && rf.on) dolls.push(rf.doll);
            for (const doll of dolls) {
                if (!doll || doll.fresh || !(doll.pace() > S.fromMs * 2)) continue;
                const at = doll.middle(this.vs || (this.vs = V())), w = ask(at.x, at.z, 0.2), y = w ? this.ground(w.x, w.z) : 0;
                if (!w || !(w.label === 'rider' ? at.y < y + 1.8 : w.label === 'parked bike' && at.y < y + 1.1)) continue;
                const thing = this.stood(w);
                if (!thing || thing.wrecked) continue;
                const way = doll.way(this.vt || (this.vt = V()));
                if (thing.person) { this.knock(thing, way.x * S.share, way.z * S.share); continue; }
                const { group, kind, body } = Scene.moving(thing), share = S.body / (S.body + body.kg), pace = Math.hypot(way.x, way.z);
                const n = V(-way.x / (pace || 1), 0, -way.z / (pace || 1));
                this.shove(thing, group, kind, body, { closing: pace, b: { dvx: way.x * share, dvz: way.z * share, spin: 0, crush: 0 } }, at.clone(), n, 0, true);
            }
        }

        // The thing a solid `w` becomes when it is reached; null where it cannot (its model is not in)
        stood(w) {
            if (w.struck && w.struck.group) return w.struck;
            const nobody = this.nobody || (this.nobody = { group: this.v.group || {}, position: V() }), thing = w.strike(nobody, this.ground(w.x, w.z));
            if (thing && thing.person) this.made.add(thing);
            return thing || null;
        }

        // A car that slides into a bank steeper than its nose, its tail or its side clears stops against it and folds
        // there; what clears it rides up (CrashPhysics.stopsAt)
        bank(one, group) {
            const pace = Math.hypot(one.vx, one.vz);
            if (pace < 1) return;
            const size = CrashPhysics.kindOf(one.kind), wx = one.vx / pace, wz = one.vz / pace, yaw = group.rotation.y, p = group.position;
            const on = wx * Math.sin(yaw) + wz * Math.cos(yaw), aside = Math.sqrt(Math.max(0, 1 - on * on));
            const reach = Math.min(size.length / 2 / Math.max(1e-3, Math.abs(on)), size.width / 2 / Math.max(1e-3, aside));
            const x = p.x + wx * (reach - 0.4), z = p.z + wz * (reach - 0.4), a = this.ground(x, z), b = this.ground(x + wx * 0.8, z + wz * 0.8);
            const slope = (b - a) / 0.8;
            if (!(slope > CrashPhysics.stopsAt(one.kind, Math.abs(on) > 0.6 ? Math.sign(on) : 0))) return;
            const hit = pace * Math.sin(Math.atan(slope));
            one.vx *= -0.08; one.vz *= -0.08;
            one.spin *= 0.5;
            if (hit > 3 && one.other) this.dent(one, V(p.x + wx * reach, a + 0.45, p.z + wz * reach), V(-wx, 0, -wz), Math.min(0.4, (hit - 3) * 0.03), 4);
        }

        // How the ground lies under a car: its height, and how far it goes down to the nose and up to the left (rad)
        tilt({ x, z }, yaw, kind) {
            const size = CrashPhysics.kindOf(kind), l = size.length * 0.32, w = size.width * 0.42, s = Math.sin(yaw), c = Math.cos(yaw), g = this.ground;
            const nose = g(x + s * l, z + c * l), tail = g(x - s * l, z - c * l), left = g(x + c * w, z - s * w), right = g(x - c * w, z + s * w);
            const y = (nose + tail + left + right) / 4;
            if (!Number.isFinite(y) || Math.max(nose, tail, left, right) - Math.min(nose, tail, left, right) > 1.8) return null;
            return { y, x: Math.atan((tail - nose) / (2 * l)), z: Math.atan((left - right) / (2 * w)) };
        }

        // What was hit, to a body thrown at it: the bonnet, the sloped windscreen, the roof and the sides as the kind has them
        // (CrashPhysics.touch), wherever it goes by then. A place in it is told the way out, how the car goes there, and
        // whether it is glass
        solidOf(group, kind) {
            if (kind === 'bike') return null;
            const at = V(), way = V(), n = V(), back = new THREE.Quaternion(), hit = { n, deep: 0, key: -1, vx: 0, vz: 0, glass: false };
            let one = null;
            return (p, radius, speed, key) => {
                one = one || this.bodies.find(b => b.group === group) || null;
                at.subVectors(p, group.position);
                if (at.lengthSq() > 64) return null;
                const spin = one ? one.spin : 0;
                hit.vx = (one ? one.vx : 0) + spin * at.z;
                hit.vz = (one ? one.vz : 0) - spin * at.x;
                way.set(speed.x - hit.vx, speed.y, speed.z - hit.vz);
                back.copy(group.quaternion).invert();
                at.applyQuaternion(back); way.applyQuaternion(back);
                const met = CrashPhysics.touch(kind, at.x, at.y + 0.32, at.z, radius, way.x, way.y, way.z, key);
                if (!met) return null;
                n.set(met.n[0], met.n[1], met.n[2]).applyQuaternion(group.quaternion);
                hit.deep = met.deep; hit.key = met.key; hit.glass = met.n[4];
                return hit;
            };
        }

        static kgOf(other, kind) {
            if (other.kg) return other.kg;
            return kind === 'bike' && other.character ? Vehicle.bikeKgOf(other.model) + Vehicle.riderKgOf(other.character) : null;
        }

        static kindOf(other) {
            return other.bikeGroup || other.vehicleKind === 'bike' ? 'bike' : other.kind || 'hatchback';
        }

        // What was sent off by the hit meets what is in its way, the traffic and the riders and each other, by the same
        // rules: as one ball does the next
        chain(dt) {
            const { v, traffic } = this, near = this.near || (this.near = []);
            this.look = (this.look || 0) - dt;
            if (this.look <= 0) {
                this.look = 0.25;
                near.length = 0;
                const cyclists = traffic && traffic.cyclists ? traffic.cyclists.list.filter(rider => !rider.group.waiting) : [];
                if (traffic) for (const other of [...traffic.cars, ...traffic.motorcycles, ...cyclists]) {
                    const g = groupOf(other);
                    if (g && g.visible && !other.waiting && !other.wrecked && Math.hypot(g.position.x - v.position.x, g.position.z - v.position.z) < 80) near.push(other);
                }
            }
            const mine = this.mine || (this.mine = { player: true, group: v.group, kind: 'bike', met: new Map() });
            this.standing([...(v.fallingOffCliff || !v.group ? [] : [mine]), ...this.bodies].map(one => {
                const { vx, vz } = this.state(one);
                return { p: one.player ? v.position : one.group.position, vx, vz, yaw: one.group.rotation.y, length: CrashPhysics.kindOf(one.kind).length };
            }));
            this.warn(near, dt);
            if (!v.fallingOffCliff) this.pair(mine, this.bodies, dt);
            this.bodies.forEach((one, i) => this.pair(one, this.bodies.slice(i + 1), dt));
            for (const one of [mine, ...this.bodies]) for (const other of near) {
                if (other.wrecked || (one.player && v.fallingOffCliff)) continue;
                const { group, kind, body } = Scene.moving(other);
                this.meet(one, { other, group, kind, vx: body.vx, vz: body.vz, spin: 0 });
            }
        }

        // A vehicle on its way, as CrashPhysics has it
        static moving(other) {
            const group = groupOf(other), kind = Scene.kindOf(other), yaw = group.rotation.y, pace = other.currentSpeed || 0;
            return { group, kind, yaw, body: CrashPhysics.body(kind, { x: group.position.x, z: group.position.z, vx: Math.sin(yaw) * pace, vz: Math.cos(yaw) * pace, kg: Scene.kgOf(other, kind) }) };
        }

        // Whoever comes up to it on the road brakes as hard as he can
        warn(near, dt) {
            const { v } = this;
            for (const other of near) {
                if (other.wrecked || !(other.currentSpeed > 0)) continue;
                const { position: p, rotation } = groupOf(other), s = Math.sin(rotation.y), c = Math.cos(rotation.y);
                const comes = [v.position, ...this.bodies.map(one => one.group.position)].some(q => {
                    const x = q.x - p.x, z = q.z - p.z, ahead = x * s + z * c;
                    return ahead > 0 && ahead < RULE.seeM && Math.abs(x * c - z * s) < 3 + ahead * 0.12;
                });
                if (comes) other.currentSpeed = Math.max(0, other.currentSpeed - RULE.hard * dt);
            }
        }

        // The loose riders have the bikes, the cars and each other to run into
        meetRiders() {
            const { v } = this, rf = v.riderFall, dolls = this.bodies.filter(one => one.doll).map(one => one.doll);
            if (rf && rf.on && rf.doll) dolls.push(rf.doll);
            for (const one of this.people) dolls.push(one.doll);
            if (!dolls.length) return;
            const things = this.bodies.filter(one => one.body).map(one => this.thing(one, one.group, one.body, Scene.kgOf(one.other, 'bike') || 200, one, 'vx', 'vz'));
            if (v.fall && !v.fallingOffCliff) things.push(this.thing(v, v.group, v.fall.body, Vehicle.bikeKgOf(v.model), v.velocity, 'x', 'z'));
            const cars = this.bodies.filter(one => one.kind !== 'bike');
            for (const doll of dolls) {
                doll.things = things;
                if (doll.walls) doll.walls.rider = true;
                doll.solids = cars.map(one => one.solid || (one.solid = this.solidOf(one.group, one.kind)));
            }
            for (const doll of dolls) if (doll.struck) { this.crack(cars[doll.struck.i], doll.struck); doll.struck = null; }
            dolls.forEach((one, i) => { for (const two of dolls.slice(i + 1)) Ragdoll.meet(one, two); });
        }

        // The windscreen a rider lands on hard cracks there, once for each car
        crack(one, { into, p, n }) {
            if (!one || one.cracked || into < RULE.screenMs || !one.other.damage || one.other.damage.hits.length > 5) return;
            one.cracked = true;
            one.other.damage.hit({ point: p, dir: n.clone().negate(), depth: RULE.screenM, parts: 0 });
        }

        // A bike to a loose rider: where it is, its boxes, and how it takes a push. `way` with its speed along the ground
        // under `x` and `z`: whose it is besides the body's
        thing(key, group, body, kg, way, x, z) {
            return {
                key, at: group.position, q: group.quaternion, boxes: (key.other && key.other.boxes) || RULE.bikeBoxes,
                speed: (at, out) => (body ? body.speedAt(at, out) : out.set(way[x], 0, way[z])),
                gives: (at, n) => (body ? body.gives(at, n, kg) : 1 / kg),
                push: (at, much) => {
                    const far = much.length() / kg;
                    if (!(far > 0)) return;
                    way[x] += much.x / kg; way[z] += much.z / kg;
                    if (body) body.push(V().subVectors(at, body.c), much.clone().normalize(), far);
                }
            };
        }

        pair(one, list) {
            for (const two of list) this.meet(one, two);
        }

        // Two that may be in each other: a hit when they close at a pace, else the lighter gives way
        meet(one, two) {
            const { v } = this, a = this.state(one), b = this.state(two), dy = one.group.position.y - two.group.position.y;
            if (Math.abs(dy) > 1.6 || Math.hypot(a.x - b.x, a.z - b.z) > 9) return;
            const at = CrashPhysics.face(a, one.group.rotation.y, b, two.group.rotation.y);
            if (!(at.deep > 0)) return;
            const { nx, nz, x, z } = at, closing = -((a.vx - b.vx) * nx + (a.vz - b.vz) * nz), last = one.met && one.met.get(two.other);
            if (closing > 1.8 && !(this.t - last < 0.3)) {
                const out = Scene.meets(CrashPhysics.hit(a, b, { x, z, nx, nz }), two.other), n = V(nx, 0, nz), y = Math.min(one.group.position.y, two.group.position.y) + 0.6;
                const parts = Math.round(RULE.parts * 0.5 * CrashPhysics.severity(Math.max(out.a.crush, out.b.crush)));
                this.closing = out.closing;
                this.take(one, out.a);
                if (out.a.crush > 0.03) this.dent(one, V(x, y, z), n, out.a.crush, parts);
                if (this.bodies.includes(two)) {
                    this.take(two, out.b);
                    if (out.b.crush > 0.03) this.dent(two, V(x, y, z), n.clone().negate(), out.b.crush, parts);
                } else this.shove(two.other, two.group, two.kind, b, out, V(x, y, z), n, parts, true);
                (one.met || (one.met = new Map())).set(two.other, this.t);
                if (!two.other.person) this.sparks(V(x, y, z), n, Math.round(30 * CrashPhysics.severity(Math.max(out.a.crush, out.b.crush))), V(a.vx, 0, a.vz).multiplyScalar(0.5));
                return;
            }
            // (standing in each other: apart, by their weights, and nobody goes on into the other)
            const free = !this.bodies.includes(two), wa = 1 / a.kg, wb = 1 / b.kg, sum = wa + wb, push = Math.min(at.deep, 0.25);
            const p = one.player ? v.position : one.group.position, q = two.group.position;
            p.x += nx * push * wa / sum; p.z += nz * push * wa / sum;
            if (!free) { q.x -= nx * push * wb / sum; q.z -= nz * push * wb / sum; }
            if (closing > 0) {
                this.take(one, { dvx: nx * closing * wa / sum, dvz: nz * closing * wa / sum, spin: 0 });
                if (free) two.other.currentSpeed = Math.max(0, (two.other.currentSpeed || 0) - closing * wb / sum);
                else this.take(two, { dvx: -nx * closing * wb / sum, dvz: -nz * closing * wb / sum, spin: 0 });
            }
        }

        // One of them as CrashPhysics has it
        state(one) {
            const { v } = this;
            if (one.player) return CrashPhysics.body('bike', { x: v.position.x, z: v.position.z, vx: v.velocity.x, vz: v.velocity.z, spin: v.fall && v.fall.body ? v.fall.body.w.y : 0, kg: Vehicle.bikeKgOf(v.model) });
            return CrashPhysics.body(one.kind, { x: one.group.position.x, z: one.group.position.z, vx: one.vx, vz: one.vz, spin: one.spin, kg: Scene.kgOf(one.other, one.kind) });
        }

        take(one, { dvx, dvz, spin }) {
            const { v } = this;
            if (one.player) {
                v.velocity.x += dvx; v.velocity.z += dvz;
                if (v.fall && v.fall.body) v.fall.body.w.y = Math.max(-7, Math.min(7, v.fall.body.w.y + spin));
            } else { one.vx += dvx; one.vz += dvz; one.spin = Math.max(-6, Math.min(6, one.spin + spin)); }
        }

        // What the ground, a kerb or a wall does to a bike that rolls over it (Tumble.Body.knocked)
        knocks(dt) {
            const T = RULE.tumble, { v } = this, all = this.bodies.filter(one => one.kind === 'bike');
            if (this.mine && !v.fallingOffCliff && !this.dropped) all.unshift(this.mine);
            for (const one of all) {
                const body = one.player ? v.fall && v.fall.body : one.body;
                let knock = body && body.knocked && body.knocked();
                if (body && !(knock && knock.into >= T.fromMs)) knock = this.torn(one, body, dt);
                if (!knock || (one.knocks || 0) >= T.most || this.t - (one.knockT === undefined ? -1 : one.knockT) < T.gapS) continue;
                one.knocks = (one.knocks || 0) + 1;
                one.knockT = this.t;
                const over = Math.max(0, knock.into - T.fromMs), was = this.closing;
                // (they leave it with the knock's own force, not the first hit's)
                this.closing = knock.into;
                this.dent(one, knock.p, knock.n, knock.tear ? T.tearM : Math.min(T.mostM, T.leastM + over * T.perMs), Math.min(T.parts, 1 + Math.floor(over / 1.5)), true);
                this.closing = was;
                const { x, z } = body.v;
                if (!v.groundHolds || !(this.holds()(knock.p.x, knock.p.z) > 1)) this.sparks(knock.p, knock.n, Math.min(24, Math.round(6 + over * 4)), V(x, 0, z).multiplyScalar(0.7));
            }
        }

        // What a slide tears at: a place of it that is on the road, every few metres
        torn(one, body, dt) {
            const T = RULE.tumble, pace = Math.hypot(body.v.x, body.v.z), on = (body.down || []).filter(at => !at.tyre);
            if (!(pace > T.slideMs) || !on.length) return null;
            one.slid = (one.slid || 0) + pace * dt;
            if (one.slid < (one.tears || (one.tears = T.slideM * (0.5 + this.random())))) return null;
            one.slid = 0;
            one.tears = T.slideM * (0.6 + 0.8 * this.random());
            const at = on[Math.floor(this.random() * on.length)];
            return { into: Math.min(T.fromMs + 1.4, pace * 0.2), p: V(at.x + body.c.x, at.y + body.c.y, at.z + body.c.z), n: V(0, 1, 0), tear: true };
        }

        // `again`: a knock of a tumble, counted by itself
        dent(one, point, dir, depth, parts, again = false) {
            const mark = one.player ? this.mark : one.other.damage;
            if (!mark || (!again && mark.hits.length > 5 + (one.knocks || 0))) return;
            this.throwOut(mark.hit({ point, dir, depth, parts, broad: one.kind === 'bike' ? 1 : 1.6 }), one.player ? V(this.v.velocity.x, 0, this.v.velocity.z) : V(one.vx, 0, one.vz), dir);
            // (its outline is another now)
            const { fall } = this.v, body = one.player ? fall && fall.body : one.body;
            if (body) body.outline(...Scene.outline(one.group, mark, one.player ? this.v : null));
            if (one.player && body && fall.thrown) fall.jam = { front: mark.bent(this.v.frontWheel), rear: mark.bent(this.v.rearWheel) };
        }

        // Parts and glass on their way, with the vehicle's own speed and off along the hit
        throwOut({ loose, broken }, speed, n) {
            const r = this.random, kick = Math.min(9, 1.5 + this.closing * 0.22);
            for (const mesh of loose) {
                this.scene.add(mesh);
                this.pieces.push({ mesh, half: Math.max(0.02, mesh.userData.size * 0.16), v: V(speed.x * 0.8 + (n.x + (r() - 0.5) * 1.3) * kick * r(), 1.2 + r() * kick * 0.55, speed.z * 0.8 + (n.z + (r() - 0.5) * 1.3) * kick * r()),
                    axis: V(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), spin: 4 + r() * 14, still: false });
            }
            const count = Math.round(RULE.shards * Math.max(0.2, this.severity));
            const panes = broken.filter(one => one.tint === null), lenses = broken.filter(one => one.tint !== null);
            for (const { at } of panes.slice(0, 2)) this.shatter(at, speed, n, Math.round(count / Math.min(2, panes.length)));
            for (const { at, tint } of lenses.slice(0, 5)) this.shatter(at, speed, n, RULE.lensShards, tint);
        }

        // Bright streaks from (at), off along `n`, with `speed` of what they came off
        sparks(at, n, count, speed) {
            const r = this.random;
            if (!this.glow) {
                const geometry = new THREE.BufferGeometry();
                geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RULE.sparks * 6), 3).setUsage(THREE.DynamicDrawUsage));
                const mesh = new THREE.LineSegments(geometry, Damage.materials().spark);
                mesh.frustumCulled = false;
                this.scene.add(mesh);
                this.glow = { mesh, list: [], next: 0 };
            }
            for (let i = 0; i < count; i++) {
                const pace = 2 + r() * r() * 11;
                this.glow.list[this.glow.next] = { p: V(at.x + (r() - 0.5) * 0.25, at.y + (r() - 0.5) * 0.15, at.z + (r() - 0.5) * 0.25), left: 0.12 + r() * 0.5,
                    v: V(speed.x + (n.x + (r() - 0.5) * 1.5) * pace, 0.5 + r() * pace * 0.55, speed.z + (n.z + (r() - 0.5) * 1.5) * pace) };
                this.glow.next = (this.glow.next + 1) % RULE.sparks;
            }
        }

        // (`tint`: a lamp's lens in that colour, off a place as small as it is; none: a pane)
        shatter(at, speed, n, count, tint = null) {
            const r = this.random, list = [], kick = Math.min(8, 2 + this.closing * 0.18);
            for (let i = 0; i < count; i++) {
                const size = 0.012 + r() * r() * (tint === null ? 0.05 : 0.03), wide = tint === null ? 1 : 0.4;
                list.push({ p: V(at.x + (r() - 0.5) * 0.35 * wide, at.y + (r() - 0.5) * 0.25 * wide, at.z + (r() - 0.5) * 0.35 * wide), axis: V(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), a: r() * 6, spin: 6 + r() * 20, size,
                    v: V(speed.x * 0.7 + (n.x + (r() - 0.5) * 1.8) * kick * r(), 0.6 + r() * kick * 0.5, speed.z * 0.7 + (n.z + (r() - 0.5) * 1.8) * kick * r()), still: false });
            }
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 9), 3).setUsage(THREE.DynamicDrawUsage));
            geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 9), 3).setUsage(THREE.DynamicDrawUsage));
            const mesh = new THREE.Mesh(geometry, Damage.shards(tint));
            mesh.frustumCulled = false;
            this.scene.add(mesh);
            (this.shards || (this.shards = [])).push({ mesh, list });
        }

        // Whether everything the crash set going lies or stands still: the bikes, the cars and the riders
        still() {
            const { v } = this, rf = v.riderFall, turns = (body) => !!body && body.w.length() > RULE.stillSpin;
            if (Math.hypot(v.velocity.x, v.velocity.z) > RULE.stillMs || turns(v.fall && v.fall.body)) return false;
            if (rf && rf.on && rf.doll && rf.doll.pace() > RULE.stillMs) return false;
            if (this.people.some(one => one.doll.pace() > RULE.stillMs)) return false;
            return this.bodies.every(one => Math.hypot(one.vx, one.vz) <= RULE.stillMs && !(one.body ? turns(one.body) : Math.abs(one.spin) > RULE.stillSpin) && !(one.doll && one.doll.pace() > RULE.stillMs));
        }

        // What the camera has to hold: every vehicle and rider the crash has reached, and how far each goes round its middle (m).
        // For a bike or a rider off the road, the nearest strip of the road too: how far off they are shows against it
        cast() {
            const { v } = this, rf = v.riderFall, list = [], add = (x, y, z, r) => list.push({ x, y, z, r });
            add(v.position.x, v.position.y + 0.5, v.position.z, 1.1);
            this.roadside(v.position, add);
            if (rf && rf.on) { add(rf.p.x, rf.p.y, rf.p.z, 0.9); this.roadside(rf.p, add); }
            for (const one of this.bodies) {
                const p = one.group.position, { length } = CrashPhysics.kindOf(one.kind);
                add(p.x, p.y + 0.5, p.z, length / 2);
                if (one.doll) { const m = one.doll.middle(this.vm || (this.vm = V())); add(m.x, m.y, m.z, 0.9); }
            }
            for (const { doll } of this.people || []) { const m = doll.middle(this.vm || (this.vm = V())); add(m.x, m.y, m.z, 0.9); }
            return list;
        }

        // The nearest edge of the ride's road to a place off it, ROAD_IN m in from the edge
        roadside({ x, z }, add) {
            const { v } = this, route = v.environment && v.environment.route;
            if (!route || !route.points || route.points.length < 2 || typeof route.nearestSegment !== 'function') return;
            const last = route.points.length - 2, range = typeof v.getSegmentSearchRange === 'function' ? v.getSegmentSearchRange(40) : { start: 0, end: last }, clamp = i => Math.max(0, Math.min(last, i));
            const on = route.nearestSegment(x, z, clamp(range.start), clamp(range.end), this.roadAt || (this.roadAt = {})), dx = x - on.x, dz = z - on.z, far = Math.hypot(dx, dz), half = on.width / 2;
            if (!(far > half)) return;
            const out = (half - RULE.roadIn) / far;
            add(on.x + dx * out, on.y + 0.1, on.z + dz * out, RULE.roadIn);
        }

        // One step of the physics' own time
        step(dt) {
            if (this.done || !(dt > 0)) return;
            this.t += dt;
            // (what a slide marks, once the bike is on its side)
            if (!this.dropped && this.v.crashed && !this.marked && !this.v.fallingOffCliff && (this.sliding || this.out) && this.t > 0.35 && this.speed > RULE.slideMs) {
                this.marked = true;
                const low = this.v.crashAngle > 0 ? -1 : 1, off = this.mark.mirror(low);
                this.mark.scrape(low);
                // (not in the same step as a knock: each takes its share of a frame)
                if (this.mine) this.mine.knockT = this.t;
                // (the mirror it lies on is ground off, and what is left lies lower)
                if (off.length) {
                    this.throwOut({ loose: off, broken: [] }, V(this.v.velocity.x, 0, this.v.velocity.z), V(0, 0, 0));
                    const { fall } = this.v;
                    if (fall && fall.body) fall.body.outline(...Scene.outline(this.v.group, this.mark, this.v));
                    else if (fall && fall.hull) fall.hull = Tumble.hull(this.v.group, this.mark.meshes());
                }
            }
            // (metal throws sparks off a hard road, none out of the grass)
            if (this.v.speed > 7 && this.t > 0.3 && this.v.scrapes() && !(this.v.marks && this.v.groundHolds(this.v.position.x, this.v.position.z) > 1) && this.v.position.y - this.ground(this.v.position.x, this.v.position.z) < 0.3) {
                this.spark = (this.spark || 0) - dt;
                if (this.spark <= 0) {
                    this.spark = 0.07;
                    const way = V(this.v.velocity.x, 0, this.v.velocity.z);
                    this.sparks(V(this.v.position.x, this.v.position.y + 0.06, this.v.position.z), way.clone().normalize().negate(), Math.round(Math.min(9, 2 + this.v.speed * 0.4)), way.multiplyScalar(0.75));
                }
            }
            for (const one of this.bodies) this.move(one, dt);
            for (const one of this.people) one.doll.step(dt);
            this.chain(dt);
            this.knocks(dt);
            this.meetRiders();
            if (this.glow) for (const spark of this.glow.list) {
                if (!(spark.left > 0)) continue;
                spark.left -= dt;
                spark.v.y -= 9.81 * dt;
                spark.p.addScaledVector(spark.v, dt);
                const y = this.ground(spark.p.x, spark.p.z) + 0.01;
                if (spark.p.y < y) { spark.p.y = y; spark.v.y *= -0.4; spark.v.x *= 0.7; spark.v.z *= 0.7; }
            }
            for (const piece of this.pieces) if (!piece.still) this.fly(piece, piece.mesh.position, piece.half, dt);
            for (const { list } of this.shards || []) for (const shard of list) if (!shard.still) { shard.a += shard.spin * dt; this.fly(shard, shard.p, 0.006, dt); }
        }

        fly(one, p, half, dt) {
            one.v.y -= 9.81 * dt;
            p.addScaledVector(one.v, dt);
            if (one.mesh) one.mesh.rotateOnWorldAxis(one.axis, one.spin * dt);
            const y = this.ground(p.x, p.z) + half;
            if (!(p.y < y)) return;
            p.y = y;
            if (one.v.y < 0) one.v.y *= -RULE.bounce;
            one.spin *= 0.55;
            const pace = Math.hypot(one.v.x, one.v.z), keep = pace > 0 ? Math.max(0, pace - RULE.rub * dt * 4) / pace : 0;
            one.v.x *= keep; one.v.z *= keep;
            if (pace < 0.3 && Math.abs(one.v.y) < 0.4) one.still = true;
        }

        move(one, dt) {
            const { group, from } = one, g = group.rotation, yaw = g.y, fx = Math.sin(yaw), fz = Math.cos(yaw);
            one.t += dt;
            if (one.other.tip) one.other.tip(dt);
            if (one.body) {
                const { body } = one, x = one.x === undefined ? group.position.x : one.x, z = one.z === undefined ? group.position.z : one.z;
                // (what pushed it along or round since the last step is taken over: chain)
                if (one.x !== undefined) body.w.y += one.spin - one.turn;
                body.v.x = one.vx; body.v.z = one.vz;
                body.step(dt, one.vx * dt + group.position.x - x, one.vz * dt + group.position.z - z);
                body.draw(group);
                Object.assign(one, { vx: body.v.x, vz: body.v.z, spin: body.w.y, turn: body.w.y, x: group.position.x, z: group.position.z });
                group.updateMatrixWorld(true);
                if (one.doll) one.doll.step(dt);
                return;
            }
            if (one.kind === 'bike') {
                const pace = Math.hypot(one.vx, one.vz), keep = pace > 0 ? Math.max(0, pace - RULE.slide * 9.81 * dt) / pace : 0;
                one.vx *= keep; one.vz *= keep;
                const x = Math.min(1, one.t / RULE.downS), down = x * x;
                g.z = from.rz * (1 - down) - one.low * Math.PI / 2 * down;
                g.x = from.rx * (1 - down);
                one.lift = 0.3 * down;
            } else {
                // Along itself it brakes, across itself it scrubs
                let ahead = one.vx * fx + one.vz * fz, side = one.vx * fz - one.vz * fx;
                const less = (v, by) => (Math.abs(v) <= by ? 0 : v - Math.sign(v) * by);
                ahead = less(ahead, RULE.brake * dt); side = less(side, RULE.scrub * dt);
                one.vx = ahead * fx + side * fz; one.vz = ahead * fz - side * fx;
                // (rocked by the hit, and down at the nose as it brakes)
                const rock = Math.exp(-one.t * 3) * Math.sin(one.t * 11) * Math.min(0.09, one.dv * 0.02);
                g.z = from.rz + rock;
                g.x = from.rx + (Math.abs(ahead) > 0.5 ? 0.02 : 0) + rock * 0.3;
                one.lift = 0;
                one.rockX = g.x - from.rx; one.rockZ = rock;
            }
            one.spin *= Math.exp(-RULE.spinFade * dt);
            g.y += one.spin * dt;
            if (one.kind !== 'bike') this.bank(one, group);
            const p = group.position, sx = Math.sin(from.yaw), cz = Math.cos(from.yaw);
            p.x += one.vx * dt; p.z += one.vz * dt;
            if (one.kind !== 'bike') {
                const off = (p.x - from.x) * cz - (p.z - from.z) * sx, over = Math.abs(off) - RULE.aside;
                if (over > 0) { p.x -= Math.sign(off) * over * cz; p.z += Math.sign(off) * over * sx; }
            }
            const lies = one.tilt && this.tilt(p, g.y, one.kind);
            if (lies) {
                // (turned across a slope it lies as the slope does there, all four wheels on it)
                g.x += lies.x - one.tilt.x; g.z += lies.z - one.tilt.z;
                // (rocked or down at the nose, its lowest wheel stays on the road)
                p.y = from.y + lies.y - one.tilt.y + Math.abs(one.rockX || 0) * 1.35 + Math.abs(one.rockZ || 0) * 0.75;
                group.updateMatrixWorld(true);
                if (one.belts) one.belts.step(dt, one);
                return;
            }
            const y = this.ground(p.x, p.z);
            if (Number.isFinite(y) && Number.isFinite(one.ground) && Math.abs(y - one.ground - (p.y - from.y - (one.was || 0))) < 1.5) p.y = from.y + y - one.ground + one.lift;
            one.was = one.lift;
            group.updateMatrixWorld(true);
            if (one.doll) {
                one.doll.step(dt);
            }
            if (one.belts) one.belts.step(dt, one);
        }

        // Once a drawn frame
        draw() {
            for (const one of this.bodies) {
                if (one.doll) one.doll.draw();
                if (one.belts) one.belts.draw();
            }
            for (const { doll } of this.people) doll.draw();
            const a = this.va || (this.va = V()), b = this.vb || (this.vb = V()), c = this.vc || (this.vc = V());
            if (this.glow) {
                const P = this.glow.mesh.geometry.attributes.position;
                this.glow.list.forEach(({ p, v, left }, i) => {
                    const k = left > 0 ? RULE.streakS * Math.min(1, left * 6) : 0;
                    P.setXYZ(i * 2, p.x, p.y, p.z);
                    P.setXYZ(i * 2 + 1, p.x - v.x * k, p.y - v.y * k, p.z - v.z * k);
                });
                P.needsUpdate = true;
            }
            for (const { mesh, list } of this.shards || []) {
                const P = mesh.geometry.attributes.position, N = mesh.geometry.attributes.normal;
                list.forEach((shard, i) => {
                    a.set(1, 0.2, 0).applyAxisAngle(shard.axis, shard.a); b.set(-0.2, 0, 1).applyAxisAngle(shard.axis, shard.a);
                    c.crossVectors(a, b).normalize();
                    const { p, size } = shard;
                    P.setXYZ(i * 3, p.x + a.x * size, p.y + a.y * size, p.z + a.z * size);
                    P.setXYZ(i * 3 + 1, p.x + b.x * size, p.y + b.y * size, p.z + b.z * size);
                    P.setXYZ(i * 3 + 2, p.x - (a.x + b.x) * size * 0.6, p.y - (a.y + b.y) * size * 0.6, p.z - (a.z + b.z) * size * 0.6);
                    for (let k = 0; k < 3; k++) N.setXYZ(i * 3 + k, c.x, c.y, c.z);
                });
                P.needsUpdate = N.needsUpdate = true;
            }
        }

        // The road is clear again: the pieces go, the others are back on their way, and every one of them is whole again
        end() {
            if (this.done) return;
            this.done = true;
            for (const { mesh } of this.pieces) { mesh.removeFromParent(); mesh.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); }
            if (this.glow) { this.glow.mesh.removeFromParent(); this.glow.mesh.geometry.dispose(); }
            for (const { mesh } of this.shards || []) { mesh.removeFromParent(); mesh.geometry.dispose(); }
            // (and everybody is on their feet again)
            for (const one of this.made) { one.wrecked = false; one.up(); }
            for (const one of this.bodies) {
                const { other, group, from } = one;
                other.wrecked = false;
                // (what stood by the road stays as the crash left it)
                if (other.keeps) { other.rest(); continue; }
                group.position.set(from.x, from.y, from.z);
                group.rotation.set(from.rx, from.yaw, from.rz, from.order);
                if (one.doll) {
                    one.doll.rest();
                    if (one.crew.fell) one.crew.fell(null);
                    one.crew.rider.position.copy(one.rest.p);
                    one.crew.rider.quaternion.copy(one.rest.q);
                }
                if (one.belts) one.belts.end();
                if (other.damage) { other.damage.undo(); other.damage.hits.length = 0; }
                if (one.stood) {
                    const { stand, on, p, q } = one.stood;
                    on.add(stand);
                    stand.position.copy(p);
                    stand.rotation.copy(q);
                }
                other.currentSpeed = one.pace || 0;
            }
            this.mark.undo();
            this.mark.hits.length = 0;
        }
    }

    // Two of the traffic that ran into each other, with no player in it (RoadWrecks): `at` where and how they met
    // (CrashPhysics.face, the way out of b toward a). It goes to sleep once all lie still, and wakes when it is run into
    class Meeting extends Scene {
        constructor(a, b, at, { scene, ground, traffic, environment, index }) {
            const p = groupOf(b).position, whole = { undo() {}, hits: [], root: null };
            // (a stand-in for the player, who is not there: it takes no part)
            const nobody = Object.assign(Object.create(Vehicle.prototype), { position: V(at.x, p.y, at.z), velocity: V(), speed: 0, group: null, crashed: false, fallingOffCliff: true, riderFall: null, fall: null,
                damage: whole, two: [a, b, at], environment, currentRoadSegment: index, getSegmentSearchRange: () => ({ start: Math.max(0, index - 40), end: index + 40 }) });
            super(nobody, { scene, ground, traffic });
        }

        begin() {
            const { v } = this, [a, b, { nx, nz, x, z }] = v.two, A = Scene.moving(a), B = Scene.moving(b);
            this.mark = v.damage;
            this.wallsOf = () => (typeof CrashWalls !== 'undefined' ? new CrashWalls(v) : null);
            const out = this.out = CrashPhysics.hit(A.body, B.body, { x, z, nx, nz });
            this.closing = out.closing;
            this.severity = CrashPhysics.severity(Math.max(out.a.crush, out.b.crush));
            const point = V(x, Math.min(A.group.position.y, B.group.position.y) + 0.62, z), n = V(nx, 0, nz), parts = Math.round(RULE.parts * this.severity);
            this.shove(b, B.group, B.kind, B.body, out, point, n, parts, true);
            this.shove(a, A.group, A.kind, A.body, { ...out, a: out.b, b: out.a }, point, n.clone().negate(), parts, true);
            for (const way of [1, -1]) this.sparks(point, n.clone().multiplyScalar(way), Math.round(30 * this.severity), V(A.body.vx, 0, A.body.vz).multiplyScalar(0.4));
        }

        // (the traffic looks out for itself: RoadWrecks.round)
        warn() {}

        step(dt) {
            if (this.done || !(dt > 0)) return;
            if (!this.asleep) super.step(dt);
            else { this.t += dt; this.chain(dt); }
            const still = this.still();
            this.stillS = still ? (this.stillS || 0) + dt : 0;
            this.asleep = this.stillS > 0.8;
        }
    }

    // The people in a car, each a loose body on the seat with the belt on: the chest hangs from the hips and is caught by
    // the belt, the head goes on from the neck, and the arms fly off the wheel or the lap (People.sit has the joints and
    // whose each vertex is). All of it is in the car's own axes, where the car's changes of speed throw them
    // The inside of each car's cabin, in the axes of its model (m, y from the road): planes [x, y, z, how far out], none of
    // the people's places past any of them. As the models are: the roof's lining, the doors, the side windows (which lean
    // in to the roof), the windscreen and what is behind the last seat
    const CABINS = {
        hatchback: [[0, 1, 0, 1.38], [1, 0, 0, 0.82], [1, 0.4, 0, 1.24], [0, 1.775, 1, 2.79], [0, 0, -1, 1.5]],
        van: [[0, 1, 0, 1.75], [1, 0, 0, 0.83], [1, 0.1, 0, 0.99], [0, 0.88, 1, 2.27], [0, 0, -1, 0.12]],
        sports: [[0, 1, 0, 1.18], [1, 0, 0, 0.78], [1, 0.9, 0, 1.66], [0, 1.7, 1, 2.16], [0, 0, -1, 0.98]],
        camper: [[0, 1, 0, 2.02], [1, 0, 0, 0.93], [0, 1.133, 1, 4.34], [0, 0, -1, 3.44]],
        coach: [[0, 1, 0, 3.39], [1, 0, 0, 1.24], [0, 0.35, 1, 6.8], [0, 0, -1, 5.66]],
        // (an open car has doors, a windscreen and a back, and no roof)
        coupe90: [[0, 1, 0, 1.29], [1, 0, 0, 0.74], [1, 0.4, 0, 1.09], [0, 1.791, 1, 2.43], [0, 0, -1, 1.37]],
        coupe00: [[0, 1, 0, 1.33], [1, 0, 0, 0.79], [1, 0.4, 0, 1.12], [0, 2.046, 1, 2.83], [0, 0, -1, 1.39]],
        saloon00: [[0, 1, 0, 1.36], [1, 0, 0, 0.76], [1, 0.4, 0, 1.13], [0, 1.9, 1, 2.72], [0, 0, -1, 1.38]],
        saloon05: [[0, 1, 0, 1.35], [1, 0, 0, 0.8], [1, 0.4, 0, 1.16], [0, 1.87, 1, 2.6], [0, 0, -1, 1.42]],
        tourer05: [[0, 1, 0, 1.37], [1, 0, 0, 0.8], [1, 0.4, 0, 1.16], [0, 1.87, 1, 2.6], [0, 0, -1, 1.42]],
        saloon12: [[0, 1, 0, 1.35], [1, 0, 0, 0.81], [1, 0.4, 0, 1.17], [0, 1.816, 1, 2.55], [0, 0, -1, 1.42]],
        tourer12: [[0, 1, 0, 1.36], [1, 0, 0, 0.81], [1, 0.4, 0, 1.17], [0, 1.816, 1, 2.55], [0, 0, -1, 1.42]],
        hatch05: [[0, 1, 0, 1.42], [1, 0, 0, 0.79], [1, 0.4, 0, 1.16], [0, 1.947, 1, 2.98], [0, 0, -1, 1.27]],
        popup: [[1, 0, 0, 0.75], [0, 1.812, 1, 2.04], [0, 0, -1, 0.82]],
        roadster: [[1, 0, 0, 0.78], [0, 1.859, 1, 2.06], [0, 0, -1, 0.84]],
        longnose: [[1, 0, 0, 0.79], [0, 1.775, 1, 2.08], [0, 0, -1, 0.82]],
        highrev: [[0, 1, 0, 1.2], [1, 0, 0, 0.78], [1, 0.4, 0, 1.04], [0, 1.474, 1, 1.71], [0, 0, -1, 0.9]],
        flatsix: [[0, 1, 0, 1.23], [1, 0, 0, 0.81], [1, 0.4, 0, 1.11], [0, 1.776, 1, 2.29], [0, 0, -1, 0.75]],
        flatsix96: [[0, 1, 0, 1.23], [1, 0, 0, 0.79], [1, 0.4, 0, 1.09], [0, 1.776, 1, 2.29], [0, 0, -1, 0.75]],
        flatsix84: [[0, 1, 0, 1.25], [1, 0, 0, 0.76], [1, 0.4, 0, 1.06], [0, 1.776, 1, 2.27], [0, 0, -1, 0.9]],
        midlight: [[0, 1, 0, 1.05], [1, 0, 0, 0.77], [1, 0.4, 0, 1.0], [0, 2.264, 1, 2.5], [0, 0, -1, 0.67]],
        tiny: [[0, 1, 0, 1.27], [1, 0, 0, 0.6], [1, 0.4, 0, 1.07], [0, 1.086, 1, 1.61], [0, 0, -1, 0.93]],
        bubble: [[0, 1, 0, 1.42], [1, 0, 0, 0.73], [1, 0.4, 0, 1.15], [0, 1.711, 1, 2.68], [0, 0, -1, 1.22]],
        crossover: [[0, 1, 0, 1.52], [1, 0, 0, 0.87], [1, 0.4, 0, 1.24], [0, 1.786, 1, 2.94], [0, 0, -1, 1.52]],
        offroader: [[0, 1, 0, 1.87], [1, 0, 0, 0.74], [1, 0.4, 0, 1.52], [0, 0.491, 1, 1.26], [0, 0, -1, 1.22]]
    };
    CABINS.estate = CABINS.hatchback;
    // (a plane to a side stands for both sides)
    const planesOf = (kind) => (CABINS[kind] || []).flatMap(([x, y, z, far]) => (x ? [1, -1] : [1]).map(side => {
        const long = Math.hypot(x, y, z);
        return { n: V(x * side / long, y / long, z / long), far: far / long };
    }));

    const Belt = {
        CABINS, planesOf,
        of(group, was, spin = 0, kind = '') {
            let people = null;
            const apart = [];
            // (the levels further off have dark panes and nobody: People)
            group.traverse(o => { if (o.name === 'people' && o.isMesh) people = o; });
            if (!people || !people.geometry.userData.folk) return null;
            people.parent.traverse(o => { if (o.name === 'driver_arm' || o.name === 'driver_hand') apart.push({ o, upper: o.name === 'driver_arm' && !apart.length, p: o.position.clone(), q: o.quaternion.clone() }); });
            const shape = people.geometry, geometry = Damage.close(Damage.open(shape), shape), at = geometry.attributes.position, normal = geometry.attributes.normal;
            at.setUsage(THREE.DynamicDrawUsage); normal.setUsage(THREE.DynamicDrawUsage);
            people.geometry = geometry;
            people.frustumCulled = false;
            const folk = shape.userData.folk.map(body => new Belt.Body(body, planesOf(kind)));
            const last = { vx: was.vx, vz: was.vz, spin };
            return {
                folk,
                step(dt, one) {
                    if (!(dt > 0)) return;
                    const yaw = group.rotation.y, s = Math.sin(yaw), c = Math.cos(yaw), dx = one.vx - last.vx, dz = one.vz - last.vz;
                    const change = { x: dx * c - dz * s, z: dx * s + dz * c, spin: one.spin - last.spin, turn: one.spin };
                    Object.assign(last, { vx: one.vx, vz: one.vz, spin: one.spin });
                    for (const body of folk) body.step(dt, change);
                },
                draw() {
                    for (const body of folk) body.draw(shape.attributes, at, normal, apart);
                    at.needsUpdate = normal.needsUpdate = true;
                },
                end() {
                    people.geometry = shape;
                    geometry.dispose();
                    for (const { o, p, q } of apart) { o.position.copy(p); o.quaternion.copy(q); }
                }
            };
        }
    };

    Belt.Body = class {
        // `cabin` the planes that shut the cabin in (planesOf)
        constructor(body, cabin = []) {
            const point = (p, on, hold) => ({ p: p.clone(), rest: p.clone(), v: V(), on, far: p.distanceTo(on.p || on), hold });
            const B = RULE.belt;
            this.body = body;
            this.hip = body.hip;
            this.neck = point(body.neck, body.hip, B.chest);
            this.crown = point(body.crown, this.neck, B.head);
            this.arms = body.arms.map(({ shoulder, elbow, hand, side, apart }) => {
                const root = { p: shoulder.clone(), rest: shoulder.clone() };
                const mid = point(elbow, root, 0);
                return { side, apart, root, elbow: mid, hand: point(hand, mid, 0) };
            });
            this.turn = new THREE.Quaternion();
            this.points = [this.neck, this.crown, ...this.arms.flatMap(({ elbow, hand }) => [elbow, hand])];
            this.lap = body.hip.y + 0.09 * body.size;
            this.w = V();
            this.u = V();
            // Each place keeps this far off the cabin's inside: the hair, a sleeve, the fingers past the wrist (less where
            // the seat has it nearer than that)
            const room = (one, much) => { one.room = cabin.map(({ n, far }) => ({ n, far: Math.max(one.rest.dot(n), far - much) })); };
            room(this.crown, RULE.belt.room.head);
            for (const { elbow, hand } of this.arms) { room(elbow, RULE.belt.room.elbow); room(hand, RULE.belt.room.hand); }
        }

        // `one` inside the cabin and still as far from what it hangs on as it is long
        inside(one) {
            const { p, room, far } = one, on = one.on.p || one.on;
            if (!room) return;
            for (let go = 0; go < 8; go++) {
                let out = false;
                for (const { n, far: most } of room) {
                    const over = p.dot(n) - most;
                    if (over > 1e-4) { p.addScaledVector(n, -over); out = true; }
                }
                if (!out) return;
                const long = w2(p, on);
                if (long > 1e-6) p.sub(on).multiplyScalar(far / long).add(on);
            }
        }

        step(dt, { x, z, spin, turn }) {
            const steps = Math.ceil(dt * 240), h = dt / steps;
            // (the car's change of speed is theirs the other way about)
            for (const { p, v } of this.points) { v.x -= x + spin * p.z; v.z -= z - spin * p.x; }
            for (let n = 0; n < steps; n++) this.move(h, turn);
        }

        move(h, turn) {
            const B = RULE.belt, { w, u } = this;
            for (const one of this.points) {
                const { p, v, rest, hold } = one;
                w.copy(p);
                v.x += turn * turn * p.x * h; v.z += turn * turn * p.z * h;
                if (hold) {
                    // (sat up by their own strength, which the hold stands for; a head or a chest needs no gravity then)
                    u.copy(rest);
                    if (one === this.crown) u.sub(this.neck.rest).applyQuaternion(this.turn).add(this.neck.p);
                    v.addScaledVector(u.sub(p), hold * h).multiplyScalar(Math.exp(-B.die * h));
                } else { v.y -= 9.81 * h; v.multiplyScalar(Math.exp(-1.2 * h)); }
                p.addScaledVector(v, h);
                if (one === this.neck) {
                    // The belt lets the chest go so far and gives a little; the seat's back lets it go nowhere
                    const ahead = p.z - rest.z, side = p.x - rest.x;
                    if (ahead > B.ahead) p.z -= (ahead - B.ahead) * Math.min(1, B.stiff * h);
                    if (ahead < -B.back) p.z = rest.z - B.back;
                    if (Math.abs(side) > B.side) p.x -= Math.sign(side) * (Math.abs(side) - B.side) * Math.min(1, B.stiff * h);
                } else if (one === this.crown) {
                    // (the headrest)
                    const least = this.neck.p.z + (rest.z - this.neck.rest.z) - 0.06;
                    if (p.z < least) p.z = least;
                    // (a neck bends so far and no further)
                    const up = u.copy(rest).sub(this.neck.rest).applyQuaternion(this.turn).normalize(), way = p.sub(this.neck.p).normalize(), along = way.dot(up);
                    if (along < Math.cos(B.neck)) way.addScaledVector(up, -along).normalize().multiplyScalar(Math.sin(B.neck)).addScaledVector(up, Math.cos(B.neck));
                    p.multiplyScalar(one.far).add(this.neck.p);
                } else {
                    // The lap, the dashboard, the door and the seat
                    p.y = Math.max(p.y, this.lap);
                    p.z = Math.max(this.hip.z - 0.12, Math.min(p.z, this.hip.z + B.dash));
                    p.x = Math.max(this.hip.x - B.door, Math.min(p.x, this.hip.x + B.door));
                }
                const on = one.on.p || one.on, far = w2(p, on);
                if (far > 1e-6) p.set(on.x + (p.x - on.x) * one.far / far, on.y + (p.y - on.y) * one.far / far, on.z + (p.z - on.z) * one.far / far);
                this.inside(one);
                v.subVectors(p, w).divideScalar(h);
                if (one === this.neck) {
                    this.between(this.turn, this.neck.rest, this.hip, p, this.hip);
                    for (const { root } of this.arms) root.p.copy(root.rest).sub(this.hip).applyQuaternion(this.turn).add(this.hip);
                }
            }
        }

        // The turn that takes the line a0-a1 to b0-b1
        between(q, a1, a0, b1, b0) {
            const a = this.a || (this.a = V()), b = this.b || (this.b = V());
            return q.setFromUnitVectors(a.subVectors(a1, a0).normalize(), b.subVectors(b1, b0).normalize());
        }

        draw(shape, at, normal, apart) {
            const { hip, neck, crown } = this, q = this.q || (this.q = new THREE.Quaternion()), p = this.w, from = shape.position, face = shape.normal;
            const lay = ({ start, count }, turn, a, b, soft) => {
                for (let i = start; i < start + count; i++) {
                    p.fromBufferAttribute(from, i);
                    // (the hips stay in the seat: the waist bends)
                    const k = soft ? Math.max(0, Math.min(1, (p.y - hip.y + 0.02) / 0.16)) : 1, x = p.x, y = p.y, z = p.z;
                    p.sub(a).applyQuaternion(turn).add(b);
                    at.setXYZ(i, x + (p.x - x) * k, y + (p.y - y) * k, z + (p.z - z) * k);
                    if (k < 0.5) { normal.setXYZ(i, face.getX(i), face.getY(i), face.getZ(i)); continue; }
                    p.fromBufferAttribute(face, i).applyQuaternion(turn);
                    normal.setXYZ(i, p.x, p.y, p.z);
                }
            };
            const each = (part, turn, a, b, soft) => { for (const range of this.body.ranges) if (range.part === part) lay({ start: range.from, count: range.count }, turn, a, b, soft); };
            each('torso', this.turn, hip, hip, true);
            each('head', this.between(q, crown.rest, neck.rest, crown.p, neck.p), neck.rest, neck.p);
            for (const arm of this.arms) {
                const { root, elbow, hand, side } = arm, name = side > 0 ? 'L' : 'R';
                const upper = this.between(new THREE.Quaternion(), elbow.rest, root.rest, elbow.p, root.p), lower = this.between(new THREE.Quaternion(), hand.rest, elbow.rest, hand.p, elbow.p);
                if (arm.apart) {
                    for (const one of apart) {
                        const turn = one.upper ? upper : lower, a = one.upper ? root : elbow;
                        one.o.position.copy(one.p).sub(a.rest).applyQuaternion(turn).add(a.p);
                        one.o.quaternion.copy(turn).multiply(one.q);
                    }
                    continue;
                }
                each('upper' + name, upper, root.rest, root.p);
                each('lower' + name, lower, elbow.rest, elbow.p);
            }
        }
    };
    const w2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

    return { Scene, Meeting, Belt, RULE, groupOf };
})();

// The crash as a film shows it: the world stops for a blink at the hit, runs slow while the metal folds and the rider
// flies, and picks up again; the camera is low at the side. The race clock runs with the world, as in a big jump
class CrashCine {
    // HOLD_S by the clock on the wall at HOLD, then the world at SLOW (a hard hit the slower) for SHOW_S of its own time
    // (a hard hit the longer), then back to full over EASE_S. AWAY_M off, LOW_M up, going in by IN_M over the shot
    static get TUNING() {
        return { HOLD_S: 0.09, HOLD: 0.03, SLOW: [0.34, 0.15], SHOW_S: [0.32, 0.72], EASE_S: 0.35, IN_S: 0.28, AWAY_M: 8.2, IN_M: 1.6, LOW_M: 1.5, OVER_GROUND_M: 0.4, OVER_GRASS_M: 5, FOV: 44, LEAST: 0.15, LEAST_HIT: 0.45, BIKES_MS: 10,
            // Everything in the crash stays in the picture (Wreck.Scene.cast), in this share of it (the bars take some of
            // its height) and in WIDE of its width, from no further than MOST_M
            SHARE: 0.58, WIDE: 0.64, MOST_M: 150 };
    }

    // `at` where they met; `clear(eye, at)` whether nothing stands between. A crash too small for a scene is `calm`: the
    // riding camera (`from`) goes back until bike and rider are both in the picture. One the rider stays with gives null
    static begin(wreck, v, { ground, clear, from = null }) {
        const T = CrashCine.TUNING;
        // (two bikes fold little, each taking half, but both riders come off: there the pace says it)
        const bikes = wreck.struck === 'bike' && !wreck.dropped && Math.max(wreck.speed, wreck.closing) >= T.BIKES_MS;
        const calm = !bikes && !(wreck.severity >= (wreck.sliding ? T.LEAST : T.LEAST_HIT));
        if (calm && (!from || wreck.dropped || v.fallingOffCliff || !(wreck.speed >= Wreck.RULE.slideMs))) return null;
        return new CrashCine(wreck, v, { ground, clear, from, calm });
    }

    constructor(wreck, v, { ground, clear, from = null, calm = false }) {
        const T = CrashCine.TUNING, mix = ([a, b]) => a + (b - a) * wreck.severity;
        Object.assign(this, { wreck, ground, wall: 0, t: 0, w: 0, rate: T.HOLD, slow: mix(T.SLOW), show: mix(T.SHOW_S), done: false });
        const heading = Number.isFinite(v.rodeYaw) ? v.rodeYaw : v.yawAngle;
        this.at = { x: v.position.x, y: v.position.y + 0.7, z: v.position.z };
        this.side = 0;
        this.low = T.LOW_M;
        this.fov = T.FOV;
        if (calm) { this.calm = true; this.rate = this.slow = 1; }
        // (from a little ahead, looking back at them, the clearer side; round to the back when both are shut)
        for (const deg of calm ? [] : (wreck.other ? [128, -128, 105, -105, 78, -78, 150, -150, 50, -50] : [78, -78, 100, -100, 58, -58, 135, -135, 25, -25])) {
            const a = heading + deg * Math.PI / 180, eye = this.eye(a, 0);
            if (Math.abs(eye.y - this.at.y) > 2.5 || !clear(eye, this.at) || !clear(this.eye(a, 1), this.at)) continue;
            this.a = a;
            this.side = 1;
            break;
        }
        if (!this.side && from) {
            // (no room at a side, or no scene: from where the riding camera is)
            this.side = 1;
            this.a = Math.atan2(from.position.x - this.at.x, from.position.z - this.at.z);
            this.low = Math.max(T.LOW_M, Math.min(5, from.position.y - v.position.y));
            if (calm) this.fov = from.fov;
        }
    }

    eye(a, u) {
        const T = CrashCine.TUNING, back = this.back || 0, r = T.AWAY_M - T.IN_M * u + back, x = this.at.x + Math.sin(a) * r, z = this.at.z + Math.cos(a) * r, under = this.ground(x, z);
        let y = Math.max(this.at.y - 0.7 + this.low + back * 0.2, Number.isFinite(under) ? under + T.OVER_GROUND_M + Math.min(T.OVER_GRASS_M, back * 0.2) : -Infinity);
        // (from further off a rise of the land may stand between: up until it sees over)
        if (back > 1) for (const f of [0.3, 0.45, 0.6, 0.75, 0.9]) {
            const land = this.ground(this.at.x + (x - this.at.x) * f, this.at.z + (z - this.at.z) * f);
            if (Number.isFinite(land)) y = Math.max(y, Math.min(this.at.y + 14, this.at.y + (land + 0.3 - this.at.y) / f));
        }
        return { x, z, y };
    }

    // One frame of `dt` seconds by the clock on the wall
    step(dt, v) {
        const T = CrashCine.TUNING;
        this.wall += dt;
        this.t += dt * this.rate;
        this.rate = this.calm ? 1 : this.wall < T.HOLD_S ? T.HOLD : this.t < this.show ? this.slow : Math.min(1, this.rate + dt * (1 - this.slow) / T.EASE_S);
        this.w = Math.min(1, this.w + dt / T.IN_S);
        if (!v.crashed) { this.done = true; this.rate = 1; }
    }

    place(camera, v) {
        if (!this.side) return;
        const T = CrashCine.TUNING, w = this.w * this.w * (3 - 2 * this.w), u = Math.min(1, this.wall / 3.5), cast = this.wreck.cast();
        // It looks at the middle of all that is in the crash, and goes back as they part or as another is hit
        const step = this.wall - (this.placed || 0), near = this.framed ? 1 - Math.exp(-step * 9) : 0;
        this.placed = this.wall;
        this.framed = true;
        for (const k of ['x', 'y', 'z']) {
            let least = Infinity, most = -Infinity;
            for (const one of cast) { least = Math.min(least, one[k]); most = Math.max(most, one[k]); }
            this.at[k] += ((least + most) / 2 - this.at[k]) * near;
        }
        const tall = Math.tan(this.fov * Math.PI / 360) * T.SHARE, wide = Math.tan(this.fov * Math.PI / 360) * camera.aspect * T.WIDE;
        // (the eye goes up as it goes back, which turns the view: twice is near enough)
        for (let n = 0; n < 2; n++) {
            const from = this.eye(this.a, u), dx = this.at.x - from.x, dy = this.at.y - from.y, dz = this.at.z - from.z;
            const need = CineView.need(cast, this.at, { dx, dy, dz }, tall, wide);
            const more = Math.min(T.MOST_M, need) - (T.AWAY_M - T.IN_M * u) - (this.back || 0);
            if (more > 0) this.back = (this.back || 0) + more * (this.wall === step ? 1 : 1 - Math.exp(-step * 8));
        }
        // (it goes along with them once they are away from it)
        const eye = this.eye(this.a, u), was = (this.was || (this.was = new THREE.Quaternion())).copy(camera.quaternion);
        const shake = this.calm ? 0 : Math.exp(-this.wall * 7) * 0.09;
        camera.position.set(camera.position.x + (eye.x - camera.position.x) * w, camera.position.y + (eye.y - camera.position.y) * w + Math.sin(this.wall * 71) * shake, camera.position.z + (eye.z - camera.position.z) * w);
        const under = this.ground(camera.position.x, camera.position.z);
        if (Number.isFinite(under)) camera.position.y = Math.max(camera.position.y, under + T.OVER_GROUND_M);
        camera.up.set(0, 1, 0);
        camera.lookAt(this.at.x, this.at.y, this.at.z);
        const look = (this.look || (this.look = new THREE.Quaternion())).copy(camera.quaternion);
        camera.quaternion.copy(was).slerp(look, w);
        camera.fov += (this.fov - camera.fov) * w;
        camera.updateProjectionMatrix();
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { Wreck, CrashCine };
