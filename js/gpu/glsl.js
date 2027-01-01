// GlslNodes: reads the GLSL the game's materials are written in and builds three's shader nodes (TSL) from it, so one
// source draws on both renderers: WebGLRenderer compiles the text itself, WebGPURenderer takes the nodes and writes
// WGSL. It reads the part of GLSL the game uses: declarations, functions, if, for, return, discard, swizzles, and the
// preprocessor's conditions and plain defines. What it does not know it throws on, by line: a shader half read would be
// a wrong picture that no test sees.
//
//   GlslNodes.parse(text, defines)      the syntax tree, with `#include <x>` kept as a statement of its own
//   new GlslNodes.Scope({ ... })        what the names in it stand for: uniforms, varyings, attributes and the locals
//                                       of three's own chunks (diffuseColor, normal, transformed)
//   scope.declare(tree)                 its globals and functions
//   scope.run(statements)               its statements, into the node stack in force (inside a Fn or a material's setup)
//
// Each name in the text becomes a variable, a function that reads only its parameters a function of the shader, and any
// other is written out where it is called.

const GlslNodes = (() => {
    const TYPES = new Set(['void', 'bool', 'int', 'uint', 'float', 'vec2', 'vec3', 'vec4', 'ivec2', 'ivec3', 'ivec4', 'uvec2', 'uvec3', 'uvec4', 'bvec2', 'bvec3', 'bvec4', 'mat2', 'mat3', 'mat4',
        'sampler2D', 'sampler2DArray', 'samplerCube', 'sampler3D', 'sampler2DShadow', 'samplerCubeShadow']);
    const SAMPLERS = new Set([...TYPES].filter(t => t.startsWith('sampler')));
    const QUALIFIERS = new Set(['const', 'in', 'out', 'inout', 'uniform', 'varying', 'attribute', 'highp', 'mediump', 'lowp', 'flat', 'precise']);
    const BINARY = [['||'], ['^^'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
    const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=']);

    const fail = (message, token) => { throw new Error(`GLSL: ${message}${token ? ` at line ${token.line}: "${token.text}"` : ''}`); };

    // Conditions, plain defines and comments, resolved to plain text (its lines kept, so an error names the right one)
    function preprocess(text, given = {}) {
        const defines = new Map(Object.entries(given).filter(([, v]) => v !== false && v !== undefined && v !== null).map(([k, v]) => [k, v === true ? '1' : String(v)]));
        const lines = text.replace(/\/\*[\s\S]*?\*\//g, c => c.replace(/[^\n]/g, ' ')).replace(/\/\/[^\n]*/g, '').split('\n');
        const macros = new Map();
        const expand = line => {
            for (let i = 0; i < 12; i++) {
                const next = apply(line.replace(/\b[A-Za-z_]\w*\b/g, w => (defines.has(w) ? defines.get(w) : w)), macros);
                if (next === line) break;
                line = next;
            }
            return line;
        };
        const has = name => defines.has(name) || macros.has(name);
        const test = condition => {
            const known = condition.replace(/defined\s*\(\s*(\w+)\s*\)|defined\s+(\w+)/g, (_, a, b) => (has(a || b) ? '1' : '0'));
            const plain = expand(known).replace(/\b[A-Za-z_]\w*\b/g, '0');
            if (!/^[\d\s.()!&|<>=+\-*/%]*$/.test(plain)) throw new Error(`GLSL: a condition it cannot read: #if ${condition}`);
            return !!Function(`return (${plain || 0});`)();
        };
        const stack = [];
        const on = () => stack.every(s => s.on);
        const out = lines.map(line => {
            const m = line.match(/^\s*#\s*(\w+)\s*(.*)$/);
            if (!m) return on() ? expand(line) : '';
            const [, word, rest] = m;
            if (word === 'ifdef') { const yes = has(rest.trim()); stack.push({ on: yes, was: yes }); }
            else if (word === 'ifndef') { const yes = !has(rest.trim()); stack.push({ on: yes, was: yes }); }
            else if (word === 'if') { const yes = on() && test(rest); stack.push({ on: yes, was: yes }); }
            else if (word === 'elif') { const s = stack[stack.length - 1]; s.on = false; const yes = !s.was && on() === false && stack.slice(0, -1).every(x => x.on) && test(rest); s.on = yes; s.was = s.was || yes; }
            else if (word === 'else') { const s = stack[stack.length - 1]; s.on = !s.was; s.was = true; }
            else if (word === 'endif') stack.pop();
            else if (!on()) return '';
            else if (word === 'include') return `__include__ ${rest.replace(/[<>\s]/g, '')} ;`;
            else if (word === 'define') {
                const d = rest.match(/^(\w+)(\()?\s*(.*)$/);
                if (d[2]) {
                    const m = rest.match(/^\w+\(([^)]*)\)\s*(.*)$/);
                    macros.set(d[1], { params: m[1].split(',').map(x => x.trim()), body: m[2].trim() });
                } else defines.set(d[1], d[3].trim());
            } else if (word === 'undef') { defines.delete(rest.trim()); macros.delete(rest.trim()); }
            else if (!['extension', 'version', 'pragma', 'line'].includes(word)) throw new Error(`GLSL: #${word}`);
            return '';
        });
        if (stack.length) throw new Error('GLSL: a condition with no #endif');
        return out.join('\n');
    }

    // A line's calls of the macros with parameters, written out
    function apply(line, macros) {
        for (const [name, { params, body }] of macros) {
            for (let from = 0; ;) {
                const at = line.slice(from).search(new RegExp(`\\b${name}\\s*\\(`));
                if (at < 0) break;
                const start = from + at, open = line.indexOf('(', start);
                const args = [''];
                let depth = 1, i = open + 1;
                for (; i < line.length && depth > 0; i++) {
                    const c = line[i];
                    if (c === '(' || c === '[') depth++;
                    if (c === ')' || c === ']') depth--;
                    if (depth === 0) break;
                    if (c === ',' && depth === 1) args.push(''); else args[args.length - 1] += c;
                }
                if (depth > 0) throw new Error(`GLSL: ${name}( does not end on its line`);
                const text = params.reduce((t, p, n) => t.replace(new RegExp(`\\b${p}\\b`, 'g'), () => args[n].trim()), body);
                line = `${line.slice(0, start)}(${text})${line.slice(i + 1)}`;
                from = start;
            }
        }
        return line;
    }

    function tokenize(text) {
        const tokens = [];
        const read = /\s+|(\d+\.\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?|\d+[eE][-+]?\d+|\d+)([fuFU]?)|([A-Za-z_]\w*)|(<<=|>>=|\+\+|--|<<|>>|\+=|-=|\*=|\/=|<=|>=|==|!=|&&|\|\||\^\^|[-+*/%<>=!&|^~?:;,.(){}[\]])/y;
        let line = 1;
        while (read.lastIndex < text.length) {
            const from = read.lastIndex, m = read.exec(text);
            if (!m) throw new Error(`GLSL: a character it cannot read at line ${line}: "${text.slice(from, from + 20)}"`);
            if (m[1] !== undefined) tokens.push({ kind: 'number', text: m[1], float: /[.eE]/.test(m[1]) || /[fF]/.test(m[2]), line });
            else if (m[3] !== undefined) tokens.push({ kind: 'name', text: m[3], line });
            else if (m[4] !== undefined) tokens.push({ kind: 'op', text: m[4], line });
            line += (m[0].match(/\n/g) || []).length;
        }
        return tokens;
    }

    function parse(text, defines) {
        const tokens = tokenize(preprocess(text, defines));
        let at = 0;
        const own = new Set(), known = t => TYPES.has(t) || own.has(t);
        const peek = (n = 0) => tokens[at + n] || { kind: 'end', text: '' };
        const is = (t, n = 0) => peek(n).text === t && peek(n).kind !== 'number';
        const take = t => { if (t !== undefined && !is(t)) fail(`"${t}" expected`, peek()); return tokens[at++]; };
        const maybe = t => (is(t) ? take() : null);

        const primary = () => {
            const t = take();
            if (!t) fail('the text ends in an expression');
            if (t.kind === 'number') return { k: 'number', value: Number(t.text), float: t.float };
            if (t.text === '(') { const e = expression(); take(')'); return e; }
            if (t.kind !== 'name') fail('a value expected', t);
            if (t.text === 'true' || t.text === 'false') return { k: 'bool', value: t.text === 'true' };
            const list = () => {
                const args = [];
                take('(');
                if (is('void') && is(')', 1)) take();
                while (!is(')')) { args.push(assignment()); if (!maybe(',')) break; }
                take(')');
                return args;
            };
            // (an array written out: `vec3[2](a, b)`)
            if (known(t.text) && is('[')) {
                take('[');
                if (!is(']')) expression();
                take(']');
                return { k: 'array', type: t.text, list: list(), line: t.line };
            }
            if (is('(')) return { k: 'call', name: t.text, args: list(), line: t.line };
            return { k: 'name', name: t.text, line: t.line };
        };
        const postfix = () => {
            let e = primary();
            for (;;) {
                if (maybe('.')) e = { k: 'member', of: e, name: take().text };
                else if (maybe('[')) { const index = expression(); take(']'); e = { k: 'index', of: e, index }; }
                else if (is('++') || is('--')) e = { k: 'step', of: e, by: take().text === '++' ? 1 : -1 };
                else return e;
            }
        };
        const unary = () => {
            if (is('-') || is('!') || is('+') || is('~')) { const op = take().text, of = unary(); return op === '+' ? of : { k: 'unary', op, of }; }
            if (is('++') || is('--')) { const by = take().text === '++' ? 1 : -1; return { k: 'step', of: unary(), by }; }
            return postfix();
        };
        const binary = level => {
            if (level === BINARY.length) return unary();
            let e = binary(level + 1);
            while (peek().kind === 'op' && BINARY[level].includes(peek().text)) { const op = take().text; e = { k: 'binary', op, a: e, b: binary(level + 1) }; }
            return e;
        };
        const ternary = () => {
            const c = binary(0);
            if (!maybe('?')) return c;
            const a = assignment(); take(':');
            return { k: 'ternary', c, a, b: assignment() };
        };
        const assignment = () => {
            const e = ternary();
            if (peek().kind === 'op' && ASSIGN.has(peek().text)) { const line = peek().line, op = take().text; return { k: 'assign', op, to: e, value: assignment(), line }; }
            return e;
        };
        const expression = () => {
            const e = assignment();
            if (!is(',')) return e;
            const list = [e];
            while (maybe(',')) list.push(assignment());
            return { k: 'list', list };
        };

        const block = () => { if (!maybe('{')) return [statement()].flat(); const list = []; while (!is('}')) list.push(...[statement()].flat()); take('}'); return list; };
        // A type and the names declared with it: one statement a name
        const declaration = () => {
            const quals = [];
            while (QUALIFIERS.has(peek().text)) quals.push(take().text);
            const type = take();
            if (!known(type.text)) fail('a type it does not know', type);
            const list = [];
            do {
                const name = take();
                let size = null, value = null;
                if (maybe('[')) { size = is(']') ? null : expression(); take(']'); }
                if (maybe('=')) value = assignment();
                list.push({ k: 'declare', quals, type: type.text, name: name.text, size, value, line: name.line });
            } while (maybe(','));
            take(';');
            return list;
        };
        const statement = () => {
            if (is('{')) return [{ k: 'block', body: block() }];
            if (maybe(';')) return [];
            const t = peek();
            if (t.text === '__include__') { take(); const name = take().text; take(';'); return { k: 'include', name }; }
            if (maybe('if')) { take('('); const c = expression(); take(')'); const yes = block(); return { k: 'if', c, yes, no: maybe('else') ? block() : [] }; }
            if (maybe('for')) {
                take('(');
                const init = is(';') ? (take(), []) : known(peek().text) || QUALIFIERS.has(peek().text) ? declaration() : (() => { const e = expression(); take(';'); return [{ k: 'expression', e }]; })();
                const c = is(';') ? { k: 'bool', value: true } : expression(); take(';');
                const step = is(')') ? null : expression(); take(')');
                return { k: 'for', init, c, step, body: block(), line: t.line };
            }
            if (maybe('return')) { const e = is(';') ? null : expression(); take(';'); return { k: 'return', e }; }
            for (const word of ['break', 'continue', 'discard']) if (maybe(word)) { take(';'); return { k: word }; }
            if (QUALIFIERS.has(t.text) || (known(t.text) && peek(1).kind === 'name')) return declaration();
            const e = expression(); take(';');
            return { k: 'expression', e };
        };

        const tree = { globals: [], functions: new Map(), structs: new Map() };
        while (at < tokens.length) {
            const t = peek();
            if (t.text === '__include__') { take(); tree.globals.push({ k: 'include', name: take().text }); take(';'); continue; }
            if (maybe(';')) continue;
            if (maybe('precision')) { while (!is(';')) take(); continue; }
            if (maybe('struct')) {
                const name = take().text, fields = [];
                own.add(name);
                take('{');
                while (!is('}')) fields.push(...declaration().map(d => ({ type: d.type, name: d.name })));
                take('}'); take(';');
                tree.structs.set(name, fields);
                continue;
            }
            let n = 0;
            while (QUALIFIERS.has(peek(n).text)) n++;
            if (peek(n + 1).kind === 'name' && is('(', n + 2)) {
                for (; n > 0; n--) take();
                const type = take().text, name = take().text, params = [];
                take('(');
                if (is('void')) take();
                while (!is(')')) {
                    const quals = [];
                    while (QUALIFIERS.has(peek().text)) quals.push(take().text);
                    const param = { quals, type: take().text, name: take().text };
                    if (maybe('[')) { param.size = expression(); take(']'); }
                    params.push(param);
                    if (!maybe(',')) break;
                }
                take(')');
                if (maybe(';')) continue;
                if (!is('{')) fail('a function with no body', peek());
                if (!tree.functions.has(name)) tree.functions.set(name, []);
                tree.functions.get(name).push({ name, type, params, body: block() });
            } else tree.globals.push(...declaration());
        }
        return tree;
    }

    const returns = list => list.some(s => s.k === 'return' || (s.k === 'if' && (returns(s.yes) || returns(s.no))) || ((s.k === 'block' || s.k === 'for') && returns(s.body)));
    // Every name a tree reads or calls
    const names = (node, out = new Set()) => {
        if (Array.isArray(node)) { for (const n of node) names(n, out); return out; }
        if (!node || typeof node !== 'object') return out;
        if (node.k === 'name' || node.k === 'call') out.add(node.name);
        for (const key in node) if (typeof node[key] === 'object') names(node[key], out);
        return out;
    };

    const SAME = ['radians', 'degrees', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'pow', 'exp', 'log', 'exp2', 'log2', 'sqrt', 'abs', 'sign', 'floor', 'ceil', 'round', 'trunc', 'fract', 'mod', 'min', 'max', 'clamp', 'mix', 'step', 'smoothstep',
        'length', 'distance', 'dot', 'cross', 'normalize', 'reflect', 'refract', 'transpose', 'inverse', 'all', 'any', 'dFdx', 'dFdy', 'fwidth'];
    const COMPARE = { lessThan: 'lessThan', greaterThan: 'greaterThan', lessThanEqual: 'lessThanEqual', greaterThanEqual: 'greaterThanEqual', equal: 'equal', notEqual: 'notEqual' };
    const OPERATE = { '+': 'add', '-': 'sub', '*': 'mul', '/': 'div', '%': 'mod', '==': 'equal', '!=': 'notEqual', '<': 'lessThan', '>': 'greaterThan', '<=': 'lessThanEqual', '>=': 'greaterThanEqual',
        '&&': 'and', '||': 'or', '^^': 'xor', '&': 'bitAnd', '|': 'bitOr', '^': 'bitXor', '<<': 'shiftLeft', '>>': 'shiftRight' };

    // What a call of three's own nodes gives back, for the choice between functions of one name
    const FIRST = new Set(['radians', 'degrees', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'pow', 'exp', 'log', 'exp2', 'log2', 'sqrt', 'inversesqrt', 'abs', 'sign', 'floor', 'ceil', 'round', 'trunc', 'fract', 'mod', 'min', 'max', 'clamp', 'mix',
        'normalize', 'cross', 'reflect', 'refract', 'faceforward', 'transpose', 'inverse', 'dFdx', 'dFdy', 'fwidth', 'saturate']);
    const SCALAR = new Set(['length', 'distance', 'dot']);

    class Scope {
        // `names`: name -> node, or a function that gives one the first time it is read; `calls`: functions given in
        // place of the text's own; `global`: gives the node of a declared uniform, varying or attribute
        constructor({ names = {}, calls = {}, global = null, parent = null } = {}) {
            this.names = new Map(Object.entries(names));
            this.types = new Map();
            this.parent = parent;
            this.root = parent ? parent.root : this;
            if (parent) return;
            Object.assign(this, { calls, global, functions: new Map(), structs: new Map(), built: new Map(), loops: 0, arrays: [] });
        }

        inner() { const s = new Scope({ parent: this }); s.step = this.step; return s; }

        find(name) {
            for (let s = this; s; s = s.parent) {
                if (!s.names.has(name)) continue;
                const value = s.names.get(name);
                if (typeof value !== 'function' || value.isNode) return value;
                const node = value();
                s.names.set(name, node);
                return node;
            }
            return undefined;
        }

        put(name, type, node) { this.names.set(name, node); this.types.set(name, type); return node; }

        declare(tree) {
            for (const [name, list] of tree.functions) if (name !== 'main') this.functions.set(name, list);
            for (const [name, fields] of tree.structs) this.structs.set(name, fields);
            for (const g of tree.globals) {
                if (g.k !== 'declare') continue;
                const kind = ['uniform', 'varying', 'attribute'].find(q => g.quals.includes(q)) || (g.quals.includes('in') || g.quals.includes('out') ? 'varying' : null);
                this.types.set(g.name, g.size ? `${g.type}[]` : g.type);
                if (this.names.has(g.name)) continue;
                const count = g.size ? this.count(g.size) : 0;
                if (kind) this.names.set(g.name, () => this.global(kind, { ...g, count }));
                else if (g.quals.includes('const') && !count) this.names.set(g.name, () => this.convert(g.type, this.value(g.value)));
                // (a constant array is its values, one by one: `index` makes a variable of it where a loop reads it)
                else if (g.quals.includes('const')) this.names.set(g.name, () => this.value(g.value));
                else if (count) { this.names.set(g.name, () => blank(g.type, count).toVar()); this.arrays.push(g.name); }
                else this.names.set(g.name, () => THREE.TSL.property(g.type, g.name));
            }
            return this;
        }

        convert(type, node) { return node && !node.isNode ? node : THREE.TSL[type](node); }

        // The type of an expression in GLSL's own terms, for a call with more than one function of its name
        typeOf(e) {
            switch (e.k) {
                case 'number': return e.float ? 'float' : 'int';
                case 'bool': return 'bool';
                case 'name': for (let s = this; s; s = s.parent) if (s.types.has(e.name)) return s.types.get(e.name); return 'float';
                case 'member': {
                    const of = this.typeOf(e.of), fields = this.root.structs.get(of);
                    if (fields) return (fields.find(f => f.name === e.name) || {}).type;
                    return e.name.length === 1 ? (/^i/.test(of) ? 'int' : 'float') : `${/^i/.test(of) ? 'i' : ''}vec${e.name.length}`;
                }
                case 'array': return `${e.type}[]`;
                case 'index': { const of = this.typeOf(e.of); if (of.endsWith('[]')) return of.slice(0, -2); return /^mat/.test(of) ? `vec${of[3]}` : /^i?vec/.test(of) ? 'float' : of; }
                case 'unary': return e.op === '!' ? 'bool' : this.typeOf(e.of);
                case 'binary': {
                    if (['==', '!=', '<', '>', '<=', '>=', '&&', '||', '^^'].includes(e.op)) return 'bool';
                    const a = this.typeOf(e.a), b = this.typeOf(e.b);
                    if (e.op === '*' && /^mat/.test(a) && /^vec/.test(b)) return b;
                    return /^(float|int)$/.test(a) ? b : a;
                }
                case 'ternary': return this.typeOf(e.a);
                case 'call':
                    if (this.root.functions.has(e.name)) return this.pick(e).type;
                    if (TYPES.has(e.name) || this.root.structs.has(e.name)) return e.name;
                    if (SCALAR.has(e.name)) return 'float';
                    if (FIRST.has(e.name)) return e.args.map(a => this.typeOf(a)).sort((a, b) => b.length - a.length || (a < b ? 1 : -1))[0] === 'float' ? 'float' : e.args.map(a => this.typeOf(a)).find(t => /vec|mat/.test(t)) || 'float';
                    return /^texture|^texel/.test(e.name) ? 'vec4' : 'float';
                case 'assign': return this.typeOf(e.to);
                case 'step': return this.typeOf(e.of);
                default: return 'float';
            }
        }

        // The function a call means, of those of its name
        pick(e) {
            const list = this.root.functions.get(e.name).filter(f => f.params.length === e.args.length);
            if (!list.length) fail(`no function takes ${e.args.length} values`, { line: e.line, text: e.name });
            if (list.length === 1) return list[0];
            const types = e.args.map(a => this.typeOf(a));
            const fit = f => f.params.reduce((n, p, i) => n + (p.type === types[i] ? 2 : p.type === 'float' && types[i] === 'int' ? 1 : 0), 0);
            return list.reduce((a, b) => (fit(b) > fit(a) ? b : a));
        }

        value(e) {
            const T = THREE.TSL;
            switch (e.k) {
                case 'number': return e.float ? T.float(e.value) : T.int(e.value);
                case 'bool': return T.bool(e.value);
                case 'name': {
                    const node = this.find(e.name);
                    if (node === undefined) fail('a name that stands for nothing here', { line: e.line, text: e.name });
                    return node;
                }
                case 'member': {
                    const of = this.value(e.of);
                    if (!of.isNode) { if (!(e.name in of)) fail(`no member "${e.name}"`); return of[e.name]; }
                    return of[e.name.replace(/[rs]/g, 'x').replace(/[gt]/g, 'y').replace(/[bp]/g, 'z').replace(/[aq]/g, 'w')];
                }
                case 'index': {
                    const of = this.value(e.of), n = this.count(e.index);
                    if (!Array.isArray(of)) return of.element(Number.isFinite(n) ? T.int(n) : this.value(e.index));
                    if (!Number.isFinite(n) && of.length && of.every(x => x && x.isNode)) return T.array(of).toVar().element(this.value(e.index));
                    if (!Number.isFinite(n)) fail('an index that is not a constant');
                    return of[n];
                }
                case 'unary': {
                    if (e.op === '-' && e.of.k === 'number') return e.of.float ? T.float(-e.of.value) : T.int(-e.of.value);
                    const of = this.value(e.of);
                    return e.op === '-' ? of.negate() : e.op === '!' ? of.not() : of.bitNot();
                }
                case 'binary': {
                    let a = this.value(e.a), b = this.value(e.b);
                    // (a whole number written among floats: GLSL ES has none of these, but a macro may write one)
                    if (e.a.k === 'number' && !e.a.float && this.typeOf(e.b) !== 'int') a = T.float(e.a.value);
                    if (e.b.k === 'number' && !e.b.float && !/^(int|uint|ivec.)$/.test(this.typeOf(e.a))) b = T.float(e.b.value);
                    return a[OPERATE[e.op]](b);
                }
                case 'ternary': return T.select(this.value(e.c), this.value(e.a), this.value(e.b));
                case 'call': return this.call(e);
                case 'assign': case 'step': return this.set(e);
                case 'array': return e.list.map(x => this.convert(e.type, this.value(x)));
                case 'list': return e.list.map(x => this.value(x)).pop();
                default: return fail(`an expression it does not know: ${e.k}`);
            }
        }

        set(e) {
            const to = this.value(e.k === 'step' ? e.of : e.to);
            if (e.k === 'step') { to.addAssign(/^(int|uint)$/.test(this.typeOf(e.of)) ? THREE.TSL.int(e.by) : THREE.TSL.float(e.by)); return to; }
            const value = this.value(e.value);
            if (!to.isNode) { for (const { name } of this.root.structs.get(this.typeOf(e.to))) to[name].assign(value[name]); return to; }
            to[{ '=': 'assign', '+=': 'addAssign', '-=': 'subAssign', '*=': 'mulAssign', '/=': 'divAssign' }[e.op]](value);
            return to;
        }

        // A struct's value: a plain object of nodes, each a variable of its own (copied from `from`, or zero)
        record(type, from = null) {
            const T = THREE.TSL, out = {};
            for (const f of this.root.structs.get(type)) {
                if (this.root.structs.has(f.type)) out[f.name] = this.record(f.type, from && from[f.name]);
                else out[f.name] = (from ? T[f.type](from[f.name]) : T[f.type]()).toVar();
            }
            return out;
        }

        call(e) {
            const T = THREE.TSL, { name } = e, { calls, functions, structs } = this.root;
            const args = () => e.args.map(a => this.value(a));
            if (calls[name]) return calls[name](...args());
            if (functions.has(name)) return this.own(this.pick(e), e.args);
            if (structs.has(name)) { const list = args(); return Object.fromEntries(structs.get(name).map((f, i) => [f.name, this.convert(f.type, list[i])])); }
            // (a matrix of one number: that number down its diagonal)
            if (/^mat[234]$/.test(name) && e.args.length === 1 && /^(float|int)$/.test(this.typeOf(e.args[0]))) {
                const n = Number(name[3]), x = T.float(this.value(e.args[0]));
                return T[name](...Array.from({ length: n * n }, (_, i) => (i % (n + 1) ? T.float(0) : x)));
            }
            if (TYPES.has(name)) return T[name](...args());
            if (SAME.includes(name)) return T[name](...args());
            if (COMPARE[name]) { const [a, b] = args(); return a[COMPARE[name]](b); }
            // (a picture the game drew itself has its first row at the top here, and at the bottom in GL)
            const drawn = map => !!map.value && (map.value.isRenderTargetTexture || map.value.isDepthTexture) && !map.value.isCubeTexture;
            const layered = (map, uv) => (map.value && (map.value.isDataArrayTexture || map.value.isArrayTexture) ? map.sample(uv.xy).depth(T.int(uv.z.round())) : map.sample(drawn(map) ? T.vec2(uv.x, uv.y.oneMinus()) : uv));
            switch (name) {
                case 'modf': { const [x, whole] = args(), all = x.toVar(); whole.assign(T.trunc(all)); return all.sub(whole); }
                case 'inversesqrt': return T.inverseSqrt(...args());
                case 'faceforward': return T.faceForward(...args());
                case 'not': return args()[0].not();
                case 'saturate': return T.clamp(args()[0], 0, 1);
                case 'texture2D': case 'texture': case 'textureCube': {
                    const [map, uv, bias] = args();
                    // (a shadow's map, `uv` with the depth to hold against it: 1 where the light comes through)
                    if (map.value && map.value.isDepthTexture && map.value.compareFunction) {
                        const size = T.vec2(T.textureSize(map, T.int(0))), texel = T.ivec2(T.clamp(T.vec2(uv.x, uv.y.oneMinus()).mul(size), T.vec2(0), size.sub(1)));
                        return T.select(uv.z.lessThanEqual(map.load(texel).r), T.float(1), T.float(0));
                    }
                    const node = layered(map, uv); return bias ? node.bias(bias) : node;
                }
                case 'texture2DLodEXT': case 'textureLod': { const [map, uv, lod] = args(); return layered(map, uv).level(lod); }
                case 'texture2DGradEXT': case 'textureGrad': { const [map, uv, dx, dy] = args(); return layered(map, uv).grad(dx, dy); }
                case 'textureSize': { const [map, lod] = args(); return T.textureSize(map, lod); }
                case 'texelFetch': { const [map, at] = args(); return map.load(drawn(map) ? T.ivec2(at.x, T.int(T.textureSize(map, T.int(0)).y).sub(1).sub(at.y)) : at); }
                default: return fail('a function it does not know', { line: e.line, text: name });
            }
        }

        // Whether a function reads nothing but its parameters, constants and other such functions: it can be a function
        // of the shader. Any other is written out where it is called, among the stage's own values
        plain(fn) {
            if (fn.plain === undefined) {
                fn.plain = false;
                const own = new Set(fn.params.map(p => p.name)), root = this.root;
                const collect = list => list.forEach(s => { if (s.k === 'declare') { own.add(s.name); if (root.structs.has(s.type)) own.add('struct '); } if (s.init) collect(s.init); if (s.yes) { collect(s.yes); collect(s.no); } if (s.body) collect(s.body); });
                collect(fn.body);
                fn.plain = fn.type !== 'void' && !own.has('struct ') && !root.structs.has(fn.type) &&
                    fn.params.every(p => !SAMPLERS.has(p.type) && !root.structs.has(p.type) && !p.quals.includes('out') && !p.quals.includes('inout')) &&
                    [...names(fn.body)].every(n => own.has(n) || (root.functions.has(n) ? !root.calls[n] && root.functions.get(n).every(f => f === fn || this.plain(f)) : !root.names.has(n) && !root.calls[n] && !/^(dF|fwidth|gl_)/.test(n)));
            }
            return fn.plain;
        }

        own(fn, args) {
            const T = THREE.TSL, { root } = this;
            if (this.plain(fn)) {
                if (!root.built.has(fn)) {
                    const id = `${fn.name}_${root.built.size}`;
                    const layout = { name: id, type: fn.type, inputs: fn.params.map(p => ({ name: `${p.name}_in`, type: p.type })) };
                    root.built.set(fn, T.Fn(inputs => {
                        const scope = root.inner(), written = assigned(fn.body);
                        for (const p of fn.params) { const given = inputs[`${p.name}_in`]; scope.put(p.name, p.type, written.has(p.name) ? T[p.type](given).toVar() : given); }
                        return scope.result(fn);
                    }).setLayout(layout));
                }
                return root.built.get(fn)(...args.map((a, i) => this.convert(fn.params[i].type, this.value(a))));
            }
            const scope = root.inner(), written = assigned(fn.body), after = [];
            fn.params.forEach((p, i) => {
                const given = this.value(args[i]), back = p.quals.includes('out') || p.quals.includes('inout');
                // (a struct is passed as itself: what a function writes in one it is only given is written in a copy)
                if (SAMPLERS.has(p.type) || (!given.isNode && (back || !written.has(p.name)))) { scope.put(p.name, p.type, given); return; }
                if (!given.isNode) { scope.put(p.name, p.type, this.record(p.type, given)); return; }
                if (p.quals.includes('out')) { const local = T[p.type]().toVar(); scope.put(p.name, p.type, local); after.push(() => given.assign(local)); return; }
                const local = scope.put(p.name, p.type, this.convert(p.type, given).toVar());
                if (back) after.push(() => given.assign(local));
            });
            const result = scope.result(fn);
            after.forEach(f => f());
            return result;
        }

        // A function's body in this scope, and its value
        result(fn) {
            const T = THREE.TSL, record = this.root.structs.has(fn.type);
            const last = fn.body[fn.body.length - 1];
            if (last && last.k === 'return' && !returns(fn.body.slice(0, -1))) {
                this.run(fn.body.slice(0, -1));
                if (fn.type === 'void') return undefined;
                const value = this.value(last.e);
                return record ? this.record(fn.type, value) : this.convert(fn.type, value).toVar();
            }
            if (record) fail(`${fn.name}: a struct from more than one return`);
            const out = { value: fn.type === 'void' ? null : T[fn.type]().toVar(), type: fn.type };
            this.run(fn.body, out);
            return out.value || undefined;
        }

        // `out`: where a return puts its value. Statements after an `if` that returns run only where it did not: the
        // nodes have no return of their own
        run(list, out = null) {
            const T = THREE.TSL;
            // (the text's own arrays first: a variable is filled where it is first read, and inside a block that would empty it again)
            if (this === this.root) for (const name of this.arrays.splice(0)) this.find(name);
            for (let i = 0; i < list.length; i++) {
                const s = list[i], rest = list.slice(i + 1);
                switch (s.k) {
                    case 'include': fail(`#include <${s.name}> left in the text`); break;
                    case 'declare': this.local(s); break;
                    case 'expression': this.value(s.e); break;
                    case 'block': {
                        if (returns(s.body)) { this.inner().run([...s.body, ...rest], out); return; }
                        this.inner().run(s.body);
                        break;
                    }
                    case 'discard': T.Discard(); break;
                    case 'break': T.Break(); return;
                    case 'continue': T.Continue(); return;
                    case 'return':
                        if (s.e) out.value.assign(this.convert(out.type, this.value(s.e)));
                        if (out && out.done) { out.done.assign(true); T.Break(); }
                        return;
                    case 'if': {
                        const c = this.value(s.c), early = !(out && out.done) && (returns(s.yes) || returns(s.no));
                        if (early && rest.length) {
                            // (each way on that has no return of its own goes on with the rest)
                            const go = branch => () => { this.inner().run(ends(branch) ? branch : [...branch, ...rest], out); };
                            T.If(c, go(s.yes)).Else(go(s.no));
                            return;
                        }
                        const made = T.If(c, () => { this.inner().run(s.yes, out); });
                        if (s.no.length) made.Else(() => { this.inner().run(s.no, out); });
                        break;
                    }
                    case 'for': {
                        if (!returns(s.body)) { this.loop(s, null); break; }
                        if (out && out.done) fail('a return from a loop in a loop', { line: s.line, text: 'for' });
                        const within = { value: out.value, type: out.type, done: T.bool(false).toVar() };
                        this.loop(s, within);
                        if (rest.length) T.If(within.done.not(), () => { this.inner().run(rest, out); });
                        return;
                    }
                    default: fail(`a statement it does not know: ${s.k}`);
                }
            }
        }

        local(s) {
            const T = THREE.TSL;
            if (this.root.structs.has(s.type)) { this.put(s.name, s.type, this.record(s.type, s.value ? this.value(s.value) : null)); return; }
            if (s.size || (s.value && this.typeOf(s.value).endsWith('[]'))) {
                const given = s.value ? this.value(s.value) : null, count = s.size ? this.count(s.size) : given.length;
                if (given && (!Array.isArray(given) || given.length !== count)) fail('an array it cannot copy', { line: s.line, text: s.name });
                this.put(s.name, `${s.type}[]`, (given ? T.array(given) : blank(s.type, count)).toVar());
                return;
            }
            this.put(s.name, s.type, (s.value ? this.convert(s.type, this.value(s.value)) : T[s.type]()).toVar());
        }

        // A whole number the text gives as a constant, or NaN
        count(e) {
            if (e.k === 'number') return e.value;
            if (e.k === 'unary' && e.op === '-') return -this.count(e.of);
            if (e.k === 'binary') { const a = this.count(e.a), b = this.count(e.b); return { '+': a + b, '-': a - b, '*': a * b, '/': a / b }[e.op]; }
            return NaN;
        }

        loop(s, out) {
            const T = THREE.TSL;
            const i = s.init.length === 1 && s.init[0].k === 'declare' ? s.init[0] : null;
            const { c, step } = s;
            const by = step && (step.k === 'step' ? step.by : step.k === 'assign' && (step.op === '+=' || step.op === '-=') ? this.count(step.value) * (step.op === '+=' ? 1 : -1) : NaN);
            const start = i && i.value ? this.count(i.value) : NaN;
            const plain = i && c.k === 'binary' && c.a.k === 'name' && c.a.name === i.name && ['<', '<=', '>', '>='].includes(c.op) && Number.isFinite(by) && by !== 0 && !assigned(s.body).has(i.name);
            if (!plain) fail('a loop it cannot read', { line: s.line, text: 'for' });
            const last = this.count(c.b), bound = Number.isFinite(last) ? last : this.convert(i.type, this.value(c.b));
            const id = `${i.name}_${++this.root.loops}`;
            T.Loop({ start: Number.isFinite(start) ? start : this.convert(i.type, this.value(i.value)), end: bound, type: i.type, condition: c.op, name: id, update: Math.abs(by) }, inputs => {
                const scope = this.inner();
                scope.put(i.name, i.type, inputs[id]);
                scope.run(s.body, out);
            });
        }
    }

    // An array with nothing in it yet (three writes no empty matrix)
    const blank = (type, count) => {
        const T = THREE.TSL, zero = () => (/^mat/.test(type) ? T[type](...Array(type[3] ** 2).fill(0).map(x => T.float(x))) : T[type](/^(int|uint|float|bool)$/.test(type) ? 0 : T.float(0)));
        return T.array(Array.from({ length: count }, zero));
    };
    // Whether a branch always ends in a return
    const ends = list => { const last = list[list.length - 1]; return !!last && (last.k === 'return' || (last.k === 'if' && last.no.length > 0 && ends(last.yes) && ends(last.no)) || (last.k === 'block' && ends(last.body))); };
    // The names a body writes to, by an assignment or by a call that may write back
    const assigned = (node, out = new Set()) => {
        if (Array.isArray(node)) { for (const n of node) assigned(n, out); return out; }
        if (!node || typeof node !== 'object') return out;
        if (node.k === 'assign' || node.k === 'step') { let to = node.k === 'step' ? node.of : node.to; while (to.of) to = to.of; if (to.name) out.add(to.name); }
        for (const key in node) if (typeof node[key] === 'object') assigned(node[key], out);
        return out;
    };

    return { parse, preprocess, Scope, SAMPLERS, names };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = { GlslNodes };
