// Every model the game swaps for a far level, as pairs for tests/helpers/far-match.js: the detailed level and the far
// one, each as the game draws it, and the distance where it swaps. Read on real three r150 with the files from disk.
import { readFileSync } from 'node:fs';
import { Blob } from 'node:buffer';
import { TextDecoder } from 'node:util';
import { canvasStub, loadGame, loadScript, realThree } from './load-game.js';
import { triangles } from './far-match.js';

const root = new URL('../../', import.meta.url);
// (node has no image decoder: an image stands in with its size, as tests/setup.js gives the jest runs)
if (typeof globalThis.createImageBitmap !== 'function') globalThis.createImageBitmap = async blob => ({ width: 1, height: 1, bytes: blob.size, close() {} });
// Where a village swaps a house for its far level: the nearest whole houses fill their share by about 100 m, and none
// is whole past Scenery.HOUSE_NEAR_M (300 m)
export const HOUSE_SWAP_M = [100, 300];

const fetchFile = async url => {
    const bytes = readFileSync(new URL(url, root));
    return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
};

// The parts an object draws at a level: at a THREE.LOD only that level's object (its last where it has fewer), each
// mesh with its world matrix
export function partsAt(object, level) {
    object.updateMatrixWorld(true);
    const out = [];
    const walk = o => {
        if (o.visible === false) return;
        if (o.isLOD) {
            const l = o.levels[Math.min(level, o.levels.length - 1)];
            if (l) walk(l.object);
            return;
        }
        if (o.isMesh && !o.isInstancedMesh) {
            const materials = Array.isArray(o.material) ? o.material : [o.material];
            if (materials[0] && materials[0].visible !== false) out.push({ geometry: o.geometry, material: materials[0], matrix: o.matrixWorld.clone() });
        }
        for (const c of o.children) walk(c);
    };
    walk(object);
    return out;
}

// The buildings and trees of a world (Scenery.loadModels): each house and shed model against its far level
// (Scenery.houseLevels) at the distances a village swaps them, each tree and shrub level against the next at
// TREE_NEAR_M and TREE_MID_M, and a plain hut against its baked far level
export async function worldPairs() {
    const THREE = realThree();
    const game = loadGame(THREE);
    const { SceneAssets } = new Function('THREE', 'document', 'fetch', 'Blob', 'TextDecoder', `${loadScript('sceneassets.js')}\nreturn { SceneAssets };`)(THREE, canvasStub(), fetchFile, Blob, TextDecoder);
    const { Scenery } = game;
    const models = await Scenery.loadModels(url => SceneAssets.loadModel(url));
    const pairs = [];
    for (const home of [...models.houses, ...models.sheds]) {
        const levels = Scenery.houseLevels(home);
        const near = triangles(THREE, levels.near), far = triangles(THREE, levels.far);
        // (the far house's colours are its model's albedo at FAR_HOUSE `tone`, which stands for what this light leaves
        // out: the surface maps, the glass and the house's own shadows; tools/far-look.js measures it in the game's
        // frame. Here the albedo itself is compared)
        far.alb.forEach((v, i) => { far.alb[i] = v / Scenery.FAR_HOUSE.tone; });
        for (const d of HOUSE_SWAP_M) pairs.push({ group: 'house', name: home.name, distance: d, near, far, farTriangles: far.pos.length / 9, nearTriangles: near.pos.length / 9 });
    }
    {
        const hut = { plain: true, parts: Scenery.hutParts() };
        const levels = Scenery.houseLevels(hut);
        const near = triangles(THREE, levels.near), far = triangles(THREE, levels.far);
        const scale = new THREE.Matrix4().makeScale(6, 4, 5);
        for (const d of HOUSE_SWAP_M) pairs.push({ group: 'hut', name: 'hut', distance: d, near: triangles(THREE, levels.near, scale), far: triangles(THREE, levels.far, scale), farTriangles: far.pos.length / 9, nearTriangles: near.pos.length / 9 });
    }
    for (const tree of models.trees) {
        const l = tree.lods;
        const steps = [['near', 'mid', Scenery.TREE_NEAR_M], ['mid', 'far', Scenery.TREE_MID_M]];
        for (const [a, b, d] of steps) {
            if (!l[a] || !l[b]) continue;
            const near = triangles(THREE, l[a]), far = triangles(THREE, l[b]);
            pairs.push({ group: 'tree', name: `${tree.name} ${a}>${b}`, distance: d, near, far, farTriangles: far.pos.length / 9, nearTriangles: near.pos.length / 9 });
        }
    }
    return { THREE, game, pairs };
}

// The coach (CarModels: its model, and its far file past farM)
export async function carPairs() {
    const THREE = realThree();
    const source = ['sceneassets.js', 'carmodels.js', 'world/route.js', 'world/legroute.js', 'traffic.js'].map(loadScript).join('\n;\n');
    const sink = { log() {}, warn() {}, error() {} };
    const game = new Function('THREE', 'document', 'localStorage', 'console', 'fetch', 'Blob', 'TextDecoder', 'performance',
        `${source}\nreturn { SceneAssets, CarModels, Car, LegRoute };`)(THREE, canvasStub(), { getItem: () => null, setItem() {} }, sink, fetchFile, Blob, TextDecoder, performance);
    const pairs = [];
    await game.CarModels.preload();
    const roadPath = Array.from({ length: 40 }, (unused, i) => ({ x: 0, y: 0, z: i * 20, heading: 0 }));
    const environment = { roadPath, startSegment: 0, endSegment: 20 };
    environment.route = new game.LegRoute(environment);
    for (const [kind, layout] of Object.entries(game.CarModels.LAYOUT)) {
        if (!layout.far) continue;
        game.Car.prototype.style = kind;
        let car;
        try {
            car = new game.Car(new THREE.Scene(), environment, { direction: -1, speed: 20, startSegment: 10, lane: 'right', color: 0xf5f5f5 });
        } finally {
            delete game.Car.prototype.style;
        }
        const group = car.carGroup;
        group.position.set(0, 0, 0);
        group.rotation.set(0, 0, 0);
        const near = triangles(THREE, partsAt(group, 0)), far = triangles(THREE, partsAt(group, 1));
        pairs.push({ group: 'vehicle', name: kind, distance: layout.farM, near, far, farTriangles: far.pos.length / 9, nearTriangles: near.pos.length / 9 });
    }
    return { THREE, game, pairs };
}

// The detailed bikes (BIKE_MODELS): each file's lod0 against its lod1 at BikeModels.FAR, every node at its place
export async function bikePairs() {
    const THREE = realThree();
    const { BIKE_MODELS, BikeModels, SceneAssets } = new Function('THREE', 'document', 'localStorage', 'console', 'fetch', 'Blob', 'TextDecoder', 'performance',
        `${['vehicle.js', 'sceneassets.js', 'bikemodels.js'].map(loadScript).join('\n;\n')}\nreturn { BIKE_MODELS, BikeModels, SceneAssets };`)(THREE, canvasStub(), { getItem: () => null, setItem() {} }, { log() {}, warn() {}, error() {} }, fetchFile, Blob, TextDecoder, performance);
    const pairs = [];
    const level = group => {
        const out = [];
        for (const [name, parts] of group.meshes) {
            const at = group.places.get(name) || new THREE.Vector3();
            const matrix = new THREE.Matrix4().makeTranslation(at.x, at.y, at.z);
            for (const part of parts) out.push({ geometry: part.geometry, material: part.material, matrix });
        }
        return out;
    };
    for (const [id, bike] of Object.entries(BIKE_MODELS)) {
        if (!bike.file) continue;
        const model = await SceneAssets.loadModel(bike.file);
        if (!model.groups || !model.groups.get('lod1')) continue;
        const near = triangles(THREE, level(model.groups.get('lod0'))), far = triangles(THREE, level(model.groups.get('lod1')));
        pairs.push({ group: 'bike', name: id, distance: BikeModels.FAR, near, far, farTriangles: far.pos.length / 9, nearTriangles: near.pos.length / 9 });
    }
    return { THREE, pairs };
}
