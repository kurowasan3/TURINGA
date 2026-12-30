// データベース：スケジュールの読み取り・先行グラフ・値の動き・厳密な2相ロック
export const FILE_VERSION = '0.1.0';
export const MAX_T = 4, MAX_OPS = 24;
// "r1(x) w2(x)" → [{ t: 1, c: 'r', x: 'x' }, …]
export function parseSchedule(s) {
  const ops = [], z = s.normalize('NFKC').replace(/[,、→;]/g, ' '), re = /\s*([rwRW])\s*(\d+)\s*\(\s*([A-Za-z]\w{0,3})\s*\)/y;
  while (re.lastIndex < z.length && z.slice(re.lastIndex).trim()) { const at = re.lastIndex, m = re.exec(z); if (!m) throw new Error(`「${z.slice(at).trim().slice(0, 12)}」が読めません。r1(x) w2(x) のように書きます`); ops.push({ t: +m[2], c: m[1].toLowerCase(), x: m[3] }); }
  if (!ops.length) throw new Error('操作がありません'); if (ops.length > MAX_OPS) throw new Error(`操作は ${MAX_OPS} 個までにしてください`); const bad = ops.find(o => o.t < 1 || o.t > MAX_T); if (bad) throw new Error(`トランザクションの番号は 1〜${MAX_T} です（T${bad.t} がある）`);
  return ops;
}
export const txns = (ops) => [...new Set(ops.map(o => o.t))].sort((a, b) => a - b), items = (ops) => [...new Set(ops.map(o => o.x))].sort(), show = (o) => `${o.c}${o.t}(${o.x})`;
export const conflict = (a, b) => a.t !== b.t && a.x === b.x && (a.c === 'w' || b.c === 'w');
// 先行グラフ。edges：[{ a, b, by: [[i, j], …] }]（by は理由になった操作の番号の組）。order：辞書順で最小の直列の順（なければ null）。cycle：閉路の1つ
export function precedence(ops) {
  const m = new Map(); ops.forEach((q, j) => { for (let i = 0; i < j; i++) if (conflict(ops[i], q)) { const k = ops[i].t + ',' + q.t; if (!m.has(k)) m.set(k, { a: ops[i].t, b: q.t, by: [] }); m.get(k).by.push([i, j]); } });
  const edges = [...m.values()].sort((p, q) => p.a - q.a || p.b - q.b), T = txns(ops), left = new Set(T), order = [];
  for (;;) { const u = T.find(t => left.has(t) && !edges.some(d => d.b === t && left.has(d.a))); if (u === undefined) break; left.delete(u); order.push(u); }
  return { edges, order: left.size ? null : order, cycle: left.size ? findCycle([...left], edges.map(d => [d.a, d.b])) : null };
}
// 閉路の書き始めを，いちばん小さい番号にそろえる
const turn = (c) => { const s = c.indexOf(Math.min(...c)); return [...c.slice(s), ...c.slice(0, s)]; };
// nodes のどれにも入ってくる辺があるとき，さかのぼって閉路を1つ取り出す（待ちのグラフは，どれからも辺が出ているので，向きを逆にして渡す）
function findCycle(nodes, E) { const S = new Set(nodes), path = [nodes[0]]; for (;;) { const p = E.find(([a, b]) => b === path.at(-1) && S.has(a)); if (!p) return null; const i = path.indexOf(p[0]); if (i >= 0) return turn(path.slice(i).reverse()); path.push(p[0]); } }
// 値の動き：Ti の書きは「Ti がそれまでに読んだ値（データごとに最後のもの）の合計 ＋ 10^(i-1)」。はじめはすべて 0。
// 書く値が読んだ値すべてで変わるので，読んだ値の違いがあとの値にも現れる。reads：トランザクションごとの，読んだ値の並び
export const add = (t) => 10 ** (t - 1);
export function runValues(ops) {
  const db = Object.fromEntries(items(ops).map(x => [x, 0])), loc = Object.fromEntries(txns(ops).map(t => [t, {}])), reads = Object.fromEntries(txns(ops).map(t => [t, []]));
  const steps = ops.map(o => { let v; if (o.c === 'r') { v = loc[o.t][o.x] = db[o.x]; reads[o.t].push(v); } else v = db[o.x] = Object.values(loc[o.t]).reduce((a, b) => a + b, 0) + add(o.t); return { o, v, db: { ...db } }; });
  return { steps, db, reads };
}
export const serial = (ops, order) => order.flatMap(t => ops.filter(o => o.t === t));
export const perms = (a) => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(r => [x, ...r])));
// 結果が同じ：最後の値も，どのトランザクションが読んだ値も同じ
export const sameRun = (a, b) => Object.keys(a.db).every(k => a.db[k] === b.db[k]) && Object.keys(a.reads).every(t => String(a.reads[t]) === String(b.reads[t]));
// 1つずつ行ったすべての順の結果
export const serials = (ops) => perms(txns(ops)).map(order => ({ order, ...runValues(serial(ops, order)) }));
// 厳密な2相ロック。読みは共有ロック S，書きは占有ロック X。ロックは最後の操作のあと（コミット）でまとめて放す。
// 毎回，まだ終わっていない操作を元の順に見て，最初に進められるものを1つ行う。どれも進められなければデッドロック
export function twoPL(ops) {
  const left = ops.map((o, i) => ({ ...o, i })), lock = new Map(), log = [], sched = [], waiting = new Set(); const L = (x) => { if (!lock.has(x)) lock.set(x, new Map()); return lock.get(x); };
  const blockers = (o) => [...L(o.x)].filter(([t, m]) => t !== o.t && (o.c === 'w' || m === 'X')).map(([t]) => t).sort((a, b) => a - b); const snap = () => [...lock].filter(([, m]) => m.size).map(([x, m]) => ({ x, by: [...m].map(([t, k]) => ({ t, k })) }));
  while (left.length) {
    const seen = new Set(); let done = false;
    for (let i = 0; i < left.length; i++) { const o = left[i]; if (seen.has(o.t)) continue; seen.add(o.t); const b = blockers(o);
      if (b.length) { if (!waiting.has(o.i)) { waiting.add(o.i); log.push({ k: 'wait', o, by: b, locks: snap() }); } continue; }
      if (o.c === 'w') L(o.x).set(o.t, 'X'); else if (!L(o.x).has(o.t)) L(o.x).set(o.t, 'S'); left.splice(i, 1); sched.push({ t: o.t, c: o.c, x: o.x }); log.push({ k: 'run', o, locks: snap() });
      if (!left.some(q => q.t === o.t)) { for (const m of lock.values()) m.delete(o.t); log.push({ k: 'commit', t: o.t, locks: snap() }); } done = true; break; }
    if (!done) { const head = [...seen].map(t => left.find(o => o.t === t)), E = head.flatMap(o => blockers(o).map(b => [o.t, b])); return { log, sched, dead: turn(findCycle(head.map(o => o.t), E.map(([a, b]) => [b, a])).reverse()), waits: E, left: left.length }; }
  }
  return { log, sched, dead: null, waits: [], left: 0 };
}
export const TXN_PRESETS = [
  ['更新の消失', 'r1(x) r2(x) w1(x) w2(x)', 'どちらも古い値を読んでから書くので，先に書いた T1 の更新が消えます。'],
  ['直列化できる', 'r1(x) w1(x) r2(x) w2(x) r1(y) w1(y) r2(y) w2(y)', '混ざっていますが，x も y も T1 が先なので，T1 → T2 の順と同じです。'],
  ['読むたびに違う値', 'r1(x) r2(x) w2(x) r1(x)', 'T1 が同じ x を2回読む間に T2 が書きかえるので，2回の値が違います。'],
  ['3つの閉路', 'r1(x) w2(x) r2(y) w3(y) r3(z) w1(z)', 'どの2つも片方向の辺だけですが，3つで1周します。'],
  ['デッドロック', 'r1(x) r2(y) w1(y) w2(x)', '「2相ロック」に切り替えると，T1 と T2 が互いのロックを待ちます。'],
  ['閉路があるのに同じ結果', 'r1(x) w2(x) w1(x) w3(x)', '閉路がありますが，最後に T3 が読まずに書くので，読んだ値も最後の値も T1 → T2 → T3 の順と同じです。'],
];
