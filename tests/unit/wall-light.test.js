import { describe, test, expect } from '@jest/globals';
import { loadGame, realThree } from '../helpers/load-game.js';

const THREE = realThree();
const { RoadMesh } = loadGame();

const lit = (positions, first = 0) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(positions.length), 3));
    RoadMesh.flatNormals(geometry, first);
    const n = geometry.attributes.normal;
    return Array.from({ length: n.count }, (_, v) => [n.getX(v), n.getY(v), n.getZ(v)]);
};
const quad = (out, x, z) => RoadMesh.quad(out, [x, 1, z], [x + 3, 1, z], [x + 3, 0, z], [x, 0, z], [1, 1, 1]);

describe('the light of a wall', () => {
    test('a triangle that stands alone leaves the walls after it lit by their own faces', () => {
        const out = { positions: [], shades: [] };
        quad(out, 0, 0);
        out.positions.push(0, 1, 0, 0, 1, 2, 3, 1, 0);
        quad(out, 3, 0);
        quad(out, 6, 0);
        const normals = lit(out.positions);
        for (let v = 0; v < normals.length; v++) {
            const [, y, z] = normals[v], alone = v >= 6 && v < 9;
            expect(Math.abs(alone ? y : z)).toBeCloseTo(1, 5);
        }
    });

    test('a bent quad keeps one light over both its triangles', () => {
        const out = { positions: [], shades: [] };
        RoadMesh.quad(out, [0, 1, 0], [3, 1, 0.4], [3, 0, 0], [0, 0, 0], [1, 1, 1]);
        const normals = lit(out.positions);
        for (const n of normals) expect(n).toEqual(normals[0]);
    });
});
