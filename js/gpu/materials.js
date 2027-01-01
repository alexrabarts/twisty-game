// The game's materials on the WebGPU renderer. That renderer builds its shaders from nodes and never reads GLSL, but the
// game's looks are GLSL written into three's own shaders (onBeforeCompile). GlslMaterial takes the whole text three would
// give WebGL, with the game's changes in it, and builds the nodes from that (js/gpu/glsl.js): one text, both renderers.
const GlslMaterials = (() => {
    const SHADERS = {
        MeshBasicMaterial: 'basic', MeshLambertMaterial: 'lambert', MeshPhongMaterial: 'phong', MeshStandardMaterial: 'standard',
        MeshPhysicalMaterial: 'physical', MeshDepthMaterial: 'depth', LineBasicMaterial: 'basic', LineDashedMaterial: 'dashed',
        PointsMaterial: 'points', SpriteMaterial: 'sprite', ShadowMaterial: 'shadow'
    };
    const LIT = new Set(['MeshLambertMaterial', 'MeshPhongMaterial', 'MeshStandardMaterial', 'MeshPhysicalMaterial', 'ShadowMaterial']);
    // The maps of a material: the name in its text, whose uv it is read at (its `channel`)
    const MAPS = ['map', 'alphaMap', 'lightMap', 'aoMap', 'emissiveMap', 'bumpMap', 'normalMap', 'displacementMap', 'metalnessMap', 'roughnessMap', 'specularMap'];
    const DEFINE = { metalnessMap: 'USE_METALNESSMAP', roughnessMap: 'USE_ROUGHNESSMAP' };

    const _size = new THREE.Vector2();
    const programs = new WeakMap(), shadows = new WeakMap(), depths = new WeakMap();
    let blank = null, blankArray = null;

    // The text of a material and the values it is given: three's own shader for its type, put through the material's
    // onBeforeCompile, once a version (as WebGL compiles it)
    function program(material, renderer) {
        let own = programs.get(material);
        if (own && own.version === material.version) return own;
        const id = SHADERS[material.type], lib = id && THREE.ShaderLib[id];
        const shader = {
            name: material.type,
            uniforms: lib ? THREE.UniformsUtils.clone(lib.uniforms) : material.uniforms || {},
            vertexShader: lib ? lib.vertexShader : material.vertexShader,
            fragmentShader: lib ? lib.fragmentShader : material.fragmentShader,
            defines: material.defines
        };
        material.onBeforeCompile(shader, renderer);
        own = { version: material.version, shader };
        for (const name of GpuStill.EVERYWHERE) if (shader.uniforms[name]) GpuStill.holders.set(name, shader.uniforms[name]);
        programs.set(material, own);
        return own;
    }

    const include = text => text.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (_, name) => {
        if (THREE.ShaderChunk[name] === undefined) throw new Error(`GlslMaterials: no chunk ${name}`);
        return include(THREE.ShaderChunk[name]);
    });
    // three writes its loops over the lights out, one turn after another, before the text is compiled
    const unroll = text => text.replace(/#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g, (_, from, to, body) => {
        let out = '';
        for (let i = Number(from); i < Number(to); i++) out += body.replace(/\[\s*i\s*\]/g, `[ ${i} ]`).replace(/UNROLLED_LOOP_INDEX/g, i);
        return out;
    });

    // The lights in the order three's text wants them: those that cast a shadow first
    function sorted(lights) {
        const of = kind => lights.filter(l => l[kind]).sort((a, b) => (b.castShadow ? 1 : 0) - (a.castShadow ? 1 : 0));
        return { ambient: of('isAmbientLight'), dir: of('isDirectionalLight'), spot: of('isSpotLight'), point: of('isPointLight'), hemi: of('isHemisphereLight') };
    }

    function counts(lights, casts) {
        const shadowed = casts ? lights.dir.filter(l => l.castShadow).length : 0;
        return {
            NUM_SUN_LIGHT_SHADOWS: 0, NUM_SUN_LIGHTS: 0, NUM_DIR_LIGHT_SHADOWS: shadowed, NUM_DIR_LIGHTS: lights.dir.length,
            NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS: 0, NUM_SPOT_LIGHT_SHADOWS: 0, NUM_SPOT_LIGHT_COORDS: 0, NUM_SPOT_LIGHT_MAPS: 0, NUM_SPOT_LIGHTS: lights.spot.length,
            NUM_POINT_LIGHT_SHADOWS: 0, NUM_POINT_LIGHTS: lights.point.length, NUM_HEMI_LIGHTS: lights.hemi.length,
            NUM_RECT_AREA_LIGHTS: 0, NUM_LIGHT_PROBE_GRIDS: 0, UNION_CLIPPING_PLANES: 0, NUM_CLIPPING_PLANES: 0
        };
    }

    // The defines three's WebGL renderer heads each stage with, for this material on this object
    function defines(material, object, scene, renderer) {
        const { geometry } = object, attributes = geometry.attributes, d = { SHADER_TYPE: material.type };
        const e = { ...d };
        for (const [k, v] of Object.entries(material.defines || {})) if (v !== false) { d[k] = String(v); e[k] = String(v); }
        const both = (name, on, value = '') => { if (on) d[name] = e[name] = value; };
        both('USE_FOG', !!scene.fog && material.fog === true);
        both('FOG_EXP2', !!scene.fog && material.fog === true && !!scene.fog.isFogExp2);
        for (const map of MAPS) {
            if (!material[map]) continue;
            const name = map.toUpperCase(), channel = material[map].channel;
            both(DEFINE[map] || `USE_${name}`, true);
            both(`${name}_UV`, true, channel ? `uv${channel}` : 'uv');
            if (channel) both(`USE_UV${channel}`, true);
        }
        both('USE_NORMALMAP_TANGENTSPACE', !!material.normalMap && material.normalMapType === THREE.TangentSpaceNormalMap);
        both('USE_NORMALMAP_OBJECTSPACE', !!material.normalMap && material.normalMapType === THREE.ObjectSpaceNormalMap);
        // (js/world/modelfade.js: a mesh's own cut, a uniform of its own here)
        both('FADE_UNIFORM', !!(material.defines && material.defines.FADE_OBJECT !== undefined));
        const env = environment(material, scene);
        both('USE_ENVMAP', !!env);
        both('ENVMAP_TYPE_PMREM', !!env);
        both('ENVMAP_MODE_REFLECTION', !!env);
        both('ENVMAP_BLENDING_NONE', !!env);
        if (env) e.ENVMAP_MAX_LOD = `${maxLod(env)}.0`;
        both('FLAT_SHADED', material.flatShading === true);
        both('DOUBLE_SIDED', material.side === THREE.DoubleSide);
        both('FLIP_SIDED', material.side === THREE.BackSide);
        both('USE_SIZEATTENUATION', material.sizeAttenuation === true);
        both('USE_SHADOWMAP', receives(material, object, renderer));
        both('SHADOWMAP_TYPE_PCF', receives(material, object, renderer));
        const colors = material.vertexColors === true, alphas = colors && !!attributes.color && attributes.color.itemSize === 4;
        if (object.isInstancedMesh) d.USE_INSTANCING = '';
        if (object.isSkinnedMesh) d.USE_SKINNING = '';
        if (object.isInstancedMesh && object.instanceColor) d.USE_INSTANCING_COLOR = '';
        if (attributes.normal) d.HAS_NORMAL = '';
        if (colors) d.USE_COLOR = '';
        if (colors || (object.isInstancedMesh && object.instanceColor)) e.USE_COLOR = '';
        both('USE_COLOR_ALPHA', alphas);
        if (material.alphaTest > 0) e.USE_ALPHATEST = '';
        if (material.premultipliedAlpha) e.PREMULTIPLIED_ALPHA = '';
        if (material.dithering) e.DITHERING = '';
        if (material.isMeshPhysicalMaterial && material.clearcoat > 0) e.USE_CLEARCOAT = '';
        if (material.transparent === false && material.blending === THREE.NormalBlending) e.OPAQUE = '';
        if (material.isMeshDepthMaterial) e.DEPTH_PACKING = String(material.depthPacking);
        return [d, e];
    }

    const receives = (material, object, renderer) => LIT.has(material.type) && renderer.shadowMap.enabled && object.receiveShadow === true;
    const environment = (material, scene) => (material.isMeshStandardMaterial ? material.envMap || scene.environment : null);
    const maxLod = texture => (texture.mipmaps && texture.mipmaps.length > 1 ? texture.mipmaps.length - 1 : Math.round(Math.log2(texture.image && texture.image.width || 256)));

    const HOLD = { vec2: () => new THREE.Vector2(), vec3: () => new THREE.Vector3(), vec4: () => new THREE.Vector4(), mat3: () => new THREE.Matrix3(), mat4: () => new THREE.Matrix4() };
    // A value in the shape its type is written to the GPU in: a colour or an array as a vector, a flag as a number
    function shaped(hold, value) {
        if (value === null || value === undefined) return hold;
        if (!hold || !hold.isVector2 && !hold.isVector3 && !hold.isVector4 && !hold.elements) return typeof value === 'boolean' ? (value ? 1 : 0) : value;
        if (Array.isArray(value) || ArrayBuffer.isView(value)) return hold.fromArray(value);
        if (value.isColor) return hold.set(value.r, value.g, value.b, 1);
        if (value.isQuaternion) return hold.set(value.x, value.y, value.z, value.w);
        return hold.copy(value);
    }
    // A uniform read anew by `read(frame)`: for each object, or once a render
    function uniform(type, read, each = true) {
        const T = THREE.TSL, hold = HOLD[type] ? HOLD[type]() : 0;
        const node = T.uniform(hold, type === 'bool' ? 'float' : type);
        const update = frame => { node.value = shaped(hold, read(frame)); };
        // (what is one for the whole render, the eye and the lights, goes in the buffer three shares between the objects:
        // in each object's own it was sent again for every object, most of 4200 writes a frame)
        if (each) node.onObjectUpdate(update); else node.setGroup(T.renderGroup).onRenderUpdate(update);
        return type === 'bool' ? node.greaterThan(0.5) : node;
    }

    // A picture of one texel, which stands in until the real one has come, read as the real one will be. three decides when
    // the shader is made whether a picture is blended between its texels, by the picture it has then: one made with the
    // nearest texel (three's default for data) left every picture that came later in steps, with no smaller sizes far off
    function standIn(texture) {
        const image = texture.image;
        if (image && image.width === 1 && image.height === 1 && texture.minFilter === THREE.NearestFilter && !texture.isDepthTexture) {
            texture.minFilter = texture.magFilter = THREE.LinearFilter;
            texture.needsUpdate = true;
        }
        return texture;
    }

    // (an array of pictures has its own: the kind a shader reads is fixed when it is made)
    function blankTexture(type) {
        if (!blank) {
            blank = new THREE.DataTexture(new Uint8Array(4).fill(255), 1, 1);
            blankArray = new THREE.DataArrayTexture(new Uint8Array(8).fill(255), 1, 1, 2);
            blank.needsUpdate = blankArray.needsUpdate = true;
        }
        return type === 'sampler2DArray' ? blankArray : blank;
    }

    // What a light's shadow gives a point: three's own shadow node (it draws the map too), read at the place the text
    // worked out in its vertex stage, so what the text moves is shaded where it is drawn
    function shadowOf(light, index) {
        let node = shadows.get(light);
        if (node && node.index === index) return node;
        const T = THREE.TSL;
        node = new THREE.ShadowNode(light, light.shadow);
        node.index = index;
        node.setupShadowPosition = () => {};
        const coord = node.setupShadowCoord;
        node.setupShadowCoord = function (builder) { return coord.call(this, builder, T.varyingProperty('vec4', `vDirectionalShadowCoord_${index}`)); };
        shadows.set(light, node);
        GpuStill.lights.add(light);
        return node;
    }

    const _v = () => new THREE.Vector3();
    const inView = (v, camera) => v.transformDirection(camera.matrixWorldInverse);
    const aim = (light, camera, hold, from) => inView(hold.setFromMatrixPosition(light.matrixWorld).sub(from.setFromMatrixPosition(light.target.matrixWorld)), camera);
    // The records of three's light uniforms, each member read from its light once a render
    function lightNames(lights) {
        const each = (type, read) => uniform(type, read, false), a = _v(), b = _v(), c = new THREE.Color();
        const lit = light => c.copy(light.color).multiplyScalar(light.intensity);
        return {
            ambientLightColor: () => each('vec3', () => { const sum = new THREE.Color(0, 0, 0); for (const l of lights.ambient) sum.add(lit(l)); return sum; }),
            directionalLights: () => lights.dir.map(l => ({ direction: each('vec3', f => aim(l, f.camera, a, b)), color: each('vec3', () => lit(l)) })),
            pointLights: () => lights.point.map(l => ({
                position: each('vec3', f => a.setFromMatrixPosition(l.matrixWorld).applyMatrix4(f.camera.matrixWorldInverse)), color: each('vec3', () => lit(l)),
                distance: each('float', () => l.distance), decay: each('float', () => l.decay)
            })),
            spotLights: () => lights.spot.map(l => ({
                position: each('vec3', f => a.setFromMatrixPosition(l.matrixWorld).applyMatrix4(f.camera.matrixWorldInverse)), direction: each('vec3', f => aim(l, f.camera, a, b)),
                color: each('vec3', () => lit(l)), distance: each('float', () => l.distance), decay: each('float', () => l.decay),
                coneCos: each('float', () => Math.cos(l.angle)), penumbraCos: each('float', () => Math.cos(l.angle * (1 - l.penumbra)))
            })),
            hemisphereLights: () => lights.hemi.map(l => ({
                direction: each('vec3', f => inView(a.setFromMatrixPosition(l.matrixWorld), f.camera)), skyColor: each('vec3', () => lit(l)),
                groundColor: each('vec3', () => c.copy(l.groundColor).multiplyScalar(l.intensity))
            })),
            directionalLightShadows: () => lights.dir.filter(l => l.castShadow).map(l => ({
                shadowIntensity: each('float', () => l.shadow.intensity), shadowBias: each('float', () => l.shadow.bias), shadowNormalBias: each('float', () => l.shadow.normalBias),
                shadowRadius: each('float', () => l.shadow.radius), shadowMapSize: each('vec2', () => l.shadow.mapSize)
            })),
            directionalShadowMatrix: () => lights.dir.filter(l => l.castShadow).map(l => each('mat4', () => l.shadow.matrix)),
            directionalShadowMap: () => lights.dir.filter(l => l.castShadow).map((light, index) => ({ light, index }))
        };
    }

    // The values three's WebGL renderer reads from the material itself, by their names in the text
    const matrixOf = map => frame => { const t = frame.material[map]; if (t.matrixAutoUpdate) t.updateMatrix(); return t.matrix; };
    const FROM = {
        diffuse: m => m.color, opacity: m => m.opacity, alphaTest: m => m.alphaTest, roughness: m => m.roughness, metalness: m => m.metalness,
        emissive: (m, hold) => hold.copy(m.emissive).multiplyScalar(m.emissiveIntensity), specular: m => m.specular, shininess: m => Math.max(m.shininess, 1e-4),
        lightMapIntensity: m => m.lightMapIntensity, aoMapIntensity: m => m.aoMapIntensity, bumpScale: m => m.bumpScale * (m.side === THREE.BackSide ? -1 : 1),
        normalScale: (m, hold) => (m.side === THREE.BackSide ? hold.v.copy(m.normalScale).negate() : m.normalScale), displacementScale: m => m.displacementScale, displacementBias: m => m.displacementBias,
        reflectivity: m => m.reflectivity, refractionRatio: m => m.refractionRatio, ior: m => m.ior, rotation: m => m.rotation || 0,
        clearcoat: m => m.clearcoat, clearcoatRoughness: m => m.clearcoatRoughness,
        dashSize: m => m.dashSize, totalSize: m => m.dashSize + m.gapSize
    };

    const PREFIX_VERTEX = `
uniform mat4 modelMatrix; uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix; uniform mat4 viewMatrix; uniform mat3 normalMatrix;
uniform vec3 cameraPosition; uniform bool isOrthographic;
#ifdef USE_INSTANCING
attribute mat4 instanceMatrix;
#endif
#ifdef USE_INSTANCING_COLOR
attribute vec3 instanceColor;
#endif
#ifdef USE_SKINNING
attribute vec4 skinIndex; attribute vec4 skinWeight;
#endif
attribute vec3 position; attribute vec3 normal; attribute vec2 uv;
#ifdef USE_UV1
attribute vec2 uv1;
#endif
#if defined( USE_COLOR_ALPHA )
attribute vec4 color;
#elif defined( USE_COLOR )
attribute vec3 color;
#endif
`;
    // `canvas`: drawn straight to the screen, so the text tone maps the light and writes the screen's colours itself
    const prefixFragment = (canvas, tone) => `
uniform mat4 viewMatrix; uniform vec3 cameraPosition; uniform bool isOrthographic;
#include <colorspace_pars_fragment>
vec4 linearToOutputTexel( vec4 value ) { return ${canvas ? 'sRGBTransferOETF( value )' : 'value'}; }
float luminance( const in vec3 rgb ) { return dot( vec3( 0.2126729, 0.7151522, 0.0721750 ), rgb ); }
${tone ? `#define TONE_MAPPING\n#include <tonemapping_pars_fragment>\nvec3 toneMapping( vec3 color ) { return ${tone}( color ); }\n` : ''}`;
    const TONES = () => ({ [THREE.LinearToneMapping]: 'LinearToneMapping', [THREE.ReinhardToneMapping]: 'ReinhardToneMapping', [THREE.ACESFilmicToneMapping]: 'ACESFilmicToneMapping', [THREE.AgXToneMapping]: 'AgXToneMapping', [THREE.NeutralToneMapping]: 'NeutralToneMapping' });

    // The eye, one node of each for every material: two that read the same of it then share one buffer
    const _camera = _v(), once = make => { let node = null; return () => node || (node = make()); };
    const eyes = {
        projectionMatrix: once(() => uniform('mat4', f => f.camera.projectionMatrix, false)),
        viewMatrix: once(() => uniform('mat4', f => f.camera.matrixWorldInverse, false)),
        cameraPosition: once(() => uniform('vec3', f => _camera.setFromMatrixPosition(f.camera.matrixWorld), false)),
        // (the view from GpuStill's origin, which the meshes' places are sent from)
        nearView: once(() => uniform('mat4', f => _near.makeTranslation(GpuStill.origin.x, GpuStill.origin.y, GpuStill.origin.z).premultiply(f.camera.matrixWorldInverse), false)),
        viewTurn: once(() => uniform('mat3', f => _around.setFromMatrix4(f.camera.matrixWorldInverse), false))
    };
    const _near = new THREE.Matrix4(), _around = new THREE.Matrix3();
    // One node of each value held once for the whole game (GpuStill.EVERYWHERE)
    const everywhere = new Map();
    function worldwide(name, type, count) {
        const key = `${name} ${type} ${count || 0}`, value = () => GpuStill.holders.get(name).value;
        if (!everywhere.has(key)) {
            let node;
            if (count) {
                const T = THREE.TSL;
                node = T.uniformArray(Array.from({ length: count }, (_, i) => value()[i]), type).setGroup(T.renderGroup);
                node.onRenderUpdate(() => { node.array = value(); });
            } else node = uniform(type, value, false);
            everywhere.set(key, node);
        }
        return everywhere.get(key);
    }

    // A skinned mesh's bones (js/world/cyclists.js, js/pedals.js), worked out once a frame as three's WebGL renderer does
    const posed = new WeakMap();
    function bonesOf(object) {
        const read = ({ object: { skeleton } }) => {
            if (!skeleton.boneTexture) skeleton.computeBoneTexture();
            if (posed.get(skeleton) !== GpuStill.frame) { posed.set(skeleton, GpuStill.frame); skeleton.update(); }
            return skeleton.boneTexture;
        };
        const node = THREE.TSL.texture(read({ object }));
        node.mergeable = false;
        return node.onObjectUpdate(read);
    }

    // Each name the text declares, as a node
    function globals({ material, scene, renderer, lights, object, crowded, place, reads }) {
        const T = THREE.TSL, shared = new Map(), lightOf = lightNames(lights), hold = { c: new THREE.Color(), v: new THREE.Vector2() };
        // A value of the material's or the scene's, which GpuStill watches for all the draws that read it
        const watched = (type, read) => { reads.push(read); return uniform(type, read); };
        const picture = (node, read) => { reads.push(read); return node.onObjectUpdate(read); };
        const own = {
            // (the eye's part is worked out on the GPU: with it in, every mesh that stands still was sent again each frame)
            modelMatrix: () => uniform('mat4', f => f.object.matrixWorld), modelViewMatrix: () => eyes.nearView().mul(uniform('mat4', near)),
            normalMatrix: () => eyes.viewTurn().mul(uniform('mat3', f => _turn.getNormalMatrix(f.object.matrixWorld))), projectionMatrix: eyes.projectionMatrix,
            viewMatrix: eyes.viewMatrix, cameraPosition: eyes.cameraPosition,
            // (the table three's WebGL renderer gives its standard material: how much light a rough surface throws back)
            dfgLUT: () => T.texture(THREE.getDFGLUT()),
            isOrthographic: () => T.bool(false), receiveShadow: () => uniform('bool', f => f.object.receiveShadow === true),
            bindMatrix: () => uniform('mat4', f => f.object.bindMatrix), bindMatrixInverse: () => uniform('mat4', f => f.object.bindMatrixInverse), boneTexture: () => bonesOf(object),
            fadeOfObject: () => uniform('float', f => GpuStill.fadeOf(f.object)),
            fogColor: () => uniform('vec3', f => f.scene.fog.color, false), fogDensity: () => uniform('float', f => f.scene.fog.density, false),
            fogNear: () => uniform('float', f => f.scene.fog.near, false), fogFar: () => uniform('float', f => f.scene.fog.far, false),
            toneMappingExposure: () => uniform('float', () => renderer.toneMappingExposure, false),
            // (a direction of its own: without one three works out its own reflection, from nodes this material does not have)
            envMap: () => picture(T.cubeTexture(environment(material, scene), T.vec3(0, 1, 0)), f => environment(f.material, f.scene) || undefined),
            // (three's cube nodes mirror x themselves)
            envMapRotation: () => watched('mat3', f => _turn.setFromMatrix4(_m4.makeRotationFromEuler(f.material.envMap ? f.material.envMapRotation : f.scene.environmentRotation)).transpose()),
            envMapIntensity: () => watched('float', f => f.material.envMapIntensity * (f.material.envMap ? 1 : f.scene.environmentIntensity)),
            ...lightOf
        };
        const near = f => { _m4.copy(f.object.matrixWorld); const e = _m4.elements, o = GpuStill.origin; e[12] -= o.x; e[13] -= o.y; e[14] -= o.z; return _m4; };
        const _turn = new THREE.Matrix3(), _m4 = new THREE.Matrix4();
        const samplers = GlslNodes.SAMPLERS;
        const make = (g) => {
            const { name, type, count } = g;
            if (own[name]) return own[name]();
            if (GpuStill.EVERYWHERE.has(name)) return worldwide(name, type, count);
            if (material.isPointsMaterial && name === 'size') return uniform('float', f => f.material.size * renderer.getPixelRatio() * (typeof Graphics !== 'undefined' ? Graphics.drawnShare.value : 1));
            if (material.isPointsMaterial && name === 'scale') return uniform('float', () => renderer.getSize(_size).y / 2);
            if (material.isSpriteMaterial && name === 'center') return uniform('vec2', f => f.object.center);
            const value = frame => program(frame.material, renderer).shader.uniforms[name];
            const given = program(material, renderer).shader.uniforms[name];
            const built = !material.isShaderMaterial;
            if (samplers.has(type)) {
                const read = m => (built && MAPS.includes(name) ? m[name] : (program(m, renderer).shader.uniforms[name] || {}).value) || blankTexture(type);
                // (bound by its own name: three joins two pictures that start as one texture, and where both began blank the
                // second read the first's for good)
                const node = T.texture(standIn(read(material)));
                node.mergeable = false;
                return picture(node, f => read(f.material));
            }
            if (built && FROM[name]) return watched(type, f => FROM[name](f.material, name === 'normalScale' ? hold : hold.c));
            if (built && /Transform$/.test(name)) { const map = name === 'uvTransform' ? 'map' : name.replace(/Transform$/, ''); if (MAPS.includes(map)) return watched(type, matrixOf(map)); }
            if (count) {
                const node = T.uniformArray(Array.from({ length: count }, (_, i) => given.value[i]), type);
                reads.push(f => value(f).value);
                return node.onObjectUpdate(f => { node.array = value(f).value; });
            }
            if (!given) throw new Error(`GlslMaterials: ${material.type} "${material.name}" has no uniform ${name}`);
            return watched(type, f => (value(f) || given).value);
        };
        // (`global.stage`: a small varying is a plain variable among the vertices, and a part of a shared one in the fragments)
        const global = (kind, g) => {
            const key = `${kind} ${g.name} ${kind === 'varying' ? global.stage : ''}`;
            if (shared.has(key)) return shared.get(key);
            let node;
            if (kind === 'uniform') node = make(g);
            else if (kind === 'attribute') node = attribute(g.name, g.type, object, crowded);
            // (one the fragments never read goes no further)
            else if (global.stage === 'vertex' && !g.count && !place.named.has(g.name)) node = T.property(g.type, g.name);
            else if (kind === 'varying' && place.from.has(g.name)) node = place.from.get(g.name)(global('varying', { name: 'vViewPosition', type: 'vec3' }));
            else if (place.of.has(g.name)) { const { type, parts } = place.of.get(g.name); node = global.stage === 'vertex' ? T.property(type, g.name) : T[type](...parts.map(([at, part]) => T.varyingProperty('vec4', `vShared_${at}`)[part])); }
            else node = g.count ? Array.from({ length: g.count }, (_, i) => T.varyingProperty(g.type, `${g.name}_${i}`)) : T.varyingProperty(g.type, g.name);
            shared.set(key, node);
            return node;
        };
        global.stage = 'vertex';
        // The last act of the vertices: each shared value from the names in it
        global.send = () => {
            for (let i = 0; i < place.count; i++) {
                const parts = { x: 0, y: 0, z: 0, w: 0 };
                for (const [name, p] of place.of) p.parts.forEach(([at, part], c) => { if (at === i) parts[part] = p.type === 'float' ? T.property('float', name) : T.property(p.type, name)['xyz'[c]]; });
                T.varyingProperty('vec4', `vShared_${i}`).assign(T.vec4(parts.x, parts.y, parts.z, parts.w));
            }
        };
        return global;
    }

    // The two stages of a material as the texts the reader takes
    function texts(material, object, scene, renderer, lights, canvas) {
        const { shader } = program(material, renderer), casts = receives(material, object, renderer);
        const number = counts(lights, casts), names = Object.keys(number).sort((a, b) => b.length - a.length);
        const tone = canvas && material.toneMapped !== false ? TONES()[renderer.gameToneMapping] : null;
        const whole = text => { let t = include(text); for (const n of names) t = t.replaceAll(n, number[n]); return unroll(t); };
        const [d, e] = defines(material, object, scene, renderer);
        return { vertex: whole(PREFIX_VERTEX + shader.vertexShader), fragment: whole(prefixFragment(canvas, tone) + shader.fragmentShader), d, e };
    }

    const makeClass = () => class GlslMaterial extends THREE.NodeMaterial {
        constructor(source) { super(); this.source = source; }

        setup(builder) {
            const T = THREE.TSL, { source } = this, { object, scene, renderer } = builder;
            const lights = sorted(LIT.has(source.type) && builder.lightsNode ? builder.lightsNode.getLights() : []);
            const canvas = renderer.getRenderTarget() === null && renderer.gameOutput === THREE.SRGBColorSpace;
            const { vertex, fragment, d, e } = texts(source, object, scene, renderer, lights, canvas);
                        const calls = { getShadow: map => shadowOf(map.light, map.index).toFloat() };

            const first = GlslNodes.parse(vertex, d), second = GlslNodes.parse(fragment, e), { geometry } = object;
            const taken = first.globals.filter(g => g.k === 'declare' && g.quals.includes('attribute') && (geometry.attributes[g.name] || (object.isInstancedMesh && object[g.name]))).length;
            const place = places(first, second, vertex);
            const reads = [], global = globals({ material: source, scene, renderer, lights, object, crowded: taken > BUFFERS, place, reads });

            builder.addStack();
            const clip = T.vec4(0, 0, 0, 1).toVar('glPosition');
            const size = T.float(1).toVar('glPointSize');
            new GlslNodes.Scope({ names: { gl_Position: clip, gl_PointSize: size }, calls, global }).declare(first).run(first.functions.get('main')[0].body);
            if (object.isPointSquares) {
                const corner = T.attribute('pointCorner', 'vec2');
                T.varyingProperty('vec2', 'vPointCoord').assign(T.vec2(corner.x.add(0.5), T.float(0.5).sub(corner.y)));
                clip.xy.addAssign(corner.mul(size).mul(2).div(T.screenSize).mul(clip.w));
            }
            global.send();
            builder.context.clipSpace = clip;
            builder.stack.outputNode = clip;
            builder.addFlow('vertex', builder.removeStack());

            global.stage = 'fragment';
            builder.addStack();
            const out = T.vec4(0, 0, 0, 1).toVar('glFragColor');
            const names = {
                gl_FragColor: out, gl_FrontFacing: T.frontFacing,
                // (counted from the bottom, as GL does)
                gl_FragCoord: () => T.vec4(T.screenCoordinate.x, T.screenSize.y.sub(T.screenCoordinate.y), T.expression(`${builder.getFragCoord().replace(/\.xy$/, '')}.z`, 'float'), 1).toVar(),
                gl_PointCoord: () => T.varyingProperty('vec2', 'vPointCoord')
            };
            new GlslNodes.Scope({ names, calls, global }).declare(second).run(second.functions.get('main')[0].body);
            builder.stack.outputNode = out;
            builder.addFlow('fragment', builder.removeStack());
            builder.observer = GpuStill.observer(reads, renderer);
        }
    };

    // What a mesh casts its shadow with: its own depth material, or a plain one that keeps the holes of its map
    function depthOf(object, material) {
        let depth = object.customDepthMaterial;
        if (!depth) {
            depth = depths.get(material);
            if (!depth) depths.set(material, depth = new THREE.MeshDepthMaterial());
            const holes = material.alphaTest > 0;
            if (depth.map !== (holes ? material.map : null) || depth.alphaTest !== (holes ? material.alphaTest : 0)) { depth.map = holes ? material.map : null; depth.alphaTest = holes ? material.alphaTest : 0; depth.needsUpdate = true; }
        }
        const turned = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
        depth.side = material.shadowSide !== null ? material.shadowSide : turned[material.side];
        depth.allowOverride = false;
        return depth;
    }

    // WebGPU passes at most 16 values from the vertices to the fragments and packs none itself, as WebGL does: the small
    // ones share four-part values, the widest first. Each name's place: which value, and which of its parts
    const SIZE = { float: 1, vec2: 2, vec3: 3 };
    // The haze's place and the fog's depth are the place the light reads, turned round: worked out from it among the
    // fragments (the road, with its real textures, sent one value more than WebGPU passes). Only where the text sets
    // the three as three.js does
    const FROM_VIEW = {
        vHazeView: ['vHazeView = mvPosition.xyz;', view => view.negate()],
        vFogDepth: ['vFogDepth = - mvPosition.z;', view => view.z]
    };
    function places(first, second, vertex = '') {
        const crossing = tree => new Map(tree.globals.filter(g => g.k === 'declare' && !g.size && SIZE[g.type] && !g.quals.includes('flat') && (g.quals.includes('varying') || g.quals.includes('in') || g.quals.includes('out'))).map(g => [g.name, g.type]));
        // (only what the fragments' own functions name: the text declares more than it reads)
        const named = new Set();
        for (const list of second.functions.values()) for (const f of list) for (const n of GlslNodes.names(f.body)) named.add(n);
        const sent = crossing(first), read = crossing(second), left = [], out = new Map(), from = new Map();
        if (sent.has('vViewPosition') && read.has('vViewPosition') && vertex.includes('vViewPosition = - mvPosition.xyz;')) {
            for (const [name, [text, make]] of Object.entries(FROM_VIEW)) {
                if (!named.has(name) || !read.has(name) || !vertex.includes(text)) continue;
                from.set(name, make);
                named.delete(name);
                named.add('vViewPosition');
            }
        }
        for (const [name, type] of [...sent].filter(([n]) => read.has(n) && named.has(n)).sort((a, b) => SIZE[b[1]] - SIZE[a[1]])) {
            // (whole in the first with the room, or its parts spread over what is left, or a new one)
            let size = SIZE[type];
            const parts = [], take = (at, n) => { for (; n > 0; n--, size--) parts.push([at, 'xyzw'[4 - left[at]--]]); };
            const whole = left.findIndex(room => room >= size);
            if (whole >= 0) take(whole, size);
            else {
                if (left.reduce((a, b) => a + b, 0) < size) take(left.push(4) - 1, size);
                for (let at = 0; size > 0; at++) take(at, Math.min(size, left[at]));
            }
            out.set(name, { type, parts });
        }
        return { of: out, count: left.length, named, from };
    }

    // WebGPU takes at most 8 vertex buffers and the road's geometry has 15 attributes: those past the plain four are
    // copied into one interleaved buffer beside the geometry, whose own attributes stay as the game wrote them
    const BUFFERS = 8, PLAIN = new Set(['position', 'normal', 'uv', 'color']);
    const packs = new WeakMap();

    function packed(geometry) {
        const names = Object.keys(geometry.attributes).filter(n => !PLAIN.has(n) && !geometry.attributes[n].isInstancedBufferAttribute && !geometry.attributes[n].isInterleavedBufferAttribute);
        const from = names.map(n => geometry.attributes[n]), count = from[0].count;
        let pack = packs.get(geometry);
        const fresh = pack && pack.count === count && pack.names.join() === names.join();
        if (fresh && from.every((a, i) => a === pack.from[i] && a.version === pack.versions[i])) return pack;
        const stride = from.reduce((n, a) => n + a.itemSize, 0);
        // (a buffer of another size is a new one: the draws that hold the old one are made again)
        if (pack && !fresh) geometry.dispose();
        const buffer = fresh ? pack.buffer : new THREE.InterleavedBuffer(new Float32Array(count * stride), stride);
        const attributes = fresh ? pack.attributes : new Map();
        let offset = 0;
        from.forEach((a, k) => {
            const size = a.itemSize, { array } = buffer;
            for (let i = 0; i < count; i++) for (let c = 0; c < size; c++) array[i * stride + offset + c] = a.getComponent(i, c);
            if (!fresh) attributes.set(names[k], new THREE.InterleavedBufferAttribute(buffer, size, offset));
            offset += size;
        });
        if (fresh) buffer.needsUpdate = true;
        pack = { count, names, from, versions: from.map(a => a.version), buffer, attributes };
        packs.set(geometry, pack);
        return pack;
    }

    // A vertex's own value by its name in the text: nothing where the geometry has none of that name, as in GL
    function attribute(name, type, object, crowded) {
        const T = THREE.TSL, { geometry } = object;
        // (a colour written by a compute pass has four parts: a list of three is not packed there)
        if (name === 'instanceColor' && object.instanceColor.itemSize === 4) return T.referenceAttribute(name, 'vec4').xyz;
        if (/^instance(Matrix|Color)$/.test(name)) return T.referenceAttribute(name, type);
        const own = geometry.attributes[name];
        if (!own) return T[type](0);
        // (whole numbers in the geometry)
        if (name === 'skinIndex') return T.vec4(T.attribute(name, 'uvec4'));
        if (!crowded || PLAIN.has(name) || own.isInstancedBufferAttribute || own.isInterleavedBufferAttribute) return T.attribute(name, type);
        const node = T.referenceAttribute(name, type);
        node.getAttribute = object => packed(object.geometry).attributes.get(name);
        return node;
    }

    // WebGPU draws a point one pixel wide whatever its size: each is drawn as a square of its own instead, turned to the
    // screen, from the same arrays (one instance a point)
    const quads = new WeakMap();
    let square = null;
    function squares(points) {
        const { geometry } = points, { attributes, drawRange } = geometry;
        let quad = quads.get(points);
        const same = quad && quad.from === geometry && Object.keys(attributes).every(n => quad.shared.has(attributes[n])) && quad.shared.size === Object.keys(attributes).length;
        if (!same) {
            if (quad) quad.mesh.geometry.dispose();
            if (!square) square = { corner: new THREE.Float32BufferAttribute([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5], 2), index: new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1) };
            const own = new THREE.InstancedBufferGeometry(), shared = new Map();
            own.setIndex(square.index);
            own.setAttribute('pointCorner', square.corner);
            for (const name of Object.keys(attributes)) {
                const a = attributes[name], b = new THREE.InstancedBufferAttribute(a.array, a.itemSize, a.normalized);
                b.setUsage(a.usage);
                own.setAttribute(name, b);
                shared.set(a, b);
            }
            const mesh = new THREE.Mesh(own, points.material);
            mesh.isPointSquares = true;
            mesh.matrixAutoUpdate = false;
            quad = { from: geometry, shared, mesh };
            quads.set(points, quad);
        }
        for (const [a, b] of quad.shared) if (a.version !== b.version) { b.version = a.version; b.updateRanges = a.updateRanges.slice(); a.clearUpdateRanges(); }
        const { mesh } = quad, all = attributes.position.count;
        if (drawRange.start) throw new Error('GlslMaterials: points drawn from a start past the first');
        mesh.geometry.instanceCount = Math.min(all, drawRange.count);
        mesh.matrixWorld = points.matrixWorld;
        mesh.receiveShadow = false;
        return mesh;
    }

    // An effect that reads a target's depth is built for that depth's samples, which the quality ladder changes
    // (Graphics.setQuality): built again when they do. Unbuilt, the whole picture went black
    const depthSamples = new WeakMap();
    function followDepth(material) {
        let count = '';
        for (const { value } of Object.values(material.uniforms)) if (value && value.isDepthTexture) count += `${value.renderTarget ? value.renderTarget.samples : 0},`;
        const was = depthSamples.get(material);
        if (was === count || (was === undefined && !count)) return;
        if (was === undefined) {
            const { customProgramCacheKey } = material;
            material.customProgramCacheKey = function () { return `${customProgramCacheKey.call(this)} depth ${depthSamples.get(this)}`; };
        }
        depthSamples.set(material, count);
        material.needsUpdate = true;
    }

    // Two materials of one shader text with other defines are two shaders. This renderer's key leaves the defines out, and
    // the occlusion's high level was drawn with its low level's shader
    const keyed = new WeakSet();
    function keyDefines(material) {
        if (keyed.has(material)) return;
        keyed.add(material);
        const { customProgramCacheKey } = material;
        material.customProgramCacheKey = function () { return `${customProgramCacheKey.call(this)} ${JSON.stringify(this.defines)}`; };
    }

    // Gives a WebGPU renderer the game's materials
    function install(renderer) {
        const GlslMaterial = makeClass();
        renderer.library.fromMaterial = material => (material.isNodeMaterial ? material : new GlslMaterial(material));
        const { renderObject } = renderer;
        renderer.renderObject = function (object, scene, camera, geometry, material, ...rest) {
            // (this renderer calls the object's own and leaves the material's out)
            material.onBeforeRender(renderer, scene, camera, geometry, object, rest[0]);
            if (material.isShaderMaterial) {
                if (material.defines && Object.keys(material.defines).length) keyDefines(material);
                followDepth(material);
            }
            if (object.isPoints) {
                object.onBeforeRender(renderer, scene, camera, geometry, material, rest[0]);
                object = squares(object);
                ({ geometry } = object);
            }
            if (packs.has(geometry)) packed(geometry);
            const over = scene.overrideMaterial, shadow = !!over && over.isShadowPassMaterial === true && !material.isNodeMaterial;
            return renderObject.call(this, object, scene, camera, geometry, shadow ? depthOf(object, material) : material, ...rest);
        };
    }

    return { install, program, texts, sorted, places, packed };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = { GlslMaterials };
