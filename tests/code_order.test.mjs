// 比較による整列の下界（C-068）：並べ方の全数調べ・理論の式・記述問題 AL-01-003 の答えと突き合わせる
import fs from 'fs'; import { runC } from '../js/code/cruntime.js'; import { rng, gen } from '../js/code/gens.js';
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('✗ ' + m); } };
const P = JSON.parse(fs.readFileSync(new URL('../data/code.json', import.meta.url))).problems.find(p => p.id === 'C-068'), R0 = rng(68), I = (a, b) => a + Math.floor(R0() * (b - a + 1));
const run = (s) => { const r = runC(P.ref.cpp, { stdin: s, lang: 'cpp' }); if (!r.ok) throw new Error(r.error.msg); return r.out.trim().split(' ').map(Number); };
const perms = (k) => (k ? perms(k - 1).flatMap(p => Array.from({ length: k }, (_, i) => [...p.slice(0, i), k, ...p.slice(i)])) : [[]]), PS = [1, 2, 3, 4, 5, 6, 7].map(perms), up = (p) => { let h = 0; while (2 ** h < p) h++; return h; };
const text = (k, E) => `${k} ${E.length}\n${E.map(x => x.join(' ') + '\n').join('')}`, count = (k, E) => PS[k - 1].filter(p => E.every(([x, y]) => p.indexOf(x) < p.indexOf(y))).length;
ok(run('5 0\n').join() === '120,7', 'AL-01-003 (2)：5個なら120通り，下界は7回');
{ let e = '', some = 0; for (let i = 0; i < 300 && !e; i++) { const s = gen('order', I(1, 7), 300 + i), [[k], ...E] = s.trim().split('\n').map(l => l.split(' ').map(Number)), c = count(k, E), o = run(s); if (E.length && c > 1) some++; if (!c || o[0] !== c || o[1] !== up(c)) e = `${s}${o} / ${c}`; } ok(!e && some > 100, `並べ方の全数調べと同じ：${e || some}`); }
// どの比較も，結果の2通りで並びが分かれ（和はもとの数），多い方には半分以上が残る。下界は高々1しか減らない
{ let e = ''; for (let i = 0; i < 80 && !e; i++) { const k = I(2, 6), [, ...E] = gen('order', k, 700 + i).trim().split('\n').map(l => l.split(' ').map(Number)), [p, h] = run(text(k, E)), x = I(1, k), y = x % k + 1, a = count(k, [...E, [x, y]]), b = count(k, [...E, [y, x]]); if (a + b !== p || Math.max(a, b) * 2 < p || up(Math.max(a, b)) < h - 1) e = `${text(k, E)}${x} ${y} ${a} ${b}`; } ok(!e, `比較1回での減り方：${e}`); }
// 互いに関係のない組に分けて並べ終えたとき：多項係数
{ const f = (k) => (k ? k * f(k - 1) : 1); let e = ''; for (let i = 0; i < 40; i++) { const a = I(1, 6), b = I(1, 6), E = []; for (let j = 1; j < a; j++) E.push([j, j + 1]); for (let j = 1; j < b; j++) E.push([a + j, a + j + 1]); const w = Math.round(f(a + b) / f(a) / f(b)); if (run(text(a + b, E))[0] !== w) e = `${a} ${b}`; } ok(!e, `2つの整列ずみの列の合わせ方 ${e}`); }
ok(P.tests.some(t => t.out && +t.out.split(' ')[0] > 2 ** 32) && up(479001600) === 29, '32ビットを超えるテスト・12個の下界は29');
console.log(bad ? `code_order.test：${bad} / ${n} 件失敗` : `code_order.test：${n} 件 OK`); process.exit(bad ? 1 : 0);
