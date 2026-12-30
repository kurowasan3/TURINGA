// ネットワークの遅延（C-066）：解答例を，時刻を1ずつ進める方法・解説の式・記述問題の答え・表の道すじと突き合わせる
import fs from 'fs'; import { runC } from '../js/code/cruntime.js'; import { rng, gen } from '../js/code/gens.js'; import { arrays, flowIndex, indexVars } from '../js/code/tracemodel.js';
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('✗ ' + m); } };
const P = JSON.parse(fs.readFileSync(new URL('../data/code.json', import.meta.url))).problems.find(p => p.id === 'C-066'), R0 = rng(66), I = (a, b) => a + Math.floor(R0() * (b - a + 1)), A = (k, f) => Array.from({ length: k }, (_, i) => f(i));
const text = (c, d, L) => `${L.length} ${c.length}\n${c.join(' ')}\n${d.join(' ')}\n${L.join(' ')}\n`, run = (c, d, L) => { const r = runC(P.ref.cpp, { stdin: text(c, d, L), lang: 'cpp' }); if (!r.ok) throw new Error(r.error.msg); const [a, w] = r.out.trim().split('\n'); return { at: a.split(' ').map(Number), wait: +w }; };
// 時刻を1ずつ進める：漸化式を使わず，回線ごとの列と，伝わっている途中のパケットを追う
const clock = (c, d, L) => { const m = c.length, q = A(m, () => []), busy = A(m, () => null), fly = [], at = []; let wait = 0, got = 0; q[0] = L.map((_, i) => i);
  for (let t = 0; got < L.length; t++) {
    for (let j = 0; j < m; j++) { if (busy[j] && busy[j].end === t) { fly.push({ i: busy[j].i, to: j + 1, t: t + d[j] }); busy[j] = null; }
      for (let k = 0; k < fly.length; k++) if (fly[k].t === t) { const f = fly.splice(k--, 1)[0]; if (f.to === m) { at[f.i] = t; got++; } else q[f.to].push(f.i); } }
    for (let j = 0; j < m; j++) { if (!busy[j] && q[j].length) { const i = q[j].shift(); busy[j] = { i, end: t + L[i] * c[j] }; } if (j) wait += q[j].length; }
  } return { at, wait }; };
const same = (x, y) => x.at.join() === y.at.join() && x.wait === y.wait, rnd = () => { const m = I(1, 5); return [A(m, () => I(1, 5)), A(m, () => I(0, 9)), A(I(1, 7), () => I(1, 6))]; };
{ const o = run([100, 100], [10000, 10000], [12, 12, 12]); ok(o.at[0] === 22400 && o.at[2] === 24800 && o.wait === 0, 'NW-01-001 (3) 22.4 ms・(4) 24.8 ms'); }
{ let e = '', waits = 0; for (let k = 0; k < 400 && !e; k++) { const x = rnd(), o = run(...x), w = clock(...x); if (o.wait) waits++; if (!same(o, w)) e = `${text(...x)}${JSON.stringify([o, w])}`; } ok(!e && waits > 100, `時刻を進める方法と同じ：${e || waits}`); }
{ let e = ''; for (let k = 0; k < 200 && !e; k++) { const [c, d, L] = rnd(), z = L[0], o = run(c, d, L.map(() => z)), base = c.reduce((s, x, j) => s + z * x + d[j], 0); if (!o.at.every((t, i) => t === base + i * z * Math.max(...c))) e = text(c, d, L); if (run(c, d, L).wait !== run(c, d.map(() => I(0, 99)), L).wait) e = `伝搬で待ちが変わる ${text(c, d, L)}`; } ok(!e, `解説の式（同じ大きさ・伝搬と待ち）：${e}`); }
// 表の道すじ：最後のパケットの時刻を，道の上の送信時間と，横に進んだときの伝搬時間の和で説明できる
{ const iv = indexVars(P.ref.cpp); let e = '', up = 0; for (let k = 0; k < 40 && !e; k++) { const [c, d, L] = rnd(), r = runC(P.ref.cpp, { stdin: text(c, d, L), lang: 'cpp', trace: true, maxSteps: 3000 }), f = flowIndex(r.steps); let i = r.steps.length - 1, a; while (i >= 0 && !(a = arrays(r.steps[i], iv).find(z => z.names.has('f')))) i--;
    const p = f.path(i, a), cost = p.cells.filter(([x, y]) => x && y).reduce((s, [x, y]) => s + L[x - 1] * c[y - 1], 0) + p.edges.reduce((s, [u, v]) => s + (u[1] < v[1] && u[1] ? d[u[1] - 1] : 0), 0); up += p.edges.filter(([u, v]) => u[1] === v[1] && u[0]).length; if (p.cut || p.goal.join() !== `${L.length},${c.length}` || cost + d.at(-1) !== run(c, d, L).at.at(-1)) e = `${text(c, d, L)}${JSON.stringify(p)}`; } ok(!e && up > 20, `道すじ：${e || up}`); }
ok(P.tests.some(t => t.out && +t.out.trim().split('\n')[1] > 2 ** 32) && gen('hops', 5, 1) === gen('hops', 5, 1), '待ちの合計が32ビットを超えるテストがある');
console.log(bad ? `code_net.test：${bad} / ${n} 件失敗` : `code_net.test：${n} 件 OK`); process.exit(bad ? 1 : 0);
