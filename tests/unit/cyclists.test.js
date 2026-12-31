// The cyclists of the mountain legs (js/world/cyclists.js): their model, their legs on the pedals, where they ride, and
// how the traffic, the group and the player meet them, on a real stage's road.
import fs from 'node:fs';
import { describe, test, expect } from '@jest/globals';
import * as realThree from 'three';
import { loadGame, loadScript } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const FILE = 'assets/places/cyclist.glb';
const game = loadGame(undefined, []);
const { THREE, Cyclists, Traffic, WorldEnvironment, Route } = game;

function glb() {
    const b = fs.readFileSync(FILE), n = b.readUInt32LE(12);
    return { json: JSON.parse(b.subarray(20, 20 + n).toString()), bin: b.subarray(28 + n), size: b.length };
}
const { json, bin, size } = glb();
const node = name => json.nodes.find(one => one.name === name);
const triangles = name => json.meshes[node(name).mesh].primitives.reduce((sum, p) => sum + json.accessors[p.indices].count / 3, 0);
const joint = name => node(name).translation;

describe('the model', () => {
    test('is within its budget, close by and far off', () => {
        expect(size).toBeLessThan(480 * 1024);
        for (const who of ['man', 'woman']) {
            expect(triangles('bicycle') + 2 * triangles('wheel') + triangles('crank') + 2 * triangles('pedal') + triangles(who)).toBeLessThan(11200);
            expect(triangles('bicycle_far') + 2 * triangles('wheel_far') + triangles('crank_far') + 2 * triangles('pedal') + triangles(`${who}_far`)).toBeLessThan(2700);
        }
    });

    test('every corner of a body is held whole by its own joints', () => {
        const names = json.skins[0].joints.map(i => json.nodes[i].name);
        for (const who of ['man', 'woman', 'man_far', 'woman_far']) for (const p of json.meshes[node(who).mesh].primitives) {
            const read = a => { const def = json.accessors[a], view = json.bufferViews[def.bufferView]; return new Uint8Array(bin.buffer, bin.byteOffset + view.byteOffset, def.count * 4); };
            const held = read(p.attributes.JOINTS_0), share = read(p.attributes.WEIGHTS_0);
            for (let i = 0; i < share.length; i += 4) {
                expect(share[i] + share[i + 1] + share[i + 2] + share[i + 3]).toBe(255);
                for (let c = 0; c < 4; c++) if (share[i + c]) expect(names[held[i + c]].startsWith(who.replace('_far', '_'))).toBe(true);
            }
        }
    });

    test('both reach the pedals all the way round with the knee ahead of the leg', () => {
        const B = Cyclists.BIKE, far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
        for (const who of ['man', 'woman']) {
            const hip = joint(`${who}_hip_l`), knee = joint(`${who}_knee_l`), ankle = joint(`${who}_ankle_l`), thigh = far(hip, knee), shin = far(knee, ankle);
            for (let a = 0; a < 6.3; a += 0.1) {
                const foot = 0.2 - 0.14 * Math.cos(a), c = Math.cos(foot), s = Math.sin(foot);
                const at = [ankle[0], B.crank[1] - Math.sin(a) * B.arm - (B.sole[1] * c - B.sole[2] * s), B.crank[2] + Math.cos(a) * B.arm - (B.sole[1] * s + B.sole[2] * c)];
                expect(far(hip, at)).toBeLessThan((thigh + shin) * 0.985);
                const k = Cyclists.knee(hip, at, thigh, shin);
                expect(far(hip, k)).toBeCloseTo(thigh, 3);
                expect(far(at, k)).toBeCloseTo(shin, 3);
                expect(k[2]).toBeGreaterThan((hip[2] + at[2]) / 2);
            }
        }
    });
});

test('a cyclist slows on a climb and rolls faster down', () => {
    expect(Cyclists.pace(0)).toBeCloseTo(8.6, 5);
    expect(Cyclists.pace(0.08)).toBeLessThan(4);
    expect(Cyclists.pace(0.12)).toBeGreaterThanOrEqual(2.9);
    expect(Cyclists.pace(-0.08)).toBe(14);
});

describe('on the road', () => {
    const made = {};
    const world = async id => made[id] || (made[id] = await (async () => {
        const scene = new THREE.Scene();
        return { scene, env: await WorldEnvironment.load(scene, { id, fetchFn: diskFetch().fetchFn, models: null, digest: async () => '0' }) };
    })());
    const still = (env, s) => { const p = env.route.sample(s, {}); return { position: new THREE.Vector3(p.x, p.y, p.z), yawAngle: p.heading, speed: 0, crashed: false, projection: null }; };

    test('they are on a mountain leg, at the edge of their own side, and not along a valley floor', async () => {
        const { scene, env } = await world('furka-hospental');
        const traffic = new Traffic(scene, env, null);
        expect(traffic.cyclists.groups.length).toBe(2);
        expect(traffic.cyclists.list.length).toBeGreaterThanOrEqual(2);
        const player = still(env, env.startS + 20);
        for (let k = 0; k < 1200; k++) {
            traffic.update(1 / 30, player.position, Math.floor(env.route.toUnits(env.startS + 20)), player);
            for (const rider of traffic.cyclists.list) {
                const p = env.route.project(rider.root.position.x, rider.root.position.z, { index: env.route.indexAt(rider.s) }, {});
                const out = p.width / 2 - p.lateral * Route.keepRight(rider.direction);
                expect(out).toBeGreaterThan(0.2);
                expect(out).toBeLessThan(2.6);
            }
        }
        const { env: valley, scene: other } = await world('innertkirchen-iseltwald');
        expect(new Traffic(other, valley, null).cyclists).toBe(null);
    }, 120000);

    test('nothing drives into a cyclist: cars wait or go round, and the group goes by', async () => {
        const { scene, env } = await world('furka-hospental');
        const traffic = new Traffic(scene, env, null), route = env.route;
        const touched = new Set(), passed = new Set(), before = new Map(), box = {}, mine = {};
        let s = env.startS + 300, over = 0;
        for (let k = 0; k < 30 * 300; k++) {
            s += 11 / 30;
            const player = still(env, s);
            player.speed = 11;
            player.position.x += 0;
            traffic.update(1 / 30, player.position, Math.floor(route.toUnits(s)), null);
            traffic.playerAt = player.position;
            for (const rider of traffic.cyclists.list) {
                if (rider.group.waiting) continue;
                const g = rider.root.position;
                Traffic.box(g.x, g.z, rider.root.rotation.y, rider.size, box);
                for (const v of [...traffic.cars, ...traffic.motorcycles]) {
                    if (v.waiting) continue;
                    over = Math.max(over, Math.abs(v.aside || 0));
                    const at = (v.carGroup || v.bikeGroup).position;
                    if (v.direction !== rider.direction || Math.abs(at.x - g.x) > 12 || Math.abs(at.z - g.z) > 12) continue;
                    const key = `${rider.group.key}:${rider.group.spawn}:${rider.index}|${[...traffic.cars, ...traffic.motorcycles].indexOf(v)}`;
                    const ahead = Math.sign((route.fromUnits(v.currentSegment + v.segmentProgress) - rider.s) * v.direction);
                    if (before.get(key) === -1 && ahead === 1) passed.add(key);
                    before.set(key, ahead);
                    const deep = Traffic.overlap(Traffic.boxOf(v, mine), box);
                    if (deep > 0.02) touched.add(`${key} ${v.vehicleKind || 'crew'} ${deep.toFixed(2)}`);
                }
            }
        }
        process.stderr.write(`passed ${[...passed].length}, over ${over.toFixed(2)}, touched ${[...touched].slice(0, 12).join('; ')}\n`);
        expect([...touched]).toEqual([]);
        expect(passed.size).toBeGreaterThan(0);
        expect(over).toBeLessThanOrEqual(Cyclists.RULE.overM + 1e-9);
    }, 240000);

    test('the player bumps one at a slow touch, and a hard hit puts both down', async () => {
        const { scene, env } = await world('furka-hospental');
        const traffic = new Traffic(scene, env, null), list = traffic.cyclists, rider = list.list[0], g = rider.root;
        const meet = speed => {
            const f = { x: Math.sin(g.rotation.y), z: Math.cos(g.rotation.y) }, said = [];
            const player = { position: new THREE.Vector3(g.position.x - f.x * 1.7, g.position.y, g.position.z - f.z * 1.7), yawAngle: g.rotation.y, speed: rider.speed + speed, crashed: false, velocity: new THREE.Vector3(), worldCrash: cause => { said.push(cause); player.crashed = true; }, hitFrom() {} };
            return { said, event: list.contact(player, Traffic.playerBox(player), 1 / 60), player };
        };
        rider.speed = 4;
        const soft = meet(2);
        expect(soft.event.kind).toBe('bump');
        expect(soft.said).toEqual([]);
        expect(rider.fallen).toBe(0);
        list.calm = 0;
        const hard = meet(9);
        expect(hard.event.kind).toBe('crash');
        expect(hard.said).toEqual(['Rode into a cyclist']);
        for (let k = 0; k < 120; k++) list.ride(rider, 1 / 60);
        expect(rider.speed).toBe(0);
        expect(Math.abs(g.rotation.z)).toBeGreaterThan(1.2);
    }, 60000);

    test('the same ride has the same cyclists', async () => {
        const { scene, env } = await world('furka-hospental');
        const who = () => new Traffic(scene, env, null).cyclists.list.map(rider => [rider.s, rider.look]);
        expect(who()).toEqual(who());
    }, 60000);
});

test('the body is drawn by joints of its own place, so it does not shake 50 km from the middle of the world', async () => {
    const SceneAssets = new Function('THREE', 'window', 'fetch', 'TextDecoder', 'console', `${loadScript('sceneassets.js')}\nreturn SceneAssets;`)(realThree, undefined, async url => ({ ok: true, arrayBuffer: async () => { const b = fs.readFileSync(url); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } }), (await import('node:util')).TextDecoder, console);
    const model = await SceneAssets.loadModel(FILE);
    const own = new Function('THREE', `${loadScript('world/cyclists.js')}\nreturn Cyclists;`)(realThree);
    const it = Object.create(own.prototype);
    const root = new realThree.Group(), rider = { look: { who: 'woman', kit: 1, skin: 0, hair: 0 }, root, crank: 0.7, wheel: 0 };
    root.position.set(-55000, 600, -5600);
    it.dress(rider, model);
    root.updateMatrixWorld(true);
    expect(rider.meshes.length).toBe(3);
    const box = new realThree.Box3(), v = new realThree.Vector3();
    for (const mesh of rider.meshes) {
        mesh.skeleton.update();
        for (let i = 0; i < mesh.geometry.attributes.position.count; i++) box.expandByPoint(mesh.getVertexPosition(i, v));
        expect(mesh.geometry.attributes.color.array.every(c => c >= 0 && c <= 1)).toBe(true);
    }
    expect(box.min.y).toBeGreaterThan(-0.02);
    expect(box.max.y).toBeLessThan(1.8);
    expect(box.max.z).toBeLessThan(0.9);
    expect(box.min.z).toBeGreaterThan(-0.9);
});
