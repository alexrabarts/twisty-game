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
                { node: 'pad', x: -430.4, z: -1563.4, along: -0.08, r: 6, level: 1795.0 },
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
    static async load(env, loadModel) {
        if (!(WorldForts.SITES[(env.config && env.config.id) || ''] || []).length) return null;
        try {
            const model = typeof LandShade !== 'undefined' && LandShade.adoptModel ? LandShade.adoptModel(await loadModel(WorldForts.ASSET)) : await loadModel(WorldForts.ASSET);
            return new WorldForts(env, model);
        } catch (error) {
            console.warn(`world forts: ${WorldForts.ASSET} unavailable (${error.message}); left out`);
            return null;
        }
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
    update(position) {
        if (!this.sites.length || !position) return;
        const near = this.sites.some(site => Math.hypot(site.x - position.x, site.z - position.z) < WorldForts.REACH_M);
        if (near && !this.placed) this.place();
        this.group.visible = near && this.placed;
    }

    place() {
        const ground = this.env.ground;
        const heightAt = (x, z) => ground.tileHeight(x, z);
        const places = this.sites.map(site => WorldForts.placeOf(site, heightAt));
        if (places.some(p => p === null)) return false;
        this.sites.forEach((site, k) => {
            const parts = this.model.meshes.get(site.node);
            if (!parts) {
                console.warn(`world forts: no node ${site.node} in ${WorldForts.ASSET}; left out`);
                return;
            }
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
