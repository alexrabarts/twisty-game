// The on-screen stick, on foot (js/world/onfoot.js) and for the bike's steering: a ring that comes to where the thumb
// lands, and a knob that goes with it
class ThumbStick {
    // How far (px) the thumb goes from where it landed to the stick's end
    static get REACH() { return 48; }

    constructor(doc = document) {
        this.element = doc.createElement('div');
        this.element.className = 'thumb-stick';
        this.knob = doc.createElement('div');
        this.knob.className = 'thumb-knob';
        this.element.appendChild(this.knob);
        this.x = this.y = 0;
        this.from = null;
    }

    // The thumb lands at (x, y) of the ring's own parent
    land(x, y) {
        this.from = { x, y };
        this.element.style.left = `${x}px`;
        this.element.style.top = `${y}px`;
        this.element.classList.add('on');
        this.to(x, y);
    }

    // And is at (x, y) now: x right and y down, each -1 to 1
    to(x, y) {
        if (!this.from) return;
        const reach = ThumbStick.REACH, dx = x - this.from.x, dy = y - this.from.y, far = Math.max(1, Math.hypot(dx, dy) / reach);
        this.x = Math.max(-1, Math.min(1, dx / reach));
        this.y = Math.max(-1, Math.min(1, dy / reach));
        this.knob.style.transform = `translate(${dx / far}px, ${dy / far}px)`;
    }

    lift() {
        this.from = null;
        this.x = this.y = 0;
        this.element.classList.remove('on');
        this.element.style.left = this.element.style.top = this.knob.style.transform = '';
    }
}

// On-screen thumb controls for touch devices. Layout, sizes and safe-area
// insets live in css/ui.css, so rotating the phone needs no rebuild. The rider
// chooses in the settings between buttons (digital: on or off) and a stick
// with a throttle and brake slider (analogue: as far as the thumb goes)
class VirtualControls {
    static get KINDS() { return [{ value: 'digital', label: 'Digital' }, { value: 'analogue', label: 'Analogue' }]; }
    static get STORE() { return 'twistyTouchControls'; }
    // The share of the way a thumb goes before anything answers: a thumb that only rests steers nothing
    static get REST() { return { stick: 0.08, slide: 0.12 }; }

    // The kind chosen; storage can be refused (a private window), and the choice then lasts as long as the page
    static get kind() {
        if (VirtualControls.chosen === undefined) {
            try { VirtualControls.chosen = localStorage.getItem(VirtualControls.STORE); } catch (error) { VirtualControls.chosen = null; }
        }
        return VirtualControls.chosen === 'analogue' ? 'analogue' : 'digital';
    }

    static set kind(value) {
        VirtualControls.chosen = value === 'analogue' ? 'analogue' : 'digital';
        try { localStorage.setItem(VirtualControls.STORE, VirtualControls.chosen); } catch (error) { console.warn('The choice of touch controls could not be kept:', error); }
        if (VirtualControls.shown) VirtualControls.shown.showKind();
    }

    // The steering of a stick at `x` (right 1): how far it is over is how fast the bike leans (Vehicle.steerByStick). Left is positive, as the keys'
    static steerOf(x) {
        const rest = VirtualControls.REST.stick, size = Math.min(1, Math.abs(x));
        if (size <= rest) return 0;
        return -Math.sign(x) * (size - rest) / (1 - rest);
    }

    // What the slider asks for at `share` of its way from the middle, up 1 and down -1: [throttle, brake]
    static driveOf(share) {
        const rest = VirtualControls.REST.slide, size = Math.min(1, Math.abs(share)), much = size <= rest ? 0 : (size - rest) / (1 - rest);
        return share > 0 ? [much, 0] : [0, much];
    }

    constructor() {
        try {
            this.touches = {};
            this.steer = this.throttle = this.brake = 0;
            this.buttons = {};
            this.createControls();
        } catch (error) {
            console.error('VirtualControls initialization error:', error);
            throw error;
        }
    }

    createControls() {
        const icon = name => (typeof UiIcons !== 'undefined' ? UiIcons.svg(name, 'control-icon') : '');

        const left = document.createElement('div');
        left.className = 'virtual-controls-left';
        const right = document.createElement('div');
        right.className = 'virtual-controls-right';

        // Left thumb steers; right thumb has wheelie, throttle and brake from top to bottom
        const buttons = [
            { key: 'KeyA', kind: 'steer', label: 'Steer left', icon: 'left', container: left },
            { key: 'KeyD', kind: 'steer', label: 'Steer right', icon: 'right', container: left },
            { key: 'Space', kind: 'wheelie', label: 'Wheelie', icon: 'wheelie', text: 'WHEELIE', container: right },
            { key: 'KeyW', kind: 'throttle', label: 'Throttle', icon: 'up', text: 'GAS', container: right },
            { key: 'KeyS', kind: 'brake', label: 'Brake', icon: 'down', text: 'BRAKE', container: right }
        ];

        buttons.forEach(spec => {
            const button = document.createElement('div');
            button.className = `virtual-button ${spec.kind}`;
            button.setAttribute('role', 'button');
            button.setAttribute('aria-label', spec.label);
            button.innerHTML = `${icon(spec.icon)}${spec.text ? `<span>${spec.text}</span>` : ''}`;
            this.bindHold(button, spec.key);
            this.buttons[spec.key] = button;
            spec.container.appendChild(button);
        });

        left.appendChild(this.makeStick());
        right.appendChild(this.makeSlider(icon));

        const camera = document.createElement('div');
        camera.className = 'virtual-button-camera';
        camera.setAttribute('role', 'button');
        camera.setAttribute('aria-label', 'Change camera');
        camera.innerHTML = icon('camera');
        this.bindTap(camera, 'KeyZ');
        this.buttons.KeyZ = camera;

        // A touch screen has no P or Escape: this is its way to the pause panel, and from there to the menu
        const pause = document.createElement('div');
        pause.className = 'virtual-button-camera virtual-button-pause';
        pause.setAttribute('role', 'button');
        pause.setAttribute('aria-label', 'Pause');
        pause.innerHTML = icon('pause');
        this.bindTap(pause, 'KeyP');
        this.buttons.KeyP = pause;

        // Sound on or off, above pause: a touch screen has no M key, and the game starts muted
        const sound = this.soundButton = document.createElement('div');
        sound.className = 'virtual-button-camera virtual-button-sound';
        sound.setAttribute('role', 'button');
        // (at the tap itself and not in the next frame, as the keys: a phone lets sound start only inside one)
        sound.addEventListener('click', event => {
            event.preventDefault();
            if (this.sounds) this.sounds.toggleSound();
        });
        this.showSound();

        // The hill ride's throws, left and right (shown only there: css body.hill-on)
        const throws = [['KeyQ', 'Throw left', 'left'], ['KeyE', 'Throw right', 'right']].map(([key, label, side]) => {
            const button = document.createElement('div');
            button.className = `virtual-button-camera virtual-button-throw ${side}`;
            button.setAttribute('role', 'button');
            button.setAttribute('aria-label', label);
            button.textContent = side === 'left' ? 'THROW L' : 'THROW R';
            this.bindTap(button, key);
            this.buttons[key] = button;
            return button;
        });

        document.body.appendChild(left);
        document.body.appendChild(right);
        document.body.appendChild(camera);
        document.body.appendChild(pause);
        document.body.appendChild(sound);
        throws.forEach(button => document.body.appendChild(button));
        document.body.classList.add('touch');
        VirtualControls.shown = this;
        this.showKind();
    }

    // The wheelie's button on a bicycle that hops: held it squats, let go it hops (Pedals.spring)
    showHop(hops) {
        const button = this.buttons.Space, words = button && button.querySelector('span');
        if (!button) return;
        button.setAttribute('aria-label', hops ? 'Hold to squat, let go to hop' : 'Wheelie');
        if (words) words.textContent = hops ? 'HOP' : 'WHEELIE';
    }

    // The game's sound (js/sound.js), which the speaker button switches and shows, whatever else switches it
    hearOf(sounds) {
        if (this.unwatchSound) this.unwatchSound();
        this.sounds = sounds;
        this.unwatchSound = sounds && sounds.watchSettings ? sounds.watchSettings(id => { if (id === 'muted') this.showSound(); }) : null;
        this.showSound();
    }

    showSound() {
        const on = !!this.sounds && this.sounds.enabled;
        this.soundButton.innerHTML = typeof UiIcons !== 'undefined' ? UiIcons.svg(on ? 'sound' : 'mute', 'control-icon') : '';
        this.soundButton.setAttribute('aria-label', on ? 'Mute' : 'Unmute');
        this.soundButton.setAttribute('aria-pressed', String(!on));
    }

    // The buttons or the stick and the slider (css/ui.css), with nothing held over from the other
    showKind() {
        document.body.classList.toggle('touch-analogue', VirtualControls.kind === 'analogue');
        for (const key of ['KeyA', 'KeyD', 'KeyW', 'KeyS']) {
            this.touches[key] = false;
            if (this.buttons[key]) this.buttons[key].classList.remove('pressed');
        }
        this.letGo();
    }

    // The stick and the slider back at rest
    letGo() {
        if (this.stick) this.stick.lift();
        if (this.slider) this.slide(0);
        this.steer = 0;
    }

    // One finger on `element`, from where it lands to where it lifts, wherever it goes in between
    bindFinger(element, move, end) {
        let finger = null;
        element.addEventListener('pointerdown', event => {
            event.preventDefault();
            if (finger !== null) return;
            finger = event.pointerId;
            // (refused while a mouse is taken for the view: the finger still works inside the control)
            try { element.setPointerCapture(finger); } catch (error) { console.warn('The control could not hold the finger:', error.message); }
            move(event, true);
        });
        element.addEventListener('pointermove', event => { if (event.pointerId === finger) move(event, false); });
        const stop = event => {
            if (event.pointerId !== finger) return;
            finger = null;
            end();
        };
        for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) element.addEventListener(type, stop);
    }

    makeStick() {
        const pad = document.createElement('div');
        pad.className = 'virtual-stick';
        pad.setAttribute('aria-label', 'Steer');
        const stick = this.stick = new ThumbStick();
        pad.appendChild(stick.element);
        this.bindFinger(pad, (event, lands) => {
            const box = pad.getBoundingClientRect(), x = event.clientX - box.left, y = event.clientY - box.top;
            if (lands) stick.land(x, y);
            else stick.to(x, y);
            this.steer = VirtualControls.steerOf(stick.x);
        }, () => { stick.lift(); this.steer = 0; });
        return pad;
    }

    makeSlider(icon) {
        const track = this.slider = document.createElement('div');
        track.className = 'virtual-slider';
        track.setAttribute('aria-label', 'Throttle up, brake down');
        track.innerHTML = `<i class="slider-gas"></i><i class="slider-brake"></i>${icon('up')}<b class="slider-knob"></b>${icon('down')}`;
        // (the thumb's place on the track, not how far it went: its top is full throttle wherever the thumb came from)
        this.bindFinger(track, event => {
            const box = track.getBoundingClientRect(), half = box.height / 2;
            this.slide(half > 0 ? (box.top + half - event.clientY) / (half * 0.8) : 0);
        }, () => this.slide(0));
        return track;
    }

    slide(share) {
        const at = Math.max(-1, Math.min(1, share));
        [this.throttle, this.brake] = VirtualControls.driveOf(at);
        this.slider.style.setProperty('--at', at.toFixed(3));
        this.slider.style.setProperty('--gas', this.throttle.toFixed(3));
        this.slider.style.setProperty('--brake', this.brake.toFixed(3));
    }

    // Held for as long as the finger or mouse is down
    bindHold(button, key) {
        const press = event => {
            event.preventDefault();
            this.touches[key] = true;
            button.classList.add('pressed');
        };
        const release = event => {
            if (event.cancelable) event.preventDefault();
            this.touches[key] = false;
            button.classList.remove('pressed');
        };
        button.addEventListener('touchstart', press);
        button.addEventListener('touchend', release);
        button.addEventListener('touchcancel', release);
        button.addEventListener('mousedown', press);
        button.addEventListener('mouseup', release);
        button.addEventListener('mouseleave', release);
    }

    // One press; InputHandler clears it once read, the timeout covers a missed read
    bindTap(button, key) {
        const press = event => {
            event.preventDefault();
            this.touches[key] = true;
            button.classList.add('pressed');
        };
        const release = event => {
            if (event.cancelable) event.preventDefault();
            setTimeout(() => {
                this.touches[key] = false;
                button.classList.remove('pressed');
            }, 100);
        };
        button.addEventListener('touchstart', press);
        button.addEventListener('touchend', release);
        button.addEventListener('touchcancel', release);
        button.addEventListener('mousedown', press);
        button.addEventListener('mouseup', release);
    }

    getKey(keyCode) {
        return this.touches[keyCode] || false;
    }

    highlightKey(keyCode, active) {
        const button = this.buttons[keyCode];
        if (button) button.classList.toggle('pressed', active);
    }

    destroy() {
        document.querySelectorAll('.virtual-controls-left, .virtual-controls-right, .virtual-button-camera, .virtual-button-pause')
            .forEach(el => el.remove());
        document.body.classList.remove('touch', 'touch-analogue');
        if (VirtualControls.shown === this) VirtualControls.shown = null;
        this.hearOf(null);
        this.steer = this.throttle = this.brake = 0;
        this.buttons = {};
        this.touches = {};
    }
}
