// Somebody who stands by the road (the people of js/world/sights.js), once a crash reaches them: they are thrown as a rider
// off a bike is (Ragdoll.Doll). The figure is one still mesh, an instance of its model; at the hit a skin over joints takes
// its place, from assets/places/rest-rig.json, lunch-rig.json and lake-rig.json (tools/blender/{rest,lunch,lake}.py write them), and after the crash the still one is back
// where it was, on its feet. To a crash (Wreck) it is {group, kind: 'person', person}, with limbs as a cyclist has them
class Bystander {
    static get RIGS() { return ['assets/places/rest-rig.json', 'assets/places/lunch-rig.json', 'assets/places/lake-rig.json']; }
    static get KG() { return 78; }

    // The rigs by figure: {order: [joint], people: {name: {joints: {name: [x, y, z]}, skin}}}
    static load(fetchFn = null) {
        const get = fetchFn || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
        if (!Bystander.loading) {
            Bystander.loading = Promise.all(Bystander.RIGS.map(async (file) => {
                const url = typeof window !== 'undefined' && window.stamped ? window.stamped(file) : file, r = await get(url);
                if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
                return r.json();
            })).then(rigs => ({ order: rigs[0].order, people: Object.assign({}, ...rigs.map(rig => rig.people)) }));
            // (a file that did not come is asked for again by the next stage)
            Bystander.loading.catch(() => { Bystander.loading = null; });
        }
        return Bystander.loading;
    }

    // `still`: the instanced mesh they are drawn by and `n` which of it, `rig` the file above, `parent` what the crash is in
    constructor(parent, name, still, n, rig) {
        Object.assign(this, { person: true, kind: 'person', kg: Bystander.KG, currentSpeed: 0, still, n, was: new THREE.Matrix4() });
        still.getMatrixAt(n, this.was);
        still.updateWorldMatrix(true, false);
        const group = this.group = new THREE.Group(), at = this.was.clone().premultiply(still.matrixWorld), q = new THREE.Quaternion(), turn = new THREE.Euler();
        at.decompose(group.position, q, new THREE.Vector3());
        // (the models look along their -z, a rider along +z)
        group.rotation.order = 'YXZ';
        group.rotation.y = turn.setFromQuaternion(q, 'YXZ').y + Math.PI;
        group.name = `bystander:${name}`;
        const own = rig.people[name];
        this.joints = Object.fromEntries(Object.entries(own.joints).map(([joint, [x, y, z]]) => [joint, [-x, y, -z]]));
        this.root = group;
        this.bones = {};
        const bones = rig.order.map(joint => {
            const bone = this.bones[joint] = new THREE.Bone();
            bone.matrixAutoUpdate = bone.matrixWorldAutoUpdate = false;
            bone.matrixWorld.makeTranslation(...this.joints[joint]);
            return bone;
        });
        const mesh = this.mesh = new THREE.SkinnedMesh(Bystander.skin(still.geometry, own.skin), Cyclists.material(false));
        mesh.bindMode = 'detached';
        mesh.bind(new THREE.Skeleton(bones, rig.order.map(joint => new THREE.Matrix4().makeTranslation(...this.joints[joint].map(v => -v)))), new THREE.Matrix4());
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.userData.skipCulling = true;
        group.add(mesh);
        parent.add(group);
        group.updateMatrixWorld(true);
        this.show(false);
    }

    // The model's corners, each on the two joints the file gives its place, turned to look along +z
    static skin(from, code) {
        const P = from.attributes.position, N = from.attributes.normal, count = P.count, mm = new Int32Array(count * 3);
        for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) mm[i * 3 + c] = Math.round(P.getComponent(i, c) * 1000);
        const key = i => `${mm[i * 3]},${mm[i * 3 + 1]},${mm[i * 3 + 2]}`, first = new Map();
        for (let i = 0; i < count; i++) if (!first.has(key(i))) first.set(key(i), i);
        const order = [...first.values()].sort((a, b) => mm[a * 3] - mm[b * 3] || mm[a * 3 + 1] - mm[b * 3 + 1] || mm[a * 3 + 2] - mm[b * 3 + 2]), rank = new Map(order.map((i, k) => [key(i), k]));
        const bytes = Uint8Array.from(atob(code), c => c.charCodeAt(0));
        if (bytes.length !== order.length * 3) throw new Error(`Bystander: the rig has ${bytes.length / 3} places and the model ${order.length}`);
        const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), index = new Uint16Array(count * 4), weight = new Float32Array(count * 4);
        for (let i = 0; i < count; i++) {
            position.set([-P.getX(i), P.getY(i), -P.getZ(i)], i * 3);
            normal.set([-N.getX(i), N.getY(i), -N.getZ(i)], i * 3);
            const k = rank.get(key(i)) * 3, share = bytes[k + 2] / 255;
            index[i * 4] = bytes[k]; index[i * 4 + 1] = bytes[k + 1];
            weight[i * 4] = share; weight[i * 4 + 1] = 1 - share;
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
        geometry.setAttribute('color', from.attributes.color.clone());
        geometry.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
        geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
        if (from.index) geometry.setIndex(from.index.clone());
        // (drawn already, so its colours are linear by now)
        geometry.userData.linearColors = true;
        return geometry;
    }

    // The still figure, drawn or not
    show(on) {
        this.still.setMatrixAt(this.n, on ? this.was : new THREE.Matrix4().makeScale(0, 0, 0));
        this.still.instanceMatrix.needsUpdate = true;
    }

    // As Ragdoll.Doll takes a rider
    rig() {
        const F = Cyclists.Rider.prototype.limbs.call(this);
        return { group: this.group, rider: F.body, arms: F.arms, legs: F.legs, helmet: F.helmet, lean: F.lean, drawn: () => Cyclists.prototype.lay.call(this, this) };
    }

    dispose() {
        this.show(true);
        this.group.removeFromParent();
        this.mesh.geometry.dispose();
        this.mesh.skeleton.dispose();
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { Bystander };
