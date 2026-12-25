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
    // The fence round the lookout, corner by corner from the bike: x, z and the height of its foot (m). From the place's
    // own rail (tools/garage-backdrop.js, `rail`); its foot is brought to the picture's flat ground near the bike
    RAIL: [[3.58, -42.33, 0.89], [4.29, -43.76, 0.9], [5.39, -44.7, 0.9], [7.08, -45.31, 0.88], [17.58, -44.92, 0.69], [16.71, -22.46, 0.19], [10.21, -5.44, 0.0], [3.96, 35.96, -0.46]],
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

    // The fence at the lookout's edge, built where it stands (RAIL): in the picture, which is laid flat on the ground, its
    // posts would lean. The rails and posts are StopScene.propsGeometry's
    // (dark: the sun is behind it, and the stage's fill, which the bike needs, would light it from the front)
    fence(spot) {
        const parts = [], timber = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.06, 0.045, 0.035), roughness: 0.95, metalness: 0 });
        const eye = new THREE.Vector3(), end = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
        for (let i = 0; i + 1 < Garage.RAIL.length; i++) {
            const [ax, az, ay] = Garage.RAIL[i], [bx, bz, by] = Garage.RAIL[i + 1];
            const long = Math.hypot(bx - ax, bz - az), posts = Math.max(1, Math.round(long / 2));
            for (const high of [0.585, 0.985]) {
                eye.set(ax, ay + high, az);
                end.set(bx, by + high, bz);
                // (a box along the line between two corners, whatever its slope)
                parts.push(new THREE.Matrix4().lookAt(end, eye, up).setPosition((ax + bx) / 2, (ay + by) / 2 + high, (az + bz) / 2).scale(new THREE.Vector3(0.08, 0.08, eye.distanceTo(end))));
            }
            for (let k = 0; k < posts; k++) {
                const u = k / posts;
                parts.push(new THREE.Matrix4().makeRotationY(Math.atan2(bx - ax, bz - az)).setPosition(ax + (bx - ax) * u, ay + (by - ay) * u + 0.525, az + (bz - az) * u).scale(new THREE.Vector3(0.12, 1.05, 0.12)));
            }
        }
        const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), timber, parts.length);
        parts.forEach((m, i) => mesh.setMatrixAt(i, m));
        mesh.name = 'garage-fence';
        mesh.position.copy(spot);
        mesh.frustumCulled = false;
        return mesh;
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
        for (const [z, long, wide, dark] of [[front, 0.78, 0.5, 0.95], [rear, 0.78, 0.55, 0.95], [(front + rear) / 2, (front - rear) * 1.7, 1.15, 0.6]]) {
            const patch = new THREE.Mesh(new THREE.PlaneGeometry(wide, long), new THREE.MeshBasicMaterial({ map: Garage.soft, color: 0, transparent: true, opacity: dark, depthWrite: false, toneMapped: false, fog: false }));
            patch.name = 'garage-footing';
            patch.userData.contactShadow = true;
            patch.rotation.x = -Math.PI / 2;
            patch.position.set(0, 0.008, z);
            patch.renderOrder = -1;
            vehicle.group.add(patch);
        }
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
