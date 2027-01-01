// What a hit does to a drawn vehicle (Wreck): the panels round the point of the hit are cut finer and pushed in, the
// small parts there (a mirror, a number plate) come off as pieces of their own, the panes and the lamps' lenses crack or
// shatter and the paint is scraped. It works on any model: nothing is made for it in Blender, and it is all taken back by undo()
const Damage = (() => {
    const RULE = {
        // The dent's reach round the point for each metre it is deep, and its least and most (m); panels are cut until no
        // edge in it is longer than cutM; `crumple` is the share of the depth that folds this way and that
        reach: 2.4, leastM: 0.45, mostM: 1.5, cutM: 0.14, crumple: 0.24,
        // A part that may come off: its size (m), and how near the hit its middle is, in dents' reaches
        partM: [0.05, 0.6], partNear: 1, partTris: 500,
        // A pane cracks this far past the dent, and paint is scraped this much of it
        glassPast: 0.6, scrape: 0.95, liftM: 0.004,
        // Glass is laminated and sits in rubber: it cracks from a dent of crackM and sheds pieces from one of shedM (m)
        crackM: 0.24, shedM: 0.36,
        // A lamp's lens is brittle and stands in the first place that is hit: it cracks from a dent of lensCrackM and is in
        // pieces from one of lensM, within lensPast of the dent (m)
        lensCrackM: 0.015, lensM: 0.045, lensPast: 0.12,
        // A mirror breaks off from a dent of mirrorM, within this far of the dent (m)
        mirrorM: 0.04, mirrorPast: 0.35,
        // A bike's mirror reaches this far out at least (m, from its middle)
        barM: 0.24
    };
    const V = () => new THREE.Vector3();

    // Smooth noise over space, -1 to 1: what two panels do on their shared edge is the same
    function noise(x, y, z) {
        return (Math.sin(x * 11.3 + Math.sin(y * 7.1) * 2) + Math.sin(y * 13.7 + Math.sin(z * 8.3) * 2) + Math.sin(z * 12.1 + Math.sin(x * 9.7) * 2)) / 3;
    }

    // The colours of the lamps' lenses
    const TINTS = { red: 0xc01810, amber: 0xe08018, clear: 0xd4e6ea };

    // The cracks and the scratches, drawn once
    let looks = null;
    function materials() {
        if (looks) return looks;
        let state = 7;
        const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
        const canvas = (paint) => {
            const c = document.createElement('canvas');
            c.width = c.height = 512;
            paint(c.getContext('2d'));
            const map = new THREE.CanvasTexture(c);
            map.anisotropy = 4;
            return map;
        };
        const cracks = canvas(g => {
            g.translate(256, 256);
            g.strokeStyle = '#fff';
            const rays = Array.from({ length: 15 }, (_, i) => (i + random() * 0.8) / 15 * Math.PI * 2), at = [];
            for (const angle of rays) {
                let a = angle, x = 0, y = 0;
                const far = 110 + random() * 135, line = [[0, 0]];
                for (let r = 0; r < far; r += 14) { a += (random() - 0.5) * 0.22; x += Math.cos(a) * 14; y += Math.sin(a) * 14; line.push([x, y]); }
                at.push(line);
                for (let i = 1; i < line.length; i++) {
                    g.globalAlpha = 1 - i / line.length * 0.75;
                    g.lineWidth = 3 - 2.2 * i / line.length;
                    g.beginPath(); g.moveTo(...line[i - 1]); g.lineTo(...line[i]); g.stroke();
                }
            }
            // (the rings between the rays, close together at the middle)
            for (const ring of [1, 2, 3, 5, 7, 10, 13]) for (let i = 0; i < at.length; i++) {
                const p = at[i][ring], q = at[(i + 1) % at.length][ring + (random() < 0.3 ? 1 : 0)];
                if (!p || !q || random() < 0.12 + ring * 0.03) continue;
                g.globalAlpha = 0.95 - ring * 0.045;
                g.lineWidth = 1.6;
                g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke();
            }
            const white = g.createRadialGradient(0, 0, 4, 0, 0, 58);
            white.addColorStop(0, 'rgba(255,255,255,.75)'); white.addColorStop(1, 'rgba(255,255,255,0)');
            g.globalAlpha = 1; g.fillStyle = white; g.fillRect(-60, -60, 120, 120);
        });
        const scratches = canvas(g => {
            for (let i = 0; i < 120; i++) {
                const y = 256 + (random() + random() - 1) * 235, x = 256 + (random() - 0.5) * 230, long = (60 + random() * 260) * (1 - Math.abs(y - 256) / 300);
                const bare = random() < 0.62, light = bare ? 95 + random() * 65 : 18 + random() * 25;
                g.strokeStyle = `rgba(${light},${light},${light + 4},${0.25 + random() * 0.45})`;
                g.lineWidth = random() < 0.12 ? 3 + random() * 5 : 0.6 + random() * 1.6;
                g.lineCap = 'round';
                g.beginPath(); g.moveTo(x - long / 2, y + (random() - 0.5) * 8); g.lineTo(x + long / 2, y + (random() - 0.5) * 8); g.stroke();
            }
            // (gone toward the edges, so no straight side of it shows)
            g.globalCompositeOperation = 'destination-in';
            const round = g.createRadialGradient(256, 256, 90, 256, 256, 252);
            round.addColorStop(0, '#fff'); round.addColorStop(1, 'rgba(255,255,255,0)');
            g.fillStyle = round; g.fillRect(0, 0, 512, 512);
        });
        // A broken lamp: the dark of its socket, and what is left of the lens standing in it, coloured as the lens was
        const socket = canvas(g => {
            g.fillStyle = '#17181a'; g.fillRect(0, 0, 512, 512);
            const bowl = g.createRadialGradient(256, 256, 10, 256, 256, 190);
            bowl.addColorStop(0, 'rgba(0,0,0,.8)'); bowl.addColorStop(0.55, 'rgba(70,72,76,.5)'); bowl.addColorStop(1, 'rgba(0,0,0,.5)');
            g.fillStyle = bowl; g.fillRect(0, 0, 512, 512);
            for (let i = 0; i < 34; i++) {
                const a = i / 34 * Math.PI * 2 + random() * 0.2, far = 120 + random() * 130, x = 256 + Math.cos(a) * far, y = 256 + Math.sin(a) * far, long = 18 + random() * 46;
                g.fillStyle = `rgba(255,255,255,${0.55 + random() * 0.45})`;
                g.beginPath(); g.moveTo(x, y);
                for (const turn of [0.3, 1.9 + random(), 3.8 + random()]) g.lineTo(x + Math.cos(a + turn) * long * (0.4 + random() * 0.6), y + Math.sin(a + turn) * long * (0.4 + random() * 0.6));
                g.closePath(); g.fill();
            }
        });
        const on = (map, name) => Object.assign(new THREE.MeshLambertMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { name });
        looks = { glass: on(cracks, 'cracks'), paint: on(scratches, 'scratches'),
            spark: Object.assign(new THREE.LineBasicMaterial({ color: new THREE.Color(5, 2.3, 0.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), { name: 'sparks' }),
            shard: Object.assign(new THREE.MeshLambertMaterial({ color: 0xd4e6ea, transparent: true, opacity: 0.75, side: THREE.DoubleSide }), { name: 'shards' }) };
        for (const tint of Object.values(TINTS)) {
            looks[`socket${tint}`] = Object.assign(new THREE.MeshLambertMaterial({ map: socket, color: tint, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { name: 'broken_lamp' });
            looks[`shard${tint}`] = Object.assign(looks.shard.clone(), { name: 'shards' });
            looks[`shard${tint}`].color.setHex(tint);
        }
        return looks;
    }

    // The shards of a lens of a colour, or of a pane (null)
    const shards = (tint = null) => materials()[tint === null ? 'shard' : `shard${tint}`];

    // One of each look, for the frame that builds the shaders before a ride (Game.warmKept)
    function warm() {
        const group = new THREE.Group(), shape = new THREE.PlaneGeometry(0.01, 0.01);
        for (const material of Object.values(materials())) group.add(Object.assign(material.isLineBasicMaterial ? new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0.01, 0], 3)), material) : new THREE.Mesh(shape, material), { frustumCulled: false }));
        group.position.set(0, -10000, 0);
        return group;
    }

    // A geometry's numbers as plain lists that can grow, and back again in the types they came in
    function open(geometry) {
        const at = {};
        for (const [name, a] of Object.entries(geometry.attributes)) {
            const size = a.itemSize, step = a.isInterleavedBufferAttribute ? a.data.stride : size, from = a.isInterleavedBufferAttribute ? a.offset : 0, source = a.isInterleavedBufferAttribute ? a.data.array : a.array;
            const list = new Array(a.count * size);
            for (let i = 0; i < a.count; i++) for (let k = 0; k < size; k++) list[i * size + k] = source[i * step + from + k];
            at[name] = { list, size, normalized: a.normalized, type: source.constructor };
        }
        const index = geometry.index ? Array.from(geometry.index.array) : Array.from({ length: geometry.attributes.position.count }, (_, i) => i);
        return { at, index };
    }

    function close({ at, index }, like) {
        const geometry = new THREE.BufferGeometry();
        for (const [name, { list, size, normalized, type }] of Object.entries(at)) geometry.setAttribute(name, new THREE.BufferAttribute(new type(list), size, normalized));
        const count = at.position.list.length / at.position.size;
        geometry.setIndex(new THREE.BufferAttribute(count > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1));
        // (what is hit has been drawn: its colours are linear by now, and Graphics is not to make them so again)
        geometry.userData = { ...like.userData, shared: false, linearColors: true };
        geometry.computeBoundingSphere();
        geometry.computeBoundingBox();
        return geometry;
    }

    // What a stored whole number of a normalised attribute stands for
    const unitOf = ({ normalized, type }) => (!normalized || type === Float32Array ? 1 : { Int8Array: 127, Uint8Array: 255, Int16Array: 32767, Uint16Array: 65535 }[type.name] || 1);

    // The triangles near `p` cut until no edge there is longer than `cut`. An edge is cut by its own length and place
    // alone, so the panel on its other side is cut the same and no gap opens
    function refine(data, p, reach, cut) {
        const P = data.at.position, unit = unitOf(P), X = (i, k) => P.list[i * P.size + k] / unit;
        for (let pass = 0; pass < 4; pass++) {
            const halves = new Map(), next = [];
            let cutAny = false;
            const half = (i, j) => {
                const dx = X(i, 0) - X(j, 0), dy = X(i, 1) - X(j, 1), dz = X(i, 2) - X(j, 2);
                if (dx * dx + dy * dy + dz * dz <= cut * cut) return -1;
                const mx = (X(i, 0) + X(j, 0)) / 2 - p.x, my = (X(i, 1) + X(j, 1)) / 2 - p.y, mz = (X(i, 2) + X(j, 2)) / 2 - p.z;
                const near = reach + Math.sqrt(dx * dx + dy * dy + dz * dz) / 2;
                if (mx * mx + my * my + mz * mz > near * near) return -1;
                const key = i < j ? i * 1048576 + j : j * 1048576 + i;
                if (halves.has(key)) return halves.get(key);
                const made = P.list.length / P.size;
                for (const a of Object.values(data.at)) for (let k = 0; k < a.size; k++) {
                    const v = (a.list[i * a.size + k] + a.list[j * a.size + k]) / 2;
                    a.list.push(a.type === Float32Array ? v : Math.round(v));
                }
                halves.set(key, made);
                return made;
            };
            for (let t = 0; t < data.index.length; t += 3) {
                const a = data.index[t], b = data.index[t + 1], c = data.index[t + 2];
                const ab = half(a, b), bc = half(b, c), ca = half(c, a), n = (ab >= 0) + (bc >= 0) + (ca >= 0);
                if (!n) { next.push(a, b, c); continue; }
                cutAny = true;
                if (n === 3) next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
                else if (n === 1) {
                    if (ab >= 0) next.push(a, ab, c, ab, b, c);
                    else if (bc >= 0) next.push(b, bc, a, bc, c, a);
                    else next.push(c, ca, b, ca, a, b);
                } else if (ab < 0) next.push(c, ca, bc, ca, a, b, ca, b, bc);
                else if (bc < 0) next.push(a, ab, ca, ab, b, c, ab, c, ca);
                else next.push(b, bc, ab, bc, c, a, bc, a, ab);
            }
            data.index = next;
            if (!cutAny || next.length > 90000) break;
        }
    }

    // The parts of a mesh that hold together (triangles that share a corner), each {tris, middle, size}
    function islands(data) {
        const P = data.at.position, unit = unitOf(P), count = P.list.length / P.size, up = new Int32Array(count);
        const find = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
        const at = new Map();
        // (a place to the millimetre as one number: as text it took most of the time of a hit)
        for (let i = 0; i < count; i++) {
            const o = i * P.size, key = ((Math.round(P.list[o] / unit * 1000) + 32768) * 65536 + Math.round(P.list[o + 1] / unit * 1000) + 32768) * 65536 + Math.round(P.list[o + 2] / unit * 1000) + 32768;
            if (at.has(key)) up[i] = at.get(key);
            else { at.set(key, i); up[i] = i; }
        }
        for (let t = 0; t < data.index.length; t += 3) {
            const a = find(data.index[t]);
            up[find(data.index[t + 1])] = a;
            up[find(data.index[t + 2])] = find(a);
        }
        const found = new Map();
        for (let t = 0; t < data.index.length; t += 3) {
            const root = find(data.index[t]);
            let one = found.get(root);
            if (!one) found.set(root, one = { tris: [], low: [Infinity, Infinity, Infinity], high: [-Infinity, -Infinity, -Infinity] });
            one.tris.push(t);
            for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) {
                const v = P.list[data.index[t + c] * P.size + k] / unit;
                if (v < one.low[k]) one.low[k] = v;
                if (v > one.high[k]) one.high[k] = v;
            }
        }
        return [...found.values()].map(({ tris, low, high }) => ({ tris, low, high, middle: V().set((low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2), size: Math.hypot(high[0] - low[0], high[1] - low[1], high[2] - low[2]) }));
    }

    // The vertices near `p` pushed along `dir` by `depth`, most at the middle, with folds in it, and their normals from
    // the panels as they lie now
    function push(data, p, dir, depth, reach) {
        const P = data.at.position, unit = unitOf(P), N = data.at.normal, moved = new Uint8Array(P.list.length / P.size);
        const store = (list, i, v, type) => { list[i] = type === Float32Array ? v : Math.round(v); };
        let any = false;
        for (let i = 0; i < moved.length; i++) {
            const o = i * P.size, x = P.list[o] / unit, y = P.list[o + 1] / unit, z = P.list[o + 2] / unit;
            const d = Math.hypot(x - p.x, y - p.y, z - p.z) / reach;
            if (d >= 1) continue;
            const f = (1 - d * d) ** 2 * depth, fold = f * RULE.crumple, n = f * (0.85 + 0.35 * noise(x * 0.8, y * 0.8, z * 0.8));
            store(P.list, o, (x + dir.x * n + fold * noise(y * 0.9, z * 0.8, x * 0.7)) * unit, P.type);
            store(P.list, o + 1, (y + dir.y * n + fold * noise(z * 0.8, x * 0.9, y * 0.7)) * unit, P.type);
            store(P.list, o + 2, (z + dir.z * n + fold * noise(x * 0.8, y * 0.95, z * 0.7)) * unit, P.type);
            moved[i] = 1;
            any = true;
        }
        if (!any || !N) return any;
        const sum = new Float32Array(moved.length * 3), a = V(), b = V(), c = V();
        const get = (i, out) => out.set(P.list[i * P.size], P.list[i * P.size + 1], P.list[i * P.size + 2]);
        for (let t = 0; t < data.index.length; t += 3) {
            const i = data.index[t], j = data.index[t + 1], k = data.index[t + 2];
            if (!moved[i] && !moved[j] && !moved[k]) continue;
            get(i, a); get(j, b).sub(a); get(k, c).sub(a); b.cross(c);
            for (const v of [i, j, k]) { sum[v * 3] += b.x; sum[v * 3 + 1] += b.y; sum[v * 3 + 2] += b.z; }
        }
        const scale = unitOf(N);
        for (let i = 0; i < moved.length; i++) {
            if (!moved[i]) continue;
            const far = Math.hypot(sum[i * 3], sum[i * 3 + 1], sum[i * 3 + 2]);
            if (far > 0) for (let k = 0; k < 3; k++) store(N.list, i * N.size + k, sum[i * 3 + k] / far * scale, N.type);
        }
        return any;
    }

    // The triangles that `take` says, once more, a little off the panel, with the crack or the scratches laid flat over
    // them about `p` (`along` is the way of the scratches), `wide` metres across
    function overlay(data, p, along, wide, take) {
        const P = data.at.position, unit = unitOf(P), a = V(), b = V(), c = V(), n = V(), mean = V(), picked = [];
        const get = (i, out) => out.set(P.list[i * P.size] / unit, P.list[i * P.size + 1] / unit, P.list[i * P.size + 2] / unit);
        for (let t = 0; t < data.index.length; t += 3) {
            get(data.index[t], a); get(data.index[t + 1], b); get(data.index[t + 2], c);
            n.subVectors(b, a).cross(mean.subVectors(c, a));
            if (n.lengthSq() > 1e-14 && take(a, b, c, n.normalize())) picked.push(t);
        }
        if (!picked.length) return null;
        mean.set(0, 0, 0);
        for (const t of picked) { get(data.index[t], a); get(data.index[t + 1], b).sub(a); get(data.index[t + 2], c).sub(a); mean.add(b.cross(c)); }
        if (mean.lengthSq() < 1e-12) mean.set(0, 1, 0);
        const u = V().copy(along).addScaledVector(mean.normalize(), -along.dot(mean));
        // (a push square into the panel has no way along it: the scratches lie level)
        if (u.lengthSq() < 0.09) u.set(0, 1, 0).cross(mean);
        if (u.lengthSq() < 1e-4) u.set(1, 0, 0);
        const v = V().crossVectors(mean, u.normalize()), position = [], normal = [], uv = [];
        for (const t of picked) {
            const at = [get(data.index[t], V()), get(data.index[t + 1], V()), get(data.index[t + 2], V())];
            n.subVectors(at[1], at[0]).cross(c.subVectors(at[2], at[0])).normalize();
            for (const q of at) {
                position.push(q.x + n.x * RULE.liftM, q.y + n.y * RULE.liftM, q.z + n.z * RULE.liftM);
                normal.push(n.x, n.y, n.z);
                c.subVectors(q, p);
                uv.push(0.5 + c.dot(u) / wide, 0.5 + c.dot(v) / wide);
            }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        return geometry;
    }

    const isGlass = (m) => /glass/.test(m.name || '') || (m.transparent && m.opacity < 0.9 && !/indicator|brake|lens/.test(m.name || ''));
    const isLens = (m) => /^(headlight|taillight|indicator|signal|brake|reflector|lens|lens_red|lamp_lens|lamp_reflector)$/.test(m.name || '');
    const isPaint = (m) => /^(paint|joined|accent|carbon|alu|chrome|luggage|trim)/.test(m.name || '') || m.metalness > 0.5;
    const PEOPLE = /people|driver_|passenger/;

    // The colour of a lens: red, amber or clear, by what it is made of
    const tintOf = (m) => (/taillight|brake|red/.test(m.name) ? TINTS.red : /indicator|signal/.test(m.name) ? TINTS.amber : TINTS.clear);

    // A finish as it is off the vehicle: the same one, with no glow (its wires are cut)
    const dark = new WeakMap();
    function unlit(material) {
        if (!material.emissive || !(material.emissiveIntensity > 0) || material.emissive.getHex() === 0) return material;
        if (!dark.has(material)) {
            const off = material.clone();
            // (a clone leaves these two behind)
            off.onBeforeCompile = material.onBeforeCompile;
            off.customProgramCacheKey = material.customProgramCacheKey;
            off.emissive.setHex(0);
            dark.set(material, off);
        }
        return dark.get(material);
    }

    // One vehicle's damage. `skip(object)`: what is under `root` and is not the vehicle (its rider)
    class Body {
        // (`kind`: whose mirrors it has, CrashPhysics.KINDS)
        constructor(root, skip = () => false, kind = 'bike') {
            Object.assign(this, { root, skip, kind, was: new Map(), added: [], hits: [] });
        }

        meshes() {
            const list = [];
            const walk = (o) => {
                if (this.skip(o) || PEOPLE.test(o.name) || o.userData.damage) return;
                if (o.isMesh && (!o.isInstancedMesh || o.userData.single) && !o.isSkinnedMesh && o.visible && !Array.isArray(o.material) && o.geometry.attributes.position && !o.geometry.morphAttributes.position) list.push(o);
                // (the near level: a hit is seen from close by)
                for (const child of o.isLOD ? o.children.slice(0, 1) : o.children) walk(child);
            };
            walk(this.root);
            return list;
        }

        // A hit at `point`, pushing along `dir` (both in the world), `depth` metres deep. `parts` the most parts that may
        // come off. Returns the parts: [{mesh, at (world), turn}], and where glass broke
        hit({ point, dir, depth, parts = 0, slide = null, wheels = true, broad = 1 }) {
            this.hits.push({ point: this.root.worldToLocal(point.clone()), dir: dir.clone().applyQuaternion(this.root.getWorldQuaternion(new THREE.Quaternion()).invert()), depth, broad });
            const reach = Math.max(RULE.leastM, Math.min(RULE.mostM, depth * RULE.reach * broad)), looks = materials();
            const into = new THREE.Matrix4(), turn = new THREE.Quaternion(), p = V(), d = V(), along = V(), loose = [], broken = [];
            this.root.updateWorldMatrix(true, true);
            // (a mirror near the hit goes first, whole: the panel it was on is what bends)
            if (depth >= RULE.mirrorM) for (const side of [1, -1]) loose.push(...this.mirror(side, point, reach + RULE.mirrorPast));
            const near = [];
            for (const mesh of this.meshes()) {
                const g = mesh.geometry;
                if (!g.boundingSphere) g.computeBoundingSphere();
                into.copy(mesh.matrixWorld).invert();
                p.copy(point).applyMatrix4(into);
                const scale = 1 / Math.max(1e-6, into.getMaxScaleOnAxis()), glass = isGlass(mesh.material);
                const lens = isLens(mesh.material) && !this.turns(mesh);
                if (glass && depth < RULE.crackM) continue;
                const far = (glass ? reach + RULE.glassPast : lens ? reach + RULE.lensPast : reach) / scale;
                if (p.distanceTo(g.boundingSphere.center) > g.boundingSphere.radius + far) continue;
                if (!wheels && this.turns(mesh)) continue;
                near.push({ mesh, p: p.clone(), scale, glass, lens, reach: reach / scale, data: open(g) });
            }
            // The small parts nearest the hit come off first, before anything is bent
            if (parts > 0) {
                const all = [];
                for (const one of near) for (const island of islands(one.data)) {
                    const size = island.size * one.scale, gap = island.middle.distanceTo(one.p) * one.scale;
                    if (one.glass || one.lens || this.turns(one.mesh) || size < RULE.partM[0] || size > RULE.partM[1] || island.tris.length > RULE.partTris || gap > reach * RULE.partNear + size / 2) continue;
                    all.push({ one, island, gap: gap - size });
                }
                all.sort((a, b) => a.gap - b.gap);
                for (const { one, island } of all.slice(0, parts)) {
                    loose.push(this.take(one, island));
                    const gone = one.gone || (one.gone = new Set());
                    for (const t of island.tris) gone.add(t);
                }
                for (const one of near) if (one.gone) one.data.index = one.data.index.filter((_, i) => !one.gone.has(i - i % 3));
            }
            for (const one of near) {
                const { mesh, data } = one;
                turn.copy(mesh.getWorldQuaternion(new THREE.Quaternion())).invert();
                d.copy(dir).applyQuaternion(turn).normalize();
                along.copy(slide || dir).applyQuaternion(turn).normalize();
                refine(data, one.p, one.reach, RULE.cutM / one.scale);
                const bent = push(data, one.p, d, depth / one.scale, one.reach);
                const hurt = one.lens && this.lenses(one, along, depth, broken);
                if (!bent && !one.gone && !one.glass && !hurt) continue;
                this.put(mesh, close(data, mesh.geometry));
                const wide = (one.glass ? 2 * (reach * 0.6 + RULE.glassPast * 0.6) : 2 * reach * RULE.scrape) / one.scale, past = wide * 0.5;
                if (this.turns(mesh)) continue;
                if (one.glass) {
                    // (a crack starts from the pane's own point nearest the hit)
                    const centre = this.nearest(data, one.p);
                    if (!centre) continue;
                    const crack = overlay(data, centre, along, wide, (a, b, c) => Math.min(a.distanceTo(centre), b.distanceTo(centre), c.distanceTo(centre)) < past);
                    if (crack) { this.add(mesh, crack, looks.glass); if (depth >= RULE.shedM) broken.push({ at: centre.clone().applyMatrix4(mesh.matrixWorld), tint: null }); }
                } else if (isPaint(mesh.material) || (mesh.userData.single && mesh.material.vertexColors)) {
                    const scrape = overlay(data, one.p, along, wide, (a, b, c, n) => n.dot(d) < 0.2 && Math.min(a.distanceTo(one.p), b.distanceTo(one.p), c.distanceTo(one.p)) < past);
                    if (scrape) this.add(mesh, scrape, looks.paint);
                }
            }
            return { loose, broken };
        }

        // The lenses of one lamp mesh near a hit: cracked, or gone from it with a dark socket and the rests of the lens in their
        // place, which nothing lights. Adds where one broke to `broken`, with the lens's colour. Returns whether any did
        lenses({ mesh, data, p, scale, reach }, along, depth, broken) {
            if (depth < RULE.lensCrackM) return false;
            const looks = materials(), gone = new Set();
            for (const island of islands(data)) {
                if ((island.middle.distanceTo(p) - island.size / 2) * scale > reach * scale + RULE.lensPast) continue;
                const own = { at: data.at, index: island.tris.flatMap(t => [data.index[t], data.index[t + 1], data.index[t + 2]]) };
                const breaks = depth >= RULE.lensM, tint = tintOf(mesh.material);
                const over = overlay(own, island.middle, along, island.size * (breaks ? 1.05 : 0.8), () => true);
                if (over) this.add(mesh, over, breaks ? looks[`socket${tint}`] : looks.glass);
                if (!breaks) continue;
                for (const t of island.tris) gone.add(t);
                broken.push({ at: island.middle.clone().applyMatrix4(mesh.matrixWorld), tint });
            }
            if (gone.size) data.index = data.index.filter((_, i) => !gone.has(i - i % 3));
            return gone.size > 0;
        }

        // The shells the mirror on a side (1 its left) is made of, by mesh: what stands out past a car's body, or over the
        // grips of a bike, and lies together. Read off the drawn model, so every car and bike has them (a car's group stands
        // 0.32 m over the road)
        mirrorShells(side) {
            const car = this.kind !== 'bike', size = car && CrashPhysics.KINDS[this.kind], inverse = new THREE.Matrix4(), box = new THREE.Box3(), shells = [];
            if (car && !size) return [];
            const out = car ? size.width / 2 + 0.02 : RULE.barM;
            this.root.updateWorldMatrix(true, true);
            inverse.copy(this.root.matrixWorld).invert();
            const ends = [];
            for (const mesh of this.meshes()) {
                const g = mesh.geometry, into = new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
                if (this.turns(mesh)) continue;
                if (!g.boundingBox) g.computeBoundingBox();
                box.copy(g.boundingBox).applyMatrix4(into);
                if ((side > 0 ? box.max.x : -box.min.x) < out || box.max.y < (car ? 0.45 : 0.7)) continue;
                const data = open(g);
                for (const island of islands(data)) {
                    box.min.fromArray(island.low); box.max.fromArray(island.high);
                    box.applyMatrix4(into);
                    const far = side > 0 ? box.max.x : -box.min.x, near = side > 0 ? box.min.x : -box.max.x;
                    const shell = { mesh, data, island, far, near, top: box.max.y, low: box.min.y, z: (box.min.z + box.max.z) / 2, middle: box.getCenter(V()) };
                    if (!car && shell.z > 0.1 && shell.low > 0.75 && shell.top - shell.low < 0.08 && near > 0) ends.push(shell);
                    if (far >= out && near > (car ? size.width * 0.35 : 0.1) && island.size < 1.2 && shell.low > (car ? 0.45 : 0.7)) shells.push(shell);
                }
            }
            // (the end of the bar: the lowest of what reaches furthest out, as a flat mirror can reach as far)
            const wide = ends.reduce((far, one) => Math.max(far, one.far), 0), bar = ends.reduce((top, one) => (one.far > wide - 0.06 ? Math.min(top, one.top) : top), 1.2);
            const own = car ? shells : shells.filter(one => one.top > bar + 0.05);
            const head = own.reduce((best, one) => (!best || one.far > best.far ? one : best), null);
            return head ? own.filter(one => one.middle.distanceTo(head.middle) < (car ? 0.55 : 0.3)) : [];
        }

        // Breaks the mirror on a side off (with `point` and `within`, both in the world, only one that near). Returns it as a
        // list of the one part, empty where there is none
        mirror(side, point = null, within = 0) {
            if (Mirrors.gone(this.root, side)) return [];
            const shells = this.mirrorShells(side);
            if (!shells.length) return [];
            const middle = shells.reduce((sum, one) => sum.add(one.middle), V()).divideScalar(shells.length).applyMatrix4(this.root.matrixWorld);
            if (point && middle.distanceTo(point) > within) return [];
            Mirrors.lose(this.root, side);
            const whole = new THREE.Group(), gone = new Map();
            whole.position.copy(middle);
            let size = 0;
            for (const one of shells) {
                const piece = this.take(one, one.island);
                size = Math.max(size, piece.userData.size);
                for (const inner of [...piece.children]) { inner.position.add(piece.position).sub(middle); whole.add(inner); }
                if (!gone.has(one.mesh)) gone.set(one.mesh, { data: one.data, tris: new Set() });
                for (const t of one.island.tris) gone.get(one.mesh).tris.add(t);
            }
            for (const [mesh, { data, tris }] of gone) {
                data.index = data.index.filter((_, i) => !tris.has(i - i % 3));
                this.put(mesh, close(data, mesh.geometry));
            }
            whole.userData.size = size;
            return [whole];
        }

        // The side it slides on, scraped from end to end. `side` 1 its left (+x), `length` its own
        scrape(side, length = 2) {
            const looks = materials(), into = new THREE.Matrix4(), inverse = new THREE.Matrix4();
            this.root.updateWorldMatrix(true, true);
            inverse.copy(this.root.matrixWorld).invert();
            const low = [];
            for (const mesh of this.meshes()) {
                if (this.turns(mesh) || !isPaint(mesh.material)) continue;
                if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
                into.multiplyMatrices(inverse, mesh.matrixWorld);
                const box = mesh.geometry.boundingBox.clone().applyMatrix4(into);
                low.push({ mesh, box, into: into.clone(), far: side > 0 ? box.max.x : -box.min.x });
            }
            const out = low.reduce((m, one) => Math.max(m, one.far), 0);
            for (const { mesh, into, far } of low) {
                if (far < out * 0.35) continue;
                const back = into.clone().invert(), x = V().set(side, 0, 0).transformDirection(back), z = V().set(0, 0, 1).transformDirection(back), data = open(mesh.geometry), q = V();
                const outer = (v) => q.copy(v).applyMatrix4(into).x * side;
                const g = overlay(data, V().set(side * out, 0.35, 0).applyMatrix4(back), z, length * 1.15, (a, b, c, n) => n.dot(x) > 0.35 && Math.max(outer(a), outer(b), outer(c)) > out * 0.35);
                if (g) this.add(mesh, g, looks.paint);
            }
        }

        // Whether a mesh is on a wheel, a disc or a hub, whose turning would carry a crack round
        turns(mesh) {
            for (let o = mesh; o && o !== this.root; o = o.parent) if (/wheel|disc|hub/i.test(o.name) || o.userData.turns) return true;
            return false;
        }

        // Whether anything of `part` has been pushed in
        bent(part) {
            let bent = false;
            if (part) part.traverse(o => { bent = bent || this.was.has(o); });
            return bent;
        }

        nearest(data, p) {
            const P = data.at.position, unit = unitOf(P), out = V(), v = V();
            let best = Infinity;
            for (const i of data.index) {
                v.set(P.list[i * P.size] / unit, P.list[i * P.size + 1] / unit, P.list[i * P.size + 2] / unit);
                const far = v.distanceToSquared(p);
                if (far < best) { best = far; out.copy(v); }
            }
            return best < Infinity ? out : null;
        }

        // A part as a mesh of its own, about its own middle
        take({ mesh, data }, island) {
            const map = new Map(), at = {}, index = [];
            for (const [name, a] of Object.entries(data.at)) at[name] = { ...a, list: [] };
            for (const t of island.tris) for (let c = 0; c < 3; c++) {
                const i = data.index[t + c];
                if (!map.has(i)) {
                    map.set(i, map.size);
                    for (const [name, a] of Object.entries(data.at)) for (let k = 0; k < a.size; k++) at[name].list.push(a.list[i * a.size + k]);
                }
                index.push(map.get(i));
            }
            const geometry = close({ at, index }, mesh.geometry), single = mesh.userData.single, piece = new THREE.Group();
            // (off an instance of one, the same: its shader is built)
            const finish = unlit(mesh.material), inner = single ? new THREE.InstancedMesh(geometry, finish, 1) : new THREE.Mesh(geometry, finish);
            if (single) { inner.setMatrixAt(0, new THREE.Matrix4()); inner.instanceColor = mesh.instanceColor; inner.frustumCulled = false; }
            inner.castShadow = true;
            piece.add(inner);
            const middle = island.middle.clone().applyMatrix4(mesh.matrixWorld), q = new THREE.Quaternion(), size = V();
            mesh.matrixWorld.decompose(inner.position, q, size);
            inner.quaternion.copy(q);
            inner.scale.copy(size);
            inner.position.sub(middle);
            piece.position.copy(middle);
            piece.userData.size = island.size * size.x;
            return piece;
        }

        put(mesh, geometry) {
            if (!this.was.has(mesh)) this.was.set(mesh, mesh.geometry);
            else mesh.geometry.dispose();
            mesh.geometry = geometry;
        }

        add(mesh, geometry, material) {
            const over = new THREE.Mesh(geometry, material);
            over.userData.damage = true;
            over.renderOrder = 3;
            mesh.add(over);
            this.added.push(over);
        }

        undo() {
            for (const [mesh, geometry] of this.was) { if (mesh.geometry !== geometry) mesh.geometry.dispose(); mesh.geometry = geometry; }
            for (const over of this.added) { over.removeFromParent(); over.geometry.dispose(); }
            this.was.clear();
            this.added.length = 0;
            this.root.userData.mirrorsGone = null;
        }
    }

    return { Body, RULE, TINTS, materials, shards, warm, open, close, refine, islands, push };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = { Damage };
