// (read once: in jest each read of a global is a slow lookup, load-game.js)
const { Math, Number } = globalThis;

// How alike a model's detailed level and its far level look where the game swaps one for the other: each drawn by a
// small software rasteriser (no GPU, the same numbers on every machine) from the camera of a screen 1080 px high at the
// game's field of view, at the switch distance, from eight sides and two heights. Outline: the soft IoU of the two
// masks (the share of a pixel each covers, 4 x 4 samples a pixel). Tone: the mean linear luminance and hue of the
// pixels each draws, lit by one sun and a sky (once with the sun behind the camera, once behind the model), with the
// colours as the GPU reads them (a float colour the game decodes from sRGB, Graphics.fixColorSpaces).
// tests/unit/far-match.test.js holds the numbers; tools/far-match.mjs prints them (.agent/system/graphics.md,
// "A far level looks like its model").
export const SCREEN = { height: 1080, fov: 70, samples: 4 };
export const VIEWS = { azimuths: [0, 45, 90, 135, 180, 225, 270, 315], elevations: [4, 20] };
// The sun's height, the sun and the sky's strength (linear), the ground's bounce
export const LIGHT = { sunElevation: 35, sun: 1.0, sky: [0.5, 0.55, 0.62], ground: [0.22, 0.2, 0.17] };

const decode = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));

// A list of parts ({ geometry, material }) under `matrix` (a THREE.Matrix4 or null) as flat triangles: positions (9 a
// triangle), normals (3) and albedo (3, linear), the albedo the vertex colours as the GPU reads them times the
// material's colour (a surface material's lift is its map's mean, 0.8, given back: 1)
export function triangles(THREE, parts, matrix = null) {
    const pos = [], nor = [], alb = [], turn = [], uv = [], map = [], maps = [];
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), vn = new THREE.Vector3();
    for (const part of parts) {
        const g = part.geometry, m = part.material || {};
        if (m.visible === false) continue;
        const P = g.attributes.position, C = g.attributes.color, N = g.attributes.normal, I = g.index, U = g.attributes.uv;
        // (a map whose texels the game made, a DataTexture: Scenery.farAtlas; a file's image is not read here)
        const texels = m.map && m.map.image && m.map.image.data && U ? m.map : null;
        let mapAt = -1;
        if (texels) { mapAt = maps.indexOf(texels); if (mapAt < 0) { maps.push(texels); mapAt = maps.length - 1; } }
        const float = C && C.array instanceof Float32Array && !g.userData.linearColors;
        const tint = m.color ? [m.color.r, m.color.g, m.color.b] : [1, 1, 1];
        const lift = m.userData && m.userData.surface && m.color ? 1 / m.color.r : 1;
        // (a flat-shaded or two-sided face is lit by its normal toward the camera, as the GPU's derivative normal is)
        const facing = !!(m.flatShading || m.side === THREE.DoubleSide);
        const world = part.matrix ? (matrix ? matrix.clone().multiply(part.matrix) : part.matrix) : matrix;
        const count = (I ? I.count : P.count) / 3;
        for (let t = 0; t < count; t++) {
            const k = [0, 1, 2].map(i => (I ? I.getX(t * 3 + i) : t * 3 + i));
            a.fromBufferAttribute(P, k[0]); b.fromBufferAttribute(P, k[1]); c.fromBufferAttribute(P, k[2]);
            if (world) { a.applyMatrix4(world); b.applyMatrix4(world); c.applyMatrix4(world); }
            n.subVectors(b, a).cross(c.clone().sub(a));
            if (!(n.lengthSq() > 1e-12)) continue;
            n.normalize();
            if (N) {
                vn.set(0, 0, 0);
                for (const i of k) vn.x += N.getX(i), vn.y += N.getY(i), vn.z += N.getZ(i);
                if (world) vn.transformDirection(world);
                if (vn.dot(n) < 0) n.negate();
            }
            pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
            nor.push(n.x, n.y, n.z);
            map.push(mapAt);
            for (const i of k) uv.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0);
            turn.push(facing ? 1 : 0);
            for (let ch = 0; ch < 3; ch++) {
                let v = 1;
                if (C) {
                    v = 0;
                    for (const i of k) { const raw = ch === 0 ? C.getX(i) : ch === 1 ? C.getY(i) : C.getZ(i); v += float ? decode(raw) : raw; }
                    v /= 3;
                }
                alb.push(v * tint[ch] * lift);
            }
        }
    }
    return { pos: Float32Array.from(pos), nor: Float32Array.from(nor), alb: Float32Array.from(alb), turn: Uint8Array.from(turn), uv: Float32Array.from(uv), map: Int16Array.from(map), maps: maps.map(texels) };
}

// A map's texels as the GPU reads them: linear, from its bytes (sRGB bytes decoded where the texture says so)
const SRGB = Array.from({ length: 256 }, (unused, i) => decode(i / 255));
function texels(texture) {
    const { data, width, height } = texture.image;
    const srgb = texture.encoding === 3001 || texture.colorSpace === 'srgb';
    const out = new Float32Array(width * height * 3);
    for (let i = 0; i < width * height; i++) for (let ch = 0; ch < 3; ch++) out[i * 3 + ch] = srgb ? SRGB[data[i * 4 + ch]] : data[i * 4 + ch] / 255;
    return { width, height, rgb: out, flipY: !!texture.flipY };
}

// A map's colour at (u, v), bilinear, clamped to its edge
export function sample(map, u, v, out) {
    const { width, height, rgb } = map;
    const x = Math.min(Math.max(u * width - 0.5, 0), width - 1), y = Math.min(Math.max((map.flipY ? 1 - v : v) * height - 0.5, 0), height - 1);
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(x0 + 1, width - 1), y1 = Math.min(y0 + 1, height - 1), fx = x - x0, fy = y - y0;
    for (let ch = 0; ch < 3; ch++) {
        const a = rgb[(y0 * width + x0) * 3 + ch], b = rgb[(y0 * width + x1) * 3 + ch], c = rgb[(y1 * width + x0) * 3 + ch], d = rgb[(y1 * width + x1) * 3 + ch];
        out[ch] = (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
    }
    return out;
}

// The box round some triangle sets
export function bounds(...sets) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const s of sets) for (let i = 0; i < s.pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], s.pos[i + k]); hi[k] = Math.max(hi[k], s.pos[i + k]); }
    return { lo, hi, centre: lo.map((v, k) => (v + hi[k]) / 2) };
}

// A camera `distance` m from `centre`, at azimuth `az` and elevation `el` (degrees), looking at it
export function camera(centre, distance, az, el) {
    const ra = az * Math.PI / 180, re = el * Math.PI / 180;
    const eye = [centre[0] + distance * Math.cos(re) * Math.sin(ra), centre[1] + distance * Math.sin(re), centre[2] + distance * Math.cos(re) * Math.cos(ra)];
    const f = centre.map((v, k) => v - eye[k]);
    const fl = Math.hypot(...f);
    const fw = f.map(v => v / fl);
    let r = [fw[2], 0, -fw[0]];
    const rl = Math.hypot(...r) || 1;
    r = r.map(v => -v / rl);
    const u = [r[1] * fw[2] - r[2] * fw[1], r[2] * fw[0] - r[0] * fw[2], r[0] * fw[1] - r[1] * fw[0]];
    return { eye, fw, r, u, distance };
}

// Draws triangle sets from `cam` into a grid of samples over the window `win` (in view-plane units at depth 1):
// for each sample the set's triangle seen (or -1), and where on it (two perspective-correct barycentrics a sample)
function raster(set, cam, win) {
    const { cols, rows, x0, y0, step } = win;
    const depth = new Float32Array(cols * rows).fill(Infinity), id = new Int32Array(cols * rows).fill(-1);
    const bary = new Float32Array(cols * rows * 2);
    const P = set.pos, count = P.length / 9;
    const sx = new Float64Array(3), sy = new Float64Array(3), sz = new Float64Array(3);
    for (let t = 0; t < count; t++) {
        let behind = false;
        for (let v = 0; v < 3; v++) {
            const dx = P[t * 9 + v * 3] - cam.eye[0], dy = P[t * 9 + v * 3 + 1] - cam.eye[1], dz = P[t * 9 + v * 3 + 2] - cam.eye[2];
            const z = dx * cam.fw[0] + dy * cam.fw[1] + dz * cam.fw[2];
            if (z < 0.1) { behind = true; break; }
            sx[v] = ((dx * cam.r[0] + dy * cam.r[1] + dz * cam.r[2]) / z - x0) / step;
            sy[v] = ((dx * cam.u[0] + dy * cam.u[1] + dz * cam.u[2]) / z - y0) / step;
            sz[v] = z;
        }
        if (behind) continue;
        const area = (sx[1] - sx[0]) * (sy[2] - sy[0]) - (sx[2] - sx[0]) * (sy[1] - sy[0]);
        if (Math.abs(area) < 1e-9) continue;
        const minX = Math.max(0, Math.floor(Math.min(sx[0], sx[1], sx[2]))), maxX = Math.min(cols - 1, Math.ceil(Math.max(sx[0], sx[1], sx[2])));
        const minY = Math.max(0, Math.floor(Math.min(sy[0], sy[1], sy[2]))), maxY = Math.min(rows - 1, Math.ceil(Math.max(sy[0], sy[1], sy[2])));
        for (let y = minY; y <= maxY; y++) {
            const py = y + 0.5;
            for (let x = minX; x <= maxX; x++) {
                const px = x + 0.5;
                const w0 = ((sx[1] - px) * (sy[2] - py) - (sx[2] - px) * (sy[1] - py)) / area;
                const w1 = ((sx[2] - px) * (sy[0] - py) - (sx[0] - px) * (sy[2] - py)) / area;
                const w2 = 1 - w0 - w1;
                if (w0 < 0 || w1 < 0 || w2 < 0) continue;
                const z = 1 / (w0 / sz[0] + w1 / sz[1] + w2 / sz[2]);
                const at = y * cols + x;
                if (z < depth[at]) { depth[at] = z; id[at] = t; bary[at * 2] = w0 / sz[0] * z; bary[at * 2 + 1] = w1 / sz[1] * z; }
            }
        }
    }
    return { id, bary };
}

// The albedo a sample of a set reads: its triangle's, times its map's texel where it has one
function albedoAt(set, t, bary, at, out) {
    out[0] = set.alb[t * 3]; out[1] = set.alb[t * 3 + 1]; out[2] = set.alb[t * 3 + 2];
    const m = set.map ? set.map[t] : -1;
    if (m < 0) return out;
    const b0 = bary[at * 2], b1 = bary[at * 2 + 1], b2 = 1 - b0 - b1, uv = set.uv;
    const u = b0 * uv[t * 6] + b1 * uv[t * 6 + 2] + b2 * uv[t * 6 + 4], v = b0 * uv[t * 6 + 1] + b1 * uv[t * 6 + 3] + b2 * uv[t * 6 + 5];
    const texel = sample(set.maps[m], u, v, [0, 0, 0]);
    out[0] *= texel[0]; out[1] *= texel[1]; out[2] *= texel[2];
    return out;
}

// The light on each triangle of a set (times its albedo where `albedo`), the sun from `sun` (a unit vector toward it)
function shades(set, sun, eye, albedo = true) {
    const n = set.nor.length / 3, out = new Float32Array(n * 3);
    const L = LIGHT;
    for (let t = 0; t < n; t++) {
        let nx = set.nor[t * 3], ny = set.nor[t * 3 + 1], nz = set.nor[t * 3 + 2];
        if (set.turn && set.turn[t] && (eye[0] - set.pos[t * 9]) * nx + (eye[1] - set.pos[t * 9 + 1]) * ny + (eye[2] - set.pos[t * 9 + 2]) * nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const lambert = Math.max(0, nx * sun[0] + ny * sun[1] + nz * sun[2]);
        const up = (ny + 1) / 2;
        for (let ch = 0; ch < 3; ch++) out[t * 3 + ch] = (albedo ? set.alb[t * 3 + ch] : 1) * (L.sun * lambert + L.sky[ch] * up + L.ground[ch] * (1 - up));
    }
    return out;
}

const luminance = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

// The texture detail of a picture: its edge energy, the mean step in luminance from each pixel of the inside to the
// next one across and down, over the mean luminance there (shutters, frames, slats, a band of timber over plaster:
// what a face of one colour has none of). The outline's own edge is outside the inside
export function detailOf(L, inside, W) {
    let step = 0, sum = 0;
    for (let i = 0; i < L.length; i++) {
        if (!inside[i]) continue;
        step += Math.abs(L[i + 1] - L[i]) + Math.abs(L[i + W] - L[i]);
        sum += L[i];
    }
    return sum ? step / sum : 0;
}

function hue(c) {
    const max = Math.max(...c), min = Math.min(...c), d = max - min;
    if (d < 1e-6) return { hue: 0, chroma: 0 };
    let h = max === c[0] ? ((c[1] - c[2]) / d) % 6 : max === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4;
    return { hue: (h * 60 + 360) % 360, chroma: d / max };
}

// One view: both sets drawn at `distance` from the centre of both, azimuth `az`, elevation `el`; the soft IoU of their
// masks and, for each sun (`front`: behind the camera and 45 degrees to its right; `back`: behind the model), the mean
// luminance of each and its hue. `screen` overrides SCREEN; `pixels` true also returns the two masks
export function view(near, far, distance, az, el, screen = SCREEN, pixels = false) {
    const box = bounds(near, far);
    const cam = camera(box.centre, distance, az, el);
    const step = 2 * Math.tan(screen.fov * Math.PI / 360) / screen.height / screen.samples;
    // The window: the box's corners on the view plane, a sample over
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
        const p = [i & 1 ? box.hi[0] : box.lo[0], i & 2 ? box.hi[1] : box.lo[1], i & 4 ? box.hi[2] : box.lo[2]].map((v, k) => v - cam.eye[k]);
        const z = p[0] * cam.fw[0] + p[1] * cam.fw[1] + p[2] * cam.fw[2];
        const x = (p[0] * cam.r[0] + p[1] * cam.r[1] + p[2] * cam.r[2]) / z, y = (p[0] * cam.u[0] + p[1] * cam.u[1] + p[2] * cam.u[2]) / z;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const S = screen.samples;
    const px = step * S;
    x0 = Math.floor(x0 / px) * px - px; y0 = Math.floor(y0 / px) * px - px;
    const cols = Math.ceil((x1 - x0) / px + 2) * S, rows = Math.ceil((y1 - y0) / px + 2) * S;
    const win = { cols, rows, x0, y0, step };
    const drawn = [raster(near, cam, win), raster(far, cam, win)];
    const ids = drawn.map(d => d.id);
    // Coverage a pixel
    const W = cols / S, H = rows / S;
    const cover = ids.map(id => {
        const out = new Float32Array(W * H);
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (id[y * cols + x] >= 0) out[Math.floor(y / S) * W + Math.floor(x / S)] += 1 / (S * S);
        return out;
    });
    let inter = 0, union = 0;
    for (let i = 0; i < W * H; i++) { inter += Math.min(cover[0][i], cover[1][i]); union += Math.max(cover[0][i], cover[1][i]); }
    const iou = union ? inter / union : 1;
    // (the pixels both levels cover whole, with their four neighbours: the inside, where the detail is read)
    const whole = i => cover[0][i] > 0.999 && cover[1][i] > 0.999;
    const inside = new Uint8Array(W * H);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        inside[i] = whole(i) && whole(i - 1) && whole(i + 1) && whole(i - W) && whole(i + W) ? 1 : 0;
    }
    // The suns: toward the camera's side (front) and away from it (back), at the sun's height
    const se = LIGHT.sunElevation * Math.PI / 180;
    const toward = (azDeg) => { const r = azDeg * Math.PI / 180; return [Math.cos(se) * Math.sin(r), Math.sin(se), Math.cos(se) * Math.cos(r)]; };
    const tone = {}, images = {};
    const alb = [0, 0, 0];
    for (const [name, sunAz] of [['front', az + 45], ['back', az + 180 + 30]]) {
        const sun = toward(sunAz);
        const lum = [];
        const means = [near, far].map((set, k) => {
            const light = shades(set, sun, cam.eye, false), sum = [0, 0, 0];
            const img = new Float32Array(W * H * 3);
            const { id, bary } = drawn[k];
            let n = 0;
            for (let i = 0; i < id.length; i++) {
                const t = id[i];
                if (t < 0) continue;
                albedoAt(set, t, bary, i, alb);
                const at = (Math.floor(Math.floor(i / cols) / S) * W + Math.floor((i % cols) / S)) * 3;
                for (let ch = 0; ch < 3; ch++) {
                    const c = alb[ch] * light[t * 3 + ch];
                    sum[ch] += c;
                    img[at + ch] += c / (S * S);
                }
                n++;
            }
            lum.push(Float32Array.from({ length: W * H }, (unused, i) => luminance([img[i * 3], img[i * 3 + 1], img[i * 3 + 2]])));
            if (pixels) (images[name] = images[name] || [])[k] = img;
            return n ? sum.map(v => v / n) : [0, 0, 0];
        });
        const ln = luminance(means[0]), lf = luminance(means[1]);
        const hn = hue(means[0]), hf = hue(means[1]);
        let dh = Math.abs(hn.hue - hf.hue);
        if (dh > 180) dh = 360 - dh;
        const detail = lum.map(L => detailOf(L, inside, W));
        tone[name] = { near: ln, far: lf, lum: ln ? (lf - ln) / ln : 0, hue: Math.min(hn.chroma, hf.chroma) > 0.05 ? dh : 0, rgb: means, detail: { near: detail[0], far: detail[1] } };
    }
    return { iou, tone, ...(pixels ? { masks: cover, images, width: W, height: H } : {}) };
}

// Every view of a pair at `distance`: the worst IoU, the mean IoU, the worst luminance difference (signed, the one of
// largest size) and the worst hue difference, and each view's numbers
export function compare(near, far, distance, screen = SCREEN) {
    const views = [];
    for (const el of VIEWS.elevations) for (const az of VIEWS.azimuths) views.push({ az, el, ...view(near, far, distance, az, el, screen) });
    const lums = views.flatMap(v => [v.tone.front.lum, v.tone.back.lum]);
    const worstLum = lums.reduce((w, v) => (Math.abs(v) > Math.abs(w) ? v : w), 0);
    // (the mean over the views of each sun: what the eye reads of the pair as the camera moves round it)
    const meanLum = ['front', 'back'].map(s => views.reduce((sum, v) => sum + v.tone[s].far, 0) / views.reduce((sum, v) => sum + v.tone[s].near, 0) - 1);
    return {
        distance,
        iou: Math.min(...views.map(v => v.iou)),
        meanIou: views.reduce((s, v) => s + v.iou, 0) / views.length,
        lum: worstLum,
        meanLum: meanLum.reduce((w, v) => (Math.abs(v) > Math.abs(w) ? v : w), 0),
        hue: Math.max(...views.flatMap(v => [v.tone.front.hue, v.tone.back.hue])),
        // (the far level's edge energy over the near one's, over the views and both suns: 1 is as much detail)
        detail: ['front', 'back'].reduce((sum, s) => sum + views.reduce((a, v) => a + v.tone[s].detail.far, 0) / views.reduce((a, v) => a + v.tone[s].detail.near, 0), 0) / 2,
        views
    };
}
