// The bunker where the tour ends, on foot (js/world/onfoot.js): the fake chalet of the photos hides a stair, and under it
// lie a guard post, a tunnel and its rooms. Nothing of it is in the world: the rooms are a scene of their own, drawn in
// the world's place while the walker is in it, so neither the sun nor the land reaches it.
//
// Its plan is assets/places/bunker.json (u to the right as one looks at the hall's front, w into the mountain, y up from
// the tunnel's floor); a point of the plan is (-u, y, w) in the scene, as tools/blender/bunker.py writes the model. The
// lamps' light lies in the model's vertex colours, so a room is lit or dark by one factor on its material.
class Bunker {
    static get STAGE() { return 'disentis-bunker'; }
    static get ASSET() { return 'assets/places/bunker_inside.glb'; }
    static get PLAN() { return 'assets/places/bunker.json'; }
    static get STORE() { return 'twistyBunker'; }
    static get REACH_M() { return 1.7; }
    static get DARK() { return 0.035; }
    static get LIT() { return 1.5; }

    // The way in: the chalet's door. `site` of WorldSights.SITES, the door's place in its frame
    static get DOOR() { return Object.freeze({ site: 'chalet', at: [0, -1.5], reachM: 2.4 }); }
    static get HALL() { return Object.freeze({ site: 'bunkerHall', at: [0, -1.6], reachM: 2.6 }); }

    // The doors outside for a stage: [{id, x, z, reachM}]
    static doorsOf(stage) {
        if (stage !== Bunker.STAGE || typeof WorldSights === 'undefined') return [];
        return [['house', Bunker.DOOR], ['hall', Bunker.HALL]].filter(([, d]) => WorldSights.SITES[d.site])
            .map(([id, d]) => { const site = WorldSights.SITES[d.site]; return { id, ...WorldSights.at(site, d.at[0], d.at[1]), reachM: d.reachM, heading: site.yaw }; });
    }

    static async load() {
        const url = typeof window !== 'undefined' && window.stamped ? window.stamped(Bunker.PLAN) : Bunker.PLAN;
        const [plan, model] = await Promise.all([
            fetch(url).then(r => { if (!r.ok) throw new Error(`${Bunker.PLAN}: HTTP ${r.status}`); return r.json(); }),
            SceneAssets.loadModel(Bunker.ASSET)
        ]);
        return new Bunker(plan, model);
    }

    constructor(plan, model = null, store = null) {
        this.plan = plan;
        this.store = store;
        this.kept = Bunker.read(store);
        // Which of its three doors stand open, 0 to 1, and what each is on its way to
        this.doors = Object.fromEntries(Object.entries(plan.doors).map(([id, d]) => [id, { ...d, open: 0, to: 0 }]));
        this.light = {};
        this.wanted = { house: 1 };
        this.queue = [];
        this.time = 0;
        this.areas = Object.entries(plan.rooms).map(([id, [u0, u1, w0, w1, h]]) => ({ id, u0, u1, w0, w1, h, floor: plan.floors[id] || [0, 0], room: true }));
        for (const [id, [u0, u1, w0, w1, h]] of Object.entries(plan.doorways)) this.areas.push({ id, u0, u1, w0, w1, h, floor: [0, 0], room: false });
        if (model) this.build(model);
    }

    static read(store) {
        try { const got = JSON.parse((store && store.getItem(Bunker.STORE)) || '{}'); return { finds: got.finds || [], vault: !!got.vault }; } catch (error) { console.warn('bunker: what was found cannot be read', error); return { finds: [], vault: false }; }
    }
    keep() {
        try { if (this.store) this.store.setItem(Bunker.STORE, JSON.stringify(this.kept)); } catch (error) { console.warn('bunker: what was found cannot be kept', error); }
    }

    // ---- where one may walk, in the scene's x and z

    areaAt(x, z, e = 1e-3) {
        const u = -x;
        let best = null;
        for (const a of this.areas) if (u >= a.u0 - e && u <= a.u1 + e && z >= a.w0 - e && z <= a.w1 + e && a.id !== 'hall-front') { if (a.room) return a; best = a; }
        return best;
    }

    static floorOf(a, x) { return a.floor[0] + (a.floor[1] - a.floor[0]) * Math.max(0, Math.min(1, (-x - a.u0) / (a.u1 - a.u0))); }

    ground(x, z) { const a = this.areaAt(x, z); return a ? Bunker.floorOf(a, x) : NaN; }
    ceiling(x, z) { const a = this.areaAt(x, z); return a ? Bunker.floorOf(a, x) + a.h : NaN; }

    // The boxes of the doors that are not open yet: [u, w, half u, half w]
    shut() {
        const out = [];
        if (this.doors.woodpile.open < 0.8) out.push([-25, 44, 0.35, 0.95]);
        if (this.doors.blast.open < 0.8) out.push([-2.2, 44, 0.3, 1]);
        if (this.doors.vaultdoor.open < 0.8) out.push([0, 47.4, 1.1, 0.4]);
        return out;
    }

    blocked(a, b, r, things = true) {
        for (let n = 0; n < 8; n++) {
            const t = n * Math.PI / 4;
            if (!this.areaAt(b.x + Math.cos(t) * r, b.z + Math.sin(t) * r)) return 'a wall';
        }
        const hits = ([u, w, hu, hw]) => Math.hypot(Math.max(0, Math.abs(-b.x - u) - hu), Math.max(0, Math.abs(b.z - w) - hw)) < r;
        if (this.shut().some(hits)) return 'a door';
        if (things && this.plan.solids.some(([, ...s]) => hits(s))) return 'a thing';
        return null;
    }

    roomAt(x, z) { const a = this.areaAt(x, z); return a ? a.id : null; }

    // ---- what E does where he stands: {text, act: 'open' | 'find' | 'vault' | 'out', id} or null

    offer(x, z) {
        const u = -x, near = (a, b, reach = Bunker.REACH_M) => Math.hypot(u - a, z - b) < reach, D = this.doors, room = this.roomAt(x, z);
        if (room === 'house') {
            if (near(-32.6, 44, 1.3)) return { text: 'Go outside (E)', act: 'out', id: 'house' };
            if (!D.woodpile.to && near(-25.3, 44, 2.1)) return { text: 'Pull at the wood pile (E)', act: 'open', id: 'woodpile' };
        }
        if (room === 'guard' && !D.blast.to && near(-2.6, 44, 2.1)) return { text: 'Turn the wheel (E)', act: 'open', id: 'blast' };
        if (room === 'tunnel' && !D.vaultdoor.to && near(0, 46.8, 2)) {
            const n = this.kept.finds.length, all = Object.keys(this.plan.finds).length;
            return n >= all ? { text: `Dial ${this.code().join(' ')} (E)`, act: 'open', id: 'vaultdoor' } : { text: `Four numbers open it. You have ${n}`, act: null, id: 'vaultdoor' };
        }
        if (room === 'hall' && near(0, 1.2, 1.8)) return { text: 'Open the hall door (E)', act: 'out', id: 'hall' };
        if (room === 'vault' && near(this.plan.vault[0], this.plan.vault[1], 2)) return { text: 'Look (E)', act: 'vault', id: 'vault' };
        const see = (this.plan.sees || {})[room];
        if (see && near(see[0], see[1], 3.2)) return { text: 'Look (E)', act: 'see', id: room };
        const find = this.plan.finds[room];
        // (beside a wide thing its middle is further than an arm)
        if (find && near(find[0], find[1], 2.6)) return { text: 'Look (E)', act: 'find', id: room };
        return null;
    }

    code() { return Object.entries(this.plan.finds).map(([id, f]) => (this.kept.finds.includes(id) ? f[4] : '_')); }

    // Does it: returns {title, text} for a thing looked at, else null
    act(offer) {
        if (!offer || !offer.act) return null;
        if (offer.act === 'open') {
            this.doors[offer.id].to = 1;
            this.sound('door');
            if (offer.id === 'woodpile') this.later([['stair', 0.9], ['guard', 1.8]]);
            if (offer.id === 'blast') this.later([['tunnel3', 1.4], ['tunnel2', 2.3], ['tunnel1', 3.1], ['tunnel0', 3.8]]);
            if (offer.id === 'vaultdoor') this.later([['vault', 1.6]]);
        }
        if (offer.act === 'find') {
            if (!this.kept.finds.includes(offer.id)) { this.kept.finds.push(offer.id); this.keep(); }
            const f = this.plan.finds[offer.id];
            return { title: f[2], text: f[3] };
        }
        if (offer.act === 'see') { const [, , title, text] = this.plan.sees[offer.id]; return { title, text }; }
        if (offer.act === 'vault') {
            this.kept.vault = true;
            this.keep();
            return { title: this.plan.vault[2], text: this.plan.vault[3] };
        }
        return null;
    }

    later(list) { for (const [id, s] of list) this.queue.push({ id, at: this.time + s }); }

    // Coming in by the hall one finds everything lit and open, as one left it from the inside
    enter(id) {
        if (id === 'hall') { for (const n of [0, 1, 2, 3]) this.wanted[`tunnel${n}`] = 1; }
        const [x, z, heading] = id === 'hall' ? [0, 2.4, 0] : [32.1, 44, -Math.PI / 2];
        return { x, z, y: this.ground(x, z), heading };
    }

    step(dt, x, z) {
        this.time += dt;
        for (const q of this.queue.filter(q => q.at <= this.time)) { this.wanted[q.id] = 1; this.sound('lamp'); }
        this.queue = this.queue.filter(q => q.at > this.time);
        // (a side room's lamps come on as he comes to its door)
        const u = -x;
        for (const [id, [u0, u1, w0, w1]] of Object.entries(this.plan.rooms)) {
            if (this.wanted[id] || ['house', 'stair', 'guard', 'tunnel', 'vault'].includes(id)) continue;
            if (u > u0 - 0.5 && u < u1 + 0.5 && z > w0 - 0.5 && z < w1 + 0.5) { this.wanted[id] = 1; this.sound('lamp'); }
        }
        for (const id of Object.keys(this.wanted)) this.light[id] = Math.min(1, (this.light[id] || 0) + dt / 0.55);
        for (const d of Object.values(this.doors)) d.open += Math.max(-dt / 1.9, Math.min(dt / 1.9, d.to - d.open));
        if (this.scene) this.show(x, z);
    }

    // An old tube: it catches twice before it stays on
    static flicker(t) { return t >= 1 ? 1 : t <= 0 ? 0 : (t < 0.12 || (t > 0.3 && t < 0.42) ? 0.7 : t > 0.62 ? 0.55 + 0.45 * (t - 0.62) / 0.38 : 0.12); }

    sound(kind) { if (this.onSound) this.onSound(kind); }

    // ---- the scene

    build(model) {
        const scene = this.scene = new THREE.Scene();
        scene.background = new THREE.Color(0x000000);
        scene.name = 'bunker';
        this.materials = {};
        const add = (part, name, lamp, parent) => {
            const key = `${name}${lamp ? ':lamp' : ''}`;
            const material = this.materials[key] || (this.materials[key] = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
            const mesh = new THREE.Mesh(part, material);
            mesh.name = `bunker:${key}`;
            parent.add(mesh);
        };
        for (const [node, parts] of model.meshes) {
            const inside = node.startsWith('inside_'), name = inside ? node.slice(7) : node, group = new THREE.Group();
            if (inside) {
                const [u0, u1, w0, w1] = this.plan.rooms[name], f = this.plan.floors[name] || [0, 0];
                group.position.set(-(u0 + u1) / 2, f[1], (w0 + w1) / 2);
                if (name === 'house') group.position.y = f[0];
            } else {
                const door = this.doors[name], [u, w, y] = door.at;
                group.position.set(-u, y, w);
                door.group = group;
            }
            for (const { geometry, material } of parts) {
                const lamp = material && material.name === 'lamp';
                if (name === 'tunnel') Bunker.quarters(geometry, group.position.z).forEach((g, n) => add(g, `tunnel${n}`, lamp, group));
                else add(geometry, name, lamp, group);
            }
            scene.add(group);
        }
        // The walker's own light: what the room's nearest lamp and its walls give him
        this.fill = new THREE.HemisphereLight(0xffffff, 0x6a6660, 0.6);
        this.lamp = new THREE.PointLight(0xffffff, 8, 14, 1.6);
        this.shade = this.blob();
        scene.add(this.fill, this.lamp, this.shade);
        this.signs(scene);
    }

    // The tunnel in four stretches, each lit by a lamp of its own
    static quarters(geometry, z0) {
        const index = geometry.index, at = geometry.attributes.position, cuts = [25, 33.4, 41.9], lists = [[], [], [], []];
        const count = index ? index.count : at.count, vertex = i => (index ? index.getX(i) : i);
        for (let i = 0; i < count; i += 3) {
            const t = [vertex(i), vertex(i + 1), vertex(i + 2)], w = z0 + (at.getZ(t[0]) + at.getZ(t[1]) + at.getZ(t[2])) / 3;
            lists[cuts.filter(c => w > c).length].push(...t);
        }
        return lists.map(list => {
            const g = new THREE.BufferGeometry();
            for (const name of ['position', 'color', 'normal']) if (geometry.attributes[name]) g.setAttribute(name, geometry.attributes[name]);
            g.setIndex(list);
            g.userData.linearColors = true;
            return g;
        });
    }

    blob() {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 64;
        const c = canvas.getContext('2d'), g = c.createRadialGradient(32, 32, 2, 32, 32, 31);
        g.addColorStop(0, 'rgba(0,0,0,0.65)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, 64, 64);
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }));
        mesh.rotation.x = -Math.PI / 2;
        return mesh;
    }

    // Stencils and plates on the walls: words that any army's cellar has
    signs(scene) {
        this.plates = [];
        for (const [text, room, u, w, y, face, wide, style] of this.plan.signs) {
            const canvas = document.createElement('canvas'), c = canvas.getContext('2d'), high = style === 'poster' ? 1.35 : 0.26;
            canvas.width = 512; canvas.height = Math.round(512 * high);
            const [W, H] = [canvas.width, canvas.height];
            if (style !== 'stencil') { c.fillStyle = { red: '#8e1b14', plate: '#d9d5c4', poster: '#c9bd95' }[style]; c.fillRect(0, 0, W, H); c.strokeStyle = style === 'red' ? '#e8e2d2' : '#26282a'; c.lineWidth = 8; c.strokeRect(9, 9, W - 18, H - 18); }
            c.fillStyle = { red: '#efe9d8', stencil: '#1b1d1c', plate: '#1d1f20', poster: '#7c1a12' }[style];
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            const lines = style === 'poster' ? text.split(' ') : [text];
            let size = style === 'poster' ? 130 : H * 0.7;
            c.font = `800 ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`;
            const widest = Math.max(...lines.map(l => c.measureText(l).width));
            if (widest > W - 50) size *= (W - 50) / widest;
            c.font = `800 ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`;
            lines.forEach((l, n) => c.fillText(l, W / 2, H * (n + 0.5) / lines.length + size * 0.04));
            if (style === 'stencil') { c.globalCompositeOperation = 'destination-out'; for (let x = 24; x < W; x += 58) c.fillRect(x, 0, 5, H); }
            const map = new THREE.CanvasTexture(canvas);
            map.colorSpace = THREE.SRGBColorSpace;
            const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, wide * high), new THREE.MeshBasicMaterial({ map, transparent: style === 'stencil', polygonOffset: true, polygonOffsetFactor: -2 }));
            // (a wall's paint faces: toward +u is -x)
            const turn = { r: -Math.PI / 2, l: Math.PI / 2, n: Math.PI, f: 0 }[face], out = { r: [-1, 0], l: [1, 0], n: [0, -1], f: [0, 1] }[face];
            mesh.position.set(-u + out[0] * 0.02, y, w + out[1] * 0.02);
            mesh.rotation.y = turn;
            mesh.name = 'bunker:sign';
            scene.add(mesh);
            this.plates.push({ mesh, room: room === 'tunnel' ? `tunnel${[25, 33.4, 41.9].filter(k => w > k).length}` : room });
        }
    }

    levelOf(id) { return Bunker.DARK + (1 - Bunker.DARK) * Bunker.flicker(this.light[id] || 0); }

    show(x, z) {
        // A door is lit by the room its face looks into
        const own = { woodpile: 'house', blast: 'guard', vaultdoor: 'tunnel3' }, dim = { woodpile: 0.16, blast: 0.3, vaultdoor: 0.26 };
        for (const [key, material] of Object.entries(this.materials)) {
            const [name, lamp] = key.split(':'), level = this.levelOf(own[name] || name);
            material.color.setScalar(lamp ? 0.05 + 3 * (level - Bunker.DARK) : level * (dim[name] || Bunker.LIT));
        }
        for (const p of this.plates) p.mesh.material.color.setScalar(this.levelOf(p.room) * 0.42);
        for (const d of Object.values(this.doors)) {
            if (!d.group) continue;
            const k = d.open * d.open * (3 - 2 * d.open);
            // The woodpile and the blast door shut across w, the vault's across u
            d.group.rotation.y = (d === this.doors.vaultdoor ? 0 : d === this.doors.blast ? Bunker.TURN.blast : Bunker.TURN.woodpile) + d.turn * k;
        }
        const room = this.roomAt(x, z), y = this.ground(x, z);
        let best = null, least = 1e9;
        for (const [at, u, w, h, power, tone] of this.plan.lamps) {
            const d = Math.hypot(-u - x, w - z) + (at === room ? 0 : 6);
            if (d < least) { least = d; best = [u, w, h, power, tone, at]; }
        }
        if (best && Number.isFinite(y)) {
            const [u, w, h, power, tone, at] = best, level = this.levelOf(at === 'tunnel' ? `tunnel${[25, 33.4, 41.9].filter(k => w > k).length}` : at);
            this.lamp.position.set(-u, Math.max(h - 0.15, y + 1.95), w);
            this.lamp.color.set(Bunker.TONES[tone]);
            this.lamp.intensity = Math.min(14, 2 + power * 1.1) * level;
            this.fill.color.set(Bunker.TONES[tone]).lerp(new THREE.Color(0xffffff), 0.4);
            this.fill.intensity = 0.16 + 0.75 * level;
            this.shade.position.set(x, y + 0.02, z);
            this.shade.visible = room !== 'stair';
        }
    }

    static get TURN() { return { woodpile: -Math.PI / 2, blast: -Math.PI / 2 }; }
    static get TONES() { return { cool: 0xe8f0ea, warm: 0xffd9a0, red: 0xff5a3c, blue: 0x7fa6ff, green: 0x8fe0a0, gold: 0xffd27a }; }

    // Draws the rooms in the world's place: no haze, sea of cloud, shafts or tunnel's adaptation of the ride's own
    draw(graphics, camera) {
        if (!this.dressed) { this.dressed = true; if (graphics.fixColorSpaces) graphics.fixColorSpaces(this.scene); }
        const kept = { atmosphere: graphics.atmosphere, cloudSea: graphics.cloudSea, adaptation: graphics.adaptation, onRender: graphics.onRender };
        graphics.atmosphere = null; graphics.cloudSea = null; graphics.adaptation = undefined; graphics.onRender = null;
        try { graphics.render(this.scene, camera); } finally { Object.assign(graphics, kept); }
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { Bunker };
