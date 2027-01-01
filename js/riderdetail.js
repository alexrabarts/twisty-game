// What the rider the player rides as shows from close by, made at load so the model's file stays small
// (assets/bikes/rider.glb is at its size limit): folds and weave on the cloth, a face behind the lifted visor, and open
// hands for a rider off the bike. The crew's light riders go without
class RiderDetail {
    static get CLOTH() { return ['suit', 'suit_accent', 'suit_trim', 'suit_patch', 'pants', 'pants_accent', 'pants_trim', 'glove', 'glove_accent', 'boot', 'boot_accent', 'neck', 'backpack']; }
    // Texels round a limb and along the sheet; the shares of the sheet a limb, the torso and plain cloth take
    static get SHEET() { return { w: 256, h: 512, limb: [0.01, 0.45], torso: [0.47, 0.9], plain: [0.92, 0.99] }; }

    // Noise of 0 to 1 that comes round every `across` cells in u
    static noise(u, v, across, salt) {
        const iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv, su = fu * fu * (3 - 2 * fu), sv = fv * fv * (3 - 2 * fv);
        const at = (i, j) => { const n = Math.sin((((i % across) + across) % across) * 127.1 + j * 311.7 + salt * 74.7) * 43758.5453; return n - Math.floor(n); };
        const a = at(iu, iv), b = at(iu + 1, iv), c = at(iu, iv + 1), d = at(iu + 1, iv + 1);
        return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
    }

    // The cloth's height (metres) at `u` round it and `v` up the sheet: folds across a limb, close together where it
    // bends, and across the jacket at the waist and under the arms
    static height(u, v) {
        const S = RiderDetail.SHEET, N = RiderDetail.noise;
        let folds = 0, loose = 0;
        for (const [name, [lo, hi]] of [['limb', S.limb], ['torso', S.torso]]) {
            if (v < lo - 0.01 || v > hi + 0.01) continue;
            const t = (v - lo) / (hi - lo), limb = name === 'limb';
            const bend = limb ? Math.max(Math.exp(-(((t - 0.02) / 0.2) ** 2)), Math.exp(-(((t - 0.98) / 0.22) ** 2))) : Math.exp(-(((t - 0.36) / 0.16) ** 2)) + 0.5 * Math.exp(-(((t - 0.72) / 0.12) ** 2));
            const warp = N(u * 4, t * 5, 4, limb ? 3 : 7) * 1.6 + N(u * 2, t * 2, 2, 5) * 1.2;
            const ridge = (c, r, salt) => { const n = 1 - Math.abs(2 * N(u * c + warp * 0.5, t * r + warp, c, salt) - 1); return n * n; };
            folds += (0.0034 * ridge(3, limb ? 12 : 16, 11) + 0.0016 * ridge(6, limb ? 26 : 34, 13)) * (0.18 + 0.82 * Math.min(1, bend));
            loose += 0.003 * N(u * 3, t * 4, 3, 17);
        }
        return folds + loose;
    }

    // {map, normalMap}: the cloth's shade and its slopes, one pair for the page
    static sheet() {
        if (RiderDetail.sheetMade) return RiderDetail.sheetMade;
        const { w, h } = RiderDetail.SHEET, H = new Float32Array(w * h), shade = new Uint8Array(w * h * 4), slope = new Uint8Array(w * h * 4);
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) H[j * w + i] = RiderDetail.height(i / w, (j + 0.5) / h);
        // (a sleeve is about 0.34 m round, and 0.42 m long over the limb's share of the sheet)
        const across = 0.34 / w, along = 0.42 / (0.44 * h);
        const read = (i, j) => H[Math.max(0, Math.min(h - 1, j)) * w + ((i + w) % w)];
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
            const k = (j * w + i) * 4;
            // (the weave: every other thread, too fine to be more than a grain from a step away)
            const thread = ((i + j) % 2 ? 1 : -1) * 0.05 + (RiderDetail.noise(i / 2, j / 2, w / 2, 23) - 0.5) * 0.16;
            const nx = -(read(i + 1, j) - read(i - 1, j)) / (2 * across) + thread, ny = -(read(i, j + 1) - read(i, j - 1)) / (2 * along) + thread * 0.6, l = Math.hypot(nx, ny, 1);
            const around = (read(i - 4, j) + read(i + 4, j) + read(i, j - 4) + read(i, j + 4)) / 4, hollow = Math.max(-1, Math.min(1, (around - read(i, j)) / 0.0012));
            const grey = Math.max(0, Math.min(255, 238 - 46 * hollow + thread * 60));
            shade[k] = shade[k + 1] = shade[k + 2] = grey;
            slope[k] = (nx / l * 0.5 + 0.5) * 255; slope[k + 1] = (ny / l * 0.5 + 0.5) * 255; slope[k + 2] = (1 / l * 0.5 + 0.5) * 255;
            shade[k + 3] = slope[k + 3] = 255;
        }
        const texture = (data, colors) => {
            const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
            t.wrapS = THREE.RepeatWrapping;
            t.magFilter = THREE.LinearFilter;
            t.minFilter = THREE.LinearMipmapLinearFilter;
            t.generateMipmaps = true;
            t.anisotropy = 4;
            if (colors) t.colorSpace = THREE.SRGBColorSpace;
            t.needsUpdate = true;
            return t;
        };
        return (RiderDetail.sheetMade = { map: texture(shade, true), normalMap: texture(slope, false) });
    }

    static kindOf(name) {
        return /^(upper_arm|forearm|thigh|shin)/.test(name) ? 'limb' : /^(torso|hump|back$)/.test(name) ? 'torso' : 'plain';
    }

    // `geometry` with its places on the sheet: round the part's own y axis, and up it. A face over the seam at the back
    // has corners of its own there
    static wrap(geometry, kind) {
        const cache = RiderDetail.wrapped || (RiderDetail.wrapped = new WeakMap());
        if (cache.has(geometry)) return cache.get(geometry);
        const flat = geometry.index ? geometry.toNonIndexed() : geometry.clone(), at = flat.attributes.position, uv = new Float32Array(at.count * 2);
        const [lo, hi] = RiderDetail.SHEET[kind], span = kind === 'limb' ? [-0.21, 0.42] : [-0.27, 0.57];
        flat.computeBoundingBox();
        const low = kind === 'limb' ? flat.boundingBox.min.y : span[0], tall = kind === 'limb' ? Math.max(0.05, flat.boundingBox.max.y - low) : span[1];
        for (let i = 0; i + 2 < at.count; i += 3) {
            let first = 0;
            for (let c = 0; c < 3; c++) {
                const k = i + c, x = at.getX(k), y = at.getY(k), z = at.getZ(k);
                let u = kind === 'plain' ? (x + z) * 3 : Math.atan2(x, z) / (2 * Math.PI) + 0.5;
                const v = kind === 'plain' ? 0.5 + 0.5 * Math.sin(y * 20) : Math.max(0, Math.min(1, (y - low) / tall));
                if (kind !== 'plain') { if (c === 0) first = u; else u += Math.round(first - u); }
                uv[k * 2] = u; uv[k * 2 + 1] = lo + (hi - lo) * v;
            }
        }
        flat.userData = { ...geometry.userData };
        flat.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        cache.set(geometry, flat);
        return flat;
    }

    // Folds and weave on all the cloth of `rider`, whose parts stand in a tree under their names
    static clothe(rider) {
        const { map, normalMap } = RiderDetail.sheet(), dressed = new Set();
        const visit = (object, name) => {
            const own = object.name && object.name !== 'rider' ? object.name : name;
            if (object.isMesh && object.userData.cloth) {
                object.geometry = RiderDetail.wrap(object.geometry, RiderDetail.kindOf(own));
                if (!dressed.has(object.material)) { dressed.add(object.material); Object.assign(object.material, { map, normalMap, needsUpdate: true }); }
            }
            for (const child of object.children) visit(child, own);
        };
        visit(rider, '');
    }

    // Several geometries as one, each in its colour
    static join(parts) {
        const position = [], normal = [], color = [], tint = new THREE.Color();
        for (const { geometry, hex = 0xffffff, matrix = null } of parts) {
            const g = geometry.index ? geometry.toNonIndexed() : geometry;
            if (matrix) g.applyMatrix4(matrix);
            tint.set(hex);
            const p = g.attributes.position, n = g.attributes.normal;
            for (let i = 0; i < p.count; i++) { position.push(p.getX(i), p.getY(i), p.getZ(i)); normal.push(n.getX(i), n.getY(i), n.getZ(i)); color.push(tint.r, tint.g, tint.b); }
        }
        const out = new THREE.BufferGeometry();
        out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
        out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
        out.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
        out.userData.linearColors = true;
        return out;
    }

    // The head in an open helmet: a black balaclava, the face in its opening and dark glasses, nobody's likeness
    // `bare` (a hair colour): the head with the helmet off, short hair in place of the balaclava
    static head(bare = null) {
        if (!RiderDetail.headParts) {
            const V = THREE.Vector3, bump = (d, r) => Math.exp(-((d / r) ** 2));
            const shell = (size, shape) => {
                const g = new THREE.SphereGeometry(1, 72, 60), at = g.attributes.position, v = new V();
                for (let i = 0; i < at.count; i++) { v.fromBufferAttribute(at, i); const front = v.z; v.set(v.x * size[0], v.y * size[1], v.z * size[2] + 0.012); shape(v, front); at.setXYZ(i, v.x, v.y, v.z); }
                g.computeVertexNormals();
                return g;
            };
            const skin = shell([0.079, 0.106, 0.09], (v, front) => {
                if (front < 0.2) return;
                // (the nose, the brow over the eyes, the hollows of the eyes, the cheekbones)
                v.z += 0.019 * bump(v.x, 0.011) * Math.max(bump(v.y + 0.018, 0.013), 0.55 * bump(v.y - 0.002, 0.018)) + 0.004 * bump(v.y - 0.032, 0.01) * bump(v.x, 0.05)
                    - 0.007 * bump(Math.abs(v.x) - 0.031, 0.016) * bump(v.y - 0.012, 0.013) + 0.004 * bump(Math.abs(v.x) - 0.042, 0.016) * bump(v.y + 0.016, 0.014);
            });
            const cloth = shell([0.0835, 0.111, 0.0955], (v, front) => {
                const open = front > 0 ? (v.x / 0.062) ** 4 + ((v.y - 0.002) / 0.038) ** 4 : 2;
                // (a hem rolled round the opening)
                const t = Math.max(0, Math.min(1, (open - 0.55) / 0.9)), by = -0.014 + 0.0165 * t * t * (3 - 2 * t) - 0.0025 * Math.max(0, Math.min(1, (open - 1.6) / 2));
                v.multiplyScalar(1 + by / Math.max(0.05, v.length()));
            });
            const at = (x, y, z, ry = 0, scale = null) => new THREE.Matrix4().compose(new V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), scale || new V(1, 1, 1));
            const lens = () => {
                const g = new THREE.SphereGeometry(1, 20, 14), p = g.attributes.position;
                // (squarer than round, and flat)
                for (let i = 0; i < p.count; i++) { const c = p.getX(i), s = p.getY(i); p.setXYZ(i, Math.sign(c) * Math.abs(c) ** 0.7 * 0.0265, Math.sign(s) * Math.abs(s) ** 0.75 * 0.0185, p.getZ(i) * 0.005); }
                g.computeVertexNormals();
                return g;
            };
            const glasses = [];
            for (const side of [-1, 1]) {
                glasses.push({ geometry: lens(), matrix: at(side * 0.0305, 0.012, 0.1015, side * 0.3), hex: 0x0a0b0d });
                glasses.push({ geometry: new THREE.BoxGeometry(0.003, 0.006, 0.05), matrix: at(side * 0.064, 0.018, 0.071, side * 0.42), hex: 0x0a0b0d });
            }
            glasses.push({ geometry: new THREE.BoxGeometry(0.016, 0.004, 0.004), matrix: at(0, 0.018, 0.109), hex: 0x0a0b0d });
            // Short hair: over the crown and the back, off the face below the hairline and short at the sides; the ears through it
            const hair = shell([0.0845, 0.1125, 0.097], (v, front) => {
                const line = front > 0.05 ? 0.062 - 0.03 * Math.abs(v.x) / 0.08 : front > -0.35 ? 0.012 - 0.06 * (0.05 - front) : -0.05;
                const in_ = Math.max(0, Math.min(1, (line - v.y) / 0.016));
                v.multiplyScalar(1 - 0.16 * in_ + 0.02 * (1 - in_) * Math.sin(v.x * 190 + v.z * 60) * Math.sin(v.z * 150 + v.y * 40));
            });
            const ball = (x, y, z, sx, sy, sz) => ({ geometry: new THREE.SphereGeometry(1, 14, 10), matrix: at(x, y, z, 0, new V(sx, sy, sz)) });
            const bare_ = [{ geometry: skin, hex: 0xb98a6c }, { ...ball(0, -0.052, 0.0815, 0.021, 0.0055, 0.006), hex: 0x9a5f50 }];
            bare_.push({ geometry: new THREE.CylinderGeometry(0.052, 0.06, 0.15, 20), matrix: at(0, -0.125, -0.022), hex: 0xb08266 });
            for (const side of [-1, 1]) bare_.push({ ...ball(side * 0.08, -0.002, -0.004, 0.008, 0.026, 0.015), hex: 0xb07f63 });
            RiderDetail.headParts = {
                hair, bare: bare_, heads: {},
                soft: RiderDetail.join([{ geometry: skin, hex: 0xb98a6c }, { geometry: cloth, hex: 0x1b1c20 }]),
                hard: RiderDetail.join(glasses),
                matt: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0 }),
                gloss: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, metalness: 0.3, envMapIntensity: 1.6 })
            };
        }
        const H = RiderDetail.headParts, head = new THREE.Group();
        head.name = 'face';
        const soft = bare === null ? H.soft : H.heads[bare] || (H.heads[bare] = RiderDetail.join([...H.bare, { geometry: H.hair, hex: bare }]));
        head.add(new THREE.Mesh(soft, H.matt), new THREE.Mesh(H.hard, H.gloss));
        return head;
    }

    // An open gloved hand that hangs: the wrist up, the fingers down and a little bent, the thumb ahead (+z), the palm
    // to the rider's own side (-x for his left hand)
    static hand(side) {
        const made = RiderDetail.hands || (RiderDetail.hands = {});
        if (made[side]) return made[side];
        const parts = [], V = THREE.Vector3;
        const blob = (sx, sy, sz, x, y, z, power) => {
            const g = new THREE.SphereGeometry(1, 14, 12), p = g.attributes.position, q = c => Math.sign(c) * Math.abs(c) ** power;
            for (let i = 0; i < p.count; i++) p.setXYZ(i, q(p.getX(i)) * sx + x, q(p.getY(i)) * sy + y, q(p.getZ(i)) * sz + z);
            g.computeVertexNormals();
            parts.push({ geometry: g });
        };
        const bone = (from, to, radius) => {
            const line = new V().subVectors(to, from), length = line.length();
            const g = new THREE.CapsuleGeometry(radius, length, 3, 8);
            g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), line.normalize()));
            g.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
            parts.push({ geometry: g });
        };
        // The palm, the cuff over the wrist and the hard knuckles
        blob(0.019, 0.046, 0.044, 0, -0.004, 0, 0.62);
        blob(0.03, 0.028, 0.038, 0, 0.05, 0, 0.7);
        blob(0.007, 0.011, 0.036, 0.018, -0.036, 0.001, 0.6);
        [[0.031, 0.04, 0.033, 0.0112], [0.0105, 0.045, 0.036, 0.0116], [-0.0105, 0.042, 0.034, 0.0112], [-0.031, 0.034, 0.027, 0.0102]].forEach(([z, a, b, r], i) => {
            const bend = 0.28 + 0.09 * i, more = bend + 0.5 + 0.05 * i, root = new V(0.002, -0.043, z);
            const mid = root.clone().add(new V(-Math.sin(bend) * a, -Math.cos(bend) * a, z * 0.05)), tip = mid.clone().add(new V(-Math.sin(more) * b, -Math.cos(more) * b, -z * 0.1));
            bone(root, mid, r); bone(mid, tip, r * 0.93);
        });
        const root = new V(-0.006, 0.014, 0.036), mid = new V(-0.016, -0.02, 0.062), tip = new V(-0.024, -0.05, 0.066);
        bone(root, mid, 0.0135); bone(mid, tip, 0.0118);
        const g = RiderDetail.join(parts);
        if (side < 0) {
            // (the other hand is this one in a mirror, its faces turned back out)
            for (const a of [g.attributes.position, g.attributes.normal]) for (let i = 0; i < a.count; i += 3) {
                const p = [0, 1, 2].map(c => [a.getX(i + c), a.getY(i + c), a.getZ(i + c)]);
                [0, 2, 1].forEach((from, c) => a.setXYZ(i + c, -p[from][0], p[from][1], p[from][2]));
            }
        }
        return (made[side] = RiderDetail.wrap(g, 'plain'));
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { RiderDetail };
