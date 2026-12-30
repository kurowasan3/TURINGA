// 論理回路：式で書いた回路（ネットリスト）の読み取り・1段ずつの伝わり方・真理値表・簡単化（クワイン・マクラスキー法）
//   例： S = A ^ B     C = A & B     Q = DFF(D)     Y = MUX(S, A, B)（S=0 で A、1 で B）
export const FILE_VERSION = '0.1.1';
const FN = { AND: (a) => +a.every(Boolean), OR: (a) => +a.some(Boolean), XOR: (a) => a.reduce((x, y) => x ^ y, 0), NOT: (a) => +!a[0], NAND: (a) => +!a.every(Boolean), NOR: (a) => +!a.some(Boolean), XNOR: (a) => +!a.reduce((x, y) => x ^ y, 0), MUX: (a) => (a[0] ? a[2] : a[1]), BUF: (a) => a[0] };
export function parseNet(text) {
  const gates = [], defs = new Set(), used = new Set(), outs = []; let k = 0;
  const lines = text.split('\n').map((s, i) => [s.replace(/#.*/, '').trim(), i + 1]).filter(x => x[0]);
  for (const [s, l] of lines) {
    const m = /^([A-Za-z]\w*)\s*=\s*(.+)$/.exec(s); if (!m) throw new Error(`${l}行目：「名前 = 式」の形で書きます`); if (defs.has(m[1])) throw new Error(`${l}行目：${m[1]} が2回定義されています`); defs.add(m[1]); outs.push(m[1]);
    const T = m[2].match(/[A-Za-z]\w*|[01]|[&|^!~'()+*·,]/g) || []; if (T.join('') !== m[2].replace(/\s/g, '')) throw new Error(`${l}行目：読めない文字があります`); let p = 0; const bad = () => { throw new Error(`${l}行目：式が正しくありません`); };
    const mk = (type, ins, out) => { const g = { id: 'g' + k++, type, ins, out: out || '_' + k, l }; gates.push(g); return g.out; };
    const bin = (ops, type, next) => () => { const xs = [next()]; while (ops.includes(T[p])) { p++; xs.push(next()); } return xs.length > 1 ? mk(type, xs) : xs[0]; };
    const atom = () => { let t = T[p++], r; if (t === '!' || t === '~') return mk('NOT', [atom()]); if (t === '(') { r = or(); if (T[p++] !== ')') bad(); } else if (/^[01]$/.test(t)) r = t; else if (/^[A-Za-z]/.test(t || '')) { if (T[p] === '(') { p++; const a = []; while (T[p] !== ')') { a.push(or()); if (T[p] === ',') p++; else if (T[p] !== ')') bad(); } p++; const f = t.toUpperCase(); if (!(f in FN) && f !== 'DFF') throw new Error(`${l}行目：${t} というゲートはありません`); if (f === 'MUX' && a.length !== 3) throw new Error(`${l}行目：MUX(選択, 0のとき, 1のとき) と書きます`); if ((f === 'DFF' || f === 'NOT') && a.length !== 1) bad(); r = mk(f, a); } else { used.add(t); r = t; } } else bad(); while (T[p] === "'") { p++; r = mk('NOT', [r]); } return r; };
    const and = bin(['&', '*', '·'], 'AND', atom), xor = bin(['^'], 'XOR', and), or = bin(['|', '+'], 'OR', xor); const r = or(); if (p !== T.length) bad();
    const g = gates.at(-1); if (g && g.out === r && r[0] === '_') g.out = m[1]; else mk('BUF', [r], m[1]);
  }
  const ins = [...used].filter(x => !defs.has(x)); return { gates, inputs: ins, outputs: outs, seq: gates.some(g => g.type === 'DFF') };
}
export function initState(net) { const v = { 0: 0, 1: 1 }; net.inputs.forEach(x => { v[x] = 0; }); net.gates.forEach(g => { v[g.out] = 0; }); return v; }
// 1段ぶん進める（すべてのゲートが同時に，いまの入力を見て次の値を出す）。変わった線の名前を返す
export function stepGates(net, v) { const nx = net.gates.filter(g => g.type !== 'DFF').map(g => [g.out, FN[g.type](g.ins.map(x => v[x]))]); const ch = []; for (const [o, x] of nx) if (v[o] !== x) { v[o] = x; ch.push(o); } return ch; }
export function settle(net, v, max = 200) { let n = 0; while (n < max) { if (!stepGates(net, v).length) return n; n++; } return -1; }   // -1：落ち着かない（発振）
export function tick(net, v) { const q = net.gates.filter(g => g.type === 'DFF').map(g => [g.out, v[g.ins[0]]]); q.forEach(([o, x]) => { v[o] = x; }); return settle(net, v); }
export function truthTable(net, outs = net.outputs) { const n = net.inputs.length; if (n > 10) throw new Error('入力が多すぎます'); return Array.from({ length: 2 ** n }, (_, i) => { const v = initState(net); net.inputs.forEach((x, j) => { v[x] = i >> (n - 1 - j) & 1; }); settle(net, v); return { in: net.inputs.map(x => v[x]), out: outs.map(o => v[o]) }; }); }
// 項の選び方：貪欲に選んだものから始め，枝刈りしながら，項の数・文字の数の順に最小のものを探す。limit 回調べて終わらなければ，見つけた中でいちばん良いものを返す（exact: false）
export function cover(P, rest, cov, lits, limit = 20000) {
  const w = P.map(t => 1000 + lits(t)), by = rest.map(o => P.flatMap((t, i) => (cov(t, o) ? [i] : [])).sort((a, b) => w[a] - w[b])), of = P.map((_, i) => rest.flatMap((o, k) => (by[k].includes(i) ? [k] : [])));
  const hit = new Array(rest.length).fill(0), cur = []; let best = null, bw = Infinity, left = limit;
  { const un = new Set(rest.keys()), g = []; while (un.size) { let b = 0, bc = -1; P.forEach((_, i) => { const c = of[i].filter(k => un.has(k)).length; if (c > bc || c === bc && w[i] < w[b]) { b = i; bc = c; } }); g.push(b); of[b].forEach(k => un.delete(k)); } best = g; bw = g.reduce((s, i) => s + w[i], 0); }
  const go = (cost) => {
    if (left-- <= 0) return; let pick = -1, low = 0; const seen = new Set();
    // 下からの見積もり：同じ項では消せない番号どうしには，別々の項が要る
    const open = [...rest.keys()].filter(k => !hit[k]).sort((a, b) => by[a].length - by[b].length); if (!open.length) { if (cost < bw) { bw = cost; best = cur.slice(); } return; }
    pick = open[0]; for (const k of open) if (!by[k].some(i => seen.has(i))) { low += w[by[k][0]]; by[k].forEach(i => seen.add(i)); }
    if (cost + low >= bw) return;
    for (const i of by[pick]) { cur.push(i); of[i].forEach(k => hit[k]++); go(cost + w[i]); of[i].forEach(k => hit[k]--); cur.pop(); }
  };
  go(0); return { best: best.map(i => P[i]), exact: left >= 0 };
}
// 簡単化：n 変数，1 になる番号の並び → 積和形の項 [{ v, m }]（m のビットは「その変数は出てこない」）。exact：最小だと確かめられたか
export function minimize(n, ones, dc = []) {
  if (!ones.length) return Object.assign([], { exact: true }); if (ones.length + dc.length === 2 ** n && ones.length) return Object.assign([{ v: 0, m: 2 ** n - 1 }], { exact: true });
  let cur = new Map([...ones, ...dc].map(v => [v + ',0', { v, m: 0 }])); const pri = [];
  while (cur.size) { const nx = new Map(), used = new Set(), a = [...cur.entries()]; for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) { const [x, y] = [a[i][1], a[j][1]]; if (x.m !== y.m) continue; const d = x.v ^ y.v; if (d && !(d & (d - 1))) { used.add(a[i][0]); used.add(a[j][0]); const z = { v: x.v & ~d, m: x.m | d }; nx.set(z.v + ',' + z.m, z); } } for (const [k, x] of a) if (!used.has(k)) pri.push(x); cur = nx; }
  const cov = (t, o) => (o & ~t.m) === (t.v & ~t.m); const lits = (t) => n - [...t.m.toString(2)].filter(c => c === '1').length;
  // 必須の項を取り，残りは組合せを調べる（17項以上なら枝刈りつき。調べきれなければ exact が false）
  const sol = []; let exact = true, rest = ones.slice(); for (const o of ones) { const c = pri.filter(t => cov(t, o)); if (c.length === 1 && !sol.includes(c[0])) sol.push(c[0]); } rest = rest.filter(o => !sol.some(t => cov(t, o))); const P = pri.filter(t => !sol.includes(t) && rest.some(o => cov(t, o)));
  if (rest.length) { let best = null; if (P.length <= 16) { for (let s = 1; s < 2 ** P.length; s++) { const ts = P.filter((_, i) => s >> i & 1); if (best && ts.length > best.length) continue; if (!rest.every(o => ts.some(t => cov(t, o)))) continue; const c = ts.reduce((q, t) => q + lits(t), 0); if (!best || ts.length < best.length || c < best.c) { best = ts; best.c = c; } } } else { const z = cover(P, rest, cov, lits); best = z.best; exact = z.exact; } sol.push(...best); }
  return Object.assign(sol.map(t => ({ v: t.v, m: t.m })), { exact });
}
export const termText = (t, names) => names.map((x, i) => { const b = 1 << (names.length - 1 - i); return t.m & b ? '' : t.v & b ? x : `!${x}`; }).filter(Boolean).join(' & ') || '1';
// 配置：入力からのいちばん長い道のりで列を決める（戻りの線は除く）
export function layout(net) {
  const by = new Map(net.gates.map(g => [g.out, g])), lev = new Map(); const go = (x, st) => { if (!by.has(x)) return 0; if (lev.has(x)) return lev.get(x); if (st.has(x)) return 0; st.add(x); const g = by.get(x); const l = g.type === 'DFF' ? 1 : 1 + Math.max(0, ...g.ins.map(i => go(i, st))); st.delete(x); lev.set(x, l); return l; }; net.gates.forEach(g => go(g.out, new Set()));
  const cols = [[...net.inputs]]; net.gates.forEach(g => { (cols[lev.get(g.out)] ||= []).push(g.out); }); for (let i = 0; i < cols.length; i++) cols[i] ||= []; const pos = new Map();
  cols.forEach((c, i) => { if (i) c.sort((a, b) => { const m = (x) => { const p = by.get(x).ins.map(q => pos.get(q)?.y).filter(y => y !== undefined); return p.length ? p.reduce((s, y) => s + y, 0) / p.length : 0; }; return m(a) - m(b); }); let last = -1; c.forEach((x, j) => { const g = by.get(x), p = g ? g.ins.map(q => pos.get(q)?.y).filter(y => y !== undefined) : []; let y = i && p.length ? p.reduce((s, z) => s + z, 0) / p.length : j; y = Math.max(y, last + 1); last = y; pos.set(x, { x: i, y }); }); });
  return { pos, lev, cols, w: cols.length, h: Math.max(...[...pos.values()].map(p => p.y)) + 1 };
}
export const LOGIC_PRESETS = [
  ['半加算器', 'S = A ^ B\nC = A & B'], ['全加算器', 'P = A ^ B\nS = P ^ Cin\nCout = (A & B) | (P & Cin)'],
  ['4ビット桁上げ伝播加算器', 'S0 = A0 ^ B0\nC1 = A0 & B0\nS1 = A1 ^ B1 ^ C1\nC2 = (A1 & B1) | (C1 & (A1 ^ B1))\nS2 = A2 ^ B2 ^ C2\nC3 = (A2 & B2) | (C2 & (A2 ^ B2))\nS3 = A3 ^ B3 ^ C3\nC4 = (A3 & B3) | (C3 & (A3 ^ B3))'],
  ['2対1マルチプレクサ', 'Y = (!S & A) | (S & B)'], ['2→4デコーダ', 'Y0 = !A1 & !A0\nY1 = !A1 & A0\nY2 = A1 & !A0\nY3 = A1 & A0'], ['NAND だけで XOR', 'M = NAND(A, B)\nY = NAND(NAND(A, M), NAND(B, M))'], ['多数決', 'Y = (A & B) | (B & C) | (C & A)'],
  ['SR ラッチ（NOR）', 'Q = NOR(R, Qn)\nQn = NOR(S, Q)'], ['3ビットカウンタ', 'Q0 = DFF(!Q0)\nQ1 = DFF(Q1 ^ Q0)\nQ2 = DFF(Q2 ^ (Q1 & Q0))'], ['「101」を見つける順序回路', 'A = DFF(X)\nB = DFF(A & !X)\nZ = B & X'], ['リング発振器', 'Y = NAND(E, NOT(NOT(Y)))'],
];
