// Airbase: the military airfield beside the ride at Unterbach (Meiringen Air Base), its runway, taxiways and aprons, and
// the F/A-18 that takes off from it as the player comes past.
//
//   the field  the runway's strip with its markings, and the hard areas of assets/airfield/<folder>.json, laid on the
//              tiles as they come (a mesh a tile). Nothing grows on it (Airbase.covers)
//   the jet    assets/airfield/hornet.glb (tools/blender/hornet.py). It stands on the runway with its engines idling and
//              lets go so that it leaves the ground ahead of the rider and in view, and banks right across the road
//   its pass   from the road it goes round to the left over the airfield, on a circle that is moved with the rider as
//              the rider goes, so it banks across the road a second time low and close ahead, and climbs off down the
//              valley with its burners lit. Flown in small steps (step), always clear of the land ahead of it
//
// The camera is never taken from the player. The roar is SoundManager.jet.
class Airbase {
    static get SITES() {
        return Airbase.sites || (Airbase.sites = Object.freeze({
            'innertkirchen-iseltwald': Object.freeze({
                file: 'assets/airfield/oberland.json',
                // The runway: the middle of its west and east ends and its width; `stand`: metres from the west end to the jet
                west: Object.freeze([-37803, -12123]), east: Object.freeze([-35553, -11883]), width: 40, stand: 2040
            })
        }));
    }
    static get MODEL() { return 'assets/airfield/hornet.glb'; }
    // The take-off: seconds the engines build up, m/s2 on the runway, the speeds it leaves the ground at, turns at and
    // leaves at, how far ahead of the rider it lifts off (m), and the rider's speeds that is timed for (m/s)
    static get TAKEOFF() { return Object.freeze({ spoolS: 2.6, accel: 7.8, liftMs: 70, turnMs: 84, fastMs: 125, aheadM: 60, rider: Object.freeze([8, 45]) }); }
    // The turns: the bank of the first (rad), how far round it goes, where it rolls the other way (m to the right of the
    // runway), the roll's pace (rad/s); then the circle's radius (m), how far ahead of the rider it crosses the road again
    // (m), its height there and over the airfield, and the way it leaves on (rad to the left of the runway's)
    static get TURN() { return Object.freeze({ bank: 1.22, round: 1.3, outM: 235, rollS: 2.1, radius: 225, passM: 70, lowM: 27, highM: 85, away: 0.12 }); }
    static get STEP_S() { return 1 / 60; }
    static get FLY_S() { return 95; }
    // Metres past which the light body is drawn, and the jet at all; how far back a rider must be for it to stand there again
    static get FAR_M() { return 420; }
    static get VIEW_M() { return 6500; }
    // Drawn larger the further off it is, up to `most` times from farM on: at its own size it was a grey dot before grey
    // mountains, and riders passed the field without seeing it
    static get LARGER() { return Object.freeze({ nearM: 60, farM: 240, most: 2 }); }
    static get AGAIN_M() { return 500; }
    // Where the burners' flames start on the model, and the tips the vapour comes off
    static get NOZZLES() { return [[0.56, 1.93, -7.95], [-0.56, 1.93, -7.95]]; }
    static get TIPS() { return [[5.79, 2.1, -3.6], [-5.79, 2.1, -3.6]]; }
    // Linear: worn asphalt, the paler concrete of the taxiways, white paint
    static get LOOK() { return { runway: [0.105, 0.107, 0.11], apron: [0.2, 0.2, 0.19], paint: [0.62, 0.62, 0.6] }; }

    // Whether a place is on the airfield of the world now drawn, so nothing is planted there
    static covers(x, z) {
        const one = Airbase.now;
        return !!one && one.on(x, z);
    }

    constructor(env) {
        this.env = env;
        this.group = new THREE.Group();
        this.group.name = 'world-airbase';
        this.made = [];
        this.tiles = new Map();
        this.state = 'ready';
        const site = this.site = (env.stage && env.data && Airbase.SITES[env.stage.id]) || null;
        if (!site) return;
        Airbase.now = this;
        const dx = site.east[0] - site.west[0], dz = site.east[1] - site.west[1];
        this.length = Math.hypot(dx, dz);
        // East along the runway, and across it to the south (the rider's left)
        this.u = [dx / this.length, dz / this.length];
        this.n = [-this.u[1], this.u[0]];
        this.areas = [];
        this.sort(this.runway());
        this.row = null;
        if (env.data.fetchBuffer) env.data.fetchBuffer(site.file, '').then(buffer => {
            if (this.gone) return;
            this.areas = JSON.parse(new TextDecoder().decode(buffer)).areas.map(Airbase.boxed);
            this.sort(this.aprons());
        }).catch(error => console.warn(`airbase: its taxiways are unavailable (${error.message}); the runway is drawn alone`));
        if (typeof SceneAssets !== 'undefined') SceneAssets.loadModel(Airbase.MODEL).then(model => { if (!this.gone) this.dress(model); })
            .catch(error => console.warn(`airbase: the jet did not load (${error.message}); none takes off`));
    }

    // Metres from the west end along the runway, and across it (positive to the south)
    along(x, z) { return (x - this.site.west[0]) * this.u[0] + (z - this.site.west[1]) * this.u[1]; }
    across(x, z) { return (x - this.site.west[0]) * this.n[0] + (z - this.site.west[1]) * this.n[1]; }
    place(a, b) { const { west } = this.site; return [west[0] + this.u[0] * a + this.n[0] * b, west[1] + this.u[1] * a + this.n[1] * b]; }

    static boxed(rings) {
        const xs = rings[0].map(p => p[0]), zs = rings[0].map(p => p[1]);
        return { rings, box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] };
    }

    on(x, z) {
        const a = this.along(x, z), b = this.across(x, z);
        if (Math.abs(b) > 900 || a < -400 || a > this.length + 400) return false;
        if (a > -203 && a < this.length + 3 && Math.abs(b) < this.site.width / 2 + 3) return true;
        return this.areas.some(({ rings, box }) => x > box[0] && x < box[2] && z > box[1] && z < box[3] && Airbase.inside(rings, x, z));
    }

    // Inside the outline and out of its holes (each ring crossed turns it over)
    static inside(rings, x, z) {
        let is = false;
        for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const [ax, az] = ring[i], [bx, bz] = ring[j];
            if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) is = !is;
        }
        return is;
    }

    // The runway's strip and its paint as triangles [[x, z] * 3, look, lift]
    runway() {
        const out = [], half = this.site.width / 2, L = this.length;
        const strip = (a0, a1, b0, b1, look, lift, step = 14) => {
            const parts = Math.max(1, Math.ceil((a1 - a0) / step)), wide = Math.max(1, Math.ceil((b1 - b0) / step));
            for (let i = 0; i < parts; i++) for (let j = 0; j < wide; j++) {
                const p = (s, t) => this.place(a0 + (a1 - a0) * (i + s) / parts, b0 + (b1 - b0) * (j + t) / wide);
                out.push([p(0, 0), p(0, 1), p(1, 1), look, lift], [p(0, 0), p(1, 1), p(1, 0), look, lift]);
            }
        };
        // (and its hard overrun at the west end)
        strip(-200, 0, 1 - half, half - 1, 'apron', 0.09);
        strip(0, L, -half, half, 'runway', 0.09);
        for (let a = 90; a < L - 90; a += 60) strip(a, a + 30, -0.45, 0.45, 'paint', 0.115);
        for (const end of [10, L - 40]) for (let k = 0; k < 4; k++) for (const s of [-1, 1]) {
            const b = s * (3.2 + k * 3.6);
            strip(end, end + 30, b - 0.9, b + 0.9, 'paint', 0.115);
        }
        for (const s of [-1, 1]) strip(0, L, s * (half - 1) - 0.4, s * (half - 1) + 0.4, 'paint', 0.115);
        return out;
    }

    // The taxiways and aprons, cut until no edge is longer than two of the land's cells
    aprons() {
        const out = [];
        for (const { rings } of this.areas) {
            const [outline, ...holes] = rings.map(ring => ring.map(p => new THREE.Vector2(p[0], p[1]))), all = [outline, ...holes].flat();
            const work = THREE.ShapeUtils.triangulateShape(outline, holes).map(t => t.map(i => [all[i].x, all[i].y]));
            while (work.length) {
                const t = work.pop(), d = [0, 1, 2].map(i => Math.hypot(t[i][0] - t[(i + 1) % 3][0], t[i][1] - t[(i + 1) % 3][1]));
                const k = d.indexOf(Math.max(...d));
                if (d[k] <= 16) { out.push([...t, 'apron', 0.06]); continue; }
                const p = t[k], q = t[(k + 1) % 3], r = t[(k + 2) % 3], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
                work.push([p, m, r], [m, q, r]);
            }
        }
        return out;
    }

    // Triangles to the tile each lies on; a tile's mesh is made anew when it is next in view
    sort(triangles) {
        const m = WorldData.TILE_M;
        for (const t of triangles) {
            const key = `${Math.floor((t[0][0] + t[1][0] + t[2][0]) / 3 / m)},${Math.floor((t[0][1] + t[1][1] + t[2][1]) / 3 / m)}`;
            if (!this.tiles.has(key)) this.tiles.set(key, { list: [], mesh: null });
            const tile = this.tiles.get(key);
            tile.list.push(t);
            tile.stale = true;
        }
    }

    static ground() {
        const material = new THREE.MeshLambertMaterial({ vertexColors: true });
        material.name = 'airfield';
        material.polygonOffset = true;
        material.polygonOffsetFactor = -2;
        material.polygonOffsetUnits = -8;
        return LandShade.haze(material);
    }

    // One tile's mesh, or null while the land under a part of it has not come
    build(tile) {
        const { ground } = this.env, n = tile.list.length, position = new Float32Array(n * 9), color = new Float32Array(n * 9), look = Airbase.LOOK;
        const [ox, oz] = tile.list[0][0];
        let o = 0;
        for (const [a, b, c, kind, lift] of tile.list) {
            // (seen from above whichever way its outline ran)
            const flip = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
            for (const p of flip ? [a, c, b] : [a, b, c]) {
                const y = ground.tileHeight(p[0], p[1]);
                if (y === null || y === undefined) return null;
                position.set([p[0] - ox, y + lift, p[1] - oz], o);
                const worn = kind === 'paint' ? 1 : 0.82 + 0.36 * LandShade.noise(p[0], p[1], 38, 7);
                color.set(look[kind].map(v => v * worn), o);
                o += 3;
            }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
        geometry.userData.linearColors = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        const mesh = new THREE.Mesh(geometry, this.surface || (this.surface = Airbase.ground()));
        mesh.name = 'airfield';
        mesh.position.set(ox, 0, oz);
        mesh.receiveShadow = true;
        return mesh;
    }

    // The field as the tiles come and go: one mesh made a frame
    lay() {
        const m = WorldData.TILE_M, { ground } = this.env;
        let made = false;
        for (const [key, tile] of this.tiles) {
            const [tx, tz] = key.split(',').map(Number), here = (ground.tileHeight((tx + 0.5) * m, (tz + 0.5) * m) ?? null) !== null;
            if (tile.mesh) tile.mesh.visible = here;
            if (!here || !tile.stale || made) continue;
            const mesh = this.build(tile);
            if (!mesh) continue;
            if (tile.mesh) { this.group.remove(tile.mesh); tile.mesh.geometry.dispose(); }
            tile.mesh = mesh;
            tile.stale = false;
            this.group.add(mesh);
            made = true;
        }
    }

    dress(model) {
        const jet = new THREE.Group(), near = new THREE.Group(), copies = LandShade.adoptModel(model).meshes;
        const add = (name, to) => { for (const { geometry, material } of copies.get(name) || []) { const mesh = new THREE.Mesh(geometry, material); mesh.castShadow = true; to.add(mesh); } };
        jet.name = 'airbase-jet';
        jet.rotation.order = 'YXZ';
        this.gear = new THREE.Group();
        this.far = new THREE.Group();
        add('body', near); add('gear', this.gear); add('far', this.far);
        this.near = near;
        this.flames = new THREE.Group();
        const flame = this.keep(Airbase.flame()), fire = this.keep(Airbase.glow());
        for (const [x, y, z] of Airbase.NOZZLES) { const mesh = new THREE.Mesh(flame, fire); mesh.position.set(x, y, z); this.flames.add(mesh); }
        this.mist = this.keep(Airbase.glow());
        this.vapour = new THREE.Mesh(this.keep(Airbase.vapourGeometry()), this.mist);
        if (typeof ModelFade !== 'undefined') for (const part of [near, this.gear, this.far]) ModelFade.dress(part);
        jet.add(near, this.gear, this.far, this.flames, this.vapour);
        jet.visible = false;
        this.jet = jet;
        this.group.add(jet);
    }

    keep(thing) { this.made.push(thing); return thing; }

    // Light added to what is behind it, its strength in the vertex colours
    static glow() {
        const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
        material.name = 'airbase-glow';
        return material;
    }

    // A burner's flame, 1 long behind the nozzle: a blue sheath round a pale core with the bright knots of its shocks
    static flame() {
        const position = [], color = [], index = [], seg = 12, rows = 15;
        const shell = (radius, tone) => {
            const base = position.length / 3;
            for (let i = 0; i <= rows; i++) {
                const t = i / rows, r = radius(t), c = tone(t);
                for (let k = 0; k <= seg; k++) {
                    const a = (k / seg) * Math.PI * 2;
                    position.push(Math.cos(a) * r, Math.sin(a) * r, -t);
                    color.push(...c);
                }
            }
            for (let i = 0; i < rows; i++) for (let k = 0; k < seg; k++) { const a = base + i * (seg + 1) + k, b = a + seg + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
        };
        shell(t => 0.36 * (1 - 0.75 * t), t => [0.5, 0.26, 0.42].map((v, i) => v * (1 - t) ** 1.5 * (i === 0 ? 1.1 : 1)));
        shell(t => 0.2 * (1 - t) * (1 + 0.35 * Math.cos(t * 26)), t => { const knot = 0.45 + 0.55 * Math.cos(t * 26) ** 2; return [1.5, 0.95, 0.6].map(v => v * knot * (1 - t)); });
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
        geometry.userData.linearColors = true;
        geometry.setIndex(index);
        return geometry;
    }

    // In a hard turn in damp air: a sheet of mist over each strake and wing, and a thread off each wing tip
    static vapourGeometry() {
        const position = [], color = [];
        const quad = (points, tones) => { for (const i of [0, 1, 2, 0, 2, 3]) { position.push(...points[i]); color.push(tones[i], tones[i], tones[i]); } };
        for (const s of [1, -1]) {
            quad([[s * 0.5, 2.75, 3.2], [s * 1.7, 2.6, 0.4], [s * 2.4, 3.0, -4.4], [s * 0.7, 3.2, -4.6]], [0, 0.3, 0, 0.14]);
            quad([[s * 1.6, 2.45, 0.2], [s * 5.4, 2.3, -1.7], [s * 5.3, 2.7, -5.2], [s * 2, 2.9, -5.4]], [0.3, 0.16, 0, 0]);
            for (const [x, y, z] of Airbase.TIPS) if (Math.sign(x) === s) for (const [dx, dy] of [[0.09, 0], [0, 0.09]]) {
                quad([[x - dx, y - dy, z], [x + dx, y + dy, z], [x + dx * 3, y + dy * 3 - 1.2, z - 42], [x - dx * 3, y - dy * 3 - 1.2, z - 42]], [0.34, 0.34, 0, 0]);
            }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
        geometry.userData.linearColors = true;
        return geometry;
    }

    land(x, z) { return this.env.ground.tileHeight(x, z) ?? this.env.data.farHeight(x, z) ?? 0; }

    // The jet standing on the runway, ready to go
    stand() {
        const [x, z] = this.place(this.site.stand, 0), heading = Math.atan2(-this.u[0], -this.u[1]);
        return { x, y: this.land(x, z) + 0.09, z, first: heading, heading, pitch: 0, bank: 0, speed: 0, slope: 0, air: 0, t: 0, round: 0, power: 0.16, leg: 'runway' };
    }

    // One step of its flight; `rider` { x, z, vx, vz }: where the rider is and goes
    step(row, dt, rider) {
        const T = Airbase.TAKEOFF, R = Airbase.TURN, g = 9.81, near = (v, to, by) => v + Math.max(-by, Math.min(by, to - v));
        row.t += dt;
        if (row.speed >= T.liftMs) row.air += dt;
        const off = row.leg === 'away';
        if (row.t > T.spoolS) row.speed = row.speed < T.liftMs ? row.speed + T.accel * dt : near(row.speed, off ? T.fastMs : T.turnMs, (off ? 5 : 3) * dt);
        row.power = row.t < T.spoolS ? 0.16 + 0.84 * (row.t / T.spoolS) ** 2 : 1;
        let want = 0;
        if (row.leg === 'runway' && row.air > 1.1) row.leg = 'right';
        if (row.leg === 'right') {
            want = R.bank;
            if (row.first - row.heading >= R.round) row.leg = 'over';
        } else if (row.leg === 'over' && this.across(row.x, row.z) < -R.outM) {
            row.leg = 'round';
            row.from = row.heading;
        }
        const hold = Math.atan(row.speed * row.speed / (g * R.radius));
        if (row.leg === 'round') {
            // On the circle to the left that crosses the road `passM` ahead of where the rider will be: its middle lies west
            // of that place, and it is met from outside by a harder bank, from inside by a softer one
            const left = Math.max(0, 2 * Math.PI - (row.heading - row.from)), when = left * R.radius / row.speed;
            const px = rider.x + rider.vx * when, pz = rider.z + rider.vz * when, a = this.along(px, pz) - R.passM - R.radius, b = this.across(px, pz);
            const [cx, cz] = this.place(a, b), dx = row.x - cx, dz = row.z - cz, d = Math.hypot(dx, dz) || 1;
            // (the way round it to the left at this place, bent in or out toward it)
            const lean = Math.max(-1.1, Math.min(1.1, (d - R.radius) / 130)), way = Math.atan2(dz, -dx) + lean;
            const err = Math.atan2(Math.sin(way - row.heading), Math.cos(way - row.heading));
            want = -Math.max(-0.5, Math.min(1.36, hold * (d < R.radius * 2 ? 1 : 0.3) + err * 1.5));
            if (left < 0.35 || row.t > Airbase.FLY_S * 0.7) row.leg = 'climb';
        } else if (row.leg === 'climb') {
            want = -R.bank;
            const over = Math.atan2(Math.sin(row.heading - row.first - R.away), Math.cos(row.heading - row.first - R.away));
            if (over > -0.14) row.leg = 'away';
        }
        // (it rolls in and out of a bank smoothly: its pace falls as it nears it)
        row.bank = near(row.bank, want, Math.min(R.rollS, 0.15 + Math.abs(want - row.bank) * 2.6) * dt);
        if (row.air) row.heading -= g * Math.tan(row.bank) / row.speed * dt;
        // Its height over the land under it and the land two and four seconds ahead, whichever is highest
        const sin = Math.sin(row.heading), cos = Math.cos(row.heading);
        let ground = -Infinity;
        for (const s of [0, 2, 4]) ground = Math.max(ground, this.land(row.x + sin * row.speed * s, row.z + cos * row.speed * s) - s * 6);
        // (down to the pass in the second half of the circle)
        const share = row.leg === 'round' ? Math.max(0, Math.min(1, ((row.heading - row.from) - 2.6) / 2.6)) : 0;
        const high = off ? 2000 : row.leg === 'climb' ? 400 : R.highM + (R.lowM - R.highM) * share * share * (3 - 2 * share);
        const rise = !row.air ? 0 : Math.max(-0.14, Math.min(off ? 0.26 : 0.32, (ground + high - row.y) / (row.speed * 1.6)));
        row.slope = near(row.slope, rise, (row.air < 3 ? 0.11 : 0.2) * dt);
        // (nose up before it lifts, then a little over its way, and more as it pulls round)
        row.pitch = near(row.pitch, row.speed > T.liftMs * 0.88 ? 0.09 + row.slope : 0, 0.16 * dt);
        row.x += sin * Math.cos(row.slope) * row.speed * dt;
        row.z += cos * Math.cos(row.slope) * row.speed * dt;
        row.y = row.air ? row.y + Math.sin(row.slope) * row.speed * dt : this.land(row.x, row.z) + 0.09;
        return row;
    }

    // Metres of road from the jet's lift-off to the rider at which its engines build up
    lead(speed) {
        const T = Airbase.TAKEOFF, v = Math.max(T.rider[0], Math.min(T.rider[1], speed || 0)), roll = T.liftMs / T.accel;
        return T.aheadM + v * (T.spoolS + roll) - T.liftMs * roll / 2;
    }

    // Each frame: `rider` { position, speed, yawAngle }
    update(dt, rider, eye, sound = null) {
        if (!this.site) return;
        this.lay();
        const { jet } = this, p = rider.position, a = this.along(p.x, p.z), gap = a - this.site.stand, to = this.lead(rider.speed);
        if (!jet || Math.abs(this.across(p.x, p.z)) > 2500) {
            if (jet) jet.visible = false;
            if (sound && sound.jet) sound.jet(null);
            return;
        }
        if (this.state !== 'ready' && gap > to + Airbase.AGAIN_M) { this.state = 'ready'; this.row = null; }
        if (this.state === 'ready') {
            // (its place on the runway once the land there has come)
            const [x, z] = this.place(this.site.stand, 0), y = this.env.ground.tileHeight(x, z) ?? null;
            // (put down past the place it starts for: none. A slow rider is past the jet itself before it goes)
            if (gap < to - 120) this.state = 'gone';
            else if (y !== null && !this.row) this.row = this.stand();
            if (this.row && gap <= to) { this.state = 'going'; this.spare = 0; }
        }
        if (this.state === 'going') {
            const yaw = rider.yawAngle || 0, v = rider.crashed ? 0 : rider.speed || 0;
            const at = { x: p.x, z: p.z, vx: Math.sin(yaw) * v, vz: Math.cos(yaw) * v };
            for (this.spare += dt; this.spare >= Airbase.STEP_S; this.spare -= Airbase.STEP_S) this.step(this.row, Airbase.STEP_S, at);
            if (this.row.t >= Airbase.FLY_S) this.state = 'gone';
        }
        const row = this.state !== 'gone' ? this.row : null;
        const far = row ? Math.hypot(row.x - eye.x, row.y - eye.y, row.z - eye.z) : Infinity;
        jet.visible = far < Airbase.VIEW_M;
        if (sound && sound.jet) sound.jet(row, p, rider.yawAngle || 0, dt);
        if (!jet.visible) return;
        jet.position.set(row.x, row.y, row.z);
        jet.rotation.set(-row.pitch, row.heading, row.bank);
        const L = Airbase.LARGER;
        jet.scale.setScalar(1 + (L.most - 1) * Math.max(0, Math.min(1, (far - L.nearM) / (L.farM - L.nearM))) * Math.min(1, row.air / 3));
        // (the two bodies change over a band of distance, never in one frame)
        const share = typeof ModelFade === 'undefined' ? Number(far >= Airbase.FAR_M) : ModelFade.ramp(far, Airbase.FAR_M);
        this.near.visible = share < 1;
        this.far.visible = share > 0;
        if (typeof ModelFade !== 'undefined') {
            this.near.fadeCut = this.gear.fadeCut = ModelFade.cut(1 - share, true);
            this.far.fadeCut = ModelFade.cut(share);
        }
        // (up into the body in the third and fourth second)
        const up = Math.min(1, Math.max(0, (row.air - 1.2) / 1.6));
        this.gear.visible = up < 1 && this.near.visible;
        this.gear.position.y = up * 1.05;
        this.gear.scale.y = 1 - up * 0.6;
        const burn = Math.max(0, (row.power - 0.55) / 0.45);
        this.flames.visible = burn > 0.01;
        this.beat = ((this.beat || 0) + dt * 31) % 1000;
        this.flames.children.forEach((mesh, i) => mesh.scale.set(1, 1, 5.4 * burn * (0.93 + 0.07 * Math.sin(this.beat * 5 + i * 2) * Math.sin(this.beat * 1.7))));
        const pull = Math.min(1, Math.max(0, (Math.abs(row.bank) - 0.5) / 0.5));
        this.vapour.visible = pull > 0;
        this.mist.color.setScalar(pull * (0.85 + 0.15 * Math.sin(this.beat)));
    }

    dispose() {
        this.gone = true;
        if (Airbase.now === this) Airbase.now = null;
        for (const tile of this.tiles.values()) if (tile.mesh) tile.mesh.geometry.dispose();
        if (this.surface) this.surface.dispose();
        for (const thing of this.made) thing.dispose();
        this.group.clear();
    }
}
