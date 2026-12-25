// CloudSea: a sea of cloud that lies in a valley, ridden up through. The ride starts under its grey ceiling, goes into
// it, and comes out over a white sea that the mountains stand in. The rules are in .agent/system/graphics.md, "The sea
// of cloud".
//
//   place     WorldLooks.seas: a stage's cloud between two heights (metres above the sea, as the world's y)
//   drawing   a pass over the scene's depth (Graphics.renderCloudSea) at a part of the frame's resolution: a ray through
//             each pixel is stepped through the layer, so the land cuts it softly and it hides what is behind it. The
//             4 x 4 pattern of the steps' starts goes in the blur after it, as the ambient occlusion's does
//   flat      where the depth cannot be read (some phones), a few sheets of cloud and the scene's own fog inside them
//   light     under and inside the layer the sun is dimmed (CloudSea.frame)
//
// The physics never reads it. The effect row 'cloudSea' (js/effects.js) chooses the level; 'off' draws no cloud.
const CloudSea = {
    // scale: the pass's size as a share of the frame's side; steps: of a ray through the layer, each `grow` times the last
    LEVELS: { low: { scale: 0.34, steps: 14, grow: 1.22 }, high: { scale: 0.5, steps: 24, grow: 1.13 } },
    // Extinction in a metre of whole cloud: at 0.018 a thing 130 m off has a tenth of its light, so the road ahead reads
    SIGMA: 0.018,
    // How far the billows' troughs lie under the tops (m), and the wind that moves them (m/s)
    SWELL: 120,
    WIND: 5,
    // Under the whole layer: what is left of the sun's light, and what the bright ceiling adds to the sky's
    UNDER: 0.12,
    CEILING: 0.7,
    level: 'off',

    set(game, level) {
        CloudSea.level = level;
        if (level === 'off') CloudSea.clear(game);
    },

    // The cloud of the stage in play, or null
    seaOf(game) {
        const env = game && game.environment;
        if (!env || !env.isWorld || !env.stage || typeof WorldLooks === 'undefined') return null;
        return WorldLooks.seas[env.stage.id] || null;
    },

    // How much of the layer is over a height: 1 under it, 0 over its tops
    over(sea, y) {
        const t = Math.min(1, Math.max(0, (sea.top - CloudSea.SWELL * 0.5 - y) / (sea.top - CloudSea.SWELL * 0.5 - sea.base)));
        return t * t * (3 - 2 * t);
    },

    // The low sun colours the tops alone: a dawn's mauve shade made the whole ceiling pink. The shade keeps its
    // lightness and little of its colour, brighter and cooled
    shade(out, { r, g, b }) {
        const grey = r * 0.2126 + g * 0.7152 + b * 0.0722;
        return out.setRGB(grey * 1.12 + r * 0.15, grey * 1.24 + g * 0.15, grey * 1.38 + b * 0.15);
    },

    clear(game) {
        if (game && game.graphics) game.graphics.cloudSea = null;
        if (CloudSea.sheets) CloudSea.sheets.visible = false;
        if (game) CloudSea.fog(game, 0);
        if (CloudSea.dimmed && game) CloudSea.light(game, 0);
    },

    // Once a frame, after the light is written (Effects.frame)
    frame(game) {
        const sea = CloudSea.level === 'off' ? null : CloudSea.seaOf(game);
        if (!sea || !game.camera) { CloudSea.clear(game); return; }
        const g = game.graphics;
        if (!g.atmosphereSupported) { CloudSea.flat(game, sea); CloudSea.light(game, CloudSea.over(sea, game.camera.position.y)); return; }
        g.cloudSea = { ...CloudSea.LEVELS[CloudSea.level], base: sea.base, top: sea.top, sigma: CloudSea.SIGMA, swell: CloudSea.SWELL, wind: CloudSea.WIND };
        CloudSea.light(game, CloudSea.over(sea, game.camera.position.y));
    },

    // The flat version: sheets round the camera, each thinner than the whole, so the land's edge in them is a few soft
    // steps; between them the scene's fog closes in (WeatherSystem.seaFog)
    SHEETS: 5,
    FOG: 0.011,
    flat(game, sea) {
        const at = game.camera.position, crown = sea.top - CloudSea.SWELL * 0.5;
        if (!CloudSea.sheets) {
            const sky = game.graphics.skyUniforms;
            const material = new THREE.ShaderMaterial({
                uniforms: { tNoise: { value: CloudSea.noise() }, uLit: sky.uCloudLit, uShade: { value: new THREE.Color() }, uHaze: sky.uHorizon, uDrift: { value: 0 }, uUnder: { value: 0 }, uThin: { value: 1 } },
                vertexShader: CloudSea.SHEET_VERTEX, fragmentShader: CloudSea.SHEET, transparent: true, depthWrite: false, side: THREE.DoubleSide
            });
            const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
            CloudSea.sheets = new THREE.Group();
            CloudSea.sheets.name = 'cloud-sea';
            for (let i = 0; i < CloudSea.SHEETS; i++) {
                const sheet = new THREE.Mesh(plane, material);
                sheet.scale.set(9000, 1, 9000);
                sheet.frustumCulled = false;
                CloudSea.sheets.add(sheet);
            }
        }
        const { sheets } = CloudSea, inside = Math.min(1, Math.max(0, (at.y - sea.base) / 30)) * Math.min(1, Math.max(0, (crown - at.y) / 30));
        if (sheets.parent !== game.scene) game.scene.add(sheets);
        sheets.visible = true;
        sheets.children.forEach((sheet, i) => {
            // From under it the sheets are the ceiling, from over it the tops; the nearest is drawn last
            // Inside it the ceiling rises with the rider, 25 m over the head, and thins out as the tops come near
            const below = at.y < crown, k = i / (CloudSea.SHEETS - 1), foot = Math.max(sea.base, at.y + 25);
            sheet.position.set(at.x, below ? foot + 60 - k * 60 : crown - 60 + k * 60, at.z);
            sheet.renderOrder = 5 + i;
            sheet.visible = Math.abs(sheet.position.y - at.y) > 2;
        });
        const u = sheets.children[0].material.uniforms;
        u.uDrift.value = game.graphics.time * CloudSea.WIND;
        CloudSea.shade(u.uShade.value, game.graphics.skyUniforms.uCloudShadow.value);
        u.uUnder.value = at.y < crown ? 1 : 0;
        u.uThin.value = at.y < crown ? Math.min(1, (crown - at.y) / 40) : Math.min(1, (at.y - crown) / 25);
        CloudSea.fog(game, inside * CloudSea.FOG, inside, u.uShade.value);
    },

    // The fog inside the flat sea: its density, and its colour drawn to the cloud's own. The colour is written by the
    // time of day and the weather, only when they change, so the one they wrote last is kept and given back
    fog(game, density, share = 0, shade = null) {
        const colour = game.scene && game.scene.fog && game.scene.fog.color;
        if (colour && (share > 0 || CloudSea.fogWritten)) {
            const kept = CloudSea.fogKept || (CloudSea.fogKept = new THREE.Color());
            if (!CloudSea.fogWritten || !colour.equals(CloudSea.fogWritten)) kept.copy(colour);
            colour.copy(kept);
            if (share > 0) CloudSea.fogWritten = (CloudSea.fogWritten || new THREE.Color()).copy(colour.lerp(shade, share));
            else CloudSea.fogWritten = null;
        }
        const weather = game.weatherSystem;
        if (!weather || (weather.seaFog || 0) === density) return;
        weather.seaFog = density;
        weather.writeFogDensity();
    },

    SHEET_VERTEX: `
    varying vec3 vWorld;
    void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
    }`,
    SHEET: `
    uniform sampler2D tNoise;
    uniform vec3 uLit;
    uniform vec3 uShade;
    uniform vec3 uHaze;
    uniform float uDrift;
    uniform float uUnder;
    uniform float uThin;
    varying vec3 vWorld;
    void main() {
        vec2 p = vWorld.xz + vec2(uDrift, 0.0);
        float n = texture2D(tNoise, p / 3100.0).r * 0.5 + texture2D(tNoise, p / 900.0).r * 0.5;
        float far = length(vWorld - cameraPosition);
        vec3 colour = mix(mix(uShade, uLit, smoothstep(0.2, 0.75, n)), uShade, uUnder * 0.85);
        colour = mix(colour, mix(uHaze, uShade, uUnder), 1.0 - exp(-far / 9000.0));
        float alpha = uThin * mix(0.45, 0.85, smoothstep(0.2, 0.7, n)) * (1.0 - smoothstep(3800.0, 4450.0, far));
        gl_FragColor = vec4(colour, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }`,

    // The sun through the share of the layer that is over the rider
    light(game, share) {
        const k = 1 - (1 - CloudSea.UNDER) * share;
        CloudSea.dimmed = share > 0;
        if (game.directionalLight && Number.isFinite(game.baseSunIntensity)) game.directionalLight.intensity = game.baseSunIntensity * k;
        if (game.hemisphereLight && Number.isFinite(game.baseHemisphereIntensity)) game.hemisphereLight.intensity = game.baseHemisphereIntensity * (1 + CloudSea.CEILING * share);
        if (game.distantLight && Number.isFinite(game.baseDistantIntensity)) game.distantLight.intensity = game.baseDistantIntensity * k;
    },

    // Tiling noise, four octaves of a smooth lattice, stretched to the whole of 0 to 1
    noiseData(size = 256) {
        const random = AtmosphereTrack.seededRandom('cloud sea');
        const out = new Float32Array(size * size);
        for (let octave = 0, cells = 4, gain = 1; octave < 5; octave++, cells *= 2, gain *= 0.52) {
            const lattice = Float32Array.from({ length: cells * cells }, random);
            const at = (x, y) => lattice[(y % cells) * cells + (x % cells)];
            for (let y = 0; y < size; y++) {
                for (let x = 0; x < size; x++) {
                    const u = x / size * cells, v = y / size * cells, i = Math.floor(u), j = Math.floor(v);
                    const a = (u - i) ** 2 * (3 - 2 * (u - i)), b = (v - j) ** 2 * (3 - 2 * (v - j));
                    const top = at(i, j) + (at(i + 1, j) - at(i, j)) * a, foot = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * a;
                    out[y * size + x] += (top + (foot - top) * b) * gain;
                }
            }
        }
        let lo = Infinity, hi = -Infinity;
        for (const v of out) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
        return Uint8Array.from(out, v => Math.round((v - lo) / (hi - lo) * 255));
    },

    noise() {
        if (CloudSea.texture) return CloudSea.texture;
        const size = 256, texture = new THREE.DataTexture(CloudSea.noiseData(size), size, size, THREE.RedFormat, THREE.UnsignedByteType);
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.generateMipmaps = true;
        texture.unpackAlignment = 1;
        texture.needsUpdate = true;
        return (CloudSea.texture = texture);
    },

    // rgb: the cloud's light on the way to the camera, already weighed; a: the share of what is behind it that it hides
    SHADER: `
    uniform sampler2D tDepth;
    uniform sampler2D tNoise;
    uniform mat4 uProjInv;
    uniform mat4 uCamWorld;
    uniform vec4 uLayer; // base, top, extinction per metre, swell
    uniform vec3 uSun;
    uniform vec3 uLit;
    uniform vec3 uShade;
    uniform vec3 uHaze;
    uniform float uDrift; // metres the wind has moved the cloud
    varying vec2 vUv;

    // The height of the cloud's top over a place: broad billows, and smaller ones on them
    float crown(vec2 p, float far) {
        float lod = log2(max(far, 1.0) / 900.0);
        float n = textureLod(tNoise, (p + vec2(uDrift, 0.0)) / 3100.0, max(lod - 2.0, 0.0)).r * 0.46
            + textureLod(tNoise, (p + vec2(uDrift * 1.4, uDrift * 0.3)) / 1150.0, max(lod - 1.0, 0.0)).r * 0.34
            + textureLod(tNoise, (p + vec2(uDrift * 1.9, uDrift * 0.5)) / 370.0, max(lod + 0.5, 0.0)).r * 0.2;
        return uLayer.y - uLayer.w * (1.0 - smoothstep(0.26, 0.7, n));
    }

    void main() {
        float depth = texture2D(tDepth, vUv).r;
        vec4 view = uProjInv * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
        vec3 origin = uCamWorld[3].xyz;
        vec3 ray = (uCamWorld * vec4(view.xyz / view.w, 1.0)).xyz - origin;
        float reach = length(ray);
        ray /= max(reach, 1e-4);
        if (depth >= 0.99999) reach = 60000.0;
        gl_FragColor = vec4(0.0);

        // Where the ray is between the layer's two heights
        float up = abs(ray.y) < 1e-5 ? 1e-5 : ray.y;
        float a = (uLayer.x - origin.y) / up, b = (uLayer.y - origin.y) / up;
        float from = max(min(a, b), 0.0), to = min(max(a, b), reach);
        if (to <= from) return;

        vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
        float jitter = (mod(cell.x * 5.0 + cell.y * 7.0 + floor(cell.y * 0.5) * 2.0, 16.0) + 0.5) / 16.0;
        // The steps grow with the distance, so a far billow is not stepped finer than it is drawn, and together they
        // reach the layer's other side or 6 km: a ray along the tops that ran out of steps drew a flat grey sheet
        float stride = max(5.0, min(to - from, 6000.0) * (CLOUD_GROW - 1.0) / (pow(CLOUD_GROW, float(CLOUD_STEPS)) - 1.0)), t = from, through = 1.0;
        float glow = 1.0 + 0.6 * pow(max(dot(ray, uSun), 0.0), 6.0);
        vec3 light = vec3(0.0);
        for (int i = 0; i < CLOUD_STEPS; i++) {
            float next = min(t + stride, to), here = mix(t, next, jitter);
            vec3 p = origin + ray * here;
            float crownY = crown(p.xz, here), under = crownY - p.y;
            float dense = clamp(under / 24.0, 0.0, 1.0) * clamp((p.y - uLayer.x) / 30.0, 0.0, 1.0);
            if (dense > 0.0) {
                float kept = exp(-dense * uLayer.z * (next - t));
                // Light falls with the depth under the top, and in the shade of the billow toward the sun
                vec3 q = p + uSun * 80.0;
                float shade = smoothstep(-15.0, 45.0, crown(q.xz, here) - q.y);
                float lit = exp(-max(under, 0.0) * 0.013) * (1.0 - 0.8 * shade);
                vec3 colour = mix(uShade, uLit * glow, lit);
                colour = mix(colour, uHaze, 1.0 - exp(-here / 24000.0));
                light += colour * through * (1.0 - kept);
                through *= kept;
            }
            t = next;
            stride *= CLOUD_GROW;
            if (t >= to || through < 0.01) break;
        }
        // What the steps did not reach is whole cloud: a ray along the layer never shows the land behind it
        if (t < to) {
            float kept = exp(-uLayer.z * 0.6 * (to - t));
            vec3 rest = mix(uShade, uLit, 0.6 * smoothstep(-40.0, 0.0, origin.y - uLayer.y + uLayer.w * 0.5));
            light += mix(rest, uHaze, 1.0 - exp(-t / 24000.0)) * through * (1.0 - kept);
            through *= kept;
        }
        gl_FragColor = vec4(light, 1.0 - through);
    }`,

    // The 4 x 4 box over the pattern of the steps, each tap weighed by how near its depth is (as GFX_AO_BLUR)
    BLUR: `
    uniform sampler2D tSource;
    uniform sampler2D tDepth;
    uniform vec2 uTexel;
    uniform vec2 uProj;
    varying vec2 vUv;
    float viewZ(float d) { return -uProj.y / (d * 2.0 - 1.0 + uProj.x); }
    void main() {
        float z = viewZ(texture2D(tDepth, vUv).r), weight = 0.0;
        vec4 sum = vec4(0.0);
        for (int i = 0; i < 4; i++) {
            vec2 o = vec2(i == 0 || i == 2 ? -1.5 : 0.5, i < 2 ? -1.5 : 0.5) * uTexel;
            float sz = viewZ(texture2D(tDepth, vUv + o).r);
            float wt = abs(sz - z) < max(abs(z) * 0.1, 0.3) ? 1.0 : 0.02;
            sum += texture2D(tSource, vUv + o) * wt;
            weight += wt;
        }
        gl_FragColor = sum / weight;
    }`
};
