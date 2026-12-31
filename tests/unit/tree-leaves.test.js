// The leaves of the near trees (js/world/leaves.js): where they stand, and how they thin out with distance
import { loadGame, loadScript } from '../helpers/load-game.js';

const cut = f => loadScript(f).replace(/if \(typeof module[\s\S]*$/, '');
const { THREE } = new Function('self', `${loadScript('vendor/three-gpu.js')}\nreturn { THREE };`)(globalThis);
const { Scenery } = loadGame(undefined, []);
const { TreeLeaves } = new Function('THREE', 'Scenery', `const LandShade = {}, GroundCover = {};\n${cut('world/leaves.js')}\nreturn { TreeLeaves };`)(THREE, Scenery);

// A crown (a green ball at 6 m) on a brown trunk
const tree = (kind, name) => {
    const paint = (geometry, rgb) => {
        const n = geometry.attributes.position.count, array = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) array.set(rgb, i * 3);
        geometry.setAttribute('color', new THREE.BufferAttribute(array, 3));
        return { geometry };
    };
    const crown = paint(new THREE.IcosahedronGeometry(2, 1).translate(0, 6, 0), [0.05, 0.1, 0.05]);
    const trunk = paint(new THREE.CylinderGeometry(0.2, 0.2, 4).translate(0, 2, 0), [0.1, 0.06, 0.04]);
    const parts = [crown, trunk];
    return { kind, name, parts, lods: { near: parts, mid: parts, far: [crown] } };
};

describe.each(['conifer', 'broadleaf'])('the leaves of a %s', kind => {
    const geometry = TreeLeaves.geometry(tree(kind, `a-${kind}`)), { position, leaf, color } = geometry.attributes;

    test('stand on the crown, none on the trunk or far off it', () => {
        for (let i = 0; i < position.count; i++) {
            const r = Math.hypot(position.getX(i), position.getY(i) - 6, position.getZ(i));
            expect(r).toBeGreaterThan(1.6);
            expect(r).toBeLessThan(2.25);
            expect(Math.hypot(leaf.getX(i), leaf.getY(i), leaf.getZ(i))).toBeLessThan(0.6);
        }
    });

    test('the leaves left further off are the first in the order, spread over the whole crown', () => {
        const drawn = TreeLeaves.count(geometry, true);
        expect(drawn % 6).toBe(0);
        const last = geometry.index.getX(drawn - 1);
        expect(leaf.getW(last)).toBeCloseTo(TreeLeaves.LEFT[0], 2);
        const sides = [0, 0, 0, 0];
        for (let i = 0; i <= last; i++) sides[(position.getX(i) > 0 ? 1 : 0) + (position.getZ(i) > 0 ? 2 : 0)]++;
        expect(Math.min(...sides)).toBeGreaterThan(0.2 * last);
    });

    // (Graphics.fixColorSpaces decodes any colours not marked: the leaves drew black)
    test('say that their colours are linear', () => {
        expect(geometry.userData.linearColors).toBe(true);
        expect(color.getY(0)).toBeGreaterThan(color.getX(0));
    });
});

test('the leaves thin out with distance without a step where one draw hands over to the next', () => {
    const { NEAR_M: near, FAR_M: far, LEFT } = TreeLeaves, keep = d => TreeLeaves.keep(d, near, far);
    expect(keep(0)).toBe(1);
    expect(keep(near - 1e-6)).toBeCloseTo(LEFT[0], 5);
    expect(keep(near)).toBeCloseTo(LEFT[0], 5);
    for (let d = 1; d < far; d++) expect(keep(d)).toBeLessThanOrEqual(keep(d - 1));
    for (let d = near; d < far; d++) expect(keep(d)).toBeLessThanOrEqual(LEFT[0] + 1e-9);
});

describe('the sprays of the trees past the leaves', () => {
    const { shares, allM, farM } = TreeLeaves.SPRAY;

    test('thin out with distance, and a mesh of a share is drawn only where that share is enough', () => {
        for (let d = 2; d < farM; d++) expect(TreeLeaves.keepSprays(d, allM)).toBeLessThanOrEqual(TreeLeaves.keepSprays(d - 1, allM));
        expect(TreeLeaves.sprayFrom(shares[0], allM)).toBe(0);
        for (const share of shares.slice(1)) {
            const from = TreeLeaves.sprayFrom(share, allM);
            expect(from).toBeLessThan(farM);
            expect(TreeLeaves.keepSprays(from + 1e-6, allM)).toBeLessThanOrEqual(share + 1e-9);
        }
    });

    test('stand on every tree in view, whatever its level, and once for each level a change of level draws it at', () => {
        const shape = tree('broadleaf', 'far-wood'), forest = new THREE.Group(), forestMeshes = new Map();
        const put = (level, places) => {
            const mesh = new THREE.InstancedMesh(shape.parts[0].geometry, new THREE.MeshBasicMaterial(), places.length);
            places.forEach(([x, cut], n) => {
                mesh.setMatrixAt(n, new THREE.Matrix4().makeTranslation(x, 0, 0));
                mesh.instanceMatrix.array[n * 16 + 3] = cut;
                mesh.setColorAt(n, new THREE.Color(1, 1, 1));
            });
            forestMeshes.set(`${shape.name}:${level}:0`, mesh);
        };
        // (the tree at 120 m is changing from the mid level to the far one)
        put('mid', [[100, 0], [120, 0.4]]);
        put('far', [[120, -0.6], [300, 0], [farM + 50, 0]]);
        const scenery = { forest, treeNear: 48, forestMeshes, set: () => ({ trees: [shape] }), inView: () => true };
        TreeLeaves.geometry(shape, true);
        const { material, innerMaterial } = TreeLeaves;
        TreeLeaves.material = TreeLeaves.innerMaterial = () => new THREE.MeshBasicMaterial();
        for (let k = 1; k <= 5; k++) TreeLeaves.frame({ environment: { isWorld: true, scenery }, camera: { position: new THREE.Vector3() } }, k * 50);
        Object.assign(TreeLeaves, { material, innerMaterial });
        const drawn = [];
        forest.traverse(o => { if (/^sprays:/.test(o.name)) for (let n = 0; n < o.count; n++) drawn.push([o.instanceMatrix.array[n * 16 + 12], +o.instanceMatrix.array[n * 16 + 3].toFixed(2)]); });
        expect(drawn.sort((a, b) => a[0] - b[0] || b[1] - a[1])).toEqual([[100, 0], [120, 0.4], [120, -0.6], [300, 0]]);
    });
});

describe('the trees WebGL gives leaves to', () => {
    const wood = (count, treeNear = 48) => {
        const shape = tree('broadleaf', `wood-${count}`), forest = new THREE.Group(), from = new THREE.InstancedMesh(shape.parts[0].geometry, new THREE.MeshBasicMaterial(), 48);
        for (let n = 0; n < count; n++) {
            from.setMatrixAt(n, new THREE.Matrix4().makeTranslation(n * 2, 0, 0));
            from.setColorAt(n, new THREE.Color(1, 1, 1));
        }
        from.count = count;
        const scenery = { forest, treeNear, forestMeshes: new Map([[`${shape.name}:near:0`, from]]), set: () => ({ trees: [shape] }), inView: () => true };
        TreeLeaves.geometry(shape);
        TreeLeaves.material = TreeLeaves.innerMaterial = () => new THREE.MeshBasicMaterial();
        return { environment: { isWorld: true, scenery }, camera: { position: new THREE.Vector3() } };
    };
    const ride = game => {
        for (let k = 1; k <= 200; k++) TreeLeaves.frame(game, k * 50);
        const drawn = [];
        game.environment.scenery.forest.traverse(o => { if (/^leaves:.*:(near|far)$/.test(o.name)) for (let n = 0; n < o.count; n++) drawn.push(o.instanceMatrix.array[n * 16 + 12]); });
        return drawn.sort((a, b) => a - b);
    };

    test('are the nearest, and no more than the most', () => {
        const drawn = ride(wood(30));
        expect(drawn).toEqual(Array.from({ length: TreeLeaves.WEBGL.most }, (_, n) => n * 2));
        // (the last of them has its leaves gone by the reach's end)
        expect(TreeLeaves.reach.value.y).toBeLessThanOrEqual(TreeLeaves.WEBGL.most * 2);
    });

    test('are none at a level with few near trees', () => {
        expect(ride(wood(10, 16))).toEqual([]);
        expect(TreeLeaves.reach.value.y).toBeLessThan(0.01);
    });
});
