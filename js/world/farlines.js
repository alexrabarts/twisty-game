// FarLines: the roads and rivers of the valleys on the far land. The world draws its roads and streams on its detailed tiles
// alone, about 2 km out, and a photo from a pass has both all the way down the valley, as pale lines.
//
//   which     the map's roads of 4 m or more and its larger rivers, from assets/farlines/<folder>.json
//             (tools/world/farlines.mjs), out to REACH_M, where no tile is drawn: on a tile the world has its own
//   how       one mesh of ribbons laid on the far grid as drawn, made once in steps; as tiles come and go only its index
//             is written again. A ribbon is never under PIXELS wide on the screen, and the fainter the more it was widened
//
// Nothing here is solid and nothing casts a shadow.
class FarLines {
    static get REACH_M() { return 6000; }
    static get PIXELS() { return 1.1; }
    // The most metres between two rows, how far a ribbon lies over the land (m), the rows made in a frame, how far the eye
    // moves before the lines are chosen again, and the most triangles drawn (Game.budgetWindow counts them all, drawn or
    // not, and takes their room from the trees)
    static get ROW_M() { return 30; }
    static get LIFT_M() { return 1.6; }
    static get ROWS() { return 400; }
    static get STEP_M() { return 60; }
    static get TRIANGLES() { return 6000; }
    // Linear: a road's worn asphalt with its pale verges (at twice this it was a white thread over the land, brighter than snow), a clear river, one off a glacier
    static get LOOK() { return { road: [0.15, 0.15, 0.145], clear: [0.16, 0.21, 0.2], milk: [0.4, 0.46, 0.44] }; }
    static fileOf(base) { return `assets/farlines/${base.replace(/\/$/, '').replace(/^worlds\//, '')}.json`; }

    // The file as rows: { x, z, sx, sz (across, a unit long), half, color, next (whether the next row is of the same line) }
    static decode(json) {
        const rows = [], L = FarLines.LOOK;
        const add = ({ w, m, p }) => {
            const points = [], color = m === undefined ? L.road : L.clear.map((v, k) => v + (L.milk[k] - v) * Math.min(1, m * 1.4));
            let x = 0, z = 0;
            for (let i = 0; i < p.length; i += 2) {
                const a = x, b = z;
                x += p[i]; z += p[i + 1];
                const parts = i ? Math.max(1, Math.ceil(Math.hypot(x - a, z - b) / FarLines.ROW_M)) : 1;
                for (let q = 1; q <= parts; q++) points.push([a + (x - a) * (i ? q / parts : 1), b + (z - b) * (i ? q / parts : 1)]);
            }
            points.forEach((at, i) => {
                const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
                rows.push({ x: at[0], z: at[1], sx: -(b[1] - a[1]) / l, sz: (b[0] - a[0]) / l, half: w / 2, color, next: i + 1 < points.length });
            });
        };
        // (rivers and the wide roads first: they stay when there are more than TRIANGLES)
        json.rivers.forEach(add);
        json.roads.slice().sort((a, b) => b.w - a.w).forEach(add);
        return rows;
    }

    static get uniforms() { return FarLines.shared || (FarLines.shared = { uLinePixel: { value: 0.0015 } }); }

    static material() {
        if (FarLines.shade) return FarLines.shade;
        const material = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
        material.name = 'far-lines';
        material.polygonOffset = true;
        material.polygonOffsetFactor = -2;
        material.polygonOffsetUnits = -8;
        LandShade.patch(material);
        const land = material.onBeforeCompile, key = material.customProgramCacheKey(), far = `${FarLines.REACH_M}.0`;
        material.onBeforeCompile = (shader, renderer) => {
            land.call(material, shader, renderer);
            Object.assign(shader.uniforms, FarLines.uniforms);
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nattribute vec3 across;\nvarying float vLineShare;\nuniform float uLinePixel;')
                .replace('#include <begin_vertex>', `#include <begin_vertex>
{
    float lineFar = distance((modelMatrix * vec4(position, 1.0)).xyz, cameraPosition), least = lineFar * uLinePixel * 0.5, wide = max(across.z, least);
    transformed.xz += across.xy * wide;
    // (the depth buffer's step and the far grid's own flat faces both grow with distance)
    // (its two edges on the slope: level across a hillside, the upper one was in the ground)
    transformed.y += lineFar * 0.0006 - dot(normal.xz, across.xy) / max(normal.y, 0.2) * wide;
    vLineShare = clamp(across.z / wide, 0.3, 1.0) * (1.0 - smoothstep(${far} * 0.8, ${far}, lineFar));
}`);
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying float vLineShare;')
                .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a = vLineShare;');
        };
        material.customProgramCacheKey = () => `${key}|far-lines-2`;
        return (FarLines.shade = material);
    }

    constructor(env) {
        this.env = env;
        this.group = new THREE.Group();
        this.group.name = 'far-lines';
        this.made = 0;
        env.data.fetchBuffer(FarLines.fileOf(env.data.base), '').then(buffer => { this.rows = FarLines.decode(JSON.parse(new TextDecoder().decode(buffer))); }).catch(error => {
            console.warn(`far lines unavailable (${error.message}); roads and rivers end with the near land`);
            this.rows = [];
        });
    }

    // Each frame: some rows laid on the land until all are, then the index again when the eye or the tiles have moved.
    // `pixel` is how wide a pixel is a metre off
    update(eye, pixel) {
        const env = this.env, rows = this.rows;
        if (!rows || !rows.length || !env.farUnder) return;
        FarLines.uniforms.uLinePixel.value = pixel * FarLines.PIXELS;
        if (this.made < rows.length) return this.lay();
        let tiles = env.tileMeshes.size;
        for (const key of env.tileMeshes.keys()) tiles = (tiles * 31 + key.charCodeAt(1) * 7 + key.charCodeAt(key.length - 1) + key.length) % 1000003;
        if (this.at && tiles === this.tiles && Math.hypot(eye.x - this.at.x, eye.z - this.at.z) < FarLines.STEP_M) return;
        this.tiles = tiles;
        this.at = { x: eye.x, z: eye.z };
        this.choose(eye);
    }

    lay() {
        const rows = this.rows, n = rows.length, m = WorldData.TILE_M;
        const data = this.data || (this.data = { position: new Float32Array(n * 6), normal: new Float32Array(n * 6), color: new Float32Array(n * 6), across: new Float32Array(n * 6), ox: rows[0].x, oz: rows[0].z });
        for (const end = Math.min(n, this.made + FarLines.ROWS); this.made < end; this.made++) {
            const i = this.made, r = rows[i], y = this.env.farUnder(r.x, r.z), by = 24, sample = (x, z) => this.env.farUnder(x, z) ?? y;
            r.none = y === null || !Number.isFinite(y);
            if (r.next) r.key = `${Math.floor((r.x + rows[i + 1].x) / 2 / m)},${Math.floor((r.z + rows[i + 1].z) / 2 / m)}`;
            if (r.none) continue;
            // (over the humps to the rows either side: a chord cuts them)
            let hump = 0;
            for (const q of [i && rows[i - 1].next ? rows[i - 1] : null, r.next ? rows[i + 1] : null]) if (q) hump = Math.max(hump, sample((r.x + q.x) / 2, (r.z + q.z) / 2) - (y + sample(q.x, q.z)) / 2);
            const gx = (sample(r.x + by, r.z) - sample(r.x - by, r.z)) / (2 * by), gz = (sample(r.x, r.z + by) - sample(r.x, r.z - by)) / (2 * by), l = Math.hypot(gx, 1, gz);
            for (const e of [0, 1]) {
                const o = (i * 2 + e) * 3, s = e ? 1 : -1;
                data.position.set([r.x - data.ox, y + FarLines.LIFT_M + Math.min(6, hump), r.z - data.oz], o);
                data.normal.set([-gx / l, 1 / l, -gz / l], o);
                data.color.set(r.color, o);
                data.across.set([r.sx * s, r.sz * s, r.half], o);
            }
        }
        if (this.made < n) return;
        const geometry = new THREE.BufferGeometry();
        for (const name of ['position', 'normal', 'color', 'across']) geometry.setAttribute(name, new THREE.BufferAttribute(data[name], 3));
        geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(Math.min(FarLines.TRIANGLES, n * 2) * 3), 1));
        geometry.setDrawRange(0, 0);
        geometry.userData.linearColors = true;
        geometry.computeBoundingSphere();
        const mesh = this.mesh = new THREE.Mesh(geometry, FarLines.material());
        mesh.name = 'far-lines';
        mesh.position.set(data.ox, 0, data.oz);
        // (over the land, under the lakes and the detailed streams)
        mesh.renderOrder = -3;
        mesh.userData.skipCulling = true;
        this.group.add(mesh);
        this.data = null;
    }

    choose(eye) {
        const { rows, mesh, env } = this, index = mesh.geometry.index, list = index.array, far = FarLines.REACH_M ** 2;
        let n = 0;
        for (let i = 0; i + 1 < rows.length && n + 6 <= list.length; i++) {
            const r = rows[i];
            if (!r.next || r.none || rows[i + 1].none || (r.x - eye.x) ** 2 + (r.z - eye.z) ** 2 > far || env.tileMeshes.has(r.key)) continue;
            const a = i * 2;
            list[n++] = a; list[n++] = a + 1; list[n++] = a + 2; list[n++] = a + 1; list[n++] = a + 3; list[n++] = a + 2;
        }
        index.needsUpdate = true;
        mesh.geometry.setDrawRange(0, n);
        mesh.visible = n > 0;
    }

    // What is drawn, for the probes
    report() { return { rows: this.rows ? this.rows.length : null, made: this.made, triangles: this.mesh ? this.mesh.geometry.drawRange.count / 3 : 0 }; }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { FarLines };
