// 内蔵の C/C++ 実行系（前半）：字句解析・構文解析・JavaScript への変換
//   C と，競技・教科書でよく使う C++ の一部（vector・string・map・sort・テンプレート関数・ラムダなど）を，
//   「仮想のメモリ（番地つき）を読み書きする JavaScript」に変換する。実行は cruntime.js。
//   変数はすべて仮想メモリに置くので，スタック・ヒープ・ポインタの動きをそのまま表示できる。
export const FILE_VERSION = '0.1.2';

export class CErr extends Error {
  constructor(msg, line, kind = 'compile') { super(msg); this.line = line; this.kind = kind; }
}

// ---------------------------------------------------------------- 型
const I = (n, s, u = 0, x = {}) => ({ k: 'int', n, s, u, ...x });
export const T = {
  void: { k: 'void', n: 'void' }, bool: I('bool', 1, 1, { b: 1 }), char: I('char', 1, 0, { c: 1 }), uchar: I('unsigned char', 1, 1),
  short: I('short', 2), ushort: I('unsigned short', 2, 1), int: I('int', 4), uint: I('unsigned int', 4, 1),
  long: I('long long', 8), ulong: I('unsigned long long', 8, 1), float: { k: 'flt', n: 'float', s: 4 }, double: { k: 'flt', n: 'double', s: 8 },
  cin: { k: 'cin', n: 'istream' }, cout: { k: 'cout', n: 'ostream' }, manip: { k: 'manip', n: 'manip' }, auto: { k: 'auto', n: 'auto' }, nul: { k: 'nul', n: 'nullptr_t', s: 8 },
};
export const ptr = (to) => ({ k: 'ptr', to, s: 8 });
export const arr = (of, n) => ({ k: 'arr', of, n });
const CONT = { vector: 1, string: 0, deque: 1, queue: 1, stack: 1, priority_queue: 1, set: 1, multiset: 1, unordered_set: 1, map: 2, multimap: 2, unordered_map: 2, pair: 2, function: 1, greater: 1, less: 1 };
const LINEAR = new Set(['vector', 'string', 'deque', 'queue', 'stack', 'priority_queue']);
export const isLinear = (t) => t.k === 'obj' && LINEAR.has(t.cls);
export const isTree = (t) => t.k === 'obj' && !LINEAR.has(t.cls);
export const isMap = (t) => t.k === 'obj' && /map$/.test(t.cls);
export const str = { k: 'obj', cls: 'string', args: [T.char], of: T.char };
export const isStr = (t) => t.k === 'obj' && t.cls === 'string';
export const agg = (t) => t.k === 'struct' || t.k === 'obj' || t.k === 'arr';   // 値を「番地」で持つ型
const isNum = (t) => t.k === 'int' || t.k === 'flt';
const isPtr = (t) => t.k === 'ptr' || t.k === 'nul';
const big = (t) => t.k === 'int' && t.s === 8;

export function tname(t) {
  switch (t.k) {
    case 'ptr': return t.to.k === 'fn' ? `${tname(t.to.ret)} (*)(${t.to.params.map(tname).join(', ')})` : tname(t.to) + '*';
    case 'ref': return tname(t.to) + '&';
    case 'arr': { let x = t, d = ''; while (x.k === 'arr') { d += `[${x.n ?? ''}]`; x = x.of; } return tname(x) + d; }
    case 'struct': return t.n;
    case 'obj': return t.cls === 'string' ? 'string' : `${t.cls}<${t.args.map(tname).join(', ')}>`;
    case 'lam': return '関数';
    case 'it': return 'iterator';
    default: return t.n;
  }
}
export function size(t, l) {
  switch (t.k) {
    case 'arr': if (t.n == null) throw new CErr('配列の要素数が分かりません', l); return size(t.of, l) * t.n;
    case 'struct': if (t.s == null) throw new CErr(`構造体 ${t.n} の定義がまだありません`, l); return t.s;
    case 'obj': return LINEAR.has(t.cls) ? 24 : 8;
    case 'lam': case 'ref': case 'it': return 8;
    case 'void': case 'fn': return 1;
    default: if (!t.s) throw new CErr(`${tname(t)} の大きさが決まりません`, l); return t.s;
  }
}
function align(t) { return t.k === 'arr' ? align(t.of) : t.k === 'struct' ? t.al || 1 : t.k === 'obj' ? 8 : Math.min(8, size(t)); }
export function same(a, b) {
  if (a === b) return true;
  if (a.k !== b.k) return false;
  switch (a.k) {
    case 'int': return a.s === b.s && a.u === b.u && !a.b === !b.b && !a.c === !b.c;
    case 'flt': return a.s === b.s;
    case 'ptr': case 'ref': return same(a.to, b.to);
    case 'arr': return a.n === b.n && same(a.of, b.of);
    case 'struct': return false;
    case 'obj': return a.cls === b.cls && a.args.every((x, i) => b.args[i] && same(x, b.args[i]));
    default: return true;
  }
}

// ---------------------------------------------------------------- 字句解析
const OPS = ['<<=', '>>=', '...', '->', '++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '::',
  ...'+-*/%=<>!&|^~?:;,.(){}[]#'];
const ESC = { n: 10, t: 9, r: 13, 0: 0, '\\': 92, "'": 39, '"': 34, a: 7, b: 8, f: 12, v: 11 };
const utf8 = (s) => String.fromCharCode(...new TextEncoder().encode(s));
export function lex(src) {
  const toks = [], macros = new Map(), dirs = [], invs = new Map(), incs = [];
  const lines = src.split(/\r?\n/);
  let cpp = false, inC = false;
  const skip = [], skipping = () => skip.some(x => x.s);
  // #if の条件（整数の定数式・defined・マクロ）。読めない式は，黙って真とせずに「使えない」と伝える
  const ppCond = (e, l) => {
    const no = () => { throw new CErr(`#if ${e} の条件は内蔵の実行系では調べられません`, l, 'unsupported'); };
    let s = e.replace(/\bdefined\s*(?:\(\s*(\w+)\s*\)|(\w+))/g, (_, a, b) => (macros.has(a || b) ? ' 1 ' : ' 0 '));
    for (let k = 0; k < 20 && /[A-Za-z_]\w*/.test(s.replace(/\b\d\w*/g, '')); k++) s = s.replace(/\b[A-Za-z_]\w*/g, (w) => { const m = macros.get(w); if (m?.params) no(); return m ? ` (${m.body}) ` : ' 0 '; });
    s = s.replace(/\b(0[xX][\da-fA-F]+|\d+)[uUlL]*\b/g, (_, a) => String(Number(/^0[0-7]+$/.test(a) ? '0o' + a.slice(1) : a)));
    if (!/^(?:\d+|&&|\|\||[=!<>]=|[<>!()+\-*%\s])+$/.test(s)) no();
    try { return !!new Function(`return (${s});`)(); } catch { return no(); }
  };
  const scan = (s, l, out) => {
    let i = 0;
    while (i < s.length) {
      if (inC) { const e = s.indexOf('*/', i); if (e < 0) return; inC = false; i = e + 2; continue; }
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (s.startsWith('//', i)) {
        const m = s.slice(i).match(/^\/\/\s*@(inv|view)\s+(.*)$/);
        if (m && m[1] === 'view') dirs.push({ l, v: m[2].trim() });
        if (m && m[1] === 'inv') { const t = []; scan(m[2], l, t); const at = out.length; if (!invs.has(at)) invs.set(at, []); invs.get(at).push({ l, src: m[2].trim(), toks: t }); }
        return;
      }
      if (s.startsWith('/*', i)) { inC = true; i += 2; continue; }
      let m;
      if ((m = /^[A-Za-z_]\w*/.exec(s.slice(i)))) {
        i += m[0].length;
        const mac = macros.get(m[0]);
        if (mac && !mac.busy) {
          if (mac.params) {
            const r = /^\s*\(/.exec(s.slice(i));
            if (r) {
              let d = 1, j = i + r[0].length, a = j; const as = [];
              for (; j < s.length && d; j++) { if ('([{'.includes(s[j])) d++; else if (')]}'.includes(s[j])) { d--; if (!d) as.push(s.slice(a, j)); } else if (s[j] === ',' && d === 1) { as.push(s.slice(a, j)); a = j + 1; } }
              i = j;
              const body = mac.body.replace(/[A-Za-z_]\w*/g, (w) => { const k = mac.params.indexOf(w); return k >= 0 ? as[k] ?? '' : w; });
              mac.busy = true; scan(body, l, out); mac.busy = false; continue;
            }
          } else { mac.busy = true; scan(mac.body, l, out); mac.busy = false; continue; }
        }
        out.push({ t: 'id', v: m[0], l });
        continue;
      }
      if ((m = /^(0[xX][\da-fA-F']+|0[bB][01']+|(\d[\d']*\.?\d*|\.\d+)([eE][+-]?\d+)?)([uUlLfF]*)/.exec(s.slice(i))) && /[\d]/.test(m[0])) {
        i += m[0].length;
        const b = m[1].replace(/'/g, ''), suf = m[4].toLowerCase(), hex = /^0[xXbB]/.test(b);
        if (!hex && /[.eE]/.test(b)) out.push({ t: 'num', v: b, n: suf.includes('f') ? Math.fround(Number(b)) : Number(b), ty: suf.includes('f') ? T.float : T.double, l });
        else {
          let v; try { v = BigInt(/^0[0-7]+$/.test(b) ? '0o' + b.slice(1) : b); } catch { throw new CErr(`数の書き方が正しくありません：${b}`, l); }
          const u = suf.includes('u'), ll = suf.includes('l');
          const ty = ll || v > (u || hex ? 0xffffffffn : 0x7fffffffn) ? (u || v > 0x7fffffffffffffffn ? T.ulong : T.long) : u || v > 0x7fffffffn ? T.uint : T.int;
          out.push({ t: 'num', v: b, n: ty.s === 8 ? v : Number(v), ty, l });
        }
        continue;
      }
      if (c === '"' || c === "'") {
        let j = i + 1, r = '';
        for (; j < s.length && s[j] !== c; j++) {
          if (s[j] === '\\') {
            j++;
            if (s[j] === 'x') { const h = /^[\da-fA-F]{1,2}/.exec(s.slice(j + 1)); r += String.fromCharCode(parseInt(h ? h[0] : '0', 16)); j += h ? h[0].length : 0; } else if (/[0-7]/.test(s[j] || '')) { const o = /^[0-7]{1,3}/.exec(s.slice(j))[0]; r += String.fromCharCode(parseInt(o, 8) & 255); j += o.length - 1; } else if (s[j] in ESC) r += String.fromCharCode(ESC[s[j]]); else r += s[j];
          } else { const cp = String.fromCodePoint(s.codePointAt(j)); r += utf8(cp); j += cp.length - 1; }
        }
        if (j >= s.length) throw new CErr('文字列・文字が閉じていません', l);
        i = j + 1;
        if (c === '"') { const p = out[out.length - 1]; if (p && p.t === 'str') p.v += r; else out.push({ t: 'str', v: r, l }); } else out.push({ t: 'chr', v: r.charCodeAt(0) << 24 >> 24, l });
        continue;
      }
      const op = OPS.find(o => s.startsWith(o, i));
      if (!op) throw new CErr(`使えない文字「${c}」があります${/[！-～　]/.test(c) ? '（全角文字になっていませんか）' : ''}`, l);
      out.push({ t: 'op', v: op, l }); i += op.length;
    }
  };
  for (let k = 0; k < lines.length; k++) {
    let s = lines[k]; const l = k + 1;
    while (s.endsWith('\\') && k + 1 < lines.length) s = s.slice(0, -1) + lines[++k];
    const m = !inC && /^\s*#\s*(\w+)\s*(.*)$/.exec(s);
    if (m) {
      const [, d, restRaw] = m, rest = restRaw.replace(/\/\/.*$|\/\*.*?\*\//g, '').trim();
      // skip の要素：{ s: いま飛ばしているか, t: どれかの枝をもう選んだか }
      if (d === 'endif') { skip.pop(); continue; }
      if (d === 'else' || d === 'elif') { const z = skip.pop(); if (!z) throw new CErr(`#${d} に対応する #if がありません`, l); const on = !z.t && (d === 'else' || skipping() || ppCond(rest, l)); skip.push({ s: !on, t: z.t || on }); continue; }
      if (/^(ifdef|ifndef|if)$/.test(d)) { const on = skipping() || (d === 'if' ? ppCond(rest, l) : macros.has(rest.split(/\s/)[0]) === (d === 'ifdef')); skip.push({ s: !on, t: on }); continue; }
      if (skipping()) continue;
      if (d === 'include') { const h = rest.replace(/[<>"]/g, ''); incs.push(h); if (!/\.h$/.test(h) || h === 'bits/stdc++.h') cpp = true; continue; }
      if (d === 'define') {
        const f = /^(\w+)\(([^)]*)\)\s*(.*)$/.exec(rest) || /^(\w+)()\s*(.*)$/.exec(rest);
        if (f) macros.set(f[1], { params: /^\w+\(/.test(rest) ? f[2].split(',').map(x => x.trim()) : null, body: f[3] });
        continue;
      }
      if (d === 'undef') { macros.delete(rest); continue; }
      if (d === 'pragma') continue;
      throw new CErr(`#${d} は内蔵の実行系では使えません`, l, 'unsupported');
    }
    if (!skipping()) scan(s, l, toks);
  }
  toks.push({ t: 'eof', v: '（終わり）', l: lines.length });
  return { toks, dirs, invs, cpp, incs };
}

// ---------------------------------------------------------------- 構文解析と変換
const PREC = { '*': 12, '/': 12, '%': 12, '+': 11, '-': 11, '<<': 10, '>>': 10, '<': 9, '>': 9, '<=': 9, '>=': 9, '==': 8, '!=': 8, '&': 7, '^': 6, '|': 5, '&&': 4, '||': 3 };
const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=']);
const CONSTS = { INT_MAX: [2147483647, T.int], INT_MIN: [-2147483648, T.int], UINT_MAX: [4294967295, T.uint], LLONG_MAX: [9223372036854775807n, T.long], LLONG_MIN: [-9223372036854775808n, T.long], LONG_MAX: [9223372036854775807n, T.long], INT64_MAX: [9223372036854775807n, T.long], CHAR_BIT: [8, T.int], RAND_MAX: [2147483647, T.int], M_PI: [Math.PI, T.double], DBL_MAX: [Number.MAX_VALUE, T.double], DBL_EPSILON: [2 ** -52, T.double], EOF: [-1, T.int], EXIT_SUCCESS: [0, T.int], EXIT_FAILURE: [1, T.int] };
const MATH1 = new Set(['sqrt', 'sin', 'cos', 'tan', 'exp', 'log', 'log2', 'log10', 'floor', 'ceil', 'fabs', 'round', 'atan', 'asin', 'acos', 'trunc', 'cbrt', 'sinh', 'cosh', 'tanh']);
// scanf の書式：[1]=* [2]=幅 [3]=長さの修飾 [4]=変換（[…] を含む）
export const SCAN = /%(\*?)(\d*)(hh|h|ll|l|z|j|t)?(\[\^?\]?[^\]]*\]|[diouxXcsfeEgG%])/g;
const CTYPE = new Set(['isdigit', 'isalpha', 'isalnum', 'isspace', 'isupper', 'islower', 'ispunct', 'toupper', 'tolower']);
const TYPEDEFS = { size_t: T.ulong, int64_t: T.long, uint64_t: T.ulong, int32_t: T.int, uint32_t: T.uint, int16_t: T.short, uint16_t: T.ushort, int8_t: T.char, uint8_t: T.uchar, intptr_t: T.long, uintptr_t: T.ulong, ptrdiff_t: T.long, ssize_t: T.long };

export function compileC(src, { trace = false, cpp: forceCpp = null } = {}) {
  const L = lex(src);
  const cpp = forceCpp ?? L.cpp;
  let toks = L.toks.filter((t, i, a) => !(cpp && ((t.v === 'std' && a[i + 1]?.v === '::') || (t.v === '::' && a[i - 1]?.v === 'std'))));
  // std:: を落としたあとの位置に，不変条件の位置を合わせる
  const invAt = new Map();
  if (L.invs.size) { const idx = new Map(toks.map((t, i) => [t, i])); for (const [at, v] of L.invs) { let j = at; while (j < L.toks.length && !idx.has(L.toks[j])) j++; invAt.set(idx.get(L.toks[j]), v); } }
  let p = 0, N = 0;                       // N：いまの式の中の基本演算の数
  const types = new Map(Object.entries(TYPEDEFS)), tdefs = new Map();   // 型の名前・テンプレート関数
  const tids = [], tidOf = new Map();
  const funcs = [], outJS = [], ginit = [], structs = new Map(), tags = new Map();
  let gsize = 0x1000; const strs = [];
  const gvars = [], usedWarn = new Set(), warns = [];
  const loops = [], recur = new Set();   // 計算量の目安に使う：ループの入れ子と再帰
  let fn = null, curStruct = null, loopDepth = 0;
  const globalScope = { vars: new Map() }; let scope = globalScope;

  const tk = () => toks[p], la = (k = 1) => toks[p + k] || toks[toks.length - 1];
  const is = (v) => (toks[p].t === 'op' || toks[p].t === 'id') && toks[p].v === v;
  const eat = (v) => { if (is(v)) { p++; return true; } return false; };
  const err = (m, l = tk().l, k) => { throw new CErr(m, l, k); };
  const unsup = (m, l) => err(`${m}は内蔵の実行系では使えません`, l, 'unsupported');
  const need = (v) => { if (!eat(v)) { const pl = toks[p - 1]?.l ?? tk().l; err(v === ';' ? 'セミコロン ; が足りません' : `「${v}」が要りますが「${tk().v}」があります`, v === ';' ? pl : undefined); } };
  const ident = () => { if (tk().t !== 'id') err(`名前が要りますが「${tk().v}」があります`); return toks[p++].v; };
  // 「>>」を2つの「>」に割る（vector<vector<int>>）
  const closeAngle = () => { if (is('>>')) { toks.splice(p, 1, { t: 'op', v: '>', l: tk().l }, { t: 'op', v: '>', l: tk().l }); } need('>'); };
  const tid = (t) => {
    const n = key(t);
    if (!tidOf.has(n)) { tidOf.set(n, tids.length); tids.push(t); if (t.k === 'arr') tid(t.of); if (t.k === 'obj') { t.args.forEach(a => tid(a)); if (t.node) tid(t.node); } if (t.k === 'struct') (t.fields || []).forEach(f => tid(f.t)); if (t.k === 'ptr' && t.to.k !== 'fn' && t.to.k !== 'void') tid(t.to); }
    return tidOf.get(n);
  };
  const key = (t) => (t.k === 'struct' ? 'S' + t.id : t.k === 'ptr' || t.k === 'ref' ? t.k + '(' + key(t.to) + ')' : t.k === 'arr' ? `A${t.n}(${key(t.of)})` : t.k === 'obj' ? `${t.cls}<${t.args.map(key)}>${t.cmp ? (t.cmp.k === 'struct' ? 'c' + t.cmp.id : t.cmp.k) : ''}` : t.k === 'int' ? `i${t.s}${t.u}${t.b || ''}${t.c ? 'c' : ''}` : t.k === 'flt' ? 'f' + t.s : t.k);

  // ------------------------------------------------ 型の読み取り
  const lookup = (n) => { for (let s = scope; s; s = s.up) { const v = s.vars.get(n); if (v) return v; } return null; };
  const BASE = new Set(['int', 'char', 'long', 'short', 'unsigned', 'signed', 'float', 'double', 'void', 'bool', '_Bool']);
  const QUAL = new Set(['const', 'static', 'extern', 'register', 'volatile', 'inline', 'constexpr', 'typename']);
  function isType(i = p) {
    const t = toks[i]; if (t.t !== 'id') return false;
    if (BASE.has(t.v) || QUAL.has(t.v) || ['struct', 'enum', 'union', 'class'].includes(t.v)) return true;
    if (cpp && t.v === 'auto') return true;
    if (lookup(t.v)) return false;
    if (types.has(t.v)) return true;
    return cpp && t.v in CONT && (t.v === 'string' ? toks[i + 1]?.v !== '::' : toks[i + 1]?.v === '<');
  }
  function mkPair(a, b) {
    const n = `pair<${tname(a)}, ${tname(b)}>`, k = 'P' + key(a) + ',' + key(b);
    if (structs.has(k)) return structs.get(k);
    const t = { k: 'struct', n, id: k, pair: 1, m: {}, ctors: [], fields: [] };
    structs.set(k, t); layout(t, [['first', a], ['second', b]]); return t;
  }
  function layout(t, fs) {
    let off = 0, al = 1;
    t.fields = fs.map(([n, ft, init]) => { const a = align(ft); off = Math.ceil(off / a) * a; const f = { n, t: ft, off, init }; off += size(ft); al = Math.max(al, a); return f; });
    t.al = al; t.s = Math.max(1, Math.ceil(off / al) * al);
  }
  function spec() {       // 宣言指定子 → { t, static, typedef }
    const r = { t: null }; let u = null, lng = 0, base = null;
    for (;;) {
      const v = tk().v; if (tk().t !== 'id') break;
      if (QUAL.has(v)) { if (v === 'static') r.static = true; if (v === 'const' || v === 'constexpr') r.const = true; p++; continue; }
      if (BASE.has(v)) { p++; if (v === 'unsigned') u = 1; else if (v === 'signed') u = 0; else if (v === 'long') lng++; else base = v; continue; }
      if (base || u != null || lng || r.t) break;
      if (v === 'struct' || v === 'class' || v === 'union') { if (v === 'union') unsup('union'); p++; r.t = structSpec(v); continue; }
      if (v === 'enum') { p++; r.t = enumSpec(); continue; }
      if (v === 'auto' && cpp) { p++; r.t = T.auto; continue; }
      if (cpp && v in CONT && !lookup(v) && !types.has(v)) { r.t = contSpec(); continue; }
      if (types.has(v)) { p++; r.t = types.get(v); continue; }
      break;
    }
    if (base || u != null || lng) {
      r.t = base === 'char' ? (u ? T.uchar : T.char) : base === 'short' ? (u ? T.ushort : T.short) : base === 'float' ? T.float : base === 'double' ? T.double : base === 'void' ? T.void
        : base === 'bool' || base === '_Bool' ? T.bool : lng ? (u ? T.ulong : T.long) : u ? T.uint : T.int;
      if (base === 'int' && toks.slice(Math.max(0, p - 3), p).some(x => x.v === 'short')) r.t = u ? T.ushort : T.short;
    }
    if (!r.t) err(`型が分かりません：「${tk().v}」`);
    return r;
  }
  function contSpec() {
    const l = tk().l, cls = ident();
    if (cls === 'string') return str;
    need('<');
    const args = [];
    if (cls === 'function') {
      const ret = typeName(); need('('); const ps = []; while (!is(')')) { ps.push(typeName()); if (!eat(',')) break; } need(')'); closeAngle();
      return { k: 'lam', ret, params: ps };
    }
    while (!is('>') && !is('>>')) { args.push(tk().t === 'num' ? (p++, T.int) : typeName()); if (!eat(',')) break; }
    closeAngle();
    if (cls === 'greater' || cls === 'less') return { k: cls, n: cls, s: 1 };
    if (cls === 'pair') return mkPair(args[0], args[1]);
    if (!args.length || args.some(a => a.k === 'ref' || a.k === 'void')) err(`${cls}<…> の型の指定が正しくありません`, l);
    const t = { k: 'obj', cls, args: args.slice(0, CONT[cls]) };
    if (/map$/.test(cls)) t.node = mkPair(args[0], args[1]);
    t.of = t.node || args[0];
    const c = cls === 'priority_queue' ? args[2] : /^(multi)?(set|map)$/.test(cls) ? args[CONT[cls]] : null;
    if (c && c.k !== 'less') t.cmp = c;
    return t;
  }
  function enumSpec() {
    eat('class'); let n = null; if (tk().t === 'id') n = ident();
    if (n) types.set(n, T.int);
    if (eat('{')) { let v = 0; while (!is('}')) { const k = ident(); if (eat('=')) v = Number(constExpr()); scope.vars.set(k, { k: 'const', v, t: T.int }); v++; if (!eat(',')) break; } need('}'); }
    return T.int;
  }
  function structSpec(kw) {
    const l = tk().l; let n = tk().t === 'id' ? ident() : null;
    let t = n && tags.get(n);
    if (!t) { t = { k: 'struct', n: n || '（無名）', id: 'S' + structs.size, fields: null, m: {}, ctors: [] }; structs.set(t.id, t); if (n) { tags.set(n, t); if (cpp) types.set(n, t); } }
    if (is(':')) unsup('クラスの継承');
    if (!eat('{')) return t;
    if (t.s != null) err(`構造体 ${n} が2回定義されています`, l);
    const fs = [], late = [];
    const ocs = curStruct; curStruct = t;
    while (!is('}')) {
      if (tk().t === 'eof') err('構造体の } が足りません', l);
      if (['public', 'private', 'protected'].includes(tk().v) && la().v === ':') { p += 2; continue; }
      if (eat(';')) continue;
      if (is('friend') || is('virtual') || is('template')) unsup(tk().v);
      const st = p;
      if (is('~')) { p++; ident(); late.push({ kind: 'dtor', at: p }); skipFn(); continue; }
      if (cpp && tk().v === n && la().v === '(') { p++; late.push({ kind: 'ctor', at: p, l: toks[st].l }); skipFn(); continue; }
      eat('explicit');
      const sp = spec();
      if (eat(';')) continue;
      for (;;) {
        const d = declarator(sp.t);
        if (d.fnTok != null) { p = d.fnTok; late.push({ kind: 'm', n: d.n, ret: d.t, at: p, l: toks[st].l, static: sp.static }); skipFn(); break; }
        let init = null;
        if (is('=') || is('{')) { init = p; let dep = 0; while (!(dep === 0 && (is(';') || is(',')))) { if ('([{'.includes(tk().v)) dep++; if (')]}'.includes(tk().v)) dep--; p++; } }
        if (d.t.k === 'struct' && d.t.s == null) err(`構造体 ${d.t.n} は自分自身を値として含めません（ポインタにします）`);
        fs.push([d.n, d.t, init]);
        if (eat(',')) continue;
        need(';'); break;
      }
    }
    need('}');
    layout(t, fs);
    const back = p, os = scope, of = fn; scope = globalScope; fn = null;
    const made = late.map(x => { p = x.at; const ps = params(); eat('const'); eat('override'); if (eat('->')) x.ret = typeName(); const f = newFn(x.kind === 'm' ? x.n : x.kind === 'ctor' ? n : '~' + n, x.kind === 'm' ? x.ret : T.void, [{ n: 'this', t: ptr(t) }, ...ps], x.l); f.method = t; x.f = f; x.body = p; if (x.kind === 'm') (t.m[x.n] ||= []).push(f); else if (x.kind === 'ctor') t.ctors.push(f); else t.dtor = f; return x; });
    for (const x of made) { p = x.body; if (eat('=')) { ident(); need(';'); x.f.dflt = true; outJS.push(`function ${x.f.js}(){}`); continue; } if (is(';')) err(`メンバー関数 ${x.f.n} の本体を構造体の中に書いてください`); fnBody(x.f, x.kind === 'ctor'); }
    p = back; scope = os; fn = of; curStruct = ocs;
    return t;
  }
  function skipFn() { // ( … ) [: 初期化] { … } を読み飛ばす
    let d = 0; do { if (is('(')) d++; if (is(')')) d--; p++; } while (d);
    while (!is('{') && !is(';')) { if (is('=')) { p += 2; need(';'); return; } if (tk().t === 'eof') err('関数の本体がありません'); if (is('(')) { d = 0; do { if (is('(')) d++; if (is(')')) d--; p++; } while (d); continue; } if (tk().t === 'id' && la().v === '{' && toks[p - 1].v !== ')' && toks[p - 1].v !== 'const') { p++; d = 0; do { if (is('{')) d++; if (is('}')) d--; p++; } while (d); continue; } p++; }
    if (eat(';')) return;
    d = 0; do { if (is('{')) d++; if (is('}')) d--; if (tk().t === 'eof') err('} が足りません'); p++; } while (d);
  }
  function typeName() { const s = spec(); return declarator(s.t, true).t; }
  function declarator(base, abs = false) {
    let t = base;
    for (;;) { if (eat('*')) { t = ptr(t); while (eat('const')); continue; } if (cpp && is('&') || cpp && is('&&')) { p++; t = { k: 'ref', to: t }; continue; } if (eat('const')) continue; break; }
    let n = null;
    if (is('(') && la().v === '*') {      // 関数ポインタ・配列へのポインタ
      p += 2; n = tk().t === 'id' ? ident() : null; const dims = []; while (eat('[')) { dims.push(Number(constExpr())); need(']'); } need(')');
      if (is('(')) { const ps = params(); t = { k: 'lam', ret: t, params: ps.map(x => x.t) }; } else { const ds = []; while (eat('[')) { ds.push(Number(constExpr())); need(']'); } for (const d of ds.reverse()) t = arr(t, d); t = ptr(t); }
      for (const d of dims.reverse()) t = arr(t, d);
      return { n, t };
    }
    if (tk().t === 'id' && !abs) { n = ident(); if (n === 'operator') { let o = ''; if (is('(')) { p += 2; o = '()'; } else if (is('[')) { p += 2; o = '[]'; } else o = toks[p++].v; n += o; } }
    if (is('(') && n && (la().v === ')' || isType(p + 1) || (la().v === 'void' && la(2).v === ')'))) return { n, t, fnTok: p };
    const ds = [];
    while (eat('[')) { if (eat(']')) { ds.push(null); continue; } ds.push(constDim()); need(']'); }
    for (const d of ds.reverse()) t = arr(t, d);
    return { n, t };
  }
  function constDim() { const l = tk().l; const e = expr(2); if (e.c == null) return { e, l }; return Number(e.c); }
  function constExpr() { const l = tk().l, e = cond(); if (e.c == null) err('定数が要ります', l); return e.c; }
  function params() {
    need('('); const ps = [];
    if (is('void') && la().v === ')') p++;
    while (!is(')')) {
      if (eat('...')) unsup('可変長引数の関数');
      const s = spec(), d = declarator(s.t); let t = d.t;
      if (d.fnTok != null) { params(); t = { k: 'lam', ret: t, params: [] }; }
      if (t.k === 'arr') t = ptr(t.of);
      const x = { n: d.n, t };
      if (eat('=')) { x.def = p; let dep = 0; while (!(dep === 0 && (is(',') || is(')')))) { if ('([{'.includes(tk().v)) dep++; if (')]}'.includes(tk().v)) dep--; p++; } }
      ps.push(x); if (!eat(',')) break;
    }
    need(')'); return ps;
  }

  // ------------------------------------------------ 関数と変数
  function newFn(n, ret, ps, l) { const f = { id: funcs.length, n, ret, params: ps, js: 'f' + funcs.length, l, vars: [], frame: 0, tmp: 0 }; funcs.push(f); return f; }
  function slot(t, n = null, l) {
    const a = Math.max(align(t), 1), red = t.k === 'arr' ? 16 : 0; fn.frame = Math.ceil((fn.frame + red) / a) * a;
    const off = fn.frame; fn.frame += size(t, l) + red;
    if (n) fn.vars.push({ n, t, off });
    return off;
  }
  function galloc(t, n, l) { const a = Math.max(align(t), 1); gsize = Math.ceil((gsize + 16) / a) * a; const off = gsize; gsize += size(t, l); if (n) gvars.push({ n, t, off }); return off; }
  const jt = () => { const v = '$' + (++fn.tmp); return v; };
  const tmpAddr = (t) => `(fp+${slot(t)})`;
  function addrOf(v) {
    if (v.g) return String(v.off);
    let d = fn.depth || 0, s = '';
    if (v.depth === d) return `(fp+${v.off})`;
    while (d-- > v.depth) s += (s ? '.' : '') + 'env';
    return `(${s}.fp+${v.off})`;
  }
  // ラムダが値でキャプチャした変数：写しの場所（内側のラムダからは，外側のラムダの写しをたどる）。値キャプチャでなければ null
  function capOf(v, f = fn, s = 'env') {
    if (v.g || !f?.lam || v.depth === (f.depth || 0)) return null;
    if (!f.byVal?.(v)) return f.parent ? capOf(v, f.parent, s + '.env') : null;
    if (!f.caps.has(v)) {
      const t = v.t.k === 'ref' ? v.t.to : v.t, a = Math.max(align(t), 1), off = Math.ceil(f.capSize / a) * a; f.capSize = off + size(t);
      const of = fn; fn = f.parent; const o = capOf(v), src = o ? o.a : v.t.k === 'ref' ? `lp(${addrOf(v)})` : addrOf(v); fn = of;
      f.caps.set(v, { t, off, src });
    }
    const c = f.caps.get(v); return { t: c.t, a: `(${s}.cap+${c.off})`, mut: f.mut };
  }
  const push = () => { scope = { vars: new Map(), up: scope, fnB: scope.fnB }; };
  function addVar(n, t, l, stat = false) {
    if (scope.vars.has(n) && scope.vars.get(n).k !== 'fn') err(`変数 ${n} が同じ範囲で2回宣言されています`, l);
    const g = !fn || fn.isInit || stat; const v = { k: 'var', n, t, g, off: g ? galloc(t, n, l) : slot(t, n, l), depth: fn ? fn.depth || 0 : 0 };
    scope.vars.set(n, v); return v;
  }
  function fnBody(f, ctor = false) {
    const os = scope, of = fn, old = loopDepth, ocs = curStruct; fn = f; loopDepth = 0; if (f.method) curStruct = f.method;
    scope = { vars: new Map(), up: f.lam ? scope : globalScope };
    f.depth ??= 0;
    const ent = [];
    f.params.forEach((x, i) => {
      if (!x.n) return;
      const v = addVar(x.n, x.t, f.l); v.param = 1;
      ent.push(x.t.k === 'ref' ? `sp(${addrOf(v)},a${i})` : agg(x.t) ? `cpT(${tid(x.t)},${addrOf(v)},a${i})` : store(x.t, addrOf(v), 'a' + i));
    });
    const inits = [];
    if (ctor) {
      const t = f.method, done = new Map();
      if (eat(':')) for (;;) { const n = ident(), fd = t.fields.find(x => x.n === n); if (!fd) err(`${t.n} に ${n} というメンバーはありません`); const br = is('{'); done.set(n, br ? braceInto(fd.t, `(a0+${fd.off})`) : (need('('), parenInit(fd.t, `(a0+${fd.off})`))); if (!eat(',')) break; }
      for (const fd of t.fields) inits.push(done.get(fd.n) ?? fieldInit(fd, 'a0'));
    }
    const l0 = tk().l, body = block(true), endL = toks[p - 1].l;
    const ps = f.params.map((_, i) => 'a' + i);
    const dest = f.vars.filter(v => v.t.k !== 'ref' && hasDtor(v.t) && f.params.some(x => x.n === v.n)).map(v => `dsT(${tid(v.t)},fp+${v.off});`).join('');
    const fall = f.ret.k === 'void' || f.ctorLike ? '' : f.n === 'main' ? 'return 0;' : `nort(${JSON.stringify(f.n)},${endL});`;
    const tmps = Array.from({ length: f.tmp }, (_, i) => '$' + (i + 1));
    const trc = trace ? `${f.lam && f.caps.size ? 'TR.cap(env);' : ''}TR.call(${f.id},${l0});` : '';
    outJS.push(`function ${f.js}(${(f.lam ? ['env'] : []).concat(ps).join(',')}){const fp=enter(${f.id},${Math.ceil(f.frame / 16) * 16 + 16},${f.l});${tmps.length ? `let ${tmps.join(',')};` : ''}try{${[...ent, ...inits].filter(Boolean).map(x => x + ';').join('')}${trc}${body}${fall}}finally{${dest}${trace ? `TR.ret(${f.id});` : ''}leave(fp);}}`);
    f.defined = true;
    scope = os; fn = of; loopDepth = old; curStruct = ocs;
  }
  function fieldInit(fd, base) {
    const a = `(${base}+${fd.off})`;
    if (fd.init != null) { const b = p; p = fd.init; let r; if (eat('=')) r = is('{') ? braceInto(fd.t, a) : initTo(fd.t, a, assign()); else r = braceInto(fd.t, a); p = b; return r; }
    return needCtor(fd.t) ? dfltInit(fd.t, a) : '';
  }
  const hasDtor = (t) => t.k === 'obj' || (t.k === 'arr' && hasDtor(t.of)) || (t.k === 'struct' && (!!t.dtor || t.fields?.some(f => hasDtor(f.t))));
  const needCtor = (t) => t.k === 'obj' || (t.k === 'arr' && needCtor(t.of)) || (t.k === 'struct' && (t.ctors.length > 0 || t.pair || t.fields?.some(f => f.init != null || needCtor(f.t))));
  function dfltInit(t, a) {
    if (t.k === 'obj') return `inT(${tid(t)},${a})`;
    if (t.k === 'arr') { const el = t.of, s = size(el); tid(el); const m = defCtor(el); return m ? `rep(${a},${t.n},${s},${m})` : ''; }
    if (t.k === 'struct') { if (t.pair) return `z0(${a},${t.s}),inT(${tid(t)},${a})`; const c = t.ctors.find(f => f.params.slice(1).every(x => x.def != null)); if (t.ctors.length && !c) err(`${t.n} は引数なしでは作れません（コンストラクタに引数が要ります）`); if (c) return callFn(c, [a], []); if (!needCtor(t)) return ''; return `${defCtor(t)}(${a})`; }
    return '';
  }
  const dcs = new Map();
  function defCtor(t) {   // 既定の初期化をする JS 関数の名前
    if (!needCtor(t)) return '';
    const k = key(t); if (dcs.has(k)) return dcs.get(k);
    const n = 'dc' + dcs.size; dcs.set(k, n);
    const of = fn; fn = { frame: 0, vars: [], tmp: 0, depth: 0 };
    const body = t.k === 'struct' && !t.ctors.length && !t.pair ? t.fields.map(f => fieldInit(f, 'a')).filter(Boolean).join(',') : dfltInit(t, 'a');
    const fr = fn.frame, tm = Array.from({ length: fn.tmp }, (_, i) => '$' + (i + 1)); fn = of;
    outJS.push(`function ${n}(a){${tm.length ? `let ${tm};` : ''}${fr ? `const fp=tmpf(${fr});` : ''}${body || 0};}`); return n;
  }

  // ------------------------------------------------ 値の読み書きと変換
  const E = (t, js, x = {}) => ({ t, js, ...x });
  const lv = (t, a) => (t.k === 'ref' ? lv(t.to, `lp(${a})`) : { t, lv: a, js: agg(t) ? a : load(t, a) });
  function load(t, a) {
    if (t.k === 'int') return `l${t.u ? 'u' : 'i'}${t.s}(${a})`;
    if (t.k === 'flt') return `lf${t.s}(${a})`;
    if (['ptr', 'lam', 'it', 'ref', 'nul'].includes(t.k)) return `lp(${a})`;
    if (agg(t)) return a;
    return '0';
  }
  function store(t, a, v) {
    if (t.k === 'int') return `s${t.u ? 'u' : 'i'}${t.s}(${a},${v})`;
    if (t.k === 'flt') return `sf${t.s}(${a},${v})`;
    if (['ptr', 'lam', 'it', 'nul'].includes(t.k)) return `sp(${a},${v})`;
    if (agg(t)) return `asT(${tid(t)},${a},${v})`;
    err(`${tname(t)} 型には代入できません`);
  }
  const decay = (e) => (e.t.k === 'arr' ? E(ptr(e.t.of), e.js, { arrN: e.t.n, base: e.lv }) : e.t.k === 'fns' ? E({ k: 'lam', ret: e.t.fs[0].ret, params: e.t.fs[0].params.map(x => x.t) }, `fnp(${e.t.fs[0].id})`) : e);
  function wrapInt(t, js, from) {
    if (t.b) return `(${js}?1:0)`;
    if (t.s === 8) return big(from) ? (from.u === t.u ? js : `BigInt.as${t.u ? 'Uint' : 'Int'}N(64,${js})`) : t.u && !from.u ? `BigInt.asUintN(64,BigInt(${js}))` : `BigInt(${js})`;
    if (big(from)) js = `Number(BigInt.asIntN(32,${js}))`;
    else if (from.k === 'int' && (from.s < t.s || (from.s === t.s && from.u === t.u)) && (from.u || !t.u)) return js;
    return { 1: t.u ? `(${js}&255)` : `(${js}<<24>>24)`, 2: t.u ? `(${js}&65535)` : `(${js}<<16>>16)`, 4: t.u ? `(${js}>>>0)` : `(${js}|0)` }[t.s];
  }
  function conv(e, t, l = tk().l) {     // 式 e の値を型 t にした JS
    e = decay(e); const f = e.t;
    if (t.k === 'ref') { if (same(f, t.to) && e.lv) return e.lv; if (f.k === 'struct' && f === t.to) return e.js; const a = tmpAddr(t.to); return `(${initTo(t.to, a, e)},${a})`; }
    if (t.k === 'int' && e.c != null && f.k === 'int' && !t.b) { const v = t.s === 8 ? (t.u ? BigInt.asUintN(64, BigInt(e.c)) : BigInt.asIntN(64, BigInt(e.c))) + 'n' : t.s === 4 && !t.u ? Number(BigInt.asIntN(32, BigInt(e.c))) : null; if (v != null) return typeof v === 'number' && v < 0 || String(v)[0] === '-' ? `(${v})` : String(v); }
    if (t.k === 'int') {
      if (f.k === 'int') return wrapInt(t, e.cond && t.b ? `(${e.cond})` : e.js, f);
      if (f.k === 'flt') return t.b ? `(${e.js}?1:0)` : t.s === 8 ? `BigInt.as${t.u ? 'Uint' : 'Int'}N(64,f2I(${e.js}${t.u ? ',1' : ''}))` : t.s === 4 && t.u ? `f2u(${e.js})` : wrapInt(t, `f2i(${e.js})`, t.s === 4 ? { k: 'int', s: 8.5 } : T.int);
      if (isPtr(f) || f.k === 'it' || f.k === 'cin') return t.b ? `(${e.js}?1:0)` : wrapInt(t, `BigInt(${e.js})`, T.ulong);
    }
    if (t.k === 'flt') { if (isNum(f)) { const v = big(f) ? `Number(${e.js})` : e.js; return t.s === 4 && !(f.k === 'flt' && f.s === 4) ? `Math.fround(${v})` : v; } }
    if (t.k === 'ptr') {
      if (f.k === 'nul' || (f.k === 'int' && e.c != null && Number(e.c) === 0)) return '0';
      if (f.k === 'ptr') { if (f.to.k === 'void' && t.to.k !== 'void' && t.to.k !== 'fn') { if (cpp && !e.cast) err(`C++ では void* から ${tname(t)} への変換にキャストが要ります（例：(${tname(t)})malloc(…)）`, l); return `tyb(${e.js},${tid(t.to)})`; } if (!same(f.to, t.to) && !e.cast && t.to.k !== 'void' && !usedWarn.has(l)) { usedWarn.add(l); warns.push({ l, m: `ポインタの型が違います（${tname(f)} → ${tname(t)}）` }); } return e.js; }
      if (f.k === 'int' && e.cast) return `Number(${e.js})`;
    }
    if (t.k === 'lam') { if (f.k === 'lam') return e.js; if (f.k === 'nul' || (e.c != null && Number(e.c) === 0)) return '0'; }
    if (t.k === 'it' && f.k === 'it') return e.js;
    if (t.k === 'struct' && f === t) return e.js;
    if (t.k === 'struct' && t.pair && f.k === 'struct' && f.pair) { const a = tmpAddr(t), j = jt(); return `(${j}=${e.js},z0(${a},${t.s}),${t.fields.map((fd, i) => initTo(fd.t, `(${a}+${fd.off})`, lv(f.fields[i].t, `(${j}+${f.fields[i].off})`))).join(',')},${a})`; }
    if (t.k === 'struct' && !t.pair) { const c = t.ctors.find(x => x.params.length === 2 && !same(x.params[1].t.k === 'ref' ? x.params[1].t.to : x.params[1].t, t)); if (c) { const a = tmpAddr(t); return `(${callFn(c, [a], [e])},${a})`; } }
    if (isStr(t)) { if (isStr(f)) return e.js; if (f.k === 'ptr' && f.to.k === 'int' && f.to.s === 1) { const a = tmpAddr(str); return `sset(${a},cstr(${e.js}))`; } }
    if (t.k === 'obj' && same(t, f)) return e.js;
    if (t.k === 'nul' && f.k === 'nul') return '0';
    if (same(t, f)) return e.js;
    err(`${tname(f)} を ${tname(t)} に変換できません`, l);
  }
  const truth = (e, l) => { e = decay(e); if (e.cond) return e.cond; if (isNum(e.t) || isPtr(e.t) || e.t.k === 'cin' || e.t.k === 'lam' || e.t.k === 'it') return e.t.k === 'cin' ? `(${e.js},cinok())` : e.js; err(`条件に ${tname(e.t)} は使えません`, l); };
  // 型 t の場所 a（まだ何も入っていない）に e の値を入れる
  function initTo(t, a, e) {
    if (t.k === 'ref') return `sp(${a},${conv(e, t)})`;
    if (t.k === 'arr') { if (e.str != null && t.of.k === 'int' && t.of.s === 1) { if (e.str.length > t.n) err(`文字列が長すぎて配列（${t.n}バイト）に入りません（終端の \\0 を含めて ${e.str.length + 1} バイト要ります）`); return `sarr(${a},${t.n},${JSON.stringify(e.str)})`; } err('配列はこの形では初期化できません'); }
    const v = conv(e, t);
    if (agg(t)) return e.tmp && same(e.t, t) ? `mvT(${tid(t)},${a},${v})` : `cpT(${tid(t)},${a},${v})`;
    return store(t, a, v);
  }
  // { … } で初期化
  function braceInto(t, a) {
    const l = tk().l; need('{');
    let r;
    if (t.k === 'arr') {
      const parts = []; let i = 0;
      if (tk().t === 'str' && t.of.k === 'int' && t.of.s === 1) { const s = toks[p++].v; need('}'); return `sarr(${a},${t.n},${JSON.stringify(s)})`; }
      while (!is('}')) { if (eat('[')) { i = Number(constExpr()); need(']'); need('='); } if (i >= t.n) err(`初期化の値が配列の要素数 ${t.n} より多くあります`); parts.push(partInit(t.of, `(${a}+${i * size(t.of)})`)); i++; if (!eat(',')) break; }
      r = `z0(${a},${size(t)})` + (needCtor(t.of) && i < t.n ? `,${dfltInit(t, a)}` : '') + parts.map(x => ',' + x).join('');
    } else if (t.k === 'struct' && !(t.ctors.length)) {
      const parts = []; let i = 0;
      while (!is('}')) { let f = t.fields[i]; if (eat('.')) { const n = ident(); i = t.fields.findIndex(x => x.n === n); f = t.fields[i]; need('='); } if (!f) err(`${t.n} のメンバーより多い値があります`); parts.push(partInit(f.t, `(${a}+${f.off})`)); i++; if (!eat(',')) break; }
      r = [`z0(${a},${t.s})`, ...t.fields.slice(i).map(f => fieldInit(f, a)).filter(Boolean), ...parts].join(',');
    } else if (t.k === 'struct') {
      const args = []; while (!is('}')) { args.push(assign()); if (!eat(',')) break; }
      const c = pick(t.ctors, args, 1); if (!c) err(`${t.n} に合うコンストラクタがありません`, l); r = callFn(c, [a], args);
    } else if (t.k === 'obj') {
      const parts = []; if (is('}')) { p++; return `inT(${tid(t)},${a})`; }
      while (!is('}')) { const el = t.of, s = tmpAddr(el); parts.push(`${elemInit(el, s)},cadd(${tid(t)},${a},${load(el, s)})`); if (!eat(',')) break; }
      r = `inT(${tid(t)},${a}),${parts.join(',')}`;
    } else { r = is('}') ? store(t, a, t.s === 8 && t.k === 'int' ? '0n' : '0') : initTo(t, a, assign()); }
    need('}'); return r;
  }
  function elemInit(t, a) { return is('{') ? braceInto(t, a) : t.k === 'arr' && tk().t !== 'str' ? err('配列の初期化には { } が要ります') : initTo(t, a, assign()); }
  // 配列・構造体の要素の初期化。内側の { } を省いたとき（int b[2][3] = {1, 2, 3, 4}）は，並んだ値を順に詰める
  function partInit(t, a) {
    if (is('{') || !(t.k === 'arr' || (t.k === 'struct' && !t.pair && !t.ctors.length))) return elemInit(t, a);
    const parts = []; let e = null;
    const go = (t, a) => {
      if (!e && is('{')) { parts.push(braceInto(t, a)); return; }
      if (t.k === 'arr' && !e && tk().t === 'str' && t.of.k === 'int' && t.of.s === 1) { parts.push(initTo(t, a, assign())); return; }
      const sub = t.k === 'arr' ? (i) => (i < t.n ? [t.of, i * size(t.of)] : null) : t.k === 'struct' && !t.pair && !t.ctors.length ? (i) => (t.fields[i] ? [t.fields[i].t, t.fields[i].off] : null) : null;
      if (!e && t.k !== 'arr') e = assign();
      if (!sub || (e && e.t === t)) { const x = e || assign(); e = null; parts.push(initTo(t, a, x)); return; }
      for (let i = 0, s; (s = sub(i)); i++) { if (i) { if (!is(',') || ['}', '.', '['].includes(la().v)) return; p++; } go(s[0], `(${a}+${s[1]})`); }
    };
    go(t, a); return parts.join(',');
  }
  // ( … ) で初期化（( は読み終えている）
  function parenInit(t, a) {
    const l = tk().l;
    if (t.k === 'struct') {
      if (is('{')) { const r = braceInto(t, a); need(')'); return r; }
      const args = argList(t.ctors, 1);
      if (!args.length) return dfltInit(t, a) || `z0(${a},${t.s})`;
      if (args.length === 1 && args[0].t === t) return initTo(t, a, args[0]);
      if (t.pair && args.length === 2) return `z0(${a},${t.s}),${t.fields.map((f, i) => initTo(f.t, `(${a}+${f.off})`, args[i])).join(',')}`;
      const c = pick(t.ctors, args, 1); if (!c) err(`${t.n} に合うコンストラクタがありません`, l); return callFn(c, [a], args);
    }
    if (t.k === 'obj') {
      const args = []; while (!is(')')) { args.push(is('{') ? tmpOf(t.of) : assign()); if (!eat(',')) break; } need(')');
      const id = tid(t);
      if (!args.length || args[0].t.k === 'lam' || args[0].t.k === 'greater') return `inT(${id},${a})`;
      if (args.length === 1 && same(args[0].t, t)) return initTo(t, a, args[0]);
      if (args.length === 1 && isStr(t)) return initTo(t, a, args[0]);
      if (args.length === 2 && decay(args[0]).t.k === 'ptr' && decay(args[1]).t.k === 'ptr') return `inT(${id},${a}),cran(${id},${a},${tid(decay(args[0]).t.to)},${decay(args[0]).js},${decay(args[1]).js})`;
      if (args.length === 2 && args[0].t.k === 'it') return `inT(${id},${a}),crit(${id},${a},${tid(args[0].t.of)},${args[0].js},${args[1].js})`;
      if (isLinear(t) && args[0].t.k === 'int') return `inT(${id},${a}),vrs(${id},${a},${conv(args[0], T.int)},${args[1] ? valOf(args[1], t.of) : 'undefined'})`;
      if (isStr(t) && args.length === 3) return `sset(${a},sget(${args[0].js}).substr(${conv(args[1], T.int)},${conv(args[2], T.int)}))`;
      err(`${tname(t)} はこの形では作れません`, l, 'unsupported');
    }
    const e = is(')') ? E(T.int, '0', { c: 0 }) : assign(); need(')'); return initTo(t, a, e);
  }
  function tmpOf(t) { const a = tmpAddr(t), c = braceInto(t, a); return E(t, `(${c},${load(t, a)})`, { tmp: agg(t) }); }
  const valOf = (e, t) => conv(e, t);

  // ------------------------------------------------ 関数の呼び出し
  function score(f, args, skipN) {
    const ps = f.params.slice(skipN); if (args.length > ps.length || ps.slice(args.length).some(x => x.def == null)) return -1;
    let s = 0;
    for (let i = 0; i < args.length; i++) {
      let t = ps[i].t; const r = t.k === 'ref'; if (r) t = t.to; const a = decay(args[i]).t;
      if (same(a, t) || (a.k === 'struct' && a === t)) s += 4; else if (isNum(a) && isNum(t)) s += a.k === t.k ? 2 : 1; else if (a.k === 'ptr' && t.k === 'ptr') s += 1; else if (a.k === 'nul' && t.k === 'ptr') s += 2; else if (a.k === 'int' && args[i].c === 0 && t.k === 'ptr') s += 0; else if (isStr(t) && a.k === 'ptr') s += 2; else if (a.k === 'lam' && t.k === 'lam') s += 2; else if (a.k === 'struct' && a.pair && t.pair) s += 1; else if (t.k === 'struct' && t.ctors.some(c => c.params.length === 2)) s += 0; else if (f.single) s += 0; else return -1;
    }
    return s;
  }
  const pick = (fs, args, skipN = 0) => { if (fs.length === 1 && fs[0].params.length - skipN >= args.length) fs[0].single = 1; let b = null, bs = -1; for (const f of fs) { const s = score(f, args, skipN); if (s > bs) { bs = s; b = f; } } return b; };
  function argList(fs, skipN = 0) {     // ) まで読む
    const args = []; while (!is(')')) { if (is('{')) { const t = fs?.map(f => f.params[skipN + args.length]?.t).find(x => x && agg(x.k === 'ref' ? x.to : x)); if (!t) err('{ } の型が決まりません'); args.push(tmpOf(t.k === 'ref' ? t.to : t)); } else args.push(assign()); if (!eat(',')) break; } need(')'); return args;
  }
  function callFn(f, pre, args) {
    const ps = f.params.slice(pre.length);
    const js = ps.map((x, i) => {
      let a = args[i]; if (!a) { const b = p, os = scope; scope = globalScope; p = x.def; a = is('{') ? tmpOf(x.t) : assign(); p = b; scope = os; }
      return conv(a, x.t);
    });
    if (fn && fn.id === f.id) recur.add(f.id);
    (fn ? (fn.calls ||= []) : []).push(f.id);
    N++;
    return `${f.js}(${(f.lam ? [f.envJs || 'null'] : []).concat(pre, js).join(',')})`;
  }
  function wrapRet(t, js) {
    if (t.k === 'ref') return lv(t.to, js);
    if (agg(t)) { const a = tmpAddr(t); return E(t, `rv(${size(t)},${a},${js})`, { tmp: 1 }); }
    return E(t, js);
  }
  function callTpl(name, args, l) {
    for (const td of tdefs.get(name)) {
      const bind = new Map();
      const uni = (pt, at) => { if (pt.k === 'ref') return uni(pt.to, at); if (pt.k === 'tp') { if (!bind.has(pt.n)) bind.set(pt.n, at); return true; } if (pt.k === 'ptr' && at.k === 'ptr') return uni(pt.to, at.to); if (pt.k === 'obj' && at.k === 'obj' && pt.cls === at.cls) return pt.args.every((x, i) => uni(x, at.args[i])); return true; };
      if (td.ps.length !== args.length) continue;
      if (!td.ps.every((x, i) => uni(x.t, decay(args[i]).t)) || td.tp.some(n => !bind.has(n))) continue;
      const k = td.tp.map(n => key(bind.get(n))).join(); let f = td.inst.get(k);
      if (!f) {
        const sv = [p, scope, fn, curStruct, loopDepth], old = td.tp.map(n => types.get(n));
        td.tp.forEach(n => types.set(n, bind.get(n))); scope = globalScope; fn = null; p = td.at;
        const sp = spec(), d = declarator(sp.t), ps = params(); f = newFn(name, d.t, ps, td.l); td.inst.set(k, f); fnBody(f);
        td.tp.forEach((n, i) => (old[i] ? types.set(n, old[i]) : types.delete(n)));
        [p, scope, fn, curStruct, loopDepth] = sv;
      }
      return wrapRet(f.ret, callFn(f, [], args));
    }
    err(`${name} に合うテンプレートがありません`, l);
  }
  // 比較関数（sort・priority_queue など）→ (x, y) => 真偽 の JS
  function cmpJS(e, t) {
    if (!e) return `ltf(${tid(t)})`;
    if (e.t.k === 'greater') return `gtf(${tid(t)})`; if (e.t.k === 'less') return `ltf(${tid(t)})`;
    const d = decay(e); if (d.t.k === 'lam') return `lamf(${d.js})`;
    if (e.t.k === 'struct' && e.t.m['operator()']) { const f = e.t.m['operator()'][0]; return `((x,y)=>${f.js}(${e.js},x,y))`; }
    err('比較の方法が分かりません');
  }

  // ------------------------------------------------ 式
  const commonT = (a, b) => { if (a.k === 'flt' || b.k === 'flt') return a.k === 'flt' && a.s === 8 || b.k === 'flt' && b.s === 8 || a.k !== b.k && !(a.s === 4 && a.k === 'flt' || b.s === 4 && b.k === 'flt') ? T.double : T.float; const s = Math.max(a.s, b.s, 4); if (s === 8) return (a.s === 8 && a.u) || (b.s === 8 && b.u) ? T.ulong : T.long; return (a.s === 4 && a.u) || (b.s === 4 && b.u) ? T.uint : T.int; };
  const foldable = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '<<': (a, b) => a << b, '>>': (a, b) => a >> b, '|': (a, b) => a | b, '&': (a, b) => a & b };
  function arith(op, a, b, l) {
    N++;
    a = decay(a); b = decay(b);
    const ov = opOver(op, a, b, l); if (ov) return ov;
    if (['<', '>', '<=', '>=', '==', '!='].includes(op)) {
      const j = op === '==' ? '===' : op === '!=' ? '!==' : op, R = (c) => E(cpp ? T.bool : T.int, `(${c}?1:0)`, { cond: `(${c})` });
      if (isNum(a.t) && isNum(b.t)) { if (a.t.k === 'int' && b.t.k === 'int' && a.t.s >= 4 && b.t.s >= 4 && a.t.u !== b.t.u && a.c == null && b.c == null && commonT(a.t, b.t).u && !usedWarn.has(l)) { usedWarn.add(l); warns.push({ l, m: '符号つきと符号なしの整数を比べています（負の数は大きな正の数として扱われます）' }); } const t = commonT(a.t, b.t); return R(`${conv(a, t)}${j}${conv(b, t)}`); }
      if (isStr(a.t) || isStr(b.t)) return R(`sget(${conv(a, str)})${j}sget(${conv(b, str)})`);
      if (a.t.k === 'it' && b.t.k === 'it') return R(`${a.js}${j}${b.js}`);
      const okp = (x) => isPtr(x.t) || (x.c != null && Number(x.c) === 0) || x.t.k === 'lam'; if (okp(a) && okp(b)) return R(`${a.c != null ? 0 : a.js}${j}${b.c != null ? 0 : b.js}`);
      if (agg(a.t) && same(a.t, b.t)) return R(op === '==' ? `eqT(${tid(a.t)},${a.js},${b.js})` : op === '!=' ? `!eqT(${tid(a.t)},${a.js},${b.js})` : op === '<' ? `ltf(${tid(a.t)})(${a.js},${b.js})` : op === '>' ? `ltf(${tid(a.t)})(${b.js},${a.js})` : op === '<=' ? `!ltf(${tid(a.t)})(${b.js},${a.js})` : `!ltf(${tid(a.t)})(${a.js},${b.js})`);
      err(`${tname(a.t)} と ${tname(b.t)} は比べられません`, l);
    }
    if (op === '+' && (isStr(a.t) || isStr(b.t))) { const s = (e) => (isStr(e.t) ? `sget(${e.js})` : e.t.k === 'int' ? `String.fromCharCode(${e.js}&255)` : `cstr(${e.js})`); const t = tmpAddr(str); return E(str, `sset(${t},${s(a)}+${s(b)})`, { tmp: 1 }); }
    if (a.t.k === 'ptr' && b.t.k === 'int' && (op === '+' || op === '-')) return E(a.t, `(${a.js}${op}${big(b.t) ? `Number(${b.js})` : b.js}*${size(a.t.to, l)})`);
    if (b.t.k === 'ptr' && a.t.k === 'int' && op === '+') return arith('+', b, a, l);
    if (a.t.k === 'ptr' && b.t.k === 'ptr' && op === '-') return E(T.long, `BigInt(Math.trunc((${a.js}-${b.js})/${size(a.t.to, l)}))`);
    if (!isNum(a.t) || !isNum(b.t)) err(`「${op}」を ${tname(a.t)} と ${tname(b.t)} には使えません`, l);
    let t = commonT(a.t, b.t);
    if (op === '<<' || op === '>>') t = a.t.s < 4 ? T.int : a.t;
    if (a.c != null && b.c != null && t.k === 'int' && foldable[op] && !((op === '<<' || op === '>>') && (b.c < 0 || b.c > 63))) { let v = foldable[op](BigInt(a.c), BigInt(b.c)); const w = t.s === 8 ? BigInt.asIntN(64, v) : t.u ? BigInt.asUintN(32, v) : BigInt.asIntN(32, v); if (w === v || t.u) { v = t.s === 8 ? w : Number(w); return E(t, t.s === 8 ? `${v < 0 ? `(${v}n)` : v + 'n'}` : `${v < 0 ? `(${v})` : v}`, { c: v }); } }
    const x = conv(a, t), y = op === '<<' || op === '>>' ? (t.s === 8 ? conv(b, T.long) : conv(b, T.int)) : conv(b, t);
    if (t.k === 'flt') { if (op === '%' || '&|^'.includes(op) || op === '<<' || op === '>>') err(`「${op}」は小数には使えません`, l); const r = `(${x}${op}${y})`; return E(t, t.s === 4 ? `Math.fround${r}` : r); }
    if (b.c != null && Number(b.c) === 0 && (op === '/' || op === '%')) err('0 で割っています', l);
    if (t.s === 8) { const w = (s) => `BigInt.as${t.u ? 'Uint' : 'Int'}N(64,${s})`; return E(t, op === '/' && !t.u ? `ov8(${x}/nz(${y},${l}),${l})` : op === '/' || op === '%' ? w(`${x}${op}nz(${y},${l})`) : op === '<<' || op === '>>' ? w(`${op === '<<' && !t.u && !cpp ? `shl8(${x},${y},${l})` : x}${op}sh8(${y},${l})`) : t.u ? w(`${x}${op}${y}`) : '+-*'.includes(op) ? `ov8(${x}${op}${y},${l})` : w(`${x}${op}${y}`)); }
    const U = t.u;
    switch (op) {
      case '+': case '-': return E(t, U ? `(${x}${op}${y}>>>0)` : `ov4(${x}${op}${y},${l})`);
      case '*': return E(t, U ? `(Math.imul(${x},${y})>>>0)` : `mul4(${x},${y},${l})`);
      case '/': return E(t, U ? `(${x}/nz(${y},${l})>>>0)` : `ov4(Math.trunc(${x}/nz(${y},${l})),${l})`);
      case '%': return E(t, U ? `(${x}%nz(${y},${l})>>>0)` : `md4(${x},nz(${y},${l}),${l})`);
      case '>>': return E(t, `(${x}${U ? '>>>' : '>>'}sh(${y},${l}))`);
      case '<<': return E(t, U ? `(${x}<<sh(${y},${l})>>>0)` : cpp ? `(${x}<<sh(${y},${l}))` : `shl4(${x},${y},${l})`);
      default: return E(t, `(${x}${op}${y}${U ? '>>>0' : ''})`);
    }
  }
  function opOver(op, a, b) {
    if (!cpp || (a.t.k !== 'struct' && b.t.k !== 'struct')) return null;
    const m = a.t.k === 'struct' && a.t.m['operator' + op]; if (m) { const f = pick(m, [b], 1); if (f) return wrapRet(f.ret, callFn(f, [a.js], [b])); }
    const g = globalScope.vars.get('operator' + op); if (g) { const f = pick(g.fs.map(x => { delete x.single; return x; }), [a, b]); if (f && score(f, [a, b], 0) >= 4) return wrapRet(f.ret, callFn(f, [], [a, b])); }
    if (op === '!=' && a.t.k === 'struct' && a.t.m['operator==']) { const r = opOver('==', a, b); return E(T.bool, `(${r.js}?0:1)`); }
    if (op === '>' && a.t === b.t && !a.t.pair) { const r = opOver('<', b, a); if (r) return r; }
    return null;
  }
  function expr() { let e = assign(); while (is(',')) { p++; const f = assign(); e = { ...f, js: `(${e.js},${f.js})`, lv: f.lv && `(${e.js},${f.lv})`, c: undefined, cond: undefined }; } return e; }
  function assign() {
    const l = tk().l, a = cond();
    if (tk().t === 'op' && ASSIGN.has(tk().v)) {
      const op = toks[p++].v;
      if (!a.lv || a.t.k === 'arr') err(a.t.k === 'arr' ? '配列にまとめて代入はできません' : a.ro ? '値でキャプチャした変数は書きかえられません（[&] で参照にするか mutable を付けます）' : '左辺に代入できません', l);
      N++;
      if (op === '=') {
        if (is('{')) { const t = tmpOf(a.t); return asg(a, t); }
        return asg(a, assign());
      }
      const b = assign(), o = op.slice(0, -1);
      if (a.t.k === 'struct') { const m = a.t.m['operator' + op]; if (m) { const f = pick(m, [b], 1); return wrapRet(f.ret, callFn(f, [a.js], [b])); } }
      if (isStr(a.t) && o === '+') { const s = decay(b); return { t: str, lv: a.lv, js: `sadd(${a.lv},${isStr(s.t) ? `sget(${s.js})` : s.t.k === 'int' ? `String.fromCharCode(${s.js}&255)` : `cstr(${s.js})`})` }; }
      const j = jt(), v = arith(o, lv(a.t, j), b, l);
      const js = `(${j}=${a.lv},${store(a.t, j, conv({ ...v, cast: 1 }, a.t))})`;
      return { t: a.t, js, lv: agg(a.t) ? js : undefined };
    }
    return a;
  }
  function asg(a, b) {
    if (agg(a.t)) { const v = conv(b, a.t); return { t: a.t, lv: `asT(${tid(a.t)},${a.lv},${v})`, js: `asT(${tid(a.t)},${a.lv},${v})` }; }
    return { t: a.t, js: store(a.t, a.lv, conv(b, a.t)), asg: 1 };
  }
  function cond() {
    const l = tk().l, c = bin(0);
    if (!eat('?')) return c;
    const a = expr(); need(':'); const b = assign(); N++;
    const A = decay(a), B = decay(b); let t = same(A.t, B.t) ? A.t : isNum(A.t) && isNum(B.t) ? commonT(A.t, B.t) : A.t.k === 'ptr' ? A.t : B.t.k === 'ptr' ? B.t : isStr(A.t) || isStr(B.t) ? str : err(`? : の2つの値の型が違います（${tname(A.t)} と ${tname(B.t)}）`, l);
    const tst = trace ? `da(RD.length,${truth(c, l)})` : truth(c, l);
    if (a.lv && b.lv && same(a.t, b.t) && !agg(a.t)) return lv(a.t, `(${tst}?${a.lv}:${b.lv})`);
    return E(t, `(${tst}?${conv(A, t)}:${conv(B, t)})`);
  }
  function bin(min) {
    let a = unary();
    for (;;) {
      const o = tk(); if (o.t !== 'op' || !(o.v in PREC) || PREC[o.v] < min) return a;
      if (noGt && o.v === '>') return a;
      p++; const l = o.l;
      if ((o.v === '<<' && a.t.k === 'cout') || (o.v === '>>' && a.t.k === 'cin')) { a = o.v === '<<' ? outE(a, bin(PREC['<<'] + 1), l) : inE(a, bin(PREC['>>'] + 1), l); continue; }
      const b = bin(PREC[o.v] + 1);
      if (o.v === '&&' || o.v === '||') { N++; const c = `(${truth(a, l)}${o.v}${truth(b, l)})`; a = E(cpp ? T.bool : T.int, `(${c}?1:0)`, { cond: c }); } else a = arith(o.v, a, b, l);
    }
  }
  let noGt = false;
  function outE(a, e, l) {
    e = decay(e); const t = e.t, S = a.s || 'OUT'; let s;
    N++;
    if (t.k === 'manip') s = e.js;
    else if (isStr(t)) s = `W(sget(${e.js}))`; else if (t.k === 'int') s = t.s === 1 && !t.b ? `W(String.fromCharCode(${e.js}&255))` : `W(String(${e.js}))`;
    else if (t.k === 'flt') s = `W(fl(${e.js}))`; else if (t.k === 'ptr') s = t.to.k === 'int' && t.to.s === 1 ? `W(cstr(${e.js}))` : `W('0x'+(${e.js}).toString(16))`;
    else { const g = globalScope.vars.get('operator<<'); const f = g && pick(g.fs, [E(T.cout, '0'), e]); if (f) return { ...a, js: `(${a.js},${callFn(f, [], [a, e])})` }; err(`cout で ${tname(t)} は表示できません`, l); }
    return { ...a, js: `(${a.js},${S === 'ERR' ? s.replace(/^W\(/, 'WE(') : s})` };
  }
  const argTy = (as) => `[${as.map(x => JSON.stringify(x.t.k === 'flt' ? 'f' : x.t.k === 'int' ? (x.t.s === 8 ? 'l' : 'i') : 'p')).join(',')}]`;
  // cin・cout のメンバー関数。知らないものは，黙って読み飛ばさずに「使えない」と伝える
  function ioMethod(e, n, as, l) {
    const V = (js) => E(T.void, `(${e.js},${js})`), B = (js) => E(T.bool, `(${e.js},${js}?1:0)`, { cond: `(${e.js},${js})` }), i = (k) => conv(as[k], T.int);
    if (['tie', 'sync_with_stdio', 'flush', 'imbue', 'unsetf'].includes(n)) return E(T.int, '0');
    if (e.t.k === 'cout') { const f = { precision: 'prc', width: 'stw', fill: 'stf' }[n]; if (f && as.length === 1) return V(`${f}(${i(0)})`); if (n === 'put' && as.length === 1) return { ...e, js: `(${e.js},${e.s === 'ERR' ? 'WE' : 'W'}(String.fromCharCode(${i(0)}&255)))` }; } else {
      if (n === 'get' && !as.length) return E(T.int, `(${e.js},gch())`); if (n === 'peek' && !as.length) return E(T.int, `(${e.js},pch())`);
      if (n === 'get' && as.length === 1 && as[0].lv && as[0].t.k === 'int' && as[0].t.s === 1) { const j = jt(); return { ...e, js: `(${e.js},${j}=gcn(),cinst()&&${store(as[0].t, as[0].lv, conv(E(T.int, j), as[0].t))})` }; }
      if (n === 'ignore' && as.length <= 2) return V(`ign(${as[0] ? `Number(${as[0].js})` : 1},${as[1] ? i(1) : -1})`);
      if (n === 'clear' && !as.length) return V('cclr()'); if (n === 'fail') return B('!cinok()'); if (n === 'good') return B('(cinok()&&!EOFR)'); if (n === 'eof') return B('cineof()');
    }
    return err(`${e.t.k === 'cin' ? 'cin' : 'cout'}.${n} は内蔵の実行系では使えません`, l, 'unsupported');
  }
  function inE(a, e, l) {
    if (!e.lv) err('cin >> の右には変数を書きます', l);
    const t = e.t; let r = t.k === 'int' ? (t.s === 1 && !t.b ? 'rdc()' : t.s === 8 ? `rdI(${t.u || 0})` : t.b ? 'rdi(0,1)' : t.u ? `rdi(0,${2 ** (8 * t.s) - 1})` : `rdi(${-(2 ** (8 * t.s - 1))},${2 ** (8 * t.s - 1) - 1})`) : t.k === 'flt' ? 'rdf()' : isStr(t) ? 'rds()' : err(`cin で ${tname(t)} は読めません`, l);
    const j = jt(); N++;
    return { ...a, js: `(${a.js},${j}=${r},cinst()&&${isStr(t) ? `sset(${e.lv},${j})` : store(t, e.lv, conv(E(t.k === 'int' && t.s < 8 && t.s !== 4 ? T.int : t, j), t))})` };
  }
  function unary() {
    const t = tk(), l = t.l;
    if (t.t === 'op') switch (t.v) {
      case '+': { p++; const e = unary(); return e; }
      case '-': { p++; const e = unary(); if (e.c != null) { const v = -e.c; return E(e.t, typeof v === 'bigint' ? `(${v}n)` : `(${v})`, { c: v === 0 ? 0 : v }); } if (!isNum(e.t)) return arith('-', E(T.int, '0', { c: 0 }), e, l); N++; return e.t.k === 'flt' ? E(e.t, `(-${e.js})`) : arith('-', E(T.int, '0', { c: 0 }), e, l); }
      case '!': { p++; const e = unary(); N++; const c = `!(${truth(e, l)})`; return E(cpp ? T.bool : T.int, `(${c}?1:0)`, { cond: `(${c})` }); }
      case '~': { p++; const e = unary(); if (e.t.k !== 'int') err('「~」は整数に使います', l); N++; const tt = e.t.s < 4 ? T.int : e.t; return E(tt, tt.s === 8 ? `BigInt.as${tt.u ? 'Uint' : 'Int'}N(64,~${conv(e, tt)})` : `(~${e.js}${tt.u ? '>>>0' : ''})`, e.c != null && tt.s === 4 ? { c: tt.u ? ~e.c >>> 0 : ~e.c } : {}); }
      case '*': { p++; const e = decay(unary()); if (e.t.k === 'it') return lv(e.t.of, e.js); if (e.t.k !== 'ptr') err(`「*」はポインタに使います（${tname(e.t)} です）`, l); N++; if (e.t.to.k === 'void') err('void* の中身は読めません', l); return adr(lv(e.t.to, e.js)); }
      case '&': { p++; const e = unary(); if (e.t.k === 'fns') return decay(e); if (!e.lv) err('「&」は変数に使います', l); return E(ptr(e.t), e.lv); }
      case '++': case '--': { p++; return incdec(unary(), t.v[0], true, l); }
      case '(': if (isType(p + 1)) { p++; const ty = typeName(); need(')'); if (ty.k === 'struct' && is('{')) return tmpOf(ty); return castE(unary(), ty, l); } break;
      case '[': if (cpp) return lambda(); break;
      default:
    }
    if (t.t === 'id') {
      if (t.v === 'sizeof') { p++; let ty; if (is('(') && isType(p + 1)) { p++; ty = typeName(); need(')'); } else { const n = N; ty = unary().t; N = n; } const s = size(ty, l); return E(T.ulong, s + 'n', { c: BigInt(s) }); }
      if (cpp && t.v === 'new') return newE();
      if (cpp && t.v === 'delete') { p++; const ar = is('[') ? (p++, need(']'), 1) : 0; const e = decay(unary()); if (e.t.k !== 'ptr') err('delete はポインタに使います', l); return E(T.void, `del(${e.js},${ar},${l},${tid(e.t.to)})`); }
      if (cpp && /^(static|reinterpret|const)_cast$/.test(t.v)) { p++; need('<'); const ty = typeName(); closeAngle(); need('('); const e = expr(); need(')'); return postfix(castE(e, ty, l)); }
    }
    return postfix(primary());
  }
  function castE(e, ty, l) { if (ty.k === 'void') return E(T.void, e.js); e = { ...decay(e), cast: 1 }; if (e.c != null && ty.k === 'int' && e.t.k === 'int' && !ty.b) { const v = ty.u ? BigInt.asUintN(ty.s * 8, BigInt(e.c)) : BigInt.asIntN(ty.s * 8, BigInt(e.c)); return E(ty, ty.s === 8 ? `(${v}n)` : `(${v})`, { c: ty.s === 8 ? v : Number(v) }); } const js = conv(e, ty, l); return E(ty, js, agg(ty) ? { tmp: e.tmp || !same(e.t, ty) } : {}); }
  function incdec(e, o, pre, l) {
    if (!e.lv) err(e.ro ? '値でキャプチャした変数は書きかえられません（[&] で参照にするか mutable を付けます）' : `「${o}${o}」は変数に使います`, l); N++;
    if (e.t.k === 'it') { const j = jt(); return E(e.t, pre ? `(${j}=${e.lv},sp(${j},itn(lp(${j}),${o === '+' ? 1 : -1})))` : `itp(${e.lv},${o === '+' ? 1 : -1})`); }
    if (!isNum(e.t) && e.t.k !== 'ptr') err(`「${o}${o}」を ${tname(e.t)} には使えません`, l);
    const j = jt(), one = E(T.int, '1', { c: 1 });
    if (pre) { const s = store(e.t, j, conv({ ...arith(o, lv(e.t, j), one, l), cast: 1 }, e.t)); return { t: e.t, lv: `(${j}=${e.lv},${s},${j})`, js: `(${j}=${e.lv},${s})` }; }
    const k = jt(); return E(e.t, `(${j}=${e.lv},${k}=${load(e.t, j)},${store(e.t, j, conv({ ...arith(o, E(e.t, k), one, l), cast: 1 }, e.t))},${k})`);
  }
  function newE() {
    const l = tk().l; p++; const s = spec(); let t = s.t; while (eat('*')) t = ptr(t);
    const id = tid(t), sz = size(t, l);
    if (eat('[')) { const n = expr(); need(']'); let z = ''; if (eat('(')) { need(')'); z = 1; } else if (is('{') && la().v === '}') { p += 2; z = 1; } const dc = defCtor(t); return E(ptr(t), `nwa(${id},${conv(n, T.long)},${sz},${l},${z || 0},${dc || 'null'})`); }
    const j = jt(); const init = is('{') ? braceInto(t, j) : eat('(') ? parenInit(t, j) : dfltInit(t, j);
    return E(ptr(t), `(${j}=nw(${id},${sz},${l}),${init ? init + ',' : ''}${j})`);
  }
  function lambda() {
    const l = tk().l; need('['); let all = false; const names = new Set();
    while (!is(']')) {
      if (is('=') && [',', ']'].includes(la().v)) { all = true; p++; } else if (eat('&')) { if (tk().t === 'id') { ident(); if (is('=')) unsup('[&x = 式] のキャプチャ', l); } } else { eat('*'); const n = ident(); if (is('=')) unsup('[x = 式] のキャプチャ', l); if (n !== 'this') { const v = lookup(n); if (!v) err(`${n} は宣言されていません`, l); names.add(v); } }
      if (!eat(',')) break;
    }
    const refs = new Set(); { let q = p - 1; while (toks[q].v !== '[' || toks[q].t !== 'op') { if (toks[q].t === 'id' && toks[q - 1].v === '&') refs.add(lookup(toks[q].v)); q--; } } need(']');
    const ps = is('(') ? params() : [], mut = eat('mutable'); let ret = T.auto; if (eat('->')) ret = typeName();
    if (ps.some(x => x.t.k === 'auto' || (x.t.k === 'ref' && x.t.to.k === 'auto'))) unsup('引数が auto のラムダ', l);
    const f = newFn('ラムダ', ret, ps, l); f.lam = 1; f.parent = fn; f.mut = mut; f.caps = new Map(); f.capSize = 0; f.byVal = (v) => names.has(v) || (all && !refs.has(v)); f.depth = (fn?.depth ?? 0) + (fn ? 1 : 0); if (!fn) { fn = { depth: 0, frame: 0, vars: [], tmp: 0 }; f.depth = 1; }
    fnBody(f); if (f.ret.k === 'auto') f.ret = T.void;
    const T0 = { k: 'lam', ret: f.ret, params: ps.map(x => x.t) }, e0 = f.depth > 1 ? 'fp,env' : 'fp';
    if (!f.caps.size) return E(T0, `mkl(${f.id},{${e0}})`);
    const j = jt(), cp = [...f.caps].map(([v, c]) => `cpT(${tid(c.t)},${j}+${c.off},${c.src})`);   // 作った時点の値を写し取る
    return E(T0, `(${j}=hal(${f.capSize},'cpp'),${cp.join(',')},mkl(${f.id},{${e0},cap:${j}}))`);
  }
  function primary() {
    const t = tk(), l = t.l; p++;
    if (t.t === 'num') return E(t.ty, typeof t.n === 'bigint' ? t.n + 'n' : String(t.n), t.ty.k === 'int' ? { c: t.n } : { cf: t.n });
    if (t.t === 'chr') return E(cpp ? T.char : T.int, `${t.v < 0 ? `(${t.v})` : t.v}`, { c: t.v });
    if (t.t === 'str') { let s = strs.find(x => x.v === t.v); if (!s) { s = { v: t.v, off: galloc(arr(T.char, t.v.length + 1), null) }; strs.push(s); } return { t: arr(T.char, t.v.length + 1), js: String(s.off), str: t.v }; }
    if (t.v === '(') { const g = noGt; noGt = false; const e = expr(); noGt = g; need(')'); return { ...e, asg: undefined }; }
    if (t.t === 'id') {
      const v = lookup(t.v);
      if (v) return v.k === 'const' ? E(v.t, String(v.v), { c: v.v }) : v.k === 'js' ? E(v.t, v.js) : v.k === 'fn' ? { t: { k: 'fns', fs: v.fs }, fs: v.fs } : capVar(v) || { ...lv(v.t, addrOf(v)), vn: t.v };
      if (curStruct && fn) { const f = curStruct.fields?.find(x => x.n === t.v), th = lookup('this'); if (f && th) return { ...lv(f.t, `(lp(${addrOf(th)})+${f.off})`), vn: t.v }; if (curStruct.m[t.v] && is('(')) { p++; const fs = curStruct.m[t.v], as = argList(fs, 1), g = pick(fs, as, 1) || err(`${t.v} の引数が合いません`, l); return wrapRet(g.ret, callFn(g, [`lp(${addrOf(th)})`], as)); } }
      if (t.v in CONSTS) { const [c, ty] = CONSTS[t.v]; return E(ty, typeof c === 'bigint' ? `(${c}n)` : `(${c})`, ty.k === 'int' ? { c } : {}); }
      switch (t.v) {
        case 'true': return E(T.bool, '1', { c: 1, cond: 'true' }); case 'false': return E(T.bool, '0', { c: 0, cond: 'false' });
        case 'NULL': case 'nullptr': return E(T.nul, '0');
        case 'stdin': case 'stdout': case 'stderr': return E(ptr(T.void), t.v === 'stderr' ? '2' : '1');
        default:
      }
      if (cpp) {
        if (t.v === 'cin') return E(T.cin, '0'); if (t.v === 'cout') return E(T.cout, '0'); if (t.v === 'cerr' || t.v === 'clog') return E(T.cout, '0', { s: 'ERR' });
        if (t.v === 'endl') return E(T.manip, "W('\\n')"); if (t.v === 'fixed') return E(T.manip, 'fx(1)'); if (t.v === 'flush' || t.v === 'ws') return E(T.manip, '0'); if (t.v === 'boolalpha') unsup('boolalpha', l);
        if (t.v === 'string' && is('::')) { p++; ident(); return E(T.ulong, '18446744073709551615n', { c: 18446744073709551615n }); }
        if (t.v === 'ios' || t.v === 'ios_base') { need('::'); ident(); if (eat('(')) argList(); return E(T.int, '0'); }
        if (t.v === 'numeric_limits') { need('<'); const ty = typeName(); closeAngle(); need('::'); const w = ident(); need('('); need(')'); if (ty.k === 'flt') return E(ty, w === 'max' ? String(Number.MAX_VALUE) : w === 'infinity' ? 'Infinity' : w === 'lowest' ? `(-${Number.MAX_VALUE})` : '2.220446049250313e-16'); const b = ty.s * 8, v = w === 'max' ? (1n << BigInt(b - (ty.u ? 0 : 1))) - 1n : ty.u ? 0n : -(1n << BigInt(b - 1)); return E(ty, ty.s === 8 ? `(${v}n)` : `(${v})`, { c: ty.s === 8 ? v : Number(v) }); }
        p--; if (isType()) {          // 型(…)・型{…}
          const ty = spec().t; if (is('{')) return tmpOf(ty); need('(');
          if (ty.k === 'greater' || ty.k === 'less') { need(')'); return E(ty, '0'); }
          if (agg(ty)) { const a = tmpAddr(ty), c = parenInit(ty, a); return E(ty, `(${c},${a})`, { tmp: 1 }); }
          const e = is(')') ? E(T.int, '0', { c: 0 }) : expr(); need(')'); return castE(e, ty, l);
        } p++;
        if (tdefs.has(t.v)) { if (eat('<')) { while (!is('>')) { typeName(); if (!eat(',')) break; } closeAngle(); } need('('); return callTpl(t.v, argList(), l); }
      }
      if (is('(') || (cpp && is('<') && ['max', 'min', 'get'].includes(t.v))) return lib(t.v, l);
      err(`${t.v} は宣言されていません`, l);
    }
    err(t.t === 'eof' ? 'プログラムが途中で終わっています（ } が足りないかもしれません）' : `ここに「${t.v}」は書けません`, l);
  }
  // 値でキャプチャした変数は，mutable でなければ書きかえられない
  function capVar(v) { const c = capOf(v); if (!c) return null; const e = lv(c.t, c.a); return c.mut || agg(c.t) ? e : { ...e, lv: undefined, ro: 1 }; }
  function index(a, i, l) {
    N++;
    if (a.t.k === 'struct' && a.t.m['operator[]']) { const f = a.t.m['operator[]'][0]; return wrapRet(f.ret, callFn(f, [a.js], [i])); }
    if (a.t.k === 'obj') {
      if (isLinear(a.t)) { if (!['vector', 'string', 'deque'].includes(a.t.cls)) err(`${a.t.cls} には [ ] を使えません`, l); return lv(a.t.of, `vat(${a.js},${conv(i, T.int)},${size(a.t.of)},${l})`); }
      if (isMap(a.t)) return lv(a.t.args[1], `mat(${tid(a.t)},${a.js},${valOf(i, a.t.args[0])})`);
      err(`${a.t.cls} には [ ] を使えません`, l);
    }
    if (a.t.k === 'arr') { if (i.t.k !== 'int') err('添字は整数にします', l); return lv(a.t.of, `(${a.js}+ix(${conv(i, T.int)},${a.t.n},${l})*${size(a.t.of)})`); }
    const b = decay(a); if (b.t.k === 'ptr' && i.t.k === 'int') { if (b.t.to.k === 'void') err('void* には [ ] を使えません', l); return lv(b.t.to, `(${b.js}+${big(i.t) ? `Number(${i.js})` : i.js}*${size(b.t.to, l)})`); }
    err(`${tname(a.t)} には [ ] を使えません`, l);
  }
  // トレースでは，番地を求めるために読んだ分（添字など）を，値になった読み取りと分ける
  const adr = (e) => (trace && e.lv && !agg(e.t) && e.js === load(e.t, e.lv) ? lv(e.t, `da(RD.length,${e.lv})`) : e);
  function postfix(e) {
    for (;;) {
      const l = tk().l;
      if (eat('[')) { const g = noGt; noGt = false; const i = is('{') && isMap(e.t) ? tmpOf(e.t.args[0]) : expr(); noGt = g; need(']'); e = adr(index(e, i, l)); continue; }
      if (is('(')) {
        if (e.fs) { p++; const as = argList(e.fs), f = pick(e.fs, as); if (!f) err(`${e.fs[0].n} の引数が合いません（${e.fs[0].params.length}個の引数：${e.fs[0].params.map(x => tname(x.t)).join(', ')}）`, l); e = wrapRet(f.ret, callFn(f, [], as)); continue; }
        if (e.t.k === 'lam') { p++; const ps = e.t.params, as = argList([{ params: ps.map(t => ({ t })) }]); if (as.length !== ps.length) err('引数の数が合いません', l); N++; e = wrapRet(e.t.ret, `lamf(${e.js})(${as.map((a, i) => conv(a, ps[i])).join(',')})`); continue; }
        if (e.t.k === 'struct' && e.t.m['operator()']) { p++; const fs = e.t.m['operator()'], as = argList(fs, 1), f = pick(fs, as, 1) || err('引数が合いません', l); e = wrapRet(f.ret, callFn(f, [e.js], as)); continue; }
        err('関数ではないものを呼び出しています', l);
      }
      if (is('.') || is('->')) {
        const ar = toks[p++].v === '->'; let t = e.t, a = e.js;
        if (ar) { if (t.k === 'it') t = t.of; else { e = decay(e); if (e.t.k !== 'ptr') err(`「->」はポインタに使います（${tname(e.t)} には「.」）`, l); t = e.t.to; a = e.js; } N++; } else if (t.k === 'ptr') err('ポインタのメンバーには「->」を使います', l);
        const n = ident();
        if (t.k === 'cin' || t.k === 'cout') { need('('); e = ioMethod(e, n, argList(), l); continue; }
        if (t.k === 'obj') { need('('); e = method(t, a, n, l); continue; }
        if (t.k !== 'struct') err(`${tname(t)} には「${n}」というメンバーはありません`, l);
        if (!t.fields) err(`構造体 ${t.n} の定義がまだありません`, l);
        const f = t.fields.find(x => x.n === n);
        if (f) { e = lv(f.t, `(${a}+${f.off})`); continue; }
        if (t.m[n]) { need('('); const fs = t.m[n], as = argList(fs, 1), g = pick(fs, as, 1) || err(`${n} の引数が合いません`, l); e = wrapRet(g.ret, callFn(g, [a], as)); continue; }
        err(`${t.n} に「${n}」というメンバーはありません`, l);
      }
      if (is('++') || is('--')) { const o = toks[p++].v[0]; e = incdec(e, o, false, l); continue; }
      return e;
    }
  }
  // ------------------------------------------------ コンテナのメンバー関数
  function method(t, a, n, l) {
    const id = tid(t), el = t.of, cls = t.cls, es = size(el), K = t.args[0];
    const args = []; while (!is(')')) { args.push(is('{') ? tmpOf(n === 'find' || n === 'count' || n === 'erase' ? K : el) : assign()); if (!eat(',')) break; } need(')');
    const I = (js) => E(T.ulong, `BigInt(${js})`), V = (js) => E(T.void, js), B = (c) => E(T.bool, `(${c}?1:0)`, { cond: `(${c})` }), i32 = (e) => conv(e, T.int), v0 = () => (args[0] ? valOf(args[0], el) : err(`${n} には値が要ります`, l));
    N++;
    if (n === 'size' || (n === 'length' && isStr(t))) return I(`csz(${id},${a})`);
    if (n === 'empty') return B(`csz(${id},${a})===0`);
    if (n === 'clear') return V(`ccl(${id},${a})`);
    if (n === 'swap') return V(`swb(${a},${args[0].js},${size(t)})`);
    const it = (js) => E({ k: 'it', of: el, s: 8 }, js);
    if (isLinear(t)) {
      const at = (i) => lv(el, `vat(${a},${i},${es},${l})`), last = `(li4(${a}+8)-1)`;
      switch (n) {
        case 'push_back': case 'emplace_back': case 'push': case 'emplace': {
          if (n.startsWith('emplace') && el.k === 'struct' && (args.length !== 1 || args[0].t !== el)) { const s = tmpAddr(el); const init = el.pair ? `z0(${s},${el.s}),${el.fields.map((f, i) => initTo(f.t, `(${s}+${f.off})`, args[i])).join(',')}` : el.ctors.length ? callFn(pick(el.ctors, args, 1), [s], args) : err('emplace に合うコンストラクタがありません', l); args.splice(0, args.length, E(el, `(${init},${s})`, { tmp: 1 })); }
          if (cls === 'priority_queue') return V(`pqp(${id},${a},${v0()},${cmpJS(t.cmp && E(t.cmp, '0'), el)})`);
          return V(`vpu(${id},${a},${v0()})`);
        }
        case 'push_front': return V(`vpf(${id},${a},${v0()})`);
        case 'pop': if (cls === 'priority_queue') return V(`pqo(${id},${a},${cmpJS(t.cmp && E(t.cmp, '0'), el)},${l})`); return V(cls === 'queue' ? `vsh(${id},${a},${l})` : `vpo(${id},${a},${l})`);
        case 'pop_back': return V(`vpo(${id},${a},${l})`); case 'pop_front': return V(`vsh(${id},${a},${l})`);
        case 'top': return at(cls === 'priority_queue' ? '0' : last); case 'front': return at('0'); case 'back': return at(last);
        case 'at': return at(i32(args[0]));
        case 'begin': return E(ptr(el), `vbe(${a},${es})`); case 'end': return E(ptr(el), `(vbe(${a},${es})+li4(${a}+8)*${es})`);
        case 'rbegin': return E({ k: 'rit', to: el }, `(vbe(${a},${es})+li4(${a}+8)*${es})`); case 'rend': return E({ k: 'rit', to: el }, `vbe(${a},${es})`);
        case 'resize': case 'assign': return args[0].t.k === 'int' ? V(`${n === 'assign' ? `ccl(${id},${a}),` : ''}vrs(${id},${a},${i32(args[0])},${args[1] ? valOf(args[1], el) : 'undefined'})`) : V(`cran(${id},ccl(${id},${a}),${tid(el)},${args[0].js},${args[1].js})`);
        case 'reserve': return V(`vrv(${id},${a},${i32(args[0])})`); case 'capacity': return I(`li4(${a}+12)`); case 'shrink_to_fit': return V('0');
        case 'data': return E(ptr(el), `vbe(${a},${es})`);
        case 'insert': return isStr(t) ? V(`sins(${a},${i32(args[0])},sget(${conv(args[1], str)}))`) : args.length === 3 ? V(`vinr(${id},${a},${args[0].js},${args[1].js},${args[2].js})`) : E(ptr(el), `vin(${id},${a},${args[0].js},${valOf(args[1], el)})`);
        case 'erase': return isStr(t) && args[0].t.k === 'int' ? V(`serb(${a},${i32(args[0])},${args[1] ? i32(args[1]) : 1e9})`) : E(ptr(el), `ver(${id},${a},${args[0].js},${args[1] ? args[1].js : 0})`);
        default:
      }
      if (isStr(t)) switch (n) {
        case 'substr': { const s = tmpAddr(str); return E(str, `sset(${s},ssub(${a},${args[0] ? i32(args[0]) : 0},${args[1] ? i32(args[1]) : 'undefined'},${l}))`, { tmp: 1 }); }
        case 'c_str': return E(ptr(T.char), `cst0(${a})`);
        case 'find': case 'rfind': { const s = decay(args[0]); return E(T.ulong, `BigInt.asUintN(64,BigInt(sget(${a}).${n === 'find' ? 'indexOf' : 'lastIndexOf'}(${s.t.k === 'int' ? `String.fromCharCode(${s.js}&255)` : `sget(${conv(s, str)})`}${args[1] ? ',' + i32(args[1]) : ''})))`); }
        case 'compare': return E(T.int, `scmp(sget(${a}),sget(${conv(args[0], str)}))`);
        case 'append': return E(str, `sadd(${a},sget(${conv(args[0], str)}))`, { lv: a });
        default:
      }
    } else {
      const Kv = () => valOf(args[0], K);
      switch (n) {
        case 'insert': case 'emplace': {
          if (args.length === 2 && isMap(t)) return V(`(mhas(${id},${a},${Kv()})||${store(t.args[1], `mat(${id},${a},${Kv()})`, valOf(args[1], t.args[1]))})`);
          const pt = mkPair({ ...it('0').t }, T.bool), s = tmpAddr(pt); tid(pt); return E(pt, `mins(${id},${a},${v0()},${s})`, { tmp: 1 });
        }
        case 'count': return E(T.ulong, `BigInt(mcnt(${id},${a},${Kv()}))`); case 'contains': return B(`mhas(${id},${a},${Kv()})`);
        case 'find': return it(`mfi(${id},${a},${Kv()})`); case 'begin': return it(`mbe(${a},0)`); case 'end': return it('0'); case 'rbegin': return it(`mbe(${a},-1)`);
        case 'erase': return args[0].t.k === 'it' ? it(`mei(${id},${a},${args[0].js})`) : E(T.ulong, `BigInt(mer(${id},${a},${Kv()}))`);
        case 'at': return lv(t.args[1], `mat(${id},${a},${Kv()},${l})`);
        case 'lower_bound': case 'upper_bound': return it(`mlb(${id},${a},${Kv()},${n === 'upper_bound'})`);
        default:
      }
    }
    err(`${cls} の ${n} は内蔵の実行系では使えません`, l, 'unsupported');
  }
  // ------------------------------------------------ 標準ライブラリ
  function lib(n, l) {
    let ta = null; if (eat('<')) { ta = typeName(); closeAngle(); } need('(');
    if (invMode && (n === 'forall' || n === 'exists')) {
      const v = ident(); need(','); const a = assign(); need(','); const b = assign(); need(',');
      push(); const j = `q${++qn}`; scope.vars.set(v, { k: 'js', js: j, t: T.int }); const c = assign(); scope = scope.up; need(')');
      const r = `qf(${conv(a, T.int)},${conv(b, T.int)},${n === 'forall'},${j}=>${truth(c, l)})`; return E(T.int, `(${r}?1:0)`, { cond: r });
    }
    if (cpp && (n === 'max' || n === 'min') && is('{')) { p++; const es = []; while (!is('}')) { es.push(assign()); if (!eat(',')) break; } need('}'); need(')'); return es.reduce((x, y) => mm(n, x, y, l)); }
    const as = argList(); const a = as.map(decay), A = a[0]; N++;
    const D = (i) => conv(a[i], T.double), i4 = (i) => conv(a[i], T.int), arg = (k) => { if (as.length < k) err(`${n} の引数が足りません`, l); }, cs = (i) => (isStr(a[i].t) ? `sget(${a[i].js})` : `cstr(${a[i].js})`), V = (js) => E(T.void, js), pv = ptr(T.void);
    if (MATH1.has(n)) { arg(1); return E(T.double, n === 'round' ? `rnd(${D(0)})` : n === 'fabs' ? `Math.abs(${D(0)})` : `Math.${n}(${D(0)})`); }
    if (CTYPE.has(n)) { arg(1); return E(T.int, `${n}(${i4(0)})`); }
    switch (n) {
      case 'printf': return E(T.int, `W(fmt(${A.js},[${a.slice(1).map(x => (isStr(x.t) ? err('printf には string をそのまま渡せません（.c_str() を使います）', l) : x.js)).join(',')}],${l},${argTy(a.slice(1))}))`);
      case 'fprintf': return E(T.int, `${A.js === '2' ? 'WE' : 'W'}(fmt(${a[1].js},[${a.slice(2).map(x => x.js).join(',')}],${l},${argTy(a.slice(2))}))`);
      case 'sprintf': return E(T.int, `spr(${A.js},fmt(${a[1].js},[${a.slice(2).map(x => x.js).join(',')}],${l},${argTy(a.slice(2))}))`);
      case 'puts': return E(T.int, `W(cstr(${A.js})+'\\n')`); case 'putchar': return E(T.int, `W(String.fromCharCode(${i4(0)}&255))`);
      case 'scanf': { if (as[0].str == null) err('scanf の書式は文字列で書きます', l); const f = as[0].str, sp = [...f.matchAll(SCAN)].filter(m => m[4] !== '%' && !m[1]); if (f.replace(SCAN, '').includes('%')) err(`scanf の書式「${f}」は内蔵の実行系では読めません`, l, 'unsupported'); if (sp.length !== a.length - 1) err(`scanf の書式の数（${sp.length}）と変数の数（${a.length - 1}）が合いません`, l); sp.forEach((m, i) => { const x = a[i + 1]; if (x.t.k !== 'ptr') err(`scanf の ${i + 1} 番目の変数に & が付いていません`, l); const o = x.t.to, h = m[3] || '', w = /[cs[]/.test(m[4][0]) ? 1 : { hh: 1, h: 2, '': 4 }[h] || 8; const ok = /[feEgG]/.test(m[4][0]) ? o.k === 'flt' && o.s === w : o.k === 'int' && o.s === w; if (!ok) err(`scanf の %${h}${m[4]} と変数の型（${tname(o)}）が合いません`, l); }); return E(T.int, `scn(${JSON.stringify(f)},[${a.slice(1).map(x => x.js).join(',')}])`); }
      case 'getchar': return E(T.int, 'gch()');
      case 'fgets': return E(ptr(T.char), `fgs(${A.js},${i4(1)})`);
      case 'getline': return E(T.cin, `gln(${a[1].js})`);
      case 'malloc': return E(pv, `mal(${conv(A, T.long)},${l})`); case 'calloc': return E(pv, `cal(${conv(A, T.long)}*${conv(a[1], T.long)},${l})`);
      case 'realloc': return E(pv, `rea(${A.js},${conv(a[1], T.long)},${l})`); case 'free': return V(`del(${A.js},2,${l})`);
      case 'memset': return E(pv, `mset(${A.js},${i4(1)},${conv(a[2], T.int)})`); case 'memcpy': case 'memmove': return E(pv, `mcpy(${A.js},${a[1].js},${conv(a[2], T.int)},${n === 'memmove' ? 1 : 0})`);
      case 'strlen': return E(T.ulong, `BigInt(cstr(${A.js}).length)`); case 'strcmp': return E(T.int, `scmp(${cs(0)},${cs(1)})`); case 'strncmp': return E(T.int, `scmp(${cs(0)}.slice(0,${i4(2)}),${cs(1)}.slice(0,${i4(2)}))`);
      case 'strcpy': return E(ptr(T.char), `scp(${A.js},${cs(1)})`); case 'strcat': return E(ptr(T.char), `scp(${A.js},${cs(0)}+${cs(1)})`); case 'strchr': return E(ptr(T.char), `schr(${A.js},${i4(1)})`);
      case 'atoi': return E(T.int, `ati(${cs(0)},${l})`); case 'abs': case 'labs': case 'llabs': return A.t.k === 'flt' ? E(A.t, `Math.abs(${A.js})`) : E(A.t.s < 4 ? T.int : A.t, A.t.s === 8 ? `ov8(ab8(${A.js}),${l})` : `ov4(Math.abs(${A.js}),${l})`);
      case 'pow': return E(T.double, `Math.pow(${D(0)},${D(1)})`); case 'fmod': return E(T.double, `(${D(0)}%${D(1)})`); case 'atan2': case 'hypot': return E(T.double, `Math.${n}(${D(0)},${D(1)})`); case 'fmax': case 'fmin': return E(T.double, `Math.${n.slice(1)}(${D(0)},${D(1)})`);
      case 'rand': return E(T.int, 'rnd32()'); case 'srand': return V('0'); case 'time': return E(T.long, '0n');
      case 'exit': return V(`xit(${i4(0)})`); case 'abort': return V('xit(134)'); case 'assert': return V(`asr(${truth(a[0], l)},${l})`);
      case 'qsort': { const el = A.t.to; const c = decay(a[3]); return V(`srt(${tid(el)},${A.js},${A.js}+${conv(a[1], T.int)}*${size(el)},qsc(${c.js},${tid(el)}),1)`); }
      case 'sorted': if (invMode) { const r = `issr(${isLinear(A.t) ? `vbe(${A.js},${size(A.t.of)})` : A.js},${tid(isLinear(A.t) ? A.t.of : A.t.to)},${i4(1)},${i4(2)})`; return E(T.int, `(${r}?1:0)`, { cond: r }); } break;
      default:
    }
    if (cpp) {
      const el = A && (A.t.k === 'ptr' || A.t.k === 'rit') ? A.t.to : null, I8 = (js) => E(T.long, js);
      switch (n) {
        case 'max': case 'min': arg(2); return mm(n, ta ? castE(a[0], ta, l) : a[0], ta ? castE(a[1], ta, l) : a[1], l);
        case 'swap': { const [x, y] = as; if (!x.lv || !y.lv) err('swap には変数を渡します', l); if (agg(x.t)) return V(`swb(${x.lv},${y.lv},${size(x.t)})`); const i = jt(), j = jt(), k = jt(); N += 2; return V(`(${i}=${x.lv},${j}=${y.lv},${k}=${load(x.t, i)},${store(x.t, i, load(y.t, j))},${store(y.t, j, k)})`); }
        case 'sort': case 'stable_sort': arg(2); if (A.t.k === 'rit') return V(`srt(${tid(el)},${a[1].js},${A.js},gtf(${tid(el)}))`); if (!el) err('sort には始まりと終わりを渡します', l); return V(`srt(${tid(el)},${A.js},${a[1].js},${cmpJS(as[2], el)})`);
        case 'reverse': return V(`rvs(${size(el)},${A.js},${a[1].js})`); case 'fill': return V(`fil(${tid(el)},${A.js},${a[1].js},${valOf(a[2], el)})`); case 'iota': return V(`iot(${tid(el)},${A.js},${a[1].js},${conv(a[2], T.long)})`);
        case 'accumulate': return I8(`acc(${tid(el)},${A.js},${a[1].js},${a[2].t.k === 'flt' ? D(2) : conv(a[2], T.long)})`).t && (a[2].t.k === 'flt' ? E(T.double, `accf(${tid(el)},${A.js},${a[1].js},${D(2)})`) : E(a[2].t, conv(E(T.long, `acc(${tid(el)},${A.js},${a[1].js},${conv(a[2], T.long)},${a[2].t.u ? 0 : a[2].t.s},${l})`), a[2].t)));
        case 'lower_bound': case 'upper_bound': return E(A.t, `lbd(${tid(el)},${A.js},${a[1].js},${valOf(a[2], el)},${n === 'upper_bound'},${cmpJS(as[3], el)})`); case 'binary_search': { const c = `bsr(${tid(el)},${A.js},${a[1].js},${valOf(a[2], el)})`; return E(T.bool, `(${c}?1:0)`, { cond: c }); }
        case 'max_element': case 'min_element': return E(A.t, `mxe(${tid(el)},${A.js},${a[1].js},${n === 'max_element'})`);
        case 'find': return E(A.t, `fnd(${tid(el)},${A.js},${a[1].js},${valOf(a[2], el)})`); case 'count': return I8(`BigInt(cnt(${tid(el)},${A.js},${a[1].js},${valOf(a[2], el)}))`);
        case 'unique': return E(A.t, `unq(${tid(el)},${A.js},${a[1].js})`); case 'next_permutation': { const c = `npm(${tid(el)},${A.js},${a[1].js})`; return E(T.bool, `(${c}?1:0)`, { cond: c }); }
        case '__gcd': case 'gcd': case 'lcm': { const t = commonT(a[0].t, a[1].t); return E(t, t.s === 8 ? `gcd8(${conv(a[0], t)},${conv(a[1], t)},${n === 'lcm'})` : `Number(gcd8(BigInt(${conv(a[0], t)}),BigInt(${conv(a[1], t)}),${n === 'lcm'}))`); }
        case 'to_string': { const s = tmpAddr(str); return E(str, `sset(${s},${A.t.k === 'flt' ? `(${A.js}).toFixed(6)` : `String(${A.js})`})`, { tmp: 1 }); }
        case 'stoi': return E(T.int, `sti(${cs(0)},${l})`); case 'stoll': return E(T.long, `BigInt(sti(${cs(0)},${l},1))`); case 'stod': return E(T.double, `parseFloat(${cs(0)})`);
        case 'setprecision': return E(T.manip, `prc(${i4(0)})`); case 'setw': return E(T.manip, `stw(${i4(0)})`); case 'setfill': return E(T.manip, `stf(${i4(0)})`);
        case 'make_pair': { const t = mkPair(A.t, a[1].t), s = tmpAddr(t); return E(t, `(z0(${s},${t.s}),${t.fields.map((f, i) => initTo(f.t, `(${s}+${f.off})`, a[i])).join(',')},${s})`, { tmp: 1 }); }
        case 'move': case 'ref': return as[0]; case '__builtin_popcount': return E(T.int, `pop(${i4(0)})`); case '__builtin_popcountll': return E(T.int, `pop8(${conv(A, T.long)})`); case '__builtin_clz': return E(T.int, `Math.clz32(${i4(0)})`); case '__builtin_ctz': return E(T.int, `ctz(${i4(0)})`);
        case 'begin': case 'end': if (as[0].t.k === 'arr') return E(ptr(as[0].t.of), n === 'begin' ? as[0].js : `(${as[0].js}+${size(as[0].t)})`); break;
        default:
      }
    }
    err(`${n} という関数はありません（内蔵の実行系が対応していない標準関数かもしれません）`, l, 'unsupported');
  }
  function mm(n, a, b, l) { a = decay(a); b = decay(b); const t = same(a.t, b.t) ? a.t : isNum(a.t) && isNum(b.t) ? commonT(a.t, b.t) : err(`${n} の2つの値の型が違います`, l); if (cpp && !same(a.t, b.t)) err(`${n} の2つの値の型が違います（${tname(a.t)} と ${tname(b.t)}）。${n}<${tname(t)}>(…) とするか，型をそろえます`, l); const i = jt(), j = jt(); const lt = agg(t) ? `ltf(${tid(t)})(${n === 'max' ? `${i},${j}` : `${j},${i}`})` : `${n === 'max' ? `${i}<${j}` : `${j}<${i}`}`; if (!trace) return E(t, `(${i}=${conv(a, t)},${j}=${conv(b, t)},${lt}?${j}:${i})`); const u = jt(), v = jt(); return E(t, `(${u}=RD.length,${i}=${conv(a, t)},${v}=RD.length,${j}=${conv(b, t)},${lt}?(dr(${u},${v}),${j}):(dr(${v},RD.length),${i}))`); }
  let invMode = false, qn = 0;

  // ------------------------------------------------ 文
  const S = (l, k = N) => { N = 0; return trace ? `N+=${k};S(${l});` : `N+=${k};L=${l};`; };
  const Sc = (l, c, k) => `(N+=${k + 1},${trace ? `S(${l})` : `L=${l}`},${c})`;
  function withN(f) { const o = N; N = 0; const r = f(); const k = N; N = o; return [r, k]; }
  function block(noScope = false) {
    need('{'); const l0 = toks[p - 1].l; if (!noScope) push(); const my = scope, first = fn.vars.length; let s = '';
    const inv = () => { if (invAt.has(p)) for (const iv of invAt.get(p)) s += invJS(iv); };
    while (!is('}')) { if (tk().t === 'eof') err('} が足りません', l0); inv(); if (is('}')) break; s += stmt(); }
    inv(); p++;
    const vs = [...my.vars.values()].filter(v => v.k === 'var' && !v.g && !v.param);
    const d = vs.filter(v => v.t.k !== 'ref' && hasDtor(v.t)).reverse();
    if (d.length || (trace && vs.length)) s = `${d.map(v => `z0(fp+${v.off},${size(v.t)});`).join('')}try{${s}}finally{${d.map(v => `dsT(${tid(v.t)},fp+${v.off});`).join('')}${trace ? vs.map(v => `kil(fp+${v.off},${v.t.k === 'ref' ? 8 : size(v.t)});`).join('') : ''}}`;
    if (!noScope) scope = my.up;
    return s;
  }
  function invJS(iv) {
    const sv = [p, toks]; toks = [...iv.toks, { t: 'eof', v: '（終わり）', l: iv.l }]; p = 0; invMode = true; let r;
    try { const [c] = withN(() => { const e = expr(); return truth(e, iv.l); }); if (tk().t !== 'eof') err('不変条件の式が途中で終わっていません', iv.l); r = `INV(${iv.l},${JSON.stringify(iv.src)},()=>${c});`; } finally { [p, toks] = sv; invMode = false; }
    return r;
  }
  const body = () => { if (is('{')) return block(); push(); const s = stmt(); const vs = [...scope.vars.values()]; scope = scope.up; if (vs.some(v => v.k === 'var' && hasDtor(v.t))) err('ここでは { } で囲んで宣言してください'); return s; };
  function loop(kind, l, head, f) { loops.push({ l, kind, head, depth: loopDepth, fn: fn.n }); loopDepth++; const r = f(); loopDepth--; return r; }
  const srcOf = (a, b) => toks.slice(a, b).map(t => (t.t === 'str' ? '""' : t.v)).join(' ');
  function stmt() {
    const t = tk(), l = t.l;
    if (t.t === 'op') { if (t.v === '{') return `{${block()}}`; if (t.v === ';') { p++; return ''; } }
    if (t.t === 'id') switch (t.v) {
      case 'if': {
        p++; eat('constexpr'); need('('); const [c, k] = withN(() => truth(expr(), l)); need(')');
        let s = `${S(l, k + 1)}if(${c}){${body()}}`; if (eat('else')) s += `else{${body()}}`; return s;
      }
      case 'while': { p++; need('('); const a = p; const [c, k] = withN(() => truth(expr(), l)); const h = srcOf(a, p); need(')'); return loop('while', l, h, () => `while(${Sc(l, c, k)}){tick();${body()}}`); }
      case 'do': { p++; return loop('do', l, '', () => { const b = body(); if (!eat('while')) err('do の後に while が要ります'); need('('); const l2 = tk().l; const [c, k] = withN(() => truth(expr(), l2)); need(')'); need(';'); return `do{tick();${b}}while(${Sc(l2, c, k)});`; }); }
      case 'for': return forS();
      case 'switch': { p++; need('('); const [e, k] = withN(() => expr()); need(')'); if (e.t.k !== 'int') err('switch には整数を使います', l); need('{'); push(); let s = ''; while (!is('}')) { if (eat('case')) { const c = constExpr(); need(':'); s += `case ${e.t.s === 8 ? BigInt(c) + 'n' : Number(c)}:`; } else if (is('default') && la().v === ':') { p += 2; s += 'default:'; } else s += stmt(); } p++; scope = scope.up; return `${S(l, k + 1)}switch(${e.js}){${s}}`; }
      case 'break': p++; need(';'); return `${S(l, 0)}break;`; case 'continue': p++; need(';'); return `${S(l, 0)}continue;`;
      case 'return': {
        p++; if (eat(';')) { if (fn.ret.k !== 'void' && fn.ret.k !== 'auto') err('値を返す関数です（return の後に値が要ります）', l); if (fn.ret.k === 'auto') fn.ret = T.void; return `${S(l, 0)}return;`; }
        const [e, k] = withN(() => (is('{') ? tmpOf(fn.ret) : expr())); need(';');
        if (fn.ret.k === 'auto') fn.ret = decay(e).t; const r = fn.ret;
        if (r.k === 'void') { if (e.t.k !== 'void') err('void の関数が値を返しています', l); return `${S(l, k)}return ${e.js};`; }
        if (r.k === 'ref') return `${S(l, k)}return ${e.lv};`;
        if (agg(r)) return `${S(l, k)}return rt(${tid(r)},${conv(e, r, l)},${e.tmp || (e.vn && e.lv && scopeLocal(e.vn)) ? 1 : 0});`;
        const v = conv(e, r, l); return trace ? `${S(l, k)}return TR.rv(${v});` : `${S(l, k)}return ${v};`;
      }
      case 'goto': unsup('goto'); break; case 'try': case 'throw': unsup('例外（try・throw）'); break; case 'template': err('テンプレートは関数の外に書きます'); break;
      case 'typedef': case 'using': return tdef();
      default:
    }
    if (isType() && !(cpp && toks[p + 1]?.v === '(' && !QUAL.has(t.v) && t.v !== 'auto' && la(2).v !== '*' && types.has(t.v) === false && !BASE.has(t.v))) return decl(l);
    const [e, k] = withN(() => expr()); need(';'); return `${S(l, k || 1)}${e.js};`;
  }
  const scopeLocal = (n) => { const v = lookup(n); return v && !v.g && v.t.k !== 'ref' && !v.param && v.depth === (fn.depth || 0); };
  function forS() {
    const l = tk().l; p++; need('('); push(); const my = scope; let init = ''; const a0 = p;
    if (!is(';')) {
      if (isType()) {
        // 範囲 for：for (型 名前 : 範囲)
        let q = p, d = 0, rng = false; for (; toks[q].t !== 'eof'; q++) { const v = toks[q].v; if (v === '(' || v === '{') d++; else if (v === ')' || v === '}') { if (!d) break; d--; } else if (v === ';' && !d) break; else if (v === ':' && !d && toks[q].t === 'op') { rng = true; break; } }
        if (rng) { const r = rangeFor(l, my); scope = my.up; return r; }
        init = decl(l);
      } else { const [e, k] = withN(() => expr()); need(';'); init = `${S(l, k)}${e.js};`; }
    } else p++;
    let c = 'true', ck = 0; if (!is(';')) [c, ck] = withN(() => truth(expr(), l)); need(';');
    let u = null, uk = 0; if (!is(')')) [u, uk] = withN(() => expr().js); const h = srcOf(a0, p); need(')');
    const r = loop('for', l, h, () => `for(;${Sc(l, c, ck)};${u ? `(${trace ? 'TR.hd(),' : ''}N+=${uk},${u})` : ''}){tick();${body()}}`);
    const vs = [...my.vars.values()].filter(v => v.k === 'var'); scope = my.up;
    const s = `{${init}${r}}`; return trace && vs.length ? `try${s}finally{${vs.map(v => `kil(fp+${v.off},${size(v.t)});`).join('')}}` : s;
  }
  function rangeFor(l, my) {
    const sp = spec(); let t = sp.t, ref = false, names = null, n;
    while (is('&') || is('&&')) { p++; ref = true; }
    if (eat('[')) { names = []; while (!is(']')) { names.push(ident()); if (!eat(',')) break; } need(']'); } else { while (eat('*')) t = ptr(t); if (eat('&')) ref = true; n = ident(); }
    need(':'); const a = p; const [r, rk] = withN(() => (is('{') ? (() => { let el = t; if (t.k === 'auto') { const q = p; p++; el = decay(assign()).t; p = q; } return tmpOf({ k: 'obj', cls: 'vector', args: [el], of: el }); })() : expr())); const h = srcOf(a, p); need(')');
    const R = r.t.k === 'arr' ? r.t.of : r.t.k === 'obj' ? r.t.of : err(`${tname(r.t)} は範囲 for で回せません`, l);
    const j = jt(), i = jt(); let get;
    if (names) { const s = R.k === 'struct' ? R : err('[a, b] は pair や構造体に使います', l); get = names.map((x, q) => { const f = s.fields[q]; const v = addVar(x, ref ? { k: 'ref', to: f.t } : f.t, l); return ref ? `sp(${addrOf(v)},${i}+${f.off})` : `${agg(f.t) ? `dsT(${tid(f.t)},${addrOf(v)}),` : ''}${initTo(f.t, addrOf(v), lv(f.t, `(${i}+${f.off})`))}`; }).join(','); } else { if (t.k === 'auto') t = R; const v = addVar(n, ref ? { k: 'ref', to: t } : t, l); get = ref && same(t, R) || ref && t === R ? `sp(${addrOf(v)},${i})` : (ref ? `sp(${addrOf(v)},${conv(lv(R, i), { k: 'ref', to: t })})` : initTo(t, addrOf(v), lv(R, i))); }
    const vs = [...my.vars.values()], ds = vs.filter(v => v.t.k !== 'ref' && hasDtor(v.t));
    const seq = r.t.k === 'arr' ? `rgA(${r.js},${r.t.n},${size(R)})` : `rgC(${tid(r.t)},${r.js},${size(R)})`;
    const b = loop('for', l, 'range ' + h, body);
    return `N+=${rk};${ds.map(v => `z0(fp+${v.off},${size(v.t)});`).join('')}${j}=${seq};try{for(${i} of ${j}){N+=1;${trace ? `S(${l});` : `L=${l};`}tick();${get};${ds.length ? `try{${b}}finally{${ds.map(v => `dsT(${tid(v.t)},fp+${v.off}),z0(fp+${v.off},${size(v.t)});`).join('')}}` : b}}}finally{${trace ? vs.map(v => `kil(fp+${v.off},${v.t.k === 'ref' ? 8 : size(v.t)});`).join('') : ''}}`;
  }
  function tdef() {
    if (eat('using')) { if (eat('namespace')) { ident(); need(';'); return ''; } const n = ident(); if (eat('=')) types.set(n, typeName()); need(';'); return ''; }
    need('typedef'); const s = spec(); for (;;) { const d = declarator(s.t); types.set(d.n, d.t); if (!eat(',')) break; } need(';'); return '';
  }
  function decl(l) {     // 変数の宣言（関数の中・外）
    const sp = spec(); let out = '';
    if (eat(';')) return '';
    if (cpp && sp.t.k === 'auto' && (is('[') || (is('&') && la().v === '['))) { const ref = eat('&'); p++; const ns = []; while (!is(']')) { ns.push(ident()); if (!eat(',')) break; } need(']'); need('='); const [e, k] = withN(() => expr()); need(';'); const s = e.t.k === 'struct' ? e.t : err('[a, b] = … は pair や構造体に使います', l); const j = jt(); out = `${S(l, k + 1)}${j}=${e.js};` + ns.map((n, i) => { const f = s.fields[i], v = addVar(n, ref ? { k: 'ref', to: f.t } : f.t, l); return ref ? `sp(${addrOf(v)},${j}+${f.off});` : initTo(f.t, addrOf(v), lv(f.t, `(${j}+${f.off})`)) + ';'; }).join(''); return out; }
    for (;;) {
      const l1 = tk().l, d = declarator(sp.t); let t = d.t;
      if (d.fnTok != null) { p = d.fnTok; const ps = params(); if (!is('{') || fn) { addFn(d.n, t, ps, l1); if (eat(',')) continue; need(';'); return out; } err('関数の定義はここには書けません', l1); }
      if (!d.n) err('変数の名前が要ります');
      let x = t, vla = null; while (x.k === 'arr') { if (x.n && typeof x.n === 'object') vla = x.n; x = x.of; }
      if (vla) err(cpp ? '配列の要素数は定数にします（大きさが実行時に決まるときは vector を使います）' : '可変長配列（int a[n]）は内蔵の実行系では使えません。malloc を使うか，定数の大きさにします', l1, 'unsupported');
      if (t.k === 'arr' && t.n == null) {       // int a[] = {…}
        if (is('=') && la().t === 'str') t = arr(t.of, la().v.length + 1);
        else if (is('=') && la().v === '{') { let q = p + 1, dep = 0, c = 0, any = false; for (; ; q++) { const v = toks[q].v; if (toks[q].t === 'op' && '({['.includes(v)) dep++; else if (toks[q].t === 'op' && ')}]'.includes(v)) { dep--; if (!dep) break; } else if (toks[q].t === 'op' && v === ',' && dep === 1) { c++; if (toks[q + 1].v === '}' && toks[q + 1].t === 'op') c--; } if (dep >= 1 && q > p + 1) any = true; } const n0 = toks[p + 2], leaf = (x) => (x.k === 'arr' ? x.n * leaf(x.of) : 1);
          // 内側の { } を省いた書き方：int a[][2] = {1, 2, 3, 4} は，値の数から行の数を決める
          const flat = agg(t.of) && ['num', 'chr'].includes(n0.t); if (flat && t.of.k !== 'arr') err('要素数を省いた構造体の配列は，要素ごとに { } で囲んでください', l1, 'unsupported'); t = arr(t.of, any ? (flat ? Math.ceil((c + 1) / leaf(t.of)) : c + 1) : 0); } else err('配列の要素数が要ります', l1);
      }
      if (t.k === 'auto' || (t.k === 'ref' && t.to.k === 'auto') || (t.k === 'ptr' && t.to.k === 'auto')) {
        need('='); const [e, k] = withN(() => assign()); const b = decay(e); const tt = t.k === 'ref' ? { k: 'ref', to: e.t } : b.t; if (tt.k === 'void') err('値がありません', l1);
        const v = addVar(d.n, tt, l1, sp.static); const a = addrOf(v); emit(`${S2(l1, k + 1)}${initTo(tt, a, tt.k === 'ref' ? e : agg(tt) ? e : b)};`); if (eat(',')) continue; need(';'); return out;
      }
      if (t.k === 'void') err('void 型の変数は作れません', l1);
      if (t.k === 'ref' && !is('=') && !is('(') && !is('{')) err(`参照 ${d.n} には最初の値が要ります`, l1);
      const isConst = sp.const && t.k === 'int' && is('=');
      const g = !fn || fn.isInit || sp.static;
      const v = addVar(d.n, t, l1, sp.static), a = addrOf(v);
      let code, k = 0;
      if (eat('=')) { if (is('{')) [code, k] = withN(() => braceInto(t, a)); else { let e; [e, k] = withN(() => assign()); if (isConst && e.c != null) { v.k = 'const'; v.v = t.s === 8 ? BigInt(e.c) : Number(e.c); if (fn) { const ix = fn.vars.findIndex(y => y.n === d.n && y.off === v.off); if (ix >= 0) fn.vars.splice(ix, 1); } } const o = N; N = 0; code = initTo(t, a, e); k += N; N = o; } k++; } else if (is('{')) [code, k] = withN(() => braceInto(t, a)); else if (eat('(')) [code, k] = withN(() => parenInit(t, a)); else code = needCtor(t) ? dfltInit(t, a) : g ? '' : `dcl(${a},${size(t)})`;
      if (t.k === 'arr' && !g) code = `redz(${a},${size(t)})${code ? ',' + code : ''}`;
      if (t.k === 'struct' && !g && code && !/^z0/.test(code)) code = `dcl(${a},${size(t)}),${code}`;
      if (v.k !== 'const' || agg(t)) emit(code ? (sp.static && fn ? `if(!ST[${v.off}]){ST[${v.off}]=1;${code};}` : `${S2(l1, k)}${code};`) : '');
      if (eat(',')) continue; need(';'); return out;
    }
    function emit(s) { if (!fn || fn.isInit) out += s; else out += s; }
    function S2(x, k) { return S(x, k); }
  }
  function addFn(n, ret, ps, l) {
    let v = globalScope.vars.get(n); if (!v) { v = { k: 'fn', fs: [] }; globalScope.vars.set(n, v); } if (v.k !== 'fn') err(`${n} は変数として宣言されています`, l);
    let f = v.fs.find(x => x.params.length === ps.length && x.params.every((q, i) => same(q.t, ps[i].t) || (q.t.k === 'struct' && q.t === ps[i].t) || (q.t.k === 'ref' && ps[i].t.k === 'ref' && q.t.to === ps[i].t.to)));
    if (!f) { f = newFn(n, ret, ps, l); v.fs.push(f); } return f;
  }
  function topLevel() {
    const init = { id: -1, n: '（グローバル）', ret: T.void, params: [], vars: [], frame: 0, tmp: 0, depth: 0, isInit: 1 };
    while (tk().t !== 'eof') {
      const l = tk().l;
      if (eat(';')) continue;
      if (is('typedef') || is('using')) { tdef(); continue; }
      if (is('template')) {
        p++; need('<'); const tp = []; while (!is('>')) { if (!eat('typename') && !eat('class')) unsup('このテンプレート'); tp.push(ident()); if (!eat(',')) break; } need('>');
        if (is('struct') || is('class')) unsup('クラステンプレート', l);
        const at = p; tp.forEach(n => types.set(n, { k: 'tp', n, s: 8 })); const sp = spec(), d = declarator(sp.t); if (d.fnTok == null) unsup('このテンプレート', l); const ps = params(); tp.forEach(n => types.delete(n));
        p = d.fnTok; skipFn(); if (!tdefs.has(d.n)) tdefs.set(d.n, []); tdefs.get(d.n).push({ tp, at, ps, l, inst: new Map() }); continue;
      }
      if (!isType()) err(tk().t === 'id' && la().v === '(' ? `関数 ${tk().v} の戻り値の型がありません` : `ここに「${tk().v}」は書けません`);
      const save = p, sp = spec(); if (eat(';')) continue;
      const d = declarator(sp.t);
      if (d.fnTok != null) { p = d.fnTok; const ps = params(); if (is('{')) { const f = addFn(d.n, d.t, ps, l); if (f.defined) err(`関数 ${d.n} が2回定義されています`, l); f.params = ps; f.l = l; f.defined = true; fnBody(f); continue; } if (is(':') || is('::')) unsup('構造体の外でのメンバー関数の定義', l); }
      p = save; fn = init; const s = decl(l); ginit.push(s); fn = null;
    }
    outJS.push(`function GI(){const fp=enter(-1,${Math.ceil(init.frame / 16) * 16 + 16},0);${init.tmp ? `let ${Array.from({ length: init.tmp }, (_, i) => '$' + (i + 1))};` : ''}try{${ginit.join('')}}finally{leave(fp);}}`);
  }
  topLevel();
  const main = globalScope.vars.get('main'); if (!main || main.k !== 'fn' || !main.fs[0].defined) err('main 関数がありません', 1);
  for (const f of funcs) if (!f.defined && !f.dflt) { if (funcs.some(g => (g.calls || []).includes(f.id))) err(`関数 ${f.n} の本体がありません`, f.l); outJS.push(`function ${f.js}(){}`); }
  // 再帰（直接・間接）
  const calls = new Map(funcs.map(f => [f.id, new Set(f.calls || [])]));
  const reach = (a, b, seen = new Set()) => { for (const x of calls.get(a) || []) { if (x === b) return true; if (!seen.has(x)) { seen.add(x); if (reach(x, b, seen)) return true; } } return false; };
  const recs = funcs.filter(f => reach(f.id, f.id)).map(f => ({ n: f.n, l: f.l, calls: (f.calls || []).filter(x => x === f.id).length }));
  const dflt = {}; for (let i = 0; i < tids.length; i++) { const t = tids[i]; if (t.k === 'struct') (t.fields || []).forEach(f => tid(f.t)); if (t.k === 'struct' && t.fields && needCtor(t) && (t.pair || !t.ctors.length || t.ctors.some(f => f.params.slice(1).every(x => x.def != null)))) dflt[i] = defCtor(t); else if (t.k === 'obj') dflt[i] = `(a=>inT(${i},a))`; }
  return { dflt, js: outJS.join('\n'), funcs: funcs.map(f => ({ id: f.id, n: f.method ? `${f.method.n}::${f.n}` : f.n, l: f.l, vars: f.vars, params: f.params.filter(x => x.n).map(x => x.n), ret: f.ret, lam: f.lam, caps: f.caps ? [...f.caps].map(([v, c]) => ({ n: v.n, t: c.t, off: c.off })) : [] })), main: main.fs[0].id, mainArgs: main.fs[0].params.length,
    types: tids, gvars, strs, gsize: Math.ceil((gsize + 64) / 4096) * 4096, warns, dirs: L.dirs, loops, recs, cpp, structs: [...structs.values()],
    ops: Object.fromEntries([...structs.values()].filter(s => !s.pair).map(s => { const m = s.m['operator<']?.[0], g = globalScope.vars.get('operator<')?.fs?.find(f => { const t = f.params[0]?.t; return t === s || t?.to === s; }); return [s.id, m ? m.js : g ? g.js : null]; }).filter(x => x[1])),
    eqs: Object.fromEntries([...structs.values()].filter(s => s.m['operator==']).map(s => [s.id, s.m['operator=='][0].js])), dtors: Object.fromEntries([...structs.values()].filter(s => s.dtor).map(s => [s.id, s.dtor.js])),
    pqcmps: [...structs.values()].filter(s => s.m['operator()']).map(s => [s.id, s.m['operator()'][0].js]) };
}
