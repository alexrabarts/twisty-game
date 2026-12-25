// Rain on the visor: drops of water on the glass between the rider and the road. A pass over the finished picture, drawn
// only while there is water on the glass, so a dry ride pays nothing. Three kinds, all worked out in the shader:
//   - beads, which land, sit and dry where they are
//   - runners, which slide down the glass at a low speed
//   - streamers, which the wind of the ride drives out from the middle of the view
// Each drop is a small lens: it shows the scene behind it upside down, as a real one does. The middle of the view, where
// the road is, stays clear: the rider has to read it. The screen's own signs are page elements and are not drawn over
const VisorRain = {
    // wetS, dryS: the seconds the glass takes to wet in full rain and to dry out of it. clear, full: the distance from the
    // middle, in the shorter side of the view, under which there is no drop and past which there are all of them
    LOOK: Object.freeze({ wetS: 3, dryS: 6, clear: 0.2, full: 0.62, windFrom: 0.12, windFull: 0.4, slide: 0.07, stream: 0.5 }),

    // A dry glass. `slide` and `stream` are how far the runners and the streamers have gone; they are kept here, and not
    // worked out from the clock, so a change of speed changes how fast a drop moves and never where it is
    state() {
        return { amount: 0, wind: 0, slide: 0, stream: 0, time: 0 };
    },

    // One step: `rain` is the rain that reaches the rider, 0 to 1 (none under a roof), `speedRatio` the share of the bike's top speed
    step(state, dt, rain, speedRatio) {
        if (!(dt > 0)) return state;
        const L = VisorRain.LOOK;
        const share = value => Math.max(0, Math.min(1, Number(value) || 0));
        const target = share(rain);
        const change = target > state.amount ? dt / L.wetS : -dt / L.dryS;
        state.amount = target > state.amount ? Math.min(target, state.amount + change) : Math.max(target, state.amount + change);
        const wind = share((share(speedRatio) - L.windFrom) / (L.windFull - L.windFrom));
        state.wind += (wind - state.wind) * Math.min(1, dt * 2);
        if (state.amount <= 0) {
            // A dry glass starts from nothing the next time, which keeps the numbers small on a long ride
            state.slide = state.stream = state.time = 0;
            return state;
        }
        state.time += dt;
        state.slide += dt * L.slide * (1 + state.wind);
        state.stream += dt * L.stream * (0.25 + 0.75 * state.wind);
        return state;
    },

    // The rain that reaches the rider: the weather's share by its strength, less the cover of a tunnel or a gallery
    reaching(game) {
        const weather = game.weatherSystem;
        const rain = weather && weather.mix ? (weather.mix.rain || 0) * (weather.weatherIntensity === undefined ? 1 : weather.weatherIntensity) : 0;
        if (!(rain > 0)) return 0;
        const env = game.environment;
        const roof = env && env.isWorld && env.tubeShareAt && game.vehicle ? env.tubeShareAt(Math.max(0, game.vehicle.routeS || 0)) : 0;
        return Math.max(0, Math.min(1, rain)) * (1 - Math.max(0, Math.min(1, roof || 0)));
    },

    FRAGMENT: `
    uniform sampler2D tSource;
    uniform vec2 uSpan;   // the view in units of its shorter side
    uniform vec2 uTexel;
    uniform vec2 uClear;
    uniform float uAmount;
    uniform float uWind;
    uniform float uSlide;
    uniform float uStream;
    // 1 for the whole drawing, 0 for the light one: the large drops alone, each read from one point of the scene
    uniform float uFine;
    uniform float uTime;
    varying vec2 vUv;

    vec3 hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
        q += dot(q, q.yxz + 33.33);
        return fract((q.xxy + q.yzz) * q.zyx);
    }

    // A drop as (the way from its middle, in its radius; how much of the pixel it covers)
    vec3 drop(vec2 d, float r) {
        vec2 n = d / max(r, 1e-4);
        return vec3(n, 1.0 - smoothstep(0.8, 1.0, length(n)));
    }

    // The drop on top is the one seen
    vec3 over(vec3 a, vec3 b) { return b.z > a.z ? b : a; }

    vec3 beads(vec2 p, float cell, float share) {
        vec2 q = p / cell, id = floor(q);
        vec3 h = hash(id + 17.0);
        float life = uTime / (5.0 + 7.0 * h.x) + h.y;
        vec3 k = hash(id + 31.0 * mod(floor(life), 97.0));
        float age = fract(life);
        float on = step(k.z, share) * smoothstep(0.0, 0.015, age) * (1.0 - smoothstep(0.6, 1.0, age));
        float r = (0.1 + 0.2 * k.x * k.x) * on;
        vec2 d = fract(q) - 0.3 - 0.4 * k.yx;
        // No bead is quite round
        d *= 1.0 + 0.08 * vec2(sin(d.y * 14.0 + k.x * 6.0), sin(d.x * 12.0 + k.y * 6.0));
        return drop(d, r);
    }

    // Drops that travel along +y of a plane of cells, ratio times as long as they are wide, each with a thin tail of water behind it
    vec3 travel(vec2 q, float ratio, float columns, float shift, float share) {
        float column = mod(floor(q.x), columns);
        vec3 c = hash(vec2(column, 3.0));
        float y = q.y - shift * (0.6 + 0.8 * c.x) - c.y * 7.0;
        vec3 h = hash(vec2(column, mod(floor(y), 251.0)));
        float r = (0.13 + 0.12 * h.x) * step(h.z, share);
        float x = fract(q.x) - 0.32 - 0.36 * h.y;
        float f = fract(y) - 0.78;
        float bend = 0.05 * sin(y * 9.0 + c.z * 6.0) * smoothstep(0.0, -0.4, f);
        vec3 head = drop(vec2(x, f * ratio * (f > 0.0 ? 0.95 : 0.6)), r);
        float along = smoothstep(-0.72, -0.05, f) * step(f, 0.0);
        vec3 tail = drop(vec2(x - bend, 0.0), r * 0.5 * along);
        tail.z *= 0.7;
        return over(head, tail);
    }

    void main() {
        vec3 base = texture2D(tSource, vUv).rgb;
        vec2 p = (vUv - 0.5) * uSpan;
        float radius = length(p);
        float share = uAmount * smoothstep(uClear.x, uClear.y, radius);
        vec3 best = vec3(0.0);
        if (share > 0.001) {
            best = beads(p, 0.1, share * 0.55);
            if (uFine > 0.5) best = over(best, beads(p + 5.3, 0.036, share * 0.45));
            if (uWind < 0.99) best = over(best, travel(vec2(p.x / 0.08, -p.y / 0.26) + 40.0, 3.25, 512.0, uSlide / 0.26, share * 0.5 * (1.0 - uWind)));
            // Angle against the log of the distance: a square cell stays square, and a drop grows as it goes out
            if (uWind > 0.01) {
                float turn = atan(p.y, p.x) / 6.2831853 + 0.5;
                best = over(best, travel(vec2(turn * 80.0, log(max(radius, 0.05)) * 80.0 / 6.2831853 / 3.2 + 20.0), 3.2, 80.0, uStream, share * 0.6 * uWind));
            }
        }
        if (best.z > 0.003) {
            // The lens turns the scene over and draws it small, so it is read at four points or it would shimmer
            float bulge = dot(best.xy, best.xy);
            vec2 at = vUv - best.xy * (0.16 + 0.2 * bulge) / uSpan;
            vec2 wide = uTexel * 3.0;
            vec3 seen = uFine < 0.5 ? texture2D(tSource, clamp(at, 0.002, 0.998)).rgb : 0.25 * (texture2D(tSource, clamp(at + wide, 0.002, 0.998)).rgb + texture2D(tSource, clamp(at - wide, 0.002, 0.998)).rgb
                + texture2D(tSource, clamp(at + vec2(wide.x, -wide.y), 0.002, 0.998)).rgb + texture2D(tSource, clamp(at + vec2(-wide.x, wide.y), 0.002, 0.998)).rgb);
            // Dark where the water turns the light away at its upper edge, light where it gathers it at the lower
            float edge = smoothstep(0.45, 1.0, bulge);
            seen *= 1.0 - 0.3 * edge * (0.5 + 0.5 * best.y);
            seen += (1.0 - seen) * 0.22 * edge * max(0.0, -best.y);
            base = mix(base, seen, best.z);
        }
        gl_FragColor = vec4(base, 1.0);
    }
`
};
