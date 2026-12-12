// world-look --phone --script tools/terrain-depth.js. The horizon sits 8 m below the tiles.
// Later draws behind a hillside must fail the depth test, even without the atmosphere's depth texture.
const renderer = game.renderer, gl = renderer.getContext();
if (!game.graphics.postEnabled) return { unavailable: 'No HDR scene target' };
const previous = renderer.getRenderTarget();
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, game.camera.near, game.camera.far);
const plane = new THREE.PlaneGeometry(2, 2);
const front = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ color: 0x00ff00 }));
const back = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ color: 0xff0000 }));
back.renderOrder = 1000;
scene.add(front, back);
const rows = [];
for (const atmosphereSupported of [false, true]) {
    const rig = Object.create(Graphics.prototype);
    rig.atmosphereSupported = atmosphereSupported;
    rig.setupPost();
    const target = rig.sceneTarget;
    target.setSize(32, 32);
    for (const samples of [0, 4]) {
        target.samples = samples;
        renderer.setRenderTarget(target);
        const bits = gl.getParameter(gl.DEPTH_BITS);
        for (const [near, far] of [[1000, 1000 + Horizon.SINK_M], [30000, camera.far - 100]]) {
            front.position.z = -near;
            back.position.z = -far;
            front.scale.setScalar(near);
            back.scale.setScalar(far);
            renderer.render(scene, camera);
            const pixels = new Uint16Array(32 * 32 * 4);
            renderer.readRenderTargetPixels(target, 0, 0, 32, 32, pixels);
            let hidden = 0, leaks = 0;
            for (let i = 0; i < pixels.length; i += 4) {
                if (pixels[i + 1] > pixels[i]) hidden++;
                if (pixels[i] > pixels[i + 1]) leaks++;
            }
            rows.push({ atmosphereSupported, samples, bits, near, far, hidden, leaks, error: gl.getError() });
        }
        renderer.setRenderTarget(previous);
        target.dispose();
    }
}
plane.dispose();
front.material.dispose();
back.material.dispose();
if (rows.some(row => row.bits < 24 || row.hidden !== 1024 || row.error)) throw new Error('Terrain depth: ' + JSON.stringify(rows));
return { rows };
