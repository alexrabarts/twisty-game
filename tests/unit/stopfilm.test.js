// A leg's end told in shots (js/world/stopfilm.js): the shots come in their order, each at the part of the ride it is
// about, the card comes up in the last, and a skip puts back what a shot moved
import { readFileSync, statSync } from 'node:fs';
import { describe, test, expect } from '@jest/globals';
import { loadScript, realThree } from '../helpers/load-game.js';
import { ALL_STAGES } from '../helpers/world-stages.js';

const THREE = realThree();
const turn = (a, b) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };
// Each rider rides 60 m along +z at SPEED m/s, one after the other, into a bay of its own
const LENGTH = 60, parkedAt = k => 26 + 7 * k;
let SPEED = 2.5;
const EndShot = {
    turn, vfovOf: (hfov, aspect, most) => Math.min(most, hfov / aspect), faceShare: () => 1,
    trackAt: (ride, k, t) => { const m = Math.max(0, Math.min(LENGTH, LENGTH - SPEED * (parkedAt(k) - t))); return { x: 3 * k, z: m - LENGTH, heading: 0, speed: m < LENGTH ? SPEED : 0, lean: 0, m }; },
    wayAt: (way, m) => ({ x: way.x, y: 0, z: m - LENGTH, h: 0 })
};
const StopScene = {
    VISOR_UP: 1.1, GET_OFF_S: 1.6, STAND_SIDE_M: 0.75, STAND_BACK_M: 1.45, facesNear: () => null, hang() {},
    stand: (r) => { r.kept = { position: r.bike.rider.position.clone(), quaternion: r.bike.rider.quaternion.clone() }; r.bike.rider.position.set(0.75, 0.4, 0); return true; },
    openHelmet: () => null, shutHelmet() {},
    seat(r) { r.bike.rider.position.copy(r.kept.position); r.bike.rider.quaternion.copy(r.kept.quaternion); r.stood = false; }
};
const WorldSights = new Function('THREE', 'const Vehicle = { LEFT: 1, RIGHT: -1 };\n' + loadScript('world/sights.js') + '\nreturn WorldSights;')(THREE);
const { StopFilm, LakeProps, HungerProps } = new Function('THREE', 'EndShot', 'StopScene', 'WorldSights', `const StopArea = { UP_M: 0.03, EDGE: [0.9, 0.35] }, Vehicle = { LEFT: 1, RIGHT: -1 };\n${loadScript('world/moments.js')}\n${loadScript('world/filmprops.js')}\n${loadScript('world/lunchprops.js')}\n${loadScript('world/lakeprops.js')}\n${loadScript('world/hungerprops.js')}\n${loadScript('world/stopfilm.js')}\nreturn { StopFilm, LakeProps, HungerProps };`)(THREE, EndShot, StopScene, WorldSights);
const ID = 'airolo-lookout', LIST = StopFilm.LIST[ID];

function rider(k) {
    const group = new THREE.Group(), body = new THREE.Group(), visor = new THREE.Object3D(), headlight = new THREE.Group();
    group.position.set(3 * k, 0, 0);
    headlight.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ emissive: 0xffffff })));
    group.add(body, headlight);
    body.add(visor);
    const limb = (side, y, reach) => { const l = { root: new THREE.Vector3(0.15 * side, y, 0), reach, end: null, place(p) { l.end = p.clone(); }, at: () => (l.end || l.root).clone(), rest() {} }; return l; };
    const bike = { group, bikeGroup: group, rider: body, visor, headlight, riderBasePos: new THREE.Vector3(), legs: { '-1': limb(-1, 0.5, 0.8), 1: limb(1, 0.5, 0.8) }, arms: { '-1': limb(-1, 1, 0.6), 1: limb(1, 1, 0.6) } };
    return { bike, player: k === 0, stood: false, parkedAt: parkedAt(k), slot: { x: 3 * k, z: 0, heading: 0 }, way: { x: 3 * k, length: LENGTH } };
}

function set(extra = {}) {
    const riders = [0, 1, 2, 3].map(rider), heard = [];
    const scene = { riders, playerIndex: 0, ride: {}, rideT: 0, aspect: 1.6, stop: { id: 'stop' }, settleHold() {}, playerParkedS: parkedAt(0), allParkedS: parkedAt(3), hold: { eye: { x: 0, y: 6, z: -14 }, yaw: Math.PI, pitch: -0.1, fov: 45 } };
    const area = { stop: { id: 'stop' }, edgeDistance: (x, z) => Math.max(0, z - 8, -20 - z, Math.abs(x) - 30) };
    const env = { config: { id: ID }, ground: { groundY: () => 0 }, cameraFaces: () => null, stopAreas: [area], ...extra };
    const game = { scene: new THREE.Group(), sights: null, soundManager: { playStopSound: n => heard.push(n), playCowbell: () => heard.push('bell'), playMiaow: () => heard.push('miaow'), playMurmur: () => heard.push('murmur'), playCrickets: () => heard.push('crickets'), playFarTrain: () => heard.push('train'), playFlute: (...part) => heard.push(['flute', ...part].join(' ')), breeze() {} } };
    return { riders, scene, heard, game, env, film: StopFilm.begin(scene, env, game) };
}

// The scene as StopScene.step and Game.stepStopScene drive it
function play({ riders, scene, film }, seconds, each = () => {}) {
    const dt = 1 / 30;
    for (let t = 0; t < seconds; t += dt) {
        scene.rideT = film.tick(dt);
        for (const r of riders) if (!r.stood && !r.waits && scene.rideT - r.parkedAt >= StopScene.GET_OFF_S) r.stood = StopScene.stand(r);
        each(film.view(dt), t);
    }
}

describe('the film of a leg', () => {
    test('a leg has a film of shots the class knows, the held view last, no longer than half a minute', () => {
        for (const [id, list] of Object.entries(StopFilm.LIST)) {
            expect(ALL_STAGES).toContain(id);
            for (const row of list) expect(typeof StopFilm.prototype[row.kind]).toBe('function');
            expect(list.at(-1)).toEqual({ kind: 'hold', s: Infinity });
            expect(list.slice(0, -1).reduce((n, row) => n + row.s, 0)).toBeLessThanOrEqual(30);
        }
        const { scene, game } = set();
        expect(StopFilm.begin(scene, { config: { id: 'tremola' } }, game)).toBe(null);
    });

    test('the shots come in order, each at its part of the ride, and the clock never goes back', () => {
        const all = set(), seen = [], { scene, film } = all;
        let last = 0, card = null;
        play(all, 30, (cam, t) => {
            expect(scene.rideT).toBeGreaterThanOrEqual(last);
            last = scene.rideT;
            expect([cam.eye.x, cam.eye.y, cam.eye.z, cam.yaw, cam.pitch, cam.fov].every(Number.isFinite)).toBe(true);
            expect(cam.eye.y).toBeGreaterThan(0.25);
            if (seen.at(-1)?.kind !== film.row.kind) seen.push({ kind: film.row.kind, t, at: scene.rideT });
            if (card === null && film.cardDue) card = t;
        });
        expect(seen.map(s => s.kind)).toEqual(LIST.map(row => row.kind));
        const at = Object.fromEntries(seen.map(s => [s.kind, s.at]));
        expect(at.engine).toBeLessThan(scene.playerParkedS);
        expect(at.visor).toBeGreaterThan(scene.playerParkedS);
        // (nobody is still on the way in the shots of the group at rest, however late the last came)
        expect(at.rail).toBeGreaterThan(scene.allParkedS + StopScene.GET_OFF_S);
        expect(card).toBeCloseTo(film.holdS + StopFilm.RULE.cardS, 0);
    });

    test('a quick rider: the cut to the engine still comes before the bike stops', () => {
        SPEED = 6;
        const all = set(), at = {};
        play(all, 12, () => { at[all.film.row.kind] ??= all.scene.rideT; });
        SPEED = 2.5;
        expect(at.bay).toBeLessThan(at.engine);
        expect(at.engine).toBeLessThan(all.scene.playerParkedS);
    });

    test('the engine is off, the lamp dark and the stand down once it has stopped, and heard once', () => {
        const all = set(), lens = all.riders[0].bike.headlight.children[0], lit = lens.material;
        play(all, 16);
        expect(all.film.engineOff).toBe(true);
        expect(lens.material.emissive.getHex()).toBe(0);
        expect(lit.emissive.getHex()).toBe(0xffffff);
        expect(all.riders[0].bike.group.getObjectByName('side-stand')).toBeDefined();
        expect(all.heard.filter(n => n === 'stand')).toHaveLength(1);
        expect(all.heard.filter(n => n === 'visor')).toHaveLength(1);
        all.film.dispose();
        expect(lens.material).toBe(lit);
        for (const r of all.riders) expect(r.bike.group.getObjectByName('side-stand')).toBeUndefined();
    });

    for (const [i, row] of LIST.entries()) test(`a skip in the ${row.kind} shot leaves nothing behind`, () => {
        const all = set(), { film, game } = all;
        play(all, LIST.slice(0, i).reduce((n, r) => n + r.s, 0) + 1.2);
        expect(film.row.kind).toBe(row.kind);
        film.end();
        expect([film.held, film.cardDue, all.riders[0].waits]).toEqual([true, true, false]);
        expect(game.scene.children).toHaveLength(0);
    });

    test('the player gets off on the side with no bike, and with one on each side stays in the saddle', () => {
        const all = set(), { film, riders } = all, late = 100;
        expect(film.crowded(1, late)).toBe(false);
        riders[1].slot.x = 0.9;
        expect([film.crowded(1, late), film.crowded(-1, late)]).toEqual([true, false]);
        // (not yet there, and not before the shot is over)
        expect(film.crowded(1, riders[1].parkedAt - 2)).toBe(false);
        riders[2].slot.x = -0.9;
        expect(film.crowded(-1, late)).toBe(true);
    });

    test('where nothing has a clear place the film goes on to the held view', () => {
        const all = set({ scenery: { props: { at: () => ({ label: 'a wall' }) } } }), kinds = new Set();
        play(all, 12, () => { if (!all.film.missed) kinds.add(all.film.row.kind); });
        expect(all.film.held).toBe(true);
        for (const kind of ['road', 'beside', 'bay', 'engine']) expect(kinds.has(kind)).toBe(false);
        expect(all.riders[0].stood).toBe(true);
    });
});

describe('the film of Andermatt', () => {
    const PLACE = 'lookout-andermatt', ROWS = StopFilm.LIST[PLACE];
    // Its sights as WorldSights draws them: a group for a site, a mesh for a piece
    function place(mates = 3) {
        const all = set({ config: { id: PLACE } }), sites = ['faun', 'andermatt', 'gardenBeer', 'church'].map(name => WorldSights.SITES[name]);
        all.game.sights = { sites, groups: sites.map((site) => { const group = new THREE.Group(); for (const [node] of site.pieces) { const mesh = new THREE.Mesh(); mesh.name = `sight:${node}`; group.add(mesh); } return group; }) };
        all.riders.length = mates + 1;
        all.scene.allParkedS = parkedAt(mates);
        all.film = StopFilm.begin(all.scene, { ...all.env }, all.game);
        return all;
    }
    const pieces = ({ game }) => game.sights.groups.map(g => g.children.map(m => m.name).sort());

    test('its shots come in order, each at its part of the ride', () => {
        const all = place(), seen = {}, missed = [];
        play(all, 30, () => { const { row } = all.film; seen[row.kind] ??= all.scene.rideT; if (all.film.missed) missed.push(row.kind); });
        expect(missed).toEqual([]);
        expect(Object.keys(seen)).toEqual(ROWS.map(row => row.kind));
        expect(seen.window).toBeLessThan(seen.yard);
        expect(seen.yard).toBeLessThan(all.scene.playerParkedS);
        expect(seen.church).toBeGreaterThan(all.scene.playerParkedS);
        expect(seen.chat).toBeGreaterThan(all.scene.allParkedS + StopScene.GET_OFF_S);
        for (const once of ['flute', 'flute 0 2', 'flute 2 6', 'clink', 'visor']) expect(all.heard.filter(n => n === once)).toHaveLength(1);
        expect(all.heard.filter(n => n === 'church')).toHaveLength(2);
        // (the cowbells are the lookout's)
        expect(all.heard).not.toContain('bell');
    });

    for (const [i, row] of ROWS.entries()) test(`a skip in the ${row.kind} shot puts every piece back`, () => {
        const all = place(), before = pieces(all);
        play(all, ROWS.slice(0, i).reduce((n, r) => n + r.s, 0) + 1.2);
        expect(all.film.row.kind).toBe(row.kind);
        if (row.kind === 'beers') expect(pieces(all)).not.toEqual(before);
        all.film.end();
        expect([all.film.held, all.riders[0].waits]).toEqual([true, false]);
        expect(all.game.scene.children).toHaveLength(0);
        expect(pieces(all)).toEqual(before);
    });

    test('alone the player sits by the flute player, and then lifts a glass alone', () => {
        const all = place(0), shown = new Set();
        play(all, 30, () => { if (!all.film.missed) shown.add(all.film.row.kind); });
        expect([shown.has('chat'), shown.has('beers')]).toEqual([true, true]);
        expect(all.heard).not.toContain('clink');
    });
});

describe('the film of Wassen', () => {
    const PLACE = 'andermatt-goeschenen', ROWS = StopFilm.LIST[PLACE], AWAY = ROWS.filter(row => row.land);
    // `lands`: whether the land of the fort is there when it is asked for
    function place(lands = true) {
        const all = set({ config: { id: PLACE }, streamer: { alsoReady: () => lands }, route: { sample: () => ({ x: 0, z: -250 }) } }), sites = ['gunpit', 'outlook', 'outlooker'].map(name => WorldSights.SITES[name]);
        all.game.sights = { sites, groups: sites.map((site) => { const group = new THREE.Group(); for (const [node] of site.pieces) { const mesh = new THREE.Mesh(); mesh.name = `sight:${node}`; group.add(mesh); } return group; }) };
        all.film = StopFilm.begin(all.scene, { ...all.env }, all.game);
        return all;
    }
    const pieces = ({ game }) => game.sights.groups.map(g => g.children.map(m => m.name).sort());

    test('its shots come in order, and the two at the fort stand there and nowhere else', () => {
        const all = place(), seen = [], missed = [];
        play(all, 30, (cam) => {
            const { film } = all, { row } = film;
            if (seen.at(-1) !== row.kind) seen.push(row.kind);
            if (film.missed) missed.push(row.kind);
            const far = Math.hypot(cam.eye.x - ROWS.find(r => r.land).land[0], cam.eye.z - ROWS.find(r => r.land).land[1]);
            expect(far < 60).toBe(!!row.land);
            expect(!!film.there).toBe(!!row.land);
        });
        expect(missed).toEqual([]);
        expect(seen).toEqual(ROWS.map(row => row.kind));
        expect(AWAY.map(row => row.kind)).toEqual(['ruin', 'lookout']);
    });

    test('the land of the fort is asked for from the first frame until the camera has left it', () => {
        const all = place(), asked = {};
        expect(all.film.land).toEqual({ x: AWAY[0].land[0], z: AWAY[0].land[1] });
        play(all, 30, () => { (asked[all.film.row.kind] ||= new Set()).add(!!all.film.land); });
        for (const row of ROWS) expect([row.kind, ...asked[row.kind]]).toEqual([row.kind, row.kind !== 'hold']);
    });

    test('with no land there the film leaves the fort out, and nothing of it is moved', () => {
        const all = place(false), before = pieces(all), shown = new Set();
        play(all, 30, () => { if (!all.film.missed) shown.add(all.film.row.kind); });
        expect([...shown]).toEqual(ROWS.filter(row => !row.land).map(row => row.kind));
        expect(all.film.looks).toBe(null);
        expect(pieces(all)).toEqual(before);
    });

    for (const [i, row] of ROWS.entries()) test(`a skip in the ${row.kind} shot puts the player and every piece back`, () => {
        const all = place(), before = pieces(all), home = all.riders[0].bike.rider.parent;
        play(all, ROWS.slice(0, i).reduce((n, r) => n + r.s, 0) + 1.2);
        expect(all.film.row.kind).toBe(row.kind);
        all.film.end();
        expect([all.film.held, all.film.land, all.film.looks]).toEqual([true, null, null]);
        expect(all.riders[0].bike.rider.parent).toBe(home);
        expect(all.riders[0].bike.rider.position.length()).toBeLessThan(5);
        expect(pieces(all)).toEqual(before);
    });
});

describe('the film of the Susten', () => {
    const PLACE = 'goeschenen-susten', ROWS = StopFilm.LIST[PLACE], MOUTH = -30;
    // The ride as the scene's mock has it, a gallery over it up to z = MOUTH, and the lay-by where the real one is
    function place(lands = true, mates = 3) {
        const points = Array.from({ length: 30 }, (_, k) => ({ s: 1000 + 4 * k, bits: k * 4 - 100 < MOUTH ? 1 : 0 }));
        const route = {
            points, sample: () => ({ x: -10319.8, y: 2076, z: -11425.2, heading: 3.52, width: 10 }),
            project: (x, z, hint, out) => Object.assign(out, { s: 1100 + z })
        };
        const all = set({ config: { id: PLACE }, streamer: { alsoReady: () => lands }, route, endS: 1100, group: new THREE.Group() });
        all.scene.stop.s = 1068;
        all.riders.length = mates + 1;
        all.scene.allParkedS = parkedAt(mates);
        all.film = StopFilm.begin(all.scene, all.env, all.game);
        return all;
    }
    const places = ({ riders }) => riders.map(r => [...r.bike.group.position.toArray(), ...r.bike.group.rotation.toArray().slice(0, 3)].map(v => +v.toFixed(3)));

    test('its shots come in order; the first has the player ride out of the gallery', () => {
        const all = place(), seen = [], missed = [], out = [];
        play(all, 30, (cam) => {
            const { film } = all, { row } = film;
            if (seen.at(-1) !== row.kind) seen.push(row.kind);
            if (film.missed) missed.push(row.kind);
            if (row.kind === 'portal') out.push(film.player.z);
            expect(Math.hypot(cam.eye.x - ROWS[3].land[0], cam.eye.z - ROWS[3].land[1]) < 30).toBe(!!row.land);
        });
        expect(missed).toEqual([]);
        expect(seen).toEqual(ROWS.map(row => row.kind));
        // (the gallery goes on past the stop's own s: its mouth is the first row in the open)
        expect(out[0]).toBeLessThan(MOUTH);
        expect(out.at(-1)).toBeGreaterThan(MOUTH);
    });

    test('with no land there the film leaves the lay-by out, and no bike goes to it', () => {
        const all = place(false), before = places(all), shown = new Set();
        play(all, 30, () => { if (!all.film.missed) shown.add(all.film.row.kind); });
        expect([...shown]).toEqual(ROWS.filter(row => !row.land).map(row => row.kind));
        expect(places(all).map(p => [p[0], p[2]])).toEqual(before.map(p => [p[0], p[2]]));
    });

    test('alone the player has the lay-by to itself', () => {
        const all = place(true, 0), shown = new Set();
        play(all, 30, () => { if (!all.film.missed) shown.add(all.film.row.kind); });
        expect([...shown]).toEqual(ROWS.map(row => row.kind));
    });

    for (const [i, row] of ROWS.entries()) test(`a skip in the ${row.kind} shot brings the bikes back and takes the flowers away`, () => {
        const all = place(), before = places(all), parts = all.riders.map(r => r.bike.rider.children.length);
        play(all, ROWS.slice(0, i).reduce((n, r) => n + r.s, 0) + 1.2);
        expect(all.film.row.kind).toBe(row.kind);
        if (row.land) expect(all.riders[0].bike.group.position.x).toBeLessThan(-10000);
        if (row.kind === 'thistles') expect(all.env.group.children).toHaveLength(1);
        all.film.end();
        expect([all.film.held, all.film.land, all.riders[0].waits, all.riders[0].bike.rider.visible]).toEqual([true, null, false, true]);
        expect(all.env.group.children).toHaveLength(0);
        expect(places(all).map(p => [p[0], p[2], p[4]])).toEqual(before.map(p => [p[0], p[2], p[4]]));
        expect(all.riders.map(r => r.bike.rider.children.length)).toEqual(parts);
    });
});

describe('the film of Gadmen', () => {
    const PLACE = 'susten-gadmen', ROWS = StopFilm.LIST[PLACE], [HAIRPIN, BEND] = [ROWS[2].land, ROWS[6].land];
    // `lands`: whether the land of each place is there when it is asked for. The ride goes along +z past either
    async function place(lands = () => true, mates = 3) {
        const freed = [];
        globalThis.BikeModels = { fine: async () => {
            const bike = new THREE.Group(), lean = new THREE.Group();
            lean.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.9, 2).translate(0, 0.45, 0), new THREE.MeshBasicMaterial()));
            bike.add(lean);
            bike.userData.free = () => freed.push('bike');
            return bike;
        } };
        const route = { points: [], sample: (s, out = {}) => Object.assign(out, { x: s < 35000 ? HAIRPIN[0] : BEND[0], y: 0, z: (s < 35000 ? HAIRPIN[1] + s - 32170 : BEND[1] + s - 39670), heading: 0, width: 8 }) };
        const all = set({ config: { id: PLACE }, streamer: { alsoReady: (r, at) => lands(at) }, route, group: new THREE.Group() }), sites = [WorldSights.SITES.hairpinRim];
        all.game.sights = { sites, groups: sites.map((site) => {
            const group = new THREE.Group();
            for (const [node] of site.pieces) { const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2); mesh.name = `sight:${node}`; group.add(mesh); }
            return group;
        }) };
        all.riders.length = mates + 1;
        all.scene.allParkedS = parkedAt(mates);
        all.freed = freed;
        all.film = StopFilm.begin(all.scene, all.env, all.game);
        await Promise.resolve();
        await Promise.resolve();
        delete globalThis.BikeModels;
        return all;
    }
    const state = ({ game, riders }) => ({
        sight: game.sights.groups.map(g => g.children.map(m => [m.name, ...m.instanceMatrix.array].join()).sort()),
        bikes: riders.map(r => [r.bike.group.position.x, r.bike.group.position.z, r.bike.group.rotation.y, r.bike.rider.visible])
    });

    test('its shots come in order, two places away from the stop among them', async () => {
        const all = await place(), seen = [], missed = [];
        play(all, 32, (cam) => {
            const { film } = all, { row } = film, at = film.list.indexOf(row);
            if (seen.at(-1) !== at) seen.push(at);
            if (film.missed) missed.push(row.kind);
            expect([cam.eye.x, cam.eye.y, cam.eye.z, cam.yaw, cam.pitch].every(Number.isFinite)).toBe(true);
            expect(Math.hypot(cam.eye.x - (row.land || [0, 0])[0], cam.eye.z - (row.land || [0, 0])[1])).toBeLessThan(row.kind === 'drone' ? 200 : 90);
            expect(!!film.there).toBe(!!row.land);
        });
        expect(missed).toEqual([]);
        expect(seen).toEqual(ROWS.map((row, k) => k));
        expect(ROWS.map(row => row.kind)).toEqual(['road', 'bay', 'drone', 'rest', 'rest', 'watch', 'pass', 'hold']);
        expect(all.heard.filter(n => n === 'church').length).toBe(2);
    });

    test('the second place is asked for once the first stands, and neither after the camera has left it', async () => {
        let first = false;
        const all = await place(at => at.x !== HAIRPIN[0] || first), hairpin = { x: HAIRPIN[0], z: HAIRPIN[1] }, bend = { x: BEND[0], z: BEND[1] };
        expect(all.film.land).toEqual(hairpin);
        first = true;
        expect(all.film.land).toEqual({ ...hairpin, next: bend });
        play(all, 32, () => {
            const { kind } = all.film.row;
            if (kind === 'pass') expect(all.film.land).toEqual(bend);
            if (kind === 'hold') expect(all.film.land).toBe(null);
        });
    });

    test('a place whose land is not there is left out, and the other one is shown', async () => {
        for (const late of [HAIRPIN, BEND]) {
            const all = await place(at => at.x !== late[0]), before = state(all).sight, shown = new Set();
            play(all, 32, () => { if (!all.film.missed) shown.add(all.film.list.indexOf(all.film.row)); });
            expect([...shown]).toEqual([...ROWS.keys()].filter(k => `${ROWS[k].land}` !== `${late}`));
            expect(state(all).sight).toEqual(before);
        }
    });

    test('alone the player rides through both places', async () => {
        const all = await place(undefined, 0), shown = new Set();
        play(all, 32, () => { if (!all.film.missed) shown.add(all.film.list.indexOf(all.film.row)); });
        expect([...shown]).toEqual([...ROWS.keys()]);
    });

    test('the two bikes of the walled bend ride on from frame to frame, the second behind the first', async () => {
        const all = await place(), z = [];
        play(all, 32, () => { if (all.film.row.kind === 'pass') z.push(all.riders.slice(0, 2).map(r => r.bike.group.position.z)); });
        expect(z.length).toBeGreaterThan(60);
        for (let k = 1; k < z.length; k++) expect(z[k][0]).toBeGreaterThan(z[k - 1][0]);
        for (const [a, b] of z) expect(a - b).toBeCloseTo(8, 3);
    });

    for (const [i, row] of ROWS.entries()) test(`a skip in shot ${i + 1}, ${row.kind}, puts the bikes, the people and the sight back`, async () => {
        const all = await place(), before = state(all), rode = [];
        play(all, ROWS.slice(0, i).reduce((n, r) => n + r.s, 0) + 1.2);
        expect(all.film.list.indexOf(all.film.row)).toBe(i);
        rode.push(all.riders[0].bike.group.position.x);
        if (['drone', 'pass'].includes(row.kind)) expect(rode[0]).toBeLessThan(-10000);
        all.film.end();
        expect([all.film.held, all.film.land, all.film.there, all.riders.some(r => r.waits)]).toEqual([true, null, null, false]);
        const after = state(all);
        expect(after.sight).toEqual(before.sight);
        expect(after.bikes).toEqual(before.bikes);
        all.film.dispose();
        expect(all.freed).toEqual(['bike']);
    });
});

describe('the film of Innertkirchen', () => {
    const PLACE = 'gadmen-innertkirchen', ROWS = StopFilm.LIST[PLACE], SITES = ['garage', 'garageRider', 'innertkirchen', 'lunchCat'].map(name => WorldSights.SITES[name]);
    async function place({ lands = true, mates = 3, model = true } = {}) {
        const freed = [], body = () => new THREE.MeshStandardMaterial();
        globalThis.BikeModels = { fine: async (id) => {
            const bike = new THREE.Group(), lean = new THREE.Group();
            lean.rotation.z = -0.17;
            lean.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.9, 2).translate(0, 0.45, 0), body()));
            bike.add(lean);
            bike.userData.free = () => freed.push(id);
            return bike;
        } };
        globalThis.SceneAssets = { loadModel: async () => { if (!model) throw new Error('offline'); return { meshes: new Map(['hand', 'jacket', 'helmet', 'diner', 'diner_red'].map(name => [name, [{ geometry: new THREE.BoxGeometry(0.1, 0.1, 0.1), material: body() }]])) }; } };
        const all = set({ config: { id: PLACE }, streamer: { alsoReady: () => lands }, group: new THREE.Group() });
        all.game.sights = { sites: SITES, groups: SITES.map((site) => {
            const group = new THREE.Group(), many = new Map();
            group.position.set(site.x, 0, site.z);
            for (const [node, x, z, turn] of site.pieces) many.set(node, [...(many.get(node) || []), [x, z, turn]]);
            for (const [node, at] of many) {
                const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.4, 0.5).translate(0, 0.2, -0.1), body(), at.length);
                at.forEach(([x, z, turn], k) => mesh.setMatrixAt(k, new THREE.Matrix4().makeRotationY(site.yaw + turn).setPosition(x, 0, z)));
                mesh.name = `sight:${node}`;
                group.add(mesh);
            }
            return group;
        }) };
        all.riders.length = mates + 1;
        all.scene.allParkedS = parkedAt(mates);
        all.freed = freed;
        all.film = StopFilm.begin(all.scene, all.env, all.game);
        for (let k = 0; k < 6; k++) await Promise.resolve();
        delete globalThis.BikeModels;
        delete globalThis.SceneAssets;
        return all;
    }
    // (jsdom has no canvas, and says so at length)
    if (typeof HTMLCanvasElement !== 'undefined') HTMLCanvasElement.prototype.getContext = () => null;
    const state = ({ game, riders, env }) => ({
        sight: game.sights.groups.map(g => g.children.map(m => [m.name, ...(m.instanceMatrix ? m.instanceMatrix.array : [])].join()).sort()), made: env.group.children.length,
        bikes: riders.map(r => [r.bike.group.position.x, r.bike.group.position.z, r.bike.group.rotation.y, r.bike.rider.visible])
    });
    const START = ROWS.map((_, i) => ROWS.slice(0, i).reduce((n, r) => n + r.s, 0));

    test('its shots come in order with their sounds, and the fallen bike comes before the lunch', async () => {
        const all = await place(), seen = [], missed = [];
        let clock = -1;
        play(all, 30, (cam) => {
            const { film, scene } = all, at = film.list.indexOf(film.row);
            if (seen.at(-1) !== at) seen.push(at);
            if (film.missed) missed.push(film.row.kind);
            expect([cam.eye.x, cam.eye.y, cam.eye.z, cam.yaw, cam.pitch].every(Number.isFinite)).toBe(true);
            expect(scene.rideT).toBeGreaterThanOrEqual(clock);
            clock = scene.rideT;
        });
        expect(missed).toEqual([]);
        expect(seen).toEqual(ROWS.map((row, k) => k));
        expect(ROWS.map(row => row.kind)).toEqual(['road', 'fallen', 'bay', 'outside', 'cat', 'lift', 'plates', 'hold']);
        for (const name of ['crickets', 'glove', 'murmur', 'miaow', 'plate', 'clink', 'train']) expect(all.heard).toContain(name);
    });

    test('where the land of the garage, the table\'s file or the group is missing, the rest is shown', async () => {
        for (const [want, left] of [[{ lands: false }, ['fallen']], [{ model: false }, ['outside', 'lift', 'plates']], [{ mates: 0 }, []]]) {
            const warn = console.warn;
            console.warn = () => {};
            const all = await place(want), shown = new Set();
            console.warn = warn;
            play(all, 30, () => { if (!all.film.missed) shown.add(all.film.row.kind); });
            expect([...shown]).toEqual(ROWS.map(row => row.kind).filter(kind => !left.includes(kind)));
        }
    });

    test('the glove falls to the concrete, and the cat turns its head to the lens and then away', async () => {
        const all = await place(), [, people, , cats] = all.game.sights.groups, heights = [], turned = [];
        const glove = people.children.find(m => m.name === 'sight:glove'), at = new THREE.Matrix4();
        play(all, START[5] - 0.1, () => {
            if (all.film.row.kind === 'fallen') { glove.getMatrixAt(0, at); heights.push(at.elements[13]); }
            const cat = cats.children.find(m => m.name === 'film-cat');
            if (cat) turned.push(cat.geometry.attributes.position.array.slice());
        });
        expect(Math.max(...heights)).toBeGreaterThan(0.5);
        expect(heights.at(-1)).toBeCloseTo(0, 3);
        const moved = a => Math.max(...a.map((v, i) => Math.abs(v - turned[0][i])));
        expect(moved(turned.at(-1))).toBeGreaterThan(0.01);
    });

    for (const [i, row] of ROWS.entries()) test(`a skip in shot ${i + 1}, ${row.kind}, leaves nothing behind`, async () => {
        const all = await place(), before = state(all);
        play(all, START[i] + 1.2);
        expect(all.film.list.indexOf(all.film.row)).toBe(i);
        all.film.end();
        expect([all.film.held, all.film.land, all.film.there, all.riders.some(r => r.waits)]).toEqual([true, null, null, false]);
        expect(state(all)).toEqual(before);
        all.film.dispose();
        expect(all.freed.sort()).toEqual(['bike07_mt09_black', 'bike10_tiger900']);
    });
});

describe('the film of Lake Brienz', () => {
    const PLACE = 'innertkirchen-iseltwald', ROWS = StopFilm.LIST[PLACE], SITE = WorldSights.SITES.iseltwald;
    // A straight road toward +z at the s of the first shot
    const route = { sample: (s, out) => Object.assign(out, { x: 100, y: 0, z: s - 16800, heading: 0, width: 7 }) };
    async function place({ there = true, fine = true, mates = 3 } = {}) {
        const body = () => new THREE.MeshStandardMaterial(), freed = [];
        globalThis.BikeModels = { fine: async (id) => {
            if (!fine) throw new Error('offline');
            const bike = new THREE.Group();
            bike.userData.free = () => freed.push(id);
            return bike;
        } };
        const all = set({ config: { id: PLACE }, streamer: { alsoReady: () => true }, group: new THREE.Group(), route });
        for (const name of ['Waves', 'Horn', 'Breath', 'Drops', 'Hiss']) all.game.soundManager[`play${name}`] = () => all.heard.push(name.toLowerCase());
        const group = new THREE.Group();
        group.position.set(SITE.x, 0, SITE.z);
        if (there) for (const [node, x, z, turn] of SITE.pieces) {
            const box = new THREE.BoxGeometry(0.15, 0.9, 0.9, 1, 9, 9).toNonIndexed().translate(0, 0.3, -0.3);
            box.setAttribute('color', new THREE.BufferAttribute(new Float32Array(box.attributes.position.count * 3).fill(0.2), 3));
            const mesh = new THREE.InstancedMesh(box, body(), 1);
            mesh.setMatrixAt(0, new THREE.Matrix4().makeRotationY(SITE.yaw + turn).setPosition(x, 0, z));
            mesh.name = `sight:${node}`;
            group.add(mesh);
        }
        all.game.sights = { sites: [SITE], groups: [group] };
        all.riders.length = mates + 1;
        all.scene.allParkedS = parkedAt(mates);
        all.freed = freed;
        all.env.carPark = { parked: { last: 1 } };
        all.film = StopFilm.begin(all.scene, all.env, all.game);
        for (let k = 0; k < 6; k++) await Promise.resolve();
        delete globalThis.BikeModels;
        return all;
    }
    const state = ({ game, riders, env }) => ({
        sight: game.sights.groups.map(g => g.children.map(m => [m.name, m.visible, ...(m.instanceMatrix ? m.instanceMatrix.array : [])].join()).sort()), made: env.group.children.length,
        bikes: riders.map(r => [r.bike.group.position.x, r.bike.group.position.z, r.bike.group.rotation.y, r.bike.rider.visible])
    });
    const START = ROWS.map((_, i) => ROWS.slice(0, i).reduce((n, r) => n + r.s, 0));

    test('its eight shots come in order with their sounds', async () => {
        const all = await place(), seen = [], missed = [];
        play(all, 30, (cam) => {
            const { film } = all, at = film.list.indexOf(film.row);
            if (seen.at(-1) !== at) seen.push(at);
            if (film.missed) missed.push(film.row.kind);
            expect([cam.eye.x, cam.eye.y, cam.eye.z, cam.yaw, cam.pitch].every(Number.isFinite)).toBe(true);
        });
        expect(missed).toEqual([]);
        expect(seen).toEqual(ROWS.map((row, k) => k));
        expect(ROWS.map(row => row.kind)).toEqual(['road', 'bay', 'shade', 'boat', 'asleep', 'above', 'swan', 'hold']);
        for (const name of ['waves', 'tick', 'horn', 'crickets', 'breath', 'drops', 'hiss']) expect(all.heard).toContain(name);
    });

    test('where the place at the lake or the bike\'s file is missing, the rest is shown', async () => {
        for (const [want, left] of [[{ there: false }, ['shade', 'boat', 'asleep', 'above', 'swan']], [{ fine: false }, ['shade']], [{ mates: 0 }, []]]) {
            const warn = console.warn;
            console.warn = () => {};
            const all = await place(want), shown = new Set();
            console.warn = warn;
            play(all, 30, () => { if (!all.film.missed) shown.add(all.film.row.kind); });
            expect([...shown]).toEqual(ROWS.map(row => row.kind).filter(kind => !left.includes(kind)));
        }
    });

    test('the cars of the car park are whole for the film, and go back to what a ride draws', async () => {
        const all = await place();
        expect(all.env.carPark.parked.filmed).toBe(true);
        all.film.end();
        all.film.dispose();
        expect(all.env.carPark.parked.filmed).toBe(false);
    });

    for (const [i, row] of ROWS.entries()) test(`a skip in shot ${i + 1}, ${row.kind}, leaves nothing behind`, async () => {
        const all = await place(), before = state(all);
        play(all, START[i] + 1.2);
        expect(all.film.list.indexOf(all.film.row)).toBe(i);
        all.film.end();
        expect([all.film.held, all.film.land, all.film.there, all.riders.some(r => r.waits)]).toEqual([true, null, null, false]);
        expect(state(all)).toEqual(before);
        all.film.dispose();
        expect(all.freed).toEqual(['bike02_speed_triple']);
    });
});

describe('the film of Lauterbrunnen', () => {
    const PLACE = 'iseltwald-lauterbrunnen', ROWS = StopFilm.LIST[PLACE], MADE = JSON.parse(readFileSync(new URL('../../assets/places/hangry.json', import.meta.url), 'utf8'));
    const route = { sample: (s, out) => Object.assign(out, { x: 0, y: 0, z: s - 50000, heading: 0, width: 7 }) };
    async function place({ who = ['alex', 'lucy', 'guy', 'tim'], face = true } = {}) {
        // (the crumb's grain: a plain wave does)
        globalThis.LandShade = { noise: (x, z) => 0.5 + 0.5 * Math.sin(x * 3.1 + z * 4.7) };
        globalThis.RiderDetail = { head: () => { const g = new THREE.Group(); g.name = 'face'; return g; } };
        const { load } = HungerProps, { warn } = console;
        HungerProps.load = async () => { if (!face) throw new Error('offline'); return MADE; };
        console.warn = () => {};
        const all = set({ config: { id: PLACE }, streamer: { alsoReady: () => true }, group: new THREE.Group(), route, startS: 0, endS: 50270 });
        for (const name of ['Cloth', 'Falls', 'Rustle', 'Stomach']) all.game.soundManager[`play${name}`] = () => all.heard.push(name.toLowerCase());
        all.game.sunOffset = { x: 40, y: 100, z: 30 };
        all.riders.length = who.length;
        all.scene.allParkedS = parkedAt(who.length - 1);
        for (const [k, r] of all.riders.entries()) {
            const helmet = new THREE.Group(), glove = side => new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial());
            helmet.position.y = 1.45;
            helmet.add(new THREE.Mesh(new THREE.SphereGeometry(0.14), new THREE.MeshStandardMaterial()));
            r.bike.rider.add(helmet);
            Object.assign(r.bike, { helmet, character: { id: who[k] }, riderSpec: { suitColor: 0x101010 } });
            for (const side of [-1, 1]) { const end = glove(side); r.bike.rider.add(end); r.bike.arms[side].ends = [end]; }
        }
        all.film = StopFilm.begin(all.scene, all.env, all.game);
        for (let k = 0; k < 6; k++) await Promise.resolve();
        console.warn = warn;
        HungerProps.load = load;
        return all;
    }
    const state = ({ game, riders, env }) => ({
        sun: { ...game.sunOffset }, made: env.group.children.length + game.scene.children.length,
        heads: riders.map(({ bike }) => [bike.helmet.children.length, bike.helmet.rotation.x, bike.helmet.rotation.y, bike.helmet.rotation.z, ...[-1, 1].map(side => bike.arms[side].ends[0].visible)]),
        bikes: riders.map(r => [r.bike.group.position.x, r.bike.group.position.z, r.bike.group.rotation.y, r.bike.rider.visible])
    });
    const START = ROWS.map((_, i) => ROWS.slice(0, i).reduce((n, r) => n + r.s, 0));
    const shown = (all) => { const seen = []; play(all, 32, (cam) => { expect([cam.eye.x, cam.eye.y, cam.eye.z, cam.yaw, cam.pitch].every(Number.isFinite)).toBe(true); const { kind } = all.film.row; if (!all.film.missed && seen.at(-1) !== kind) seen.push(kind); }); return seen; };

    test('its seven shots come in order with their sounds', async () => {
        const all = await place();
        expect(shown(all)).toEqual(['street', 'bay', 'falls', 'lane', 'hangry', 'cookie', 'hold']);
        for (const name of ['cloth', 'falls', 'stomach', 'rustle', 'boot', 'crunch']) expect(all.heard).toContain(name);
    });

    test('each helmet is opened once however often its rider sits down and stands up', async () => {
        const all = await place(), open = new Map(), { stand, seat } = StopScene;
        StopScene.stand = (r, y) => { open.set(r, (open.get(r) || 0) + 1); expect(open.get(r)).toBe(1); return stand(r, y); };
        StopScene.seat = (r) => { open.set(r, 0); return seat(r); };
        try { play(all, 32); } finally { Object.assign(StopScene, { stand, seat }); }
    });

    test('the same two are hungry and kind when one of them is the player', async () => {
        for (const who of [['lucy', 'guy', 'tim'], ['guy', 'tim', 'lucy']]) expect(shown(await place({ who }))).toContain('cookie');
    });

    test('without the two, or without the face, the rest is shown', async () => {
        for (const want of [{ who: ['alex'] }, { who: ['lucy', 'tim'] }, { face: false }]) expect(shown(await place(want))).toEqual(['street', 'bay', 'falls', 'lane', 'hold']);
    });

    test('the sun stands over the valley in the lane alone', async () => {
        const all = await place(), high = new Map();
        play(all, 32, () => high.set(all.film.row.kind, { ...all.game.sunOffset }));
        for (const [kind, sun] of high) expect([kind, sun.x]).toEqual([kind, kind === 'lane' ? ROWS[3].sun[0] : 40]);
    });

    for (const [i, row] of ROWS.entries()) test(`a skip in shot ${i + 1}, ${row.kind}, leaves nothing behind`, async () => {
        const all = await place(), before = state(all);
        play(all, START[i] + 1.2);
        expect(all.film.list.indexOf(all.film.row)).toBe(i);
        all.film.end();
        expect([all.film.held, all.film.land, all.film.there]).toEqual([true, null, null]);
        expect(state(all)).toEqual(before);
        all.film.dispose();
    });
});

describe('the hungry face', () => {
    const MADE = JSON.parse(readFileSync(new URL('../../assets/places/hangry.json', import.meta.url), 'utf8'));
    test('frowns and smiles: the corners of the mouth go down with the one and up with the other', () => {
        const { at, shapes } = MADE.face, n = at.length / 3, low = (k) => at[3 * k + 1];
        const mouth = [...Array(n).keys()].filter(k => at[3 * k + 2] > 0 && low(k) < -450 && low(k) > -750 && Math.abs(at[3 * k]) > 200 && Math.abs(at[3 * k]) < 320);
        // (a shape holds [vertex, x, y, z] of those it moves alone)
        const mean = (name) => { const up = new Map(); for (let i = 0; i < shapes[name].length; i += 4) up.set(shapes[name][i], shapes[name][i + 2]); return mouth.reduce((sum, k) => sum + (up.get(k) || 0), 0) / mouth.length; };
        expect(mouth.length).toBeGreaterThan(10);
        expect(mean('smile')).toBeGreaterThan(5);
        expect(mean('frown')).toBeLessThan(-2);
    });

    test('the file is no larger than a picture', () => { expect(statSync(new URL('../../assets/places/hangry.json', import.meta.url)).size).toBeLessThan(600 * 1024); });

    test('a bite takes a piece out of the biscuit\'s top edge and nothing from the foot', () => {
        const B = HungerProps.BISCUIT, top = Math.PI / 2;
        expect(HungerProps.edge(top, true)).toBeLessThan(HungerProps.edge(top, false) - 0.008);
        expect(HungerProps.edge(-top, true)).toBeCloseTo(HungerProps.edge(-top, false), 6);
        expect(HungerProps.edge(top, false)).toBeGreaterThan(B.ice);
    });
});

describe('the swan\'s neck', () => {
    const L = LakeProps;
    test('ends where the model\'s does at rest, touches the water bent down, and stands over itself stretched up', () => {
        const end = (a, b, u) => L.line(a, b, u).at(-1);
        expect(L.line(L.restShape, L.DOWN, 0).at(-1)).toEqual(L.line(L.restShape, L.restShape, 0).at(-1));
        expect(end(L.restShape, L.DOWN, 1)[0]).toBeLessThan(0);
        expect(end(L.restShape, L.DOWN, 1)[0]).toBeGreaterThan(-0.12);
        const top = knots => Math.max(...L.line(knots, knots, 0).map(p => p[0]));
        expect(top(L.TALL)).toBeGreaterThan(top(L.restShape) + 0.05);
    });

    test('keeps the thickness of the neck and the shape of the head through the whole movement', () => {
        const rest = L.line(L.restShape, L.restShape, 0), at = [], normal = [];
        for (const k of [60, 100, 140, 170]) for (const over of [-0.03, 0.03]) { const [y, z, a] = rest[k]; at.push(0, y + over * Math.cos(a), z + over * Math.sin(a)); normal.push(0, Math.cos(a), Math.sin(a)); }
        const was = { at: new Float32Array(at), normal: new Float32Array(normal) }, held = L.hold(was), geometry = new THREE.BufferGeometry();
        expect(held.every(Boolean)).toBe(true);
        geometry.setAttribute('position', new THREE.BufferAttribute(was.at.slice(), 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(was.normal.slice(), 3));
        const P = geometry.attributes.position, far = (a, b) => Math.hypot(P.getY(a) - P.getY(b), P.getZ(a) - P.getZ(b)), long = far(4, 6);
        L.bend(geometry, was, held, L.restShape, L.DOWN, 0);
        for (let i = 0; i < at.length; i++) expect(P.array[i]).toBeCloseTo(at[i], 2);
        for (const u of [0.3, 0.7, 1]) {
            L.bend(geometry, was, held, L.restShape, L.DOWN, u);
            for (let i = 0; i < 8; i += 2) expect(far(i, i + 1)).toBeCloseTo(0.06, 2);
            expect(far(4, 6)).toBeCloseTo(long, 1);
        }
    });
});

describe('a bike on its side', () => {
    test('lies with its tyres on the ground, at the turn where its flank meets it', () => {
        // two tyres 0.3 m in radius and 0.1 m wide, and a flank 0.25 m out at 0.5 m
        const points = [];
        for (const z of [-0.7, 0.7]) for (let k = 0; k < 24; k++) for (const x of [-0.05, 0.05]) points.push(x, 0.3 + 0.3 * Math.sin(k * Math.PI / 12), z + 0.3 * Math.cos(k * Math.PI / 12), 0, 0.9, 0);
        points.push(0.25, 0.5, 0, 0.25, 0.5, 0);
        const { turn: over, low } = WorldSights.lies([new THREE.Float32BufferAttribute(points, 3)]), height = (x, y) => y * Math.cos(over) - x * Math.sin(over) - low;
        expect(height(0.25, 0.5)).toBeLessThan(0.02);
        expect(height(0.25, 0.5)).toBeGreaterThan(-0.02);
        expect(Math.min(...[-0.05, 0.05].map(x => height(x, 0)))).toBeLessThan(0.02);
        expect(over).toBeGreaterThan(0.6);
    });
});
