// 実行の窓口（engine.js）を，本物の Pyodide・Clang で動かす：3つの言語で同じ答え・まちがいの報告・トレース
import { runJob } from '../js/code/engine.js'; import { compareOut } from '../js/code/runner.js'; import { arrays, linked, layoutLinked, callTree, changes, indexVars, parseDirs, graphOf, flowIndex, text } from '../js/code/tracemodel.js'; import fs from 'fs';
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('✗ ' + m); } };
const D = JSON.parse(fs.readFileSync(new URL('../data/code.json', import.meta.url))); const P = (id) => D.problems.find(p => p.id === id);
for (const id of ['C-001', 'C-016', 'C-026', 'C-028', 'C-040']) {     // 参照解を Pyodide と Clang でも
  const p = P(id), l = p.ref.c ? 'c' : 'cpp', ins = p.tests.slice(0, 5).map(t => t.in); for (const [job, nm] of [[{ lang: 'py', src: p.ref.py }, 'Pyodide'], [{ lang: l, engine: 'clang', src: p.ref[l] }, 'Clang']]) { const rs = await runJob({ ...job, inputs: ins }); ok(rs.length === 5 && rs.every((r, i) => r.ok && compareOut(r.out, p.tests[i].out).ok), `${id} ${nm}：${JSON.stringify(rs.find(r => !r.ok)?.error || rs[0].out)}`); }
}
{ const [r] = await runJob({ lang: 'cpp', engine: 'clang', src: '#include <bits/stdc++.h>\nint main(){\n int x = y;\n}' }); ok(!r.ok && r.error.line === 3 && /undeclared/.test(r.error.msg), `Clang の誤りの行 ${JSON.stringify(r.error)}`);
  const [q] = await runJob({ lang: 'cpp', engine: 'clang', src: '#include <iostream>\n#include <ranges>\n#include <span>\ntemplate<class T> struct A{ virtual T f(){return 1;} }; struct B: A<int>{int f() override{return 7;}}; int main(){B b; A<int>&a=b; std::cout<<a.f()<<"\\n"; }' }); ok(q.ok && q.out === '7\n', `Clang で継承 ${JSON.stringify(q.error || q.out)}`);
  const [s] = await runJob({ lang: 'cpp', src: 'struct A{virtual int f(){return 1;}};int main(){}' }); ok(!s.ok && s.error.kind === 'unsupported', '内蔵が対応しない書き方は unsupported と伝える'); }
// Python から JavaScript（通信・保存した記録）へ出る口は閉じてある。標準ライブラリは使える
for (const src of ['import js', 'import sys\nsys.modules.pop("js", None)\nimport js', 'import pyodide_js', 'from pyodide.code import run_js', 'from pyodide.http import open_url']) { const [r] = await runJob({ lang: 'py', src }); ok(!r.ok && /ModuleNotFoundError/.test(r.error.msg), `Python の隔離：${src}：${JSON.stringify(r.error || r.out)}`); }
{ const [r] = await runJob({ lang: 'py', src: 'import random, heapq, collections, functools, itertools, math, bisect, re, string, typing, dataclasses, decimal, fractions\nprint(1)' }); ok(r.ok && r.out === '1\n', `標準ライブラリ ${JSON.stringify(r.error)}`); }
{ const [r] = await runJob({ lang: 'py', mode: 'trace', src: P('C-026').ref.py, inputs: ['4 2\n1 2 3 4\n'] }); const G = linked(r.steps.at(-3)); ok(G && G.nodes.size >= 4 && layoutLinked(G).list, 'Python の連結リストを図にできる'); ok(callTree(r.steps).n >= 5, 'Python の呼び出し木'); }
{ const p = P('C-018'), [r] = await runJob({ lang: 'cpp', mode: 'trace', src: p.ref.cpp, inputs: [p.samples[0].in] }); const s = r.steps.at(-5), g = graphOf(s, parseDirs(r.dirs)[0]); ok(g && g.nodes.length === 5 && g.edges.length === 6 && g.nodes.some(x => x.dist === '7') && g.nodes.filter(x => x.seen).length === 5, `グラフの読み取り ${JSON.stringify(g?.nodes)}`); const a = arrays(r.steps.at(-5), indexVars(p.ref.cpp)); ok(a.some(x => x.name === 'd'), '配列の読み取り'); }
{ const src = '#include <stdio.h>\nint main(){int a[4]={4,3,2,1};for(int i=0;i<3;i++){int t=a[i];a[i]=a[i+1];a[i+1]=t;}return 0;}', [r] = await runJob({ lang: 'c', mode: 'trace', src }); const all = r.steps.flatMap((s, i) => changes(r.steps[i - 1], s)); ok(all.includes('a[0]：4 → 3') && all.includes('a[1]：3 → 4'), `変化の説明 ${all.slice(0, 8)}`); const m = arrays(r.steps.find(s => s.fr[0].v.some(v => v[0] === 'i' && v[1].v === 1)), indexVars(src)); ok(m[0].marks.get('i') === 1, '添字の変数の位置'); }
// 前の実行の影響が，次の実行に残らない。[名前, 影響を残そうとするコード, 残っていないと OK と出るコード]
{ const one = async (src, o = {}) => (await runJob({ lang: 'py', src, ...o }))[0], said = (r) => r.error ? r.error.msg : r.out.trim();
  for (const [nm, a, b] of [
    ['モジュールの値', 'import math\nmath.pi = 3', 'import math\nprint("OK" if math.pi > 3.1 else math.pi)'],
    ['組み込み関数', 'import builtins\nbuiltins.len = lambda x: 42\nbuiltins.zzz = 1', 'import builtins\nprint("OK" if len([]) == 0 and not hasattr(builtins, "zzz") else "NG")'],
    ['実行に使う部品', 'import json, io, sys\njson.dumps = io.StringIO = None\nsys._getframe(1).f_globals["_run"] = None', 'print("OK")'],
    ['再帰の上限', 'import sys\nsys.setrecursionlimit(50000)', 'import sys\nprint("OK" if sys.getrecursionlimit() == 1000 else "NG")'],
    ['作ったファイル', 'import os\nos.makedirs("a/b"); open("a/b/x", "w").write("1"); os.chmod("a", 0); f = open("/dev/zz", "w")\nos.environ["ZZ"] = "1"; os.chdir("/tmp")', 'import os\nprint("OK" if os.listdir(".") == [] and os.getcwd() != "/tmp" and not os.path.exists("/dev/zz") and "ZZ" not in os.environ else "NG")'],
    ['空にした標準ライブラリ', 'import os\nfor f in os.listdir("/lib"):\n  if f.endswith("zip"): open("/lib/" + f, "wb").close()', 'import csv, statistics\nprint("OK")'],
  ]) { const x = await one(a), y = await one(b); ok(x.ok && said(y) === 'OK', `Python の状態が残らない：${nm}：${said(x)} → ${said(y)}`); }
  const rs = await runJob({ lang: 'py', src: 'import math\nprint(math.pi)\nmath.pi = 3', inputs: ['', '', ''] }); ok(rs.length === 3 && rs.every(r => r.out === '3.141592653589793\n'), '同じ採点の中でも，前の入力の影響が残らない');
  const q = 'import random\nprint(random.random())', [u, v] = [await one(q), await one(q)]; ok(u.ok && u.out !== v.out, '乱数は実行ごとに変わる');
  // メモリの上限：一度に取っても，少しずつ取っても止まり，次の実行は動く。上限より小さければ使える
  for (const src of ['a = [0] * 10**9', 'a = bytearray(700 * 10**6)', 'a = []\nwhile True: a.append(bytearray(10**6))']) { const r = await one(src), z = await one('print(1)'); ok(!r.ok && /メモリが足りません/.test(r.error.msg) && z.out === '1\n', `Python のメモリの上限：${said(r)} → ${said(z)}`); }
  { const r = await one('print(len(bytearray(200 * 10**6)))'); ok(r.out === '200000000\n', `200MB は使える ${said(r)}`); }
  // 実行環境ごと落ちても，そのプログラムの失敗として伝え，次は新しい環境で動く
  { const msg = [], l = console.error; console.error = () => {}; const [r] = await runJob({ lang: 'py', src: 'import sys\nsys.setrecursionlimit(10**7)\ndef f(n): return f(n + 1)\nf(0)' }, (m) => msg.push(m)); console.error = l; const z = await one('print(1)'); ok(!r.ok && /スタックオーバーフロー/.test(r.error.msg) && msg.some(m => m.crash) && z.out === '1\n', `深すぎる再帰 ${said(r)} → ${said(z)}`); }
}
// 表の矢印：漸化式から別に求めた「読むはずのマス」と，全部の書き込みで一致する（C/C++ と Python）
{ let sd = 7; const I = (a, b) => { sd = (sd * 1103515245 + 12345) % 2147483648; return a + Math.floor(sd / 2147483648 * (b - a + 1)); }, str = (n) => Array.from({ length: n }, () => 'ab'[I(0, 1)]).join('');
  const key = (a) => [...new Set(a.map(x => x.join()))].sort().join(' '), T = {
    'C-010': ['d', () => { const n = I(2, 4), W = I(3, 7), w = Array.from({ length: n }, () => I(1, 5)); return { in: `${n} ${W}\n${w.map(x => `${x} ${I(1, 9)}`).join('\n')}\n`, want: (i, j) => [[[i - 1, j]], [[i - 1, j], [i - 1, j - w[i - 1]]]].slice(0, j >= w[i - 1] ? 2 : 1), cells: n * (W + 1) }; }],
    'C-011': ['L', () => { const x = str(I(2, 6)), y = str(I(2, 6)); return { in: `${x}\n${y}\n`, want: (i, j) => [x[i - 1] === y[j - 1] ? [[i - 1, j - 1]] : [[i - 1, j], [i, j - 1]]], cells: x.length * y.length }; }],
    'C-013': ['d', () => { const x = str(I(2, 6)), y = str(I(2, 6)); return { in: `${x}\n${y}\n`, want: (i, j) => [[[i - 1, j - 1], [i - 1, j], [i, j - 1]]], cells: x.length * y.length }; }] };
  for (const [id, [nm, mk]] of Object.entries(T)) for (const lang of ['cpp', 'py']) { const src = P(id).ref[lang], iv = indexVars(src), cs = Array.from({ length: 6 }, mk), rs = await runJob({ lang, mode: 'trace', src, inputs: cs.map(c => c.in), maxSteps: 3000 }); let bad1 = '', cnt = 0;
    rs.forEach((r, q) => { const f = flowIndex(r.steps), seen = new Set(); r.steps.forEach((s, i) => { const a = arrays(s, iv).find(z => z.names.has(nm)), x = a && f(i, a); if (!x) return; cnt++; seen.add(x.to.join()); if (!cs[q].want(...x.to).some(w => key(w) === key(x.from))) bad1 ||= `${cs[q].in} ${x.to}←${x.from.join(' ')}`; }); if (!r.ok || r.truncated || seen.size !== cs[q].cells) bad1 ||= `矢印の出たマス ${seen.size} / ${cs[q].cells} ${r.error?.msg || ''}`; });
    ok(!bad1 && cnt > 40, `${id} ${lang} の矢印：${bad1 || cnt}`); }
  const at = async (lang, src, nm, inputs) => { const [r] = await runJob({ lang, mode: 'trace', src, inputs }), f = flowIndex(r.steps), iv = indexVars(src); return { r, x: r.steps.flatMap((s, i) => arrays(s, iv).filter(a => a.names.has(nm)).map(a => f(i, a)).filter(Boolean)).map(x => `${x.to}←${x.from.join(' ')}`) }; };
  { const { r, x } = await at('cpp', '#include <cstdio>\nint m[6][6];\nint c(int n,int k){\n  if(k==0||k==n) return m[n][k]=1;\n  if(m[n][k]) return m[n][k];\n  m[n][k]=c(n-1,k-1)+c(n-1,k);\n  return m[n][k];\n}\nint main(){printf("%d",c(5,2));}', 'm'); ok(r.out === '10' && x.join('|') === '2,1←1,0 1,1|3,1←2,0 2,1|4,1←3,0 3,1|3,2←2,1 2,2|4,2←3,1 3,2|5,2←4,1 4,2', `メモ化再帰の矢印 ${x}`); }
  { const { x } = await at('cpp', 'int main(){int a[2][2]={{1,2},{3,4}};int t=a[0][1];a[0][1]=a[1][0];a[1][0]=t;int k=0;a[1][1]=k;for(int i=0;i<2;i++)a[i][0]=i;}', 'a'); ok(x.join('|') === '0,1←1,0|1,0←0,1', `変数をはさんだ値と，表と関係のない代入 ${x}`); }
  // Python：矢印のための計算が，プログラムの動きを変えない（関数・自作クラス・セイウチ演算子を2回実行しない）。分からない文では矢印を出さない
  { const { r, x } = await at('py', 'class A:\n    def __init__(s): s.n = 0\n    def __getitem__(s, i):\n        s.n += 1\n        return i\nc = [0]\ndef g(v):\n    c[0] += 1\n    return v\na = A()\nd = [[1, 2], [3, 4]]\nd[0][a[1]] = d[1][0]\nd[1][1] = g(d[0][0]) + a[0]\nif (z := g(1)): d[1][0] = d[0][0] if z > 1 else 7\nd[0][0] = d[-1][-1] + sum(d[1])\nprint(a.n, c[0], d)', 'd'); ok(r.ok && r.out === '2 2 [[9, 3], [7, 1]]\n' && x.join('|') === '0,0←1,0 1,1', `Python を2回実行しない ${r.out} ${x} ${r.error?.msg || ''}`); }
}
// 選ばれたマスと道すじ：入力だけから別に計算した「値を作ったマス」と，全部の書き込みで一致する。道すじをたどると，答えの値になる
{ let sd = 11; const I = (a, b) => { sd = (sd * 1103515245 + 12345) % 2147483648; return a + Math.floor(sd / 2147483648 * (b - a + 1)); }, str = (n) => Array.from({ length: n }, () => 'ab'[I(0, 1)]).join(''), T2 = (n, m, f) => { const t = []; for (let i = 0; i <= n; i++) { t.push([]); for (let j = 0; j <= m; j++) t[i][j] = f(i, j, t); } return t; }, K = (a) => a.map(x => x.join()).sort().join(' ');
  // case：[入力, want(i, j, 何回めの書き込みか, 言語) → 値になったマス, 道すじの検査]
  const T = {
    'C-010': ['d', () => { const n = I(2, 4), W = I(3, 7), it = Array.from({ length: n }, () => [I(1, 5), I(1, 4)]), t = T2(n, W, (i, j, t) => i ? Math.max(t[i - 1][j], j >= it[i - 1][0] ? t[i - 1][j - it[i - 1][0]] + it[i - 1][1] : 0) : 0);
      return { in: `${n} ${W}\n${it.map(x => x.join(' ')).join('\n')}\n`, goal: [n, W], want: (i, j, k) => { const w = it[i - 1][0]; return k && t[i - 1][j - w] + it[i - 1][1] > t[i - 1][j] ? [[i - 1, j - w]] : [[i - 1, j]]; }, sum: (E) => E.reduce((s, [x, y]) => s + (x[1] !== y[1] ? it[y[0] - 1][1] : 0), 0) === t[n][W] }; }],
    'C-011': ['L', () => { const x = str(I(2, 6)), y = str(I(2, 6)), t = T2(x.length, y.length, (i, j, t) => i && j ? x[i - 1] === y[j - 1] ? t[i - 1][j - 1] + 1 : Math.max(t[i - 1][j], t[i][j - 1]) : 0);
      return { in: `${x}\n${y}\n`, goal: [x.length, y.length], want: (i, j) => [x[i - 1] === y[j - 1] ? [i - 1, j - 1] : t[i - 1][j] >= t[i][j - 1] ? [i - 1, j] : [i, j - 1]], sum: (E) => E.filter(([a, b]) => a[0] < b[0] && a[1] < b[1]).length === t[x.length][y.length] }; }],
    'C-013': ['d', () => { const x = str(I(2, 6)), y = str(I(2, 6)), t = T2(x.length, y.length, (i, j, t) => i && j ? Math.min(t[i - 1][j - 1] + (x[i - 1] !== y[j - 1]), t[i - 1][j] + 1, t[i][j - 1] + 1) : i + j);
      return { in: `${x}\n${y}\n`, goal: [x.length, y.length], want: (i, j, k, lang) => { const c = [[t[i - 1][j - 1] + (x[i - 1] !== y[j - 1]), [i - 1, j - 1]], [t[i - 1][j] + 1, [i - 1, j]], [t[i][j - 1] + 1, [i, j - 1]]]; if (lang === 'py') c.push(c.shift()); return [c.find(z => z[0] === t[i][j])[1]]; }, sum: (E) => { const s = E.at(-1)[0]; return s[0] + s[1] + E.reduce((n, [a, b]) => n + (a[0] < b[0] && a[1] < b[1] ? x[b[0] - 1] !== y[b[1] - 1] : 1), 0) === t[x.length][y.length]; } }; }],
    'C-014': ['m', () => { const n = I(3, 5), p = Array.from({ length: n + 1 }, () => I(1, 9)), best = (i, j) => { if (i === j) return [0, null]; let b = [Infinity]; for (let k = i; k < j; k++) { const c = best(i, k)[0] + best(k + 1, j)[0] + p[i - 1] * p[k] * p[j]; if (c < b[0]) b = [c, k]; } return b; };
      const leaf = (i, j) => { const k = best(i, j)[1]; return k === null ? [] : [[[i, k], [i, j]], [[k + 1, j], [i, j]], ...leaf(i, k), ...leaf(k + 1, j)]; };
      return { in: `${n}\n${p.join(' ')}\n`, goal: [1, n], last: (i, j) => { const k = best(i, j)[1]; return [[i, k], [k + 1, j]]; }, sum: (E) => K(E.map(x => [x.join('>')])) === K(leaf(1, n).map(x => [x.join('>')])) }; }] };
  for (const [id, [nm, mk]] of Object.entries(T)) for (const lang of ['cpp', 'py']) { const src = P(id).ref[lang], iv = indexVars(src), cs = Array.from({ length: 8 }, mk), rs = await runJob({ lang, mode: 'trace', src, inputs: cs.map(c => c.in), opt: { maxSteps: 3000 } }); let e = '', cnt = 0;
    rs.forEach((r, q) => { const f = flowIndex(r.steps), c = cs[q], k = new Map(), end = new Map(); let A = null, ai = 0; if (!r.ok || r.truncated) e ||= '最後まで動かない';
      r.steps.forEach((s, i) => { const a = arrays(s, iv).find(z => z.names.has(nm)); if (!a) return; A = a; ai = i; const x = f(i, a); if (!x) return; cnt++; const id2 = x.to.join(), n = k.get(id2) || 0; k.set(id2, n + 1); if (!x.sel) { e ||= `${c.in} ${id2} 見分けられない`; return; } if (c.want && K(c.want(...x.to, n, lang)) !== K(x.sel)) e ||= `${c.in} ${id2}←${K(x.sel)}`; end.set(id2, x); });
      if (c.last) for (const [z, x] of end) if (K(c.last(...x.to)) !== K(x.sel)) e ||= `${c.in} ${z}←${K(x.sel)}`;
      const p = f.path(ai, A); if (!p || p.cut || p.goal.join() !== c.goal.join() || !p.edges.length || !c.sum(p.edges)) e ||= `道すじ ${c.in} ${JSON.stringify(p?.edges)} ${p?.cut}`; });
    ok(!e && cnt > 40, `${id} ${lang} の選ばれたマスと道すじ：${e || cnt}`); }
  // 見分けられないときは，選んだと言わない（自作の関数に渡した・1手で2つ書いた）。負けた側・条件・添字は除く
  const see = async (lang, src) => { const [r] = await runJob({ lang, mode: 'trace', src }), f = flowIndex(r.steps), iv = indexVars(src); return r.ok ? r.steps.flatMap((s, i) => arrays(s, iv).filter(a => a.names.has('a')).map(a => f(i, a)).filter(Boolean)).map(x => `${x.to}←${x.sel ? x.sel.join(' ') : '?'}`).join('|') : r.error.msg; };
  const c = (body, pre = '') => `#include <algorithm>\n#include <vector>\n${pre}\nint a[3][3]={{1,2,0},{4,5,6}};\nint main(){\n${body}\n}`;
  for (const [nm, got, want] of [
    ['三項演算子', await see('cpp', c('a[2][0]=a[0][0]>a[0][1]?a[1][0]:a[1][1];')), '2,0←1,1'],
    ['3つの max', await see('cpp', c('a[2][0]=std::max({a[0][0],a[1][2],a[1][0]});')), '2,0←1,2'],
    ['入れ子の max と足し算', await see('cpp', c('a[2][0]=std::max(a[0][0],std::min(a[1][0],a[1][1])+1)+a[0][1];')), '2,0←0,1 1,0'],
    ['添字に使ったマス', await see('cpp', c('a[2][1]=a[1][a[0][0]];')), '2,1←1,1'],
    ['途中の変数', await see('cpp', c('int t=std::max(a[0][0],a[1][0]);\nint u=t+1;\na[2][2]=u;')), '2,2←1,0'],
    ['if で比べてから入れる', await see('cpp', c('a[2][2]=a[0][0];\nif(a[2][2]<a[1][1]) a[2][2]=a[1][1];')), '2,2←0,0|2,2←1,1'],
    ['自作の関数', await see('cpp', c('a[2][2]=mx(a[0][0],a[1][1]);', 'int mx(int x,int y){return x>y?x:y;}')), '2,2←?'],
    ['Python の if 式と添字', await see('py', 'a = [[1, 2, 0], [4, 5, 6], [0, 0, 0]]\na[2][0] = a[1][0] if a[0][0] > a[0][1] else a[1][1]\na[2][1] = a[1][a[0][0]]\na[2][2] = max(a[0][0], min(a[1][0], a[1][1]) + 1) + a[0][1]\nprint(a)'), '2,0←1,1|2,1←1,1|2,2←0,1 1,0'],
    ['Python の行の最大', await see('py', 'a = [[1, 9, 9], [0, 0, 0]]\na[1][0] = max(a[0])\na[1][1] = min(a[0][k] + k for k in range(3) if a[0][k] > 1)\nprint(a)'), '1,0←0,1|1,1←0,1'],
  ]) ok(got === want, `選ばれたマス：${nm}：${got}（正しくは ${want}）`); }
// ラムダが値でキャプチャした変数は「写し」として出る。参照キャプチャは出さない
{ const [r] = await runJob({ lang: 'cpp', mode: 'trace', src: '#include <cstdio>\n#include <vector>\nint main(){\n  int k=3; std::vector<int> v={1,2};\n  auto f=[k,v](int x){\n    return k+x+v[0];\n  };\n  k=10; v[0]=99;\n  auto g=[&k](int x){ return k+x; };\n  auto h=[=](int k) mutable { v[0]+=k; return v[0]; };\n  printf("%d %d %d %d",f(1),g(1),h(1),h(1));\n}' }); const fr = (l) => r.steps.filter(s => s.l === l && s.fr.at(-1).fn === 'ラムダ').map(s => s.fr.at(-1).v.map(x => `${x[0]}=${text(x[1])}${x[3] || ''}`).join(' '));
  ok(r.out === '5 11 100 101' && fr(6).length && fr(6).every(x => x === 'x=1 k=3cap v=[1, 2]cap'), `値キャプチャ ${fr(6)}`); ok(fr(9).every(x => x === 'x=1'), `参照キャプチャ ${fr(9)}`); ok(fr(10)[0] === 'k=1 v=[99, 2]cap' && fr(10).at(-1) === 'k=1 v=[101, 2]cap', `mutable と，引数に隠れた変数 ${fr(10)}`); }
// 深い再帰で図から省いた段を伝える
{ const src = 'int f(int*a,int l){int b[2]={l,l};if(l==0)return b[0];return f(a,l-1)+a[0];}\nint main(){int a[1]={1};return f(a,6);}', [r] = await runJob({ lang: 'cpp', mode: 'trace', src }); const om = (n) => arrays(r.steps.filter(s => s.fr.length === n).at(-1), indexVars(src)).omit; ok(om(4) === null && om(8)?.frames === 6 && om(8).names.join() === 'b', `省いた段 ${JSON.stringify([om(4), om(8)])}`); const q = 'int f(int*a,int l){return l?f(a,l-1):a[0];}\nint main(){int a[1]={1};return f(a,6);}', [z] = await runJob({ lang: 'cpp', mode: 'trace', src: q }); ok(z.steps.every(s => arrays(s, indexVars(q)).omit === null), '同じ配列を渡すだけなら，省いたとは言わない'); }
ok(compareOut('1 2 \n3\n\n', '1 2\n3').ok && !compareOut('1 2\n4', '1 2\n3').ok && compareOut('1 2\n4', '1 2\n3').first === 1 && compareOut('0.3333', '0.33333', 1e-3).ok && !compareOut('', '1').ok, '出力の比較');
console.log(bad ? `engine.test：${bad} / ${n} 件失敗` : `engine.test：${n} 件 OK`); process.exit(bad ? 1 : 0);
