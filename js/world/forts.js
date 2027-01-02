// WorldForts: the old fortifications at the top of leg 3's hidden track (.agent/system/world.md, "The track to the
// forts"): a vaulted casemate and a low shelter dug into the hill, an open gun pit, a concrete gun position in
// camouflage, a small stone barracks, wire on its posts, and a gravel standing by the track (assets/forts/forts.glb,
// tools/blender/forts.py). Nothing points to them.
//
// Each piece stands where SITES puts it (metres from the import's origin), turned to face its `look` point (the model's
// front is its -z), its origin on the lower of the land at its middle and the mean round its footprint, so it sits into the slope (the models go 0.6 m
// under their origin); the standing lies level at the track's height beside it. They are placed once the land under
// them is in (the tiles stream), and drawn within REACH_M of the bike.
class WorldForts {
    static get ASSET() { return 'assets/forts/forts.glb'; }
    static get REACH_M() { return 1200; }

    // The surface maps (tools/blender/forts_surfaces.py, assets/forts/surface): one atlas of five tileable kinds in 3 x 2
    // cells, each laid on its faces in metres (Scenery.surfaceUv) and repeating every `period` m. A piece's faces of a
    // kind are one material in the file, named by it; the colour map multiplies their own colour about SURFACE_LIFT
    // under 1 (its mean 0.8), which the material's colour gives back
    static get SURFACE() {
        return Object.freeze({
            turf: { tile: 0, period: 2 }, granite: { tile: 1, period: 1.5 }, concrete: { tile: 2, period: 2 },
            steel: { tile: 3, period: 1 }, hutstone: { tile: 4, period: 2 }
        });
    }
    static get SURFACE_LIFT() { return 1.25; }
    // The model's turf is a bright yellow under these passes' light, about three times the land round it: what is kept of it
    static get TURF_TONE() { return [0.42, 0.47, 0.72]; }
    static get SURFACE_BUMP() { return 1.2; }
    static get ATLAS() { return Object.freeze({ tile: 256, pad: 32, columns: 3, rows: 2 }); }

    // What of a piece the bike cannot ride through, in the model's own metres: its width across (x), from z0 to z1 along
    // (its front at z = 0, the turf behind it rideable as land), and what the crash calls it
    static get SOLIDS() {
        return Object.freeze({
            casemate: { across: 5.4, z0: -0.1, z1: 4.0, label: 'bunker' },
            shelter: { across: 3.2, z0: -0.1, z1: 2.5, label: 'bunker' },
            embrasure: { across: 3.6, z0: -0.4, z1: 2.8, label: 'gun position' },
            hut: { across: 4.8, z0: -3.4, z1: 3.4, label: 'hut' }
        });
    }

    // By stage: {node, x, z, look: [x, z] the point its front faces, r: the footprint's radius, level: a height to
    // stand at instead of the land's}
    static get SITES() {
        return Object.freeze({
            'andermatt-goeschenen': Object.freeze([
                { node: 'casemate', x: -404, z: -1553, look: [-430, -1563], r: 3 },
                { node: 'shelter', x: -390, z: -1536, look: [-410, -1548], r: 2 },
                { node: 'pit', x: -384, z: -1556, look: [-350, -1556], r: 3.5 },
                { node: 'embrasure', x: -368, z: -1546, look: [-330, -1540], r: 2 },
                { node: 'hut', x: -420, z: -1530, look: [-432, -1548], r: 4 },
                { node: 'fence', x: -392, z: -1572, look: [-392, -1600], r: 5 },
                { node: 'fence', x: -376, z: -1526, look: [-350, -1515], r: 5 }
            ])
        });
    }

    // The forts of `env`'s stage with the model `model` (SceneAssets' {meshes}), or null for a stage with none
    constructor(env, model) {
        this.env = env;
        this.model = model;
        this.sites = WorldForts.SITES[(env.config && env.config.id) || ''] || [];
        this.group = new THREE.Group();
        this.group.name = 'world-forts';
        this.group.visible = false;
        this.placed = false;
        if (env.group) env.group.add(this.group);
    }

    // Loads the model for a stage that has forts; null for one that has none or a model that fails (logged)
    static async load(env, loadModel, loadImage = null) {
        if (!(WorldForts.SITES[(env.config && env.config.id) || ''] || []).length) return null;
        try {
            const model = typeof LandShade !== 'undefined' && LandShade.adoptModel ? LandShade.adoptModel(await loadModel(WorldForts.ASSET), { building: true }) : await loadModel(WorldForts.ASSET);
            const forts = new WorldForts(env, model);
            forts.maps = await WorldForts.loadSurfaces(loadImage);
            return forts;
        } catch (error) {
            console.warn(`world forts: ${WorldForts.ASSET} unavailable (${error.message}); left out`);
            return null;
        }
    }

    // The atlas's maps as textures, or null when any cannot be had (the pieces keep their colours: logged)
    static async loadSurfaces(loadImage) {
        if (!loadImage) return null;
        try {
            const out = {};
            await Promise.all(['colour', 'normal', 'orm'].map(async (map) => {
                const texture = new THREE.Texture(await loadImage(`assets/forts/surface/${map}.webp`));
                texture.flipY = false;
                texture.anisotropy = 4;
                if (map === 'colour') texture.colorSpace = THREE.SRGBColorSpace;
                texture.needsUpdate = true;
                out[map] = texture;
            }));
            return out;
        } catch (error) {
            console.warn(`world forts: the surface maps are unavailable (${error.message}); the forts keep their colours`);
            return null;
        }
    }

    // A material that reads its maps from the atlas cell of each vertex's `surfaceKind` (as Scenery.atlasMaterial, for
    // this atlas's 3 x 2 cells): sampled with the gradients of the face's own place, so a tile's edge is no seam and a
    // coarser mip level stays in its cell
    static atlasMaterial(like, maps) {
        const A = WorldForts.ATLAS, cell = A.tile + 2 * A.pad, w = A.columns * cell, h = A.rows * cell;
        const m = like.clone();
        m.name = 'fort-surface';
        m.map = maps.colour;
        m.normalMap = maps.normal;
        m.normalScale = new THREE.Vector2(WorldForts.SURFACE_BUMP, WorldForts.SURFACE_BUMP);
        m.roughnessMap = maps.orm;
        m.aoMap = maps.orm;
        m.roughness = 1;
        m.metalness = 0;
        m.vertexColors = true;
        m.color.setScalar(WorldForts.SURFACE_LIFT);
        m.defines = { ...m.defines, USE_UV: '' };
        const before = like.onBeforeCompile;
        const key = `${like.customProgramCacheKey ? like.customProgramCacheKey() : ''}|fort-atlas`;
        const f = v => v.toFixed(6);
        const sample = (chunk, names) => {
            let text = THREE.ShaderChunk[chunk];
            for (const n of names) text = text.replace(new RegExp(`texture2D\\( ${n}, v\\w+Uv \\)`, 'g'), `fortSample( ${n} )`);
            return text;
        };
        m.onBeforeCompile = (shader, renderer) => {
            if (before) before.call(m, shader, renderer);
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nattribute float surfaceKind;\nvarying float vSurfaceKind;')
                .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurfaceKind = surfaceKind;');
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying float vSurfaceKind;')
                .replace('void main() {', `vec4 fortSample( sampler2D t ) {
    float k = floor( vSurfaceKind + 0.5 );
    vec2 cell = vec2( mod( k, ${f(A.columns)} ), floor( k / ${f(A.columns)} ) );
    vec2 scale = vec2( ${f(A.tile / w)}, ${f(A.tile / h)} );
    vec2 at = cell * vec2( ${f(cell / w)}, ${f(cell / h)} ) + vec2( ${f(A.pad / w)}, ${f(A.pad / h)} ) + fract( vUv ) * scale;
    return textureGrad( t, at, dFdx( vUv ) * scale, dFdy( vUv ) * scale );
}
void main() {`)
                .replace('#include <map_fragment>', sample('map_fragment', ['map']))
                .replace('#include <normal_fragment_maps>', sample('normal_fragment_maps', ['normalMap']))
                .replace('#include <roughnessmap_fragment>', sample('roughnessmap_fragment', ['roughnessMap']))
                .replace('#include <aomap_fragment>', sample('aomap_fragment', ['aoMap']));
        };
        m.customProgramCacheKey = () => key;
        m.needsUpdate = true;
        return m;
    }

    // A piece's parts as drawn: with the maps, its faces of the surface kinds one part on the atlas, the rest as the
    // file has them
    partsOf(parts) {
        const S = WorldForts.SURFACE;
        if (!this.maps || typeof Scenery === 'undefined') return parts;
        const surfaces = parts.filter(p => p.material && S[p.material.name]);
        if (!surfaces.length) return parts;
        const rest = parts.filter(p => !surfaces.includes(p));
        const like = (rest[0] || surfaces[0]).material;
        if (!this.surfaceMaterial) this.surfaceMaterial = WorldForts.atlasMaterial(like, this.maps);
        const laid = surfaces.map(p => {
            const geometry = p.geometry.clone();
            if (!geometry.attributes.normal) geometry.computeVertexNormals();
            Scenery.surfaceUv(geometry, S[p.material.name].period);
            const colour = p.material.name === 'turf' && geometry.attributes.color;
            if (colour) {
                const [r, g, b] = WorldForts.TURF_TONE;
                for (let k = 0; k < colour.count; k++) colour.setXYZ(k, colour.getX(k) * r, colour.getY(k) * g, colour.getZ(k) * b);
            }
            return { geometry, material: p.material };
        });
        return [...rest, { geometry: Scenery.mergeParts(laid, p => ({ kind: S[p.material.name].tile })), material: this.surfaceMaterial }];
    }

    // Where each site stands: {x, y, z, yaw}, or null while the land under one is not in
    static placeOf(site, heightAt) {
        let y = Infinity, mean = 0;
        for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            const h = heightAt(site.x + Math.cos(a) * site.r, site.z + Math.sin(a) * site.r);
            if (h === null || !Number.isFinite(h)) return null;
            y = Math.min(y, h);
            mean += h;
        }
        const centre = heightAt(site.x, site.z);
        if (centre === null || !Number.isFinite(centre)) return null;
        // (no lower than the ring's mean: on the lowest point of a slope's ring the uphill side was buried, the gun
        // pit's walls under the land)
        y = Math.min(centre, Math.max(y, mean / 8));
        if (Number.isFinite(site.level)) y = site.level;
        // (the front, -z, toward `look`; or the model's +z along the heading `along`)
        const yaw = site.look ? Math.atan2(-(site.look[0] - site.x), -(site.look[1] - site.z)) : site.along || 0;
        return { x: site.x, y, z: site.z, yaw };
    }

    // The footprints of the solid pieces where they stand: [{x, z, heading, along, across, label}] (as Scenery's walls)
    static solidsOf(sites, places) {
        const out = [];
        sites.forEach((site, k) => {
            const solid = WorldForts.SOLIDS[site.node], p = places[k];
            if (!solid || !p) return;
            // (the middle along the model's z, turned by its yaw: local z is (sin yaw, cos yaw))
            const mid = (solid.z0 + solid.z1) / 2;
            out.push({ x: p.x + Math.sin(p.yaw) * mid, z: p.z + Math.cos(p.yaw) * mid, heading: p.yaw, along: solid.z1 - solid.z0, across: solid.across, label: solid.label });
        });
        return out;
    }

    // The solid piece whose footprint (x, z) is in or within `margin` of, or null
    at(x, z, margin = 0) {
        for (const w of this.solids || []) {
            const dx = x - w.x, dz = z - w.z;
            if (Math.abs(dx) + Math.abs(dz) > w.along + w.across + 2 * margin) continue;
            const cos = Math.cos(w.heading), sin = Math.sin(w.heading);
            if (Math.abs(dx * cos - dz * sin) <= w.across / 2 + margin && Math.abs(dx * sin + dz * cos) <= w.along / 2 + margin) return w;
        }
        return null;
    }

    // Each frame: placed once the land is in near the bike, shown within REACH_M
    update(position, also = null) {
        if (!this.sites.length || !position) return;
        const near = this.sites.some(site => [position, also, also && also.next].some(p => p && Math.hypot(site.x - p.x, site.z - p.z) < WorldForts.REACH_M));
        if (near && !this.placed) this.place();
        ModelFade.show(this.group, near && this.placed);
    }

    place() {
        const ground = this.env.ground;
        const heightAt = (x, z) => ground.tileHeight(x, z);
        const places = this.sites.map(site => WorldForts.placeOf(site, heightAt));
        if (places.some(p => p === null)) return false;
        this.sites.forEach((site, k) => {
            const raw = this.model.meshes.get(site.node);
            if (!raw) {
                console.warn(`world forts: no node ${site.node} in ${WorldForts.ASSET}; left out`);
                return;
            }
            // (each piece's parts dressed once and shared by every site of it)
            if (!this.dressed) this.dressed = new Map();
            if (!this.dressed.has(site.node)) this.dressed.set(site.node, this.partsOf(raw));
            const parts = this.dressed.get(site.node);
            const node = new THREE.Group();
            node.name = `fort:${site.node}`;
            for (const part of parts) {
                const mesh = new THREE.Mesh(part.geometry, part.material);
                mesh.name = node.name;
                mesh.castShadow = true;
                mesh.receiveShadow = true;
                mesh.userData.world = 'fort';
                node.add(mesh);
            }
            const p = places[k];
            node.position.set(p.x, p.y, p.z);
            node.rotation.y = p.yaw;
            this.group.add(node);
        });
        // Its solid pieces stop the bike as a building does (Vehicle's land rule reads Scenery.houseAt, which asks the
        // stopping places' props first: the forts are asked there too)
        this.solids = WorldForts.solidsOf(this.sites, places);
        const scenery = this.env.scenery;
        if (scenery && this.solids.length) {
            const before = scenery.props;
            scenery.props = { at: (x, z, margin = 0) => this.at(x, z, margin) || (before && before.at ? before.at(x, z, margin) : null) };
        }
        this.placed = true;
        if (this.env.onMeshBuilt) this.env.onMeshBuilt(this.group);
        return true;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { WorldForts };
