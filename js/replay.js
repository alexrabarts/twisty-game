// The replay of a crash or a big jump (Game.openReplay; .agent/system/ui.md, "The replay"). ReplayTape writes down where
// every mesh that moves stood in each drawn frame, always for the last moments of the ride and on through a crash or a
// flight; Replay shows it again with copies of those meshes, which share the shapes (bent and cracked as they were) and
// the materials, while the ride is paused; ReplayView is the camera of the one who watches: a drag turns it round the
// rider, the wheel or two fingers bring it nearer.
class ReplayTape {
    static get RULE() {
        return {
            // So much of the ride before it is kept (s, the world's time), and so much after a jump's landing
            beforeS: 1.6, afterS: 1.2,
            // No two frames nearer than this (s): in slow motion a frame is a few milliseconds
            stepS: 1 / 90,
            // The longest one (s), and how many are kept
            mostS: 20, keeps: 3,
            // Traffic nearer than this (m) is in it
            nearM: 45,
            // What bends as it moves (the people in a car, splinters) is written down no more often than this (s)
            shapeS: 1 / 30,
            // The bike further than this from one frame to the next (m) was put somewhere else
            cutM: 9
        };
    }

    constructor() {
        Object.assign(this, { t: 0, last: -1, ring: [], pool: [], take: null, takes: [], known: new WeakMap() });
    }

    clear() {
        this.ring.length = 0;
        this.take = null;
        this.takes.length = 0;
        this.known = new WeakMap();
    }

    // One drawn frame, `dt` of the world's time after the last: after the drawing, when every matrix is this frame's.
    // `what` {kind (null, 'jump' or 'crash'), roots: [{object, stays}], camera, bike, rider, other}. Returns a take that
    // has just come to its end, else null
    frame(dt, what) {
        const R = ReplayTape.RULE, { bike } = what;
        let done = null;
        this.t += dt;
        const was = this.take ? this.take.frames[this.take.frames.length - 1] : this.ring[this.ring.length - 1];
        if (was && Math.hypot(bike.x - was.bike[0], bike.y - was.bike[1], bike.z - was.bike[2]) > R.cutM) { done = this.finish(); this.drop(this.ring.length); }
        if (this.take && this.take.kind === 'crash' && what.kind !== 'crash') { done = this.finish(); this.drop(this.ring.length); }
        if (what.kind && !this.take && !done) this.take = { kind: what.kind, mark: this.t, until: Infinity, frames: this.ring.splice(0) };
        const { take } = this;
        if (take) {
            // (a jump that ends in a crash is one film)
            if (what.kind === 'crash' && take.kind === 'jump') Object.assign(take, { kind: 'crash', mark: this.t, until: Infinity });
            if (!what.kind && take.until === Infinity) take.until = this.t + R.afterS;
            if (what.kind) take.until = Infinity;
            if (this.t > take.until) return this.finish();
            if (this.t - take.frames[0]?.t > R.mostS) return null;
        }
        if (this.t - this.last < R.stepS && (take ? take.frames : this.ring).length) return done;
        this.last = this.t;
        (take ? take.frames : this.ring).push(this.write(what));
        if (!take) {
            let old = 0;
            while (old < this.ring.length - 1 && this.ring[old + 1].t < this.t - R.beforeS) old++;
            this.drop(old);
        }
        return done;
    }

    drop(count) {
        for (const frame of this.ring.splice(0, count)) if (this.pool.length < 8) this.pool.push(frame);
    }

    write({ roots, camera, bike, rider, other }) {
        const f = this.pool.pop() || { t: 0, count: 0, slots: [], m: new Float32Array(12 * 256), camera: new Float32Array(8), bike: new Float32Array(3), rider: new Float32Array(3), other: new Float32Array(3) };
        f.t = this.t;
        f.count = 0;
        for (const { object, stays = false } of roots) this.walk(f, object, stays);
        f.slots.length = f.count;
        const { position: p, quaternion: q } = camera;
        f.camera.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w, camera.fov]);
        f.bike.set([bike.x, bike.y, bike.z]);
        f.rider.set([rider.x, rider.y, rider.z]);
        f.other.set(other ? [other.x, other.y, other.z] : [NaN, NaN, NaN]);
        return f;
    }

    walk(f, o, stays) {
        if (o.isMesh || o.isLine) this.mesh(f, o, stays);
        // (of a thing with levels the nearest: the one who watches may come close)
        if (o.isLOD) { if (o.children[0]) this.walk(f, o.children[0], stays); return; }
        for (const child of o.children) if (child.visible) this.walk(f, child, stays);
    }

    mesh(f, mesh, stays) {
        const { geometry } = mesh, at = geometry && geometry.attributes.position;
        if (!at) return;
        let slot = this.known.get(mesh);
        if (!slot) this.known.set(mesh, slot = { mesh, stays, material: mesh.material, shapes: [], bends: [], poses: [], version: at.version, bentAt: -1 });
        if (stays) slot.stays = true;
        slot.material = mesh.material;
        const { shapes, bends } = slot, oldest = this.take ? this.take.frames[0]?.t ?? this.t : this.ring[0]?.t ?? this.t;
        if (!shapes.length || shapes[shapes.length - 1].geometry !== geometry) { shapes.push({ t: this.t, geometry }); slot.version = at.version; }
        while (!this.take && shapes.length > 1 && shapes[1].t < oldest) shapes.shift();
        if (at.version !== undefined && (at.version !== slot.version || (at.usage === THREE.DynamicDrawUsage && !bends.length)) && this.t - slot.bentAt >= (mesh.isLine ? 0 : ReplayTape.RULE.shapeS)) {
            slot.version = at.version;
            slot.bentAt = this.t;
            bends.push({ t: this.t, list: at.array.slice(), normal: geometry.attributes.normal && geometry.attributes.normal.array.slice() });
            while (!this.take && bends.length > 1 && bends[1].t < oldest) bends.shift();
        }
        // (a skin over joints is drawn by them)
        if (mesh.isSkinnedMesh) {
            const { poses } = slot, { bones } = mesh.skeleton, m = new Float32Array(bones.length * 12);
            bones.forEach(({ matrixWorld: { elements: e } }, i) => { for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) m[i * 12 + c * 3 + r] = e[c * 4 + r]; });
            poses.push({ t: this.t, m });
            while (!this.take && poses.length > 1 && poses[1].t < oldest) poses.shift();
        }
        if ((f.count + 1) * 12 > f.m.length) { const more = new Float32Array(f.m.length * 2); more.set(f.m); f.m = more; }
        const e = mesh.matrixWorld.elements, k = f.count * 12;
        for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) f.m[k + c * 3 + r] = e[c * 4 + r];
        f.slots[f.count++] = slot;
    }

    // The film that runs comes to its end here. Returns it, or null when there is none worth a look
    finish() {
        const { take } = this;
        this.take = null;
        if (!take || take.frames.length < 8) return null;
        // (its room in memory is what it needs)
        for (const f of take.frames) if (f.m.length > f.count * 12) f.m = f.m.slice(0, f.count * 12);
        // The shapes a mesh had in it: the tape goes on writing after it
        take.shapes = new Map();
        for (const f of take.frames) for (const slot of f.slots) if (!take.shapes.has(slot)) take.shapes.set(slot, { shapes: slot.shapes.slice(), bends: slot.bends.slice(), poses: slot.poses.slice() });
        for (const slot of take.shapes.keys()) { slot.bends = slot.bends.slice(-1); slot.poses = slot.poses.slice(-1); }
        this.takes.push(take);
        if (this.takes.length > ReplayTape.RULE.keeps) this.takes.shift();
        return take;
    }
}

class Replay {
    // A file name for a saved GIF: the time only (no place names)
    static fileName(date) {
        const pad = n => String(n).padStart(2, '0');
        return `twisty-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}.gif`;
    }

    constructor(take) {
        this.take = take;
        this.group = new THREE.Group();
        this.group.name = 'replay';
        this.start = take.frames[0].t;
        this.length = take.frames[take.frames.length - 1].t - this.start;
        this.mark = take.mark - this.start;
        this.at = 0;
        this.pose = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), fov: 60 };
        this.bike = new THREE.Vector3();
        this.rider = new THREE.Vector3();
        this.other = new THREE.Vector3();
        this.hasOther = take.frames.some(f => Number.isFinite(f.other[0]));
        this.parts = new Map();
        for (const [slot, { shapes, bends, poses }] of take.shapes) this.parts.set(slot, this.part(slot, shapes, bends, poses));
        for (const f of take.frames) {
            f.where = new Map();
            for (let i = 0; i < f.count; i++) {
                f.where.set(f.slots[i], i);
                const part = this.parts.get(f.slots[i]);
                if (part.first === undefined) part.first = f.t;
            }
        }
    }

    // A copy that draws as the mesh does, its place written by hand
    part(slot, shapes, bends, poses = []) {
        const { mesh: from, material } = slot;
        let geometry = shapes[0].geometry, own = null;
        if (bends.length) {
            own = geometry = shapes[shapes.length - 1].geometry.clone();
            for (const name of ['position', 'normal']) if (own.attributes[name]) own.attributes[name].setUsage(THREE.DynamicDrawUsage);
        }
        const mesh = from.isSkinnedMesh ? new THREE.SkinnedMesh(geometry, material) : from.isInstancedMesh ? new THREE.InstancedMesh(geometry, material, from.count) : from.isLineSegments ? new THREE.LineSegments(geometry, material) : from.isLine ? new THREE.Line(geometry, material) : new THREE.Mesh(geometry, material);
        if (from.isInstancedMesh) { mesh.instanceMatrix = from.instanceMatrix; mesh.instanceColor = from.instanceColor; }
        if (from.isSkinnedMesh) {
            const bones = from.skeleton.bones.map(() => { const bone = new THREE.Bone(); bone.matrixAutoUpdate = bone.matrixWorldAutoUpdate = false; return bone; });
            mesh.bindMode = from.bindMode;
            mesh.bind(new THREE.Skeleton(bones, from.skeleton.boneInverses.map(m => m.clone())), from.bindMatrix);
        }
        for (const key of ['castShadow', 'receiveShadow', 'renderOrder', 'customDepthMaterial']) if (from[key] !== undefined) mesh[key] = from[key];
        mesh.layers.mask = from.layers.mask;
        mesh.name = from.name;
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false;
        this.group.add(mesh);
        return { mesh, shapes, bends, poses, own, stays: slot.stays, first: undefined };
    }

    // The film at `at` seconds from its start
    show(at) {
        this.at = Math.max(0, Math.min(this.length, at));
        const { frames } = this.take, t = this.start + this.at;
        let lo = 0, hi = frames.length - 1;
        while (hi - lo > 1) { const mid = lo + hi >> 1; if (frames[mid].t <= t) lo = mid; else hi = mid; }
        const a = frames[lo], b = frames[hi], k = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 0;
        for (const [slot, part] of this.parts) {
            const { mesh, shapes, bends, own } = part;
            let i = a.where.get(slot), j = b.where.get(slot), from = a;
            // (what stood by the road stood there before it was hit too)
            if (i === undefined && part.stays && t < part.first) { from = frames.find(f => f.t === part.first); i = from.where.get(slot); j = undefined; }
            mesh.visible = i !== undefined;
            if (!mesh.visible) continue;
            Replay.between(mesh.matrixWorld.elements, from.m, i * 12, j === undefined ? null : b.m, j * 12, k);
            if (part.poses.length) {
                let n = 0;
                while (n < part.poses.length - 1 && part.poses[n + 1].t <= t) n++;
                const now = part.poses[n], next = part.poses[n + 1], share = next ? Math.max(0, Math.min(1, (t - now.t) / Math.max(1e-6, next.t - now.t))) : 0;
                mesh.skeleton.bones.forEach((bone, at) => Replay.between(bone.matrixWorld.elements, now.m, at * 12, next ? next.m : null, at * 12, share));
            }
            if (own) {
                let n = 0;
                while (n < bends.length - 1 && bends[n + 1].t <= t) n++;
                if (part.bent !== n) {
                    part.bent = n;
                    const { position, normal } = own.attributes, { list, normal: way } = bends[n];
                    if (list.length === position.array.length) { position.array.set(list); position.needsUpdate = true; }
                    if (way && normal && way.length === normal.array.length) { normal.array.set(way); normal.needsUpdate = true; }
                }
            } else {
                let n = 0;
                while (n < shapes.length - 1 && shapes[n + 1].t <= t) n++;
                if (mesh.geometry !== shapes[n].geometry) mesh.geometry = shapes[n].geometry;
            }
        }
        const mix = (out, name) => out.fromArray(a[name]).lerp(Replay.V.fromArray(b[name]), k);
        mix(this.bike, 'bike');
        mix(this.rider, 'rider');
        if (Number.isFinite(a.other[0]) && Number.isFinite(b.other[0])) mix(this.other, 'other');
        else { const seen = frames.find(f => Number.isFinite(f.other[0]) && f.t >= t) || frames.filter(f => Number.isFinite(f.other[0])).pop(); if (seen) this.other.fromArray(seen.other); }
        this.pose.position.fromArray(a.camera).lerp(Replay.V.fromArray(b.camera), k);
        this.pose.quaternion.fromArray(a.camera, 3).slerp(Replay.Q.fromArray(b.camera, 3), k);
        this.pose.fov = a.camera[7] + (b.camera[7] - a.camera[7]) * k;
    }

    // A place between two frames: each axis turned on and as long as it was (a wheel mixed straight would shrink)
    static between(out, a, i, b, j, k) {
        for (let c = 0; c < 4; c++) {
            const p = i + c * 3, q = j + c * 3;
            let x = a[p], y = a[p + 1], z = a[p + 2];
            if (b && Math.abs(b[j + 9] - a[i + 9]) + Math.abs(b[j + 11] - a[i + 11]) < 8) {
                const X = x + (b[q] - x) * k, Y = y + (b[q + 1] - y) * k, Z = z + (b[q + 2] - z) * k;
                if (c < 3) {
                    const was = Math.hypot(x, y, z), now = Math.hypot(X, Y, Z), s = now > was * 1e-3 ? was / now : 1;
                    x = X * s; y = Y * s; z = Z * s;
                } else { x = X; y = Y; z = Z; }
            }
            out[c * 4] = x; out[c * 4 + 1] = y; out[c * 4 + 2] = z;
            out[c * 4 + 3] = c === 3 ? 1 : 0;
        }
    }

    // `live`: the shapes the ride still draws, whose room on the graphics card stays
    dispose(live = new Set()) {
        this.group.removeFromParent();
        for (const { own, shapes } of this.parts.values()) {
            if (own) own.dispose();
            for (const { geometry } of shapes) if (!live.has(geometry)) geometry.dispose();
        }
        for (const f of this.take.frames) f.where = null;
    }
}
Replay.V = typeof THREE !== 'undefined' ? new THREE.Vector3() : null;
Replay.Q = typeof THREE !== 'undefined' ? new THREE.Quaternion() : null;

// The camera of the one who watches. `film` the camera of the ride itself, until the picture is dragged or zoomed
class ReplayView {
    static get RULE() {
        // (`overM` over the land: a little more than Game.lookBlocked keeps clear of it, or a rider who lies on the road is
        // behind the road from everywhere)
        return { dragRad: 0.0055, keyRad: Math.PI / 24, wheel: 0.0012, step: 1.18, nearM: 1.6, farM: 45, up: 1.45, down: -0.25, overM: 0.5, fov: 50, easeS: 0.35, inRate: 14, outRate: 3, stepM: 0.6, leastM: 1.5 };
    }

    constructor() {
        Object.assign(this, { film: true, yaw: 0, pitch: 0.3, distance: 7, share: 1, ease: 1 });
        this.from = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), fov: 60 };
        this.out = new THREE.Vector3();
        this.way = new THREE.Vector3();
        this.step = new THREE.Vector3();
        this.last = new THREE.Vector3();
        this.keep = new THREE.Quaternion();
    }

    // From the camera as it stands to the free one, the same way off `middle`
    free(camera, middle) {
        if (!this.film) return;
        const R = ReplayView.RULE;
        this.out.copy(camera.position).sub(middle);
        const reach = this.out.length() || 1;
        this.yaw = Math.atan2(this.out.x, this.out.z);
        this.pitch = Math.max(R.down, Math.min(R.up, Math.asin(this.out.y / reach)));
        this.distance = Math.max(R.nearM, Math.min(R.farM, reach));
        this.share = 1;
        this.film = false;
        this.begin(camera);
    }

    asFilmed(camera) {
        if (this.film) return;
        this.film = true;
        this.begin(camera);
    }

    begin(camera) {
        this.from.position.copy(camera.position);
        this.from.quaternion.copy(camera.quaternion);
        this.from.fov = camera.fov;
        this.ease = 0;
    }

    turn(yaw, pitch) {
        const R = ReplayView.RULE;
        this.yaw += yaw;
        this.pitch = Math.max(R.down, Math.min(R.up, this.pitch + pitch));
    }

    zoom(times) {
        const R = ReplayView.RULE;
        this.distance = Math.max(R.nearM, Math.min(R.farM, this.distance * times));
    }

    // `blocked(from, to)` whether something stands between two points a step apart, `ground(x, z)` the land's height
    place(camera, replay, middle, dt, { blocked = null, ground = null } = {}) {
        const R = ReplayView.RULE;
        camera.up.set(0, 1, 0);
        if (this.film) {
            camera.position.copy(replay.pose.position);
            camera.quaternion.copy(replay.pose.quaternion);
            camera.fov = replay.pose.fov;
        } else {
            const flat = Math.cos(this.pitch);
            this.out.set(Math.sin(this.yaw) * flat, Math.sin(this.pitch), Math.cos(this.yaw) * flat).multiplyScalar(this.distance);
            let free = 1;
            if (blocked) {
                const steps = Math.max(1, Math.ceil(this.distance / R.stepM));
                this.last.copy(middle);
                for (let k = 1; k <= steps; k++) {
                    this.step.copy(middle).addScaledVector(this.out, k / steps);
                    // (low over the land is no wall: the camera is lifted over that)
                    const land = ground ? ground(this.step.x, this.step.z) : NaN;
                    if (Number.isFinite(land) && this.step.y < land + R.overM) this.step.y = land + R.overM;
                    if (blocked(this.last, this.step)) { free = (k - 1) / steps; break; }
                    this.last.copy(this.step);
                }
                free = Math.max(Math.min(1, R.leastM / this.distance), free);
            }
            this.share += (free - this.share) * (dt > 0 ? 1 - Math.exp(-dt * (free < this.share ? R.inRate : R.outRate)) : 1);
            camera.position.copy(middle).addScaledVector(this.out, this.share);
            const land = ground ? ground(camera.position.x, camera.position.z) : NaN;
            if (Number.isFinite(land)) camera.position.y = Math.max(camera.position.y, land + R.overM);
            camera.lookAt(middle);
            camera.fov = R.fov;
        }
        if (this.ease < 1) {
            this.ease = Math.min(1, this.ease + dt / R.easeS);
            const w = this.ease * this.ease * (3 - 2 * this.ease);
            camera.position.lerpVectors(this.from.position, camera.position, w);
            this.keep.copy(camera.quaternion);
            camera.quaternion.copy(this.from.quaternion).slerp(this.keep, w);
            camera.fov = this.from.fov + (camera.fov - this.from.fov) * w;
        }
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
    }
}

// What the page shows for it: the bar (a dialog of js/modals.js, whose buttons hold the keys) and the drag of the picture
const ReplayBar = {
    KEY: 'KeyB',
    SPEEDS: [0.25, 0.5, 1],
    BUTTONS: [
        ['play', 'Space,KeyP', 'Pause (P)'], ['speed', 'KeyS', ''], ['film', 'KeyF', 'As filmed (F)'], ['follow', 'KeyT', ''],
        ['other', 'KeyN', 'Next replay (N)'], ['gif', 'KeyG', 'Make a GIF (G)'], ['save', 'KeyD', ''], ['done', 'Escape,KeyB', 'Back (Esc)']
    ],
    // The GIF: pictures of about so many pixels, one every so many hundredths, no longer than this (s, as it plays), from
    // so long before the crash or the jump (s, of the world)
    GIF: { pixels: 580000, wide: 960, loss: 1500, every: 7, mostS: 8, beforeS: 0.8, learns: 8 },

    build(doc, act) {
        const bar = doc.createElement('div');
        bar.id = 'replay-bar';
        bar.className = 'replay-bar panel';
        bar.setAttribute('aria-label', 'Replay');
        bar.tabIndex = -1;
        const said = doc.createElement('p');
        said.className = 'replay-said';
        const time = doc.createElement('input');
        Object.assign(time, { type: 'range', min: '0', max: '1000', step: '1', value: '0', className: 'replay-time' });
        time.setAttribute('aria-label', 'Where the replay is');
        time.addEventListener('input', () => act('seek', Number(time.value) / 1000));
        // (the keys are the buttons' again)
        time.addEventListener('change', () => bar.focus({ preventScroll: true }));
        const row = doc.createElement('div');
        row.className = 'replay-buttons';
        const buttons = {};
        for (const [name, keys, text] of ReplayBar.BUTTONS) {
            const button = buttons[name] = doc.createElement('button');
            button.type = 'button';
            button.className = name === 'gif' || name === 'save' ? 'btn btn-primary' : 'btn';
            button.dataset.replay = name;
            button.dataset.key = keys;
            button.textContent = text;
            button.addEventListener('click', (event) => { event.stopPropagation(); act(name); });
            row.appendChild(button);
        }
        bar.append(said, time, row);
        return { bar, said, time, buttons };
    },

    // The picture dragged, the wheel, and two fingers: `turn(dx, dy)` in pixels, `zoom(times)`. Returns what takes it off
    drag(canvas, { turn, zoom }) {
        const held = new Map(), off = [];
        const on = (target, type, handler, options) => { target.addEventListener(type, handler, options); off.push(() => target.removeEventListener(type, handler, options)); };
        const gap = () => { const [a, b] = [...held.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
        on(canvas, 'pointerdown', (event) => {
            held.set(event.pointerId, { x: event.clientX, y: event.clientY });
            if (canvas.setPointerCapture) try { canvas.setPointerCapture(event.pointerId); } catch { /* a pointer that is gone already */ }
            event.preventDefault();
        });
        on(canvas, 'pointermove', (event) => {
            const one = held.get(event.pointerId);
            if (!one) return;
            const wide = held.size === 2 ? gap() : 0, dx = event.clientX - one.x, dy = event.clientY - one.y;
            one.x = event.clientX;
            one.y = event.clientY;
            if (held.size === 2) { const now = gap(); if (now > 0 && wide > 0) zoom(wide / now); } else if (held.size === 1) turn(dx, dy);
        });
        for (const type of ['pointerup', 'pointercancel']) on(canvas, type, (event) => held.delete(event.pointerId));
        on(canvas, 'wheel', (event) => {
            event.preventDefault();
            // (a notch of a mouse is a hundred or so, a trackpad's moves a few each)
            const much = event.deltaY * (event.deltaMode === 1 ? 33 : 1);
            zoom(Math.exp(Math.max(-240, Math.min(240, much)) * ReplayView.RULE.wheel * (event.ctrlKey ? 6 : 1)));
        }, { passive: false });
        const touch = canvas.style.touchAction;
        canvas.style.touchAction = 'none';
        off.push(() => { canvas.style.touchAction = touch; });
        return () => off.splice(0).forEach(remove => remove());
    },

    // The size of the GIF's pictures for a canvas, and the times of the film they are of
    gifOf(width, height, replay, speed) {
        const G = ReplayBar.GIF, share = Math.min(1, G.wide / Math.max(width, height), Math.sqrt(G.pixels / (width * height)));
        const size = { width: Math.max(2, Math.round(width * share)), height: Math.max(2, Math.round(height * share)) };
        const step = G.every / 100 * speed, from = Math.max(0, replay.mark - G.beforeS), to = Math.min(replay.length, from + G.mostS * speed), times = [];
        for (let t = from; t <= to + 1e-6; t += step) times.push(t);
        return { ...size, times };
    }
};

if (typeof window !== 'undefined') Object.assign(window, { ReplayTape, Replay, ReplayView, ReplayBar });
if (typeof module !== 'undefined' && module.exports) module.exports = { ReplayTape, Replay, ReplayView, ReplayBar };
