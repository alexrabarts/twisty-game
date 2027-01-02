// The engines of the bikes and the cars as EngineModel (js/audio/enginemodel.js) runs them: real layouts, firing orders,
// sizes, idles and rev limits (.agent/system/sound.md, "The engines"). `like` takes the rest of a row from another.
//
// `fire` degrees of the 720 of a cycle at which each cylinder fires, `levels` how strong each is; `cc`; `idle`, `top` rpm;
// `pipes` which cylinders share a silencer; `primary`, `tail` metres of pipe; `can` Hz the silencer lets through, `open` how
// much passes it whole; `box` the airbox's note, `runner` metres of intake, `induction` the level of the intake; `rough`
// how uneven the firing is, `mech` the valve gear, `diesel` the knock, `pops` fuel that goes off in the pipe, `deep` how far it
// is a car, `banks` how loud each silencer is
Sound.MOTORS = (() => {
    const rows = {
        // --- the layouts
        single: { fire: [0], cc: 373, idle: 1500, top: 10000, pipes: [[0]], primary: 0.55, tail: 0.5, can: 1500, open: 0.4, box: 170, runner: 0.24, induction: 0.6, rough: 0.09, mech: 0.05, pops: 0.8 },
        // (a flat crank: both pistons rise in turn, so the two pulses come close together and a long gap follows)
        twin180: { fire: [0, 180], levels: [1, 0.95], cc: 649, idle: 1300, top: 10000, pipes: [[0, 1]], primary: 0.42, tail: 0.6, can: 1700, open: 0.35, box: 150, runner: 0.22, induction: 0.5, rough: 0.06, mech: 0.035, pops: 0.5 },
        twin75: { like: 'twin180', fire: [0, 285], cc: 889, idle: 1300, top: 9800, can: 1900, open: 0.5, box: 135, runner: 0.24, induction: 0.6, pops: 1 },
        vtwin90: { like: 'twin180', fire: [0, 270], levels: [1, 0.92], cc: 803, idle: 1250, top: 9000, primary: 0.6, tail: 0.45, uneven: 0.12, can: 1300, open: 0.5, box: 120, runner: 0.28, rough: 0.09, mech: 0.05, pops: 0.8 },
        vtwin45: { like: 'twin180', fire: [0, 315], levels: [1, 0.9], cc: 1690, idle: 850, top: 5600, pipes: [[0], [1]], primary: 0.7, tail: 0.6, can: 900, open: 0.45, box: 85, runner: 0.3, induction: 0.35, rough: 0.12, mech: 0.04, pops: 0.6 },
        triple: { fire: [0, 240, 480], levels: [1, 0.88, 0.95], cc: 890, idle: 1300, top: 10500, pipes: [[0, 1, 2]], primary: 0.4, tail: 0.55, can: 1900, open: 0.45, box: 190, runner: 0.2, induction: 0.8, rough: 0.05, mech: 0.035, pops: 0.8 },
        // (its crank pins stand in a T: two pulses close, then two long gaps)
        tplane: { like: 'triple', fire: [0, 180, 450], levels: [1, 0.95, 0.95], cc: 888, idle: 1250, top: 9800, can: 1700, open: 0.4, box: 160 },
        four: { fire: [0, 180, 360, 540], levels: [1, 0.94, 0.97, 0.92], cc: 748, idle: 1200, top: 11500, pipes: [[0, 1, 2, 3]], primary: 0.45, tail: 0.6, can: 2300, open: 0.4, box: 210, runner: 0.18, induction: 0.7, rough: 0.035, mech: 0.012, pops: 0.35 },
        v4twin: { fire: [0, 90, 290, 380], levels: [1, 0.96, 0.95, 0.92], cc: 1103, idle: 1450, top: 14500, pipes: [[0, 1], [2, 3]], primary: 0.38, tail: 0.4, uneven: 0.05, can: 2200, open: 0.6, box: 180, runner: 0.14, induction: 0.7, rough: 0.05, mech: 0.05, pops: 1 },

        // --- the cars' layouts
        carfour: { like: 'four', deep: 0.9, cc: 1800, idle: 800, top: 6800, primary: 0.45, tail: 2.2, can: 750, open: 0.12, box: 95, runner: 0.35, induction: 0.35, rough: 0.03, mech: 0.02, pops: 0.1 },
        carsix: { deep: 0.85, banks: [1, 0.72], fire: [0, 120, 240, 360, 480, 600], levels: [1, 0.96, 0.98, 0.94, 0.97, 0.95], cc: 2500, idle: 700, top: 6800, pipes: [[0, 2, 4], [1, 3, 5]], primary: 0.45, tail: 2.2, can: 850, open: 0.16, box: 100, runner: 0.38, induction: 0.45, rough: 0.025, mech: 0.02, pops: 0.15 },
        // (an air-cooled twin whose pistons rise together)
        tinytwin: { like: 'twin180', deep: 0.5, fire: [0, 360], cc: 652, idle: 850, top: 5200, tail: 0.9, can: 900, open: 0.3, box: 130, induction: 0.3, rough: 0.12, mech: 0.12, pops: 0.1 },
        diesel: { like: 'carfour', cc: 2200, idle: 800, top: 4400, can: 520, open: 0.08, induction: 0.2, rough: 0.05, mech: 0.05, diesel: 0.7, pops: 0 },
        bigdiesel: { like: 'carsix', cc: 10500, idle: 560, top: 2100, pipes: [[0, 1, 2, 3, 4, 5]], tail: 3, can: 420, open: 0.08, induction: 0.15, rough: 0.05, mech: 0.05, diesel: 1, pops: 0 },

        // --- the bikes
        bike01_z650: { like: 'twin180' },
        bike02_speed_triple: { like: 'triple', cc: 1050, top: 10000, can: 1500, open: 0.5, pops: 1 },
        bike03_duke390: { like: 'single' },
        bike04_scrambler: { like: 'vtwin90', top: 8500, mech: 0.09 },
        bike05_g310gs: { like: 'single', cc: 313, top: 10500, can: 1200, open: 0.25, pops: 0.4 },
        bike06_z750: { like: 'four' },
        bike07_mt09: { like: 'triple' },
        bike08_xsr900: { like: 'triple', open: 0.55 },
        bike09_duke890: { like: 'twin75' },
        bike10_tiger900: { like: 'tplane' },
        bike11_duke990: { like: 'twin75', cc: 947, top: 10200, open: 0.55 },
        bike12_tracer9gt: { like: 'triple', can: 1600, open: 0.3, pops: 0.5 },
        bike13_panigale: { like: 'v4twin' },
        bike14_forza: { like: 'single', cc: 330, idle: 1600, top: 8500, tail: 0.7, can: 900, open: 0.12, induction: 0.4, rough: 0.05, mech: 0.04, pops: 0 },
        bike15_crf250: { like: 'single', cc: 249, idle: 1450, top: 10000, primary: 0.6, open: 0.45, pops: 0.5 },
        bike16_superadv: { like: 'twin75', cc: 1301, levels: [1, 0.93], idle: 1350, top: 9800, pipes: [[0, 1]], primary: 0.6, uneven: 0.1, can: 1500, open: 0.4, box: 110 },
        bike17_minimoto: { like: 'single', cc: 155, idle: 1700, top: 10500, primary: 0.45, tail: 0.3, can: 2400, open: 0.6, mech: 0.08, pops: 0.6 },
        // (five gears; every other bike has six)
        bike18_ybr125: { like: 'single', cc: 124, idle: 1400, top: 9500, primary: 0.6, tail: 0.6, can: 1100, open: 0.2, rough: 0.07, mech: 0.12, pops: 0.1, steps: [3 / 2, 4 / 3, 5 / 4, 6 / 5] },
        bike19_hornet600: { like: 'four', cc: 599, idle: 1300, top: 13000, primary: 0.42, can: 2500, open: 0.45, box: 230 },
        road20_cruiser: { like: 'vtwin45' },
        road21_bobber: { like: 'vtwin45', cc: 1200, idle: 950, top: 6200, open: 0.55 },
        road22_bagger: { like: 'vtwin45', cc: 1870, top: 5400, can: 800, open: 0.35 },
        road23_softail: { like: 'vtwin45', cc: 1870, open: 0.5 },

        // --- the cars, by their kind in the traffic
        hatchback: { like: 'carfour', cc: 1400 }, van: { like: 'diesel', cc: 1900 }, sports: { like: 'flatsix' }, camper: { like: 'diesel', cc: 2300, tail: 2.8 }, coach: { like: 'bigdiesel' },
        coupe90: { like: 'carsix', cc: 2000 }, coupe00: { like: 'carsix', cc: 3000 }, saloon00: { like: 'carfour', cc: 1990 }, saloon05: { like: 'carsix', cc: 2500 }, tourer05: { like: 'diesel', cc: 2000 }, saloon12: { like: 'carfour', cc: 2000 }, tourer12: { like: 'diesel', cc: 2000 },
        hatch05: { like: 'carfour', cc: 1600 }, popup: { like: 'carfour', cc: 1600, top: 7200, tail: 1.6, can: 950, open: 0.2 }, roadster: { like: 'carsix', cc: 2800, open: 0.22 }, longnose: { like: 'carsix', cc: 2793, top: 6500, tail: 1.8, can: 900, open: 0.24 },
        highrev: { like: 'carfour', cc: 1997, idle: 850, top: 9000, tail: 1.6, can: 1200, open: 0.28, induction: 0.7 },
        // (each bank of three has its own manifold, one longer than the other)
        flatsix: { like: 'carsix', deep: 0.62, banks: [1, 0.55], cc: 3800, idle: 780, top: 7400, primary: 0.7, tail: 1.9, uneven: 0.1, can: 1050, open: 0.3, box: 95, runner: 0.42, induction: 1, rough: 0.05, mech: 0.05, pops: 0.35 },
        flatsix96: { like: 'flatsix', cc: 3600, top: 6800, mech: 0.11 },
        flatsix84: { like: 'flatsix', cc: 3200, top: 6500, mech: 0.16, rough: 0.07 },
        midlight: { like: 'carfour', cc: 1796, idle: 900, top: 8200, tail: 1, can: 1300, open: 0.35, induction: 0.8 }, tiny: { like: 'tinytwin' }, bubble: { like: 'carfour', cc: 1200, top: 6200 }, crossover: { like: 'carsix', cc: 3000, top: 6500 }, offroader: { like: 'diesel', cc: 2500, top: 4200, mech: 0.08 },
        car: { like: 'carfour' }
    };
    const whole = name => {
        const { like, ...own } = rows[name];
        return like ? { ...whole(like), ...own } : own;
    };
    return Object.freeze(Object.fromEntries(Object.keys(rows).map(name => [name, Object.freeze(whole(name))])));
})();

// The layout of a bike with no row of its own, by its `engine` fact (BIKE_MODELS, Vehicle.BIKES)
Sound.LAYOUTS = Object.freeze({ single: 'single', 'parallel-twin': 'twin180', 'v-twin': 'vtwin90', triple: 'triple', four: 'four', v4: 'v4twin', car: 'carfour' });

// The motor of a bike (a colour of it, `bike07_mt09_black`, has the plain one's) or of a kind of car, and its name
Sound.motorName = (id, engine = null) => {
    for (let name = String(id || ''); name; name = name.slice(0, Math.max(0, name.lastIndexOf('_')))) if (Sound.MOTORS[name]) return name;
    return Sound.LAYOUTS[engine || Sound.engineOf(id)] || 'four';
};
