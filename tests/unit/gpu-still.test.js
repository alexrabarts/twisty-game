// What a draw needs sent to the GPU again (js/gpu/still.js)
import { describe, test, expect } from '@jest/globals';
import { loadScript } from '../helpers/load-game.js';

const { NONE, SHARED, FULL } = { NONE: 0, SHARED: 1, FULL: 2 };

const rig = () => {
    const GpuStill = new Function('module', `${loadScript('gpu/still.js')}\nreturn GpuStill;`)(undefined);
    const sent = [], renderer = { _textures: new Map(), _geometries: { updateForRender: d => sent.push(d) }, getRenderTarget: () => null };
    const camera = { isPerspectiveCamera: true, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } };
    const observer = GpuStill.observer([f => f.material.color, f => f.material.map], renderer);
    let renderId = 0;
    const draw = (color = 1) => ({ object: { matrixWorld: { elements: new Array(16).fill(0) }, receiveShadow: true }, material: { color, map: null } });
    const frame = (...draws) => { renderId++; GpuStill.begin(renderer, {}, camera); return draws.map(d => observer.needsRefresh(d, { renderId, renderer, material: d.material })); };
    // (the draws after a start, once the first look at the lights is over)
    const settle = (...draws) => { for (let i = 0; i < 5; i++) frame(...draws); };
    return { GpuStill, renderer, camera, draw, frame, settle, sent };
};

describe('GpuStill', () => {
    test('a mesh that stands still is let off, the first of a render sends what the draws share, and its arrays are still looked at', () => {
        const r = rig(), a = r.draw(), b = r.draw();
        expect(r.frame(a, b)).toEqual([FULL, FULL]);
        r.settle(a, b);
        r.sent.length = 0;
        expect(r.frame(a, b)).toEqual([SHARED, NONE]);
        expect(r.sent).toEqual([a, b]);
    });

    test('a mesh that moves, or no longer takes a shadow, is sent and the one beside it is not', () => {
        const r = rig(), a = r.draw(), b = r.draw();
        r.settle(a, b);
        b.object.matrixWorld.elements[12] = 3;
        expect(r.frame(a, b)).toEqual([SHARED, FULL]);
        expect(r.frame(a, b)).toEqual([SHARED, NONE]);
        b.object.receiveShadow = false;
        expect(r.frame(a, b)).toEqual([SHARED, FULL]);
    });

    test('a changed value or picture of a material is sent to every mesh that has it, seen that frame or not', () => {
        const r = rig(), a = r.draw(), b = r.draw(), other = r.draw();
        b.material = a.material;
        r.settle(a, b, other);
        a.material.color = 2;
        expect(r.frame(a, other)).toEqual([FULL, NONE]);
        expect(r.frame(a, b, other)).toEqual([SHARED, FULL, NONE]);
        a.material.map = { isTexture: true, id: 7, version: 1 };
        expect(r.frame(a, b)).toEqual([FULL, FULL]);
        expect(r.frame(a, b)).toEqual([SHARED, NONE]);
        r.renderer._textures.set(a.material.map, { generation: 4 });
        expect(r.frame(a, b)).toEqual([FULL, FULL]);
    });

    // The meshes' places are sent from the origin: one out of the picture while it moved was drawn up to 480 m off
    test('a mesh out of the picture when the origin moved is sent when it comes back', () => {
        const r = rig(), a = r.draw(), b = r.draw();
        r.settle(a, b);
        r.camera.matrixWorld.elements[12] = 1000;
        for (let i = 0; i < 10; i++) r.frame(a);
        expect(r.GpuStill.origin.x).toBe(1000);
        expect(r.frame(a, b)).toEqual([SHARED, FULL]);
        expect(r.frame(a, b)).toEqual([SHARED, NONE]);
    });

    test('a shadow map of another size sends every mesh again', () => {
        const r = rig(), a = r.draw(), light = { shadow: { mapSize: { x: 1024, y: 1024 }, map: null } };
        r.GpuStill.lights.add(light);
        r.settle(a);
        expect(r.frame(a)).toEqual([SHARED]);
        light.shadow.mapSize.x = 2048;
        expect(r.frame(a)).toEqual([FULL]);
    });

    test('an effect is always sent whole', () => {
        const r = rig(), a = r.draw();
        a.material.isShaderMaterial = true;
        r.settle(a);
        expect(r.frame(a)).toEqual([FULL]);
    });
});
