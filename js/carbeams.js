// CarBeams: the light the other vehicles' headlamps throw on the road ahead of them in the dark and in a tunnel. A real
// spot light for each would cost every lit fragment of the scene, so each is a patch laid over the ground, REACH_M long,
// that multiplies what is drawn under it: asphalt, lines and grass brighten as they would under a lamp, and in black
// nothing glows. One mesh for the MOST nearest vehicles. The ground under a patch is read a few vehicles a frame and
// kept against the vehicle's own height, so it moves with it between two readings.
class CarBeams {
    static get MOST() { return 8; }
    // Rows of a patch, metres ahead of the middle of the vehicle, and its half width there
    static get ROWS_M() { return CarBeams.rows || (CarBeams.rows = [2.2, 5, 9, 14, 20, 28]); }
    static halfAt(d) { return 0.9 + 0.2 * d; }
    // How far over the ground a patch lies: a little more farther out, where the ground was read in longer steps
    static liftAt(d) { return 0.05 + 0.006 * d; }
    // Gone at SEEN_M from the eye, from FADE_M on
    static get SEEN_M() { return 220; }
    static get FADE_M() { return 150; }
    // How many times over the lit road is brighter in the dark, and in a tunnel, which has its own lamps
    static get GAIN() { return 5; }
    static get TUBE_GAIN() { return 1.6; }
    // Ground that steps more than this between two rows is a wall or a drop: the patch ends there
    static get STEP_M() { return 1.6; }
    static get READ_A_FRAME() { return 2; }

    // How strong the patches are at the rider's own headlight strength `level` (Game.writeTime): none at the half
    // strength of rain by day, when a lamp is seen and lights nothing
    static gainAt(level) { return CarBeams.GAIN * Math.max(0, Math.min(1, ((level || 0) - 0.5) / 0.3)); }

    // The heights of a patch's rows, three across, over `y`: [left, middle, right] a row, NaN past a wall or a drop.
    // `ground(x, z)` is the ground's height
    static read(pose, ground, out = new Float32Array(CarBeams.ROWS_M.length * 3)) {
        const sin = Math.sin(pose.yaw), cos = Math.cos(pose.yaw), rows = CarBeams.ROWS_M;
        let last = 0, ended = false;
        rows.forEach((d, k) => {
            const half = CarBeams.halfAt(d), cx = pose.x + sin * d, cz = pose.z + cos * d, mid = ended ? NaN : ground(cx, cz) - pose.y;
            if (!Number.isFinite(mid) || Math.abs(mid - last) > CarBeams.STEP_M + 0.12 * (d - (rows[k - 1] || 0))) ended = true;
            else last = mid;
            for (let c = 0; c < 3; c++) {
                const at = c === 1 ? mid : ended ? NaN : ground(cx + cos * half * (c - 1), cz - sin * half * (c - 1)) - pose.y;
                // (never lower than its middle: over a verge below the road the patch ran down through the asphalt and
                // ended in a straight edge across the lane)
                out[k * 3 + c] = ended ? NaN : Number.isFinite(at) ? Math.max(mid, Math.min(mid + CarBeams.STEP_M, at)) : mid;
            }
        });
        return out;
    }

    // Light from two lamps, falling off along (v) and across (u), as a grey picture
    static texture() {
        if (CarBeams.shared) return CarBeams.shared;
        const size = 64, canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext('2d'), image = ctx.createImageData(size, size);
        for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
            const u = (i + 0.5) / size * 2 - 1, v = 1 - (j + 0.5) / size;
            const lamp = side => Math.exp(-Math.pow((u - side * 0.3 * (1 - v * 0.6)) / 0.42, 2));
            const along = Math.min(1, v / 0.12) * Math.pow(1 - v, 1.3), rim = Math.max(0, 1 - Math.pow(Math.abs(u), 5));
            const value = Math.round(255 * Math.min(1, 0.75 * (lamp(-1) + lamp(1)) * along * rim));
            image.data.set([value, value, value, 255], (j * size + i) * 4);
        }
        ctx.putImageData(image, 0, 0);
        return (CarBeams.shared = new THREE.CanvasTexture(canvas));
    }

    constructor(scene) {
        this.scene = scene;
        this.kept = new Map();
        const rows = CarBeams.ROWS_M.length, count = CarBeams.MOST * rows * 3, uv = new Float32Array(count * 2), index = [];
        for (let b = 0; b < CarBeams.MOST; b++) for (let k = 0; k < rows; k++) for (let c = 0; c < 3; c++) {
            const at = (b * rows + k) * 3 + c;
            uv[at * 2] = c / 2;
            uv[at * 2 + 1] = (CarBeams.ROWS_M[k] - CarBeams.ROWS_M[0]) / (CarBeams.ROWS_M[rows - 1] - CarBeams.ROWS_M[0]);
            if (k + 1 < rows && c < 2) index.push(at, at + 1, at + 3, at + 1, at + 4, at + 3);
        }
        const geometry = new THREE.BufferGeometry();
        for (const [name, array, size] of [['position', new Float32Array(count * 3), 3], ['color', new Float32Array(count * 3), 3], ['uv', uv, 2]]) geometry.setAttribute(name, new THREE.BufferAttribute(array, size));
        geometry.setIndex(index);
        geometry.setDrawRange(0, 0);
        const material = new THREE.MeshBasicMaterial({
            map: CarBeams.texture(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false,
            blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor,
            polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4
        });
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.name = 'car-beams';
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 1;
        scene.add(this.mesh);
    }

    // `list`: the vehicles that may be lit, each {key, x, y, z, yaw, gain}; `eye` where they are seen from
    update(list, eye, ground) {
        const geometry = this.mesh.geometry, rows = CarBeams.ROWS_M, per = rows.length * 3;
        const lit = list.filter(v => v.gain > 0.01).map(v => ({ ...v, d: Math.hypot(v.x - eye.x, v.z - eye.z) })).filter(v => v.d < CarBeams.SEEN_M).sort((a, b) => a.d - b.d).slice(0, CarBeams.MOST);
        for (const key of this.kept.keys()) if (!lit.some(v => v.key === key)) this.kept.delete(key);
        // (one with no reading yet first, then the oldest)
        this.tick = (this.tick || 0) + 1;
        const due = lit.slice().sort((a, b) => ((this.kept.get(a.key) || {}).at || 0) - ((this.kept.get(b.key) || {}).at || 0));
        for (const v of due.slice(0, CarBeams.READ_A_FRAME)) this.kept.set(v.key, { at: this.tick, heights: CarBeams.read(v, ground, (this.kept.get(v.key) || {}).heights) });
        const drawn = lit.filter(v => this.kept.has(v.key));
        geometry.setDrawRange(0, drawn.length * (rows.length - 1) * 12);
        if (!drawn.length) return 0;
        const position = geometry.attributes.position, color = geometry.attributes.color;
        drawn.forEach((v, b) => {
            const { heights } = this.kept.get(v.key), sin = Math.sin(v.yaw), cos = Math.cos(v.yaw);
            const seen = v.gain * Math.min(1, (CarBeams.SEEN_M - v.d) / (CarBeams.SEEN_M - CarBeams.FADE_M));
            let y = 0;
            for (let k = 0; k < rows.length; k++) for (let c = 0; c < 3; c++) {
                const at = b * per + k * 3 + c, d = rows[k], out = CarBeams.halfAt(d) * (c - 1), h = heights[k * 3 + c], shown = Number.isFinite(h) ? seen : 0;
                if (shown) y = h;
                position.setXYZ(at, v.x + sin * d + cos * out, v.y + y + CarBeams.liftAt(d), v.z + cos * d - sin * out);
                color.setXYZ(at, shown, shown * 0.93, shown * 0.8);
            }
        });
        position.needsUpdate = color.needsUpdate = true;
        return drawn.length;
    }

    dispose() {
        this.scene.remove(this.mesh);
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}

if (typeof window !== 'undefined') window.CarBeams = CarBeams;
if (typeof module !== 'undefined') module.exports = { CarBeams };
