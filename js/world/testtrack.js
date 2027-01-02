// TestTrack: a flat place to try and tune the car to drive (js/world/drivecar.js), in debug mode with `&track` in the
// address of a world ride. It hangs in the air over the leg, out of reach of the land and the traffic, so the camera, the
// sound, the tyre marks and the controls are the ride's own. On it: rings to drift round, cones, a wet patch, and a row of
// banks from 10 to 50 degrees for what each nose clears. Beside it: the slide drawn over the last seconds, and sliders for
// the numbers of CarPhysics.SPEC. The numbers stay on this machine and are used on the track alone.
class TestTrack {
    static get RULE() {
        return Object.freeze({
            param: 'track', overM: 600, half: 200,
            rings: [12, 25, 45], ringM: 0.3,
            // The banks, side by side along the far edge: how steep, how high, how wide, and how long their flat top is
            banks: [10, 15, 20, 25, 30, 35, 40, 50], bankAt: 130, bankHighM: 3, bankWideM: 14, bankTopM: 12, bankGapM: 6,
            cones: { across: -75, from: -90, every: 18, count: 10 },
            wet: { across: 110, along: -40, half: 35, grip: 0.62 },
            traceS: 8, saved: 'twistyCarTune'
        });
    }

    // What can be tuned: [label, where in CarPhysics.SPEC, least, most, step, unit, scale of what is shown]
    static get DIALS() {
        const deg = 180 / Math.PI;
        return [
            ['Drift angle, full throttle', 'drift.most', 0.2, 1, 0.01, '°', deg],
            ['Drift angle, light throttle', 'drift.least', 0, 0.4, 0.01, '°', deg],
            ['Slide where the drift starts', 'drift.from', 0.04, 0.3, 0.01, '°', deg],
            ['Time the throttle is averaged over', 'drift.footS', 0.05, 1, 0.01, ' s', 1],
            ['Rear grip lost to throttle, help on', 'power.loose', 0, 0.8, 0.01, '', 1],
            ['Rear grip lost to throttle, Track', 'free.loose', 0, 0.8, 0.01, '', 1],
            ['Wait before the tail comes out', 'power.holdS', 0, 1, 0.01, ' s', 1],
            ['Tail out when the throttle lifts', 'lift.0', 0, 0.6, 0.01, '', 1],
            ['Tail out when it lifts, Track', 'lift.1', 0, 0.6, 0.01, '', 1],
            ['Rear tyre grip', 'grip.1', 0.9, 1.6, 0.01, '', 1],
            ['Front tyre grip', 'grip.0', 0.9, 1.6, 0.01, '', 1],
            ['Front springs', 'spring.0', 2e4, 12e4, 1e3, ' kN/m', 1e-3],
            ['Rear springs', 'spring.1', 3e4, 16e4, 1e3, ' kN/m', 1e-3],
            ['Hands: speed of the wheel', 'steerRate.0', 0.5, 5, 0.1, '', 1],
            ['Catch: how fast the tail comes in', 'caught.in', 0.5, 4, 0.1, '', 1]
        ];
    }

    static wanted(search) { return new URLSearchParams(search || '').has(TestTrack.RULE.param); }

    static copy(value) { return Array.isArray(value) ? value.map(TestTrack.copy) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, TestTrack.copy(v)])) : value; }

    static read(spec, path) { return path.split('.').reduce((at, key) => at[key], spec); }

    static write(spec, path, value) {
        const keys = path.split('.'), last = keys.pop();
        keys.reduce((at, key) => at[key], spec)[last] = value;
    }

    // `at` {x, y, z, yaw}: the middle of it, and the way its far edge lies
    constructor(at) {
        this.x = at.x; this.y = at.y; this.z = at.z; this.yaw = at.yaw;
        this.sin = Math.sin(at.yaw); this.cos = Math.cos(at.yaw);
        this.trace = [];
        const R = TestTrack.RULE, n = R.banks.length, wide = R.bankWideM + R.bankGapM;
        this.banks = R.banks.map((deg, i) => ({ deg, slope: Math.tan(deg * Math.PI / 180), across: ((n - 1) / 2 - i) * wide }));
    }

    // The place of (x, z) on it: metres to the left of its middle, and toward the far edge
    place(x, z) {
        const dx = x - this.x, dz = z - this.z;
        return [dx * this.cos - dz * this.sin, dx * this.sin + dz * this.cos];
    }

    world(left, on) { return [this.x + left * this.cos + on * this.sin, this.z - left * this.sin + on * this.cos]; }

    height(x, z) {
        const R = TestTrack.RULE, [left, on] = this.place(x, z);
        if (on > R.bankAt) for (const b of this.banks) {
            if (Math.abs(left - b.across) > R.bankWideM / 2) continue;
            const end = R.bankAt + R.bankHighM / b.slope + R.bankTopM;
            return this.y + (on < end ? Math.min(R.bankHighM, (on - R.bankAt) * b.slope) : 0);
        }
        return this.y;
    }

    grip(x, z) {
        const { wet } = TestTrack.RULE, [left, on] = this.place(x, z);
        return Math.hypot(left - wet.across, on - wet.along) < wet.half ? wet.grip : 1;
    }

    off(x, z) { return Math.max(...this.place(x, z).map(Math.abs)) > TestTrack.RULE.half; }

    get start() {
        const [x, z] = this.world(0, -TestTrack.RULE.rings[2] - 40);
        return { x, z, yaw: this.yaw };
    }

    build(scene) {
        const R = TestTrack.RULE, group = this.group = new THREE.Group(), flat = (hex, rough = 0.95) => new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: 0 });
        const add = (geometry, material, left, up, on) => {
            const mesh = new THREE.Mesh(geometry, material);
            mesh.position.set(left, up, on);
            mesh.receiveShadow = true;
            group.add(mesh);
            return mesh;
        };
        const lying = (geometry) => geometry.rotateX(-Math.PI / 2), paint = flat(0xe8e8e2), asphalt = flat(0x3d4044);
        add(new THREE.BoxGeometry(R.half * 2, 2, R.half * 2), asphalt, 0, -1, 0);
        // (lines every 20 m: on a bare plane nobody sees how fast they go)
        const faint = flat(0x54585d);
        for (let m = -R.half + 20; m < R.half; m += 20) {
            add(lying(new THREE.PlaneGeometry(0.12, R.half * 2)), faint, m, 0.008, 0);
            add(lying(new THREE.PlaneGeometry(R.half * 2, 0.12)), faint, 0, 0.008, m);
        }
        for (const r of R.rings) add(lying(new THREE.RingGeometry(r, r + R.ringM, 96)), paint, 0, 0.016, 0);
        add(lying(new THREE.CircleGeometry(R.wet.half, 64)), flat(0x1f2428, 0.25), R.wet.across, 0.014, R.wet.along);
        const cone = new THREE.ConeGeometry(0.16, 0.5, 12), orange = flat(0xe2601c);
        for (let i = 0; i < R.cones.count; i++) add(cone, orange, R.cones.across, 0.25, R.cones.from + i * R.cones.every);
        for (const b of this.banks) {
            const run = R.bankHighM / b.slope, side = new THREE.Shape();
            side.moveTo(0, 0); side.lineTo(run, R.bankHighM); side.lineTo(run + R.bankTopM, R.bankHighM); side.lineTo(run + R.bankTopM, 0);
            const solid = new THREE.ExtrudeGeometry(side, { depth: R.bankWideM, bevelEnabled: false });
            // (the shape's x is the way on, its depth the way across)
            solid.rotateY(-Math.PI / 2);
            add(solid, flat(0x6d6a60), b.across + R.bankWideM / 2, 0, R.bankAt);
            const label = this.label(`${b.deg}°`);
            if (label) {
                const sign = add(lying(new THREE.PlaneGeometry(8, 4)), label, b.across, 0.02, R.bankAt - 6);
                sign.rotation.y = Math.PI;
            }
        }
        group.position.set(this.x, this.y, this.z);
        group.rotation.y = this.yaw;
        scene.add(group);
        return this;
    }

    label(text) {
        const canvas = document.createElement('canvas'), pen = canvas.getContext && canvas.getContext('2d');
        if (!pen) return null;
        canvas.width = 256; canvas.height = 128;
        pen.fillStyle = '#e8e8e2';
        pen.font = 'bold 104px sans-serif';
        pen.textAlign = 'center';
        pen.textBaseline = 'middle';
        pen.fillText(text, 128, 68);
        const map = new THREE.CanvasTexture(canvas);
        return new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.95, metalness: 0, depthWrite: false });
    }

    // The numbers of the car on the track: a copy that can be written, in the place of the frozen ones
    // (`kind`: whose: CarPhysics.specOf)
    tune(kind = 'flatsix') {
        const own = Object.getOwnPropertyDescriptor(CarPhysics, 'SPEC');
        this.usual = own;
        this.first = CarPhysics.specOf(kind);
        this.kind = this.first === CarPhysics.SPEC ? null : kind;
        this.spec = TestTrack.copy(this.first);
        for (const [path, value] of Object.entries(this.saved())) if (TestTrack.DIALS.some(d => d[1] === path) && Number.isFinite(value)) TestTrack.write(this.spec, path, value);
        if (this.kind) CarPhysics.made[kind] = this.spec;
        else Object.defineProperty(CarPhysics, 'SPEC', { configurable: true, get: () => this.spec });
    }

    // (each kind of car its own)
    get store() { return TestTrack.RULE.saved + (this.kind ? `-${this.kind}` : ''); }

    saved() {
        try { return JSON.parse(localStorage.getItem(this.store)) || {}; } catch (error) { return {}; }
    }

    // Only what differs from the car as it is
    changes() {
        return Object.fromEntries(TestTrack.DIALS.map(([, path]) => [path, TestTrack.read(this.spec, path)]).filter(([path, value]) => Math.abs(value - TestTrack.read(this.first, path)) > 1e-6));
    }

    keep() {
        try { localStorage.setItem(this.store, JSON.stringify(this.changes())); } catch (error) { console.warn('The car settings could not be kept:', error); }
    }

    // `back` puts the car at the start again
    panel(back) {
        const make = (tag, text, into) => { const e = document.createElement(tag); if (text) e.textContent = text; if (into) into.append(e); return e; };
        const box = this.box = make('aside');
        box.className = 'test-track';
        box.setAttribute('aria-label', 'Test track');
        for (const kind of ['pointerdown', 'mousedown', 'click']) box.addEventListener(kind, event => event.stopPropagation());
        this.numbers = make('p', ' ', box);
        this.canvas = make('canvas', '', box);
        this.canvas.width = 560; this.canvas.height = 200;
        make('small', 'Orange: slide angle. Blue: throttle. Last 8 seconds.', box);
        const rows = make('div', '', box);
        rows.className = 'test-track-dials';
        // (a slider that keeps the focus takes the arrow keys from the car)
        const free = (e) => { for (const kind of ['pointerup', 'change', 'click']) e.addEventListener(kind, () => e.blur()); };
        const draw = this.dials = [];
        for (const [name, path, least, most, step, unit, scale] of TestTrack.DIALS) {
            const row = make('label', '', rows), head = make('span', name, row), value = make('b', '', row), dial = make('input', '', row);
            head.title = path;
            // (the ends are the black coupe's: another car's go by how far its own number is from that one)
            const own = TestTrack.read(this.first, path), share = this.kind ? Math.abs(own / TestTrack.read(CarPhysics.SPEC, path)) || 1 : 1;
            Object.assign(dial, { type: 'range', min: Math.min(least * share, own), max: Math.max(most * share, own), step: step * Math.min(1, share) });
            const show = () => {
                const now = TestTrack.read(this.spec, path);
                dial.value = now;
                value.textContent = `${(now * scale).toFixed(scale === 1 ? 2 : 0)}${unit}`;
                row.classList.toggle('changed', Math.abs(now - TestTrack.read(this.first, path)) > 1e-6);
            };
            dial.addEventListener('input', () => { TestTrack.write(this.spec, path, Number(dial.value)); show(); this.keep(); });
            free(dial);
            draw.push(show);
            show();
        }
        const foot = make('div', '', box);
        foot.className = 'test-track-buttons';
        const button = (text, act) => { const b = make('button', text, foot); b.type = 'button'; b.className = 'btn'; b.addEventListener('click', () => act(b)); free(b); return b; };
        const named = () => `Help: ${this.free ? 'off (Track)' : 'on'}`;
        button(named(), b => { this.free = !this.free; b.textContent = named(); });
        button('Back to the start', () => back());
        button('Reset the numbers', () => { for (const [, path] of TestTrack.DIALS) TestTrack.write(this.spec, path, TestTrack.read(this.first, path)); draw.forEach(show => show()); this.keep(); });
        button('Copy the numbers', b => {
            const text = JSON.stringify(this.changes());
            const done = (said) => { b.textContent = said; setTimeout(() => { b.textContent = 'Copy the numbers'; }, 1500); };
            if (!navigator.clipboard) return done('No clipboard here');
            navigator.clipboard.writeText(text).then(() => done('Copied'), (error) => { console.warn('The numbers could not be copied:', error); done('Not copied'); });
        });
        document.body.append(box);
        // (the map shows the leg, and lies where this does)
        document.body.classList.add('on-test-track');
    }

    // Once a step of the car
    watch(P, dt) {
        const deg = 180 / Math.PI;
        this.t = (this.t || 0) + dt;
        this.trace.push([this.t, (P.slide || 0) * deg, P.throttle]);
        while (this.trace.length && this.trace[0][0] < this.t - TestTrack.RULE.traceS) this.trace.shift();
        if (!this.box || this.t - (this.drawn || 0) < 0.05) return;
        this.drawn = this.t;
        this.numbers.textContent = `${(P.speed * 3.6).toFixed(0)} km/h  ·  slide ${Math.abs((P.slide || 0) * deg).toFixed(0)}°  ·  wheels ${(P.steer * deg).toFixed(0)}°  ·  throttle ${(P.throttle * 100).toFixed(0)} %${P.drift > 0.5 ? '  ·  drift' : ''}`;
        const pen = this.canvas.getContext('2d'), { width: w, height: h } = this.canvas, mid = h / 2, x = (t) => w * (1 - (this.t - t) / TestTrack.RULE.traceS);
        pen.clearRect(0, 0, w, h);
        pen.strokeStyle = 'rgba(255,255,255,.2)';
        pen.lineWidth = 1;
        for (const a of [-60, -30, 0, 30, 60]) { pen.beginPath(); pen.moveTo(0, mid - a * mid / 75); pen.lineTo(w, mid - a * mid / 75); pen.stroke(); }
        const line = (color, y) => { pen.strokeStyle = color; pen.lineWidth = 3; pen.beginPath(); this.trace.forEach((row, i) => (i ? pen.lineTo(x(row[0]), y(row)) : pen.moveTo(x(row[0]), y(row)))); pen.stroke(); };
        line('#5aa9ff', row => h - 3 - row[2] * h * 0.25);
        line('#ff9340', row => mid - Math.max(-75, Math.min(75, row[1])) * mid / 75);
    }

    close() {
        if (this.usual) Object.defineProperty(CarPhysics, 'SPEC', this.usual);
        if (this.kind) CarPhysics.made[this.kind] = this.first;
        this.usual = null;
        if (this.box) { this.box.remove(); document.body.classList.remove('on-test-track'); }
        this.box = null;
        if (!this.group) return;
        this.group.removeFromParent();
        this.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
        this.group = null;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { TestTrack };
