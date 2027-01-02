// What the film at Lake Brienz (StopFilm, leg 7) makes for its lens: the walnut's crown leaf by leaf in the wind, the clear
// shallows a swan floats on with the rings it sends out, and the ways the swan's neck bends. From the photos of two
// autumns there. Each lives as long as the film.
class LakeProps {
    // The neck as tools/blender/lake.py bends it: where it leaves the breast (y, z), and the way it runs at so many metres
    // along it, degrees over the level, 0 toward -z. HEAD_S the head, which keeps its shape; TIP_S the bill's end
    static get BASE() { return [0.1, -0.27]; }
    static get NECK() { return [[0, 35], [0.14, 88], [0.32, 112], [0.5, 88], [0.62, 30], [0.7, -8], [0.92, -24]]; }
    static get HEAD_S() { return 0.66; }
    static get TIP_S() { return 0.92; }
    // Bent to the water, and stretched straight up
    static get DOWN() { return [[0, 40], [0.14, 72], [0.3, 34], [0.46, -28], [0.6, -64], [0.66, -68]]; }
    static get TALL() { return [[0, 62], [0.14, 90], [0.32, 94], [0.5, 90], [0.6, 74], [0.66, 30]]; }

    static smooth(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

    static along(knots, s) {
        for (let k = 1; k < knots.length; k++) if (s <= knots[k][0]) return knots[k - 1][1] + (knots[k][1] - knots[k - 1][1]) * LakeProps.smooth(knots[k - 1][0], knots[k][0], s);
        return knots[knots.length - 1][1];
    }

    // The way the neck runs at `s`, radians, a share `u` from the one shape to the other; the head turns as one
    static angle(s, from, to, u) {
        const rest = LakeProps.along(LakeProps.NECK, s), held = Math.min(s, LakeProps.HEAD_S), own = knots => (knots === LakeProps.restShape ? rest : LakeProps.along(knots, held) + rest - LakeProps.along(LakeProps.NECK, held));
        const a = own(from);
        return (a + (own(to) - a) * u) * Math.PI / 180;
    }
    static get restShape() { return LakeProps.still || (LakeProps.still = LakeProps.NECK); }

    // The neck's middle line, 185 steps of 5 mm: [y, z, angle]
    static line(from, to, u) {
        const out = [];
        let [y, z] = LakeProps.BASE;
        for (let k = 0; k <= 184; k++) {
            const a = LakeProps.angle(k / 200, from, to, u);
            out.push([y, z, a]);
            y += Math.sin(a) / 200;
            z -= Math.cos(a) / 200;
        }
        return out;
    }

    // Where the swan's corners lie on its neck: for each [the step of the line, how far over it], or null on the body.
    // `was` = { at, normal } the file's own
    static hold(was) {
        const rest = LakeProps.line(LakeProps.restShape, LakeProps.restShape, 0), out = [];
        for (let i = 0; i < was.at.length / 3; i++) {
            const x = was.at[i * 3], y = was.at[i * 3 + 1], z = was.at[i * 3 + 2];
            let best = -1, near = Infinity;
            if (z < -0.05 && Math.abs(x) < 0.1) for (let k = 0; k <= 184; k++) { const d = Math.hypot(y - rest[k][0], z - rest[k][1]); if (d < near) { near = d; best = k; } }
            // (no thicker than the neck is there: what lies further off is the breast)
            const thick = 0.045 + 0.05 * (1 - LakeProps.smooth(0, 0.2, best / 200));
            if (best < 1 || near > thick || (y < 0.2 && best < 8)) { out.push(null); continue; }
            const [ly, lz, a] = rest[best];
            out.push([best, (y - ly) * Math.cos(a) + (z - lz) * Math.sin(a), (y - ly) * Math.sin(a) - (z - lz) * Math.cos(a), a]);
        }
        return out;
    }

    static bend(geometry, was, held, from, to, u) {
        const line = LakeProps.line(from, to, u), P = geometry.attributes.position, N = geometry.attributes.normal;
        held.forEach((h, i) => {
            if (!h) return;
            const [k, over, on, a] = h, [y, z, b] = line[k], c = Math.cos(b), s = Math.sin(b), t = b - a, ny = was.normal[i * 3 + 1], nz = was.normal[i * 3 + 2];
            P.setXYZ(i, was.at[i * 3], y + over * c + on * s, z + over * s - on * c);
            // (turned with the line: up toward -z is the way the angle grows)
            N.setXYZ(i, was.normal[i * 3], ny * Math.cos(t) - nz * Math.sin(t), ny * Math.sin(t) + nz * Math.cos(t));
        });
        P.needsUpdate = N.needsUpdate = true;
        return line[184];
    }

    // One leaf of a walnut: seven leaflets on a stalk, the end one the longest, each folded along its rib. It hangs from
    // the origin along +z, 1 long, its upper side +y
    static leaf() {
        const pos = [], nor = [], index = [], put = (root, way, long, wide) => {
            const side = [way[1], -way[0]], base = pos.length / 3, tip = [root[0] + way[0] * long, root[1] + way[1] * long];
            const at = (t, e) => { const w = e * wide * Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.06)) ** 0.8; return [root[0] + way[0] * long * t + side[0] * w, 0.16 * Math.abs(w) - 0.22 * (root[1] + long * t) ** 2 * 0.4 - 0.1 * t * t * long, root[1] + way[1] * long * t + side[1] * w]; };
            const rows = [0, 0.4, 1];
            for (const t of rows) for (const e of [-1, 0, 1]) { pos.push(...(t === 1 ? at(1, 0) : at(t, e))); nor.push(side[0] * -0.25 * e, 0.95, side[1] * -0.25 * e); }
            for (let r = 0; r < rows.length - 1; r++) for (const e of [0, 1]) { const a = base + r * 3 + e, b = a + 1, c = a + 3, d = c + 1; index.push(a, c, b, b, c, d); }
            return tip;
        };
        put([0, 0.62], [0, 1], 0.42, 0.105);
        for (const [z, long] of [[0.56, 0.36], [0.38, 0.32], [0.2, 0.24]]) for (const e of [1, -1]) put([0, z], [0.82 * e, 0.57], long, 0.09);
        const base = pos.length / 3;
        for (const [x, z] of [[-0.006, 0], [0.006, 0], [-0.004, 0.66], [0.004, 0.66]]) { pos.push(x, -0.005 - 0.09 * z * z, z); nor.push(0, 1, 0); }
        index.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setIndex(index);
        return g;
    }

    // The crown: `most` leaves where the far crown's cards hang (`cards`, its mesh), in their colours. `userData.step(t)`
    // moves them, a gust at a time
    static crown(cards, most = 4200) {
        const P = cards.geometry.attributes.position, C = cards.geometry.attributes.color, I = cards.geometry.index, tris = (I ? I.count : P.count) / 3, wild = FilmProps.wild, at = k => (I ? I.getX(k) : k);
        const spots = [];
        for (let k = 0; k < tris; k++) { const a = at(k * 3); spots.push([(P.getX(a) + P.getX(at(k * 3 + 1)) + P.getX(at(k * 3 + 2))) / 3, (P.getY(a) + P.getY(at(k * 3 + 1)) + P.getY(at(k * 3 + 2))) / 3, (P.getZ(a) + P.getZ(at(k * 3 + 1)) + P.getZ(at(k * 3 + 2))) / 3, a]); }
        const look = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0, side: THREE.DoubleSide, emissive: 0x2c3408, emissiveIntensity: 0.55 });
        const mesh = new THREE.InstancedMesh(LakeProps.leaf(), look, most), tone = new THREE.Color(), sets = [];
        for (let k = 0; k < most; k++) {
            const [x, y, z, a] = spots[Math.floor(wild(k * 5 + 1) * spots.length)], turn = Math.atan2(x, z) + (wild(k * 5 + 2) - 0.5) * 2.6;
            sets.push({ p: [x + (wild(k * 5 + 3) - 0.5) * 0.7, y + (wild(k * 5 + 4) - 0.5) * 0.5, z + (wild(k * 5 + 5) - 0.5) * 0.7], turn, droop: 0.35 + 0.75 * wild(k * 3 + 7), roll: (wild(k * 3 + 8) - 0.5) * 0.9, size: 0.24 + 0.12 * wild(k * 3 + 9), at: wild(k * 3 + 10) * 6.28 });
            // (the cards' tones are baked with the crown's own shade: some of it stays)
            tone.setRGB(C.getX(a), C.getY(a), C.getZ(a));
            const light = Math.max(tone.r, tone.g, 0.05), want = 0.16 + 0.12 * wild(k * 3 + 11);
            mesh.setColorAt(k, tone.multiplyScalar(want / light * (0.6 + 0.4 * Math.min(1, light / 0.14))));
        }
        mesh.name = 'film-crown';
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.userData.skipCulling = true;
        const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), s = new THREE.Vector3();
        mesh.userData.step = (t) => {
            sets.forEach((l, k) => {
                // (a gust crosses the crown in two seconds; each leaf shakes on its stalk in it)
                const gust = 0.35 + 0.65 * Math.max(0, Math.sin(t * 1.5 - l.p[0] * 0.5 + l.p[2] * 0.3)), shake = Math.sin(t * (5.2 + l.size * 9) + l.at) * gust;
                m.compose(p.set(l.p[0] + 0.02 * gust, l.p[1] + 0.006 * shake, l.p[2]), q.setFromEuler(e.set(l.droop + 0.13 * shake, l.turn + 0.1 * Math.sin(t * 3.1 + l.at), l.roll + 0.2 * shake)), s.setScalar(l.size));
                mesh.setMatrixAt(k, m);
            });
            mesh.instanceMatrix.needsUpdate = true;
        };
        mesh.userData.step(0);
        return mesh;
    }

    // The bed under shallow water: brown and grey pebbles packed over each other, in 2 m of picture
    static pebbles(n = 1024) {
        const canvas = document.createElement('canvas'), ctx = (canvas.width = canvas.height = n, canvas.getContext('2d')), wild = FilmProps.wild;
        if (!ctx) return null;
        ctx.fillStyle = '#4a3f2e';
        ctx.fillRect(0, 0, n, n);
        for (let k = 0; k < 5200; k++) {
            const late = k / 5200, r = n * (0.021 * (1 - late) ** 1.5 + 0.0045) * (0.7 + 0.6 * wild(k * 7 + 1)), x = wild(k * 7 + 2) * n, y = wild(k * 7 + 3) * n, grey = wild(k * 7 + 4), light = 34 + 24 * wild(k * 7 + 5), turn = wild(k * 7 + 6) * 3.14, flat = 0.72 + 0.25 * wild(k * 7 + 7);
            // (round the edges, so that the picture repeats)
            for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) {
                if (x + dx < -r * 2 || x + dx > n + r * 2 || y + dy < -r * 2 || y + dy > n + r * 2) continue;
                ctx.save();
                ctx.translate(x + dx, y + dy);
                ctx.rotate(turn);
                ctx.fillStyle = 'rgba(28,22,14,0.3)';
                ctx.beginPath(); ctx.ellipse(r * 0.12, r * 0.16, r * 1.1, r * flat * 1.14, 0, 0, 6.29); ctx.fill();
                const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r * 1.05), tone = l => `hsl(${34 + 8 * grey},${Math.round(34 - 26 * grey)}%,${Math.round(l)}%)`;
                g.addColorStop(0, tone(light + 11)); g.addColorStop(0.7, tone(light)); g.addColorStop(1, tone(light - 12));
                ctx.fillStyle = g;
                ctx.beginPath(); ctx.ellipse(0, 0, r, r * flat, 0, 0, 6.29); ctx.fill();
                ctx.restore();
            }
        }
        const map = new THREE.CanvasTexture(canvas);
        map.wrapS = map.wrapT = THREE.RepeatWrapping;
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 8;
        return map;
    }

    // Clear shallows round a place, laid on the lake: the bed, browner at the shore and lost in the lake's own turquoise
    // further out, and over it the water's face. In the site's frame, +z the shore; `reach` m each way, `shore` how far off
    // it is. `userData.ring(x, z, t, size)` drops a ring in, `userData.step(t)` moves the water
    static shallows({ reach = 7, shore = 3.2 } = {}) {
        const group = new THREE.Group(), S = LakeProps.smooth, map = LakeProps.pebbles(), rings = [];
        group.name = 'film-shallows';
        const plane = (n, high) => {
            const g = new THREE.PlaneGeometry(2 * reach, 2 * reach, n, n).rotateX(-Math.PI / 2), P = g.attributes.position, tones = new Float32Array(P.count * 4);
            for (let i = 0; i < P.count; i++) {
                const x = P.getX(i), z = P.getZ(i), deep = S(shore, -reach * 0.8, z), side = S(reach, reach * 0.55, Math.abs(x)) * S(-reach, -reach * 0.35, z);
                P.setY(i, high);
                tones.set([...[0.66, 0.56, 0.42].map((v, c) => v + ([0.12, 0.34, 0.34][c] - v) * deep * 0.75), side * (1 - 0.35 * deep)], i * 4);
            }
            g.setAttribute('color', new THREE.BufferAttribute(tones, 4));
            return g;
        };
        const bed = new THREE.Mesh(plane(36, 0.012), new THREE.MeshStandardMaterial({ map, vertexColors: true, transparent: true, roughness: 1, depthWrite: false })), U = bed.geometry.attributes.uv;
        for (let i = 0; i < U.count; i++) U.setXY(i, U.getX(i) * reach * 1.35, U.getY(i) * reach * 1.35);
        const N = 150, top = new THREE.Mesh(plane(N, 0.03), new THREE.MeshStandardMaterial({ color: 0x6f9a96, vertexColors: true, transparent: true, opacity: 0.2, roughness: 0.06, metalness: 0, envMapIntensity: 1.7, depthWrite: false }));
        const T = top.geometry.attributes, across = 2 * reach / N;
        bed.renderOrder = 2;
        top.renderOrder = 3;
        for (const mesh of [bed, top]) { mesh.frustumCulled = false; mesh.userData.skipCulling = true; mesh.receiveShadow = true; group.add(mesh); }
        // (the water's height: small waves that cross, and the rings that run out at 0.55 m/s and die)
        const high = (x, z, t) => {
            let y = 0.0035 * Math.sin(x * 5.1 + z * 2.3 + t * 2.1) + 0.003 * Math.sin(z * 7.4 - x * 3.2 + t * 2.9) + 0.0016 * Math.sin(x * 15 - z * 11 + t * 5.3);
            for (const r of rings) {
                const age = t - r.t;
                if (age <= 0 || age > 5) continue;
                const d = Math.hypot(x - r.x, z - r.z), front = age * 0.55, off = d - front;
                if (off > 0.12 || off < -0.9) continue;
                y += r.size * 0.013 * Math.sin(off * 34) * Math.exp(-(((off + 0.18) / 0.22) ** 2)) * Math.exp(-age * 0.55) / (0.45 + d);
            }
            return y;
        };
        const Y = new Float32Array((N + 1) ** 2);
        group.userData.ring = (x, z, t, size = 1) => rings.push({ x, z, t, size });
        group.userData.step = (t) => {
            const P = T.position, Q = T.normal;
            for (let i = 0; i < P.count; i++) P.setY(i, 0.03 + (Y[i] = high(P.getX(i), P.getZ(i), t)));
            for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
                const k = j * (N + 1) + i, gx = (Y[k + (i < N ? 1 : 0)] - Y[k - (i > 0 ? 1 : 0)]) / (2 * across), gz = (Y[k + (j < N ? N + 1 : 0)] - Y[k - (j > 0 ? N + 1 : 0)]) / (2 * across), l = Math.hypot(gx, 1, gz);
                Q.setXYZ(k, -gx / l, 1 / l, -gz / l);
            }
            P.needsUpdate = Q.needsUpdate = true;
            // (the bed swims a little under the waves)
            if (map) map.offset.set(0.004 * Math.sin(t * 1.7), 0.004 * Math.sin(t * 2.2 + 1));
        };
        group.userData.free = () => { for (const mesh of [bed, top]) { mesh.geometry.dispose(); mesh.material.dispose(); } if (map) map.dispose(); };
        group.userData.step(0);
        return group;
    }

    // Somebody asleep breathes: the chest's corners rise, `u` from 0 to 1 and back. `chest` [x, y, z] in the piece's frame
    static breathe(geometry, was, chest, u) {
        const P = geometry.attributes.position;
        for (let i = 0; i < P.count; i++) {
            const x = was.at[i * 3], y = was.at[i * 3 + 1], z = was.at[i * 3 + 2], on = Math.exp(-(((x - chest[0]) / 0.2) ** 2) - ((z - chest[2]) / 0.2) ** 2) * LakeProps.smooth(0.1, 0.24, y);
            if (on > 0.01) P.setXYZ(i, x + x * 0.05 * on * u, y + 0.016 * on * u, z);
        }
        P.needsUpdate = true;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { LakeProps };
