// LandShade: how the land of a world is coloured and lit, shared by the tiles (TerrainMesh), the far grid (Horizon)
// and the far land beyond it (FarLand).
//
// Colours are authored in sRGB, as everywhere in the game (Graphics.fixColorSpaces decodes vertex colours once).
// They were measured against the owner's photos of the Tremola (the photo match, .agent/sop/photo-match.md): olive
// grass that turns gold with height in late summer, near-black spruce forest, grey-brown rock.
//
// Distances come from vViewPosition (view space): three does not upload cameraPosition to a Lambert material, and
// the eye of the curvature drop is taken from the view matrix for the same reason.
//
// LandShade.patch(material) gives a world material:
//   haze                the one aerial perspective of everything a world draws (LandShade.HAZE): with distance the
//                       colour loses its own saturation and goes toward the air's colour, before the scene fog; the
//                       scene fog stays for weather (a fog look, rain, snow). LandShade.haze(material) gives the same
//                       term to a world material that is not land (a house, a boulder, a sign), LandShade.hazeTree
//                       to every material under a group
//   curvature           far meshes drop d^2 (1 - k) / 2R under the camera's horizon, as the real land does
//   detail              world-space value noise on the albedo near the camera, so open ground is not flat paint
//   stone               dry-stone courses in world space on a retaining wall (RoadMesh.stoneMaterial): courses of
//                       uneven height, granite blocks 0.3 to 0.6 m of mixed length and tone with thin joints and
//                       broad stains, fading to their mean far off (LandShade.STONE)
//   shade               the sky's fill light is held back, so the side of a valley away from the sun is dark, but
//                       never below the sky's floor (FLOOR of the albedo): no land face crushes to black
class LandShade {
    static get PALETTE() {
        if (!LandShade.palette) {
            LandShade.palette = {
                grass: [0.30, 0.32, 0.21],
                dry: [0.42, 0.38, 0.27],
                meadow: [0.315, 0.355, 0.195],
                forest: [0.15, 0.22, 0.13],
                openForest: [0.22, 0.28, 0.16],
                rock: [0.43, 0.41, 0.38],
                scree: [0.475, 0.46, 0.43],
                snow: [0.90, 0.92, 0.95],
                ice: [0.70, 0.74, 0.77],
                water: [0.15, 0.24, 0.28],
                settlement: [0.46, 0.43, 0.39],
                bare: [0.40, 0.36, 0.30],
                // (the stage in play's own colours, measured on its photos: WorldLooks.viewOf, setView)
                ...((LandShade.stageView && LandShade.stageView.palette) || {})
            };
        }
        return LandShade.palette;
    }

    // The look of the stage in play, measured on its own photos (WorldLooks.viewOf): its land's colours (`palette`, over
    // PALETTE's), its haze's depth (`hazePerM`, over HAZE's). Set before the stage's land is built; null gives the
    // shared values back
    static setView(view) {
        LandShade.stageView = view || null;
        LandShade.palette = null;
        if (LandShade.shared) LandShade.writeHaze(LandShade.hazeNow());
    }

    // The haze in force: HAZE with the stage's own depth
    static hazeNow() {
        const view = LandShade.stageView;
        return view && Number.isFinite(view.hazePerM) ? { ...LandShade.HAZE, perM: view.hazePerM } : LandShade.HAZE;
    }

    // Earth radius and the usual refraction coefficient: a point d away drops d^2 (1 - k) / 2R
    static get DROP_PER_M2() { return (1 - 0.13) / (2 * 6371000); }

    // Smooth value noise in [0, 1] at (x, z) over cells of `scale` metres; the same everywhere and every time
    static noise(x, z, scale, salt = 0) {
        const gx = x / scale, gz = z / scale;
        const i = Math.floor(gx), j = Math.floor(gz);
        const u = gx - i, v = gz - j;
        const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
        const s = Math.imul(salt + 1, 83492791);
        const a = LandShade.hash(i, j, s), b = LandShade.hash(i + 1, j, s), c = LandShade.hash(i, j + 1, s), d = LandShade.hash(i + 1, j + 1, s);
        return (a + (b - a) * su) * (1 - sv) + (c + (d - c) * su) * sv;
    }

    static hash(a, b, s) {
        let k = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ s;
        k = Math.imul(k ^ (k >>> 13), 0x5bd1e995);
        return ((k ^ (k >>> 15)) >>> 0) / 4294967296;
    }

    static mix(a, b, t, out = [0, 0, 0]) {
        out[0] = a[0] + (b[0] - a[0]) * t;
        out[1] = a[1] + (b[1] - a[1]) * t;
        out[2] = a[2] + (b[2] - a[2]) * t;
        return out;
    }

    // Where the grass is hay meadow: valley floors and gentle ground (most of it on the level, none from 17 degrees, so
    // it never meets the rock of a steep bank in one step; `slope` is 1 - normal.y) up to the last farms (all of it under 1400 m, none from 1650)
    static get MEADOW() { return Object.freeze({ slope: [-0.005, 0.045], topM: [1400, 1650], fieldM: 120, least: 0.35 }); }

    // Open grass at (x, z, y): olive low down, gold and brown in patches and with height (late summer). With a `slope`,
    // gentle ground low down is meadow, brighter and greener, in fields each cut at its own time
    static grass(x, z, y, out = [0, 0, 0], slope = 1) {
        const p = LandShade.PALETTE;
        const patches = LandShade.noise(x, z, 140, 3) * 0.7 + LandShade.noise(x, z, 37, 4) * 0.3;
        const dry = Math.min(1, Math.max(0, (y - 1400) / 800) * ((LandShade.stageView && LandShade.stageView.high) || 0.75) + Math.max(0, patches - 0.45) * 1.1);
        LandShade.mix(p.grass, p.dry, dry, out);
        const M = LandShade.MEADOW;
        const gentle = Math.min(1, Math.max(0, (M.slope[1] - slope) / (M.slope[1] - M.slope[0]))), low = Math.min(1, Math.max(0, (M.topM[1] - y) / (M.topM[1] - M.topM[0])));
        if (gentle * low > 0) {
            const t = Math.min(1, Math.max(0, (LandShade.noise(x, z, M.fieldM, 8) - 0.35) / 0.3));
            LandShade.mix(out, p.meadow, gentle * low * (M.least + (1 - M.least) * t * t * (3 - 2 * t)), out);
        }
        return out;
    }

    // Rock, scree and snow over a base colour, by slope (0 flat, 1 vertical: 1 - normal.y), north (the normal's
    // share facing north, -z) and height. Snow only lies in patches high up and out of the sun (late summer).
    // `soft`: rock and scree meet over a band of the noise, not at a line (the near tiles' 8 m nodes, TerrainMesh.colours:
    // split at 0.5, their meeting was a step inside one cell; the far land keeps the split its haze was matched with)
    static weather(base, x, z, y, slope, north, out = base, soft = false) {
        const p = LandShade.PALETTE;
        // Steep ground is bare rock: from about 40 degrees, all of it by 55 (grass holds on the steep flanks here)
        const steep = Math.min(1, Math.max(0, (slope - 0.234) / 0.193));
        const bare = Math.max(steep, Math.min(1, Math.max(0, (y - 2350) / 500)) * 0.7);
        if (bare > 0) {
            const split = LandShade.noise(x, z, 60, 5);
            if (!soft) LandShade.mix(out, split > 0.5 ? p.rock : p.scree, bare, out);
            else {
                const t = Math.min(1, Math.max(0, (split - 0.38) / 0.24)), k = t * t * (3 - 2 * t);
                const stone = LandShade.stoneScratch || (LandShade.stoneScratch = [0, 0, 0]);
                LandShade.mix(out, LandShade.mix(p.scree, p.rock, k, stone), bare, out);
            }
        }
        if (y > 2600 && slope < 0.45) {
            const patch = LandShade.noise(x, z, 90, 6);
            const snow = Math.min(1, Math.max(0, (y - 2700) / 500 + north * 0.9 + patch - 1.3) * 2);
            // (only a breath of it: the land's corners are too far apart for patches, and it drew mountains all white. The patches
            // are the shader's, FAR.snowM)
            if (snow > 0) LandShade.mix(out, p.snow, Math.min(1, snow) * LandShade.FAR.snowCorner, out);
        }
        return out;
    }

    // The colour of far land from its cover shares (forest, rock, ice, known; 0 to 1). Where swissTLM3D does not reach
    // (known 0, outside Switzerland) the height decides: forest low down, rock high up.
    static farColor(x, z, y, slope, north, shares, out = [0, 0, 0]) {
        const p = LandShade.PALETTE;
        let [forest, rock, ice, known] = shares;
        if (known < 0.5) {
            const guess = 1 - known;
            forest = forest * known + guess * (y < 1750 ? 0.6 : Math.max(0, 0.6 - (y - 1750) / 400));
            rock = rock * known + guess * Math.min(1, Math.max(0, (y - 2100) / 600));
            ice = ice * known + guess * Math.min(1, Math.max(0, (y - 3100) / 400));
        }
        LandShade.grass(x, z, y, out, slope);
        // A forest edge is an edge, not a fade: the share is sharpened before it mixes
        const wood = Math.min(1, Math.max(0, (forest - 0.15) / 0.45));
        LandShade.mix(out, p.forest, wood * wood * (3 - 2 * wood), out);
        LandShade.mix(out, LandShade.noise(x, z, 300, 7) > 0.5 ? p.rock : p.scree, Math.min(1, rock), out);
        LandShade.weather(out, x, z, y, slope * (1 - Math.min(1, forest) * 0.6), north, out);
        // Old ice and firn by late summer: grey-white, not fresh snow
        LandShade.mix(out, p.ice, Math.min(1, ice), out);
        return out;
    }

    // Uniforms every patched material shares; update() writes them once a frame
    static get uniforms() {
        if (!LandShade.shared) {
            LandShade.shared = {
                uHazeColor: { value: new THREE.Color(0.08, 0.13, 0.22) },
                uHaze: { value: new THREE.Vector4() },
                uHazeBaseY: { value: LandShade.HAZE.baseY },
                uHazeOnset: { value: LandShade.HAZE.onset },
                uDrop: { value: LandShade.DROP_PER_M2 },
                uIndirect: { value: LandShade.INDIRECT },
                uLandFloor: { value: LandShade.FLOOR },
                uDetail: { value: 1 }
            };
            LandShade.writeHaze(LandShade.hazeNow());
        }
        return LandShade.shared;
    }

    // The haze of clear alpine air, measured in the owner's photos of the Tremola and the Leventina by
    // `node tools/world/photomatch.mjs haze` (19 photos with a camera that can be trusted; the mean display colour,
    // HSV 0 to 1, hue in degrees). Distant land in the photos:
    //   1 to 3 km   90, 95, 88: the land's own colour still (green, olive, brown; blue only in shade)
    //   3 to 8 km   76, 98, 121: hue 211, saturation 0.37, value 0.47
    //   8 km on     92, 125, 170: hue 214, saturation 0.46, value 0.67
    //   sky 1 to 8% of the picture's height over the skyline: 188, 203, 224: hue 215, saturation 0.16, value 0.88
    // So distant land takes the hue of the sky at the horizon, but deeper: the air in front of a dark slope scatters a
    // saturated mid blue, not the near-white of the sky behind it. `air` is that colour (sRGB, display); the scene
    // fog's colour gives its hue (LandShade.airColor), so the air follows the sky. The share of the air grows as
    // 1 - exp(-tau^onset): tau is the optical depth of the ray, `perM` per metre at `baseY`, thinning with height over
    // `scaleM` (the haze lies in the valleys, but the summit still sees blue ridges). `onset` over 1 keeps the first
    // kilometres clear, as the photos are: with a plain exponential the forest 2 km off was already blue. `most` is
    // the share it never passes, `desat` how much of its own saturation the land loses at the full share (the
    // grade's saturation of 1.08 boosts the land's green too). Before this the tint was a grey-blue that reached 63%
    // at 14 km: land 3 to 8 km off read hue 170 to 180, greener than the sky behind it. The browser probe world-haze
    // (tools/terrain-check.mjs) holds each band to the photos
    static get HAZE() {
        return { perM: 1 / 4400, baseY: 1500, scaleM: 6000, onset: 2, most: 0.94, desat: 0.85, hue: 214 / 360, air: { s: 0.5, v: 0.58 } };
    }

    // The air of the stage in play (WorldLooks.airOf: measured on that stage's own photos), or null for LandShade.HAZE's
    static setAir(air) {
        LandShade.stageAir = air && Number.isFinite(air.s) && Number.isFinite(air.v) ? { s: air.s, v: air.v } : null;
    }

    static writeHaze(h) {
        LandShade.uniforms.uHaze.value.set(h.perM, h.most, h.desat, 1 / h.scaleM);
        LandShade.uniforms.uHazeBaseY.value = h.baseY;
        LandShade.uniforms.uHazeOnset.value = h.onset;
    }
    // The dry-stone courses of a retaining wall (metres): a band of two courses whose split falls between splitMin and
    // splitMax of it (so the courses run 0.18 to 0.36 m high), blocks lengthMin to lengthMax long (real dry-stone
    // blocks, 0.3 to 0.6 m: longer read as brick), the courses wandering wanderM up and down. LandShade.stoneCell is
    // the same pattern in JS
    static get STONE() { return { bandM: 0.54, splitMin: 0.34, splitMax: 0.66, lengthMin: 0.28, lengthMax: 0.62, wanderM: 0.2 }; }

    // The block of the stone pattern at (u metres along the face, y metres up), as the shader draws it: {row, col,
    // courseM, lengthM} (row and col name the block)
    static stoneCell(u, y) {
        const S = LandShade.STONE;
        const hash = LandShade.glslHash;
        const noise = LandShade.glslNoise;
        const yy = y + S.wanderM * (noise(u * 0.9, y * 0.5) - 0.5);
        const band = Math.floor(yy / S.bandM);
        const inBand = yy / S.bandM - band;
        const split = S.splitMin + (S.splitMax - S.splitMin) * hash(band, 5);
        const upper = inBand >= split ? 1 : 0;
        const row = band * 2 + upper;
        const lengthM = S.lengthMin + (S.lengthMax - S.lengthMin) * hash(row, 7);
        const col = Math.floor(u / lengthM + hash(row, 3));
        return { row, col, courseM: S.bandM * (upper ? 1 - split : split), lengthM };
    }

    // The GLSL landHash and landNoise in JS
    static glslHash(x, y) {
        const fr = v => v - Math.floor(v);
        const a = fr(x * 0.1031), b = fr(y * 0.1031), c = a;
        const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
        return fr((a + d + b + d) * (c + d));
    }
    static glslNoise(x, y) {
        const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
        const u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
        const h = LandShade.glslHash;
        const lo = h(i, j) + (h(i + 1, j) - h(i, j)) * u, hi = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * u;
        return lo + (hi - lo) * v;
    }

    // The share of the sky's fill light the land keeps
    static get INDIRECT() { return 0.8; }
    // The least share of its albedo a land face keeps as sky light, however it faces the sun (the near-black share of
    // world-floating's views, LAND_BLACK_SHARE, holds it)
    static get FLOOR() { return 0.25; }

    // The colour of the air for a scene fog colour (linear, out): the fog's hue (the sky at the horizon) at the
    // saturation and value of LandShade.HAZE.air in display terms; a weather look (`weather` 0 to 1: mist, rain,
    // snow) takes the fog's own colour instead, so a mist reads as mist
    static airColor(fog, weather, out = new THREE.Color()) {
        const hsl = {};
        const display = fog.clone().convertLinearToSRGB();
        display.getHSL(hsl);
        const { s, v } = LandShade.stageAir || LandShade.HAZE.air;
        // (a day's horizon is paler and greener than the air in front of a slope: hue 200 there against the photos' 214.
        // The low sun's gold and pink stay the sky's own)
        const h = hsl.h > 0.5 && hsl.h < LandShade.HAZE.hue ? LandShade.HAZE.hue : hsl.h;
        // HSV (h, s, v) to HSL for Color.setHSL
        const l = v * (1 - s / 2);
        const sl = l > 0 && l < 1 ? (v - l) / Math.min(l, 1 - l) : 0;
        out.setHSL(h, sl, l).convertSRGBToLinear();
        return out.lerp(fog, Math.min(1, Math.max(0, weather)));
    }

    // Writes this frame's air colour from the scene fog and the weather's share (WeatherSystem.mix), and gives every
    // material under `group` the haze (LandShade.hazeTree) before it is first drawn. A colour that is not finite (a
    // fault upstream) keeps the last one
    static update(scene, graphics, weather = null, group = null) {
        const u = LandShade.uniforms;
        const fog = scene && scene.fog ? scene.fog.color : null;
        if (fog && Number.isFinite(fog.r + fog.g + fog.b)) {
            const mix = weather && weather.mix ? weather.mix : null;
            const share = mix ? Math.min(1, (mix.rain || 0) + (mix.snow || 0) + (mix.fog || 0)) : 0;
            const air = LandShade.airColor(fog, Number.isFinite(share) ? share : 0, LandShade.air || (LandShade.air = new THREE.Color()));
            u.uHazeColor.value.copy(air);
            // The no-post path mixes fog after the colour is encoded to sRGB (Graphics.render does the same for the fog)
            if (graphics && !graphics.postEnabled) u.uHazeColor.value.convertLinearToSRGB();
        }
        // (what is hidden is not drawn, and takes the haze in the frame that shows it. Every HAZE_WHOLE-th frame all of it)
        if (group) LandShade.hazeTree(group, (LandShade.frames = (LandShade.frames || 0) + 1) % LandShade.HAZE_WHOLE !== 1);
    }
    static get HAZE_WHOLE() { return 30; }

    // The haze in GLSL: the fragment's colour c at view-space position p goes toward the air (LandShade.HAZE). The
    // optical depth of an exponential haze along a ray from the eye (height eyeY) to the fragment (dy higher) over
    // distance d is perM d exp(-(eyeY - baseY) / scaleM) (1 - exp(-k)) / k, k = dy / scaleM
    static get HAZE_GLSL() {
        return `
uniform vec3 uHazeColor;
uniform vec4 uHaze;
uniform float uHazeBaseY;
uniform float uHazeOnset;
vec3 worldHaze(vec3 c, vec3 p) {
    float eyeY = -(viewMatrix[3].xyz * mat3(viewMatrix)).y;
    float k = clamp((p * mat3(viewMatrix)).y * uHaze.w, -20.0, 20.0);
    float shape = abs(k) < 1e-3 ? 1.0 - 0.5 * k : (1.0 - exp(-k)) / k;
    float tau = uHaze.x * length(p) * exp(clamp(-(eyeY - uHazeBaseY) * uHaze.w, -6.0, 6.0)) * shape;
    float t = uHaze.y * (1.0 - exp(-pow(max(tau, 0.0), uHazeOnset)));
    c = mix(c, vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), uHaze.z * t);
    return mix(c, uHazeColor, t);
}`;
    }

    // Adds the haze to a compiling shader: a view-space varying (instancing included) and the mix before the fog
    static injectHaze(shader) {
        Object.assign(shader.uniforms, { uHazeColor: LandShade.uniforms.uHazeColor, uHaze: LandShade.uniforms.uHaze, uHazeBaseY: LandShade.uniforms.uHazeBaseY, uHazeOnset: LandShade.uniforms.uHazeOnset });
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vHazeView;')
            .replace('#include <project_vertex>', '#include <project_vertex>\nvHazeView = mvPosition.xyz;');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>\nvarying vec3 vHazeView;${LandShade.HAZE_GLSL}`)
            .replace('#include <fog_fragment>', 'gl_FragColor.rgb = worldHaze(gl_FragColor.rgb, vHazeView);\n#include <fog_fragment>');
    }

    // Whether a material can take the haze: a built-in material with a fog chunk (not a ShaderMaterial)
    static hazeable(material) {
        return !!material && !material.isShaderMaterial && !material.isRawShaderMaterial && !material.isPointsMaterial && !material.isSpriteMaterial;
    }

    // Gives a world material that is not land the haze, in place, after any patch it already has (a material that
    // LandShade.patch made has it already). Its program key carries the haze
    static haze(material) {
        if (!LandShade.hazeable(material) || material.userData.haze) return material;
        material.userData.haze = true;
        const before = material.onBeforeCompile;
        // The key of the program it compiles to now (three's default is the source of onBeforeCompile), plus the haze
        const key = `${material.customProgramCacheKey()}|haze`;
        material.onBeforeCompile = (shader, renderer) => {
            if (before) before.call(material, shader, renderer);
            LandShade.injectHaze(shader);
        };
        material.customProgramCacheKey = () => key;
        material.needsUpdate = true;
        return material;
    }

    // How a building's walls take the sky (.agent/system/graphics.md, "A house's shaded side"). The land, the rock and
    // the trees are lit by the sky through the hemisphere and the ambient light alone; a model's standard material took
    // the sky's environment map at its full strength on top, so the sky lit a building about twice: the map gave 65 to
    // 85% of a wall's light, and the wall away from the sun was drawn at 66% of itself in the sun (the median, encoded
    // luma; 45% linear) where the owner's photos give about 51% (24% linear). `sky` is the environment map's share on a
    // building, `lift` the colour that gives the wall in the sun its tone back, in the shader so the colours a far level
    // reads stay the model's own (tools/house-light-look.js measures them). At 0.3 and 1.6 the median was 55% by day,
    // but under a dawn sun dark timber and stone fell to a quarter of their sunlit tone, and the critics read it as black
    static get BUILDING() { return { sky: 0.45, lift: 1.45 }; }

    // Lights a standard material as a building's (BUILDING), in place: glass keeps the sky in its reflections
    static building(material) {
        if (!material || !material.isMeshStandardMaterial || material.name === 'glass' || material.userData.building) return material;
        const { sky, lift } = LandShade.BUILDING;
        material.userData.building = true;
        material.envMapIntensity = sky;
        const before = material.onBeforeCompile;
        const key = `${material.customProgramCacheKey()}|building`;
        material.onBeforeCompile = (shader, renderer) => {
            if (before) before.call(material, shader, renderer);
            if (!shader.fragmentShader.includes('#include <color_fragment>')) throw new Error('LandShade.building: no colour chunk to lift');
            shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb *= ${lift.toFixed(4)};`);
        };
        material.customProgramCacheKey = () => key;
        material.needsUpdate = true;
        return material;
    }

    // Every material under a group takes the haze (LandShade.haze); cheap once all have it
    // (`seen`: only what is not hidden)
    static hazeTree(group, seen = false) {
        if (seen && !group.visible) return;
        const m = group.material, all = group.children;
        if (Array.isArray(m)) for (const one of m) LandShade.haze(one);
        else if (m && !m.userData.haze) LandShade.haze(m);
        for (let i = 0; i < all.length; i++) LandShade.hazeTree(all[i], seen);
    }

    // A world copy of a model's parts ([{geometry, material}]) whose materials take the haze: a model's own materials
    // are shared with the legs (SceneAssets.loadModel caches each file), which never take it. One copy per material.
    // `building`: the copies are lit as a building's (LandShade.building)
    static adopt(parts, { building = false } = {}) {
        const all = LandShade.copies || (LandShade.copies = new Map());
        const kind = building ? 'building' : 'plain';
        if (!all.has(kind)) all.set(kind, new Map());
        const copies = all.get(kind);
        return parts.map(part => {
            if (!part.material || Array.isArray(part.material)) return part;
            if (!copies.has(part.material)) {
                const copy = LandShade.haze(part.material.clone());
                copies.set(part.material, building ? LandShade.building(copy) : copy);
            }
            return { ...part, material: copies.get(part.material) };
        });
    }

    // A world copy of a loaded model ({meshes: name -> parts, ...}) for the haze (LandShade.adopt)
    static adoptModel(model, options = {}) {
        return { ...model, meshes: new Map([...model.meshes].map(([name, parts]) => [name, LandShade.adopt(parts, options)])) };
    }

    // Stone drawn as instances (the kerb course under the marker stones: Scenery.kerbPart) is read at each instance's
    // own place in the world, so its courses run on from one piece to the next
    static get INSTANCED() { return '\n#ifdef USE_INSTANCING\nvLandPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\nvLandNormal = mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal;\n#endif'; }

    // The tiles drawn are a window round the bike; past its edge the far land (far.bin, Horizon) is drawn, a 100 m
    // grid with colours and normals of its own. Within EDGE_M of a tile edge with no drawn tile beyond it a tile takes
    // the far land's colour and normal, all of them at the edge, so the window's edge is no line of a new tone across
    // a hillside. The tiles drawn are a map over the data's tiles (setEdge, `drawn`); a tile with no drawn neighbour on
    // a side, or at a corner, meets the far land there
    static get EDGE_M() { return 192; }

    static get edgeUniforms() {
        if (!LandShade.edgeShared) {
            const blank = () => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType); t.needsUpdate = true; return t; };
            LandShade.edgeShared = {
                tEdgeColour: { value: blank() },
                tEdgeNormal: { value: blank() },
                tEdgeTiles: { value: blank() },
                uEdgeFar: { value: new THREE.Vector4(0, 0, 1, 1) },
                uEdgeFarN: { value: new THREE.Vector2(1, 1) },
                uEdgeTiles: { value: new THREE.Vector4(0, 0, 1, 1) },
                uEdgeM: { value: 0 }
            };
        }
        return LandShade.edgeShared;
    }

    // The far grid's textures (Horizon.edgeTextures) and the map of the tiles drawn: {texture, tx0, tz0, nx, nz}, a
    // byte per tile (255 drawn). Without a far grid the edge is off
    static setEdge(far, drawn) {
        const u = LandShade.edgeUniforms;
        if (!far || !drawn) { u.uEdgeM.value = 0; return; }
        u.tEdgeColour.value = far.colour;
        u.tEdgeNormal.value = far.normal;
        u.uEdgeFar.value.set(far.box[0], far.box[1], far.box[2], far.box[3]);
        u.uEdgeFarN.value.set(far.nx, far.nz);
        u.tEdgeTiles.value = drawn.texture;
        u.uEdgeTiles.value.set(drawn.tx0, drawn.tz0, drawn.nx, drawn.nz);
        u.uEdgeM.value = LandShade.EDGE_M;
    }

    static get EDGE_COMMON() {
        const m = typeof WorldData !== 'undefined' ? WorldData.TILE_M : 512;
        const f = v => (Number.isInteger(v) ? `${v}.0` : `${v}`);
        return `
uniform sampler2D tEdgeColour;
uniform sampler2D tEdgeNormal;
uniform sampler2D tEdgeTiles;
uniform vec4 uEdgeFar;
uniform vec2 uEdgeFarN;
uniform vec4 uEdgeTiles;
uniform float uEdgeM;
float edgeDrawn(vec2 t) {
    vec2 uv = (t - uEdgeTiles.xy + 0.5) / uEdgeTiles.zw;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
    return texture2D(tEdgeTiles, uv).r;
}
// 1 at a tile edge with no drawn tile past it, 0 from EDGE_M in. A neighbour is looked up only within EDGE_M of its
// edge: further in it changes nothing, and most of a tile is further in than that from most of its eight
float edgeShare(vec2 xz) {
    if (uEdgeM <= 0.0) return 0.0;
    vec2 t = floor(xz / ${f(m)});
    vec2 a = xz - t * ${f(m)}, b = ${f(m)} - a;
    float d = 1e9;
    if (a.x < uEdgeM && edgeDrawn(t + vec2(-1.0, 0.0)) < 0.5) d = min(d, a.x);
    if (b.x < uEdgeM && edgeDrawn(t + vec2(1.0, 0.0)) < 0.5) d = min(d, b.x);
    if (a.y < uEdgeM && edgeDrawn(t + vec2(0.0, -1.0)) < 0.5) d = min(d, a.y);
    if (b.y < uEdgeM && edgeDrawn(t + vec2(0.0, 1.0)) < 0.5) d = min(d, b.y);
    if (a.x < uEdgeM && a.y < uEdgeM && edgeDrawn(t + vec2(-1.0, -1.0)) < 0.5) d = min(d, length(a));
    if (b.x < uEdgeM && a.y < uEdgeM && edgeDrawn(t + vec2(1.0, -1.0)) < 0.5) d = min(d, length(vec2(b.x, a.y)));
    if (a.x < uEdgeM && b.y < uEdgeM && edgeDrawn(t + vec2(-1.0, 1.0)) < 0.5) d = min(d, length(vec2(a.x, b.y)));
    if (b.x < uEdgeM && b.y < uEdgeM && edgeDrawn(t + vec2(1.0, 1.0)) < 0.5) d = min(d, length(b));
    return 1.0 - smoothstep(0.0, uEdgeM, d);
}
vec2 edgeUv(vec2 xz) {
    return ((xz - uEdgeFar.xy) / (uEdgeFar.zw - uEdgeFar.xy) * (uEdgeFarN - 1.0) + 0.5) / uEdgeFarN;
}`;
    }

    // (before the detail's grain, which the far land takes too)
    static get EDGE_COLOUR() {
        return `
float edgeAt = edgeShare(vLandPos.xz);
vec2 edgeAtUv = edgeUv(vLandPos.xz);
if (edgeAt > 0.0) {
    vec4 edgeC = texture2D(tEdgeColour, edgeAtUv);
    // (sRGB as the far grid was built; Graphics.fixColorSpaces decodes the far mesh's own the same way)
    vec3 edgeLin = mix(edgeC.rgb / 12.92, pow((edgeC.rgb + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), edgeC.rgb));
    if (edgeC.a > 0.99) diffuseColor.rgb = mix(diffuseColor.rgb, edgeLin, edgeAt);
    else edgeAt = 0.0;
}`;
    }

    static get EDGE_NORMAL() {
        return `
if (edgeAt > 0.0) {
    vec3 farN = texture2D(tEdgeNormal, edgeAtUv).xyz * 2.0 - 1.0;
    normal = normalize(mix(normal, normalize((viewMatrix * vec4(farN, 0.0)).xyz), edgeAt));
    nonPerturbedNormal = normal;
}`;
    }

    // The detail of land far off: rock, scree and hummocks whose size grows with the distance, so a hill has something to
    // see at 1 km and at 10 km and none of it shimmers. Past the near noise the land had one pattern 170 m wide, and every
    // mountain read as a blur. From `fromM` metres off, whole at `fullM`; the smallest pattern is `share` of the distance
    // (about 3 pixels of a screen 900 high), and it tilts the light by `tilt`, more on a steep slope.
    // Where the land is a wood, crowns of `crownM` metres, or of `crownPx` of the distance where that is more, tilted by `crownTilt`,
    // coming in over `woodM`; alder scrub (TerrainMesh.scrubShares) has crowns of `bushM` over `scrubM`, of the tone `scrub`; and nearer, over `floorM`, the dark floor of a wood between the modelled trees
    static get FAR() { return { fromM: 250, fullM: 1100, share: 0.003, leastM: 2, tilt: 0.12, tiltSteep: 0.34, cliff: [0.34, 0.58], sheer: [0.5, 0.64], snowM: [2700, 3700], snowLie: [0.6, 0.42], snowCorner: 0.2, ribM: [1700, 2400], crownM: 6, crownPx: 0.0065, crownTilt: 0.35, woodM: [350, 900], floorM: [50, 220], bushM: 3.2, scrubM: [30, 120], scrub: [0.031, 0.049, 0.026] }; }
    static get FAR_GLSL() {
        const F = LandShade.FAR, f = v => (Number.isInteger(v) ? `${v}.0` : `${v}`);
        return `
// The noise with its slope: (value, d/dx, d/dy)
vec3 landNoiseSlope(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
    float a = landHash(i), b = landHash(i + vec2(1.0, 0.0)), c = landHash(i + vec2(0.0, 1.0)), d = landHash(i + vec2(1.0, 1.0));
    return vec3(mix(mix(a, b, u.x), mix(c, d, u.x), u.y), du * vec2(mix(b - a, d - c, u.y), mix(c - a, d - b, u.x)));
}
// All sizes together, and the broad ones alone: (all, broad, tilt). A step is three times the size of the last, each a
// little weaker than the one under it, the finest coming in with the distance. Each is turned against the last and bent
// by the slope of the one above it. One or two sizes alone are blots, and a hillside of blots read as camouflage.
// Read from above alone: with the height in it as well the pattern stood still down some slopes, which it ran down as streaks
vec4 landFar(vec3 at, float dist) {
    float step3 = log2(max(1.0, dist * ${f(F.share)} / ${f(F.leastM)})) / 1.58496;
    float size = ${f(F.leastM)} * pow(3.0, floor(step3)), way = fract(step3);
    mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
    vec3 d = landNoiseSlope(turn * at.xz / (size * 27.0));
    vec3 c = landNoiseSlope(at.xz / (size * 9.0) + d.yz * 0.9);
    vec3 b = landNoiseSlope(turn * at.xz / (size * 3.0) + c.yz * 0.8);
    vec3 a = landNoiseSlope(at.xz / size + b.yz * 0.7);
    vec3 fine = a * (0.36 * (1.0 - way)) + b * mix(0.29, 0.36, way) + c * mix(0.21, 0.29, way) + d * mix(0.14, 0.21, way) + vec3(0.07 * way, 0.0, 0.0), broad = mix(c, d, way);
    return vec4(fine.x, broad.x, fine.yz + broad.yz * 0.4);
}
// The crowns of a wood seen from above, one to a cell of size metres: (how high in the crown, 0 in the gaps, its own
// tone, its slope). One point to a cell and no search of the cells beside it: a crown stays inside its own cell
// rag (-0.5 to 0.5) pushes the crown's edge in and out: a round edge on every crown is a hill of pebbles
vec4 landCrown(vec2 p, float size, mat2 turn, float rag) {
    p = turn * p / size;
    vec2 i = floor(p), from = fract(p) - 0.5 - 0.42 * (vec2(landHash(i), landHash(i + 17.3)) - 0.5);
    float own = landHash(i + 5.7), wide = 0.2 + 0.3 * own * own, d = max(0.0, length(from) / wide + rag);
    float high = max(0.0, 1.0 - d * d) * (0.5 + 0.5 * own);
    return vec4(high, own, high > 0.0 ? (from / wide) * turn * -2.0 : vec2(0.0));
}
// Three layers of them, each turned and of its own size, the highest crown over the rest: one layer alone is a grid
// (bent by a broad noise, so no row of cells is left to see, and each crown broken into boughs of a quarter its size)
vec4 landCrowns(vec2 p, float size) {
    vec3 bend = landNoiseSlope(p / (size * 2.3)), bough = landNoiseSlope(p / (size * 0.24) + 5.3);
    vec2 q = p + bend.yz * size * 0.55;
    float rag = (bough.x - 0.5) * 1.1;
    vec4 a = landCrown(q, size, mat2(0.8, 0.6, -0.6, 0.8), rag), b = landCrown(q + 31.7, size * 1.31, mat2(0.92, -0.39, 0.39, 0.92), rag), c = landCrown(q + 77.1, size * 0.71, mat2(0.28, 0.96, -0.96, 0.28), rag);
    a = b.x > a.x ? b : a;
    a = c.x > a.x ? c : a;
    return vec4(a.x * (0.72 + 0.56 * bough.x), a.y, a.zw * 0.75 - bough.yz * 0.5);
}
// The crowns at a distance: of a size that holds ${f(F.crownPx)} of the distance, doubled a step at a time, two steps mixed
vec4 landWood(vec2 p, float dist, float least) {
    float step2 = log2(max(1.0, dist * ${f(F.crownPx)} / least)), size = least * pow(2.0, floor(step2));
    float way = smoothstep(0.3, 0.7, fract(step2));
    // (each is read only where it shows: over the most of a wood one of them does)
    if (way <= 0.0) return landCrowns(p, size);
    if (way >= 1.0) return landCrowns(p, size * 2.0);
    return mix(landCrowns(p, size), landCrowns(p, size * 2.0), way);
}`;
    }

    // Patches a built-in material (Lambert or Standard) in place; `curvature` for far meshes, `detail` for the tiles,
    // `floor` scales the sky's floor (a structure's underside sees the light the land and the sky throw back)
    // `edge` for the tiles: where a tile meets the far land at the window's edge it takes the far land's colour and
    // normal (LandShade.EDGE_M, LandShade.setEdge)
    // The bases of the retaining wall styles (StructureStyles.WALLS) in GLSL: wallBase(style, down, u, y, near) gives
    // the albedo of the base and how much of it shows (0 above it, and on a wall with none). `down` metres down from
    // the wall's top, `u` metres along it, `y` the height
    static get WALL_GLSL() {
        const f = v => (Number.isInteger(v) ? `${v}.0` : `${v}`);
        const W = typeof StructureStyles !== 'undefined' ? StructureStyles.WALLS : { masonry: { base: null, grow: 1.6 } };
        const R = typeof StructureStyles !== 'undefined' ? StructureStyles.WALL_RULE : { masonryM: 2.2 };
        const kinds = { rubble: 1, gabion: 2, faced: 3 };
        const list = Object.values(W);
        const pick = (field, map) => list.map((w, i) => `if (style < ${f(i + 0.5)}) return ${f(map(w[field]))};`).join(' ');
        return `
float wallStyleGrow(float style) { ${pick('grow', v => v)} return 1.0; }
float wallStyleBase(float style) { ${pick('base', v => kinds[v] || 0)} return 0.0; }
// The nearest and second nearest of a jittered grid's points to p: (distance, second distance, cell hash)
// (and the way to the nearest: \`wallTo\`, a stone's slope off its middle)
vec2 wallTo = vec2(0.0);
// The base's surface: its joint's metres, and 1 where it is cast
float wallJoint = 1.0;
float wallCast = 0.0;
float wallId = 0.0;
vec3 wallCells(vec2 p) {
    vec2 i = floor(p), fp = fract(p);
    float d1 = 8.0, d2 = 8.0, id = 0.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
        vec2 g = vec2(float(x), float(y));
        vec2 o = vec2(landHash(i + g), landHash(i + g + 19.7)) * 0.8 + 0.1;
        float d = length(g + o - fp);
        if (d < d1) { d2 = d1; d1 = d; id = landHash(i + g + 3.3); wallTo = fp - g - o; } else if (d < d2) d2 = d;
    }
    wallId = id;
    return vec3(d1, d2, id);
}
vec4 wallBase(float style, float down, float u, float y, float near) {
    float kind = wallStyleBase(style);
    float from = ${f(R.masonryM)};
    if (kind < 0.5 || down < from - 0.06) return vec4(0.0);
    // (the course line between the masonry and the base: a dark ledge)
    float ledge = 1.0 - smoothstep(0.02, 0.07, abs(down - from));
    vec3 c;
    if (kind < 1.5) {
        // Rubble: big rough blocks, 0.7 to 1.3 m, deep dark joints, each its own tone
        vec3 cell = wallCells(vec2(u, y) / vec2(1.05, 0.75));
        float joint = cell.y - cell.x;
        wallJoint = joint * 0.45;
        float tone = 0.62 + 0.42 * cell.z + 0.15 * (landNoise(vec2(u, y) * 4.0) - 0.5);
        c = vec3(tone * 1.03, tone, tone * 0.95) * mix(0.38, 1.0, smoothstep(0.02, 0.12, joint) * near + 1.0 - near);
        c *= 0.9 + 0.2 * landNoise(vec2(u, y) * 1.3);
    } else if (kind < 2.5) {
        // Gabions: baskets of a metre's course (each stepped back, its top shaded by the one over it), two metres
        // long, small stones packed in behind a galvanised diamond mesh
        float course = floor((down - from) / 1.0);
        float inCourse = fract((down - from) / 1.0);
        float bu = u / 2.0 + 0.5 * mod(course, 2.0);
        float edge = min(min(fract(bu), 1.0 - fract(bu)) * 2.0, min(inCourse, 1.0 - inCourse));
        vec3 cell = wallCells(vec2(u, y) / 0.3);
        wallJoint = (cell.y - cell.x) * 0.15;
        float tone = 0.55 + 0.45 * cell.z;
        c = vec3(tone * 1.02, tone, tone * 0.96) * mix(0.3, 1.0, smoothstep(0.01, 0.12, cell.y - cell.x) * near + 1.0 - near);
        float m1 = abs(fract((u + y) / 0.1) - 0.5), m2 = abs(fract((u - y) / 0.1) - 0.5);
        float wire = (1.0 - smoothstep(0.03, 0.07, min(m1, m2))) * near;
        c = mix(c, vec3(0.62, 0.63, 0.64), wire * 0.55);
        c *= mix(0.55, 1.0, smoothstep(0.0, 0.05, edge));
        c *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.18, inCourse));
    } else {
        // Faced concrete: a plain pour with a stone facing pattern pressed in, weep holes every 2 m in rows, a
        // stain under each
        wallCast = 1.0;
        c = vec3(0.86, 0.85, 0.82) * (0.88 + 0.2 * landNoise(vec2(u, y) * 0.6));
        vec2 hole = vec2(fract(u / 2.0) - 0.5, fract((down - from - 0.6) / 1.6) - 0.5) * vec2(2.0, 1.6);
        float pipe = 1.0 - smoothstep(0.045, 0.06, length(hole));
        float stain = (1.0 - smoothstep(0.04, 0.12, abs(hole.x))) * step(hole.y, 0.0) * smoothstep(-0.8, 0.0, hole.y);
        c *= (1.0 - 0.75 * pipe) * (1.0 - 0.3 * stain * near);
        c *= mix(1.0, 0.9, (1.0 - smoothstep(0.004, 0.012, abs(fract(y / 0.3) - 0.5) * 0.3)) * near);
    }
    c *= 1.0 - 0.5 * ledge;
    return vec4(c, 1.0);
}`;
    }

    // The light a paved surface's shade takes from the sky, in GLSL: lit by the land and the clouds as well, it is greyer than
    // the clear sky's own blue (four times as blue as red: a shadow on asphalt was navy). `share` how much of the surface is
    // paved. One rule for the road, the junctions, the car parks and the towns' yards, or they part in the shade
    static pavedShade(share = '1.0') {
        return `reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, vec3(dot(reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722))), 0.6 * ${share});`;
    }

    // (and its sheen: the rougher it is the wider the view it mirrors, the land and the haze over it with the sky; a wet one
    // keeps more of the sky)
    static get PAVED_SHEEN() {
        return 'reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, vec3(dot(reflectedLight.indirectSpecular, vec3(0.2126, 0.7152, 0.0722))), mix(0.35, 0.85, smoothstep(0.25, 0.7, roughnessFactor)));';
    }

    static patch(material, { curvature = false, detail = false, stone = false, floor = 1, edge = false, town = edge, paved = false, weathered = false } = {}) {
        if (material.userData.landShade) return material;
        const S = LandShade.STONE;
        const f = v => (Number.isInteger(v) ? `${v}.0` : `${v}`);
        // (a wall's steel rail, drawn on its panel: StructureShade.RAIL_WALL)
        const R = typeof StructureShade !== 'undefined' ? StructureShade.RAIL_WALL : { top: 0.76, mid: 0.4, postM: 2 };
        if (detail && (edge || town)) material.extensions = { ...material.extensions, derivatives: true };
        material.userData.landShade = true;
        material.userData.haze = true;
        const shared = LandShade.uniforms;
        // three retains a failed program. Retry once without the optional layers if a driver rejects it.
        // A distinct define keeps the replacement out of the failed program's cache entry.
        if (detail) material.onBeforeRender = renderer => {
            const program = renderer.properties.get(material).currentProgram;
            if (program?.diagnostics?.runnable !== false || material.defines?.LAND_SIMPLE) return;
            console.warn('Land shader unavailable, using the basic terrain texture', program.diagnostics.programLog);
            material.defines = { ...material.defines, LAND_SIMPLE: 1 };
            material.needsUpdate = true;
        };
        material.onBeforeCompile = (shader, renderer) => {
            Object.assign(shader.uniforms, shared);
            if (stone) Stonework.bind(shader);
            // (the gravel stands beside the road: js/world/stands.js)
            const stands = detail && typeof Stands !== 'undefined';
            if (stands) Object.assign(shader.uniforms, Stands.shared);
            if (edge) Object.assign(shader.uniforms, LandShade.edgeUniforms);
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', `#include <common>\nuniform float uDrop;\nvarying vec3 vLandPos;${stone ? '\nvarying vec3 vLandNormal;\nattribute vec2 wallFace;\nvarying vec2 vWallFace;' : ''}`)
                .replace('#include <begin_vertex>', curvature
                    ? `#include <begin_vertex>\n{ vec3 eye = -(viewMatrix[3].xyz * mat3(viewMatrix)); vec2 d = (modelMatrix * vec4(transformed, 1.0)).xz - eye.xz; transformed.y -= dot(d, d) * uDrop; }`
                    : '#include <begin_vertex>')
                .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\nvLandPos = (modelMatrix * vec4(transformed, 1.0)).xyz;${stone ? '\nvLandNormal = mat3(modelMatrix) * objectNormal;\nvWallFace = wallFace;' : ''}${stone ? LandShade.INSTANCED : ''}`);
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', `#include <common>
uniform float uIndirect;
uniform float uLandFloor;
uniform float uDetail;
varying vec3 vLandPos;
${stone ? 'varying vec3 vLandNormal;\nvarying vec2 vWallFace;' : ''}
float landHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float landNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(landHash(i), landHash(i + vec2(1.0, 0.0)), u.x), mix(landHash(i + vec2(0.0, 1.0)), landHash(i + vec2(1.0, 1.0)), u.x), u.y);
}${detail ? '' : `
// A steel railing on its flat panel (the walls' and the decks'), as on the Susten: two round tubes and flat dark posts.
// h and u: metres up and along, pix: a pixel's metres (a tube is never thinner than one). x: the way across the
// tube (-1 to 1), which turns its normal; z: the tone; w: 1 on the steel, 0 where the panel is cut away
vec4 steel = vec4(0.0);
vec4 steelRail(float h, float u, float top, float mid, float postM, vec2 pix) {
    float wide = 0.55 * pix.y, a = (h - top) / max(0.032, wide), b = (h - mid) / max(0.026, wide);
    if (abs(a) < 1.0) return vec4(a, 0.0, 1.1, 1.0);
    if (abs(b) < 1.0) return vec4(b, 0.0, 1.1, 1.0);
    float post = abs(fract(u / postM + 0.5) - 0.5) * postM;
    return vec4(0.0, 0.0, 0.42, h < top && post < max(0.03, 0.55 * pix.x) ? 1.0 : 0.0);
}${stone ? Stonework.GLSL : ''}`}${detail ? `
float landFine(vec2 p) { return landNoise(p * 0.45) * 0.4 + landNoise(p * 0.11) * 0.35 + landNoise(p * 0.029) * 0.25; }${LandShade.FAR_GLSL}` : ''}${stands ? Stands.GLSL : ''}${edge ? LandShade.EDGE_COMMON : ''}${stone ? LandShade.WALL_GLSL : ''}`)
                .replace('#include <color_fragment>', detail ? `#include <color_fragment>
vec2 landTilt = vec2(0.0);${stands ? '\nvec4 landStand = vec4(0.0);\nvec2 standTilt = vec2(0.0);' : ''}
{
    float dist = length(vViewPosition);
    // Tufts and stones close by, then patches, then the lie of the land; each fades before it would shimmer
    // (and is read only where it has not faded: noise is most of the work here)
    float tuft = dist < 90.0 ? landNoise(vLandPos.xz * 1.3) * (1.0 - smoothstep(15.0, 90.0, dist)) : 0.0;
    float fine = dist < 1400.0 ? landFine(vLandPos.xz) : 0.0;
    vec3 landUp = normalize((vec4(vNormal, 0.0) * viewMatrix).xyz);
    // A cliff is read from the side it faces: from above its pattern was drawn out down it, a wall of upright stripes.
    // The rock lies in beds, with ledges between them and the dark of running water down them
    float side = smoothstep(0.16, 0.36, 1.0 - abs(landUp.y)) * uDetail;
    if (side > 0.0 && dist < 1400.0) fine = mix(fine, landFine(vec2(abs(landUp.x) > abs(landUp.z) ? vLandPos.z : vLandPos.x, vLandPos.y)), side);
    float cliff = smoothstep(${f(LandShade.FAR.cliff[0])}, ${f(LandShade.FAR.cliff[1])}, 1.0 - abs(landUp.y)) * uDetail;
    if (cliff > 0.0) {
        float run = abs(landUp.x) > abs(landUp.z) ? vLandPos.z : vLandPos.x;
        tuft *= 1.0 - cliff;
        float bed = landNoise(vec2(run * 0.006, vLandPos.y * 0.055)) * 0.6 + landNoise(vec2(run * 0.02 + 3.0, vLandPos.y * 0.17)) * 0.4;
        float wet = landNoise(vec2(run * 0.045 + 11.0, vLandPos.y * 0.005));
        diffuseColor.rgb *= mix(1.0, (0.62 + 0.76 * bed) * (0.8 + 0.4 * wet), cliff);
    }
    // No grass holds on a face cut for a road. It lies between two nodes of gentle land at its head and its foot, and has
    // their colour and their normal: a smooth brown sheet that the blocks of the crag stood apart on. The face itself is
    // steep (read off the surface as drawn, and only near, where a cell is many pixels)
    vec3 faceUp = (vec4(cross(dFdx(vViewPosition), dFdy(vViewPosition)), 0.0) * viewMatrix).xyz;
    float cut = smoothstep(0.42, 0.54, 1.0 - abs(faceUp.y) / max(1e-9, length(faceUp))) * (1.0 - smoothstep(160.0, 320.0, dist)) * smoothstep(1.25, 1.75, vColor.r / max(0.002, vColor.b)) * uDetail;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.05, 1.0, 0.93) * (dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2)) * 1.1 + 0.035), 0.9 * cut);
    float broad = landNoise(vLandPos.xz * 0.006);
    float near = 1.0 - smoothstep(120.0, 1400.0, dist);
    diffuseColor.rgb *= mix(1.0, 0.5 + 1.0 * fine, near * uDetail) * (0.86 + 0.28 * broad) * (1.0 + (tuft - 0.5) * 0.5 * uDetail);${stands ? `
    if (uStands > 0.5 && dist < 1500.0) {
        landStand = standShare(vLandPos.xz);
        if (landStand.w > 0.0) {
            landStand = standGround(landStand, vLandPos.xz, dist, standTilt);
            diffuseColor.rgb = mix(diffuseColor.rgb, landStand.rgb, landStand.w);
        }
    }` : ''}
    float farShare = smoothstep(${f(LandShade.FAR.fromM)}, ${f(LandShade.FAR.fullM)}, dist) * uDetail;
    // A wood is told by its colour, dark and green (LandShade.PALETTE.forest). Its floor between the modelled trees, which
    // stand thinner than a wood does, was one bright green: it is dark, with litter and scrub on it
    float wood = dist > ${f(LandShade.FAR.floorM[0])} ? smoothstep(1.35, 1.7, vColor.g / max(0.002, vColor.r)) * (1.0 - smoothstep(0.05, 0.085, dot(vColor.rgb, vec3(0.3, 0.5, 0.2)))) * uDetail : 0.0;
    if (wood > 0.0) {
        float litter = landNoise(vLandPos.xz * 0.23);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * mix(vec3(0.78, 0.55, 0.62), vec3(1.0, 0.72, 0.7), litter), wood * smoothstep(${f(LandShade.FAR.floorM[0])}, ${f(LandShade.FAR.floorM[1])}, dist));
        wood *= smoothstep(${f(LandShade.FAR.woodM[0])}, ${f(LandShade.FAR.woodM[1])}, dist);
    }
    if (farShare > 0.0) {
        vec3 up = landUp;
        vec4 rough = landFar(vLandPos, dist);
        float steep = smoothstep(0.12, 0.42, 1.0 - abs(up.y));
        // A steep face is read from the side it faces as well: from above alone the pattern is drawn out down it
        float upright = smoothstep(0.2, 0.45, 1.0 - abs(up.y));
        if (upright > 0.0) {
            bool east = abs(up.x) > abs(up.z);
            // (ribs and gullies: twice as tall as they are wide)
            float along = east ? vLandPos.z : vLandPos.x;
            vec4 across = landFar(vec3(along, 0.0, vLandPos.y * 0.5), dist);
            rough = mix(rough, vec4(across.xy, east ? vec2(0.0, across.z) : vec2(across.z, 0.0)), upright);
        }
        // Bare rock breaks out of a steep slope in patches; between them the slope's own colour, lighter and darker
        // (more of it the higher the slope, on gentler ground and cut sharper from the grass: over the last woods the hills
        // are more rock than turf, in ribs and islands, as from the Susten and the Furka)
        float high = smoothstep(${f(LandShade.FAR.ribM[0])}, ${f(LandShade.FAR.ribM[1])}, vLandPos.y + (rough.y - 0.5) * 500.0);
        float bare = smoothstep(0.2 - 0.07 * high, 0.46 - 0.14 * high, 1.0 - abs(up.y)) * smoothstep(0.47 - 0.03 * high, 0.56 - 0.06 * high, rough.x * 0.7 + rough.y * 0.3);
        float tone = dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2));
        // (scrub, stones and hollows. No step in it: a step draws the noise's own outlines, and those are spots)
        float speck = rough.x - 0.5;
        // (where the noise crosses its middle is a line: the cracks between the ribs)
        vec3 rock = mix(vec3(1.04, 1.0, 0.95) * (tone * 0.55 + 0.085), vec3(0.137, 0.135, 0.129), high * 0.8) * (0.84 + 1.3 * speck + 0.3 * smoothstep(0.0, 0.12, abs(speck)));
        vec3 land = diffuseColor.rgb * (0.97 + 1.5 * speck) * (1.0 + vec3(0.25, 0.0, 0.05) * speck);
        bare *= 1.0 - 0.75 * wood;
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(land, rock, bare * (0.75 + 0.17 * high)), farShare);
        // Late summer's snow on the high peaks: patches with an edge, in the gullies and on the ledges and gone from the
        // walls, few at first and wider with height, lower on the side away from the sun; the rock between them stays dark
        float snowAt = vLandPos.y - landUp.z * 200.0;
        if (snowAt > ${f(LandShade.FAR.snowM[0])}) {
            float lie = rough.x * 0.45 + rough.y * 0.55 - 0.3 * smoothstep(0.3, 0.75, 1.0 - abs(landUp.y));
            float line = mix(${f(LandShade.FAR.snowLie[0])}, ${f(LandShade.FAR.snowLie[1])}, smoothstep(${f(LandShade.FAR.snowM[0])}, ${f(LandShade.FAR.snowM[1])}, snowAt));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.79, 0.87), smoothstep(line - 0.025, line + 0.025, lie) * 0.92 * farShare);
        }
        landTilt = rough.zw * mix(${f(LandShade.FAR.tilt)}, ${f(LandShade.FAR.tiltSteep)}, steep) * farShare;
    }
    if (wood > 0.0) {
        // (a glade here and there)
        float glade = landNoise(vLandPos.xz * 0.011);
        wood *= smoothstep(0.24, 0.36, glade);
        vec4 crown = landWood(vLandPos.xz, dist, ${f(LandShade.FAR.crownM)});
        diffuseColor.rgb = mix(diffuseColor.rgb, vColor.rgb * vec3(1.0, 0.86, 0.9) * (0.38 + (0.9 + 0.5 * crown.y) * crown.x) * (0.7 + 0.7 * glade), wood);
        landTilt = mix(landTilt, crown.zw * ${f(LandShade.FAR.crownTilt)}, wood);
    }
    // A wall hundreds of metres high, as over Lauterbrunnen: the water that runs down it has drawn it out into tall streaks,
    // near black where it is wet and pale where it is dry, with the rust of fresh breaks between them, and a ledge now and
    // then that holds some green. By the land's own normal, which no cut for a road has (they lie between two nodes of it)
    float sheer = smoothstep(${f(LandShade.FAR.sheer[0])}, ${f(LandShade.FAR.sheer[1])}, 1.0 - abs(landUp.y)) * uDetail * (1.0 - wood) * (1.0 - smoothstep(2200.0, 2800.0, vLandPos.y));
    if (sheer > 0.0) {
        bool east = abs(landUp.x) > abs(landUp.z);
        float h = vLandPos.y, along = east ? vLandPos.z : vLandPos.x;
        // (each streak bends a little on its way down)
        along += (landNoise(vec2(along * 0.021, h * 0.014)) - 0.5) * 22.0 + (landNoise(vec2(along * 0.09 + 5.0, h * 0.05)) - 0.5) * 5.0;
        // Ribs and gullies, which also turn the light; streaks of some metres; runnels of half a metre, gone before they shimmer
        vec3 rib = landNoiseSlope(vec2(along * 0.055, h * 0.009));
        float streak = landNoise(vec2(along * 0.15 + 9.0, h * 0.008)), runnel = dist < 900.0 ? mix(landNoise(vec2(along * 0.62, h * 0.03)), 0.5, smoothstep(350.0, 900.0, dist)) : 0.5;
        float grain = dist < 700.0 ? mix(landNoise(vec2(along * 0.9 + 3.0, h * 0.5)), 0.5, smoothstep(200.0, 700.0, dist)) : 0.5;
        float wetAt = smoothstep(0.42, 0.72, streak * 0.5 + runnel * 0.26 + rib.x * 0.24 + 0.1 * (landNoise(vec2(along * 0.013, h * 0.011)) - 0.5));
        float rust = smoothstep(0.52, 0.76, landNoise(vec2(along * 0.045 + 31.0, h * 0.019)) * 0.7 + landNoise(vec2(along * 0.17, h * 0.07)) * 0.3);
        vec3 face = mix(vec3(0.15, 0.147, 0.142), vec3(0.2, 0.158, 0.112), rust * 0.8);
        // (broken rock between the streaks: bulges of ten metres and blocks of two, lit from above)
        float bulge = landNoise(vec2(along * 0.07 + 17.0, h * 0.11)) * 0.6 + landNoise(vec2(along * 0.24, h * 0.33 + 4.0)) * 0.4;
        face *= 0.45 + 0.5 * rib.x + 0.3 * (runnel - 0.5) + 0.5 * (grain - 0.5) + 0.62 * bulge;
        face = mix(face, vec3(0.036, 0.038, 0.043), wetAt * 0.84);
        // (the beds come through across the streaks, and a ledge holds turf and bushes)
        float ledge = landNoise(vec2(along * 0.012 + 3.0, h * 0.065 + 0.6 * rib.x));
        face *= 0.86 + 0.28 * ledge;
        float green = smoothstep(0.74, 0.84, ledge) * smoothstep(0.42, 0.62, landNoise(vec2(along * 0.16, h * 0.3)));
        face = mix(face, vec3(0.06, 0.082, 0.03), 0.85 * green);
        // (near, the ground's own rock keeps its say)
        diffuseColor.rgb = mix(diffuseColor.rgb, face, sheer * mix(0.55, 0.94, smoothstep(40.0, 200.0, dist)));
        float lean = rib.y * 0.5 * sheer;
        landTilt = landTilt * (1.0 - 0.6 * sheer) + (east ? vec2(0.0, lean) : vec2(lean, 0.0));
    }
    #ifdef LAND_SCRUB
    // Alder scrub: closed bushes with a gap of grass here and there, its edge ragged
    float scrub = max(0.0, vClump - 1.0) * uDetail;
    if (scrub > 0.0) {
        scrub = smoothstep(0.3, 0.55, scrub + (landNoise(vLandPos.xz * 0.07) - 0.5) * 0.5) * smoothstep(0.22, 0.34, landNoise(vLandPos.xz * 0.021 + 9.0)) * smoothstep(${f(LandShade.FAR.scrubM[0])}, ${f(LandShade.FAR.scrubM[1])}, dist);
        if (scrub > 0.0) {
            vec4 bush = landWood(vLandPos.xz + 13.0, dist, ${f(LandShade.FAR.bushM)});
            // (thickets some metres across, some dark and blue, some pale and yellow: bushes all alike are a sheet of one pattern)
            float thicket = landNoise(vLandPos.xz * 0.11 + 4.0), hill = landNoise(vLandPos.xz * 0.013);
            scrub *= 0.3 + 0.7 * smoothstep(0.22, 0.5, thicket * 0.8 + bush.x * 0.35);
            // Leaves: a grain that is gone before it is finer than a pixel
            float leaf = dist < 420.0 ? (landNoise(vLandPos.xz * 2.6) - 0.5) * (1.0 - smoothstep(120.0, 420.0, dist)) : 0.0;
            vec3 tone = mix(vColor.rgb * 0.8, vec3(${LandShade.FAR.scrub.join(', ')}), 0.7);
            diffuseColor.rgb = mix(diffuseColor.rgb, tone * mix(vec3(0.9, 0.94, 1.0), vec3(1.34, 1.05, 0.95), clamp(bush.y * 0.6 + thicket * 0.9 - 0.3, 0.0, 1.0)) * (0.52 + (0.66 + 0.4 * bush.y) * bush.x) * (0.6 + 0.45 * thicket + 0.5 * hill) * (1.0 + 0.8 * leaf), scrub);
            landTilt = mix(landTilt, bush.zw * ${f(LandShade.FAR.crownTilt)}, scrub);
        }
    }
    #endif
}` : stone ? `#include <color_fragment>
{
    // Dry-stone granite (LandShade.STONE): courses of their own height that wander up and down, blocks of mixed length
    // offset from the course below, each block its own tone and a warm or cool cast, thin soft joints; broad stains
    // (lichen, damp, weathering) over metres, so one wall and the next never repeat. Along the face's own horizontal,
    // so a wall reads the same at any heading
    vec3 n = normalize(vLandNormal);
    vec2 t = normalize(vec2(-n.z, n.x) + vec2(1e-4, 0.0));
    // A retaining wall's face gives its own metres along (RoadMesh.edgeWorks wallFace), so the courses run on across
    // its segments; any other stone is read along its own horizontal
    // (a face that tapers out past a wall's end is drawn only from the side it faces: wallFace 2, its normal the
    // way out from its road; read in view space, where the eye is the origin)
    // The underside of an arch (wallFace y over 2.5: RoadMesh.BARREL plus its metres across the road) is a barrel: its
    // courses run across from face to face and step round the curve by the arch's own metres (wallFace x), so the
    // crown is not one course drawn out into long level stripes
    // A steel rail in a wall's parapet's place (wallFace y 4 plus its metres up from the coping over 10, RoadMesh
    // edgeWorks, StructureStyles.WALLS 'rail'): round tubes on flat posts, the rest of its panel cut away
    bool railPanel = vWallFace.y > 3.5 && vWallFace.y < 4.5;
    // (a pixel's size on the panel, read for every pixel: WebGPU has no derivative inside a branch)
    vec2 railPix = fwidth(vWallFace * vec2(1.0, 10.0));
    // The face's own metres for the stone's surface (a level face by the ground's), and how they move to the next pixels
    vec2 flatAt = abs(n.y) > 0.7 ? vLandPos.xz : vec2(vWallFace.y > 20.0 ? vWallFace.y : vWallFace.y > 0.5 && vWallFace.y < 1.5 ? vWallFace.x : dot(vLandPos.xz, t), vWallFace.y > 20.0 ? vWallFace.x : vLandPos.y);
    vec2 flatX = dFdx(flatAt), flatY = dFdy(flatAt);
    float fine = stoneFine(flatX, flatY);
    if (railPanel) {
        float rh = (vWallFace.y - 4.0) * 10.0, ru = vWallFace.x;
        steel = steelRail(rh, ru, ${f(R.top)}, ${f(R.mid)}, ${f(R.postM)}, railPix);
        if (steel.w < 0.5) discard;
    }
    bool barrel = vWallFace.y > 20.0;
    if (vWallFace.y > 1.5 && !barrel && !railPanel && dot(vViewPosition, vNormal) < 0.0) discard;
    float u = barrel ? vWallFace.y - ${f(typeof RoadMesh !== 'undefined' ? RoadMesh.BARREL : 50)} : vWallFace.y > 0.5 ? vWallFace.x : dot(vLandPos.xz, t);
    float rise = barrel ? vWallFace.x : vLandPos.y;
    // A retaining wall's style (StructureStyles.WALLS, wallFace): its code and its metres down from the top. The
    // blocks grow down the face a band of 2 m at a time (a course line where they change), and under the masonry a
    // tall wall's base is rubble, gabions or faced concrete (wallBase)
    float wallDown = 0.0, wallCode = 0.0;
    if (!barrel && vWallFace.y > 0.5 && vWallFace.y < 1.5) {
        float wv = vWallFace.y - 1.0;
        wallCode = floor((wv + 1e-5) / 0.025);
        wallDown = max(0.0, (wv - wallCode * 0.025) * 5000.0);
        float grow = wallStyleGrow(floor(wallCode / 4.0));
        float scale = mix(1.0, grow, clamp(floor(wallDown / 2.0) * 2.0 / 6.0, 0.0, 1.0)) * (0.92 + 0.06 * mod(wallCode, 4.0));
        u /= scale;
        rise = (rise - floor(wallDown / 2.0) * 0.37) / scale;
    }
    float y = rise + ${f(S.wanderM)} * (landNoise(vec2(u * 0.9, rise * 0.5)) - 0.5);
    float band = floor(y / ${f(S.bandM)});
    float inBand = fract(y / ${f(S.bandM)});
    // Two courses to a band, split at a height of the band's own: courses of uneven height
    float split = ${f(S.splitMin)} + ${f(S.splitMax - S.splitMin)} * landHash(vec2(band, 5.0));
    float upper = step(split, inBand);
    float row = band * 2.0 + upper;
    float courseH = ${f(S.bandM)} * mix(split, 1.0 - split, upper);
    float vIn = (inBand - upper * split) / mix(split, 1.0 - split, upper);
    float len = ${f(S.lengthMin)} + ${f(S.lengthMax - S.lengthMin)} * landHash(vec2(row, 7.0));
    float w = u / len + landHash(vec2(row, 3.0));
    float col = floor(w);
    vec2 f = vec2(fract(w), vIn);
    float joint = min(min(f.x, 1.0 - f.x) * len, min(f.y, 1.0 - f.y) * courseH);
    float h = landHash(vec2(col, row)), tint = landHash(vec2(row, col + 11.0)) - 0.5;
    float stain = landNoise(vec2(u, rise) * 0.35) * 0.6 + landNoise(vec2(u, rise) * 0.08) * 0.4;
    float tone = (0.68 + 0.5 * h + 0.24 * (landNoise(vec2(u, rise) * 5.0) - 0.5)) * (0.78 + 0.36 * stain);
    vec3 face = vec3(tone * (1.0 + 0.14 * tint), tone * (1.0 + 0.04 * (stain - 0.5)), tone * (1.0 - 0.14 * tint)) * mix(0.66, 1.0, smoothstep(0.006, 0.035, joint));
    float far = smoothstep(30.0, 140.0, length(vViewPosition));
    // (each wall's stone a little warmer or cooler by its variant)
    float wallTint = mod(wallCode, 4.0) - 1.5;
    face *= vec3(1.0 + 0.025 * wallTint, 1.0, 1.0 - 0.03 * wallTint);
    vec4 base = wallBase(floor(wallCode / 4.0), wallDown, vWallFace.x, vLandPos.y, 1.0 - far);
    // The surface of the block itself (js/world/stonework.js): its own part of the granite, its edges worn round, the
    // face a little out of line with its neighbours'
    vec4 skin = wallCast > 0.5 ? stoneCast(flatAt, flatX, flatY) : stoneFace(flatAt, base.a > 0.5 ? vec2(fract(wallId * 5.3), 0.37) : vec2(h, tint + 0.5), flatX, flatY);
    float gap = (base.a > 0.5 ? wallJoint : joint) + (skin.w - 0.5) * 0.022, worn = 1.0 - smoothstep(0.0, 0.05, gap);
    if (wallCast > 0.5) { gap = 1.0; worn = 0.0; }
    vec2 off = base.a > 0.5 ? wallTo * 1.4 : (min(f.x, 1.0 - f.x) * len < min(f.y, 1.0 - f.y) * courseH ? vec2(f.x < 0.5 ? -1.0 : 1.0, 0.0) : vec2(0.0, f.y < 0.5 ? -1.0 : 1.0));
    vec2 lean = wallCast > 0.5 ? vec2(0.0) : (vec2(landHash(vec2(col, row + 9.0)), landHash(vec2(row, col + 23.0))) - 0.5) * 0.16;
    if (base.a < 0.5) face *= mix(0.62, 1.0, smoothstep(0.002, 0.018, gap)) / mix(0.66, 1.0, smoothstep(0.006, 0.035, joint));
    face = mix(face, base.rgb, base.a);
    face *= mix(1.0, skin.z * (wallCast > 0.5 ? 1.0 : 0.84 + 0.32 * skin.w), fine);
    if (!railPanel) {
        stoneBend = stonePush(n, skin.xy + (off * worn * 0.75 + lean) * (1.0 - far)) * fine;
        stoneRough = wallCast > 0.5 ? 0.86 : mix(0.74, 0.97, max(worn, 0.6 - 0.6 * skin.w));
    } else stoneRough = 0.42;
    diffuseColor.rgb *= railPanel ? steel.z * vec3(0.98, 1.0, 1.0) * (0.86 + 0.26 * landNoise(vec2(vWallFace.x * 3.0, vWallFace.y * 60.0))) : mix(face, vec3(0.84 + 0.2 * (stain - 0.5)) * mix(vec3(1.0), base.rgb / max(0.4, dot(base.rgb, vec3(0.333))) * 0.9, base.a * 0.5), far);
    // What a tall wall shows from across a valley, where its courses are finer than a pixel: patches of other stone two or
    // three metres across, dark runs of water down from its top, and moss where they keep it damp. The same at every
    // distance, so nothing changes as the courses fade in. Without it a wall 20 m high stood on the slope as one blank
    // sheet, grey or tan (the play-through of 2027-01-01: on eight legs)
    if (!railPanel && !barrel && wallDown > 0.0) {
        float tall = smoothstep(1.0, 6.0, wallDown), wu = vWallFace.x, wy = vLandPos.y;
        float patches = landNoise(vec2(wu * 0.42, wy * 0.7)) * 0.6 + landNoise(vec2(wu * 1.1 + 7.0, wy * 1.7)) * 0.4;
        float courses = landNoise(vec2(wu * 0.05 + 3.0, wy * 1.25));
        float runs = smoothstep(0.5, 0.85, landNoise(vec2(wu * 0.45 + 11.0, wy * 0.045)) * 0.75 + landNoise(vec2(wu * 1.7, wy * 0.09 + 5.0)) * 0.25);
        float moss = smoothstep(0.5, 0.75, landNoise(vec2(wu * 0.16 + 2.0, wy * 0.22)) * 0.7 + runs * 0.3);
        vec3 worn = vec3(1.0 + 0.5 * (patches - 0.5) + 0.3 * (courses - 0.5)) * (1.0 - 0.26 * runs);
        diffuseColor.rgb *= mix(vec3(1.0), worn * mix(vec3(1.0), vec3(0.68, 0.8, 0.5), 0.75 * moss), tall);
    }
    ${Stonework.WET_GLSL}
}` : '#include <color_fragment>')
                // The land is lit by its own normals from either side. A skirt (TerrainMesh.build) carries the normal of
                // the land above it, and half the skirts face away from the eye: three's two-sided flip turned their
                // normal down and drew each edge of the drawn tiles seen from behind as a dark line up the slope
                .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>${detail ? `
#if defined(DOUBLE_SIDED) && !defined(FLAT_SHADED)
normal = normal * faceDirection;
nonPerturbedNormal = normal;
#ifdef USE_NORMALMAP_TANGENTSPACE
tbn = mat3(tbn[0] * faceDirection, tbn[1] * faceDirection, normal);
#endif
#endif
if (dot(landTilt, landTilt) > 0.0) {
    normal = normalize(normal - (viewMatrix * vec4(landTilt.x, 0.0, landTilt.y, 0.0)).xyz);
    nonPerturbedNormal = normal;
}` : stone ? `
// (a wall is lit on the side that is seen, whichever way its triangles are wound: half the retaining walls are wound away
// from the side they face, and three's flip lit those as if they faced the hill. A parapet is one sheet with two sides)
#if defined(DOUBLE_SIDED) && !defined(FLAT_SHADED)
normal = normal * faceDirection;
normal = dot(normal, vViewPosition) < 0.0 ? -normal : normal;
nonPerturbedNormal = normal;
#endif` : ''}${edge ? LandShade.EDGE_NORMAL : ''}`)
                .replace('#include <color_fragment>', edge ? `#include <color_fragment>${LandShade.EDGE_COLOUR}` : '#include <color_fragment>')
                .replace('#include <roughnessmap_fragment>', stone ? Stonework.ROUGH_GLSL : '#include <roughnessmap_fragment>')
                .replace('#include <lights_fragment_maps>', stone ? Stonework.LIGHT_GLSL : '#include <lights_fragment_maps>')
                // (set first, so it is run last: a stand's stones in place of the tilt the ground's own textures gave it)
                .replace('#include <normal_fragment_maps>', stands ? `#include <normal_fragment_maps>
if (landStand.w > 0.0) {
    vec3 n = normalize((vec4(mix(normal, nonPerturbedNormal, landStand.w), 0.0) * viewMatrix).xyz);
    n = normalize(n + vec3(standTilt.x, 0.0, standTilt.y) * landStand.w);
    normal = normalize(mat3(viewMatrix) * n);
}` : stone ? `#include <normal_fragment_maps>
if (steel.w > 0.5) normal = normalize(normal * sqrt(max(0.0, 1.0 - steel.x * steel.x)) + (viewMatrix * vec4(0.0, steel.x, 0.0, 0.0)).xyz);
else ${Stonework.NORMAL_GLSL}` : '#include <normal_fragment_maps>')
                .replace('#include <alphamap_fragment>', weathered ? `#include <alphamap_fragment>
{
    // (weather on plain concrete and steel: rain's streaks down an upright face, blotches over all of it; each goes where it
    // would be under a pixel)
    vec2 streak = vec2((vLandPos.x + vLandPos.z) * 2.3, vLandPos.y * 0.22 + 7.0);
    float fine = 1.0 - smoothstep(0.25, 0.8, max(fwidth(streak.x), fwidth(streak.y)));
    diffuseColor.rgb *= 1.0 + 0.22 * (landNoise(streak) - 0.5) * fine + 0.2 * (landNoise(vLandPos.xz * 0.37 + vLandPos.y * 0.61) - 0.5);
}` : '#include <alphamap_fragment>')
                .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>${paved ? `
${LandShade.pavedShade()}${material.isMeshStandardMaterial ? `\n${LandShade.PAVED_SHEEN}` : ''}` : ''}
reflectedLight.indirectDiffuse *= uIndirect;
// The sky's floor: a face turned from the sun still sees the sky, so it keeps uLandFloor of its albedo (all of it
// facing up, 0.6 of it facing down) and never crushes to black
{
    float up = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
    reflectedLight.indirectDiffuse = max(reflectedLight.indirectDiffuse, diffuseColor.rgb * uLandFloor * ${f(floor)} * (0.8 + 0.2 * up));
}`);
            LandShade.injectHaze(shader);
            // The near grain of the land detail effect (js/world/landdetail.js), read only while it is on
            if (detail && typeof LandDetail !== 'undefined') LandDetail.inject(shader);
            if (material.defines?.LAND_SIMPLE) {
                // The texture set may still hold the grain off on other meshes.
                if (typeof LandDetail !== 'undefined') shader.uniforms.uLandDetail = { get value() { return LandDetail.on ? 1 : 0; } };
                return;
            }
            // Off switches only skip the texture reads. A phone would still compile the entire hex tiler,
            // triplanar rock and parallax loop and bind both texture arrays even on its lowest setting.
            const webgl2 = renderer?.capabilities?.isWebGL2 !== false;
            const arrays = webgl2 && !LandShade.compact;
            // The near ground of the ground texture effect (js/world/groundtex.js), read only while it is on
            if (detail && arrays && typeof GroundTex !== 'undefined' && !GroundTex.bare) GroundTex.inject(shader);
            // The near ground of the ground cover prototype (js/world/groundcover.js), read only while it is on
            if (detail && typeof GroundCover !== 'undefined' && !GroundCover.bare) GroundCover.inject(shader);
            // The towns' paving (js/world/townground.js), over every other colour of the land
            // (the near tiles only: the far land lies past the mask round the bike)
            if (detail && town && typeof TownGround !== 'undefined' && (webgl2 || renderer.extensions?.has('OES_standard_derivatives'))) TownGround.inject(shader);
        };
        const key = `land5-${curvature ? 1 : 0}${detail ? 1 : 0}${stone ? 3 : 0}${edge ? 'e' : ''}${floor === 1 ? '' : `-${floor}`}${paved ? '-paved' : ''}${weathered ? '-weathered' : ''}${detail && typeof LandDetail !== 'undefined' ? '-grain' : ''}${detail && town && typeof TownGround !== 'undefined' ? '-town' : ''}`;
        // Read at each compile: GroundTex.bare and GroundCover.bare leave each out (a probe's check that off is the old land)
        material.customProgramCacheKey = () => `${key}${detail && !LandShade.compact && typeof GroundTex !== 'undefined' && !GroundTex.bare ? '-ground' : ''}${detail && typeof GroundCover !== 'undefined' && !GroundCover.bare ? '-cover' : ''}`;
        material.needsUpdate = true;
        return material;
    }
}
