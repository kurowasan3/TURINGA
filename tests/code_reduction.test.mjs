// 還元（C-067）と，図解につないだ記述問題（DS-02-001・PL-01-002）：真理値の全数調べ・記述問題の答えと突き合わせる
import fs from 'fs'; import { runC } from '../js/code/cruntime.js'; import { rng, gen } from '../js/code/gens.js';
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('✗ ' + m); } };
const D = JSON.parse(fs.readFileSync(new URL('../data/code.json', import.meta.url))), P = D.problems.find(p => p.id === 'C-067'), R0 = rng(67), I = (a, b) => a + Math.floor(R0() * (b - a + 1));
const run = (src, stdin, lang = 'cpp') => { const r = runC(src, { stdin, lang }); if (!r.ok) throw new Error(r.error.msg); return r.out.trim(); };
ok(run(P.ref.cpp, '3 2\n1 2 3\n-1 -2 3\n').split('\n')[0] === '6 8', 'TC-04-002 (2)：頂点6，辺8');
{ let e = '', yes = 0, no = 0; const one = (s) => { const [[k, m], ...C] = s.trim().split('\n').map(l => l.split(' ').map(Number)), o = run(P.ref.cpp, s).split('\n');
    // 真理値の割り当てをすべて試す（グラフを使わない）
    let sat = false; for (let a = 0; a < 2 ** k && !sat; a++) sat = C.every(c => c.some(x => (a >> (Math.abs(x) - 1) & 1) === (x > 0 ? 1 : 0))); if (sat) yes++; else no++;
    // 辺の数：三角形の 3m と，ちがう節にある x と ¬x の組の数（変数ごとに，正の出現 × 負の出現）
    const f = C.flat(), E = 3 * m + Array.from({ length: k }, (_, i) => f.filter(x => x === i + 1).length * f.filter(x => x === -i - 1).length).reduce((x, y) => x + y, 0);
    // 選び方は，3進数の小さい順に全部試したときの最初のもの
    let want = null; if (m <= 7) for (let q = 0; q < 3 ** m && !want; q++) { const L = C.map((c, i) => c[Math.floor(q / 3 ** (m - 1 - i)) % 3]); if (!L.some(x => L.includes(-x))) want = L; }
    if (o[0] !== `${3 * m} ${E}` || o[1] !== (sat ? 'YES' : 'NO') || (o.length === 3) !== sat || want && o[2] !== want.join(' ')) return `${s}${o.join('/')} ${sat} ${E}`;
    if (sat) { const L = o[2].split(' ').map(Number); if (L.length !== m || L.some((x, i) => !C[i].includes(x) || L.includes(-x))) return `矛盾する選び方 ${s}`; } return ''; };
  for (let i = 0; i < 300 && !e; i++) e = one(gen('sat3', I(1, 12), 500 + i)); ok(!e && yes > 60 && no > 40, `C-067 は充足可能性の全数調べと同じ：${e || `${yes} ${no}`}`);
  const T = P.tests.map(t => t.in ?? gen(...t.g)); ok(T.every(s => s.trim().split('\n').slice(1).every(l => new Set(l.split(' ').map(x => Math.abs(x))).size === 3)), '1つの節の変数はすべて異なる'); }
// 図解「ヒープソート」：DS-02-001 のヒープから最大値を1つ取り除いた直後の配列が，(1) の答えと解説の列になる
{ const a = D.algos.find(x => x.id === 'heapsort'), src = a.src.replace('sift(a, 0, size);', 'sift(a, 0, size); break;'); ok(src !== a.src && a.proofs.some(x => (x.id || x) === 'DS-02-001'), '図解とのつながり'); ok(run(src, '10\n16 14 10 8 7 9 3 2 4 1\n', 'c') === '14 8 10 4 7 9 3 2 1 16', `DS-02-001 (1)：${run(src, '10\n16 14 10 8 7 9 3 2 4 1\n', 'c')}`); }
// PL-01-002 (3)：値渡しでは 3，参照渡し（同じ変数を2回渡す）では 8
ok(run('#include <iostream>\nvoid v(int a,int b){a=a+1;b=b+a;}\nvoid r(int &a,int &b){a=a+1;b=b+a;}\nint main(){int y=3;v(y,y);std::cout<<y<<" ";r(y,y);std::cout<<y;}', '') === '3 8', 'PL-01-002 (3)');
console.log(bad ? `code_reduction.test：${bad} / ${n} 件失敗` : `code_reduction.test：${n} 件 OK`); process.exit(bad ? 1 : 0);
