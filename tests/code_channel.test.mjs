// くり返し符号と通信路容量（C-069）：整数だけの正確な計算・記述問題 IT-01-002 の答えと突き合わせる
import fs from 'fs'; import { runC } from '../js/code/cruntime.js'; import { rng } from '../js/code/gens.js';
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('✗ ' + m); } };
const P = JSON.parse(fs.readFileSync(new URL('../data/code.json', import.meta.url))).problems.find(p => p.id === 'C-069'), R0 = rng(69), I = (a, b) => a + Math.floor(R0() * (b - a + 1));
const run = (s) => { const r = runC(P.ref.cpp, { stdin: s, lang: 'cpp' }); if (!r.ok) throw new Error(r.error.msg); return r.out.trim().split(' ').map(Number); }, near = (a, b) => Math.abs(a - b) <= 1e-10 * Math.abs(b);
// E_n = Σ C(n,i) k^i (1000-k)^(n-i) / 1000^n（p = k/1000）を，整数のまま計算する。[分子, 分母]
const E = (m, k) => { let c = 1n, s = 0n; const a = BigInt(k), b = 1000n - a; for (let i = 0; i <= m; i++) { if (2 * i > m) s += c * a ** BigInt(i) * b ** BigInt(m - i); c = c * BigInt(m - i) / BigInt(i + 1); } return [s, 1000n ** BigInt(m)]; };
const num = ([a, b]) => { let e = 0; while (a * 10n ** 17n < b) { a *= 10n; e++; } return Number(a * 10n ** 34n / b) / 1e34 / 10 ** e; }, le = ([a, b], k) => a * 10n ** BigInt(k) <= b;
{ let e = '', hit = 0, miss = 0; for (let q = 0; q < 150 && !e; q++) { const N = 2 * I(0, 40) + 1, k = I(10, 450), z = I(1, 9); if (k === 1000 / 10 ** z) continue; const o = run(`${N} ${(k / 1000).toFixed(3)} ${(10 ** -z).toFixed(9)}\n`); let f = 0; for (let m = 1; m <= N && !f; m += 2) if (le(E(m, k), z)) f = m; if (f) hit++; else miss++; if (o[1] !== f || !near(o[2], num(E(f || N, k)))) e = `${N} ${k} ${z} ${o} / ${f} ${num(E(f || N, k))}`; } ok(!e && hit > 30 && miss > 30, `整数だけの計算と同じ：${e || `${hit} ${miss}`}`); }
{ const o = run('101 0.11 0.000001\n'); ok(Math.abs(o[0] - .5) < 1e-3 && o[1] === 25 && P.exp.includes('25 回') && P.exp.includes('25000'), `IT-01-002 (4)：容量は約0.5。くり返しでは ${o[1]} 回`); }
// くり返しで送れる割合 1/n は，誤りの確率の限界（ファノの不等式：1ビットを n 回で送るなら n C ≥ 1 - h(E_n)）を破らない
{ const h = (x) => (x <= 0 ? 0 : -x * Math.log2(x) - (1 - x) * Math.log2(1 - x)); let e = ''; for (let q = 0; q < 100; q++) { const N = 2 * I(0, 30) + 1, [C, , x] = run(`${N} ${(I(10, 450) / 1000).toFixed(3)} 0.000000001\n`); if (N * C < 1 - h(x) - 1e-12 && !(x <= 1e-9)) e = `${N} ${C} ${x}`; } ok(!e, `容量の限界と矛盾しない ${e}`); }
console.log(bad ? `code_channel.test：${bad} / ${n} 件失敗` : `code_channel.test：${n} 件 OK`); process.exit(bad ? 1 : 0);
