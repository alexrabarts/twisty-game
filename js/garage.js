// Garage: what the front page (TourSystem.createMenu, js/tours.js) shows beside its choices. The pictures of every rider
// on every bike (assets/garage, drawn by tools/garage-pictures.mjs), the place the chosen rider stands in (the
// ride's own world: Game.raiseGaragePlace), and the reveal of a bike a ride has just won.
const Garage = {
    DIR: 'assets/garage/',
    // The place the riders stand in: this leg's start bay, a step off it (m, x and z) clear of the painted line, built
    // from the ride's own world (Game.raiseGaragePlace), at most this long a frame until it stands (ms)
    PLACE: 'lookout-andermatt',
    STEP: [0, 0],
    BUILD_MS: 8,
    // and once its land stands, the longest it waits for the plants and stones beside the road (ms)
    PLANT_MS: 2500,
    // Where the camera stands round the bike at rest (radians, from the world's x), so that the sun and the valley are
    // behind it, and how far it sways to each side
    ANGLE: 3.0,
    SWAY: 0.5,
    SWAY_S: 26,
    // Which way the bike stands: turned from its side toward the camera (radians), so that the sway shows its front
    // three-quarter and its side
    YAW: -0.55,
    // How much farther off the camera stands for a car (RiderCars.Show)
    CAR_OFF: 1.75,
    // The reveal: the bike stands as a dark shape this long, then the light comes on (ms)
    DARK_MS: 1300,

    // The picture of a rider on a bike of theirs, in their first outfit
    picture(rider, bike) {
        const url = `${Garage.DIR}${rider}-${bike}.webp`;
        return typeof window !== 'undefined' && window.stamped ? window.stamped(url) : url;
    },

    // The bike's weight on the ground: a soft dark patch under each tyre, wide enough to be seen past it (ContactShadow's
    // own is as wide as the tyre, made for the ride's camera), and a fainter one under the whole bike
    footing(vehicle) {
        if (!Garage.soft) {
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 64;
            const ctx = canvas.getContext('2d'), fall = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
            for (const [at, dark] of [[0, 1], [0.35, 0.72], [0.7, 0.2], [1, 0]]) fall.addColorStop(at, `rgba(0, 0, 0, ${dark})`);
            ctx.fillStyle = fall;
            ctx.fillRect(0, 0, 64, 64);
            Garage.soft = new THREE.CanvasTexture(canvas);
        }
        const axles = vehicle.axles || { front: [0, 0.7, 0.3], rear: [0, -0.7, 0.3] };
        const front = axles.front[1], rear = axles.rear[1];
        for (const [z, long, wide, dark] of [[front, 0.78, 0.5, 0.95], [rear, 0.78, 0.55, 0.95], [(front + rear) / 2, (front - rear) * (vehicle.isCar ? 1.75 : 1.7), vehicle.width ? vehicle.width * 1.25 : 1.15, 0.6]].slice(vehicle.isCar ? 2 : 0)) {
            const patch = new THREE.Mesh(new THREE.PlaneGeometry(wide, long), new THREE.MeshBasicMaterial({ map: Garage.soft, color: 0, transparent: true, opacity: dark, depthWrite: false, toneMapped: false, fog: false }));
            patch.name = 'garage-footing';
            patch.userData.contactShadow = true;
            patch.rotation.x = -Math.PI / 2;
            patch.position.set(0, 0.008, z);
            patch.renderOrder = -1;
            vehicle.group.add(patch);
        }
    },

    // The reveal of what the last ride won, over the menu: one bike at a time on the stage, dark and then lit
    // (Game.revealShowcase), its name large. `won`: [{ rider, bike, character, title }]; onShow(won) puts it on the
    // stage and in the rider's hands, onRide() goes on to the map with it, where `next` is the leg offered
    reveal(doc, won, { onShow, onRide, next = null }) {
        const box = doc.createElement('div');
        box.id = 'unlockReveal';
        box.className = 'unlock-reveal';
        box.setAttribute('aria-label', 'Unlocked');
        box.innerHTML = `
            <div class="reveal-flash" aria-hidden="true"></div>
            <div class="reveal-head"><span class="reveal-kind"></span><span class="reveal-count"></span></div>
            <div class="reveal-foot">
                <div class="reveal-name" role="status"></div>
                <div class="reveal-sub"></div>
                <div class="reveal-buttons">
                    <button type="button" class="showcase-continue" data-reveal-go></button>
                    <button type="button" class="showcase-secondary" data-reveal-later data-key="Escape">TO THE GARAGE</button>
                </div>
            </div>`;
        const part = name => box.querySelector(name);
        const go = part('[data-reveal-go]');
        let at = 0;
        const close = () => {
            doc.body.classList.remove('home-reveal', 'reveal-lit');
            Modals.close(box);
        };
        const show = () => {
            const item = won[at], last = at === won.length - 1;
            const rider = item.character.bikes[0] === item.bike;
            part('.reveal-kind').textContent = rider ? 'NEW RIDER UNLOCKED' : 'NEW BIKE UNLOCKED';
            part('.reveal-count').textContent = won.length > 1 ? `${at + 1} of ${won.length}` : '';
            part('.reveal-name').textContent = rider ? item.character.name : item.title;
            part('.reveal-sub').textContent = rider ? `rides the ${item.title}` : `for ${item.character.name}`;
            go.textContent = last ? (next ? `RIDE IT: ${next.name.toUpperCase()}` : 'RIDE IT NOW') : 'NEXT UNLOCK';
            // (the same animation again for the next one)
            box.classList.remove('lit');
            void box.offsetWidth;
            box.classList.add('lit');
            doc.body.classList.remove('reveal-lit');
            onShow(item);
        };
        go.addEventListener('click', () => {
            if (at < won.length - 1) {
                at++;
                show();
                return;
            }
            close();
            onRide();
        });
        part('[data-reveal-later]').addEventListener('click', () => {
            // What was not seen yet is still in the garage, marked: only the show is left out
            for (at++; at < won.length; at++) onShow(won[at]);
            close();
        });
        doc.body.classList.add('home-reveal');
        Modals.open(box, { focus: go });
        show();
        return box;
    }
};

if (typeof window !== 'undefined') window.Garage = Garage;
if (typeof module !== 'undefined' && module.exports) module.exports = { Garage };
