// トレース（1行ごとの書き写し）から，図に描くもの（配列・行列・木・グラフ・呼び出し木・変化）を取り出す。画面を持たない
export const FILE_VERSION = '0.1.1';

export const isArr = (v) => v && v.k === 'arr';
export const scalar = (v) => v && v.k === undefined && v.p === undefined && !v.u && !v.fnv;
const numv = (v) => scalar(v) && !v.nn && Number.isFinite(Number(v.v)) ? Number(v.v) : null;
export function text(v, d = 0) {
  if (!v) return ''; if (v.u) return '?';
  if (v.p !== undefined) return v.p === 0 ? 'NULL' : v.p === -1 ? '?' : v.x ? '✕' : '●';
  if (v.k === 'str') return JSON.stringify(v.v).slice(0, 60);
  if (v.k === 'arr') return v.str != null && d === 0 ? JSON.stringify(v.str) : `[${v.el.slice(0, 12).map(x => text(x, d + 1)).join(', ')}${v.n > 12 ? ', …' : ''}]`;
  if (v.k === 'st') return v.ty === '' || /^pair/.test(v.ty || '') ? `(${v.f.map(x => text(x[1], d + 1)).join(', ')})` : `{${v.f.map(([k, x]) => `${k}: ${text(x, d + 1)}`).join(', ')}}`;
  if (v.k === 'set' || v.k === 'map') return `{${v.el.slice(0, 8).map(x => text(x, d + 1)).join(', ')}${v.n > 8 ? ', …' : ''}}`;
  if (v.c) { const c = v.v & 255; return c >= 32 && c < 127 ? `'${String.fromCharCode(c)}'` : String(v.v); }
  if (v.b) return v.v ? 'true' : 'false';
  if (v.f) return typeof v.v === 'number' ? (Number.isInteger(v.v) ? v.v.toFixed(1) : String(+v.v.toPrecision(6))) : String(v.v);
  return String(v.v);
}

// 添字に使われている変数：配列の名前 → [1次元めに出る変数, 2次元めに出る変数]
export function indexVars(src) {
  const m = new Map(); const ids = (s) => s.match(/[A-Za-z_]\w*/g) || [];
  const s = src.replace(/\/\/.*|#(?!include|define).*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, ' ');
  for (const x of s.matchAll(/([A-Za-z_]\w*)\s*\[([^\[\]]*(?:\[[^\[\]]*\][^\[\]]*)*)\](?:\s*\[([^\[\]]+)\])?/g)) {
    const a = m.get(x[1]) || [new Set(), new Set()]; ids(x[2].replace(/\w+\s*\[.*\]/, '')).forEach(i => a[0].add(i)); if (x[3]) ids(x[3]).forEach(i => a[1].add(i)); m.set(x[1], a);
    for (const y of x[2].matchAll(/([A-Za-z_]\w*)\s*\[([^\[\]]+)\]/g)) { const b = m.get(y[1]) || [new Set(), new Set()]; ids(y[2]).forEach(i => b[0].add(i)); m.set(y[1], b); }
  }
  return m;
}

// 番地・ID → もの。ポインタの先を探すのに使う
export function heapIndex(st) {
  const at = new Map(), ranges = [];
  const reg = (v, name) => { if (!v) return; if (v.k === 'arr' && v.a) { at.set(v.a, v); ranges.push({ a: v.a, e: v.a + v.n * (v.s || 1), v, name }); v.el.forEach(x => (x.k === 'arr' || x.k === 'st') && reg(x)); } else if (v.k === 'st') { if (v.a) at.set(v.a, v); v.f.forEach(([, x]) => reg(x)); } };
  for (const h of st.hp) if (h.v) { at.set(h.a, h.v); reg(h.v); }
  for (const f of st.fr) for (const [n, v] of f.v) reg(v, n);
  for (const [n, v] of st.g) reg(v, n);
  return { get: (p) => at.get(p) || null, find: (p) => { if (at.has(p)) return { v: at.get(p), i: 0 }; let b = null; for (const r of ranges) if (p >= r.a && p <= r.e && r.v.s && (!b || r.e - r.a < b.e - b.a)) b = r; return b ? { v: b.v, i: (p - b.a) / b.v.s } : null; } };
}
const deref = (v, ix) => (v && v.p !== undefined && v.p > 0 ? ix.find(v.p)?.v || null : v);

// 配列・行列の一覧。marks：添字の変数の位置
export function arrays(st, iv, { hide = new Set() } = {}) {
  const ix = heapIndex(st), out = [], seen = new Map();
  const frames = [...st.fr].reverse().map((f, d) => ({ f, d })); if (st.g.length) frames.push({ f: { fn: '', v: st.g }, d: 99 });
  const mid = [];
  for (const { f, d } of frames) {
    if (d > 0 && d < st.fr.length - 1 && st.fr.length > 4) { mid.push(f); continue; }   // 深い再帰では，いちばん上と main だけ（省いたことは omit で伝える）
    const cur = f.v, sc = new Map([...st.g, ...st.fr.at(-1)?.v || [], ...cur].filter(x => numv(x[1]) !== null).map(x => [x[0], numv(x[1])]));
    const add = (name, v, i0 = 0) => {
      if (hide.has(name)) return;
      if (v.k === 'str') { if (iv.has(name) && d === 0 || iv.has(name) && d === 99) { const el = [...v.v].map((c, i) => ({ v: c, ch: 1, a: v.a ? v.a + i : undefined })); v = { k: 'arr', el, n: v.n || el.length, s: 1, a: v.a, sv: 1 }; } else return; }
      if (!isArr(v) || v.cls === 'tuple') return;
      const key = v.a ?? v; const rows = v.el.map(x => deref(x, ix)), mat = v.n > 0 && rows.every(r => isArr(r) && r.cls !== 'tuple') && !v.cls?.startsWith('queue');
      const w = iv.get(name) || [new Set(), new Set()];
      let o = seen.get(key); if (!o) { o = { name, names: new Set(), v, depth: d, kind: mat ? 'mat' : 'arr', rows: mat ? rows : null, marks: new Map(), cmarks: new Map(), ptr: [] }; seen.set(key, o); out.push(o); }
      o.names.add(name); const lim = v.n, cl = mat ? Math.max(...rows.map(r => r.n)) : 0;
      if (d === 0 || d === 99 || st.fr.length === 1) { for (const x of w[0]) if (sc.has(x) && sc.get(x) - i0 >= -1 && sc.get(x) <= lim) o.marks.set(x, sc.get(x) + i0); if (mat) for (const x of w[1]) if (sc.has(x) && sc.get(x) >= -1 && sc.get(x) <= cl) o.cmarks.set(x, sc.get(x)); }
    };
    for (const [n, v] of cur) {
      if (isArr(v) || v.k === 'str') add(n, v);
      else if (v.p > 0) { const t = ix.find(v.p); if (t && isArr(t.v)) { const i = Math.floor(t.i); add(n, t.v, i); const o = seen.get(t.v.a ?? t.v); if (o && i > 0 && o.kind === 'arr') o.ptr.push([n, i]); } }
      else if (v.k === 'st') v.f.forEach(([k, x]) => { const y = deref(x, ix); if (isArr(y)) add(k, y); });
    }
    const th = cur.find(x => x[0] === 'this' || x[0] === 'self'); const o = th && deref(th[1], ix); if (o && o.k === 'st') o.f.forEach(([k, x]) => { const y = deref(x, ix); if (isArr(y)) add(k, y); });
  }
  const res = out.filter(o => !out.some(m => m.kind === 'mat' && m !== o && m.rows.includes(o.v)));
  // 省いた段だけにある配列：{ frames: 省いた段の数, names: 名前 }
  const names = new Set(), drawn = new Set(out.flatMap(o => [o.v.a ?? o.v, ...(o.rows || []).map(r => r.a ?? r)]));
  for (const f of mid) for (const [n, v] of f.v) { const y = deref(v, ix); if (!hide.has(n) && isArr(y) && y.cls !== 'tuple' && !drawn.has(y.a ?? y)) names.add(n); }
  res.omit = mid.length && names.size ? { frames: mid.length, names: [...names] } : null;
  return res;
}

// 表のマスを1つ書いたとき，その値を計算するために，同じ表のどのマスを読んだか。実行中の読み書きの記録だけから求める（推測はしない）
//   C/C++：rd・wr は番地（for の i++ が同じ手に入るときは，それより前の分が r1・w1）。Python：rc・wc は「リストの ID:添字」か「フレーム/変数の名前」。間に変数をはさむときは，その変数に書いた手までさかのぼる
//   from：読んだマスのすべて。sel：そのうち，値になったマス（max・min で負けた側・条件・添字のために読んだだけのものは除く。sr の記録による）。見分けられないときは null
//   path(i, a)：i 手めまでに最後に書いたマスから，sel をさかのぼった道すじ
export function flowIndex(steps) {
  const R = (s) => s.rc || s.r1 || s.rd || [], W = (s) => s.wc || s.w1 || s.wr || [], at = new Map(); steps.forEach((s, i) => { for (const k of s.wc || s.wr || []) { const a = at.get(k); if (!a) at.set(k, [i]); else if (a.at(-1) !== i) a.push(i); } });
  const lost = steps.map((s, i) => (s.rx ? i : -1)).filter(i => i >= 0);   // Python で，書いた先が分からなかった手
  const alive = (id, p, j) => { for (let k = p; k <= j; k++) if (!steps[k].hp.some(h => h.a === id)) return false; return true; };   // Python の ID は，リストが消えると使い回される
  const last = (k, i) => { const a = at.get(k) || []; let b = -1; for (let lo = 0, hi = a.length - 1; lo <= hi;) { const m = (lo + hi) >> 1; if (a[m] < i) { b = a[m]; lo = m + 1; } else hi = m - 1; } return b; };
  const cellKey = (a, r, c) => { const v = a.rows[r]?.el[c]; return v?.a ?? (a.v.el[r]?.p > 0 ? `${a.v.el[r].p}:${c}` : undefined); };
  const cells = (a) => { const pos = new Map(); a.rows.forEach((row, r) => row.el.forEach((_, c) => { const k = cellKey(a, r, c); if (k !== undefined) pos.set(k, [r, c]); })); return pos; };
  const broken = (k, p, j) => steps[p].rc && String(k).includes(':') && (lost.some(x => x > p && x < j) || !alive(+String(k).split(':')[0], p, j));
  // i 手めに書いたマス to の値になったマス：[マスの鍵, 読んだ手]。見分けられないときは null
  const chosen = (i, pos, to) => {
    const out = new Map(), done = new Set(), q = [[i, new Set(W(steps[i])).size > 1]]; let n = 0;
    while (q.length) {
      const [j, amb0] = q.pop(), id = `${j}${amb0 ? 'x' : ''}`; if (done.has(id)) continue; done.add(id); if (n++ > 3000) return null;
      const s = steps[j], d = s.fr.length; if (s.rx || s.sr === null || !s.rc && s.sr === undefined && R(s).length >= 64) return null;
      const call = s.ev === 'call' || !s.rc && j > 0 && steps[j - 1].fr.length > d, amb = amb0 || call;   // 関数の呼び出しをはさむと，どの引数が値になったか分からない（Python で sr があるのは，自作の関数を呼ばない文だけ）
      if (call && s.ev !== 'call') for (let k = j - 1; k >= 0 && steps[k].fr.length > d; k--) if (steps[k].fr.length === d + 1 && steps[k].ev) { q.push([k, true]); if (steps[k].rv !== undefined && W(steps[k]).some(x => pos.has(x))) return null; }
      for (const k of s.sr || R(s)) {
        if (pos.has(k) && k !== to) { if (amb) return null; out.set(k, Math.max(j, out.get(k) ?? -1)); continue; }
        const p = last(k, j); if (p < 0) continue; if (broken(k, p, j)) return null; if (steps[p].w1 && !steps[p].w1.includes(k)) continue;
        q.push([p, amb || new Set(W(steps[p])).size > 1]);
      }
    }
    return [...out];
  };
  const path = (i, a) => {
    if (a.kind !== 'mat') return null; const pos = cells(a); let g = -1, key = null;
    for (const k of pos.keys()) { const p = last(k, i + 1); if (p > g) { g = p; key = k; } }
    if (g < 0) return null;
    const seen = new Set([`${key}@${g}`]), q = [[key, g]], at = new Map([[key, pos.get(key)]]), edges = []; let cut = false;
    for (let h = 0; h < q.length && h < 400; h++) {
      const [k, p] = q[h], ws = new Set(W(steps[p]).filter(x => pos.has(x))).size; if (ws > 1 && !R(steps[p]).some(x => pos.has(x))) continue;   // 表をまとめて作った手：ここが始まり
      const c = ws === 1 && !(steps[p].w1 && !steps[p].w1.includes(k)) ? chosen(p, pos, k) : null; if (!c) { cut = true; continue; }
      for (const [x, j] of c) { edges.push([pos.get(x), pos.get(k)]); at.set(x, pos.get(x)); const w = last(x, j); if (w < 0) continue; if (broken(x, w, j)) { cut = true; continue; } if (!seen.has(`${x}@${w}`)) { seen.add(`${x}@${w}`); q.push([x, w]); } }
    }
    return { goal: pos.get(key), cells: [...at.values()], edges, cut: cut || q.length > 400 };
  };
  return Object.assign((i, a) => {
    const s = steps[i]; if (a.kind !== 'mat' || !W(s).length || !s.fr.length) return null;
    const pos = cells(a), sort = (z) => z.map(k => pos.get(k)).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    const to = [...new Set(W(s).filter(k => pos.has(k)))]; if (to.length !== 1) return null;   // 1手で2つ以上書くと，どれがどれから来たか分けられない
    const from = new Set(), done = new Set(), q = [i]; let n = 0;
    while (q.length && n++ < 3000) {
      const j = q.pop(); if (done.has(j)) continue; done.add(j);
      const ks = [...R(steps[j])], d = steps[j].fr.length;
      if (steps[j].ev !== 'call') for (let k = j - 1; k >= 0 && steps[k].fr.length > d; k--) {   // 同じ文の中で呼んだ関数：渡した値と，返した値
        if (steps[k].fr.length !== d + 1) continue; if (steps[k].ev === 'call') ks.push(...R(steps[k])); else if (steps[k].ev === 'ret' && steps[k].rv !== undefined) { const w = W(steps[k]).filter(x => pos.has(x)); if (w.length) ks.push(...w); else if (!done.has(k)) q.push(k); }
      }
      for (const k of ks) { if (pos.has(k) && k !== to[0]) { from.add(k); continue; } const p = last(k, j); if (p < 0 || done.has(p) || steps[p].w1 && !steps[p].w1.includes(k)) continue;   // i++ で決まった値は，表から来たものではない
         if (steps[p].rc && String(k).includes(':') && (lost.some(x => x > p && x < j) || !alive(+String(k).split(':')[0], p, j))) continue; q.push(p); }
    }
    if (!from.size) return null; const c = chosen(i, pos, to[0]);
    return { to: pos.get(to[0]), from: sort([...from]), sel: c && sort(c.map(x => x[0])) };
  }, { path });
}

// つながった節点（連結リスト・木）。links：節点どうしを指すフィールド
export function linked(st) {
  const ix = heapIndex(st), nodes = new Map();
  for (const h of st.hp) if (h.v && h.v.k === 'st' && !h.dead) nodes.set(h.a, { a: h.a, ty: h.ty, v: h.v, out: [], lab: [], ptrs: [] });
  if (!nodes.size) return null;
  const isL = (v, ty) => v.p !== undefined && (v.p > 0 ? nodes.has(v.p) : v.to === ty) ; const slots = new Map();
  for (const n of nodes.values()) for (const [k, v] of n.v.f) { if (isL(v, n.ty)) { if (!slots.has(n.ty)) slots.set(n.ty, []); if (!slots.get(n.ty).includes(k)) slots.get(n.ty).push(k); } }
  if (!slots.size) return null;
  for (const n of nodes.values()) for (const [k, v] of n.v.f) {
    if ((slots.get(n.ty) || []).includes(k)) { if (v.p > 0 && nodes.has(v.p)) n.out.push([k, v.p]); } else { const t = deref(v, ix); if (isArr(t) && t.el.some(x => nodes.has(x.p))) t.el.forEach((x, i) => nodes.has(x.p) && n.out.push([`${k}[${i}]`, x.p])); else if (t && t.k === 'map' && t.el.some(x => nodes.has(x.f?.[1][1].p))) t.el.forEach(x => n.out.push([text(x.f[0][1]).replace(/"/g, ''), x.f[1][1].p])); else n.lab.push([k, text(v)]); }
  }
  const vars = []; st.fr.forEach((f, i) => f.v.forEach(([n, v]) => { if (v.p > 0 && nodes.has(v.p)) { nodes.get(v.p).ptrs.push(i === st.fr.length - 1 ? n : `${n}`); vars.push(v.p); } }));
  st.g.forEach(([n, v]) => { if (v.p > 0 && nodes.has(v.p)) { nodes.get(v.p).ptrs.push(n); vars.push(v.p); } });
  for (const n of nodes.values()) n.ptrs = [...new Set(n.ptrs)];
  return { nodes, slots, vars };
}
// 置き場所：根から幅を取る木の配置（リストは横1列）
export function layoutLinked(G) {
  const { nodes, slots } = G, indeg = new Map([...nodes.keys()].map(k => [k, 0])); for (const n of nodes.values()) for (const [k, t] of n.out) if (!/^(parent|prev|par|up)$/.test(k)) indeg.set(t, (indeg.get(t) || 0) + 1);
  const fwd = (n) => n.out.filter(([k]) => !/^(parent|prev|par|up)$/.test(k)); const list = [...slots.values()].every(s => s.filter(k => !/^(parent|prev|par|up)$/.test(k)).length <= 1) && [...nodes.values()].every(n => fwd(n).length <= 1);
  const roots = [...nodes.keys()].filter(k => !indeg.get(k)); const pos = new Map(); let x = 0, y = 0;
  const visit = list ? (k) => { while (k !== undefined && !pos.has(k)) { pos.set(k, { x: x++, y }); k = fwd(nodes.get(k))[0]?.[1]; } } : null;
  const tree = (k, d) => { if (pos.has(k)) return pos.get(k).x; const n = nodes.get(k), s = slots.get(n.ty) || []; pos.set(k, { x: 0, y: y + d }); const cs = fwd(n).filter(c => !pos.has(c[1])); const bin = s.filter(q => !/^(parent|prev|par|up)$/.test(q)).length === 2 && cs.length === fwd(n).length; let X;
    if (bin && cs.length) { const [l, r] = s.filter(q => !/^(parent|prev|par|up)$/.test(q)); const L = cs.find(c => c[0] === l), R = cs.find(c => c[0] === r); if (L) tree(L[1], d + 1); X = x++; if (R) tree(R[1], d + 1); } else if (cs.length) { const xs = cs.map(c => tree(c[1], d + 1)); X = (xs[0] + xs.at(-1)) / 2; } else X = x++;
    pos.get(k).x = X; return X; };
  const start = (k) => { if (pos.has(k)) return; if (list) { x = 0; visit(k); y++; } else { const y0 = y; tree(k, 0); y = y0; x += 0.6; } };
  roots.forEach(start); [...nodes.keys()].forEach(start);
  return { pos, list, w: Math.max(...[...pos.values()].map(p => p.x)) + 1, h: Math.max(...[...pos.values()].map(p => p.y)) + 1 };
}

// @view の指定：tree a [n=size] [base=1]／graph g [n=n] [seen=visited] [dist=d] [cur=u] [directed]／hide a
export function parseDirs(dirs) {
  return (dirs || []).map(d => { const [kind, ...r] = d.v.split(/\s+/); const o = { kind, args: [], opt: {}, l: d.l }; for (const x of r) { const i = x.indexOf('='); if (i > 0) o.opt[x.slice(0, i)] = x.slice(i + 1); else o.args.push(x); } return o; });
}
export function findVar(st, name) { const ix = heapIndex(st); for (const f of [...st.fr].reverse()) { const x = f.v.find(v => v[0] === name); if (x) return deref(x[1], ix) || x[1]; for (const [, v] of f.v) { const o = deref(v, ix); const y = o && o.k === 'st' && o.f.find(q => q[0] === name); if (y) return deref(y[1], ix) || y[1]; } } const g = st.g.find(v => v[0] === name); return g ? deref(g[1], ix) || g[1] : null; }
export function graphOf(st, d) {
  const g = findVar(st, d.args[0]); if (!g) return null; const ix = heapIndex(st), D = (v) => deref(v, ix); const nv = d.opt.n ? numv(/^\d+$/.test(d.opt.n) ? { v: +d.opt.n } : findVar(st, d.opt.n) || {}) : null;
  const nodes = [], edges = [], id = new Map(); const node = (k) => { if (!id.has(k)) { id.set(k, nodes.length); nodes.push({ k }); } return id.get(k); };
  if (g.k === 'map') { g.el.forEach(e => node(text(e.f[0][1]).replace(/^"|"$/g, ''))); g.el.forEach(e => { const u = node(text(e.f[0][1]).replace(/^"|"$/g, '')); const t = D(e.f[1][1]); (t?.el || []).forEach(x => { let y = D(x); let w; if (y?.k === 'arr' || y?.k === 'st') { const p = y.k === 'arr' ? y.el : y.f.map(q => q[1]); w = p[1] && text(p[1]); y = p[0]; } edges.push([u, node(text(y).replace(/^"|"$/g, '')), w]); }); }); } else if (isArr(g)) {
    const N = nv ?? g.n, base = +(d.opt.base || 0); for (let i = base; i < N + base && i < g.n; i++) node(String(i));
    const rows = g.el.map(D); const mat = rows.length && rows.every(r => isArr(r) && r.n >= N && r.n === rows[0].n && r.cls !== 'vector' || isArr(r) && r.n === g.n && d.opt.matrix !== undefined);
    const INF = +(d.opt.inf || 1e8);
    rows.forEach((r, u) => { if (!isArr(r) || u >= N + base || u < base) return; r.el.forEach((x, j) => { if (mat) { const w = numv(x); if (w && w < INF && j < N + base && j !== u) edges.push([id.get(String(u)), id.get(String(j)), w === 1 ? undefined : String(w)]); } else { let y = D(x), w; if (y?.k === 'arr' || y?.k === 'st') { const p = y.k === 'arr' ? y.el : y.f.map(q => q[1]); w = p[1] && text(p[1]); y = p[0]; } const t = numv(y); if (t !== null && id.has(String(t))) edges.push([id.get(String(u)), id.get(String(t)), w]); } }); });
  } else return null;
  const at = (nm) => { const a = nm && findVar(st, nm); if (!a) return () => undefined; if (a.k === 'map') { const m = new Map(a.el.map(e => [text(e.f[0][1]).replace(/^"|"$/g, ''), D(e.f[1][1]) || e.f[1][1]])); return (k) => m.get(k); } if (a.k === 'set') { const s = new Set(a.el.map(e => text(e).replace(/^"|"$/g, ''))); return (k) => (s.has(k) ? { v: 1 } : { v: 0 }); } return (k) => a.el?.[+k]; };
  const seen = at(d.opt.seen), dist = at(d.opt.dist), par = at(d.opt.par), cur = d.opt.cur ? d.opt.cur.split(',').map(c => { const v = findVar(st, c); return v ? text(v).replace(/^"|"$/g, '') : null; }) : [];
  const INF = +(d.opt.inf || 1e8);
  nodes.forEach(n => { const s = seen(n.k), w = dist(n.k), p = par(n.k); n.seen = s ? !!numv(s) && (d.opt.unseen === undefined || String(numv(s)) !== d.opt.unseen) : w ? numv(w) !== null && numv(w) >= 0 && numv(w) < INF && d.opt.seen === undefined : false; if (w) n.dist = w.nn || numv(w) === null ? text(w) : numv(w) >= INF ? '∞' : text(w); if (p) n.par = text(p).replace(/^"|"$/g, ''); n.cur = cur.includes(n.k); });
  const dir = d.args.includes('directed') || 'directed' in d.opt; const es = []; const ek = new Set(); for (const [u, v, w] of edges) { const k = dir ? `${u},${v}` : [u, v].sort((a, b) => a - b).join(); if (ek.has(k)) continue; ek.add(k); const a = nodes[u], b = nodes[v]; es.push({ u, v, w, tree: a.par === b.k || b.par === a.k }); }
  return { nodes, edges: es, dir };
}

// 呼び出し木：関数の呼び出し1回が1つの節点
export function callTree(steps, max = 600) {
  const root = { fn: 'main', args: '', kids: [], s: 0, e: steps.length - 1, d: 0 }, st = [root]; let n = 0;
  steps.forEach((x, i) => {
    if (x.ev === 'call') { const f = x.fr.at(-1); if (x.fr.length <= 1 && f.fn === 'main') return; n++; const node = { fn: f.fn, args: (f.ps || []).filter(p => p !== 'this' && p !== 'self').map(p => { const v = f.v.find(y => y[0] === p); const t = v ? text(v[1]) : ''; return t === '●' ? null : t.slice(0, 16); }).filter(z => z !== null).join(', '), kids: [], s: i, e: steps.length - 1, d: st.length }; if (n <= max) st.at(-1).kids.push(node); st.push(node); } else if (x.ev === 'ret') { if (st.length > 1) { const k = st.pop(); k.e = i; if (x.rv !== undefined) k.rv = String(x.rv); } }
  });
  return { root, n, cut: n > max };
}

// 直前の行で何が変わったか（言葉で）
export function changes(a, b) {
  const out = []; if (!a || !b) return out;
  if (b.ev === 'call') { const f = b.fr.at(-1); return [`${f.fn}(${(f.ps || []).map(p => { const v = f.v.find(y => y[0] === p); return v ? `${p}=${text(v[1])}` : p; }).join(', ')}) を呼び出した`]; }
  if (b.ev === 'ret') return [`${b.fr.at(-1)?.fn} が${b.rv !== undefined ? ` ${b.rv} を返して` : ''}終わる`];
  const flat = (st) => { const m = new Map(); const ix = heapIndex(st), seen = new Set(); const go = (n, v, d) => { if (!v || d > 4) return; if (v.k === 'arr') { if (v.a0 || v.cls) m.set(n + '.大きさ', { v: v.n, sz: 1 }); v.el.forEach((x, i) => go(`${n}[${i}]`, x, d + 1)); } else if (v.k === 'st') v.f.forEach(([k, x]) => go(v.ty === '' || /^pair/.test(v.ty) ? `${n}.${k}` : `${n}.${k}`, x, d + 1)); else if (v.k === 'map') v.el.forEach(e => go(`${n}[${text(e.f[0][1])}]`, e.f[1][1], d + 1)); else if (v.k === 'set') m.set(n, v); else { m.set(n, v); if (v.p > 0 && !v.rf && d < 3) { const t = ix.get(v.p); if (t && !seen.has(v.p)) { seen.add(v.p); go(t.k === 'st' ? `${n}→` : n, t, d + 1); } } } }; const f = st.fr.at(-1); (f?.v || []).forEach(([n, v]) => go(n, v, 0)); st.g.forEach(([n, v]) => go(n, v, 0)); return m; };
  if (a.fr.length !== b.fr.length) return out;
  const A = flat(a), B = flat(b);
  for (const [k, v] of B) { const o = A.get(k), t = text(v); if (!o) { if (!v.u && !v.sz) out.push(`${k} = ${t === '●' ? `${v.to || ''} を指す` : t}`); } else if (text(o) !== t || (v.p !== undefined && o.p !== v.p)) { if (v.sz) out.unshift(`${k.replace('.大きさ', '')} の要素の数 ${o.v} → ${v.v}`); else out.push(`${k}：${text(o)} → ${t === '●' ? '別のものを指す' : t}`); } }
  const H = new Set(a.hp.map(h => h.a + (h.dead ? 'x' : ''))); if (b.hp.some(h => h.a && b.fr[0].fp > 0x3000000 && !H.has(h.a + (h.dead ? 'x' : '')) && !h.dead)) out.unshift('ヒープに新しい領域を確保した'); b.hp.forEach(h => { if (h.dead && H.has(String(h.a))) out.unshift('ヒープの領域を解放した'); });
  return out.slice(0, 6);
}
