// 計算量の解析：実測（n を増やして基本演算の数とメモリを数える）の当てはめと，ソースの形からの目安
export const FILE_VERSION = '0.1.1';
const lg = (n) => Math.log2(Math.max(n, 1));
export const MODELS = [
  { id: '1', name: 'O(1)', f: () => 1 }, { id: 'log', name: 'O(log n)', f: (n) => lg(n) }, { id: 'sqrt', name: 'O(√n)', f: (n) => Math.sqrt(n) },
  { id: 'n', name: 'O(n)', f: (n) => n }, { id: 'nlog', name: 'O(n log n)', f: (n) => n * lg(n) }, { id: 'n15', name: 'O(n√n)', f: (n) => n * Math.sqrt(n) },
  { id: 'n2', name: 'O(n²)', f: (n) => n * n }, { id: 'n2log', name: 'O(n² log n)', f: (n) => n * n * lg(n) }, { id: 'n3', name: 'O(n³)', f: (n) => n ** 3 }, { id: 'n4', name: 'O(n⁴)', f: (n) => n ** 4 },
  { id: 'phi', name: 'O(φⁿ)', f: (n) => 1.618034 ** n }, { id: '2n', name: 'O(2ⁿ)', f: (n) => 2 ** n }, { id: 'n2n', name: 'O(n·2ⁿ)', f: (n) => n * 2 ** n }, { id: 'nf', name: 'O(n!)', f: (n) => { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; } },
];
// pts：[{ n, y }]（n は昇順）。y ≈ c0 + c·f(n)（c, c0 ≥ 0）を相対誤差で当てはめ，誤差がほぼ同じなら増え方の小さい方を選ぶ
export function fit(pts) {
  pts = pts.filter(p => p.y > 0 && p.n > 0); if (pts.length < 3) return null;
  const out = [];
  for (const m of MODELS) {
    const xs = pts.map(p => m.f(p.n)); if (xs.some(x => !Number.isFinite(x))) continue;
    let a = 0, b = 0, c = 0, d = 0, e = 0;   // 重み 1/y² の最小二乗
    pts.forEach((p, i) => { const w = 1 / (p.y * p.y); a += w; b += w * xs[i]; c += w * xs[i] * xs[i]; d += w * p.y; e += w * xs[i] * p.y; });
    const det = a * c - b * b; let c1 = det > 1e-12 * a * c ? (a * e - b * d) / det : 0, c0 = det > 1e-12 * a * c ? (c * d - b * e) / det : d / a;
    if (m.id === '1') { c0 = d / a; c1 = 0; } else if (c1 < 0) continue; else if (c0 < 0) { c0 = 0; c1 = e / c; }
    const err = Math.sqrt(pts.reduce((s, p, i) => s + ((c0 + c1 * xs[i]) / p.y - 1) ** 2, 0) / pts.length);
    const share = m.id === '1' ? 1 : c1 * xs.at(-1) / (c0 + c1 * xs.at(-1));
    out.push({ ...m, c0, c1, err, share });
  }
  // 定数の項がほとんどを占める当てはめは，増え方の証拠にならない
  const cand = out.filter(x => x.id === '1' ? x.err < 0.06 : x.share > 0.35); const best = Math.min(...cand.map(x => x.err));
  const pick = cand.find(x => x.err <= Math.max(best * 1.35, best + 0.012)); const k = pts.length - 1;
  const slope = Math.log(pts[k].y / pts[k >> 1].y) / Math.log(pts[k].n / pts[k >> 1].n);
  const rival = cand.filter(x => x !== pick && x.err < (pick?.err ?? 0) + 0.03).map(x => x.name);
  // 誤差が大きいときは，いちばん近い式でも「この増え方」とは言えない
  return pick && pick.err <= 0.2 ? { ...pick, slope, sure: pick.err < 0.05 && rival.length === 0, rival, all: out } : { name: '決められません', err: best, slope, sure: false, rival: [], all: out, f: null };
}
// ソースの形からの目安：ループの頭の書き方から1重ごとの回り方を推し，入れ子の積の最大を取る。再帰は呼び出しの数だけ示す
export function staticEstimate(st) {
  if (!st) return null; const kind = (l) => {
    const h = l.head.replace(/\s+/g, '');
    if (/(\*=|<<=|\/=|>>=|=\w+\*2|=\w+\/2|\*2\b|\/\/=)/.test(h)) return 'log';
    if (l.kind === 'while') return /lo<=?hi|l<=?r\b|left<=?right|hi-lo|r-l>/.test(h) ? 'log?' : /empty|^\w+$|q|stack/i.test(h) ? 'n?' : '?';
    if (/range\((\d+|\w+,\d+)\)$/.test(h) && /^range\(\d+\)$/.test(h)) return '1';
    const m = /[<>]=?(\w+)/.exec(h); if (m && /^\d+$/.test(m[1]) && +m[1] <= 64 && !(m[0][0] === '>' && !/^[^;]*=\d+;/.test(h))) return '1';   // j = i; j > 0; j-- のように下る繰り返しは，始まりの値で決まる
    if (/(\w+)\*\1<=/.test(h)) return 'sqrt';
    return 'n';
  };
  const ls = (st.loops || []).map(l => ({ ...l, by: kind(l) })); let best = []; const stack = [];
  for (const l of ls) { stack.length = Math.min(stack.length, l.depth); stack.push(l.by); const w = (a) => a.reduce((s, x) => s + (x[0] === 'n' ? 1 : x[0] === 'l' ? 0.1 : x[0] === 's' ? 0.5 : x === '?' ? 0.9 : 0), 0); if (w(stack) > w(best)) best = stack.slice(); }
  const nn = best.filter(x => x[0] === 'n' || x === '?').length, lgn = best.filter(x => x[0] === 'l').length, sq = best.filter(x => x[0] === 's').length;
  const body = [nn ? 'n' + (nn > 1 ? '²³⁴⁵'[nn - 2] || `^${nn}` : '') : '', sq ? '√n' : '', lgn ? 'log n' : ''].filter(Boolean).join(' ') || '1';
  return { loops: ls, text: `O(${body})`, unsure: best.some(x => x.includes('?')), recs: st.recs || [], depth: best.length };
}
// 分割統治の漸化式 T(n) = a T(n/b) + Θ(n^d log^k n)
export function master(a, b, d, k = 0) {
  const e = Math.log(a) / Math.log(b), p = (x) => { const r = Math.round(x * 1000) / 1000; return r === 0 ? '1' : r === 1 ? 'n' : `n^${Number.isInteger(r) ? r : r.toFixed(3).replace(/0+$/, '')}`; }, L = (j) => (j === 0 ? '' : j === 1 ? ' log n' : ` log^${j} n`);
  const T = (x, j) => { const s = p(x); return s === '1' && j ? L(j).trim() : s + L(j); };
  if (Math.abs(e - d) < 1e-9) return { case: 2, e, text: `Θ(${T(d, k + 1)})` }; return e > d ? { case: 1, e, text: `Θ(${T(e, 0)})` } : { case: 3, e, text: `Θ(${T(d, k)})` };
}
