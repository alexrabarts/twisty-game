// WorldTour: the tour the owner chose (2026-11-26), from Airolo over the passes to Hospental, and
// since 2026-12-29 in eighteen legs: round the Bernese Oberland after leg 6, and on over the Oberalp from Hospental. Each leg starts at the
// stop where the leg before it ended. The one table the game and the tools read: the menu's leg list
// (WorldLegs), the data folder of a stage (WorldData.FOLDERS) and the stages the tools derive from a folder's ride
// (tools/world/tour.mjs).
//
// A leg is a stage of a data folder's ride. `stage` alone: the importer made it (a slice of tools/world/route.json).
// `base` and `dir`: the tools derive it from the base stage's ride, `dir` 1 the way the ride runs, -1 against it,
// between two stops of that folder (`start`, `end`: stop ids of its manifest). Direction is a property of the stage:
// the data is the same, and the game reads it as the stage rides it (WorldData.useStage). A row with no folder is a
// leg not built yet: it is listed, and closed.
//
// `pass` groups the menu's rows; a group is a run of rows with one pass.
const WorldTour = {
    LEGS: Object.freeze([
        { n: 1, id: 'airolo-lookout', folder: 'worlds/airolo/', pass: 'Gotthard', name: 'Airolo up the pass road to the lookout', km: 10.7, note: 'Up the modern pass road from the valley, its bridges and galleries, round the Motto Bartola bend.', from: 'The station car park at Airolo', to: 'The lookout over Airolo' },
        { n: 2, id: 'lookout-andermatt', folder: 'worlds/gotthard/', base: 'gotthard-north', dir: -1, start: 'gotthard-north-end', end: 'gotthard-north-start', pass: 'Gotthard', name: 'The lookout over the summit to Andermatt', km: 15.2, note: 'Up through the galleries to the summit, past the hospice square, and down the north side.', from: 'The lookout over Airolo', to: 'The house with blue shutters in Andermatt' },
        // (legs 3 and 4 meet at Wassen, on the level ground at the entrance to the village, just before the turn to the
        // Susten. The map has no car park there, so its outline is drawn by hand: tools/world/route.json. Their ids keep
        // the name of Göschenen, where they met until 2026-12-29: times, ghosts and settings are kept under an id)
        { n: 3, id: 'andermatt-goeschenen', folder: 'worlds/susten/', start: 'andermatt-goeschenen-start', end: 'andermatt-goeschenen-end', pass: 'Schöllenen', name: 'Andermatt through the Schöllenen to Wassen', km: 9.7, note: 'Down the gorge through its tunnels and galleries, over the Devil\'s Bridge and on past Göschenen.', from: 'The house with blue shutters in Andermatt', to: 'The car park at the entrance to Wassen' },
        { n: 4, id: 'goeschenen-susten', folder: 'worlds/susten/', start: 'andermatt-goeschenen-end', end: 'goeschenen-susten-end', pass: 'Susten', name: 'Wassen up the Meiental to the Susten pass', km: 17.9, note: 'Through the village, then the long climb of the Meiental to the pass.', from: 'The car park at the entrance to Wassen', to: 'The car park at the Susten pass' },
        { n: 5, id: 'susten-gadmen', folder: 'worlds/susten/', start: 'goeschenen-susten-end', end: 'susten-gadmen-end', pass: 'Susten', name: 'The Susten pass down to Gadmen', km: 15.8, note: 'Down the west side past the glacier and its hairpins to the village.', from: 'The car park at the Susten pass', to: 'The car park at Gadmen' },
        // (leg 6 starts at the car park where leg 5 ends, the first stop of worlds/haslital: the two folders meet there, as
        // legs 2 and 3 meet at Andermatt. Leg 6 ends on the forecourt of the restaurant past
        // the village's junction, where the riders of the reference photos ate: js/world/sights.js)
        { n: 6, id: 'gadmen-innertkirchen', folder: 'worlds/haslital/', start: 'gadmen-innertkirchen-start', end: 'gadmen-innertkirchen-end', pass: 'Susten', name: 'Gadmen to Innertkirchen', km: 11.8, note: 'Down the Gadmental through its tunnels and galleries to the valley floor.', from: 'The car park at Gadmen', to: 'The restaurant terrace in Innertkirchen' },
        // (legs 7 to 11, the Bernese Oberland, a loop back to the same restaurant. Three folders: the road to Lauterbrunnen
        // and the one back out of the valley share 4 km, and so do the last 2 km to the terrace at Grindelwald with the
        // road on from it, and a folder's ride never runs over itself)
        { n: 7, id: 'innertkirchen-iseltwald', folder: 'worlds/oberland/', start: 'innertkirchen-iseltwald-start', end: 'innertkirchen-iseltwald-end', pass: 'Bernese Oberland', name: 'Innertkirchen down to Lake Brienz', km: 17.2, note: 'Past Meiringen on the valley floor, then along the south shore of the lake.', from: 'The restaurant terrace in Innertkirchen', to: 'The car park by the lake at Iseltwald' },
        { n: 8, id: 'iseltwald-lauterbrunnen', folder: 'worlds/oberland/', start: 'innertkirchen-iseltwald-end', end: 'iseltwald-lauterbrunnen-end', pass: 'Bernese Oberland', name: 'The lake road to Lauterbrunnen', km: 32.0, note: 'The old road above the lake to Interlaken, then into the valley of the waterfalls.', from: 'The car park by the lake at Iseltwald', to: 'The car park under the falls at Lauterbrunnen' },
        { n: 9, id: 'lauterbrunnen-grindelwald', folder: 'worlds/grindelwald/', start: 'lauterbrunnen-grindelwald-start', end: 'lauterbrunnen-grindelwald-end', pass: 'Bernese Oberland', name: 'Lauterbrunnen round to Grindelwald', km: 18.0, note: 'Back down the valley, then up the other one, with the Eiger over the road.', from: 'The car park under the falls at Lauterbrunnen', to: 'The restaurant terrace over Grindelwald' },
        { n: 10, id: 'grindelwald-scheidegg', folder: 'worlds/scheidegg/', start: 'grindelwald-scheidegg-start', end: 'grindelwald-scheidegg-end', pass: 'Bernese Oberland', name: 'Grindelwald up to the Grosse Scheidegg', km: 13.5, note: 'A road one bus wide, up through the meadows under the Wetterhorn.', from: 'The restaurant terrace over Grindelwald', to: 'The mountain hotel on the Grosse Scheidegg' },
        { n: 11, id: 'scheidegg-innertkirchen', folder: 'worlds/scheidegg/', start: 'grindelwald-scheidegg-end', end: 'scheidegg-innertkirchen-end', pass: 'Bernese Oberland', name: 'The Grosse Scheidegg down to Innertkirchen', km: 19.2, note: 'Down the narrow road past Rosenlaui, then the bends above Meiringen.', from: 'The mountain hotel on the Grosse Scheidegg', to: 'The restaurant terrace in Innertkirchen' },
        { n: 12, id: 'innertkirchen-guttannen', folder: 'worlds/haslital/', start: 'gadmen-innertkirchen-end', end: 'innertkirchen-guttannen-end', pass: 'Grimsel', name: 'Innertkirchen to Guttannen', km: 8.7, note: 'Up the Haslital on the Grimsel road, through the narrows to the village.', from: 'The restaurant terrace in Innertkirchen', to: 'The car park at Guttannen' },
        { n: 13, id: 'guttannen-grimsel', folder: 'worlds/haslital/', start: 'innertkirchen-guttannen-end', end: 'guttannen-grimsel-end', pass: 'Grimsel', name: 'Guttannen up to the Grimsel pass', km: 17.5, note: 'The long climb past the dams and their lakes, through the galleries, to the pass.', from: 'The car park at Guttannen', to: 'The car park at the Grimsel pass' },
        // (leg 14 starts at the car park where leg 13 ends, the first stop of worlds/furka: the two folders meet there, as
        // legs 5 and 6 meet at Gadmen. Leg 14 ends at the public car park on the Uri side of the Furka pass, the one nearest
        // its summit (the summit's own is private). Leg 15 ends at the car park at the west edge of Hospental, the stop of
        // worlds/gotthard on the Furka road that leg 2 rides past: the tour ends where the Furka road meets its leg 2)
        { n: 14, id: 'grimsel-furka', folder: 'worlds/furka/', start: 'grimsel-furka-start', end: 'grimsel-furka-end', pass: 'Furka', name: 'The Grimsel down to Gletsch and up to the Furka pass', km: 16.8, note: 'Down the Grimsel\'s hairpins to Gletsch, then up the Furka\'s past the Rhone glacier to the pass.', from: 'The car park at the Grimsel pass', to: 'The car park at the Furka pass' },
        { n: 15, id: 'furka-hospental', folder: 'worlds/furka/', start: 'grimsel-furka-end', end: 'furka-hospental-end', pass: 'Furka', name: 'The Furka pass down to Hospental', km: 16.7, note: 'Down the Urseren side of the pass to Realp, then along the valley floor to Hospental.', from: 'The car park at the Furka pass', to: 'The car park at Hospental' },
        // (legs 16 to 18, worlds/medel: over the Oberalp to Disentis and up the Val Medel to the helicopter pad of the old
        // bunker, the end of the tour. Leg 16 starts where leg 15 ends)
        { n: 16, id: 'hospental-oberalp', folder: 'worlds/medel/', start: 'hospental-oberalp-start', end: 'hospental-oberalp-end', pass: 'Oberalp', name: 'Hospental up to the Oberalp pass', km: 14.0, note: 'Through Andermatt, then up the hairpins beside the railway to the lake at the pass.', from: 'The car park at Hospental', to: 'The car park at the Oberalp pass' },
        { n: 17, id: 'oberalp-disentis', folder: 'worlds/medel/', start: 'hospental-oberalp-end', end: 'oberalp-disentis-end', pass: 'Oberalp', name: 'The Oberalp pass down to Disentis', km: 19.8, note: 'Down the hairpins of the young Rhine, then through the villages of the valley.', from: 'The car park at the Oberalp pass', to: 'The car park at the cable car of Disentis' },
        { n: 18, id: 'disentis-bunker', folder: 'worlds/medel/', start: 'oberalp-disentis-end', end: 'disentis-bunker-end', pass: 'Val Medel', name: 'Disentis up the Val Medel', km: 12.2, note: 'Through the gorge and its tunnels, then off the road to a house that is not on every map.', from: 'The car park at the cable car of Disentis', to: 'A yellow ring on the ground' }
    ].map(Object.freeze)),

    // The legs shipped before the tour, with their boards: in the menu's list (WorldLegs) but not on its map; a ride of
    // one starts from the address (?world=<id>, js/ridemode.js), and debug mode uses their worlds
    EARLIER: Object.freeze([
        { id: 'gotthard-north', folder: 'worlds/gotthard/', pass: 'Earlier legs', name: 'Andermatt over the Gotthard to the lookout over Airolo', km: 15.1, note: 'A gentle run-in from the north, past the hospice square, then down the modern pass road through the galleries.', from: 'The house with blue shutters in Andermatt', to: 'The lookout over Airolo', open: true },
        { id: 'tremola', folder: 'world/', pass: 'Earlier legs', name: 'Tremola, Airolo to the Gotthard summit', km: 13.2, note: 'The old cobbled road and its hairpins.', from: 'Airolo', to: 'The Gotthard summit', open: true }
    ].map(Object.freeze)),

    // The mountain bike trails (the owner, 2027-01-01): special legs, each on its own piece of the map's paths, ridden on a
    // trail bicycle alone (js/pedals.js). They open with that bicycle and stand outside the tour's order and its count.
    // `trail` is what the way is built of (js/world/trail.js)
    TRAILS: Object.freeze([
        { id: 'oberalp-trail', folder: 'worlds/trail/', pass: 'Mountain bike trails', name: 'The Oberalp trail down to Selva', km: 6.4, note: 'From the crest over the pass, down past Tschamut on berms, planks and drops.', from: 'The crest over the Oberalp pass', to: 'The village of Selva', trail: true, mid: [9144, -2888.1] }
    ].map(Object.freeze)),

    // The tour's legs that are built (a folder holds them), in tour order
    built() { return WorldTour.LEGS.filter(leg => leg.folder); },

    // The board version of a leg whose timed ride changed after times were kept (tools/world/boards.json holds every
    // version and why; this is the part the game reads): the times of a changed leg are kept apart from the old ones,
    // which stay under the old key. A leg not named is on its first board
    BOARDS: Object.freeze({ 'gotthard-north': 3, 'lookout-andermatt': 2, 'andermatt-goeschenen': 4, 'goeschenen-susten': 2, 'susten-gadmen': 2, 'gadmen-innertkirchen': 2, 'innertkirchen-guttannen': 2, 'guttannen-grimsel': 2, 'innertkirchen-iseltwald': 2, 'iseltwald-lauterbrunnen': 2 }),

    // Every leg's board version, as tools/world/boards.json holds it (BOARDS is the part the best times read; the
    // Gotthard leg's best time stayed under its id when its board became v2). tests/unit/ghost-board.test.js holds the
    // two equal
    BOARD_VERSIONS: Object.freeze({ 'gotthard-north': 3, 'lookout-andermatt': 2, 'andermatt-goeschenen': 4, 'goeschenen-susten': 2, 'susten-gadmen': 2, 'gadmen-innertkirchen': 2, 'innertkirchen-guttannen': 2, 'guttannen-grimsel': 2, 'innertkirchen-iseltwald': 2, 'iseltwald-lauterbrunnen': 2 }),

    // The id of a leg's online board, which its ghosts belong to (functions/world-courses.json): `world-<id>-v<version>`
    boardId(id) {
        return `world-${id}-v${WorldTour.BOARD_VERSIONS[id] || 1}`;
    },

    // The key a leg's best time is kept under in this browser (WorldMap.best): its id on its first board, else
    // `<id>-v<version>`
    bestKey(id) {
        const v = WorldTour.BOARDS[id];
        return v > 1 ? `${id}-v${v}` : id;
    },

    // Every data folder and the stages it holds
    folders() {
        const out = {};
        for (const leg of [...WorldTour.LEGS, ...WorldTour.EARLIER, ...WorldTour.TRAILS]) {
            if (!leg.folder) continue;
            (out[leg.folder] = out[leg.folder] || []).push(leg.id);
        }
        return out;
    }
};
