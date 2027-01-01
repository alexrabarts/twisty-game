// What a stop's film (js/world/stopfilm.js) puts into its pictures and takes away again: the box of flowers at the
// window the film looks out of and the glasses of beer that are lifted. Each is made for a lens close to it and lives
// for one shot.
class FilmProps {
    static get wild() { return k => { const v = Math.sin(k * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); }; }

    // A window's sill with a timber box of geraniums on it and one shutter's edge, its middle at the sill's, its front
    // toward +z (out of the window)
    // Thistles on long stalks with harebells, hawkbit and uncut grass between them, as they stand at the edge of the
    // lay-by under the Susten in the photos. `spots`: [{x, y, z, kind: 'thistle' | 'bell' | 'hawkbit' | 'grass', high}], the
    // place of each in the mesh's own frame; `fine` false leaves a head at a third of its florets
    // `turf`: the ground they stand in, {x, z, y(x, z), along: [x, z], long, wide} (half its size each way), its edge uneven
    static meadow(spots, fine = true, turf = null) {
        const wild = FilmProps.wild, out = { pos: [], col: [] }, mix = (c, k) => c.map(v => v * (0.72 + 0.56 * k));
        // A head's florets or bracts: thin strips that leave the middle and turn up
        const tuft = ([x, y, z], n, wide, rise, tone, thick, seed) => {
            for (let k = 0; k < n; k++) {
                const a = k * 2.39996 + seed, u = Math.sqrt((k + 0.5) / n), c = Math.cos(a), s = Math.sin(a), r = wide * u;
                Moments.strip(out, [[x + c * r * 0.25, y, z + s * r * 0.25], [x + c * r * 0.85, y + rise * 0.62, z + s * r * 0.85], [x + c * r * 1.15, y + rise * (1.12 - 0.5 * u), z + s * r * 1.15]], [-s, 0, c], v => thick * (1 - 0.7 * v), () => mix(tone, wild(k + seed)));
            }
        };
        const petals = ([x, y, z], n, r, rise, tone) => { for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); Moments.strip(out, [[x, y, z], [x + c * r * 0.6, y + rise * 0.8, z + s * r * 0.6], [x + c * r, y + rise, z + s * r]], [-s, 0, c], v => r * 0.42 * (1 - 0.75 * v), () => mix(tone, wild(k + x * 50))); } };
        spots.forEach(({ x, y, z, kind, high }, q) => {
            const a = wild(q + 11) * 6.283, bend = high * (0.06 + 0.16 * wild(q + 23)), dx = Math.cos(a) * bend, dz = Math.sin(a) * bend, top = [x + dx, y + high, z + dz];
            if (kind === 'grass') {
                Moments.strip(out, [[x, y - 0.03, z], [x + dx * 0.5, y + high * 0.62, z + dz * 0.5], [x + dx * 2.2, y + high, z + dz * 2.2]], [-Math.sin(a), 0, Math.cos(a)], v => 0.0062 * (1 - v) + 0.0007, v => mix([0.13 + 0.15 * v, 0.17 + 0.1 * v, 0.045], wild(q)));
                return;
            }
            const stem = kind === 'thistle' ? 0.0042 : 0.002, green = [0.11, 0.15, 0.055];
            for (const across of [[1, 0, 0], [0, 0, 1]]) Moments.strip(out, [[x, y - 0.03, z], [x + dx * 0.35, y + high * 0.5, z + dz * 0.35], top], across, () => stem, () => green);
            if (kind === 'bell') petals([top[0], top[1] - 0.02, top[2]], 5, 0.02, 0.026, [0.2, 0.15, 0.5]);
            else if (kind === 'hawkbit') petals(top, 9, 0.017, 0.005, [0.85, 0.55, 0.03]);
            else {
                // (one in four still a bud)
                const bud = wild(q + 61) < 0.25, big = 0.8 + 0.5 * wild(q + 47);
                tuft([top[0], top[1] - 0.022 * big, top[2]], fine ? 34 : 12, 0.0125 * big, 0.024 * big, [0.085, 0.07, 0.05], 0.0052, q);
                tuft(top, fine ? 110 : 34, (bud ? 0.01 : 0.025) * big, (bud ? 0.016 : 0.03) * big, [0.52, 0.09, 0.4], fine ? 0.0021 : 0.004, q + 7);
                // (its leaves, long and cut, nearly all low on the stalk)
                for (let k = 0; k < 7; k++) {
                    const turn = wild(q * 9 + k) * 6.283, at = 0.03 + 0.09 * k * (k > 4 ? 1.6 : 1), long = 0.17 * (1 - 0.1 * k), c = Math.cos(turn), s = Math.sin(turn), h = y + high * at, px = x + dx * 0.35 * at * 2, pz = z + dz * 0.35 * at * 2;
                    Moments.strip(out, [0, 0.2, 0.34, 0.5, 0.64, 0.8, 1].map(u => [px + c * long * u, h + long * (0.5 * u - 0.62 * u * u), pz + s * long * u]), [-s, 0.15, c], v => long * (v > 0.95 ? 0.01 : [0.04, 0.13, 0.06, 0.12, 0.05, 0.08][Math.min(5, Math.floor(v * 6))]), () => mix([0.1, 0.16, 0.06], wild(q + k)));
                }
            }
        });
        if (turf) {
            const [ax, az] = turf.along, N = 64, M = 9, ring = (i, m) => {
                const a = i % N / N * Math.PI * 2, far = m / M * (0.86 + 0.28 * wild(i % N + 700)), l = Math.cos(a) * turf.long * far, w = Math.sin(a) * turf.wide * far;
                const x = turf.x + ax * l - az * w, z = turf.z + az * l + ax * w;
                return { p: [x, turf.y(x, z) + (m === M ? 0.004 : 0.016 + 0.03 * wild(i % N * 13 + m)), z], c: m ? mix([0.1, 0.105, 0.045], wild(i % N * 7 + m * 31)) : [0.1, 0.105, 0.045] };
            };
            for (let m = 0; m < M; m++) for (let i = 0; i < N; i++) for (const q of [ring(i, m), ring(i + 1, m + 1), ring(i, m + 1), ring(i, m), ring(i + 1, m), ring(i + 1, m + 1)]) { out.pos.push(...q.p); out.col.push(...q.c); }
        }
        const mesh = new THREE.Mesh(Moments.geometry(out), new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 }));
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.name = 'film-meadow';
        return mesh;
    }

    // The same, thinner, along the outer edge of a wayside area (StopArea.edge `rim`): grass, and a flower here and there
    static verge(area) {
        const spots = [], wild = FilmProps.wild, [run, fall] = StopArea.EDGE;
        let q = 0;
        for (const { a, b, o } of area.rim || []) {
            const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
            for (let k = 0; k < len * 34; k++, q++) {
                const t = wild(q), u = Math.pow(wild(q + 5000), 0.8), r = wild(q + 9000), kind = r < 0.018 ? 'thistle' : r < 0.032 ? 'bell' : r < 0.05 ? 'hawkbit' : 'grass';
                spots.push({ x: a[0] + (b[0] - a[0]) * t + o[0] * run * (u - 0.12) - area.stop.x, y: a[1] + (b[1] - a[1]) * t - fall * Math.max(0, u - 0.12) - area.stop.plane.y, z: a[2] + (b[2] - a[2]) * t + o[1] * run * (u - 0.12) - area.stop.z, kind, high: kind === 'grass' ? 0.14 + 0.3 * wild(q + 300) : kind === 'thistle' ? 0.45 + 0.3 * wild(q + 300) : 0.2 + 0.15 * wild(q + 300) });
            }
        }
        const mesh = FilmProps.meadow(spots, false);
        mesh.position.set(area.stop.x, area.stop.plane.y, area.stop.z);
        mesh.name = 'layby-verge';
        return mesh;
    }

    static flowerBox() {
        const group = new THREE.Group(), wild = FilmProps.wild, out = { pos: [], col: [] };
        const timber = color => new THREE.MeshStandardMaterial({ color, roughness: 0.9 }), block = (w, h, d, x, y, z, color) => {
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), timber(color));
            mesh.position.set(x, y, z);
            mesh.castShadow = mesh.receiveShadow = true;
            group.add(mesh);
        };
        group.name = 'film-flower-box';
        block(2.1, 0.045, 0.34, 0, -0.2, -0.02, 0x8d8a82);
        for (const [y, tone] of [[-0.13, 0x4a2c1a], [-0.045, 0x553320]]) block(1.72, 0.08, 0.022, 0, y, 0.13, tone);
        block(1.72, 0.165, 0.022, 0, -0.0875, -0.1, 0x4a2c1a);
        for (const s of [-1, 1]) block(0.022, 0.165, 0.21, s * 0.85, -0.0875, 0.015, 0x4a2c1a);
        block(1.68, 0.02, 0.2, 0, -0.03, 0.015, 0x2a1d14);
        // A petal or a leaf: a strip that bends, its tip toward `to` from `at`, its flat to `up`
        const leaf = (at, to, across, wide, tone) => Moments.strip(out, [0, 0.35, 0.7, 1].map(u => [at[0] + to[0] * u, at[1] + to[1] * u - 0.35 * Math.abs(to[0] + to[2]) * u * u * 0.3, at[2] + to[2] * u]), across, u => wide * Math.sin(0.35 + 2.4 * u), u => tone.map(v => v * (0.6 + 0.5 * u)));
        for (let k = 0; k < 420; k++) {
            const x = (wild(k) - 0.5) * 1.7, z = 0.02 + (wild(k + 500) - 0.4) * 0.3, y = -0.05 + 0.17 * wild(k + 900) - Math.max(0, z - 0.1) * 0.7, a = wild(k + 1300) * Math.PI * 2, r = 0.028 + 0.022 * wild(k + 1700);
            const g = 0.75 + 0.5 * wild(k + 2100);
            leaf([x, y, z], [Math.cos(a) * r, 0.012 * (wild(k + 7) - 0.2), Math.sin(a) * r], [-Math.sin(a), 0.25 * (wild(k + 9) - 0.5), Math.cos(a)], r * 1.15, [0.06 * g, 0.17 * g, 0.035 * g]);
        }
        // The heads: balls of small five-petalled flowers, each head of one colour
        const tones = [[0.78, 0.09, 0.36], [0.86, 0.3, 0.5], [0.66, 0.05, 0.3], [0.86, 0.74, 0.76], [0.84, 0.18, 0.44]];
        for (let h = 0; h < 46; h++) {
            const x = (h + 0.5 + 0.7 * (wild(h + 40) - 0.5)) / 46 * 1.66 - 0.83, z = 0.03 + 0.2 * (wild(h + 80) - 0.35), y = 0.13 + 0.09 * wild(h + 120) - Math.max(0, z - 0.06) * 0.9, r = 0.024 + 0.011 * wild(h + 160), tone = tones[h % 5];
            Moments.strip(out, [[x * 0.97, -0.02, 0.02], [x, y - r * 0.5, z]], [1, 0, 0], () => 0.004, () => [0.1, 0.2, 0.05]);
            for (let f = 0; f < 19; f++) {
                const up = 1 - (f + 0.5) / 19 * 1.55, a = f * 2.39996 + h, flat = Math.sqrt(Math.max(0, 1 - up * up)), n = [flat * Math.cos(a), up, flat * Math.sin(a)], at = [x + n[0] * r, y + n[1] * r, z + n[2] * r];
                const u = Math.abs(n[1]) < 0.9 ? [n[2], 0, -n[0]] : [1, 0, 0], len = Math.hypot(...u), e = u.map(v => v / len), w = [n[1] * e[2] - n[2] * e[1], n[2] * e[0] - n[0] * e[2], n[0] * e[1] - n[1] * e[0]], light = 0.75 + 0.45 * wild(h * 31 + f);
                for (let p = 0; p < 5; p++) {
                    const b = (p + wild(f)) / 5 * Math.PI * 2, c = Math.cos(b), s = Math.sin(b), q = r * 0.52;
                    const to = e.map((v, i) => (v * c + w[i] * s) * q + n[i] * q * 0.25), side = e.map((v, i) => w[i] * c - v * s);
                    Moments.strip(out, [0, 0.55, 1].map(t => at.map((v, i) => v + to[i] * t)), side, t => q * (t < 0.1 ? 0.25 : t > 0.9 ? 0.5 : 0.85), t => tone.map(v => v * light * (0.72 + 0.4 * t)));
                }
            }
        }
        const plants = new THREE.Mesh(Moments.geometry(out), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: 0x0c0a08 }));
        plants.castShadow = plants.receiveShadow = true;
        group.add(plants);
        return group;
    }

    // A tall glass of wheat beer, 0.24 m: waisted, its head domed over the rim. Its origin is where the hand holds it
    static beer() {
        const group = new THREE.Group(), at = ([r, y]) => new THREE.Vector2(r, y - 0.1);
        const part = (profile, material) => { const mesh = new THREE.Mesh(new THREE.LatheGeometry(profile.map(at), 28), material); mesh.castShadow = true; group.add(mesh); };
        group.name = 'film-beer';
        part([[0, 0], [0.033, 0], [0.034, 0.008], [0.031, 0.022]], new THREE.MeshStandardMaterial({ color: 0xdfe6e6, roughness: 0.08, metalness: 0.1 }));
        // (light comes through it: darker and redder at the foot, where it is deepest to the eye)
        const beer = new THREE.LatheGeometry([[0.0305, 0.018], [0.029, 0.05], [0.0295, 0.085], [0.034, 0.125], [0.0405, 0.165], [0.0415, 0.18]].map(at), 28), p = beer.attributes.position, tone = [];
        for (let i = 0; i < p.count; i++) { const u = (p.getY(i) + 0.1) / 0.18; tone.push(0.62 + 0.25 * u, 0.24 + 0.2 * u, 0.03 + 0.05 * u); }
        beer.setAttribute('color', new THREE.Float32BufferAttribute(tone, 3));
        const body = new THREE.Mesh(beer, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.07, emissive: 0x6a3500, emissiveIntensity: 0.55 }));
        group.add(body);
        part([[0.0415, 0.18], [0.0425, 0.198], [0.0432, 0.206], [0.042, 0.219], [0.035, 0.231], [0.022, 0.239], [0, 0.242]], new THREE.MeshStandardMaterial({ color: 0xf6efdc, roughness: 0.95, emissive: 0x2a2618 }));
        return group;
    }
};
