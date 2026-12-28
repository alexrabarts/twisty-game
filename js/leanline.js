// LeanLine: debug mode's view of the bike's calculated path (Vehicle.pathAhead, the handling test's: js/world/leantest.js).
// A band on the road, red where the path runs out of road on the outside of the bike's turn (Vehicle.saveOut), green
// otherwise: also over the inside edge, which turning less mends. And a line of text with the lean rate in force. I steps through: off, the line, the line on a bike without the faster lean. [ and ] change how much
// faster the bike leans at the most. While the handling test runs, the test says which bike it is and I only shows the line
const LeanLine = {
    KEY: 'KeyI',
    LESS: 'BracketLeft',
    MORE: 'BracketRight',
    WIDE_M: 0.35,
    OVER_M: 0.12,
    // The path counts as off the road from this share of the help up
    OFF: 0.05,
    GREEN: 0x2ee66b,
    RED: 0xff3b30,
    // 0 off, 1 the faster lean, 2 the plain bike
    mode: 0,
    gain: null,
    mesh: null,
    label: null,

    // One of the keys; false where it is not one of them
    press(code, testing) {
        if (code === LeanLine.KEY) LeanLine.mode = testing ? (LeanLine.mode ? 0 : 1) : (LeanLine.mode + 1) % 3;
        else if (LeanLine.mode && (code === LeanLine.LESS || code === LeanLine.MORE)) LeanLine.gain = Math.max(0, Math.min(9, LeanLine.most() + (code === LeanLine.MORE ? 0.5 : -0.5)));
        else return false;
        return true;
    },

    most() { return LeanLine.gain === null ? LeanTest.RULE.gain : LeanLine.gain; },

    // Whether the bike is not the one every ride has
    changed() { return LeanLine.mode === 2 || (LeanLine.mode === 1 && LeanLine.most() !== LeanTest.RULE.gain); },

    // Before the bike's step, after the handling test's own: the path is read, and helped unless the bike is the plain one
    before(vehicle, testing) {
        if (!LeanLine.mode) { if (vehicle.savePath) vehicle.savePath.points = null; return; }
        vehicle.saveLean = { ...LeanTest.RULE, on: testing ? !!(vehicle.saveLean && vehicle.saveLean.on) : LeanLine.mode === 1, gain: LeanLine.most() };
        const path = vehicle.savePath || (vehicle.savePath = {});
        if (!path.points) path.points = new Float32Array(64);
    },

    // Whether the path runs out of road on the outside
    off(vehicle) { return (vehicle.saveOut || 0) > LeanLine.OFF; },

    // Whether it cuts over the inside edge
    inside(vehicle, path) { return !LeanLine.off(vehicle) && Math.max(path.offLeft || 0, path.offRight || 0) > LeanLine.OFF; },

    // Once a frame
    draw(scene, vehicle, ground) {
        const path = vehicle && vehicle.savePath, on = LeanLine.mode && path && path.points && path.n > 1 && !vehicle.crashed;
        if (LeanLine.mesh) LeanLine.mesh.visible = !!on;
        LeanLine.say(on ? vehicle : null, path);
        if (!on) return;
        const room = path.points.length / 2 + 1;
        let mesh = LeanLine.mesh;
        if (!mesh) {
            const geometry = new THREE.BufferGeometry(), index = [];
            geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(room * 6), 3));
            for (let i = 0; i + 1 < room; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
            geometry.setIndex(index);
            // (seen through whatever stands before it: the path often ends below the road's edge)
            mesh = LeanLine.mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
            mesh.name = 'lean-line';
            mesh.frustumCulled = false;
            mesh.userData.skipCulling = true;
            mesh.renderOrder = 999;
        }
        if (mesh.parent !== scene) scene.add(mesh);
        const array = mesh.geometry.attributes.position.array, at = i => (i < 0 ? [vehicle.position.x, vehicle.position.z] : [path.points[i * 2], path.points[i * 2 + 1]]);
        for (let i = 0; i <= path.n; i++) {
            const [x, z] = at(i - 1), a = at(Math.max(-1, i - 2)), b = at(Math.min(path.n - 1, i)), len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            const nx = (b[1] - a[1]) / len * LeanLine.WIDE_M / 2, nz = -(b[0] - a[0]) / len * LeanLine.WIDE_M / 2;
            const y = (i ? ground.groundY(x, z, null) : vehicle.position.y) + LeanLine.OVER_M;
            array.set([x - nx, y, z - nz, x + nx, y, z + nz], i * 6);
        }
        mesh.geometry.setDrawRange(0, path.n * 6);
        mesh.geometry.attributes.position.needsUpdate = true;
        mesh.material.color.setHex(LeanLine.off(vehicle) ? LeanLine.RED : LeanLine.GREEN);
    },

    say(vehicle, path) {
        if (!vehicle) { if (LeanLine.label) LeanLine.label.hidden = true; return; }
        let label = LeanLine.label;
        if (!label) {
            label = LeanLine.label = document.createElement('div');
            label.className = 'lean-line-label';
            document.body.appendChild(label);
        }
        const off = LeanLine.off(vehicle), help = vehicle.saveLean && vehicle.saveLean.on;
        const text = `${off ? 'RUNNING WIDE' : LeanLine.inside(vehicle, path) ? 'Inside edge' : 'On course'} · lean rate ×${(vehicle.saveTimes || 1).toFixed(1)}${help ? ` (most ×${1 + LeanLine.most()})` : ' (plain bike)'} · ${Math.round(Math.abs(vehicle.leanVelocity) * 180 / Math.PI)}°/s`;
        label.hidden = false;
        label.classList.toggle('is-off', off);
        if (label.textContent !== text) label.textContent = text;
    }
};
