// The steepest slope each car of traffic can meet, measured off its model (assets/cars): up to its nose (approach), off its
// tail (departure), and the crest its belly clears (breakover), in degrees. Each is the line from a tyre's underside that
// just touches the body. `node tools/car-angles.mjs` prints the rows of CrashPhysics.SLOPES
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const SIZE = { 5120: [1, 'readInt8'], 5121: [1, 'readUInt8'], 5122: [2, 'readInt16LE'], 5123: [2, 'readUInt16LE'], 5126: [4, 'readFloatLE'] };

function bodyOf(file) {
    const bytes = readFileSync(new URL(file, root)), size = bytes.readUInt32LE(12), json = JSON.parse(bytes.subarray(20, 20 + size)), bin = bytes.subarray(28 + size), out = [];
    const node = json.nodes.find(n => n.name === 'body'), at = node.translation || [0, 0, 0], by = node.scale || [1, 1, 1];
    const read = (index, n) => {
        const a = json.accessors[index], view = json.bufferViews[a.bufferView], [wide, get] = SIZE[a.componentType] || [4, 'readUInt32LE'];
        const step = view.byteStride || wide * n, from = (view.byteOffset || 0) + (a.byteOffset || 0);
        return Array.from({ length: a.count }, (_, i) => Array.from({ length: n }, (_, k) => bin[get](from + i * step + k * wide)));
    };
    for (const p of json.meshes[node.mesh].primitives) {
        const points = read(p.attributes.POSITION, 3).map(v => v.map((x, k) => x * by[k] + at[k]));
        const index = p.indices === undefined ? points.map((_, i) => i) : read(p.indices, 1).map(([i]) => i);
        for (let i = 0; i + 2 < index.length; i += 3) out.push([points[index[i]], points[index[i + 1]], points[index[i + 2]]]);
    }
    return out;
}

// Points all over the triangles: a flat floor has corners only at its ends
function* across(triangles) {
    for (const [a, b, c] of triangles) {
        const n = Math.max(1, Math.ceil(Math.max(...[[a, b], [b, c], [c, a]].map(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]))) / 0.08));
        for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) yield a.map((v, k) => v + (b[k] - v) * i / n + (c[k] - v) * j / n);
    }
}

export function measure(file, { axles, tyre }) {
    const front = axles[0], rear = axles[axles.length - 1], deg = 180 / Math.PI, drive = axles.length > 2 ? axles[1] : rear;
    const rise = (out, up) => (Math.atan2(up - tyre, out) + Math.asin(Math.min(1, tyre / Math.max(tyre, Math.hypot(out, up - tyre))))) * deg;
    const found = { up: 90, off: 90, over: 180, clear: 9 };
    const mid = (front + drive) / 2, half = (front - drive) / 2;
    for (const [, y, z] of across(bodyOf(file))) {
        if (z > front + tyre) found.up = Math.min(found.up, rise(z - front, y));
        else if (z < rear - tyre) found.off = Math.min(found.off, rise(rear - z, y));
        else if (z < front - tyre && z > drive + tyre) {
            found.over = Math.min(found.over, rise(front - z, y) + rise(z - drive, y));
            found.clear = Math.min(found.clear, y);
        }
    }
    return found;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const text = readFileSync(new URL('js/carmodels.js', root), 'utf8');
    const block = text.match(/const LAYOUT = (\{[\s\S]*?\n {2}\});/)[1], LAYOUT = new Function(`return ${block}`)();
    for (const [kind, layout] of Object.entries(LAYOUT)) {
        const m = measure(`assets/cars/${kind}.glb`, layout);
        console.log(`        ${kind}: [${[m.up, m.off, m.over].map(v => Math.round(v)).join(', ')}],`.padEnd(40), `clear ${m.clear.toFixed(2)}`);
    }
}
