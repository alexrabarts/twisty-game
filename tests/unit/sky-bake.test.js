// Where the sky's reflections are baked to. WebGPU's renderer builds every material of a scene again when the scene is lit
// by another texture: a ride stood still for half a second each time the sky was baked.
import { describe, test, expect } from '@jest/globals';
import { canvasStub, loadGame, loadScript, realThree } from '../helpers/load-game.js';

const THREE = realThree();
const { AtmosphereTrack } = loadGame(THREE);
const Graphics = new Function('THREE', 'document', 'window', 'AtmosphereTrack', `${loadScript('graphics.js')}\nreturn Graphics;`)(THREE, canvasStub(), {}, AtmosphereTrack);

// A Graphics with only what the bake reads, on a renderer of either kind
const rig = (isWebGPU) => {
    const made = [];
    const uniforms = () => ({ uSunIntensity: { value: 1 }, uStars: { value: 1 }, uMountains: { value: 1 } });
    const target = () => { const t = { texture: {}, disposed: 0, dispose() { t.disposed++; } }; made.push(t); return t; };
    const graphics = Object.assign(Object.create(Graphics.prototype), {
        renderer: { capabilities: { isWebGPU }, getRenderTarget: () => null, setRenderTarget() {} },
        pmrem: { fromScene: (scene, sigma, near, far, options = {}) => options.renderTarget || target() },
        scene: {}, envScene: {}, skyUniforms: uniforms(), envUniforms: uniforms(), stats: { envBakes: 0 }, environmentTarget: null
    });
    return { graphics, made };
};

describe('the bake of the sky', () => {
    test('on WebGPU every bake keeps the texture the scene is lit by, and lets nothing go', () => {
        const { graphics, made } = rig(true);
        graphics.updateEnvironment();
        const first = graphics.scene.environment;
        for (let k = 0; k < 3; k++) graphics.updateEnvironment();
        expect(graphics.scene.environment).toBe(first);
        expect(made.map(t => t.disposed)).toEqual([0]);
        expect(graphics.stats.envBakes).toBe(4);
    });

    test('on WebGL each bake makes its own, and lets the one before go', () => {
        const { graphics, made } = rig(false);
        for (let k = 0; k < 3; k++) graphics.updateEnvironment();
        expect(graphics.scene.environment).toBe(made[2].texture);
        expect(made.map(t => t.disposed)).toEqual([1, 1, 0]);
    });
});
