// A world-look script (tools/terrain-check.mjs world-look --script tools/carpark-look.js): pictures of the car parks of a
// stage, for their before and after. Each car park is a stop's area (manifest.stops, StopArea) or a mapped car park
// beside the ride (a place of kind `carpark`). At each: the far chase on the ride 60 m before it and 20 m past it, and
// two views from 25 m over the ground 50 m out, looking down on it from the ride's two sides. `&carparks=<ids>` in the
// page's query names the stops or places to take (by id)
const env = game.environment, route = env.route;
const pictures = {}, said = { shots: [] };
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
game.worldLinger = false;
const grab = name => { pictures[name] = game.graphics.renderer.domElement.toDataURL('image/webp', 0.85); };
const lo = env.startS + 20, hi = env.endS - 20;
const asked = (new URLSearchParams(location.search).get('carparks') || '').split(',').filter(Boolean);
const nearestS = (x, z) => {
    let best = null;
    for (const p of route.points) {
        const d = Math.hypot(p.x - x, p.z - z);
        if (!best || d < best.d) best = { d, s: p.s };
    }
    return best;
};
const lots = [];
for (const area of env.stopAreas || []) {
    const [x0, z0, x1, z1] = area.box, x = (x0 + x1) / 2, z = (z0 + z1) / 2, n = nearestS(x, z);
    if (!n || n.d > 150) continue;
    lots.push({ id: area.stop.id, x, z, s: n.s, size: Math.max(x1 - x0, z1 - z0) });
}
for (const place of env.places.list.filter(p => p.kind === 'carpark')) {
    const p = route.sample(place.s + place.length / 2, {});
    lots.push({ id: place.id, x: p.x, z: p.z, s: place.s + place.length / 2, size: place.length });
}
const chase = async (s, name) => {
    game.setCameraView('far');
    await placeAt(Math.min(hi, Math.max(lo, s)));
    game.worldCamera.reset(game.vehicle.yawAngle);
    twistyDev.step(30, { render: false });
    env.streamer && env.streamer.pump && env.streamer.pump(Infinity);
    twistyDev.step(1, { render: true });
    grab(name);
};
for (const lot of lots) {
    if (asked.length && !asked.includes(lot.id)) continue;
    await chase(lot.s - 60, `${lot.id}-chase-in`);
    const p = route.sample(Math.min(hi, Math.max(lo, lot.s)), {});
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading), rx = fz, rz = -fx;
    const back = 30 + lot.size * 0.4;
    const gy = env.ground.groundY(lot.x, lot.z, null);
    const look = async (ex, ey, ez, name, tx = lot.x, tz = lot.z, ty = gy) => {
        const bearing = Math.atan2(tx - ex, -(tz - ez)) * 180 / Math.PI;
        const pitch = -Math.atan2(ey - ty, Math.hypot(tx - ex, tz - ez)) * 180 / Math.PI;
        // (the parked vehicles' levels follow the eye, as they follow the bike: ParkedCars.eye)
        if (env.carPark) { env.carPark.parked.eye = { x: ex, z: ez }; env.carPark.parked.last = null; }
        await twistyDev.viewPose({ x: ex, y: ey, z: ez, bearing, pitch, vfov: 55 });
        await new Promise(r => setTimeout(r, 300));
        await twistyDev.viewPose({ x: ex, y: ey, z: ez, bearing, pitch, vfov: 55 });
        grab(name);
        // (what the car park draws now, and the window's own counts, at each view)
        if (env.carPark) (said.cost = said.cost || []).push({ name, park: Math.round(env.carPark.drawnTriangles), ...env.counts() });
    };
    for (const [tag, sign] of [['above-left', 1], ['above-right', -1]]) {
        const ex = lot.x + rx * sign * back - fx * back * 0.5, ez = lot.z + rz * sign * back - fz * back * 0.5;
        await look(ex, gy + 18 + lot.size * 0.15, ez, `${lot.id}-${tag}`);
    }
    // In the area's own frame (its rows along u): low over it from each end of its long axis, and at a rider's eye
    // standing in it, looking along an aisle
    const plan = env.carPark && (env.carPark.lots.find(l => l.area.stop.id === lot.id) || {}).plan;
    if (plan && plan.frame) {
        const f = plan.frame, half = lot.size / 2;
        for (const [tag, sign] of [['low-a', 1], ['low-b', -1]]) {
            const ex = f.cx + f.ux * sign * (half + 10), ez = f.cz + f.uz * sign * (half + 10);
            await look(ex, env.ground.groundY(f.cx, f.cz, null) + 9, ez, `${lot.id}-${tag}`, f.cx, f.cz);
        }
        // Down on a row of bays from 9 m, near the middle of the area
        const bays = plan.bays.slice().sort((a, b) => Math.hypot(a.x - f.cx, a.z - f.cz) - Math.hypot(b.x - f.cx, b.z - f.cz));
        if (bays.length) {
            const b = bays[0], by = env.ground.groundY(b.x, b.z, null);
            await look(b.x - Math.sin(b.heading) * 7, by + 9, b.z - Math.cos(b.heading) * 7, `${lot.id}-top`, b.x, b.z, by);
        }
        const lane = plan.lanes[0];
        if (lane) {
            const ey = env.ground.groundY(lane.ax, lane.az, null) + 1.6;
            await look(lane.ax, ey, lane.az, `${lot.id}-eye`, lane.bx, lane.bz, ey - 1.2);
            await look(lane.bx, ey, lane.bz, `${lot.id}-eye-back`, lane.ax, lane.az, ey - 1.2);
        }
    }
    const parked = env.carPark ? env.carPark.parked.vehicles.filter(v => v.area === lot.id) : [];
    said.shots.push({ id: lot.id, s: Math.round(lot.s), x: Math.round(lot.x), z: Math.round(lot.z), size: Math.round(lot.size), parked: parked.length, kinds: parked.reduce((o, v) => ({ ...o, [v.kind]: (o[v.kind] || 0) + 1 }), {}) });
}
if (env.carPark) said.meshes = [...env.carPark.parked.group.children].map(m => `${m.name}:${m.count}`);
if (env.carPark) env.carPark.parked.eye = null;
return { said, pictures };
