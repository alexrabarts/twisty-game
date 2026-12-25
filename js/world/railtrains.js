// RailTrains: the trains of a world's railways (js/world/rail.js runs the timetable), drawn within NEAR_M as one
// instanced mesh for each kind of car shown, and past it out to VIEW_M as one instanced mesh of boxes for every kind (a standard gauge cab car and coach, a narrow gauge cab car and coach, a funicular's car) with the
// cars within VIEW_M of the camera. The models are assets/rail/trains.glb (tools/blender/rail_trains.py), each node's
// parts merged into one geometry in vertex colours, so a kind costs one draw call; until the file arrives, and in node,
// a plain stand-in of the same size is drawn. General types: no maker's or operator's name, logo or livery.
class RailTrains {
    static get VIEW_M() { return 1500; }
    // The models within NEAR_M of the camera; a box a car past it
    static get NEAR_M() { return 120; }
    static get ASSET() { return 'assets/rail/trains.glb'; }
    // The most cars of one kind drawn at once
    static get MAX_CARS() { return 48; }

    // The size of each kind (length along z, width, height over the rail) and its stand-in's colours
    static get KINDS() {
        return RailTrains.kinds || (RailTrains.kinds = Object.freeze({
            std_cab: Object.freeze({ length: 26.4, width: 2.9, height: 4.05, body: [0.78, 0.79, 0.8], band: [0.24, 0.27, 0.3] }),
            std_coach: Object.freeze({ length: 26.4, width: 2.9, height: 4.05, body: [0.78, 0.79, 0.8], band: [0.24, 0.27, 0.3] }),
            narrow_cab: Object.freeze({ length: 17.6, width: 2.65, height: 3.6, body: [0.8, 0.8, 0.76], band: [0.28, 0.33, 0.3] }),
            narrow_coach: Object.freeze({ length: 17.6, width: 2.65, height: 3.6, body: [0.8, 0.8, 0.76], band: [0.28, 0.33, 0.3] }),
            funicular_car: Object.freeze({ length: 11, width: 2.4, height: 3.2, body: [0.8, 0.8, 0.76], band: [0.28, 0.33, 0.3] })
        }));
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
                if (parts) this.models.set(kind, RailTrains.merge(parts));
            }
            // (the kinds made from the stand-ins are made again from the models)
            for (const [kind, entry] of this.kinds) {
                if (!this.models.has(kind)) continue;
                this.group.remove(entry.mesh);
                entry.mesh.dispose();
                this.kinds.delete(kind);
            }
        } catch (error) {
            console.warn(`world rail: ${RailTrains.ASSET} unavailable (${error.message}); the trains are drawn plain`);
        }
    }

    // A node's parts ([{geometry, material}]) as one geometry: each part's colour is its material's times its own
    // vertex colours (occlusion), in linear shares as the loader leaves them
    static merge(parts) {
        const positions = [], normals = [], colours = [];
        for (const { geometry, material } of parts) {
            const g = geometry.index ? geometry.toNonIndexed() : geometry;
            const pos = g.attributes.position, nor = g.attributes.normal, col = g.attributes.color;
            const base = material && material.color ? [material.color.r, material.color.g, material.color.b] : [1, 1, 1];
            const scale = col ? (col.array instanceof Uint16Array ? 65535 : col.array instanceof Uint8Array ? 255 : 1) : 1;
            for (let i = 0; i < pos.count; i++) {
                positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
                if (nor) normals.push(nor.getX(i), nor.getY(i), nor.getZ(i));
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

    // A stand-in car (x across, y up from the rail's top, z forward): a body with a dark window band and a roof, on two
    // bogies, its front end sloped for a cab
    static standIn(kind) {
        const k = RailTrains.KINDS[kind];
        const out = { positions: [], colours: [] };
        const L = k.length, W = k.width, H = k.height, floor = 1.15;
        RailMesh.box(out, 0, floor + (H - floor - 0.35) / 2, 0, W, H - floor - 0.35, L - 0.6, 0, k.body);
        RailMesh.box(out, 0, floor + (H - floor) * 0.55, 0, W + 0.02, 0.9, L - 1.6, 0, k.band);
        RailMesh.box(out, 0, H - 0.2, 0, W - 0.5, 0.4, L - 1.2, 0, [0.42, 0.43, 0.44]);
        const bogie = kind.startsWith('std') ? 9.5 : kind.startsWith('narrow') ? 6.2 : 3.5;
        for (const z of [-bogie, bogie]) RailMesh.box(out, 0, 0.55, z, W - 0.6, 0.9, 3.2, 0, [0.16, 0.16, 0.17]);
        if (kind.endsWith('cab')) RailMesh.box(out, 0, floor + 1.6, L / 2 - 0.5, W - 0.3, 1.2, 0.6, 0, [0.1, 0.11, 0.13]);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(out.positions, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(out.colours, 3));
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        return geometry;
    }

    // The geometry of a kind: the model's when it has come, else the stand-in
    geometryOf(kind) {
        return this.models && this.models.get(kind) ? this.models.get(kind) : RailTrains.standIn(kind);
    }

    // An instanced mesh of `geometry`, made on first use under `key`
    instanced(key, geometry, colours = false) {
        if (this.kinds.has(key)) return this.kinds.get(key);
        const material = new THREE.MeshLambertMaterial({ vertexColors: true });
        if (typeof LandShade !== 'undefined') LandShade.haze(material);
        const mesh = new THREE.InstancedMesh(geometry, material, RailTrains.MAX_CARS);
        if (colours) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(RailTrains.MAX_CARS * 3).fill(1), 3);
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

    // A car's far level: one box a car, its body over a dark underframe with a dark window band, scaled to the car
    // (x across, y up, z along, a unit each), coloured by the instance
    static farGeometry() {
        if (RailTrains.far) return RailTrains.far;
        const out = { positions: [], colours: [] };
        RailMesh.box(out, 0, 0.62, 0, 1, 0.66, 0.98, 0, [1, 1, 1]);
        RailMesh.box(out, 0, 0.67, 0, 1.01, 0.2, 0.9, 0, [0.25, 0.27, 0.3]);
        RailMesh.box(out, 0, 0.15, 0, 0.8, 0.28, 0.96, 0, [0.2, 0.2, 0.21]);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(out.positions, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(out.colours, 3));
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        RailTrains.far = geometry;
        return geometry;
    }

    // Puts every car within VIEW_M of (x, z) at its place at `time`: the model within NEAR_M, the far box beyond. A
    // mesh with no car shown leaves the window (an empty mesh still counts as one)
    update(time, x, z, coarse = false) {
        const counts = new Map();
        const matrix = new THREE.Matrix4(), quat = new THREE.Quaternion(), euler = new THREE.Euler(0, 0, 0, 'YXZ'), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), size = new THREE.Vector3();
        let drawn = 0, triangles = 0;
        for (const train of this.rail.trainsAt(time)) {
            for (const car of train.cars) {
                const d = Math.hypot(car.x - x, car.z - z);
                if (d > RailTrains.VIEW_M || (car.tunnel && this.rail.buried(train.route, train.dir, car.mid))) continue;
                const near = !coarse && d <= RailTrains.NEAR_M, key = near ? car.kind : 'far';
                const entry = near ? this.instanced(car.kind, this.geometryOf(car.kind)) : this.instanced('far', RailTrains.farGeometry(), true);
                const n = counts.get(key) || 0;
                if (n >= RailTrains.MAX_CARS) continue;
                euler.set(car.back ? car.pitch : -car.pitch, car.heading + (car.back ? Math.PI : 0), 0, 'YXZ');
                quat.setFromEuler(euler);
                pos.set(car.x, car.y, car.z);
                const k = RailTrains.KINDS[car.kind];
                matrix.compose(pos, quat, near ? one : size.set(k.width, k.height, k.length));
                entry.mesh.setMatrixAt(n, matrix);
                if (!near) entry.mesh.instanceColor.setXYZ(n, k.body[0], k.body[1], k.body[2]);
                counts.set(key, n + 1);
                drawn++;
                triangles += entry.triangles;
            }
        }
        for (const [key, entry] of this.kinds) {
            const n = counts.get(key) || 0;
            entry.mesh.count = n;
            entry.mesh.instanceMatrix.needsUpdate = true;
            if (entry.mesh.instanceColor) entry.mesh.instanceColor.needsUpdate = true;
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
