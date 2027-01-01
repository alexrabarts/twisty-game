// Steady: smoothing over time. Each frame is drawn a part of a pixel aside from the last, and joined with what the frames
// before it showed of the same place, so an edge, a wire or a row of leaves settles to what lies in its pixel and does not
// flicker from frame to frame as it moves. A frame drawn at a share of the screen's pixels (Sharpness) fills in the rest
// over a few frames the same way.
//
// Where a place was a frame ago comes from the depth and the two cameras. The bike and the vehicles near it move by
// themselves: each is a box with its own movement (Steady.movers), and a pixel inside one goes by that. What has changed
// since is held to what the new frame shows round the pixel, so nothing leaves a trail. The passes: js/graphics.js.
const STEADY_BODIES = 8;
const GFX_STEADY = `
    uniform sampler2D tNow;
    uniform sampler2D tDepth;
    uniform sampler2D tPast;
    uniform sampler2D tAO;
    uniform float uAO;
    uniform vec2 uNowSize;
    uniform vec2 uPastSize;
    uniform vec2 uJitter;
    uniform vec4 uProj;
    uniform mat4 uTurn;
    uniform mat4 uPastClip;
    uniform vec4 uBody[${STEADY_BODIES * 6}];
    uniform float uBodies;
    uniform float uKeep;
    uniform float uSpread;
    varying vec2 vUv;
    ${GFX_AO_ON}
    // (bright things are pressed together while they are averaged: one lamp would hold a whole pixel otherwise)
    vec3 steadyIn(vec3 c) {
        c = clamp(c, 0.0, 200.0);
        c /= 1.0 + max(c.r, max(c.g, c.b));
        return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25)));
    }
    vec3 steadyOut(vec3 y) {
        vec3 c = clamp(vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z), 0.0, 0.995);
        return c / (1.0 - max(c.r, max(c.g, c.b)));
    }
    void main() {
        vec2 texel = 1.0 / uNowSize;
        vec2 spot = vUv * uNowSize;
        vec2 base = floor(spot - uJitter) + 0.5;
        // (the occlusion goes in here, so it is joined over time with the rest: added after, it jumped from frame to frame)
        float open = uAO > 0.5 ? texture2D(tAO, (base + uJitter) * texel).r : 0.5;
        vec3 sum = vec3(0.0), mean = vec3(0.0), square = vec3(0.0), low = vec3(9.0), high = vec3(-9.0);
        float weight = 0.0, best = 0.0;
        for (int y = -1; y <= 1; y++) {
            for (int x = -1; x <= 1; x++) {
                vec2 at = base + vec2(float(x), float(y));
                vec3 c = steadyIn(aoOn(texture2D(tNow, at * texel).rgb, open));
                vec2 off = at + uJitter - spot;
                float w = exp(-2.3 * dot(off, off));
                sum += c * w;
                weight += w;
                best = max(best, w);
                mean += c;
                square += c * c;
                low = min(low, c);
                high = max(high, c);
            }
        }
        vec3 now = sum / weight;
        // A thing well in front of what the pixel itself shows carries its edge along with it. On one surface the pixel goes by
        // its own depth: the road a pixel nearer moves further in a frame, and its lines were smeared along it
        vec2 nearAt = base;
        float dist = uProj.y / (texture2D(tDepth, base * texel).r * 2.0 - 1.0 + uProj.x), front = dist * 0.9;
        for (int i = 0; i < 4; i++) {
            vec2 corner = base + vec2(i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0);
            float d = uProj.y / (texture2D(tDepth, corner * texel).r * 2.0 - 1.0 + uProj.x);
            if (d < front) { front = d; dist = d; nearAt = corner; }
        }
        vec2 at = (nearAt + uJitter) * texel;
        vec3 place = (uTurn * vec4((at * 2.0 - 1.0) * uProj.zw * dist, -dist, 0.0)).xyz;
        vec4 from = vec4(place, 1.0);
        for (int i = 0; i < ${STEADY_BODIES}; i++) {
            if (float(i) >= uBodies) break;
            vec4 p = vec4(place, 1.0);
            vec3 inside = abs(vec3(dot(uBody[i * 6], p), dot(uBody[i * 6 + 1], p), dot(uBody[i * 6 + 2], p)));
            if (max(inside.x, max(inside.y, inside.z)) < 1.0) {
                from = vec4(dot(uBody[i * 6 + 3], p), dot(uBody[i * 6 + 4], p), dot(uBody[i * 6 + 5], p), 1.0);
                break;
            }
        }
        vec4 clip = uPastClip * from;
        vec2 past = vUv + (clip.xy / max(clip.w, 1e-4) * 0.5 + 0.5 - at);
        float keep = uKeep;
        if (clip.w <= 0.0 || past.x < 0.0 || past.y < 0.0 || past.x > 1.0 || past.y > 1.0) keep = 0.0;
        // The past through a sharp filter of five reads: a plain one softens a little each frame, and the softness adds up
        vec2 q = past * uPastSize, c1 = floor(q - 0.5) + 0.5, f = q - c1;
        vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
        vec2 w12 = w1 + w2, c0 = (c1 - 1.0) / uPastSize, c3 = (c1 + 2.0) / uPastSize, c12 = (c1 + w2 / w12) / uPastSize;
        float s0 = w12.x * w0.y, s1 = w0.x * w12.y, s2 = w12.x * w12.y, s3 = w3.x * w12.y, s4 = w12.x * w3.y;
        vec3 held = texture2D(tPast, vec2(c12.x, c0.y)).rgb * s0 + texture2D(tPast, vec2(c0.x, c12.y)).rgb * s1 + texture2D(tPast, c12).rgb * s2
            + texture2D(tPast, vec2(c3.x, c12.y)).rgb * s3 + texture2D(tPast, vec2(c12.x, c3.y)).rgb * s4;
        vec3 before = steadyIn(max(held / (s0 + s1 + s2 + s3 + s4), vec3(0.0)));
        mean /= 9.0;
        vec3 spread = sqrt(max(square / 9.0 - mean * mean, vec3(0.0))) * uSpread;
        vec3 lo = max(low, mean - spread), hi = min(high, mean + spread);
        // (pulled toward the middle along a line, and not cut off colour by colour: no false hues)
        vec3 half_ = max((hi - lo) * 0.5, vec3(1e-4)), mid = (hi + lo) * 0.5, away = before - mid;
        vec3 over = abs(away / half_);
        float most = max(over.x, max(over.y, over.z));
        vec3 kept = most > 1.0 ? mid + away / most : before;
        // (a pixel this frame's samples lie far from takes less of it)
        float fresh = (1.0 - keep) * clamp(best * 1.6, 0.15, 1.0);
        if (keep <= 0.0) fresh = 1.0;
        gl_FragColor = vec4(steadyOut(mix(kept, now, fresh)), 1.0);
    }
`;

class Steady {
    // `keep`: the share of the past in a frame; `steps`: the places in a pixel the frames are drawn at, one after the other;
    // `share`: of the canvas's pixels a side, what the scene is drawn at under it;
    // `cutM`, `cutDeg`: a camera that moved further in a frame has cut to another view
    static get RULE() { return Steady.rule || (Steady.rule = Object.freeze({ keep: 0.92, steps: 8, smallSteps: 16, cutM: 12, cutDeg: 25, nearM: 90, share: 0.9 })); }

    // The place in the pixel of step i, each way from -0.5 to 0.5 (Halton 2, 3)
    static place(i) {
        const part = (n, base) => { let f = 1, r = 0; for (; n > 0; n = Math.floor(n / base)) { f /= base; r += f * (n % base); } return r; };
        return [part(i + 1, 2) - 0.5, part(i + 1, 3) - 0.5];
    }

    constructor(pass) {
        const four = () => new THREE.Matrix4();
        this.material = pass(GFX_STEADY, {
            tNow: { value: null }, tDepth: { value: null }, tPast: { value: null }, tAO: { value: null }, uAO: { value: 0 }, uNowSize: { value: new THREE.Vector2(1, 1) }, uPastSize: { value: new THREE.Vector2(1, 1) },
            uJitter: { value: new THREE.Vector2() }, uProj: { value: new THREE.Vector4() }, uTurn: { value: four() }, uPastClip: { value: four() },
            uBody: { value: Array.from({ length: STEADY_BODIES * 6 }, () => new THREE.Vector4()) }, uBodies: { value: 0 }, uKeep: { value: 0 }, uSpread: { value: 1.5 }
        });
        this.targets = null;
        this.step = 0;
        this.past = null;
        this.jitter = [0, 0];
        this.seen = new WeakMap();
        this.work = { view: four(), clip: four(), to: four(), from: four(), own: four(), shape: four(), eye: new THREE.Vector3() };
    }

    setSize(width, height) {
        if (this.targets && this.targets[0].width === width && this.targets[0].height === height) return;
        if (this.targets) for (const t of this.targets) t.dispose();
        const options = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false };
        this.targets = [0, 1].map(() => new THREE.WebGLRenderTarget(width, height, options));
        this.past = null;
    }

    // Before the scene is drawn: the camera a part of a pixel aside. after() puts it back
    before(camera, width, height, whole) {
        const n = whole ? Steady.RULE.steps : Steady.RULE.smallSteps, e = camera.projectionMatrix.elements;
        this.step = (this.step + 1) % n;
        this.jitter = Steady.place(this.step);
        this.was = [e[8], e[9]];
        e[8] += 2 * this.jitter[0] / width;
        e[9] += 2 * this.jitter[1] / height;
    }

    after(camera) {
        if (!this.was) return;
        camera.projectionMatrix.elements[8] = this.was[0];
        camera.projectionMatrix.elements[9] = this.was[1];
        this.was = null;
    }

    // Joins the frame in `source` with those before it; returns the target that holds the picture
    draw(graphics, source, scene, camera, movers, occlusion) {
        const u = this.material.uniforms, W = this.work, R = Steady.RULE, [held, next] = this.targets, e = Graphics.glView(camera).elements;
        u.tNow.value = source.texture;
        u.tDepth.value = source.depthTexture;
        u.tPast.value = held.texture;
        u.tAO.value = occlusion ? occlusion.texture : graphics.nothing.texture;
        u.uAO.value = occlusion ? 1 : 0;
        u.uNowSize.value.set(source.width, source.height);
        u.uPastSize.value.set(next.width, next.height);
        u.uJitter.value.set(this.jitter[0], this.jitter[1]);
        u.uProj.value.set(e[10], e[14], 1 / e[0], 1 / e[5]);
        // (all of it from the camera: 50 km out a number of the graphics card holds 4 mm)
        const eye = W.eye.setFromMatrixPosition(camera.matrixWorld);
        u.uTurn.value.copy(camera.matrixWorld).setPosition(0, 0, 0);
        W.clip.multiplyMatrices(Graphics.glView(camera), W.view.copy(camera.matrixWorld).invert());
        const last = this.past, turn = camera.matrixWorld.elements;
        const facing = last ? turn[8] * last.ahead[0] + turn[9] * last.ahead[1] + turn[10] * last.ahead[2] : -1;
        const on = !!last && last.scene === scene && eye.distanceTo(last.eye) < R.cutM && facing > Math.cos(R.cutDeg * Math.PI / 180);
        u.uKeep.value = on ? R.keep : 0;
        if (on) u.uPastClip.value.copy(last.clip).multiply(W.to.makeTranslation(eye.x, eye.y, eye.z));
        u.uBodies.value = on ? this.bodies(movers, eye) : (this.bodies(movers, eye), 0);
        graphics.renderPass(this.material, next);
        this.targets = [next, held];
        this.past = { scene, eye: eye.clone(), clip: (last ? last.clip : new THREE.Matrix4()).copy(W.clip), ahead: [turn[8], turn[9], turn[10]] };
        return next;
    }

    // What moves by itself: for each its box, and where a point in it was a frame ago. Returns how many
    bodies(movers, eye) {
        const out = this.material.uniforms.uBody.value, W = this.work;
        let n = 0;
        for (const { object, half, up } of movers || []) {
            if (n >= STEADY_BODIES) break;
            const was = this.seen.get(object), now = object.matrixWorld;
            if (was) {
                // (a box of 1 each way, from the camera)
                W.own.copy(now).multiply(W.from.makeTranslation(0, up, 0)).multiply(W.shape.makeScale(half[0], half[1], half[2])).invert().multiply(W.to.makeTranslation(eye.x, eye.y, eye.z));
                W.shape.makeTranslation(-eye.x, -eye.y, -eye.z).multiply(was).multiply(W.from.copy(now).invert()).multiply(W.to);
                for (let r = 0; r < 3; r++) {
                    const a = W.own.elements, b = W.shape.elements;
                    out[n * 6 + r].set(a[r], a[r + 4], a[r + 8], a[r + 12]);
                    out[n * 6 + 3 + r].set(b[r], b[r + 4], b[r + 8], b[r + 12]);
                }
                n++;
            }
        }
        for (const { object } of movers || []) {
            const was = this.seen.get(object);
            if (was) was.copy(object.matrixWorld);
            else this.seen.set(object, object.matrixWorld.clone());
        }
        return n;
    }

    // The bike and the vehicles nearest to the camera, each with its box: half its size, and its middle above its own origin
    static movers(game) {
        const list = [], { vehicle, traffic, camera } = game, eye = camera.position, near = [];
        if (vehicle && vehicle.group && vehicle.group.visible) list.push({ object: vehicle.group, half: [0.75, 1.15, 1.35], up: 1.1 });
        if (traffic) {
            for (const bike of traffic.motorcycles || []) if (bike.bikeGroup && bike.bikeGroup.visible) near.push({ object: bike.bikeGroup, half: [0.75, 1.15, 1.35], up: 1.1 });
            for (const car of traffic.cars || []) {
                if (!car.carGroup || !car.carGroup.visible) continue;
                const size = car.size || Traffic.sizeOf('car'), tall = ((typeof Traffic !== 'undefined' && Traffic.KINDS[car.vehicleKind]) || {}).height || 1.9;
                near.push({ object: car.carGroup, half: [size.width / 2 + 0.25, tall / 2 + 0.05, size.length / 2 + 0.2], up: tall / 2 + 0.08 });
            }
        }
        for (const one of near) one.off = one.object.position.distanceToSquared(eye);
        near.sort((a, b) => a.off - b.off);
        for (const one of near) if (one.off < Steady.RULE.nearM ** 2 && list.length < STEADY_BODIES) list.push(one);
        return list;
    }

    dispose() {
        if (this.targets) for (const t of this.targets) t.dispose();
        this.targets = this.past = null;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { Steady };
