// Rendering pipeline: colour management, procedural sky, image-based lighting
// and HDR post-processing (bloom, tone mapping, grading). Loaded straight
// after three.js so colour management is on before any Color is created.

// Hex and CSS colours are authored in sRGB; lighting has to run in linear
// space or mid-tones crush to black and highlights clip early.
if (typeof THREE !== 'undefined' && THREE.ColorManagement) {
    THREE.ColorManagement.enabled = true;
}

// The game's lights, materials and sky were tuned on a three.js that lit differently. These keep that look:
//   - a light's intensity was scaled by pi before the surface's own 1 / pi, and now is not;
//   - a spot light's reach fell off straight to its distance, not by the inverse square;
//   - a spot light is the bike's lamp, whose beam has an upper edge: what stands up over the beam's axis gets a part of the
//     light (up is the world's, read in the eye's frame). Without it a white car ahead took ten times the road's light, and
//     shone like a lamp itself in the rain;
//   - the ambient and hemisphere lights gave no reflection, and now light the reflection of a smooth surface too;
//   - a rough surface's reflection was bent further to its normal, and its strength came from a fitted curve and not a
//     table: at sunrise the road took the horizon's red. The sun's glint had no gain, and took no light from the colour under it
// And a spot light of no strength is passed over: the bike's headlight is one of the lights at all times (Game.headlight)
if (typeof THREE !== 'undefined' && THREE.ShaderChunk && THREE.ShaderChunk.lights_pars_begin) {
    const swap = (chunk, from, to) => {
        const text = THREE.ShaderChunk[chunk];
        if (!text.includes(from)) throw new Error(`Graphics: three's ${chunk} is not the one the lights were matched for: ${from.slice(0, 60)}`);
        THREE.ShaderChunk[chunk] = text.replace(from, to);
    };
    swap('lights_pars_begin', 'vec3 irradiance = ambientLightColor;', 'vec3 irradiance = ambientLightColor * PI;');
    swap('lights_pars_begin', 'light.color = directionalLight.color;', 'light.color = directionalLight.color * PI;');
    swap('lights_pars_begin', 'light.color = pointLight.color;', 'light.color = pointLight.color * PI;');
    swap('lights_pars_begin', 'light.color = spotLight.color * spotAttenuation;', 'light.color = spotLight.color * spotAttenuation * PI * mix( 1.0, 0.16, smoothstep( -0.03, 0.1, dot( spotLight.direction - light.direction, ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) ) );');
    swap('lights_pars_begin', 'vec3 irradiance = mix( hemiLight.groundColor, hemiLight.skyColor, hemiDiffuseWeight );', 'vec3 irradiance = mix( hemiLight.groundColor, hemiLight.skyColor, hemiDiffuseWeight ) * PI;');
    swap('lights_pars_begin', 'float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );', 'if ( cutoffDistance > 0.0 && decayExponent > 0.0 ) return pow( saturate( - lightDistance / cutoffDistance + 1.0 ), decayExponent );\n\tfloat distanceFalloff = 1.0;');
    swap('lights_fragment_begin', 'vec3 radiance = getIndirectLightRadiance( reflect( - geometryViewDir, radianceNormal ), radianceNormal, material.roughness );', 'vec3 radiance = vec3( 0.0 );');
    swap('envmap_physical_pars_fragment', 'reflectVec = normalize( mix( reflectVec, normal, pow4( roughness ) ) );', 'reflectVec = normalize( mix( reflectVec, normal, roughness * roughness ) );');
    swap('lights_physical_pars_fragment', 'vec3 EnvironmentBRDF(', `vec2 fittedDFG( const in float roughness, const in float dotNV ) {
	vec4 r = roughness * vec4( - 1.0, - 0.0275, - 0.572, 0.022 ) + vec4( 1.0, 0.0425, 1.04, - 0.04 );
	float a004 = min( r.x * r.x, exp2( - 9.28 * dotNV ) ) * r.x + r.y;
	return vec2( - 1.04, 1.04 ) * a004 + r.zw;
}
vec3 EnvironmentBRDF(`);
    swap('lights_physical_pars_fragment', 'textureLod( dfgLUT, vec2( roughness, dotNV ), 0.0 ).rg', 'fittedDFG( roughness, dotNV )');
    swap('lights_fragment_begin', 'textureLod( dfgLUT, vec2( material.roughness, dotNVms ), 0.0 ).rg', 'fittedDFG( material.roughness, dotNVms )');
    const spots = /spotLight = spotLights\[ i \];[\s\S]*?(?=\}\s+#pragma unroll_loop_end)/.exec(THREE.ShaderChunk.lights_fragment_begin);
    swap('lights_fragment_begin', spots ? spots[0] : 'spotLight = spotLights[ i ];', spots && spots[0].replace('];', '];\n\t\tif ( dot( spotLight.color, vec3( 1.0 ) ) > 0.0 ) {') + '}\n\t');
    swap('lights_physical_pars_fragment', 'irradiance * specularBRDF * material.multiScatteringCompensation;', 'irradiance * specularBRDF;');
    swap('lights_physical_pars_fragment', 'irradiance * diffuseBRDF * ( 1.0 - F );', 'irradiance * diffuseBRDF;');
}

// Sky look per time of day. The horizon colour is not listed here: it always
// follows scene.fog.color so distant geometry dissolves into the sky.
const SKY_PRESETS = {
    dawn: {
        zenith: 0x41639f, mid: 0xd9a0a8, glow: 0xffc38a, glowStrength: 1.1,
        sunIntensity: 22, cloudLit: 0xffe2cc, cloudShadow: 0x8d6f8c, coverage: 0.46, cumulus: 0.5,
        stars: 0.0, mountain: 0x6b5873, saturation: 1.08, contrast: 1.04, tint: 0xfff4ea, bloom: 0.75
    },
    // High sun, a clean blue sky: the world's valley and pass stages (R5). A new key, so no leg look changes
    day: {
        zenith: 0x2468c0, mid: 0x7ab6ee, glow: 0xffffff, glowStrength: 0.5,
        sunIntensity: 34, cloudLit: 0xffffff, cloudShadow: 0x8d9bb5, coverage: 0.3, cumulus: 0.9,
        stars: 0.0, mountain: 0x62789a, saturation: 1.08, contrast: 1.04, tint: 0xffffff, bloom: 0.5
    },
    golden: {
        zenith: 0x1a4fa8, mid: 0x4f97e0, glow: 0xfff1d0, glowStrength: 0.8,
        sunIntensity: 30, cloudLit: 0xffffff, cloudShadow: 0x8496b3, coverage: 0.42, cumulus: 0.9,
        stars: 0.0, mountain: 0x5a6f8c, saturation: 1.1, contrast: 1.05, tint: 0xfffaf0, bloom: 0.65
    },
    sunset: {
        zenith: 0x27376f, mid: 0xc9788f, glow: 0xff8a45, glowStrength: 1.3,
        sunIntensity: 26, cloudLit: 0xffb078, cloudShadow: 0x5a3f66, coverage: 0.5, cumulus: 0.7,
        stars: 0.05, mountain: 0x4f3a5c, saturation: 1.12, contrast: 1.06, tint: 0xfff0e4, bloom: 0.85
    },
    twilight: {
        zenith: 0x0d1638, mid: 0x33488f, glow: 0x8a8fd6, glowStrength: 0.7,
        sunIntensity: 0, cloudLit: 0x7f89c2, cloudShadow: 0x1f2748, coverage: 0.4, cumulus: 0.35,
        stars: 0.45, mountain: 0x2c3566, saturation: 1.05, contrast: 1.05, tint: 0xeef2ff, bloom: 0.9
    },
    night: {
        zenith: 0x01030b, mid: 0x050b1c, glow: 0x9db4e0, glowStrength: 0.35,
        sunIntensity: 3.5, cloudLit: 0x1c2740, cloudShadow: 0x04060c, coverage: 0.3, cumulus: 0.25,
        // Lamps, lit windows and headlit paint are the only bright things at
        // night, so the bloom takes only what is well over white, and less of it:
        // a light reads as a light, not as a halo over the street
        stars: 1.0, mountain: 0x070b16, saturation: 0.95, contrast: 1.08, tint: 0xe6eeff, bloom: 0.6, threshold: 1.8,
        moon: true
    }
};

// Weather overrides blended onto the preset.
const SKY_WEATHER = {
    rain: { coverage: 1.0, cumulus: 0, cloudLit: 0x6f7780, cloudShadow: 0x2c3138, sunScale: 0.0, zenith: 0x363c45, mid: 0x545c66, stars: 0, saturation: 0.82, fogBlend: 0.35 },
    snow: { coverage: 1.0, cumulus: 0, cloudLit: 0xe6ebf2, cloudShadow: 0x9aa3b3, sunScale: 0.0, zenith: 0xaab4c4, mid: 0xcfd6e0, stars: 0, saturation: 0.8, fogBlend: 0.45 },
    fog: { coverage: 0.7, cumulus: 0, sunScale: 0.25, stars: 0, saturation: 0.85, fogBlend: 0.8 }
};

// The colour grade of the effects (js/effects.js, 'grade'), after the tone map in display light: `shadow` and `light`
// multiply the darks and the brights (cool shadows, warm highlights), `curve` is the strength of an S-curve of contrast
// about 0.4 that keeps black and white. A weather's row stands in for its time's; Graphics.update eases from one row to the next, so a
// blend zone that switches the time or the weather at its middle does not jump
const GFX_GRADES = {
    dawn: { shadow: [0.95, 0.98, 1.06], light: [1.04, 1.0, 0.95], curve: 0.1 },
    day: { shadow: [0.96, 0.99, 1.05], light: [1.03, 1.01, 0.97], curve: 0.12 },
    golden: { shadow: [0.94, 0.98, 1.07], light: [1.05, 1.01, 0.94], curve: 0.12 },
    sunset: { shadow: [0.93, 0.97, 1.08], light: [1.06, 1.0, 0.92], curve: 0.14 },
    twilight: { shadow: [0.95, 0.98, 1.07], light: [1.0, 1.0, 1.02], curve: 0.08 },
    night: { shadow: [0.95, 0.98, 1.08], light: [1.03, 1.0, 0.96], curve: 0.06 }
};
const GFX_GRADE_WEATHER = {
    rain: { shadow: [0.97, 0.99, 1.04], light: [1.0, 1.0, 0.99], curve: 0.06 },
    snow: { shadow: [0.97, 0.99, 1.04], light: [1.01, 1.0, 0.99], curve: 0.06 },
    fog: { shadow: [0.98, 0.99, 1.02], light: [1.01, 1.0, 0.99], curve: 0.04 }
};

const GFX_NOISE_GLSL = `
    float gfxHash(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
    }
    float gfxNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(gfxHash(i), gfxHash(i + vec2(1.0, 0.0)), f.x),
                   mix(gfxHash(i + vec2(0.0, 1.0)), gfxHash(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    float gfxFbm(vec2 p) {
        float a = 0.5;
        float s = 0.0;
        for (int i = 0; i < 5; i++) {
            s += a * gfxNoise(p);
            p = p * 2.03 + vec2(17.1, 9.2);
            a *= 0.5;
        }
        return s;
    }
    float gfxFbm3(vec2 p) {
        float a = 0.5;
        float s = 0.0;
        for (int i = 0; i < 3; i++) {
            s += a * gfxNoise(p);
            p = p * 2.11 + vec2(5.3, 31.7);
            a *= 0.5;
        }
        return s;
    }
`;

const GFX_SKY_VERTEX = `
    varying vec3 vDir;
    void main() {
        vDir = position;
        // Rotation only: the dome sits at infinity, pinned to the far plane
        vec4 pos = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = pos.xyww;
    }
`;

// Sky gradient, sun glow and clouds, rendered into a small panorama a few
// times a second. Evaluating ten octaves of noise for every sky pixel at
// full resolution cost a fifth of the frame; the clouds are soft, so the
// panorama loses nothing visible.
// u = azimuth, v = the square root of elevation (0 at the horizon, 1 at the zenith): the clouds over the ridges are low,
// and their edges need the finer rows.
const GFX_SKY_BAKE_FRAGMENT = `
    uniform vec3 uZenith;
    uniform vec3 uMid;
    uniform vec3 uHorizon;
    uniform float uHorizonSpan;
    uniform vec3 uSunDir;
    uniform vec3 uGlowColor;
    uniform vec3 uCloudLit;
    uniform vec3 uCloudShadow;
    uniform float uGlow;
    uniform float uCoverage;
    uniform float uCumulus;
    uniform float uTowers;
    uniform float uTime;
    varying vec2 vUv;

    ${GFX_NOISE_GLSL}

    // Noise that repeats every 'period' cells across, so a bank of cloud goes round the sky with no seam
    float ringNoise(vec2 p, float period) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float x0 = mod(i.x, period), x1 = mod(i.x + 1.0, period);
        return mix(mix(gfxHash(vec2(x0, i.y)), gfxHash(vec2(x1, i.y)), f.x), mix(gfxHash(vec2(x0, i.y + 1.0)), gfxHash(vec2(x1, i.y + 1.0)), f.x), f.y);
    }
    // Round heads: how near the point is to the middle of the nearest puff (1 there), puffs on puffs four sizes down
    float billow(vec2 p, float period) {
        float s = 0.0, a = 0.56;
        for (int o = 0; o < 4; o++) {
            vec2 i = floor(p), f = fract(p);
            float near = 1.0;
            for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
                vec2 g = vec2(float(x), float(y)), cell = vec2(mod(i.x + g.x, period), i.y + g.y);
                float turn = gfxHash(cell);
                vec2 r = g + 0.5 + 0.38 * vec2(sin(turn * 6.2832), cos(turn * 6.2832)) - f;
                near = min(near, dot(r, r));
            }
            s += a * (1.0 - near);
            p = p * 2.0 + vec2(0.0, 7.3);
            period *= 2.0;
            a *= 0.45;
        }
        return s;
    }
    // A bank of cumulus: 'at' the turn round the sky (0 to 1) and the height over the horizon (radians). How deep into a
    // cloud that is: under 0 outside, about 1 in its heart. Each cloud has a height of its own (none in the gaps), a
    // flat, frayed base and billows that eat into its top and its sides. The place is read with the air's own curl in it:
    // read as it is, a cloud ended in a line drawn straight up
    float cumulus(vec2 at, float cells, float base, float tall, float seed) {
        if (at.y < base * 0.6 - 0.05 || at.y > base * 1.4 + tall * 1.4) return -1.0;
        float scale = cells * 4.0, row = scale / 6.2832;
        vec2 q = vec2(at.x * scale, at.y * row + seed);
        vec2 curl = vec2(ringNoise(q, scale), ringNoise(q + vec2(0.0, 31.0), scale)) - 0.5;
        curl += 0.5 * (vec2(ringNoise(q * 3.0, scale * 3.0), ringNoise(q * 3.0 + vec2(0.0, 17.0), scale * 3.0)) - 0.5);
        float x = at.x + curl.x * 0.22 / cells;
        float where = ringNoise(vec2(x * cells, seed), cells) * 0.6 + ringNoise(vec2(x * cells * 3.0, seed + 5.0), cells * 3.0) * 0.4;
        float grown = (where - 0.45) / 0.35;
        // (nothing of it here whatever its billows do: most of the sky)
        if (grown < -0.35) return -1.0;
        float top = tall * (0.12 + 0.88 * smoothstep(-0.1, 1.0, grown));
        float foot = base * (0.8 + 0.5 * ringNoise(vec2(at.x * cells * 2.0, seed + 9.0), cells * 2.0));
        float h = (at.y - foot + curl.y * 0.05) / top;
        if (h > 1.5) return -1.0;
        float b = billow(vec2(q.x, at.y * row * 1.2 + seed), scale);
        // (and the last of its edge is torn, not round)
        b += (ringNoise(q * 9.0, scale * 9.0) - 0.5) * 0.09 + (ringNoise(q * 19.0, scale * 19.0) - 0.5) * 0.06;
        return min(min((1.0 - h) * 0.8, grown * 1.3) + (b - 0.78) * 1.9, (at.y - foot + 0.16 * (b - 0.72)) * 9.0);
    }
    // A cumulonimbus: 'dx' from its middle and 'y' over the horizon (radians), 'wide' half its width, 'top' where its
    // anvil spreads. How deep into it, as cumulus(). Heaps on heaps that lean on one another up to the anvil, which is
    // ice: smooth, drawn out down the wind, its edge in streaks
    vec2 tower(float dx, float y, float wide, float top, float seed) {
        float h = y / top;
        if (h < 0.0 || h > 1.3 || abs(dx) > wide * 4.2) return vec2(-1.0, 0.0);
        vec2 q = vec2(dx / wide * 1.7 + seed, h * top / wide * 1.7 + seed * 3.1);
        float lean = (gfxFbm(vec2(h * 2.2 + seed, seed)) - 0.5) * wide * 0.9;
        float wander = (gfxFbm(q * 0.9) - 0.5) * wide;
        // (a broad foot of lesser heaps, a waist, and the head that boils up under the anvil)
        float half0 = wide * (0.78 + 0.85 * (1.0 - smoothstep(0.0, 0.5, h)) + 0.2 * smoothstep(0.5, 0.85, h));
        float b = billow(q * 1.6, 4096.0);
        float body = min((half0 - abs(dx - lean - wander * 0.5)) / wide * 1.15, (1.02 - h) * 3.2) + (b - 0.78) * 1.5;
        float along = (dx - lean) / wide - 0.3;
        float spread = smoothstep(0.74, 0.93, h) * mix(1.45, 2.1, step(0.0, along));
        float streak = gfxFbm(vec2(dx / wide * 0.8 + seed, h * 9.0)) - 0.5;
        float roof = 1.03 + 0.05 * streak;
        float ice = min(min((spread + 0.35 - abs(along)) * 0.55, (h - 0.76 - 0.07 * abs(along)) * 6.0), (roof - 0.03 * abs(along) - h) * 9.0) + streak * 0.6;
        return vec2(max(body, ice), smoothstep(-0.1, 0.25, ice - body));
    }

    void main() {
        float azimuth = (vUv.x * 2.0 - 1.0) * 3.14159265;
        float elevation = vUv.y * vUv.y * 1.57079633;
        vec3 d = vec3(sin(azimuth) * cos(elevation), sin(elevation), cos(azimuth) * cos(elevation));
        float up = d.y;

        // Three-stop vertical gradient
        vec3 sky = mix(uHorizon, uMid, smoothstep(0.0, uHorizonSpan, up));
        sky = mix(sky, uZenith, smoothstep(0.12, 0.75, up));

        float sunDot = max(dot(d, uSunDir), 0.0);

        // Atmospheric glow around the sun, strongest along the horizon
        float horizonBand = exp(-up * 6.0);
        sky += uGlowColor * uGlow * (pow(sunDot, 6.0) * 0.22 + pow(sunDot, 40.0) * 0.5) * (0.35 + 0.65 * horizonBand);

        // Clouds: noise projected onto a plane above the viewer
        float cloudDensity = 0.0;
        if (uCoverage > 0.001) {
            vec2 cuv = d.xz / (up + 0.14) * 1.15 + vec2(uTime * 0.006, uTime * 0.0035);
            float n = gfxFbm(cuv);
            float lo = 1.0 - uCoverage * (1.0 - 0.45 * uTowers);
            cloudDensity = smoothstep(lo - 0.08, lo + 0.22, n * 1.15);
            // Self-shadowing: compare against a sample taken toward the sun
            vec2 toSun = normalize(uSunDir.xz + vec2(0.0001)) * 0.22;
            float nSun = gfxFbm(cuv + toSun);
            float lit = clamp((n - nSun) * 3.5 + 0.55, 0.0, 1.0);
            vec3 cloud = mix(uCloudShadow, uCloudLit, lit);
            // Silver lining where thin cloud sits in front of the sun
            cloud += uGlowColor * uGlow * pow(sunDot, 7.0) * 0.55 * (1.0 - cloudDensity * 0.6);
            cloudDensity *= smoothstep(0.015, 0.2, up);
            sky = mix(sky, cloud, cloudDensity);
        }

        // Storm clouds far off, over the ridges: five of them, each with its own size, behind the fair-weather ones
        if (uTowers > 0.001 && elevation < 0.72) {
            float side = sin(atan(uSunDir.x, uSunDir.z) - azimuth);
            for (int i = 0; i < 5; i++) {
                float n = float(i), seed = 3.7 + n * 7.9;
                // (turns round the sky, not even: over the north ridge, two ahead down the valley, one behind)
                float mid = i == 0 ? 2.72 : i == 1 ? -2.55 : i == 2 ? -1.32 : i == 3 ? -0.62 : 0.95;
                float top = i == 0 ? 0.44 : i == 1 ? 0.34 : i == 2 ? 0.46 : i == 3 ? 0.3 : 0.38;
                float wide = top * (0.5 + 0.12 * gfxHash(vec2(n, 4.0)));
                float dx = mod(azimuth - mid - uTime * 0.00004 + 3.14159265, 6.2831853) - 3.14159265;
                vec2 deep = tower(dx, elevation, wide, top, seed);
                float body = smoothstep(0.0, mix(0.22, 0.5, deep.y), deep.x);
                if (body > 0.0) {
                    float reach = wide * 0.13;
                    float sunward = tower(dx + side * reach, elevation + reach * 0.8, wide, top, seed).x;
                    float high = clamp(elevation / top, 0.0, 1.0);
                    float lit1 = clamp(0.06 + 0.62 * smoothstep(0.08, 0.62, high) + clamp((deep.x - sunward) * 2.2, -0.5, 0.4), 0.0, 0.94);
                    lit1 = mix(lit1, 0.74, deep.y * 0.6);
                    vec3 c = mix(uCloudShadow * mix(0.72, 1.0, smoothstep(0.0, 0.35, high)), uCloudLit, lit1);
                    c += uGlowColor * uGlow * pow(sunDot, 7.0) * 0.4 * (1.0 - body * 0.6);
                    // (tens of kilometres of air in front of it, the most at its foot)
                    c = mix(c, uHorizon, 0.16 + 0.5 * exp(-elevation * 9.0));
                    body *= uTowers * mix(1.0, 0.85, deep.y);
                    sky = mix(sky, c, body);
                    cloudDensity = max(cloudDensity, body);
                }
            }
        }

        // Fair-weather cumulus over the ridges, as in most of the owner's photos: a far bank and a nearer, taller one
        if (uCumulus > 0.001 && elevation < 0.75) {
            float turn = azimuth / 6.28318531 + 0.5;
            // (toward the sun across the picture, for the lit side)
            float side = sin(atan(uSunDir.x, uSunDir.z) - azimuth);
            for (int i = 0; i < 2; i++) {
                float far = 1.0 - float(i);
                float cells = mix(7.0, 13.0, far), base = mix(0.17, 0.06, far), tall = mix(0.36, 0.17, far), seed = mix(3.0, 41.0, far);
                vec2 at = vec2(turn + uTime * mix(0.00022, 0.0001, far), elevation);
                float deep = cumulus(at, cells, base, tall, seed);
                float body = smoothstep(0.0, 0.3, deep);
                if (body > 0.0) {
                    float reach = mix(0.022, 0.012, far);
                    // Lit where the cloud thins toward the sun (up and to its side), shaded in the creases and under it
                    float sunward = cumulus(at + vec2(side * reach * 0.13, reach), cells, base, tall, seed);
                    float high = clamp((elevation - base) / tall, 0.0, 1.0);
                    float lit1 = clamp(0.2 + 0.62 * smoothstep(0.0, 0.42, high) + clamp((deep - sunward) * 2.6, -0.3 * smoothstep(0.0, 0.2, high) - 0.08, 0.5), 0.0, 1.0);
                    vec3 c = mix(uCloudShadow, uCloudLit, lit1);
                    c += uGlowColor * uGlow * pow(sunDot, 7.0) * 0.4 * (1.0 - body * 0.6);
                    // (the far bank takes the air in front of it)
                    c = mix(c, uHorizon, far * 0.25);
                    body *= uCumulus * (1.0 - uTowers * mix(0.7, 0.2, far));
                    sky = mix(sky, c, body);
                    cloudDensity = max(cloudDensity, body);
                }
            }
        }

        // Alpha carries cloud cover so the dome can hide the sun and stars
        gl_FragColor = vec4(max(sky, vec3(0.0)), cloudDensity);
    }
`;

const GFX_SKY_FRAGMENT = `
    uniform sampler2D tPanorama;
    uniform vec3 uHorizon;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uGlowColor;
    uniform vec3 uCloudLit;
    uniform vec3 uMountain;
    uniform float uSunIntensity;
    uniform float uGlow;
    uniform float uTime;
    uniform float uStars;
    uniform float uFogBlend;
    uniform float uMoon;
    uniform float uMountains;
    varying vec3 vDir;

    ${GFX_NOISE_GLSL}

    // Ridge line height (in elevation units) for a ring of far mountains.
    // Sampled on a circle so the range wraps without a seam.
    float ridgeHeight(float azimuth, float freq, float seed) {
        vec2 p = vec2(cos(azimuth), sin(azimuth)) * freq + seed;
        return gfxFbm3(p);
    }

    void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        float up = max(h, 0.0);
        float az = atan(d.x, d.z);

        vec4 panorama = texture2D(tPanorama, vec2(az / 6.28318531 + 0.5, sqrt(asin(up) / 1.57079633)));
        vec3 sky = panorama.rgb;
        float clear = 1.0 - panorama.a;

        float sunDot = max(dot(d, uSunDir), 0.0);

        // Stars
        if (uStars > 0.001 && h > 0.0) {
            vec2 suv = vec2(az, asin(clamp(h, -1.0, 1.0))) * 110.0;
            vec2 id = floor(suv);
            float r = gfxHash(id);
            vec2 jitter = vec2(gfxHash(id + 3.1), gfxHash(id + 7.7)) - 0.5;
            float dist = length(fract(suv) - 0.5 - jitter * 0.6);
            // A star smaller than a pixel lands on a pixel centre in one frame
            // and between pixels in the next, so it shimmers as the view moves.
            // Spread it over at least a pixel and dim it by the same area: the
            // light it gives is the same at any size, and it no longer flickers.
            vec2 pixel = fwidth(suv);
            float radius = max(0.09, 0.75 * max(pixel.x, pixel.y));
            float spread = (0.09 * 0.09) / (radius * radius);
            // A slow, faint twinkle: 8% at 0.3 to 1.0 rad/s
            float twinkle = 0.92 + 0.08 * sin(uTime * (0.3 + r * 0.7) + r * 60.0);
            float star = step(0.965, r) * (1.0 - smoothstep(0.0, radius, dist)) * spread * twinkle * (0.4 + 0.6 * gfxHash(id + 1.3));
            star *= smoothstep(0.02, 0.25, h);
            sky += vec3(0.85, 0.9, 1.0) * star * uStars * 2.5 * clear;
        }

        // Sun or moon disc. Kept HDR so the bloom pass turns it into glare.
        float discEdge = uMoon > 0.5 ? 0.99965 : 0.99955;
        float disc = smoothstep(discEdge, discEdge + 0.00012, sunDot);
        if (disc > 0.0) {
            vec3 discColor = uSunColor * uSunIntensity;
            if (uMoon > 0.5) {
                // Soft maria so the moon is not a flat circle
                vec2 muv = (d.xy - uSunDir.xy) * 70.0;
                discColor *= 0.75 + 0.25 * gfxNoise(muv * 1.7 + 4.0);
            }
            sky += discColor * disc * clear * smoothstep(-0.01, 0.03, h);
        }

        // Far mountain ranges: two silhouette layers fading into the haze.
        // The ridges never rise above 0.16, so most sky pixels skip this.
        if (uMountains > 0.001 && h < 0.16) {
            float sunAz = atan(uSunDir.x, uSunDir.z);
            for (int layer = 0; layer < 2; layer++) {
                float fl = float(layer);
                float freq = 3.2 + fl * 2.6;
                float seed = 11.0 + fl * 37.0;
                float amp = 0.17 - fl * 0.06;
                float base = -0.02 - fl * 0.012;
                float rh = base + amp * ridgeHeight(az, freq, seed);
                float mask = 1.0 - smoothstep(rh - 0.0015, rh + 0.0015, h);
                if (mask > 0.0) {
                    // Fake facing from the ridge slope so one flank catches the sun
                    float rhNext = base + amp * ridgeHeight(az + 0.02, freq, seed);
                    float slope = (rhNext - rh) / 0.02;
                    float facing = clamp(0.5 - slope * sin(sunAz - az) * 2.2, 0.0, 1.0);
                    float haze = 0.55 - fl * 0.22;
                    vec3 rock = uMountain * (0.55 + 0.75 * facing) + uGlowColor * uGlow * 0.06 * facing;
                    // Snow on the highest ground of the far layer
                    float snow = smoothstep(0.075, 0.105, h) * (1.0 - fl) * (0.5 + 0.5 * facing);
                    rock = mix(rock, mix(uCloudLit, vec3(1.0), 0.5) * (0.5 + 0.5 * facing), snow * 0.8);
                    vec3 col = mix(rock, uHorizon, haze);
                    // Valleys sink into the ground haze
                    col = mix(col, uHorizon, (1.0 - smoothstep(base - 0.03, rh, h)) * 0.85);
                    sky = mix(sky, col, mask * uMountains);
                }
            }
        }

        // Below the horizon everything is haze, matching fogged geometry
        sky = mix(sky, uHorizon, 1.0 - smoothstep(-0.06, 0.0, h));
        // Cloud low over the horizon is 10 km off and more, and the rain or snow that hides the land there lies before it
        // too: with its dark cloud drawn sharp down to the ridges, the sky stood darker than the mountains in front of it
        float murk = clamp(uFogBlend * 2.8, 0.0, 1.0) * exp(-up * up / 0.2);
        sky = mix(sky, uHorizon, murk);
        // Dense weather swallows the sky
        sky = mix(sky, uHorizon, uFogBlend * (1.0 - smoothstep(0.0, 1.2, up) * (1.0 - uFogBlend)));

        gl_FragColor = vec4(max(sky, vec3(0.0)), 1.0);

        // No-ops inside the HDR pipeline (the composite pass does both).
        // Without it the renderer tone-maps and encodes in each material.
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

const GFX_QUAD_VERTEX = `
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
    }
`;

const GFX_BLOOM_PREFILTER = `
    uniform sampler2D tSource;
    uniform vec2 uTexel;
    uniform float uThreshold;
    uniform float uKnee;
    varying vec2 vUv;
    void main() {
        vec3 c = texture2D(tSource, vUv + uTexel * vec2(-0.5, -0.5)).rgb
               + texture2D(tSource, vUv + uTexel * vec2(0.5, -0.5)).rgb
               + texture2D(tSource, vUv + uTexel * vec2(-0.5, 0.5)).rgb
               + texture2D(tSource, vUv + uTexel * vec2(0.5, 0.5)).rgb;
        c = clamp(c * 0.25, 0.0, 48.0);
        float br = max(c.r, max(c.g, c.b));
        float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
        soft = soft * soft / (4.0 * uKnee + 0.0001);
        float contribution = max(soft, br - uThreshold) / max(br, 0.0001);
        gl_FragColor = vec4(c * contribution, 1.0);
    }
`;

const GFX_BLOOM_DOWN = `
    uniform sampler2D tSource;
    uniform vec2 uTexel;
    varying vec2 vUv;
    void main() {
        vec3 c = texture2D(tSource, vUv).rgb * 4.0
               + texture2D(tSource, vUv + uTexel * vec2(-1.0, -1.0)).rgb
               + texture2D(tSource, vUv + uTexel * vec2(1.0, -1.0)).rgb
               + texture2D(tSource, vUv + uTexel * vec2(-1.0, 1.0)).rgb
               + texture2D(tSource, vUv + uTexel * vec2(1.0, 1.0)).rgb;
        gl_FragColor = vec4(c / 8.0, 1.0);
    }
`;

const GFX_BLOOM_UP = `
    uniform sampler2D tSource;
    uniform vec2 uTexel;
    uniform float uWeight;
    varying vec2 vUv;
    void main() {
        vec3 c = texture2D(tSource, vUv).rgb * 4.0;
        c += (texture2D(tSource, vUv + uTexel * vec2(-1.0, 0.0)).rgb
            + texture2D(tSource, vUv + uTexel * vec2(1.0, 0.0)).rgb
            + texture2D(tSource, vUv + uTexel * vec2(0.0, -1.0)).rgb
            + texture2D(tSource, vUv + uTexel * vec2(0.0, 1.0)).rgb) * 2.0;
        c += texture2D(tSource, vUv + uTexel * vec2(-1.0, -1.0)).rgb
           + texture2D(tSource, vUv + uTexel * vec2(1.0, -1.0)).rgb
           + texture2D(tSource, vUv + uTexel * vec2(-1.0, 1.0)).rgb
           + texture2D(tSource, vUv + uTexel * vec2(1.0, 1.0)).rgb;
        gl_FragColor = vec4(c / 16.0 * uWeight, 1.0);
    }
`;

// The view depth of every second pixel, for the occlusion: read tens of times a pixel from the scene's own depth, whose
// every place holds four samples on WebGPU, the occlusion took 6 ms there
const GFX_NEAR = `
    uniform sampler2D tDepth;
    uniform vec2 uTexel;
    uniform vec4 uProj;
    varying vec2 vUv;
    void main() {
        // A half-resolution pixel's centre is a corner of four depth texels: read the middle of one, so a neighbour a
        // texel away is never the same texel by rounding (which flattened the normal in whole rows)
        float d = texture2D(tDepth, (floor(vUv / uTexel + 0.25) + 0.5) * uTexel).r;
        gl_FragColor = vec4(-uProj.y / (d * 2.0 - 1.0 + uProj.x), 0.0, 0.0, 1.0);
    }
`;

// Ambient occlusion at half resolution, from the depth alone (no normal target): how much of the sky's light the things
// round a point keep from it. Through each pixel AO_SLICES planes stand on the line of sight, and along each the depth is
// read AO_STEPS times to either side for the highest thing on that side; what is left open between the two, weighed by
// how it faces, is the light that comes in (Jimenez and others, "Practical real-time strategies for accurate indirect
// occlusion", 2016). It reaches uRadius m, closer reads close by: the line where a wheel meets the road and the dusk
// under a car, a parapet or an eave are one measure. The planes turn from pixel to pixel in a pattern of 4 x 4, which the
// blur after it averages away. It fades out by uFade m
const GFX_AO = `
    uniform sampler2D tNear;
    uniform vec2 uTexel;
    uniform vec4 uProj; // proj[2][2], proj[3][2], 1 / proj[0][0], 1 / proj[1][1]
    uniform float uRadius;
    uniform float uFade;
    varying vec2 vUv;
    // (the place its depth was read at, not the one asked for: the difference drew stripes on every plane)
    vec3 aoView(vec2 uv) {
        uv = (floor(uv / uTexel) + 0.5) * uTexel;
        float z = texture2D(tNear, uv).r;
        uv += 0.25 * uTexel;
        return vec3((uv * 2.0 - 1.0) * uProj.zw * -z, z);
    }
    void main() {
        vec2 at = vUv;
        vec3 p = aoView(at);
        float dist = -p.z;
        if (dist > uFade) { gl_FragColor = vec4(0.5); return; }
        // The nearer neighbour of each pair, so a silhouette does not tilt the normal
        vec3 r = aoView(at + vec2(uTexel.x, 0.0)), l = aoView(at - vec2(uTexel.x, 0.0));
        vec3 u = aoView(at + vec2(0.0, uTexel.y)), w = aoView(at - vec2(0.0, uTexel.y));
        vec3 dx = abs(r.z - p.z) < abs(p.z - l.z) ? r - p : p - l;
        vec3 dy = abs(u.z - p.z) < abs(p.z - w.z) ? u - p : p - w;
        vec3 n = normalize(cross(dx, dy));
        if (dot(n, p) > 0.0) n = -n;
        vec3 v = normalize(-p);
        vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
        float turn = (cell.x * 4.0 + cell.y + 0.5) / 16.0;
        float jitter = fract(cell.x * 0.75 + cell.y * 0.3125 + 0.125);
        // (the reach on the screen, a quarter of its height at the most: beside a wall at arm's length the reads flew apart)
        // (and the measure comes in with it: a boot at 2 m kept light from the paving as far as the few reads were apart,
        // in dark streaks)
        float radius = min(uRadius, 0.7 * uProj.w * dist), reach = min(radius / (2.0 * uProj.w * dist), 0.25);
        vec2 span = vec2(reach * uProj.w / uProj.z, reach);
        float seen = 0.0;
        for (int k = 0; k < AO_SLICES; k++) {
            float phi = 3.14159265 * (float(k) + turn) / float(AO_SLICES);
            vec2 way = vec2(cos(phi), sin(phi));
            vec3 flat3 = vec3(way, 0.0);
            vec3 ortho = flat3 - dot(flat3, v) * v;
            vec3 axis = normalize(cross(ortho, v));
            vec3 pn = n - axis * dot(n, axis);
            float len = max(length(pn), 1e-4);
            float cosN = clamp(dot(pn, v) / len, -1.0, 1.0);
            float a = (dot(ortho, pn) < 0.0 ? -1.0 : 1.0) * acos(cosN);
            // (the horizon of the surface itself: nothing lower counts)
            float low0 = cos(a + 1.5707963), low1 = cos(a - 1.5707963);
            float top0 = low0, top1 = low1;
            for (int i = 0; i < AO_STEPS; i++) {
                float s = (float(i) + 0.2 + 0.8 * jitter) / float(AO_STEPS);
                vec2 o = way * span * s * s + sign(way) * uTexel * 0.75;
                vec3 q0 = aoView(at + o) - p, q1 = aoView(at - o) - p;
                float m0 = max(length(q0), 1e-4), m1 = max(length(q1), 1e-4);
                float w0 = 1.0 - smoothstep(0.35, 1.0, m0 / radius), w1 = 1.0 - smoothstep(0.35, 1.0, m1 / radius);
                top0 = max(top0, mix(low0, dot(q0, v) / m0, w0));
                top1 = max(top1, mix(low1, dot(q1, v) / m1, w1));
            }
            float h0 = -acos(clamp(top1, -1.0, 1.0)), h1 = acos(clamp(top0, -1.0, 1.0));
            float sinN = sin(a);
            seen += len * 0.25 * ((cosN + 2.0 * h0 * sinN - cos(2.0 * h0 - a)) + (cosN + 2.0 * h1 * sinN - cos(2.0 * h1 - a)));
        }
        float ao = max(seen / float(AO_SLICES), 0.03);
        // A face seen edge-on has a normal the depth cannot give: it keeps its light
        ao = mix(1.0, ao, smoothstep(0.03, 0.15, dot(n, v)));
        ao = mix(ao, 1.0, smoothstep(uFade * 0.45, uFade, dist));
        // (half of it: one plane alone gives up to about 1.4 on open ground, the next as much under 1, and the blur needs both)
        gl_FragColor = vec4(ao * 0.5, 0.0, 0.0, 1.0);
    }
`;

// The occlusion's 4 x 4 box, from four bilinear taps each on the corner of four texels (offsets of -1.5 and +0.5), each
// weighed by how near its depth is to the pixel's: the 4 x 4 rotation pattern goes and a silhouette keeps its edge
const GFX_AO_BLUR = `
    uniform sampler2D tAO;
    uniform sampler2D tNear;
    uniform vec2 uTexel;
    varying vec2 vUv;
    void main() {
        float z = texture2D(tNear, vUv).r;
        float sum = 0.0, weight = 0.0;
        for (int i = 0; i < 4; i++) {
            vec2 o = vec2(i == 0 || i == 2 ? -1.5 : 0.5, i < 2 ? -1.5 : 0.5) * uTexel;
            float sz = texture2D(tNear, vUv + o + 0.01 * uTexel).r;
            // A step of more than a tenth of the distance is another surface; a slope seen edge-on is not
            float wt = abs(sz - z) < max(abs(z) * 0.1, 0.3) ? 1.0 : 0.05;
            sum += texture2D(tAO, vUv + o).r * wt;
            weight += wt;
        }
        gl_FragColor = vec4(sum / max(weight, 1e-4), 0.0, 0.0, 1.0);
    }
`;

// The sun's light in the air, at half resolution: how much of it each line of sight gathers. Out to AIR_REACH m the line is
// stepped through the sun's two shadow maps, so a tree, a house or a tunnel's mouth cuts a beam in it; past them the
// land's own haze (LandShade.HAZE) is taken as lit all the way. Motes and drops send light on ahead more than aside
// (Henyey and Greenstein's fit), so the air is bright toward the sun and adds nothing with the sun behind. The start of
// the steps turns in the occlusion's pattern of 4 x 4, and its blur averages it away
const GFX_AIR = `
    uniform sampler2D tNear;
    uniform vec4 uProj;
    uniform mat4 uCamWorld;
    uniform sampler2DShadow tSunNear;
    uniform sampler2DShadow tSunFar;
    uniform mat4 uSunNear;
    uniform mat4 uSunFar;
    uniform vec2 uCast;
    uniform vec2 uBias;
    uniform vec3 uSun;
    uniform vec4 uAir; // the share of the light a metre of near air sends on, how far forward, the haze's strength, the near air's
    uniform vec4 uFar; // the haze: per metre, its base height, 1 / its scale height, its onset
    varying vec2 vUv;
    void main() {
        float z = texture2D(tNear, vUv).r;
        vec3 view = vec3((vUv * 2.0 - 1.0) * uProj.zw * -z, z);
        float dist = length(view);
        vec3 ray = (uCamWorld * vec4(view / dist, 0.0)).xyz;
        vec3 eye = uCamWorld[3].xyz;
        float g = uAir.y;
        float toward = 1.0 + g * g - 2.0 * g * dot(ray, uSun);
        float side = 1.0 + g * g;
        float phase = (1.0 - g * g) * max(0.0, 1.0 / (toward * sqrt(toward)) - 1.0 / (side * sqrt(side)));
        // (rounded off toward the sun, where the sky has its own glow: the land there keeps its shapes)
        phase /= 1.0 + 0.55 * phase;
        if (phase < 0.002) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
        vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
        float start = fract((cell.x * 4.0 + cell.y + 0.5) / 16.0 + cell.y * 0.4375);
        float reach = min(dist, AIR_REACH);
        float sum = 0.0;
        for (int i = 0; i < AIR_STEPS; i++) {
            // (closer steps close by: the beams there are the fine ones)
            float f = (float(i) + start) / float(AIR_STEPS);
            float s = reach * f * f;
            vec3 p = eye + ray * s;
            float lit = 1.0;
            if (uCast.y > 0.5) {
                vec3 c = (uSunFar * vec4(p, 1.0)).xyz;
                float rim = min(min(c.x, 1.0 - c.x), min(c.y, 1.0 - c.y));
                if (rim > 0.0 && c.z < 1.0) lit = mix(1.0, texture(tSunFar, vec3(c.xy, c.z + uBias.y)), smoothstep(0.0, 0.1, rim));
            }
            if (uCast.x > 0.5) {
                vec3 c = (uSunNear * vec4(p, 1.0)).xyz;
                float rim = min(min(c.x, 1.0 - c.x), min(c.y, 1.0 - c.y));
                if (rim > 0.0 && c.z < 1.0) lit = mix(lit, texture(tSunNear, vec3(c.xy, c.z + uBias.x)), smoothstep(0.0, 0.1, rim));
            }
            sum += lit * exp(-uAir.x * s) * 2.0 * f;
        }
        float beams = sum * uAir.x * reach / float(AIR_STEPS);
        // The haze past the steps, as the land's shader has it (LandShade.HAZE_GLSL)
        float far = max(dist - AIR_REACH, 0.0);
        float k = clamp(ray.y * far * uFar.z, -20.0, 20.0);
        float shape = abs(k) < 1e-3 ? 1.0 : (1.0 - exp(-k)) / k;
        float tau = uFar.x * far * exp(clamp(-(eye.y - uFar.y) * uFar.z, -6.0, 6.0)) * shape;
        float haze = 1.0 - exp(-pow(max(tau, 0.0), uFar.w));
        // (the open sky has the air's light in its own colours: only the beams stand out on it)
        float sky = smoothstep(9000.0, 20000.0, dist);
        gl_FragColor = vec4((beams * uAir.w * (1.0 - 0.85 * sky) + haze * uAir.z * (1.0 - sky)) * phase, 0.0, 0.0, 1.0);
    }
`;

// The headlight glare: the bright pass at a quarter of the frame smeared along the screen's horizontal, as a lens
// streaks a lamp. Run twice, at a step of 1 and of 7 texels, for a long thin streak from 15 taps a pass. The weights run
// out to nothing at the last tap: cut off at a quarter they gave each streak square ends, and a tunnel's lamps were
// white blocks. The first pass takes only what is well over the bright pass's own line (uFrom): white paint in a
// headlight is bright, and is no lamp
const GFX_STREAK = `
    uniform sampler2D tSource;
    uniform vec2 uTexel;
    uniform float uStep;
    uniform float uFrom;
    varying vec2 vUv;
    vec3 lamp(vec2 at) {
        vec3 c = texture2D(tSource, at).rgb;
        float most = max(c.r, max(c.g, c.b));
        return c * max(0.0, most - uFrom) / max(most, 0.001);
    }
    void main() {
        vec3 c = lamp(vUv);
        float total = 1.0;
        for (int i = 1; i <= 7; i++) {
            float w = 1.0 - float(i) / 8.0;
            w *= w;
            vec2 o = vec2(float(i) * uStep * uTexel.x, 0.0);
            c += (lamp(vUv + o) + lamp(vUv - o)) * w;
            total += 2.0 * w;
        }
        gl_FragColor = vec4(c / total, 1.0);
    }
`;

// Edge smoothing after the composite (FXAA, the small form): five taps find the edge's direction, and two or four
// along it blend across it. It reads the display-encoded frame, as FXAA expects
const GFX_SMOOTH = `
    uniform sampler2D tSource;
    uniform vec2 uTexel;
    varying vec2 vUv;
    void main() {
        vec3 nw = texture2D(tSource, vUv + vec2(-1.0, -1.0) * uTexel).rgb;
        vec3 ne = texture2D(tSource, vUv + vec2(1.0, -1.0) * uTexel).rgb;
        vec3 sw = texture2D(tSource, vUv + vec2(-1.0, 1.0) * uTexel).rgb;
        vec3 se = texture2D(tSource, vUv + vec2(1.0, 1.0) * uTexel).rgb;
        vec4 m = texture2D(tSource, vUv);
        vec3 weights = vec3(0.299, 0.587, 0.114);
        float lnw = dot(nw, weights), lne = dot(ne, weights), lsw = dot(sw, weights), lse = dot(se, weights), lm = dot(m.rgb, weights);
        float lo = min(lm, min(min(lnw, lne), min(lsw, lse)));
        float hi = max(lm, max(max(lnw, lne), max(lsw, lse)));
        vec2 dir = vec2(-((lnw + lne) - (lsw + lse)), (lnw + lsw) - (lne + lse));
        float reduce = max((lnw + lne + lsw + lse) * (0.25 / 8.0), 1.0 / 128.0);
        float scale = 1.0 / (min(abs(dir.x), abs(dir.y)) + reduce);
        dir = clamp(dir * scale, vec2(-8.0), vec2(8.0)) * uTexel;
        vec3 a = 0.5 * (texture2D(tSource, vUv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tSource, vUv + dir * (2.0 / 3.0 - 0.5)).rgb);
        vec3 b = a * 0.5 + 0.25 * (texture2D(tSource, vUv - dir * 0.5).rgb + texture2D(tSource, vUv + dir * 0.5).rgb);
        float lb = dot(b, weights);
        gl_FragColor = vec4(lb < lo || lb > hi ? a : b, 1.0);
    }
`;

// Light shafts: march from each pixel toward the sun's screen position and
// gather bright sky (depth 1) on the way, fading with distance
const GFX_SHAFTS = `
    uniform sampler2D tScene;
    uniform sampler2D tDepth;
    uniform vec2 uSun;
    varying vec2 vUv;
    void main() {
        const int STEPS = 24;
        vec2 delta = (uSun - vUv) * (0.9 / float(STEPS));
        vec2 uv = vUv;
        float decay = 1.0;
        vec3 acc = vec3(0.0);
        for (int i = 0; i < STEPS; i++) {
            uv += delta;
            vec2 sampleUv = clamp(uv, 0.0, 1.0);
            if (texture2D(tDepth, sampleUv).r >= 0.9999) {
                vec3 c = texture2D(tScene, sampleUv).rgb;
                float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
                acc += c * smoothstep(0.6, 2.0, luma) * decay;
            }
            decay *= 0.95;
        }
        gl_FragColor = vec4(min(acc / float(STEPS), vec3(4.0)), 1.0);
    }
`;

// What the occlusion leaves of a colour. It keeps the sky's light away and not the sun's: what is bright keeps most of its own.
// A pale thing in a corner is lit by its neighbours, which gives some back in its own colour (the same paper's fit)
const GFX_AO_ON = `
    vec3 aoOn(vec3 color, float read) {
        float open = min(1.0, read * 2.06);
        float lit = dot(color, vec3(0.2126, 0.7152, 0.0722));
        open = mix(open, 1.0, 0.6 * smoothstep(0.25, 1.1, lit));
        vec3 tone = clamp(color * 1.6, 0.0, 0.9);
        vec3 back = ((open * (2.0404 * tone - 0.3324) + (-4.7951 * tone + 0.6417)) * open + (2.7552 * tone + 0.6903)) * open;
        return color * max(vec3(open), back);
    }
`;

// The most points of a tunnel's middle line the wet road's mirror reads (Graphics.setDry)
const GFX_DRY_POINTS = 24;
const GFX_COMPOSITE = `
    uniform sampler2D tScene;
    uniform sampler2D tBloom;
    uniform sampler2D tDepth;
    uniform sampler2D tShafts;
    uniform mat4 uProjInv;
    uniform mat4 uCamWorld;
    uniform vec3 uFogColor;
    uniform vec3 uHeightFog; // density at base height, base height, falloff per metre
    uniform float uHeightFogOn;
    uniform float uShafts;
    uniform float uFogReach;
    uniform float uExposure;
    uniform float uBloom;
    uniform float uVignette;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uSpeed;
    uniform float uTime;
    uniform float uFlash;
    uniform vec3 uTint;
    // The effects (js/effects.js); each at 0 leaves the frame as it was before it
    uniform sampler2D tAO;
    uniform float uAO;
    uniform float uSharp;
    uniform sampler2D tStreak;
    uniform float uStreak;
    uniform float uWet;
    uniform float uTrace;
    // The tunnel over the road near the camera (Graphics.setDry): points of its middle line and the metres in from the portal
    uniform vec4 uDry[${GFX_DRY_POINTS}];
    uniform float uDryCount;
    uniform float uDryHalf;
    uniform float uLamp;
    uniform float uGrade;
    uniform vec3 uGradeShadow;
    uniform vec3 uGradeLight;
    uniform float uGradeCurve;
    uniform float uGradeDepth;
    uniform sampler2D tCloud;
    uniform float uCloud;
    // The sun's light in the air (GFX_AIR), in the sun's colour
    uniform sampler2D tAir;
    uniform vec3 uAirLight;
    uniform float uAirOn;
    varying vec2 vUv;

    // Same ACES fit three.js uses for ACESFilmicToneMapping
    vec3 RRTAndODTFit(vec3 v) {
        vec3 a = v * (v + 0.0245786) - 0.000090537;
        vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
        return a / b;
    }
    vec3 acesFilmic(vec3 color) {
        const mat3 ACESInputMat = mat3(
            vec3(0.59719, 0.07600, 0.02840),
            vec3(0.35458, 0.90834, 0.13383),
            vec3(0.04823, 0.01566, 0.83777));
        const mat3 ACESOutputMat = mat3(
            vec3(1.60475, -0.10208, -0.00327),
            vec3(-0.53108, 1.10813, -0.07276),
            vec3(-0.07367, -0.00605, 1.07602));
        color *= uExposure / 0.6;
        color = ACESInputMat * color;
        color = RRTAndODTFit(color);
        color = ACESOutputMat * color;
        return clamp(color, 0.0, 1.0);
    }
    float grainHash(vec2 p) {
        p = fract(p * vec2(443.897, 441.423));
        p += dot(p, p.yx + 19.19);
        return fract((p.x + p.y) * p.x);
    }

    // How much of the rain lies on the road at a place: all of it in the open, none a few metres into a tunnel but the
    // tyres' tracks, that fade as they go in, on the right-hand lane of who goes in (as the road's own shader has it:
    // RoadSurface.WET)
    float rainOn(vec3 at) {
        float best = 1e4;
        float inside = -60.0;
        float lane = 1.0;
        for (int i = 0; i < ${GFX_DRY_POINTS - 1}; i++) {
            if (float(i) + 1.5 > uDryCount) break;
            vec4 a = uDry[i];
            vec4 b = uDry[i + 1];
            vec2 run = b.xz - a.xz;
            float along = dot(run, run);
            if (along > 400.0) continue;
            float t = clamp(dot(at.xz - a.xz, run) / max(along, 1e-4), 0.0, 1.0);
            float far = distance(at.xz, a.xz + run * t);
            if (far < best && abs(at.y - mix(a.y, b.y, t)) < 3.0) {
                best = far;
                inside = mix(a.w, b.w, t);
                lane = dot(at.xz - a.xz, vec2(-run.y, run.x)) * (b.w - a.w);
            }
        }
        if (best > uDryHalf + 5.0) return 1.0;
        float dry = smoothstep(0.5, 8.0, inside);
        float track = (abs(best - uDryHalf * 0.5) - 0.85) / 0.4;
        return mix(1.0, step(0.0, lane) * exp(-track * track) * exp(-max(inside, 0.0) / 30.0) * 0.7, dry);
    }

    #ifdef ROAD_TRACE
    // The perspective camera looks along -Z. Compare in metres so the
    // thickness of a hit stays bounded at the far end of the road.
    vec2 projectRay(vec3 p) {
        return 0.5 - 0.5 * p.xy / (p.z * vec2(uProjInv[0][0], uProjInv[1][1]));
    }
    float rayGap(vec3 p) {
        float z = texture2D(tDepth, projectRay(p)).r * 2.0 - 1.0;
        return -p.z - 1.0 / (z * uProjInv[2][3] + uProjInv[3][3]);
    }
    vec3 wetReflection(vec3 base, vec3 origin, vec3 normal, vec3 world, float strength) {
        vec3 incident = normalize(origin);
        // Small, fixed variations in the surface normal scatter the hard
        // outlines of kerbs and windows across the aggregate.
        // Reduce the coordinates before hashing. Far from the origin the
        // hash's first multiply otherwise rounds away the fractional part.
        vec2 cell = mod(floor(world.xz * 48.0), vec2(199.0, 211.0));
        vec2 grit = vec2(grainHash(cell), grainHash(cell.yx + 7.0)) - 0.5;
        vec3 ray = reflect(incident, normal);
        ray.xy += grit * vec2(0.009, 0.023);
        if (ray.z > -0.08) return base;
        float low = 0.0;
        float high = 0.0;
        float confidence = 1.0;
        for (int i = 1; i <= 12; i++) {
            high = float(i * i) * 0.4;
            vec3 samplePoint = origin + ray * high;
            vec2 uv = projectRay(samplePoint);
            if (any(greaterThan(abs(uv - 0.5), vec2(0.5)))) return base;
            if (rayGap(samplePoint) > 0.0) {
                // Reject silhouettes floating in front of the reflecting surface.
                for (int j = 0; j < 4; j++) {
                    float mid = (low + high) * 0.5;
                    if (rayGap(origin + ray * mid) > 0.0) high = mid;
                    else low = mid;
                }
                confidence = 1.0 - smoothstep(0.7, 2.0, rayGap(origin + ray * high));
                break;
            }
            low = high;
        }
        // A ray clear to the end of the march samples the distant sky or
        // hillside there. Fade out at screen edges and at the point of contact.
        vec2 uv = projectRay(origin + ray * high);
        vec2 edge = min(uv, 1.0 - uv);
        confidence *= smoothstep(0.0, 0.08, min(edge.x, edge.y)) * smoothstep(0.2, 1.0, high);
        float grazing = 1.0 - clamp(dot(-incident, normal), 0.0, 1.0);
        // Water collects unevenly. Anchor the patches to the land as the camera moves.
        vec2 p = world.xz;
        float pool = smoothstep(-1.0, 1.0, sin(p.x * 1.7 + sin(p.y * 2.9)) + sin(p.y * 1.1 - p.x * 0.7) + 0.5 * sin(dot(p, vec2(7.1, 5.3))));
        float film = mix(0.24, 1.0, pool) * (0.16 + 0.42 * pow(grazing, 3.0));
        // A drop between the camera and the hill can be brighter than
        // the whole hill. Trim isolated highlights before spreading the image.
        vec2 blur = vec2(0.003, 0.009) * (1.4 - pool * 0.8);
        vec3 a = texture2D(tScene, uv - blur).rgb;
        vec3 b = texture2D(tScene, uv + blur).rgb;
        vec3 c = texture2D(tScene, uv + vec2(blur.x, -blur.y) * 0.4).rgb;
        vec3 d = texture2D(tScene, uv + vec2(-blur.x, blur.y) * 0.4).rgb;
        vec3 brightest = max(max(a, b), max(c, d));
        vec3 reflected = (a + b + c + d - brightest) / 3.0;
        return mix(base, min(reflected, vec3(2.0)), film * confidence * strength);
    }
    #endif

    ${GFX_AO_ON}
    void main() {
        vec2 fromCenter = vUv - 0.5;
        float radius = length(fromCenter);

        vec3 color = texture2D(tScene, vUv).rgb;
        // (frames joined over time come out a little soft: each pixel goes away from the mean of its four neighbours, no
        // further than they reach)
        if (uSharp > 0.0) {
            vec2 px = 1.0 / vec2(textureSize(tScene, 0));
            vec3 n = texture2D(tScene, vUv + vec2(0.0, px.y)).rgb, s = texture2D(tScene, vUv - vec2(0.0, px.y)).rgb;
            vec3 e = texture2D(tScene, vUv + vec2(px.x, 0.0)).rgb, w = texture2D(tScene, vUv - vec2(px.x, 0.0)).rgb;
            color = clamp(color + (color - 0.25 * (n + s + e + w)) * uSharp, min(color, min(min(n, s), min(e, w))), max(color, max(max(n, s), max(e, w))));
        }

        // Radial blur toward the screen edges sells speed without touching
        // the centre of the view, where the rider is looking
        if (uSpeed > 0.001) {
            float amount = uSpeed * smoothstep(0.18, 0.75, radius) * 0.07;
            vec3 acc = color;
            for (int i = 1; i <= 5; i++) {
                acc += texture2D(tScene, vUv - fromCenter * amount * (float(i) / 5.0)).rgb;
            }
            color = acc / 6.0;
        }

        // Ambient occlusion: before the fog and the haze of the air are mixed in by the composite, so the far land
        // keeps its blue (the occlusion is gone by its fade distance in any case)
        // (with the frames joined over time it is in the picture already: js/steady.js)
        if (uAO > 0.5) {
            color = aoOn(color, texture2D(tAO, vUv).r);
        }

        // The wet road mirrors what is bright above it: the bloom of each lamp and headlight is drawn out downward
        // over flat ground near the camera, as a streak of light on wet asphalt
        if (uWet > 0.001) {
            // The derivatives come before any branch on the depth: they are not defined inside one
            float depth = texture2D(tDepth, vUv).r;
            vec4 view = uProjInv * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
            vec3 world = (uCamWorld * vec4(view.xyz / view.w, 1.0)).xyz;
            vec3 n = normalize(cross(dFdx(world), dFdy(world)) + vec3(0.0, 1e-6, 0.0));
            #ifdef ROAD_TRACE
            vec3 origin = view.xyz / view.w;
            vec3 normal = normalize(cross(dFdx(origin), dFdy(origin)) + vec3(0.0, 1e-7, 0.0));
            #endif
            if (depth < 0.9999) {
                float level = smoothstep(0.82, 0.96, abs(n.y));
                float reach = level * (1.0 - smoothstep(40.0, 140.0, length(world - uCamWorld[3].xyz))) * uWet;
                if (reach > 0.01 && uDryCount > 1.5) reach *= rainOn(world);
                if (reach > 0.01) {
                    #ifdef ROAD_TRACE
                    float film = reach * smoothstep(0.45, 1.2, uCamWorld[3].y - world.y) * (1.0 - smoothstep(18.0, 42.0, -origin.z));
                    if (uTrace > 0.5 && film > 0.01) color = wetReflection(color, origin, normal, world, film);
                    #endif
                    // Twelve taps up the screen from a start that differs from pixel to pixel, so a small light
                    // draws a smooth streak and not a row of dots
                    vec3 mirrored = vec3(0.0);
                    float jitter = grainHash(gl_FragCoord.xy);
                    for (int i = 0; i < 12; i++) {
                        float f = (float(i) + jitter) / 12.0;
                        vec2 uv = vUv + vec2(0.0, f * 0.24);
                        if (uv.y < 1.0) mirrored += texture2D(tBloom, uv).rgb * (1.0 - f) * (8.0 / 12.0);
                    }
                    color += mirrored * reach * 0.8 * uBloom * uLamp;
                }
            }
        }

        // Height fog: the fog thickens toward the floor. Integrate an
        // exponentially falling density along the view ray; sky pixels (depth
        // 1) reach as far as uFogReach, which gives the mist band at the horizon
        if (uHeightFogOn > 0.5) {
            float depth = texture2D(tDepth, vUv).r;
            vec4 view = uProjInv * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
            vec3 origin = uCamWorld[3].xyz;
            vec3 ray = (uCamWorld * vec4(view.xyz / view.w, 1.0)).xyz - origin;
            float rayLength = max(length(ray), 1e-4);
            // The fog starts 15 m out along the ray: any fog that starts at the
            // camera tints the road at the bike's wheels, so the near road
            // stays exactly clear and only the distance thickens
            const float fogNear = 15.0;
            float reach = max(min(rayLength, uFogReach) - fogNear, 0.0);
            float slope = uHeightFog.z * ray.y / rayLength;
            // Density never exceeds the base density: below the base height it
            // stays flat, so a camera low in a valley does not fog the road at
            // its feet
            float height = origin.y + ray.y / rayLength * fogNear - uHeightFog.y;
            float tau;
            if (height >= 0.0) {
                float atOrigin = uHeightFog.x * exp(-uHeightFog.z * height);
                tau = atOrigin * (abs(slope) < 1e-4 ? reach : (1.0 - exp(-slope * reach)) / slope);
            } else {
                float rise = ray.y / rayLength;
                float level = rise > 1e-4 ? min(-height / rise, reach) : reach;
                tau = uHeightFog.x * level;
                float rest = reach - level;
                if (rest > 0.0) {
                    tau += uHeightFog.x * (abs(slope) < 1e-4 ? rest : (1.0 - exp(-slope * rest)) / slope);
                }
            }
            float amount = 1.0 - exp(-min(tau, 6.0));
            color = mix(color, uFogColor, amount);
        }

        if (uAirOn > 0.5) color += uAirLight * texture2D(tAir, vUv).r;

        // The sea of cloud (CloudSea): over the land and its fog, and over the glow of what it hides
        float clouded = 0.0;
        if (uCloud > 0.5) {
            vec4 cloud = texture2D(tCloud, vUv);
            color = color * (1.0 - cloud.a) + cloud.rgb;
            clouded = cloud.a;
        }

        if (uShafts > 0.0) {
            color += texture2D(tShafts, vUv).rgb * uShafts;
        }

        color += texture2D(tBloom, vUv).rgb * uBloom * (1.0 - 0.85 * clouded);
        if (uStreak > 0.001) color += texture2D(tStreak, vUv).rgb * vec3(0.8, 0.9, 1.0) * uStreak;
        color += vec3(0.75, 0.82, 1.0) * uFlash;

        color = acesFilmic(color);

        // Grade in display-referred space
        float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
        color = mix(vec3(luma), color, uSaturation);
        // Contrast as a power about mid grey (0.18 linear): the old (c - 0.5) * k + 0.5 in linear light sent every
        // value under 0.5 - 0.5 / k to zero (under sRGB 37 at k 1.04), so shaded land, dark forest and tyres crushed to
        // black. A power never goes below zero and keeps the order of the darks
        color = 0.18 * pow(max(color, vec3(0.0)) / 0.18, vec3(uContrast));
        color *= uTint;

        // The colour grade of the time of day (GFX_GRADES): in a display-like power of 1 / 2.2, an S-curve of contrast
        // about 0.4, then the darks cooled and the brights warmed by their lightness
        // The sky and the land past GRADE_FAR are not graded: their colours are held to the owner's photos by distance
        // (world-haze), and the grade is for the near scene
        float gradeShare = uGrade;
        if (uGrade > 0.001 && uGradeDepth > 0.5) {
            float depth = texture2D(tDepth, vUv).r;
            vec4 view = uProjInv * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
            gradeShare *= depth >= 0.9999 ? 0.0 : 1.0 - smoothstep(400.0, 1000.0, length(view.xyz / view.w));
        }
        if (gradeShare > 0.001) {
            vec3 g = pow(clamp(color, 0.0, 1.0), vec3(1.0 / 2.2));
            // About 0.4 (a frame's middle in display terms): a power each side, so black and white stay where they are
            float k = 1.0 + uGradeCurve * 2.0;
            vec3 lo = 0.4 * pow(g / 0.4, vec3(k));
            vec3 hi = 1.0 - 0.6 * pow((1.0 - g) / 0.6, vec3(k));
            g = mix(lo, hi, step(0.4, g));
            float light = dot(g, vec3(0.2126, 0.7152, 0.0722));
            g *= mix(uGradeShadow, uGradeLight, smoothstep(0.05, 0.75, light));
            color = mix(color, pow(max(g, vec3(0.0)), vec3(2.2)), gradeShare);
        }

        float vig = smoothstep(0.35, 0.95, radius);
        color *= 1.0 - uVignette * vig * vig;

        color = clamp(color, 0.0, 1.0);
        // Linear -> sRGB
        color = mix(color * 12.92, 1.055 * pow(color, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, color));

        // Dither hides banding in the smooth sky gradients
        color += (grainHash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0 * 1.6;

        gl_FragColor = vec4(color, 1.0);
    }
`;

// Water surfaces register here so Graphics.update() can drift their ripples
const GFX_WATER_MATERIALS = [];

// Tileable ripple normal map: a sum of sine waves with whole-number
// frequencies, so the pattern repeats without a seam
function makeWaterNormalTexture(size = 256) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const waves = [
        [1, 2, 0.0, 1.0], [2, -1, 1.3, 0.8], [3, 1, 2.1, 0.55], [-2, 3, 0.7, 0.5],
        [5, 2, 4.2, 0.3], [-4, 5, 5.5, 0.26], [7, -3, 3.3, 0.18], [6, 7, 1.9, 0.14]
    ];
    const tau = Math.PI * 2;
    const height = (x, y) => {
        let h = 0;
        for (const [fx, fy, phase, amp] of waves) {
            h += Math.sin((x * fx + y * fy) * tau + phase) * amp;
        }
        return h;
    };

    const image = ctx.createImageData(size, size);
    const step = 1 / size;
    for (let py = 0; py < size; py++) {
        for (let px = 0; px < size; px++) {
            const x = px / size;
            const y = py / size;
            const dx = (height(x + step, y) - height(x - step, y)) * 0.045 * size / 256;
            const dy = (height(x, y + step) - height(x, y - step)) * 0.045 * size / 256;
            const inv = 1 / Math.sqrt(dx * dx * 1e4 + dy * dy * 1e4 + 1);
            const i = (py * size + px) * 4;
            image.data[i] = (-dx * 100 * inv * 0.5 + 0.5) * 255;
            image.data[i + 1] = (-dy * 100 * inv * 0.5 + 0.5) * 255;
            image.data[i + 2] = (inv * 0.5 + 0.5) * 255;
            image.data[i + 3] = 255;
        }
    }
    ctx.putImageData(image, 0, 0);

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(90, 90);
    texture.anisotropy = 8;
    return texture;
}

// Lake surface: glossy, sky-reflecting, with drifting ripples that break up
// the sun's reflection into glitter
function createWaterMaterial() {
    const material = new THREE.MeshStandardMaterial({
        color: 0x1d5f7d,
        roughness: 0.14,
        metalness: 0.65,
        envMapIntensity: 1.5,
        normalMap: makeWaterNormalTexture(),
        normalScale: new THREE.Vector2(0.55, 0.55)
    });
    GFX_WATER_MATERIALS.push(material);
    // Unregister when the leg is torn down
    material.addEventListener('dispose', () => {
        const index = GFX_WATER_MATERIALS.indexOf(material);
        if (index >= 0) GFX_WATER_MATERIALS.splice(index, 1);
    });
    return material;
}

// Frozen lake: pale, glossy and still, so it reads as ice and not as water
function createIceMaterial() {
    return new THREE.MeshStandardMaterial({
        color: 0xcfe3ee,
        roughness: 0.2,
        metalness: 0.1,
        envMapIntensity: 1.2,
        normalMap: makeWaterNormalTexture(),
        normalScale: new THREE.Vector2(0.15, 0.15)
    });
}

class Graphics {
    // Where everything in a scene stands is worked out by three.js once a frame, the hidden with the seen: about 2,500 of
    // a leg's 3,600 objects are hidden (the riders and cars of the traffic that is not near, rock behind the eye). This
    // scene passes them over. What is hidden is marked, so the frame that shows it works it out, and all it holds; a call
    // to updateMatrixWorld on any object in it still does all of that object, as three.js does. The levels of a THREE.LOD
    // are all worked out, the hidden one too: the renderer changes the level as it draws, after this, and the level
    // that came in stood for one frame where the vehicle had been when it was last drawn, a double some way behind it
    static passHidden(scene) {
        const plain = THREE.Object3D.prototype.updateMatrixWorld;
        const step = (o, moved) => {
            if (o.matrixAutoUpdate) o.updateMatrix();
            if (o.matrixWorldNeedsUpdate || moved) {
                if (o.matrixWorldAutoUpdate === true) {
                    if (o.parent === null) o.matrixWorld.copy(o.matrix);
                    else o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix);
                }
                o.matrixWorldNeedsUpdate = false;
                moved = true;
            }
            const all = o.children;
            for (let i = 0; i < all.length; i++) {
                const c = all[i];
                if (!c.visible && !o.isLOD) { if (moved) c.matrixWorldNeedsUpdate = true; }
                // (a camera or a skinned mesh has more to do)
                else if (c.updateMatrixWorld !== plain) c.updateMatrixWorld(moved);
                else step(c, moved);
            }
        };
        scene.updateMatrixWorld = force => step(scene, force === true);
        return scene;
    }

    // Whether this machine's WebGL draws to float targets, asked before the renderer is made: the canvas is made with it
    static floatTargets() {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return false;
        const has = !!gl.getExtension('EXT_color_buffer_float');
        const lose = gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
        return has;
    }

    constructor(renderer, scene, camera) {
        this.renderer = renderer;
        this.scene = scene;
        this.camera = camera;
        this.time = 0;
        this.timeKey = 'golden';
        this.weatherType = 'clear';
        this.speedRatio = 0;
        this.flash = 0;
        // What the eye gains in a tunnel (Game.updateTubeAdaptation): a factor on the exposure, 1 in the open
        this.adaptation = 1;
        this.sunDirection = new THREE.Vector3(0.5, 0.8, 0).normalize();
        this.lastColorScan = 0;
        this.linearFogColor = new THREE.Color();
        this.bufferSize = new THREE.Vector2();
        this.seenTextures = new WeakSet();
        this.seenGeometries = new WeakSet();
        Graphics.watchAdds();

        // HDR post-processing needs float render targets (WebGL2). Without
        // them the renderer tone-maps straight to the canvas instead.
        const caps = renderer.capabilities;
        this.postEnabled = !!(caps.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float'));

        // The depth texture feeds height fog and light shafts. The mobile
        // multisampled-render-to-texture path is a different, unexamined
        // branch in three, so there the atmosphere stays off.
        this.atmosphereSupported = this.postEnabled && !renderer.extensions.has('WEBGL_multisampled_render_to_texture');
        this.atmosphere = null;
        this.shaftsActive = false;
        this.ringStrength = 1;
        // Sky values by time and weather, resolved once (see resolveSky)
        this.skyCache = new Map();
        // The sky values as the last write left them, before fog thickens them
        this.skyBase = { fogBlend: 0, mountains: 0 };
        // How much of the sky's weather is fog (0 to 1)
        this.fogShare = 0;
        // Frames drawn, and the environment bakes: a bake costs about one frame
        this.frames = 0;
        this.stats = { envBakes: 0, lastBakeFrame: 0 };
        // Where in a blend (0 to 1) the sky was written, and where it was last baked
        this.skyBlend = 0;
        this.bakedBlend = 0;
        this.sunScreen = new THREE.Vector2();
        this.sunView = new THREE.Vector3();

        if (this.postEnabled) {
            renderer.toneMapping = THREE.NoToneMapping;
            renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
            this.setupPost();
        } else {
            renderer.toneMapping = THREE.ACESFilmicToneMapping;
            renderer.outputColorSpace = THREE.SRGBColorSpace;
        }

        this.createSky();
        this.pmrem = new THREE.PMREMGenerator(renderer);
        this.setTimeOfDay('golden', null);
    }

    createSky() {
        this.skyUniforms = {
            uZenith: { value: new THREE.Color() },
            uMid: { value: new THREE.Color() },
            uHorizon: { value: new THREE.Color() },
            uHorizonSpan: { value: Graphics.HORIZON_SPAN },
            uSunDir: { value: this.sunDirection.clone() },
            uSunColor: { value: new THREE.Color(1, 1, 1) },
            uGlowColor: { value: new THREE.Color() },
            uCloudLit: { value: new THREE.Color() },
            uCloudShadow: { value: new THREE.Color() },
            uMountain: { value: new THREE.Color() },
            uSunIntensity: { value: 20 },
            uGlow: { value: 1 },
            uCoverage: { value: 0.4 },
            uCumulus: { value: 0 },
            uTowers: { value: 0 },
            uTime: { value: 0 },
            uStars: { value: 0 },
            uFogBlend: { value: 0 },
            uMoon: { value: 0 },
            uMountains: { value: 1 },
            tPanorama: { value: null }
        };

        // Panorama the dome samples (see GFX_SKY_BAKE_FRAGMENT)
        const floatTargets = this.renderer.capabilities.isWebGL2 && this.renderer.extensions.has('EXT_color_buffer_float');
        this.panoramaTarget = new THREE.WebGLRenderTarget(2048, 512, {
            type: floatTargets ? THREE.HalfFloatType : THREE.UnsignedByteType,
            format: THREE.RGBAFormat,
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            wrapS: THREE.RepeatWrapping,
            wrapT: THREE.ClampToEdgeWrapping,
            depthBuffer: false,
            stencilBuffer: false
        });
        this.panoramaMaterial = new THREE.ShaderMaterial({
            uniforms: this.skyUniforms,
            vertexShader: GFX_QUAD_VERTEX,
            fragmentShader: GFX_SKY_BAKE_FRAGMENT,
            depthTest: false,
            depthWrite: false,
            toneMapped: false
        });
        this.panoramaScene = new THREE.Scene();
        const panoramaQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.panoramaMaterial);
        panoramaQuad.frustumCulled = false;
        this.panoramaScene.add(panoramaQuad);
        this.panoramaCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this.panoramaAge = Infinity;
        this.skyMaterial = new THREE.ShaderMaterial({
            uniforms: this.skyUniforms,
            vertexShader: GFX_SKY_VERTEX,
            fragmentShader: GFX_SKY_FRAGMENT,
            // fwidth() in the star field; WebGL2 has it built in
            extensions: { derivatives: true },
            side: THREE.BackSide,
            depthWrite: false,
            depthFunc: THREE.LessEqualDepth,
            fog: false,
            // Tone-mapped by the composite pass, or here when there is none
            toneMapped: !this.postEnabled
        });
        this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.skyMaterial);
        this.skyMesh.frustumCulled = false;
        // Drawn after every opaque mesh so hidden sky pixels are depth-rejected
        this.skyMesh.renderOrder = 1000;
        this.skyMesh.userData.isSky = true;
        this.scene.add(this.skyMesh);

        // Separate small dome for baking the environment map: the cube camera
        // PMREM uses has a short far plane and must not see the sun disc
        // (a tiny HDR spike turns into fireflies on glossy paint)
        this.envUniforms = THREE.UniformsUtils.clone(this.skyUniforms);
        this.envMaterial = new THREE.ShaderMaterial({
            uniforms: this.envUniforms,
            vertexShader: `
                varying vec3 vDir;
                void main() {
                    vDir = position;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: GFX_SKY_FRAGMENT,
            extensions: { derivatives: true },
            side: THREE.BackSide,
            depthWrite: false,
            fog: false,
            toneMapped: false
        });
        this.envScene = new THREE.Scene();
        this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), this.envMaterial));

        // (assigned after the clone above: render target textures cannot be cloned)
        this.skyUniforms.tPanorama.value = this.panoramaTarget.texture;
    }

    // The sky mesh lives in the game scene, which is emptied between legs
    ensureSkyInScene() {
        if (this.skyMesh.parent !== this.scene) {
            this.scene.add(this.skyMesh);
        }
    }

    // Per-leg depth atmosphere (height fog, light shafts) and far-ring strength.
    // `atmosphere` is a { heightFog, shafts }, `render` its { ring }, `baseY`
    // the lowest road height of the part. Pass null to reset. The ring strength
    // is read when the sky is written, so set this before the sky. Height fog
    // and shafts need the depth texture and stay off without it.
    // The storm clouds over the ridges, 0 to 1 (the look's `towers`): on the panorama, so they cost a frame nothing
    setTowers(value) {
        const towers = value || 0;
        if (this.skyUniforms.uTowers.value === towers) return;
        this.skyUniforms.uTowers.value = towers;
        this.panoramaAge = Infinity;
    }

    setAtmosphere(atmosphere, render, baseY = 0) {
        this.setRingStrength(render && render.ring !== undefined ? render.ring : 1);
        this.atmosphere = atmosphere && this.atmosphereSupported
            ? { heightFog: atmosphere.heightFog, shafts: atmosphere.shafts || 0, baseY }
            : null;
    }

    // The camera's projection as GL has it, depth from -1 to 1: the passes that read the depth are written for that, and
    // WebGPU's runs from 0 to 1
    static glView(camera) {
        const m = (Graphics.glMatrix || (Graphics.glMatrix = new THREE.Matrix4())).copy(camera.projectionMatrix);
        if (camera.coordinateSystem === THREE.WebGPUCoordinateSystem) for (let c = 0; c < 16; c += 4) m.elements[c + 2] = 2 * m.elements[c + 2] - m.elements[c + 3];
        return m;
    }

    // How high the horizon's pale colour reaches up the sky before the mid colour takes over (the sine of the
    // elevation): a leg's sky keeps it low; a world's is wider (WorldLooks.horizonSpan)
    static get HORIZON_SPAN() { return 0.22; }

    setHorizonSpan(value) {
        if (!this.skyUniforms || this.skyUniforms.uHorizonSpan.value === value) return;
        this.skyUniforms.uHorizonSpan.value = value;
        // The panorama is baked with it
        this.panoramaAge = Infinity;
    }

    // The far ring's strength, under whatever the weather leaves of it
    setRingStrength(value) {
        if (value === this.ringStrength) return;
        this.ringStrength = value;
        this.skyBase.mountains = (1 - this.skyBase.fogBlend) * value;
        this.skyUniforms.uMountains.value = this.skyBase.mountains;
    }

    setTimeOfDay(timeKey, config) {
        this.timeKey = SKY_PRESETS[timeKey] ? timeKey : 'golden';
        this.timeConfig = config || this.timeConfig || null;
        this.applySky();
    }

    // The sky at the horizon is the colour the fog takes far land to. In rain and snow it is lighter than that: a ridge
    // gone into the rain is still a dark thing with the light sky behind it, never lighter than the cloud over it
    writeHorizon(fog) {
        const horizon = this.skyUniforms.uHorizon.value.copy(fog);
        if (this.wetShare > 0) {
            const lift = 1 + Graphics.WET_LIFT * this.wetShare;
            horizon.setRGB(Math.min(1, horizon.r * lift), Math.min(1, horizon.g * lift), Math.min(1, horizon.b * lift));
        }
    }
    static get WET_LIFT() { return 0.3; }

    setWeather(type) {
        this.weatherType = type || 'clear';
        this.applySky();
    }

    setSunOffset(offset) {
        if (!offset) return;
        this.sunDirection.set(offset.x, offset.y, offset.z || 0).normalize();
        this.skyUniforms.uSunDir.value.copy(this.sunDirection);
    }

    // The sky for a time and a weather as plain values, the same object every
    // time for the same arguments. Nothing is written until writeSky.
    resolveSky(timeKey, weatherType, config = this.timeConfig) {
        const key = SKY_PRESETS[timeKey] ? timeKey : 'golden';
        const cacheKey = `${key}|${weatherType}|${config ? key : ''}`;
        const cached = this.skyCache.get(cacheKey);
        if (cached && cached.config === config) return cached;

        const preset = SKY_PRESETS[key];
        const weather = SKY_WEATHER[weatherType] || {};
        const pick = (name) => (weather[name] !== undefined ? weather[name] : preset[name]);
        const sunScale = weather.sunScale !== undefined ? weather.sunScale : 1;
        // Overcast weather at night or dusk must not paint a daytime sky
        let dim = 1;
        if ((weatherType === 'rain' || weatherType === 'snow') && (key === 'night' || key === 'twilight')) {
            dim = key === 'night' ? 0.08 : (weatherType === 'snow' ? 0.6 : 0.7);
        }
        const values = {
            timeKey: key,
            weatherType,
            config,
            zenith: pick('zenith'),
            mid: pick('mid'),
            glow: preset.glow,
            cloudLit: pick('cloudLit'),
            cloudShadow: pick('cloudShadow'),
            mountain: preset.mountain,
            coverage: pick('coverage'),
            cumulus: pick('cumulus'),
            stars: pick('stars'),
            moon: preset.moon ? 1 : 0,
            sunIntensity: preset.sunIntensity * sunScale,
            glowStrength: preset.glowStrength * (0.25 + 0.75 * sunScale),
            fogBlend: weather.fogBlend || 0,
            fogShare: weatherType === 'fog' ? 1 : 0,
            wetShare: weatherType === 'rain' || weatherType === 'snow' ? 1 : 0,
            dim,
            sunColor: config && config.sunColor !== undefined ? (preset.moon ? 0xdfe8ff : config.sunColor) : undefined,
            sunOffset: config && config.sunOffset ? config.sunOffset : undefined,
            saturation: (weather.saturation !== undefined ? weather.saturation : 1) * preset.saturation,
            contrast: preset.contrast,
            tint: preset.tint,
            bloom: preset.bloom,
            threshold: preset.threshold ?? 1.0
        };
        this.skyCache.set(cacheKey, values);
        return values;
    }

    // The sky between two resolved skies, `t` of the way to `b`. Colours and
    // numbers blend; what has no middle (the moon, the names) switches at 0.5.
    blendSky(a, b, t, out = this.skyBlendValues || (this.skyBlendValues = {})) {
        const near = t < 0.5 ? a : b;
        const number = (x, y) => x + (y - x) * t;
        const colour = (x, y) => AtmosphereTrack.lerpHex(x, y, t);
        out.timeKey = near.timeKey;
        out.weatherType = near.weatherType;
        out.config = near.config;
        ['zenith', 'mid', 'glow', 'cloudLit', 'cloudShadow', 'mountain', 'tint'].forEach(name => { out[name] = colour(a[name], b[name]); });
        ['coverage', 'cumulus', 'stars', 'sunIntensity', 'glowStrength', 'fogBlend', 'fogShare', 'wetShare', 'dim', 'saturation', 'contrast', 'bloom', 'threshold'].forEach(name => { out[name] = number(a[name], b[name]); });
        out.moon = near.moon;
        // The sun and the moon share one disc: it fades out, switches at 0.5, and fades in
        if (a.moon !== b.moon) out.sunIntensity = near.sunIntensity * Math.abs(1 - 2 * t);
        out.sunColor = a.sunColor !== undefined && b.sunColor !== undefined ? colour(a.sunColor, b.sunColor) : near.sunColor;
        const oa = a.sunOffset;
        const ob = b.sunOffset;
        if (oa && ob) {
            out.sunOffset = out.sunOffset || {};
            out.sunOffset.x = number(oa.x, ob.x);
            out.sunOffset.y = number(oa.y, ob.y);
            out.sunOffset.z = number(oa.z || 0, ob.z || 0);
        } else {
            out.sunOffset = near.sunOffset;
        }
        return out;
    }

    // Write resolved sky values to the uniforms and the grade. Does not mark
    // the environment for a bake: applySky snaps, requestRebake paces.
    // `blend` is how far into a blend zone the values are, for the bake pacing.
    writeSky(values, blend = 0) {
        const u = this.skyUniforms;
        this.timeKey = values.timeKey;
        this.weatherType = values.weatherType;
        if (values.config) this.timeConfig = values.config;
        this.skyBlend = blend;

        u.uZenith.value.setHex(values.zenith);
        u.uMid.value.setHex(values.mid);
        u.uGlowColor.value.setHex(values.glow);
        u.uCloudLit.value.setHex(values.cloudLit);
        u.uCloudShadow.value.setHex(values.cloudShadow);
        u.uMountain.value.setHex(values.mountain);
        u.uCoverage.value = values.coverage;
        u.uCumulus.value = values.cumulus;
        u.uStars.value = values.stars;
        u.uMoon.value = values.moon;
        u.uSunIntensity.value = values.sunIntensity;
        u.uGlow.value = values.glowStrength;
        u.uFogBlend.value = values.fogBlend;
        this.skyBase.fogBlend = values.fogBlend;
        this.skyBase.mountains = (1 - values.fogBlend) * this.ringStrength;
        u.uMountains.value = this.skyBase.mountains;
        this.fogShare = values.fogShare;
        this.wetShare = values.wetShare;

        if (values.dim !== 1) {
            u.uZenith.value.multiplyScalar(values.dim);
            u.uMid.value.multiplyScalar(values.dim);
            u.uCloudLit.value.multiplyScalar(values.dim);
            u.uCloudShadow.value.multiplyScalar(values.dim);
        }

        if (values.sunColor !== undefined) u.uSunColor.value.setHex(values.sunColor);
        if (values.sunOffset) this.setSunOffset(values.sunOffset);

        const grade = this.grade || (this.grade = { tint: new THREE.Color() });
        grade.saturation = values.saturation;
        grade.contrast = values.contrast;
        grade.tint.setHex(values.tint);
        grade.bloom = values.bloom;
        grade.threshold = values.threshold;
    }

    // Snap the sky to the current time and weather, and bake it
    applySky() {
        this.writeSky(this.resolveSky(this.timeKey, this.weatherType));
        this.environmentDirty = true;
    }

    // Ask for a bake of the environment map while the sky blends. A bake
    // costs about one frame, so it waits for 30 frames since the last one and
    // for the blend to have moved 0.125.
    requestRebake() {
        if (this.frames - this.stats.lastBakeFrame < 30) return;
        if (Math.abs(this.skyBlend - this.bakedBlend) < 0.125) return;
        this.environmentDirty = true;
    }

    // Bake the sky into a prefiltered cube map so paint, chrome and wet tarmac
    // reflect the actual sky and every surface gets sky-coloured ambient light
    updateEnvironment() {
        const u = this.skyUniforms;
        const e = this.envUniforms;
        Object.keys(u).forEach(key => {
            const value = u[key].value;
            if (value && (value.isColor || value.isVector3)) e[key].value.copy(value);
            else e[key].value = value;
        });
        e.uSunIntensity.value = 0;
        e.uStars.value = 0;
        e.uMountains.value = 0;

        const previous = this.environmentTarget;
        const savedTarget = this.renderer.getRenderTarget();
        // (WebGPU's renderer builds every material again for a scene lit by another texture, half a second each time the sky
        // was baked: there it is baked into the same one)
        const kept = this.renderer.capabilities.isWebGPU ? previous : null;
        this.environmentTarget = this.pmrem.fromScene(this.envScene, 0.035, undefined, undefined, kept ? { renderTarget: kept } : undefined);
        this.renderer.setRenderTarget(savedTarget);
        this.scene.environment = this.environmentTarget.texture;
        if (previous && previous !== this.environmentTarget) previous.dispose();
        this.environmentDirty = false;
        this.stats.envBakes++;
        this.stats.lastBakeFrame = this.frames;
        this.bakedBlend = this.skyBlend;
    }

    // Every object added to any parent anywhere is noted (three's Object3D.add, wrapped once), so that it is dressed
    // before its first draw (Graphics.dressAdded): a mesh built or rebuilt at any time, by any code, never shows a frame
    // with its sRGB colours read as linear (pale), or without what the ride's effects add to it
    static watchAdds() {
        if (Graphics.added) return;
        Graphics.added = [];
        const add = THREE.Object3D.prototype.add;
        THREE.Object3D.prototype.add = function (...objects) {
            const result = add.apply(this, objects);
            for (const object of objects) if (object && object !== this) Graphics.added.push(object);
            return result;
        };
    }

    // What was added since the last draw and now hangs in `scene`, dressed: its colours decoded (fixColorSpaces), then
    // whatever the game adds (onAdded: a world's shadows and tree share). What hangs elsewhere is dressed when its own
    // group is added to the scene, which notes the group in turn
    dressAdded(scene) {
        const list = Graphics.added;
        if (!list || !list.length) return 0;
        Graphics.added = [];
        let dressed = 0;
        for (const object of list) {
            let top = object;
            while (top.parent) top = top.parent;
            if (top !== scene) continue;
            this.fixColorSpaces(object);
            if (this.onAdded) this.onAdded(object);
            dressed++;
        }
        this.stats.dressed = (this.stats.dressed || 0) + dressed;
        return dressed;
    }

    // Colour textures and vertex colours created by the game are authored in
    // sRGB. Tag them once so the renderer decodes them to linear for lighting.
    fixColorSpaces(root = this.scene) {
        const slots = ['map', 'emissiveMap'];
        root.traverse(obj => {
            const materials = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
            for (const material of materials) {
                for (const slot of slots) {
                    const texture = material[slot];
                    if (texture && texture.isTexture && !this.seenTextures.has(texture)) {
                        this.seenTextures.add(texture);
                        if (texture.colorSpace !== THREE.SRGBColorSpace) {
                            texture.colorSpace = THREE.SRGBColorSpace;
                            texture.needsUpdate = true;
                        }
                    }
                }
            }
            const geometry = obj.geometry;
            // A geometry built with linear colours (a world terrain tile) says so and is left alone
            if (geometry && geometry.attributes && geometry.attributes.color && !geometry.userData.linearColors && !this.seenGeometries.has(geometry)) {
                this.seenGeometries.add(geometry);
                const attribute = geometry.attributes.color;
                const array = attribute.array;
                // Only float colours need decoding; normalised bytes are rare here
                if (array instanceof Float32Array) {
                    const stride = attribute.itemSize;
                    for (let i = 0; i < array.length; i += stride) {
                        for (let c = 0; c < 3; c++) {
                            const v = array[i + c];
                            array[i + c] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
                        }
                    }
                    attribute.needsUpdate = true;
                }
            }
        });
    }

    setupPost() {
        const targetOptions = {
            type: THREE.HalfFloatType,
            format: THREE.RGBAFormat,
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            depthBuffer: false,
            stencilBuffer: false
        };
        // The depth texture goes in the constructor options: three attaches it
        // when the framebuffer is first set up, so it can never be added later.
        // DepthFormat only (no stencil), and only sampled in a pass that draws
        // to another target.
        // Without a depth texture three allocates just 16 bits. At 1 km the horizon 8 m below a
        // tile can then win the depth test. Packed depth/stencil keeps 24 bits on that path.
        const sceneOptions = { depthBuffer: true, stencilBuffer: !this.atmosphereSupported, samples: 4 };
        if (this.atmosphereSupported) sceneOptions.depthTexture = new THREE.DepthTexture(4, 4);
        // (on WebGL its colour takes 32 bits a pixel and not 64: with four samples of each, storing and merging them took 2 ms
        // more of a frame at 2880 x 1800. It has no alpha, which no pass reads, and holds nothing under 0: a few dots of pure
        // yellow or black at the edges of leaves are gone with that)
        const caps = this.renderer?.capabilities, small = !caps || caps.isWebGPU ? {} : { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat };
        this.sceneTarget = new THREE.WebGLRenderTarget(4, 4, Object.assign({}, targetOptions, sceneOptions, small));
        if (this.atmosphereSupported) {
            this.shaftTarget = new THREE.WebGLRenderTarget(2, 2, targetOptions);
        }
        this.bloomLevels = 5;
        this.bloomTargets = [];
        for (let i = 0; i < this.bloomLevels; i++) {
            this.bloomTargets.push(new THREE.WebGLRenderTarget(4, 4, targetOptions));
        }

        this.quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this.quadScene = new THREE.Scene();
        this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
        this.quad.frustumCulled = false;
        this.quadScene.add(this.quad);

        const pass = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial(Object.assign({
            uniforms,
            vertexShader: GFX_QUAD_VERTEX,
            fragmentShader,
            depthTest: false,
            depthWrite: false,
            toneMapped: false
        }, extra));

        this.prefilterMaterial = pass(GFX_BLOOM_PREFILTER, {
            tSource: { value: null },
            uTexel: { value: new THREE.Vector2() },
            uThreshold: { value: 1.0 },
            uKnee: { value: 0.5 }
        });
        this.downMaterial = pass(GFX_BLOOM_DOWN, {
            tSource: { value: null },
            uTexel: { value: new THREE.Vector2() }
        });
        this.upMaterial = pass(GFX_BLOOM_UP, {
            tSource: { value: null },
            uTexel: { value: new THREE.Vector2() },
            uWeight: { value: 1.0 }
        }, { blending: THREE.AdditiveBlending, transparent: true });
        if (this.atmosphereSupported) {
            this.shaftsMaterial = pass(GFX_SHAFTS, {
                tScene: { value: null },
                tDepth: { value: null },
                uSun: { value: this.sunScreen }
            });
        }
        // (an effect's texture before the effect is first on: with none, WebGPU's layer stood a white one in and kept it, and
        // the lamps' streaks laid an even white over the whole picture at night)
        this.nothing = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
        const nothing = this.nothing.texture;
        this.compositeMaterial = pass(GFX_COMPOSITE, {
            tScene: { value: null },
            tBloom: { value: null },
            tDepth: { value: null },
            tShafts: { value: nothing },
            uProjInv: { value: new THREE.Matrix4() },
            uCamWorld: { value: new THREE.Matrix4() },
            uFogColor: { value: new THREE.Color(1, 1, 1) },
            uHeightFog: { value: new THREE.Vector3() },
            uHeightFogOn: { value: 0 },
            uShafts: { value: 0 },
            uFogReach: { value: 900 },
            uExposure: { value: 1 },
            uBloom: { value: 0.7 },
            uVignette: { value: 0.28 },
            uSaturation: { value: 1 },
            uContrast: { value: 1 },
            uSpeed: { value: 0 },
            uTime: { value: 0 },
            uFlash: { value: 0 },
            uTint: { value: new THREE.Color(1, 1, 1) },
            tAO: { value: null },
            uAO: { value: 0 },
            uSharp: { value: 0 },
            tStreak: { value: nothing },
            uStreak: { value: 0 },
            uWet: { value: 0 },
            uTrace: { value: 0 },
            uDry: { value: Array.from({ length: GFX_DRY_POINTS }, () => new THREE.Vector4()) },
            uDryCount: { value: 0 },
            uDryHalf: { value: 4 },
            uLamp: { value: 0 },
            uGrade: { value: 0 },
            uGradeShadow: { value: new THREE.Vector3(1, 1, 1) },
            uGradeLight: { value: new THREE.Vector3(1, 1, 1) },
            uGradeCurve: { value: 0 },
            uGradeDepth: { value: 0 },
            tCloud: { value: nothing },
            uCloud: { value: 0 },
            tAir: { value: nothing },
            uAirLight: { value: new THREE.Color(0, 0, 0) },
            uAirOn: { value: 0 }
        });

        // Keep the larger program off touch GPUs, even with the High preset.
        if (this.atmosphereSupported && this.renderer?.capabilities?.isWebGL2 &&
            typeof Quality !== 'undefined' && !Quality.device(window).touch) {
            this.compositeMaterial.defines.ROAD_TRACE = 1;
        }

        // The effects' passes (js/effects.js). Their targets are made the first time an effect is on
        this.pass = pass;
        const proj = () => ({ value: new THREE.Vector4() });
        if (this.atmosphereSupported) {
            const ao = slices => pass(GFX_AO, {
                tNear: { value: null },
                uTexel: { value: new THREE.Vector2() },
                uProj: proj(),
                uRadius: { value: Graphics.AO.radius },
                uFade: { value: Graphics.AO.fade }
            }, { defines: { AO_SLICES: slices, AO_STEPS: Graphics.AO.steps } });
            this.aoMaterials = [null, ao(Graphics.AO.slices[0]), ao(Graphics.AO.slices[1])];
            this.aoBlurMaterial = pass(GFX_AO_BLUR, { tAO: { value: null }, tNear: { value: null }, uTexel: { value: new THREE.Vector2() } });
            // (a map to stand in before the sun casts: one that compares, as a shadow's does)
            const blank = Object.assign(new THREE.DepthTexture(1, 1), { compareFunction: THREE.LessEqualCompare });
            this.airMaterial = pass(GFX_AIR, {
                tNear: { value: null }, uProj: proj(), uCamWorld: { value: new THREE.Matrix4() },
                tSunNear: { value: blank }, tSunFar: { value: blank }, uSunNear: { value: new THREE.Matrix4() }, uSunFar: { value: new THREE.Matrix4() },
                uCast: { value: new THREE.Vector2() }, uBias: { value: new THREE.Vector2() }, uSun: { value: new THREE.Vector3(0, 1, 0) },
                uAir: { value: new THREE.Vector4() }, uFar: { value: new THREE.Vector4() }
            }, { defines: { AIR_STEPS: Graphics.AIR.steps, AIR_REACH: Graphics.AIR.reach.toFixed(1) } });
            this.airBlank = blank;
            this.nearMaterial = pass(GFX_NEAR, { tDepth: { value: null }, uTexel: { value: new THREE.Vector2() }, uProj: proj() });
        }
        this.streakMaterial = pass(GFX_STREAK, { tSource: { value: null }, uTexel: { value: new THREE.Vector2() }, uStep: { value: 1 }, uFrom: { value: 0 } });
        this.smoothMaterial = pass(GFX_SMOOTH, { tSource: { value: null }, uTexel: { value: new THREE.Vector2() } });
        if (typeof VisorRain !== 'undefined') {
            const { clear, full } = VisorRain.LOOK;
            this.visorMaterial = pass(VisorRain.FRAGMENT, {
                tSource: { value: null }, uTexel: { value: new THREE.Vector2() }, uSpan: { value: new THREE.Vector2(1, 1) },
                uClear: { value: new THREE.Vector2(clear, full) }, uAmount: { value: 0 }, uWind: { value: 0 },
                uSlide: { value: 0 }, uStream: { value: 0 }, uFine: { value: 1 }, uTime: { value: 0 }
            });
        }
    }

    // The occlusion's radius (m), the distance (m) by which it is gone, the reads to either side in a plane, and the
    // planes of its low and high levels
    static get AO() { return { radius: 2.5, fade: 140, steps: 4, slices: [1, 2] }; }

    // Puts the effects of js/effects.js in force: ao 0, 1 or 2, and air, wet, trace, streaks, grade, smoothing, visor, visorFine, edgeBlur true or
    // false. Each is read where it is drawn, so a change shows on the next frame. Nothing here compiles a material
    setEffects(values) {
        const fx = this.fx || (this.fx = { ao: 0, air: false, wet: false, trace: false, streaks: false, grade: false, smoothing: false, steady: false, visor: false, visorFine: true, edgeBlur: true });
        Object.assign(fx, values);
        if (!this.postEnabled) return;
        const options = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false };
        if (fx.ao && this.aoMaterials && !this.aoTargets) {
            const small = { ...options, type: THREE.UnsignedByteType };
            this.aoTargets = [new THREE.WebGLRenderTarget(2, 2, small), new THREE.WebGLRenderTarget(2, 2, small)];
        }
        if (fx.air && this.airMaterial && !this.airTargets) this.airTargets = [0, 1].map(() => new THREE.WebGLRenderTarget(2, 2, { ...options, format: THREE.RedFormat }));
        if ((this.aoTargets || this.airTargets) && !this.nearTarget) this.nearTarget = new THREE.WebGLRenderTarget(2, 2, { ...options, type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
        if (fx.steady && this.atmosphereSupported && !this.steady && typeof Steady !== 'undefined') this.steady = new Steady(this.pass);
        if (!fx.steady && this.steady) this.steady.dispose();
        if (fx.streaks && !this.streakTargets) this.streakTargets = [new THREE.WebGLRenderTarget(2, 2, options), new THREE.WebGLRenderTarget(2, 2, options)];
        if (fx.smoothing && !this.smoothTarget) this.smoothTarget = new THREE.WebGLRenderTarget(2, 2, { ...options, type: THREE.UnsignedByteType });
        if (fx.visor && this.visorMaterial && !this.visorTarget) this.visorTarget = new THREE.WebGLRenderTarget(2, 2, { ...options, type: THREE.UnsignedByteType });
        this.setSamples();
        // The targets take the frame's size at the next draw
        this.targetsSized = null;
    }

    // How strong the glare (0 to 1: the night and the rain) and the wet road's mirror (0 to 1) are this frame; eased in
    // update, so a time or a weather that switches at a blend's middle does not pop
    setGlare(glare, wet) {
        this.glareTarget = Math.max(0, Math.min(1, glare || 0));
        this.wetTarget = Math.max(0, Math.min(1, wet || 0));
    }

    // Where the road near the camera lies dry under a roof: `line` {points: [[x, y, z, metres in from the portal]], half}
    // (WorldEnvironment.dryLine), or null
    setDry(line) {
        const u = this.compositeMaterial && this.compositeMaterial.uniforms;
        if (!u || !u.uDry) return;
        const n = line ? Math.min(GFX_DRY_POINTS, line.points.length) : 0;
        for (let i = 0; i < n; i++) u.uDry.value[i].fromArray(line.points[i]);
        u.uDryCount.value = n;
        if (n) u.uDryHalf.value = line.half;
    }
    static get DRY_POINTS() { return GFX_DRY_POINTS; }

    // The rain that reaches the rider's visor, 0 to 1 (js/visor.js)
    setVisor(rain) {
        this.visorRain = Math.max(0, Math.min(1, rain || 0));
    }

    // Steps the water on the visor. With the effect off the glass is dry at once, and starts dry when it is on again
    stepVisor(deltaTime) {
        if (typeof VisorRain === 'undefined') return;
        if (!this.visor || !(this.fx && this.fx.visor)) this.visor = VisorRain.state();
        if (this.fx && this.fx.visor) VisorRain.step(this.visor, deltaTime, this.visorRain, this.speedRatio);
    }

    // The visor's pass, from the finished picture in its target to the canvas
    renderVisor(width, height) {
        const u = this.visorMaterial.uniforms, v = this.visor, short = Math.min(width, height);
        u.tSource.value = this.visorTarget.texture;
        u.uFine.value = this.fx.visorFine ? 1 : 0;
        u.uTexel.value.set(1 / width, 1 / height);
        u.uSpan.value.set(width / short, height / short);
        u.uAmount.value = v ? v.amount : 0;
        u.uWind.value = v ? v.wind : 0;
        u.uSlide.value = v ? v.slide : 0;
        u.uStream.value = v ? v.stream : 0;
        u.uTime.value = v ? v.time : 0;
        this.renderPass(this.visorMaterial, null);
    }

    // A material of points keeps its size on the screen at any sharpness: three sizes a point in the canvas's pixels, and
    // the frame is drawn at a share of them
    // (a WebGL draw reads the size set here; WebGPU reads the share itself, js/gpu/materials.js)
    static holdPoints(material) {
        const size = material.size;
        material.onBeforeRender = () => { material.size = size * Graphics.drawnShare.value; };
        return material;
    }

    // The quality ladder's share of the drawing (js/quality.js, Game.applyQuality): the samples of the HDR scene
    // target and whether the bloom passes run. Without post-processing neither exists, so there is nothing to set
    setQuality({ msaa = 4, bloom = true } = {}) {
        // (without post-processing the canvas has its own samples, or none, from its start)
        const context = this.postEnabled ? null : this.renderer.getContext(), canvas = context && context.getContextAttributes ? context.getContextAttributes() : null;
        const drawn = this.postEnabled ? msaa : canvas && !canvas.antialias ? 0 : 4;
        if (typeof RoadSurface !== 'undefined') RoadSurface.cutout.value = drawn > 0 ? 0 : 1;
        this.bloomOn = bloom;
        this.msaa = msaa;
        this.setSamples();
    }

    // The samples of the scene's target: the level's, or two where the frames are joined over time, which smooths the edges
    // further than four did (WebGPU has one or four and nothing between)
    setSamples() {
        if (!this.postEnabled || this.msaa === undefined) return;
        const samples = this.fx && this.fx.steady && this.steady && !this.renderer.capabilities.isWebGPU ? Math.min(this.msaa, 2) : this.msaa;
        if (this.sceneTarget.samples === samples) return;
        // A target's samples are read when its framebuffer is made: the old one goes, the next draw makes it again
        this.sceneTarget.samples = samples;
        this.sceneTarget.dispose();
    }

    resizeTargets() {
        this.renderer.getDrawingBufferSize(this.bufferSize);
        // (the share of the canvas's pixels a side the frame is drawn at: Sharpness. The canvas keeps its size, which a
        // change of the renderer's pixel ratio does not)
        // (joined over time, a frame of fewer pixels shows as much: what that pass costs is saved in the scene. A screen of one
        // device pixel to a CSS pixel has none to spare)
        const over = this.fx && this.fx.steady && this.steady && this.renderer.getPixelRatio() > 1.2 ? Steady.RULE.share : 1;
        const share = (this.sharpness === undefined ? 1 : this.sharpness) * over;
        Graphics.drawnShare.value = share;
        const width = Math.max(2, Math.round(this.bufferSize.x * share));
        const height = Math.max(2, Math.round(this.bufferSize.y * share));
        if (this.sceneTarget.width === width && this.sceneTarget.height === height && this.targetsSized) return;
        this.targetsSized = true;
        const half = v => Math.max(2, Math.floor(v / 2)), quarter = v => Math.max(2, Math.floor(v / 4));
        for (const t of [...(this.aoTargets || []), ...(this.airTargets || []), ...(this.nearTarget ? [this.nearTarget] : [])]) t.setSize(half(width), half(height));
        if (this.streakTargets) this.streakTargets.forEach(t => t.setSize(quarter(width), quarter(height)));
        if (this.smoothTarget) this.smoothTarget.setSize(width, height);
        if (this.visorTarget) this.visorTarget.setSize(width, height);
        if (this.sceneTarget.width === width && this.sceneTarget.height === height) return;
        this.sceneTarget.setSize(width, height);
        if (this.shaftTarget) {
            this.shaftTarget.setSize(Math.max(2, Math.floor(width / 4)), Math.max(2, Math.floor(height / 4)));
        }
        let w = width;
        let h = height;
        for (let i = 0; i < this.bloomLevels; i++) {
            w = Math.max(2, Math.floor(w / 2));
            h = Math.max(2, Math.floor(h / 2));
            this.bloomTargets[i].setSize(w, h);
        }
    }

    renderPass(material, target) {
        this.quad.material = material;
        this.renderer.setRenderTarget(target);
        this.renderer.render(this.quadScene, this.quadCamera);
    }

    // speedRatio drives the edge blur; flash is a 0-1 lightning pulse
    update(deltaTime, speedRatio = 0, flash = 0) {
        this.time += deltaTime;
        this.frames++;
        this.speedRatio = speedRatio;
        this.flash = flash;
        this.skyUniforms.uTime.value = this.time;

        // The horizon is whatever the fog currently is (weather retints it)
        if (this.scene.fog) {
            this.writeHorizon(this.scene.fog.color);
            // Thick fog hides the far ranges and the upper sky progressively,
            // by the share of the sky's weather that is fog
            if (this.fogShare > 0 && this.scene.fog.density !== undefined) {
                // (at 0.004 a hill is gone by some 400 m: a sky with clouds in it over that showed the hidden hills'
                // outline as a hard edge)
                const thick = Math.min(1, this.scene.fog.density / 0.004);
                const toward = (base, target) => (this.fogShare >= 1 ? target : base + (target - base) * this.fogShare);
                this.skyUniforms.uFogBlend.value = toward(this.skyBase.fogBlend, 0.55 + 0.45 * thick);
                this.skyUniforms.uMountains.value = toward(this.skyBase.mountains, (1 - thick) * this.ringStrength);
            }
        }

        this.easeEffects(deltaTime);
        this.stepVisor(deltaTime);

        for (const water of GFX_WATER_MATERIALS) {
            if (water.normalMap) {
                water.normalMap.offset.x = (water.normalMap.offset.x + deltaTime * 0.012) % 1;
                water.normalMap.offset.y = (water.normalMap.offset.y + deltaTime * 0.007) % 1;
            }
        }

        // Objects are created throughout a leg (particles, knocked cones)
        const now = performance.now();
        if (now - this.lastColorScan > 1500) {
            this.lastColorScan = now;
            this.fixColorSpaces();
        }
    }

    // The grade's row for the sky in force (the weather's when it is rain, snow or fog), and the glare and the wet road,
    // each eased toward its target over about a second. The first call snaps
    easeEffects(deltaTime) {
        const row = GFX_GRADE_WEATHER[this.weatherType] || GFX_GRADES[this.timeKey] || GFX_GRADES.golden;
        const now = this.gradeNow || (this.gradeNow = { shadow: [...row.shadow], light: [...row.light], curve: row.curve, glare: 0, wet: 0 });
        const k = Math.min(1, Math.max(0, deltaTime) * 1.5);
        for (let i = 0; i < 3; i++) {
            now.shadow[i] += (row.shadow[i] - now.shadow[i]) * k;
            now.light[i] += (row.light[i] - now.light[i]) * k;
        }
        now.curve += (row.curve - now.curve) * k;
        now.glare += ((this.glareTarget || 0) - now.glare) * k;
        now.wet += ((this.wetTarget || 0) - now.wet) * k;
    }

    static get SHARP() { return 0.6; }

    airOn() { return !!(this.fx && this.fx.air && this.airTargets && this.air && this.air.light > 0.001); }

    // The depth at half resolution, and the occlusion from it: whether there is one (this.aoTargets[1])
    renderNear(camera) {
        const fx = this.fx || {}, map = this.nearTarget, near = this.nearMaterial, ao = fx.ao && this.aoTargets ? this.aoMaterials[fx.ao] : null;
        if (!(ao || this.airOn()) || !map || !this.sceneTarget.depthTexture) return false;
        const p = Graphics.glView(camera).elements;
        near.uniforms.tDepth.value = this.sceneTarget.depthTexture;
        near.uniforms.uTexel.value.set(1 / this.sceneTarget.width, 1 / this.sceneTarget.height);
        near.uniforms.uProj.value.set(p[10], p[14], 1 / p[0], 1 / p[5]);
        this.renderPass(near, map);
        if (!ao) return false;
        const raw = this.aoTargets[0], blur = this.aoBlurMaterial;
        ao.uniforms.tNear.value = map.texture;
        ao.uniforms.uTexel.value.set(1 / map.width, 1 / map.height);
        ao.uniforms.uProj.value.copy(near.uniforms.uProj.value);
        this.renderPass(ao, raw);
        blur.uniforms.tAO.value = raw.texture;
        blur.uniforms.tNear.value = map.texture;
        blur.uniforms.uTexel.value.set(1 / raw.width, 1 / raw.height);
        this.renderPass(blur, this.aoTargets[1]);
        return true;
    }

    // The effects' passes after the scene and the bloom, and their uniforms in the composite
    renderEffects(camera) {
        const fx = this.fx || {};
        const c = this.compositeMaterial.uniforms;
        const now = this.gradeNow;
        const occluded = this.occluded === undefined ? this.renderNear(camera) : this.occluded;
        c.uAO.value = occluded && !this.drawn ? 1 : 0;
        if (occluded) c.tAO.value = this.aoTargets[1].texture;
        c.uAirOn.value = 0;
        if (this.airOn() && this.nearTarget && this.sceneTarget.depthTexture) this.renderAir(camera, this.nearTarget);
        // The wet road's mirror draws on the bloom and the depth
        c.uWet.value = (fx.wet || fx.trace) && this.bloomOn !== false && this.atmosphereSupported && now ? now.wet : 0;
        c.uLamp.value = fx.wet ? 1 : 0;
        c.uTrace.value = c.uWet.value > 0.001 && fx.trace && this.compositeMaterial.defines.ROAD_TRACE ? 1 : 0;
        if (c.uWet.value > 0.001) {
            camera.updateMatrixWorld();
            c.tDepth.value = this.sceneTarget.depthTexture;
            c.uProjInv.value.copy(Graphics.glView(camera)).invert();
            c.uCamWorld.value.copy(camera.matrixWorld);
        }
        c.uStreak.value = fx.streaks && this.streakDrawn && now ? now.glare * Graphics.STREAK : 0;
        c.uGrade.value = fx.grade && now ? 1 : 0;
        c.uGradeDepth.value = c.uGrade.value && this.atmosphereSupported && this.sceneTarget.depthTexture ? 1 : 0;
        if (c.uGradeDepth.value) {
            c.tDepth.value = this.sceneTarget.depthTexture;
            c.uProjInv.value.copy(Graphics.glView(camera)).invert();
        }
        if (c.uGrade.value) {
            c.uGradeShadow.value.fromArray(now.shadow);
            c.uGradeLight.value.fromArray(now.light);
            c.uGradeCurve.value = now.curve;
        }
    }

    // The sun's light in the air (GFX_AIR) and its blur. `air` is set each frame by Effects.air: how strong, how thick, the
    // haze and the lights whose shadow maps are read
    renderAir(camera, map) {
        const { light, near, forward, far, beams, haze, suns, color } = this.air, u = this.airMaterial.uniforms, blur = this.aoBlurMaterial.uniforms, c = this.compositeMaterial.uniforms;
        camera.updateMatrixWorld();
        u.tNear.value = map.texture;
        u.uProj.value.copy(this.nearMaterial.uniforms.uProj.value);
        u.uCamWorld.value.copy(camera.matrixWorld);
        u.uSun.value.copy(this.sunDirection);
        u.uAir.value.set(near, forward, far, beams);
        u.uFar.value.set(haze.perM, haze.baseY, 1 / haze.scaleM, haze.onset);
        const on = this.renderer.shadowMap.enabled;
        [['tSunNear', u.uSunNear, 'x'], ['tSunFar', u.uSunFar, 'y']].forEach(([name, into, axis], i) => {
            const sun = suns[i], shadow = on && sun && sun.visible && sun.castShadow ? sun.shadow : null, depth = shadow && shadow.map && shadow.map.depthTexture;
            u[name].value = depth || this.airBlank;
            u.uCast.value[axis] = depth ? 1 : 0;
            if (!depth) return;
            into.value.copy(shadow.matrix);
            u.uBias.value[axis] = shadow.bias;
        });
        this.renderPass(this.airMaterial, this.airTargets[0]);
        blur.tAO.value = this.airTargets[0].texture;
        blur.tNear.value = map.texture;
        blur.uTexel.value.set(1 / map.width, 1 / map.height);
        this.renderPass(this.aoBlurMaterial, this.airTargets[1]);
        c.tAir.value = this.airTargets[1].texture;
        c.uAirLight.value.copy(color).multiplyScalar(light);
        c.uAirOn.value = 1;
    }

    // The steps of a line of sight through the lit air, and how far they go (m)
    static get AIR() { return { steps: 12, reach: 260 }; }

    // The sea of cloud (CloudSea.frame says where and how fine), over the depth of the scene. Its targets and its
    // programs are made the first time a sea is drawn
    renderCloudSea(scene, camera) {
        const c = this.compositeMaterial.uniforms, sea = this.cloudSea;
        c.uCloud.value = 0;
        if (!sea || !this.atmosphereSupported) return;
        const w = Math.max(2, Math.floor(this.sceneTarget.width * sea.scale)), h = Math.max(2, Math.floor(this.sceneTarget.height * sea.scale));
        if (!this.cloudTargets) {
            const options = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false };
            this.cloudTargets = [new THREE.WebGLRenderTarget(w, h, options), new THREE.WebGLRenderTarget(w, h, options)];
            this.cloudMaterials = new Map();
            this.cloudBlur = this.pass(CloudSea.BLUR, { tSource: { value: null }, tDepth: { value: null }, uTexel: { value: new THREE.Vector2() }, uProj: { value: new THREE.Vector2() } });
        }
        this.cloudTargets.forEach(t => t.setSize(w, h));
        let march = this.cloudMaterials.get(sea.steps);
        if (!march) {
            march = this.pass(CloudSea.SHADER, {
                tDepth: { value: null }, tNoise: { value: CloudSea.noise() }, uProjInv: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
                uLayer: { value: new THREE.Vector4() }, uSun: { value: new THREE.Vector3() }, uLit: { value: new THREE.Color() }, uShade: { value: new THREE.Color() },
                uHaze: { value: new THREE.Color() }, uDrift: { value: 0 }
            }, { defines: { CLOUD_STEPS: sea.steps, CLOUD_GROW: sea.grow.toFixed(3) } });
            this.cloudMaterials.set(sea.steps, march);
        }
        const u = march.uniforms, depth = this.sceneTarget.depthTexture, p = Graphics.glView(camera).elements;
        camera.updateMatrixWorld();
        u.tDepth.value = depth;
        u.uProjInv.value.copy(Graphics.glView(camera)).invert();
        u.uCamWorld.value.copy(camera.matrixWorld);
        u.uLayer.value.set(sea.base, sea.top, sea.sigma, sea.swell);
        u.uSun.value.copy(this.sunDirection);
        u.uLit.value.copy(this.skyUniforms.uCloudLit.value);
        CloudSea.shade(u.uShade.value, this.skyUniforms.uCloudShadow.value);
        if (scene.fog) u.uHaze.value.copy(scene.fog.color);
        u.uDrift.value = this.time * sea.wind;
        this.renderPass(march, this.cloudTargets[0]);
        const blur = this.cloudBlur.uniforms;
        blur.tSource.value = this.cloudTargets[0].texture;
        blur.tDepth.value = depth;
        blur.uTexel.value.set(1 / w, 1 / h);
        blur.uProj.value.set(p[10], p[14]);
        this.renderPass(this.cloudBlur, this.cloudTargets[1]);
        c.tCloud.value = this.cloudTargets[1].texture;
        c.uCloud.value = 1;
    }

    // The glare's strength over the bloom at full night or rain
    static get STREAK() { return 1.6; }
    // How far over the bloom's own line a thing has to shine to be streaked
    static get STREAK_FROM() { return 1.5; }

    // The glare's two passes, from the bright pass at a quarter of the frame, before the bloom adds its levels into it
    renderStreak(source) {
        const [a, b] = this.streakTargets;
        const m = this.streakMaterial;
        m.uniforms.uTexel.value.set(1 / source.width, 1 / source.height);
        m.uniforms.tSource.value = source.texture;
        m.uniforms.uStep.value = 1;
        m.uniforms.uFrom.value = Graphics.STREAK_FROM;
        this.renderPass(m, a);
        m.uniforms.tSource.value = a.texture;
        m.uniforms.uStep.value = 7;
        m.uniforms.uFrom.value = 0;
        this.renderPass(m, b);
        this.compositeMaterial.uniforms.tStreak.value = b.texture;
    }

    // Fill the composite pass's atmosphere uniforms, and draw the quarter-
    // resolution light shafts when the sun is in front of the camera
    renderAtmosphere(scene, camera) {
        const c = this.compositeMaterial.uniforms;
        const atmosphere = this.atmosphere;
        const fog = atmosphere && atmosphere.heightFog;
        c.uHeightFogOn.value = fog ? 1 : 0;
        this.shaftsActive = false;
        c.uShafts.value = 0;
        if (!atmosphere) return;

        camera.updateMatrixWorld();
        c.tDepth.value = this.sceneTarget.depthTexture;
        c.uProjInv.value.copy(Graphics.glView(camera)).invert();
        c.uCamWorld.value.copy(camera.matrixWorld);
        if (scene.fog) c.uFogColor.value.copy(scene.fog.color);
        // Shafts with no height fog (a part over a deep drop) leave the fog off
        if (fog) c.uHeightFog.value.set(fog.density, atmosphere.baseY, fog.falloff);

        // The moon casts no shafts
        const preset = SKY_PRESETS[this.timeKey];
        if (!(atmosphere.shafts > 0) || (preset && preset.moon)) return;
        this.sunView.copy(this.sunDirection).transformDirection(camera.matrixWorldInverse);
        if (this.sunView.z >= 0) return;
        // Project a point far along the sun direction (camera-relative)
        this.sunView.multiplyScalar(1000).applyMatrix4(camera.projectionMatrix);
        this.sunScreen.set(this.sunView.x * 0.5 + 0.5, this.sunView.y * 0.5 + 0.5);

        const shafts = this.shaftsMaterial.uniforms;
        shafts.tScene.value = (this.drawn || this.sceneTarget).texture;
        shafts.tDepth.value = this.sceneTarget.depthTexture;
        this.renderPass(this.shaftsMaterial, this.shaftTarget);
        c.tShafts.value = this.shaftTarget.texture;
        c.uShafts.value = atmosphere.shafts;
        this.shaftsActive = true;
    }

    // Redraw the cloud panorama: at once when the sky changed, otherwise a
    // few times a second (the clouds only drift)
    bakePanorama(force) {
        this.panoramaAge++;
        if (!force && this.panoramaAge < 16) return;
        this.panoramaAge = 0;
        const savedTarget = this.renderer.getRenderTarget();
        this.renderer.setRenderTarget(this.panoramaTarget);
        this.renderer.render(this.panoramaScene, this.panoramaCamera);
        this.renderer.setRenderTarget(savedTarget);
    }

    render(scene, camera) {
        // (in a headset the frame starts with the headset's picture as the target: VrRide.draw)
        const headset = this.vr && this.vr.on ? this.renderer.getRenderTarget() : null;
        // Nothing is drawn before it is dressed
        this.dressAdded(scene);
        // What must change before each draw (the far shadow cascade's box: js/effects.js, Cascades)
        if (this.onRender) this.onRender(camera);
        this.ensureSkyInScene();
        if (this.environmentDirty && scene.fog) {
            this.writeHorizon(scene.fog.color);
        }
        this.bakePanorama(this.environmentDirty);
        if (this.environmentDirty) {
            this.updateEnvironment();
        }

        if (!this.postEnabled) {
            // Materials mix fog in after they encode to sRGB, so they need
            // the fog colour in sRGB for this path
            const fogColor = scene.fog ? scene.fog.color : null;
            if (fogColor) {
                this.linearFogColor.copy(fogColor);
                fogColor.convertLinearToSRGB();
            }
            this.renderer.setRenderTarget(null);
            // (the eye's adaptation to a tunnel, Game.updateTubeAdaptation, on the renderer's own tone map here)
            const exposure = this.renderer.toneMappingExposure;
            if (Number.isFinite(this.adaptation)) this.renderer.toneMappingExposure = exposure * this.adaptation;
            if (headset) this.vr.draw(scene, headset);
            else this.renderer.render(scene, camera);
            this.renderer.toneMappingExposure = exposure;
            if (fogColor) fogColor.copy(this.linearFogColor);
            this.renderedAt = performance.now();
            return;
        }

        const renderer = this.renderer;
        this.resizeTargets();

        // (the frames joined over time: js/steady.js)
        const steady = this.fx && this.fx.steady && this.sceneTarget.depthTexture ? this.steady : null;
        if (steady) {
            steady.setSize(Math.round(this.bufferSize.x), Math.round(this.bufferSize.y));
            steady.before(camera, this.sceneTarget.width, this.sceneTarget.height, this.sceneTarget.width === steady.targets[0].width);
        }
        renderer.setRenderTarget(this.sceneTarget);
        try { renderer.render(scene, camera); } finally { if (steady) steady.after(camera); }
        this.occluded = steady ? this.renderNear(camera) : undefined;
        this.drawn = steady ? steady.draw(this, this.sceneTarget, scene, camera, this.movers ? this.movers() : null, this.occluded ? this.aoTargets[1] : null) : null;

        // Bloom: threshold, blur down a mip chain, then add each level back up
        const targets = this.bloomTargets;
        if (this.bloomOn !== false) this.renderBloom(targets);
        else this.streakDrawn = false;

        const c = this.compositeMaterial.uniforms;
        this.renderAtmosphere(scene, camera);
        this.renderEffects(camera);
        this.renderCloudSea(scene, camera);
        c.tScene.value = (this.drawn || this.sceneTarget).texture;
        c.tBloom.value = targets[0].texture;
        // (and the eye's adaptation to a tunnel: Game.updateTubeAdaptation)
        c.uExposure.value = renderer.toneMappingExposure * (Number.isFinite(this.adaptation) ? this.adaptation : 1);
        c.uBloom.value = this.bloomOn === false ? 0 : this.grade.bloom / this.bloomLevels * 1.6 * (this.bloomShare === undefined ? 1 : this.bloomShare);
        c.uSaturation.value = this.grade.saturation;
        c.uContrast.value = this.grade.contrast;
        c.uTint.value.copy(this.grade.tint);
        const fx = this.fx || {};
        c.uSpeed.value = fx.edgeBlur === false ? 0 : Math.max(0, (this.speedRatio - 0.45) / 0.55);
        c.uSharp.value = steady ? Graphics.SHARP : 0;
        c.uTime.value = this.time;
        c.uFlash.value = this.flash;
        const visor = !!(fx.visor && this.visorTarget && this.visorMaterial);
        if (visor && !this.visorWarm) {
            // Its program is made on the first frame, under the picture, and not at the first drop of rain in mid-ride
            this.visorWarm = true;
            this.renderVisor(this.visorTarget.width, this.visorTarget.height);
        }
        // Rain on the visor is drawn last, over the finished picture; a dry one costs nothing
        const wet = visor && !!this.visor && this.visor.amount > 0.001;
        const last = wet ? this.visorTarget : null;
        if (fx.smoothing && this.smoothTarget && !steady) {
            // The composite to a target, then the edge smoothing to the canvas
            this.renderPass(this.compositeMaterial, this.smoothTarget);
            this.smoothMaterial.uniforms.tSource.value = this.smoothTarget.texture;
            this.smoothMaterial.uniforms.uTexel.value.set(1 / this.smoothTarget.width, 1 / this.smoothTarget.height);
            this.renderPass(this.smoothMaterial, last);
        } else {
            this.renderPass(this.compositeMaterial, last);
        }
        if (wet) this.renderVisor(this.visorTarget.width, this.visorTarget.height);
        this.renderedAt = performance.now();
    }

    renderBloom(targets) {
        const renderer = this.renderer;
        this.prefilterMaterial.uniforms.tSource.value = (this.drawn || this.sceneTarget).texture;
        this.prefilterMaterial.uniforms.uThreshold.value = this.grade.threshold;
        this.prefilterMaterial.uniforms.uTexel.value.set(1 / this.sceneTarget.width, 1 / this.sceneTarget.height);
        this.renderPass(this.prefilterMaterial, targets[0]);

        for (let i = 1; i < targets.length; i++) {
            this.downMaterial.uniforms.tSource.value = targets[i - 1].texture;
            this.downMaterial.uniforms.uTexel.value.set(1 / targets[i - 1].width, 1 / targets[i - 1].height);
            this.renderPass(this.downMaterial, targets[i]);
        }

        // The headlight glare reads the bright pass at a quarter before the levels below are added into it
        const fx = this.fx || {};
        this.streakDrawn = !!(fx.streaks && this.streakTargets && this.gradeNow && this.gradeNow.glare > 0.001);
        if (this.streakDrawn) this.renderStreak(targets[1]);

        const autoClear = renderer.autoClear;
        renderer.autoClear = false;
        for (let i = targets.length - 2; i >= 0; i--) {
            this.upMaterial.uniforms.tSource.value = targets[i + 1].texture;
            this.upMaterial.uniforms.uTexel.value.set(1 / targets[i + 1].width, 1 / targets[i + 1].height);
            this.renderPass(this.upMaterial, targets[i]);
        }
        renderer.autoClear = autoClear;
    }
}

// The share of the canvas's pixels a side the frame is drawn at (Graphics.resizeTargets), as a uniform a shader can hold
Graphics.drawnShare = { value: 1 };

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { Graphics, SKY_PRESETS, SKY_WEATHER, GFX_GRADES, GFX_GRADE_WEATHER };
}
