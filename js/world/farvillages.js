// FarVillages: the houses past the scenery's reach (Scenery.BUILDING_REACH_M, 450 m from the bike), the 'farVillages'
// effect of js/effects.js. A village across the valley, or the one the road comes down to, was bare land until the bike
// was 450 m from it.
//
//   the houses  every mapped building but a wall, as plain walls and a gabled roof of its own footprint, height and
//               heading: a plastered ground floor, timber or plaster over it, a roof of slate or of old tiles
//   the blocks  one mesh for each tile's square that has houses, out to REACH_M, made one a frame, nearest first. It stands
//               on the land drawn there: the tile's while the tile is here, else the far grid's (WorldData.farHeight), and
//               is made again when that changes, and when the scenery has built the tile: a house it had no room for goes
//               then, far off, and not as the bike comes near
//   the change  a house within the scenery's reach is folded away in the vertex shader, about the same middle the scenery
//               chose its houses by (Scenery.capsBike), HAND_S later, so the full house has faded in over it
//
// Nothing here is solid and nothing casts a shadow. Off, the group is hidden.
const FarVillages = {
    LEVELS: { off: 0, on: 1 },
    REACH_M: 4000,
    HAND_S: 0.7,
    // How far the walls go down into the land (m): the far land is drawn a little lower and flatter than it is
    FOOT_M: 3,

    // Whether the scenery would draw the house (Scenery.buildTileSteps): not a wall, and not on land too steep for it, as
    // the import read it, or it would be seen from afar and be gone on coming near
    stands(b) {
        return b.kind !== Scenery.KIND_WALL && !(b.access && b.access.why && b.access.why.includes('rises more'));
    },

    // The buildings by the tile they are in: Map key -> list
    byTile(buildings) {
        const out = new Map(), m = WorldData.TILE_M;
        for (const b of buildings || []) {
            if (!FarVillages.stands(b)) continue;
            const key = `${Math.floor(b.x / m)},${Math.floor(b.z / m)}`;
            if (!out.has(key)) out.set(key, []);
            out.get(key).push(b);
        }
        return out;
    },

    // One tile's houses as arrays about the tile's corner (x0, z0): {positions, colors, mids}, or null
    geometry(list, x0, z0, height) {
        const positions = [], colors = [], mids = [];
        for (const b of list) {
            const y = height(b.x, b.z);
            if (y === null || !Number.isFinite(y)) continue;
            const w = Math.max(4, b.w || 8) / 2, d = Math.max(4, b.d || 10) / 2, h = Math.max(3.2, b.h || 7), top = y + h;
            const c = Math.cos(b.heading || 0), s = Math.sin(b.heading || 0), mx = b.x - x0, mz = b.z - z0;
            const at = (u, v, up) => [mx + u * c + v * s, up, mz - u * s + v * c];
            const push = (p, k) => { positions.push(p[0], p[1], p[2]); colors.push(k[0], k[1], k[2]); mids.push(mx, mz); };
            const quad = (p, q, r, t, k) => { push(p, k); push(q, k); push(r, k); push(p, k); push(r, k); push(t, k); };
            const k = Math.abs(Math.sin(b.x * 12.9898 + b.z * 78.233)) % 1, q = (k * 7) % 1;
            const small = w * d < 12;
            // (linear, matched in pictures to the near houses' own: white plaster, dark timber, slate, brown or red tiles)
            const plaster = [0.66 + 0.1 * q, 0.64 + 0.1 * q, 0.59 + 0.1 * q], timber = [0.07 + 0.03 * q, 0.032 + 0.016 * q, 0.017 + 0.009 * q];
            const upper = small || k > 0.45 ? timber : plaster, lower = small ? timber : plaster;
            const roof = q > 0.75 ? [0.15, 0.036, 0.024] : q > 0.4 ? [0.085, 0.048, 0.034] : [0.05, 0.052, 0.06];
            const ring = up => [at(-w, d, up), at(w, d, up), at(w, -d, up), at(-w, -d, up)];
            const split = y + Math.min(2.8, h * 0.45), bands = upper === lower ? [[y - FarVillages.FOOT_M, top, lower]] : [[y - FarVillages.FOOT_M, split, lower], [split, top, upper]];
            for (const [low, high, colour] of bands) {
                const p = ring(low), r = ring(high);
                for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(p[i], p[j], r[j], r[i], colour); }
            }
            // The ridge runs along the longer side, the roof half a metre past the walls
            const long = d >= w, half = long ? w : d, run = long ? d : w, rise = half * 0.62;
            const on = (a, o, up) => (long ? at(o, a, up) : at(a, -o, up));
            push(on(run, -half, top), upper); push(on(run, half, top), upper); push(on(run, 0, top + rise), upper);
            push(on(-run, half, top), upper); push(on(-run, -half, top), upper); push(on(-run, 0, top + rise), upper);
            const e = 0.5, drop = top - e * 0.62;
            quad(on(run + e, half + e, drop), on(-run - e, half + e, drop), on(-run - e, 0, top + rise + 0.05), on(run + e, 0, top + rise + 0.05), roof);
            quad(on(-run - e, -half - e, drop), on(run + e, -half - e, drop), on(run + e, 0, top + rise + 0.05), on(-run - e, 0, top + rise + 0.05), roof);
        }
        return positions.length ? { positions, colors, mids } : null;
    },

    get uniforms() {
        if (!FarVillages.shared) FarVillages.shared = { uFarHouseAt: { value: new THREE.Vector2(0, 0) }, uFarHouseFrom: { value: 0 } };
        return FarVillages.shared;
    },

    // The land's own Lambert light and haze, two-sided so a roof seen from under its eaves is not a hole
    material() {
        if (FarVillages.shade) return FarVillages.shade;
        const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
        material.name = 'far-villages';
        // (the land's floor of sky light and its haze, or a wall in the shade is black: LandShade.patch)
        LandShade.patch(material);
        const land = material.onBeforeCompile, key = material.customProgramCacheKey();
        material.onBeforeCompile = (shader, renderer) => {
            land.call(material, shader, renderer);
            Object.assign(shader.uniforms, FarVillages.uniforms);
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nattribute vec2 mid;\nuniform vec2 uFarHouseAt;\nuniform float uFarHouseFrom;')
                .replace('#include <begin_vertex>', `#include <begin_vertex>
if (distance((modelMatrix * vec4(mid.x, 0.0, mid.y, 1.0)).xz, uFarHouseAt) <= uFarHouseFrom) transformed = vec3(mid.x, -1000.0, mid.y);`);
        };
        material.customProgramCacheKey = () => `${key}|far-villages`;
        return (FarVillages.shade = material);
    },

    set(game, level) {
        FarVillages.on = level === 'on';
        const s = game && game.farVillages;
        if (s) s.group.visible = FarVillages.on;
    },

    open(env) {
        const group = new THREE.Group();
        group.name = 'far-villages';
        env.group.add(group);
        return { env, group, tiles: FarVillages.byTile(env.data.buildings), blocks: new Map(), hands: [], stamp: '' };
    },

    close(game) {
        const s = game.farVillages;
        if (!s) return;
        for (const b of s.blocks.values()) if (b.mesh) b.mesh.geometry.dispose();
        if (s.group.parent) s.group.parent.remove(s.group);
        game.farVillages = null;
    },

    frame(game) {
        const env = game.environment;
        if (game.farVillages && game.farVillages.env !== env) FarVillages.close(game);
        if (!FarVillages.on || !env || !env.isWorld || !env.group || !env.scenery || !env.data || !env.data.buildings) return;
        const s = game.farVillages || (game.farVillages = FarVillages.open(env)), eye = game.camera.position, now = performance.now() / 1000;
        s.group.visible = true;

        // The middle the scenery chose its houses by, handed on once those have faded in
        const at = env.scenery.capsBike, u = FarVillages.uniforms;
        if (at && !(s.next && s.next.x === at.x && s.next.z === at.z)) {
            s.next = { x: at.x, z: at.z };
            s.hands.push({ x: at.x, z: at.z, t: s.at ? now + FarVillages.HAND_S : now });
        }
        while (s.hands.length && s.hands[0].t <= now) { s.at = s.hands.shift(); u.uFarHouseAt.value.set(s.at.x, s.at.z); u.uFarHouseFrom.value = Scenery.BUILDING_REACH_M; }

        // One block a frame, the nearest that is not here or stands on land that has changed
        const m = WorldData.TILE_M;
        let best = null, bestD = Infinity;
        for (const [key, list] of s.tiles) {
            const [tx, tz] = key.split(',').map(Number), d = Math.hypot((tx + 0.5) * m - eye.x, (tz + 0.5) * m - eye.z);
            const block = s.blocks.get(key), land = !env.data.tile(key) ? 'far' : env.scenery.perTile.has(key) ? 'built' : 'tile';
            if (block && block.mesh) block.mesh.visible = d <= FarVillages.REACH_M + m;
            if (d <= FarVillages.REACH_M && d < bestD && !(block && block.land === land)) { best = { key, list, tx, tz, land }; bestD = d; }
        }
        if (best) FarVillages.build(s, best);
    },

    build(s, { key, list, tx, tz, land }) {
        const m = WorldData.TILE_M, env = s.env, was = s.blocks.get(key), left = env.scenery.leftOut;
        const height = land !== 'far' ? (x, z) => env.ground.tileHeight(x, z) ?? env.data.farHeight(x, z) : (x, z) => env.data.farHeight(x, z);
        const made = FarVillages.geometry(left ? list.filter(b => !left.has(b)) : list, tx * m, tz * m, height);
        if (was && was.mesh) { s.group.remove(was.mesh); was.mesh.geometry.dispose(); }
        const block = { land, mesh: null };
        s.blocks.set(key, block);
        if (!made) return;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(made.positions, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(made.colors, 3));
        geometry.setAttribute('mid', new THREE.Float32BufferAttribute(made.mids, 2));
        // (the colours are linear already: decoded again as sRGB, Graphics.fixColorSpaces, a white village stood dark brown)
        geometry.userData.linearColors = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        const mesh = block.mesh = new THREE.Mesh(geometry, FarVillages.material());
        mesh.name = 'far-village';
        mesh.position.set(tx * m, 0, tz * m);
        s.group.add(mesh);
    },

    // What is drawn, for the probes
    report(game) {
        const s = game.farVillages;
        if (!s) return null;
        const meshes = [...s.blocks.values()].filter(b => b.mesh && b.mesh.visible);
        return { meshes: meshes.length, triangles: meshes.reduce((n, b) => n + b.mesh.geometry.attributes.position.count / 3, 0), onFar: [...s.blocks.values()].filter(b => b.land === 'far').length };
    }
};

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { FarVillages };
}
