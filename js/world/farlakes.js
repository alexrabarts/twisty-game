// FarLakes: a lake past the detailed tiles. Water draws a lake on the tiles that are here, and the far land knows forest,
// rock and ice alone: the rest of a lake was a meadow with a straight shore across the water.
//
//   which     the map's lakes of a hectare or more, from assets/farlakes/<folder>.json (tools/world/farlakes.mjs)
//   how       each lake cut into the world's tiles, flat at its level, with Water's own material, so waves, sky and mirror
//             run on over the edge. Cut once, in steps; as tiles come and go only the index is written again, and a
//             piece whose tile is drawn is left out: there the lake is Water's
//
// Nothing here is solid.
class FarLakes {
    static get REACH_M() { return 14000; }
    // The most time a frame gives to the cutting (ms), and how far the eye moves before the pieces are chosen again
    static get STEP_MS() { return 1; }
    static get STEP_M() { return 250; }
    static fileOf(base) { return `assets/farlakes/${base.replace(/\/$/, '').replace(/^worlds\//, '')}.json`; }

    static decode(json) {
        return json.lakes.map(({ y, p }) => ({
            y,
            rings: p.map(steps => {
                const ring = [];
                let x = 0, z = 0;
                for (let i = 0; i < steps.length; i += 2) { x += steps[i]; z += steps[i + 1]; ring.push([x, z]); }
                return ring;
            })
        }));
    }

    // The part of a ring between `lo` and `hi` on one axis (0 x, 1 z)
    static between(ring, axis, lo, hi) {
        const cut = (points, at, sign) => {
            const out = [];
            points.forEach((b, i) => {
                const a = points[(i || points.length) - 1], da = (a[axis] - at) * sign, db = (b[axis] - at) * sign;
                if (da * db < 0) {
                    const t = da / (da - db), p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
                    p[axis] = at;
                    out.push(p);
                }
                if (db >= 0) out.push(b);
            });
            return out;
        };
        const part = cut(cut(ring, lo, 1), hi, -1);
        return part.length > 2 ? part : [];
    }

    // The lakes cut into tiles of `size`: [{key, x, z (its middle), y, points, tris}], yielding after each tile
    static *pieces(lakes, size = WorldData.TILE_M) {
        for (const { y, rings } of lakes) {
            const xs = rings[0].map(p => p[0]), first = Math.floor(Math.min(...xs) / size), last = Math.floor(Math.max(...xs) / size);
            for (let i = first; i <= last; i++) {
                const strip = rings.map(ring => FarLakes.between(ring, 0, i * size, (i + 1) * size));
                if (!strip[0].length) continue;
                const zs = strip[0].map(p => p[1]), top = Math.floor(Math.min(...zs) / size), foot = Math.floor(Math.max(...zs) / size);
                for (let j = top; j <= foot; j++) {
                    const [shore, ...isles] = strip.map(ring => FarLakes.between(ring, 1, j * size, (j + 1) * size));
                    if (!shore.length) continue;
                    const flat = ring => ring.map(p => new THREE.Vector2(p[0], p[1])), holes = isles.filter(r => r.length).map(flat), contour = flat(shore);
                    const tris = THREE.ShapeUtils.triangulateShape(contour, holes), points = [contour, ...holes].flat();
                    // (seen from above, whichever way the shore was drawn)
                    for (const t of tris) {
                        const [a, b, c] = t.map(k => points[k]);
                        if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0) t.reverse();
                    }
                    yield { key: `${i},${j}`, x: (i + 0.5) * size, z: (j + 0.5) * size, y, points, tris };
                }
            }
        }
    }

    constructor(env) {
        this.env = env;
        this.group = new THREE.Group();
        this.group.name = 'far-lakes';
        env.group.add(this.group);
        this.made = [];
        env.data.fetchBuffer(FarLakes.fileOf(env.data.base), '').then(buffer => { this.steps = FarLakes.pieces(FarLakes.decode(JSON.parse(new TextDecoder().decode(buffer)))); }).catch(error => {
            console.warn(`far lakes unavailable (${error.message}); a lake ends with the near land`);
        });
    }

    // Once a frame (Water.frame)
    update(eye) {
        if (this.steps) {
            const from = performance.now();
            while (performance.now() - from < FarLakes.STEP_MS) {
                const { done, value } = this.steps.next();
                if (done) { this.steps = null; this.build(); break; }
                this.made.push(value);
            }
            return;
        }
        if (!this.mesh) return;
        let tiles = this.env.tileMeshes.size;
        for (const key of this.env.tileMeshes.keys()) for (let k = 0; k < key.length; k++) tiles = (tiles * 31 + key.charCodeAt(k)) % 1000003;
        if (this.at && tiles === this.tiles && Math.hypot(eye.x - this.at.x, eye.z - this.at.z) < FarLakes.STEP_M) return;
        this.tiles = tiles;
        this.at = { x: eye.x, z: eye.z };
        this.choose(eye);
    }

    build() {
        const made = this.made, count = made.reduce((n, p) => n + p.points.length, 0), most = made.reduce((n, p) => n + p.tris.length, 0);
        if (!most) return;
        const ox = made[0].x, oz = made[0].z, position = new Float32Array(count * 3), normal = new Float32Array(count * 3), water = new Float32Array(count * 2).fill(1);
        let at = 0;
        for (const piece of made) {
            piece.first = at;
            for (const p of piece.points) { position.set([p.x - ox, piece.y + Water.LIFT_M, p.y - oz], at * 3); normal[at * 3 + 1] = 1; at++; }
            piece.points = null;
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
        // (deep, and no soft shore: that is a few metres, 2 km away)
        geometry.setAttribute('aWater', new THREE.BufferAttribute(water, 2));
        geometry.setAttribute('aSilt', new THREE.BufferAttribute(Water.siltOf(position, ox, oz), 4));
        geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(most * 3), 1));
        geometry.setDrawRange(0, 0);
        geometry.computeBoundingSphere();
        const mesh = this.mesh = new THREE.Mesh(geometry, Water.material());
        mesh.name = 'far-lakes';
        mesh.position.set(ox, 0, oz);
        // (with the near water: under the streams, over the far roads)
        mesh.renderOrder = -2;
        mesh.userData.skipCulling = true;
        mesh.onBeforeRender = (renderer, scene, camera) => Water.beforeRender(renderer, scene, camera);
        this.group.add(mesh);
        mesh.updateMatrixWorld();
        // (the near water faded into the land's paint at the window's edge, where nothing went on from it)
        Water.uniforms.uFade.value.set(FarLakes.REACH_M * 0.8, FarLakes.REACH_M);
    }

    choose(eye) {
        const index = this.mesh.geometry.index, list = index.array, far = FarLakes.REACH_M ** 2;
        let n = 0;
        for (const p of this.made) {
            if (this.env.tileMeshes.has(p.key) || (p.x - eye.x) ** 2 + (p.z - eye.z) ** 2 > far) continue;
            for (const [a, b, c] of p.tris) { list[n++] = p.first + a; list[n++] = p.first + b; list[n++] = p.first + c; }
        }
        index.needsUpdate = true;
        this.mesh.geometry.setDrawRange(0, n);
        this.mesh.visible = n > 0;
    }

    dispose() {
        this.steps = null;
        if (this.group.parent) this.group.parent.remove(this.group);
        if (this.mesh) this.mesh.geometry.dispose();
        Water.uniforms.uFade.value.set(...Water.FADE_M);
    }

    // What is drawn, for the probes
    report() { return { pieces: this.made.length, triangles: this.mesh ? this.mesh.geometry.drawRange.count / 3 : 0 }; }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { FarLakes };
