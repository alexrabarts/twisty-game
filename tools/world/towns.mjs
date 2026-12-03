// The towns' ground for the next import (not yet written into any folder; js/world/townground.js reads the folders'
// buildings at runtime until it is). What the runtime cannot know from buildings.bin:
//   - a core only inside a settlement's area of swissTLM3D (tlm_namen_siedlungsname, objektart Ort): a dense hamlet
//     that swissTLM3D does not name as a place is a village street at most
//   - the density from every building, not only those within 200 m of the ride (buildings.mjs BUILDING_RANGE_M)
//   - paved areas: squares (`Platz` roads' areas) and car parks, public and private (tlm_areale_verkehrsareal)
//   - footpaths through a core (tlm_strassen_strasse `1m Weg`, `2m Weg`), paved where they run in a core
//   - lanes with a natural surface (belagsart `Natur`): gravel, not setts
//   - fountains (tlm_eo_einzelobjekt `Brunnen`) and walls (tlm_bauten_mauer), for the street furniture to come
//
// Output, per 512 m tile, `town/t-<tx>_<tz>.bin`: 128 x 128 Uint8 at 4 m (TOWN_CELL_M), each cell
//   bits 0-2  the level (TOWN_LEVEL: 0 none, 1 farmstead, 2 edge of village, 3 village street, 4 core)
//   bit 3     inside a settlement's area (Ort)
//   bit 4     a mapped paved area or a footpath in a core: paved whatever the level
//   bit 5     a gravel surface (a road of belagsart Natur through the cell)
// a tile with no cell set is not written. And `manifest.townFeatures`: { fountains: [[x, z]], walls: [[[x, z], ...]] }.
// The levels' rule is TownGround.RULE's (density within RADIUS_M, thresholds LEVELS), so the runtime can read a cell
// in place of its own density when the file is there.
import { TILE_M } from './bench.mjs';

export const TOWN_CELL_M = 4;
export const TOWN_N = TILE_M / TOWN_CELL_M;
export const TOWN_LEVEL = Object.freeze({ none: 0, farm: 1, edge: 2, street: 3, core: 4 });
export const TOWN_BIT = Object.freeze({ ort: 8, paved: 16, gravel: 32 });
// (js/world/townground.js TownGround.RULE: radiusM, levels, farmYardM)
export const RADIUS_M = 40;
export const LEVELS = Object.freeze({ core: 0.22, street: 0.12, edge: 0.04 });
export const FARM_YARD_M = 4;
export const PATH_CLASSES = Object.freeze(['1m Weg', '2m Weg']);
export const PAVED_AREAS = Object.freeze(['Oeffentliches Parkplatzareal', 'Privates Parkplatzareal', 'Verkehrsflaeche']);
export const townFile = (tx, tz) => `town/t-${tx < 0 ? `m${-tx}` : tx}_${tz < 0 ? `m${-tz}` : tz}.bin`;

const ringsOf = geom => (geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : []);
const linesOf = geom => (geom.type === 'LineString' ? [geom.coordinates] : geom.type === 'MultiLineString' ? geom.coordinates : []);

function inRing(ring, x, z) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, zi] = ring[i], [xj, zj] = ring[j];
        if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
}
const inPolygon = (rings, x, z) => inRing(rings[0], x, z) && !rings.slice(1).some(h => inRing(h, x, z));
const boxOf = ring => ring.reduce((b, [x, z]) => [Math.min(b[0], x), Math.min(b[1], z), Math.max(b[2], x), Math.max(b[3], z)], [Infinity, Infinity, -Infinity, -Infinity]);

// The rows the raster reads, from the GeoPackage in a box (LV95), in local metres (toLocal: [e, n] to [x, z])
export function townRowsFromGpkg(gpkg, box, toLocal) {
    const poly = rows => rows.flatMap(r => ringsOf(r.geom).map(rings => rings.map(ring => ring.map(toLocal))));
    const footprints = poly(gpkg.query('tlm_bauten_gebaeude_footprint', box).filter(r => !/^Mauer/.test(r.objektart || '')));
    const places = poly(gpkg.query('tlm_namen_siedlungsname', box, { where: "t.objektart = 'Ort'" }));
    const areas = poly(gpkg.query('tlm_areale_verkehrsareal', box).filter(r => PAVED_AREAS.includes(r.objektart)));
    const roads = gpkg.query('tlm_strassen_strasse', box);
    const paths = roads.filter(r => PATH_CLASSES.includes(r.objektart)).flatMap(r => linesOf(r.geom).map(l => l.map(toLocal)));
    const gravel = roads.filter(r => r.belagsart === 'Natur' && !PATH_CLASSES.includes(r.objektart)).flatMap(r => linesOf(r.geom).map(l => l.map(toLocal)));
    const fountains = gpkg.query('tlm_eo_einzelobjekt', box, { where: "t.objektart = 'Brunnen'" }).map(r => toLocal(r.geom.coordinates));
    const walls = gpkg.query('tlm_bauten_mauer', box).flatMap(r => linesOf(r.geom).map(l => l.map(toLocal)));
    return { footprints, places, areas, paths, gravel, fountains, walls };
}

// The rasters of `tiles` ([tx, tz]) from the rows: Map 'tx,tz' to Uint8Array(TOWN_N * TOWN_N), tiles with nothing
// set left out
export function townRaster(rows, tiles) {
    const c = TOWN_CELL_M;
    // Footprint area by cell, each footprint read every metre
    const cover = new Map(), key = (i, j) => `${i},${j}`;
    for (const rings of rows.footprints) {
        const [x0, z0, x1, z1] = boxOf(rings[0]);
        for (let x = Math.floor(x0) + 0.5; x < x1; x += 1) {
            for (let z = Math.floor(z0) + 0.5; z < z1; z += 1) {
                if (!inPolygon(rings, x, z)) continue;
                const k = key(Math.floor(x / c), Math.floor(z / c));
                cover.set(k, (cover.get(k) || 0) + 1);
            }
        }
    }
    const footBoxes = rows.footprints.map(r => ({ rings: r, box: boxOf(r[0]) }));
    const placeBoxes = rows.places.map(r => ({ rings: r, box: boxOf(r[0]) }));
    const areaBoxes = rows.areas.map(r => ({ rings: r, box: boxOf(r[0]) }));
    const inAny = (list, x, z, pad = 0) => list.some(p => x >= p.box[0] - pad && x <= p.box[2] + pad && z >= p.box[1] - pad && z <= p.box[3] + pad && inPolygon(p.rings, x, z));
    const nearFoot = (x, z, reach) => footBoxes.some(p => x >= p.box[0] - reach && x <= p.box[2] + reach && z >= p.box[1] - reach && z <= p.box[3] + reach);
    const n = Math.ceil(RADIUS_M / c), area = Math.PI * RADIUS_M * RADIUS_M;
    const density = (x, z) => {
        const ci = Math.floor(x / c), cj = Math.floor(z / c);
        let sum = 0;
        for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) {
            const dx = (ci + a + 0.5) * c - x, dz = (cj + b + 0.5) * c - z;
            if (dx * dx + dz * dz <= RADIUS_M * RADIUS_M) sum += cover.get(key(ci + a, cj + b)) || 0;
        }
        return sum / area;
    };
    // The cells a line passes through (sampled every metre)
    const stamp = (lines, bit, out, test = () => true) => {
        for (const line of lines) {
            for (let k = 1; k < line.length; k++) {
                const [x0, z0] = line[k - 1], [x1, z1] = line[k], len = Math.hypot(x1 - x0, z1 - z0);
                for (let t = 0; t <= len; t += 1) {
                    const x = x0 + (x1 - x0) * t / Math.max(len, 1e-9), z = z0 + (z1 - z0) * t / Math.max(len, 1e-9);
                    const tx = Math.floor(x / TILE_M), tz = Math.floor(z / TILE_M), g = out.get(`${tx},${tz}`);
                    if (!g) continue;
                    const at = Math.floor((z - tz * TILE_M) / c) * TOWN_N + Math.floor((x - tx * TILE_M) / c);
                    if (test(g[at])) g[at] |= bit;
                }
            }
        }
    };
    const out = new Map();
    for (const [tx, tz] of tiles) {
        const g = new Uint8Array(TOWN_N * TOWN_N);
        out.set(`${tx},${tz}`, g);
        const bx = tx * TILE_M, bz = tz * TILE_M;
        if (!nearFoot(bx + TILE_M / 2, bz + TILE_M / 2, TILE_M / 2 + RADIUS_M) && !placeBoxes.length) continue;
        for (let j = 0; j < TOWN_N; j++) {
            for (let i = 0; i < TOWN_N; i++) {
                const x = bx + (i + 0.5) * c, z = bz + (j + 0.5) * c;
                const ort = inAny(placeBoxes, x, z);
                let level = TOWN_LEVEL.none;
                if (nearFoot(x, z, RADIUS_M)) {
                    const d = density(x, z);
                    level = d >= LEVELS.core ? (ort ? TOWN_LEVEL.core : TOWN_LEVEL.street) : d >= LEVELS.street ? TOWN_LEVEL.street : d >= LEVELS.edge ? TOWN_LEVEL.edge : nearFoot(x, z, FARM_YARD_M) ? TOWN_LEVEL.farm : TOWN_LEVEL.none;
                }
                g[j * TOWN_N + i] = level | (ort ? TOWN_BIT.ort : 0) | (inAny(areaBoxes, x, z) ? TOWN_BIT.paved : 0);
            }
        }
    }
    stamp(rows.paths, TOWN_BIT.paved, out, v => (v & 7) === TOWN_LEVEL.core);
    stamp(rows.gravel, TOWN_BIT.gravel, out);
    for (const [k, g] of out) if (!g.some(v => v)) out.delete(k);
    return out;
}

// The street furniture's anchors, for the manifest
export function townFeatures(rows) {
    const r1 = v => Math.round(v * 10) / 10;
    return { fountains: rows.fountains.map(([x, z]) => [r1(x), r1(z)]), walls: rows.walls.map(line => line.map(([x, z]) => [r1(x), r1(z)])) };
}
