// What the film of the end at Lauterbrunnen (StopFilm) needs to tell that somebody is hungry: a face that can frown and
// smile, a bag of crisps with nothing in it, and a biscuit with a smile on it in a hand that has fingers. Each is made for
// one shot and lives as long. The head and the hand are tools/blender/hangry.py's; nobody's likeness.
class HungerProps {
    static get FILE() { return 'assets/places/hangry.json'; }
    static get UNIT() { return 10000; }
    // Half the gap between the eyes of a head in a helmet (RiderDetail.head) lies here (m, its own frame)
    static get EYES_AT() { return [0, 0.008, 0.083]; }

    static load() {
        if (!HungerProps.data) {
            HungerProps.data = fetch(typeof window !== 'undefined' && window.stamped ? window.stamped(HungerProps.FILE) : HungerProps.FILE).then((answer) => {
                if (!answer.ok) throw new Error(`${HungerProps.FILE}: ${answer.status}`);
                return answer.json();
            });
            HungerProps.data.catch(() => { HungerProps.data = null; });
        }
        return HungerProps.data;
    }

    static geometry(at, index, tone) {
        const g = new THREE.BufferGeometry(), position = Float32Array.from(at, c => c / HungerProps.UNIT), color = new Float32Array(at.length).fill(1);
        for (const [k, ...rgb] of tone) rgb.forEach((c, i) => { color[k * 3 + i] = c / 255; });
        g.setAttribute('position', new THREE.BufferAttribute(position, 3));
        g.setAttribute('color', new THREE.BufferAttribute(color, 3));
        g.setIndex(index);
        g.computeVertexNormals();
        g.userData.linearColors = true;
        return g;
    }

    // The points a part uses, alone: [at, index, tone, which]
    static only(at, parts) {
        const to = new Map(), which = [], index = [], tone = [];
        const take = (k) => { if (!to.has(k)) { to.set(k, which.length); which.push(k); } return to.get(k); };
        for (const part of parts) { for (const k of part.index) index.push(take(k)); for (const [k, ...rgb] of part.tone) tone.push([take(k), ...rgb]); }
        return { at: which.flatMap(k => [at[k * 3], at[k * 3 + 1], at[k * 3 + 2]]), index, tone, to };
    }

    // A head to go where the helmet was. `userData.set({frown, smile, shut, open})`, each 0 to 1, and `userData.look(x, y)`,
    // where the eyes turn (radians, to the head's left and up)
    static face({ face }) {
        const head = new THREE.Group(), { parts, shapes, eyes } = face, mesh = LunchProps.mesh;
        head.name = 'face';
        const soft = HungerProps.only(face.at, [parts.skin, parts.teeth, parts.lashes, parts.brows]);
        const skin = mesh(HungerProps.geometry(soft.at, soft.index, soft.tone), { vertexColors: true, roughness: 0.52, metalness: 0 }, 'skin');
        const hair = mesh(HungerProps.hair(), { vertexColors: true, roughness: 0.62, metalness: 0, side: THREE.DoubleSide }, 'hair');
        const still = Float32Array.from(skin.geometry.attributes.position.array), now = {};
        const moves = Object.fromEntries(Object.entries(shapes).map(([name, list]) => {
            const rows = [];
            for (let i = 0; i < list.length; i += 4) if (soft.to.has(list[i])) rows.push(soft.to.get(list[i]) * 3, list[i + 1] / HungerProps.UNIT, list[i + 2] / HungerProps.UNIT, list[i + 3] / HungerProps.UNIT);
            return [name, rows];
        }));
        head.add(skin, hair);
        // The eyes: white, an iris with a dark rim, the pupil, and the sky in them
        const balls = Object.values(eyes).map(({ at, r }) => {
            const ball = new THREE.Group(), R = r / HungerProps.UNIT, cap = (grow, angle, look) => { const g = new THREE.SphereGeometry(R * grow, 28, 10, 0, Math.PI * 2, 0, angle); g.rotateX(Math.PI / 2); const m = mesh(g, { roughness: 0.06, ...look }, 'eye'); m.castShadow = false; ball.add(m); };
            cap(0.985, Math.PI, { color: 0xd9d4cb, roughness: 0.2 });
            cap(0.989, 0.42, { color: 0x1c130d });
            cap(0.993, 0.37, { color: 0x5a3a20 });
            cap(0.997, 0.19, { color: 0x050505 });
            const glint = mesh(new THREE.SphereGeometry(R * 0.1, 10, 8), { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.7, roughness: 0.2 }, 'glint');
            glint.castShadow = false;
            glint.position.set(R * 0.24, R * 0.3, R * 0.93);
            ball.add(glint);
            ball.position.set(...at.map(c => c / HungerProps.UNIT));
            head.add(ball);
            return ball;
        });
        head.userData.set = (want) => {
            if (Object.keys(moves).every(name => Math.abs((want[name] || 0) - (now[name] ?? -1)) < 1e-4)) return;
            const { position } = skin.geometry.attributes;
            position.array.set(still);
            for (const [name, rows] of Object.entries(moves)) {
                const k = now[name] = want[name] || 0;
                if (k) for (let i = 0; i < rows.length; i += 4) for (let c = 0; c < 3; c++) position.array[rows[i] + c] += rows[i + 1 + c] * k;
            }
            position.needsUpdate = true;
            skin.geometry.computeVertexNormals();
        };
        head.userData.look = (x, y) => { for (const ball of balls) ball.rotation.set(-y, x, 0, 'YXZ'); };
        head.userData.set({});
        for (const o of head.children) if (o !== skin && o !== hair) o.position.add(new THREE.Vector3(...HungerProps.EYES_AT));
        for (const o of [skin, hair]) o.position.set(...HungerProps.EYES_AT);
        return head;
    }

    // Brown hair to the shoulders from a parting over the middle of the head, off the face and over the ears: a sheet either
    // side whose every line runs from the parting over the skull and falls, drawn up in locks. Its frame is the eyes'
    static hair() {
        const wild = FilmProps.wild, S = LunchProps.smooth, C = [0, 0.016, -0.073], R = [0.0895, 0.1165, 0.1145], DROP = 0.168, rad = Math.PI / 180, all = [];
        const wave = (x, k) => { const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f); return wild(Math.abs(i) * 13 + k) * (1 - s) + wild(Math.abs(i + 1) * 13 + k) * s; };
        for (const side of [1, -1]) {
            // (u: from the face round to the back; v: from the parting over the skull, and from 0.45 on straight down)
            const lock = u => wave(u * 15, side > 0 ? 1 : 2) * 0.6 + wave(u * 47, side > 0 ? 3 : 4) * 0.4;
            all.push(LunchProps.sheet(130, 54, (u, v) => {
                const to = (74 + 110 * u) * rad, from = (70 - 88 * u) * rad, k = Math.min(1, v / 0.45), down = Math.max(0, (v - 0.45) / 0.55), own = lock(u + 0.02 * Math.sin(v * 7 + u * 9));
                const a = [0, Math.cos(from), Math.sin(from)], b = [Math.sin(to), -0.1, Math.cos(to)], dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2], turn = Math.acos(Math.max(-1, Math.min(1, dot / Math.hypot(...b)))), q = Math.sin(turn) || 1;
                const d = a.map((c, i) => (c * Math.sin((1 - k) * turn) + b[i] / Math.hypot(...b) * Math.sin(k * turn)) / q);
                // (close at the parting, fuller over the ears; in at the neck and out again over the shoulder)
                const full = 1 + (0.02 + 0.075 * (own - 0.45)) * S(0, 0.5, k) + down * (0.05 * Math.sin(down * 5 + u * 3) - 0.07 * S(0, 0.45, down) + 0.17 * S(0.5, 1, down)) + 0.09 * (own - 0.5) * down;
                const long = DROP * (1 + 0.2 * (own - 0.5) - 0.12 * (1 - S(0, 0.25, u)));
                return [side * (d[0] * R[0] * full + 0.0008), C[1] + d[1] * R[1] * (1 + 0.03 * (own - 0.4) * S(0, 0.3, k)) - down * long, C[2] + d[2] * R[2] * full + 0.012 * down * (1 - u) * Math.sin(down * 4)];
            }, (u, v) => {
                const own = lock(u + 0.02 * Math.sin(v * 7 + u * 9)), fine = wave(u * 160, side > 0 ? 5 : 6), k = (0.5 + 0.62 * own + 0.34 * (fine - 0.5)) * (0.55 + 0.45 * S(0, 0.05, v)) * (1 + 0.3 * S(0.5, 1, v));
                return [0.27 * k, 0.135 * k, 0.062 * k];
            }));
        }
        return HungerProps.joined(all);
    }

    static joined(parts) {
        const g = new THREE.BufferGeometry(), index = [];
        for (const name of ['position', 'normal', 'color']) g.setAttribute(name, new THREE.Float32BufferAttribute(parts.flatMap(p => [...p.attributes[name].array]), 3));
        let first = 0;
        for (const p of parts) { for (const i of p.index.array) index.push(i + first); first += p.attributes.position.count; p.dispose(); }
        g.setIndex(index);
        return g;
    }

    // The hand, its grip at the origin, the biscuit's face toward +z; `side` -1 the right, 1 the left
    static hand({ hand }, side = -1, cuff = 0x1d1e21) {
        const group = new THREE.Group(), at = side < 0 ? hand.at : hand.at.map((c, i) => (i % 3 ? c : -c)), index = side < 0 ? hand.index : hand.index.map((_, i, all) => all[i - i % 3 + 2 - i % 3]);
        group.name = 'hand';
        group.add(LunchProps.mesh(HungerProps.geometry(at, index, hand.tone), { vertexColors: true, roughness: 0.6, metalness: 0 }, 'hand'));
        const mirror = ([x, y, z], k = 1) => new THREE.Vector3(side < 0 ? x : -x, y, z).multiplyScalar(k);
        const wrist = mirror(hand.wrist, 1 / HungerProps.UNIT), down = mirror(hand.down);
        group.userData.wrist = wrist.clone().addScaledVector(down, 0.05);
        // (the jacket's cuff over the wrist, its mouth turned in)
        const sleeve = LunchProps.mesh(new THREE.LatheGeometry([[0.03, 0.012], [0.038, 0.008], [0.042, 0.016], [0.043, 0.05], [0.046, 0.11]].map(([r, h]) => new THREE.Vector2(r, h)), 26), { color: cuff, roughness: 0.9, side: THREE.DoubleSide }, 'cuff');
        sleeve.position.copy(wrist);
        sleeve.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), down);
        group.add(sleeve);
        return group;
    }

    // ---- the biscuit ----

    static get BISCUIT() { return { r: 0.057, thick: 0.011, ice: 0.0485 }; }

    // Where its edge is at the angle a: baked, not turned on a lathe. `bitten`: three teeth out of the top
    static edge(a, bitten) {
        const B = HungerProps.BISCUIT, r = B.r * (1 + 0.012 * Math.sin(a * 5 + 0.7) + 0.008 * Math.sin(a * 11 + 2) + 0.005 * Math.sin(a * 23));
        if (!bitten) return r;
        let least = r;
        // (each tooth a circle; the way out from the middle as far as the first of them)
        for (const [at, R] of [[1.02, 0.0135], [1.3, 0.0145], [1.58, 0.0145], [1.85, 0.013]]) {
            const D = 0.0545, x = D * Math.cos(at), y = D * Math.sin(at), dot = x * Math.cos(a) + y * Math.sin(a), q = dot * dot - (D * D - R * R);
            if (q > 0 && dot > 0) least = Math.min(least, dot - Math.sqrt(q));
        }
        return least;
    }

    // Upright, its face toward +z, its middle at the origin. `userData.bite()` takes the piece out
    static biscuit() {
        const group = new THREE.Group(), B = HungerProps.BISCUIT, TAU = Math.PI * 2, mesh = LunchProps.mesh, wild = FilmProps.wild, N = 120;
        group.name = 'biscuit';
        const crumb = (x, y) => LandShade.noise(x * 1e4, y * 1e4, 11, 3) * 0.6 + LandShade.noise(x * 1e4, y * 1e4, 37, 5) * 0.4;
        const dough = (bitten) => LunchProps.sheet(N, 30, (u, v) => {
            const a = TAU * u, r = HungerProps.edge(a, bitten), broken = bitten && r < HungerProps.edge(a, false) * 0.985;
            // (v: over the face from the middle, round the rim, and back over the underside)
            const face = Math.min(1, v / 0.42), rim = Math.max(0, Math.min(1, (v - 0.42) / 0.16)), back = Math.max(0, (v - 0.58) / 0.42);
            const bow = Math.sin(Math.PI * rim), q = back ? r * (1 - back) : r * (rim ? 1 : face) + (broken ? 0.0006 * (wild(Math.round(u * N) * 7 + Math.round(v * 30)) - 0.5) : 0.0032 * bow), x = q * Math.cos(a), y = q * Math.sin(a);
            const z = (rim || back ? Math.cos(Math.PI * Math.max(rim, back ? 1 : 0)) : 1) * B.thick / 2 + (crumb(x, y) - 0.5) * 0.0018 * (rim ? 0.4 : 1);
            return [x, y, z];
        }, (u, v, [x, y]) => {
            const a = TAU * u, r = HungerProps.edge(a, bitten), broken = bitten && r < HungerProps.edge(a, false) * 0.985, far = Math.hypot(x, y) / B.r, c = crumb(x, y), rim = v > 0.42 && v < 0.58;
            // (pale inside where it is broken, brown where the oven's heat caught the edge)
            const baked = broken && rim ? 0 : Math.max(0, Math.min(1, (far - 0.72) / 0.28)), k = 0.82 + 0.36 * c;
            return broken && rim ? [0.7 * k, 0.46 * k, 0.2 * k] : [(0.56 - 0.27 * baked) * k, (0.3 - 0.19 * baked) * k, (0.105 - 0.075 * baked) * k];
        });
        // The icing, poured to a line of its own and domed a little
        const icing = (bitten) => LunchProps.sheet(N, 16, (u, v) => {
            const a = TAU * u, own = B.ice * (1 + 0.014 * Math.sin(a * 3 + 1) + 0.009 * Math.sin(a * 8)), r = Math.min(own, HungerProps.edge(a, bitten) - 0.0004), t = Math.min(1, v / 0.86), down = Math.max(0, (v - 0.86) / 0.14);
            return [r * t * Math.cos(a), r * t * Math.sin(a), B.thick / 2 + 0.0002 + 0.0027 * (1 - t ** 9 * 0.45) * Math.cos(down * Math.PI / 2)];
        });
        const look = { vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }, yellow = { color: 0xcf8f10, roughness: 0.85, side: THREE.DoubleSide }, dark = { color: 0x24110a, roughness: 0.28 };
        const whole = [mesh(dough(false), look, 'dough'), mesh(icing(false), yellow, 'icing')], bitten = [mesh(dough(true), look, 'dough'), mesh(icing(true), yellow, 'icing')], top = B.thick / 2 + 0.0026;
        for (const m of bitten) m.visible = false;
        group.add(...whole, ...bitten);
        for (const s of [-1, 1]) {
            const eye = mesh(new THREE.SphereGeometry(0.0056, 18, 12), dark, 'eye');
            eye.scale.set(0.9, 1.35, 0.4);
            eye.position.set(s * 0.0158, 0.0105, top);
            group.add(eye);
        }
        // (piped by hand: thicker in the middle, a dot at each end)
        const mouth = new THREE.CatmullRomCurve3([...Array(13)].map((_, i) => { const a = Math.PI * (1.13 + 0.74 * i / 12); return new THREE.Vector3(0.0285 * Math.cos(a), 0.0285 * Math.sin(a) + 0.002, top + 0.0003); }));
        group.add(mesh(new THREE.TubeGeometry(mouth, 40, 0.0023, 10), dark, 'mouth'));
        for (const end of [0, 1]) { const dot = mesh(new THREE.SphereGeometry(0.0031, 12, 10), dark, 'mouth'); dot.position.copy(mouth.getPoint(end)); dot.scale.z = 0.7; group.add(dot); }
        group.userData.bite = () => { for (const m of whole) m.visible = false; for (const m of bitten) m.visible = true; };
        return group;
    }

    // Crumbs that fall from where they broke off: `userData.step(t)`, seconds since
    static crumbs(many = 14, size = 0.0032, tone = 0xb98243) {
        const group = new THREE.Group(), wild = FilmProps.wild, parts = [...Array(many)].map((_, i) => {
            const m = LunchProps.mesh(new THREE.DodecahedronGeometry(size * (0.5 + wild(i * 3 + 1)), 0), { color: tone, roughness: 1 }, 'crumb');
            group.add(m);
            return { m, by: [(wild(i * 5 + 2) - 0.5) * 0.5, 0.1 + 0.35 * wild(i * 7 + 3), (wild(i * 11 + 4) - 0.5) * 0.5], late: wild(i * 13 + 5) * 0.12 };
        });
        group.name = 'crumbs';
        group.userData.step = (t) => { for (const { m, by, late } of parts) { const s = t - late; m.visible = s > 0 && s < 1.2; if (m.visible) { m.position.set(by[0] * s, by[1] * s - 4.9 * s * s, by[2] * s); m.rotation.set(s * 9, s * 7, 0); } } };
        group.userData.step(-1);
        return group;
    }

    // ---- the bag ----

    // A crisp bag torn open along its top, held upside down: the torn mouth at -y, its middle at the origin. No maker's name
    static bag() {
        const W = 0.075, H = 0.105, wild = FilmProps.wild, group = new THREE.Group(), S = LunchProps.smooth;
        group.name = 'bag';
        const side = (front) => LunchProps.sheet(30, 42, (u, v) => {
            const x = (u * 2 - 1) * W, y = (v * 2 - 1) * H, in_ = 1 - Math.abs(u * 2 - 1) ** 2.4, mouth = S(0.25, 0, v), seam = S(0.9, 0.99, v);
            const puff = 0.019 * in_ * (1 - seam) * (0.55 + 0.45 * mouth), crease = 0.0035 * Math.sin(x * 90 + y * 46) * Math.sin(y * 71 - x * 33) * in_ * (1 - seam) + 0.0012 * Math.sin(x * 900) * seam;
            return [x * (1 - 0.07 * Math.sin(Math.PI * v) + 0.05 * mouth), y - (v === 0 ? 0.008 * wild(Math.round(u * 30) + (front > 0 ? 0 : 50)) : 0), front * (puff + 0.0004) + crease];
        }, (u, v) => {
            // (a band, two stripes and a field of dots; the foil shows at the torn edge and the seam)
            const d = Math.hypot((u * 7) % 1 - 0.5, (v * 9) % 1 - 0.5), foil = v < 0.03 || v > 0.94;
            if (foil) return [0.62, 0.63, 0.65];
            if (v > 0.42 && v < 0.68) return [0.86, 0.78, 0.56];
            if ((v > 0.38 && v < 0.4) || (v > 0.7 && v < 0.72)) return [0.86, 0.62, 0.1];
            return d < 0.16 ? [0.62, 0.09, 0.05] : [0.42, 0.035, 0.03];
        });
        for (const front of [1, -1]) group.add(LunchProps.mesh(side(front), { vertexColors: true, roughness: 0.34, metalness: 0.25, side: THREE.DoubleSide }, 'bag'));
        return group;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { HungerProps };
