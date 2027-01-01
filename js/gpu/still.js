// What a draw needs sent to the GPU again. three asks each material's shader before every draw; the game's own materials
// answered "everything", so 566 draws a frame each worked out and compared all their values, though 519 of them stand
// still and their materials do not change: 3 ms of a frame's 7 on the processor. A draw is let off here where nothing it
// reads has moved: its place, its material's values (read once a frame for all that share it) and the pictures it is given.
const GpuStill = {
    // three's RenderObjectRefreshType
    NONE: 0, SHARED: 1, FULL: 2,

    // Metres the eye may go from `origin` before that follows it
    REACH_M: 256,

    // Values that move from frame to frame, each held once for the whole game: they go in the buffer the draws share, so
    // that a tick of the wind's clock does not send every tree again
    EVERYWHERE: new Set(['uTubeMovers', 'uTubeTime', 'uTubeBeam', 'uTubeBeamAim', 'uWindTime', 'uRoadsideTime', 'uRoadsideRider', 'uRoadsideEye', 'uLodBike', 'uStreamTime', 'uStreamPixel', 'uCableTime', 'uCablePx']),
    holders: new Map(),

    // A place near the eye that the meshes' places are sent from, as they do not change with every step of the eye: from
    // the world's own origin, up to 14 km off, a part of a millimetre is lost in the GPU's numbers and near things shake
    origin: { x: 0, y: 0, z: 0 },

    // The game's draws so far. `age` goes up when something all the meshes read has changed: each is sent whole at its
    // next draw, however long it has been out of the picture. `all`: how many draws from now it still goes up for
    frame: 0,
    age: 0,
    all: 0,
    world: [],
    lights: new Set(),

    // Before each draw the game asks for (not the shadows' and the mirrors' inside it)
    begin(renderer, scene, camera) {
        const S = GpuStill;
        S.frame++;
        if (camera && camera.isPerspectiveCamera) {
            const e = camera.matrixWorld.elements, o = S.origin;
            if (Math.max(Math.abs(e[12] - o.x), Math.abs(e[13] - o.y), Math.abs(e[14] - o.z)) > S.REACH_M) {
                o.x = Math.round(e[12]);
                o.y = Math.round(e[13]);
                o.z = Math.round(e[14]);
                S.again();
            }
        }
        // (a shadow's map is made or resized in the middle of a draw: three frames see it through)
        const now = [];
        for (const light of S.lights) {
            const { shadow } = light, { map } = shadow;
            now.push(shadow.mapSize.x, shadow.mapSize.y);
            if (map) for (const t of [map.texture, map.depthTexture]) if (t) S.texture(t, now, renderer);
        }
        if (!S.same(now, S.world)) { S.world = now; S.again(); }
        if (S.all > 0) { S.all--; S.age++; }
    },

    again() { GpuStill.all = Math.max(GpuStill.all, 3); },

    same(a, b) {
        if (a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && !(a[i] !== a[i] && b[i] !== b[i])) return false;
        return true;
    },

    // A picture: which, its contents' version, and the GPU's own copy of it
    texture(t, into, renderer) {
        const held = renderer._textures;
        into.push(t.id, t.version, held.has(t) ? held.get(t).generation || 0 : -1);
    },

    // Adds a value's numbers to `into`
    flat(value, into, renderer) {
        if (value === null || value === undefined) into.push(NaN);
        else if (typeof value !== 'object') into.push(Number(value));
        else if (value.isTexture) GpuStill.texture(value, into, renderer);
        else if (value.isColor) into.push(value.r, value.g, value.b);
        else if (value.elements) for (let i = 0; i < value.elements.length; i++) into.push(value.elements[i]);
        else if (Array.isArray(value) || ArrayBuffer.isView(value)) for (const v of value) GpuStill.flat(v, into, renderer);
        else into.push(value.x, value.y, value.z === undefined ? 0 : value.z, value.w === undefined ? 0 : value.w);
    },

    // The cut a mesh is drawn with where it can fade (js/world/modelfade.js)
    fadeOf: object => (object.modelViewMatrix && object.modelViewMatrix.fades === object ? ModelFade.cutOf(object) : 0),

    // The answer to three for one shader: `reads` gives the values its materials have of their own, and the scene's
    observer(reads, renderer) {
        const S = GpuStill, stamps = new WeakMap(), kept = new WeakMap(), values = [];
        let render = -1;
        // How often the values of a material have changed, read once a frame
        const stamp = (material, frame) => {
            let own = stamps.get(material);
            if (own && own.frame === S.frame) return own.version;
            values.length = 0;
            for (const read of reads) S.flat(read(frame), values, renderer);
            if (!own) stamps.set(material, own = { version: 0, values: values.slice() });
            else if (!S.same(values, own.values)) { own.version++; own.values = values.slice(); }
            own.frame = S.frame;
            return own.version;
        };
        return {
            needsRefresh(draw, frame) {
                const first = render !== frame.renderId, { object, material } = draw;
                render = frame.renderId;
                // (an effect's values may change between two draws of one frame; a sprite and a point are placed by more
                // than their matrix, a skinned mesh by its bones)
                if (object.isSkinnedMesh || material.isShaderMaterial || object.isSprite || object.isPointSquares) return S.FULL;
                const version = stamp(material, frame), fade = S.fadeOf(object), m = object.matrixWorld.elements, target = frame.renderer.getRenderTarget();
                let was = kept.get(draw);
                let still = !!was && was.age === S.age && was.version === version && was.receives === object.receiveShadow && was.fade === fade && was.target === target;
                if (!was) kept.set(draw, was = { m: new Float64Array(16) });
                for (let i = 0; i < 16; i++) if (was.m[i] !== m[i]) { still = false; was.m[i] = m[i]; }
                if (!still) {
                    was.age = S.age;
                    was.version = version;
                    was.receives = object.receiveShadow;
                    was.fade = fade;
                    was.target = target;
                    return S.FULL;
                }
                // (its arrays may still have been written)
                renderer._geometries.updateForRender(draw);
                return first ? S.SHARED : S.NONE;
            }
        };
    }
};

if (typeof module !== 'undefined' && module.exports) module.exports = { GpuStill };
