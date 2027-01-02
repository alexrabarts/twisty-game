// RiderCars: the cars of the riders (the owner, 2027-01-02, with pictures). A rider's own cars stand beside their bikes in
// the garage (CHARACTERS `cars`), open from the start. A ride in one is driven by DriveCar (js/world/drivecar.js) with the
// numbers of its kind (CarPhysics.KINDS); its time goes on no board.
//
//   kind     the traffic's model and everything that goes by it: its crash, its people, its engine
//   wheels   a file of its own for the wheels (tools/blender/car_wheels.py), drawn in the place of the model's
//   raised   how far bigger tyres lift it (m)
const RiderCars = (() => {
    // (black under a blue sky: the coat mirrors the sky, and pure black read as navy)
    const BLACK = 0x241d12, SILVER = 0xb9bcc0;
    const row = (kind, color, wheels, name, year, stats, more = {}) => Object.freeze({ kind, color, wheels, name, year, stats: Object.freeze(stats), raised: 0, ...more });
    const LIST = Object.freeze({
        car01_claw: row('flatsix', BLACK, 'claw', 'Rear-engined coupe, black', 2005, { speed: 5, accel: 5, handling: 5, jump: 1, comfort: 3 }),
        car02_five: row('flatsix', BLACK, 'five', 'Rear-engined coupe, black', 2005, { speed: 5, accel: 5, handling: 5, jump: 1, comfort: 3 }),
        car03_highrev: row('highrev', SILVER, null, 'High-revving roadster, silver', 2001, { speed: 4, accel: 4, handling: 5, jump: 1, comfort: 2 }),
        car04_tiny: row('tiny', 0xe0560c, 'small', 'Tiny rear-engined car, orange', 1978, { speed: 1, accel: 1, handling: 3, jump: 1, comfort: 1 }, { raised: 0.01 }),
        car05_longnose: row('longnose', SILVER, null, 'Long-nosed roadster, silver', 1997, { speed: 4, accel: 4, handling: 4, jump: 1, comfort: 3 }),
        car06_saloon: row('saloon00', SILVER, null, 'Family saloon, silver', 2001, { speed: 3, accel: 3, handling: 3, jump: 1, comfort: 4 })
    });
    const file = (wheels) => `assets/cars/wheels/${wheels}.glb`;
    const has = (id) => Object.prototype.hasOwnProperty.call(LIST, id);

    // What a Car (js/traffic.js) of this row is made with
    const made = (id) => ({ kind: LIST[id].kind, color: LIST[id].color, wheels: LIST[id].wheels ? file(LIST[id].wheels) : null, look: 3 });

    // Its files, asked for before the ride needs them
    const fetchFor = (id) => { if (typeof CarModels !== 'undefined') CarModels.want(LIST[id].kind, made(id).wheels); };

    // One on the front page's stage (Game.buildShowcaseBike), with what the stage reads of a bike: on its wheels, its
    // driver in it, hidden until it wears its model
    class Show {
        constructor(scene, id) {
            this.group = new THREE.Group();
            this.position = new THREE.Vector3();
            this.velocity = new THREE.Vector3();
            this.yawAngle = this.speed = this.leanAngle = 0;
            this.isCar = true;
            this.palette = {};
            const layout = CarModels.LAYOUT[LIST[id].kind];
            this.axles = { front: [0, layout.axles[0], layout.tyre], rear: [0, layout.axles[1], layout.tyre] };
            this.width = layout.width;
            this.car = new Car(scene, null, { ...made(id), direction: 1, speed: 0 });
            this.car.carGroup.position.set(0, CarModels.HUB + LIST[id].raised, 0);
            this.car.carGroup.rotation.set(0, 0, 0);
            this.group.add(this.car.carGroup);
            scene.add(this.group);
        }

        updateMesh() {
            this.group.position.copy(this.position);
            this.group.rotation.set(0, this.yawAngle, 0);
        }

        // (at once when its files are in, else when they arrive)
        dress() {
            const done = (worn) => {
                this.modelled = worn;
                if (worn && this.onModel) this.onModel();
            };
            const now = CarModels.dress(this.car);
            if (now === true) done(true);
            else Promise.resolve(now).then(done);
        }
    }

    return Object.freeze({ LIST, has, file, made, fetchFor, Show });
})();

if (typeof module !== 'undefined' && module.exports) module.exports = { RiderCars };
