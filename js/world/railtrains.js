// RailTrains: the trains of a world's railways (js/world/rail.js runs the timetable), drawn within NEAR_M as one
// instanced mesh for each kind of car shown (a standard gauge cab car and coach, a narrow gauge cab car and coach, a
// funicular's car), and past it out to VIEW_M as one instanced mesh of boxes for each livery. Neither change is made in
// one frame: round NEAR_M a car is in both meshes, each with its share of the pixels, and before VIEW_M its box thins
// out (shares, js/world/modelfade.js). The models are assets/rail/trains.glb (tools/blender/rail_trains.py), each node's
// parts merged into one geometry in vertex colours, so a kind costs one draw call; until the file arrives, and in node,
// the boxes are drawn near as well, and the models fade in over them. General types: no maker's or operator's name or logo; a line's trains have
// its colours (LIVERIES), and the model, the stand-in and the far box all read them from the one table.
class RailTrains {
    static get VIEW_M() { return 1500; }
    // The models within NEAR_M of the camera; a box a car past it. A train is 70 to 160 m long, so at 120 m one that passed
    // was already whole models: the longer reach draws the same train for longer, not more of them
    static get NEAR_M() { return 260; }
    // The same while a stop's held shot is up, which has less room in the window
    static get SHOT_NEAR_M() { return 130; }
    // The one goes over to the other from this share of NEAR_M under it to as much past it
    static get NEAR_BAND() { return 0.15; }
    // The boxes thin out over the last of VIEW_M
    static get EDGE_M() { return 300; }
    static get ASSET() { return 'assets/rail/trains.glb'; }
    // The most cars of one kind drawn at once
    static get MAX_CARS() { return 48; }

    // The size of each kind (length along z, width, height over the rail) and where its windows' band starts and ends
    static get KINDS() {
        return RailTrains.kinds || (RailTrains.kinds = Object.freeze({
            std_cab: Object.freeze({ length: 26.4, width: 2.9, height: 4.05, belt: 2.05, glass: 2.95 }),
            std_coach: Object.freeze({ length: 26.4, width: 2.9, height: 4.05, belt: 2.05, glass: 2.95 }),
            narrow_cab: Object.freeze({ length: 17.6, width: 2.65, height: 3.62, belt: 1.85, glass: 2.7 }),
            narrow_coach: Object.freeze({ length: 17.6, width: 2.65, height: 3.62, belt: 1.85, glass: 2.7 }),
            funicular_car: Object.freeze({ length: 11, width: 2.4, height: 3.25, belt: 1.65, glass: 2.5 })
        }));
    }

    // The colours of the parts no livery changes (sRGB), as tools/blender/rail_trains.py has them
    static get PARTS() { return { skirt: 0x3A444B, roof: 0x7C8186, window: 0x141B22, bogie: 0x1D1F22 }; }

    // How much of its colour each part of a box keeps: the mean of the occlusion baked in the models' sides and roofs
    // (assets/rail/trains.glb, by area), set until the two drew alike in the sun. In the plain colours a train brightened as it went from its models to its boxes
    static get TONES() { return { std: { body: 0.44, upper: 0.63, skirt: 0.57, roof: 0.64 }, narrow: { body: 0.38, upper: 0.42, skirt: 0.52, roof: 0.65 }, funicular: { body: 0.5, upper: 0.55, skirt: 0.5, roof: 0.93 } }; }

    // What each line's cars are painted: the body under the windows, over them, and the doors (sRGB). The owner: "aren't
    // they actually red in this part of the world rather than grey?"
    static get LIVERIES() {
        return RailTrains.liveries || (RailTrains.liveries = Object.freeze({
            red: Object.freeze({ body: 0xB8161E, upper: 0xB8161E, door: 0x8E1118 }),
            pale: Object.freeze({ body: 0xC9CDD0, upper: 0xC9CDD0, door: 0xB8161E }),
            valley: Object.freeze({ body: 0x1E4A8C, upper: 0xE3B92E, door: 0xE3B92E }),
            rack: Object.freeze({ body: 0x2C6539, upper: 0xE3B92E, door: 0x2C6539 })
        }));
    }

    // The livery of a line by its gauge and its place (x, z, of its middle): red over the Oberalp and the Furka and on a
    // funicular; blue and yellow in the valleys of the Lütschine, green and yellow on the rack line over Wengen; a red
    // engine before pale coaches on the main line and by the lake of Brienz
    static lineOf(gauge, x, z) {
        if (gauge === 'funicular' || (gauge === 'narrow' && x > -25000)) return 'red';
        if (gauge === 'standard' || z < -5000) return 'main';
        return z > 1200 && x > -52100 ? 'rack' : 'valley';
    }

    static paintOf(line, kind) {
        return line === 'main' ? (kind.endsWith('cab') ? 'red' : 'pale') : line;
    }

    lineOf(route) {
        if (!route.line) {
            const path = route.path, mid = path.n >> 1;
            route.line = RailTrains.lineOf(route.gauge, path.x[mid], path.z[mid]);
        }
        return route.line;
    }

    // An sRGB colour in the linear shares the vertex colours hold
    static linear(hex) {
        return [16, 8, 0].map((shift) => { const v = (hex >> shift & 255) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    }

    constructor(rail, group) {
        this.rail = rail;
        this.group = group;
        this.kinds = new Map();
        this.models = null;
        // How much of the models is in: they come in over the boxes when their file has loaded
        this.fine = 0;
        this.clock = null;
        this.share = { near: 0, far: 0 };
        this.drawn = 0;
        this.triangles = 0;
    }

    // Loads the models (a failure keeps the stand-ins, logged)
    async load(loadModel) {
        try {
            const model = await loadModel(RailTrains.ASSET);
            this.models = new Map();
            for (const kind of Object.keys(RailTrains.KINDS)) {
                const parts = model.meshes.get(kind);
                if (parts) this.models.set(kind, parts);
            }
        } catch (error) {
            console.warn(`world rail: ${RailTrains.ASSET} unavailable (${error.message}); the trains are drawn as boxes`);
        }
    }

    // A node's parts ([{geometry, material}]) as one geometry: each part's colour is its material's times its own
    // vertex colours (occlusion), in linear shares as the loader leaves them. The body and the doors take the livery's
    static merge(parts, paint = null, belt = 0) {
        const positions = [], normals = [], colours = [], livery = paint && RailTrains.LIVERIES[paint];
        const own = livery && { body: RailTrains.linear(livery.body), upper: RailTrains.linear(livery.upper), door: RailTrains.linear(livery.door) };
        for (const { geometry, material } of parts) {
            const g = geometry.index ? geometry.toNonIndexed() : geometry;
            const pos = g.attributes.position, nor = g.attributes.normal, col = g.attributes.color;
            const plain = material && material.color ? [material.color.r, material.color.g, material.color.b] : [1, 1, 1];
            const scale = col ? (col.array instanceof Uint16Array ? 65535 : col.array instanceof Uint8Array ? 255 : 1) : 1;
            for (let i = 0; i < pos.count; i++) {
                positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
                if (nor) normals.push(nor.getX(i), nor.getY(i), nor.getZ(i));
                // (a face is over the windows' sill or under it as a whole)
                const f = i - i % 3, over = own && (pos.getY(f) + pos.getY(f + 1) + pos.getY(f + 2)) / 3 > belt;
                const base = own && material && material.name === 'door' ? own.door : own && material && material.name === 'body' ? (over ? own.upper : own.body) : plain;
                const c = col ? [col.array[i * col.itemSize] / scale, col.array[i * col.itemSize + 1] / scale, col.array[i * col.itemSize + 2] / scale] : [1, 1, 1];
                colours.push(base[0] * c[0], base[1] * c[1], base[2] * c[2]);
            }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        if (normals.length === positions.length) geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
        else geometry.computeVertexNormals();
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
        geometry.userData.linearColors = true;
        geometry.computeBoundingSphere();
        return geometry;
    }

    // A car as a box (x across, y up from the rail's top, z forward), its level past NEAR_M: the body in its livery
    // under the windows and over them, the dark band of the windows, the roof, on a dark underframe. The band's colour is
    // the windows' with the posts between them, as the model's side reads from afar
    static box(kind, paint) {
        const k = RailTrains.KINDS[kind], P = RailTrains.PARTS, livery = RailTrains.LIVERIES[paint], out = { positions: [], colours: [] };
        const L = k.length - 0.6, W = k.width, H = k.height, tone = RailTrains.TONES[kind.split('_')[0]];
        const [body, upper, skirt, roof, glass, bogie] = [[livery.body, tone.body], [livery.upper, tone.upper], [P.skirt, tone.skirt], [P.roof, tone.roof], [P.window, tone.upper], [P.bogie, tone.skirt]].map(([hex, keeps]) => RailTrains.linear(hex).map(v => v * keeps));
        const band = glass.map((v, e) => v * 0.5 + upper[e] * 0.5);
        const slab = (y0, y1, w, l, colour) => RailMesh.box(out, 0, (y0 + y1) / 2, 0, w, y1 - y0, l, 0, colour);
        slab(1, 1.35, W * 0.98, L, skirt);
        slab(1.35, k.belt, W, L, body);
        slab(k.belt, k.glass, W * 0.99, L, band);
        slab(k.glass, H - 0.3, W * 0.96, L, upper);
        slab(H - 0.3, H, W * 0.8, L - 0.4, roof);
        slab(0.25, 1, W * 0.8, L * 0.9, bogie);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(out.positions, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(out.colours, 3));
        geometry.userData.linearColors = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        return geometry;
    }

    // What of a car's pixels each level draws at `d` m, into `out`: the model `near` and the box `far`, together all of
    // them until the box thins out at the edge of the view. `fine`: how much of the models is in at all; `whole`: how much
    // of the car is
    static shares(d, fine, whole, out, nearM = RailTrains.NEAR_M) {
        const edge = Math.min(1, Math.max(0, (RailTrains.VIEW_M - d) / RailTrains.EDGE_M)) * whole;
        const near = (1 - ModelFade.ramp(d, nearM, RailTrains.NEAR_BAND)) * fine;
        out.near = near * edge;
        out.far = (1 - near) * edge;
        return out;
    }

    // An instanced mesh of `geometry`, made on first use under `key`
    instanced(key, make) {
        if (this.kinds.has(key)) return this.kinds.get(key);
        const geometry = make();
        if (!this.material) {
            this.material = new THREE.MeshLambertMaterial({ vertexColors: true });
            if (typeof LandShade !== 'undefined') LandShade.haze(this.material);
            Scenery.fadeable(this.material);
        }
        const mesh = Scenery.fading(new THREE.InstancedMesh(geometry, this.material, RailTrains.MAX_CARS));
        mesh.name = `rail-train-${key}`;
        mesh.frustumCulled = false;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.world = 'rail';
        mesh.userData.skipCulling = true;
        mesh.count = 0;
        const entry = { mesh, triangles: geometry.attributes.position.count / 3, shown: false, count: 0 };
        this.kinds.set(key, entry);
        return entry;
    }

    // The models' share moves toward what is wanted by the clock's own time (a frame's step; a jump of the clock, a probe's
    // or a test's, and a stopped one put it there)
    stepFine(time) {
        const by = this.clock === null || !ModelFade.live ? Infinity : Math.abs(time - this.clock) / ModelFade.FADE_S, want = this.models ? 1 : 0;
        this.clock = time;
        this.fine = want > this.fine ? Math.min(want, this.fine + by) : Math.max(want, this.fine - by);
    }

    put(entry, matrix, cut) {
        if (entry.count >= RailTrains.MAX_CARS) return;
        entry.mesh.setMatrixAt(entry.count, FadeLevels.matrix(matrix, cut));
        entry.count++;
        this.triangles += entry.triangles;
    }

    // Puts every car within VIEW_M of (x, z) at its place at `time`, in the mesh of its model, of its box, or in both
    // (shares). A mesh with no car shown leaves the window (an empty mesh still counts as one)
    update(time, x, z, coarse = false) {
        const { matrix, quat, euler, pos, one } = this.scratch || (this.scratch = { matrix: new THREE.Matrix4(), quat: new THREE.Quaternion(), euler: new THREE.Euler(0, 0, 0, 'YXZ'), pos: new THREE.Vector3(), one: new THREE.Vector3(1, 1, 1) });
        this.stepFine(time);
        // (the reach goes in by metres, so no car changes in one frame)
        const wanted = coarse ? RailTrains.SHOT_NEAR_M : RailTrains.NEAR_M;
        this.reachM = this.reachM === undefined || !ModelFade.live ? wanted : this.reachM + Math.max(-4, Math.min(4, wanted - this.reachM));
        this.drawn = this.triangles = 0;
        for (const entry of this.kinds.values()) entry.count = 0;
        for (const train of this.rail.trainsAt(time)) {
            const line = this.lineOf(this.rail.routes.find(route => route.id === train.route));
            // (a train that starts or ends its run where its line ends comes and goes there)
            const whole = Math.min(1, Math.min(train.tau, train.left) / ModelFade.FADE_S);
            for (const car of train.cars) {
                const d = Math.hypot(car.x - x, car.z - z);
                if (d >= RailTrains.VIEW_M || (car.tunnel && this.rail.buried(train.route, train.dir, car.mid))) continue;
                const paint = RailTrains.paintOf(line, car.kind), parts = this.models && this.models.get(car.kind);
                const { near, far } = RailTrains.shares(d, parts ? this.fine : 0, whole, this.share, this.reachM);
                euler.set(car.back ? car.pitch : -car.pitch, car.heading + (car.back ? Math.PI : 0), 0, 'YXZ');
                quat.setFromEuler(euler);
                pos.set(car.x, car.y, car.z);
                matrix.compose(pos, quat, one);
                // (of the two the model is the one that goes: they draw each other's pixels)
                if (near > 0) this.put(this.instanced(`${car.kind}:${paint}`, () => RailTrains.merge(parts, paint, RailTrains.KINDS[car.kind].belt)), matrix, ModelFade.cut(near, true));
                if (far > 0) this.put(this.instanced(`far:${car.kind.split('_')[0]}:${paint}`, () => RailTrains.box(car.kind, paint)), matrix, ModelFade.cut(far));
                this.drawn++;
            }
        }
        for (const entry of this.kinds.values()) {
            const { mesh, count } = entry;
            mesh.count = count;
            if (count > 0) mesh.instanceMatrix.needsUpdate = true;
            if (count > 0 !== entry.shown) {
                entry.shown = count > 0;
                if (entry.shown) this.group.add(mesh);
                else this.group.remove(mesh);
            }
        }
        return this.drawn;
    }

    dispose() {
        for (const entry of this.kinds.values()) {
            this.group.remove(entry.mesh);
            entry.mesh.dispose();
            entry.mesh.geometry.dispose();
        }
        this.kinds.clear();
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { RailTrains };
