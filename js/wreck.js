// A crash as it plays out (Game.beginWreck; .agent/system/world.md, "A crash"). When the player's bike hits something,
// CrashPhysics says what each side takes from it, and this moves and marks them: a car is shoved and spun and brakes to
// a stop, a rider of the group who is hit hard enough goes down, panels fold, glass cracks, parts fly (Damage), riders
// are loose bodies (Ragdoll) and the people in a car are thrown in their belts. A film camera and a slow world show it
// (CrashCine). All of it is put back under the black before the rider picks the bike up, but for the marks on the bike
const Wreck = (() => {
    const RULE = {
        // The most sparks at once, and how much of a second each one's streak is
        sparks: 160, streakS: 0.016,
        // A car brakes and scrubs sideways to a stop (m/s2), its spin dying away (a share a second), and goes no further
        // off its line than aside (m)
        brake: 6.5, scrub: 9, spinFade: 2.2, aside: 1.6,
        // A rider of the group goes down when the hit changes his speed by this much (m/s); his bike slides at this
        // much of gravity, and is on its side after downS
        fallMs: 2.4, slide: 0.55, downS: 0.42,
        // Parts and shards: the most of each, by how bad it was; how they bounce; and what a slide keeps
        parts: 9, shards: 46, bounce: 0.34, rub: 5.5,
        // A crash with nothing hit: the bike is marked by its slide over this speed (m/s)
        slideMs: 5,
        // What stays on the bike when it is picked up: the last few hits, this much as deep
        keepHits: 4, keepDepth: 0.35,
        // The belt: how far a metre a second throws a body (rad), the most of it, and how it swings back
        belt: { throw: 0.075, most: 0.62, hz: 1.5, die: 3.2 }
    };
    const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
    const groupOf = (other) => other && (other.carGroup || other.bikeGroup || other.group);

    class Scene {
        // `ground(x, z)` the ground's height; `other` the car or the rider that was hit ({carGroup} or {bikeGroup}), if
        // any; `traffic` what the wreck may run into
        constructor(v, { scene, ground, other = null, wall = false, traffic = null }) {
            Object.assign(this, { v, scene, ground, other, traffic, t: 0, pieces: [], shards: null, bodies: [], done: false, severity: 0, closing: 0 });
            // (three takes its ids from Math.random, which the traffic's own draws read)
            const random = Math.random;
            let state = 48271;
            this.random = () => (state = (state * 16807) % 2147483647) / 2147483647;
            Math.random = this.random;
            try { this.begin(wall); } finally { Math.random = random; }
        }

        begin(wall) {
            const { v, other } = this, group = groupOf(other), hit = v.riderHit;
            const heading = Number.isFinite(v.rodeYaw) ? v.rodeYaw : v.yawAngle, speed = Math.abs(Number.isFinite(v.rodeSpeed) ? v.rodeSpeed : v.speed) || 0;
            const sin = Math.sin(heading), cos = Math.cos(heading), length = CrashPhysics.KINDS.bike.length;
            this.mark = v.damage || (v.damage = new Damage.Body(v.group, (o) => o === v.rider || o.userData.ghost));
            this.speed = speed;
            if (!group && !(wall && hit && hit.on)) {
                if (speed < RULE.slideMs || v.fallingOffCliff) return;
                // Nothing was hit: the bike goes along the road on its side
                this.sliding = true;
                this.severity = Math.min(0.45, speed / 70);
                if (v.fall && !v.fall.body) Object.assign(v.fall, { hull: Tumble.hull(v.group, this.mark.meshes()), ground: this.ground });
                return;
            }
            const player = CrashPhysics.body('bike', { x: v.position.x, z: v.position.z, vx: sin * speed, vz: cos * speed,
                kg: Vehicle.bikeKgOf(v.model) + Vehicle.riderKgOf(v.character) });
            const kind = !group ? 'wall' : Scene.kindOf(other);
            // Where they met: the bike's end or side that faces the thing, and the thing's own side that faces the bike
            let nx, nz, x, z, their;
            if (group) {
                const yaw = group.rotation.y, fx = Math.sin(yaw), fz = Math.cos(yaw), pace = other.currentSpeed || other.speed || 0;
                their = CrashPhysics.body(kind, { x: group.position.x, z: group.position.z, vx: fx * pace, vz: fz * pace, kg: Scene.kgOf(other, kind) });
                ({ nx, nz, x, z } = CrashPhysics.face(player, heading, their, yaw));
            } else {
                nx = hit.nx; nz = hit.nz;
                const s = sin * nx + cos * nz < 0 ? 1 : -1, square = Math.min(1, Math.abs(sin * nx + cos * nz) * 2);
                x = v.position.x + sin * s * length / 2 * square - nx * 0.35;
                z = v.position.z + cos * s * length / 2 * square - nz * 0.35;
                their = CrashPhysics.body('wall', { x, z });
            }
            const out = this.out = CrashPhysics.hit(player, their, { x, z, nx, nz });
            this.closing = out.closing;
            if (!(out.closing > 0)) { this.sliding = speed >= RULE.slideMs; this.severity = this.sliding ? Math.min(0.45, speed / 70) : 0; return; }
            this.severity = CrashPhysics.severity(Math.max(out.a.crush, out.b.crush));
            const at = this.at = V(x, v.position.y + 0.62, z), n = V(nx, 0, nz);

            // The bike goes on with what the hit left it, hops and swings round; its rider has his own way (Vehicle.beginRiderFall)
            if (v.velocity && v.velocity.set && !v.fallingOffCliff) {
                v.velocity.set(player.vx + out.a.dvx, 0, player.vz + out.a.dvz);
                const left = out.a.dvx * cos - out.a.dvz * sin;
                if (Math.abs(left) > 0.8) v.crashAngle = left > 0 ? -Math.abs(v.crashAngle || 0.5) : Math.abs(v.crashAngle || 0.5);
                const into = -(sin * nx + cos * nz);
                v.fall = { kind: 'lowside', t: 0, from: v.leanAngle || 0, heading: v.yawAngle, yaw: 0, down: 0, x: v.position.x, z: v.position.z, thrown:
                    { into, closing: out.closing, side: v.crashAngle > 0 ? 1 : -1, spin: Math.max(-7, Math.min(7, out.a.spin)) } };
            }

            const spray = out.a.crush > 0.03, parts = Math.round(RULE.parts * this.severity);
            if (spray) {
                const mine = this.mark.hit({ point: V(x, v.position.y + 0.6, z), dir: n.clone(), depth: out.a.crush, parts: Math.ceil(parts * 0.6) });
                this.throwOut(mine, V(v.velocity.x, 0, v.velocity.z), n);
            }
            // (its outline as the hit has left it)
            if (v.fall && v.fall.thrown) v.fall.jam = { front: this.mark.bent(v.frontWheel), rear: this.mark.bent(v.rearWheel) };
            if (v.fall && v.fall.thrown) v.fall.body = Scene.tumble(v.group, this.mark, v.fall.thrown, v.velocity, this.ground);
            if (group) {
                this.shove(other, group, kind, their, out, at, n, parts);
                // The rider keeps his own way until something takes it from him, and the bike's nose going down lifts him
                const over = Math.max(0, -(sin * nx + cos * nz)), solid = this.solidOf(group, kind);
                v.wreckMet = { vx: player.vx * 0.72 + out.a.dvx * 0.2, vz: player.vz * 0.72 + out.a.dvz * 0.2, vy: 0.4 + over * Math.min(2.1, 0.6 + out.closing * 0.045), solid };
            }
            if (spray) for (const way of [1, -1]) this.sparks(at, n.clone().multiplyScalar(way), Math.round(14 + 34 * this.severity), V(v.velocity.x, 0, v.velocity.z).multiplyScalar(0.5));
        }

        static tumble(group, mark, thrown, v, ground) {
            const points = Tumble.hull(group, mark.meshes()), turned = Tumble.thrown(group, thrown);
            if (points.length < 8) return null;
            const body = new Tumble.Body(group, points, { v: V(v.x, 0, v.z).add(turned.v), spin: turned.spin, ground });
            // (what the hit bent down stands on the road from the first frame)
            body.lift();
            body.draw(group);
            return body;
        }

        // The other one: its damage, its way to a stop, and the people on it
        shove(other, group, kind, their, out, at, n, parts) {
            const b = out.b, dv = Math.hypot(b.dvx, b.dvz), rider = kind === 'bike' && other.rider && other.arms;
            const falls = kind === 'bike' ? dv >= RULE.fallMs : true;
            if (!falls) return;
            if (b.crush > 0.02) {
                const mark = other.damage && other.damage.root === group ? other.damage : (other.damage = new Damage.Body(group, (o) => o === other.rider));
                const lift = kind === 'coach' ? 0.9 : 0.62;
                const theirs = mark.hit({ point: at.clone().setY(group.position.y - (kind === 'bike' ? 0 : 0.32) + lift), dir: n.clone().negate(), depth: b.crush, parts: Math.ceil(parts * 0.6), broad: kind === 'bike' ? 1 : 1.6 });
                this.throwOut(theirs, V(their.vx + b.dvx, 0, their.vz + b.dvz), n.clone().negate());
            }
            const one = { other, group, kind, vx: their.vx + b.dvx, vz: their.vz + b.dvz, spin: Math.max(-6, Math.min(6, b.spin)), t: 0,
                from: { x: group.position.x, y: group.position.y, z: group.position.z, yaw: group.rotation.y, order: group.rotation.order, rx: group.rotation.x, rz: group.rotation.z }, dv };
            one.met = new Map();
            one.ground = this.ground(one.from.x, one.from.z);
            // (Traffic leaves it alone until it is put back)
            other.wrecked = true;
            one.pace = other.currentSpeed;
            other.currentSpeed = 0;
            if (rider && typeof Ragdoll !== 'undefined') {
                // Its rider comes off with his own speed and the shove
                const rig = { group, rider: other.rider, arms: other.arms, legs: other.legs, helmet: other.helmet, lean: (other.riderSpec && other.riderSpec.torsoLean || 0) + (other.riderBaseRotX || 0) };
                const left = b.dvx * Math.cos(group.rotation.y) - b.dvz * Math.sin(group.rotation.y);
                one.low = left >= 0 ? 1 : -1;
                if (Ragdoll.fits(rig)) {
                    group.updateMatrixWorld(true);
                    one.rest = { p: other.rider.position.clone(), q: other.rider.quaternion.clone() };
                    one.slide = V(their.vx + b.dvx * 0.7, 0, their.vz + b.dvz * 0.7);
                    one.doll = new Ragdoll.Doll(rig, { v: V(one.slide.x, 1.2 + dv * 0.12, one.slide.z), ground: this.ground,
                        spin: Ragdoll.spin({ kind: 'lowside', speed: Math.hypot(one.vx, one.vz) + 4, heading: group.rotation.y, low: one.low }) });
                }
            } else if (kind === 'bike') one.low = b.dvx * Math.cos(group.rotation.y) - b.dvz * Math.sin(group.rotation.y) >= 0 ? 1 : -1;
            else one.belts = Belt.of(group, kind, b.dvx, b.dvz);
            if (kind === 'bike') {
                const pace = Math.hypot(one.vx - their.vx, one.vz - their.vz), yaw = group.rotation.y;
                const mark = other.damage || (other.damage = new Damage.Body(group, (o) => o === other.rider));
                one.body = Scene.tumble(group, mark, { into: pace > 0 ? -(b.dvx * Math.sin(yaw) + b.dvz * Math.cos(yaw)) / pace : 0, closing: out.closing, side: -one.low, spin: one.spin }, { x: one.vx, z: one.vz }, this.ground);
            } else one.tilt = this.tilt(one.from, one.from.yaw, kind);
            this.bodies.push(one);
        }

        // How the ground lies under a car: its height, and how far it goes down to the nose and up to the left (rad)
        tilt({ x, z }, yaw, kind) {
            const size = CrashPhysics.kindOf(kind), l = size.length * 0.32, w = size.width * 0.42, s = Math.sin(yaw), c = Math.cos(yaw), g = this.ground;
            const nose = g(x + s * l, z + c * l), tail = g(x - s * l, z - c * l), left = g(x + c * w, z - s * w), right = g(x - c * w, z + s * w);
            const y = (nose + tail + left + right) / 4;
            if (!Number.isFinite(y) || Math.max(nose, tail, left, right) - Math.min(nose, tail, left, right) > 1.8) return null;
            return { y, x: Math.atan((tail - nose) / (2 * l)), z: Math.atan((left - right) / (2 * w)) };
        }

        // What was hit, to a body thrown at it: a point low on it is put out of its side, a point over its bonnet or its roof
        // lies on that. The bonnet's height and length are a share of the kind's own
        solidOf(group, kind) {
            if (kind === 'bike') return null;
            const size = CrashPhysics.kindOf(kind), l = size.length / 2, w = size.width / 2, roof = (size.roof || 1.45) - 0.32, nose = size.bonnet;
            return (p, radius) => {
                const yaw = group.rotation.y, fx = Math.sin(yaw), fz = Math.cos(yaw), dx = p.x - group.position.x, dz = p.z - group.position.z;
                const along = dx * fx + dz * fz, side = dx * fz - dz * fx, a = l + radius - Math.abs(along), b = w + radius - Math.abs(side);
                if (a <= 0 || b <= 0) return false;
                // (up the windscreen from the bonnet to the roof)
                const back = l - along, top = group.position.y + radius + (nose ? nose.up - 0.32 + (roof - nose.up + 0.32) * Math.max(0, Math.min(1, (back - nose.long) / 0.75)) : roof);
                if (p.y >= top) return false;
                if (top - p.y < 0.4) { p.y = top; return true; }
                const out = a < b ? Math.sign(along || 1) * a : Math.sign(side || 1) * b;
                if (a < b) { p.x += fx * out; p.z += fz * out; } else { p.x += fz * out; p.z -= fx * out; }
                return 'side';
            };
        }

        static kgOf(other, kind) {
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
                if (traffic) for (const other of [...traffic.cars, ...traffic.motorcycles]) {
                    const g = groupOf(other);
                    if (g && g.visible && !other.waiting && !other.wrecked && Math.hypot(g.position.x - v.position.x, g.position.z - v.position.z) < 60) near.push(other);
                }
            }
            const mine = this.mine || (this.mine = { player: true, group: v.group, kind: 'bike', met: new Map() });
            if (!v.fallingOffCliff) this.pair(mine, this.bodies, dt);
            this.bodies.forEach((one, i) => this.pair(one, this.bodies.slice(i + 1), dt));
            for (const one of [mine, ...this.bodies]) for (const other of near) {
                if (other.wrecked || (one.player && v.fallingOffCliff)) continue;
                const group = groupOf(other), kind = Scene.kindOf(other), way = group.rotation.y, pace = other.currentSpeed || 0;
                this.meet(one, { other, group, kind, vx: Math.sin(way) * pace, vz: Math.cos(way) * pace, spin: 0 });
            }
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
            const { nx, nz, x, z } = at, closing = -((a.vx - b.vx) * nx + (a.vz - b.vz) * nz), last = one.met && one.met.get(two.group);
            if (closing > 1.8 && !(this.t - last < 0.3)) {
                const out = CrashPhysics.hit(a, b, { x, z, nx, nz }), n = V(nx, 0, nz), y = Math.min(one.group.position.y, two.group.position.y) + 0.6;
                const parts = Math.round(RULE.parts * 0.5 * CrashPhysics.severity(Math.max(out.a.crush, out.b.crush)));
                this.closing = out.closing;
                this.take(one, out.a);
                if (out.a.crush > 0.03) this.dent(one, V(x, y, z), n, out.a.crush, parts);
                if (this.bodies.includes(two)) {
                    this.take(two, out.b);
                    if (out.b.crush > 0.03) this.dent(two, V(x, y, z), n.clone().negate(), out.b.crush, parts);
                } else this.shove(two.other, two.group, two.kind, b, out, V(x, y, z), n, parts);
                (one.met || (one.met = new Map())).set(two.group, this.t);
                this.sparks(V(x, y, z), n, Math.round(8 + out.closing), V(a.vx, 0, a.vz).multiplyScalar(0.5));
                return;
            }
            // (standing in each other: apart, by their weights, and nobody goes on into the other)
            const free = !this.bodies.includes(two), wa = 1 / a.kg, wb = free ? 0 : 1 / b.kg, sum = wa + wb, push = Math.min(at.deep, 0.25);
            const p = one.player ? v.position : one.group.position, q = two.group.position;
            p.x += nx * push * wa / sum; p.z += nz * push * wa / sum;
            if (!free) { q.x -= nx * push * wb / sum; q.z -= nz * push * wb / sum; }
            if (closing > 0) {
                this.take(one, { dvx: nx * closing * wa / sum, dvz: nz * closing * wa / sum, spin: 0 });
                if (!free) this.take(two, { dvx: -nx * closing * wb / sum, dvz: -nz * closing * wb / sum, spin: 0 });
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

        dent(one, point, dir, depth, parts) {
            const mark = one.player ? this.mark : one.other.damage;
            if (!mark || mark.hits.length > 5) return;
            this.throwOut(mark.hit({ point, dir, depth, parts, broad: one.kind === 'bike' ? 1 : 1.6 }), one.player ? V(this.v.velocity.x, 0, this.v.velocity.z) : V(one.vx, 0, one.vz), dir);
            // (its outline is another now)
            const { fall } = this.v, body = one.player ? fall && fall.body : one.body;
            if (body) body.outline(Tumble.hull(one.group, mark.meshes()));
            if (one.player && body) fall.jam = { front: mark.bent(this.v.frontWheel), rear: mark.bent(this.v.rearWheel) };
        }

        // Parts and glass on their way, with the vehicle's own speed and off along the hit
        throwOut({ loose, broken }, speed, n) {
            const r = this.random, kick = Math.min(9, 1.5 + this.closing * 0.22);
            for (const mesh of loose) {
                this.scene.add(mesh);
                this.pieces.push({ mesh, half: Math.max(0.02, mesh.userData.size * 0.16), v: V(speed.x * 0.8 + (n.x + (r() - 0.5) * 1.3) * kick * r(), 1.2 + r() * kick * 0.55, speed.z * 0.8 + (n.z + (r() - 0.5) * 1.3) * kick * r()),
                    axis: V(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), spin: 4 + r() * 14, still: false });
            }
            const count = Math.round(RULE.shards * (0.35 + 0.65 * this.severity));
            for (const at of broken.slice(0, 2)) this.shatter(at, speed, n, Math.round(count / Math.min(2, broken.length)));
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

        shatter(at, speed, n, count) {
            const r = this.random, list = [], kick = Math.min(8, 2 + this.closing * 0.18);
            for (let i = 0; i < count; i++) {
                const size = 0.012 + r() * r() * 0.05;
                list.push({ p: V(at.x + (r() - 0.5) * 0.35, at.y + (r() - 0.5) * 0.25, at.z + (r() - 0.5) * 0.35), axis: V(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), a: r() * 6, spin: 6 + r() * 20, size,
                    v: V(speed.x * 0.7 + (n.x + (r() - 0.5) * 1.8) * kick * r(), 0.6 + r() * kick * 0.5, speed.z * 0.7 + (n.z + (r() - 0.5) * 1.8) * kick * r()), still: false });
            }
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 9), 3).setUsage(THREE.DynamicDrawUsage));
            geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 9), 3).setUsage(THREE.DynamicDrawUsage));
            const mesh = new THREE.Mesh(geometry, Damage.materials().shard);
            mesh.frustumCulled = false;
            this.scene.add(mesh);
            (this.shards || (this.shards = [])).push({ mesh, list });
        }

        // One step of the physics' own time
        step(dt) {
            if (this.done || !(dt > 0)) return;
            this.t += dt;
            // (what a slide marks, once the bike is on its side)
            if (this.v.crashed && !this.marked && !this.v.fallingOffCliff && (this.sliding || this.out) && this.t > 0.35 && this.speed > RULE.slideMs) {
                this.marked = true;
                this.mark.scrape(this.v.crashAngle > 0 ? -1 : 1);
            }
            if (this.v.speed > 4 && this.t > 0.3 && this.v.position.y - this.ground(this.v.position.x, this.v.position.z) < 0.3) {
                this.spark = (this.spark || 0) - dt;
                if (this.spark <= 0) {
                    this.spark = 0.07;
                    const way = V(this.v.velocity.x, 0, this.v.velocity.z);
                    this.sparks(V(this.v.position.x, this.v.position.y + 0.06, this.v.position.z), way.clone().normalize().negate(), Math.round(Math.min(9, 2 + this.v.speed * 0.4)), way.multiplyScalar(0.75));
                }
            }
            for (const one of this.bodies) this.move(one, dt);
            this.chain(dt);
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
                if (one.belts) one.belts.step(dt);
                return;
            }
            const y = this.ground(p.x, p.z);
            if (Number.isFinite(y) && Number.isFinite(one.ground) && Math.abs(y - one.ground - (p.y - from.y - (one.was || 0))) < 1.5) p.y = from.y + y - one.ground + one.lift;
            one.was = one.lift;
            group.updateMatrixWorld(true);
            if (one.doll) {
                one.doll.step(dt);
            }
            if (one.belts) one.belts.step(dt);
        }

        // Once a drawn frame
        draw() {
            for (const one of this.bodies) {
                if (one.doll) one.doll.draw();
                if (one.belts) one.belts.draw();
            }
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

        // The road is clear again: the pieces go, the others are back on their way, and the bike keeps its marks. A car
        // that was hit drives on as it is
        end() {
            if (this.done) return;
            this.done = true;
            for (const { mesh } of this.pieces) { mesh.removeFromParent(); mesh.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); }
            if (this.glow) { this.glow.mesh.removeFromParent(); this.glow.mesh.geometry.dispose(); }
            for (const { mesh } of this.shards || []) { mesh.removeFromParent(); mesh.geometry.dispose(); }
            for (const one of this.bodies) {
                const { other, group, from } = one;
                group.position.set(from.x, from.y, from.z);
                group.rotation.set(from.rx, from.yaw, from.rz, from.order);
                if (one.doll) {
                    one.doll.rest();
                    other.rider.position.copy(one.rest.p);
                    other.rider.quaternion.copy(one.rest.q);
                }
                if (one.belts) one.belts.end();
                if (one.kind === 'bike' && other.damage) { other.damage.undo(); other.damage.hits.length = 0; }
                other.wrecked = false;
                other.currentSpeed = one.pace || 0;
            }
            const mark = this.mark, side = this.marked ? (this.v.wreckSide || 1) : 0;
            const hits = mark.hits.slice(-RULE.keepHits);
            mark.undo();
            mark.hits.length = 0;
            this.v.group.updateMatrixWorld(true);
            const turn = this.v.group.getWorldQuaternion(new THREE.Quaternion());
            for (const hit of hits) {
                const depth = hit.kept ? hit.depth : hit.depth * RULE.keepDepth;
                mark.hit({ point: this.v.group.localToWorld(hit.point.clone()), dir: hit.dir.clone().applyQuaternion(turn), depth, wheels: false, broad: hit.broad });
                mark.hits[mark.hits.length - 1].kept = true;
            }
            if (side) this.v.scraped = side;
            if (this.v.scraped) mark.scrape(this.v.scraped);
        }
    }

    // The people in a car, thrown against their belts: everybody in it is one mesh (People), bent at the hips of the seat
    // each corner of it is nearest to
    const Belt = {
        of(group, kind, dvx, dvz) {
            const seats = typeof People !== 'undefined' && People.SEATS[kind];
            let people = null;
            group.traverse(o => { if (o.name === 'people' && o.isMesh) people = o; });
            if (!seats || !people) return null;
            const yaw = group.rotation.y, B = RULE.belt;
            // (the body goes on the way the car was going: against the push)
            const ahead = -(dvx * Math.sin(yaw) + dvz * Math.cos(yaw)), left = -(dvx * Math.cos(yaw) - dvz * Math.sin(yaw));
            const hold = (x) => Math.max(-B.most, Math.min(B.most, x));
            const pitch = hold(ahead * B.throw), roll = hold(left * B.throw);
            const places = [seats.driver, seats.front, ...seats.rear].filter(Boolean);
            const was = people.geometry, data = Damage.open(was), P = data.at.position, geometry = Damage.close(data, was), count = P.list.length / P.size;
            const seatOf = new Int8Array(count), base = Float32Array.from({ length: count * 3 }, (_, i) => was.attributes.position.getComponent(Math.floor(i / 3), i % 3));
            const at = new THREE.BufferAttribute(new Float32Array(base), 3).setUsage(THREE.DynamicDrawUsage);
            geometry.setAttribute('position', at);
            for (let i = 0; i < count; i++) {
                let best = Infinity;
                places.forEach((seat, k) => { const far = (base[i * 3] - seat[0]) ** 2 + (base[i * 3 + 2] - seat[2]) ** 2; if (far < best) { best = far; seatOf[i] = k; } });
            }
            people.geometry = geometry;
            people.frustumCulled = false;
            let t = 0;
            return {
                step(dt) { t += dt; },
                draw() {
                    // Out in a tenth of a second, held by the belt, and back with a swing; the head goes further, later
                    const wave = (s) => (s <= 0 ? 0 : Math.exp(-B.die * s) * Math.cos(2 * Math.PI * B.hz * s) * Math.min(1, s / 0.09) + (1 - Math.exp(-s * 2)) * 0.22);
                    const body = wave(t), head = wave(t - 0.07);
                    for (let i = 0; i < count; i++) {
                        const seat = places[seatOf[i]], x = base[i * 3] - seat[0], y = base[i * 3 + 1] - seat[1], z = base[i * 3 + 2] - seat[2];
                        const k = Math.max(0, Math.min(1, (y - 0.1) / 0.2));
                        if (!k) continue;
                        const neck = Math.max(0, Math.min(1, (y - 0.5) / 0.08)), a = pitch * k * (body + neck * head * 0.35), b = roll * k * (body + neck * head * 0.35);
                        const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), y1 = y * ca - z * sa, z1 = y * sa + z * ca;
                        at.setXYZ(i, seat[0] + x * cb + y1 * sb, seat[1] + y1 * cb - x * sb, seat[2] + z1);
                    }
                    at.needsUpdate = true;
                },
                end() { people.geometry = was; geometry.dispose(); }
            };
        }
    };

    return { Scene, Belt, RULE, groupOf };
})();

// The crash as a film shows it: the world stops for a blink at the hit, runs slow while the metal folds and the rider
// flies, and picks up again; the camera is low at the side. The race clock runs with the world, as in a big jump
class CrashCine {
    // HOLD_S by the clock on the wall at HOLD, then the world at SLOW (a hard hit the slower) for SHOW_S of its own time
    // (a hard hit the longer), then back to full over EASE_S. AWAY_M off, LOW_M up, going in by IN_M over the shot
    static get TUNING() {
        return { HOLD_S: 0.09, HOLD: 0.03, SLOW: [0.34, 0.15], SHOW_S: [0.32, 0.72], EASE_S: 0.35, IN_S: 0.28, AWAY_M: 8.2, IN_M: 1.6, LOW_M: 1.5, OVER_GROUND_M: 0.4, FOV: 44, LEAST: 0.1,
            // Both the bike and its rider stay in the picture: this much round them (m), in this share of it (the bars take
            // some of its height), from no further than MOST_M
            ROUND_M: 1.1, SHARE: 0.74, MOST_M: 34 };
    }

    // `at` where they met; `clear(eye, at)` whether nothing stands between; a crash too small for a scene gives null
    static begin(wreck, v, { ground, clear }) {
        const T = CrashCine.TUNING;
        if (!(wreck.severity >= T.LEAST)) return null;
        return new CrashCine(wreck, v, { ground, clear });
    }

    constructor(wreck, v, { ground, clear }) {
        const T = CrashCine.TUNING, mix = ([a, b]) => a + (b - a) * wreck.severity;
        Object.assign(this, { wreck, ground, wall: 0, t: 0, w: 0, rate: T.HOLD, slow: mix(T.SLOW), show: mix(T.SHOW_S), done: false });
        const heading = Number.isFinite(v.rodeYaw) ? v.rodeYaw : v.yawAngle;
        this.at = { x: v.position.x, y: v.position.y + 0.7, z: v.position.z };
        this.side = 0;
        // (from a little ahead, looking back at them, the clearer side; round to the back when both are shut)
        for (const deg of (wreck.other ? [128, -128, 105, -105, 78, -78, 150, -150, 50, -50] : [78, -78, 100, -100, 58, -58, 135, -135, 25, -25])) {
            const a = heading + deg * Math.PI / 180, eye = this.eye(a, 0);
            if (Math.abs(eye.y - this.at.y) > 2.5 || !clear(eye, this.at) || !clear(this.eye(a, 1), this.at)) continue;
            this.a = a;
            this.side = 1;
            break;
        }
    }

    eye(a, u) {
        const T = CrashCine.TUNING, back = this.back || 0, r = T.AWAY_M - T.IN_M * u + back, x = this.at.x + Math.sin(a) * r, z = this.at.z + Math.cos(a) * r, under = this.ground(x, z);
        let y = Math.max(this.at.y - 0.7 + T.LOW_M + back * 0.2, Number.isFinite(under) ? under + T.OVER_GROUND_M : -Infinity);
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
        this.rate = this.wall < T.HOLD_S ? T.HOLD : this.t < this.show ? this.slow : Math.min(1, this.rate + dt * (1 - this.slow) / T.EASE_S);
        this.w = Math.min(1, this.w + dt / T.IN_S);
        if (!v.crashed) { this.done = true; this.rate = 1; }
    }

    place(camera, v) {
        if (!this.side) return;
        const T = CrashCine.TUNING, w = this.w * this.w * (3 - 2 * this.w), u = Math.min(1, this.wall / 3.5), rf = v.riderFall, p = v.position;
        // What it looks at: the middle of the bike and its rider, and it goes back as they part
        const on = rf && rf.on, q = on ? rf.p : p, step = this.wall - (this.placed || 0);
        this.placed = this.wall;
        const to = { x: (p.x + q.x) / 2, y: (p.y + 0.5 + (on ? q.y : p.y + 0.5)) / 2, z: (p.z + q.z) / 2 };
        const near = this.framed ? 1 - Math.exp(-step * 9) : 0;
        this.framed = true;
        for (const k of ['x', 'y', 'z']) this.at[k] += (to[k] - this.at[k]) * near;
        const apart = Math.hypot(p.x - q.x, p.y + 0.5 - (on ? q.y : p.y + 0.5), p.z - q.z) / 2, behind = Math.hypot(to.x - this.at.x, to.y - this.at.y, to.z - this.at.z);
        const tall = Math.tan(T.FOV * Math.PI / 360), half = Math.atan(Math.min(tall, tall * camera.aspect) * T.SHARE), need = Math.min(T.MOST_M, (apart + behind + T.ROUND_M) / Math.sin(half));
        this.back = Math.max(this.back || 0, need - (T.AWAY_M - T.IN_M * u));
        // (it goes along with them once they are away from it)
        const eye = this.eye(this.a, u), was = (this.was || (this.was = new THREE.Quaternion())).copy(camera.quaternion);
        const shake = Math.exp(-this.wall * 7) * 0.09;
        camera.position.set(camera.position.x + (eye.x - camera.position.x) * w, camera.position.y + (eye.y - camera.position.y) * w + Math.sin(this.wall * 71) * shake, camera.position.z + (eye.z - camera.position.z) * w);
        const under = this.ground(camera.position.x, camera.position.z);
        if (Number.isFinite(under)) camera.position.y = Math.max(camera.position.y, under + T.OVER_GROUND_M);
        camera.up.set(0, 1, 0);
        camera.lookAt(this.at.x, this.at.y, this.at.z);
        const look = (this.look || (this.look = new THREE.Quaternion())).copy(camera.quaternion);
        camera.quaternion.copy(was).slerp(look, w);
        camera.fov += (T.FOV - camera.fov) * w;
        camera.updateProjectionMatrix();
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { Wreck, CrashCine };
