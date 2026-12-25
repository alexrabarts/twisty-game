// Garage: what the front page (TourSystem.createMenu, js/tours.js) shows beside its choices. The pictures of every rider
// on every bike (assets/garage, drawn by tools/garage-pictures.mjs), the place the chosen rider stands in (one
// picture all round, tools/garage-backdrop.js), and the reveal of a bike a ride has just won.
const Garage = {
    DIR: 'assets/garage/',
    // How high over the ground the place was taken from, how far off its picture stands (m), and what its light was
    // divided by to fit the file
    EYE_M: 1.6,
    REACH_M: 90,
    LIGHT: 3,
    // Where the camera stands round the bike at rest (radians, from the world's x), so that the sun and the valley are
    // behind it, and how far it sways to each side
    ANGLE: 3.0,
    SWAY: 0.5,
    SWAY_S: 26,
    // Which way the bike stands: turned from its side toward the camera (radians), so that the sway shows its front
    // three-quarter and its side
    YAW: -0.55,
    // The reveal: the bike stands as a dark shape this long, then the light comes on (ms)
    DARK_MS: 1300,

    // The picture of a rider on a bike of theirs, in their first outfit
    picture(rider, bike) {
        return `${Garage.DIR}${rider}-${bike}.webp`;
    },

    // The dome's shape: a ball whose lower half is laid flat on the ground under the eye, so that the ground in the
    // picture is ground the bike can stand on
    domeGeometry(reach = Garage.REACH_M, eye = Garage.EYE_M, detail = 96) {
        const geometry = new THREE.SphereGeometry(reach, detail * 2, detail);
        geometry.scale(1, 1, -1);
        const at = geometry.getAttribute('position'), point = new THREE.Vector3();
        // (a line of sight that would meet the ground past the ball's edge bends up to it: no edge at the horizon)
        const steep = -eye * 1.5;
        for (let i = 0; i < at.count; i++) {
            point.fromBufferAttribute(at, i);
            if (point.y >= 0) continue;
            point.multiplyScalar(point.y < steep ? -eye / point.y : 1 - (point.y * point.y) / (3 * steep * steep));
            at.setXYZ(i, point.x, point.y, point.z);
        }
        at.needsUpdate = true;
        return geometry;
    },

    // The place, standing on `spot`. `onReady` once its picture is in; a picture that does not come leaves the plain stage
    backdrop(spot, small, onReady) {
        const material = new THREE.MeshBasicMaterial({ fog: false });
        material.color.setScalar(Garage.LIGHT);
        const dome = new THREE.Mesh(Garage.domeGeometry(), material);
        dome.name = 'garage-backdrop';
        dome.position.set(spot.x, spot.y + Garage.EYE_M, spot.z);
        dome.frustumCulled = false;
        dome.visible = false;
        new THREE.TextureLoader().load(`${Garage.DIR}${small ? 'lookout-small' : 'lookout'}.webp`, (map) => {
            map.colorSpace = THREE.SRGBColorSpace;
            map.anisotropy = 8;
            material.map = map;
            material.needsUpdate = true;
            dome.visible = true;
            onReady();
        }, undefined, error => console.warn('Garage: the backdrop did not load; the plain stage stands', error));
        return dome;
    },

    // The reveal of what the last ride won, over the menu: one bike at a time on the stage, dark and then lit
    // (Game.revealShowcase), its name large. `won`: [{ rider, bike, character, title }]; onShow(won) puts it on the
    // stage and in the rider's hands, onRide() goes on to the map with it
    reveal(doc, won, { onShow, onRide }) {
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
            go.textContent = last ? 'RIDE IT NOW' : 'NEXT UNLOCK';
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
