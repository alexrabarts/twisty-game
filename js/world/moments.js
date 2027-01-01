// Moments: the cut-away shots of the scene at a leg's end (StopScene). The owner: "go back through the photos and ... see
// if you can incorporate a moment or two into each cinematic cut scene". Once everyone has parked and the view has been
// held, the film cuts to one or two short shots taken from the reference photos of that place (the group before the
// view, the toast at the lunch table, the swan at the lake's edge), and back to the held view for the card. A key or a
// tap skips them with the rest of the scene.
//
//   LIST    by leg: its shots. Data only; a new one needs a row
//   shots   `site`: in the frame of a sight (WorldSights.SITES, the eye and the aim over the ground there), where a rider
//           can stand and a piece can move. `riders`: the player and up to two more, in a clear place by the bikes with the
//           held view behind them. `air`: a helicopter that comes over. `flowers`: low in the grass with the view behind
//   checks  a shot whose place is not here, not clear or not seen through is left out, never drawn wrong
class Moments {
    static get LIST() {
        const selfie = Object.freeze({ kind: 'riders', act: 'selfie', s: 3.6, hfov: 62 });
        const visor = Object.freeze({ kind: 'riders', act: 'visor', s: 3.2, hfov: 34 });
        const stretch = Object.freeze({ kind: 'riders', act: 'stretch', s: 3.4, hfov: 56 });
        const sit = Object.freeze({ kind: 'riders', act: 'sit', s: 3.8, hfov: 60 });
        const look = Object.freeze({ kind: 'riders', act: 'point', s: 3.6, hfov: 60 });
        const flowers = Object.freeze({ kind: 'flowers', s: 3.6, hfov: 52 });
        const air = Object.freeze({ kind: 'air', s: 4.6, hfov: 58 });
        const toast = Object.freeze({ kind: 'site', site: 'innertkirchen', eye: [-2.3, -8.05, 1.72], to: [-2.12, -7.8, 1.7], aim: [-0.45, -6.05, 1.36], hfov: 62, s: 3.8, riders: [[-1.25, -6.15, 'toast'], [0.25, -6.15, 'toast']] });
        const cat = Object.freeze({ kind: 'site', site: 'innertkirchen', eye: [10.75, -8.3, 0.44], to: [10.45, -7.9, 0.36], aim: [9.6, -6.6, 0.2], hfov: 46, s: 3 });
        return Object.freeze({
            'airolo-lookout': [selfie, flowers],
            'gotthard-north': [selfie, flowers],
            tremola: [flowers],
            'lookout-andermatt': [Object.freeze({ kind: 'site', site: 'gardenBeer', eye: [-9.6, 13.7, 1.7], to: [-9.2, 14.1, 1.65], aim: [-6.4, 17, 1.25], hfov: 56, s: 3.8, riders: [[-7.3, 18.3, 'toast'], [-5.4, 18.1, 'toast']] })],
            'andermatt-goeschenen': [stretch, selfie],
            'goeschenen-susten': [visor, selfie],
            'susten-gadmen': [stretch],
            'gadmen-innertkirchen': [toast, cat],
            'scheidegg-innertkirchen': [cat, toast],
            'innertkirchen-iseltwald': [
                Object.freeze({ kind: 'site', site: 'iseltwald', eye: [-0.2, -12.6, 0.7], to: [-0.7, -12.9, 0.62], aim: [-2.2, -17.5, 0.42], hfov: 44, s: 4.4, move: Object.freeze({ piece: 'swan', by: 'glide', mps: 0.28 }) }),
                Object.freeze({ kind: 'site', site: 'iseltwald', eye: [-1.6, -5.2, 1.0], to: [-2.1, -5.0, 0.95], aim: [-4.4, -8.2, 0.45], hfov: 58, s: 3.2 })
            ],
            'iseltwald-lauterbrunnen': [look],
            'lauterbrunnen-grindelwald': [Object.freeze({ kind: 'site', site: 'terraceTable', eye: [-2.4, 3.3, 1.7], to: [-2.0, 3.0, 1.66], aim: [0.1, 0, 1.25], hfov: 60, s: 4, riders: [[1.15, -0.15, 'toast'], [-0.35, -0.95, 'toast']] }), look],
            'grindelwald-scheidegg': [selfie, visor],
            'innertkirchen-guttannen': [stretch],
            'guttannen-grimsel': [look],
            'grimsel-furka': [sit, selfie],
            'furka-hospental': [air],
            'hospental-oberalp': [selfie],
            'oberalp-disentis': [visor],
            'disentis-bunker': [selfie, air]
        });
    }

    // The hands of each act from the shoulder, in shares of the arm's reach: [out, up, ahead] of the left and the right arm
    static hands(act, t, lead = true) {
        const down = [0.16, -0.94, 0.1], swing = Math.sin(t * 5.2);
        if (act === 'selfie') return lead ? { '-1': down, 1: [0.12, 0.3 + 0.015 * swing, 0.94] } : { '-1': [0.34, 0.2, 0.62], 1: [0.3, -0.62, 0.2] };
        if (act === 'toast') {
            const up = Moments.ease(Math.min(1, Math.max(0, (t - 0.5) / 0.9)));
            return { '-1': [0.2, -0.86, 0.2], 1: [-0.05 + 0.2 * (1 - up), -0.5 + 0.62 * up, 0.5 + 0.26 * up] };
        }
        if (act === 'stretch') {
            const up = Moments.ease(Math.min(1, t / 1.3));
            return { '-1': [0.16 + 0.24 * up, -0.94 + 1.82 * up, 0.1 - 0.12 * up], 1: [0.16 + 0.24 * up, -0.94 + 1.82 * up, 0.1 - 0.12 * up] };
        }
        if (act === 'point') return lead ? { '-1': down, 1: [0.68, 0.42 + 0.02 * swing, 0.56] } : { '-1': [0.34, -0.62, 0.06], 1: [0.34, -0.62, 0.06] };
        if (act === 'sit') return { '-1': [0.1, -0.42, 0.72], 1: [0.1, -0.42, 0.72] };
        if (act === 'wave') return { '-1': down, 1: [0.42 + 0.12 * swing, 0.84, 0.1] };
        return { '-1': down, 1: down };
    }

    static ease(t) { return t * t * (3 - 2 * t); }

    // The camera of an eye that looks at a place
    static aim(eye, at, hfov, aspect) {
        const dx = at.x - eye.x, dy = at.y - eye.y, dz = at.z - eye.z;
        return { eye, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)), roll: 0, fov: EndShot.vfovOf(hfov, aspect, 62) };
    }

    constructor(scene, env, group, sights = null) {
        this.scene = scene;
        this.env = env;
        this.group = group;
        this.sights = sights;
        this.queue = (Moments.LIST[(env.config && env.config.id) || ''] || []).slice();
        this.shot = null;
        this.t = 0;
        this.done = false;
    }

    // One frame once the card is due: the shot's camera, or null when there is none left and the scene goes on
    step(dt) {
        if (this.done) return null;
        this.t += dt;
        if (this.shot && this.t >= this.shot.s) this.clear();
        while (!this.shot && this.queue.length) {
            const row = this.queue.shift();
            this.t = 0;
            try {
                this.shot = this[row.kind](row);
            } catch (error) {
                console.warn(`stop scene: the ${row.kind} shot is left out`, error);
                this.clear();
            }
        }
        if (!this.shot) { this.done = true; return null; }
        return this.shot.at(this.t, Math.min(1, this.t / this.shot.s));
    }

    end() {
        this.clear();
        this.done = true;
    }

    clear() {
        const shot = this.shot;
        this.shot = null;
        for (const r of this.moved || []) this.back(r);
        this.moved = [];
        for (const mesh of this.made || []) {
            this.group.remove(mesh);
            mesh.traverse((m) => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); });
        }
        this.made = [];
        if (shot && shot.end) shot.end();
    }

    add(mesh) {
        (this.made = this.made || []).push(mesh);
        this.group.add(mesh);
        return mesh;
    }

    groundY(x, z) {
        const { sights } = this, own = sights && sights.groundAt ? sights.groundAt(x, z) : null, drawn = this.env.ground.groundY(x, z, null);
        return Number.isFinite(drawn) ? drawn : own;
    }

    // ---- the riders ----

    // The riders of the scene who stand beside their bikes, the player's first, then the nearest
    get stood() {
        const { riders, playerIndex } = this.scene, me = riders[playerIndex];
        const far = r => Math.hypot(r.slot.x - me.slot.x, r.slot.z - me.slot.z);
        return [me, ...riders.filter(r => r !== me).sort((a, b) => far(a) - far(b))].filter(r => r && r.stood && r.bike.rider && r.bike.arms && r.bike.legs);
    }

    // A rider to (x, z), turned to `heading`, in an act: its limbs are set by pose() each frame
    move(r, x, z, heading, act, lead = true) {
        const { bike } = r, rider = bike.rider, group = r.player ? bike.group : bike.bikeGroup;
        const limbs = [-1, 1].map(side => ({ side, leg: bike.legs[side], arm: bike.arms[side] }));
        const m = { r, rider, group, limbs, act, lead, x, z, heading, position: rider.position.clone(), quaternion: rider.quaternion.clone(), visor: bike.visor ? { position: bike.visor.position.clone(), rotation: bike.visor.rotation.clone() } : null };
        if (act === 'toast') m.bare = Moments.bare(bike, r.player ? 0 : 1 + this.stood.indexOf(r));
        (this.moved = this.moved || []).push(m);
        this.pose(m, 0);
        return m;
    }

    pose(m, t) {
        const { rider, group, act, r } = m, lean = (r.bike.riderSpec && r.bike.riderSpec.torsoLean) || 0, sits = act === 'sit';
        const y = this.groundY(m.x, m.z);
        group.updateMatrixWorld(true);
        const upright = new THREE.Quaternion().setFromEuler(new THREE.Euler(-lean - (sits ? -0.35 : act === 'stretch' ? 0.12 * Moments.ease(Math.min(1, t / 1.3)) : 0), 0, 0));
        rider.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), m.heading - group.rotation.y).multiply(upright);
        rider.position.copy(group.worldToLocal(new THREE.Vector3(m.x, y, m.z)));
        rider.updateMatrixWorld(true);
        // The body's axes in the rider's own: up is up, ahead the way it faces
        const into = rider.getWorldQuaternion(new THREE.Quaternion()).invert();
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(into), ahead = new THREE.Vector3(Math.sin(m.heading), 0, Math.cos(m.heading)).applyQuaternion(into), out = new THREE.Vector3(1, 0, 0);
        const hands = Moments.hands(act, t, m.lead);
        for (const { side, leg, arm } of m.limbs) {
            const foot = leg.root.clone().addScaledVector(out, side * (sits ? 0.1 : 0.03));
            if (sits) foot.addScaledVector(up, -0.16).addScaledVector(ahead, leg.reach * 0.62); else foot.addScaledVector(up, -leg.reach * 0.97);
            leg.place(foot, null);
            const [o, u, a] = hands[side];
            m[side] = arm.root.clone().addScaledVector(out, side * o * arm.reach).addScaledVector(up, u * arm.reach).addScaledVector(ahead, a * arm.reach);
            arm.place(m[side], null);
        }
        // The hips over the place, the boots on the ground (seated: the hips on it)
        const world = p => rider.localToWorld(p.clone()), legs = r.bike.legs, hips = world(legs[-1].root).add(world(legs[1].root)).multiplyScalar(0.5);
        const low = sits ? hips.y - 0.14 : world(legs[-1].at()).y;
        const to = new THREE.Vector3(2 * m.x - hips.x, rider.getWorldPosition(new THREE.Vector3()).y + y + 0.03 - low, 2 * m.z - hips.z);
        rider.position.copy(group.worldToLocal(to));
        rider.updateMatrixWorld(true);
    }

    hand(m, side = 1) { return m.rider.localToWorld(m[side].clone()); }

    // The helmet off, for a drink: its parts taken out and a bare head in their place
    // (hidden, a level of detail that faded in turned them on again). Returns what puts it back on
    static bare(bike, k) {
        const { helmet } = bike;
        if (!helmet || !helmet.children.length) return null;
        const worn = [...helmet.children], head = RiderDetail.head([0x3a2c20, 0x1d1815, 0x5b4630, 0x6d6a66][Math.max(0, k) % 4]);
        for (const o of worn) helmet.remove(o);
        helmet.add(head);
        // (the stripes and bands that share a material with the clothes are drawn with them: those faces are left out)
        const cut = [], into = new THREE.Matrix4(), at = new THREE.Vector3(), rim = 0.2;
        helmet.updateWorldMatrix(true, false);
        bike.rider.traverse((o) => {
            if (!o.isMesh) return;
            for (let q = o; q && q !== bike.rider; q = q.parent) if (q === helmet) return;
            const g = o.geometry, p = g.attributes.position, index = g.index, n = index ? index.count : p.count, kept = [];
            o.updateWorldMatrix(true, false);
            into.copy(helmet.matrixWorld).invert().multiply(o.matrixWorld);
            for (let i = 0; i < n; i += 3) {
                const ids = [0, 1, 2].map(k => (index ? index.getX(i + k) : i + k));
                if (!ids.every(k => at.fromBufferAttribute(p, k).applyMatrix4(into).length() < rim && at.y > -0.15)) kept.push(...ids);
            }
            if (kept.length === n || g.groups.length) return;
            const less = new THREE.BufferGeometry();
            for (const key of Object.keys(g.attributes)) less.setAttribute(key, g.attributes[key]);
            less.userData = g.userData;
            less.setIndex(kept);
            o.geometry = less;
            cut.push([o, g]);
        });
        return () => {
            helmet.remove(head);
            for (const o of worn) helmet.add(o);
            for (const [o, g] of cut) o.geometry = g;
        };
    }

    // Back beside the bike as StopScene.stand left it
    back(m) {
        const { rider, r } = m, { bike } = r;
        if (m.bare) m.bare();
        rider.position.copy(m.position);
        rider.quaternion.copy(m.quaternion);
        if (m.visor && bike.visor) { bike.visor.position.copy(m.visor.position); bike.visor.rotation.copy(m.visor.rotation); }
        if (r.stood) StopScene.hang(bike);
    }

    // A clear place by the bikes with the held view behind it: {x, z} and the way the camera looks {x, z}, or null. Clear:
    // level with the bikes, nothing solid, no bay of the group, and seen from `backM` before it
    place(backM, up, fits = null) {
        const { hold, riders } = this.scene, bays = riders.map(r => r.slot), env = this.env, n = bays.length;
        const mid = { x: bays.reduce((s, b) => s + b.x, 0) / n, z: bays.reduce((s, b) => s + b.z, 0) / n }, y0 = this.groundY(mid.x, mid.z), props = env.scenery && env.scenery.props;
        const solid = (x, z) => (props && props.at && props.at(x, z, 0.35)) || (env.scenery && env.scenery.houseAt && env.scenery.houseAt(x, z, 0.35));
        for (const turn of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.5, -1.5, 2, -2, 2.6, -2.6, 3.1]) {
            const yaw = hold.yaw + turn, dir = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
            for (const off of [-2.6, -3.6, -4.8, 3, 4.2, -6.2, 5.6, -8, -10]) {
                const at = { x: mid.x + dir.x * off, z: mid.z + dir.z * off }, eye = { x: at.x - dir.x * backM, z: at.z - dir.z * backM };
                const spots = [at, eye, { x: at.x - dir.z * 0.8, z: at.z + dir.x * 0.8 }, { x: at.x + dir.z * 0.8, z: at.z - dir.x * 0.8 }];
                if (spots.some((p) => {
                    const y = this.groundY(p.x, p.z);
                    return !Number.isFinite(y) || Math.abs(y - y0) > 0.6 || solid(p.x, p.z) || bays.some(b => Math.hypot(b.x - p.x, b.z - p.z) < 1.35);
                })) continue;
                const y = this.groundY(at.x, at.z), from = { ...eye, y: this.groundY(eye.x, eye.z) + up };
                const past = { x: at.x + dir.x * 14, y: y + 1.6, z: at.z + dir.z * 14 };
                const near = StopScene.facesNear((x, z, reach) => env.cameraFaces(x, z, reach), at.x, at.z, 18);
                if (EndShot.faceShare(near, from, past, 0) < 1 || (fits && !fits(at, dir))) continue;
                return { at, dir, yaw };
            }
        }
        return null;
    }

    riders(row) {
        const { act } = row, who = this.stood.slice(0, act === 'visor' || act === 'stretch' ? 1 : act === 'selfie' ? 3 : 2);
        if (!who.length) return null;
        const aspect = this.scene.aspect, backM = act === 'visor' ? 1.5 : act === 'selfie' ? 1.9 : 3.4;
        const spot = this.place(backM, 1.5);
        if (!spot) return null;
        const { at, dir, yaw } = spot, side = { x: -dir.z, z: dir.x }, face = Math.atan2(-dir.x, -dir.z), view = Math.atan2(dir.x, dir.z);
        const put = (ahead, across) => [at.x + dir.x * ahead + side.x * across, at.z + dir.z * ahead + side.z * across];
        const rows = {
            // (the one who takes it is nearest, an arm out to the lens)
            selfie: [[...put(-0.35, 0.42), face + 0.12], [...put(0.2, -0.32), face - 0.1], [...put(0.55, 0.05), face]],
            visor: [[...put(0, 0), face + 1.05]],
            stretch: [[...put(0, 0.2), view + 0.5]],
            sit: [[...put(0, 0.75), view + 0.55], [...put(0.5, -0.75), view - 0.45]],
            point: [[...put(0, 0.45), view + 0.25], [...put(0.15, -0.55), view - 0.2]]
        }[act];
        const all = who.map((r, k) => this.move(r, rows[k][0], rows[k][1], rows[k][2], act === 'sit' && k > 0 ? 'stand' : act, k === 0));
        const y = this.groundY(at.x, at.z), height = { visor: 1.52, selfie: 1.62, sit: 0.95, stretch: 1.25, point: 1.6 }[act], look = { visor: 1.52, selfie: 1.5, sit: 0.75, stretch: 1.35, point: 1.55 }[act];
        const { visor } = all[0], open = visor && all[0].r.bike.visor;
        return {
            s: row.s,
            at: (t, share) => {
                for (const m of all) this.pose(m, t);
                // (the visor goes up in the shot)
                if (act === 'visor' && open) {
                    const shut = 1 - Moments.ease(Math.min(1, Math.max(0, (t - 0.7) / 0.7)));
                    open.rotation.x = visor.rotation.x + StopScene.VISOR_UP * shut;
                    open.position.set(visor.position.x, visor.position.y - 0.05 * shut, visor.position.z + 0.02 * shut);
                }
                const drift = (share - 0.5) * (act === 'visor' ? 0.12 : 0.35), eyeY = this.groundY(at.x - dir.x * backM, at.z - dir.z * backM) + height;
                const eye = { x: at.x - dir.x * backM + side.x * drift, y: eyeY, z: at.z - dir.z * backM + side.z * drift };
                return Moments.aim(eye, { x: at.x, y: y + look, z: at.z }, row.hfov, aspect);
            },
            yaw
        };
    }

    // ---- a sight's place ----

    site(row) {
        const site = WorldSights.SITES[row.site], { sights } = this;
        const group = site && sights ? sights.groups[sights.sites.findIndex(q => q.x === site.x && q.z === site.z && q.asset === site.asset)] : null, aspect = this.scene.aspect;
        if (!group) return null;
        const put = ([x, z, up]) => { const p = WorldSights.at(site, x, z), y = this.groundY(p.x, p.z); return { ...p, y: y + up, ground: y }; };
        const from = put(row.eye), to = put(row.to || row.eye), at = put(row.aim);
        if (![from, to, at].every(p => Number.isFinite(p.y))) return null;
        const all = (row.riders || []).map(([x, z, act], k) => {
            const r = this.stood[k], p = WorldSights.at(site, x, z);
            // (at a table: turned to the shot's middle, with a glass)
            return r ? this.move(r, p.x, p.z, Math.atan2(at.x + (from.x - at.x) * 0.3 - p.x, at.z + (from.z - at.z) * 0.3 - p.z), act, k === 0) : null;
        }).filter(Boolean);
        if (row.riders && !all.length) return null;
        const glasses = all.filter(m => m.act === 'toast').map(m => [m, this.add(Moments.glass())]);
        const piece = row.move ? this.piece(group, row.move) : null;
        return {
            s: row.s,
            at: (t, share) => {
                const k = Moments.ease(share), eye = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z: from.z + (to.z - from.z) * k };
                for (const m of all) this.pose(m, t);
                for (const [m, glass] of glasses) glass.position.copy(this.hand(m)).y -= 0.03;
                const by = piece ? piece.at(t) : null;
                return Moments.aim(eye, by ? { x: at.x + by.x, y: at.y, z: at.z + by.z } : at, row.hfov, aspect);
            },
            end: () => { if (piece) piece.end(); }
        };
    }

    // A piece of the sight that moves in the shot: its instances shifted along the way it faces, with the water's lift
    piece(group, { piece, mps }) {
        const meshes = group.children.filter(m => m.name === `sight:${piece}` && m.isInstancedMesh);
        if (!meshes.length) return null;
        const own = meshes.map((mesh) => { const kept = new THREE.Matrix4(); mesh.getMatrixAt(0, kept); return { mesh, kept }; });
        const ahead = new THREE.Vector3().setFromMatrixColumn(own[0].kept, 2).setY(0).normalize(), now = new THREE.Matrix4();
        const write = (x, y, z) => { for (const { mesh, kept } of own) { now.copy(kept); now.elements[12] += x; now.elements[13] += y; now.elements[14] += z; mesh.setMatrixAt(0, now); mesh.instanceMatrix.needsUpdate = true; } };
        return {
            at: (t) => {
                const m = (t - 2.2) * mps, by = { x: ahead.x * m, z: ahead.z * m };
                write(by.x, 0.012 * Math.sin(t * 2.1), by.z);
                return { x: by.x * 0.7, z: by.z * 0.7 };
            },
            end: () => write(0, 0, 0)
        };
    }

    // A glass of beer in the hand
    static glass() {
        const group = new THREE.Group(), part = (geometry, color, y, extra = {}) => {
            const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color, ...extra }));
            mesh.position.y = y;
            group.add(mesh);
        };
        part(new THREE.CylinderGeometry(0.038, 0.03, 0.15, 14), 0xd98e1f, 0.06, { emissive: 0x5a3200 });
        part(new THREE.CylinderGeometry(0.04, 0.038, 0.035, 14), 0xfbf6e8, 0.152);
        part(new THREE.CylinderGeometry(0.034, 0.036, 0.014, 14), 0xcfd6d8, -0.02);
        group.name = 'moment-glass';
        return group;
    }

    // ---- the flowers ----

    // Low among hawkbits at the edge of the stop, the held view behind them
    flowers(row) {
        const { hold } = this.scene, dir = { x: -Math.sin(hold.yaw), z: -Math.cos(hold.yaw) }, side = { x: -dir.z, z: dir.x }, slot = this.stood[0].slot, area = (this.env.stopAreas || []).find(a => a.edgeDistance(slot.x, slot.z) < 1);
        // (from the player's bay on toward the view, to the land past the stop's edge)
        let x = slot.x, z = slot.z, m = 0;
        // (and off any other asphalt, where no flower grows: a place with none within 60 m has no such shot)
        const hard = () => (area && area.edgeDistance(x, z) < 0.8) || (this.env.pavedAt && this.env.pavedAt(x, z, this.groundY(x, z))) || (this.env.ground.sideRoadY && Number.isFinite(this.env.ground.sideRoadY(x, z, 2) ?? NaN));
        while (m < 60 && hard()) { m += 0.5; x += dir.x * 0.5; z += dir.z * 0.5; }
        if (m >= 60) return null;
        const y = this.groundY(x, z), far = this.groundY(x + dir.x * 2, z + dir.z * 2);
        if (!Number.isFinite(y) || !Number.isFinite(far) || far > y + 0.5) return null;
        const near = StopScene.facesNear((a, b, reach) => this.env.cameraFaces(a, b, reach), x, z, 24);
        if (EndShot.faceShare(near, { x, y: y + 0.6, z }, { x: x + dir.x * 20, y: y + 1.4, z: z + dir.z * 20 }, 0) < 1) return null;
        const bunch = this.add(Moments.bunch()), eyeY = y + 0.62, aspect = this.scene.aspect, pitch = Math.max(-0.1, Math.min(0.12, hold.pitch));
        bunch.position.set(x + dir.x * 0.95, eyeY - 0.06, z + dir.z * 0.95);
        bunch.rotation.y = hold.yaw;
        return {
            s: row.s,
            at: (t, share) => {
                bunch.children.forEach((stem, k) => { stem.rotation.z = 0.05 * Math.sin(t * 1.7 + k * 1.3); stem.rotation.x = 0.03 * Math.sin(t * 1.3 + k * 2.1); });
                const d = (share - 0.5) * 0.16;
                return { eye: { x: x + side.x * d, y: eyeY, z: z + side.z * d }, yaw: hold.yaw, pitch, roll: 0, fov: EndShot.vfovOf(row.hfov, aspect, 58) };
            }
        };
    }

    // Seven flowers on their stems, heads round the lens's height, turned to the light and a little to the camera (+z)
    static bunch() {
        const group = new THREE.Group(), petal = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: 0x3a2a00 }), green = new THREE.MeshLambertMaterial({ color: 0x5c7a2c, side: THREE.DoubleSide });
        group.name = 'moment-flowers';
        const pos = [], col = [];
        // (two rings of narrow petals with a notched end, and the middle's short ones, darker)
        for (const [n, r, w, lift, tone] of [[21, 1, 0.13, 0.05, [1, 0.8, 0.06]], [17, 0.74, 0.12, 0.16, [1, 0.72, 0.03]], [11, 0.42, 0.1, 0.22, [0.95, 0.55, 0.02]]]) for (let k = 0; k < n; k++) {
            const a = (k + 0.31 * r) / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), long = r * (0.92 + 0.08 * Math.sin(k * 7.1));
            const at = (d, across, up) => [c * d - s * across, s * d + c * across, up];
            const [p, q, u, v] = [at(0.06, 0, 0.05), at(long * 0.6, w, lift), at(long * 0.6, -w, lift), at(long, 0, lift * 0.5)];
            pos.push(...p, ...q, ...u, ...q, ...v, ...u);
            for (let i = 0; i < 6; i++) col.push(...tone.map(value => value * (i === 0 ? 0.72 : 1)));
        }
        const head = new THREE.BufferGeometry();
        head.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        head.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        head.computeVertexNormals();
        for (const [x, y, z, size, tip] of [[-0.3, -0.03, 0.05, 0.034, 0.7], [-0.17, -0.1, 0.2, 0.036, 0.5], [0.06, -0.12, 0.12, 0.034, 0.75], [0.24, 0.0, 0.02, 0.03, 0.8], [0.36, -0.09, 0.2, 0.036, 0.6], [-0.42, -0.13, -0.2, 0.03, 0.9], [0.14, -0.02, -0.3, 0.027, 0.9]]) {
            const stem = new THREE.Group(), bloom = new THREE.Mesh(head, petal), stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.003, 0.6, 5), green), cup = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.02, 7), green);
            stem.position.set(x, y - 0.6, z);
            stalk.position.y = 0.3;
            cup.position.y = 0.595;
            cup.rotation.x = Math.PI;
            bloom.position.y = 0.604;
            bloom.scale.setScalar(size);
            bloom.rotation.set(-tip, 0, x * 0.8);
            stem.add(stalk, cup, bloom);
            group.add(stem);
        }
        return group;
    }

    // ---- the helicopter ----

    // It comes over the bikes from behind the held view's left and goes up the valley, the riders' heads low in the picture
    air(row) {
        const path = (at, dir, y, share) => ({ x: at.x + dir.x * (30 + 34 * share) - dir.z * (-34 + 62 * share), y: y + 15 + 7 * share, z: at.z + dir.z * (30 + 34 * share) + dir.x * (-34 + 62 * share) });
        // (over land that leaves it room: at the bunker the held view looks into the hillside)
        const spot = this.place(5.2, 1.4, (at, dir) => {
            const y = this.groundY(at.x, at.z);
            for (let share = 0; share <= 1; share += 0.1) {
                const p = path(at, dir, y, share), land = this.groundY(p.x, p.z);
                if (Number.isFinite(land) && land > p.y - 5) return false;
            }
            return true;
        });
        if (!spot) return null;
        const { at, dir } = spot, side = { x: -dir.z, z: dir.x }, view = Math.atan2(dir.x, dir.z), who = this.stood.slice(0, 2), y = this.groundY(at.x, at.z), aspect = this.scene.aspect;
        const all = who.map((r, k) => this.move(r, at.x + side.x * (k ? -0.7 : 0.7), at.z + side.z * (k ? -0.7 : 0.7), view + (k ? -0.15 : 0.1), k ? 'point' : 'wave', true));
        const craft = this.add(Moments.helicopter()), rotor = craft.getObjectByName('rotor'), tail = craft.getObjectByName('tail');
        const eye = { x: at.x - dir.x * 5.2, y: this.groundY(at.x - dir.x * 5.2, at.z - dir.z * 5.2) + 1.25, z: at.z - dir.z * 5.2 };
        return {
            s: row.s,
            at: (t, share) => {
                for (const m of all) this.pose(m, t);
                const p = path(at, dir, y, share), q = path(at, dir, y, share + 0.01);
                craft.position.set(p.x, p.y + 0.3 * Math.sin(t * 1.4), p.z);
                craft.rotation.set(0.12, Math.atan2(q.x - p.x, q.z - p.z), -0.1, 'YXZ');
                rotor.rotation.y = t * 38;
                tail.rotation.x = t * 60;
                const cam = Moments.aim(eye, { x: at.x + dir.x * 12 + (p.x - at.x) * 0.12, y: y + 4.6, z: at.z + dir.z * 12 + (p.z - at.z) * 0.12 }, row.hfov, aspect);
                return cam;
            }
        };
    }

    // A light mountain helicopter, its nose to +z: red over white, no name on it. The blades turn as thin arms with a
    // faint disc
    static helicopter() {
        const craft = new THREE.Group(), red = new THREE.MeshPhongMaterial({ color: 0xc0202a, shininess: 60 }), white = new THREE.MeshPhongMaterial({ color: 0xeef0f0, shininess: 60 }), glass = new THREE.MeshPhongMaterial({ color: 0x1c2830, shininess: 120 }), dark = new THREE.MeshLambertMaterial({ color: 0x26282b });
        craft.name = 'moment-helicopter';
        const put = (geometry, material, x, y, z, scale = null, turn = null, into = craft) => {
            const mesh = new THREE.Mesh(geometry, material);
            mesh.position.set(x, y, z);
            if (scale) mesh.scale.set(...scale);
            if (turn) mesh.rotation.set(...turn);
            mesh.castShadow = true;
            into.add(mesh);
            return mesh;
        };
        const ball = new THREE.SphereGeometry(1, 20, 14);
        put(ball, red, 0, 0.1, -0.2, [0.86, 0.92, 1.75]);
        put(ball, glass, 0, 0.16, 0.75, [0.8, 0.8, 1.12]);
        put(ball, white, 0, -0.32, 0.15, [0.8, 0.55, 1.85]);
        put(ball, red, 0, 0.95, -0.55, [0.46, 0.36, 1.05]);
        put(new THREE.CylinderGeometry(0.11, 0.3, 5, 12), red, 0, 0.5, -4, null, [Math.PI / 2 * -1, 0, 0]);
        put(new THREE.BoxGeometry(0.07, 1.5, 0.62), red, 0, 0.95, -6.5, null, [-0.5, 0, 0]);
        put(new THREE.BoxGeometry(1.7, 0.05, 0.42), white, 0, 0.52, -5.4);
        for (const side of [-1, 1]) {
            put(new THREE.CylinderGeometry(0.045, 0.045, 3.4, 8), dark, side * 0.95, -1.28, 0.2, null, [Math.PI / 2, 0, 0]);
            for (const z of [0.9, -0.6]) put(new THREE.CylinderGeometry(0.04, 0.04, 0.95, 6), dark, side * 0.74, -0.88, z, null, [0, 0, side * 0.5]);
        }
        put(new THREE.CylinderGeometry(0.07, 0.09, 0.5, 8), dark, 0, 1.4, -0.45);
        const rotor = new THREE.Group(), tail = new THREE.Group(), blur = new THREE.MeshBasicMaterial({ color: 0x30343a, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false });
        rotor.name = 'rotor';
        rotor.position.set(0, 1.66, -0.45);
        for (let k = 0; k < 3; k++) put(new THREE.BoxGeometry(5, 0.03, 0.2), dark, 2.5 * Math.cos(k * 2.0944), 0, -2.5 * Math.sin(k * 2.0944), null, [0, k * 2.0944, 0], rotor);
        put(new THREE.CircleGeometry(5, 40), blur, 0, 0.01, 0, null, [Math.PI / 2, 0, 0], rotor).castShadow = false;
        tail.name = 'tail';
        tail.position.set(0.16, 0.7, -6.3);
        for (let k = 0; k < 2; k++) put(new THREE.BoxGeometry(0.03, 1.7, 0.1), dark, 0, 0, 0, null, [k * Math.PI / 2, 0, 0], tail);
        craft.add(rotor, tail);
        return craft;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { Moments };
