// GpuLeaves: leaves and needles on the trees near the camera, on WebGPU. A tree's near shape (assets/trees) is a few
// hundred flat faces. It stays as the inside of the crown, and here its foliage faces are strewn with leaves, each a
// small folded shape with its own turn and tone: a broadleaf's leaves, a conifer's needles in short tufts.
//
// One geometry holds a species' leaves in a shuffled order. So a tree further off draws the first few of the same leaves,
// each wider, and no leaf jumps as a tree comes near (the vertex shader takes the rest in one by one).
const GpuLeaves = {
    // How far (m) all the leaves are drawn, and how far any are, at the full tree detail (GpuForest.frame scales both)
    NEAR_M: 30,
    FAR_M: 95,
    // The share of a tree's leaves left at NEAR_M and at FAR_M
    LEFT: [0.36, 0.16],
    // By kind: how many leaves a tree has, a leaf's length and half its width (m), how far they stand off the crown's
    // face (m), and how much each turns its own way. `draw` and `dark`: how far the crown's own faces are drawn in toward
    // the trunk under the leaves, and what is left of their light
    KINDS: {
        conifer: { count: 15000, long: 0.3, half: 0.013, off: 0.05, wild: 0.55, fold: 0.1, draw: 0.62, dark: 0.5 },
        broadleaf: { count: 11000, long: 0.17, half: 0.055, off: 0.18, wild: 0.9, fold: 0.35, draw: 0.95, dark: 0.55 },
        bush: { count: 2600, long: 0.075, half: 0.02, off: 0.04, wild: 0.9, fold: 0.3, draw: 0.92, dark: 0.6 }
    },
    // A leaf's corners: along it (0 to 1), aside (in half widths and in lengths) and lifted (half widths), and its faces.
    // A broadleaf's is folded at the middle; a conifer's is two needles from one foot
    SHAPES: {
        needles: { corners: [[0, -1, 0, 0], [0, 1, 0, 0], [0.95, 0, -0.3, 0], [0, -1, 0, 0], [0, 1, 0, 0], [1, 0, 0.22, 0.5]], faces: [0, 1, 2, 3, 4, 5] },
        leaf: { corners: [[0, 0, 0, 0], [0.42, -1, 0, 1], [0.42, 1, 0, 1], [1, 0, 0, -1]], faces: [0, 1, 3, 0, 3, 2] }
    },
    reach: { value: new THREE.Vector2(1, 2) },
    made: new Map(),

    // Every leaf of a species, from the foliage faces of its near shape: a leaf's foot (position), its light's direction
    // (normal: the crown's more than its own, so a crown is lit as one), its colour, and `leaf`: from the foot to the
    // point, and the leaf's place in the order
    geometry(shape) {
        const L = GpuLeaves, held = L.made.get(shape.name);
        if (held) return held;
        const k = L.KINDS[shape.kind], faces = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
        let whole = 0;
        for (const { geometry } of Scenery.levelsOf(shape).near) {
            const { position, color } = geometry.attributes, index = geometry.index;
            if (!color) continue;
            for (let i = 0; i < (index ? index.count : position.count); i += 3) {
                const [p, q, r] = [0, 1, 2].map(n => (index ? index.getX(i + n) : i + n));
                const hue = [0, 1, 2].map(n => (color.getComponent(p, n) + color.getComponent(q, n) + color.getComponent(r, n)) / 3);
                // (wood has none: Vegetation.recolour tells it the same way)
                if (hue[1] <= hue[0] * 1.15) continue;
                a.fromBufferAttribute(position, p); b.fromBufferAttribute(position, q); c.fromBufferAttribute(position, r);
                const side = b.clone().sub(a), far = c.clone().sub(a), normal = side.clone().cross(far), area = normal.length() / 2;
                if (!(area > 1e-6)) continue;
                faces.push({ from: a.clone(), side, far, normal: normal.normalize(), hue, upto: whole += area });
            }
        }
        const random = n => Scenery.hash(n, 17, 311), count = faces.length ? k.count : 0;
        const { corners, faces: ends } = L.SHAPES[shape.kind === 'conifer' ? 'needles' : 'leaf'], per = corners.length;
        const at = new Float32Array(count * per * 3), light = new Float32Array(count * per * 3), tint = new Float32Array(count * per * 3), leaf = new Float32Array(count * per * 4), index = [];
        const foot = new THREE.Vector3(), out = new THREE.Vector3(), way = new THREE.Vector3(), across = new THREE.Vector3(), up = new THREE.Vector3(), point = new THREE.Vector3();
        const middle = shape.kind === 'conifer' ? 0 : Scenery.boxOf(shape).max.y * 0.55;
        for (let i = 0; i < count; i++) {
            const r = n => random(i * 16 + n), aim = r(0) * whole;
            let low = 0, high = faces.length - 1;
            while (low < high) { const mid = (low + high) >> 1; if (faces[mid].upto < aim) low = mid + 1; else high = mid; }
            const face = faces[low];
            let u = r(1), v = r(2);
            if (u + v > 1) { u = 1 - u; v = 1 - v; }
            foot.copy(face.from).addScaledVector(face.side, u).addScaledVector(face.far, v);
            // Out from the trunk for a conifer, from the crown's middle for the rest
            out.set(foot.x, shape.kind === 'conifer' ? 0 : foot.y - middle, foot.z).normalize();
            up.copy(face.normal);
            if (up.dot(out) < 0 && (shape.kind !== 'conifer' || up.y < 0)) up.negate();
            foot.addScaledVector(up, k.off * r(3));
            way.set(r(4) - 0.5, r(5) - 0.5, r(6) - 0.5).multiplyScalar(2 * k.wild).add(out);
            // (needles lie along their bough and droop at its end; leaves hang from the crown's face)
            if (shape.kind === 'conifer') way.addScaledVector(up, -way.dot(up) * 0.6).y -= 0.15;
            else way.addScaledVector(up, 0.25).y -= 0.35;
            way.normalize();
            across.crossVectors(way, up);
            if (across.lengthSq() < 1e-4) across.set(1, 0, 0);
            across.normalize();
            point.crossVectors(across, way).normalize();
            const size = 0.65 + 0.7 * r(7), long = k.long * size, half = k.half * size, tone = 0.72 + 0.62 * r(8), warm = 0.94 + 0.16 * r(9);
            const mine = up.clone().lerp(out, 0.45).addScaledVector(point, 0.45).normalize();
            corners.forEach(([along, wide, splay, high], n) => {
                const p = i * per + n, aside = wide * half + splay * long, lift = high * half * k.fold - along * along * long * 0.1;
                at.set([foot.x, foot.y, foot.z], p * 3);
                light.set([mine.x + across.x * aside * 4, mine.y + across.y * aside * 4, mine.z + across.z * aside * 4], p * 3);
                const shade = tone * (0.8 + 0.3 * along);
                tint.set([face.hue[0] * shade * warm, face.hue[1] * shade, face.hue[2] * shade * (2 - warm)], p * 3);
                leaf.set([0, 1, 2].map(e => way.getComponent(e) * along * long + across.getComponent(e) * aside + point.getComponent(e) * lift).concat((i + 0.5) / count), p * 4);
            });
            for (const n of ends) index.push(i * per + n);
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(light, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(tint, 3));
        geometry.setAttribute('leaf', new THREE.BufferAttribute(leaf, 4));
        geometry.setIndex(index);
        geometry.userData.linearColors = true;
        L.made.set(shape.name, geometry);
        return geometry;
    },

    // The indices of the leaves a level draws: all of them, or those left past NEAR_M
    count: (geometry, far) => (far ? Math.ceil(geometry.index.count / 6 * GpuLeaves.LEFT[0]) * 6 : geometry.index.count),

    // The share of the leaves drawn at a distance, and how much each grows to cover for the rest (the shader's own)
    keep(d, near, far) {
        const [a, b] = GpuLeaves.LEFT, s = (p, q) => { const t = Math.min(1, Math.max(0, (d - p) / (q - p))); return t * t * (3 - 2 * t); };
        return d < near ? 1 + (a - 1) * s(near * 0.3, near) : a + (b - a) * s(near, far);
    },

    // The near shape as it stands under its leaves: its foliage faces told from its wood
    inside: new Map(),
    inner(part, kind) {
        const L = GpuLeaves;
        if (!L.inside.has(part.geometry)) {
            const { color, position } = part.geometry.attributes, green = new Float32Array(position.count), geometry = new THREE.BufferGeometry();
            for (let i = 0; i < position.count; i++) green[i] = color && color.getY(i) > color.getX(i) * 1.15 ? 1 : 0;
            for (const key of Object.keys(part.geometry.attributes)) geometry.setAttribute(key, part.geometry.attributes[key]);
            geometry.setAttribute('foliage', new THREE.BufferAttribute(green, 1));
            geometry.setIndex(part.geometry.index);
            geometry.userData = part.geometry.userData;
            L.inside.set(part.geometry, geometry);
        }
        return { geometry: L.inside.get(part.geometry), material: L.innerMaterial(kind) };
    },

    innerMaterial(kind) {
        const L = GpuLeaves, f = GroundCover.float, k = L.KINDS[kind], name = `inner-${kind}`;
        if (L.materials[name]) return L.materials[name];
        const material = LandShade.patch(new THREE.MeshLambertMaterial({ name: `gpu-${name}`, vertexColors: true, flatShading: true, side: THREE.DoubleSide }));
        material.userData.vegetation = kind;
        const before = material.onBeforeCompile, key = material.customProgramCacheKey();
        material.onBeforeCompile = (shader, renderer) => {
            before.call(material, shader, renderer);
            shader.uniforms.uLeafReach = L.reach;
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nuniform vec2 uLeafReach;\nattribute float foliage;')
                .replace('#include <begin_vertex>', `#include <begin_vertex>
{
    float leafD = distance((modelMatrix * vec4(fadeInstance[3].xyz, 1.0)).xyz, cameraPosition);
    float under = foliage * (1.0 - smoothstep(uLeafReach.y * 0.55, uLeafReach.y * 0.95, leafD));
    transformed.xz *= mix(1.0, ${f(k.draw)}, under);
    vColor.rgb *= mix(1.0, ${f(k.dark)}, under);
}`);
        };
        material.customProgramCacheKey = () => `${key}|under-leaves-${kind}`;
        return (L.materials[name] = material);
    },

    materials: {},
    material(kind) {
        const L = GpuLeaves, f = GroundCover.float;
        if (L.materials[kind]) return L.materials[kind];
        const material = LandShade.patch(new THREE.MeshLambertMaterial({ name: `gpu-leaves-${kind}`, vertexColors: true, side: THREE.DoubleSide }));
        material.userData.vegetation = kind;
        const before = material.onBeforeCompile, key = material.customProgramCacheKey();
        material.onBeforeCompile = (shader, renderer) => {
            before.call(material, shader, renderer);
            shader.uniforms.uLeafReach = L.reach;
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nuniform vec2 uLeafReach;\nattribute vec4 leaf;')
                .replace('#include <begin_vertex>', `#include <begin_vertex>
{
    float leafD = distance((modelMatrix * vec4(fadeInstance[3].xyz, 1.0)).xyz, cameraPosition);
    float leafKeep = leafD < uLeafReach.x ? mix(1.0, ${f(L.LEFT[0])}, smoothstep(uLeafReach.x * 0.3, uLeafReach.x, leafD)) : mix(${f(L.LEFT[0])}, ${f(L.LEFT[1])}, smoothstep(uLeafReach.x, uLeafReach.y, leafD));
    float leafSize = clamp((leafKeep - leaf.w) / (0.12 * leafKeep), 0.0, 1.0) * min(2.6, inversesqrt(leafKeep)) * (1.0 - smoothstep(0.75, 1.0, leafD / uLeafReach.y));
    float leafBeat = uWindTime * 5.0 + leaf.w * 900.0;
    vec3 leafBlown = vec3(sin(leafBeat), cos(leafBeat * 1.31), sin(leafBeat * 0.83)) * length(leaf.xyz) * 0.16 * uWindForce;
    transformed += (leaf.xyz + leafBlown) * leafSize;
}`);
            // (a leaf is lit the same on both its faces, and glows with the sun behind it)
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normal * faceDirection;\nnonPerturbedNormal = normal;')
                .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
reflectedLight.directDiffuse *= 1.0 + 0.8 * pow(max(0.0, dot(normalize(-vViewPosition), directionalLights[0].direction)), 3.0);
#endif`);
        };
        material.customProgramCacheKey = () => `${key}|leaves`;
        return (L.materials[kind] = material);
    }
};

if (typeof module !== 'undefined' && module.exports) module.exports = { GpuLeaves };
