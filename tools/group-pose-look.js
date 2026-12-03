// Pictures of the group through the first hairpin and over a crest, from beside the road, with the riders as real
// bikes (Traffic.realRiders) or drawn on their plans (window.flatRiders)
window.probeCrew = true;
if (!window.twistyDev) { await new Promise((ok, no) => { const t = document.createElement('script'); t.src = 'tools/autopilot.js'; t.onload = ok; t.onerror = no; document.head.appendChild(t); }); }
const env = game.environment, route = env.route, T = game.traffic.constructor;
T.realRiders = !window.flatRiders;
const line = {};
const k = s => Math.abs(route.laneCurve(route.toUnits(s), 1, 0, 0, line).curvature);
const y = s => route.sample(s, {}).y;
let pin = null, crest = null;
for (let s = env.startS + 300; s < env.endS - 300 && !(pin && crest); s += 5) {
    if (!pin && k(s) > 0.12) pin = s + 8;
    if (!crest && s > env.startS + 400) {
        const up = (y(s) - y(s - 50)) / 50, down = (y(s + 50) - y(s)) / 50;
        if (up > 0.03 && down < -0.03) crest = s;
    }
}
const pictures = {}, notes = [];
const shoot = async (name, at, side, frames, mode) => {
    // The crew rides from the riders' places 250 m before the spot; the player follows them at the group's pace
    await placeAt(at - 260);
    twistyDev.autopilot({ speed: 12 });
    const p = route.sample(at, {});
    const nx = Math.cos(p.heading) * side, nz = -Math.sin(p.heading) * side;
    const cam = game.camera;
    const crew = () => game.traffic.motorcycles.filter(b => b.ride && b.bikeGroup.visible);
    let taken = 0;
    for (let i = 0; i < 60 * 70 && taken < frames; i++) {
        twistyDev.step(1);
        const near = crew().filter(b => b.bikeGroup.position.distanceTo(new THREE.Vector3(p.x, p.y, p.z)) < 14);
        if (!near.length || i % 20) continue;
        const b = near[0].bikeGroup.position;
        cam.position.set(p.x + nx, p.y + (mode === 'crest' ? 1.6 : 3.2), p.z + nz);
        cam.up.set(0, 1, 0);
        cam.lookAt(b.x, b.y + 0.7, b.z);
        cam.fov = 40; cam.updateProjectionMatrix();
        game.graphics.render(game.scene, cam);
        pictures[`${name}-${taken}`] = game.renderer.domElement.toDataURL('image/jpeg', 0.85);
        notes.push({ shot: `${name}-${taken}`, riders: near.map(r => ({ place: r.character.place, speed: +(r.currentSpeed).toFixed(1), pitchDeg: +(r.bikeGroup.rotation.x * 57.3).toFixed(1), rollDeg: +(r.bikeGroup.rotation.z * 57.3).toFixed(1), body: !!r.body && T.realRiders })) });
        taken++;
    }
};
if (pin) await shoot('hairpin', pin, 16, 6, 'pin');
if (crest) await shoot('crest', crest, 9, 6, 'crest');
return { pin, crest, notes, pictures, real: T.realRiders };
