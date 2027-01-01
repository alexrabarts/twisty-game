// VrRide: a leg ridden in a headset (WebXR), sitting on the bike in first person. The Quest's browser is the target.
//
// "Enter VR" shows on a ride where the browser has a headset, and never on a phone. The session drives Game.animate in place of the page's own
// frames, and Graphics.render hands the last draw to VrRide.draw. The scene is drawn straight to the headset by the path
// for devices without a float target (Graphics.postEnabled false): bloom, haze passes, mirrors in the lakes and rain on
// the visor would each be drawn over both eyes, and a headset has about 14 ms for a frame.
//
// Comfort: the head moves with the bike and turns with its heading, and never rolls or pitches with it. While the rider
// is down the view stands still and goes dark. A dialog cannot be seen in the headset, so one that opens ends the session.
class VrRide {
    // The rider's eyes over the ground and back from the middle of the bike (m), and how much of the bike's lean moves
    // them sideways (none of it tilts them)
    static get EYE() { return Object.freeze({ up: 1.56, back: 0.22, lean: 0.6 }); }
    // Dark at a fall and clear again after it (s), and how dark
    static get FADE() { return Object.freeze({ s: 0.25, most: 0.92 }); }
    static get LEVEL() { return 'lowest'; }
    // (45,000 triangles of cabins and ropes, a tenth of the view at Andermatt)
    static get LEFT_OUT() { return ['cablecars']; }
    static get RATE_HZ() { return 72; }
    // The Quest's controllers (the xr-standard mapping): the trigger, the stick's axes, A or X, B or Y
    static get PAD() { return Object.freeze({ trigger: 0, axisX: 2, first: 4, second: 5 }); }

    static get possible() { return typeof navigator !== 'undefined' && !!navigator.xr; }

    static get headsetBrowser() { return typeof navigator !== 'undefined' && /OculusBrowser/.test(navigator.userAgent || ''); }

    // A phone or a tablet. Chrome on Android says it has a headset (it means a cardboard viewer), and a headset's own
    // browser has Android in its name too
    static get phone() {
        if (typeof navigator === 'undefined') return false;
        const name = navigator.userAgent || '';
        return /Android|iPhone|iPad|iPod|Mobile/.test(name) && !/OculusBrowser|PicoBrowser|Wolvic/.test(name);
    }

    // The canvas for a renderer that a headset may use: three makes the headset's picture with the samples and the depth
    // the page's canvas has, and the game's canvas has neither (its scene is drawn to a target of its own)
    static canvas() {
        const canvas = document.createElement('canvas'), get = canvas.getContext;
        canvas.getContext = (type, options) => {
            const gl = get.call(canvas, type, options);
            if (gl) {
                const own = gl.getContextAttributes.bind(gl);
                gl.getContextAttributes = () => ({ ...own(), antialias: true, depth: true });
            }
            return gl;
        };
        return canvas;
    }

    // What the controllers ask for. `sources`: [{ handedness, gamepad }]. Left is positive, as the steer keys have it
    static read(sources) {
        const P = VrRide.PAD, out = { steer: 0, throttle: 0, brake: 0, restart: false, leave: false };
        for (const { handedness, gamepad } of sources) {
            if (!gamepad || !gamepad.buttons) continue;
            const right = handedness === 'right', pull = GamepadInput.trigger(gamepad.buttons[P.trigger]);
            if (right) out.throttle = Math.max(out.throttle, pull);
            else out.brake = Math.max(out.brake, pull);
            const axes = gamepad.axes || [], x = GamepadInput.stick(axes.length > P.axisX ? axes[P.axisX] : axes[0]);
            if (Math.abs(x) > Math.abs(out.steer)) out.steer = -x;
            const down = k => !!(gamepad.buttons[k] && gamepad.buttons[k].pressed);
            if (right && down(P.first)) out.restart = true;
            if (right && down(P.second)) out.leave = true;
        }
        return out;
    }

    // Where the eyes are and which way the bike heads. `forward` and `left`: the bike's own axes in the world
    static eye(at, forward, left, out = {}) {
        const E = VrRide.EYE, l = Math.hypot(forward.x, forward.z) || 1, fx = forward.x / l, fz = forward.z / l;
        // (the bike's top goes sideways by the sine of its lean, which is how far its left axis dips)
        const lean = Math.max(-1, Math.min(1, left.y)) * E.up * E.lean;
        out.x = at.x - fx * E.back - fz * lean;
        out.y = at.y + E.up;
        out.z = at.z - fz * E.back + fx * lean;
        // (a camera looks down -z)
        out.yaw = Math.atan2(-fx, -fz);
        return out;
    }

    constructor(game) {
        this.game = game;
        this.session = null;
        this.held = {};
        this.dark = 0;
        this.input = null;
        if (VrRide.possible && !VrRide.phone) this.offer();
    }

    get on() { return !!this.session; }

    async offer() {
        let can = false;
        try { can = await navigator.xr.isSessionSupported('immersive-vr'); } catch (error) { console.warn('VR: the browser did not say whether it has a headset', error); }
        if (!can) return;
        const button = this.button = document.createElement('button');
        button.id = 'vrButton';
        button.type = 'button';
        button.textContent = 'Enter VR';
        button.hidden = true;
        button.addEventListener('click', () => { button.blur(); this.enter(); });
        document.body.appendChild(button);
        setInterval(() => { button.hidden = !this.ready(); }, 300);
    }

    // On a world ride, by the WebGL renderer (WebGPU in a headset is still an experiment in the Quest's browser)
    ready() {
        const g = this.game, dialog = this.dialog();
        return !this.session && !!g.animationFrameId && !!g.vehicle && !!(g.environment && g.environment.isWorld) && !g.finished && !g.stopScene && !dialog && !(g.renderer.capabilities && g.renderer.capabilities.isWebGPU);
    }

    dialog() { return typeof Modals !== 'undefined' && Modals.top ? Modals.top() : null; }

    async enter() {
        if (this.session || this.entering) return;
        this.entering = true;
        let session = null;
        try {
            // (asked for inside the click: a browser refuses it later)
            session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'layers'] });
            await this.begin(session);
        } catch (error) {
            console.error('VR: the headset did not start', error);
            this.leave();
            if (session) session.end().catch(() => {});
            if (this.button) { this.button.textContent = 'VR did not start'; setTimeout(() => { this.button.textContent = 'Enter VR'; }, 4000); }
        }
        this.entering = false;
    }

    async begin(session) {
        const g = this.game, r = g.renderer, look = g.graphics;
        this.kept = { post: look.postEnabled, tone: r.toneMapping, space: r.outputColorSpace, fixed: g.quality ? g.quality.fixed : null, level: g.quality ? g.quality.level : 0 };
        if (g.quality) g.quality.fix(VrRide.LEVEL, performance.now());
        look.postEnabled = false;
        r.toneMapping = THREE.ACESFilmicToneMapping;
        r.outputColorSpace = THREE.SRGBColorSpace;
        look.skyMaterial.toneMapped = true;
        look.skyMaterial.needsUpdate = true;
        this.build();
        r.xr.setReferenceSpaceType('local');
        r.xr.setFoveation(1);
        // (three gives the page's canvas its size back in its own answer to the end, which comes after this one)
        session.addEventListener('end', () => setTimeout(() => this.leave(), 0));
        await r.xr.setSession(session);
        r.xr.setFoveation(1);
        // (only the last draw is the headset's: the shadow, sky and light passes are drawn as on a page)
        r.xr.enabled = false;
        this.session = session;
        if (session.updateTargetFrameRate && [...(session.supportedFrameRates || [])].includes(VrRide.RATE_HZ)) session.updateTargetFrameRate(VrRide.RATE_HZ).catch(error => console.warn('VR: frame rate', error));
        document.body.classList.add('vr');
        cancelAnimationFrame(g.animationFrameId);
        r.setAnimationLoop(() => this.frame());
    }

    // The page's own frames stop while a headset is on, so the session's drive the game
    frame() {
        const g = this.game;
        if (!g.environment || !g.vehicle) return this.stop();
        this.controls();
        g.animate();
        if (g.paused || g.finished || this.dialog()) this.stop();
    }

    stop() { if (this.session) this.session.end().catch(error => console.warn('VR: end', error)); }

    leave() {
        const g = this.game, r = g.renderer, look = g.graphics, kept = this.kept;
        const was = this.session;
        this.session = null;
        this.input = null;
        document.body.classList.remove('vr');
        if (!kept) return;
        this.kept = null;
        r.setAnimationLoop(null);
        r.xr.enabled = false;
        look.postEnabled = kept.post;
        r.toneMapping = kept.tone;
        r.outputColorSpace = kept.space;
        look.skyMaterial.toneMapped = !kept.post;
        look.skyMaterial.needsUpdate = true;
        if (g.vehicle && g.vehicle.rider) g.vehicle.rider.visible = true;
        if (this.rig) this.rig.removeFromParent();
        if (g.quality) {
            g.quality.fix(kept.level, performance.now());
            if (kept.fixed === null) g.quality.release(performance.now());
        }
        if (g.onWindowResize) g.onWindowResize();
        if (was && g.environment && g.vehicle) {
            g.clock.getDelta();
            g.animationFrameId = requestAnimationFrame(() => g.animate());
        }
    }

    controls() {
        const now = VrRide.read([...(this.session.inputSources || [])]);
        this.input = now;
        const fresh = name => { const down = now[name] && !this.held[name]; this.held[name] = now[name]; return down; };
        if (fresh('restart') && this.game.input.pad) this.game.input.pad.press('KeyC');
        if (fresh('leave')) this.stop();
    }

    build() {
        if (this.rig) return;
        this.rig = new THREE.Group();
        this.camera = new THREE.PerspectiveCamera(80, 1, 0.08, this.game.camera.far);
        this.rig.add(this.camera);
        const plain = options => new THREE.MeshBasicMaterial({ fog: false, toneMapped: false, transparent: true, ...options });
        this.shade = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), plain({ color: 0x000000, side: THREE.BackSide, depthTest: false, depthWrite: false }));
        this.shade.renderOrder = 1e6;
        this.shade.visible = false;
        this.camera.add(this.shade);
        const canvas = this.panelCanvas = document.createElement('canvas');
        canvas.width = 512; canvas.height = 256;
        this.panelTexture = new THREE.CanvasTexture(canvas);
        this.panelTexture.colorSpace = THREE.SRGBColorSpace;
        this.panel = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.15), plain({ map: this.panelTexture }));
        this.panel.position.set(0, -0.42, -0.72);
        this.panel.rotation.x = -0.6;
        this.rig.add(this.panel);
    }

    // The speed, the leg's time and the last second's frames, on a small screen over the bars
    write(now) {
        if (now - (this.wroteAt || 0) < 200) return;
        this.wroteAt = now;
        const g = this.game, c = this.panelCanvas.getContext('2d'), speed = Math.round(Math.abs(g.vehicle.speed) * 2.23694), ms = Math.max(0, g.raceElapsed());
        const time = `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
        c.fillStyle = '#0b0f12'; c.fillRect(0, 0, 512, 256);
        c.fillStyle = '#f4f7f8'; c.textBaseline = 'middle';
        c.font = '700 150px system-ui, sans-serif'; c.textAlign = 'right'; c.fillText(String(speed), 290, 110);
        c.font = '600 44px system-ui, sans-serif'; c.textAlign = 'left'; c.fillText('mph', 306, 150);
        c.fillText(time, 306, 70);
        c.fillStyle = g.fps && g.fps < 68 ? '#ffb454' : '#8fd6a8'; c.font = '500 36px system-ui, sans-serif';
        c.fillText(`${g.fps || 0} fps`, 32, 222);
        this.panelTexture.needsUpdate = true;
    }

    place(now) {
        const v = this.game.vehicle, rig = this.rig, m = v.group.matrixWorld.elements, dt = Math.min(0.1, (now - (this.placedAt || now)) / 1000);
        this.placedAt = now;
        const down = !!(v.crashed || this.game.crashCine);
        if (!down || !this.standing) {
            v.group.updateWorldMatrix(true, false);
            const eye = VrRide.eye({ x: m[12], y: m[13], z: m[14] }, { x: m[8], z: m[10] }, { y: m[1] }, this.pose || (this.pose = {}));
            rig.position.set(eye.x, eye.y, eye.z);
            rig.rotation.set(0, eye.yaw, 0);
        }
        this.standing = down;
        const F = VrRide.FADE, to = down ? F.most : 0, step = dt / F.s;
        this.dark += Math.max(-step, Math.min(step, to - this.dark));
        this.shade.material.opacity = this.dark;
        this.shade.visible = this.dark > 0.005;
        this.panel.visible = !down;
        // (the rider's own head would be round the camera)
        if (v.rider) v.rider.visible = down;
        if (rig.parent !== this.game.scene) this.game.scene.add(rig);
        rig.updateMatrixWorld(true);
    }

    // The parts of the scene named in LEFT_OUT, looked for again now and then (a leg brings its own)
    leftOut(scene) {
        const now = performance.now();
        if (!this.found || now - this.foundAt > 5000) {
            this.foundAt = now;
            this.found = [];
            scene.traverse(o => { if (VrRide.LEFT_OUT.includes(o.name)) this.found.push(o); });
        }
        return this.found;
    }

    // The frame for both eyes, called by Graphics.render with `target` the headset's own picture
    draw(scene, target) {
        const r = this.game.renderer, now = performance.now();
        this.place(now);
        this.write(now);
        // (each eye draws everything again: what is dear and small in the view is left out)
        const out = this.leftOut(scene).filter(o => o.visible);
        for (const o of out) o.visible = false;
        r.setRenderTarget(target);
        r.xr.enabled = true;
        r.render(scene, this.camera);
        r.xr.enabled = false;
        for (const o of out) o.visible = true;
    }
}
