// world-look --script tools/play-through.js. Rides a leg from its start line into its stop in the
// player's view, with the traffic and the group, and keeps two records: pictures of all of it (sheets of twelve, each
// labelled with its place), and a list of what no player should see (a vehicle that jumps, two in one place, a crash,
// a wheelie or a jump nobody asked for, the view under the land). Most of what the owner reported on 2026-12-31 had
// passed every probe of a single still place: it showed on a ride.
//   node tools/terrain-check.mjs world-look --world <leg> --desk --gpu --seed 1 --script tools/play-through.js --out <dir>
// In the page's address: every=<m> between pictures (150), from=<m> and to=<m> past the start line, scene=0 stops at
// the finish line.
if (!window.twistyDev) {
    await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.onload = resolve;
        script.onerror = () => reject(new Error('Could not load the ride pilot'));
        script.src = 'tools/autopilot.js';
        document.head.appendChild(script);
    });
}
// (the probes' pilot lets the group go, for rides that repeat: this ride is a player's)
window.probeCrew = true;
const asked = new URLSearchParams(location.search), number = (name, otherwise) => asked.has(name) ? Number(asked.get(name)) : otherwise;
const every = number('every', 150), env = game.environment, traffic = game.traffic, rider = game.vehicle;
const start = (env.startS || 0) + number('from', 0), end = Math.min(env.endS, (env.startS || 0) + number('to', Infinity));
const DT = 1 / 60, NEAR_M = 200, pictures = {}, events = [], counts = {};
const breathe = () => new Promise(resolve => setTimeout(resolve, 0));
const sounder = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0);
const onGround = at => { sounder.set(at, DOWN); sounder.far = 25; sounder.camera = game.camera; return sounder.intersectObjects([...env.tileMeshes.values()].map(t => t.mesh).concat(env.group || []), true).length > 0; };
const note = (kind, more) => {
    counts[kind] = (counts[kind] || 0) + 1;
    if (counts[kind] <= 40) events.push({ kind, s: Math.round((rider.routeS || 0) - (env.startS || 0)), ...more });
};

// The sheets
const W = 480, H = 300, sheet = document.createElement('canvas'), pen = sheet.getContext('2d');
sheet.width = W * 4;
sheet.height = H * 3;
// (the plain reading of a picture six times as wide beat against fine patterns: rings in cobbles that the screen never had)
pen.imageSmoothingQuality = 'high';
let cells = 0, sheets = 0;
const keep = () => {
    if (!cells) return;
    pictures[`sheet-${String(++sheets).padStart(2, '0')}`] = sheet.toDataURL('image/jpeg', 0.85);
    pen.fillStyle = '#000';
    pen.fillRect(0, 0, sheet.width, sheet.height);
    cells = 0;
};
const picture = (label, turn = 0) => {
    const camera = game.camera, place = camera.position.clone(), way = camera.quaternion.clone();
    if (turn) {
        const at = rider.position, x = place.x - at.x, z = place.z - at.z;
        camera.position.set(at.x + x * Math.cos(turn) + z * Math.sin(turn), place.y, at.z - x * Math.sin(turn) + z * Math.cos(turn));
        camera.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn));
        camera.updateMatrixWorld(true);
    }
    game.graphics.render(game.scene, camera);
    const x = (cells % 4) * W, y = Math.floor(cells / 4) * H, drawn = game.renderer.domElement;
    const high = drawn.width * H / W;
    pen.drawImage(drawn, 0, Math.max(0, (drawn.height - high) / 2), drawn.width, Math.min(drawn.height, high), x, y, W - 2, H - 2);
    pen.fillStyle = 'rgba(0,0,0,.6)';
    pen.fillRect(x, y, 150, 20);
    pen.fillStyle = '#fff';
    pen.font = '14px sans-serif';
    pen.fillText(label, x + 5, y + 15);
    camera.position.copy(place);
    camera.quaternion.copy(way);
    camera.updateMatrixWorld(true);
    if (++cells === 12) keep();
};

// The vehicles near the rider, one step at a time
const groupOf = (it) => it.carGroup || it.bikeGroup || it.group;
const seen = new Map(), shape = new THREE.Frustum(), sight = new THREE.Matrix4();
const touching = new Map();
// (a crash puts the bike and the group back under a black view)
const dark = () => game.pickupFade() > 0.5;
const watch = (clock) => {
    sight.multiplyMatrices(game.camera.projectionMatrix, game.camera.matrixWorldInverse);
    shape.setFromProjectionMatrix(sight);
    const near = [];
    for (const it of [...traffic.cars, ...traffic.motorcycles]) {
        const group = groupOf(it);
        if (!group || !group.position) continue;
        const was = seen.get(it), at = group.position, far = at.distanceTo(rider.position);
        // (one drawn in or out by its fade, half gone already, does not jump out of sight: ModelFade)
        const inView = group.visible && !(group.fadeCut > 0.5) && far < NEAR_M && shape.containsPoint(at);
        if (was) {
            const moved = Math.hypot(at.x - was.x, at.z - was.z), kind = it.vehicleKind || it.kind || (it.ride ? 'group' : 'bike');
            if (dark()) ;
            else if (moved > 2 && (inView || was.inView)) note('vehicle jumps', { what: kind, m: +moved.toFixed(1), far: Math.round(far), inView });
            else if (was.inView && !group.visible) note('vehicle gone in view', { what: kind, far: Math.round(far) });
            else if (inView && !was.visible && far < 120) note('vehicle appears in view', { what: kind, far: Math.round(far) });
            was.still = moved < 0.005 && group.visible && far < 150 ? was.still + DT : 0;
            if (was.still > 40 && !was.told) { was.told = true; note('vehicle stands 40 s', { what: kind, far: Math.round(far), wrecked: !!it.wrecked }); }
            Object.assign(was, { x: at.x, z: at.z, inView, visible: group.visible });
        } else seen.set(it, { x: at.x, z: at.z, inView, visible: group.visible, still: 0 });
        if (group.visible && far < NEAR_M && !it.wrecked) near.push({ it, at, id: group.id });
    }
    if (clock % 6) return;
    for (let i = 0; i < near.length; i++) for (let k = i + 1; k < near.length; k++) {
        const a = near[i], b = near[k], key = `${a.id}-${b.id}`;
        const close = Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z) < 0.8 && Math.abs(a.at.y - b.at.y) < 1.5;
        if (close && !touching.get(key)) note('two in one place', { far: Math.round(a.at.distanceTo(rider.position)), what: [a.it, b.it].map(it => it.vehicleKind || (it.ride ? 'group' : 'bike')).join('+') });
        touching.set(key, close);
    }
};

await placeAt(start + 2);
twistyDev.keepStop = true;
const CRUISE = 28, pilot = twistyDev.autopilot({ speed: CRUISE });
twistyDev.freeze();
// (the speed blur smears the picture's edges, where the verge is)
if (game.graphics.setEffects) game.graphics.setEffects({ edgeBlur: false });
// (the group rode on while the place was built: it starts with the rider, 14 m apart up the road, as a ride does)
const crew = traffic.motorcycles.filter(bike => bike.direction === 1 && bike.bikeGroup && bike.rider);
crew.forEach((bike, k) => {
    // (not out of the bay that the leg began in: half way along that, it jumped to its lane)
    bike.bay = bike.pullLean = null;
    const units = env.route.toUnits(start + 16 + 14 * k);
    bike.currentSegment = Math.floor(units);
    bike.segmentProgress = units - Math.floor(units);
    bike.currentSpeed = 0;
    if (bike.updatePosition) bike.updatePosition();
});
let at = start, nextPicture = start, clock = 0, air = null, wheelie = false, crashed = false, stuckS = 0, lastS = start, taken = 0, lean = 0, turns = 0;
const restart = game.restartFromCheckpoint;
game.restartFromCheckpoint = function(why, ...rest) { note('put back', { why: String(why) }); return restart.call(this, why, ...rest); };
const begun = performance.now(), last = { x: rider.position.x, y: rider.position.y, z: rider.position.z };
const MAX = 60 * 60 * 40, spread = [];
let nextGap = start;
let past = 0;
// (the game takes the riding over up to EndShot.TUNING.handS, 10 s, after the line: a bike behind slow traffic needs them)
while (clock < MAX && !game.stopScene && past < 60 * 15) {
    if (rider.finished || at >= end) { past++; if (asked.has('to')) break; }
    game.paused = false;
    game.accumulatedTime = 0;
    const graphics = game.graphics, render = graphics.render;
    graphics.render = () => {};
    try { game.animate(); } finally { graphics.render = render; }
    clock++;
    if (game.stopScene) break;
    at = rider.routeS || at;
    // (the pilot sees no vehicle: a player slows behind one in the lane)
    if (clock % 6 === 0) {
        const sin = Math.sin(rider.yawAngle), cos = Math.cos(rider.yawAngle);
        let most = CRUISE;
        for (const it of [...traffic.cars, ...traffic.motorcycles]) {
            const group = groupOf(it);
            if (!group || !group.visible) continue;
            const x = group.position.x - rider.position.x, z = group.position.z - rider.position.z, ahead = x * sin + z * cos, beside = Math.abs(x * cos - z * sin);
            if (ahead > 0 && ahead < 90 && beside < 1.4 + ahead * 0.03 && Math.abs(group.position.y - rider.position.y) < 6) most = Math.min(most, Math.max(0, (it.wrecked ? 0 : it.direction < 0 ? CRUISE : it.currentSpeed || 0) + (ahead - 12) * 0.35));
        }
        pilot.speed = Math.max(0.1, most);
    }
    watch(clock);
    const p = rider.position, moved = Math.hypot(p.x - last.x, p.z - last.z), putBack = rider.pickup || game.crashPutBack || crashed;
    if (!putBack && moved > Math.abs(rider.speed) * DT + 0.6) note('bike jumps', { m: +moved.toFixed(2) });
    if (!putBack && !rider.isJumping && Math.abs(p.y - last.y) > 0.35) note('bike steps up or down', { m: +(p.y - last.y).toFixed(2) });
    last.x = p.x; last.y = p.y; last.z = p.z;
    if (!!rider.crashed !== crashed) { crashed = !!rider.crashed; if (crashed) { note('crash', { cause: String(rider.crashCause || ''), ms: +rider.speed.toFixed(1) }); picture(`crash ${Math.round(at - (env.startS || 0))}`); } }
    if (rider.isJumping && !air) air = { at: clock, y: p.y, top: p.y, ms: rider.speed };
    else if (air && rider.isJumping) air.top = Math.max(air.top, p.y);
    else if (air) { const s = (clock - air.at) * DT; if (s > 0.25) note('in the air', { s: +s.toFixed(2), up: +(air.top - air.y).toFixed(2), ms: +air.ms.toFixed(1) }); air = null; }
    if ((rider.wheelieAngle > 0.06) !== wheelie) { wheelie = !wheelie; if (wheelie) note('wheelie with no key', { ms: +rider.speed.toFixed(1) }); }
    const v = rider.leanVelocity || 0;
    if (Math.abs(v) > 0.25 && Math.sign(v) !== lean) { lean = Math.sign(v); turns++; }
    // (the height record counts the track on a railway bridge as land: a view with ground under it is under no land)
    if (clock % 6 === 0 && !env.hidden) {
        const c = game.camera.position, land = env.ground.tileHeight ? env.ground.tileHeight(c.x, c.z) : -Infinity;
        if (Number.isFinite(land) && c.y < land - 0.1 && !onGround(c) && !((env.tubeShareAt ? env.tubeShareAt(Math.max(0, rider.routeS)) : 0) > 0 || [-20, 20].some(d => env.tubeShareAt && env.tubeShareAt(Math.max(0, rider.routeS + d)) > 0)) && counts.under !== Math.floor(at / 20)) { counts.under = Math.floor(at / 20); note('view under the land', { m: +(land - c.y).toFixed(1) }); }
    }
    stuckS = Math.abs(at - lastS) > 2 ? 0 : stuckS + DT;
    if (stuckS === 0) lastS = at;
    if (stuckS > 90) { note('the pilot is stuck', { light: !!(env.roadworks && env.roadworks.works) }); await placeAt(at + 60); at = lastS = rider.routeS || at + 60; stuckS = 0; nextPicture = at; }
    // (how far up the road each of the group is: a player alone at a leg's end was first seen in the last picture)
    if (at >= nextGap) { spread.push([Math.round(at - (env.startS || 0)), +rider.speed.toFixed(0), ...crew.map(bike => Math.round(env.route.fromUnits(bike.currentSegment + bike.segmentProgress) - at))]); nextGap += 500; }
    if (at >= nextPicture) {
        const km = ((at - (env.startS || 0)) / 1000).toFixed(2);
        picture(`km ${km}`);
        if (taken % 4 === 1) picture(`km ${km} left`, 1.25);
        if (taken % 4 === 3) picture(`km ${km} right`, -1.25);
        taken++;
        nextPicture = at + every;
    }
    if (clock % 4 === 0) await breathe();
}
const ridden = { toM: Math.round(at - (env.startS || 0)), ofM: Math.round(env.endS - (env.startS || 0)), gameS: Math.round(clock * DT), leanTurnsPerKm: +(turns / Math.max(0.1, (at - start) / 1000)).toFixed(1) };

// The stop scene: a picture each 1.5 s, and what the vehicles and the bikes do in it
const scene = game.stopScene, bikes = [];
let sceneS = 0;
if (scene && number('scene', 1)) {
    const names = scene.riders.map((r, k) => r.player ? 'player' : `rider ${k}`), before = [];
    for (let k = 0; k < 60 * 45 && game.stopScene === scene; k++) {
        const graphics = game.graphics, render = graphics.render;
        graphics.render = () => {};
        game.accumulatedTime = 0;
        try { game.animate(); } finally { graphics.render = render; }
        sceneS += DT;
        scene.riders.forEach((r, n) => {
            const group = r.player ? r.bike.group : r.bike.bikeGroup;
            if (!group) return;
            const now = { x: group.position.x, y: group.position.y, z: group.position.z, yaw: group.rotation.y, shown: group.visible }, was = before[n];
            const row = bikes[n] || (bikes[n] = { who: names[n], turns: 0, side: 0, mostStepM: 0 });
            if (was && was.shown && now.shown) {
                const step = Math.hypot(now.x - was.x, now.z - was.z), rate = Math.atan2(Math.sin(now.yaw - was.yaw), Math.cos(now.yaw - was.yaw)) / DT;
                row.mostStepM = +Math.max(row.mostStepM, step).toFixed(2);
                if (step > 1.2) note('bike jumps in the scene', { who: names[n], m: +step.toFixed(1) });
                if (step > 0.01 && Math.abs(rate) > 0.12 && Math.sign(rate) !== row.side) { row.side = Math.sign(rate); row.turns++; }
            }
            before[n] = now;
        });
        if (k % 90 === 0 && k < 90 * 20) picture(`scene ${(k * DT).toFixed(1)} s`);
        if (k % 4 === 0) await breathe();
    }
} else if (!scene && number('scene', 1) && at >= end - 1) note('no stop scene', {});
keep();
delete counts.under;
pilot.on = false;
const wrecks = traffic.wrecks;
return { leg: env.stage.id, accidents: wrecks ? { ...wrecks.count, list: wrecks.log } : null, crew: crew.length, ridden, sceneS: Math.round(sceneS), wallS: Math.round((performance.now() - begun) / 1000), counts, events, bikes, spread, cameIn: bikes.filter(Boolean).length - 1, pictures };
