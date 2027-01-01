import { describe, test, expect } from '@jest/globals';
import { loadGame, loadScript, realThree } from '../helpers/load-game.js';

const three = realThree();
const Stonework = new Function('THREE', 'LandShade', `${loadScript('world/stonework.js')}\nreturn Stonework;`)(three, undefined);

describe('the surface of stone and concrete', () => {
    for (const kind of ['granite', 'concrete']) {
        const n = 128, tile = Stonework.field(kind, n), at = (x, y, c) => tile[(((y + n) % n) * n + (x + n) % n) * 4 + c];

        test(`${kind}: the tone keeps a wall's colour, and the tile is the same each time`, () => {
            let sum = 0;
            for (let i = 0; i < n * n; i++) sum += tile[i * 4 + 2];
            expect(sum / (n * n) / 127.5).toBeGreaterThan(0.97);
            expect(sum / (n * n) / 127.5).toBeLessThan(1.03);
            expect(Buffer.from(Stonework.field(kind, n)).equals(Buffer.from(tile))).toBe(true);
        });

        test(`${kind}: the tile meets itself at its edges as it does inside`, () => {
            const step = x => { let sum = 0; for (let k = 0; k < n; k++) sum += Math.abs(at(x, k, 3) - at(x - 1, k, 3)) + Math.abs(at(k, x, 3) - at(k, x - 1, 3)); return sum / n; };
            const inside = [];
            for (let x = 1; x < n; x++) inside.push(step(x));
            expect(step(0)).toBeLessThanOrEqual(Math.max(...inside));
        });
    }

    test('walls, structures and single stones are physical materials whose shaders take the surface, its roughness and its relief', () => {
        const { RoadMesh, Scenery, THREE } = loadGame();
        for (const material of [RoadMesh.stoneMaterial(), RoadMesh.material(), Scenery.stonePart().material]) {
            expect(material.isMeshStandardMaterial).toBe(true);
            const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
            material.onBeforeCompile(shader);
            expect(shader.uniforms.tGranite.value.image.width).toBe(Stonework.SIZE);
            for (const part of ['stoneFace(', 'roughnessFactor = mix(stoneRough', 'vec4(stoneBend, 0.0)', 'uStoneWet']) expect(shader.fragmentShader).toContain(part);
            // (a surface read in a branch must bring its own derivatives: WebGPU refuses any other)
            expect(shader.fragmentShader).not.toMatch(/texture2D\( ?t(Granite|Concrete)/);
        }
    });

    test('a boulder on the hills has the stone of the crags, and no second shape to go over to', () => {
        const { Scenery, THREE } = loadGame();
        const material = Scenery.boulderMaterial(), shader = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
        material.onBeforeCompile(shader);
        if (material.name === 'hill-rock') {
            expect(material.defines.HILL).toBe(1);
            expect(shader.vertexShader).not.toContain('attribute vec4 toward');
            expect(shader.fragmentShader).toContain('rockPiece(');
        } else expect(material.name).toBe('hewn-stone');
        for (let k = 0; k < Scenery.BOULDER_SHAPES; k++) expect(Scenery.boulderPart(k).triangles).toBeLessThanOrEqual(30);
    });

    test('rain wets the stone', () => {
        Stonework.setWet(2);
        expect(Stonework.uniforms.uStoneWet.value).toBe(1);
        Stonework.setWet(0);
        expect(Stonework.uniforms.uStoneWet.value).toBe(0);
    });
});
