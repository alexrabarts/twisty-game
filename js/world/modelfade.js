// ModelFade: how a model comes, goes or changes its level of detail in view: by the screen-door dither of
// Scenery.injectFade, never in one frame. Trees, houses, tufts and signs carry their share in their instance or in a
// vertex attribute (js/world/scenery.js). This is the same dither for the rest:
//   - an object of any kind (a mesh, a car of thirty meshes, a THREE.LOD) carries its cut in `fadeTime` (it comes or goes
//     by the clock: show, appear, leave) or `fadeCut` (by its distance: lod, thin). A mesh is drawn with the strongest cut
//     of itself and what it hangs in, so nothing is written to the meshes of a car as it fades
//   - a crowd of instances whose levels go by rank or by distance steps (FadeLevels) fades each thing from the level it
//     was drawn at to the one it is given
// A cut c > 0 leaves out the pixels whose noise is under c, one under 0 those at or over 1 + c: what comes takes a cut
// under 0 and what goes one over 0, so two levels in one fade draw complementary pixels.
//
// The clock runs only where frames are drawn (step). A probe or a test that asks for a window at once gets it at once.
const ModelFade = {
    // As the houses' (Scenery.FADE_S)
    FADE_S: 1.2,
    // A level's change by distance runs over this share of the distance each side of it
    BAND: 0.12,
    // The longest step a frame takes in a fade: after a stall the fade still has frames to show
    STEP_S: 0.1,
    // The clock counts as stopped when no frame has come for this long (ms)
    STOPPED_MS: 1000,

    going: new Map(),
    crowds: new Set(),
    dressed: new WeakSet(),
    depths: new Map(),
    beat: -Infinity,

    now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
    get live() { return ModelFade.now() - ModelFade.beat < ModelFade.STOPPED_MS; },
    get able() { return typeof Scenery !== 'undefined' && typeof THREE !== 'undefined'; },

    // The cut of a thing that is drawn at `share` of its pixels. `goes`: the one that makes room for another
    cut(share, goes = false) {
        const left = 1 - Math.min(1, Math.max(0, share));
        return left === 0 ? 0 : goes ? left : -left;
    },

    // How far `d` is through the change at distance `at`: 0 before its band, 1 past it
    ramp(d, at, band = ModelFade.BAND) {
        return Math.min(1, Math.max(0, (d - at * (1 - band)) / (2 * at * band)));
    },

    // The cut a mesh is drawn with: the strongest of its own and those it hangs in
    cutOf(object) {
        let best = 0;
        for (let o = object; o; o = o.parent) {
            if (o.fadeTime && Math.abs(o.fadeTime) > Math.abs(best)) best = o.fadeTime;
            if (o.fadeCut && Math.abs(o.fadeCut) > Math.abs(best)) best = o.fadeCut;
        }
        return best;
    },

    // A material that reads its mesh's cut, patched in place after any patch it has
    material(material) {
        if (!material || material.isShaderMaterial || material.isSpriteMaterial || ModelFade.dressed.has(material)) return material;
        ModelFade.dressed.add(material);
        material.defines = { ...(material.defines || {}), FADE_OBJECT: '' };
        material.needsUpdate = true;
        return Scenery.fadeable(material);
    },

    ready: material => (Array.isArray(material) ? material.every(m => ModelFade.dressed.has(m)) : ModelFade.dressed.has(material)),

    // What a mesh of `material` casts its shadow with. The plain ones share one for each way their faces are turned
    depth(material) {
        if (Array.isArray(material)) return ModelFade.depth(material[0]);
        if (material.alphaMap || material.alphaTest > 0) return ModelFade.material(Scenery.fadeDepth(material));
        const key = `${material.side}:${material.shadowSide}`;
        if (!ModelFade.depths.has(key)) ModelFade.depths.set(key, ModelFade.material(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })));
        return ModelFade.depths.get(key);
    },

    // The cut goes to WebGL in a part of the mesh's own view matrix that is always nought: three sends that matrix with
    // every draw, and a uniform of a shared material only when the material changes. It is put in as the matrix is worked
    // out, so what reads the mesh's place never meets it. (js/gpu/materials.js reads cutOf as a uniform instead)
    carry(a, b) {
        THREE.Matrix4.prototype.multiplyMatrices.call(this, a, b);
        const cut = ModelFade.cutOf(this.fades);
        // (a material put on since and not made ready would draw the cut as a shift of its place)
        if (cut !== 0 && ModelFade.ready(this.fades.material)) this.elements[3] = cut;
        return this;
    },

    // Makes everything in `object` able to fade. Asked again after something is added to it
    dress(object) {
        if (!ModelFade.able) return object;
        object.traverse(o => {
            if (!o.material || o.isSprite || o.userData.contactShadow || !o.modelViewMatrix) return;
            for (const m of Array.isArray(o.material) ? o.material : [o.material]) ModelFade.material(m);
            if (o.modelViewMatrix.fades === o) return;
            o.modelViewMatrix.fades = o;
            o.modelViewMatrix.multiplyMatrices = ModelFade.carry;
            if (!o.isMesh) return;
            if (o.customDepthMaterial) ModelFade.material(o.customDepthMaterial);
            else o.customDepthMaterial = ModelFade.depth(o.material);
        });
        return object;
    },

    // Whether an object is drawn, a change of it faded over FADE_S. Asked as often as wanted
    show(object, wanted, done = null) {
        const on = !!wanted, st = ModelFade.going.get(object);
        if (st ? st.on === on : object.visible === on) return;
        if (!ModelFade.able || !ModelFade.live) {
            ModelFade.going.delete(object);
            object.fadeTime = 0;
            object.visible = on;
            if (done && !on) done();
            return;
        }
        // (turned round half way it keeps the pixels it has)
        if (st) { Object.assign(st, { on, done }); return; }
        ModelFade.dress(object);
        ModelFade.going.set(object, { on, done, share: on ? 0 : 1, goes: !on });
        object.fadeTime = ModelFade.cut(on ? 0 : 1, !on);
        object.visible = true;
    },

    // A thing just put in the scene comes in
    appear(object) {
        ModelFade.going.delete(object);
        object.visible = false;
        ModelFade.show(object, true);
        return object;
    },

    // A thing goes, and `done` is called when nothing of it is drawn
    leave(object, done) {
        if (!object.visible) { ModelFade.going.delete(object); done(); return; }
        ModelFade.show(object, false, done);
    },

    // One mesh in place of another that may hold much the same: the pixels go over from the one to the other. `parent`
    // holds the old one until it is gone
    exchange(parent, old, fresh) {
        for (const mesh of old) if (mesh) ModelFade.leave(mesh, () => { parent.remove(mesh); mesh.geometry.dispose(); });
        // (dressed though the clock stands: its shader is made with the others behind the loading screen)
        for (const mesh of fresh) if (mesh) ModelFade.appear(ModelFade.dress(mesh));
    },

    // The levels of a THREE.LOD change over a band of distance, both drawn in it
    lod(lod, band = ModelFade.BAND) {
        if (!ModelFade.able) return lod;
        ModelFade.dress(lod);
        lod.fadeBand = band;
        lod.update = ModelFade.updateLod;
        return lod;
    },

    updateLod(camera) {
        const at = this.matrixWorld.elements, eye = camera.matrixWorld.elements, { levels } = this;
        const d = Math.hypot(at[12] - eye[12], at[13] - eye[13], at[14] - eye[14]) / (camera.zoom || 1);
        for (let k = 0; k < levels.length; k++) {
            const come = k === 0 ? 1 : ModelFade.ramp(d, levels[k].distance, this.fadeBand), went = k + 1 < levels.length ? ModelFade.ramp(d, levels[k + 1].distance, this.fadeBand) : 0;
            const { object } = levels[k];
            object.visible = come > 0 && went < 1;
            object.fadeCut = went > 0 ? ModelFade.cut(1 - went, true) : ModelFade.cut(come);
            if (object.visible && went < 0.5) this._currentLevel = k;
        }
    },

    // Once a frame (Game.watchWindow)
    step(dt) {
        ModelFade.beat = ModelFade.now();
        const by = Math.min(ModelFade.STEP_S, Math.max(0, dt || 0)) / ModelFade.FADE_S;
        for (const [object, st] of ModelFade.going) {
            st.share = Math.min(1, Math.max(0, st.share + (st.on ? by : -by)));
            object.fadeTime = ModelFade.cut(st.share, st.goes);
            if (st.on ? st.share < 1 : st.share > 0) continue;
            ModelFade.going.delete(object);
            object.fadeTime = 0;
            object.visible = st.on;
            if (st.done && !st.on) st.done();
        }
        for (const crowd of ModelFade.crowds) crowd.step(by);
    }
};

// The levels a crowd of things is drawn at, each change faded over FADE_S. The owner says which level each thing should
// have (begin, want, settle) and writes its instances in `write`, which is called again for every frame of a fade:
// `each(put)` gives it put(thing, level, cut), twice for a thing that changes from one level to another
class FadeLevels {
    constructor(write) {
        this.write = write;
        this.things = new Map();
        this.stamp = 0;
    }

    begin() { this.stamp++; }

    want(thing, level) {
        let st = this.things.get(thing);
        if (!st) this.things.set(thing, st = { level: null, old: null, want: null, share: 1, stamp: 0 });
        st.want = level;
        st.stamp = this.stamp;
    }

    // The choice is made: things not named go (`cut`: at once, as the picture cuts to another place)
    settle(cut = false) {
        const live = ModelFade.able && ModelFade.live && !cut;
        for (const [thing, st] of this.things) {
            if (st.stamp !== this.stamp) st.want = null;
            if (!live) Object.assign(st, { level: st.want, old: null, share: 1 });
            else this.turn(st);
            if (st.level === null && st.old === null) this.things.delete(thing);
        }
        this.write();
    }

    // Starts the change a thing is asked for. One in a change ends it first, so no more than two levels are ever drawn
    turn(st) {
        if (st.share < 1) {
            // (back to where it came from: the same fade the other way)
            if (st.want !== st.old) return;
            Object.assign(st, { level: st.old, old: st.level, share: 1 - st.share });
        } else if (st.want !== st.level) {
            Object.assign(st, { old: st.level, level: st.want, share: 0 });
            ModelFade.crowds.add(this);
        }
    }

    step(by) {
        let moving = false;
        for (const [thing, st] of this.things) {
            if (st.share >= 1) continue;
            st.share = Math.min(1, st.share + by);
            if (st.share >= 1) {
                st.old = null;
                this.turn(st);
                if (st.level === null && st.old === null) this.things.delete(thing);
            }
            if (st.share < 1) moving = true;
        }
        if (!moving) ModelFade.crowds.delete(this);
        this.write();
    }

    each(put) {
        for (const [thing, st] of this.things) {
            if (st.level !== null) put(thing, st.level, ModelFade.cut(st.share));
            if (st.old !== null) put(thing, st.old, ModelFade.cut(1 - st.share, true));
        }
    }

    // The cut a thing of one level is drawn with
    cutOf(thing) {
        const st = this.things.get(thing);
        return !st ? 0 : st.level !== null ? ModelFade.cut(st.share) : ModelFade.cut(1 - st.share, true);
    }

    // A thing taken by something else (a bike rode into it) is no longer drawn here, at once
    drop(thing) { this.things.delete(thing); }

    // An instance matrix with its cut in the fourth row, which an affine matrix has nought in (Scenery.injectFade)
    static matrix(matrix, cut) {
        matrix.elements[3] = cut;
        return matrix;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { ModelFade, FadeLevels };
