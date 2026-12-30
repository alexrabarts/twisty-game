// The modelled houses for a check that runs without a page
import { readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);

// The houses of assets/village/houses.glb as the game reads them (one part per material, named as its material, the
// positions in metres), with their walls as Scenery.loadModels gives them: the stand-ins of the other suites are one box
// each, with no material named `wall`, so a fault in how the game finds a house's walls never showed there
export function realHouses({ THREE, Scenery }) {
    const bytes = readFileSync(new URL('assets/village/houses.glb', root));
    const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
    const bin = 20 + bytes.readUInt32LE(12) + 8;
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    const SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
    const READ = { 5120: o => view.getInt8(o), 5121: o => view.getUint8(o), 5122: o => view.getInt16(o, true), 5123: o => view.getUint16(o, true), 5125: o => view.getUint32(o, true), 5126: o => view.getFloat32(o, true) };
    const accessor = (i) => {
        const a = json.accessors[i], v = json.bufferViews[a.bufferView];
        const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], size = SIZE[a.componentType], stride = v.byteStride || n * size;
        const base = bin + (v.byteOffset || 0) + (a.byteOffset || 0), out = new Float64Array(a.count * n);
        for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = READ[a.componentType](base + k * stride + c * size);
        return out;
    };
    const places = new Map(json.nodes.filter(n => n.mesh === undefined && n.name).map(n => [n.name, new THREE.Vector3().fromArray(n.translation || [0, 0, 0])]));
    const materials = new Map();
    const out = [];
    for (const node of json.nodes) {
        if (node.mesh === undefined || !/^(house|shed)_/.test(node.name) || node.name.includes(':')) continue;
        const unit = node.scale ? node.scale[0] : 1;
        const parts = json.meshes[node.mesh].primitives.map((prim) => {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(accessor(prim.attributes.POSITION), v => v * unit), 3));
            if (prim.indices !== undefined) geometry.setIndex(Array.from(accessor(prim.indices)));
            const name = json.materials[prim.material].name;
            if (!materials.has(name)) materials.set(name, Object.assign(new THREE.MeshBasicMaterial(), { name }));
            return { geometry, material: materials.get(name) };
        });
        out.push({ name: node.name, parts, wallBox: Scenery.wallBoxOf ? Scenery.wallBoxOf(places, node.name) : null });
    }
    return out.sort((p, q) => p.name.localeCompare(q.name));
}
