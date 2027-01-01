// Cyclists: road cyclists on the mountain legs, alone or in twos in a line at the edge of the road, some going the
// rider's way and some coming down the other. They climb at a cyclist's pace and freewheel down.
//
// They are no part of the traffic's own list: they stop at no light and are followed by other rules. The traffic asks them
// each step (Traffic.stepAll): a car moves over for one when the other lane is free and else waits behind it, the group
// gives it room, and the player's bike meets it as it meets a rider of the group (CONTACT).
//
// Each is drawn as one body over flat joints with its colours in its corners (a kit each): two draws close by, for what is
// glossy and what is not, and one far off. The joints are worked out here: the cranks turn, and the legs bend to the pedals.
class Cyclists {
    static get RULE() {
        return Object.freeze({
            // A struck wheel: the least it buckles (a share), wholly at a dent of fullM or a blow of fullMs; how near the hit must be;
            // the fold to the sides, its lean, the flat (a share of the radius) and the cosine from the hit where that starts
            wheel: Object.freeze({ least: 0.45, fullM: 0.12, fullMs: 9, reachM: 0.45, foldM: 0.11, leanM: 0.055, flat: 0.36, from: 0.45 }),
            // Groups going the rider's way and coming the other way, the most in one, and the metres between two of them
            along: 1, against: 1, most: 2, gapM: 5.5,
            // Metres from the edge of the carriageway to the wheels
            edgeM: 0.5,
            // The first of each way is placed this far up the road from the start; one left this far behind comes back this far
            // ahead, and up to spreadM more (about five groups on a leg of 15 km: at 1,050 m there were too many for the
            // owner); the drawn reach, and where the far model takes over
            firstM: 900, everyM: 1500, behindM: 160, backM: 4000, spreadM: 3000, reachM: 480, farM: 48,
            // No cyclist is put within these metres of the stage's ends, of a roadworks site, or of another group going its way
            endM: 220, worksM: 420, apartM: 160,
            // Metres a second on the flat, at the least on a climb and at the most down a hill; the share of g in a bend, and
            // the acceleration and the brake
            flat: 8.6, least: 2.9, down: 14, lateral: 2.6, accel: 0.7, brake: 2.4,
            // Along and across: its box
            size: Object.freeze({ length: 1.75, width: 0.5 }),
            // A car's room beside it, the most a car moves over, the metres a second it does it at, and how far back it starts
            besideM: 0.85, overM: 1.75, overMs: 0.9, seeM: 48,
            // The player is this far away before a group is put elsewhere
            awayM: 140,
            // Round what lies on the road with this much room, on its own half, from this far; else it waits before it
            roundM: 0.9, roundFromM: 30,
            // The bicycle's weight and the two riders' (kg), and the most the brake is when somebody lies ahead (m/s2)
            bicycleKg: 9, kg: Object.freeze({ man: 75, woman: 62 }), hardBrake: 5
        });
    }

    // Colours of the bicycle and the clothes
    static get KITS() {
        return Object.freeze([
            { frame: 0x9e2a22, jersey: 0x1f6e86, jersey_accent: 0xe8e6de, shorts: 0x17181b, socks: 0xedede8, helmet: 0xe8e8e4, shoe: 0xe4e4df },
            { frame: 0x1a1b1e, jersey: 0xd9452b, jersey_accent: 0x1c1d22, shorts: 0x17181b, socks: 0x1c1d22, helmet: 0x1b1c20, shoe: 0x1d1e21 },
            { frame: 0xd8d8d2, jersey: 0xe9c22a, jersey_accent: 0x24324f, shorts: 0x1b2233, socks: 0xf0f0ea, helmet: 0xe9c22a, shoe: 0xe8e8e2 },
            { frame: 0x2b4f7c, jersey: 0xf0efe9, jersey_accent: 0xc22f2f, shorts: 0x17181b, socks: 0xf0f0ea, helmet: 0xc9302c, shoe: 0xe4e4df },
            { frame: 0x3a5c46, jersey: 0x2f4a3a, jersey_accent: 0xd89a3a, shorts: 0x1a1c1b, socks: 0xd89a3a, helmet: 0x2b2d2c, shoe: 0x202221 },
            { frame: 0xc9c4b8, jersey: 0x7a2f55, jersey_accent: 0xe6b9c8, shorts: 0x211a24, socks: 0xe9e4e6, helmet: 0xf0eeea, shoe: 0xe9e4e6 },
            { frame: 0x24262b, jersey: 0x8fb7c9, jersey_accent: 0xf3f1ea, shorts: 0x22262e, socks: 0x8fb7c9, helmet: 0x3b6f8a, shoe: 0xe4e4df },
            { frame: 0xd2622a, jersey: 0x26282d, jersey_accent: 0xd2622a, shorts: 0x17181b, socks: 0x26282d, helmet: 0xd2622a, shoe: 0x1d1e21 }
        ]);
    }
    static get SKINS() { return Object.freeze([0x9a6547, 0xa87253, 0x7d5039, 0xb07d5e]); }
    static get HAIRS() { return Object.freeze([0x2b1d14, 0x5a3d25, 0x8a6a3e, 0x1a1614]); }
    static get GLOSSY() { return Cyclists.glossy || (Cyclists.glossy = new Set(['frame', 'helmet', 'glasses', 'rim', 'steel', 'shoe', 'lamp'])); }

    // The bicycle's own points, as modelled (tools/blender/cyclist.py), and the pedal's place from the ankle with the foot flat
    static get BIKE() { return Object.freeze({ front: [0, 0.336, 0.495], rear: [0, 0.336, -0.495], crank: [0, 0.27, -0.085], arm: 0.1725, pedalX: 0.125, wheelR: 0.336, sole: [0, -0.111, 0.112], gearM: 5.6 }); }
    static get URL() { return 'assets/places/cyclist.glb'; }

    // Whether the stage is one of the mountains': the legs along a valley floor have none
    static on(environment) {
        return !!(environment.route && environment.route.laneCurve) && !VALLEYS.has((environment.config && environment.config.id) || '');
    }

    constructor(traffic) {
        this.traffic = traffic;
        this.scene = traffic.scene;
        this.env = traffic.environment;
        this.stage = (this.env.config && this.env.config.id) || 'world';
        this.list = [];
        this.groups = [];
        this.time = 0;
        const R = Cyclists.RULE;
        for (let k = 0; k < R.along + R.against; k++) this.groups.push({ key: k, direction: k < R.along ? 1 : -1, spawn: -1, riders: [], waiting: true, retry: 0 });
        const range = legSegmentRange(this.env, true), from = this.env.route.fromUnits(range.start);
        for (const group of this.groups) this.place(group, from + R.firstM + (group.direction > 0 ? group.key : group.key - R.along + 0.5) * R.everyM, from);
    }

    // --- where they are

    // A clear stretch for a group from s on: inside the stage, away from roadworks, tunnels and others going its way
    room(group, s) {
        const R = Cyclists.RULE, route = this.env.route, range = legSegmentRange(this.env);
        if (s < route.fromUnits(range.start) + R.endM || s > route.fromUnits(range.end) - R.endM) return false;
        const works = this.env.roadworks;
        // (what lies on the way it will ride until the player has passed it)
        const ahead = group.direction > 0 ? [s - 60, s + R.worksM] : [s - R.worksM, s + 60];
        if (works && works.closed && works.closed.some(site => site.stopOut > ahead[0] && site.stopIn < ahead[1])) return false;
        return !this.groups.some(other => other !== group && !other.waiting && other.direction === group.direction && other.riders.some(rider => Math.abs(rider.s - s) < R.apartM));
    }

    // Puts a group on the road at the first clear place from s on, as its next spawn: who is in it, their kits and their pace
    // are drawn from the stage, the group and the count of its spawns, never from Math.random
    place(group, s, playerS) {
        const R = Cyclists.RULE;
        let at = null;
        for (let k = 0; k < 8 && at === null; k++) if (this.room(group, s + k * 130)) at = s + k * 130;
        if (at === null || Math.abs(at - playerS) < R.reachM + 60) {
            group.waiting = true;
            for (const rider of group.riders) rider.root.visible = false;
            return false;
        }
        group.spawn++;
        group.waiting = false;
        const draw = groupStream(spawnSeed(this.stage, `cyclists${group.key}`, group.spawn));
        const count = 1 + Math.floor(draw() * R.most), pace = 0.86 + draw() * 0.3;
        for (const rider of group.riders) this.drop(rider);
        group.riders = [];
        const first = Math.floor(draw() * Cyclists.KITS.length);
        for (let i = 0; i < count; i++) {
            const rider = this.rider({
                kit: (first + i * 3) % Cyclists.KITS.length, who: draw() < 0.6 ? 'man' : 'woman', skin: Math.floor(draw() * Cyclists.SKINS.length), hair: Math.floor(draw() * Cyclists.HAIRS.length),
                pace, phase: draw() * Math.PI * 2, sway: draw() * 10
            }, group, i);
            rider.s = at - group.direction * i * R.gapM;
            group.riders.push(rider);
            this.list.push(rider);
            this.stand(rider, 0, true);
        }
        return true;
    }

    rider(look, group, index) {
        const root = new THREE.Group();
        root.name = 'cyclist';
        root.rotation.order = 'YXZ';
        root.visible = false;
        this.scene.add(root);
        // (`bikeGroup`: the traffic draws every vehicle between its last two steps, Traffic.drawn)
        const rider = Object.assign(new Cyclists.Rider(this), { look, group, index, direction: group.direction, root, bikeGroup: root, s: 0, lat: 0, speed: 0, crank: look.phase, wheel: 0, lean: 0, half: Cyclists.RULE.size.length / 2, size: Cyclists.RULE.size, fallen: 0 });
        rider.damage = new Cyclists.Mark(root, rider);
        this.dressWhenReady(rider);
        return rider;
    }

    drop(rider) {
        rider.dropped = true;
        this.scene.remove(rider.root);
        for (const mesh of rider.meshes || []) { mesh.geometry.dispose(); mesh.skeleton.dispose(); }
        rider.meshes = null;
        const at = this.list.indexOf(rider);
        if (at >= 0) this.list.splice(at, 1);
    }

    dispose() {
        for (const rider of [...this.list]) this.drop(rider);
        this.groups = [];
    }

    // The pace a cyclist holds on a slope (rise over run, up is positive)
    static pace(grade) {
        const R = Cyclists.RULE;
        return grade > 0 ? Math.max(R.least, 1 / (1 / R.flat + grade * 2.1)) : Math.min(R.down, R.flat - grade * 75);
    }

    step(dt, player, playerSegment) {
        const R = Cyclists.RULE, route = this.env.route;
        this.time += dt;
        const playerS = playerSegment === null || playerSegment === undefined ? null : route.fromUnits(playerSegment);
        const range = legSegmentRange(this.env), startS = route.fromUnits(range.start), endS = route.fromUnits(range.end);
        const eye = this.traffic.playerAt || (player && player.position) || null;
        for (const group of this.groups) {
            if (playerS === null) break;
            const lead = group.riders[0];
            // (one that lies there is the crash's until the road is clear: Wreck)
            if (group.riders.some(rider => rider.wrecked)) continue;
            const near = lead && eye ? Math.min(...group.riders.map(rider => Math.hypot(rider.root.position.x - eye.x, rider.root.position.z - eye.z))) : Infinity;
            const passed = lead && group.riders.every(rider => playerS - rider.s > R.behindM);
            const over = lead && group.riders.some(rider => rider.s < startS + 15 || rider.s > endS - 15);
            if (!group.waiting && !(near > R.awayM && (passed || over))) continue;
            group.retry -= dt;
            if (group.retry > 0) continue;
            group.retry = 1.5;
            const spread = groupStream(spawnSeed(this.stage, `cyclists${group.key}at`, group.spawn + 1))();
            this.place(group, playerS + R.backM + spread * R.spreadM, playerS);
        }
        this.lying(player);
        for (const group of this.groups) if (!group.waiting) for (const rider of group.riders) this.ride(rider, dt);
        this.share(dt, player, playerS);
        for (const group of this.groups) if (!group.waiting) for (const rider of group.riders) this.show(rider, eye);
    }

    ride(rider, dt) {
        const R = Cyclists.RULE, route = this.env.route;
        if (rider.wrecked) {
            // The crash carries it (Wreck): here it is only known where it lies
            rider.fallen += dt;
            rider.speed = rider.cadence = 0;
            const at = this.locate(rider.root.position, rider.s);
            if (at) { rider.s = at.s; rider.lat = at.lat; }
            return;
        }
        rider.fallen = 0;
        const grade = (this.sample(rider.s + rider.direction * 12).y - this.height(rider.s)) / 12;
        let want = Cyclists.pace(grade) * rider.look.pace;
        // (the bends of its braking distance, read ahead)
        for (let d = 0; d <= rider.speed * rider.speed / (2 * R.brake) + 6; d += 6) {
            const k = Math.abs(this.bend(rider.s + rider.direction * d));
            if (k > 1e-4) want = Math.min(want, Math.sqrt(R.lateral / k + 2 * R.brake * 0.7 * d));
        }
        // Behind the one ahead it closes to its gap and holds it
        const ahead = this.ahead(rider);
        if (ahead) {
            const gap = (ahead.s - rider.s) * rider.direction;
            want = Math.min(want + 1.2, Math.max(0, ahead.speed + (gap - R.gapM) * 0.45));
        }
        // What lies in its way: round it on its own half of the road, or it stands before it
        const side = Route.keepRight(rider.direction);
        let brake = R.brake;
        rider.round = Infinity;
        for (const one of this.down || []) {
            const gap = (one.s - rider.s) * rider.direction, room = one.half + R.roundM;
            if (gap < -one.long - 1.5 || gap > R.roundFromM + one.long || Math.abs(one.lat - rider.lat) > room && Math.abs(one.lat - rider.want) > room) continue;
            const inside = one.lat * side - room;
            if (inside > 0.35) { rider.round = Math.min(rider.round, inside); if (gap < 15) want = Math.min(want, 4); continue; }
            if (gap < 0) continue;
            want = Math.min(want, Math.sqrt(Math.max(0, 2 * R.brake * (gap - one.long - 2.2))));
            brake = R.hardBrake;
        }
        // It waits before a roadworks site: the lights hold no bicycles, and the player is long past by then
        const works = this.env.roadworks;
        for (const site of works && works.closed || []) {
            const room = ((rider.direction > 0 ? site.stopIn : site.stopOut) - rider.s) * rider.direction - 5;
            if (room > -10 && room < 60) want = Math.min(want, Math.sqrt(Math.max(0, 2 * R.brake * 0.6 * room)));
        }
        const before = rider.speed;
        rider.speed = Math.max(0, Math.max(before - brake * dt, Math.min(before + R.accel * dt, want)));
        rider.s += rider.direction * rider.speed * dt;
        rider.wheel = (rider.wheel + rider.speed * dt / Cyclists.BIKE.wheelR) % (Math.PI * 2);
        // The pedals turn while there is something to push for: down a hill and on the brake they stand level
        const pushes = grade > -0.025 && rider.speed > 0.4 && want > before - 0.4;
        const gear = Math.max(2.6, Math.min(8, rider.speed / 1.45));
        const turn = pushes ? 2 * Math.PI * rider.speed / gear : 0;
        rider.cadence = (rider.cadence || 0) + (turn - (rider.cadence || 0)) * Math.min(1, dt * 2.5);
        if (!pushes && rider.cadence < 2.5) {
            // (on round to the nearer level place, and there it stays)
            const level = Math.ceil(rider.crank / Math.PI - 1e-6) * Math.PI;
            rider.crank = Math.min(level, rider.crank + Math.max(rider.cadence, 1.2) * dt);
        } else rider.crank += rider.cadence * dt;
        if (rider.crank > Math.PI * 200) rider.crank -= Math.PI * 200;
        this.stand(rider, dt);
    }

    // Where a thing on the road is along the ride and across it, or null off it
    locate(p, near) {
        const route = this.env.route, at = route.project(p.x, p.z, { index: route.indexAt(near) }, this.found || (this.found = {}));
        return at.index >= 0 && Number.isFinite(at.s) && Math.abs(at.lateral) < at.width / 2 + 2 ? { s: at.s, lat: at.lateral } : null;
    }

    // All that lies on the road after a crash: {s, lat, half (across), long (along)}
    lying(player) {
        const list = this.down = [], route = this.env.route, add = (p, near, half, long) => { const at = this.locate(p, near); if (at) list.push({ ...at, half, long }); };
        for (const v of [...this.traffic.cars, ...this.traffic.motorcycles]) {
            if (!v.wrecked) continue;
            const car = !!v.carGroup && v.vehicleKind !== 'bike', size = v.size || { length: 2.1, width: 0.8 };
            add((v.carGroup || v.bikeGroup).position, route.fromUnits(v.currentSegment), car ? size.width * 0.7 : 0.9, car ? size.length / 2 : 1);
        }
        for (const rider of this.list) {
            if (!rider.wrecked) continue;
            add(rider.root.position, rider.s, 0.6, 0.9);
            if (rider.doll) add(rider.doll.points[2].p, rider.s, 0.5, 0.9);
        }
        if (!player || !player.crashed || !player.position || !this.traffic.lastLead) return;
        const near = this.traffic.lastLead.s;
        add(player.position, near, 0.9, 1);
        if (player.riderFall && player.riderFall.on && player.riderFall.p) add(player.riderFall.p, near, 0.5, 0.9);
    }

    ahead(rider) {
        let best = null, least = 40;
        for (const other of this.list) {
            if (other === rider || other.direction !== rider.direction || other.group.waiting || other.fallen) continue;
            const gap = (other.s - rider.s) * rider.direction;
            if (gap > 0 && gap < least) { least = gap; best = other; }
        }
        return best;
    }

    sample(s) {
        const route = this.env.route;
        return route.sample(Math.max(0, Math.min(route.length, s)), this.at || (this.at = {}));
    }

    height(s) { return this.sample(s).y; }

    // The road's turn at s, 1/m
    bend(s) {
        const a = this.sample(s - 5).heading, b = this.sample(s + 5).heading;
        return Math.atan2(Math.sin(b - a), Math.cos(b - a)) / 10;
    }

    // On its line at the edge of the road, leaning for the bend
    stand(rider, dt, fresh = false) {
        const R = Cyclists.RULE, route = this.env.route, u = route.toUnits(Math.max(0, Math.min(route.length, rider.s)));
        const lane = route.laneCurve(u, rider.direction, 0, 0, this.lane || (this.lane = {}));
        const width = this.sample(rider.s).width, side = Route.keepRight(rider.direction);
        const weave = Math.sin(this.time * 0.55 + rider.look.sway) * 0.07;
        // (a road that opens into a yard does not draw it out over the yard)
        const own = rider.want = side * (Math.min(width / 2, Math.abs(lane.lateral) + 1.9) - R.edgeM + weave);
        // (round what lies in its way, no faster across than a share of its speed along)
        const round = rider.round < own * side, want = round ? side * rider.round : own;
        const move = (want - rider.lat) * Math.min(1, dt * (round ? 3 : 1.1)), most = round ? rider.speed * 0.3 * dt : Infinity;
        rider.lat = fresh ? want : rider.lat + Math.max(-most, Math.min(most, move));
        // (where the road narrows faster than it comes over, its wheels still keep to the asphalt)
        rider.lat = side * Math.min(rider.lat * side, width / 2 - 0.3);
        const at = route.laneCurve(u, rider.direction, rider.lat - lane.lateral, 0, lane), g = rider.root;
        const yaw = rider.direction > 0 ? at.heading : at.heading + Math.PI;
        const ground = this.env.ground, near = ground && ground.locate && ground.drawnY && rider.near !== false;
        let y = at.y;
        if (near) {
            const scratch = this.scratch || (this.scratch = { hint: {}, loc: {} }), k = Math.floor(u);
            scratch.hint.start = Math.max(0, k - 4);
            scratch.hint.end = Math.min(route.unitCount - 1, k + 4);
            const drawn = ground.drawnY(ground.locate(at.x, at.z, scratch.hint, scratch.loc));
            if (Number.isFinite(drawn) && Math.abs(drawn - at.y) < 0.8) y = drawn;
        }
        g.position.set(at.x, y, at.z);
        const pitch = -Math.atan((this.height(rider.s + rider.direction * 1.5) - this.height(rider.s - rider.direction * 1.5)) / 3);
        const curve = Math.atan(rider.speed * rider.speed * this.bend(rider.s) * rider.direction / 9.81);
        // (a push on the pedal rocks the bicycle, more on a climb)
        const rock = Math.sin(rider.crank) * 0.028 * Math.min(1, (rider.cadence || 0) / 6) * (pitch < -0.03 ? 1.6 : 1);
        rider.lean += (-curve - rider.lean) * (fresh ? 1 : Math.min(1, dt * 3));
        g.rotation.set(pitch, yaw, rider.lean + rock);
    }

    // --- the others on the road

    // Cars pass a cyclist with room or wait behind it, and the group rides round it
    share(dt, player, playerS) {
        const R = Cyclists.RULE, traffic = this.traffic, route = this.env.route;
        const riders = this.list.filter(rider => !rider.group.waiting);
        const others = [];
        for (const v of [...traffic.cars, ...traffic.motorcycles]) {
            if (v.waiting || v.wrecked) continue;
            others.push({ v, s: route.fromUnits(v.currentSegment + v.segmentProgress), direction: v.direction, speed: v.currentSpeed || 0, half: v.half || Roadworks.BIKE_HALF_M });
        }
        const lead = traffic.lastLead;
        if (lead) others.push({ v: null, s: lead.s, direction: lead.direction, speed: lead.speed, half: Roadworks.BIKE_HALF_M });
        for (const o of others) {
            const v = o.v;
            if (!v) continue;
            // (one that is off its line for a crash, or not looking: RoadWrecks)
            if (Number.isFinite(v.wish) || (v.lapse && v.lapse.blind)) continue;
            const car = !!v.carGroup;
            let want = 0;
            for (const rider of riders) {
                if (rider.direction !== o.direction) continue;
                const gap = (rider.s - o.s) * o.direction;
                if (gap > R.seeM || gap < -(o.half + R.size.length + 3)) continue;
                if (!car) { want = 0.5; continue; }
                const lane = v.laneSample;
                if (!lane) continue;
                const side = Route.keepRight(o.direction), body = v.size ? v.size.width / 2 : 0.4;
                // How far its outer side is over what it leaves free beside the cyclist
                const need = lane.lateral * side + body + R.besideM - (rider.lat * side - R.size.width / 2);
                if (need <= 0) continue;
                const over = Math.min(R.overM, need), room = gap - o.half - rider.half;
                // Out already beside it, it goes on; before that the other lane must be free for the whole of the pass
                const beside = room < 3 && Math.abs(v.aside || 0) > over - 0.35;
                if (beside || !v.inSingleLane && need <= R.overM + 0.3 && this.free(o, others, gap + o.half + 14, rider.speed)) { want = Math.max(want, over); if (room > 3 && Math.abs(v.aside || 0) < over - 0.35) this.hold(v, room - 2.5, rider.speed); } else if (room > 0) this.hold(v, room - 2.5, rider.speed);
            }
            if (car) {
                const now = v.aside || 0, to = -Route.keepRight(o.direction) * want;
                if (now === to && !now) { v.asideRate = 0; continue; }
                // (no faster across than a share of its speed along: a car does not go sideways)
                const most = Math.min(R.overMs, o.speed * 0.12) * dt, move = Math.max(-most, Math.min(most, to - now));
                v.aside = now + move;
                const rate = dt > 0 && o.speed > 0.5 ? move / dt / o.speed : 0;
                v.asideRate = (v.asideRate || 0) + (rate - (v.asideRate || 0)) * Math.min(1, dt * 4);
            } else v.roomFor = want;
        }
    }

    // Whether the other lane stays free while a vehicle goes `metres` further than a cyclist at `slow`, and nobody is beside it
    free(o, others, metres, slow) {
        const time = metres / Math.max(2, Math.max(o.speed, 7) - slow);
        for (const other of others) {
            if (other === o) continue;
            const gap = (other.s - o.s) * o.direction;
            if (other.direction !== o.direction) {
                if (gap > -8 && gap < time * (Math.max(o.speed, 7) + other.speed) + 25) return false;
            } else if (gap < o.half + other.half + 4 && gap > -(o.half + other.half + 14) && other.speed > o.speed - 1 && !(other.v && other.v.carGroup)) return false;
        }
        return true;
    }

    hold(v, room, speed) {
        // (one that saw too late can no longer stop as it should: RoadWrecks.lapse)
        if (!v.lapse) v.stopM = Math.min(v.stopM ?? Infinity, Math.max(0, room));
        v.planM = Math.min(v.planM ?? Infinity, room + speed * speed / (2 * Cyclists.RULE.brake));
    }

    // The player's bike against each cyclist, by the rule of the group's riders (Traffic.contact, CONTACT): a slow touch
    // pushes the player off and makes the cyclist shake, a hard one is a crash, and the cyclist goes down with it (Wreck)
    contact(player, mine, dt) {
        this.calm = Math.max(0, (this.calm || 0) - dt);
        if (player.crashed || this.ghostS > 0) { this.ghostS = Math.max(0, (this.ghostS || 0) - dt); return null; }
        const box = this.box || (this.box = {});
        for (const rider of this.list) {
            const at = rider.root.position;
            if (rider.group.waiting || rider.wrecked || Math.hypot(player.position.x - at.x, player.position.z - at.z) > 4 || Math.abs(player.position.y - at.y) > CONTACT.heightM) continue;
            const yaw = rider.root.rotation.y;
            Traffic.box(at.x, at.z, yaw, rider.size, box);
            const deep = Traffic.overlap(mine, box);
            if (!(deep > 0)) continue;
            const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = player.position.x - at.x, rz = player.position.z - at.z;
            const along = rx * fx + rz * fz, across = rx * fz - rz * fx;
            const beside = Traffic.reachAlong(mine, box, fz, -fx) <= Traffic.reachAlong(mine, box, fx, fz);
            const sign = (beside ? across : along) >= 0 ? 1 : -1, nx = sign * (beside ? fz : fx), nz = sign * (beside ? -fx : fz);
            const pace = player.speed || 0, vx = Math.sin(player.yawAngle) * pace - fx * rider.speed, vz = Math.cos(player.yawAngle) * pace - fz * rider.speed;
            const closing = -(vx * nx + vz * nz);
            if (closing > CONTACT.hardMs) {
                if (player.velocity && player.velocity.set) player.velocity.set(fx * rider.speed + nx * closing * CONTACT.crash.throw, 0, fz * rider.speed + nz * closing * CONTACT.crash.throw);
                player.isJumping = false;
                player.worldCrash('Rode into a cyclist', 'lowside', 'rider');
                if (player.hitFrom) player.hitFrom(nx, nz, fx * rider.speed, fz * rider.speed);
                player.hitVehicle = rider;
                return { kind: 'crash', name: 'a cyclist' };
            }
            player.position.x += nx * (deep + CONTACT.bump.clearM);
            player.position.z += nz * (deep + CONTACT.bump.clearM);
            if (this.calm > 0) return null;
            this.calm = CONTACT.bump.cooldownS;
            player.speed = Math.max(0, Math.min(pace * CONTACT.bump.keep, beside ? Infinity : pace - Math.max(0, closing)));
            const left = Math.cos(player.yawAngle) * nx - Math.sin(player.yawAngle) * nz;
            player.contactWobble = (player.contactWobble || 0) + (left <= 0 ? 1 : -1) * CONTACT.bump.wobble;
            rider.lean += (beside ? sign : 1) * 0.16;
            return { kind: 'bump', name: 'a cyclist' };
        }
        return null;
    }

    // The player is put down on the road at s: nobody there can be hit for a moment, and who lay there has gone
    clearAt(s) {
        this.ghostS = CONTACT.crash.ghostS;
        for (const group of this.groups) if (group.riders.some(rider => rider.fallen && Math.abs(rider.s - s) < 60)) {
            group.waiting = true;
            group.retry = 0;
            for (const rider of group.riders) rider.root.visible = false;
        }
    }

    // --- drawing

    show(rider, eye) {
        const R = Cyclists.RULE, g = rider.root;
        if (!eye || !rider.meshes) { g.visible = false; return; }
        const route = this.env.route, range = legSegmentRange(this.env), d = g.position.distanceTo(eye);
        const ends = Math.min(rider.s - route.fromUnits(range.start), route.fromUnits(range.end) - rider.s) / 40;
        const share = Math.min((R.reachM - d) / (R.reachM * 0.15), ends);
        g.visible = share > 0;
        rider.near = d < 90;
        if (!g.visible) return;
        g.fadeCut = typeof ModelFade === 'undefined' ? 0 : ModelFade.cut(share);
        const far = d > R.farM * (rider.far ? 0.88 : 1.12);
        rider.far = far;
        for (const mesh of rider.meshes) {
            const wanted = mesh.userData.far === far;
            if (typeof ModelFade === 'undefined') mesh.visible = wanted;
            else ModelFade.show(mesh, wanted);
        }
        // (a body that has come off is metres from its bicycle, and the crash draws it: Rider.drawn)
        for (const mesh of rider.meshes) mesh.frustumCulled = !rider.wrecked;
        if (d < 260 && !rider.wrecked) this.pose(rider);
    }

    // A cyclist that has come off: the bicycle's joints as they stood, the body's as the doll has them (Ragdoll.Doll, which
    // drives the figure below as it does the rig of any other rider)
    lay(rider) {
        const { figure: F, bones, joints: J } = rider, T = this.fallen || (this.fallen = { a: new THREE.Vector3(), b: new THREE.Vector3(), q: new THREE.Quaternion(), one: new THREE.Vector3(1, 1, 1) });
        F.body.updateMatrix();
        const set = (name, at, q) => bones[name].matrixWorld.compose(at, q, T.one).premultiply(F.body.matrix);
        const turn = (from, to, a, b) => T.q.setFromUnitVectors(T.a.subVectors(to, from).normalize(), T.b.subVectors(b, a).normalize());
        set('seat', T.a.set(...J.seat).sub(F.origin), T.q.identity());
        set('neck', T.a.set(...J.neck).sub(F.origin), F.helmet.quaternion);
        for (const [q, side] of [['l', 1], ['r', -1]]) for (const [limb, names] of [[F.arms[side], ['shoulder', 'elbow']], [F.legs[side], ['hip', 'knee', 'ankle']]]) {
            const mid = limb.mid(), end = limb.at();
            set(`${names[0]}_${q}`, limb.root, turn(limb.root, limb.middle, limb.root, mid));
            set(`${names[1]}_${q}`, mid, turn(limb.middle, limb.end, mid, end));
            if (names[2]) set(`${names[2]}_${q}`, end, T.q);
        }
    }

    // The joints for its crank, wheels and legs
    pose(rider) {
        const B = Cyclists.BIKE, J = rider.joints, bones = rider.bones, T = this.tools || (this.tools = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), q: new THREE.Quaternion(), one: new THREE.Vector3(1, 1, 1), x: new THREE.Vector3(1, 0, 0) });
        const set = (name, x, y, z, q) => bones[name].matrixWorld.compose(T.from.set(x, y, z), q, T.one);
        const spin = angle => T.q.setFromAxisAngle(T.x, angle);
        set('front', ...B.front, spin(rider.wheel));
        set('rear', ...B.rear, spin(rider.wheel));
        set('crank', ...B.crank, spin(rider.crank));
        set('frame', 0, 0, 0, T.q.identity());
        for (const name of Cyclists.STILL) set(name, ...J[name], T.q.identity());
        for (const [q, e] of [['l', 1], ['r', -1]]) {
            const turn = rider.crank + (e > 0 ? 0 : Math.PI);
            const py = B.crank[1] - Math.sin(turn) * B.arm, pz = B.crank[2] + Math.cos(turn) * B.arm;
            // (the toes point down more as the pedal comes up behind)
            const foot = 0.2 - 0.14 * Math.cos(turn), c = Math.cos(foot), s = Math.sin(foot);
            const ay = py - (B.sole[1] * c - B.sole[2] * s), az = pz - (B.sole[1] * s + B.sole[2] * c);
            const hip = J[`hip_${q}`], knee = J[`knee_${q}`], ankle = J[`ankle_${q}`];
            const bent = Cyclists.knee(hip, [ankle[0], ay, az], rider.thigh, rider.shin);
            T.a.set(...knee).sub(T.b.set(...hip)).normalize();
            T.c.set(...bent).sub(T.b).normalize();
            set(`hip_${q}`, ...hip, T.q.setFromUnitVectors(T.a, T.c));
            T.a.set(...ankle).sub(T.b.set(...knee)).normalize();
            T.c.set(ankle[0], ay, az).sub(T.b.set(...bent)).normalize();
            set(`knee_${q}`, ...bent, T.q.setFromUnitVectors(T.a, T.c));
            set(`ankle_${q}`, ankle[0], ay, az, spin(foot));
            set(`pedal_${q}`, B.pedalX * e, py, pz, spin(foot));
        }
    }

    // Where the knee is between a hip and an ankle: ahead of the line between them
    static knee(hip, ankle, thigh, shin) {
        const x = ankle[0] - hip[0], y = ankle[1] - hip[1], z = ankle[2] - hip[2], whole = Math.hypot(x, y, z), d = Math.min(whole, (thigh + shin) * 0.999);
        const along = (thigh * thigh - shin * shin + d * d) / (2 * d), out = Math.sqrt(Math.max(0, thigh * thigh - along * along));
        // (forward, less what of it lies along the line)
        const dot = (0.25 * y + z) / whole, fx = -dot * x / whole, fy = 0.25 - dot * y / whole, fz = 1 - dot * z / whole, f = Math.hypot(fx, fy, fz);
        return [hip[0] + x / whole * along + fx / f * out, hip[1] + y / whole * along + fy / f * out, hip[2] + z / whole * along + fz / f * out];
    }

    dressWhenReady(rider) {
        if (typeof SceneAssets === 'undefined' || !SceneAssets) return;
        SceneAssets.loadModel(Cyclists.URL).then(model => { if (!rider.dropped) this.dress(rider, model); }).catch(error => {
            if (!Cyclists.told) console.error('Cyclists: the model did not load', error);
            Cyclists.told = true;
        });
    }

    dress(rider, model) {
        const who = rider.look.who, joint = name => model.places.get(`${who}_${name}`).toArray(), B = Cyclists.BIKE;
        rider.joints = Object.fromEntries([...Cyclists.BODY, 'wrist_l', 'wrist_r', 'head'].map(name => [name, joint(name)]));
        const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), J = rider.joints;
        rider.thigh = far(J.hip_l, J.knee_l);
        rider.shin = far(J.knee_l, J.ankle_l);
        // The joints stand in no scene: their places are the figure's own, metres from its wheels, so the shader never
        // meets a place 50 km from the world's middle
        const rest = { frame: [0, 0, 0], front: B.front, rear: B.rear, crank: B.crank, pedal_l: [B.pedalX, B.crank[1], B.crank[2] + B.arm], pedal_r: [-B.pedalX, B.crank[1], B.crank[2] - B.arm], ...Object.fromEntries(Cyclists.BODY.map(name => [name, J[name]])) };
        rider.bones = {};
        const order = Cyclists.JOINTS, bones = order.map(name => {
            const bone = rider.bones[name] = new THREE.Bone();
            bone.matrixAutoUpdate = bone.matrixWorldAutoUpdate = false;
            bone.matrixWorld.makeTranslation(...rest[name]);
            return bone;
        });
        rider.meshes = [];
        for (const level of [false, true]) {
            for (const gloss of level ? [null] : [true, false]) {
                const geometry = Cyclists.geometry(model, rider.look, level, gloss, order);
                const mesh = new THREE.SkinnedMesh(geometry, Cyclists.material(gloss));
                mesh.bindMode = 'detached';
                mesh.bind(new THREE.Skeleton(bones, order.map(name => new THREE.Matrix4().makeTranslation(...rest[name].map(v => -v)))), new THREE.Matrix4());
                mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 1.35);
                mesh.boundingBox = new THREE.Box3(new THREE.Vector3(-0.4, 0, -0.9), new THREE.Vector3(0.4, 1.75, 0.9));
                mesh.userData.far = level;
                mesh.castShadow = true;
                mesh.visible = false;
                rider.root.add(mesh);
                rider.meshes.push(mesh);
            }
        }
        if (typeof ModelFade !== 'undefined') ModelFade.dress(rider.root);
        this.pose(rider);
    }

    // The trunk and what only a fall moves of it, and all the joints of a body
    static get STILL() { return ['seat', 'neck', 'shoulder_l', 'elbow_l', 'shoulder_r', 'elbow_r']; }
    static get BODY() { return [...Cyclists.STILL, 'hip_l', 'knee_l', 'ankle_l', 'hip_r', 'knee_r', 'ankle_r']; }
    static get JOINTS() { return ['frame', 'front', 'rear', 'crank', 'pedal_l', 'pedal_r', ...Cyclists.BODY]; }

    // One material for what is glossy, one for cloth and skin, one for the far model; the colours are in the corners
    static material(gloss) {
        const key = gloss === null ? 'far' : gloss ? 'gloss' : 'matt';
        const made = Cyclists.materials || (Cyclists.materials = {});
        return made[key] || (made[key] = new THREE.MeshStandardMaterial({ name: `cyclist_${key}`, vertexColors: true, roughness: gloss === null ? 0.6 : gloss ? 0.3 : 0.74, metalness: gloss ? 0.1 : 0 }));
    }

    // The parts of a cyclist as one geometry over the joints of `order`: the bicycle, its wheels, crank and pedals and the body
    static geometry(model, look, far, gloss, order) {
        const B = Cyclists.BIKE, tail = far ? '_far' : '', who = look.who, kit = look.colours || Cyclists.KITS[look.kit], parts = [];
        const add = (name, at, joint) => { for (const part of model.meshes.get(name) || []) if (gloss === null || Cyclists.GLOSSY.has(part.material.name) === gloss) if (!(look.without && look.without.includes(part.material.name))) parts.push({ part, at, joint: order.indexOf(joint) }); };
        // (`body`: the cyclist alone, for a bicycle that has a model of its own: js/pedals.js)
        if (!look.body) {
            add(`bicycle${tail}`, [0, 0, 0], 'frame');
            add(`wheel${tail}`, B.front, 'front');
            add(`wheel${tail}`, B.rear, 'rear');
            add(`crank${tail}`, B.crank, 'crank');
            add('pedal', [B.pedalX, B.crank[1], B.crank[2] + B.arm], 'pedal_l');
            add('pedal', [-B.pedalX, B.crank[1], B.crank[2] - B.arm], 'pedal_r');
        }
        add(`${who}${tail}`, [0, 0, 0], null);
        let corners = 0, count = 0;
        for (const { part } of parts) { corners += part.geometry.attributes.position.count; count += part.geometry.index.count; }
        const position = new Float32Array(corners * 3), normal = new Float32Array(corners * 3), color = new Float32Array(corners * 3), skinIndex = new Uint16Array(corners * 4), skinWeight = new Float32Array(corners * 4), index = new (corners > 65535 ? Uint32Array : Uint16Array)(count);
        const own = model.joints.map(name => order.indexOf(name.replace(`${who}_`, ''))), tint = new THREE.Color();
        const cloth = new THREE.Color(), main = (weights, k) => [0, 1, 2, 3].reduce((best, c) => (weights[k + c] > weights[k + best] ? c : best), 0);
        let v = 0, n = 0;
        for (const { part, at, joint } of parts) {
            const a = part.geometry.attributes, name = part.material.name;
            const value = name === 'skin' ? Cyclists.SKINS[look.skin] : name === 'hair' ? Cyclists.HAIRS[look.hair] : kit[name];
            if (value === undefined) tint.copy(part.material.color); else tint.set(value);
            for (let i = 0; i < part.geometry.index.count; i++) index[n++] = part.geometry.index.array[i] + v;
            for (let i = 0; i < a.position.count; i++, v++) {
                for (let c = 0; c < 3; c++) position[v * 3 + c] = a.position.array[i * 3 + c] + at[c];
                normal[v * 3] = a.normal.getX(i); normal[v * 3 + 1] = a.normal.getY(i); normal[v * 3 + 2] = a.normal.getZ(i);
                // (`wear`: other clothes on the same body, by the part and the joint a point belongs to most)
                const worn = look.wear && joint < 0 ? look.wear(name, order[own[a.skinIndex.array[i * 4 + main(a.skinWeight.array, i * 4)]]], position, normal, v) : null;
                if (worn) cloth.set(kit[worn]);
                const shade = worn ? cloth : tint;
                color[v * 3] = shade.r; color[v * 3 + 1] = shade.g; color[v * 3 + 2] = shade.b;
                if (joint >= 0) { skinIndex[v * 4] = joint; skinWeight[v * 4] = 1; continue; }
                for (let c = 0; c < 4; c++) {
                    const share = a.skinWeight.array[i * 4 + c] / 255;
                    if (share > 0) { skinIndex[v * 4 + c] = own[a.skinIndex.array[i * 4 + c]]; skinWeight[v * 4 + c] = share; }
                }
            }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
        geometry.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
        geometry.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
        geometry.setIndex(new THREE.BufferAttribute(index, 1));
        // (Color.set gave linear values already)
        geometry.userData.linearColors = true;
        return geometry;
    }
}

// One cyclist as the rest of the game meets it. To a crash (Wreck) it is what a rider of the group is: a bike (`bikeGroup`)
// with somebody on it whose limbs a doll can move (`rider`, `arms`, `legs`, `helmet`), only much lighter
Cyclists.Rider = class {
    constructor(home) {
        this.home = home;
    }

    get currentSpeed() { return this.speed; }
    set currentSpeed(speed) { this.speed = speed; }

    // (the two of them while it rides, the bicycle alone once the rider is off)
    get kg() { const R = Cyclists.RULE; return this.wrecked ? R.bicycleKg : R.bicycleKg + R.kg[this.look.who]; }

    // Anything hard enough to be a crash puts it down
    get frail() { return true; }

    get boxes() { return Cyclists.BOXES; }

    // Its body as limbs about a trunk, made when it is first hit: null until its model has come
    limbs() {
        if (this.figure || !this.joints) return this.figure || null;
        const at = name => new THREE.Vector3(...this.joints[name]), hips = at('hip_l').add(at('hip_r')).multiplyScalar(0.5), up = at('shoulder_l').add(at('shoulder_r')).multiplyScalar(0.5).sub(hips).setX(0).normalize();
        // (Ragdoll.Doll has the hips 0.17 m down the spine from the middle of a rider's shape)
        const origin = hips.clone().addScaledVector(up, 0.17), body = new THREE.Object3D(), helmet = new THREE.Object3D();
        body.position.copy(origin);
        helmet.position.copy(at('head').sub(origin));
        body.add(helmet);
        this.root.add(body);
        const limb = (...names) => Cyclists.limb(...names.map(name => at(name).sub(origin)));
        const both = (...names) => Object.fromEntries([['l', 1], ['r', -1]].map(([q, side]) => [side, limb(...names.map(name => `${name}_${q}`))]));
        return (this.figure = { origin, body, helmet, lean: Math.atan2(up.z, up.y), arms: both('shoulder', 'elbow', 'wrist'), legs: both('hip', 'knee', 'ankle') });
    }

    get rider() { const F = this.limbs(); return F && F.body; }
    get arms() { const F = this.limbs(); return F && F.arms; }
    get legs() { const F = this.limbs(); return F && F.legs; }
    get helmet() { const F = this.limbs(); return F && F.helmet; }
    get riderSpec() { const F = this.limbs(); return { torsoLean: F ? F.lean : 0 }; }

    // Whose the figure is (null once it is up again), and the skin's joints after it has moved
    fell(doll) { this.doll = doll; }
    drawn() { this.home.lay(this); }
};

// A limb as Ragdoll.Doll reads and moves one (Vehicle.rigLimb), with no drawn pieces of its own
Cyclists.limb = (root, middle, end) => {
    const a = root.distanceTo(middle), b = middle.distanceTo(end), toward = middle.clone().sub(root.clone().add(end).multiplyScalar(0.5)), now = { mid: middle.clone(), end: end.clone() };
    return {
        root, middle, end, toward,
        mid: () => now.mid,
        at: () => now.end,
        rest() { now.mid.copy(middle); now.end.copy(end); },
        place(to, turn, inward, hint, bend) {
            now.end.copy(to);
            now.mid.copy(Vehicle.joint(root, to, a, b, bend || toward));
        }
    };
};

// What of a bicycle a body can fall against [the middle, the half sizes]: its frame and wheels, and its bars
Cyclists.BOXES = Object.freeze([[0, 0.45, 0, 0.05, 0.36, 0.8], [0, 0.85, 0.42, 0.2, 0.08, 0.08]]);

// The bicycle's own outline for the ground: its wheels, bars, saddle, pedals and the changer
Cyclists.outline = () => {
    if (Cyclists.points) return Cyclists.points;
    const B = Cyclists.BIKE, list = [];
    const add = (x, y, z) => list.push(new THREE.Vector3(x, y, z));
    for (const [, y, z] of [B.front, B.rear]) for (let k = 0; k < 14; k++) for (const x of [-0.012, 0.012]) add(x, y - Math.cos(k / 7 * Math.PI) * B.wheelR, z + Math.sin(k / 7 * Math.PI) * B.wheelR);
    for (const x of [-1, 1]) {
        for (const [w, y, z] of [[0.215, 0.92, 0.545], [0.225, 0.775, 0.5], [0.225, 0.72, 0.4], [0.07, 0.95, -0.37], [0.03, 0.944, -0.15]]) add(w * x, y, z);
        add(0.165 * x, B.crank[1], B.crank[2] + B.arm * x);
    }
    add(-0.062, 0.2, -0.46);
    return (Cyclists.points = list);
};

// In place of Damage.Body: no part of a bicycle this light comes off, but a wheel that is struck buckles. Its rim goes in where
// it was hit and the rest of it folds to the sides, as spoked wheels do. The wheels are corners of the one skin, each on its
// own joint, so they are bent there
Cyclists.Mark = class {
    constructor(root, rider) {
        Object.assign(this, { root, rider, hits: [], points: Cyclists.outline(), wheels: { front: null, rear: null } });
    }

    // How far a wheel's corner at (y, z) from the axle goes for the hit `one` {y, z: from the axle to where it was struck, side,
    // much}: across, and toward the axle as a share
    static fold(one, y, z) {
        const W = Cyclists.RULE.wheel, r = Math.hypot(y, z), k = Math.min(1.05, r / Cyclists.BIKE.wheelR);
        if (r < 1e-6) return [0, 0];
        const c = (y * one.y + z * one.z) / r, near = Math.max(0, (c - W.from) / (1 - W.from));
        return [one.side * one.much * k * k * (W.foldM * (2 * c * c - 1) + W.leanM * c), one.much * k * k * W.flat * near * near * (3 - 2 * near)];
    }

    // (`pace`: how fast it was struck, m/s)
    hit({ point, dir, depth, pace = 0 }) {
        const W = Cyclists.RULE.wheel, B = Cyclists.BIKE;
        this.root.updateWorldMatrix(true, false);
        const p = this.root.worldToLocal(point.clone()), q = this.root.getWorldQuaternion(new THREE.Quaternion()).invert(), d = dir.clone().applyQuaternion(q);
        this.hits.push({ point: p, dir: d, depth, broad: 1 });
        const much = Math.max(W.least, Math.min(1, depth / W.fullM), Math.min(1, pace / W.fullMs));
        for (const name of ['front', 'rear']) {
            const [, ay, az] = B[name], z = p.z - az, y = Math.max(-0.4, Math.min(0.4, p.y - ay)) * B.wheelR;
            if (Math.abs(p.x) > W.reachM || Math.abs(z) > B.wheelR + W.reachM) continue;
            // (struck from behind or ahead on the tread there; from the side it folds with no flat in it)
            const length = Math.hypot(y, z) || 1, was = this.wheels[name];
            const one = { y: y / length, z: z / length, side: Math.abs(d.x) > 0.05 ? Math.sign(d.x) : p.x >= 0 ? -1 : 1, much };
            if (was && was.much >= much) continue;
            this.wheels[name] = one;
        }
        this.bend();
        return { loose: [], broken: [] };
    }

    // The corners and the outline as the wheels stand now
    bend() {
        const B = Cyclists.BIKE, { rider } = this, shut = { front: this.wheels.front, rear: this.wheels.rear };
        for (const mesh of (rider && rider.meshes) || []) {
            const at = mesh.geometry.attributes.position, joints = mesh.geometry.attributes.skinIndex, share = mesh.geometry.attributes.skinWeight;
            const rest = mesh.userData.rest || (mesh.userData.rest = at.array.slice());
            for (const name of ['front', 'rear']) {
                const joint = Cyclists.JOINTS.indexOf(name), one = shut[name], [, ay, az] = B[name];
                // (the hit's place on the wheel as it had turned)
                const c = Math.cos(rider.wheel), s = Math.sin(rider.wheel), own = one && { ...one, y: one.y * c + one.z * s, z: one.z * c - one.y * s };
                for (let i = 0; i < at.count; i++) {
                    if (joints.array[i * 4] !== joint || share.array[i * 4] !== 1) continue;
                    const x = rest[i * 3], y = rest[i * 3 + 1] - ay, z = rest[i * 3 + 2] - az, [out, into] = own ? Cyclists.Mark.fold(own, y, z) : [0, 0];
                    at.array[i * 3] = x + out;
                    at.array[i * 3 + 1] = ay + y * (1 - into);
                    at.array[i * 3 + 2] = az + z * (1 - into);
                }
            }
            at.needsUpdate = true;
        }
        this.points = Cyclists.outline().map((p, i) => {
            const name = i < 28 ? 'front' : i < 56 ? 'rear' : null, one = name && shut[name];
            if (!one) return p;
            const [, ay, az] = B[name], y = p.y - ay, z = p.z - az, [out, into] = Cyclists.Mark.fold(one, y, z);
            return new THREE.Vector3(p.x + out, ay + y * (1 - into), az + z * (1 - into));
        });
    }

    meshes() { return []; }
    mirror() { return []; }
    bent() { return 0; }
    scrape() {}

    undo() {
        if (!this.wheels.front && !this.wheels.rear) return;
        this.wheels.front = this.wheels.rear = null;
        this.bend();
    }
};
