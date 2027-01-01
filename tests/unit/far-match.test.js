// A far level looks like its model where the game swaps one for the other (.agent/system/graphics.md, "A far level
// looks like its model"): every pair of levels (tests/helpers/far-pairs.js) drawn at its switch distance from eight
// sides and two heights by tests/helpers/far-match.js. A pair's outline IoU is the worst of its views; its luminance
// difference the far level's mean over the near level's, over the views, for the sun on the camera's side and behind
// the model (the larger). `node tools/far-match.mjs` prints every number.
import { compare } from '../helpers/far-match.js';
import { worldPairs, carPairs, bikePairs } from '../helpers/far-pairs.js';

// The targets: the outline's IoU at least, the luminance within, the worst single view's luminance within
const TARGET = { iou: 0.9, lum: 0.05, view: 0.15 };
// A house's far level's edge energy over its model's, the least (tests/helpers/far-match.js detailOf)
const HOUSE_DETAIL = 0.7;
// The pairs that miss a target today, each at what it measures now: the numbers may only get better and the table
// only shrink. The trees' near and mid levels have sky between their branches that the next level has not; the
// coach's far file has no mirrors, its roof unit nor its windscreen's depth; a bike's lod1 drops its dark small parts
const KNOWN = {
    'tree:conifer_larch near>mid@140': { iou: 0.5, lum: 0.23, view: 0.33 },
    'tree:conifer_fir near>mid@140': { iou: 0.56, lum: 0.32, view: 0.41 },
    'tree:conifer_pine mid>far@420': { iou: 0.75, lum: 0.13, view: 0.26 },
    'tree:bush_rose mid>far@420': { iou: 0.62, lum: 0.12, view: 0.25 },
    'tree:conifer_spruce near>mid@140': { iou: 0.62, lum: 0.25, view: 0.32 },
    'tree:conifer_larch mid>far@420': { iou: 0.71, lum: 0.1, view: 0.21 },
    'tree:bush_rose near>mid@140': { iou: 0.71, lum: 0.26, view: 0.47 },
    'tree:broadleaf_ash near>mid@140': { iou: 0.77, lum: 0.1, view: 0.17 },
    'tree:conifer_spruce mid>far@420': { iou: 0.75 },
    'tree:conifer_fir mid>far@420': { iou: 0.77, lum: 0.07 },
    'tree:broadleaf_beech near>mid@140': { iou: 0.75, lum: 0.06, view: 0.16 },
    'tree:conifer_pine near>mid@140': { iou: 0.83, lum: 0.08 },
    'tree:broadleaf_ash mid>far@420': { iou: 0.86 },
    'tree:broadleaf_beech mid>far@420': { iou: 0.84, lum: 0.11, view: 0.19 },
    'vehicle:coach@90': { lum: 0.12, view: 0.86 },
    'vehicle:camper@80': { view: 0.18 },
    'bike:bike08_xsr900@30': { lum: 0.12, view: 0.19 },
    'bike:bike09_duke890@30': { lum: 0.11 },
    'bike:bike04_scrambler@30': { lum: 0.08, view: 0.19 },
    'bike:bike11_duke990@30': { lum: 0.08 },
    'bike:bike16_superadv@30': { lum: 0.08, view: 0.19 },
    'bike:bike14_forza@30': { lum: 0.08, view: 0.16 },
    'bike:bike13_panigale_black@30': { lum: 0.06 },
    'bike:bike07_mt09_black@30': { lum: 0.07 },
    'bike:bike06_z750@30': { view: 0.26 },
    'bike:bike17_minimoto@30': { view: 0.23 },
    'bike:bike12_tracer9gt@30': { lum: 0.07, view: 0.2 },
    'bike:bike05_g310gs@30': { view: 0.17 },
    'bike:bike01_z650@30': { lum: 0.06, view: 0.16 },
    // (thin tubes and thin spokes: 0.880 measured, 2027-01-01)
    'bike:bike21_trail@30': { iou: 0.87 }
};

const rows = [];

beforeAll(async () => {
    const pairs = [...(await worldPairs()).pairs, ...(await carPairs()).pairs, ...(await bikePairs()).pairs];
    for (const p of pairs) {
        const r = compare(p.near, p.far, p.distance);
        rows.push({ key: `${p.group}:${p.name}@${p.distance}`, group: p.group, iou: r.iou, lum: Math.abs(r.meanLum), view: Math.abs(r.lum), detail: r.detail, farTriangles: p.farTriangles });
    }
}, 120000);

describe('a far level looks like its model at the switch distance', () => {
    test('every kind of model the game swaps is measured', () => {
        const groups = new Set(rows.map(r => r.group));
        for (const g of ['house', 'hut', 'tree', 'vehicle', 'bike']) expect(groups.has(g)).toBe(true);
        expect(rows.filter(r => r.group === 'house').length).toBeGreaterThanOrEqual(14);
    });

    test('each pair\'s outline and tone are within the targets, or no worse than the known table', () => {
        const failures = [];
        for (const r of rows) {
            const known = KNOWN[r.key] || {};
            const iou = known.iou ?? TARGET.iou, lum = known.lum ?? TARGET.lum, view = known.view ?? TARGET.view;
            if (r.iou < iou) failures.push(`${r.key}: outline IoU ${r.iou.toFixed(3)} under ${iou}`);
            if (r.lum > lum) failures.push(`${r.key}: luminance ${(r.lum * 100).toFixed(1)}% off, over ${(lum * 100).toFixed(1)}%`);
            if (r.view > view) failures.push(`${r.key}: a view's luminance ${(r.view * 100).toFixed(1)}% off, over ${(view * 100).toFixed(1)}%`);
        }
        expect(failures).toEqual([]);
    });

    test('the known table holds only pairs that still miss a target', () => {
        const stale = [];
        for (const [key, known] of Object.entries(KNOWN)) {
            const r = rows.find(x => x.key === key);
            if (!r) { stale.push(`${key}: no such pair`); continue; }
            for (const [k, bound] of Object.entries(known)) {
                // (an entry whose pair now meets the target goes: the table may only shrink)
                const met = k === 'iou' ? r.iou >= TARGET.iou : r[k] <= TARGET[k];
                if (met) stale.push(`${key}: ${k} now meets the target`);
                else if (k === 'iou' ? r.iou > bound + 0.03 : r[k] < bound - 0.03) stale.push(`${key}: ${k} is now ${r[k].toFixed(3)}, tighten ${bound}`);
            }
        }
        expect(stale).toEqual([]);
    });

    // (the far houses' faces are charts of the far atlas, Scenery.farAtlas: a face of one colour with a pane for each
    // window drew 0.17 to 0.55 of the model's edge energy, which showed where a house swapped at 100 m)
    test('a house\'s far level keeps the texture of its model: its edge energy at least HOUSE_DETAIL of the model\'s', () => {
        const low = rows.filter(r => r.group === 'house' && r.detail < HOUSE_DETAIL).map(r => `${r.key}: detail ${r.detail.toFixed(2)}`);
        expect(low).toEqual([]);
    });

    test('a house\'s far level stays within its budget: 160 triangles where the model has about 4 000', () => {
        for (const r of rows.filter(x => x.group === 'house')) expect(r.farTriangles).toBeLessThanOrEqual(160);
    });
});
