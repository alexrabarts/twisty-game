// Everybody sits under the roof of the car they are in (js/people.js): a head that goes through it shows as a dot on the
// roof from above (the owner took one for a helmet). Every closed kind, every look, on the committed files.
import { describe, test, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { Blob } from 'node:buffer';
import { TextDecoder } from 'node:util';
import { canvasStub, loadScript, realThree } from '../helpers/load-game.js';

const root = new URL('../../', import.meta.url), THREE = realThree();
// How far under the roof's outer skin a head stays (m)
const CLEAR = 0.015;
const source = ['world/route.js', 'world/legroute.js', 'sceneassets.js', 'vehicle.js', 'people.js', 'carmodels.js', 'traffic.js'].map(loadScript).join('\n;\n');
const fetch = async url => {
    const bytes = readFileSync(new URL(url, root));
    return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
};
const { CarModels, People, Car, LegRoute } = new Function('THREE', 'document', 'localStorage', 'console', 'fetch', 'Blob', 'TextDecoder', 'performance',
    `${source}\nreturn { CarModels, People, Car, LegRoute };`)(THREE, canvasStub(), { getItem: () => null, setItem() {} }, { log() {}, warn() {}, error() {} }, fetch, Blob, TextDecoder, performance);

const roadPath = Array.from({ length: 40 }, (unused, i) => ({ x: 0, y: 0, z: i * 20, heading: 0 }));

function seated(style, look) {
    const env = { roadPath, startSegment: 0, endSegment: 20 };
    env.route = new LegRoute(env);
    const car = new Car(new THREE.Scene(), env, 0x8b0000, 1, 5);
    car.style = style;
    car.look = look;
    expect(CarModels.dress(car)).toBe(true);
    const near = car.carGroup.getObjectByName('carLevels').levels[0].object;
    near.updateWorldMatrix(true, true);
    return { near, people: near.getObjectByName('people') };
}

// How far the highest head of a car stands out of the roof over it (m; below nothing: it is under it)
function through(style) {
    const body = [], ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), tops = new Map(), p = new THREE.Vector3();
    for (let look = 0; look < (style === 'coach' ? 2 : People.LOOKS); look++) {
        const { near, people } = seated(style, look), at = people.geometry.attributes.position;
        // (a coach has sixteen heads under one flat roof: two looks tell as much)
        if (!look) near.traverse(o => { if (o.isMesh && !/^(people|driver_)/.test(o.name)) { o.material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); body.push(o); } });
        for (const { ranges } of people.geometry.userData.folk) for (const { part, from, count } of ranges) if (part === 'head') for (let i = from; i < from + count; i++) {
            p.fromBufferAttribute(at, i).applyMatrix4(people.matrixWorld);
            const cell = `${Math.round(p.x / 0.03)},${Math.round(p.z / 0.03)}`, was = tops.get(cell);
            if (!was || p.y > was.y) tops.set(cell, p.clone());
        }
    }
    // (only the crowns: nobody's chin meets a roof)
    const high = Math.max(...[...tops.values()].map(q => q.y));
    let most = -Infinity;
    for (const q of tops.values()) {
        if (q.y < high - 0.16) continue;
        ray.set(new THREE.Vector3(q.x, 10, q.z), down);
        const roof = ray.intersectObjects(body, false)[0];
        most = Math.max(most, roof ? q.y - roof.point.y : Infinity);
    }
    return most;
}

describe('heads', () => {
    test.each(Object.keys(People.SEATS).filter(style => !CarModels.LAYOUT[style].open))('%s: every head is under the roof', async (style) => {
        await CarModels.everyFile();
        expect(through(style)).toBeLessThan(-CLEAR);
    });
});
