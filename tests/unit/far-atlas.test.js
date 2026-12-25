// The far houses' atlas (Scenery.farAtlas, .agent/system/graphics.md "A far level looks like its model"): one texture
// for every far house, its bytes sRGB and the texture marked so, which the GPU decodes once (the far houses' colours
// were once decoded twice); each face of a far level a chart of it, the parts in vertex colours on its white texel;
// a phone's levels draw it at half its side with the same mean.
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';

const game = loadGame();
const { THREE, Scenery } = game;
const linear = b => { const v = b / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };

// A gabled house of two colours: plaster walls and a dark roof, its gables' windows dark glass in the wall
function gabled() {
    const parts = [];
    const add = (geometry, rgb, name = 'body') => {
        const g = geometry.toNonIndexed();
        const n = g.attributes.position.count;
        g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((unused, i) => rgb[i % 3]), 3));
        g.userData.linearColors = true;
        parts.push({ geometry: g, material: new THREE.MeshStandardMaterial({ name, vertexColors: true }) });
    };
    const walls = new THREE.BoxGeometry(10, 5, 8, 10, 5, 8);
    walls.translate(0, 2.5 - 0.3, 0);
    add(walls, [0.7, 0.68, 0.62]);
    for (const side of [-1, 1]) {
        const slope = new THREE.PlaneGeometry(11, 5.4, 4, 4);
        slope.rotateX(-Math.PI / 2);
        slope.rotateX(side * 0.55);
        slope.translate(0, 6.0, side * 2.3);
        add(slope, [0.12, 0.08, 0.07]);
    }
    const glass = new THREE.PlaneGeometry(1, 1.2);
    glass.translate(2, 2.5, 4.01);
    add(glass, [0.02, 0.03, 0.04], 'glass');
    return { name: 'house_test', parts, walls: { x0: -5, x1: 5, z0: -4, z1: 4 } };
}

describe('the far houses\' atlas', () => {
    const home = gabled();
    const [far] = Scenery.houseLevels(home).far;
    const atlas = Scenery.farAtlas();

    test('is one sRGB texture the far houses\' one material reads, and a far level\'s parts all point into it', () => {
        expect(far.material).toBe(Scenery.farHouseMaterial());
        expect(far.material.map).toBe(atlas.texture);
        expect(atlas.texture.colorSpace).toBe(THREE.SRGBColorSpace);
        expect(atlas.charts).toBeGreaterThan(5);
        const uv = far.geometry.attributes.uv;
        expect(uv.count).toBe(far.geometry.attributes.position.count);
        for (let i = 0; i < uv.count; i++) {
            expect(uv.getX(i)).toBeGreaterThanOrEqual(0); expect(uv.getX(i)).toBeLessThanOrEqual(1);
            expect(uv.getY(i)).toBeGreaterThanOrEqual(0); expect(uv.getY(i)).toBeLessThanOrEqual(1);
        }
    });

    test('a wall\'s chart holds the plaster and the window, linear values the GPU reads back within a byte', () => {
        // (the texels about the wall's face to +z, where the window is: plaster and dark glass)
        const pos = far.geometry.attributes.position, uv = far.geometry.attributes.uv, n = new THREE.Vector3();
        const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
        let box = null;
        for (let t = 0; t < pos.count / 3; t++) {
            a.fromBufferAttribute(pos, t * 3); b.fromBufferAttribute(pos, t * 3 + 1); c.fromBufferAttribute(pos, t * 3 + 2);
            n.subVectors(b, a).cross(c.clone().sub(a)).normalize();
            if (n.z < 0.99 || Math.abs(a.z - 4) > 0.01) continue;
            for (const i of [0, 1, 2]) {
                const u = uv.getX(t * 3 + i), v = uv.getY(t * 3 + i);
                box = box ? [Math.min(box[0], u), Math.min(box[1], v), Math.max(box[2], u), Math.max(box[3], v)] : [u, v, u, v];
            }
        }
        expect(box).not.toBeNull();
        const { data, width } = atlas.texture.image;
        const seen = [];
        for (let y = Math.ceil(box[1] * width); y < Math.floor(box[3] * width); y++) for (let x = Math.ceil(box[0] * width); x < Math.floor(box[2] * width); x++) {
            const at = (y * width + x) * 4;
            seen.push([linear(data[at]), linear(data[at + 1]), linear(data[at + 2])]);
        }
        const near = (rgb, tol) => seen.filter(s => s.every((v, k) => Math.abs(v - rgb[k]) < tol)).length;
        // most of the wall is its plaster (decoded once, not twice: twice would read about 0.45)
        expect(near([0.7, 0.68, 0.62], 0.02) / seen.length).toBeGreaterThan(0.5);
        // the window, 1 x 1.2 m at 0.1 m a texel, about 120 texels of glass
        expect(near([0.02, 0.03, 0.04], 0.02)).toBeGreaterThan(60);
    });

    test('a hut drawn in its vertex colours reads the white texel', () => {
        const [hut] = Scenery.houseLevels({ plain: true, parts: Scenery.hutParts() }).far;
        const { data, width } = atlas.texture.image;
        const uv = hut.geometry.attributes.uv;
        const at = (Math.floor(uv.getY(0) * width) * width + Math.floor(uv.getX(0) * width)) * 4;
        expect([data[at], data[at + 1], data[at + 2]]).toEqual([255, 255, 255]);
    });

    test('at a phone\'s levels it is half its side, its mean the same, and back whole', () => {
        const mean = image => {
            const s = [0, 0, 0];
            for (let i = 0; i < image.width * image.height; i++) for (let ch = 0; ch < 3; ch++) s[ch] += linear(image.data[i * 4 + ch]);
            return s.map(v => v / (image.width * image.height));
        };
        const whole = mean(atlas.texture.image);
        Scenery.setFarAtlasSize(512);
        expect(atlas.texture.image.width).toBe(512);
        mean(atlas.texture.image).forEach((v, k) => expect(Math.abs(v - whole[k])).toBeLessThan(0.005));
        Scenery.setFarAtlasSize(1024);
        expect(atlas.texture.image.width).toBe(1024);
        expect(atlas.texture.image.data).toBe(atlas.data);
    });
});
