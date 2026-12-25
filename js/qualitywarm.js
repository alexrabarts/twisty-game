// QualityWarm: a graphics level is made ready before it is in force, so the change is not seen as a pause.
//
// A program has the shadow chunks of so many lights or none, and the graphics card keeps a pipeline for each sample
// count, so the first frame of a level with other shadows or samples compiled every material of the world: up to 2.5 s
// (js/quality.js; measured on the Mac mini, 25 December 2026). Here that work goes over many frames, with the old level
// still drawn: every material is compiled as the new level will ask for it, in the driver's own threads, and then drawn
// once into a target of a few pixels. Only then is the level put in force (Game.applyQuality).
class QualityWarm {
    // The most materials a frame compiles and draws: few, as the graphics process does most of that work after the call
    // returns, and the frame waits for it there (as many as fitted in FRAME_MS held one frame for 335 ms)
    static get COMPILES() { return 6; }
    static get DRAWS() { return 4; }

    // The most a frame draws of the meshes whose materials have been drawn already: only their geometry goes to the card
    static get MORE() { return 40; }

    // The time a frame gives it (ms), and the longest it waits for the driver before the level goes in force anyway (ms)
    static get FRAME_MS() { return 3; }
    static get WAIT_MS() { return 6000; }

    // What a level's programs and pipelines are chosen by: `sun`, whether shadows are drawn, `far`, whether the second
    // light throws one, and the samples of the scene's target (`msaa`)
    static same(a, b) { return a.sun === b.sun && a.far === b.far && a.msaa === b.msaa; }

    // `list`: one mesh for each material to make ready. `more`: others of the same materials, drawn once too so that their
    // geometry is on the card (the menu's place, which has never been drawn: Game.stepGaragePlace)
    constructor(game, state, done, now = performance.now(), list = QualityWarm.materials(game.scene), more = []) {
        this.game = game;
        this.state = state;
        this.done = done;
        this.began = now;
        this.list = list;
        this.more = more;
        this.at = 0;
        this.programs = new Set();
        this.phase = 'compile';
        this.scene = this.stage();
        this.target = new THREE.WebGLRenderTarget(4, 4, { ...game.graphics.sceneTarget && { type: game.graphics.sceneTarget.texture.type, format: game.graphics.sceneTarget.texture.format, colorSpace: game.graphics.sceneTarget.texture.colorSpace }, depthBuffer: true, samples: state.msaa });
        if (game.graphics.sceneTarget && game.graphics.sceneTarget.depthTexture) this.target.depthTexture = game.graphics.sceneTarget.depthTexture.clone();
    }

    // One mesh for each material as each kind of mesh draws it, the lightest there is
    static materials(root) {
        const found = new Map();
        root.traverse(o => {
            if (!(o.isMesh || o.isPoints || o.isLine) || !o.material || !o.geometry) return;
            const kind = `${o.isInstancedMesh ? (o.instanceColor ? 'ic' : 'i') : ''}${o.isSkinnedMesh ? 's' : ''}${o.isPoints ? 'p' : ''}${o.isLine ? 'l' : ''}${o.receiveShadow ? 'r' : ''}${Object.keys(o.geometry.attributes).sort().join()}`;
            const size = o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position ? o.geometry.attributes.position.count : 0;
            // (an instanced mesh with nothing in it yet counts too: a car or a tree comes into it later)
            if (!size) return;
            const key = `${[].concat(o.material).map(m => m.uuid).join()}|${kind}`, held = found.get(key);
            if (!held || size < held.size) found.set(key, { mesh: o, size });
        });
        return [...found.values()].map(f => f.mesh);
    }

    // A scene of its own with the lights the new level will have: the world's scene keeps its own
    stage() {
        const from = this.game.scene, scene = new THREE.Scene();
        scene.fog = from.fog;
        scene.environment = from.environment;
        scene.matrixWorldAutoUpdate = false;
        from.traverseVisible(o => {
            if (!o.isLight) return;
            const light = o.clone(false);
            light.matrixAutoUpdate = false;
            light.matrixWorld.copy(o.matrixWorld);
            if (light.target) light.target = o.target;
            // (the sun keeps its flag: without shadows only the renderer's map is off, and the program counts the flag)
            if (o === this.game.distantLight) light.castShadow = this.state.far;
            scene.add(light);
        });
        this.holder = new THREE.Group();
        this.holder.matrixWorldAutoUpdate = false;
        scene.add(this.holder);
        return scene;
    }

    // The mesh again, for the holder: the same geometry and material (one instance), and none of its hooks
    static double(o) {
        let mesh;
        if (o.isInstancedMesh) {
            mesh = new THREE.InstancedMesh(o.geometry, o.material, 1);
            mesh.instanceMatrix = o.instanceMatrix;
            mesh.instanceColor = o.instanceColor;
        } else if (o.isSkinnedMesh) {
            mesh = new THREE.SkinnedMesh(o.geometry, o.material);
            mesh.bind(o.skeleton, o.bindMatrix);
        } else mesh = new (o.isPoints ? THREE.Points : o.isLineSegments ? THREE.LineSegments : o.isLine ? THREE.Line : THREE.Mesh)(o.geometry, o.material);
        mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = mesh.frustumCulled = false;
        mesh.matrixWorld.copy(o.matrixWorld);
        mesh.receiveShadow = o.receiveShadow;
        return mesh;
    }

    // Runs `act` with the renderer as the new level sets it, and puts it back
    as(act) {
        const r = this.game.renderer, map = r.shadowMap, held = [map.enabled, map.autoUpdate, map.needsUpdate, r.getRenderTarget()];
        map.enabled = this.state.sun;
        map.autoUpdate = map.needsUpdate = false;
        r.setRenderTarget(this.target);
        try {
            act(r);
        } finally {
            r.setRenderTarget(held[3]);
            [map.enabled, map.autoUpdate, map.needsUpdate] = held;
            this.holder.clear();
        }
    }

    // One frame's share. True when the level is ready and in force
    step(now = performance.now()) {
        if (this.phase === 'compile') {
            this.as(r => {
                const until = now + QualityWarm.FRAME_MS;
                for (let n = 0; n < QualityWarm.COMPILES && this.at < this.list.length && performance.now() < until; n++) {
                    const o = this.list[this.at++];
                    if (!o.parent) continue;
                    this.holder.clear();
                    this.holder.add(QualityWarm.double(o));
                    r.compile(this.holder, this.game.camera, this.scene);
                    for (const m of [].concat(o.material)) { const p = r.properties.get(m).currentProgram; if (p) this.programs.add(p); }
                }
            });
            if (this.at >= this.list.length) this.phase = 'wait';
            return false;
        }
        if (this.phase === 'wait') {
            for (const p of this.programs) if (!p.isReady || p.isReady()) this.programs.delete(p);
            if (this.programs.size && now - this.began < QualityWarm.WAIT_MS) return false;
            this.phase = 'draw';
            this.at = 0;
            return false;
        }
        const list = this.phase === 'draw' ? this.list : this.more, most = this.phase === 'draw' ? QualityWarm.DRAWS : QualityWarm.MORE;
        this.as(r => {
            const until = now + QualityWarm.FRAME_MS;
            for (let n = 0; n < most && this.at < list.length && performance.now() < until; n++) {
                const o = list[this.at++];
                if (!o.parent) continue;
                this.holder.clear();
                this.holder.add(QualityWarm.double(o));
                r.render(this.scene, this.game.camera);
            }
        });
        if (this.at < list.length) return false;
        if (this.phase === 'draw' && this.more.length) {
            this.phase = 'more';
            this.at = 0;
            return false;
        }
        this.drop();
        this.done();
        return true;
    }

    drop() {
        this.holder.clear();
        if (this.target.depthTexture) this.target.depthTexture.dispose();
        this.target.dispose();
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { QualityWarm };
