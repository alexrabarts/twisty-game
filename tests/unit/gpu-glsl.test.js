// The reader that turns the game's GLSL into nodes for WebGPU (js/gpu/glsl.js, js/gpu/materials.js): what it must read,
// what it must refuse, and how the values between the two stages are shared out. The drawing itself needs a graphics card.
import { loadScript } from '../helpers/load-game.js';

const cut = text => text.replace(/if \(typeof module[\s\S]*$/, '');
const { THREE, GlslNodes, GlslMaterials } = new Function('self', `${loadScript('vendor/three-gpu.js')}\n${cut(loadScript('gpu/glsl.js'))}\n${cut(loadScript('gpu/still.js'))}\n${cut(loadScript('gpu/materials.js'))}\nreturn { THREE, GlslNodes, GlslMaterials };`)(globalThis);
const { parse } = GlslNodes;
const main = (text, defines = {}) => parse(text, defines).functions.get('main')[0].body;

const renderer = { shadowMap: { enabled: true }, gameToneMapping: THREE.NoToneMapping };
const lights = () => {
    const sun = new THREE.DirectionalLight();
    sun.castShadow = true;
    return GlslMaterials.sorted([new THREE.HemisphereLight(), new THREE.DirectionalLight(), sun]);
};
const mesh = material => { const o = new THREE.Mesh(new THREE.BoxGeometry(), material); o.receiveShadow = true; return o; };
const texts = material => GlslMaterials.texts(material, mesh(material), new THREE.Scene(), renderer, lights(), false);

describe('the GLSL reader', () => {
    test('reads declarations, calls and order of work', () => {
        const tree = parse('uniform float uA; varying vec3 vB;\nvoid main() { float x = uA + 2.0 * 3.0; if ( x > 1.0 ) x -= vB.y; else discard; }');
        expect(tree.globals.map(g => [g.name, g.type])).toEqual([['uA', 'float'], ['vB', 'vec3']]);
        const body = tree.functions.get('main')[0].body;
        expect(body[0]).toMatchObject({ k: 'declare', name: 'x', type: 'float' });
        expect(body[0].value).toMatchObject({ k: 'binary', op: '+', b: { k: 'binary', op: '*' } });
        expect(body[1].k).toBe('if');
        expect(body[1].no[0].k).toBe('discard');
    });

    test('takes the branch its defines choose, and writes macros out', () => {
        const text = '#define TWICE( x ) ( x * 2.0 )\nvoid main() {\n#if defined( FAST ) && STEPS > 4\nfloat a = TWICE( 1.0 );\n#else\nfloat b = 0.0;\n#endif\n}';
        expect(main(text, { FAST: '', STEPS: '8' })[0].name).toBe('a');
        expect(main(text, { FAST: '', STEPS: '2' })[0].name).toBe('b');
        expect(main(text, { FAST: '', STEPS: '8' })[0].value).toMatchObject({ k: 'binary', op: '*' });
    });

    // WGSL answers `a != b` of two vectors part by part, and an `if` takes one answer: a material that asked it drew black
    test('the game\'s shaders ask no `if` of two whole vectors', () => {
        const asks = ['world/landshade.js', 'world/groundtex.js', 'world/groundcover.js', 'world/roadside.js', 'world/streams.js', 'gpu/grass.js', 'world/leaves.js'].flatMap(file => loadScript(file).split('\n').filter(line => /\bif \(.*[!=]= ?[iu]?vec[234]\(/.test(line)).map(line => `${file}: ${line.trim()}`));
        expect(asks).toEqual([]);
    });

    test('refuses text it cannot read, with the line', () => {
        expect(() => parse('void main() {\n  float x = ;\n}')).toThrow(/GLSL: .*line 2/);
    });

    test('reads arrays: written out, copied, and the text\'s own, which are made once before the first statement', () => {
        const text = `const vec3 means[2] = vec3[2](vec3(1.0), vec3(2.0));
mat2 turns[3];
void set(int n) { turns[n] = mat2(1.0); }
void main() {
    vec3 own[2] = means;
    for (int i = 0; i < 3; i++) set(i);
    if (own[1].x > 1.0) own[0] = means[1];
    vec2 at = turns[2] * own[0].xy;
}`;
        const tree = parse(text), body = tree.functions.get('main')[0].body;
        expect(tree.globals[0]).toMatchObject({ name: 'means', size: { value: 2 }, value: { k: 'array', type: 'vec3' } });
        const scope = new GlslNodes.Scope({}).declare(tree);
        expect(scope.arrays).toEqual(['turns']);
        // (with a stack in force, as in a material's setup)
        const { TSL } = THREE, stack = TSL.stack(), before = TSL.getCurrentStack();
        TSL.setCurrentStack(stack);
        try { scope.run(body); } finally { TSL.setCurrentStack(before); }
        expect(scope.names.get('turns').node.count).toBe(3);
        expect(scope.names.get('own').node.count).toBe(2);
        const place = name => stack.nodes.indexOf(scope.names.get(name));
        expect(place('turns')).toBeGreaterThan(-1);
        expect(place('turns')).toBeLessThan(place('own'));
        expect(scope.typeOf({ k: 'index', of: { k: 'name', name: 'own' }, index: { k: 'number', value: 0 } })).toBe('vec3');
        expect(scope.arrays).toEqual([]);
    });

    test.each(['MeshBasicMaterial', 'MeshLambertMaterial', 'MeshPhongMaterial', 'MeshStandardMaterial', 'MeshPhysicalMaterial', 'MeshDepthMaterial', 'LineBasicMaterial', 'PointsMaterial', 'SpriteMaterial'])('reads the whole of three\'s %s', type => {
        const { vertex, fragment, d, e } = texts(new THREE[type]());
        expect(parse(vertex, d).functions.has('main')).toBe(true);
        expect(parse(fragment, e).functions.has('main')).toBe(true);
    });
});

describe('the materials', () => {
    test('the game\'s changes to a shader are in the text that is read', () => {
        const material = new THREE.MeshLambertMaterial();
        material.onBeforeCompile = shader => { shader.uniforms.uMine = { value: 1 }; shader.fragmentShader = `uniform float uMine;\n${shader.fragmentShader}`; };
        expect(texts(material).fragment).toContain('uniform float uMine;');
        expect(GlslMaterials.program(material, renderer).shader.uniforms.uMine.value).toBe(1);
    });

    test('a light that casts a shadow comes first, as three\'s text counts them', () => {
        expect(lights().dir.map(l => l.castShadow)).toEqual([true, false]);
        expect(texts(new THREE.MeshLambertMaterial()).fragment).not.toMatch(/NUM_DIR_LIGHTS|unroll_loop/);
    });

    test('the haze and the fog are worked out from the view, where the text sets all three as three.js does', () => {
        const head = 'varying vec3 vViewPosition; varying vec3 vHazeView; varying float vFogDepth;';
        const read = parse(`${head}\nvoid main() { gl_FragColor = vec4(vHazeView, vFogDepth); }`);
        const body = 'vViewPosition = - mvPosition.xyz; vHazeView = mvPosition.xyz; vFogDepth = - mvPosition.z;';
        const send = text => `${head}\nvoid main() { vec4 mvPosition = vec4(1.0); ${text} gl_Position = mvPosition; }`;
        const packed = GlslMaterials.places(parse(send(body)), read, send(body));
        expect([...packed.of.keys()]).toEqual(['vViewPosition']);
        expect([...packed.from.keys()]).toEqual(['vHazeView', 'vFogDepth']);
        const moved = body.replace('vHazeView = mvPosition.xyz', 'vHazeView = mvPosition.xyz * 2.0');
        expect([...GlslMaterials.places(parse(send(moved)), read, send(moved)).of.keys()]).toContain('vHazeView');
    });

    test('the small values between the stages share four-part ones, each part once, and none unread', () => {
        const list = ['vec3 a', 'vec3 b', 'vec3 c', 'vec2 d', 'vec2 e', 'float f', 'vec2 unread', 'vec4 whole'];
        const head = list.map(v => `varying ${v};`).join('\n');
        const { of, count } = GlslMaterials.places(parse(`${head}\nvoid main() {}`), parse(`${head}\nvoid main() { gl_FragColor = whole + vec4( a + b + c, f ) + vec4( d, e ); }`));
        expect([...of.keys()].sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
        expect(count).toBe(4);
        const parts = [...of.values()].flatMap(p => p.parts.map(q => q.join('')));
        expect(new Set(parts).size).toBe(parts.length);
        expect(of.get('a').parts).toHaveLength(3);
    });

    test('a geometry\'s many attributes go into one buffer, written again when the game writes them', () => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 1], 3));
        geometry.setAttribute('mark', new THREE.Uint8BufferAttribute([255, 0, 0, 255], 2, true));
        geometry.setAttribute('kind', new THREE.Float32BufferAttribute([3, 4], 1));
        const pack = GlslMaterials.packed(geometry);
        expect([...pack.attributes.keys()]).toEqual(['mark', 'kind']);
        expect(Array.from(pack.buffer.array)).toEqual([1, 0, 3, 0, 1, 4]);
        expect(GlslMaterials.packed(geometry)).toBe(pack);
        geometry.attributes.kind.array[0] = 7;
        geometry.attributes.kind.needsUpdate = true;
        const again = GlslMaterials.packed(geometry);
        expect(again.buffer).toBe(pack.buffer);
        expect(again.buffer.array[2]).toBe(7);
        expect(again.buffer.version).toBe(1);
    });
});
