// 実行の仕事を1つ受け取って結果を返す（Web Worker の中で動く。node のテストからも呼ぶ）
//   lang：c・cpp・py  engine：builtin（内蔵の C/C++ 実行系）・clang（本物の Clang）  mode：run・trace・count・mem
import { runC, compileC, execC, CErr } from './cruntime.js';
import { PY } from './pysrc.js';
export const FILE_VERSION = '0.1.2';

const ROOT = new URL('../../vendor/', import.meta.url);
const isNode = typeof process === 'object' && !!process.versions?.node;

// ---------------------------------------------------------------- Python（Pyodide）
let py = null;
// 書いたコードがページの外と通信したり，保存した記録を読んだりできないようにする（読み込みが終わったあとは，どれも使わない）
//   ・Python から JavaScript へ出る口（js・pyodide の各モジュール）を閉じる
//   ・この Worker の通信・保存の機能を消す（Python 用の Worker は Python だけを動かす。runner.js の kindOf）
const NET = ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'WebTransport', 'EventSource', 'importScripts', 'indexedDB', 'caches', 'cookieStore', 'BroadcastChannel', 'Worker', 'SharedWorker', 'navigator'];
function isolate(p) {
  for (const m of ['js', 'pyodide_js']) p.unregisterJsModule(m);
  p.runPython(`
import sys
for _m in [k for k in sys.modules if k.split('.')[0] in ('js', 'pyodide_js', 'pyodide', '_pyodide', '_pyodide_core')] + ['js', 'pyodide_js', 'pyodide']: sys.modules[_m] = None
del _m`);
  if (isNode) return;
  for (const k of NET) for (let o = self; o; o = Object.getPrototypeOf(o)) if (o === self || Object.hasOwn(o, k)) try { Object.defineProperty(o, k, { value: undefined, writable: false, configurable: false }); } catch { delete o[k]; }
}
// 前の実行の影響（書きかえたモジュールや組み込み関数・作ったファイル・再帰の上限など）を次に残さないよう，
// 読み込んだ直後のメモリとファイルを控えておき，2回目からは実行の前に丸ごと戻す。メモリは PY_MEM までしか増やせない（超えると MemoryError）
export const PY_MEM = 512 * 1024 * 1024;
function keeper(p) {
  const M = p._module, FS = p.FS, mem = M.memory, grow = mem.grow.bind(mem); let dirty = false;
  mem.grow = (n) => { if (mem.buffer.byteLength + Number(n) * 65536 > PY_MEM) throw new RangeError('memory limit'); return grow(n); };
  const base = new Uint8Array(mem.buffer).slice(), cwd = FS.cwd(), files = new Map(), skip = new Set(['/proc']);
  const walk = (d, f, open) => { for (const n of FS.readdir(d)) {
    if (n === '.' || n === '..') continue; const q = d === '/' ? '/' + n : `${d}/${n}`; if (skip.has(q)) continue;
    const st = FS.lstat(q), dir = FS.isDir(st.mode); if (dir) { if (open && (st.mode & 0o777) !== 0o777) FS.chmod(q, 0o777); walk(q, f, open); } f(q, st, dir);
  } };
  walk('/', (q, st, dir) => files.set(q, { dir, mode: st.mode, link: FS.isLink(st.mode), t: +st.mtime, data: dir || !FS.isFile(st.mode) ? null : FS.readFile(q) }));
  const order = [...files].sort((x, y) => (x[0] < y[0] ? -1 : 1)), fds = new Set(FS.streams.map((s, i) => (s ? i : -1)).filter(i => i >= 0));
  const same = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
  return () => {
    if (!dirty) { dirty = true; return; }
    FS.streams.forEach((s, i) => { if (s && !fds.has(i)) try { FS.close(s); } catch { FS.streams[i] = null; } });
    const now = new Set(); walk('/', (q, st, dir) => { const b = files.get(q); if (b && b.dir === dir) now.add(q); else if (dir) FS.rmdir(q); else FS.unlink(q); }, true);
    for (const [q, b] of order) {
      if (b.link) continue; const has = now.has(q);
      if (b.dir) { if (!has) FS.mkdir(q); } else if (b.data) { if (has) FS.chmod(q, 0o666); if (!has || !same(FS.readFile(q), b.data)) FS.writeFile(q, b.data); }   // 時刻は，空にしただけでは変わらないので，中身を比べる
      if (FS.stat(q).mode !== b.mode) FS.chmod(q, b.mode); if (+FS.stat(q).mtime !== b.t) FS.utime(q, b.t, b.t);
    }
    FS.chdir(cwd); const u = new Uint8Array(mem.buffer); u.set(base); if (u.length > base.length) u.fill(0, base.length);
  };
}
export async function loadPy(post = () => {}) {
  if (!py) {
    post({ st: 'Python を読み込んでいます（初回は約13MB）' });
    py = (async () => {
      const { loadPyodide } = await import(new URL('pyodide/pyodide.mjs', ROOT).href);
      const dir = new URL('pyodide/', ROOT);
      const p = await loadPyodide({ indexURL: isNode ? decodeURIComponent(dir.pathname) : dir.href, stdout: () => {}, stderr: () => {} });
      p.runPython(PY); const api = p.globals.get('_api'); isolate(p); const reset = keeper(p); return (s) => { reset(); return api(s); };
    })().catch(e => { py = null; throw e; });
  }
  return py;
}

// ---------------------------------------------------------------- Clang（コンパイルして WebAssembly を動かす）
let clang = null;
export async function loadClang(post = () => {}) {
  if (!clang) {
    post({ st: 'Clang を読み込んでいます（初回は約26MB）' });
    clang = import(new URL('clang/bundle.js', ROOT).href).then(async m => { await m.runClang(); return m; }).catch(e => { clang = null; throw e; });
  }
  return clang;
}
const DE = new TextDecoder(), EN = new TextEncoder();
class ExitW extends Error { constructor(c) { super('exit'); this.code = c; } }
function wasiRun(mod, stdin, maxOut) {
  let mem; const inB = EN.encode(stdin); let ip = 0, n = 0; const out = [[], [], []];
  const dv = () => new DataView(mem.buffer), u8 = () => new Uint8Array(mem.buffer);
  const iov = (p, c, f) => { let t = 0; const d = dv(); for (let i = 0; i < c; i++) { const l = d.getUint32(p + 8 * i + 4, true); if (!l) continue; /* 空の区間で止めると，libc が書き込みを永久にやり直す */ const r = f(d.getUint32(p + 8 * i, true), l); t += r; if (r < l) break; } return t; };
  const I = {
    fd_write: (fd, p, c, r) => { const t = iov(p, c, (a, l) => { out[fd === 2 ? 2 : 1].push(u8().slice(a, a + l)); return l; }); n += t; if (n > maxOut) throw Object.assign(new Error('出力が多すぎます'), { kind: 'limit' }); dv().setUint32(r, t, true); return 0; },
    fd_read: (fd, p, c, r) => { const t = iov(p, c, (a, l) => { const m = Math.min(l, inB.length - ip); u8().set(inB.subarray(ip, ip + m), a); ip += m; return m; }); dv().setUint32(r, t, true); return 0; },
    fd_fdstat_get: (fd, p) => { const d = dv(); for (let i = 0; i < 24; i++) d.setUint8(p + i, 0); d.setUint8(p, 2); d.setBigUint64(p + 8, 0x1fffffffn, true); return 0; },
    fd_seek: () => 29, fd_close: () => 0, fd_prestat_get: () => 8, fd_prestat_dir_name: () => 8, fd_fdstat_set_flags: () => 0,
    environ_sizes_get: (a, b) => { dv().setUint32(a, 0, true); dv().setUint32(b, 0, true); return 0; }, environ_get: () => 0, args_sizes_get: (a, b) => { dv().setUint32(a, 0, true); dv().setUint32(b, 0, true); return 0; }, args_get: () => 0,
    clock_time_get: (id, pr, p) => { dv().setBigUint64(p, BigInt(Math.round(Date.now() * 1e6)), true); return 0; }, clock_res_get: (id, p) => { dv().setBigUint64(p, 1000000n, true); return 0; },
    random_get: (p, l) => { const m = u8(); for (let i = 0; i < l; i++) m[p + i] = (i * 97 + 13) & 255; return 0; }, sched_yield: () => 0, poll_oneoff: () => 52, proc_exit: (c) => { throw new ExitW(c); },
  };
  const imp = {}; for (const x of WebAssembly.Module.imports(mod)) (imp[x.module] ||= {})[x.name] = I[x.name] || (() => 52);
  const join = (a) => { const s = a.reduce((t, x) => t + x.length, 0), b = new Uint8Array(s); let o = 0; for (const x of a) { b.set(x, o); o += x.length; } return DE.decode(b); };
  const r = { ok: true, code: 0, warns: [], steps: [], inv: [], ops: 0, stack: 0, leaks: [] }; let t0 = 0;
  try { const i = new WebAssembly.Instance(mod, imp); mem = i.exports.memory; t0 = performance.now(); i.exports._start(); } catch (e) {
    if (e instanceof ExitW) r.code = e.code; else { r.ok = false; const m = e.message; r.error = { kind: e.kind || 'runtime', line: 0, msg: e.kind ? m : /unreachable/.test(m) ? '異常終了しました（assert・abort・未処理の例外など）' : /out of bounds/.test(m) ? 'メモリの範囲外を使いました（配列の添字・ポインタを確かめます。内蔵の実行系で動かすと行が分かります）' : /stack|recursion/i.test(m) ? 'スタックオーバーフロー（再帰が深すぎます）' : /divide by zero/.test(m) ? '0 で割りました' : m }; }
  }
  r.ms = performance.now() - t0; r.heap = mem ? mem.buffer.byteLength : 0; r.out = join(out[1]); r.err = join(out[2]); return r;
}
async function compileClang(src, lang, post) {
  const m = await loadClang(post); post({ st: 'コンパイルしています' });
  const f = lang === 'cpp' ? 'main.cpp' : 'main.c', errs = [];
  const args = [lang === 'cpp' ? 'clang++' : 'clang', lang === 'cpp' ? '-std=c++20' : '-std=c17', '-O1', '-Wall', '-Wno-unused', '-fno-color-diagnostics', '-Wl,-z,stack-size=8388608', f, '-o', 'a.wasm'].concat(lang === 'cpp' ? ['-fno-exceptions'] : []);
  let files = null; try { files = await m.runClang(args, { [f]: src }, { stdout: () => {}, stderr: (b) => b && errs.push(DE.decode(b)) }); } catch (e) { if (e?.code === undefined) throw e; }
  const log = errs.join(''), warns = [...log.matchAll(/^main\.\w+:(\d+):\d+: warning: (.*)$/gm)].map(x => ({ l: +x[1], m: x[2] }));
  if (!files || !files['a.wasm']) { const e = /^main\.\w+:(\d+):\d+: (?:fatal )?error: (.*)$/m.exec(log); return { error: { kind: 'compile', line: e ? +e[1] : 0, msg: e ? e[2] : 'コンパイルできませんでした' }, log, warns }; }
  return { mod: new WebAssembly.Module(files['a.wasm']), warns, log };
}

// ---------------------------------------------------------------- 仕事
const blank = { ok: false, out: '', err: '', warns: [], steps: [], inv: [], ops: 0, heap: 0, stack: 0, leaks: [] };
// 1つのプログラムを，inputs の入力それぞれで実行する。each(i, 結果) を1つ終わるごとに呼ぶ
export async function runJob(job, post = () => {}, each = () => {}) {
  const { lang, engine = 'builtin', src, inputs = [''], mode = 'run', opt = {} } = job;
  const res = []; const add = (r) => { res.push(r); each(res.length - 1, r); };
  if (lang === 'py') {
    const api = await loadPy(post); post({ st: null, start: 1 });
    for (const s of inputs) { let r; try { r = JSON.parse(api(JSON.stringify({ src, stdin: s, mode, ...(opt.maxSteps ? { max_steps: opt.maxSteps } : {}), ...(opt.cap ? { cap: opt.cap } : {}), ...(opt.timeLimit ? { time_limit: opt.timeLimit / 1000 } : {}) }))); } catch (e) {   // 実行環境ごと落ちた。この環境はもう使えないので，呼び出し側に捨ててもらう（crash）
        py = null; const deep = /call stack|recursion/i.test(e?.message); post({ crash: 1 });
        add({ ...blank, error: { kind: 'runtime', line: 0, msg: deep ? 'スタックオーバーフロー（再帰が深すぎます）' : 'Python が異常終了しました（もう一度実行すると，新しく読み込みます）' } }); return res;
      }
      add(r); if (r.error?.kind === 'compile') break; }
    return res;
  }
  if (engine === 'clang') {
    const c = await compileClang(src, lang, post); post({ st: null, start: 1 });
    if (c.error) { add({ ...blank, error: c.error, warns: c.warns, log: c.log }); return res; }
    for (const s of inputs) add({ ...wasiRun(c.mod, s, opt.maxOut || 4e6), warns: c.warns });
    return res;
  }
  post({ st: null, start: 1 });
  const trace = mode === 'trace'; let P;
  try { P = compileC(src, { trace, cpp: lang === 'cpp' }); } catch (e) {
    if (!(e instanceof CErr)) { add(runC(src, { trace, lang })); return res; }
    add({ ...blank, error: { kind: e.kind, msg: e.message, line: e.line } }); return res;
  }
  for (const s of inputs) add({ ...execC(P, { stdin: s, trace, ...opt }), dirs: P.dirs, static: { loops: P.loops, recs: P.recs } });
  return res;
}
