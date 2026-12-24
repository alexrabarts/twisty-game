// Glitter: what a low sun does to small wet things, the 'glitter' effect of js/effects.js. Dew in the grass where a leg
// starts at dawn, points of light on wet rock and on the crystals of dry granite, and the shine of a wet face.
//
//   the points  the surface near the eye is cut into cells about a pixel and a half wide or more (two sizes blended, so a
//               cell never shrinks under a pixel and flickers). Each cell holds one small mirror, turned its own way
//               from the face it lies on; it lights when it throws the sun at the eye. Nothing is timed: the points come
//               and go as the eye moves, as they do outside
//   the shine   a film of water on rock: the sun's highlight and the sky by Fresnel, by how wet the rock is
//
// Off, one uniform is 0 and nothing is worked out. The land tiles (LandShade.patch with detail), the roadside's stones and
// crags and its plants take it (inject); a compact page compiles none of it.
const Glitter = {
    LEVELS: { off: 0, low: 1, high: 2 },

    // The points are full inside NEAR_M and gone by FAR_M; the shine goes on to SHINE_M
    NEAR_M: 25,
    FAR_M: 80,
    SHINE_M: 260,

    // Of each kind: the cell (m), the share of cells with a mirror, how far a mirror turns from its face, how tight its
    // beam is, and how bright it is against the sun's light on white
    DEW: { cell: 0.013, share: 0.7, turn: 4, tight: 30, bright: 30 },
    WET: { cell: 0.009, share: 0.4, turn: 0.9, tight: 120, bright: 6 },
    MICA: { cell: 0.007, share: 0.12, turn: 1.2, tight: 160, bright: 3 },

    // Dew on a whole meadow is a pale film toward the sun: its share of the sun's light on white
    FILM: 0.22,

    // The share of its colour wet rock keeps on the land's own tiles (Roadside darkens its stones itself)
    DARK: 0.76,

    // How much dew there is by the time of day of a part of a leg
    DEW_AT: { dawn: 1 },

    get uniforms() {
        if (!Glitter.shared) Glitter.shared = { uGlitter: { value: 0 }, uGlitterWet: { value: 0 }, uGlitterDew: { value: 0 }, uGlitterPixel: { value: 0.0015 } };
        return Glitter.shared;
    },

    set(game, level) {
        Glitter.level = level in Glitter.LEVELS ? level : 'off';
        Glitter.uniforms.uGlitter.value = Glitter.LEVELS[Glitter.level];
    },

    // The dew of a place between two parts of a leg: `t` of the way from one time of day to the next. Rain washes it off
    dewOf(a, b, t) {
        const at = look => (look && look.weather !== 'rain' && look.weather !== 'snow' ? Glitter.DEW_AT[look.timeOfDay] || 0 : 0);
        return at(a) + (at(b) - at(a)) * (t || 0);
    },

    frame(game) {
        const u = Glitter.uniforms;
        if (!u.uGlitter.value) return;
        u.uGlitterWet.value = typeof RoadSurface !== 'undefined' ? Math.min(1, RoadSurface.wetness || 0) : 0;
        u.uGlitterDew.value = game.dew || 0;
        const camera = game.camera, height = game.renderer && game.renderer.domElement ? game.renderer.domElement.height : 0;
        if (camera && camera.fov && height) u.uGlitterPixel.value = 2 * Math.tan(camera.fov * Math.PI / 360) / height;
    },

    get GLSL() {
        const f = v => (Number.isInteger(v) ? `${v}.0` : `${v}`);
        return `
uniform float uGlitter;
uniform float uGlitterWet;
uniform float uGlitterDew;
uniform float uGlitterPixel;
vec3 glitterHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
float glitterCells(vec2 p, float cell, vec3 n, vec3 h, float share, float turn, float tight) {
    vec2 at = p / cell, i = floor(at);
    // (the cells of one size and the next do not share their numbers; kept small, so the numbers hold on a phone)
    i = mod(i, 4096.0) + floor(log2(cell) * 7.0);
    vec3 a = glitterHash(i), b = glitterHash(i + 71.7);
    float spot = 1.0 - smoothstep(0.14, 0.3, length(fract(at) - 0.3 - 0.4 * a.xy));
    vec3 mirror = normalize(n + (b - 0.5) * turn);
    return step(1.0 - share, a.z) * spot * pow(max(dot(mirror, h), 0.0), tight);
}
// The light of the points at p (metres on the face), for a face n and the way h between the sun and the eye
float glitterPoints(vec2 p, float dist, vec3 n, vec3 h, vec4 kind, float tight) {
    // (a face seen edge-on is not made finer: its cells would run together into a line)
    float size = max(0.0, log2(dist * uGlitterPixel * 2.2 / kind.x)), whole = floor(size);
    float fine = glitterCells(p, kind.x * exp2(whole), n, h, kind.y, kind.z, tight);
    float wide = glitterCells(p, kind.x * exp2(whole + 1.0), n, h, kind.y, kind.z, tight);
    return mix(fine, wide, size - whole) * kind.w * (1.0 - smoothstep(${f(Glitter.NEAR_M)}, ${f(Glitter.FAR_M)}, dist));
}
// The plane a face is read on: its own, so a cliff's points are not drawn out into streaks
vec2 glitterPlane(vec3 p, vec3 n) { vec3 a = abs(n); return a.y >= max(a.x, a.z) ? p.xz : a.x > a.z ? p.zy : p.xy; }`;
    },

    // `kind`: 'land' (grass, and rock where it is steep), 'rock' or 'plant'; `at`: the fragment's place in the world
    body(kind, at) {
        const f = v => (Number.isInteger(v) ? `${v}.0` : `${v}`);
        const row = k => `vec4(${[k.cell, k.share, k.turn, k.bright].map(f).join(', ')}), ${f(k.tight)}`;
        const { DEW, WET, MICA } = Glitter;
        const rock = kind === 'plant' ? '0.0' : kind === 'rock' ? '1.0' : 'smoothstep(0.234, 0.427, 1.0 - abs(glitterN.y))';
        return `
#if NUM_DIR_LIGHTS > 0
if (uGlitter > 0.0) {
    float glitterDist = length(vViewPosition);
    if (glitterDist < ${f(Glitter.SHINE_M)}) {
        vec3 sunDir = directionalLights[0].direction, sunLight = directionalLights[0].color, eyeDir = normalize(vViewPosition);
        vec3 glitterN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        float facing = max(dot(normal, sunDir), 0.0);
        // How much of the sun reaches this place: its light here against the light it would have with no shadow. (The other
        // lights reach into a shadow, so the low half counts as none)
        float full = dot(material.diffuseColor * sunLight, vec3(0.333)) * RECIPROCAL_PI * facing;
        float lit = facing > 0.02 ? smoothstep(0.55, 0.95, dot(reflectedLight.directDiffuse, vec3(0.333)) / max(full, 1e-5)) : 0.0;
        vec3 halfway = normalize(sunDir + eyeDir), halfWorld = (vec4(halfway, 0.0) * viewMatrix).xyz;
        // A low sun is what lights the points: over 50 degrees up they are a tenth as bright
        float sunUp = (vec4(sunDir, 0.0) * viewMatrix).y, low = 1.0 - 0.9 * smoothstep(0.3, 0.77, sunUp);
        float rockShare = ${rock};
        vec3 shine = vec3(0.0);
${kind === 'plant' ? '' : `
        float wetRock = uGlitterWet * rockShare * (1.0 - smoothstep(${f(Glitter.SHINE_M * 0.5)}, ${f(Glitter.SHINE_M)}, glitterDist));
        if (wetRock > 0.0) {
            ${kind === 'land' ? `float dark = mix(1.0, ${f(Glitter.DARK)}, wetRock);
            reflectedLight.directDiffuse *= dark;
            reflectedLight.indirectDiffuse *= dark;` : ''}
            // The film of water: smooth, so a small bright highlight, and the sky at a grazing look
            float spec = pow(max(dot(normal, halfway), 0.0), 70.0) * 2.9;
            float glance = 0.03 + 0.97 * pow(1.0 - max(dot(sunDir, halfway), 0.0), 5.0);
            float skim = 0.02 + 0.3 * pow(1.0 - clamp(dot(normal, eyeDir), 0.12, 1.0), 5.0);
            shine += wetRock * (sunLight * RECIPROCAL_PI * spec * glance * facing * lit * mix(5.0, 1.5, smoothstep(30.0, 120.0, glitterDist)) + irradiance * RECIPROCAL_PI * skim * (0.35 + 0.65 * max(glitterN.y, 0.0)));
        }`}
        if (lit > 0.0 && glitterDist < ${f(Glitter.FAR_M)}) {
            float points = 0.0;
${kind === 'plant' ? '' : `
            if (rockShare > 0.01) {
                vec2 p = glitterPlane(${at}, glitterN);
                if (uGlitterWet > 0.01) points += rockShare * uGlitterWet * glitterPoints(p, glitterDist, glitterN, halfWorld, ${row(WET)});
                if (uGlitter > 1.5) points += rockShare * low * glitterPoints(p + 3.7, glitterDist, glitterN, halfWorld, ${row(MICA)});
            }`}
${kind === 'rock' ? '' : `
            // Only what is green or straw holds it: paving, soil and gravel are near grey
            float most = max(diffuseColor.r, diffuseColor.g), leaf = ${kind === 'plant' ? '1.0' : 'smoothstep(0.25, 0.5, 1.0 - diffuseColor.b / max(most, 1e-4))'};
            float dew = leaf * (1.0 - rockShare) * max(uGlitterDew, uGlitterWet * 0.6) * low;
            shine += sunLight * RECIPROCAL_PI * dew * lit * ${f(Glitter.FILM)} * pow(max(dot(-eyeDir, sunDir), 0.0), 3.0) * (1.0 - smoothstep(${f(Glitter.NEAR_M)}, ${f(Glitter.FAR_M)}, glitterDist));
            if (dew > 0.01) points += dew * glitterPoints(${kind === 'plant' ? `${at}.xz + ${at}.y * vec2(0.37, 0.61)` : `${at}.xz`}, glitterDist, vec3(0.0, 1.0, 0.0), halfWorld, ${row(DEW)});`}
            shine += sunLight * RECIPROCAL_PI * points * lit;
        }
        reflectedLight.directDiffuse += shine;
    }
}
#endif`;
    },

    // Adds it to a compiling Lambert shader, after every light and before the light goes out
    inject(shader, kind, at) {
        Object.assign(shader.uniforms, Glitter.uniforms);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>${Glitter.GLSL}`)
            .replace('#include <aomap_fragment>', `${Glitter.body(kind, at)}\n#include <aomap_fragment>`);
    }
};

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { Glitter };
}
