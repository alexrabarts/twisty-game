// A side road ridden in a timed ride (js/world/sideride.js, Game.updateTrack, leaveTrack and restartInPlace):
//   - on it from past the ride's junction until the bike is back on the ride: the guide's off-route rule held on the
//     road, running off it; the camera told
//   - back on the ride further on: the run goes on from there, and the time counts only when the side road was as long as
//     what it skipped, with no timing line on it
//   - a crash puts the rider back on the side road; the C key, back on the ride; the edge of the map turns it round
import { describe, test, expect, jest } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { loadGame } from '../helpers/load-game.js';

const read = name => readFileSync(new URL(`../../js/${name}`, import.meta.url), 'utf8');
const game = loadGame();
const { SideRide } = new Function(`${read('world/sideride.js')}\nreturn { SideRide };`)();
const source = read('main.js'), end = source.indexOf('Game.RESTART_CLEAR_SEGMENTS = 6;');
const Game = new Function('THREE', 'WorldCamera', 'WorldSurfaces', 'SideRide', `${source.slice(0, end)}\nreturn Game;`)(game.THREE, game.WorldCamera, game.WorldSurfaces, SideRide);

// A straight ride along +z at x = 0, 6 m wide, and a side road along +z at x = 30 m, 5 m wide, both at height 100
function rideGame({ tiles = [[-1, -1], [0, -1], [-1, 0], [0, 0], [-1, 1], [0, 1], [-1, 2], [0, 2]], nextS = Infinity } = {}) {
    const side = x => Math.abs(x - 30) <= 2.5;
    const v = { position: { x: 0, y: 100, z: 0 }, speed: 15, yawAngle: 0, crashed: false, runoff: null, findNearestRoadSegment: jest.fn() };
    const g = Object.create(Game.prototype);
    Object.assign(g, {
        vehicle: v, onTrack: false, trackPoses: [], sideRide: new SideRide(tiles, 512), traffic: {},
        environment: {
            guide: { track: false, reset() {} },
            ground: { sideSegmentY: x => (side(x) ? 100 : null), kindAt: x => (side(x) || Math.abs(x) <= 3 ? 'road' : 'land'), groundY: () => 100, data: {} },
            scenery: { houseAt: () => null }
        },
        worldRun: { lastS: 0, nextStation: { s: nextS }, restartAt: jest.fn(function (s) { this.lastS = s; }), restartPlace: jest.fn(() => null) },
        restartOnTrack: jest.fn(), awayFromRide: () => false, trackUnder: () => false
    });
    g.at = (x, z, more = {}) => {
        v.position.x = x;
        v.position.z = z;
        v.projection = { index: 0, s: z, lateral: x, width: 6, y: 100, heading: 0 };
        v.runoff = side(x) || Math.abs(x) <= 3 ? null : { kind: 'land' };
        Object.assign(v, more);
        g.updateTrack(1 / 60);
        if (!g.onTrack) g.worldRun.lastS = Math.max(g.worldRun.lastS, z);
    };
    // Along the ride to z0, over the land to the side road, up it to z1 with `extra` metres of loop, and back
    g.detour = (z0, z1, extra = 0) => {
        for (let z = 0; z <= z0; z += 2) g.at(0, z);
        g.at(30, z0);
        for (let z = z0; z <= z1; z += 2) g.at(30, z);
        for (let k = 0; k < extra; k += 2) g.at(30, z1 + ((k / 2) % 2) * 2);
        g.at(0, z1);
    };
    return g;
}

describe('on a side road', () => {
    test('it holds from past the junction until the bike is back on the ride; the paving of the junction is the ride\'s', () => {
        const g = rideGame();
        g.at(0, 100);
        expect(g.onTrack).toBe(false);
        g.environment.ground.sideSegmentY = () => 100;
        g.at(6, 100);
        expect(g.onTrack).toBe(false);
        g.at(30, 100);
        expect([g.onTrack, g.trackHidden, g.environment.guide.track]).toEqual([true, false, true]);
        expect(g.traffic.playerLeftS).toBe(100);
        g.environment.ground.sideSegmentY = () => null;
        // (off the road on the land: still away from the ride, and the guide's rule runs)
        g.at(20, 110);
        expect([g.onTrack, g.environment.guide.track]).toEqual([true, false]);
        g.at(3.5, 110);
        expect([g.onTrack, g.environment.guide.track, g.traffic.playerLeftS]).toEqual([false, false, null]);
        expect(g.trackPoses).toHaveLength(0);
    });

    test('from the turn into it, not while the bike rides past its mouth', () => {
        const g = rideGame(), mouth = x => (Math.abs(x) <= 40 ? 100 : null);
        g.environment.ground.sideSegmentY = mouth;
        g.at(2, 100);
        expect(g.onTrack).toBe(false);
        g.at(2, 100, { yawAngle: 0.5 });
        expect(g.onTrack).toBe(false);
        g.at(2, 100, { yawAngle: 1.4 });
        expect([g.onTrack, g.environment.guide.track]).toEqual([true, true]);
        // (a turn round on the ride's own carriageway points along it: no side road)
        const u = rideGame();
        u.environment.ground.sideSegmentY = mouth;
        u.at(0, 100, { yawAngle: Math.PI });
        expect(u.onTrack).toBe(false);
    });

    test('not at the start\'s bay, on foot, in the drone or past the finish, nor on a road at another height', () => {
        const g = rideGame();
        g.worldStartHeld = true;
        g.at(30, 100);
        expect(g.onTrack).toBe(false);
        g.worldStartHeld = false;
        g.awayFromRide = () => true;
        g.at(30, 100);
        expect(g.onTrack).toBe(false);
        g.awayFromRide = () => false;
        g.environment.ground.sideSegmentY = () => 106;
        g.at(30, 100);
        expect(g.onTrack).toBe(false);
    });

    test('back where it left, or behind: nothing changes', () => {
        const g = rideGame();
        for (let z = 0; z <= 200; z += 2) g.at(0, z);
        g.at(30, 200);
        g.at(30, 150);
        g.at(0, 150);
        expect(g.worldRun.restartAt).not.toHaveBeenCalled();
        expect(g.shortCut).toBeFalsy();
    });

    test('back further on by a road as long as the ride: the ride goes on from there and the time counts', () => {
        const g = rideGame();
        g.detour(100, 300);
        expect(g.worldRun.restartAt).toHaveBeenCalledWith(300);
        expect(g.shortCut).toBeFalsy();
    });

    test('a short cut, or a road past a timing line: the ride goes on and no time is kept', () => {
        const short = rideGame();
        for (let z = 0; z <= 100; z += 2) short.at(0, z);
        short.at(30, 100);
        short.at(30, 110);
        // (the ride took 400 m to where 40 m of side road came out)
        short.vehicle.projection = { index: 0, s: 500, lateral: 0, width: 6, y: 100 };
        short.vehicle.position.x = 0;
        short.updateTrack(1 / 60);
        expect(short.worldRun.restartAt).toHaveBeenCalledWith(500);
        expect(short.shortCut).toBe(true);
        const past = rideGame({ nextS: 200 });
        past.detour(100, 300);
        expect(past.worldRun.restartAt).toHaveBeenCalledWith(300);
        expect(past.shortCut).toBe(true);
    });

    test('a ride cut short keeps no time', () => {
        const g = rideGame();
        Object.assign(g, { environment: { isWorld: true, stage: {}, submitAllowed: true }, rideTuned: false });
        expect(g.ghostTrusted()).toBe(true);
        g.shortCut = true;
        expect(g.ghostTrusted()).toBe(false);
    });
});

describe('put back', () => {
    const onSide = () => {
        const g = rideGame();
        for (let z = 0; z <= 100; z += 2) g.at(0, z);
        for (let z = 100; z <= 200; z += 2) g.at(30, z);
        g.environment.physics = { restartBackM: 20 };
        return g;
    };

    test('after a crash, on the side road behind the crash, facing the way it went', () => {
        const g = onSide();
        g.restartInPlace('crash');
        expect(g.restartOnTrack).toHaveBeenCalledTimes(1);
        const [pose] = g.restartOnTrack.mock.calls[0];
        expect(pose.x).toBe(30);
        expect(pose.z).toBeLessThanOrEqual(180);
        expect(pose.z).toBeGreaterThan(170);
        expect(pose.heading).toBe(0);
    });

    test('at the edge of the detailed land, turned round', () => {
        const g = onSide();
        for (let z = 200; z < 1530 && !g.restartOnTrack.mock.calls.length; z += 2) g.at(30, z);
        expect(g.restartOnTrack).toHaveBeenCalled();
        const [pose, reason] = g.restartOnTrack.mock.calls[0];
        expect(reason).toBe('edge');
        expect(pose.heading).toBeCloseTo(Math.PI, 9);
        // (three rows of tiles of 512 m from z = -512: the land ends at 1536)
        expect(pose.z).toBeLessThan(1536 - SideRide.RULE.hardM);
    });

    test('by the C key, on the ride: the way out of a wrong turn', () => {
        const g = onSide();
        try { g.restartInPlace('key'); } catch (error) { /* (the ride's own restart wants the whole game) */ }
        expect(g.restartOnTrack).not.toHaveBeenCalled();
        expect(g.worldRun.restartPlace).toHaveBeenCalled();
    });
});

describe('the edge of the detailed land', () => {
    test('deep inside, the soft band, the hard line, and outside; never NaN', () => {
        const land = new SideRide([[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]], 512), R = SideRide.RULE;
        expect(land.edgeDistance(768, 512)).toBeCloseTo(512, 6);
        expect(land.edgeDistance(100, 512)).toBeCloseTo(100, 6);
        expect(land.edgeDistance(-10, 512)).toBe(0);
        expect(land.edge(768, 512)).toMatchObject({ zone: 'in', drag: 0 });
        expect(land.edge(R.softM - 10, 512).zone).toBe('soft');
        expect(land.edge(R.softM - 10, 512).drag).toBeGreaterThan(0);
        expect(land.edge(R.hardM - 1, 512).zone).toBe('hard');
        for (const x of [-1e6, NaN, 1e9]) expect(land.edge(x, 512)).toMatchObject({ zone: 'hard', drag: 0 });
    });
});

describe('the camera', () => {
    test('off the ride it reads the rider\'s own line; it swings round to it with no cut', () => {
        const { WorldCamera } = game;
        const route = { length: 1000, points: Array.from({ length: 251 }, (_, i) => ({ x: 0, z: i * 4 })), sample: (s, out = {}) => Object.assign(out, { x: 0, y: 100, z: s, heading: 0, width: 6 }), curvatureAt: () => 0, toUnits: s => s / 4, fromUnits: u => u * 4 };
        const camera = new WorldCamera(route, { groundY: () => 100 });
        camera.reset(0);
        const input = (yaw, track) => ({ x: 0, y: 100, z: 100, s: 100, index: 25, speed: 10, yaw, track, trackEase: true, atRide: !track, lift: 1, offset: { x: 0, y: 3, z: -6 }, fov: 75 });
        for (let i = 0; i < 60; i++) camera.update(input(0, false), 1 / 60);
        const before = camera.yaw;
        camera.update(input(1, true), 1 / 60);
        expect(Math.abs(camera.yaw - before)).toBeLessThan(0.05);
        let most = 0, last = camera.yaw;
        for (let i = 0; i < 240; i++) {
            camera.update(input(1, true), 1 / 60);
            most = Math.max(most, Math.abs(camera.yaw - last) * 60);
            last = camera.yaw;
        }
        expect(camera.yaw).toBeCloseTo(1, 2);
        expect(most).toBeLessThan(1.8);
    });
});

describe('the streamer', () => {
    test('the land and the roads follow the bike by place: a bike 2.5 km off the ride holds the tiles round it', () => {
        const { WorldStreamer, WorldData } = game;
        const m = WorldData.TILE_M, tiles = [];
        for (let tx = -2; tx <= 8; tx++) for (let tz = -2; tz <= 4; tz++) tiles.push([tx, tz]);
        // A straight ride along z at x = 0, 2 km long
        const points = Array.from({ length: 501 }, (_, i) => ({ x: 0, z: i * 4 }));
        const route = { points, sArray: points.map(p => p.z), length: 2000, indexAt: s => Math.max(0, Math.min(500, Math.round(s / 4))) };
        const data = { manifest: { tiles: { height: tiles } }, tile: () => null, chunksNear: () => [], chunks: new Map(), ensureTile: () => new Promise(() => {}), ensureCover: () => new Promise(() => {}) };
        const streamer = new WorldStreamer({ data, route, hooks: {}, clock: () => 0 });
        const bike = { x: 2500 + m / 2, z: 1000 };
        streamer.update(bike, 1000);
        const held = [...streamer.refs.keys()];
        expect(held).toContain(`${Math.floor(bike.x / m)},${Math.floor(bike.z / m)}`);
        // (and the tiles by the ride at the nearest place on it, as the game streams by: Game.worldStreamS)
        expect(held).toContain(`0,${Math.floor(1000 / m)}`);
    });
});
