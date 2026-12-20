// 実行環境（Pyodide・Clang）を vendor/ に入れる。版を上げるときだけ使う（ふだんは実行しない）
//   mkdir -p /tmp/pk && cd /tmp/pk && npm init -y && npm i pyodide@314.0.8 @yowasp/clang@22.0.0-git20695-13
//   node tools/vendor_toolchains.mjs /tmp/pk/node_modules
// Clang は本体が大きいので gzip で置き，使わないヘッダー（他の CPU・OpenCL・CUDA など）を除く。bundle.js の読み込み部分だけを gzip 用に書き換える。
import fs from 'fs'; import path from 'path'; import zlib from 'zlib';
const nm = process.argv[2], root = path.resolve(import.meta.dirname, '..');
const py = path.join(root, 'vendor/pyodide'), cl = path.join(root, 'vendor/clang');
for (const d of [py, cl]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); }
for (const f of ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) fs.copyFileSync(path.join(nm, 'pyodide', f), path.join(py, f));
// 追加パッケージは使わないので，一覧は空にして軽くする
{ const p = path.join(py, 'pyodide-lock.json'), j = JSON.parse(fs.readFileSync(p)); j.packages = {}; fs.writeFileSync(p, JSON.stringify(j)); }
const v = (p) => JSON.parse(fs.readFileSync(path.join(nm, p, 'package.json'))).version;
const gen = path.join(nm, '@yowasp/clang/gen');
let b = fs.readFileSync(path.join(gen, 'bundle.js'), 'utf8'), n = 0;
b = b.replace(/await fetch3\(new URL\("\.\/([\w.-]+)", import\.meta\.url\)\)/g, (m, f) => { n++; return `await __gz(fetch3, "${f}")`; });
if (n !== 5) throw new Error(`bundle.js の形が変わっています（${n}）`);
b = `// @yowasp/clang ${v('@yowasp/clang')}（ISC）。読み込みだけ gzip 用に書き換えた：tools/vendor_toolchains.mjs
async function __gz(f, name) {
  const r = await f(new URL("./" + name + ".gz", import.meta.url));
  if (r.ok === false) throw new Error(name + " を読み込めません（" + r.status + "）");
  const type = name.endsWith(".wasm") ? "application/wasm" : "application/octet-stream";
  const buf = await r.arrayBuffer(), u = new Uint8Array(buf, 0, 2);
  // 配信元が Content-Encoding: gzip で送ると，ブラウザが先に展開していることがある
  const body = u[0] === 0x1f && u[1] === 0x8b ? new Response(buf).body.pipeThrough(new DecompressionStream("gzip")) : buf;
  return new Response(body, { headers: { "content-type": type } });
}
` + b;
fs.writeFileSync(path.join(cl, 'bundle.js'), b);
for (const f of fs.readdirSync(gen).filter(x => x.endsWith('.wasm'))) fs.writeFileSync(path.join(cl, f + '.gz'), zlib.gzipSync(fs.readFileSync(path.join(gen, f)), { level: 9 }));
// 資源の tar：要るものだけ残す（libc・libc++・コンパイラ組み込みの基本ヘッダー）
const t = fs.readFileSync(path.join(gen, 'llvm-resources.tar')), keep = []; let off = 0;
const KEEP = (p) => /^(include\/?$|include\/(c\+\+|wasm32-wasip1)(\/|$)|lib(\/|$))/.test(p) ? !/__cxx03|libc\.so|libclang_rt\.profile|libc\+\+(abi)?\.so|libsetjmp|wasip1-threads|wasip2|wasip3|\/experimental\/|libc-printscan-long-double/.test(p)
  : /^include\/(std\w+|__std\w*|__stddef\w*|__stdarg\w*|limits|float|__float\w*|__limits\w*|iso646|stdalign|stdnoreturn|tgmath|inttypes|wasm_simd128|unwind|varargs)\.h$/.test(p);
const hdr = (name, size) => { const h = Buffer.alloc(512); h.write(name, 0); h.write('0000644\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116); h.write(size.toString(8).padStart(11, '0') + '\0', 124); h.write('00000000000\0', 136); h.write('        ', 148); h.write('0', 156); h.write('ustar\0', 257); h.write('00', 263); let s = 0; for (const c of h) s += c; h.write(s.toString(8).padStart(6, '0') + '\0 ', 148); return h; };
while (off < t.length - 512) {
  const name = t.toString('utf8', off, off + 100).replace(/\0.*$/s, ''); if (!name) break;
  const size = parseInt(t.toString('utf8', off + 124, off + 136), 8) || 0, len = 512 + Math.ceil(size / 512) * 512;
  if (KEEP(name)) keep.push(t.subarray(off, off + len)); off += len;
}
const STD = 'algorithm array bitset cassert cctype cfloat climits cmath complex cstdint cstdio cstdlib cstring ctime deque functional iomanip iostream iterator limits list map memory numeric optional queue random set sstream stack string string_view tuple type_traits unordered_map unordered_set utility vector'.split(' ').map(x => `#include <${x}>`).join('\n') + '\n';
const bits = [['include/c++/v1/bits', null], ['include/c++/v1/bits/stdc++.h', STD]].map(([p, s]) => { const h = hdr(p, s ? s.length : 0); if (!s) { h.write('5', 156); h.write('        ', 148); let k = 0; for (const c of h) k += c; h.write(k.toString(8).padStart(6, '0') + '\0 ', 148); return h; } const d = Buffer.alloc(Math.ceil(s.length / 512) * 512); d.write(s); return Buffer.concat([h, d]); });
fs.writeFileSync(path.join(cl, 'llvm-resources.tar.gz'), zlib.gzipSync(Buffer.concat([...keep, ...bits, Buffer.alloc(1024)]), { level: 9 }));
fs.writeFileSync(path.join(root, 'vendor/TOOLCHAINS.txt'), `Pyodide ${v('pyodide')}（CPython の WebAssembly 版）  MPL-2.0  https://github.com/pyodide/pyodide
  同梱の CPython と標準ライブラリは PSF License。追加パッケージは入れていない。
@yowasp/clang ${v('@yowasp/clang')}（LLVM/Clang/LLD の WebAssembly 版）  ISC  https://github.com/YoWASP/clang
  LLVM は Apache-2.0 WITH LLVM-exception，wasi-libc は Apache-2.0/MIT など。
  bundle.js の読み込み部分を gzip 用に書き換え，使わないヘッダーを除いた（tools/vendor_toolchains.mjs）。
KaTeX  MIT（KATEX_LICENSE.txt）
`);
for (const d of [py, cl]) for (const f of fs.readdirSync(d)) console.log(path.relative(root, path.join(d, f)), (fs.statSync(path.join(d, f)).size / 1e6).toFixed(2), 'MB');
