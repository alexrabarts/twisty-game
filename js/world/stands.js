// Stands: the gravel places beside the road where the reference photos were taken, which the map draws as meadow. Each
// is a turned oval on the land as it lies, bare or part grown over. The land's shader paints it (LandShade.patch, before
// the ground textures, which turn its grey to loose stone), no plant or stone of the scatter stands on it
// (GroundCover.site), nor a tree (Scenery.standsOnSight), and it grips as gravel (WorldGround.surfaceAt).
//
// The same gravel lies at level places beside the ride that a tool finds on the land (js/world/stands-data.js,
// tools/world/stands.mjs), in the tones of the four from the photos. A leg may have any number: the shader holds the MOST
// nearest the bike (Stands.follow).
//
// The painted edge and the one the plants keep to are the same sum of sines of the metres from the stand's middle: the
// card's 32 bit numbers and the script's agree on those, as they would not on a hash of a place kilometres out.
const Stands = {
    // The most drawn at once: the shader's arrays. And how far the bike goes before they are picked again (m)
    MOST: 4,
    PICK_M: 60,
    // The cells the stands of a leg are kept by (m), and how near a stand of the photos one of the found ones may lie
    CELL_M: 64,
    APART_M: 160,
    TONES: Object.freeze([[0.48, 0.465, 0.435], [0.46, 0.45, 0.42], [0.45, 0.44, 0.41], [0.44, 0.43, 0.41]]),
    // Metres past its half lengths a stand's ragged edge can reach, as a share of them
    EDGE: [0.8, 1.08],
    RAGGED: 0.09,
    // How tall the turf in a stand is beside the meadow's (Roadside.make)
    TRODDEN: 0.3,
    // x, z the middle; heading of its long axis (rad, as a road's: forward is (sin, cos)); along and across its lengths (m);
    // bare the share that is stone (1 all of it); tone its colour (sRGB)
    SITES: Object.freeze([
        // Over the bends west of the Furka: pale grey dust and stones to the drop
        Object.freeze({ id: 'furka-west', stages: ['grimsel-furka', 'furka-hospental'], x: -13571, z: 6713, heading: 0.92, along: 37, across: 27, bare: 1, tone: [0.49, 0.485, 0.47] }),
        // The shoulder opposite the stop on the Furka: grey chippings, half under turf
        Object.freeze({ id: 'furka-shoulder', stages: ['grimsel-furka', 'furka-hospental'], x: -12710, z: 6270, heading: 0.6, along: 19, across: 13, bare: 0.6, tone: [0.46, 0.45, 0.42] }),
        // Beside the falls under the Furka
        Object.freeze({ id: 'furka-falls', stages: ['grimsel-furka', 'furka-hospental'], x: -9984, z: 4098, heading: 1.35, along: 18, across: 11, bare: 0.8, tone: [0.45, 0.44, 0.41] }),
        // Below the Susten's top, at the stock fence: turf with grey patches
        Object.freeze({ id: 'susten', stages: ['goeschenen-susten', 'susten-gadmen'], x: -10537, z: -11273, heading: 0.05, along: 22, across: 11, bare: 0.5, tone: [0.44, 0.43, 0.41] }),
        // The spur over the valley down from the Gotthard: gravel to its edge (the owner, 2026-12-30)
        Object.freeze({ id: 'gotthard-spur', stages: ['lookout-andermatt', 'gotthard-north'], x: -2229.5, z: 4966.8, heading: 3.47, along: 25, across: 22, bare: 0.92, tone: [0.46, 0.45, 0.42] }),
        // Under the walnut and before the red boat on Lake Brienz: dark chippings
        Object.freeze({ id: 'iseltwald-lake', stages: ['innertkirchen-iseltwald', 'iseltwald-lauterbrunnen'], x: -41394.6, z: -11755.4, heading: 0.05, along: 11, across: 6.4, bare: 0.93, tone: [0.36, 0.34, 0.31] })
    ]),
    GRIP: Object.freeze({ name: 'chippings', grip: 0.78, offroadGrip: 0.93, rough: 0.9 }),

    uniforms: null,
    now: [],
    cells: new Map(),
    picked: null,

    get shared() {
        if (!Stands.uniforms) {
            const four = () => ({ value: Array.from({ length: Stands.MOST }, () => new THREE.Vector4()) });
            Stands.uniforms = { uStands: { value: 0 }, uStandAt: four(), uStandTurn: four(), uStandTone: four() };
        }
        return Stands.uniforms;
    },

    of(stage) {
        const own = Stands.SITES.filter(s => s.stages.includes(stage)), found = typeof StandsData === 'undefined' ? [] : StandsData;
        return own.concat(found.filter(r => r[7].includes(stage) && !own.some(s => Math.hypot(s.x - r[0], s.z - r[1]) < Stands.APART_M))
            .map(([x, z, heading, along, across, bare, tone, , thing]) => ({ id: `${Math.round(x)},${Math.round(z)}`, x, z, heading, along, across, bare, tone: Stands.TONES[tone], thing })));
    },

    // The stands of a leg, or none: set before its land is drawn
    set(stage) {
        Stands.now = Stands.of(stage);
        Stands.cells = new Map();
        for (const s of Stands.now) {
            const reach = Math.max(s.along, s.across) * 0.75 + 4, c = Stands.CELL_M;
            for (let i = Math.floor((s.x - reach) / c); i <= Math.floor((s.x + reach) / c); i++) for (let j = Math.floor((s.z - reach) / c); j <= Math.floor((s.z + reach) / c); j++) {
                const key = i * 65536 + j;
                if (Stands.cells.has(key)) Stands.cells.get(key).push(s); else Stands.cells.set(key, [s]);
            }
        }
        Stands.picked = null;
        Stands.draw(Stands.now.slice(0, Stands.MOST));
    },

    // The stands about a place
    about: (x, z) => Stands.cells.get(Math.floor(x / Stands.CELL_M) * 65536 + Math.floor(z / Stands.CELL_M)) || [],

    // The nearest to the bike are the ones drawn
    follow(position) {
        if (Stands.now.length <= Stands.MOST || !position) return;
        if (Stands.picked && Math.hypot(position.x - Stands.picked.x, position.z - Stands.picked.z) < Stands.PICK_M) return;
        Stands.picked = { x: position.x, z: position.z };
        const far = s => Math.hypot(s.x - position.x, s.z - position.z);
        Stands.draw([...Stands.now].sort((a, b) => far(a) - far(b)).slice(0, Stands.MOST));
    },

    draw(list) {
        const u = Stands.shared, linear = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
        u.uStands.value = list.length;
        list.forEach((s, k) => {
            u.uStandAt.value[k].set(s.x, s.z, 2 / s.across, 2 / s.along);
            u.uStandTurn.value[k].set(Math.cos(s.heading), Math.sin(s.heading), s.bare, 0);
            u.uStandTone.value[k].set(...s.tone.map(linear), 0);
        });
    },

    // How much of the ground at (x, z) is a stand's bare gravel, 0 to 1: what GLSL's standShare draws
    share(x, z) {
        let most = 0;
        for (const s of Stands.about(x, z)) {
            const dx = x - s.x, dz = z - s.z;
            if (Math.abs(dx) + Math.abs(dz) > s.along + s.across) continue;
            const c = Math.cos(s.heading), n = Math.sin(s.heading), u = dx * c - dz * n, v = dx * n + dz * c;
            const step = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
            const d = Math.hypot(u * 2 / s.across, v * 2 / s.along) + Stands.RAGGED * (Math.sin(u * 0.9 + 1.7 * Math.sin(v * 0.55)) + 0.6 * Math.sin(v * 1.9 + 1.3 * Math.sin(u * 1.4 + 2)));
            const p = 0.5 + 0.25 * (Math.sin(u * 0.83 + 2.1 * Math.sin(v * 0.47)) + Math.sin(v * 0.71 + 1.9 * Math.sin(u * 0.53 + 1)));
            most = Math.max(most, (1 - step(Stands.EDGE[0], Stands.EDGE[1], d)) * (s.bare >= 1 ? 1 : 1 - step(s.bare - 0.1, s.bare + 0.1, p)));
        }
        return most;
    },

    // Whether a thing of plan radius `radius` at (x, z) would stand in a stand's oval, its turf too
    holds(x, z, radius = 0) {
        // (a thing wide enough to reach over a cell is asked of all of them)
        return (radius > 4 ? Stands.now : Stands.about(x, z)).some(s => {
            const dx = x - s.x, dz = z - s.z, c = Math.cos(s.heading), n = Math.sin(s.heading);
            return Math.hypot((dx * c - dz * n) / (s.across / 2 + radius), (dx * n + dz * c) / (s.along / 2 + radius)) < 1;
        });
    },

    get GLSL() {
        const f = v => (Number.isInteger(v) ? `${v}.0` : `${v}`);
        return `
uniform float uStands;
uniform vec4 uStandAt[${Stands.MOST}];
uniform vec4 uStandTurn[${Stands.MOST}];
uniform vec4 uStandTone[${Stands.MOST}];
// The stand's colour under a place and how much of the ground it is (js/world/stands.js, Stands.share)
vec4 standShare(vec2 at) {
    vec4 best = vec4(0.0);
    for (int k = 0; k < ${Stands.MOST}; k++) {
        if (float(k) >= uStands) break;
        vec2 o = at - uStandAt[k].xy, t = uStandTurn[k].xy;
        vec2 p = vec2(o.x * t.x - o.y * t.y, o.x * t.y + o.y * t.x), q = p * uStandAt[k].zw;
        if (dot(q, q) > 1.6) continue;
        float d = length(q) + ${f(Stands.RAGGED)} * (sin(p.x * 0.9 + 1.7 * sin(p.y * 0.55)) + 0.6 * sin(p.y * 1.9 + 1.3 * sin(p.x * 1.4 + 2.0)));
        float turf = 0.5 + 0.25 * (sin(p.x * 0.83 + 2.1 * sin(p.y * 0.47)) + sin(p.y * 0.71 + 1.9 * sin(p.x * 0.53 + 1.0)));
        float bare = uStandTurn[k].z;
        float share = (1.0 - smoothstep(${f(Stands.EDGE[0])}, ${f(Stands.EDGE[1])}, d)) * (bare >= 1.0 ? 1.0 : 1.0 - smoothstep(bare - 0.1, bare + 0.1, turf));
        if (share > best.w) best = vec4(uStandTone[k].rgb, share);
    }
    return best;
}
// Loose stones with straight sides: the cells about scattered points, this share of them a stone. How much of the place is a
// stone, its own light, and the same with the dark ground at its foot
vec4 standStones(vec2 at, float size, float most) {
    vec2 p = at / size, c = floor(p);
    float d1 = 9.0, d2 = 9.0;
    vec2 own = c;
    for (int k = 0; k < 9; k++) {
        vec2 n = c + vec2(float(k % 3) - 1.0, float(k / 3) - 1.0);
        vec2 o = n + 0.15 + 0.7 * vec2(landHash(n), landHash(n + 17.0)) - p;
        float d = dot(o, o);
        if (d < d1) { d2 = d1; d1 = d; own = n; } else if (d < d2) d2 = d;
    }
    float on = step(landHash(own + 7.0), most), in1 = sqrt(d2) - sqrt(d1) - 0.3 * landHash(own + 41.0);
    return vec4(on * smoothstep(0.1, 0.16, in1), landHash(own + 29.0), on * smoothstep(-0.04, 0.12, in1), 0.0);
}
// The gravel: dust and damp in patches, two sizes of stone and the grit between them, each gone before it would shimmer.
// The edge is broken up by the same noise
vec4 standGround(vec4 stand, vec2 at, float dist, out vec2 tilt) {
    float broad = landNoise(at * 0.21 + 3.0), mid = landNoise(at * 0.9 + 9.0), small = dist < 220.0 ? landNoise(at * 3.7) : 0.5;
    float share = smoothstep(0.3, 0.7, stand.w + (mid - 0.5) * 0.35 + (small - 0.5) * 0.45);
    vec3 ground = stand.rgb * (0.66 + 0.42 * broad + 0.26 * mid) * (0.82 + 0.36 * small);
    ground = mix(ground, ground * vec3(0.8, 0.74, 0.66), smoothstep(0.55, 0.8, landNoise(at * 0.37 + 21.0)) * 0.6);
    tilt = vec2(0.0);
    float big = 1.0 - smoothstep(35.0, 120.0, dist), fine = 1.0 - smoothstep(10.0, 45.0, dist);
    // (each reading turned its own way, so the noise's squares never line up into rows)
    mat2 r1 = mat2(0.83, 0.56, -0.56, 0.83), r2 = mat2(0.36, -0.93, 0.93, 0.36);
    if (fine > 0.0) {
        vec2 g = r1 * at * 17.0;
        float g1 = landNoise(g), g2 = landNoise(r2 * at * 41.0), g3 = landNoise(r1 * at * 89.0 + 7.0);
        ground *= mix(1.0, 0.42 + 0.42 * g1 + 0.42 * g2 + 0.34 * g3, fine);
        tilt += vec2(landNoise(g + vec2(0.35, 0.0)) - g1, landNoise(g + vec2(0.0, 0.35)) - g1) * -0.9 * fine;
    }
    if (big > 0.0) {
        vec4 chip = standStones(r2 * at, 0.075, 0.06 + 0.24 * mid * mid), rock = standStones(r1 * at + 5.3, 0.27, 0.05);
        ground *= 1.0 - 0.35 * (max(chip.z, rock.z) - max(chip.x, rock.x)) * big;
        ground = mix(ground, stand.rgb * (0.62 + 0.6 * chip.y) * (0.85 + 0.3 * small), chip.x * big * 0.9);
        ground = mix(ground, stand.rgb * (0.7 + 0.45 * rock.y) * (0.8 + 0.4 * landNoise(at * 23.0)), rock.x * big);
    }
    return vec4(ground, share);
}`;
    }
};

if (typeof module !== 'undefined' && module.exports) module.exports = { Stands };
