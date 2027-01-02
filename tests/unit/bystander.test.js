// The people and the bikes that stand by the road at the places of the photos (js/world/sights.js) give way in a crash as the
// traffic does: whoever is run down is a loose body (js/world/bystander.js), a bike is damaged and goes over, and what the
// crash sends off reaches the next of them
import fs from 'node:fs';
import { describe, test, expect } from '@jest/globals';
import { loadGame, loadScript } from '../helpers/load-game.js';

const listed = fs.readFileSync(new URL('../helpers/load-game.js', import.meta.url), 'utf8').match(/const files = \[([^\]]*)\]/)[1];
const own = ['crashphysics.js', 'mirrors.js', 'damage.js', 'tumble.js', 'ragdoll.js', 'crashwalls.js', 'wreck.js', 'world/struck.js', 'world/bystander.js'].filter(name => !listed.includes(name));
const game = loadGame(undefined, [], { 'world/cyclists.js': [loadScript('world/cyclists.js'), ...own.map(loadScript), 'globalThis.bystanders = { Wreck, Bystander, CrashWalls };'].join('\n;\n') });
const { THREE, WorldSights } = game, { Wreck, Bystander, CrashWalls } = globalThis.bystanders;

const rig = name => JSON.parse(fs.readFileSync(`assets/places/${name}-rig.json`, 'utf8')), REST = rig('rest'), LUNCH = rig('lunch'), LAKE = rig('lake');
const RIG = { order: REST.order, people: { ...REST.people, ...LUNCH.people, ...LAKE.people } };

// The figures of the shipped file, as SceneAssets reads them
function models(file) {
    const b = fs.readFileSync(file), n = b.readUInt32LE(12), json = JSON.parse(b.subarray(20, 20 + n).toString()), bin = b.subarray(28 + n), meshes = new Map();
    for (const node of json.nodes) {
        const p = json.meshes[node.mesh].primitives[0], geometry = new THREE.BufferGeometry();
        const read = (i, size, get, unit) => {
            const a = json.accessors[i], v = json.bufferViews[a.bufferView], out = new Float32Array(a.count * size), stride = v.byteStride || v.byteLength / a.count;
            for (let k = 0; k < a.count; k++) for (let c = 0; c < size; c++) out[k * size + c] = bin[get](v.byteOffset + (a.byteOffset || 0) + k * stride + c * (get === 'readInt16LE' ? 2 : 1)) * unit;
            return new THREE.BufferAttribute(out, size);
        };
        geometry.setAttribute('position', read(p.attributes.POSITION, 3, 'readInt16LE', 0.001));
        geometry.setAttribute('normal', read(p.attributes.NORMAL, 3, 'readInt8', 1 / 127));
        geometry.setAttribute('color', read(p.attributes.COLOR_0, 3, 'readUInt8', 1 / 255));
        meshes.set(node.name, [{ geometry, material: new THREE.MeshStandardMaterial({ name: 'body' }) }]);
    }
    return { meshes };
}
const MODEL = models('assets/places/rest.glb'), TABLE = models('assets/places/lunch.glb'), SHORE = models('assets/places/lake.glb'), SITE = WorldSights.SITES.hairpinRim;

// The halt on flat ground, its bikes as plain boxes
function halt() {
    const scene = new THREE.Scene(), ground = () => 0;
    const env = { group: scene, config: { id: 'susten-gadmen' }, stopAreas: [], ground: { tileHeight: ground, groundY: ground }, scenery: { props: null, houseAt: (x, z, m) => env.scenery.props.at(x, z, m) } };
    const sights = new WorldSights(env, [SITE], new Map([[SITE.asset, MODEL]]));
    sights.rig = RIG;
    const group = sights.groups[0] = sights.build(SITE);
    SITE.bikes.forEach((bike, k) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1, 2, 4, 6, 12).translate(0, 0.5, 0), new THREE.MeshBasicMaterial()), p = WorldSights.at(SITE, bike.x, bike.z);
        mesh.position.set(p.x - SITE.x, 0, p.z - SITE.z);
        mesh.rotation.y = SITE.yaw + bike.turn;
        mesh.userData.bike = k;
        group.add(mesh);
    });
    return { scene, env, sights, ground };
}

// The player ridden at `pace` into a solid of it along `yaw`, and the crash from there
function ride({ scene, env, ground }, w, yaw, pace) {
    const group = new THREE.Group(), box = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1, 2).translate(0, 0.5, 0), new THREE.MeshBasicMaterial());
    group.add(box);
    scene.add(group);
    const sin = Math.sin(yaw), cos = Math.cos(yaw), position = new THREE.Vector3(w.x - sin * 1.1, 0, w.z - cos * 1.1);
    const player = Object.assign(Object.create(game.Vehicle.prototype), { position, velocity: new THREE.Vector3(sin * pace, 0, cos * pace), speed: pace, rodeSpeed: pace, yawAngle: yaw, rodeYaw: yaw, group, crashed: true, crashAngle: 0.5,
        fallingOffCliff: false, riderFall: null, fall: null, leanAngle: 0, environment: env, currentRoadSegment: 0, groundHolds: () => 1, scrapes: () => false });
    group.position.copy(position); group.rotation.y = yaw;
    const hit = w.strike ? w.strike(player, 0) : null;
    return { player, hit, wreck: new Wreck.Scene(player, { scene, ground, other: player.hitVehicle || null, wall: false }) };
}
const person = (sights, name) => sights.solids.find(w => w.piece !== undefined && w.site.pieces[w.piece][0] === name);

describe('the rig of the people', () => {
    test('comes from three files with the joints in one order, and is read from all', async () => {
        for (const other of [LUNCH, LAKE]) expect(other.order).toEqual(REST.order);
        const asked = [], rigs = { 'rest-rig.json': REST, 'lunch-rig.json': LUNCH, 'lake-rig.json': LAKE };
        Bystander.loading = null;
        const read = await Bystander.load(async (url) => { asked.push(url); return { ok: true, json: async () => rigs[url.split('/').pop()] }; });
        expect(asked.length).toBe(3);
        expect(Object.keys(read.people).sort()).toEqual([...WorldSights.PEOPLE].sort());
        Bystander.loading = null;
    });

    test('has two joints for every corner of each of them, and lies under the skin as it stands', () => {
        for (const name of WorldSights.PEOPLE) {
            const own = (MODEL.meshes.get(name) || TABLE.meshes.get(name) || SHORE.meshes.get(name))[0].geometry, geometry = Bystander.skin(own, RIG.people[name].skin), { position: P, skinIndex: I, skinWeight: W } = geometry.attributes;
            expect(P.count).toBe(own.attributes.position.count);
            for (let i = 0; i < P.count; i += 7) {
                expect(W.getX(i) + W.getY(i)).toBeCloseTo(1, 6);
                expect(W.getX(i)).toBeGreaterThanOrEqual(0.499);
                // (no corner hangs on a joint further off than the limb is long)
                const [x, y, z] = RIG.people[name].joints[RIG.order[I.getX(i)]];
                expect(Math.hypot(P.getX(i) + x, P.getY(i) - y, P.getZ(i) + z)).toBeLessThan(0.72);
            }
        }
    });
});

describe('somebody who stands by the road', () => {
    test('is thrown by a bike, lies on the ground, and is on their feet again after it', () => {
        const place = halt(), w = person(place.sights, 'phone'), still = place.sights.groups[0].children.find(m => m.name === 'sight:phone'), from = new THREE.Matrix4(), now = new THREE.Matrix4();
        still.getMatrixAt(0, from);
        const { wreck, hit } = ride(place, w, 0.4, 13);
        expect(hit && hit.person).toBe(true);
        expect(wreck.people.map(one => one.other)).toEqual([hit]);
        still.getMatrixAt(0, now);
        expect(now.determinant()).toBe(0);
        expect(hit.mesh.isSkinnedMesh).toBe(true);
        // (nobody is dented, and no bike by them as by a wall)
        expect(hit.damage).toBe(undefined);
        const { doll } = wreck.people[0], at = doll.middle(new THREE.Vector3());
        let highest = 0;
        for (let k = 0; k < 60 * 7; k++) { wreck.step(1 / 60); highest = Math.max(highest, doll.points[0].p.y); }
        wreck.draw();
        const end = doll.middle(new THREE.Vector3());
        expect(Math.hypot(end.x - at.x, end.z - at.z)).toBeGreaterThan(1);
        expect(Math.hypot(end.x - at.x, end.z - at.z)).toBeLessThan(14);
        expect(highest).toBeLessThan(3.2);
        expect(doll.pace()).toBeLessThan(0.35);
        for (const { p } of doll.points) { expect(p.y).toBeGreaterThan(-0.02); expect(p.y).toBeLessThan(0.9); }
        wreck.end();
        still.getMatrixAt(0, now);
        expect(now.elements).toEqual(from.elements);
        expect(w.struck).toBe(null);
        expect(place.scene.children.some(one => /^bystander/.test(one.name))).toBe(false);
    });

    test('is no wall to what the crash sent off', () => {
        const place = halt(), w = person(place.sights, 'looker'), { wreck, player } = ride(place, w, -1.2, 12), walls = new CrashWalls({ environment: place.env });
        walls.near(w.x, 0.5, w.z + 0.5);
        expect(walls.at(w.x, 0.5, w.z + 0.1, 0.1)).toBe(null);
        expect(player.velocity.length()).toBeGreaterThan(6);
        wreck.end();
    });
});

describe('a bike that stands there', () => {
    test('is damaged and goes over, stays so, and stands whole again on a new ride', () => {
        const place = halt(), w = place.sights.solids.find(one => one.bike === 1), { wreck, hit } = ride(place, w, -1.6 + Math.PI / 2, 16), mesh = place.sights.groups[0].children.find(m => m.userData.bike === 1);
        expect(hit && hit.vehicleKind).toBe('bike');
        expect(mesh.visible).toBe(false);
        expect(hit.damage.hits.length).toBeGreaterThan(0);
        for (let k = 0; k < 60 * 6; k++) wreck.step(1 / 60);
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(hit.group.quaternion);
        expect(up.y).toBeLessThan(0.6);
        wreck.end();
        expect(w.struck).toBe(hit);
        place.sights.mend();
        expect(w.struck).toBe(null);
        expect(mesh.userData.struck).toBe(false);
    });

    test('and the next ones are reached by what slides on', () => {
        // (into the first along the row)
        const place = halt(), [a, b] = [0, 1].map(k => place.sights.solids.find(one => one.bike === k)), { wreck } = ride(place, a, Math.atan2(b.x - a.x, b.z - a.z), 24);
        for (let k = 0; k < 60 * 5; k++) wreck.step(1 / 60);
        expect(wreck.bodies.filter(one => one.kind === 'bike').length).toBeGreaterThan(1);
        wreck.end();
    });
});
