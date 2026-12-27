/**
 * @jest-environment node
 */
// The group ride of a world's crew (CrewGroup and Traffic.GROUP in js/traffic.js, each rider's CHARACTERS `group`;
// .agent/system/group.md). The owner: ride as a group with each rider's own ways, not rigid, spread out or bunched at
// times; a stopped player is waited for (behind it on the road, ahead of it in the next stopping place), and once it
// has passed the riders fall in behind it and pass back toward their places; the player's pace pulls the riders behind
// it, to a point; the slowest rider pulls in now and then and catches up.
//
// Every ride here is on the real Tremola slice at 60 frames a second, with a seeded group (env.groupSeed) and the
// crew's start draws seeded (seeded), so each replays exactly. Boxes are measured by tests/helpers/world-contact.js,
// apart from the game's own test.
import { describe, test, expect, beforeAll } from '@jest/globals';
import { loadGame, loadScript } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { putAt } from '../helpers/world-contact.js';
import { groupRide as rideGroup } from '../helpers/world-group.js';

const game = loadGame(undefined, []);
const { THREE, Traffic, Route, Roadworks, WorldEnvironment, CHARACTERS } = game;
const G = Traffic.GROUP;
if (process.env.TWISTY_REAL) Traffic.realRiders = process.env.TWISTY_REAL === '1';
const DT = 1 / 60;
const byPlace = place => CHARACTERS.find(c => c.place === place);
const list = (items, n = 12) => items.slice(0, n).map(i => JSON.stringify(i)).join('\n');

let env, route, works;
beforeAll(async () => {
    const { fetchFn } = diskFetch();
    // (this suite's stretches were laid out when every checkpoint had a site, which holds the riders and closes the places
    // beside it: about half carry one now, Roadworks.worksStations, so every one does here as it did)
    Roadworks.worksStations = checkpoints => checkpoints;
    env = await WorldEnvironment.load(new THREE.Scene(), { id: 'tremola', fetchFn, models: null, digest: async () => '0' });
    env.scenery.buildTile = () => null;
    route = env.route;
    works = env.roadworks;
}, 300000);

const sOf = v => route.fromUnits(v.currentSegment + v.segmentProgress);
const laneLateral = (s) => route.laneCurve(route.toUnits(s), 1, 0, 0, {}).lateral;
// Where a bike stands across the road: its lateral and the carriageway's half width there
function across(v) {
    const g = v.bikeGroup.position;
    const p = route.project(g.x, g.z, null, {});
    return { s: p.s, lateral: p.lateral, half: p.width / 2 };
}

const groupRide = options => rideGroup(game, env, options);

// The places in the group, front first, of the riders on the road
const orderOf = riders => riders.filter(r => r.bikeGroup.visible).sort((a, b) => sOf(b) - sOf(a)).map(r => r.character.place);
// How far each rider is from where it wants to be among the riders (its rank: its place moved by its mood,
// GROUP.mood), on the mean
function displacement(riders) {
    const on = riders.filter(r => r.bikeGroup.visible);
    const order = on.slice().sort((a, b) => sOf(b) - sOf(a)), wish = on.slice().sort((a, b) => a.ride.rank - b.ride.rank);
    return order.reduce((sum, r, k) => sum + Math.abs(wish.indexOf(r) - k), 0) / order.length;
}
const nearEnd = riders => riders.some(r => sOf(r) > route.length - 400);
// The crew near the start, by place: in place order (place 1 the furthest up the road), and the reverse of it
const IN_PLACE = [116, 102, 88, 74, 60];
const REVERSE = [60, 74, 88, 102, 116];

describe('the riders\' numbers', () => {
    test('each rider\'s group numbers are data in range; the lowest traits stop most, place 5 keeps the longest gap, and the rules name nobody', () => {
        const sum = c => c.traits.country + c.traits.mountain + c.traits.hairpins + c.traits.daring;
        for (const c of CHARACTERS) {
            const g = c.group;
            expect(g).toBeTruthy();
            expect(g.gapS).toBeGreaterThan(0);
            expect(g.least).toBeGreaterThan(0.5);
            expect(g.least).toBeLessThan(1);
            expect(g.most).toBeGreaterThan(1);
            expect(g.most).toBeLessThanOrEqual(1.3);
            expect(g.passPerS).toBeGreaterThan(0);
            expect(g.passPerS).toBeLessThanOrEqual(1);
            if (g.spurt) expect(g.spurt.gain).toBeLessThanOrEqual(g.most);
        }
        const slowest = CHARACTERS.slice().sort((a, b) => sum(a) - sum(b))[0];
        const chance = c => (c.group.stop ? c.group.stop.chance : 0);
        expect(Math.max(...CHARACTERS.map(chance))).toBe(chance(slowest));
        expect(CHARACTERS.filter(c => chance(c) > 0).length).toBeLessThanOrEqual(2);
        // Spells for places 2, 4 and 5; none for places 1 and 6
        for (const place of [2, 4, 5]) expect(byPlace(place).group.spurt).toBeTruthy();
        for (const place of [1, 6]) expect(byPlace(place).group.spurt).toBeNull();
        expect(byPlace(5).group.gapS).toBe(Math.max(...CHARACTERS.map(c => c.group.gapS)));
        // The rules read `place` and the numbers, never a name
        const source = loadScript('traffic.js');
        const rules = source.slice(source.indexOf('const GROUP = {'), source.indexOf('// Metres between the lane line'));
        expect(rules.length).toBeGreaterThan(5000);
        for (const c of CHARACTERS) expect(rules.includes(c.name)).toBe(false);
    });
});

// Every sideways move of each rider, by kind (a pass, into or out of a place, its drift): the worst lateral speed and
// acceleration it rode with (from its offset off its lane line, frame to frame), and the share of frames over a cap
const sideways = () => ({ pass: { v: [], a: [] }, place: { v: [], a: [] }, drift: { v: [], a: [] }, last: new Map() });
function sidewaysOf(acc, riders) {
    for (const r of riders) {
        const ride = r.ride, o = ride.off + -Route.keepRight(r.direction) * (ride.driftShown || 0);
        const was = acc.last.get(r) || {};
        const v = was.o === undefined ? null : (o - was.o) / DT;
        if (v !== null && was.v !== null && was.v !== undefined && r.currentSpeed > 1) {
            const kind = ride.pass.phase ? 'pass' : ride.state === 'ride' ? 'drift' : 'place';
            acc[kind].v.push(Math.abs(v));
            acc[kind].a.push(Math.abs((v - was.v) / DT));
        }
        acc.last.set(r, { o, v });
    }
}

describe('the line', () => {
    // The line's order is read over five seeds, on the mean: one seed's ride is one draw of the moods and the lights,
    // and a rule of the group moves which seed shows a pass where (the move-off, GROUP.moveOff, leaves the riders
    // spaced out after each light, so they pass a little less: 34 passes over these ten rides, 37 before it). The sideways moves and the spread read seed 11
    const SEEDS = [3, 7, 11, 19, 23];
    let reverse, held;
    const lines = [];
    const moves = sideways();
    beforeAll(() => {
        // The whole crew but the slowest, with no player: from the reverse of their places, and from their places
        for (const seed of SEEDS) {
            const rows = { reverse: [], held: [] };
            const sample = key => ({ t, riders }) => { if (seed === 11) sidewaysOf(moves, riders); if (Math.round(t * 60) % 120 === 0 && !nearEnd(riders)) rows[key].push({ t, d: displacement(riders), order: orderOf(riders).join(''), s: riders.map(sOf).sort((a, b) => b - a) }); };
            const rideOf = (key, at) => groupRide({ rider: byPlace(6), seed, at, seconds: 1300, onFrame: sample(key), until: ({ riders }) => nearEnd(riders) });
            const line = { seed, reverse: { ...rideOf('reverse', REVERSE), rows: rows.reverse }, held: { ...rideOf('held', IN_PLACE), rows: rows.held } };
            lines.push(line);
            if (seed === 11) ({ reverse, held } = line);
        }
    }, 3600000);
    const mean = a => a.reduce((x, y) => x + y, 0) / a.length;

    test('from the reverse of their places the riders pass each other into the order they want, and stay near it', () => {
        // The owner's ruling (2026-12-02): the line is read as it forms and as it holds, not as a first half against a
        // second. With real bikes (Traffic.realRiders) the line sorts in its first half minute and then drifts with
        // the moods (the passes between about 140 s and 830 s are rare: the hairpin flight, the lights), so its second
        // half was farther from the moods' order than its first, and the old test failed a line that had sorted fast.
        // The line has formed once the mean over 30 s (15 rows) is within FORM places of the moods' order on the mean
        // (the reverse is 2.4; a random order of five is 1.6). The bounds are from the rides with the switch off,
        // where the line sorts slowest (formed at 10 to 340 s, 98 s on the mean; after it, 1.25 to 2.05, 1.71 on the
        // mean; its worst two minutes 1.47 to 2.37, 2.02 on the mean), so a line that never sorts (2.4) or falls back
        // to the reverse and stays there fails
        const B = { formRows: 15, form: 2.0, formS: 360, formMeanS: 120, after: 2.15, afterMean: 1.85, worstRows: 60, worstMean: 2.2 };
        const report = lines.map(({ seed, reverse: ride }) => {
            const d = ride.rows.map(r => r.d), window = (from, n) => mean(d.slice(from, from + n));
            let k = 0;
            while (k + B.formRows <= d.length && window(k, B.formRows) > B.form) k++;
            const formed = k + B.formRows <= d.length, rest = d.slice(k);
            let worst = 0;
            for (let j = k; j + B.worstRows <= d.length; j++) worst = Math.max(worst, window(j, B.worstRows));
            return { seed, start: ride.rows[0].order, formedS: formed ? ride.rows[k].t : null, after: formed ? +mean(rest).toFixed(2) : null, worst: +worst.toFixed(2), passes: ride.traffic.group.events.passes, overlaps: ride.overlaps.length };
        });
        console.log(`REVERSE realRiders=${Traffic.realRiders} ${JSON.stringify(report)}`);
        for (const r of report) {
            expect(r.start).toBe('54321');
            expect(r.overlaps).toBe(0);
        }
        const ok = report.every(r => r.formedS !== null && r.formedS <= B.formS && r.after <= B.after)
            && mean(report.map(r => r.formedS)) <= B.formMeanS && mean(report.map(r => r.after)) <= B.afterMean && mean(report.map(r => r.worst)) <= B.worstMean;
        // A reversed line of five sorts only by passes, and the four riders out of place behind the front each have
        // one to make: at least 4 on the mean, and at least 2 in every ride, else passing is broken
        if (!(ok && mean(report.map(r => r.passes)) >= 4 && report.every(r => r.passes >= 2))) throw new Error(`the line did not form, or did not hold: ${JSON.stringify(report)}`);
    });

    test('from their places the order changes with the riders\' moods, and each stays near where its mood wants it', () => {
        const report = lines.map(({ seed, held: ride }) => {
            const rows = ride.rows;
            const changes = rows.filter((r, k) => k > 0 && r.order.length === rows[k - 1].order.length && r.order !== rows[k - 1].order).length;
            const inPlace = rows.filter(r => r.order === r.order.split('').sort().join('')).length / rows.length;
            return { seed, changes, inPlace, mean: mean(rows.map(r => r.d)), overlaps: ride.overlaps.length, orders: rows.filter((r, k) => k % 25 === 0).map(r => r.order).join(' ') };
        });
        console.log(`ORDER ${JSON.stringify(report)}`);
        for (const r of report) expect(r.overlaps).toBe(0);
        // Not one order all the ride (the owner: "a little too orderly"): the order changes in a ride at least once on
        // the mean, and the group rides in place order less than four fifths of the time on the mean; and yet each
        // ride sorts itself, within a place of where the moods want it
        const changes = mean(report.map(r => r.changes)), inPlace = mean(report.map(r => r.inPlace));
        const changing = report.filter(r => r.changes > 0).length;
        if (!(changes >= 0.6 && changing >= 3 && inPlace < 0.8 && report.every(r => r.mean <= 1))) throw new Error(`the order: ${JSON.stringify({ changes, inPlace, report })}`);
    });

    test('every sideways move is a smooth ease: its lateral speed and acceleration within GROUP.move\'s caps, longer at speed', () => {
        const M = G.move;
        const top = a => a.reduce((x, y) => Math.max(x, y), 0);
        const p99 = a => a.slice().sort((x, y) => x - y)[Math.floor(a.length * 0.99)];
        const report = {};
        for (const kind of ['pass', 'place', 'drift']) report[kind] = { n: moves[kind].v.length, v: top(moves[kind].v), a: top(moves[kind].a), a99: p99(moves[kind].a) };
        console.log(`SIDEWAYS ${JSON.stringify(report)}`);
        expect(report.pass.n).toBeGreaterThan(300);
        // (a pass or a move into a place rides with the rider's own drift easing to 0 beside it: both caps add; the
        // acceleration of an eased move also carries the rider's own braking and gathering of speed, a few frames)
        const tol = 0.02;
        expect(report.drift.v).toBeLessThanOrEqual(M.drift.rateMs + tol);
        expect(report.drift.a).toBeLessThanOrEqual(2 * M.drift.accelMs2);
        for (const kind of ['pass', 'place']) {
            if (!report[kind].n) continue;
            expect(report[kind].v).toBeLessThanOrEqual(M[kind].rateMs + M.drift.rateMs + tol);
            expect(report[kind].a99).toBeLessThanOrEqual(M[kind].accelMs2 + M.drift.accelMs2 + 0.2);
            expect(report[kind].a).toBeLessThanOrEqual(2.5);
        }
    });

    test('the group spreads out and bunches up: the line\'s length and each gap change over the ride', () => {
        const lengths = held.rows.map(r => r.s[0] - r.s[r.s.length - 1]);
        const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
        const sd = Math.sqrt(lengths.reduce((a, b) => a + (b - mean) ** 2, 0) / lengths.length);
        const sorted = lengths.slice().sort((a, b) => a - b);
        const low = sorted[Math.floor(sorted.length * 0.1)], high = sorted[Math.floor(sorted.length * 0.9)];
        const report = { mean: Math.round(mean), sd: Math.round(sd), low: Math.round(low), high: Math.round(high) };
        if (!(sd / mean > 0.3 && high > 2.5 * low)) throw new Error(`the line kept one length: ${JSON.stringify(report)}`);
        // And each gap between two riders next to each other
        for (let k = 0; k < 4; k++) {
            const gaps = held.rows.map(r => r.s[k] - r.s[k + 1]).sort((a, b) => a - b);
            expect(gaps[Math.floor(gaps.length * 0.9)]).toBeGreaterThan(2 * gaps[Math.floor(gaps.length * 0.1)]);
        }
    });
});

describe('the player\'s pace', () => {
    // The player is the rider of place 1, so every rider's place is behind it and nobody passes it. It takes its bends
    // as a rider of the group does at the group's pace (GROUP.pace)
    const grip = Math.min(G.pace * G.pace, G.gripMost);
    const behind = (pace) => {
        const shares = new Map(), over = [], near = [];
        let passedPlayer = 0;
        const ride = groupRide({
            rider: byPlace(1), at: [2560, 2545, 2530, 2515, 2500], player: { s: 2600, pace: () => pace, drive: { lateral: 4 * grip, plan: Math.min(3 * grip, G.planMost), accel: 3 * grip, brake: 6, turnIn: 3 * grip } }, seconds: 300,
            onFrame: ({ riders, playerS, proxy, t }) => {
                // (a player that stands, at a red light, is followed by nobody: its pace is the one that moves)
                if (t < 20 || proxy.currentSpeed < 5) return;
                const first = riders.slice().sort((a, b) => sOf(b) - sOf(a))[0];
                for (const r of riders) {
                    const want = r.baseSpeed * r.ride.factor;
                    if (want > r.baseSpeed * r.ride.own.most + 1e-9) over.push({ name: r.riderName, want, limit: r.baseSpeed * r.ride.own.most });
                    if (sOf(r) > playerS) passedPlayer++;
                    // The share of its pace of each rider, and of the one next behind the player while the player is in its sight
                    if (!shares.has(r)) shares.set(r, []);
                    shares.get(r).push(r.ride.factor);
                    if (r === first && playerS - sOf(r) < G.line.lookM) near.push(r.ride.factor);
                }
            },
            until: ({ playerS }) => playerS > 7000
        });
        const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
        return { ride, over, passedPlayer, next: mean(near), all: mean([...shares.values()].flat()) };
    };

    test('a fast player pulls the riders behind it up to their limit and never past it; a slow one makes them ease off', () => {
        // (fast for the group's pace: its riders ride G.pace times their traits' pace; 9 m/s is slow at any pace)
        const fast = behind(22 * G.pace), slow = behind(9);
        const report = { fast: { next: fast.next, all: fast.all }, slow: { next: slow.next, all: slow.all } };
        expect(fast.over).toEqual([]);
        expect(slow.over).toEqual([]);
        // (a slow player's rider behind it is held by the following rule; its share, which the test reads, keeps its
        // mood's part, up to 0.15: GROUP.mood)
        // (the rider next behind a fast player rode at 1.088 of its pace on the mean at a pace of 1.5 with its bends at 0.8 g,
        // 1.079 at 1.6 and 0.9 g, 1.065 with the crew's cornering narrowed to GROUP.cornerSpan 0.5: it loses less to the
        // player in the bends, so it needs less pull to keep its gap)
        if (!(fast.next > 1.06 && slow.next < 0.97 && fast.all > slow.all + 0.1)) throw new Error(`the player's pace did not pull: ${JSON.stringify(report)}`);
        // Nobody whose place is behind the player passes it, fast or slow
        expect(fast.passedPlayer).toBe(0);
        expect(slow.passedPlayer).toBe(0);
        expect(fast.ride.overlaps).toEqual([]);
        expect(slow.ride.overlaps).toEqual([]);
    }, 300000);
});

describe('a player who stops', () => {
    // The player is the slowest rider (place 6), so every rider would be ahead of it. It stops at STOP_S with two riders
    // behind it and three ahead, stands for a minute and a half and rides on
    const STOP_S = 4700;
    let ride, at50, stoodAt, outs = [], rejoined = new Map(), events, aheadAtEnd, ahead30;
    beforeAll(() => {
        const standS = 90;
        ride = groupRide({
            rider: byPlace(6), cars: true, at: [4810, 4775, 4740, 4650, 4610], player: { s: STOP_S, pace: t => (t < standS ? 0 : 13) }, seconds: 1100,
            onFrame: ({ t, riders, traffic, playerS }) => {
                if (Math.abs(t - 85) < DT / 2) stoodAt = traffic.group.standS;
                if (Math.abs(t - 85) < DT / 2) at50 = riders.map(r => ({ r, s: sOf(r), state: r.ride.state, speed: r.currentSpeed, across: across(r), lane: laneLateral(sOf(r)), place: env.places.at(sOf(r), across(r).lateral) }));
                for (const r of riders) {
                    // (the first time each rider that waited for the player pulls out)
                    if (t > 85 && r.ride.state === 'out' && at50.some(x => x.r === r && x.state === 'wait') && !outs.some(o => o.r === r)) outs.push({ r, t, playerS, atS: sOf(r) });
                    if (t > standS && r.ride.state === 'ride' && outs.some(o => o.r === r) && !rejoined.has(r)) rejoined.set(r, { t, s: sOf(r), playerS });
                }
                if (Math.abs(t - (standS + 300)) < DT / 2) ahead30 = riders.filter(r => sOf(r) > playerS).length;
                events = traffic.group.events;
            },
            until: ({ playerS }) => playerS > 10500
        });
        aheadAtEnd = ride.riders.filter(r => sOf(r) > sOf(ride.proxy)).length;
    }, 600000);

    test('riders behind stand behind it on their lane at a gap; riders ahead, not yet far ahead of it, ride on at a crawl and none pulls over', () => {
        const behindRiders = at50.filter(x => x.s < STOP_S).sort((a, b) => b.s - a.s);
        const aheadRiders = at50.filter(x => x.s > STOP_S);
        expect(behindRiders.length).toBe(2);
        expect(aheadRiders.length).toBe(3);
        // (the gaps run from where the player stands, which a quicker group's proxy reaches a little past STOP_S; read at the
        // time the riders are, not after the ride, when the player has stopped again at a queue further on)
        let front = stoodAt;
        expect(Math.abs(front - STOP_S)).toBeLessThan(1);
        for (const x of behindRiders) {
            expect(x.state).toBe('hold');
            expect(x.speed).toBeLessThan(0.05);
            expect(front - x.s).toBeGreaterThanOrEqual(G.hold.gapM - 0.5);
            expect(Math.abs(x.across.lateral - x.lane)).toBeLessThan(0.15);
            front = x.s;
        }
        // (a minute and a half at the crawl, creepMs, is not the farS at paceMs it takes to pull over: GROUP.far)
        expect(G.hold.behindM).toBeGreaterThan(0);
        for (const x of aheadRiders) {
            expect(x.state).toBe('ride');
            expect(x.speed).toBeLessThanOrEqual(G.far.creepMs + 0.3);
            expect(x.s - STOP_S).toBeLessThan(G.far.farS * G.far.paceMs);
        }
        expect(outs).toEqual([]);
        expect(ride.overlaps).toEqual([]);
    });

    test('once the player rides on, the riders behind it pass it back toward their places', () => {
        // All five were behind the player once it had passed the place; over the next kilometres they pass it (and a
        // rider that gets too far ahead of it waits for it again: GROUP.ahead, so the count at the end may be lower)
        if (!(Math.max(aheadAtEnd, ahead30) >= 2 && events.passes >= 1)) throw new Error(`riders ahead of the player at the end: ${aheadAtEnd} (${ahead30} five minutes after it rode on); ${JSON.stringify(events)}`);
    });
});

describe('a pass is only where it is safe', () => {
    test('no pass in a hairpin, at a roadworks single lane, or toward a car coming the other way', () => {
        const ride = groupRide({ rider: byPlace(6), cars: true, seconds: 1 });
        const group = ride.traffic.group;
        // A straight the passes start on (the first of the slice's long straights)
        let straightS = null;
        for (let s = 300; s < route.length - 400 && straightS === null; s += 10) if (group.clearRoad(s, 150, 14)) straightS = s;
        expect(straightS).not.toBeNull();
        for (const h of route.hairpins()) expect(group.clearRoad(h.s0 - 20, 60, 10)).toBe(false);
        for (const site of works.closed) expect(group.clearRoad(site.stopIn - 40, 60, 10)).toBe(false);
        // An oncoming car 250 m up the straight
        const car = ride.traffic.cars[0];
        expect(car.direction).toBe(-1);
        putAt(car, route, straightS + 250);
        expect(group.clearRoad(straightS, 150, 14)).toBe(false);
        putAt(car, route, straightS - 50);
        expect(group.clearRoad(straightS, 150, 14)).toBe(true);
    });

    test('in whole rides with the world\'s car, a rider out toward the centre line is never in a hairpin, a single lane, or near a car coming the other way', () => {
        const bad = [];
        let outFrames = 0;
        // The bend itself (route.hairpins), not the hairpin's drawn stretch of kindAt: that has some 60 m of straight road on
        // both sides, where the riders pass slow cars (the owner approved this, 2026-12-27)
        const bends = route.hairpins();
        const ride = groupRide({
            rider: byPlace(6), cars: true, at: REVERSE, seconds: 1300,
            onFrame: ({ t, riders, traffic }) => {
                for (const r of riders) {
                    const towardCentre = -Route.keepRight(1) * r.ride.off;
                    if (towardCentre < 0.5) continue;
                    outFrames++;
                    const s = sOf(r);
                    if (bends.some(h => s >= h.s0 && s <= h.s1)) bad.push({ t, name: r.riderName, s: Math.round(s), why: 'hairpin' });
                    if (r.inSingleLane || works.siteAt(s)) bad.push({ t, name: r.riderName, s: Math.round(s), why: 'single lane' });
                    for (const car of traffic.cars) if (car.direction < 0 && Math.abs(sOf(car) - s) < 30) bad.push({ t, name: r.riderName, s: Math.round(s), why: 'oncoming car' });
                }
            },
            until: ({ riders }) => nearEnd(riders)
        });
        // (enough passes for the check to mean something: 5 with the lane out at 0.42 of the width, 3 since traffic rides
        // its lane's centre, a quarter of the width, which moves every rider's line and with it the seeded ride's gaps;
        // outFrames holds the rest)
        expect(ride.traffic.group.events.passes).toBeGreaterThanOrEqual(3);
        expect(outFrames).toBeGreaterThan(300);
        if (bad.length) throw new Error(`${bad.length} frames out toward the centre line where it is not safe:\n${list(bad)}`);
        expect(ride.overlaps).toEqual([]);
    }, 300000);
});

describe('the slowest rider', () => {
    test('pulls in at stopping places now and then, waits off the carriageway, and catches the group up', () => {
        const slow = CHARACTERS.slice().sort((a, b) => (a.group.stop ? a.group.stop.chance : 0) - (b.group.stop ? b.group.stop.chance : 0)).pop();
        const stops = [];
        let current = null, was = 'ride';
        const ride = groupRide({
            rider: byPlace(1), seconds: 1400,
            onFrame: ({ t, riders }) => {
                const me = riders.find(r => r.character === slow);
                const state = me.ride.state;
                if (state === 'wait' && was !== 'wait') {
                    const a = across(me);
                    current = { t, s: Math.round(sOf(me)), off: Math.abs(a.lateral) - Traffic.sizeOf('bike').width / 2 - a.half, place: !!env.places.at(sOf(me), a.lateral), why: me.ride.why };
                    stops.push(current);
                }
                if (current && state === 'out' && was === 'wait') current.waitS = t - current.t;
                // The distance to the nearest other rider, from when it is back on its lane until it stops again
                if (current && current.waitS !== undefined && state === 'ride') {
                    current.rodeS = (current.rodeS || 0) + DT;
                    const near = riders.filter(r => r !== me).map(r => Math.abs(sOf(r) - sOf(me)));
                    if (near.length) {
                        const gap = Math.min(...near);
                        if (current.backGap === undefined) current.backGap = Math.round(gap);
                        current.least = Math.round(Math.min(current.least === undefined ? Infinity : current.least, gap));
                    }
                }
                if (state === 'toWait') current = null;
                was = state;
            },
            until: ({ riders }) => nearEnd(riders)
        });
        const events = ride.traffic.group.events;
        const report = { events, stops };
        if (!(stops.length >= 1)) throw new Error(`the slowest rider never stopped: ${JSON.stringify(report)}`);
        for (const stop of stops) {
            expect(stop.place).toBe(true);
            expect(stop.off).toBeGreaterThanOrEqual(0);
            if (stop.waitS !== undefined) expect(stop.waitS).toBeGreaterThanOrEqual(slow.group.stop.waitS[0] - 1);
        }
        // It comes back to the group: after a stop the nearest other rider comes to under half the distance it was, or
        // to a group's gap (judged after a stop with five minutes of riding before its next stop or the end of the ride:
        // a rider 466 m behind the next after a stop 2 km before the end, at s 10 693, was still 438 m behind it 205 s
        // later, as the leader's ease to 0.7 of its pace is about the slowest rider's own most there)
        const done = stops.filter(stop => stop.backGap !== undefined && stop.rodeS >= 300);
        expect(done.length).toBeGreaterThanOrEqual(1);
        for (const stop of done) if (!(stop.least < Math.max(60, stop.backGap / 2))) throw new Error(`no catch-up after a stop: ${JSON.stringify(report)}`);
        expect(ride.overlaps).toEqual([]);
    }, 300000);
});

describe('mood and road position', () => {
    // The whole crew but the slowest, from their places, for ten minutes: each rider's mood each second, and where it
    // rides across its lane each frame
    let ride, moods, pairs, alone, sides, drifts;
    beforeAll(() => {
        moods = new Map();
        pairs = [];
        alone = [];
        sides = new Map();
        drifts = [];
        const R = G.road;
        ride = groupRide({
            rider: byPlace(6), at: IN_PLACE, seconds: 600,
            onFrame: ({ t, riders, traffic }) => {
                const line = traffic.group.line;
                for (const r of riders) {
                    const ride = r.ride;
                    if (Math.round(t * 60) % 60 === 0) {
                        if (!moods.has(r)) moods.set(r, []);
                        moods.get(r).push({ mood: ride.mood, rank: ride.rank });
                    }
                    if (ride.state !== 'ride' || ride.pass.phase || ride.single || r.inSingleLane || r.currentSpeed < 3) continue;
                    drifts.push(ride.drift);
                    const me = across(r);
                    const i = ride.index, ahead = i > 0 ? line[i - 1] : null;
                    const lane = laneLateral(sOf(r));
                    // (on open road: in a hairpin the lane's room is too narrow for the whole stagger)
                    if (ride.roomIn < R.inM || (ahead && ahead.ride && ahead.ride.roomIn < R.inM)) continue;
                    if (ahead && ahead.ride && ahead.s - ride.s < R.followM && ahead.ride.state === 'ride' && !ahead.ride.pass.phase && !ahead.ride.yielding && !ride.yielding) {
                        const other = across(ahead.ride.bike);
                        // (settled: the spring has had time since the target last moved much)
                        if (Math.abs(ride.drift - ride.driftTo) < 0.1) pairs.push({ apart: Math.abs((me.lateral - lane) - (other.lateral - laneLateral(ahead.s))), side: Math.sign(ride.drift - ahead.ride.driftShown) });
                        const was = sides.get(r);
                        const side = Math.sign(ride.drift - ahead.ride.driftShown);
                        if (was && side && was.side !== side) was.swaps++;
                        if (side) sides.set(r, { side, swaps: was ? was.swaps : 0 });
                    }
                    if (!ahead || ahead.s - ride.s > 2 * R.followM) alone.push(me.lateral - lane);
                }
            }
        });
    }, 600000);

    test('each rider\'s mood walks slowly within its bounds, moves its place in the group, and the moods differ', () => {
        const M = G.mood;
        const report = [];
        for (const [r, rows] of moods) {
            const ride = r.ride, daring = r.character.traits.daring;
            expect(ride.moodPace).toBeCloseTo(M.pace[0] + M.pace[1] * daring, 9);
            expect(ride.moodPlaces).toBeCloseTo(M.places[0] + M.places[1] * daring, 9);
            const values = rows.map(x => x.mood);
            for (let k = 0; k < rows.length; k++) {
                expect(Math.abs(rows[k].mood)).toBeLessThanOrEqual(1);
                expect(Math.abs(rows[k].rank - ride.place)).toBeLessThanOrEqual(ride.moodPlaces + 1e-9);
                // (a second moves it by one draw and the pull back to 0 at most: minutes to cross its range)
                if (k > 0) expect(Math.abs(rows[k].mood - rows[k - 1].mood)).toBeLessThanOrEqual(M.kick + 1 / M.tauS + 1e-9);
            }
            report.push({ place: ride.place, low: Math.min(...values), high: Math.max(...values) });
        }
        // Each mood moves over ten minutes, and the riders are not of one mood
        for (const x of report) expect(x.high - x.low).toBeGreaterThan(0.2);
        const ends = report.map(x => x.high);
        expect(Math.max(...ends) - Math.min(...ends)).toBeGreaterThan(0.1);
        expect(ride.overlaps).toEqual([]);
    });

    test('nobody rides the lane line: one close behind another rides staggered beside it and swaps sides now and then; one alone wanders off the line', () => {
        const R = G.road;
        const apart = pairs.filter(p => p.apart >= 0.5).length / pairs.length;
        const swaps = [...sides.values()].reduce((sum, x) => sum + x.swaps, 0);
        const onLine = alone.filter(x => Math.abs(x) < 0.1).length / alone.length;
        const report = { pairs: pairs.length, apart, swaps, alone: alone.length, onLine };
        if (!(pairs.length > 600 && apart > 0.8 && swaps >= 2 && alone.length > 600 && onLine < 0.5)) throw new Error(`no stagger: ${JSON.stringify(report)}`);
        // Within its lane's room: never further out than outM, never further in than inM
        // (a loop, not a spread: a ride of real bikes holds more samples than the call stack takes as arguments)
        expect(drifts.reduce((a, b) => Math.min(a, b), Infinity)).toBeGreaterThanOrEqual(-R.outM - 0.01);
        expect(drifts.reduce((a, b) => Math.max(a, b), -Infinity)).toBeLessThanOrEqual(R.inM + 0.01);
    });
});

describe('a stopping place', () => {
    test('each rider waits on a spot of its own: moved along and across, some side by side, turned, all inside the place and clear of each other', () => {
        const S = G.spot;
        const ride = groupRide({ rider: byPlace(6), seconds: 1 });
        const group = ride.traffic.group, rides = group.riders;
        const size = Traffic.sizeOf('bike');
        const bad = [], yaws = [];
        let abreast = 0, spots = 0;
        for (const place of env.places.list.filter(p => p.slots >= 3)) {
            for (const r of rides) { r.state = 'ride'; r.at.place = null; }
            for (const r of rides) {
                r.s = place.s - 60;
                r.bike.currentSpeed = 0;
                if (!group.book(r, place, 200)) continue;
                r.state = 'wait';
            }
            const mine = rides.filter(r => r.at.place === place);
            for (const r of mine) {
                spots++;
                yaws.push(r.at.yaw);
                const p = route.sample(r.at.s, {});
                const foot = size.length / 2 * Math.abs(Math.sin(r.at.yaw)) + size.width / 2 * Math.cos(r.at.yaw);
                if (Math.abs(r.at.yaw) > S.yawMax + 1e-9 || Math.sign(r.at.lateral) !== place.side || Math.abs(r.at.lateral) - foot < p.width / 2) bad.push({ place: place.id, s: r.at.s, lateral: r.at.lateral, yaw: r.at.yaw });
                if (r.at.s < place.s || r.at.s > place.s + place.length) bad.push({ place: place.id, s: r.at.s, why: 'outside' });
                for (const o of mine) {
                    if (o === r) continue;
                    const q = route.sample(o.at.s, {});
                    const box = (x, at) => Traffic.box(x.x + at.lateral * Math.cos(x.heading), x.z - at.lateral * Math.sin(x.heading), x.heading + at.yaw, size);
                    if (Traffic.overlap(box(p, r.at), box(q, o.at)) > 0) bad.push({ place: place.id, a: r.at.slot, b: o.at.slot, why: 'touch' });
                    if (Math.abs(r.at.s - o.at.s) < size.length / 2 && Math.abs(r.at.lateral - o.at.lateral) >= size.width) abreast++;
                }
            }
        }
        for (const r of rides) { r.state = 'ride'; r.at.place = null; }
        if (bad.length) throw new Error(`${bad.length} spots off their place or touching:\n${list(bad)}`);
        expect(spots).toBeGreaterThan(20);
        // Turned both ways, by varied angles, and some side by side
        expect(Math.min(...yaws)).toBeLessThan(-0.1);
        expect(Math.max(...yaws)).toBeGreaterThan(0.1);
        expect(new Set(yaws.map(y => Math.round(y * 20))).size).toBeGreaterThan(5);
        expect(abreast).toBeGreaterThan(0);
    });
});

describe('the same ride', () => {
    test('the same seed rides the same ride, another seed another, and the group draws nothing from Math.random', () => {
        const trace = seed => {
            const out = [];
            const ride = groupRide({ rider: byPlace(6), seed, at: REVERSE, seconds: 240, onFrame: ({ riders, t }) => { if (Math.round(t * 60) % 30 === 0) out.push(riders.map(r => sOf(r).toFixed(4) + r.ride.off.toFixed(4)).join(',')); } });
            return { out: out.join('|'), draws: ride.draws };
        };
        const a = trace(21), b = trace(21), c = trace(22);
        expect(a.out).toBe(b.out);
        expect(a.out).not.toBe(c.out);
        expect(a.draws).toBe(0);
    }, 300000);

    test('the crew still stop at the roadworks lights: no rider crosses a stop line on red', () => {
        const bad = [];
        const prev = new Map();
        groupRide({
            rider: byPlace(6), cars: true, at: REVERSE, seconds: 1300,
            onFrame: ({ t, riders }) => {
                for (const r of riders) {
                    // (past the line by more than Roadworks.LINE_SLACK_M: a rider standing on the line is held there, not in the lane)
                    const front = sOf(r) + Roadworks.BIKE_HALF_M;
                    const before = prev.get(r);
                    prev.set(r, front);
                    if (before === undefined) continue;
                    for (const site of works.closed) {
                        if (before < site.stopIn + Roadworks.LINE_SLACK_M && front > site.stopIn + Roadworks.LINE_SLACK_M && works.light(site, 1) === 'red' && r.roadworksCommit !== site.id) bad.push({ t, name: r.riderName, site: site.id });
                    }
                }
            },
            until: ({ riders }) => nearEnd(riders)
        });
        if (bad.length) throw new Error(`riders crossed a red light:\n${list(bad)}`);
    }, 300000);
});
