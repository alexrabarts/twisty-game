// FarWoods: trees on the land past the tiles. The detailed land ends about a kilometre from the bike, and the far grid
// drawn beyond it (js/world/horizon.js) has a wood as a colour only: the wood on the knoll under the lookout over Airolo,
// 900 m off and in every photo from there, was bare hills.
//
//   where     the forest cells of the folder's own cover (16 m), read for the tiles that are not drawn, each tree where
//             the tile would have its crown clump (TerrainMesh.clumpAt), so a tile that comes in shows no change
//   how       one mesh for each tile's square, a few faces to a tree, made one a frame, nearest first; shown until the
//             tile has its own; the trees in an order of chance and the draw cut short with the distance, so a wood
//             thins out toward REACH_M and has no edge there
//
// Nothing here is solid and nothing casts a shadow.
class FarWoods {
    static get REACH_M() { return 3000; }
    // All of a square's trees nearer than this, and fewer from there on (m)
    static get FULL_M() { return 1300; }
    static get TRIANGLES() { return 20000; }
    static get SIDES() { return 4; }
    static get STEP_M() { return 40; }

    // The share of a square's trees drawn at distance d
    static share(d) {
        const t = Math.min(1, Math.max(0, (FarWoods.REACH_M - d) / (FarWoods.REACH_M - FarWoods.FULL_M)));
        return t * t;
    }

    // The trees of tile (tx, tz) on the land `height` gives, in an order of chance
    static sites(tx, tz, cover, height) {
        const cn = WorldData.COVER_N, out = [];
        for (let cj = 0; cj < cn; cj++) for (let ci = 0; ci < cn; ci++) {
            const c = TerrainMesh.clumpAt(tx, tz, ci, cj, cover[cj * cn + ci]);
            if (!c) continue;
            const y = height(c.x, c.z);
            if (y === null || !Number.isFinite(y) || !TerrainMesh.clumpGrows(c, y) || TerrainMesh.sheerAt(tx, tz, c.x, c.z, height)) continue;
            out.push({ ...c, y: y - 1.5, order: Scenery.hash(c.ix, c.iz, 27) });
        }
        return out.sort((a, b) => a.order - b.order);
    }

    // The trees as a geometry about the tile's corner, lit from above as the tiles' clumps are, SIDES triangles to each
    static geometry(sites, x0, z0) {
        const S = FarWoods.SIDES, positions = new Float32Array(sites.length * (S + 1) * 3), normals = new Float32Array(positions.length), colors = new Float32Array(positions.length);
        const index = new Uint16Array(sites.length * S * 3), crown = LandShade.PALETTE.forest.map(TerrainMesh.toLinear);
        sites.forEach((t, k) => {
            const first = k * (S + 1);
            for (let e = 0; e <= S; e++) {
                const at = (first + e) * 3, turn = (e / S) * Math.PI * 2 + t.c * 3, c = Math.cos(turn), s = Math.sin(turn), top = e === S;
                positions.set(top ? [t.x - x0, t.y + t.h, t.z - z0] : [t.x - x0 + t.r * c, t.y, t.z - z0 + t.r * s], at);
                normals.set(top ? [0, 1, 0] : [0.33 * c, 0.944, 0.33 * s], at);
                for (let i = 0; i < 3; i++) colors[at + i] = crown[i] * t.c * (top ? 1.12 : 1);
                if (!top) index.set([first + S, first + (e + 1) % S, first + e], (k * S + e) * 3);
            }
        });
        const geometry = new THREE.BufferGeometry();
        for (const [name, list] of [['position', positions], ['normal', normals], ['color', colors]]) geometry.setAttribute(name, new THREE.BufferAttribute(list, 3));
        geometry.setIndex(new THREE.BufferAttribute(index, 1));
        geometry.userData.linearColors = true;
        geometry.computeBoundingSphere();
        return geometry;
    }

    static material() {
        if (FarWoods.shade) return FarWoods.shade;
        const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
        material.name = 'far-woods';
        LandShade.patch(material);
        const key = material.customProgramCacheKey();
        material.customProgramCacheKey = () => `${key}|far-woods`;
        return (FarWoods.shade = ModelFade.material(material));
    }

    constructor(env) {
        this.env = env;
        this.group = new THREE.Group();
        this.group.name = 'far-woods';
        this.blocks = new Map(env.data.manifest.tiles.cover.map(([tx, tz]) => [`${tx},${tz}`, { key: `${tx},${tz}`, tx, tz, state: 'none', count: 0, mesh: null, d: 0 }]));
    }

    // A square's cover: the one held, or a copy of its own (1 kB), so the window's list of covers stays its own
    read(block) {
        const data = this.env.data, held = data.cover(block.key);
        if (held) { block.cover = held; block.state = 'read'; return; }
        block.state = 'asked';
        data.fetchBuffer(`cover/c-${WorldData.tileName(block.tx)}_${WorldData.tileName(block.tz)}.bin`).then(buffer => { block.cover = new Uint8Array(buffer); block.state = 'read'; }).catch(error => {
            console.warn(`far wood ${block.key} unavailable (${error.message})`);
            block.state = 'made';
        });
    }

    // Each frame: at most one square made
    update(eye) {
        if (!this.env.farUnder) return;
        this.choose(eye);
        let made = false;
        for (const block of this.wanted) {
            if (block.state === 'none') this.read(block);
            // (one not drawn yet costs its frame when it is needed: a square under a tile waits)
            if (block.state !== 'read' || made || this.env.tileMeshes.has(block.key)) continue;
            this.build(block);
            made = true;
        }
        this.show();
    }

    choose(eye) {
        if (this.wanted && Math.hypot(eye.x - this.choseAt.x, eye.z - this.choseAt.z) < FarWoods.STEP_M) return;
        this.choseAt = { x: eye.x, z: eye.z };
        const m = WorldData.TILE_M;
        for (const block of this.blocks.values()) block.d = Math.hypot((block.tx + 0.5) * m - eye.x, (block.tz + 0.5) * m - eye.z);
        this.wanted = [...this.blocks.values()].filter(b => b.d < FarWoods.REACH_M).sort((a, b) => a.d - b.d);
        const kept = new Set(this.wanted);
        for (const block of this.blocks.values()) if (block.mesh && !kept.has(block)) ModelFade.show(block.mesh, false);
    }

    // Which squares are drawn, and how many trees of each: none where the tile has its own by now
    show() {
        const clumps = TerrainMesh.drawnClumps(), part = this.env.scenery ? this.env.scenery.treeShare : 1;
        let room = FarWoods.TRIANGLES;
        for (const block of this.wanted) {
            if (!block.mesh) continue;
            const tile = this.env.tileMeshes.get(block.key), own = clumps.get(block.key), ready = tile && (!own || own.share >= 1);
            const n = ready ? 0 : Math.min(Math.floor(room / FarWoods.SIDES), Math.round(block.count * FarWoods.share(block.d) * part));
            // (one that goes keeps its trees until it is gone)
            ModelFade.show(block.mesh, n > 0);
            if (n) block.mesh.geometry.setDrawRange(0, n * FarWoods.SIDES * 3);
            room -= n * FarWoods.SIDES;
        }
    }

    build(block) {
        const m = WorldData.TILE_M, sites = FarWoods.sites(block.tx, block.tz, block.cover, (x, z) => this.env.farUnder(x, z));
        block.state = 'made';
        block.cover = null;
        block.count = sites.length;
        if (!sites.length) return;
        const mesh = block.mesh = new THREE.Mesh(FarWoods.geometry(sites, block.tx * m, block.tz * m), FarWoods.material());
        mesh.name = 'far-wood';
        mesh.visible = false;
        mesh.position.set(block.tx * m, 0, block.tz * m);
        this.group.add(mesh);
    }

    // What is drawn, for the probes
    report() {
        const meshes = [...this.blocks.values()].filter(b => b.mesh && b.mesh.visible);
        return { meshes: meshes.length, triangles: meshes.reduce((n, b) => n + b.mesh.geometry.drawRange.count / 3, 0) };
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { FarWoods };
