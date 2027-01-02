// WorldSights: the places of the reference photos that the map's data does not hold as they are: the buildings and the
// things that stood round them, modelled one by one (tools/blender/leg_ends.py and its neighbours, assets/places/*.glb) and stood where the
// photos were taken (.agent/system/world.md, "Places from the photos").
//
// A site is a frame on the ground: its middle (x, z) in metres from the import's origin and its `yaw`, the heading of
// its back (the models' fronts are their -z). Its pieces are given in that frame, so a site is laid out as it is drawn
// in its plan: +x is on the left of who looks at the front, -z comes out toward them. A piece stands on the ground
// under it: the stop's own surface where it is on one (StopArea.heightAt), else the land.
//
// Pieces of one kind are one instanced mesh for each of its parts. A house is dressed as the villages' houses are
// (Scenery.dress: the same surface maps and window glass).
class WorldSights {
    static get REACH_M() { return 1500; }
    // The small things (tables, pots) are drawn within this
    static get NEAR_M() { return 260; }

    // A house's fine level is drawn within this, its plain one (`<node>_far` in the file) past it
    static get FAR_M() { return 300; }

    // By name: {stages, asset, x, z, yaw, solids: [{x, z, along, across, label}], plots: boxes no tree stands in, lawns: boxes no tall grass stands in, short: boxes whose grass is trodden low,
    // pieces: [[node, x, z, turn, up]]}: `up` metres over the ground, 0 where it is left out. `solids` and `plots` in the site's frame, along its z
    static get SITES() {
        return Object.freeze({
            // The restaurant with the terrace where the lunches were eaten: leg 6 ends and leg 12 starts on its forecourt.
            // The house's outline is the map's own, which the import left out (it found no place clear of the road for a
            // box of 25 by 52 m)
            innertkirchen: Object.freeze({
                stages: ['gadmen-innertkirchen', 'innertkirchen-guttannen', 'innertkirchen-iseltwald', 'scheidegg-innertkirchen'], asset: 'assets/places/restaurant.glb',
                x: -27526.35, z: -8072.6, yaw: 2.826, reachM: 45,
                solids: [
                    { x: 0, z: 4.95, along: 15.3, across: 18.6, label: 'restaurant' },
                    { x: 17.6, z: 6.8, along: 11.2, across: 16.8, label: 'restaurant' },
                    { x: -13.85, z: 13.8, along: 8, across: 9.3, label: 'house' }
                ],
                plots: [{ x: 5, z: 2, along: 26, across: 46 }],
                // (its terrace: no car's bay on it)
                terrace: [{ x: 1.4, z: -6, along: 6.4, across: 18 }, { x: 15, z: -2.4, along: 8.4, across: 13 }],
                pieces: [
                    ['hotel', 0, 0, 0], ['pergola', 1.4, -3.6, 0],
                    ['table_bare', -4.9, -4.95, 0], ['table', -2.1, -4.95, 0], ['table', 0.9, -4.95, 0], ['table_bare', 3.9, -4.95, 0], ['table', 6.9, -4.95, 0],
                    ['table', -3.6, -7.1, 0.06], ['table_bare', -0.5, -7.1, -0.05], ['table', 4.7, -7.1, 0.04], ['table_bare', 7.7, -7.1, 0],
                    ['olive', 2.1, -8.4, 0.3], ['olive', -6.6, -7.9, 1.2], ['palm', 9.9, -2.2, 0], ['palm', 17.4, -1.2, 1.1],
                    ['table_bare', 13.1, -2.6, 0.1], ['parasol', 13.1, -2.6, 0.2], ['table', 16.6, -4.3, -0.08], ['parasol', 16.6, -4.3, 0.5]
                ]
            }),
            // The white house with blue shutters where the riders of the photos stayed: legs 2 and 3 meet on the yard before
            // it. Its frame is the map's own outline (a house and its wing, which the import holds as two boxes). Behind it
            // the garden of the photos: the steps, the table for table tennis, the lawn, and the flat white building past it.
            // The shed that stood in the yard's way in is left out
            andermatt: Object.freeze({
                stages: ['gotthard-north', 'lookout-andermatt', 'andermatt-goeschenen', 'hospental-oberalp'], asset: 'assets/places/andermatt.glb',
                x: 598.2, z: -493.46, yaw: -1.08, reachM: 32,
                solids: [
                    { x: 0, z: 5.9, along: 11.8, across: 15.9, label: 'house' }, { x: 11.5, z: 9.8, along: 12.9, across: 8.7, label: 'house' },
                    { x: -1.35, z: -1.4, along: 2.8, across: 2, label: 'steps' }, { x: 4.8, z: 14, along: 4.3, across: 4.6, label: 'steps' },
                    { x: 14.7, z: 25.85, along: 6.45, across: 17.2, label: 'building' }, { x: 10.4, z: 33.5, along: 9, across: 7.4, label: 'building' }, { x: 15.15, z: 41.25, along: 6.5, across: 31.7, label: 'building' }
                ],
                plots: [{ x: 3.9, z: 8, along: 17, across: 24 }, { x: 0, z: 17, along: 10, across: 14 }, { x: 15.1, z: 34, along: 21, across: 31 }, { x: 15.9, z: -14.1, along: 5, across: 5 }],
                lawns: [{ x: -0.5, z: 19, along: 14, across: 19 }],
                pieces: [
                    ['lodge', 0, 0, 0], ['pavilion', 6.1, 22.65, 0], ['pingpong', 4.6, 19.6, 0.12], ['rose', 1.4, 20.6, 0.8]
                ]
            }),
            // The end of the tour, from the photos of the Val Medel: the hall's front with its door of twelve leaves and the
            // ring painted before it, and beside it the chalet that is only a mock-up. js/world/bunker.js holds what is
            // under it. The map has the chalet's outline and not the hall's; the hall stands along the cut wall of the 2 m height
            // model, which has the yard before it and the roof 10 m over the yard
            bunkerHall: Object.freeze({
                stages: ['disentis-bunker'], asset: 'assets/places/bunker.glb', x: 19433, z: 417, yaw: 2.356, reachM: 45,
                solids: [
                    { x: 0, z: 6, along: 12.4, across: 14.2, label: 'wall' }, { x: -12.4, z: 6.4, along: 11.6, across: 10.6, label: 'wall' }, { x: -16.85, z: -2.7, along: 7.2, across: 1.8, label: 'ramp' },
                    { x: 8.6, z: -0.6, along: 3.4, across: 3, label: 'wall' }, { x: 11.2, z: -3.8, along: 4.4, across: 3, label: 'wall' }, { x: 13.6, z: -7.8, along: 4.6, across: 2.8, label: 'wall' }, { x: 15.7, z: -12.2, along: 4.8, across: 2.4, label: 'wall' },
                    // (the poles of the camouflage net over the ring)
                    ...[-10.2, -3, 4.2].flatMap(x => [-24.2, -9.8].map(z => ({ x, z, along: 0.2, across: 0.2, label: 'pillar' })))
                ],
                plots: [{ x: -4, z: 4, along: 20, across: 34 }, { x: -2, z: -14, along: 24, across: 34 }],
                mound: true,
                pieces: [['front', 0, 0, 0], ['pad', -3, -17, 0, 0.02], ['net', -3, -17, 0], ...Array.from({ length: 12 }, (_, k) => ['leaf', 5.35 - k * 10.7 / 12, 0.25, 0])]
            }),
            chalet: Object.freeze({
                stages: ['disentis-bunker'], asset: 'assets/places/bunker.glb', x: 19464.6, z: 490.9, yaw: Math.PI / 2, reachM: 30,
                solids: [{ x: 0, z: 5.5, along: 11, across: 12, label: 'house' }, { x: 7.7, z: 3.6, along: 6.2, across: 3.4, label: 'house' }],
                plots: [{ x: 1.7, z: 4, along: 18, across: 20 }],
                pieces: [['chalet', 0, 0, 0], ['steel_post', 7, -33, 0.4], ['shot_sign', 108, -78, 2.2]]
            }),
            // The village church, which the import leaves out (it takes no building the map calls sacred): the tower with the
            // red dome in the photo from the garden's steps
            church: Object.freeze({
                stages: ['gotthard-north', 'lookout-andermatt', 'andermatt-goeschenen', 'hospental-oberalp'], asset: 'assets/places/andermatt.glb',
                x: 510, z: -384, yaw: 0.541, reachM: 30,
                solids: [
                    { x: -3.2, z: 0, along: 14.6, across: 27, label: 'church' }, { x: 14.7, z: 0.4, along: 10, across: 9, label: 'church' },
                    { x: 11, z: -8.1, along: 5.1, across: 5.1, label: 'church' }, { x: 16.6, z: -6.8, along: 5, across: 6.4, label: 'church' }
                ],
                plots: [{ x: 1.5, z: -1.6, along: 19, across: 37 }],
                pieces: [['church', 0, 0, 0], ['tower', 11, -8.1, 0], ['belfry', 11, -8.1, 0, 25.4]]
            }),
            // The Bernese Oberland (tools/blender/oberland_places.py). The lake's edge at Iseltwald, below the car park: a
            // bench made of a red boat's bow under a tree, someone asleep in the grass, and a swan close in
            iseltwald: Object.freeze({
                stages: ['innertkirchen-iseltwald', 'iseltwald-lauterbrunnen'], asset: 'assets/places/lake.glb', x: -41381, z: -11752, yaw: Math.PI / 2, reachM: 24,
                plots: [{ x: 0, z: -11, along: 22, across: 26 }], short: [{ x: 0, z: -12.5, along: 20, across: 40 }],
                pieces: [['boat_bench', 1, -13.6, 0.08], ['onlooker', 0.55, -13.78, 0.08, 0.05], ['walnut', 3.8, -10.6, 0], ['walnut_leaves', 3.8, -10.6, 0], ['napper', -4.6, -14.6, 1.75], ['shore', -11.9, -16.9, 0.06], ['shore', -6, -17.2, 0.03], ['shore', 0, -17.3, 0], ['shore', 6, -17.2, -0.04], ['shore', 11.9, -16.9, -0.06], ['swan', -2.2, -22.6, -0.9]]
            }),
            // The two flags over the street of Lauterbrunnen, the valley and its falls behind them
            streetFlags: Object.freeze({
                stages: ['iseltwald-lauterbrunnen', 'lauterbrunnen-grindelwald'], asset: 'assets/places/oberland.glb', x: -52074.6, z: 4502, yaw: 0, reachM: 12,
                solids: [{ x: -8, z: 0, along: 0.3, across: 0.3, label: 'pillar' }, { x: 8, z: 0, along: 0.3, across: 0.3, label: 'pillar' }],
                pieces: [['street_flags', 0, 0, 0]]
            }),
            // The terrace over Grindelwald: three bikes on grid pavers, and a table under a parasol at the rail
            terraceBikes: Object.freeze({
                stages: ['lauterbrunnen-grindelwald', 'grindelwald-scheidegg'], asset: 'assets/places/oberland.glb', x: -43991.2, z: 1887.5, yaw: -2.543, reachM: 6,
                pieces: [['grid_pad', 0, 0, 0]],
                bikes: [{ id: 'bike07_mt09_black', x: -1.6, z: 0, turn: 0.1, up: 0.03 }, { id: 'bike02_speed_triple', x: 0.1, z: 0.1, turn: -0.12, up: 0.03 }, { id: 'bike01_z650', x: 1.7, z: 0, turn: -0.2, up: 0.03 }]
            }),
            terraceTable: Object.freeze({
                stages: ['lauterbrunnen-grindelwald', 'grindelwald-scheidegg'], asset: 'assets/places/restaurant.glb', x: -43987.6, z: 1881.6, yaw: 0.25, reachM: 5,
                pieces: [['table', 0, 0, 0], ['parasol', 0, 0, 0.3]]
            }),
            // Finds off the road, for who goes to look (tools/blender/finds.py). The picture frame under its stickers, on
            // the gravel over the Furka's bends
            frame: Object.freeze({
                stages: ['grimsel-furka', 'furka-hospental'], asset: 'assets/places/finds.glb',
                x: -13583.5, z: 6726.2, yaw: -1.117, reachM: 6, plots: [{ x: 0, z: 0, along: 7, across: 6 }], pieces: [['frame', 0, 0, 0]]
            }),
            // The bronze flute player in Andermatt, on the river's wall at the corner of the bridge, where the lane leaves
            // along the water (the tourist office's own position, and the photos'; tools/blender/piper.py). He sits on the wall the lane has
            // there, so his height is the wall's (`y`) and not the land's, which falls to the river under it
            faun: Object.freeze({
                stages: ['gotthard-north', 'lookout-andermatt', 'andermatt-goeschenen', 'hospental-oberalp'], asset: 'assets/places/faun.glb',
                x: 755.25, y: 1446.82, z: -381.19, yaw: Math.PI + 0.183, reachM: 6, solids: [{ x: -0.68, z: 0.05, along: 0.8, across: 3.24, label: 'wall' }], plots: [{ x: -0.7, z: -0.5, along: 3, across: 5 }], pieces: [['statue', 0, 0, 0], ['faun', 0, 0, 0], ['faun_wall', 1.336, 1.02, -4.153]]
            }),
            // The dark robed figure on its plinth, on the grass of the Gotthard's summit, on slabs of pale granite, with the
            // old fort's low turf-roofed barracks behind
            monument: Object.freeze({
                stages: ['gotthard-north', 'lookout-andermatt', 'tremola'], asset: 'assets/places/finds.glb',
                x: -1500.4, z: 8125.8, yaw: 1.76, reachM: 48,
                plots: [{ x: 0, z: -1, along: 9, across: 13 }, { x: -7, z: 38, along: 16, across: 34 }, { x: -9, z: 28, along: 10, across: 14 }, { x: 11.5, z: 40, along: 9, across: 10 }],
                // (the three masts of the photo stand before the fort's far end)
                pieces: [['monument', 0, 0, 0], ['slabs', 0, 0, 0], ['casemate', -7, 37, 0], ['casemate_low', -9, 27, 0.06], ['bunker', 11.5, 40, -0.12], ['mast_cross', -18.5, 27, 0.3], ['mast_stars', -21, 27.6, 0.3], ['mast_bull', -23.5, 28.2, 0.3]]
            }),
            // The old fort's stores in the hill over Andermatt, far off the road
            fort: Object.freeze({
                stages: ['andermatt-goeschenen'], asset: 'assets/places/finds.glb', x: -444, z: -1523, yaw: 0.314, reachM: 20,
                plots: [{ x: 0, z: 0, along: 9, across: 10 }, { x: 8.5, z: 2.5, along: 7, across: 8 }],
                pieces: [['bunker', 0, 0, 0], ['magazine', 8.5, 2.5, 0.12]]
            }),
            // The fort's open gun position, in the hollow that the land's own data still has there, and someone who looks out
            // over the valley from its bank
            gunpit: Object.freeze({
                stages: ['andermatt-goeschenen'], asset: 'assets/places/fort.glb', x: -410, z: -1540, yaw: 0.785, reachM: 12, turfM: 30,
                solids: [{ x: -3.4, z: 0.4, along: 9.6, across: 1.5, label: 'wall' }, { x: 3.4, z: 0.4, along: 9.6, across: 1.5, label: 'wall' }, { x: 0, z: 5.1, along: 1.5, across: 8.4, label: 'wall' }],
                plots: [{ x: 0, z: 0, along: 17, across: 14 }], pieces: [['gunpit', 0, 0, 0]]
            }),
            // ...who stands on the rock at the edge of the same hill, Andermatt below
            outlook: Object.freeze({
                stages: ['andermatt-goeschenen'], asset: 'assets/places/fort.glb', x: -370.3, z: -1513.9, yaw: 3.904, reachM: 4, turfM: 16,
                solids: [{ x: 1.55, z: 0.25, along: 1, across: 1.5, label: 'stone' }], pieces: [
                    ['outlook', 0, 0, 0],
                    ['heather', 1.5, 3.0, 4.9], ['heather', 4.9, 3.0, 5.7], ['heather', -4.7, 1.3, 5.8], ['heather', 1.8, 4.0, 0.7], ['heather', 0.7, 2.0, 0.1], ['heather', -2.7, 0.1, 5.7],
                    ['heather', 3.0, -0.6, 4.9], ['heather', -3.5, 2.2, 0.8], ['heather', -5.0, 3.8, 1.3], ['heather', -2.7, 4.5, 5.4], ['heather', -2.0, 4.4, 3.3], ['heather', 5.1, 3.9, 1.9],
                    ['heather', -1.2, -0.6, 0.9], ['heather', -4.3, 0.3, 3.7], ['heather', -5.0, 2.6, 2.1], ['heather', -1.7, 3.5, 3.0], ['heather', -1.7, 1.4, 4.4], ['heather', -4.4, 4.4, 0.1],
                    ['heather', 2.9, 3.6, 0.1], ['heather', 3.3, 0.7, 3.6], ['heather', -4.9, -1.3, 1.1], ['heather', 5.0, -0.4, 4.7], ['heather', -1.4, 0.6, 3.3], ['heather', 4.0, -1.4, 5.9],
                    ['heather', -1.4, 4.1, 3.4], ['heather', -3.1, -1.1, 0.9], ['heather', 5.4, 1.7, 2.5], ['heather', -2.5, 2.1, 5.1], ['heather', 3.8, -0.8, 4.5], ['heather', 5.0, 2.3, 4.9]
                ]
            }),
            outlooker: Object.freeze({
                stages: ['andermatt-goeschenen'], asset: 'assets/places/finds.glb', x: -370.3, z: -1513.9, yaw: 3.904, reachM: 4, pieces: [['hiker', 0, 0, 0]]
            }),
            // A back of granite the ice rubbed smooth, on the verge over the Grimsel's lake, a marker stone in front of it
            whaleback: Object.freeze({
                stages: ['guttannen-grimsel'], asset: 'assets/places/finds.glb', x: -19018.6, z: 7439.4, yaw: 0.785, reachM: 6,
                pieces: [['whaleback', 0, 0, 0], ['marker', -1.7, 2.1, 0.4]]
            }),
            // The tall beer on its little pallet, from the photo in Andermatt and the restaurant's own terrace: on the garden's
            // table there, and on the empty tables here
            gardenBeer: Object.freeze({
                stages: ['gotthard-north', 'lookout-andermatt', 'andermatt-goeschenen', 'hospental-oberalp'], asset: 'assets/places/stand.glb', x: 598.2, z: -493.46, yaw: -1.08, reachM: 0,
                pieces: [['picnic', -6.4, 17.2, 0.2], ['beer', -6.7, 17.1, 0.4, 0.74], ['beer_set', -6.7, 17.1, 0.4, 0.74], ['beer', -6.0, 17.3, 2.6, 0.74], ['beer_set', -6.0, 17.3, 2.6, 0.74]]
            }),
            // Its cat, on the forecourt before the tables
            lunchCat: Object.freeze({
                stages: ['gadmen-innertkirchen', 'innertkirchen-guttannen', 'innertkirchen-iseltwald', 'scheidegg-innertkirchen'], asset: 'assets/places/lunch.glb', x: -27526.35, z: -8072.6, yaw: 2.826, reachM: 0,
                pieces: [['cat', 9.6, -6.6, 0.5]]
            }),
            terraceBeer: Object.freeze({
                stages: ['gadmen-innertkirchen', 'innertkirchen-guttannen', 'innertkirchen-iseltwald', 'scheidegg-innertkirchen'], asset: 'assets/places/stand.glb', x: -27526.35, z: -8072.6, yaw: 2.826, reachM: 0,
                pieces: [['beer', -4.9, -4.95, 0.2, 0.756], ['beer_set', -4.9, -4.95, 0.2, 0.756], ['beer', -0.35, -7.15, 2.4, 0.756], ['beer_set', -0.35, -7.15, 2.4, 0.756], ['beer', 13.2, -2.75, 1.1, 0.756], ['beer_set', 13.2, -2.75, 1.1, 0.756]]
            }),
            // A cyclist who rests off the road on the Susten, below the pass
            cyclist: Object.freeze({
                stages: ['goeschenen-susten', 'susten-gadmen'], asset: 'assets/places/wayside.glb', x: -10338.5, z: -11436, yaw: -0.95, reachM: 4,
                pieces: [['cyclist', 0, 0, 0]]
            }),
            // The stand below the Susten's top: a black naked bike on the turf, the old stock fence over the drop behind it
            stockFence: Object.freeze({
                stages: ['goeschenen-susten', 'susten-gadmen'], asset: 'assets/places/wayside.glb', x: -10534, z: -11273, yaw: -1.52, reachM: 8,
                pieces: [['stock_fence', 4.5, -0.3, Math.PI]], bikes: [{ id: 'bike02_speed_triple', x: 2.2, z: 2.4, turn: 2.0 }]
            }),
            // The large dark timber house over the building site, in both evening photos from the yard; the same again stands
            // against its back, its gable to the left over the first one's roof, in place of the map's second block there
            timberHouse: Object.freeze({
                stages: ['gotthard-north', 'lookout-andermatt', 'andermatt-goeschenen', 'hospental-oberalp'], asset: 'assets/places/wayside.glb', x: 540.75, z: -499.35, yaw: -1.092, reachM: 34,
                solids: [{ x: 0, z: 8.8, along: 17.6, across: 26.6, label: 'house' }, { x: 3.2, z: 21, along: 17.6, across: 26.6, label: 'house' }],
                plots: [{ x: 0, z: 8.8, along: 20.6, across: 29.6 }, { x: 3.2, z: 21, along: 20.6, across: 29.6 }],
                pieces: [['timber_house', 0, 0, 0], ['timber_house', 3.2, 12.2, 0]]
            }),
            // The tower crane over the roofs of Andermatt, with the fence of its site
            crane: Object.freeze({
                stages: ['gotthard-north', 'lookout-andermatt', 'andermatt-goeschenen', 'hospental-oberalp'], asset: 'assets/places/wayside.glb', x: 431, z: -573, yaw: 2.5, reachM: 14,
                pieces: [['crane_mast', 0, 0, 0], ['crane_top', 0, 0, 0, 30.02], ['site_fence', 0, -7, 0], ['site_fence', 7.4, 0, 1.5708]]
            }),
            // The three flags on the Furka: the country's and those of the two cantons that meet there
            masts: Object.freeze({
                stages: ['grimsel-furka', 'furka-hospental'], asset: 'assets/places/finds.glb', x: -12710, z: 6230, yaw: -0.96, reachM: 6,
                plots: [{ x: 0, z: 0, along: 2, across: 8 }], pieces: [['mast_cross', -2.6, 0, 0], ['mast_stars', 0, 0, 0], ['mast_bull', 2.6, 0, 0]]
            }),
            // The shoulder over the valley opposite the stop on the Furka: three bikes in a row, a rider on a rock beside them
            shoulder: Object.freeze({
                stages: ['grimsel-furka', 'furka-hospental'], asset: 'assets/places/finds.glb', x: -12712, z: 6273, yaw: 0.785, reachM: 6,
                pieces: [['sitter', 4.6, 0.9, 2.6]],
                bikes: [{ id: 'bike01_z650', x: -2.1, z: 0.1, turn: 0.12 }, { id: 'bike07_mt09_black', x: -0.2, z: 0.3, turn: 0.02 }, { id: 'bike02_speed_triple', x: 1.9, z: 0, turn: -0.3 }]
            }),
            // The hut of a garage by the road into Innertkirchen, and a bike of the group that fell over in its yard
            garage: Object.freeze({
                stages: ['gadmen-innertkirchen', 'innertkirchen-guttannen', 'innertkirchen-iseltwald', 'scheidegg-innertkirchen'], asset: 'assets/places/finds.glb', x: -27491.3, z: -7806.7, yaw: -1.107, reachM: 6,
                solids: [{ x: 0, z: 3.7, along: 7.4, across: 9.6, label: 'hut' }, { x: -6.5, z: 2.8, along: 5, across: 3.4, label: 'tent' }],
                plots: [{ x: -1.5, z: 1, along: 15, across: 17 }], lawns: [{ x: -1.5, z: -1, along: 19, across: 17 }],
                pieces: [['garage', 0, 0, 0]],
                // (its wheels to whoever looks from the yard, its rider behind it)
                bikes: [{ id: 'bike07_mt09_black', x: 1.3, z: -2.6, turn: -0.93, up: 0.07, down: true }]
            }),
            garageRider: Object.freeze({
                stages: ['gadmen-innertkirchen', 'innertkirchen-guttannen', 'innertkirchen-iseltwald', 'scheidegg-innertkirchen'], asset: 'assets/places/lunch.glb', x: -27491.3, z: -7806.7, yaw: -1.107, reachM: 6,
                pieces: [['kneeler', 1.96, -1.72, 0.64, 0.07], ['glove', 0.35, -3.5, 0.5, 0.07], ['glove', 0.1, -3.36, -0.7, 0.07]]
            }),
            // The gravel stand beside the falls under the Furka: a black naked bike on its side stand, its rider asleep
            // on the bench
            falls: Object.freeze({
                stages: ['grimsel-furka', 'furka-hospental'], asset: 'assets/places/finds.glb', x: -9985.4, z: 4097.3, yaw: 0, reachM: 6,
                pieces: [['sleeper', -3.6, -1.1, Math.PI]], bikes: [{ id: 'bike02_speed_triple', x: 0, z: 0, turn: 0.6 }]
            }),
            // The vent of the road tunnel over the gorge under Andermatt, a tilted beam of concrete out of the hill
            airshaft: Object.freeze({
                stages: ['andermatt-goeschenen'], asset: 'assets/places/finds.glb', x: -230, z: -1938, yaw: -0.708, reachM: 6,
                plots: [{ x: 0, z: -1, along: 38, across: 10 }], pieces: [['airshaft', 0, 0, 0]]
            }),
            // The halt outside the hairpin on the Susten's west side: four bikes along the granite wall, helmets and jackets on
            // the ground beside them, people who stand about (tools/blender/rest.py); and three more at the blocks of the
            // car park inside the bend
            hairpinRim: Object.freeze({
                stages: ['susten-gadmen'], asset: 'assets/places/rest.glb', x: -13545, z: -11225, yaw: 0, reachM: 14,
                pieces: [['percher', -6.05, 1.5, -1.83], ['talker', -4.4, 2.1, 1.19], ['looker', -5.7, 5.7, 1.47], ['pale', -5.4, 8.9, 1.88], ['phone', -3.1, 6.3, 0.56], ['kit_dark', 1.6, -2.7, 0.7], ['kit_pale', -0.7, -0.9, -0.5]],
                bikes: [{ id: 'bike05_g310gs', x: 6, z: -6.8, turn: -1.95 }, { id: 'bike07_mt09_black', x: 2.5, z: -5.3, turn: -1.85 }, { id: 'bike02_speed_triple', x: -0.1, z: -3.7, turn: -1.9 }, { id: 'bike09_duke890', x: -2.3, z: -1.3, turn: -1.6 }]
            }),
            hairpinPark: Object.freeze({
                stages: ['susten-gadmen'], asset: 'assets/places/rest.glb', x: -13510, z: -11205, yaw: 0, reachM: 10,
                pieces: [['percher', 2.1, 3.1, -0.37], ['looker', 0.4, 0.2, -2.61], ['kit_dark', 4.4, 1, 0.4]],
                bikes: [{ id: 'bike08_xsr900', x: -7.4, z: -2.6, turn: 0.3 }, { id: 'bike10_tiger900', x: -5.2, z: -1.8, turn: 0.2 }]
            }),
            // The old lane of Andermatt (WorldSurfaces.STREETS): the houses at its edge, which the import left out for the
            // width it gave the road. The inn with its arcade stands on its own outline of the map, the others where the
            // lane has room between the folders' houses
            inn: WorldSights.onLane('arcade', 472.66, -253.47, 0.552, {
                solids: [{ x: 0, z: 6.5, along: 7.8, across: 13.4, label: 'house' }, ...[-6.34, -2.11, 2.11, 6.34].map(x => ({ x, z: 0.33, along: 0.7, across: 0.72, label: 'pillar' }))],
                pieces: [['flag_white', -2.05, 0, 0], ['flag_yellow', 2.05, 0, 0], ['sign', 6.35, 0, 0], ['firewood', 5.3, 2.52, 0], ['board', -3.7, -0.45, 0.2], ['bollard', 7.2, -0.7, 0], ['bollard', -7.2, -0.7, 0], ['bench', -4.3, 2.5, 0]]
            }),
            timber: WorldSights.onLane('planked', 478.06, -267.59, -2.59, { pieces: [['flag_red', 0, 0, 0], ['bench', 1.1, -0.06, 0], ['firewood', -4.48, 4.2, Math.PI / 2], ['lamp', -3.7, 0, 0]] }),
            timberEast: WorldSights.onLane('planked', 552.54, -285.64, 0.245, { pieces: [['bench', 1.1, -0.06, 0], ['flag_green', 0, 0, 0], ['bollard', -5, -0.6, 0]] }),
            steel: WorldSights.onLane('rusted', 564.52, -288.66, 0.322, {}),
            shingled: WorldSights.onLane('shingled', 463.7, -258.85, -2.613, { pieces: [['flag_red', 0.3, 0, 0], ['bollard', -7.2, -0.6, 0], ['bench', 4.9, -0.06, 0]] }),
            shingledMid: WorldSights.onLane('shingled', 576.79, -302.45, -2.82, { pieces: [['flag_yellow', 0.3, 0, 0], ['flag_red', -3.1, 0, 0], ['bollard', 7.2, -0.6, 0], ['bollard', -7.2, -0.6, 0], ['lamp', -6.5, 0, 0]] }),
            timberFar: WorldSights.onLane('planked', 619.25, -308.24, 0.353, { pieces: [['flag_red', 0, 0, 0], ['bench', 1.1, -0.06, 0], ['bollard', 5, -0.6, 0]] })
        });
    }

    // A house of the old lane as a site of its own: its front's middle on (x, z), its small things in the house's frame
    static get LANE_HOUSES() { return { arcade: [10.4, 13.4], shingled: [8.5, 13.6], planked: [8, 8.8], rusted: [9, 9.6] }; }
    static onLane(node, x, z, yaw, { pieces = [], solids = null }) {
        const [along, across] = WorldSights.LANE_HOUSES[node];
        return Object.freeze({
            stages: ['gotthard-north', 'lookout-andermatt', 'andermatt-goeschenen'], asset: 'assets/places/oldtown.glb', x, z, yaw, reachM: 6,
            solids: solids || [{ x: 0, z: along / 2, along, across, label: 'house' }], plots: [{ x: 0, z: along / 2 - 0.6, along: along + 1.2, across: across + 0.6 }],
            pieces: [[node, 0, 0, 0], ...pieces]
        });
    }

    // What of a small piece the bike runs into, in its own frame: [along (z), across (x), label]
    static get PIECES() {
        return Object.freeze({
            table: [0.9, 1.6, 'table'], table_bare: [0.9, 1.6, 'table'], olive: [0.84, 0.84, 'plant pot'], palm: [0.6, 0.6, 'plant pot'], pingpong: [1.6, 2.8, 'table'],
            frame: [0.24, 1.42, 'sign'], faun: null, statue: null, faun_wall: [0.4, 1.9, 'wall'], monument: [1.68, 2.48, 'monument'], bunker: [7, 5.6, 'wall'], magazine: [5, 4.4, 'wall'], casemate: [8, 26.4, 'wall'], casemate_low: [5, 9.4, 'wall'], slabs: null,
            kneeler: [1, 0.7, 'rider'], sleeper: [1, 2.6, 'bench'], hiker: [1.2, 1.2, 'stone'], sitter: [0.8, 0.8, 'stone'], whaleback: [2.3, 5.8, 'stone'], marker: [0.3, 0.3, 'stone'], cyclist: [1.7, 0.5, 'cyclist'], crane_mast: [5.2, 5.2, 'crane'], crane_top: null, site_fence: [0.7, 10.8, 'fence'], stock_fence: [0.4, 10.9, 'fence'], mast_cross: [0.2, 0.2, 'flag mast'], mast_stars: [0.2, 0.2, 'flag mast'], mast_bull: [0.2, 0.2, 'flag mast'],
            gunpit: null, outlook: null, heather: null, bollard: [0.36, 0.36, 'stone'], bench: [0.5, 1.6, 'bench'], cairn: [1.1, 1.1, 'cairn'], post: [0.3, 0.3, 'signpost'], picnic: [1.6, 1.8, 'table'], beer: null, beer_set: null, firewood: [0.5, 2.4, 'firewood'],
            looker: [0.5, 0.6, 'rider'], pale: [0.5, 0.6, 'rider'], phone: [0.5, 0.6, 'rider'], talker: [0.5, 0.6, 'rider'], percher: [0.9, 0.6, 'rider'], kit_dark: null, kit_pale: null, garage: null, gloves: null, glove: null, airshaft: null, arcade: null, shingled: null, planked: null, rusted: null, sign: null, lamp: null, board: null, flag_red: null, flag_yellow: null, flag_white: null, flag_green: null,
            parasol: null, cat: null, rose: null, hotel: null, pergola: null, lodge: null, pavilion: null, church: null, tower: null, belfry: null, timber_house: null,
            swan: null, boat_bench: [1.1, 2.6, 'bench'], onlooker: null, shore: null, walnut: [0.6, 0.6, 'tree'], walnut_leaves: null, napper: [0.6, 2, 'rider'], street_flags: null, grid_pad: null,
            front: null, leaf: null, pad: null, net: null, chalet: null, steel_post: [1.24, 1.24, 'post'], shot_sign: [0.2, 0.2, 'sign']
        });
    }
    static get SMALL() { return Object.freeze(['table', 'table_bare', 'olive', 'palm', 'parasol', 'cat', 'glove', 'pingpong', 'rose', 'frame', 'faun', 'statue', 'gloves', 'kneeler', 'sleeper', 'hiker', 'sitter', 'marker', 'cyclist', 'site_fence', 'stock_fence', 'bollard', 'bench', 'cairn', 'post', 'picnic', 'beer', 'beer_set', 'firewood', 'sign', 'lamp', 'board', 'steel_post', 'shot_sign', 'swan', 'boat_bench', 'onlooker', 'napper', 'looker', 'pale', 'phone', 'talker', 'percher', 'kit_dark', 'kit_pale']); }

    // How far before its front (its -z) a house is set on the ground: it is as wide as the slope it stands on
    static get FOOT() { return Object.freeze({ front: 1.5, chalet: 1.2, hotel: 3.4, lodge: 2.8, arcade: 0.8, shingled: 0.8, planked: 0.8, rusted: 0.8, airshaft: 14, timber_house: 1.5 }); }

    static sitesOf(stage) {
        return Object.values(WorldSights.SITES).filter(site => site.stages.includes(stage)).concat(WorldSights.standSites(stage));
    }

    // What stands on the gravel stands of a leg (js/world/stands-data.js): a cairn, a picnic table or a waymark at the back
    // of each, off its middle, turned a little
    static standSites(stage) {
        if (typeof Stands === 'undefined') return [];
        return Stands.of(stage).filter(s => s.thing).map(s => {
            // (+z of the site's frame is away from the road, +x along it)
            const c = Math.cos(s.heading), n = Math.sin(s.heading), yaw = Math.atan2(c, -n), own = Math.abs(Math.sin(s.x * 12.9898 + s.z * 78.233));
            const turn = s.thing === 'post' ? own * 6.28 : (own - 0.5) * 0.5;
            return { stages: [stage], asset: 'assets/places/stand.glb', x: s.x, z: s.z, yaw, reachM: 0, pieces: [[s.thing, (own - 0.5) * 0.36 * s.along, 0.27 * s.across, turn]] };
        });
    }

    // (x, z) of a site's frame in the world, and a box of it as {x, z, heading, along, across}
    static at(site, x, z) {
        const c = Math.cos(site.yaw), s = Math.sin(site.yaw);
        return { x: site.x + x * c + z * s, z: site.z - x * s + z * c };
    }
    static box(site, b, turn = 0) {
        return { ...WorldSights.at(site, b.x, b.z), heading: site.yaw + turn, along: b.along, across: b.across, ...(b.label ? { label: b.label } : {}) };
    }

    // The boxes no tree, rock or tuft of the scenery may stand in, for a stage
    static plotsOf(stage) {
        return WorldSights.sitesOf(stage).flatMap(site => (site.plots || []).map(p => WorldSights.box(site, p)));
    }

    // The ground round a site that is grass, whatever the map calls it: {x, z, r}
    static turfOf(stage) {
        return WorldSights.sitesOf(stage).filter(site => site.turfM).map(site => ({ x: site.x, z: site.z, r: site.turfM }));
    }

    // Its kept lawns: no tall grass, flower or stone stands there
    static lawnsOf(stage) {
        return WorldSights.sitesOf(stage).flatMap(site => (site.lawns || []).map(p => WorldSights.box(site, p)));
    }

    // Where its grass is short: people sit and lie there, and park on it
    static shortOf(stage) {
        return WorldSights.sitesOf(stage).flatMap(site => (site.short || []).map(p => WorldSights.box(site, p)));
    }

    // The solids of a stage's sites: its houses, and its tables, its pots, its people and its bikes where they stand (`piece`
    // and `bike`: which of the site's)
    static solidsOf(stage, sites = WorldSights.sitesOf(stage)) {
        const out = [];
        for (const site of sites) {
            for (const b of site.solids || []) out.push(WorldSights.box(site, b));
            site.pieces.forEach(([node, x, z, turn], k) => {
                const solid = WorldSights.PIECES[node];
                if (solid) out.push({ ...WorldSights.box(site, { x, z, along: solid[0], across: solid[1], label: solid[2] }, turn), site, piece: k });
            });
            (site.bikes || []).forEach((b, k) => out.push({ ...WorldSights.box(site, { x: b.x, z: b.z, along: 2.1, across: b.down ? 1.2 : 0.75, label: 'parked bike' }, b.turn), site, bike: k }));
        }
        return out;
    }

    // The houses of a stage's sites as the chase camera's walls (WorldEnvironment.cameraFaces): their solids that are no
    // steps, each to the roof
    static get HOUSE_M() { return 20; }
    static housesOf(stage) {
        return WorldSights.sitesOf(stage).flatMap(site => (site.solids || []).filter(b => b.label !== 'steps' && b.label !== 'pillar').map(b => ({ ...WorldSights.box(site, b), highM: WorldSights.HOUSE_M })));
    }

    // Whether (x, z) is among the tables of a site's terrace, at a stop (CarPark lays no bay there)
    static onTerrace(x, z) {
        for (const site of Object.values(WorldSights.SITES)) {
            if (!site.terrace || Math.abs(x - site.x) + Math.abs(z - site.z) > 90) continue;
            const dx = x - site.x, dz = z - site.z, c = Math.cos(site.yaw), s = Math.sin(site.yaw);
            const u = dx * c - dz * s, v = dx * s + dz * c;
            if (site.terrace.some(b => Math.abs(u - b.x) < b.across / 2 && Math.abs(v - b.z) < b.along / 2)) return true;
        }
        return false;
    }

    // Whether a site stands at a stop of the game (its own tables are there: StopScene lays none)
    static holds(stop) {
        return Object.values(WorldSights.SITES).some(site => Math.hypot(site.x - stop.x, site.z - stop.z) < (site.reachM || 30));
    }

    constructor(env, sites, models) {
        this.env = env;
        this.sites = sites;
        this.models = models;
        this.groups = sites.map(() => null);
        this.solids = [];
    }

    // Loads the models of a stage's sites; null for a stage with none, or where no model can be had (logged)
    static async load(env, loadModel) {
        const sites = WorldSights.sitesOf((env.config && env.config.id) || '');
        if (!sites.length) return null;
        const models = new Map();
        for (const asset of new Set(sites.map(site => site.asset))) {
            try {
                const model = await loadModel(asset);
                models.set(asset, typeof LandShade !== 'undefined' && LandShade.adoptModel ? LandShade.adoptModel(model, { building: true }) : model);
            } catch (error) {
                console.warn(`world sights: ${asset} unavailable (${error.message}); left out`);
            }
        }
        if (!models.size) return null;
        const sights = new WorldSights(env, sites.filter(site => models.has(site.asset)), models);
        // (without it its people stand as a post does)
        if (typeof Bystander !== 'undefined' && sights.sites.some(site => site.pieces.some(([node]) => WorldSights.PEOPLE.includes(node)))) {
            sights.rig = await Bystander.load().catch(error => { console.warn('world sights: the joints of the people did not load', error); return null; });
        }
        // A mast without its flag is no reason to leave the place out
        if (typeof WorldFlags !== 'undefined' && sights.sites.some(site => site.pieces.some(([node]) => WorldFlags.PIECES[node]))) {
            sights.film = await WorldFlags.load().catch(error => { console.warn('world sights: the flags did not load', error); return null; });
        }
        return sights;
    }

    // The height a piece stands at, or null while the land there is not in
    groundAt(x, z) {
        const area = (this.env.stopAreas || []).find(a => a.edgeDistance(x, z) < 0.6);
        if (area) return area.heightAt(x, z) + (typeof StopArea !== 'undefined' ? StopArea.UP_M : 0);
        const y = this.env.ground.tileHeight(x, z);
        return y === null || !Number.isFinite(y) ? null : y;
    }

    // Each frame: a site is built once the land under it is in, and drawn within REACH_M (its small things NEAR_M)
    // `also`: a second place the camera goes to (StopFilm.land)
    update(position, also = null) {
        if (!position) return;
        this.sites.forEach((site, k) => {
            let far = Math.hypot(site.x - position.x, site.z - position.z);
            for (let p = also; p; p = p.next) far = Math.min(far, Math.hypot(site.x - p.x, site.z - p.z));
            const shown = mesh => (mesh.userData.small ? far < WorldSights.NEAR_M : !mesh.userData.level || (mesh.userData.level === 'far') === (far >= WorldSights.FAR_M));
            if (far < WorldSights.REACH_M && !this.groups[k]) {
                this.groups[k] = this.build(site);
                // (the site comes in as a whole, each piece at the level it has here)
                if (this.groups[k]) { for (const mesh of this.groups[k].children) mesh.visible = shown(mesh); ModelFade.appear(ModelFade.dress(this.groups[k])); }
            }
            const group = this.groups[k];
            if (!group) return;
            if (group.userData.flags && far < WorldFlags.MOVES_M) for (const flag of group.userData.flags) WorldFlags.move(flag, performance.now() / 1000);
            ModelFade.show(group, far < WorldSights.REACH_M);
            for (const mesh of group.children) ModelFade.show(mesh, !mesh.userData.struck && shown(mesh));
        });
    }

    build(site) {
        const model = this.models.get(site.asset);
        const spots = site.pieces.map(([node, x, z, turn, up = 0]) => {
            const p = WorldSights.at(site, x, z);
            const before = WorldSights.FOOT[node], foot = before ? WorldSights.at(site, x, z - before) : p, y = Number.isFinite(site.y) ? site.y : this.groundAt(foot.x, foot.z);
            return { node, x: p.x, y: y === null ? null : y + up, z: p.z, yaw: site.yaw + turn };
        });
        if (spots.some(p => p.y === null)) return null;
        const group = new THREE.Group();
        group.name = 'world-sights';
        const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
        // (instances are placed from the site's middle: a place far from the origin loses millimetres in 32 bits)
        // (a site can be bikes alone)
        const base = spots.length ? spots[0].y : this.groundAt(site.x, site.z);
        if (base === null) return null;
        group.position.set(site.x, base, site.z);
        const nodes = [...new Set(spots.map(p => p.node))].flatMap(node => (model.meshes.has(`${node}_far`) ? [[node, node, 'near'], [`${node}_far`, node, 'far']] : [[node, node, null]]));
        for (const [name, node, level] of nodes) {
            const raw = model.meshes.get(name);
            if (!raw) {
                console.warn(`world sights: no node ${name} in ${site.asset}; left out`);
                continue;
            }
            const flat = node === 'pad' || node === 'grid_pad';
            const parts = typeof Scenery !== 'undefined' ? Scenery.dress(raw, Scenery.surfaceMaps) : raw;
            const own = spots.filter(p => p.node === node);
            for (const part of parts) {
                if (part.material && part.material.name === 'turf') {
                    for (const p of own) group.add(this.turf(part.geometry, p, site, base));
                    continue;
                }
                // (a weathered rock is of the stone of the boulders round it)
                const material = part.material && part.material.name === 'rock' ? Scenery.boulderMaterial() : part.material;
                const mesh = new THREE.InstancedMesh(part.geometry, material, own.length);
                own.forEach((p, n) => mesh.setMatrixAt(n, matrix.compose(new THREE.Vector3(p.x - site.x, p.y - base, p.z - site.z), flat ? this.layFlat(p, turn) : turn.setFromAxisAngle(up, p.yaw), one)));
                mesh.name = `sight:${name}`;
                mesh.userData.level = level;
                mesh.visible = level !== 'far';
                mesh.castShadow = true;
                mesh.receiveShadow = true;
                mesh.userData.world = 'sight';
                // (culled by its distance above, as the game's other instanced meshes are: three's own test read the group's
                // origin, not the pieces, and the cat was gone from close up)
                mesh.userData.skipCulling = true;
                mesh.frustumCulled = false;
                mesh.userData.small = WorldSights.SMALL.includes(node);
                group.add(mesh);
            }
        }
        if (this.film) group.userData.flags = WorldFlags.fly(this.film, spots, group, group.position);
        if (site.mound) group.add(this.mound(site, base));
        this.standBikes(site, group, base);
        if (this.env.group) this.env.group.add(group);
        if (this.env.onMeshBuilt) this.env.onMeshBuilt(group);
        this.addSolids();
        return group;
    }

    // The turf of a model, drawn as the land beside it is and in the land's colour where it stands
    turf(shape, p, site, base) {
        const geometry = shape.clone(), at = geometry.attributes.position, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
        const foot = typeof this.env.edgeFoot === 'function' ? this.env.edgeFoot(new Set()) : null, shades = [], uvs = [];
        for (let i = 0; i < at.count; i++) {
            const x = p.x + at.getX(i) * c + at.getZ(i) * s, z = p.z - at.getX(i) * s + at.getZ(i) * c;
            shades.push(...RoadMesh.landTint(foot, [x, p.y + at.getY(i), z]).slice(0, 3));
            uvs.push(x / 4, z / 4);
        }
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geometry.userData.linearColors = true;
        const mesh = new THREE.Mesh(geometry, RoadMesh.turfMaterial());
        mesh.position.set(p.x - site.x, p.y - base, p.z - site.z);
        mesh.rotation.y = p.yaw;
        mesh.name = 'sight:turf';
        mesh.castShadow = mesh.receiveShadow = true;
        Object.assign(mesh.userData, { world: 'sight', skipCulling: true, small: false, level: null });
        mesh.frustumCulled = false;
        return mesh;
    }

    // The earth over a hall built into a slope: from the front's top edge up and back, and down into the land at both
    // sides and behind, in the land's own colours and material (the model's own was one olive slab with its edge in the air)
    mound(site, base) {
        const smooth = t => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
        const noise = (u, w) => Math.sin(u * 1.7 + w * 0.9) * 0.5 + Math.sin(u * 0.61 - w * 1.3 + 2) * 0.5;
        const foot = typeof this.env.edgeFoot === 'function' ? this.env.edgeFoot(new Set()) : null;
        const point = (u, w) => {
            const p = WorldSights.at(site, -u, w), land = this.env.ground.tileHeight(p.x, p.z);
            const edge = u < 7 ? 6 : u < 16 ? 4.75 : 4.7 - 0.1 * (u - 16), back = smooth(w / 7);
            const top = base + edge * (1 - back) + 5.7 * back - 0.15 + (w - 1) * 0.34 + noise(u, w) * 0.16 * smooth((w - 1) / 3);
            const out = smooth(Math.max((-6.5 - u) / 6, (u - 18) / 8, (w - 7) / 11));
            return [p.x, Number.isFinite(land) ? Math.max(land - 0.3, top * (1 - out) + (land - 0.3) * out) : top, p.z];
        };
        const positions = [], shades = [], uvs = [], us = [], ws = [1, 1.8, 2.8, 4, 5.5, 7, 9, 11, 13, 15.5, 18];
        for (let u = -12.5; u <= 26; u += 1.1) us.push(u);
        for (let i = 0; i + 1 < us.length; i++) for (let k = 0; k + 1 < ws.length; k++) {
            const a = point(us[i], ws[k]), b = point(us[i + 1], ws[k]), c = point(us[i + 1], ws[k + 1]), d = point(us[i], ws[k + 1]);
            for (const q of [a, b, c, a, c, d]) { positions.push(q[0] - site.x, q[1] - base, q[2] - site.z); shades.push(...RoadMesh.landTint(foot, q)); uvs.push(q[0] / 4, q[2] / 4); }
        }
        const geometry = RoadMesh.geometry(positions, shades);
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geometry.userData.linearColors = true;
        const mesh = RoadMesh.mesh(geometry, 'sight:mound', RoadMesh.apronMaterial());
        mesh.castShadow = true;
        mesh.userData.skipCulling = true;
        mesh.frustumCulled = false;
        return mesh;
    }

    // Paint on the ground lies as the ground does: the turn of a piece whose up is the slope of the 4 m round it. (Read
    // from the ground as drawn: beside a road the land alone lies a third of a metre under the asphalt, and the pavers of
    // Grindelwald's terrace, tilted to that, stood in the air on one side)
    layFlat(p, turn) {
        const h = 2, y = (x, z) => this.drawnAt(x, z) ?? p.y, n = new THREE.Vector3(y(p.x - h, p.z) - y(p.x + h, p.z), 2 * h, y(p.x, p.z - h) - y(p.x, p.z + h)).normalize();
        return turn.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw));
    }

    drawnAt(x, z) {
        const ground = this.env.ground, y = ground.groundY ? ground.groundY(x, z, null) : null;
        return Number.isFinite(y) ? y : this.groundAt(x, z);
    }

    // The pitch of a standing bike, both its wheels on the ground (0.7 m before and behind its middle)
    pitchAt(x, z, yaw) {
        const at = m => this.drawnAt(x + Math.sin(yaw) * m, z + Math.cos(yaw) * m), front = at(0.7), back = at(-0.7);
        return front === null || back === null ? 0 : -Math.max(-0.25, Math.min(0.25, Math.atan2(front - back, 1.4)));
    }

    // A site's bikes with nobody on them, one mesh each once its file is in: on the side stand, or where `down` lying on
    // its side as it fell
    standBikes(site, group, base) {
        if (!site.bikes || typeof BikeModels === 'undefined' || !BikeModels.parked || typeof CarModels === 'undefined') return;
        site.bikes.forEach((b, k) => {
            BikeModels.parked(b.id).then(geometry => {
                const p = WorldSights.at(site, b.x, b.z), y = this.groundAt(p.x, p.z);
                const mesh = new THREE.Mesh(geometry, CarModels.mergedFinish());
                mesh.name = 'parked-bike';
                const lies = b.down ? WorldSights.lies([geometry.attributes.position]) : null, low = lies ? lies.low : 0;
                mesh.rotation.set(lies ? 0 : this.pitchAt(p.x, p.z, site.yaw + b.turn), site.yaw + b.turn, lies ? -lies.turn * Vehicle.LEFT : 0, 'YXZ');
                mesh.position.set(p.x - site.x, (y === null ? base : y) + (b.up || 0) - base - low, p.z - site.z);
                mesh.castShadow = mesh.receiveShadow = true;
                mesh.userData.small = true;
                mesh.userData.bike = k;
                mesh.visible = false;
                group.add(ModelFade.dress(mesh));
                if (this.env.onMeshBuilt) this.env.onMeshBuilt(mesh);
            }).catch(error => console.warn(`world sights: a ${b.id} did not load; its place stays empty`, error));
        });
    }

    // How far a fallen bike lies over to its left, rad, and how low its lowest place is then: until something of it
    // touches the ground beside its tyres, which stay there (laid over by a fixed angle it stood on its bar's end, both
    // wheels in the air). `shapes`: the places of its parts in its own frame; a side stand under it is not counted
    static lies(shapes) {
        const points = [], SOFT_M = 0.012;
        for (const p of shapes) for (let i = 0; i < p.count; i += 2) { const x = p.getX(i) * Vehicle.LEFT, y = p.getY(i), z = Math.abs(p.getZ(i)); if (z > 0.4 || y > 0.32) points.push(x, y, z > 0.4 && y < 0.32 ? 1 : 0); }
        let low = 0, turn = 0.5;
        for (; turn < 1.5; turn += 0.01) {
            const c = Math.cos(turn), s = Math.sin(turn);
            let tyre = Infinity, rest = Infinity;
            for (let i = 0; i < points.length; i += 3) { const y = points[i + 1] * c - points[i] * s; if (points[i + 2]) { if (y < tyre) tyre = y; } else if (y < rest) rest = y; }
            low = Math.min(tyre, rest + SOFT_M);
            if (rest < tyre - SOFT_M) break;
        }
        return { turn, low };
    }

    // The solid pieces stop the bike as a building does: Scenery.houseAt asks its props first, and the sights there
    addSolids() {
        const scenery = this.env.scenery;
        if (this.solids.length || !scenery) return;
        this.solids = WorldSights.solidsOf((this.env.config && this.env.config.id) || '', this.sites);
        if (typeof Struck !== 'undefined') for (const w of this.solids) {
            if (w.bike !== undefined) w.strike = vehicle => this.strikeBike(w, vehicle);
            else if (w.piece !== undefined && WorldSights.PEOPLE.includes(w.site.pieces[w.piece][0])) w.strike = vehicle => this.strikePerson(w, vehicle);
        }
        const before = scenery.props;
        scenery.props = { at: (x, z, margin = 0) => this.at(x, z, margin) || (before && before.at ? before.at(x, z, margin) : null) };
    }

    // The people with joints a crash can move (tools/blender/rest.py, lunch.py)
    static get PEOPLE() { return ['looker', 'pale', 'phone', 'talker', 'percher', 'kneeler', 'onlooker', 'napper']; }

    // A bike or a person of a site that a crash reaches takes it, as the traffic does (Struck, Bystander). Null while the
    // site, or the model of it, is not there
    strikeBike(w, vehicle) {
        if (w.struck) return Struck.meet(w.struck, vehicle);
        const group = this.groups[this.sites.indexOf(w.site)], mesh = group && group.children.find(m => m.userData.bike === w.bike);
        if (!mesh || !vehicle.group || !Struck.ready()) return null;
        mesh.updateWorldMatrix(true, false);
        const at = new THREE.Vector3(), q = new THREE.Quaternion();
        mesh.matrixWorld.decompose(at, q, new THREE.Vector3());
        w.was = { x: w.x, z: w.z, heading: w.heading };
        w.struck = new Struck.Thing(this.env.group, { name: w.label, parts: Struck.partsOf(mesh), at, q, vehicle: 'bike', box: { x0: -0.375, x1: 0.375, z0: -1.05, z1: 1.05, y1: 1.1 },
            settled: (x, z, heading) => Object.assign(w, { x, z, heading }) });
        w.mesh = mesh;
        mesh.userData.struck = true;
        mesh.visible = false;
        return Struck.meet(w.struck, vehicle);
    }

    strikePerson(w, vehicle) {
        if (w.struck) return Struck.meet(w.struck, vehicle);
        const [node] = w.site.pieces[w.piece], group = this.groups[this.sites.indexOf(w.site)], still = group && group.children.find(m => m.name === `sight:${node}`);
        if (!still || !still.isInstancedMesh || !this.rig || !this.rig.people[node] || !vehicle.group || !Struck.ready() || typeof Ragdoll === 'undefined') return null;
        const n = w.site.pieces.filter(([name], k) => name === node && k < w.piece).length, one = new Bystander(this.env.group, node, still, n, this.rig);
        one.up = () => { one.dispose(); w.struck = null; };
        w.struck = one;
        return Struck.meet(one, vehicle);
    }

    // A new ride: every bike stands again, whole, and everybody is on their feet
    mend() {
        for (const w of this.solids) {
            if (!w.struck) continue;
            if (w.struck.person) { w.struck.up(); continue; }
            Object.assign(w, w.was);
            w.mesh.userData.struck = false;
            Struck.mend(w);
        }
    }

    // The solid piece whose footprint (x, z) is in or within `margin` of, or null
    at(x, z, margin = 0) {
        for (const w of this.solids) {
            if (w.struck && w.struck.wrecked) continue;
            const dx = x - w.x, dz = z - w.z;
            if (Math.abs(dx) + Math.abs(dz) > w.along + w.across + 2 * margin) continue;
            const cos = Math.cos(w.heading), sin = Math.sin(w.heading);
            if (Math.abs(dx * cos - dz * sin) <= w.across / 2 + margin && Math.abs(dx * sin + dz * cos) <= w.along / 2 + margin) return w;
        }
        return null;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { WorldSights };
