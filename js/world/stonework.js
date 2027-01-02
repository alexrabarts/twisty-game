// Stonework: the surface of hewn granite and of cast concrete, for every wall, bridge, dam, kerb and marker stone.
//
// The courses, blocks, boards and panels are drawn by the shaders of the walls (LandShade `stone`) and of the
// structures (StructureShade). They gave each block one flat tone under a matt light, so a wall read as a drawing of a
// wall. This gives what is on a block: two textures made at load from seeded noise (no download), each a tile of
// TILE_M metres:
//
//   red, green   the bump's normal (along the tile, up it)
//   blue         the tone over its own mean, half of full scale: a colour is multiplied by twice it, so no wall changes
//                its colour as a whole
//   alpha        the height: the hollows are rougher and darker, the joints' edges are broken by it
//
// Each block reads a part of its own, mirrored by its number (stoneFace), so no two neighbours show the same stone
// and the tile's repeat does not show. The materials are physical ones (MeshStandardMaterial): split granite has a
// little sheen in low sun, joints and lichen none, and rain makes all of it darker and smoother (setWet).
class Stonework {
    static get SIZE() { return 512; }
    static get TILE_M() { return { granite: 1.4, concrete: 2.4 }; }
    // Roughness: the stone's face, its hollows and joints, cast concrete, and a face wet with rain
    static get ROUGH() { return { face: 0.74, joint: 0.97, concrete: 0.86, wet: 0.34 }; }
    // The share of its colour a wet stone keeps
    static get WET_TONE() { return 0.62; }
    // Metres over which the fine surface goes, by the metres of wall a pixel covers
    static get FINE_FOOT() { return [0.02, 0.08]; }

    static get uniforms() {
        return Stonework.shared || (Stonework.shared = { tGranite: { value: null }, tConcrete: { value: null }, uStoneWet: { value: 0 } });
    }

    static setWet(wet) { Stonework.uniforms.uStoneWet.value = Math.min(1, Math.max(0, wet || 0)); }

    // Adds the textures and the wetness to a shader; made the first time a material that reads them is compiled
    static bind(shader) {
        const u = Stonework.uniforms;
        if (!u.tGranite.value) {
            const make = kind => {
                const texture = new THREE.DataTexture(Stonework.field(kind), Stonework.SIZE, Stonework.SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
                texture.name = `stone-${kind}`;
                texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
                texture.magFilter = THREE.LinearFilter;
                texture.minFilter = THREE.LinearMipmapLinearFilter;
                texture.generateMipmaps = true;
                texture.anisotropy = 4;
                texture.needsUpdate = true;
                return texture;
            };
            u.tGranite.value = make('granite');
            u.tConcrete.value = make('concrete');
        }
        Object.assign(shader.uniforms, u);
    }

    // A tile's bytes (RGBA). Every noise in it has a whole number of cells to the tile, so it repeats with no seam
    static field(kind, n = Stonework.SIZE) {
        const granite = kind === 'granite', height = new Float32Array(n * n), tone = new Float32Array(n * n), seed = granite ? 11 : 47;
        const hash = (x, y, k) => { let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(k + seed, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
        const add = (out, cells, by, k, shape = v => v) => {
            const grid = new Float32Array(cells * cells);
            for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) grid[y * cells + x] = hash(x, y, k);
            for (let y = 0; y < n; y++) {
                const gy = y / n * cells, j = Math.floor(gy), t = gy - j, v = t * t * (3 - 2 * t), r0 = j * cells, r1 = ((j + 1) % cells) * cells;
                for (let x = 0; x < n; x++) {
                    const gx = x / n * cells, i = Math.floor(gx), s = gx - i, u = s * s * (3 - 2 * s), i1 = (i + 1) % cells;
                    const a = grid[r0 + i] + (grid[r0 + i1] - grid[r0 + i]) * u, b = grid[r1 + i] + (grid[r1 + i1] - grid[r1 + i]) * u;
                    out[y * n + x] += by * (shape(a + (b - a) * v) - 0.5);
                }
            }
        };
        if (granite) {
            // Split faces: flat facets a hand wide that tilt each their own way, the next one a step up or down
            const cells = 9, at = (x, y) => { const i = ((x % cells) + cells) % cells, j = ((y % cells) + cells) % cells; return [x + 0.15 + 0.7 * hash(i, j, 1), y + 0.15 + 0.7 * hash(i, j, 2), hash(i, j, 3) - 0.5, hash(i, j, 4) - 0.5, hash(i, j, 5) - 0.5]; };
            const bend = new Float32Array(n * n), bendY = new Float32Array(n * n);
            for (const [c, w, k] of [[8, 0.6, 6], [19, 0.3, 7], [41, 0.14, 8]]) { add(bend, c, w, k); add(bendY, c, w, k + 10); }
            const near = [];
            for (let j = -1; j <= cells; j++) for (let i = -1; i <= cells; i++) near.push(at(i, j));
            const wide = cells + 2;
            for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
                const o = y * n + x, px = (x / n * cells + bend[o] * 1.3 + cells) % cells, py = (y / n * cells + bendY[o] * 1.3 + cells) % cells, i = Math.floor(px), j = Math.floor(py);
                let least = 9, p = null;
                for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
                    const q = near[(j + b + 1) * wide + i + a + 1], d = (q[0] - px) ** 2 + (q[1] - py) ** 2;
                    if (d < least) { least = d; p = q; }
                }
                height[o] = (px - p[0]) * p[2] * 0.75 + (py - p[1]) * p[3] * 0.75 + p[4] * 0.36;
                tone[o] = p[4] * 0.1;
            }
            const ridge = v => 1 - Math.abs(2 * v - 1);
            add(height, 6, 0.5, 21); add(height, 23, 0.22, 22, ridge); add(height, 53, 0.13, 23); add(height, 128, 0.09, 24); add(height, 256, 0.05, 25);
            // Granite's grains: grey quartz, white feldspar and black mica, 4 to 8 mm, over slow clouds of tone
            add(tone, 5, 0.18, 31); add(tone, 17, 0.12, 32); add(tone, 60, 0.1, 33);
            add(tone, 170, 0.3, 34, v => (v < 0.3 ? 0.5 - (0.3 - v) * 2.6 : v > 0.74 ? 0.5 + (v - 0.74) * 1.6 : 0.5));
            add(tone, 256, 0.16, 35);
        } else {
            // Cast concrete: nearly flat, sand in its skin, pores where air lay against the form, cloudy
            add(height, 7, 0.24, 21); add(height, 31, 0.1, 22); add(height, 128, 0.05, 23); add(height, 256, 0.05, 24);
            add(tone, 4, 0.16, 31); add(tone, 11, 0.12, 32); add(tone, 37, 0.07, 33); add(tone, 256, 0.09, 34);
            for (let k = 0; k < 420; k++) {
                const cx = hash(k, 1, 50) * n, cy = hash(k, 2, 50) * n, r = 0.8 + 2.4 * hash(k, 3, 50) ** 3, R = Math.ceil(r + 1);
                for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) {
                    const x = Math.floor(cx) + a, y = Math.floor(cy) + b, deep = Math.max(0, 1 - Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / (r + 0.5));
                    const o = ((y % n + n) % n) * n + (x % n + n) % n;
                    height[o] -= 0.5 * deep; tone[o] -= 0.34 * deep;
                }
            }
        }
        let low = Infinity, high = -Infinity, mean = 0, middle = 0;
        for (let o = 0; o < n * n; o++) { low = Math.min(low, height[o]); high = Math.max(high, height[o]); mean += tone[o] / (n * n); middle += height[o] / (n * n); }
        const out = new Uint8Array(n * n * 4), byte = v => Math.round(Math.min(1, Math.max(0, v)) * 255);
        // (the bump in metres: 2 cm from a split face's hollows to its heads, 4 mm on concrete)
        const deep = (granite ? 0.02 : 0.004) / (high - low), step = Stonework.TILE_M[kind] / n * 2;
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
            const o = y * n + x, at = (a, b) => height[((y + b + n) % n) * n + (x + a + n) % n];
            const dx = -(at(1, 0) - at(-1, 0)) * deep / step, dy = -(at(0, 1) - at(0, -1)) * deep / step, l = Math.hypot(dx, dy, 1);
            out[o * 4] = byte(0.5 + 0.5 * dx / l);
            out[o * 4 + 1] = byte(0.5 + 0.5 * dy / l);
            out[o * 4 + 2] = byte(0.5 + (tone[o] - mean) + 0.12 * (height[o] - middle) / (high - low));
            out[o * 4 + 3] = byte((height[o] - low) / (high - low));
        }
        return out;
    }

    // What the shaders share. `stoneBend` is the way the surface's normal is pushed, in the world; `stoneRough` its
    // roughness: set with the colour, read by the two chunks after it
    static get GLSL() {
        const T = Stonework.TILE_M, R = Stonework.ROUGH, f = v => (Number.isInteger(v) ? `${v}.0` : `${v}`);
        return `
uniform sampler2D tGranite;
uniform sampler2D tConcrete;
uniform float uStoneWet;
vec3 stoneBend = vec3(0.0);
float stoneRough = ${f(R.joint)};
// The surface at p (metres on the face) of the block numbered \`own\`: xy the bump's slope, z the tone (its mean 1), w
// the height. dx and dy: how p moves to the next pixels, read outside every branch
vec4 stoneFace(vec2 p, vec2 own, vec2 dx, vec2 dy) {
    vec2 way = vec2(own.x < 0.5 ? 1.0 : -1.0, fract(own.x * 7.0) < 0.5 ? 1.0 : -1.0);
    vec4 c = textureGrad(tGranite, p * way / ${f(T.granite)} + own * 3.7, dx * way / ${f(T.granite)}, dy * way / ${f(T.granite)});
    return vec4((c.xy * 2.0 - 1.0) * way, c.z * 2.0, c.w);
}
vec4 stoneCast(vec2 p, vec2 dx, vec2 dy) {
    vec4 c = textureGrad(tConcrete, p / ${f(T.concrete)}, dx / ${f(T.concrete)}, dy / ${f(T.concrete)});
    return vec4(c.xy * 2.0 - 1.0, c.z * 2.0, c.w);
}
// 1 where a pixel shows the grain, 0 where it covers more wall than that
float stoneFine(vec2 dx, vec2 dy) { return 1.0 - smoothstep(${f(Stonework.FINE_FOOT[0])}, ${f(Stonework.FINE_FOOT[1])}, sqrt(length(dx) * length(dy)) * 0.7 + 0.3 * max(length(dx), length(dy))); }
// The bump \`slope\` (along, up the face) as a push of the normal n in the world
vec3 stonePush(vec3 n, vec2 slope) {
    vec3 t = abs(n.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(-n.z, 0.0, n.x));
    vec3 b = abs(n.y) > 0.9 ? vec3(0.0, 0.0, 1.0) : cross(n, t);
    b *= b.y < 0.0 ? -1.0 : 1.0;
    return t * slope.x + b * slope.y;
}
`;
    }

    // After the colour: the roughness, with the rain on it; then the normal
    static get ROUGH_GLSL() {
        return `#include <roughnessmap_fragment>
roughnessFactor = mix(stoneRough, ${Stonework.ROUGH.wet}, uStoneWet * 0.85);`;
    }

    // The sky lights the stone as it lights the land and the rock beside it, through the hemisphere and the ambient light
    // (LandShade.BUILDING says what the sky's map does on top of them): of the map a stone keeps its sheen alone
    static get SHEEN() { return 0.6; }
    static get LIGHT_GLSL() {
        const chunk = THREE.ShaderChunk && THREE.ShaderChunk.lights_fragment_maps, sky = 'irradiance += getIBLIrradiance( geometryNormal );';
        if (!chunk) return '#include <lights_fragment_maps>';
        if (!chunk.includes(sky)) throw new Error('Stonework: the sky light is not where it was in lights_fragment_maps');
        return `${chunk.replace(sky, '')}
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
radiance *= ${Stonework.SHEEN};
#endif`;
    }

    static get WET_GLSL() { return `diffuseColor.rgb *= mix(1.0, ${Stonework.WET_TONE}, uStoneWet);`; }
    static get NORMAL_GLSL() { return 'normal = normalize(normal + (viewMatrix * vec4(stoneBend, 0.0)).xyz);'; }

    // A wall of rubble in mortar, as it stands round the bends under the Susten: dark split stones of any outline, each its
    // own grey, in raised pale joints. Its uv are metres (u along the wall, v up it); the tile is MORTAR_M of wall
    static get MORTAR_M() { return 2.4; }
    static mortared() {
        if (Stonework.mortar) return Stonework.mortar;
        const n = 512, cells = 8, hash = (i, j, k) => { const v = Math.sin(((i % cells + cells) % cells) * 127.1 + ((j % cells + cells) % cells) * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };
        const deep = new Float32Array(n * n), color = new Uint8Array(n * n * 4), bump = new Uint8Array(n * n * 4), grain = Stonework.field('granite', n), byte = v => Math.round(Math.min(1, Math.max(0, v)) * 255);
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
            const o = y * n + x, wob = (grain[o * 4 + 3] / 255 - 0.5) * 0.16, px = x / n * cells + wob, py = y / n * cells - wob, i = Math.floor(px), j = Math.floor(py);
            let one = 9, two = 9, ci = 0, cj = 0;
            for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
                const qx = i + a + 0.14 + 0.72 * hash(i + a, j + b, 1), qy = j + b + 0.14 + 0.72 * hash(i + a, j + b, 2), d = Math.hypot((qx - px) * 0.88, qy - py);
                if (d < one) { two = one; one = d; ci = i + a; cj = j + b; } else if (d < two) two = d;
            }
            // (the way to the joint between it and the next stone)
            const gap = (two - one) / 2, stone = Math.min(1, Math.max(0, (gap - 0.03) / 0.03)), g = grain[o * 4 + 2] / 255 * 2;
            const own = 0.13 + 0.13 * hash(ci, cj, 3), warm = hash(ci, cj, 4) < 0.22 ? 0.035 : 0, pale = 0.5 + 0.1 * (g - 1);
            deep[o] = stone * (0.55 + 0.45 * Math.min(1, gap / 0.2)) * (0.7 + 0.5 * grain[o * 4 + 3] / 255) + (1 - stone) * 0.42;
            const tone = own * (0.55 + 0.45 * g) * 1.25;
            [tone * 1.02 + warm, tone + warm * 0.4, tone * 0.98].forEach((v, k) => { color[o * 4 + k] = byte(v * stone + pale * [1, 0.985, 0.95][k] * (1 - stone)); });
            color[o * 4 + 3] = 255;
        }
        const step = Stonework.MORTAR_M / n * 2;
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
            const o = y * n + x, at = (a, b) => deep[((y + b + n) % n) * n + (x + a + n) % n] * 0.03, dx = -(at(1, 0) - at(-1, 0)) / step, dy = -(at(0, 1) - at(0, -1)) / step, l = Math.hypot(dx, dy, 1);
            bump[o * 4] = byte(0.5 + 0.5 * dx / l); bump[o * 4 + 1] = byte(0.5 + 0.5 * dy / l); bump[o * 4 + 2] = byte(0.5 + 0.5 / l); bump[o * 4 + 3] = 255;
        }
        const make = (data, name, srgb) => {
            const texture = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
            texture.name = name;
            texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
            texture.repeat.set(1 / Stonework.MORTAR_M, 1 / Stonework.MORTAR_M);
            texture.magFilter = THREE.LinearFilter;
            texture.minFilter = THREE.LinearMipmapLinearFilter;
            texture.generateMipmaps = true;
            texture.anisotropy = 4;
            if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
            texture.needsUpdate = true;
            return texture;
        };
        const material = new THREE.MeshStandardMaterial({ name: 'mortared-rubble', map: make(color, 'stone-mortared', true), normalMap: make(bump, 'stone-mortared-bump', false), roughness: 0.92, metalness: 0, envMapIntensity: Stonework.SHEEN });
        if (typeof LandShade !== 'undefined') LandShade.haze(material);
        return (Stonework.mortar = material);
    }

    // A stone that is one block (a marker stone, a gatepost): its own faces, read on the three planes of its own place
    // `laid`: many of them in one mesh about its own middle, each face read along the way it runs (its blocks are turned
    // every way, and a face that looks along the diagonal would be read down one line of the stone)
    static hewn(laid = false) {
        const held = laid ? 'blocks' : 'block';
        if (Stonework[held]) return Stonework[held];
        const material = new THREE.MeshStandardMaterial({ name: 'hewn-stone', vertexColors: true, roughness: Stonework.ROUGH.face, metalness: 0 });
        material.onBeforeCompile = shader => {
            Stonework.bind(shader);
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nvarying vec3 vHewnAt;\nvarying vec3 vHewnN;\nvarying float vHewnOwn;')
                .replace('#include <begin_vertex>', `#include <begin_vertex>
{
    mat4 stand = modelMatrix;
#ifdef USE_INSTANCING
    stand = modelMatrix * instanceMatrix;
#endif
    // (in metres: an instance may be drawn larger than its part)
    vHewnAt = position * vec3(length(stand[0].xyz), length(stand[1].xyz), length(stand[2].xyz));
    vHewnN = normalize(mat3(stand) * normal);
    vHewnOwn = fract(dot(stand[3].xz, vec2(0.7131, 0.3719)));
}`);
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', `#include <common>\nvarying vec3 vHewnAt;\nvarying vec3 vHewnN;\nvarying float vHewnOwn;\n${Stonework.GLSL}`)
                .replace('#include <color_fragment>', `#include <color_fragment>
{
    vec3 n = normalize(vHewnN), a = abs(n);
    // (along the face by the way it looks: a piece turned any way round shows no seam but at its edges)
    vec2 p = a.y > 0.7 ? vHewnAt.xz : vec2(${laid ? 'dot(vHewnAt.xz, normalize(vec2(-n.z, n.x) + vec2(1e-5)))' : 'vHewnAt.x + vHewnAt.z'}, vHewnAt.y);
    vec2 dx = dFdx(p), dy = dFdy(p);
    float fine = stoneFine(dx, dy);
    vec4 s = stoneFace(p, vec2(vHewnOwn, fract(vHewnOwn * 13.0)), dx, dy);
    diffuseColor.rgb *= mix(1.0, s.z * (0.86 + 0.28 * s.w), fine);
    stoneBend = stonePush(n, s.xy) * fine;
    stoneRough = mix(${Stonework.ROUGH.joint}, ${Stonework.ROUGH.face}, 0.4 + 0.6 * s.w);
    ${Stonework.WET_GLSL}
}`)
                .replace('#include <roughnessmap_fragment>', Stonework.ROUGH_GLSL)
                .replace('#include <lights_fragment_maps>', Stonework.LIGHT_GLSL)
                .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${Stonework.NORMAL_GLSL}`);
        };
        material.customProgramCacheKey = () => (laid ? 'hewn-stone-laid-1' : 'hewn-stone-1');
        if (typeof LandShade !== 'undefined') LandShade.haze(material);
        return (Stonework[held] = material);
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { Stonework };
