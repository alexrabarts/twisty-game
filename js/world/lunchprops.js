// What the film of the lunch at Innertkirchen (StopFilm) lays before its lens: a mug of beer in clear glass, the plates of
// fried grated potato under melted cheese, the paper mat, the pepper mill, a fork and the steam; and the ways a cat's head
// turns. From the photos of four lunches there. Each is made for one shot and lives as long.
class LunchProps {
    static smooth(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

    // A surface over (u, v) in 0..1: `at(u, v)` → [x, y, z], `tone(u, v, p)` → [r, g, b] or nothing
    static sheet(nu, nv, at, tone = null) {
        const pos = [], col = [], index = [];
        for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
            const p = at(i / nu, j / nv);
            pos.push(...p);
            if (tone) col.push(...tone(i / nu, j / nv, p));
        }
        for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; index.push(a, c, b, b, c, d); }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        if (tone) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setIndex(index);
        g.computeVertexNormals();
        return g;
    }

    static mesh(geometry, look, name = '') {
        const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial(look));
        mesh.name = name;
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.userData.skipCulling = true;
        mesh.frustumCulled = false;
        return mesh;
    }

    // A mug of 0.19 m with flutes round its lower half, full of pale beer, its handle's bar upright through the origin and
    // the mug to its -x. `userData.step(t, tilt)` sends the bubbles up and the froth to the lower side
    static mug() {
        const group = new THREE.Group(), X = -0.083, LOW = -0.088, H = 0.19, N = 64, S = LunchProps.smooth, TAU = Math.PI * 2;
        group.name = 'film-mug';
        // (a thick foot, a waist, twelve flutes that die away under the froth)
        const wall = (h, a) => 0.0385 + 0.0045 * S(0.02, 0, h) - 0.0022 * S(0.014, 0.03, h) * S(0.06, 0.03, h) + 0.0025 * h / H + 0.0013 * Math.abs(Math.sin(a * 6)) * S(0.022, 0.034, h) * S(0.115, 0.08, h);
        const turned = (r, h0, h1, rows) => LunchProps.sheet(N, rows, (u, v) => { const a = TAU * u, h = h0 + (h1 - h0) * v, q = r(h, a); return [X + q * Math.cos(a), LOW + h, -q * Math.sin(a)]; });
        const glass = { color: 0x93a5a5, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.8 };
        const TOP = 0.158;
        // The beer: lit through, brightest half way up, darker where the flutes turn away
        const beer = LunchProps.mesh(LunchProps.sheet(N, 30, (u, v) => { const a = TAU * u, h = 0.021 + (TOP - 0.021) * v, q = wall(h, a) - 0.0026; return [X + q * Math.cos(a), LOW + h, -q * Math.sin(a)]; },
            (u, v) => { const k = 0.66 + 0.36 * Math.abs(Math.cos(TAU * u * 6)) ** 2 * S(0.8, 0.15, v) + 0.16 * S(0.3, 0.9, v) - 0.18 * S(0.12, 0, v); return [0.84 * k, 0.5 * k, 0.045 * k]; }),
        { vertexColors: true, roughness: 0.12, emissive: 0x9a5c06, emissiveIntensity: 0.26 }, 'beer');
        const froth = LunchProps.mesh(LunchProps.sheet(N, 14, (u, v) => {
            const a = TAU * u, side = Math.min(1, v / 0.55), over = Math.max(0, (v - 0.55) / 0.45), h = TOP + 0.02 * side + 0.004 * Math.sin(over * Math.PI / 2), q = (wall(TOP, a) - 0.0024) * (1 - over);
            return [X + q * Math.cos(a), LOW + h + 0.0007 * Math.sin(a * 4 + over * 5) * over, -q * Math.sin(a)];
        }, (u, v) => { const k = 0.95 - 0.05 * FilmProps.wild(Math.round(u * 64) % 64 * 15 + Math.round(v * 14)); return [k, k * 0.965, k * 0.88]; }), { vertexColors: true, roughness: 1, emissive: 0x2c2719 }, 'froth');
        const shell = LunchProps.mesh(turned(wall, 0, H, 44), glass, 'glass'), foot = LunchProps.mesh(turned((h, a) => wall(h, a) * 0.985, 0.003, 0.02, 4), { ...glass, color: 0xa89a62, opacity: 0.4 }, 'foot');
        const rim = LunchProps.mesh(new THREE.TorusGeometry(wall(H, 0) - 0.0008, 0.0016, 8, N), { ...glass, color: 0xc4d0d0, opacity: 0.5 }, 'rim');
        rim.rotation.x = Math.PI / 2;
        rim.position.set(X, LOW + H, 0);
        const path = new THREE.CatmullRomCurve3([[-0.047, 0.05], [-0.018, 0.053], [0, 0.036], [0.002, 0], [-0.002, -0.032], [-0.02, -0.047], [-0.046, -0.042]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
        const handle = LunchProps.mesh(new THREE.TubeGeometry(path, 40, 0.0062, 12), { ...glass, color: 0x8b9a98, opacity: 0.32 }, 'handle');
        for (const m of [shell, foot, rim, handle]) { m.castShadow = false; m.renderOrder = 3; }
        // (a glass's own shadow is pale: only the beer and the froth cast one)
        const wild = FilmProps.wild, many = 110, bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.00062, 6, 5), new THREE.MeshStandardMaterial({ color: 0xfff1c4, roughness: 0.2, emissive: 0x8a6a2a }), many), at = new THREE.Matrix4();
        bubbles.name = 'bubbles';
        bubbles.frustumCulled = false;
        bubbles.userData.skipCulling = true;
        group.add(beer, froth, foot, bubbles, shell, rim, handle);
        group.userData.step = (t) => {
            for (let k = 0; k < many; k++) {
                // (in strings, as they leave the same scratch in the glass)
                const a = TAU * wild(k % 37 + 3), up = (wild(k + 71) + t * (0.22 + 0.2 * wild(k % 37 + 90))) % 1, h = 0.024 + (TOP - 0.026) * up, q = wall(h, a) - 0.0022, size = 0.55 + 0.9 * up;
                bubbles.setMatrixAt(k, at.makeScale(size, size, size).setPosition(X + q * Math.cos(a), LOW + h, -q * Math.sin(a)));
            }
            bubbles.instanceMatrix.needsUpdate = true;
        };
        group.userData.slosh = (x) => { for (const m of [froth]) { const p = m.geometry.attributes.position, was = m.userData.was || (m.userData.was = p.array.slice()); for (let i = 0; i < p.count; i++) p.setY(i, was[i * 3 + 1] + (was[i * 3] - X) * x); p.needsUpdate = true; } };
        group.userData.step(0);
        return group;
    }

    // Noise over a plate, 0 to 1
    static lump(x, z, fine) {
        const s = (a, b, c) => Math.sin(x * a * fine + c) * Math.sin(z * b * fine + c * 1.7);
        return 0.5 + 0.28 * s(1, 1.13, 0.4) + 0.15 * s(2.3, 1.9, 2.1) + 0.08 * s(4.7, 5.3, 4.2);
    }

    // A white plate of 0.3 m, its rim pressed with rings and fans, and on it the potato cake, browned at its edge, slices
    // of apple over it and the cheese run down over both. Its foot on y = 0
    static plate(seed = 1) {
        const group = new THREE.Group(), TAU = Math.PI * 2, S = LunchProps.smooth, lump = LunchProps.lump, wild = k => FilmProps.wild(k + seed * 31);
        group.name = 'film-plate';
        const dish = r => 0.006 + 0.0125 * S(0.085, 0.118, r) + 0.0035 * S(0.118, 0.15, r);
        group.add(LunchProps.mesh(LunchProps.sheet(144, 60, (u, v) => {
            const a = -TAU * u, under = v > 0.9, r = under ? 0.15 - 0.065 * (v - 0.9) / 0.1 : 0.15 * v / 0.9;
            const ring = r > 0.095 && !under ? 0.00055 * Math.sin(r * 1150) * S(0.095, 0.105, r) * S(0.149, 0.143, r) * S(0.25, 0.6, Math.abs(Math.sin(a * 2.5 + r * 30))) : 0;
            return [r * Math.cos(a), under ? (r < 0.09 ? 0 : dish(r) - 0.004) : dish(r) + ring, r * Math.sin(a)];
        }), { color: 0xd6d6d2, roughness: 0.16, envMapIntensity: 0.7 }, 'dish'));
        const edge = a => 0.099 + 0.006 * Math.sin(a * 3 + seed) + 0.004 * Math.sin(a * 7 + seed * 2);
        const cake = (x, z) => { const r = Math.hypot(x, z), e = edge(Math.atan2(z, x)); return 0.0075 + 0.0185 * Math.sqrt(Math.max(0, 1 - (r / e) ** 6)) + 0.0022 * (lump(x, z, 260) - 0.5); };
        group.add(LunchProps.mesh(LunchProps.sheet(120, 40, (u, v) => { const a = -TAU * u, r = edge(-TAU * u) * v, x = r * Math.cos(a), z = r * Math.sin(a); return [x, v > 0.995 ? 0.006 : cake(x, z), z]; },
            (u, v, [x, , z]) => { const strand = lump(x + z * 0.4, z - x * 0.5, 620), dark = S(0.62, 0.95, v) * (0.5 + 0.5 * lump(x, z, 190)); return [0.8 - 0.3 * dark + 0.16 * (strand - 0.5), 0.52 - 0.28 * dark + 0.2 * (strand - 0.5), 0.14 - 0.06 * dark + 0.08 * (strand - 0.5)]; }), { vertexColors: true, roughness: 0.72 }, 'potato'));
        // (its shreds: fried strings of potato all over it, most of them round the edge, where the cheese leaves them bare)
        const shreds = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0011, 0.0008, 0.021, 5), new THREE.MeshStandardMaterial({ roughness: 0.55 }), 420), place = new THREE.Object3D(), fried = new THREE.Color();
        for (let k = 0; k < 420; k++) {
            const a = TAU * wild(k + 300), r = edge(a) * (0.86 + 0.15 * wild(k + 731)), x = r * Math.cos(a), z = r * Math.sin(a), low = Math.max(0, r / edge(a) - 0.97) * 30 * wild(k + 911);
            place.position.set(x, cake(x * 0.97, z * 0.97) * (1 - low * 0.55) + 0.0006, z);
            place.rotation.set(Math.PI / 2 + 0.7 * (wild(k + 402) - 0.5), TAU * wild(k + 511), 0, 'YXZ');
            place.updateMatrix();
            shreds.setMatrixAt(k, place.matrix);
            shreds.setColorAt(k, fried.setRGB(...[[0.82, 0.52, 0.12], [0.68, 0.36, 0.07], [0.4, 0.17, 0.04], [0.86, 0.62, 0.22]][Math.floor(4 * wild(k + 620))]));
        }
        shreds.name = 'shreds';
        shreds.castShadow = shreds.receiveShadow = true;
        shreds.frustumCulled = false;
        shreds.userData.skipCulling = true;
        group.add(shreds);
        // Slices of apple: a pale disc with a red skin, each leaned on the last
        const slices = Array.from({ length: 7 }, (_, k) => { const a = k * 2.4 + seed, far = k === 0 ? 0.008 : 0.055 + 0.01 * wild(k); return { x: far * Math.cos(a), z: far * Math.sin(a), r: 0.027 + 0.005 * wild(k + 9) }; });
        for (const [k, s] of slices.entries()) {
            const apple = LunchProps.mesh(LunchProps.sheet(40, 8, (u, v) => { const a = -TAU * u, r = s.r * Math.min(1, v / 0.75), y = v <= 0.75 ? 0.0042 - 0.0008 * S(0.7, 0.75, v) : 0.0034 * (1 - (v - 0.75) / 0.25); return [r * Math.cos(a) * 1.04, y, r * Math.sin(a)]; },
                (u, v) => (v > 0.68 ? [0.62, 0.1, 0.07] : [0.86, 0.72, 0.4])), { vertexColors: true, roughness: 0.35 }, 'apple');
            apple.position.set(s.x, cake(s.x, s.z) + 0.001 + 0.0006 * k, s.z);
            apple.rotation.set(0.16 * (wild(k + 20) - 0.5), 0, 0.16 * (wild(k + 30) - 0.5));
            group.add(apple);
        }
        // The cheese: one sheet over the whole, thicker where it pooled, thin and clear over the slices, its edge in tongues
        // that run down onto the plate, in the corners the square slices had
        const over = (x, z) => { let y = cake(x, z); for (const s of slices) y = Math.max(y, cake(s.x, s.z) + 0.0062 * S(s.r * 1.12, s.r * 0.86, Math.hypot(x - s.x, z - s.z))); return y; };
        const reach = a => { const q = ((a + seed * 0.7) % (Math.PI / 2) + Math.PI / 2) % (Math.PI / 2) - Math.PI / 4; return Math.min(0.126, 0.09 / Math.cos(q) ** 1.1 + 0.006 * Math.sin(a * 5 + seed) + 0.004 * Math.sin(a * 11)); };
        group.add(LunchProps.mesh(LunchProps.sheet(168, 64, (u, v) => {
            const a = -TAU * u, r = reach(a) * v, x = r * Math.cos(a), z = r * Math.sin(a), rim = S(1, 0.93, v), base = r > edge(a) * 0.96 ? Math.max(dish(r), 0.0075) : over(x, z), fall = S(edge(a) * 0.9, edge(a) * 1.05, r);
            return [x, (r > edge(a) * 0.9 ? over(x * 0.9, z * 0.9) * (1 - fall) + Math.max(dish(r), 0.0075) * fall : base) + (0.0012 + 0.0032 * lump(x, z, 150) + 0.0016 * lump(x, z, 420) + 0.0007 * lump(x, z, 900)) * rim, z];
        }, (u, v, [x, , z]) => {
            const thin = slices.reduce((n, s) => Math.max(n, S(s.r, s.r * 0.7, Math.hypot(x - s.x, z - s.z))), 0), thick = lump(x, z, 150), blister = S(0.72, 0.9, lump(x + 0.3, z, 330));
            const far = S(0.85, 1, v);
            return [0.92 + 0.02 * thin - 0.1 * blister, 0.75 - 0.07 * thin + 0.03 * thick - 0.17 * blister - 0.08 * far, 0.45 - 0.13 * thin + 0.1 * (1 - thick) - 0.16 * blister - 0.28 * far];
        }), { vertexColors: true, roughness: 0.3, emissive: 0x2e1c05, envMapIntensity: 0.9 }, 'cheese'));
        // Ground pepper over it all
        const pepper = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.0007, 0), new THREE.MeshStandardMaterial({ color: 0x1d1712, roughness: 0.9 }), 70), m = new THREE.Matrix4();
        for (let k = 0; k < 70; k++) { const a = TAU * wild(k + 40), r = 0.14 * Math.sqrt(wild(k + 140)), x = r * Math.cos(a), z = r * Math.sin(a); pepper.setMatrixAt(k, m.makeScale(0.6 + wild(k), 0.7, 0.6 + wild(k + 7)).setPosition(x, r < 0.08 ? over(x, z) + 0.0046 : Math.max(dish(r), r < 0.118 ? 0.012 : 0) + 0.0006, z)); }
        pepper.name = 'pepper';
        pepper.frustumCulled = false;
        pepper.userData.skipCulling = true;
        group.add(pepper);
        group.userData.top = over;
        return group;
    }

    // The blue paper mat, 0.52 by 0.37 m, with lines of small text and a sketch of passes and lakes: no name on it
    static mat() {
        const look = { color: 0x8fb0d6, roughness: 0.85 };
        const canvas = typeof document !== 'undefined' && document.createElement ? document.createElement('canvas') : null, g = canvas && canvas.getContext ? canvas.getContext('2d') : null;
        if (g) {
            canvas.width = 1024; canvas.height = 732;
            const wild = FilmProps.wild;
            g.fillStyle = '#8fb0dc'; g.fillRect(0, 0, 1024, 732);
            g.fillStyle = '#e9eff2'; g.fillRect(470, 60, 500, 330);
            g.fillStyle = '#b9ccae';
            for (let k = 0; k < 26; k++) { g.beginPath(); g.ellipse(520 + 400 * wild(k), 100 + 250 * wild(k + 50), 20 + 36 * wild(k + 9), 10 + 20 * wild(k + 19), wild(k + 3) * 3, 0, 7); g.fill(); }
            g.fillStyle = '#5b93c4';
            for (const [x, y, w, h, a] of [[560, 150, 44, 9, 0.3], [660, 200, 40, 8, -0.15], [860, 300, 54, 11, 0.9]]) { g.beginPath(); g.ellipse(x, y, w, h, a, 0, 7); g.fill(); }
            for (const [tone, wide, seed] of [['#b0604f', 2.5, 2], ['#b98f4a', 2, 7], ['#8a6f5f', 2, 13]]) {
                g.strokeStyle = tone; g.lineWidth = wide; g.beginPath();
                for (let k = 0; k <= 40; k++) { const u = k / 40, x = 485 + 470 * u, y = 100 + 230 * wild(seed) * (1 - u) + 230 * wild(seed + 1) * u + 20 * Math.sin(k * 0.9 + seed) + 12 * Math.sin(k * 2.7); if (k) g.lineTo(x, y); else g.moveTo(x, y); }
                g.stroke();
            }
            // (words as the eye has them at this distance: dashes of ink)
            g.fillStyle = '#4a5f84';
            for (let row = 0; row < 60; row++) for (let x = 28, k = 0; x < (row < 31 ? 425 : 980); k++) { const w = 4 + 20 * wild(row * 17 + k); g.fillRect(x, 50 + row * 11, w, 3); x += w + 5; }
            const map = new THREE.CanvasTexture(canvas);
            if (THREE.SRGBColorSpace) map.colorSpace = THREE.SRGBColorSpace;
            map.anisotropy = 8;
            Object.assign(look, { map, color: 0xffffff });
        }
        const mesh = LunchProps.mesh(new THREE.PlaneGeometry(0.52, 0.37).rotateX(-Math.PI / 2), look, 'mat');
        mesh.castShadow = false;
        return mesh;
    }

    // A pepper mill of 0.15 m: a steel top with its knob, a clear body with the corns in it, a steel foot
    static mill() {
        const group = new THREE.Group(), lathe = (profile, look, name) => { const m = LunchProps.mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 40), look, name); group.add(m); return m; };
        const steel = { color: 0xb5b2ac, roughness: 0.38, metalness: 0.55 };
        group.name = 'film-mill';
        lathe([[0, 0], [0.021, 0], [0.0215, 0.002], [0.0215, 0.026], [0.02, 0.028]], steel, 'foot');
        lathe([[0.02, 0.083], [0.0215, 0.085], [0.0215, 0.128], [0.02, 0.132], [0.007, 0.134], [0.0065, 0.138], [0.0095, 0.14], [0.0095, 0.151], [0.008, 0.153], [0, 0.153]], steel, 'top');
        const shell = lathe([[0.0202, 0.028], [0.0202, 0.084]], { color: 0xe8f0f0, roughness: 0.04, transparent: true, opacity: 0.2, depthWrite: false }, 'clear');
        shell.castShadow = false;
        shell.renderOrder = 3;
        const wild = FilmProps.wild, n = 260, corns = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0024, 8, 6), new THREE.MeshStandardMaterial({ roughness: 0.8 }), n), at = new THREE.Matrix4(), tone = new THREE.Color();
        for (let k = 0; k < n; k++) {
            const a = k * 2.39996, h = 0.03 + 0.042 * (k / n), r = 0.0172 * (k % 5 ? 1 : 0.6);
            corns.setMatrixAt(k, at.makeTranslation(r * Math.cos(a), h + 0.002 * wild(k), r * Math.sin(a)));
            corns.setColorAt(k, tone.setHex([0x2a1f18, 0x3b2a1e, 0x8a6a3c, 0x7c2a1f, 0x5a5a34][Math.floor(5 * wild(k + 60))]));
        }
        corns.name = 'corns';
        corns.frustumCulled = false;
        corns.userData.skipCulling = true;
        group.add(corns);
        return group;
    }

    // A dinner fork of 0.2 m along +z, its tines at the origin and its back up
    static fork() {
        const steel = { color: 0xbab7b1, roughness: 0.3, metalness: 0.55 }, group = new THREE.Group();
        group.name = 'film-fork';
        const bar = (points, r, flat) => { const m = LunchProps.mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), 24, r, 8), steel, 'steel'); m.geometry.scale(1, flat, 1); group.add(m); };
        for (const k of [-1.5, -0.5, 0.5, 1.5]) bar([[k * 0.0055, 0, 0], [k * 0.0055, 0.006, 0.02], [k * 0.0055, 0.008, 0.045]], 0.0013, 1);
        group.add(LunchProps.mesh(LunchProps.sheet(12, 30, (u, v) => {
            const z = 0.043 + 0.157 * v, w = 0.0105 * LunchProps.smooth(0.2, 0, v) + 0.0032 + 0.0065 * LunchProps.smooth(0.45, 0.95, v), a = Math.PI * 2 * u;
            return [w * Math.cos(a), 0.008 - 0.004 * LunchProps.smooth(0, 0.3, v) + 0.012 * v + 0.0011 * Math.sin(a), z];
        }), { ...steel, side: THREE.DoubleSide }, 'steel'));
        return group;
    }

    // Steam over a hot plate: a few soft cards that rise, turn to the lens and thin out. `userData.step(t, eye)`
    static steam(n = 7) {
        const size = 32, data = new Uint8Array(size * size * 4);
        for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
            const x = (i + 0.5) / size * 2 - 1, y = (j + 0.5) / size * 2 - 1, r = Math.hypot(x, y), a = Math.max(0, 1 - r) ** 1.6 * (0.6 + 0.4 * Math.sin(x * 5 + y * 3) * Math.sin(y * 6 - x * 2));
            data.set([255, 255, 255, Math.round(255 * a)], (j * size + i) * 4);
        }
        const map = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
        map.magFilter = map.minFilter = THREE.LinearFilter;
        map.needsUpdate = true;
        const group = new THREE.Group(), wild = FilmProps.wild, up = new THREE.Vector3();
        group.name = 'film-steam';
        for (let k = 0; k < n; k++) {
            const puff = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.13), new THREE.MeshBasicMaterial({ map, color: 0xf3f3f0, transparent: true, opacity: 0, depthWrite: false }));
            puff.renderOrder = 5;
            puff.frustumCulled = false;
            puff.userData.skipCulling = true;
            group.add(puff);
        }
        group.userData.map = map;
        group.userData.step = (t, eye) => {
            group.updateWorldMatrix(true, false);
            const from = group.worldToLocal(up.set(eye.x, eye.y, eye.z));
            group.children.forEach((puff, k) => {
                const u = (t * (0.3 + 0.1 * wild(k)) + k / n) % 1, a = 6.28 * wild(k + 8);
                puff.position.set(0.05 * Math.cos(a) + 0.02 * Math.sin(t * 1.1 + k) * u, 0.05 + 0.17 * u, 0.05 * Math.sin(a) + 0.015 * u);
                puff.material.opacity = 0.34 * LunchProps.smooth(0, 0.3, u) * LunchProps.smooth(1, 0.45, u);
                puff.scale.setScalar(0.7 + 0.8 * u);
                puff.rotation.set(0, Math.atan2(from.x - puff.position.x, from.z - puff.position.z), 0.3 * Math.sin(k + t * 0.4));
            });
        };
        return group;
    }

    // The cat's corners with its head turned by `yaw` (to its left) and lifted by `pitch`, and the end of its tail swung
    // by `tail`: written into `geometry`, a copy of the model's, whose own corners are kept in `was`
    static pose(geometry, was, { yaw = 0, pitch = 0, tail = 0 }) {
        const P = geometry.attributes.position, N = geometry.attributes.normal, S = LunchProps.smooth, v = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ');
        for (let i = 0; i < P.count; i++) {
            v.fromArray(was.at, i * 3);
            n.fromArray(was.normal, i * 3);
            // (how far from the shoulders to the skull; the front paws lie before the chest, but low)
            const on = S(0, 0.062, (v.y - 0.232) * 0.7 - (v.z + 0.135) * 0.7) * S(0.17, 0.22, v.y), back = S(0.24, 0.42, v.y) * S(0.1, 0.16, v.z);
            if (on > 0) {
                q.setFromEuler(e.set(pitch * on, yaw * on, 0));
                v.sub(LunchProps.NECK).applyQuaternion(q).add(LunchProps.NECK);
                n.applyQuaternion(q);
            }
            if (back > 0) v.x += tail * back;
            P.setXYZ(i, v.x, v.y, v.z);
            N.setXYZ(i, n.x, n.y, n.z);
        }
        P.needsUpdate = N.needsUpdate = true;
    }
    static get NECK() { return LunchProps.neck || (LunchProps.neck = new THREE.Vector3(0, 0.245, -0.15)); }
}
if (typeof module !== 'undefined' && module.exports) module.exports = { LunchProps };
