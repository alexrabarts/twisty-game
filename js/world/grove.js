// Grove: a hillside of a reference photo whose plants and stones stand where they really stand, read once from the
// country's aerial picture (tools/world/grove.mjs, assets/groves/<id>.json): the mountain pines, the red heath and the
// pale blocks. Inside a grove's box Scenery takes its trees from here and none from the cover cells, which say only
// what a square of 16 m mostly is. Drawn, ranked and faded as every other tree and stone (Scenery.treeSitesSteps).
class Grove {
    static get LIST() {
        // (`wood`: no heath but a forest. Its trees are `high` [least, more] m; near a place the photos look out from, `low`
        // {x, z, r, y, toward, far}, none within r, or within `far` between the two compass bearings `toward`, stands over the height y but the few that do in them, `alone` [x, z, the height of its top])
        const wood = { high: [11, 12], leafy: 0.34, low: { x: -15993, z: -12233, r: 34, y: 1451.6, toward: [225, 268], far: 140 }, alone: [[-16014.2, -12219.8, 1456.9], [-16016.0, -12223.2, 1453.9], [-16017.7, -12225.0, 1459.6], [-16019.4, -12227.4, 1459.4], [-16020.8, -12229.6, 1458.8], [-16022.0, -12232.0, 1457.2], [-16024.0, -12234.1, 1457.8]] };
        return [{ id: 'susten-hairpin', stages: ['susten-gadmen', 'goeschenen-susten'], low: { x: -13547, z: -11225, r: 34, y: 1942.2 }, soft: [-13530, -11290, -13405, -11203] }, { id: 'susten-loop', stages: ['susten-gadmen'], wood }, { id: 'susten-slope', stages: ['susten-gadmen'], wood },
            // (the bend into Innertkirchen: broad-leaved wood down to the road, on a bank too steep for a tree elsewhere)
            { id: 'innertkirchen-bank', stages: ['gadmen-innertkirchen'], wood: { high: [9, 9], leafy: 0.82, steep: true } }];
    }
    // A mountain pine: as high as `high` of its clump's radius [least, more], and one in `upright` a tall tree; `least`
    // the smallest clump drawn. The heath and a block likewise by their radius
    static get RULE() { return { high: [1.5, 0.8], crown: 1.8, upright: 0.07, tall: [6, 5], least: 2, heath: [0.5, 0.35], block: [0.3, 0.3] }; }

    static async fetch(data, stage) {
        const out = [];
        for (const row of Grove.LIST) {
            if (!row.stages.includes(stage)) continue;
            try {
                out.push(Grove.index(JSON.parse(new TextDecoder().decode(await data.fetchBuffer(`assets/groves/${row.id}.json`, ''))), row.wood, row.low, row.soft));
            } catch (error) { console.warn(`grove ${row.id}: ${error.message}`); }
        }
        return out;
    }

    // By tile: {box, tiles: Map('tx,tz' → {pine, red, stone})}
    static index(file, wood = null, low = null, soft = null) {
        const tiles = new Map(), M = WorldData.TILE_M;
        for (const kind of ['pine', 'red', 'stone']) for (const p of file[kind] || []) {
            const key = `${Math.floor(p[0] / M)},${Math.floor(p[1] / M)}`;
            if (!tiles.has(key)) tiles.set(key, { pine: [], red: [], stone: [] });
            tiles.get(key)[kind].push(p);
        }
        return { box: file.box, tiles, land: file.land || null, wood, low, soft };
    }

    // The land of a grove at the 2 m survey's height: where a hill of 15 m stands over a road, the folder's 8 m nodes took
    // the road's. A node on the ride or its verge keeps its height; one beside it lies no higher than the road where it
    // lay under it (so no wall is wanted there); one over EDGE_M from it is the survey's, blended out over FADE_M to the box
    static get VERGE_M() { return 3; }
    static get EDGE_M() { return 12; }
    static get FADE_M() { return 40; }
    static shape(groves, rows, tile) {
        if (!tile || tile.shapedByGrove) return tile;
        tile.shapedByGrove = true;
        const M = WorldData.TILE_M, N = WorldData.TILE_N, C = WorldData.CELL_M, x0 = tile.tx * M, z0 = tile.tz * M;
        for (const { box, land } of groves) {
            if (!land || box[0] > x0 + M || box[2] < x0 || box[1] > z0 + M || box[3] < z0) continue;
            const near = rows.filter(p => p.x > box[0] - 30 && p.x < box[2] + 30 && p.z > box[1] - 30 && p.z < box[3] + 30);
            for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
                const x = x0 + i * C, z = z0 + j * C, u = Math.round((x - land.x) / C), v = Math.round((z - land.z) / C);
                if (u < 0 || v < 0 || u >= land.nx || v * land.nx >= land.y.length) continue;
                const inset = Math.min(x - box[0], box[2] - x, z - box[1], box[3] - z), share = Math.max(0, Math.min(1, inset / Grove.FADE_M));
                if (share <= 0) continue;
                let d = Infinity, road = 0;
                for (const p of near) { const r = Math.hypot(p.x - x, p.z - z) - p.width / 2; if (r < d) { d = r; road = p.y; } }
                const k = j * N + i, was = tile.heights[k];
                if (d < Grove.VERGE_M || (tile.zones && tile.zones[k] === 1)) continue;
                let y = land.y[v * land.nx + u] / 10;
                if (d < Grove.EDGE_M) { if (was > road - 0.4) continue; y = Math.max(was, Math.min(y, road - 0.3)); }
                tile.heights[k] = was + (y - was) * share;
            }
        }
        return tile;
    }

    static holds(groves, x, z) {
        return !!groves && groves.some(({ box }) => x >= box[0] && x <= box[2] && z >= box[1] && z <= box[3]);
    }

    // Whether a place's rock is under plants (Roadside.block): in a forest of these, or in the part of a heath, `soft`, that
    // the aerial picture shows grown over
    static wooded(groves, x, z) {
        const within = b => x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3];
        return !!groves && groves.some(({ box, wood, soft }) => (wood && within(box)) || (soft && within(soft)));
    }

    // A tree of a forest, as high as its place in the photos' view lets it be, or null
    static tree(scenery, wood, x, z, top = 0) {
        const ix = Math.round(x * 10), iz = Math.round(z * 10), h = k => Scenery.hash(ix, iz, 420 + k), y = scenery.ground.tileHeight(x, z), leafy = !top && h(1) < wood.leafy;
        if (y === null) return null;
        const list = scenery.shapesOf(leafy ? 'broadleaf' : 'conifer').filter(s => leafy || !/pine|larch/.test(s.name)), shape = list[Math.floor(h(2) * list.length)];
        if (!shape) return null;
        let tall = top ? top - y : (wood.high[0] + wood.high[1] * h(3)) * (leafy ? 0.72 : 1);
        if (!top && wood.low) {
            const { low } = wood, dx = x - low.x, dz = z - low.z, far = Math.hypot(dx, dz), to = (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360;
            if (far < low.r || (far < low.far && to > low.toward[0] && to < low.toward[1])) tall = Math.min(tall, low.y - y);
        }
        if (tall < 4) return null;
        const box = Scenery.boxOf(shape), scale = tall / (box.max.y - Math.max(0, box.min.y) || 1), wide = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * scale;
        // (one of the few stands on the steep ground under a wall, where no tree is scattered)
        if (top || (wood.steep && Grove.steep(scenery.ground, x, z)) ? !scenery.clearOfRoad(x, z, 1, Scenery.CLEAR_M.tree) : !scenery.clear(x, z, Math.min(2.6, wide / 2), Scenery.CLEAR_M.tree)) return null;
        return { x, y, z, shape, scale, width: top ? 0.72 : 1, turn: h(7) * Math.PI * 2, tint: Scenery.treeTint(0.3 + 0.5 * h(9), h(10)) };
    }

    // Whether the land rises more than 0.55 in 1 there
    static steep(ground, x, z) {
        const at = (u, v) => ground.tileHeight(x + u, z + v), [a, b, c, d] = [at(2, 0), at(-2, 0), at(0, 2), at(0, -2)];
        return [a, b, c, d].every(Number.isFinite) && Math.hypot(a - b, c - d) / 4 > 0.55;
    }

    // The plants of a tile as Scenery's tree sites
    static *sites(scenery, tile) {
        const out = [], R = Grove.RULE;
        for (const grove of (scenery.data && scenery.data.groves) || []) {
            const held = grove.tiles.get(`${tile.tx},${tile.tz}`);
            if (!held) continue;
            let count = 0;
            if (grove.wood) {
                const M = WorldData.TILE_M;
                for (const [x, z, top] of [...(grove.wood.alone || []).filter(([x, z]) => Math.floor(x / M) === tile.tx && Math.floor(z / M) === tile.tz), ...held.pine.map(([x, z]) => [x, z, 0])]) {
                    if (++count % 24 === 0) yield;
                    const site = Grove.tree(scenery, grove.wood, x, z, top);
                    if (site) out.push(site);
                    // (one that stands alone against the sky: four more in the same place, turned and a little lower, so its
                    // whorls of branches close up. Drawn as high as it is, a single one shows the sky between them. On the
                    // graphics card only: the other trees are drawn at a level each, and the plain cone of one would stand in the next)
                    if (site && top && Scenery.onCard()) for (const [k, part] of [[1, 0.965], [2, 0.93], [3, 0.89], [4, 0.84]]) out.push({ ...site, scale: site.scale * part, width: site.width * (1 + 0.05 * k), turn: site.turn + 0.9 * k });
                }
                continue;
            }
            for (const kind of ['pine', 'red']) for (const [cx, cz, r] of held[kind]) {
                if (r < R.least) continue;
                // (a thicket is several low crooked trees, not one broad one)
                const many = kind === 'red' ? 1 : r > 3 ? 4 : r > 2.2 ? 3 : 2, first = Scenery.hash(Math.round(cx * 10), Math.round(cz * 10), 399) * Math.PI * 2, own = many > 1 ? r * 0.62 : r;
                for (let t = 0; t < many; t++) {
                    if (++count % 24 === 0) yield;
                    const way = first + t * Math.PI * 2 / many, off = many > 1 ? r * 0.5 : 0, x = cx + off * Math.cos(way), z = cz + off * Math.sin(way);
                    const site = Grove.plant(scenery, kind, x, z, own);
                    if (site) out.push(site);
                }
            }
        }
        return out;
    }

    // One plant of `kind` with a crown `r` round at (x, z), or null where a road or water has the place
    static plant(scenery, kind, x, z, r) {
        const R = Grove.RULE, pine = kind === 'pine', ix = Math.round(x * 10), iz = Math.round(z * 10), h = k => Scenery.hash(ix, iz, 400 + k);
        let y = scenery.ground.tileHeight(x, z);
        if (y === null) return null;
        const list = scenery.shapesOf(pine ? 'conifer' : 'bush'), shape = pine ? list.find(s => s.name === 'conifer_pine') || list[0] : list[0];
        if (!shape) return null;
        const box = Scenery.boxOf(shape), tallM = box.max.y - Math.max(0, box.min.y) || 1, wideM = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) || 1, upright = pine && h(1) < R.upright;
        const [low, more] = upright ? R.tall : pine ? R.high.map(v => v * r) : R.heath.map(v => v * r), scale = (low + more * h(2)) / tallM;
        const width = upright ? 1 : R.crown * r / (wideM * scale);
        // (on a bank the picture shows grown over, however steep: only the road keeps its room)
        const soft = pine && Grove.wooded(scenery.data && scenery.data.groves, x, z);
        if (soft ? !scenery.clearOfRoad(x, z, wideM * scale * width / 2, Scenery.CLEAR_M.tree) : !scenery.clear(x, z, wideM * scale * width / 2, Scenery.CLEAR_M.tree)) return null;
        const over = typeof RockMouth !== 'undefined' ? RockMouth.over(scenery.ground, x, z) : null;
        if (over !== null) y = Math.max(y, over);
        return { x, y, z, shape, scale, width, turn: h(7) * Math.PI * 2, tint: pine ? Scenery.treeTint(0.25 * h(9), h(10)) : [1.5, 0.62, 0.5].map(v => v * (0.8 + 0.4 * h(9))) };
    }

    // Its pale blocks as Scenery's boulder sites: low and broad, most of each in the ground
    static stones(scenery, tile) {
        const out = [], R = Grove.RULE;
        for (const grove of (scenery.data && scenery.data.groves) || []) {
            const held = grove.tiles.get(`${tile.tx},${tile.tz}`);
            for (const [x, z, r] of held ? held.stone : []) {
                const h = k => Scenery.hash(Math.round(x * 10), Math.round(z * 10), 440 + k), G = scenery.ground, y = G.tileHeight(x, z), size = r * 0.8;
                if (y === null || !scenery.clear(x, z, size * 1.3, Scenery.CLEAR_M.boulder)) continue;
                const gx = ((G.tileHeight(x + 1, z) ?? y) - (G.tileHeight(x - 1, z) ?? y)) / 2, gz = ((G.tileHeight(x, z + 1) ?? y) - (G.tileHeight(x, z - 1) ?? y)) / 2;
                out.push({ x, y: y - 0.1 * size, z, size, lean: { x: gx + 0.3 * (h(1) - 0.5), z: gz + 0.3 * (h(2) - 0.5) }, flat: R.block[0] + R.block[1] * h(3) + 0.25, turn: h(4) * Math.PI * 2 });
            }
        }
        return out;
    }
}
if (typeof module !== 'undefined') module.exports = { Grove };
