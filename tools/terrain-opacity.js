// world-look --phone --script tools/terrain-opacity.js. Exercise the live land shaders on both WebGL versions.
// A solid patch must cover the clear colour, even when optional ground textures are disabled.
const results = [];
for (const api of ['webgl', 'webgl2']) {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext(api, { alpha: true });
    if (!gl) {
        results.push({ api, unavailable: true });
        continue;
    }
    const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
    const size = 64;
    renderer.setSize(size, size, false);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 50);
    camera.position.set(0, 5, 0);
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);
    const plane = new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2);
    plane.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(12).fill(0.4), 3));
    plane.setAttribute('clump', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
    scene.add(new THREE.AmbientLight(0xffffff));
    const mesh = new THREE.Mesh(plane, TerrainMesh.material());
    scene.add(mesh);
    for (const [name, material] of [['tile', TerrainMesh.material()], ['horizon', Horizon.material()]]) {
        mesh.material = material;
        renderer.setClearColor(0xff00ff, 0);
        renderer.render(scene, camera);
        const pixels = new Uint8Array(size * size * 4);
        gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        let holes = 0;
        for (let i = 3; i < pixels.length; i += 4) if (pixels[i] !== 255) holes++;
        const p = renderer.properties.get(material).currentProgram;
        const d = p && p.diagnostics;
        const touch = typeof game !== 'undefined' && game.quality?.device?.touch;
        const arrays = touch && p && gl.getUniformLocation(p.program, 'tGroundAlbedo') !== null;
        results.push({ api, name, holes, arrays, total: size * size, error: gl.getError(),
            vertex: d && d.vertexShader.log.slice(0, 240), fragment: d && d.fragmentShader.log.slice(0, 240) });
    }
    // A solid hill is of little use if its road or bridges fail on the same context.
    if (typeof game !== 'undefined') {
        renderer.compile(game.scene, game.camera);
        const failed = renderer.info.programs.filter(p => p.diagnostics?.runnable === false);
        results.push({ api, programs: renderer.info.programs.length, failed: failed.map(p => {
            const d = p.diagnostics;
            return [p.name, (d.vertexShader.log || d.fragmentShader.log || d.programLog).slice(0, 240)];
        }) });
    }
    plane.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
}
if (!results.some(r => r.total) || results.some(r => r.holes || r.arrays || r.error || r.failed?.length)) {
    throw new Error(`Terrain or ride shader failure: ${JSON.stringify(results)}`);
}
return { results };
