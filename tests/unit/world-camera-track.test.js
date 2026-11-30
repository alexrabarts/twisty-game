// The chase camera on leg 3's hidden track. The world camera turns its boom by the ride's heading and looks ahead on
// the ride; on the track that is the wrong road, and the camera pointed the wrong way up the gorge. On a side road whose
// surface the world's data marks (WorldSurfaces: the hidden track) the camera starts again directly behind the bike,
// follows the bike's own heading there from directly behind with no carving swing, and eases back to the ride's
// camera once the bike is back on the ride at its level (WorldCamera.onTrack, Game.worldCameraInput).
import { describe, test, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { loadGame } from '../helpers/load-game.js';
import { samplesOf, straight } from '../helpers/world-synthetic.js';

const game = loadGame();
const { THREE, WorldRoute, WorldCamera, WorldSurfaces } = game;
const source = readFileSync(new URL('../../js/main.js', import.meta.url), 'utf8');
const classSource = source.slice(0, source.indexOf('Game.RESTART_CLEAR_SEGMENTS = 6;') + 'Game.RESTART_CLEAR_SEGMENTS = 6;'.length);
const Game = new Function('THREE', 'WorldCamera', 'WorldSurfaces', 'showCallout', 'TourSystem', 'Course', `${classSource}\nreturn Game;`)(
    THREE, WorldCamera, WorldSurfaces, () => {}, {}, {}
);

const DT = 1 / 60, Y = 100, WIDTH = 10, SPEED = 10;
const MODES = [
    { type: 'far', offset: { x: 0, y: 8, z: -12 }, fov: 70 },
    { type: 'near', offset: { x: 0, y: 3, z: -6 }, fov: 75 }
];
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// A path of {x, z, heading} every DT at SPEED: straights and arcs, each {length} or {radius, turn} (turn + is left in
// heading: Route.turnSide)
function path(start, parts) {
    const out = [];
    let { x, z, heading } = start;
    for (const part of parts) {
        const length = part.radius ? Math.abs(part.turn) * part.radius : part.length;
        const steps = Math.round(length / (SPEED * DT));
        for (let i = 0; i < steps; i++) {
            const d = length / steps;
            if (part.radius) heading += part.turn / steps;
            x += Math.sin(heading) * d;
            z += Math.cos(heading) * d;
            out.push({ x, z, heading });
        }
    }
    return out;
}

// Rides `points` through WorldCamera.update on a straight ride along +z, flat land. The bike is on the track where
// `onTrack(p)` says (the mark under it), and back on the ride where it is within the carriageway (Game's rule).
// Each frame: the camera, its yaw, the bike, the flags, and the camera's place across the boom from the bike
function ride(mode, points, onTrack, { swing = 1.5, camera = new WorldCamera(new WorldRoute(samplesOf(straight(800, { y: Y, width: WIDTH })), {}), { groundY: () => Y }) } = {}) {
    const rows = [];
    const first = points[0];
    camera.reset(first.heading);
    for (const p of points) {
        const lateral = p.x;
        const input = {
            x: p.x, y: Y, z: p.z, s: Math.max(0, p.z), index: Math.max(0, Math.floor(p.z / 4)), speed: SPEED, yaw: p.heading,
            onRide: Math.abs(lateral) <= WIDTH / 2 + Game.CAMERA_RIDE_M,
            atRide: Math.abs(lateral) <= WIDTH / 2 + Game.CAMERA_TRACK_RIDE_M,
            track: onTrack(p),
            lift: mode.type === 'far' ? 2 : 1, offset: mode.offset, fov: mode.fov, aspect: 16 / 9,
            // (a carving swing as a lean would give: the track drops it)
            swing: { x: swing, look: swing, follow: 0.1, lookFollow: 0.15 }
        };
        const at = camera.update(input, DT);
        const bx = at.x - p.x, bz = at.z - p.z;
        rows.push({
            p, input, on: camera.onTrack, yaw: camera.yaw, x: at.x, y: at.y, z: at.z,
            // (metres to the side of the boom's own line from the point it hangs from: the swing)
            swing: (at.x - camera.anchor.x) * Math.cos(camera.yaw) - (at.z - camera.anchor.z) * Math.sin(camera.yaw),
            // (metres to the side of the line straight back from the bike along its heading, and metres behind it)
            side: bx * Math.cos(p.heading) - bz * Math.sin(p.heading),
            back: -(bx * Math.sin(p.heading) + bz * Math.cos(p.heading))
        });
    }
    return rows;
}

describe('the chase camera on the hidden track', () => {
    // On the ride along +z, then a quarter circle left of 12 m off it onto the track (heading to +x), a straight, a bend
    // of 90 degrees to the right and a straight. The mark is read once the bike is past the ride's verge
    const enter = path({ x: 0, z: 40, heading: 0 }, [
        { length: 40 }, { radius: 12, turn: Math.PI / 2 }, { length: 40 }, { radius: 20, turn: -Math.PI / 2 }, { length: 40 }
    ]);
    const marked = p => p.x > WIDTH / 2 + 1.5;

    test.each(MODES)('$type chase: on the ride the camera reads the ride, and going onto the track it starts again directly behind the bike', mode => {
        const rows = ride(mode, enter, marked);
        const k = rows.findIndex(r => r.on);
        expect(k).toBeGreaterThan(0);
        // (before: the ride's camera, its boom along the ride's heading)
        for (const r of rows.slice(0, k)) expect(r.on).toBe(false);
        expect(Math.abs(rows[k - 1].yaw)).toBeLessThan(0.3);
        // (the frame it goes on: the boom on the bike's own heading, straight back from it at its whole length)
        const r = rows[k];
        expect(r.p.heading).toBeGreaterThan(0.5);
        expect(r.yaw).toBeCloseTo(r.p.heading, 9);
        expect(Math.abs(r.side)).toBeLessThan(1e-6);
        expect(r.back).toBeCloseTo(-mode.offset.z, 6);
        // (and held to the end of the ride)
        for (const q of rows.slice(k)) expect(q.on).toBe(true);
    });

    test.each(MODES)('$type chase: on the track the boom follows the bike from directly behind, with no swing and never past it', mode => {
        const rows = ride(mode, enter, marked);
        const k = rows.findIndex(r => r.on);
        const T = WorldCamera.TUNING;
        const on = rows.slice(k + 1);
        // (no carving swing, 1.5 m of it put in: the camera on the boom's own line, and that line straight back from the
        // bike within what the anchor's spring trails the bike by in a bend)
        for (const r of on) {
            const off = wrap(r.yaw - r.p.heading);
            expect(Math.abs(r.swing)).toBeLessThan(1e-6);
            expect(Math.abs(r.side - Math.sin(off) * -r.back)).toBeLessThan(0.3);
            // (the lag of a critically damped spring at trackRate behind a steady turn, 2 x rate / trackRate, at the
            // tightest turn of the way: the quarter circle of 12 m into the track)
            expect(Math.abs(off)).toBeLessThan(2 * (SPEED / 12) / T.trackRate + 0.01);
        }
        // (in the bend to the right the boom trails to the left of the bike's heading, and on the straight after it
        // closes up without passing it: never past directly behind)
        const bendEnd = Math.round((40 + 12 * Math.PI / 2 + 40 + 20 * Math.PI / 2) / (SPEED * DT));
        const after = rows.slice(bendEnd);
        for (const r of after) expect(wrap(r.yaw - r.p.heading)).toBeGreaterThan(-1e-3);
        // (and settles directly behind: within a hundredth of a radian a second after the bend)
        const settled = after.slice(60);
        expect(settled.length).toBeGreaterThan(30);
        for (const r of settled) {
            expect(Math.abs(wrap(r.yaw - r.p.heading))).toBeLessThan(0.01);
            expect(Math.abs(r.side)).toBeLessThan(0.1);
        }
        // (no jump: the camera moves no more than the bike and a little a frame)
        for (let i = k + 1; i < rows.length; i++) expect(Math.hypot(rows[i].x - rows[i - 1].x, rows[i].z - rows[i - 1].z)).toBeLessThan(SPEED * DT + 0.25);
    });

    test('a frame where the mark is not read (the land beside the track, a gap between pieces) does not drop it', () => {
        let n = 0;
        const rows = ride(MODES[1], enter, p => marked(p) && !(n++ > 400 && n < 430));
        const k = rows.findIndex(r => r.on);
        for (const r of rows.slice(k)) expect(r.on).toBe(true);
    });

    // From up the track (heading to -x toward the ride), a quarter circle right of 12 m onto the ride (heading along +z)
    // and on along it
    const leave = path({ x: 60, z: 100, heading: -Math.PI / 2 }, [{ length: 46 }, { radius: 12, turn: Math.PI / 2 }, { length: 60 }]);

    test.each(MODES)('$type chase: back on the ride the camera eases to the ride\'s heading, with no snap and not past it', mode => {
        const rows = ride(mode, leave, marked);
        expect(rows[0].on).toBe(true);
        const k = rows.findIndex(r => !r.on);
        expect(k).toBeGreaterThan(0);
        // (it ends where the bike is on the carriageway: Game's atRide)
        expect(rows[k].input.atRide).toBe(true);
        expect(rows[k - 1].input.atRide).toBe(false);
        for (const r of rows.slice(k)) expect(r.on).toBe(false);
        // (the boom comes round from the bike's heading to the ride's: from the right of it, never past it, no step)
        for (let i = k; i < rows.length; i++) {
            expect(rows[i].yaw).toBeLessThan(0.01);
            expect(Math.abs(rows[i].yaw - rows[i - 1].yaw)).toBeLessThan(0.04);
            expect(Math.hypot(rows[i].x - rows[i - 1].x, rows[i].z - rows[i - 1].z)).toBeLessThan(SPEED * DT + 0.25);
        }
        // (and the ride's camera holds once more: the boom along the ride two seconds on)
        for (const r of rows.slice(k + 120)) expect(Math.abs(r.yaw)).toBeLessThan(0.02);
    });

    test('a restart puts the camera back on the ride\'s rule', () => {
        const camera = new WorldCamera(new WorldRoute(samplesOf(straight(800, { y: Y, width: WIDTH })), {}), { groundY: () => Y });
        ride(MODES[0], enter, marked, { camera });
        expect(camera.onTrack).toBe(true);
        camera.reset(0);
        expect(camera.onTrack).toBe(false);
    });
});

describe('Game tells the camera when the bike is on the track and back on the ride', () => {
    const input = (kind, lateral, y = Y) => {
        const g = Object.create(Game.prototype);
        Object.assign(g, {
            vehicle: { speed: 10, maxSpeed: 60, leanAngle: 0, yawAngle: 0.4, worldSurfaceKind: kind, routeS: 50, projection: { index: 12, s: 50, lateral, width: WIDTH, y: Y } },
            environment: { route: { toUnits: s => s / 4 } },
            cameraOffset: { x: 0, y: 3, z: -6 }, cameraLateralOffset: 0, cameraLerpFactor: 0.1, camera: { aspect: 16 / 9 }
        });
        return g.worldCameraInput({ x: lateral, y, z: 50 }, { type: 'near' }, 0.1);
    };

    test('the track is a surface class the world\'s data marks: worn and gravel, not asphalt or cobbles', () => {
        expect(Object.keys(WorldSurfaces.CLASSES).sort()).toEqual(['gravel', 'worn']);
        expect(input('gravel', 9).track).toBe(true);
        expect(input('worn', 9).track).toBe(true);
        expect(input('asphalt', 9).track).toBe(false);
        expect(input('cobbles', 9).track).toBe(false);
    });

    test('back on the ride is on its carriageway, within a metre of its edge, at its level', () => {
        expect(input('asphalt', 0).atRide).toBe(true);
        expect(input('asphalt', WIDTH / 2 + 0.9).atRide).toBe(true);
        expect(input('asphalt', WIDTH / 2 + 1.5).atRide).toBe(false);
        // (the track climbs over the gallery it leaves: over the ride in plan, but not at its level)
        expect(input('asphalt', 0, Y + 6).atRide).toBe(false);
        expect(input('asphalt', 0, Y + 6).onRide).toBe(true);
    });
});
