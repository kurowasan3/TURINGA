// 内蔵の C/C++ 実行系：gcc/g++ の出力（tests/fixtures/c/*.out）と一致するか，まちがいを見つけられるか
//   期待値の作り直し：node tests/cinterp.test.mjs --write（gcc・g++ が要る）
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { runC } from '../js/code/cruntime.js';
const D = new URL('./fixtures/c/', import.meta.url).pathname;
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('✗ ' + m); } };
for (const f of fs.readdirSync(D).filter(x => /\.(c|cpp)$/.test(x)).sort()) {
  const b = path.join(D, f.replace(/\.\w+$/, '')), src = fs.readFileSync(path.join(D, f), 'utf8'), cpp = f.endsWith('.cpp');
  const stdin = fs.existsSync(b + '.in') ? fs.readFileSync(b + '.in', 'utf8') : '';
  if (process.argv.includes('--write')) { const exe = '/tmp/turinga-fx'; execFileSync(cpp ? 'g++' : 'gcc', [cpp ? '-std=c++17' : '-std=c11', '-w', path.join(D, f), '-o', exe, '-lm']); fs.writeFileSync(b + '.out', execFileSync(exe, { input: stdin })); }
  const want = fs.readFileSync(b + '.out', 'utf8');
  for (const trace of [false, true]) {
    const r = runC(src, { stdin, trace, lang: cpp ? 'cpp' : 'c', maxSteps: 1e5, cap: 20 });
    ok(r.ok && r.out === want, `${f}${trace ? '（トレース）' : ''}：${r.error ? `${r.error.line}行 ${r.error.msg} ${r.error.stack || ''}` : diff(r.out, want)}`);
    ok(r.leaks.length === 0, `${f}：漏れ ${JSON.stringify(r.leaks)}`);
  }
}
function diff(a, b) { const x = a.split('\n'), y = b.split('\n'), i = y.findIndex((l, k) => l !== x[k]); return `${i + 1}行目\n   内蔵 ${x[i]}\n   gcc  ${y[i]}`; }
// まちがいの検出
const E = (src, re, lang = 'c', stdin = '') => { const r = runC(src, { lang, stdin, maxOps: 5e7 }); ok(!r.ok && re.test(r.error.msg), `検出 ${re}：${JSON.stringify(r.error || r.out)}`); return r; };
const Wn = (src, re, lang = 'c') => { const r = runC(src, { lang }); ok(r.ok && r.warns.some(w => re.test(w.m)), `警告 ${re}：${JSON.stringify([r.warns, r.error])}`); };
const M = (b, inc = '#include <stdio.h>\n#include <stdlib.h>\n') => `${inc}int main(){${b}}`;
E(M('int a[3]={1,2,3}; int i=3; printf("%d",a[i]);'), /範囲外/);
E(M('int*p=malloc(8);p[2]=1;'), /確保していない/); E(M('int*p=NULL;*p=1;'), /NULL/); E(M('int*p=malloc(4);free(p);*p=1;'), /解放済み/); E(M('int*p=malloc(4);free(p);free(p);'), /2回解放/);
E('int*f(){int x=3;return &x;}int main(){return *f();}', /スタックの範囲外/); E('int f(int n){return f(n+1)+1;}int main(){return f(0);}', /オーバーフロー/); E(M('while(1){}'), /上限/); E(M('int x=0;printf("%d",1/x);'), /0 で割/);
E(M('int x=1\nprintf("%d",x);'), /セミコロン/); E(M('printf("%d",y);'), /宣言されていません/); E(M('goto a;a:;'), /goto/); E('#include <vector>\nusing namespace std;int main(){vector<int>v(3);return v[3];}', /範囲外/, 'cpp'); E('#include <queue>\nint main(){std::queue<int>q;q.pop();}', /空/, 'cpp');
Wn(M('int x;printf("%d",x);'), /値を入れる前/); Wn(M('int x=2147483647;x=x+1;printf("%d",x);'), /あふれ/); Wn(M('int a=100000;long long b=a*a;printf("%lld",b);'), /掛け算/); Wn(M('long long b=1;printf("%d",b);'), /%lld/);
ok(runC(M('malloc(10);int*p=malloc(4);p=0;')).leaks.length === 2, '解放し忘れを数える');
// 不変条件
{ const r = runC(`#include <stdio.h>\nint main(){int a[5]={4,2,5,1,3};for(int i=0;i<5;i++){\n//@inv sorted(a,0,i)\nfor(int j=i;j>0&&a[j-1]>a[j];j--){int t=a[j];a[j]=a[j-1];a[j-1]=t;}\n//@inv forall(k,0,i,a[k]<=a[k+1])\n}\n//@inv a[0]==2\nreturn 0;}`);
  ok(r.ok && r.inv.length === 3 && r.inv[0].n === 5 && r.inv[0].ng === 0 && r.inv[1].ng === 0 && r.inv[2].ng === 1, `不変条件 ${JSON.stringify(r.inv || r.error)}`); }
// トレース：スタックの枠・ポインタ・ヒープ
{ const r = runC(fs.readFileSync(D + 'list.c', 'utf8'), { trace: true, maxSteps: 200, cap: 50 });
  ok(r.truncated && r.steps.length === 200, 'ステップの上限で打ち切る'); const s = r.steps.find(x => x.hp.length === 3 && x.fr.length === 1);
  ok(s && s.hp.every(h => h.ty === 'Node' && h.v.k === 'st') && s.fr[0].fn === 'main' && s.fr[0].v.some(([k, v]) => k === 'h' && s.hp.some(h => h.a === v.p)), 'ヒープの節点と，それを指すポインタ'); }
console.log(bad ? `cinterp.test：${bad} / ${n} 件失敗` : `cinterp.test：${n} 件 OK`); process.exit(bad ? 1 : 0);
