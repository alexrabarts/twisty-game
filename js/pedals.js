// A bicycle among the bikes a rider can take (BIKE_MODELS `pedal`): what drives it, its turning cranks and the feet on
// them, and the cyclist's own body and clothes on it. Everything else is the bike every other one is (js/vehicle.js).
//
// It is ridden by somebody far stronger than any cyclist, so that a leg takes minutes and not an hour: the drive is a push
// (pushMs2) up to a constant power for each kilogram (wattsPerKg), against the same air and slope as every bike's. That
// holds about 80 km/h on the flat and 55 to 60 up a pass; down a slope it freewheels faster than it can be pedalled.
class Pedals {
    static get RULE() {
        return Object.freeze({
            launchShare: 0.45, launchMs: 4,
            // Rolling with the cranks still, in place of an engine's braking (1/s, and the most in m/s2)
            roll: 0.01, rollMostMs2: 0.12,
            // Turns a minute of the cranks: what the gears leave them at a crawl, and at speed
            rpm: Object.freeze({ least: 74, most: 108 }),
            // Coasting, the cranks stand level; leaned over, the outside foot is down
            easeRadS: 7, leaned: 0.3
        });
    }

    // The two bicycles. `pushMs2` and `wattsPerKg` are the drive, and past `spunOutMs` the cranks would have to turn faster
    // than legs can: it only rolls. `lowGearM` is the road a turn of the cranks covers in the lowest gear. `crank`, `arm`
    // and `pedalX` are the model's (tools/blender/bikes). `seat` seats the body otherwise than its file has it: the hips,
    // the trunk's lean and the wrists (m, bike axes)
    //   road: the road cyclists' own wheels, cranks and body (Cyclists.BIKE)
    //   trail: to ride off the road with. `world` is laid over the world's numbers. The land's: its speed on grass is no
    //     crash, a slope up to 68 degrees is ridden, its tyres hold as on a road and slide without a fall (`landHold`, in
    //     grips, over the margin every bike has). A wall, a tree, a house or water stop it as they stop any bike
    //     `landing` times the hardest landing of another bike, `air` its angles, and `level` (1/s) is how
    //     fast its rider brings it level with the ground below in the air
    static get KINDS() {
        return Pedals.kinds || (Pedals.kinds = Object.freeze({
            road: Object.freeze({ pushMs2: 3.6, wattsPerKg: 21.5, spunOutMs: 24.5, lowGearM: 2.4, landing: 1, level: 0, ...Cyclists.BIKE }),
            trail: Object.freeze({
                pushMs2: 6.2, wattsPerKg: 20, spunOutMs: 18, lowGearM: 1.2, landing: 3.2, level: 3.5, launchShare: 0.7,
                crank: Object.freeze([0, 0.34, -0.185]), arm: 0.17, pedalX: 0.145, sole: Cyclists.BIKE.sole,
                seat: Object.freeze({ hips: Object.freeze([1.07, -0.36]), lean: 0.66, wrist: Object.freeze([0.33, 1.072, 0.18]) }),
                air: Object.freeze({ noseDeg: 35, tailDeg: 50, roughNoseDeg: 62, roughTailDeg: 75, sideDeg: 62, roughLoss: 0.06 }),
                wall: Object.freeze({ slowMs: 6, closeMax: 5 }),
                // `hop`: the rider squats into the seat while the key is down, all the way in chargeS, and letting go jumps the
                // bicycle off the ground at leastMs to mostMs (m/s up); mostMs is 0.9 m. Let go up to lateS after the wheels
                // left a lip it still counts. `nose` (rad/s) is how the front comes up first
                hop: Object.freeze({ chargeS: 0.45, leastMs: 1.8, mostMs: 4.2, nose: 3.4, lateS: 0.14, tapS: 0.05 }),
                // `whip`: steered in the air the rear is flicked out to mostDeg, the bicycle laid over by layDeg, in about
                // outS. It is brought back from backS before the wheels touch, whatever the rider holds: a flight with
                // less than that left has none, one with fullS more has all of it. It is for a real jump: a flight of airS in
                // all and highM off the ground at its top, and one moreS longer has the whole of it. `bar` of it the front wheel keeps
                // pointing the way the bicycle flies. It turns about `at` (m up, m ahead), by the rider's hands
                whip: Object.freeze({ from: 0.2, mostDeg: 68, layDeg: 34, outS: 0.11, homeS: 0.085, backS: 0.24, fullS: 0.26, airS: 0.75, moreS: 0.35, highM: 1, bar: 0.75, barMost: 0.75, at: Object.freeze([0.85, 0.35]) }),
                // `skid`: pedalling has not the force to spin the tyre, so it never steps the rear out; a brake held past
                // `from` (all of it at `full`) locks the wheel. The rear swings out by the steering (steerDeg) and by the turn,
                // at most mostDeg; the bicycle comes round after it (`comes`, 1/s), and as the brake is let go it takes
                // `bites` of the slide as its new way. `holds` of the brake is left while it slides; `hard` is the share of
                // all this on a hard road
                skid: Object.freeze({ from: 0.3, full: 0.8, steerDeg: 42, mostDeg: 58, riseS: 0.17, fallS: 0.2, comes: 1.7, bites: 0.65, turnMs2: 9, holds: 0.4, hard: 0.55, leastMs: 1.5 }),
                world: Object.freeze({ landHold: 3, wetBrakeMs: 1e9 }),
                land: Object.freeze({ landCapSpeed: 12, landRoll: 0.06, landDrag: 0.5, landTraction: 1.5, landBrakeGrip: 1, landGrip: 0.95 }),
                top: Object.freeze({ landCapSpeed: 24, landRoll: 0.04, landTraction: 1.6, landBrakeGrip: 1, landGrip: 0.98, landCrashSpeed: 1e3, landSteepSlope: 2.5 })
            })
        }));
    }

    static of(id) {
        const bike = typeof BIKE_MODELS !== 'undefined' ? BIKE_MODELS[id] : null;
        return bike && bike.pedal && typeof Cyclists !== 'undefined' ? new Pedals(bike.pedal === true ? 'road' : bike.pedal) : null;
    }

    constructor(kind = 'road') {
        this.name = kind;
        this.kind = Pedals.KINDS[kind];
        this.crank = 0;
        // Whether the legs push now, and how fast the freewheel runs (m/s, 0 while they do)
        this.pushing = false;
        this.free = 0;
        this.spins = { '-1': new THREE.Quaternion(), 1: new THREE.Quaternion() };
    }

    // --- the drive

    // The world's numbers for a bicycle: nothing holds it at a walking pace, nothing brakes it but its tyres and the air
    world(base) {
        const R = Pedals.RULE, K = this.kind;
        const offroad = K.land && base.offroad ? { offroad: Object.freeze({ ...base.offroad, ...K.land, top: Object.freeze({ ...base.offroad.top, ...K.top }) }) } : {};
        // (a wall met below K.wall's speeds stops or turns it and nobody falls, as a wall at walking pace does any bike)
        const walls = K.wall && base.wallBrush ? { wallBrush: Object.freeze({ ...base.wallBrush, ...K.wall }) } : {};
        return { ...base, idleSpeed: 0, engineBrake: R.roll, engineBrakeMax: R.rollMostMs2, rollDecel: R.rollMostMs2, ...offroad, ...walls, ...K.world };
    }

    // The rules of a landing (Vehicle.AIR) as this bicycle has them
    air() {
        return this.kind.air ? this.airs || (this.airs = Object.freeze({ ...Vehicle.AIR, ...this.kind.air })) : Vehicle.AIR;
    }

    // How much of the rear wheel the brake has locked, 0 to 1
    skids(vehicle) {
        const S = this.kind.skid;
        if (!S || vehicle.isJumping || vehicle.crashed) return 0;
        const x = Math.max(0, Math.min(1, ((vehicle.worldBrake || 0) - S.from) / (S.full - S.from)));
        const loose = vehicle.runoff || vehicle.worldSurfaceRough > 0 || vehicle.worldSurfaceKind === 'gravel';
        return x * x * (3 - 2 * x) * Math.min(1, Math.max(0, vehicle.speed - S.leastMs) / 2) * (loose ? 1 : S.hard);
    }

    // The squat and the hop, a step of the ride: `vehicle.squatInput` is the key. Returns whether it hopped now
    spring(vehicle, dt) {
        const H = this.kind.hop;
        if (!H) return false;
        const down = vehicle.squatInput > 0 && !vehicle.crashed;
        if (down) {
            this.downS = (this.downS || 0) + dt;
            // (nothing to push against in the air)
            if (!vehicle.isJumping) this.charge = Math.min(1, (this.charge || 0) + dt / H.chargeS);
            return false;
        }
        const charge = this.charge || 0, held = this.downS || 0;
        this.charge = this.downS = 0;
        if (vehicle.crashed || !(charge > 0) || held < H.tapS) return false;
        if (vehicle.isJumping && !((vehicle.airTime || 0) < H.lateS)) return false;
        vehicle.hop(H.leastMs + (H.mostMs - H.leastMs) * charge, H.nose * charge);
        return true;
    }

    // The whip: how far the rear hangs out in the air, a step of the flight. `steer` is the rider's, `gap` the height over
    // the ground and `closing` the speed up from it (m/s). A matter of the picture alone: the bicycle flies and lands as
    // it would have
    whips(vehicle, dt, steer, gap, closing) {
        const W = this.kind.whip;
        if (!W || vehicle.crashed) return;
        const g = Vehicle.AIR.gravity, left = (closing + Math.sqrt(Math.max(0, closing * closing + 2 * g * Math.max(0, gap)))) / g;
        // (the flight so far and what is left of it; the top of it, gone by or to come)
        const all = (vehicle.airTime || 0) + left, top = this.airTop = Math.max((vehicle.airTime || 0) > dt * 1.5 ? this.airTop || 0 : 0, gap + Math.max(0, closing) ** 2 / (2 * g));
        const big = all < W.airS || top < W.highM ? 0 : 0.4 + 0.6 * Math.min(1, (all - W.airS) / W.moreS);
        const room = big * Math.max(0, Math.min(1, (left - W.backS) / W.fullS)), hard = Math.max(0, (Math.abs(steer) - W.from) / (1 - W.from));
        const want = Math.sign(steer) * hard * room * W.mostDeg * Math.PI / 180, now = vehicle.whipAngle;
        vehicle.whipAngle += (want - now) * (1 - Math.exp(-dt / (Math.abs(want) > Math.abs(now) ? W.outS : W.homeS)));
    }

    // Whether it may go where it likes: a leg is ridden by the road or across the land, and the time counts (Game.roaming)
    get roams() { return !!this.kind.land; }

    // The acceleration of a full push at speed v (m/s2), the air and the slope not yet taken off
    drive(v) {
        const R = Pedals.RULE, K = this.kind, speed = Math.max(0, v);
        if (speed >= K.spunOutMs) return 0;
        const x = Math.min(1, speed / R.launchMs), from = K.launchShare || R.launchShare, launch = from + (1 - from) * x * x * (3 - 2 * x);
        return Math.min(K.pushMs2 * launch, K.wattsPerKg / Math.max(1, speed)) * Math.min(1, (K.spunOutMs - speed) / 1.5);
    }

    // --- the cranks

    // Turns the cranks by a frame, and puts the feet where the pedals now are (the ends of the vehicle's leg rigs)
    step(vehicle, dt) {
        const R = Pedals.RULE, speed = vehicle.speed || 0, down = vehicle.crashed || vehicle.footDown || speed < 0.4;
        const throttle = vehicle.worldPhysics ? vehicle.worldThrottle || 0 : vehicle.currentThrottleInput || 0;
        this.pushing = !down && !vehicle.isJumping && throttle > 0.04 && speed < this.kind.spunOutMs;
        this.free = this.pushing || down ? 0 : speed;
        if (this.pushing) {
            const rpm = Math.min(speed / this.kind.lowGearM * 60, R.rpm.least + (R.rpm.most - R.rpm.least) * Math.min(1, speed / (this.kind.spunOutMs - 2)));
            this.crank = (this.crank + Math.max(20, rpm) * Math.PI / 30 * dt) % (Math.PI * 2);
        } else if (!vehicle.crashed) {
            // (crank 0 has the left pedal ahead, a quarter turn on it is at the bottom; at a stop the left foot is on the
            // ground and the right pedal stands ready; a positive lean is to the right)
            const lean = vehicle.leanAngle || 0;
            const rest = down ? Math.PI * 0.75 : lean > R.leaned ? Math.PI / 2 : lean < -R.leaned ? Math.PI * 1.5 : null;
            const turn = Math.PI * 2, near = angle => ((angle - this.crank) % turn + turn * 1.5) % turn - Math.PI;
            const way = rest === null ? [near(0), near(Math.PI)].sort((a, b) => Math.abs(a) - Math.abs(b))[0] : near(rest);
            this.crank += Math.max(-R.easeRadS * dt, Math.min(R.easeRadS * dt, way));
        }
        this.pose(vehicle);
    }

    pose(vehicle) {
        const B = this.kind, x = Pedals.across || (Pedals.across = new THREE.Vector3(1, 0, 0));
        if (vehicle.crankset) vehicle.crankset.rotation.x = this.crank;
        const base = vehicle.riderBasePos;
        for (const side of [-1, 1]) {
            // (+x is the rider's left, whose pedal is ahead at crank 0)
            const turn = this.crank + (side > 0 ? 0 : Math.PI), y = B.crank[1] - Math.sin(turn) * B.arm, z = B.crank[2] + Math.cos(turn) * B.arm;
            // The toes point down more as the pedal comes up behind
            const foot = 0.2 - 0.14 * Math.cos(turn), c = Math.cos(foot), s = Math.sin(foot);
            this.spins[side].setFromAxisAngle(x, foot);
            const pedal = vehicle.pedalParts && vehicle.pedalParts[side];
            if (pedal) {
                pedal.position.set(B.pedalX * side, y, z);
                pedal.rotation.x = foot;
            }
            const leg = vehicle.legs && vehicle.legs[side];
            if (leg && base && vehicle.figure) leg.end.set(leg.end.x, y - (B.sole[1] * c - B.sole[2] * s) - base.y, z - (B.sole[1] * s + B.sole[2] * c) - base.z);
        }
    }

    // The cranks level and the feet on the pedals of a bicycle that stands to be looked at
    stand(vehicle) {
        this.pose(vehicle);
        if (vehicle.figure) for (const side of [-1, 1]) vehicle.legs[side].place(vehicle.legs[side].end.clone(), this.spins[side]);
    }

    // --- the cyclist on it

    // The cyclist's shoe about its ankle, as OnFootBody.bootOf has a boot: on the pedal its toe points a little down
    static get SHOE() { return { heel: 0.055, toe: 0.15, high: 0.083, flat: -0.165 }; }

    // The joints of the road cyclist's body, from its file: a promise of the model, kept once it has come
    static load() {
        return Pedals.coming || (Pedals.coming = SceneAssets.loadModel(Cyclists.URL).then(model => (Pedals.model = model)));
    }

    // The body's joints in the bike's axes as its file has them: null until the file has come
    static rest() {
        const model = Pedals.model;
        if (!model) return null;
        if (Pedals.joints) return Pedals.joints;
        const at = name => model.places.get(`man_${name}`).clone(), both = name => ({ 1: at(`${name}_l`), '-1': at(`${name}_r`) });
        const J = { neck: at('neck'), hip: both('hip'), knee: both('knee'), ankle: both('ankle'), shoulder: both('shoulder'), elbow: both('elbow'), wrist: both('wrist') };
        const mid = pair => pair[1].clone().add(pair[-1]).multiplyScalar(0.5), hips = mid(J.hip), spine = mid(J.shoulder).sub(hips);
        J.lean = Math.atan2(spine.z, spine.y);
        J.head = at('head');
        // (a rider's shape turns about a point 0.17 m up the spine from the hips: BikeModels)
        J.base = new THREE.Vector3(0, Math.cos(J.lean), Math.sin(J.lean)).multiplyScalar(0.17).add(hips);
        return (Pedals.joints = J);
    }

    // The same as this bicycle seats them, for BikeModels to seat its rider by. Every limb keeps its length
    figure() {
        const rest = Pedals.rest(), to = this.kind.seat;
        if (!rest || !to) return rest;
        if (this.kindJoints) return this.kindJoints;
        const mid = pair => pair[1].clone().add(pair[-1]).multiplyScalar(0.5), hips = new THREE.Vector3(0, ...to.hips), was = mid(rest.hip);
        const turned = point => point.clone().sub(was).applyAxisAngle(new THREE.Vector3(1, 0, 0), to.lean - rest.lean).add(hips);
        const J = { lean: to.lean, head: rest.head, neck: turned(rest.neck), hip: {}, knee: {}, ankle: {}, shoulder: {}, elbow: {}, wrist: {} };
        const [cx, cy, cz] = this.kind.crank, sole = this.kind.sole;
        for (const side of [-1, 1]) {
            J.hip[side] = rest.hip[side].clone().sub(was).add(hips);
            J.shoulder[side] = turned(rest.shoulder[side]);
            J.wrist[side] = new THREE.Vector3(to.wrist[0] * side, to.wrist[1], to.wrist[2]);
            // (the cranks level, the left pedal ahead: crank 0)
            J.ankle[side] = new THREE.Vector3(this.kind.pedalX * side + (rest.ankle[side].x - Cyclists.BIKE.pedalX * side), cy - sole[1], cz + side * this.kind.arm - sole[2]);
            const bend = (a, b, c, out) => Vehicle.joint(J[a][side], J[c][side], rest[a][side].distanceTo(rest[b][side]), rest[b][side].distanceTo(rest[c][side]), out);
            J.elbow[side] = bend('shoulder', 'elbow', 'wrist', new THREE.Vector3(side * 1.1, -0.5, -0.5));
            J.knee[side] = bend('hip', 'knee', 'ankle', new THREE.Vector3(side * 0.12, 0.3, 1));
        }
        J.base = new THREE.Vector3(0, Math.cos(J.lean), Math.sin(J.lean)).multiplyScalar(0.17).add(hips);
        return (this.kindJoints = J);
    }

    // Which part of a rider's shape each joint of the body follows
    static get FOLLOWS() {
        return Object.freeze({
            seat: 'torso', neck: 'head', shoulder_l: ['upper_arm', 1], shoulder_r: ['upper_arm', -1], elbow_l: ['forearm', 1], elbow_r: ['forearm', -1],
            hip_l: ['thigh', 1], hip_r: ['thigh', -1], knee_l: ['shin', 1], knee_r: ['shin', -1], ankle_l: ['boot', 1], ankle_r: ['boot', -1]
        });
    }

    // What the rider wears: black and white to match the road bicycle; for the trail, a long-sleeved shirt that turns orange
    // at the waist, long loose trousers and pale gloves, all on the same body, with a helmet of their own (the bicycle's file)
    static get LOOKS() {
        const fill = { 'hip_l': 0.02, 'hip_r': 0.02, 'knee_l': 0.018, 'knee_r': 0.018, 'shoulder_l': 0.011, 'shoulder_r': 0.011, 'elbow_l': 0.009, 'elbow_r': 0.009, seat: 0.01 };
        return Pedals.looks || (Pedals.looks = Object.freeze({
            road: Object.freeze({
                who: 'man', skin: 0, hair: 1, body: true,
                colours: Object.freeze({ jersey: 0x131417, jersey_accent: 0xe9e9e6, shorts: 0x0e0f11, socks: 0xeeeeea, helmet: 0xe8e8e5, shoe: 0xe6e6e2, glove: 0x141518 })
            }),
            trail: Object.freeze({
                who: 'man', skin: 0, hair: 1, body: true, without: Object.freeze(['helmet', 'glasses', 'hair']),
                colours: Object.freeze({ jersey: 0x17181b, jersey_accent: 0x17181b, hem: 0xd97a12, shorts: 0x141517, trousers: 0x141517, socks: 0xe8e6e0, shoe: 0x1b1c1f, glove: 0xa9a59c }),
                wear: (name, joint, position, normal, v) => {
                    const J = Pedals.rest(), y = position[v * 3 + 1], leg = joint.startsWith('hip') || joint.startsWith('knee'), arm = joint.startsWith('shoulder') || joint.startsWith('elbow');
                    if (name === 'shoe' || joint === 'neck' || joint.startsWith('ankle')) return null;
                    const side = position[v * 3] > 0 ? 1 : -1;
                    if (arm) {
                        // (past the wrist, along the forearm, is the hand)
                        const w = J.wrist[side], e = J.elbow[side], along = (w.x - e.x) * (position[v * 3] - w.x) + (w.y - e.y) * (y - w.y) + (w.z - e.z) * (position[v * 3 + 2] - w.z);
                        if (along > 0) return 'glove';
                    }
                    for (let c = 0; c < 3; c++) position[v * 3 + c] += normal[v * 3 + c] * (fill[joint] || 0);
                    if (leg || name === 'shorts' || name === 'skin' && !arm && joint === 'seat') return 'trousers';
                    // (up the spine from the hips, whatever the lean)
                    const up = (y - J.hip[1].y) * Math.cos(J.lean) + (position[v * 3 + 2] - J.hip[1].z) * Math.sin(J.lean);
                    return !arm && up < 0.17 ? 'hem' : 'jersey';
                }
            })
        }));
    }

    // Draws the cyclist over a rider's shape in place of its own parts, which go on moving unseen: every pose the game
    // has (the ride, a stop, getting off, walking, a fall) moves those, and the body's joints follow them
    clothe(rider, restRider, helmet = null) {
        const model = Pedals.model, J = Pedals.rest(), look = Pedals.LOOKS[this.name], names = Object.keys(Pedals.FOLLOWS);
        rider.traverse(o => { if (o.isMesh) { o.visible = false; o.castShadow = false; o.layers.disableAll(); } });
        const find = (from, want) => from.children.find(o => (Array.isArray(want) ? o.name === want[0] && Math.sign(o.position.x) === want[1] : o.name === want));
        const back = new THREE.Matrix4().makeTranslation(-J.base.x, -J.base.y, -J.base.z);
        const bones = [], follows = [];
        for (const name of names) {
            const want = Pedals.FOLLOWS[name], part = find(rider, want), rest = find(restRider, want);
            if (!part || !rest) throw new Error(`the cyclist's ${name} has no part of the rider to follow`);
            rest.updateMatrix();
            const bone = new THREE.Bone();
            bone.name = name;
            bone.matrixAutoUpdate = bone.matrixWorldAutoUpdate = false;
            bones.push(bone);
            // From the body's own axes at rest to the part's: what stands between the two never changes
            follows.push({ part, rest: rest.matrix.clone().invert().multiply(back) });
        }
        const skeleton = new Pedals.Skeleton(bones, names.map(() => new THREE.Matrix4()));
        skeleton.follows = follows;
        for (const gloss of [true, false]) {
            const mesh = new THREE.SkinnedMesh(Cyclists.geometry(model, look, false, gloss, names), Cyclists.material(gloss));
            mesh.name = 'cyclist_body';
            mesh.bindMode = 'detached';
            mesh.bind(skeleton, new THREE.Matrix4());
            mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.6);
            mesh.boundingBox = new THREE.Box3(new THREE.Vector3(-1.2, -1.2, -1.2), new THREE.Vector3(1.2, 1.2, 1.2));
            mesh.castShadow = mesh.receiveShadow = true;
            rider.add(mesh);
        }
        if (helmet) {
            // (written about the joint of the head, upright: it goes into the head as the body's own pose has that)
            const { part, rest } = follows[names.indexOf('neck')];
            helmet.position.copy(J.head);
            helmet.updateMatrix();
            helmet.matrix.premultiply(rest).decompose(helmet.position, helmet.quaternion, helmet.scale);
            helmet.traverse(o => { if (o.isMesh) o.castShadow = true; });
            part.add(helmet);
        }
    }
}

// The body's joints, read from the parts they follow each time the body is drawn
Pedals.Skeleton = class extends THREE.Skeleton {
    update() {
        if (this.follows) this.follows.forEach(({ part, rest }, k) => {
            part.updateMatrix();
            this.bones[k].matrixWorld.multiplyMatrices(part.matrix, rest);
        });
        super.update();
    }
};
