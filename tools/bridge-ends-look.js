// A world-look script (tools/terrain-check.mjs world-look --script tools/bridge-ends-look.js [--query bridgeEnds=<s,s>]):
// pictures of the land at the ride's bridge ends for the critic rounds (.agent/system/world.md, "A bridge's end stands
// on its own land"). For each bridge of the ride (rows with the bridge bit), or only those whose first row's s is
// within 15 m of one named in `bridgeEnds`, from the far chase 12 and 28 m before its first row and from each side of each end,
// 16 m out, 8 m back and 4 m up, looking at the end
const env = game.environment, route = env.route, points = route.points;
const pictures = {}, said = { shots: [] };
const grab = name => { pictures[name] = game.graphics.renderer.domElement.toDataURL('image/jpeg', 0.85); };
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
game.worldLinger = false;
const asked = (new URLSearchParams(location.search).get('bridgeEnds') || '').split(',').filter(Boolean).map(Number);
const runs = [];
for (let i = 0; i < points.length; i++) {
    if (!(points[i].bits & 2)) continue;
    let j = i;
    while (j + 1 < points.length && points[j + 1].bits & 2) j++;
    if (!asked.length || asked.some(s => Math.abs(points[i].s - s) < 15)) runs.push([i, j]);
    i = j;
}
for (const [i, j] of runs) {
    const s0 = points[i].s, s1 = points[j].s, tag = `b${Math.round(s0)}`;
    for (const back of [12, 28]) {
        if (s0 - back <= env.startS) continue;
        game.setCameraView('far');
        await placeAt(s0 - back);
        game.worldCamera.reset(game.vehicle.yawAngle);
        twistyDev.step(30, { render: false });
        twistyDev.step(1, { render: true });
        grab(`${tag}-chase${back}`);
    }
    for (const [end, s] of [['in', s0], ['out', s1]]) {
        const p = route.sample(s, {});
        const fx = Math.sin(p.heading), fz = Math.cos(p.heading), rx = Math.cos(p.heading), rz = -Math.sin(p.heading);
        const back = end === 'in' ? -1 : 1;
        for (const side of [-1, 1]) {
            const x = p.x + rx * side * 16 + fx * back * 8, z = p.z + rz * side * 16 + fz * back * 8;
            const ground = env.ground.groundY(x, z, null);
            const y = Math.max(ground + 2, p.y + 4);
            const bearing = Math.atan2(p.x - x, -(p.z - z)) * 180 / Math.PI;
            const pitch = Math.atan2(p.y - 2 - y, Math.hypot(p.x - x, p.z - z)) * 180 / Math.PI;
            await twistyDev.viewPose({ x, y, z, bearing, pitch, vfov: 55 });
            grab(`${tag}-${end}-${side < 0 ? 'l' : 'r'}`);
        }
    }
    said.shots.push({ tag, s0: Math.round(s0), s1: Math.round(s1) });
}
return { said, pictures };
