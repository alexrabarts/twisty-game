// RailTrains: the trains of a world's railways (js/world/rail.js runs the timetable), drawn as one instanced mesh for
// each kind of car (a standard gauge cab car and coach, a narrow gauge cab car and coach, a funicular's car) with the
// cars within VIEW_M of the camera. The models are assets/rail/trains.glb (tools/blender/rail_trains.py), each node's
// parts merged into one geometry in vertex colours, so a kind costs one draw call; until the file arrives, and in node,
// a plain stand-in of the same size is drawn. General types: no maker's or operator's name, logo or livery.
class RailTrains {
    static get VIEW_M() { return 2400; }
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

    // The instanced mesh of a kind, made on first use
    kind(kind) {
        if (this.kinds.has(kind)) return this.kinds.get(kind);
        const geometry = this.models && this.models.get(kind) ? this.models.get(kind) : RailTrains.standIn(kind);
        const material = new THREE.MeshLambertMaterial({ vertexColors: true });
        if (typeof LandShade !== 'undefined') LandShade.haze(material);
        const mesh = new THREE.InstancedMesh(geometry, material, RailTrains.MAX_CARS);
        mesh.name = `rail-train-${kind}`;
        mesh.frustumCulled = false;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.world = 'rail';
        mesh.userData.skipCulling = true;
        mesh.count = 0;
        const entry = { mesh, triangles: geometry.attributes.position.count / 3, shown: false };
        this.kinds.set(kind, entry);
        return entry;
    }

    // Puts every car within VIEW_M of (x, z) at its place at `time`. A kind with no car shown leaves the window (its
    // mesh is taken out of the group: an empty mesh still counts as one)
    update(time, x, z) {
        const counts = new Map();
        const matrix = new THREE.Matrix4(), quat = new THREE.Quaternion(), euler = new THREE.Euler(0, 0, 0, 'YXZ'), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
        let drawn = 0, triangles = 0;
        for (const train of this.rail.trainsAt(time)) {
            for (const car of train.cars) {
                if (Math.hypot(car.x - x, car.z - z) > RailTrains.VIEW_M) continue;
                const entry = this.kind(car.kind);
                const n = counts.get(car.kind) || 0;
                if (n >= RailTrains.MAX_CARS) continue;
                euler.set(car.back ? car.pitch : -car.pitch, car.heading + (car.back ? Math.PI : 0), 0, 'YXZ');
                quat.setFromEuler(euler);
                pos.set(car.x, car.y, car.z);
                matrix.compose(pos, quat, one);
                entry.mesh.setMatrixAt(n, matrix);
                counts.set(car.kind, n + 1);
                drawn++;
                triangles += entry.triangles;
            }
        }
        for (const [kind, entry] of this.kinds) {
            const n = counts.get(kind) || 0;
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
