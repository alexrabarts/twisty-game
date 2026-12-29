// What stands by the road takes damage as a vehicle does. When the player's bike rides into a digger, a parked car, a
// bin or a fence, the one drawn there (an instance of many, or some faces of a merged mesh) gives way to a copy of its
// own, which the crash dents, scrapes, shoves and breaks parts off as it does a car (Wreck.Scene, Damage). A light one
// goes over. It all stays as it is for the rest of the ride: nobody mends a digger on the way
const Struck = (() => {
    const RULE = {
        // Each kind's weight (kg), how hard it is (CrashPhysics), the fastest it is sent off (m/s; it has brakes, or
        // stands on its base), and whether it goes over
        digger: { kg: 1700, stiff: 300e3, most: 2.4 }, roller: { kg: 1500, stiff: 340e3, most: 2.2 }, compressor: { kg: 750, stiff: 210e3, most: 3 },
        cabin: { kg: 1900, stiff: 140e3, most: 1.6 }, van: { kg: 1700, stiff: 560e3, most: 2.6 }, toilet: { kg: 95, stiff: 70e3, most: 3.4, tips: true },
        pallets: { kg: 320, stiff: 260e3, most: 3 }, pipes: { kg: 900, stiff: 700e3, most: 2 }, kerbs: { kg: 1200, stiff: 5e6, most: 1.6 }, setts: { kg: 1000, stiff: 5e6, most: 1.6 },
        'waste bin': { kg: 30, stiff: 90e3, most: 5, tips: true }, bench: { kg: 70, stiff: 300e3, most: 3, tips: true }, 'picnic table': { kg: 90, stiff: 300e3, most: 2.6, tips: true },
        'information board': { kg: 50, stiff: 200e3, most: 2, tips: true }, 'info board': { kg: 50, stiff: 200e3, most: 2, tips: true }, 'marker post': { kg: 10, stiff: 200e3, most: 2, tips: true },
        fence: { kg: 45, stiff: 250e3, most: 1.6, tips: true },
        'parked car': { most: 2.6 }, 'parked coach': { most: 1 }, 'parked sidecar outfit': { kg: 330, stiff: 240e3, most: 3.2 }, 'parked bike': { most: 6 }
    };
    // How far over the ground a car's group stands (Wreck's cars), and the angle a thing that goes over comes to rest at
    const STAND_M = 0.32, REST = Math.PI / 2 - 0.03;

    // The faces of `geometry` that `take(a, b, c)` says (its corners), as a geometry of their own; `from`, `count` a part of
    // its index. With `leave`, they no longer show in `geometry` itself
    function faces(geometry, { from = 0, count = Infinity, take = null, leave = false } = {}) {
        const { attributes, index } = geometry, n = index ? index.count : attributes.position.count, map = new Map(), list = [];
        const undo = [], P = attributes.position, corner = [0, 1, 2].map(() => new THREE.Vector3());
        for (let t = from; t + 2 < Math.min(n, from + count); t += 3) {
            const at = [0, 1, 2].map(k => (index ? index.getX(t + k) : t + k));
            if (take && !take(...at.map((i, k) => corner[k].fromBufferAttribute(P, i)))) continue;
            for (const i of at) {
                if (!map.has(i)) map.set(i, map.size);
                list.push(map.get(i));
            }
            // (a face with no size is not drawn)
            if (leave) for (const k of [1, 2]) {
                if (index) undo.push([t + k, at[k], at[0]]);
                else undo.push([at[k], at[0], P.getX(at[k]), P.getY(at[k]), P.getZ(at[k])]);
            }
        }
        if (!list.length) return null;
        const out = new THREE.BufferGeometry();
        for (const [name, a] of Object.entries(attributes)) {
            const own = new a.array.constructor(map.size * a.itemSize), stride = a.isInterleavedBufferAttribute ? a.data.stride : a.itemSize, off = a.isInterleavedBufferAttribute ? a.offset : 0;
            const all = a.isInterleavedBufferAttribute ? a.data.array : a.array;
            for (const [i, k] of map) for (let c = 0; c < a.itemSize; c++) own[k * a.itemSize + c] = all[i * stride + off + c];
            out.setAttribute(name, new THREE.BufferAttribute(own, a.itemSize, a.normalized));
        }
        out.setIndex(list);
        // (its colours are linear by now, as Graphics makes them where it is first drawn: made so twice they are black)
        out.userData = { ...geometry.userData, shared: false, linearColors: true };
        // Taken out of the mesh only now that they are copied; `back()` puts them in again
        if (leave) {
            for (const [i, ...to] of undo) index ? index.setX(i, to[1]) : P.setXYZ(i, P.getX(to[0]), P.getY(to[0]), P.getZ(to[0]));
            (index || P).needsUpdate = true;
            out.userData.back = () => { for (const [i, ...was] of undo) index ? index.setX(i, was[0]) : P.setXYZ(i, ...was.slice(1)); (index || P).needsUpdate = true; };
        }
        return out;
    }

    // An instanced mesh's parts, one for each of its materials: [{geometry, material, color, shadow}]
    function partsOf(mesh, color = null) {
        const one = (geometry, material) => ({ geometry, material, color: mesh.instanceColor ? color || new THREE.Color(1, 1, 1) : null, shadow: mesh.castShadow });
        if (!Array.isArray(mesh.material)) return [one(mesh.geometry, mesh.material)];
        return mesh.geometry.groups.map(g => [faces(mesh.geometry, { from: g.start, count: g.count }), mesh.material[g.materialIndex]]).filter(([geometry]) => geometry).map(([geometry, material]) => one(geometry, material));
    }

    // The faces of a merged mesh that stand in a solid's footprint and over the ground, taken out of it: [part], about
    // (at.x, at.y, at.z) and turned back by its heading. Null when none does
    function cut(mesh, solid, ground, margin = 0.3) {
        const cos = Math.cos(solid.heading), sin = Math.sin(solid.heading), v = new THREE.Vector3();
        mesh.updateMatrixWorld(true);
        const inside = (p) => {
            const dx = v.copy(p).applyMatrix4(mesh.matrixWorld).x - solid.x, dz = v.z - solid.z;
            return Math.abs(dx * cos - dz * sin) <= solid.across / 2 + margin && Math.abs(dx * sin + dz * cos) <= solid.along / 2 + margin ? v.y : NaN;
        };
        const geometry = faces(mesh.geometry, { leave: true, take: (a, b, c) => {
            const y = [inside(a), inside(b), inside(c)];
            // (paint and paving stay on the ground)
            return y.every(Number.isFinite) && Math.max(...y) > ground + 0.05;
        } });
        if (!geometry) return null;
        const back = new THREE.Matrix4().makeRotationY(-solid.heading).multiply(new THREE.Matrix4().makeTranslation(-solid.x, -ground, -solid.z)).multiply(mesh.matrixWorld);
        geometry.applyMatrix4(back);
        return [{ geometry, material: mesh.material, color: null, shadow: mesh.castShadow, back: geometry.userData.back }];
    }

    // One of them, as Wreck has the things a bike runs into: {carGroup, kind, currentSpeed}, or {bikeGroup} for a bike.
    // `at` {x, y, z} its foot and `q` how it stands, `box` {x0, x1, z0, z1, y1} its size about that; `vehicle` the kind of
    // car or bike it is; `settled(x, z, heading)` told where its foot is once it lies still
    class Thing {
        constructor(parent, { name, parts, at, q, box, vehicle = null, settled = null }) {
            const rule = RULE[name] || RULE.pallets, bike = vehicle === 'bike';
            Object.assign(this, { name, rule, settled, currentSpeed: 0, keeps: true, over: null, vehicleKind: bike ? 'bike' : null });
            this.kind = vehicle && CrashPhysics.KINDS[vehicle] ? vehicle : Thing.kindFor(name, rule, box);
            const group = new THREE.Group(), body = this.body = new THREE.Group(), lift = bike ? 0 : STAND_M;
            // (it turns about its own middle, which need not be its foot)
            const middle = this.middle = bike ? new THREE.Vector3() : new THREE.Vector3((box.x0 + box.x1) / 2, 0, (box.z0 + box.z1) / 2);
            group.name = `struck:${name}`;
            group.rotation.order = 'YXZ';
            group.quaternion.copy(q);
            group.position.copy(middle).applyQuaternion(q).add(at);
            group.position.y += lift;
            this.half = { x: (box.x1 - box.x0) / 2, z: (box.z1 - box.z0) / 2 };
            this.lift = lift;
            this.tall = box.y1;
            for (const { geometry, material, color, shadow } of parts) {
                // (an instance of one: the shader it had in the instanced mesh, which is built already)
                const mesh = new THREE.InstancedMesh(geometry, material, 1);
                mesh.setMatrixAt(0, new THREE.Matrix4());
                if (color) mesh.setColorAt(0, color);
                mesh.position.set(-middle.x, -lift, -middle.z);
                mesh.castShadow = shadow; mesh.receiveShadow = true;
                mesh.frustumCulled = false;
                Object.assign(mesh.userData, { single: true, skipCulling: true });
                body.add(mesh);
            }
            group.add(body);
            parent.add(group);
            this[bike ? 'bikeGroup' : 'carGroup'] = this.group = group;
            group.updateMatrixWorld(true);
        }

        // A kind of CrashPhysics as big as its box
        static kindFor(name, rule, box) {
            const length = Math.max(0.2, box.z1 - box.z0), width = Math.max(0.2, box.x1 - box.x0), key = `${name}:${length.toFixed(2)}:${width.toFixed(2)}`;
            const l = length / 2, y = Math.max(0.2, box.y1);
            CrashPhysics.KINDS[key] = CrashPhysics.KINDS[key] || { kg: rule.kg || 300, length, width, stiff: rule.stiff || 300e3, shape: [[1, [[l, -0.3], [l, y], [-l, y], [-l, -0.3]]]] };
            return key;
        }

        // Sent off at (vx, vz) by the hit: no faster than its kind goes, and over if it is a light one. Returns the speed
        sent(vx, vz) {
            const pace = Math.hypot(vx, vz), keep = pace > this.rule.most ? this.rule.most / pace : 1;
            if (this.rule.tips && pace > 0.8 && !this.over) {
                const way = new THREE.Vector3(vx, 0, vz).applyQuaternion(this.group.quaternion.clone().invert()).setY(0).normalize();
                this.over = { way, t: 0, s: Math.sqrt(2 * Math.max(0.3, this.tall) / 9.81) * 1.25 };
            }
            return [vx * keep, vz * keep];
        }

        // Going over, about the foot of the side it is pushed to
        tip(dt) {
            const { over, body } = this;
            if (!over || over.t >= over.s) return;
            over.t = Math.min(over.s, over.t + dt);
            const { way } = over, share = over.t / over.s, far = Math.abs(way.x) * this.half.x + Math.abs(way.z) * this.half.z;
            const foot = new THREE.Vector3(way.x * far, -this.lift, way.z * far);
            body.quaternion.setFromAxisAngle(new THREE.Vector3(way.z, 0, -way.x), REST * share * share);
            body.position.copy(foot).sub(foot.clone().applyQuaternion(body.quaternion));
        }

        // The crash is over: it lies as it is
        rest() {
            this.tip(Infinity);
            this.group.updateMatrixWorld(true);
            const { position: p, rotation } = this.group, off = this.middle.clone().applyQuaternion(this.group.quaternion);
            if (this.settled) this.settled(p.x - off.x, p.z - off.z, rotation.y);
        }

        dispose() {
            if (this.damage) this.damage.undo();
            this.group.removeFromParent();
            for (const mesh of this.body.children) if (mesh.dispose) mesh.dispose();
        }
    }

    const ready = () => typeof THREE !== 'undefined' && typeof CrashPhysics !== 'undefined' && typeof Wreck !== 'undefined' && typeof Damage !== 'undefined';

    // The bike has met `thing`: the crash that follows is with it (Game.beginWreck)
    function meet(thing, vehicle) {
        vehicle.hitVehicle = thing;
        if (vehicle.hitFrom) vehicle.hitFrom(vehicle.position.x - thing.group.position.x, vehicle.position.z - thing.group.position.z);
        return thing;
    }

    // A prop of a merged mesh (one of `meshes`) that a bike rode into: its faces become a thing of their own. `w` its solid,
    // `ground` the land's height there. Null when none of them has it
    function prop(parent, meshes, w, vehicle, ground) {
        if (!ready() || !vehicle.group || w.struck) return null;
        for (const mesh of meshes) {
            const parts = mesh && cut(mesh, w, ground);
            if (!parts) continue;
            parts[0].geometry.computeBoundingBox();
            const tall = parts[0].geometry.boundingBox.max.y, x = w.across / 2, z = w.along / 2;
            w.struck = new Thing(parent, { name: w.label, parts, at: new THREE.Vector3(w.x, ground, w.z), q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), w.heading),
                box: { x0: -x, x1: x, z0: -z, z1: z, y1: tall } });
            w.struck.back = parts[0].back;
            w.ground = ground;
            return meet(w.struck, vehicle);
        }
        return null;
    }

    // A new ride: it stands again where it was
    function mend(w) {
        if (!w.struck) return;
        if (w.struck.back) w.struck.back();
        w.struck.dispose();
        w.struck = null;
    }

    return { RULE, STAND_M, prop, mend, faces, partsOf, cut, Thing, ready, meet };
})();
