// RailTrains: the trains of a world's railways (js/world/rail.js runs the timetable), drawn within NEAR_M as one
// instanced mesh for each kind of car shown, and past it out to VIEW_M as one instanced mesh of boxes for each livery (a standard gauge cab car and coach, a narrow gauge cab car and coach, a funicular's car) with the
// cars within VIEW_M of the camera. The models are assets/rail/trains.glb (tools/blender/rail_trains.py), each node's
// parts merged into one geometry in vertex colours, so a kind costs one draw call; until the file arrives, and in node,
// a plain stand-in of the same size is drawn. General types: no maker's or operator's name or logo; a line's trains have
// its colours (LIVERIES), and the model, the stand-in and the far box all read them from the one table.
class RailTrains {
    static get VIEW_M() { return 1500; }
    // The models within NEAR_M of the camera; a box a car past it
    static get NEAR_M() { return 120; }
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
            // (the kinds made from the stand-ins are made again from the models)
            for (const [key, entry] of this.kinds) {
                if (!this.models.has(key.split(':')[0])) continue;
                this.group.remove(entry.mesh);
                entry.mesh.dispose();
                this.kinds.delete(key);
            }
        } catch (error) {
            console.warn(`world rail: ${RailTrains.ASSET} unavailable (${error.message}); the trains are drawn plain`);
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

    // A stand-in car (x across, y up from the rail's top, z forward), and its level past NEAR_M: the body in its livery
    // under the windows and over them, the dark band of the windows, the roof, on a dark underframe. The band's colour is
    // the windows' with the posts between them, as the model's side reads from afar
    static standIn(kind, paint, far = false) {
        const k = RailTrains.KINDS[kind], P = RailTrains.PARTS, livery = RailTrains.LIVERIES[paint], out = { positions: [], colours: [] };
        const L = k.length - 0.6, W = k.width, H = k.height, [body, upper, skirt, roof, glass, bogie] = [livery.body, livery.upper, P.skirt, P.roof, P.window, P.bogie].map(RailTrains.linear);
        const band = glass.map((v, e) => v * 0.6 + upper[e] * 0.4);
        const slab = (y0, y1, w, l, colour) => RailMesh.box(out, 0, (y0 + y1) / 2, 0, w, y1 - y0, l, 0, colour);
        slab(1, 1.35, W * 0.98, L, skirt);
        slab(1.35, k.belt, W, L, body);
        slab(k.belt, k.glass, W * 0.99, L, band);
        slab(k.glass, H - 0.3, W * 0.96, L, upper);
        slab(H - 0.3, H, W * 0.8, L - 0.4, roof);
        if (far) slab(0.25, 1, W * 0.8, L * 0.9, bogie);
        else for (const z of [-1, 1]) RailMesh.box(out, 0, 0.55, z * (kind.startsWith('std') ? 9.5 : kind.startsWith('narrow') ? 6.2 : 3.5), W - 0.6, 0.9, 3.2, 0, bogie);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(out.positions, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(out.colours, 3));
        geometry.userData.linearColors = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        return geometry;
    }

    // The geometry of a kind in a livery: the model's when it has come, else the stand-in
    geometryOf(kind, paint) {
        const parts = this.models && this.models.get(kind);
        return parts ? RailTrains.merge(parts, paint, RailTrains.KINDS[kind].belt) : RailTrains.standIn(kind, paint);
    }

    // An instanced mesh of `geometry`, made on first use under `key`
    instanced(key, make) {
        if (this.kinds.has(key)) return this.kinds.get(key);
        const geometry = make();
        const material = new THREE.MeshLambertMaterial({ vertexColors: true });
        if (typeof LandShade !== 'undefined') LandShade.haze(material);
        const mesh = new THREE.InstancedMesh(geometry, material, RailTrains.MAX_CARS);
        mesh.name = `rail-train-${key}`;
        mesh.frustumCulled = false;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.world = 'rail';
        mesh.userData.skipCulling = true;
        mesh.count = 0;
        const entry = { mesh, triangles: geometry.attributes.position.count / 3, shown: false };
        this.kinds.set(key, entry);
        return entry;
    }

    // Puts every car within VIEW_M of (x, z) at its place at `time`: the model within NEAR_M, the far box beyond. A
    // mesh with no car shown leaves the window (an empty mesh still counts as one)
    update(time, x, z, coarse = false) {
        const counts = new Map();
        const matrix = new THREE.Matrix4(), quat = new THREE.Quaternion(), euler = new THREE.Euler(0, 0, 0, 'YXZ'), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
        let drawn = 0, triangles = 0;
        for (const train of this.rail.trainsAt(time)) {
            const line = this.lineOf(this.rail.routes.find(route => route.id === train.route));
            for (const car of train.cars) {
                const d = Math.hypot(car.x - x, car.z - z);
                if (d > RailTrains.VIEW_M || (car.tunnel && this.rail.buried(train.route, train.dir, car.mid))) continue;
                const near = !coarse && d <= RailTrains.NEAR_M, paint = RailTrains.paintOf(line, car.kind), key = near ? `${car.kind}:${paint}` : `far:${car.kind.split('_')[0]}:${paint}`;
                const entry = this.instanced(key, () => (near ? this.geometryOf(car.kind, paint) : RailTrains.standIn(car.kind, paint, true)));
                const n = counts.get(key) || 0;
                if (n >= RailTrains.MAX_CARS) continue;
                euler.set(car.back ? car.pitch : -car.pitch, car.heading + (car.back ? Math.PI : 0), 0, 'YXZ');
                quat.setFromEuler(euler);
                pos.set(car.x, car.y, car.z);
                matrix.compose(pos, quat, one);
                entry.mesh.setMatrixAt(n, matrix);
                counts.set(key, n + 1);
                drawn++;
                triangles += entry.triangles;
            }
        }
        for (const [key, entry] of this.kinds) {
            const n = counts.get(key) || 0;
            entry.mesh.count = n;
            entry.mesh.instanceMatrix.needsUpdate = true;
            if (n > 0 && !entry.shown) { this.group.add(entry.mesh); entry.shown = true; }
            else if (n === 0 && entry.shown) { this.group.remove(entry.mesh); entry.shown = false; }
        }
        this.drawn = drawn;
        this.triangles = triangles;
        return drawn;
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
