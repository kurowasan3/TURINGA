// 画面から実行を頼む窓口：Worker の用意・時間切れ・採点・比較・計測
export const FILE_VERSION = '0.1.1';
const W = {};   // 種類（c・clang・py）→ { w, busy }
let seq = 0;
const kindOf = (j) => (j.lang === 'py' ? 'py' : j.engine === 'clang' ? 'clang' : 'c');
function worker(k) { return W[k] || (W[k] = { w: new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), q: Promise.resolve() }); }
export function stopAllRuns() { for (const k of Object.keys(W)) { if (W[k].cancel) W[k].cancel('stop'); } }

// job：{ lang, engine, src, inputs, mode, opt }。onStatus(文)・onEach(i, 結果)。1つの入力ごとに limit ミリ秒で打ち切る
export function run(job, { limit = 12000, onStatus = () => {}, onEach = () => {} } = {}) {
  const k = kindOf(job), s = worker(k);
  const go = () => new Promise((res) => {
    const id = ++seq, me = worker(k), out = []; let timer = null, crash = false;
    const end = (extra) => { clearTimeout(timer); me.w.onmessage = me.w.onerror = null; me.cancel = null; onStatus(null); res(Object.assign(out, extra)); };
    const kill = (why) => { me.w.terminate(); delete W[k]; const r = { ok: false, out: '', err: '', warns: [], steps: [], inv: [], ops: 0, heap: 0, stack: 0, leaks: [], error: { kind: 'limit', line: 0, msg: why === 'stop' ? '中止しました' : `時間の上限（${limit / 1000}秒）を超えました（無限ループか，計算量が大きすぎます）` } }; out.push(r); onEach(out.length - 1, r); end({ killed: why }); };
    const arm = () => { clearTimeout(timer); timer = setTimeout(() => kill('time'), limit); };
    me.cancel = kill;
    me.w.onmessage = (e) => {
      const m = e.data; if (m.id !== id) return;
      if (m.crash) crash = true; if (m.st !== undefined) onStatus(m.st); if (m.start) arm();
      if (m.r) { out[m.i] = m.r; arm(); onEach(m.i, m.r); }
      if (m.done === undefined && !m.fail) return;
      if (crash || m.fail) { me.w.terminate(); delete W[k]; }   // 壊れたかもしれない実行環境は使い回さない
      end(m.fail ? { fail: m.fail } : crash ? { killed: 'crash' } : undefined);
    };
    me.w.onerror = (e) => { e.preventDefault?.(); me.w.terminate(); delete W[k]; end({ fail: '実行環境を読み込めませんでした（通信を確かめて，もう一度試してください）' }); };
    timer = setTimeout(() => { me.w.terminate(); delete W[k]; end({ fail: '実行環境の読み込みが終わりませんでした（通信を確かめて，もう一度試してください）' }); }, 240000);   // 読み込みが始まったまま止まったとき
    me.w.postMessage({ id, job });
  });
  const p = s.q.then(go, go); s.q = p.catch(() => {}); return p;
}

// ---------------------------------------------------------------- 出力の比較
const norm = (s) => s.replace(/\r/g, '').split('\n').map(l => l.replace(/\s+$/, ''));
// tol：数なら，1 と正しい値の大きい方に対する誤差。{ r: 数 } なら，正しい値に対する相対誤差だけ（小さい値の桁落ちを見のがさない）
export function compareOut(got, want, tol = 0) {
  const a = norm(got), b = norm(want); while (a.length && !a.at(-1)) a.pop(); while (b.length && !b.at(-1)) b.pop();
  const eqTok = (x, y) => x === y || (tol && x !== undefined && y !== undefined && x !== '' && y !== '' && Number.isFinite(+x) && Number.isFinite(+y) && Math.abs(+x - +y) <= (tol.r !== undefined ? tol.r * Math.abs(+y) : tol * Math.max(1, Math.abs(+y))));
  const n = Math.max(a.length, b.length), rows = []; let first = -1;
  for (let i = 0; i < n; i++) {
    const x = (a[i] ?? '').split(/\s+/).filter(Boolean), y = (b[i] ?? '').split(/\s+/).filter(Boolean);
    const ok = a[i] !== undefined && b[i] !== undefined && x.length === y.length && x.every((t, j) => eqTok(t, y[j]));
    if (!ok && first < 0) first = i; if (rows.length < 200) rows.push({ got: a[i], want: b[i], ok });
  }
  return { ok: first < 0, first, rows };
}
