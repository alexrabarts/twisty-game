// WorldFlags: the flags of the world, as cloth in the wind.
//
// tools/blender/flags.py simulates three ways a flag hangs (on a mast, from a slanting pole, from a wire over a street) and
// keeps each as a loop: a square grid of points at each of its frames (assets/places/flags.bin, its sizes in flags.json).
// Here a flag is one mesh whose points go between two frames of its loop, each flag at a moment of its own, with its design
// as a texture drawn at load. The mast, the pole and the wire are the site's model (js/world/sights.js), which asks for
// the flags of its pieces (fly) and moves them (update).
class WorldFlags {
    static get FILE() { return 'assets/places/flags'; }
    // The flags of a sight's piece: [how it hangs, design, x, y, z] in the piece's frame. The cloths of tools/blender/
    // flags.py hang as their mast and pole stand; a pole is put FLAG_UP (4.7 m, old_town.py) up its wall, and a wire sags
    static get PIECES() {
        return Object.freeze({
            mast_cross: [['mast', 'cross', 0, 0, 0]], mast_stars: [['mast', 'stars', 0, 0, 0]], mast_bull: [['mast', 'bull', 0, 0, 0]],
            flag_red: [['pole', 'cross', 0, 4.7, 0]], flag_yellow: [['pole', 'bull', 0, 4.7, 0]], flag_white: [['pole', 'ring', 0, 4.7, 0]], flag_green: [['pole', 'stripe', 0, 4.7, 0]],
            street_flags: [['wire', 'bear', -1.5, 6.33, 0], ['wire', 'cross', 1.5, 6.33, 0]]
        });
    }
    // Past this many metres from the bike a flag stands still
    static get MOVES_M() { return 220; }
    static get PIXELS() { return 256; }

    static load(fetchFn = (typeof fetch === 'function' ? fetch.bind(globalThis) : null)) {
        if (!WorldFlags.loading) {
            const get = async (url, as) => { const r = await fetchFn(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return r[as](); };
            WorldFlags.loading = Promise.all([get(`${WorldFlags.FILE}.json`, 'json'), get(`${WorldFlags.FILE}.bin`, 'arrayBuffer')]).then(([sizes, bytes]) => ({ ...sizes, points: new Uint16Array(bytes) }));
            // (a file that did not come is asked for again by the next stage)
            WorldFlags.loading.catch(() => { WorldFlags.loading = null; });
        }
        return WorldFlags.loading;
    }

    // Writes the points of a kind of flag at `time` s of its loop into `out`, going between the two frames it is among
    static pose(film, kind, time, out) {
        const { at, corner } = film.kinds[kind], count = (film.cells + 1) ** 2 * 3;
        const f = ((time * film.fps) % film.frames + film.frames) % film.frames, j = Math.floor(f) % film.frames, t = f - Math.floor(f);
        const p = at + j * count, q = at + ((j + 1) % film.frames) * count, points = film.points;
        for (let i = 0; i < count; i++) out[i] = corner[i % 3] + (points[p + i] + (points[q + i] - points[p + i]) * t) * film.unit;
        return out;
    }

    // The normals of a grid of points: across the lines to a point's neighbours along and down the cloth
    static normals(p, cells, out) {
        const n = cells + 1;
        for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) {
            const a = (k * n + Math.max(0, i - 1)) * 3, b = (k * n + Math.min(cells, i + 1)) * 3, c = (Math.max(0, k - 1) * n + i) * 3, d = (Math.min(cells, k + 1) * n + i) * 3;
            const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[d] - p[c], vy = p[d + 1] - p[c + 1], vz = p[d + 2] - p[c + 2];
            const x = vy * uz - vz * uy, y = vz * ux - vx * uz, z = vx * uy - vy * ux, l = Math.hypot(x, y, z) || 1, o = (k * n + i) * 3;
            out[o] = x / l; out[o + 1] = y / l; out[o + 2] = z / l;
        }
        return out;
    }

    // The colour of a design at (a, b): a from the hoist to the fly, b down
    static get DESIGNS() {
        const RED = [196, 30, 32], WHITE = [226, 224, 216], GOLD = [222, 172, 28], BLACK = [28, 27, 28], GREEN = [52, 116, 70], GREY = [132, 130, 124];
        const inside = (poly, x, y) => { let hit = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [ax, ay] = poly[i], [bx, by] = poly[j]; if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) hit = !hit; } return hit; };
        const cross = (a, b) => { const x = Math.abs(a - 0.5), y = Math.abs(b - 0.5); return (x < 0.094 && y < 0.3125) || (y < 0.094 && x < 0.3125) ? WHITE : RED; };
        const star = (x, y, r) => { const at = Math.hypot(x, y) / r; if (at > 1) return false; const turn = Math.PI / 5, h = Math.abs(((Math.atan2(x, -y) % (2 * turn)) + 3 * turn) % (2 * turn) - turn); return at * Math.cos(h) + at * Math.sin(h) * (1 - 0.382 * Math.cos(turn)) / (0.382 * Math.sin(turn)) < 1; };
        const STARS = [...[0.2, 0.4, 0.6, 0.8].flatMap(y => [[0.21, y], [0.79, y]]), ...[0.1, 0.3, 0.5, 0.7, 0.9].map(y => [0.5, y])];
        // Half of a bull's head from the front, and its horn
        const HEAD = [[0.49, 0.29], [0.57, 0.28], [0.62, 0.31], [0.73, 0.33], [0.77, 0.38], [0.66, 0.42], [0.655, 0.5], [0.63, 0.6], [0.6, 0.68], [0.6, 0.76], [0.56, 0.82], [0.49, 0.83]];
        const HORN = [[0.58, 0.31], [0.67, 0.28], [0.73, 0.21], [0.735, 0.1], [0.79, 0.19], [0.78, 0.29], [0.71, 0.355], [0.62, 0.35]];
        // A bear walking, its feet on v = -0.17
        const BEAR = [[-0.37, 0.02], [-0.34, 0.1], [-0.24, 0.145], [-0.08, 0.125], [0.06, 0.15], [0.16, 0.17], [0.23, 0.2], [0.26, 0.245], [0.29, 0.205], [0.36, 0.17], [0.43, 0.115], [0.41, 0.08], [0.33, 0.07], [0.27, 0.03], [0.25, -0.03], [0.28, -0.11], [0.34, -0.14],
            [0.32, -0.17], [0.21, -0.17], [0.17, -0.06], [0.12, -0.06], [0.12, -0.13], [0.15, -0.17], [0.01, -0.17], [0.02, -0.04], [-0.12, -0.03], [-0.14, -0.1], [-0.09, -0.17], [-0.22, -0.17], [-0.24, -0.08], [-0.27, -0.07], [-0.29, -0.12], [-0.26, -0.17], [-0.39, -0.17], [-0.38, -0.08]];
        return {
            cross,
            stars: (a, b) => (STARS.some(([x, y]) => star(a - x, b - y, 0.075)) !== a < 0.5 ? WHITE : RED),
            bull: (a, b) => {
                const x = 0.5 + Math.abs(a - 0.5), ring = Math.hypot(x - 0.5, b - 0.83);
                if (Math.hypot((x - 0.575) / 1.5, b - 0.46) < 0.013) return WHITE;
                if (ring > 0.036 && ring < 0.056) return RED;
                return inside(HEAD, x, b) || inside(HORN, x, b) ? BLACK : GOLD;
            },
            bear: (a, b) => {
                const x = a - 0.5, y = b - 0.5, u = -(x + y) * Math.SQRT1_2, v = (x - y) * Math.SQRT1_2;
                return inside(BEAR, u, v) ? BLACK : Math.abs(v) < 0.215 ? GOLD : RED;
            },
            ring: (a, b) => { const r = Math.hypot(a - 0.5, (b - 0.42) * 1.1); return r > 0.2 && r < 0.31 ? GREY : WHITE; },
            stripe: (a, b) => (b > 0.4 && b < 0.62 ? GOLD : GREEN)
        };
    }

    // A design as a texture's bytes, its edges smooth, with the hem and the threads of the cloth
    static paint(design, n = WorldFlags.PIXELS) {
        const at = WorldFlags.DESIGNS[design], out = new Uint8Array(n * n * 4), fine = 3;
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
            const sum = [0, 0, 0];
            for (let j = 0; j < fine; j++) for (let i = 0; i < fine; i++) { const c = at((x + (i + 0.5) / fine) / n, (y + (j + 0.5) / fine) / n); for (let k = 0; k < 3; k++) sum[k] += c[k] / (fine * fine); }
            const edge = Math.min(x, y, n - 1 - x, n - 1 - y) / n, hem = edge < 0.018 ? 0.9 : edge < 0.023 ? 0.78 : 1;
            const thread = 1 - 0.07 * ((x + y) & 1) - 0.04 * ((x * 7 + y * 13) % 5) / 4;
            for (let k = 0; k < 3; k++) out[(y * n + x) * 4 + k] = Math.round(Math.min(255, sum[k] * hem * thread));
            out[(y * n + x) * 4 + 3] = 255;
        }
        return out;
    }

    static material(design) {
        const all = WorldFlags.materials || (WorldFlags.materials = new Map());
        if (all.has(design)) return all.get(design);
        const map = new THREE.DataTexture(WorldFlags.paint(design), WorldFlags.PIXELS, WorldFlags.PIXELS, THREE.RGBAFormat, THREE.UnsignedByteType);
        map.name = `flag-${design}`;
        map.colorSpace = THREE.SRGBColorSpace;
        map.magFilter = THREE.LinearFilter;
        map.minFilter = THREE.LinearMipmapLinearFilter;
        map.generateMipmaps = true;
        map.anisotropy = 4;
        map.needsUpdate = true;
        const material = new THREE.MeshStandardMaterial({ name: 'flag', map, side: THREE.DoubleSide, roughness: 0.82, metalness: 0, envMapIntensity: typeof LandShade !== 'undefined' ? LandShade.BUILDING.sky : 1 });
        // The sun comes through the cloth: the side away from it is lit in the flag's own colour, as a thin cotton is
        material.onBeforeCompile = shader => {
            shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
reflectedLight.directDiffuse += 0.45 * max(0.0, -dot(normal, directionalLights[0].direction)) * directionalLights[0].color * BRDF_Lambert(diffuseColor.rgb);
#endif`);
        };
        material.customProgramCacheKey = () => 'world-flag';
        if (typeof LandShade !== 'undefined') LandShade.haze(material);
        all.set(design, material);
        return material;
    }

    // The flags of a site's pieces (`spots`: {node, x, y, z, yaw} in the world), hung in its group whose origin is
    // (x, base, z). Empty where the site has none
    static fly(film, spots, group, origin) {
        const flags = [], n = film.cells + 1;
        for (const spot of spots) for (const [kind, design, x, y, z] of WorldFlags.PIECES[spot.node] || []) {
            const geometry = new THREE.BufferGeometry(), uv = new Float32Array(n * n * 2), index = [];
            for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) { uv[(k * n + i) * 2] = i / film.cells; uv[(k * n + i) * 2 + 1] = k / film.cells; }
            for (let k = 0; k < film.cells; k++) for (let i = 0; i < film.cells; i++) { const o = k * n + i; index.push(o, o + n, o + 1, o + 1, o + n, o + n + 1); }
            for (const name of ['position', 'normal']) geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * n * 3), 3).setUsage(THREE.DynamicDrawUsage));
            geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
            geometry.setIndex(index);
            const mesh = new THREE.Mesh(geometry, WorldFlags.material(design)), c = Math.cos(spot.yaw), s = Math.sin(spot.yaw);
            mesh.name = 'flag';
            mesh.position.set(spot.x + x * c + z * s - origin.x, spot.y + y - origin.y, spot.z - x * s + z * c - origin.z);
            mesh.rotation.y = spot.yaw;
            mesh.castShadow = mesh.receiveShadow = true;
            mesh.userData.world = 'sight';
            // (each at a moment of its own, by where it hangs)
            const flag = { mesh, kind, film, from: Math.abs(spot.x * 0.731 + spot.z * 0.417 + x * 1.9) % (film.frames / film.fps) };
            WorldFlags.move(flag, 0);
            // (its loop's whole reach, so a moving flag is never culled by where it was)
            geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, (n * n - 1) / 2), 2.2);
            group.add(mesh);
            flags.push(flag);
        }
        return flags;
    }

    static move(flag, time) {
        const { position, normal } = flag.mesh.geometry.attributes;
        WorldFlags.pose(flag.film, flag.kind, time + flag.from, position.array);
        WorldFlags.normals(position.array, flag.film.cells, normal.array);
        position.needsUpdate = normal.needsUpdate = true;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { WorldFlags };
