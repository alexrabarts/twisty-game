/**
 * @jest-environment node
 */
// The hill ride (js/hill/): opened by its address key alone (RideMode, js/ridemode.js), down a cobbled village lane
// (HillLane) on the game's own bike with a delivery bicycle's numbers (HillVehicle) and the boy's state on top
// (HillBicycle), the boy drawn on it (HillRider, assets/hill/bicycle.glb), to a brass band (HillMusic). The physics and
// the lane run here as the page runs them; the pose is the real model's.
import { describe, test, expect } from '@jest/globals';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canvasStub, loadGame, loadScript, realThree } from '../helpers/load-game.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const THREE = realThree();
const game = loadGame(THREE);
const { Vehicle, WorldPhysics, CHARACTERS } = game;
const RideMode = new Function(`${loadScript('ridemode.js')}\nreturn RideMode;`)();
const { HillLane, HillVehicle, HillBicycle, HillMusic, HillRide, HillProps, HillScene, HillTextures } = new Function('THREE', 'Vehicle', 'WorldPhysics', 'CHARACTERS',
    `${['lane', 'pushbike', 'bicycle', 'music', 'ride', 'props', 'textures', 'scene'].map(n => loadScript(`hill/${n}.js`)).join('\n')}\nreturn { HillLane, HillVehicle, HillBicycle, HillMusic, HillRide, HillProps, HillScene, HillTextures };`
)(THREE, Vehicle, WorldPhysics, CHARACTERS);

const DT = 1 / 120;
const quiet = { pedal: 0, brake: 0, steer: 0 };
// A flat lane: the same lane with no fall and no bend
const flat = () => new HillLane({ ...HillLane.RULE, grade: [[0, -1e-9], [1, -1e-9]], heading: [[0, 0], [1, 0]], sharpRight: HillLane.RULE.sharpRight });
const ride = (bike, input, seconds) => {
    for (let t = 0; t < seconds; t += DT) bike.step(DT, input);
};
// A simple autopilot: steers for a point ahead on the lane's centre (the lean it needs for the turn there, as the
// steering's lean rate gives it) and brakes to `most` m/s, or to `bend` m/s for `before` m ahead of a tight turn
function pilot(bike, { most = Infinity, bend = Infinity, before = 0 } = {}) {
    const lane = bike.lane, v = bike.speed;
    const ahead = lane.sample(bike.s + 4 + v * 0.6);
    const at = bike.vehicle.position;
    const want = Math.atan2(ahead.x - at.x, ahead.z - at.z);
    let err = want - bike.yaw;
    err = Math.atan2(Math.sin(err), Math.cos(err));
    const turn = 2.2 * err * Math.max(1, v);
    const lean = -Math.atan(Math.max(0, v) * Math.max(-3, Math.min(3, turn / Math.max(1, v))) / 9.81);
    const steer = Math.max(-1, Math.min(1, (bike.lean - lean) * 5));
    let limit = most;
    for (let d = 0; d <= before; d += 2) if (Math.abs(lane.radiusAt(bike.s + d)) < 30) limit = Math.min(limit, bend);
    return { pedal: 0, brake: v > limit ? 1 : 0, steer };
}

describe('the address', () => {
    test('its key opens the hill ride at once, before any other mode, and nothing else changes', () => {
        const key = RideMode.HILL_KEY;
        expect(RideMode.resolve(`?${key}`)).toEqual({ kind: 'hill', world: null, direct: true });
        expect(RideMode.resolve(`?world=tremola&${key}`)).toEqual({ kind: 'hill', world: null, direct: true });
        expect(RideMode.resolve('?legs')).toEqual({ kind: 'world', world: 'tremola', direct: false });
        expect(RideMode.resolve('')).toEqual({ kind: 'world', world: 'tremola', direct: false });
    });

    test('the key is written in js/ridemode.js and nowhere else in the game, the tools or the assets', () => {
        const key = RideMode.HILL_KEY.toLowerCase();
        const found = [];
        const walk = dir => {
            for (const name of readdirSync(dir)) {
                const path = join(dir, name);
                const where = relative(root, path);
                if (name.toLowerCase().includes(key)) found.push(where);
                if (statSync(path).isDirectory()) walk(path);
                else if (/\.(js|mjs|py|html|css|json)$/.test(name) && readFileSync(path, 'utf8').toLowerCase().includes(key)) found.push(where);
            }
        };
        for (const dir of ['js', 'tools', 'assets']) walk(join(root, dir));
        if (readFileSync(join(root, 'index.html'), 'utf8').toLowerCase().includes(key)) found.push('index.html');
        expect(found).toEqual(['js/ridemode.js']);
    });
});

describe('the lane', () => {
    const lane = new HillLane();

    test('is the same on every load', () => {
        const again = new HillLane();
        expect(again.points).toEqual(lane.points);
        expect(again.cottages).toEqual(lane.cottages);
        expect(again.walls).toEqual(lane.walls);
    });

    test('the course: a gentle right-hander from the start onto the main straight, a left curve, a fast steep part, a sharp right, a last gentle left', () => {
        const r = lane.rule, H = r.heading;
        const grades = lane.points.map(p => p.grade);
        expect(Math.max(...grades)).toBeLessThan(0);
        expect(Math.min(...grades)).toBeLessThan(-0.2);
        expect(Math.min(...grades)).toBeGreaterThan(-0.27);
        expect(r.lengthM).toBeGreaterThan(550);
        expect(lane.sample(r.startM).y - lane.sample(r.lengthM).y).toBeGreaterThan(60);
        const straight = (from, to) => {
            for (let s = from; s <= to; s++) expect(Math.abs(lane.radiusAt(s))).toBeGreaterThan(1000);
        };
        // A steep straight from the start, as the opening frame has it, then the right-hander onto the main straight
        straight(0, H[1][0] - 1);
        for (let s = r.startM + 10; s <= r.startM + 25; s++) expect(lane.sample(s).grade).toBeLessThan(-0.15);
        const right = lane.sample(r.mainStraight.fromS).heading - lane.sample(r.startM).heading;
        expect(right).toBeLessThan(-0.45);
        expect(right).toBeGreaterThan(-0.8);
        // (at the foot of the steep start, as the opening frame has it: no tighter than 25 m)
        for (let s = H[1][0]; s <= H[2][0]; s++) expect(Math.abs(lane.radiusAt(s))).toBeGreaterThan(25);
        straight(r.mainStraight.fromS, r.mainStraight.toS);
        straight(H[4][0] + 2, r.sharpRight.fromS - 2);
        // The left curve between them: over 40 m, its least radius 50 to 65 m (tightened by the owner from 80 m)
        let left = 0, leastLeft = Infinity;
        for (let s = H[3][0]; s <= H[4][0]; s++) {
            const radius = lane.radiusAt(s);
            if (radius > 0) {
                left++;
                leastLeft = Math.min(leastLeft, radius);
            }
        }
        expect(left).toBeGreaterThan(40);
        expect(leastLeft).toBeGreaterThan(50);
        expect(leastLeft).toBeLessThan(65);
        // The sharp right: its tightest radius as the rule gives it, and it turns right (the radius is negative)
        const { fromS, toS, leastRadiusM } = r.sharpRight;
        let least = Infinity;
        for (let s = fromS; s <= toS; s += 0.25) {
            const radius = lane.radiusAt(s);
            expect(radius).toBeLessThan(0);
            least = Math.min(least, Math.abs(radius));
        }
        expect(least).toBeGreaterThanOrEqual(leastRadiusM[0]);
        expect(least).toBeLessThanOrEqual(leastRadiusM[1]);
        // The last curve is gentle and to the left, and the camera holds at its start
        for (let s = H[7][0] + 10; s <= H[8][0] - 5; s += 5) expect(lane.radiusAt(s)).toBeGreaterThan(60);
        expect(Math.abs(r.end.s - H[7][0])).toBeLessThan(10);
    });

    test('one low sun for the whole ride: ahead down the lane from the top and down the main straight, so the climb is lit from behind and the cobbles glint ahead of the chase camera', () => {
        const sun = HillRide.sunDirection(lane), L = HillRide.LIGHT;
        const flat = Math.hypot(sun.x, sun.z);
        expect(Math.asin(sun.y) * 180 / Math.PI).toBeCloseTo(L.elevationDeg, 6);
        expect(L.elevationDeg).toBeLessThan(15);
        for (const s of [30, (lane.rule.mainStraight.fromS + lane.rule.mainStraight.toS) / 2]) {
            const p = lane.sample(s);
            expect((sun.x * p.alongX + sun.z * p.alongZ) / flat).toBeGreaterThan(Math.cos(35 * Math.PI / 180));
        }
        // No second light for the climb, and wet cobbles all the way: smoother and darker than dry ones
        expect(HillRide.CLIMB_LIGHT).toBeUndefined();
        expect(L.cobbleRough).toBeLessThan(0.5);
        expect(L.cobbleTone).toBeLessThan(1);
    });

    test('a terrace stands on each side all the way down, end to end without overlapping, each side its own', () => {
        for (const side of [1, -1]) {
            const row = lane.cottages.filter(c => c.side === side);
            // (fewer on the right, where the green and the view break the row)
            expect(row.length).toBeGreaterThan(25);
            // Low walls stand only for short stretches
            for (const w of lane.walls.filter(g => g.side === side && g.kind === 'wall' && !g.upM)) expect(w.to - w.from).toBeLessThanOrEqual(3.01);
            // The left from the top; the right after the top wall
            expect(row[0].from).toBeLessThanOrEqual(side > 0 ? lane.rule.startM - 10 : lane.rule.topWallToS + 3);
            expect(row[row.length - 1].to).toBeGreaterThan(lane.rule.lengthM - 12);
            for (let i = 1; i < row.length; i++) expect(row[i].from).toBeGreaterThanOrEqual(row[i - 1].to - 1e-9);
            // Its gaps are where its low walls run, or a side road's mouth
            const gaps = [...lane.walls.filter(w => w.side === side), ...lane.sideRoads.filter(m => m.side === side)];
            for (let i = 1; i < row.length; i++) {
                for (let s = row[i - 1].to + 0.05; s < row[i].from - 0.05; s += 0.25) expect([side, s, gaps.some(w => w.from <= s && s <= w.to)]).toEqual([side, s, true]);
            }
            for (const c of row) {
                expect(c.foot).toBeLessThan(Math.min(lane.sample(c.from).y, lane.sample(c.to).y));
                // (a lean-to's roof is low and shallow)
                expect(c.ridge).toBeGreaterThan(c.eaves + (c.kind === 'leanto' ? 1 : 2));
            }
        }
        // No two neighbours across the lane or along it alike in every finish
        const key = c => [c.wall, c.roof, c.storeys, c.gable, c.front, c.porch, c.doorColour].join();
        const left = lane.cottages.filter(c => c.side === 1).map(key), right = lane.cottages.filter(c => c.side === -1).map(key);
        for (const row of [left, right]) for (let i = 1; i < row.length; i++) expect(row[i]).not.toBe(row[i - 1]);
        expect(left.slice(0, 20)).not.toEqual(right.slice(0, 20));
        // Not all terraces: semi-detached pairs, detached cottages in gardens, shops, a pub, and the church set back
        const kinds = new Set(lane.cottages.map(c => c.kind));
        for (const k of ['terrace', 'semi', 'detached', 'shop', 'pub']) expect(kinds.has(k)).toBe(true);
        expect(lane.walls.filter(w => w.kind === 'garden').length).toBeGreaterThan(10);
        expect(lane.walls.some(w => w.gate)).toBe(true);
        expect(lane.church).toBeTruthy();
    });

    test('no cottage stands on the lane: every corner of every one is clear of the cobbles and its flags', () => {
        const near = (x, z) => {
            let best = Infinity;
            for (const p of lane.points) best = Math.min(best, Math.hypot(x - p.x, z - p.z));
            return best;
        };
        const clear = lane.rule.halfWidthM + lane.rule.flagsM * 0.75;
        for (const c of lane.cottages) {
            for (const along of [-c.hw, 0, c.hw]) {
                for (const out of [-c.hd, c.hd]) {
                    const x = c.x + c.alongX * along + c.outX * out, z = c.z + c.alongZ * along + c.outZ * out;
                    expect(near(x, z)).toBeGreaterThan(clear);
                }
            }
        }
    });

    test('a line of sight through a cottage is blocked, and one along the lane is not', () => {
        const c = lane.cottages.find(h => h.side === 1 && h.mid > 60);
        const through = [{ x: c.x - c.outX * 10, y: c.floor + 2, z: c.z - c.outZ * 10 }, { x: c.x + c.outX * 10, y: c.floor + 2, z: c.z + c.outZ * 10 }];
        expect(lane.blocks(...through)).toBe(true);
        const a = lane.at(60, 0, 1.5, {}), b = lane.at(80, 0, 1.5, {});
        expect(lane.blocks(a, b)).toBe(false);
        // Over the roofs is clear
        const over = through.map(p => ({ ...p, y: c.ridge + 3 }));
        expect(lane.blocks(...over)).toBe(false);
    });

    test('its cobbles are one height field: domes of their own sizes and heights, deep mortar between, no repeat in a run of tiles', () => {
        const C = HillLane.COBBLES;
        let most = 0, sum = 0, zero = 0, n = 0;
        for (let s = 0; s < 6; s += 0.011) {
            for (let a = -2.7; a < 2.7; a += 0.013) {
                const h = lane.cobble(s, a);
                expect(h).toBeGreaterThanOrEqual(0);
                expect(h).toBeLessThanOrEqual(C.upM + 1e-12);
                most = Math.max(most, h);
                sum += h;
                if (h === 0) zero++;
                n++;
            }
        }
        expect(most).toBeGreaterThan(C.upM * 0.9);
        // Mortar between the stones: a good share of the surface is at the bottom
        expect(zero / n).toBeGreaterThan(0.08);
        expect(zero / n).toBeLessThan(0.6);
        // The tiles are laid four ways: in any eight in a row at least three ways are used
        const ways = new Set();
        for (let k = 0; k < 8; k++) ways.add(HillLane.tileFlip(k));
        expect(ways.size).toBeGreaterThanOrEqual(3);
        // Off the lane there are no cobbles
        expect(lane.cobble(10, lane.rule.halfWidthM + 0.1)).toBe(0);
    });
});

describe('the side roads', () => {
    const lane = new HillLane();

    test('four to six, on both sides, none in the sharp right or the last left, a mix of kinds', () => {
        const r = lane.rule;
        expect(lane.sideRoads.length).toBeGreaterThanOrEqual(4);
        expect(lane.sideRoads.length).toBeLessThanOrEqual(6);
        expect(new Set(lane.sideRoads.map(m => m.side)).size).toBe(2);
        expect(new Set(lane.sideRoads.map(m => m.kind))).toEqual(new Set(['cobbled', 'gravel', 'steps']));
        for (const m of lane.sideRoads) {
            expect(m.to < r.sharpRight.fromS || m.from > r.sharpRight.toS).toBe(true);
            expect(m.from).toBeLessThan(r.heading[6][0]);
            expect(m.houses.length + m.walls.length).toBeGreaterThan(2);
            // No cottage of the lane stands in its mouth
            for (const c of lane.cottages) if (c.side === m.side) expect(c.to <= m.from + 1e-6 || c.from >= m.to - 1e-6).toBe(true);
        }
    });

    test('every mouth meets the lane with no step, and the surface eases on smoothly', () => {
        for (const m of lane.sideRoads) {
            for (let w = -m.wide / 2; w <= m.wide / 2 + 1e-6; w += 0.25) {
                expect(Math.abs(lane.roadY(m, 0, w) - lane.sample(m.s + w).y)).toBeLessThan(0.005);
                for (let d = 0; d < HillLane.SIDE.mouthM + 1; d += 0.1) expect(Math.abs(lane.roadY(m, d + 0.1, w) - lane.roadY(m, d, w))).toBeLessThan(m.kind === 'steps' && d > lane.rule.flagsM ? 0.16 : 0.05);
            }
        }
    });

    test('they never cross the course or each other', () => {
        const r = lane.rule;
        for (const m of lane.sideRoads) {
            for (const p of m.points) {
                if (p.d < 0.5) continue;
                for (const w of [-m.wide / 2, 0, m.wide / 2]) {
                    const at = lane.project(p.x + p.crossX * w, p.z + p.crossZ * w, m.s, {});
                    expect(Math.abs(at.across)).toBeGreaterThan(r.halfWidthM);
                }
            }
            for (const o of lane.sideRoads) {
                if (o === m) continue;
                let least = Infinity;
                for (const p of m.points) for (const q of o.points) least = Math.min(least, Math.hypot(p.x - q.x, p.z - q.z));
                expect(least).toBeGreaterThan((m.wide + o.wide) / 2 + 1);
            }
        }
    });

    test('ridden in, the bicycle stops at what closes it, and the ending never fires from a side road', () => {
        for (const m of lane.sideRoads.filter(m => m.ride > 0)) {
            const bike = new HillBicycle(lane);
            bike.reset(m.s, 0);
            const p = lane.roadPoint(m, 3), v = bike.vehicle;
            v.position.set(p.x, lane.roadY(m, 3, 0), p.z);
            v.yawAngle = Math.atan2(p.dirX, p.dirZ);
            v.footDown = false;
            bike.place();
            let most = 0;
            const ride = Object.assign(Object.create(HillRide.prototype), { lane, bike, ending: null });
            for (let t = 0; t < 5; t += DT) {
                if (!v.crashed && t < 1) v.speed = 4;
                bike.step(DT, quiet);
                const at = lane.sideAt(v.position.x, v.position.z, {});
                if (at && at.road === m) most = Math.max(most, at.d);
                expect(ride.updateEnding(DT)).toBe(null);
            }
            expect(most).toBeGreaterThan(m.ride - 1.5);
            expect(most).toBeLessThan(m.ride + 0.05);
        }
    });
});

describe("the bicycle: the game's own bike with a delivery bicycle's numbers", () => {
    test("steered left at speed it leans left and turns left, through the vehicle's own lean path", () => {
        const bike = new HillBicycle(flat());
        bike.reset(20);
        bike.vehicle.speed = 7;
        const yaw = bike.yaw;
        ride(bike, { pedal: 0.4, brake: 0, steer: 1 }, 0.8);
        // The vehicle's sign: a positive lean is to the right, a turn to the left raises the yaw
        expect(bike.lean).toBeLessThan(-0.1);
        expect(bike.yaw - yaw).toBeGreaterThan(0.1);
        expect(bike.crashed).toBe(false);
        // And right, the other way
        const other = new HillBicycle(flat());
        other.reset(20);
        other.vehicle.speed = 7;
        ride(other, { pedal: 0.4, brake: 0, steer: -1 }, 0.8);
        expect(other.lean).toBeGreaterThan(0.1);
        expect(other.yaw).toBeLessThan(0);
    });

    test("its lean is slower than a motorbike's, and at 7 m/s it turns as a bicycle does", () => {
        const rate = (v) => {
            v.speed = 7;
            for (let t = 0; t < 0.25; t += DT) {
                v.speed = 7;
                v.update(DT, 1, 0.3, 0, 0);
            }
            return Math.abs(v.leanAngle) / 0.25;
        };
        const plane = { physics: WorldPhysics, route: { unitCount: 0, fromUnits: u => u, project: () => ({ index: -1 }), sample: () => ({ grade: 0, flags: {} }) } };
        const motorbike = new Vehicle(new THREE.Scene(), null, CHARACTERS[0], undefined, { model: false });
        motorbike.environment = plane;
        const bicycle = new HillVehicle();
        bicycle.surface.grade = 0;
        const bikeRate = rate(bicycle), motoRate = rate(motorbike);
        expect(bikeRate).toBeLessThan(motoRate * 0.95);
        // Held hard over at 7 m/s: the tightest circle the grip on cobbles gives a bicycle
        const held = new HillVehicle();
        for (let t = 0; t < 3; t += DT) {
            held.speed = 7;
            held.update(DT, 1, 0.3, 0, 0);
        }
        const radius = 49 / (9.81 * Math.tan(Math.abs(held.leanAngle)));
        expect(radius).toBeGreaterThan(5);
        expect(radius).toBeLessThan(15);
        console.log(`hill bicycle: lean rate ${bikeRate.toFixed(2)} rad/s against a motorbike's ${motoRate.toFixed(2)}; held over at 7 m/s, lean ${(Math.abs(held.leanAngle) * 180 / Math.PI).toFixed(1)} deg, radius ${radius.toFixed(1)} m`);
    });

    test('at a crawl the bars turn it hard over with little lean; at speed the bars stay near straight and the lean turns it; no step between', () => {
        const hold = (speed, seconds = 3) => {
            const v = new HillVehicle();
            v.surface.grade = 0;
            let yaw = v.yawAngle, curve = 0;
            for (let t = 0; t < seconds; t += DT) {
                v.speed = speed;
                v.footDown = false;
                v.update(DT, 1, 0.3, 0, 0);
                curve = Math.abs(v.yawAngle - yaw) / DT / speed;
                yaw = v.yawAngle;
            }
            return { bars: Math.abs(v.barsDrawn()) * 180 / Math.PI, lean: Math.abs(v.leanAngle) * 180 / Math.PI, radius: 1 / curve };
        };
        const crawl = hold(0.8), quick = hold(7);
        expect(crawl.bars).toBeGreaterThan(28);
        expect(crawl.lean).toBeLessThan(8);
        expect(crawl.radius).toBeLessThan(2.5);
        expect(quick.bars).toBeLessThan(9);
        expect(quick.lean).toBeGreaterThan(25);
        // Speed swept from 0.3 to 7 m/s under full steer: the bars, the lean and the path's curve change smoothly
        const v = new HillVehicle();
        v.surface.grade = 0;
        let last = null, yaw = v.yawAngle;
        const jumps = { bars: 0, lean: 0, curve: 0 };
        for (let t = 0; t < 8; t += DT) {
            v.speed = 0.3 + 6.7 * t / 8;
            v.footDown = false;
            v.update(DT, 1, 0.3, 0, 0);
            const now = { bars: v.barsDrawn(), lean: v.leanAngle, curve: (v.yawAngle - yaw) / DT / v.speed };
            yaw = v.yawAngle;
            if (last && t > 0.5) for (const k of Object.keys(jumps)) jumps[k] = Math.max(jumps[k], Math.abs(now[k] - last[k]));
            last = now;
        }
        expect(jumps.bars).toBeLessThan(0.01);
        expect(jumps.lean).toBeLessThan(0.01);
        expect(jumps.curve).toBeLessThan(0.01);
        console.log(`hill steering: at 0.8 m/s bars ${crawl.bars.toFixed(1)} deg, lean ${crawl.lean.toFixed(1)} deg, radius ${crawl.radius.toFixed(2)} m; at 7 m/s bars ${quick.bars.toFixed(1)} deg, lean ${quick.lean.toFixed(1)} deg, radius ${quick.radius.toFixed(1)} m; largest step a frame: bars ${jumps.bars.toFixed(4)} rad, lean ${jumps.lean.toFixed(4)} rad, curve ${jumps.curve.toFixed(4)} 1/m`);
    });

    test('stood at the top it rolls off on the fall alone, the legs come out at speed, and the autopilot takes it to the last curve', () => {
        const bike = new HillBicycle(new HillLane());
        const r = bike.rule;
        expect(bike.s).toBe(bike.lane.rule.startM);
        expect(bike.footDown).toBe(true);
        let outAt = null, top = 0, crashes = 0, cranks = 0, straightTop = 0;
        for (let t = 0; t < 160 && bike.s < bike.lane.rule.end.stopS + 12; t += DT) {
            const input = pilot(bike, { bend: 8, before: 60 });
            // A push off from the stand, then nothing but the bars and the brakes
            if (t < 1.5) input.pedal = 1;
            bike.step(DT, input);
            if (bike.crashed) crashes++;
            top = Math.max(top, bike.speed);
            if (bike.s > bike.lane.rule.heading[4][0] && bike.s < bike.lane.rule.sharpRight.fromS) straightTop = Math.max(straightTop, bike.speed);
            cranks = Math.max(cranks, bike.crank);
            if (outAt === null && bike.legs >= 1) outAt = { s: bike.s, speed: bike.speed };
        }
        expect(crashes).toBe(0);
        expect(bike.s).toBeGreaterThanOrEqual(bike.lane.rule.end.stopS + 12);
        expect(outAt).not.toBeNull();
        expect(outAt.speed).toBeGreaterThan(r.legsOutMs);
        expect(outAt.s).toBeLessThan(160);
        // Real pace at the bottom of the straight, nothing touched but the bars
        expect(straightTop).toBeGreaterThan(18.5);
        expect(straightTop).toBeLessThan(22.5);
    });

    test('the sharp right cannot be taken at full speed: he runs wide into the house fronts, or falls', () => {
        const bike = new HillBicycle(new HillLane());
        bike.reset(bike.lane.rule.sharpRight.fromS - 35);
        bike.vehicle.speed = 19;
        let trouble = 0;
        for (let t = 0; t < 8 && bike.s < bike.lane.rule.sharpRight.toS + 12; t += DT) {
            bike.step(DT, pilot(bike));
            if (bike.crashed || bike.vehicle.brushNew) trouble++;
            bike.vehicle.brushNew = false;
        }
        expect(trouble).toBeGreaterThan(0);
    });

    test('a stop puts a foot down; pedalling off lifts it', () => {
        const bike = new HillBicycle(flat());
        bike.reset(20);
        ride(bike, { pedal: 0, brake: 1, steer: 0 }, 1);
        expect(bike.footDown).toBe(true);
        ride(bike, { pedal: 1, brake: 0, steer: 0 }, 1.5);
        expect(bike.speed).toBeGreaterThan(1);
        expect(bike.footDown).toBe(false);
        ride(bike, { pedal: 0, brake: 1, steer: 0 }, 3);
        expect(bike.footDown).toBe(true);
    });

    test('pedalled on the flat it reaches a pace under the most his feet can turn, and no faster', () => {
        const bike = new HillBicycle(flat());
        bike.reset(10);
        let cadence = 0;
        for (let t = 0; t < 30; t += DT) {
            bike.step(DT, { pedal: 1, brake: 0, steer: 0 });
            cadence = Math.max(cadence, bike.cadenceRpm);
            if (bike.s > 400) bike.reset(10);
        }
        expect(bike.speed).toBeGreaterThan(3);
        expect(bike.speed).toBeLessThan(bike.pedalMostMs);
        expect(cadence).toBeLessThan(HillVehicle.DATA.cadenceMostRpm);
    });

    test('the rod brakes slow it weakly: about their own pull with the drag added', () => {
        const bike = new HillBicycle(flat());
        bike.reset(20);
        bike.vehicle.speed = 8;
        bike.step(DT, { pedal: 0, brake: 1, steer: 0 });
        const decel = (8 - bike.speed) / DT;
        expect(decel).toBeGreaterThan(HillVehicle.DATA.brakeMs2);
        expect(decel).toBeLessThan(HillVehicle.DATA.brakeMs2 + 1.2);
    });

    test('the legs stay out while it is too fast for his feet, and come in once it slows', () => {
        const bike = new HillBicycle(flat());
        bike.reset(20);
        bike.vehicle.speed = 20;
        bike.legsOut = true;
        bike.legs = 1;
        ride(bike, { pedal: 1, brake: 0, steer: 0 }, 0.2);
        expect(bike.legsOut).toBe(true);
        let back = null;
        for (let t = 0; t < 20 && back === null; t += DT) {
            bike.step(DT, { pedal: 0, brake: 1, steer: 0 });
            if (!bike.legsOut) back = bike.speed;
        }
        expect(back).toBeLessThan(bike.rule.legsInMs);
    });

    test.each([['from a standstill on the flat', 0, false], ['at walking pace on the flat', 1.5, false], ['at walking pace on the hill', 1.5, true]])(
        'a wheelie is reachable %s, by a hard push and the wheelie key', (_, speed, hill) => {
            const bike = new HillBicycle(hill ? new HillLane() : flat());
            bike.reset(hill ? 70 : 20);
            bike.vehicle.speed = speed;
            bike.vehicle.footDown = false;
            let most = 0;
            for (let t = 0; t < 1.2; t += DT) {
                bike.step(DT, { pedal: 1, brake: 0, steer: 0, wheelie: t < 0.1 ? 1 : 0 });
                most = Math.max(most, bike.wheelie);
            }
            expect(most).toBeGreaterThan(0.25);
        });

    test('held on full push the front goes over backwards: the fall, then stood up again with a foot down', () => {
        const bike = new HillBicycle(flat());
        bike.reset(20);
        bike.vehicle.footDown = false;
        let fell = false;
        for (let t = 0; t < 12 && !fell; t += DT) {
            // Held at a crawl, as up a slope: the push keeps all its lift
            bike.vehicle.speed = Math.min(bike.vehicle.speed, 1);
            bike.step(DT, { pedal: 1, brake: 0, steer: 0, wheelie: 1 });
            fell = bike.crashed;
        }
        expect(fell).toBe(true);
        expect(bike.vehicle.crashWhy).toBe('flip');
        ride(bike, quiet, bike.rule.downS + 0.2);
        expect(bike.crashed).toBe(false);
        expect(bike.footDown).toBe(true);
    });

    test('steered hard into the kerb it stays on the lane, against the kerb or down', () => {
        const bike = new HillBicycle(flat());
        bike.reset(20);
        bike.vehicle.speed = 5;
        for (let t = 0; t < 4; t += DT) {
            bike.step(DT, { pedal: 0.5, brake: 0, steer: -1 });
            expect(Math.abs(bike.across)).toBeLessThanOrEqual(bike.lane.rule.halfWidthM);
        }
    });

    test('the cobbles shake it as it rolls, no higher than a stone stands', () => {
        const bike = new HillBicycle(flat());
        bike.reset(20);
        const seen = new Set();
        for (let t = 0; t < 3; t += DT) {
            bike.vehicle.speed = 6;
            bike.step(DT, quiet);
            expect(bike.bounce).toBeGreaterThanOrEqual(0);
            expect(bike.bounce).toBeLessThanOrEqual(HillLane.COBBLES.upM);
            seen.add(Math.round(bike.bounce * 1e4));
        }
        expect(seen.size).toBeGreaterThan(10);
    });
});

describe('the end of the ride', () => {
    const camera = () => {
        const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.25, 5000);
        const at = new THREE.Vector3(), look = new THREE.Vector3();
        HillRide.endView(new HillLane(), at, look);
        cam.position.copy(at);
        cam.lookAt(look);
        cam.updateMatrixWorld();
        return cam;
    };

    test('the stopped camera sees him come into the last curve, then loses him round it, and he stays out of sight', () => {
        const lane = new HillLane();
        const bike = new HillBicycle(lane);
        bike.reset(lane.rule.end.stopS - 26);
        bike.vehicle.speed = 9;
        const cam = camera();
        const end = lane.rule.end;
        let seenFrom = null, lostAt = null, seenAfter = false;
        for (let t = 0; t < 40 && bike.s < lane.rule.lengthM - 14; t += DT) {
            bike.step(DT, pilot(bike, { most: 9 }));
            if (bike.s < end.stopS) continue;
            const seen = HillRide.seen(cam, lane, HillRide.points(lane, bike));
            if (seen && seenFrom === null) seenFrom = bike.s;
            if (!seen && seenFrom !== null && lostAt === null) lostAt = bike.s;
            if (seen && lostAt !== null) seenAfter = true;
        }
        expect(seenFrom).toBeLessThan(end.stopS + 1);
        expect(lostAt - seenFrom).toBeGreaterThan(20);
        expect(lostAt).toBeGreaterThan(lane.rule.end.lookS - 12);
        expect(seenAfter).toBe(false);
    });

    test('the ride ends only once he has been out of sight for a moment: the camera stops, the picture fades, the card shows', () => {
        const lane = new HillLane();
        const cam = camera();
        const bike = new HillBicycle(lane);
        bike.reset(lane.rule.end.stopS - 26);
        bike.vehicle.speed = 9;
        const ride = Object.assign(Object.create(HillRide.prototype), {
            lane, bike, game: { camera: cam }, music: { stop() { this.stopped = true; }, close() { this.closed = true; } }, look: new THREE.Vector3(),
            camTarget: new THREE.Vector3(), endLook: new THREE.Vector3(), ending: null, fade: { style: { opacity: '0' } }, endNote: { style: { display: 'none' } }
        });
        const phases = [];
        for (let t = 0; t < 60; t += DT) {
            bike.step(DT, pilot(bike, { most: 9 }));
            const phase = ride.updateEnding(DT);
            if (phases[phases.length - 1] !== phase) phases.push(phase);
            if (phase === 'done') break;
        }
        expect(phases).toEqual([null, 'stopping', 'watching', 'fading', 'loaf', 'done']);
        expect(ride.music.stopped).toBe(true);
        // The picture came up again out of the dark onto the last picture
        expect(ride.fade.style.opacity).toBe('0');
        expect(ride.loafShown).toBe(true);
        expect(ride.endNote.style.display).toBe('');
    });
});

describe('the opening shot to the chase view', () => {
    test.each(['follow', 'front'])('the camera eases from the opening onto the %s view with no stall or jump in its speed as the view takes over', id => {
        const lane = new HillLane(), bike = new HillBicycle(lane);
        const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 3000);
        const ride = Object.assign(Object.create(HillRide.prototype), {
            lane, bike, game: { camera }, view: HillRide.VIEWS.findIndex(v => v.id === id), look: new THREE.Vector3(), camTarget: new THREE.Vector3(),
            sample: {}, rider: null, hold: { phase: 'hold', t: 0 }, ending: null
        });
        bike.reset(lane.rule.startM, lane.rule.opening.startAcross);
        ride.placeCamera(1);
        const H = HillRide.HOLD, frame = 1 / 60;
        ride.hold = { phase: 'ease', t: 0, from: camera.position.clone(), lookFrom: ride.look.clone(), fovFrom: camera.fov };
        const speeds = [], last = camera.position.clone();
        let endAt = null;
        for (let t = 0; t < H.easeS + 1.5; t += frame) {
            if (ride.hold) {
                ride.hold.t += frame;
                if (ride.hold.t >= H.easeS) ride.hold = null, endAt = speeds.length;
            }
            for (let k = 0; k < 2; k++) bike.step(DT, { pedal: t < H.pushS ? H.push : 0, brake: 0, steer: 0 });
            ride.placeCamera(Math.min(1, frame * 6));
            speeds.push(camera.position.distanceTo(last) / frame);
            last.copy(camera.position);
        }
        expect(bike.speed).toBeGreaterThan(2);
        // Over the handover the camera keeps its speed: no frame under 80 % or over 125 % of the frame before
        const window = speeds.slice(endAt - 15, endAt + 30);
        for (let i = 1; i < window.length; i++) {
            expect(window[i]).toBeGreaterThan(window[i - 1] * 0.8);
            expect(window[i]).toBeLessThan(window[i - 1] * 1.25);
        }
    });
});

describe('the cinematic cameras', () => {
    test('down a whole ride the bicycle is always in frame and in clear view of each camera until the ending, nearly always through the glides between them, and the changes are spaced', () => {
        const lane = new HillLane(), bike = new HillBicycle(lane);
        const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 3000);
        const ride = Object.assign(Object.create(HillRide.prototype), {
            lane, bike, game: { camera }, view: HillRide.VIEWS.findIndex(v => v.id === 'cinema'), look: new THREE.Vector3(), camTarget: new THREE.Vector3(),
            sample: {}, rider: null, hold: null, ending: null
        });
        const frustum = new THREE.Frustum(), m = new THREE.Matrix4(), q = new THREE.Vector3();
        const cuts = [];
        let last = null, frames = 0, out = 0, hidden = 0, glideOut = 0, glideHidden = 0, glideFrames = 0;
        for (let t = 0; t < 200 && bike.s < lane.rule.end.stopS; t += DT) {
            const input = pilot(bike, { bend: 8, before: 60 });
            if (t < 1.5) input.pedal = 1;
            bike.step(DT, input);
            ride.cameraStep(DT);
            ride.placeCamera(1);
            if (ride.cinema !== last) {
                cuts.push(bike.timeS);
                last = ride.cinema;
            }
            frames++;
            camera.updateMatrixWorld();
            frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
            const points = HillRide.bikePoints(bike);
            // (strict on each camera; through a glide from one to the next, counted apart)
            const gliding = !!ride.glide;
            if (!points.every(p => frustum.containsPoint(q.set(p.x, p.y, p.z)))) { if (gliding) glideOut++; else out++; }
            if (points.some(p => lane.blocks(camera.position, p))) { if (gliding) glideHidden++; else hidden++; }
            if (gliding) glideFrames++;
        }
        console.log(`hill cinema: ${cuts.length} cameras over ${frames} frames; out of frame ${out}, hidden ${hidden}; shortest shot ${Math.min(...cuts.slice(1).map((c, i) => c - cuts[i])).toFixed(2)} s; in ${glideFrames} frames of glides, out of frame ${glideOut}, hidden ${glideHidden}`);
        expect(bike.s).toBeGreaterThanOrEqual(lane.rule.end.stopS);
        expect(out).toBe(0);
        expect(hidden).toBe(0);
        for (let i = 1; i < cuts.length; i++) expect(cuts[i] - cuts[i - 1]).toBeGreaterThanOrEqual(HillRide.CUTS.gapS - 1e-9);
        expect(cuts.length).toBeGreaterThan(6);
        // Through the glides he is in frame and in view nearly all the time
        expect(glideOut).toBeLessThan(glideFrames * 0.05 + 1);
        expect(glideHidden).toBeLessThan(glideFrames * 0.1 + 1);
    });
});

describe('the music', () => {
    test('is the Largo theme, its tune opening on the third, the fifth and the fifth of D flat major', () => {
        const { list, lengthS } = HillMusic.events();
        const tune = list.filter(e => e.voice === 'cornet');
        expect(tune.slice(0, 3).map(e => e.midi)).toEqual([65, 68, 68]);
        expect(tune.length).toBe(HillMusic.SCORE.tune.length);
        for (const e of list) {
            expect(e.midi).toBeGreaterThanOrEqual(30);
            expect(e.midi).toBeLessThanOrEqual(80);
            expect(e.at + e.durS).toBeLessThanOrEqual(lengthS);
        }
        expect(new Set(list.map(e => e.voice))).toEqual(new Set(['cornet', 'horn', 'tuba']));
    });
});

describe('the boy on the bicycle', () => {
    const fetch = async url => {
        const bytes = readFileSync(join(root, url));
        return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
    };
    const { SceneAssets, HillRider, HillBoy } = new Function('THREE', 'document', 'console', 'fetch', 'Blob', 'TextDecoder', 'Vehicle',
        `${loadScript('sceneassets.js')}\n${loadScript('hill/rider.js')}\n${loadScript('hill/boymaps.js')}\n${loadScript('hill/boy.js')}\nreturn { SceneAssets, HillRider, HillBoy };`)(THREE, canvasStub(), console, fetch, Blob, TextDecoder, Vehicle);
    const lane = flat();
    const at = new THREE.Vector3();
    const world = (part, out = at) => {
        part.updateWorldMatrix(true, false);
        return out.setFromMatrixPosition(part.matrixWorld);
    };
    let rider;
    // A bicycle rolling at 4 m/s on the flat lane, the cranks at `crank`, the legs at `legs`
    const bike = (crank, legs, footDown = false) => {
        const b = new HillBicycle(lane);
        b.reset(20);
        b.vehicle.speed = footDown ? 0 : 4;
        b.vehicle.footDown = footDown;
        b.crank = crank;
        b.legs = legs;
        return b;
    };

    test('loads the model with every part the pose moves', async () => {
        rider = new HillRider(await SceneAssets.loadModel(HillRider.FILE));
        for (const name of ['wheel_front', 'wheel_rear', 'cranks', 'pedal_l', 'pedal_r', 'thigh_l', 'thigh_r', 'shin_l', 'shin_r', 'foot_l', 'foot_r', 'boy', 'head', 'basket', 'plate']) {
            expect(rider.parts[name]).toBeTruthy();
        }
        // The head hangs on the chest and the chest on the body, so it goes where he goes, in a fall too
        expect(rider.parts.head.parent).toBe(rider.boy.chest);
        expect(rider.boy.chest.parent).toBe(rider.parts.boy);
        // He is one skinned body on the rig: no shape of the model's own hangs on his parts
        expect(rider.boy.mesh.isSkinnedMesh).toBe(true);
        for (const name of HillRider.BODY.concat(['head', 'apron_long', 'apron_hem'])) expect([name, rider.parts[name].children.filter(o => o.isMesh && !o.isSkinnedMesh).length]).toEqual([name, 0]);
        expect(rider.legs.map(l => l.side).sort()).toEqual([-1, 1]);
    });

    // A piece of the boy's body at rest (HillBoy: its points by name), as a box in the frame
    const piece = (name, out = new THREE.Box3()) => {
        const p = rider.boy.mesh.geometry.attributes.position, v = new THREE.Vector3();
        for (const [from, count] of rider.boy.pieces[name].ranges) for (let i = from; i < from + count; i++) out.expandByPoint(v.fromBufferAttribute(p, i));
        return out;
    };

    test('his head has the stills\' proportions: the face about 0.72 as wide as high, the cap about 1.28 as wide as the face; a nose, eyes and ears of its own', () => {
        const face = piece('head'), size = face.getSize(new THREE.Vector3());
        const capSize = piece('cap').getSize(new THREE.Vector3());
        console.log(`hill head: face ${(size.x / size.y).toFixed(2)} as wide as high, cap ${(capSize.x / size.x).toFixed(2)} as wide as the face`);
        expect(size.x / size.y).toBeGreaterThan(0.67);
        expect(size.x / size.y).toBeLessThan(0.77);
        expect(capSize.x / size.x).toBeGreaterThan(1.18);
        expect(capSize.x / size.x).toBeLessThan(1.38);
        // Modelled, not painted: the nose stands out ahead of the cheeks, the eyes sit back in their sockets under the
        // brow, an ear on each side
        const at = (polar, az) => HillBoy.headPoint(polar, az, new THREE.Vector3());
        const F = HillBoy.FACE, up = (y) => Math.acos(y / HillBoy.HEAD.crownM);
        const tip = at(1.83, 0), cheek = at(1.83, 0.55), eye = at(up(F.eyeY), Math.asin(F.eyeX / 0.0735)), brow = at(up(F.eyeY + 0.016), 0.38);
        expect(tip.z - cheek.z * Math.cos(0.55)).toBeGreaterThan(0.015);
        expect(brow.z).toBeGreaterThan(eye.z + 0.005);
        for (const tag of ['l', 'r']) expect(piece(`ear_${tag}`).getCenter(new THREE.Vector3()).x * (tag === 'l' ? 1 : -1)).toBeGreaterThan(size.x / 2 - 0.01);
    });

    test('the basket is willow with a low bentwood handle and no lamp, the weave laid on it in metres', () => {
        // No lamp anywhere on the bicycle (the stills have none)
        expect(rider.parts.headlight).toBeUndefined();
        const willow = [];
        rider.parts.basket.traverse(o => { if (o.isMesh && /^wicker/.test(o.material.name)) willow.push(o); });
        expect(willow.length).toBeGreaterThan(0);
        // The handle: the basket's top is its handle's top, at most 0.25 m over its rim (the loaves' crowns between)
        const box = new THREE.Box3().setFromObject(rider.parts.basket), loaves = new THREE.Box3();
        rider.parts.basket.traverse(o => { if (o.isMesh && o.material.name === 'loaf') loaves.expandByObject(o); });
        expect(box.max.y - loaves.max.y).toBeGreaterThan(0.08);
        expect(box.max.y - loaves.max.y).toBeLessThan(0.2);
        // The weave's UVs: a face's UVs span its size in metres, from the side it faces
        const uv = HillRider.boxUV(new THREE.BoxGeometry(0.5, 0.3, 0.7)).attributes.uv;
        let most = 0;
        for (let i = 0; i < uv.count; i++) most = Math.max(most, Math.abs(uv.getX(i)), Math.abs(uv.getY(i)));
        expect(most).toBeCloseTo(0.35, 6);
    });

    test('a fall throws the loaves out of the basket, coloured as in it after the page decodes its colours; they land on the lane, come to rest, and R puts them back', () => {
        const HillSpill = new Function('THREE', 'HillLane', 'console', `${loadScript('hill/spill.js')}\nreturn HillSpill;`)(THREE, HillLane, console);
        const where = new HillLane();
        const b = new HillBicycle(where);
        b.reset(120);
        b.vehicle.speed = 8;
        rider.update(b, where, 0);
        const spill = new HillSpill(where, rider);
        expect(spill.inBasket.length).toBeGreaterThan(0);
        // The loose loaves wear the basket loaves' own colours: the shared material reads vertex colours
        const loose = spill.loaves[0].mesh;
        expect(loose.material.vertexColors).toBe(true);
        // ...after the page decodes the scene's colours (Graphics.fixColorSpaces, as the ride runs it): the model's
        // colours are linear bytes and the loose copy is marked linear, so neither is decoded and they still match
        const { Graphics } = new Function('THREE', `${loadScript('graphics.js')}\nreturn { Graphics };`)(THREE);
        // The thrown loaves (HillDay) drawn as the basket's own too
        const HillDay = new Function('THREE', 'HillLane', 'HillSpill', 'HillTextures', 'HillScene', 'console', `${loadScript('hill/day.js')}\nreturn HillDay;`)(THREE, HillLane, HillSpill, HillTextures, HillScene, console);
        const day = new HillDay(where);
        const dayGroup = day.build();
        expect(day.wearLoaves(loose.material, spill.crust)).toBe(true);
        const dressed = new THREE.Group();
        dressed.add(rider.group.clone(), spill.group, dayGroup);
        Graphics.prototype.fixColorSpaces.call({ seenTextures: new WeakSet(), seenGeometries: new WeakSet() }, dressed);
        const mean = HillSpill.meanColour(spill.inBasket), own = HillSpill.meanColour([loose]);
        expect(own.r).toBeCloseTo(mean.r, 1);
        expect(own.g).toBeCloseTo(mean.g, 1);
        expect(own.b).toBeCloseTo(mean.b, 1);
        expect(loose.geometry.userData.linearColors).toBe(true);
        const thrown = day.loafMeshes[0];
        expect(thrown.material).toBe(loose.material);
        const flown = HillSpill.meanColour([thrown]);
        expect(flown.r).toBeCloseTo(mean.r, 1);
        expect(flown.g).toBeCloseTo(mean.g, 1);
        expect(flown.b).toBeCloseTo(mean.b, 1);
        spill.step(b, DT);
        expect(spill.spilt).toBe(false);
        b.vehicle.crashed = true;
        spill.step(b, DT);
        expect(spill.spilt).toBe(true);
        expect(spill.inBasket.every(o => !o.visible)).toBe(true);
        for (let t = 0; t < 6; t += DT) spill.step(b, DT);
        const at = {};
        for (const loaf of spill.loaves) {
            expect(loaf.mesh.visible).toBe(true);
            expect(loaf.moving).toBe(false);
            where.project(loaf.x, loaf.z, loaf.s, at);
            expect(Math.abs(at.across)).toBeLessThan(where.rule.halfWidthM + where.rule.flagsM);
            expect(loaf.y).toBeGreaterThanOrEqual(where.sample(at.s).y);
            expect(loaf.y).toBeLessThan(where.sample(at.s).y + 0.3);
            expect(at.s).toBeGreaterThan(120);
        }
        // A second fall with an empty basket throws nothing
        b.vehicle.crashed = false;
        spill.step(b, DT);
        b.vehicle.crashed = true;
        spill.step(b, DT);
        expect(spill.loaves.some(l => l.moving)).toBe(false);
        spill.reset();
        expect(spill.loaves.every(l => !l.mesh.visible)).toBe(true);
        expect(spill.inBasket.every(o => o.visible)).toBe(true);
    });

    test('pedalling, each ankle is on its pedal, the leg keeps its length and nothing goes into the ground', () => {
        const hip = new THREE.Vector3(), knee = new THREE.Vector3(), ankle = new THREE.Vector3(), pedal = new THREE.Vector3();
        for (let k = 0; k < 12; k++) {
            const b = bike(k / 12 * 2 * Math.PI, 0);
            rider.foot = 0;
            rider.update(b, lane, 0);
            for (const leg of rider.legs) {
                world(leg.thigh, hip);
                world(leg.shin, knee);
                world(leg.foot, ankle);
                world(leg.pedalPart, pedal);
                expect(hip.distanceTo(knee)).toBeCloseTo(leg.upper, 4);
                expect(knee.distanceTo(ankle)).toBeCloseTo(leg.lower, 2);
                const want = leg.pedalPart.position.clone().add(new THREE.Vector3().fromArray(HillRider.ANKLE_ON_PEDAL));
                expect(leg.foot.position.distanceTo(want)).toBeLessThan(0.02);
                expect(ankle.y - lane.sample(20).y).toBeGreaterThan(0.08);
            }
        }
    });

    test("in a crash he comes off as a motorbike's rider does, falls clear of the bicycle, and is back on it after the restart", () => {
        const real = new HillBicycle(lane);
        const scene = new THREE.Group();
        scene.add(rider.group);
        real.reset(lane.rule.sharpRight.fromS - 30);
        for (let t = 0; t < 0.5; t += DT) real.step(DT, { pedal: 1, brake: 0, steer: 0 });
        real.vehicle.speed = 12;
        real.vehicle.worldCrash('Too fast for the corner', null, 'grip');
        let most = 0, kinds = new Set();
        const hip = new THREE.Vector3(), seat = new THREE.Vector3();
        for (let t = 0; t < 2; t += DT) {
            real.step(DT, { pedal: 0, brake: 0, steer: 0 });
            rider.update(real, lane, DT);
            if (rider.fallen) {
                kinds.add(real.vehicle.riderFall.kind);
                scene.updateMatrixWorld(true);
                rider.parts.boy.getWorldPosition(hip);
                rider.frame.localToWorld(seat.copy(rider.rest.boy));
                most = Math.max(most, hip.distanceTo(seat));
                expect(hip.y).toBeGreaterThan(lane.sample(real.s).y - 1.5);
            }
        }
        expect([...kinds]).toEqual(['lowside']);
        expect(most).toBeGreaterThan(0.8);
        for (let t = 0; t < 2; t += DT) {
            real.step(DT, { pedal: 0, brake: 0, steer: 0 });
            rider.update(real, lane, DT);
        }
        expect(real.crashed).toBe(false);
        expect(rider.fallen).toBe(null);
        expect(rider.parts.boy.parent).toBe(rider.frame);
        scene.remove(rider.group);
    });

    test('legs out, each leg is straight out to its own side, below the hip and clear of the bicycle and the ground', () => {
        rider.foot = 0;
        rider.update(bike(0, 1), lane, 0);
        const hip = new THREE.Vector3(), ankle = new THREE.Vector3();
        for (const leg of rider.legs) {
            hip.copy(leg.thigh.position);
            ankle.copy(leg.foot.position);
            expect(hip.distanceTo(ankle)).toBeGreaterThan((leg.upper + leg.lower) * HillRider.LEGS_OUT.reach - 0.08);
            expect(Math.sign(ankle.x)).toBe(leg.side);
            expect(Math.abs(ankle.x)).toBeGreaterThan(0.55);
            expect(ankle.y).toBeLessThan(hip.y);
            // About the wheels' hubs, as in the stills, the boot well clear of the cobbles
            expect(ankle.y).toBeGreaterThan(0.25);
        }
    });

    test.each([['right', 1], ['left', -1]])('leaned hard over to the %s with his legs out, the low leg goes back on its pedal and no boot meets the cobbles', (_, way) => {
        const ankle = new THREE.Vector3(), O = HillRider.LEGS_OUT;
        rider.foot = 0;
        rider.tuck = null;
        rider.tucked = null;
        const lean = (deg, seconds) => {
            const b = bike(0, 1);
            b.vehicle.leanAngle = way * deg * Math.PI / 180;
            for (let t = 0; t < seconds; t += DT) rider.update(b, lane, DT);
            return b;
        };
        // Under the angle both legs stay out
        lean(O.tuckRad * 180 / Math.PI - 3, 0.5);
        for (const leg of rider.legs) expect(Math.abs(leg.foot.position.x)).toBeGreaterThan(0.55);
        // Past it, from the lean of the boot's first touch on, the low leg is on its pedal, the high one still out
        for (const deg of [30, 40, 45]) {
            lean(deg, O.tuckS + 0.1);
            for (const leg of rider.legs) {
                world(leg.foot, ankle);
                expect(ankle.y - lane.sample(20).y).toBeGreaterThan(0.03);
                const low = -leg.side * way > 0;
                const pedal = leg.pedalPart.position.clone().add(new THREE.Vector3().fromArray(HillRider.ANKLE_ON_PEDAL));
                if (low) expect(leg.foot.position.distanceTo(pedal)).toBeLessThan(0.02);
                else expect(Math.abs(leg.foot.position.x)).toBeGreaterThan(0.55);
            }
        }
        // Back under the lower angle, the leg goes out again
        lean(O.untuckRad * 180 / Math.PI - 3, O.tuckS + 0.1);
        for (const leg of rider.legs) expect(Math.abs(leg.foot.position.x)).toBeGreaterThan(0.55);
    });

    test('held out over a long run, he brings his feet back now and then and no two poses out are alike; never through the frame or the ground', () => {
        const where = new HillLane();
        const b = new HillBicycle(where);
        b.reset(125);
        b.vehicle.speed = 9;
        const poses = new Set();
        let visits = 0, wasVisiting = false;
        const ankle = new THREE.Vector3();
        for (let t = 0; t < 40; t += DT) {
            b.vehicle.speed = 9;
            b.step(DT, pilot(b));
            if (b.s > 220) b.reset(125), b.vehicle.speed = 9, b.legsOut = true, b.legs = 1;
            if (b.visiting > 0 && !wasVisiting) visits++;
            wasVisiting = b.visiting > 0;
            if (b.legs >= 1) poses.add(JSON.stringify(b.legPose));
            rider.foot = 0;
            rider.update(b, where, DT);
            if (b.legs > 0.5) {
                for (const leg of rider.legs) {
                    // Out to its own side of the frame, over the cobbles under it
                    expect(leg.foot.position.x * leg.side).toBeGreaterThan(0.2);
                    world(leg.foot, ankle);
                    const p = where.project(ankle.x, ankle.z, b.s, {});
                    expect(ankle.y).toBeGreaterThan(where.sample(p.s).y + 0.05);
                }
            }
        }
        expect(visits).toBeGreaterThanOrEqual(3);
        expect(poses.size).toBeGreaterThanOrEqual(visits);
    });

    test.each([['on the flat', false], ['on the steepest grade', true]])('stood with a foot down %s, the foot is on the cobbles at its own place, never under them', (_, steep) => {
        const where = steep ? new HillLane() : lane;
        const b = new HillBicycle(where);
        b.reset(steep ? 200 : 20);
        b.vehicle.footDown = true;
        rider.foot = 1;
        rider.update(b, where, 0);
        const leg = rider.legs.find(l => l.side === Vehicle.LEFT);
        const ankle = world(leg.foot, new THREE.Vector3());
        const p = where.project(ankle.x, ankle.z, b.s, {});
        const ground = where.sample(p.s).y + where.cobble(p.s, p.across);
        expect(ankle.y - ground).toBeGreaterThan(HillRider.ANKLE_ON_PEDAL[1] - 0.03);
        expect(ankle.y - ground).toBeLessThan(HillRider.ANKLE_ON_PEDAL[1] + 0.03);
    });

    test('pushed on foot, the pedals stay on the bicycle\'s crank circle, parked with his side\'s pedal up and forward, clear of his boots; nothing of the bicycle moves with his feet', () => {
        const where = new HillLane();
        const b = new HillBicycle(where);
        b.reset(60);
        b.vehicle.yawAngle += Math.PI;
        b.walking = true;
        for (let t = 0; t < 2; t += DT) b.step(DT, { pedal: 0.6, brake: 0, steer: 0, wheelie: 0 });
        const W = HillRider.WALK, bb = rider.bb, P = rider.parts, frame = rider.frame;
        const bike = ['wheel_front', 'wheel_rear', 'cranks', 'pedal_l', 'pedal_r', 'steer'].filter(n => P[n]);
        // Nothing of the bicycle hangs from his legs
        for (const name of bike) {
            let up = P[name].parent;
            while (up && up !== frame) {
                expect([name, ['foot_l', 'foot_r', 'shin_l', 'shin_r', 'thigh_l', 'thigh_r'].includes(up.name)]).toEqual([name, false]);
                up = up.parent;
            }
        }
        // Each boot stands on its own sole: the boot's leg, its foot and the sole across the ankle at the same place (the
        // boot was once built 9 cm inside it, between the legs, and its sole showed beside it like a plate under the
        // foot), the sole's underside on the ground under the ankle
        for (const tag of ['l', 'r']) {
            const x = rider.rest[`foot_${tag}`].x;
            for (const name of [`boot_${tag}`, `foot_${tag}`, `sole_${tag}`]) expect(Math.abs(piece(name).getCenter(new THREE.Vector3()).x - x)).toBeLessThan(0.006);
            expect(piece(`sole_${tag}`).min.y).toBeCloseTo(rider.rest[`foot_${tag}`].y - HillRider.ANKLE_ON_PEDAL[1], 3);
        }
        // And every piece of an arm or a leg on its own limb's line: none of it left at the body's middle (the hands were
        // once built there, and floated before his apron)
        for (const [name, joint] of [['sleeve_l', 'upperarm_l'], ['sleeve_r', 'upperarm_r'], ['palm_l', 'forearm_l'], ['palm_r', 'forearm_r'], ['leg_l', 'thigh_l'], ['leg_r', 'thigh_r'], ['boot_l', 'shin_l'], ['boot_r', 'shin_r']]) {
            expect([name, Math.abs(piece(name).getCenter(new THREE.Vector3()).x - rider.rest[joint].x) < 0.02]).toEqual([name, true]);
        }
        const local = (part, out = new THREE.Vector3()) => frame.worldToLocal(part.getWorldPosition(out));
        const first = {}, feet = { l: [], r: [] };
        let nearest = Infinity, wander = 0;
        for (let i = 0; i < 40; i++) {
            b.walkM = 10 + i * W.strideM / 20;
            rider.update(b, where, 1 / 60);
            rider.group.updateMatrixWorld(true);
            for (const tag of ['l', 'r']) {
                const pedal = local(P[`pedal_${tag}`]);
                expect(Math.hypot(pedal.y - bb.y, pedal.z - bb.z)).toBeCloseTo(rider.legs.find(l => l.tag === tag).crank, 3);
                if (!first[tag]) first[tag] = pedal.clone();
                wander = Math.max(wander, pedal.distanceTo(first[tag]));
                feet[tag].push(local(P[`foot_${tag}`]));
                for (const foot of ['l', 'r']) nearest = Math.min(nearest, local(P[`foot_${foot}`]).distanceTo(pedal));
            }
        }
        const spread = list => Math.max(...list.map(p => p.distanceTo(list[0])));
        console.log(`hill push: the pedals moved ${(wander * 1000).toFixed(1)} mm while the feet moved ${(spread(feet.l) * 100).toFixed(0)} and ${(spread(feet.r) * 100).toFixed(0)} cm; the nearest boot ${(nearest * 100).toFixed(0)} cm from a pedal; his side's pedal at height ${local(P.pedal_l).y.toFixed(2)} m, ${local(P.pedal_l).z.toFixed(2)} m forward`);
        expect(wander).toBeLessThan(0.001);
        expect(spread(feet.l)).toBeGreaterThan(0.4);
        expect(nearest).toBeGreaterThan(0.2);
        // His side's pedal (+x) up and forward of the bracket
        expect(local(P.pedal_l).x).toBeGreaterThan(0);
        expect(local(P.pedal_l).y).toBeGreaterThan(bb.y);
        expect(local(P.pedal_l).z).toBeGreaterThan(bb.z);
    });

    test('on foot up the climb: beside the bicycle on its left, bent over the bars, a boot on the cobbles at every step, rolling heel to toe, and none under them, the long apron hanging, his head down half way up; on the saddle again after', () => {
        const where = new HillLane();
        const b = new HillBicycle(where);
        b.reset(60);
        b.vehicle.yawAngle += Math.PI;
        b.walking = true;
        b.vehicle.speed = 1.5;
        const W = HillRider.WALK, ankle = new THREE.Vector3();
        let lifted = 0;
        for (let i = 0; i < 40; i++) {
            b.walkM = i * W.strideM / 20;
            rider.update(b, where, 1 / 60);
            // His hips and his body beside the frame on its left, bent forward
            expect(rider.parts.boy.position.x).toBeCloseTo(W.hip[0], 5);
            expect(rider.parts.boy.position.y).toBeLessThan(rider.rest.boy.y - 0.15);
            // Each boot's sole at its heel and its toe (WALK.foot: heelM behind the ankle, toeM ahead), over the cobbles
            const F = W.foot, over = point => {
                rider.group.updateMatrixWorld(true);
                const at = leg => leg.foot.localToWorld(ankle.set(0, -HillRider.ANKLE_ON_PEDAL[1], point));
                return rider.legs.map(leg => {
                    const q = at(leg), p = where.project(q.x, q.z, b.s, {});
                    return q.y - where.sample(p.s).y - where.cobble(p.s, p.across);
                });
            };
            for (const leg of rider.legs) expect(leg.thigh.position.x).toBeGreaterThan(0.25);
            const heels = over(-F.heelM), toes = over(F.toeM);
            const lowest = heels.map((h, i) => Math.min(h, toes[i]));
            // Never under the cobbles; one boot on them at every step, flat or on its toe or heel
            for (const h of lowest) expect(h).toBeGreaterThan(-0.02);
            expect(Math.min(...lowest)).toBeLessThan(0.02);
            if (Math.max(...lowest) > W.liftM * 0.8) lifted++;
        }
        // Each foot swings, lifted, now and then
        expect(lifted).toBeGreaterThan(4);
        // His head lifted from the bend, looking up the lane ahead of him
        expect(2 * Math.acos(Math.min(1, Math.abs(rider.parts.head.quaternion.w)))).toBeCloseTo(W.headUpRad, 5);
        expect(rider.parts.head.quaternion.x).toBeLessThan(0);
        // Half way up he tires: his head down and his body further over, for the stretch WALK.down
        b.walkM = (W.down.fromM + W.down.toM) / 2;
        rider.update(b, where, 1 / 60);
        expect(HillRider.tired(b.walkM)).toBe(1);
        expect(2 * Math.acos(Math.min(1, Math.abs(rider.parts.head.quaternion.w)))).toBeCloseTo(W.down.headUpRad, 5);
        expect(HillRider.tired(W.down.fromM - 1)).toBe(0);
        expect(HillRider.tired(W.down.toM + 1)).toBe(0);
        // Reset onto the saddle for the descent: at once, the body where it was built
        b.reset(20);
        b.walking = false;
        rider.update(b, lane, 1 / 60);
        expect(rider.parts.boy.position.distanceTo(rider.rest.boy)).toBeLessThan(1e-6);
        expect(rider.parts.head.quaternion.w).toBeCloseTo(1, 9);
    });

    test('his apron stays in front of his legs in every pose: on foot, stood, tired, pushing in a lunge, on the pedals, legs out and a foot down', () => {
        const A = HillRider.APRON, legR = 0.055;
        // How far each leg point (thigh's middle, knee, shin's middle, ankle) is behind the apron's sheet where the sheet
        // is in front of it, at its own height and across; the least over both legs and both parts (+ is behind)
        const least = () => {
            let worst = Infinity;
            rider.group.updateMatrixWorld(true);
            for (const p of rider.legPoints) {
                const at = rider.frame.localToWorld(p.clone());
                for (const [part, long] of [[rider.parts.apron_long, A.upperM], [rider.parts.apron_hem, 0.3]]) {
                    const q = part.worldToLocal(at.clone()), wide = 0.18 + 0.06 * Math.min(1, -q.y / 0.7);
                    if (q.y > 0 || q.y < -long || Math.abs(q.x) > wide) continue;
                    const sheet = 0.02 - 0.06 * (q.x / wide) ** 2;
                    worst = Math.min(worst, sheet - (q.z + legR));
                }
            }
            return worst;
        };
        const where = new HillLane();
        const b = new HillBicycle(where);
        let worst = Infinity;
        const pose = (setup, label) => {
            setup();
            for (let i = 0; i < 3; i++) rider.update(b, where, 1 / 60);
            const w = least();
            if (w < worst) worst = w;
            if (w < -0.005) console.log(`hill apron: a leg ${(-w * 100).toFixed(1)} cm through it, ${label}`);
        };
        b.reset(60);
        b.vehicle.yawAngle += Math.PI;
        b.walking = true;
        for (let i = 0; i < 26; i++) pose(() => { b.vehicle.speed = 1.5; b.walkM = i * HillRider.WALK.strideM / 13; }, `on foot at ${(i / 13).toFixed(2)} of a pace`);
        for (let i = 0; i < 6; i++) pose(() => { b.vehicle.speed = 1.5; b.walkM = 24 + i * 0.2; }, 'tired');
        pose(() => { b.vehicle.speed = 0; }, 'stood');
        b.walking = false;
        b.reset(40);
        for (let i = 0; i < 16; i++) pose(() => { b.vehicle.speed = 4; b.vehicle.footDown = false; b.legs = 0; b.crank = i * Math.PI / 8; }, `on the pedals at crank ${(i * 22.5).toFixed(0)} degrees`);
        pose(() => { b.vehicle.speed = 9; b.legs = 1; }, 'legs out');
        pose(() => { b.vehicle.speed = 0; b.legs = 0; b.vehicle.footDown = true; }, "a foot down");
        console.log(`hill apron: the legs at least ${(worst * 100).toFixed(1)} cm behind it`);
        expect(worst).toBeGreaterThan(-0.005);
    });
});

describe('the fall among the houses', () => {
    test('a boy thrown into a house front is put back out through its nearest wall, and loses the speed into it', () => {
        const where = new HillLane();
        const v = new HillVehicle();
        v.lane = where;
        const c = where.solids.find(h => h.side === 1);
        // Just inside the front wall, sliding into the house
        const p = new THREE.Vector3(c.x - c.outX * (c.hd - 0.2), c.floor, c.z - c.outZ * (c.hd - 0.2));
        const speed = new THREE.Vector3(c.outX * 4, 0, c.outZ * 4);
        v.riderFall = { on: true, p, v: speed, heading: c.heading, located: {}, projection: {}, hint: {}, index: 0 };
        v.holdRiderOut(p.x, p.z, DT);
        const w = (p.x - c.x) * c.outX + (p.z - c.z) * c.outZ;
        expect(w).toBeLessThanOrEqual(-(c.hd + Vehicle.RIDER_FALL.bodyM) + 1e-6);
        expect(speed.x * c.outX + speed.z * c.outZ).toBeLessThanOrEqual(1e-9);
    });
});

describe('the opening stretch', () => {
    test('the legs go out as soon as he stops pedalling on the way down from the start, and stay out to the first bend\'s end', () => {
        const lane = new HillLane();
        const bike = new HillBicycle(lane);
        bike.reset(lane.rule.startM, lane.rule.opening.startAcross);
        ride(bike, { pedal: 1, brake: 0, steer: 0 }, 1.2);
        let outAt = null, back = 0;
        while (bike.s < HillBicycle.LEGS.alwaysToS - 1) {
            bike.step(DT, pilot(bike));
            if (bike.legsOut && outAt === null) outAt = bike.s;
            if (outAt !== null && (!bike.legsOut || bike.visiting > 0)) back++;
        }
        expect(outAt).not.toBeNull();
        expect(outAt).toBeLessThan(lane.rule.startM + 12);
        expect(back).toBe(0);
    });
});

describe('the things in the street', () => {
    const lane = new HillLane();

    test("stand on the ground in front of the houses, a few at the lane's edge, none out in the lane", () => {
        const places = HillProps.place(lane);
        expect(places.length).toBeGreaterThan(100);
        expect(HillProps.place(lane)).toEqual(places);
        let edge = 0;
        for (const p of places) {
            // The opening frame's churn stands by the camera, as the reference frame has it
            if (!p.opening) expect(Math.abs(p.across)).toBeGreaterThan(lane.rule.halfWidthM - 0.6);
            expect(Math.abs(p.across)).toBeLessThan(lane.rule.halfWidthM + lane.rule.flagsM);
            const ground = lane.sample(p.s).y + (Math.abs(p.across) > lane.rule.halfWidthM ? 0.1 : lane.cobble(p.s, p.across));
            expect(Math.abs(p.y - ground)).toBeLessThan(1e-9);
            if (Math.abs(p.across) < lane.rule.halfWidthM) edge++;
        }
        expect(edge).toBeGreaterThan(3);
        // At the houses only what the milkman leaves: milk at most doors, bread at fewer
        const doors = kind => new Set(places.filter(p => p.kind === kind).map(p => Math.round(p.s * 2) + ':' + Math.sign(p.across))).size;
        expect(new Set(places.filter(p => !p.opening && p.kind !== 'ball').map(p => p.kind))).toEqual(new Set(['bottle', 'bread']));
        expect(doors('bread')).toBeGreaterThan(3);
        expect(doors('bread')).toBeLessThan(doors('bottle') / 2);
    });

    test('a knocked milk bottle smashes: its glass flies, a splash goes up and a pool of milk stays where it stood; R puts it back', () => {
        const props = new HillProps(lane);
        const item = props.items.find(i => i.kind === 'bottle' && Math.abs(i.across) < lane.rule.halfWidthM);
        expect(item).toBeTruthy();
        const bike = new HillBicycle(lane);
        bike.reset(item.s - 4, item.across);
        let hit = 0;
        for (let t = 0; t < 2 && !hit; t += DT) {
            bike.vehicle.speed = 3;
            bike.step(DT, quiet);
            hit = props.knock(bike, null);
            props.step(DT);
        }
        expect(hit).toBeGreaterThan(0);
        expect(bike.crashed).toBe(false);
        const smashed = props.items.find(i => i.kind === 'bottle' && i.gone);
        expect(smashed).toBeTruthy();
        expect(props.puff).toBeTruthy();
        for (let t = 0; t < 2; t += DT) props.step(DT);
        const glass = props.items.filter(i => i.kind === 'glass');
        expect(glass.length).toBe(HillProps.RULE.glassBits * props.items.filter(i => i.kind === 'bottle' && i.gone).length);
        for (const g of glass) expect(Math.hypot(g.x - smashed.x, g.z - smashed.z)).toBeGreaterThan(0.05);
        const pool = props.items.find(i => i.kind === 'milk');
        expect(pool.size).toBe(1);
        expect(Math.abs(pool.y - smashed.y)).toBeLessThan(0.01);
        // Nothing knocks the pool, and the ride over it costs the bicycle nothing
        expect(props.knock(Object.assign(bike, {}), null)).toBe(0);
        props.reset();
        expect(props.items.length).toBe(props.places.length);
        expect(props.items.some(i => i.kind === 'glass' || i.kind === 'milk' || i.gone)).toBe(false);
    });

    test('a knock moves a thing away from the bicycle and costs the bicycle; R puts it back', () => {
        const props = new HillProps(lane);
        const item = props.items.find(i => Math.abs(i.across) < lane.rule.halfWidthM && !HillProps.KINDS[i.kind].heavy);
        const bike = new HillBicycle(lane);
        bike.reset(item.s - 6, item.across);
        bike.vehicle.speed = 5;
        let knocked = 0;
        let before = 0, after = 0;
        for (let t = 0; t < 3 && knocked === 0; t += DT) {
            bike.step(DT, { pedal: 0, brake: 0, steer: 0 });
            before = bike.speed;
            knocked = props.knock(bike, null);
            after = bike.speed;
            props.step(DT);
        }
        expect(knocked).toBeGreaterThan(0);
        const from = { x: item.x, z: item.z };
        for (let t = 0; t < 0.5; t += DT) props.step(DT);
        const moved = Math.hypot(item.x - from.x, item.z - from.z);
        expect(moved).toBeGreaterThan(0.2);
        const v = bike.vehicle;
        const away = (item.x - v.position.x) * Math.sin(v.yawAngle) + (item.z - v.position.z) * Math.cos(v.yawAngle);
        expect(away).toBeGreaterThan(0);
        expect(after).toBeLessThan(before);
        props.reset();
        expect(props.items.length).toBe(props.places.length);
        expect(props.items.every((i, k) => i.x === props.places[k].x && i.z === props.places[k].z && !i.moving)).toBe(true);
    });

    test('the heavy churn at speed knocks him off', () => {
        const props = new HillProps(lane);
        const bike = new HillBicycle(lane);
        const item = props.items.find(i => Math.abs(i.across) < lane.rule.halfWidthM && i.s > 130 && i.s < 220);
        Object.assign(item, { kind: 'churn' });
        bike.reset(item.s - 3, item.across);
        let hit = 0;
        for (let t = 0; t < 1 && !hit; t += DT) {
            bike.vehicle.speed = 8;
            bike.step(DT, quiet);
            hit = props.knock(bike, null);
        }
        expect(hit).toBeGreaterThan(0);
        expect(bike.crashed).toBe(true);
    });
    test('the football moves only when the bicycle reaches it: a ride past it, out of reach, leaves it at rest', () => {
        const props = new HillProps(lane);
        const bike = new HillBicycle(lane);
        const ball = props.items.find(i => i.kind === 'ball');
        const reach = HillProps.radius(HillProps.KINDS.ball) + HillProps.RULE.reachM;
        expect(Number.isFinite(reach)).toBe(true);
        bike.reset(ball.s - 6, ball.across - Math.sign(ball.across) * 1.5);
        for (let t = 0; t < 2; t += DT) {
            bike.vehicle.speed = 8;
            bike.step(DT, quiet);
            props.knock(bike, null);
            props.step(DT);
        }
        expect(bike.s).toBeGreaterThan(ball.s + 3);
        expect(ball.moving).toBe(false);
        expect(ball.vx).toBe(0);
    });

    test('the football bounces off at a hit, lower each time, rolls on down the hill and never goes through a house front', () => {
        const props = new HillProps(lane);
        const bike = new HillBicycle(lane);
        const ball = props.items.find(i => i.kind === 'ball');
        expect(ball).toBeTruthy();
        bike.reset(ball.s - 3, ball.across);
        let hit = 0;
        for (let t = 0; t < 1 && !hit; t += DT) {
            bike.vehicle.speed = 7;
            bike.step(DT, quiet);
            hit = props.knock(bike, null);
        }
        expect(hit).toBeGreaterThan(0);
        expect(bike.crashed).toBe(false);
        const startS = ball.s, tops = [];
        // Each bounce leaves the ground at the ball's bounce share of the speed it came down with (on the hill a bounce
        // can climb higher over the next floor, which is lower), and in the end it rolls
        let wide = 0, rolledS = 0;
        for (let t = 0; t < 12; t += DT) {
            const before = ball.vy;
            props.step(DT);
            if (ball.bounces > (ball.counted || 0)) {
                ball.counted = ball.bounces;
                // (the height it leaves with, off the slope)
                tops.push(ball.bounceMs ** 2 / 19.62);
            }
            rolledS = ball.rolling && ball.moving ? rolledS + DT : 0;
            const at = lane.project(ball.x, ball.z, ball.s, {});
            wide = Math.max(wide, Math.abs(at.across));
        }
        expect(tops.length).toBeGreaterThanOrEqual(3);
        for (let i = 1; i < 3; i++) expect(tops[i]).toBeLessThan(tops[i - 1]);
        expect(rolledS).toBeGreaterThan(1);
        expect(wide).toBeLessThan(lane.rule.halfWidthM + lane.rule.flagsM - 0.1);
        expect(ball.s).toBeGreaterThan(startS + 10);
        console.log(`hill football: ${tops.length} bounces, the first rising ${tops.slice(0, 5).map(x => x.toFixed(2)).join(', ')} m; ${(ball.s - startS).toFixed(0)} m down the lane in 12 s`);
    });
});

describe('the village within its budget', () => {
    const lane = new HillLane();

    test('the lane, houses, walls, vale, trees and things together keep under 340,000 triangles', () => {
        const keep = HillScene.cobbleTextures;
        HillScene.cobbleTextures = () => ({ map: null, normalMap: null, aoMap: null, roughnessMap: null });
        const fieldKeep = HillScene.fieldTexture;
        HillScene.fieldTexture = () => null;
        HillTextures.made = new Proxy({}, { get: () => ({ map: null, normalMap: null }) });
        const skyKeep = HillScene.paneSky;
        HillScene.paneSky = () => null;
        const { group } = HillScene.build(lane);
        HillScene.cobbleTextures = keep;
        HillScene.fieldTexture = fieldKeep;
        HillScene.paneSky = skyKeep;
        HillTextures.made = null;
        let draws = 0;
        group.traverse(o => { if (o.isMesh) draws++; });
        console.log(`hill village: ${draws} draws`);
        expect(draws).toBeLessThan(40);
        let triangles = 0;
        group.traverse(o => {
            if (!o.isMesh) return;
            const g = o.geometry;
            const n = (g.index ? g.index.count : g.attributes.position.count) / 3;
            triangles += n * (o.isInstancedMesh ? o.count : 1);
        });
        const props = new HillProps(lane);
        for (const mesh of Object.values(props.meshes)) triangles += (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count) / 3 * mesh.count;
        console.log(`hill village: ${Math.round(triangles)} triangles`);
        // (raised from 300,000 for the shrubs, the hedges and the yews: on the same GPU the descent's frame took the same
        // time with them as with the plain clumps they replace, 10.6 to 12.1 ms against 10.6 to 12.1 ms)
        expect(triangles).toBeLessThan(340000);
    });
});

describe('the stones are domes, not hollows', () => {
    // A document whose canvases keep the pixels put on them, so the maps can be read back
    const recording = {
        createElement(tag) {
            if (tag !== 'canvas') throw new Error(`document.createElement('${tag}') is not stubbed`);
            const canvas = { width: 300, height: 150, style: {}, pixels: null };
            const context = new Proxy({}, {
                get(target, key) {
                    if (key in target) return target[key];
                    if (key === 'createImageData' || key === 'getImageData') return (x, y, w, h) => ({ width: w === undefined ? x : w, height: h === undefined ? y : h, data: new Uint8ClampedArray(Math.max(1, (w === undefined ? x * y : w * h) * 4)) });
                    if (key === 'putImageData') return image => { canvas.pixels = image.data; };
                    if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
                    if (key === 'measureText') return () => ({ width: 0 });
                    return () => {};
                },
                set(target, key, value) { target[key] = value; return true; }
            });
            canvas.getContext = () => context;
            return canvas;
        }
    };
    const kit = new Function('THREE', 'Vehicle', 'WorldPhysics', 'CHARACTERS', 'document',
        `${['lane', 'textures', 'scene'].map(n => loadScript(`hill/${n}.js`)).join('\n')}\nreturn { HillLane, HillScene, HillTextures };`
    )(THREE, Vehicle, WorldPhysics, CHARACTERS, recording);

    // On the flank of each stone the map's normal leans downhill, away from the stone's top: its (x, y) against the
    // height's slope along the canvas (x right, y down the rows, as the maps are laid with flipY off)
    const domes = (map) => {
        const { data: h, width: W, height: H } = map.userData.height, px = map.image.pixels;
        let flank = 0, wrong = 0;
        for (let y = 1; y < H - 1; y += 2) for (let x = 1; x < W - 1; x += 2) {
            const gx = h[y * W + x + 1] - h[y * W + x - 1], gy = h[(y + 1) * W + x] - h[(y - 1) * W + x];
            if (Math.hypot(gx, gy) < 0.02) continue;
            const i = (y * W + x) * 4, nx = px[i] / 255 * 2 - 1, ny = px[i + 1] / 255 * 2 - 1;
            flank++;
            if (nx * gx + ny * gy >= 0) wrong++;
        }
        return { flank, wrong };
    };

    test('every stone map, the cobbles and each wall, flag and roof finish, leans each flank away from its stone\'s top', () => {
        const lane = new kit.HillLane();
        const maps = { cobbles: kit.HillScene.cobbleTextures(lane, 1).normalMap };
        for (const [name, kind] of Object.entries(kit.HillTextures.KINDS)) maps[name] = kit.HillTextures.make(name, kind, 1).normalMap;
        const said = [];
        for (const [name, map] of Object.entries(maps)) {
            const { flank, wrong } = domes(map);
            said.push(`${name} ${wrong}/${flank}`);
            expect([name, flank > 100, wrong]).toEqual([name, true, 0]);
        }
        console.log(`hill stones: flank pixels that lean the wrong way, of all: ${said.join(', ')}`);
    });

    test('each normal-mapped surface of the village draws its bumps the same way up from either side: the shader\'s second turn on a back face is gone', () => {
        const keep = [HillScene.cobbleTextures, HillScene.fieldTexture, HillScene.paneSky];
        const bump = new THREE.Texture();
        HillScene.cobbleTextures = () => ({ map: null, normalMap: bump, aoMap: null, roughnessMap: null });
        HillScene.fieldTexture = () => null;
        HillScene.paneSky = () => null;
        HillTextures.made = new Proxy({}, { get: () => ({ map: null, normalMap: bump }) });
        let group;
        try {
            group = HillScene.build(new HillLane()).group;
        } finally {
            [HillScene.cobbleTextures, HillScene.fieldTexture, HillScene.paneSky] = keep;
            HillTextures.made = null;
        }
        HillScene.bumpsBothSides(group);
        const seen = new Set();
        let faceDown = 0;
        group.traverse(o => {
            if (!o.isMesh || !o.material.normalMap || seen.has(o.material)) return;
            seen.add(o.material);
            const shader = { fragmentShader: '#include <normal_fragment_begin>\nvoid main() {}', vertexShader: '', uniforms: {} };
            o.material.onBeforeCompile(shader);
            // (three r188 turns the tangent frame by the face where the frame is read, not where it is made)
            expect([o.name, /tbn\[[01]\] \*= faceDirection/.test(shader.fragmentShader), shader.fragmentShader.includes('mat3 tbn = getTangentFrame(')]).toEqual([o.name, false, true]);
            expect(o.material.customProgramCacheKey()).toContain('bumps-both-sides');
            if (o.name === 'hill-cobbles') faceDown = o.geometry.attributes.normal.getY(0);
        });
        console.log(`hill stones: ${seen.size} normal-mapped materials patched; the lane's first normal y ${faceDown.toFixed(2)} (wound face down, so drawn from its back face)`);
        expect(seen.size).toBeGreaterThan(5);
    });
});

describe('the hill\'s own sound', () => {
    const { Sound, SoundManager } = (0, eval)(`(function () { ${loadScript('sound.js')}\nreturn { Sound, SoundManager }; })()`);
    const memory = () => {
        const map = new Map();
        return { map, getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) };
    };

    test('the music plays on the hill by default, even when the game is muted; M on the hill mutes it and is kept, and the game\'s own mute is never changed', () => {
        const storage = memory();
        // The game muted, as it starts, and the player's choice kept there
        storage.setItem(Sound.STORE_KEY, JSON.stringify({ muted: true, master: 0.7, balance: 0.5 }));
        const sound = new SoundManager({ context: () => null, storage, doc: null });
        expect(sound.enabled).toBe(false);
        HillRide.applyMute(sound, HillRide.hillMuted(storage));
        expect(sound.enabled).toBe(true);
        // M on the hill: muted, kept under the hill's key, the game's settings as they were
        expect(HillRide.toggleMute(sound, storage)).toBe(true);
        expect(sound.enabled).toBe(false);
        expect(JSON.parse(storage.getItem(HillRide.SOUND.key))).toEqual({ muted: true });
        expect(JSON.parse(storage.getItem(Sound.STORE_KEY)).muted).toBe(true);
        // The next page on the hill keeps the hill's choice; M again unmutes it
        const next = new SoundManager({ context: () => null, storage, doc: null });
        HillRide.applyMute(next, HillRide.hillMuted(storage));
        expect(next.enabled).toBe(false);
        expect(HillRide.toggleMute(next, storage)).toBe(false);
        expect(next.enabled).toBe(true);
        // The motorcycle game, on a page of its own, still starts from its own mute
        expect(new SoundManager({ context: () => null, storage, doc: null }).enabled).toBe(false);
        expect(Sound.SETTINGS.find(r => r.id === 'muted').default).toBe(true);
        // No storage, or a broken one: the hill's default, sound on
        expect(HillRide.hillMuted(null)).toBe(false);
        expect(HillRide.hillMuted({ getItem: () => '{not json' })).toBe(false);
    });
});
