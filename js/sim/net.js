// ネットワーク：再送（ストップアンドウェイト・Go-Back-N・Selective Repeat）と TCP の輻輳制御
export const FILE_VERSION = '0.1.0';
// 時刻は整数。1つ送るのに 1，片道の伝搬に D，確認応答（ACK）の送信時間は 0。時刻 t に送り始めたパケットの ACK は t＋1＋2D に届く。
// パケットには，通し番号を M で割った余りだけを付ける。lost・lostAck：何回めに送ったパケット・ACK が失われるか（1から）
//   gbn：受信側は次に待つものだけを受け取り，「次に待つ番号」を返す。送信側のタイマーは1つで，時間切れなら，確認できていない最初のものからすべて送り直す（W=1 ならストップアンドウェイト）
//   sr ：受信側は窓の中のものを順番が違っても取っておき，受け取った番号を返す。タイマーは1つずつで，時間切れのものだけ送り直す
// 戻り値の wrong は，番号の取り違え（受け取った側が，本当とは別のパケット・ACK だと思った）
export function arq({ mode = 'gbn', N, W, D, TO, M, lost = [], lostAck = [] }, max = 3000) {
  const L = new Set(lost), LA = new Set(lostAck), pk = [], ak = [], snaps = [], got = [], wrong = [], acked = new Set(), rbuf = new Map(), tm = new Map(), q = [];
  let base = 0, next = 0, hi = 0, rb = 0, timer = null, end = null; const find = (a, b, s) => { for (let j = a; j < b; j++) if (j % M === s) return j; return -1; };
  for (let t = 0; t <= max; t++) {
    const ev = [];
    for (const p of pk) if (p.at === t && !p.lost) {   // 受信側
      let a; if (mode === 'gbn') { const take = p.s === rb % M; if (take) { if (p.i !== rb) wrong.push({ t, k: 'data', as: rb, i: p.i }); got.push(p.i); rb++; } a = rb; ev.push({ k: take ? 'take' : 'drop', p, as: rb - 1 }); }
      else { const j = find(rb, rb + W, p.s); if (j >= 0) { if (j !== p.i) wrong.push({ t, k: 'data', as: j, i: p.i }); const dup = rbuf.has(j); if (!dup) rbuf.set(j, p.i); const r0 = rb; while (rbuf.has(rb)) { got.push(rbuf.get(rb)); rbuf.delete(rb); rb++; } ev.push({ k: dup ? 'old' : rb > r0 ? 'take' : 'keep', p, as: j }); } else ev.push({ k: 'old', p }); a = p.i; }
      ak.push({ n: ak.length + 1, a, s: a % M, t0: t, at: t + D, lost: LA.has(ak.length + 1) });
    }
    for (const a of ak) if (a.at === t && !a.lost) {   // 送信側に届いた ACK
      if (mode === 'gbn') { const j = find(base + 1, Math.min(hi, base + W) + 1, a.s); if (j > 0) { if (j !== a.a) wrong.push({ t, k: 'ack', as: j, i: a.a }); base = j; next = Math.max(next, base); timer = base < next ? t : null; } ev.push({ k: j > 0 ? 'ack' : 'dupack', a }); }
      else { const j = find(base, Math.min(hi, base + W), a.s); if (j >= 0) { if (j !== a.a) wrong.push({ t, k: 'ack', as: j, i: a.a }); acked.add(j); tm.delete(j); while (acked.has(base)) base++; } ev.push({ k: j >= 0 ? 'ack' : 'dupack', a }); }
    }
    if (base >= N) end = t; else {
      if (mode === 'gbn') { if (timer !== null && t - timer >= TO) { ev.push({ k: 'timeout', i: base }); next = base; timer = null; } } else for (const [j, s] of tm) if (t - s >= TO) { ev.push({ k: 'timeout', i: j }); tm.delete(j); q.push(j); }
      while (q.length && acked.has(q[0])) q.shift(); let i = -1; if (q.length) i = q.shift(); else if (next < N && next < base + W) i = next++;
      if (i >= 0) { const p = { n: pk.length + 1, i, s: i % M, t0: t, at: t + 1 + D, lost: L.has(pk.length + 1), re: i < hi }; pk.push(p); hi = Math.max(hi, i + 1); if (mode === 'sr') tm.set(i, t); else if (i === base) timer = t; ev.push({ k: 'send', p }); }
    }
    snaps.push({ t, ev, base, next: mode === 'gbn' ? next : hi, hi, acked: [...acked], rb, rbuf: [...rbuf.keys()] }); if (end !== null) break;
  }
  return { pk, ak, snaps, end, got, wrong, sent: pk.length, util: end ? N / end : 0, ok: end !== null && !wrong.length && got.length === N && got.every((x, i) => x === i) };
}
export const ARQ_PRESETS = [
  ['1つずつ待つ', { mode: 'gbn', N: 4, W: 1, D: 3, TO: 9, M: 8, lost: [], lostAck: [] }, 'ストップアンドウェイト（W = 1）。送っている時間は，1＋2D のうち 1 だけです。'],
  ['隙間なく送る', { mode: 'gbn', N: 12, W: 7, D: 3, TO: 9, M: 8, lost: [], lostAck: [] }, 'W が 1＋2D = 7 以上なら，最初の ACK が返るまで送り続けられます。'],
  ['1つ失う：Go-Back-N', { mode: 'gbn', N: 8, W: 4, D: 3, TO: 9, M: 8, lost: [3], lostAck: [] }, '2番を失うと，後に届いた3・4・5番も捨てられ，2番からすべて送り直します。'],
  ['1つ失う：Selective Repeat', { mode: 'sr', N: 8, W: 4, D: 3, TO: 9, M: 8, lost: [3], lostAck: [] }, '後に届いたものは取っておき，2番だけを送り直します。'],
  ['ACK を失う', { mode: 'gbn', N: 6, W: 4, D: 3, TO: 9, M: 8, lost: [], lostAck: [2] }, 'Go-Back-N の ACK は「ここまで全部届いた」という意味なので，後の ACK が届けば，失った分を補えます。'],
  ['番号が足りない', { mode: 'sr', N: 6, W: 3, D: 2, TO: 7, M: 4, lost: [], lostAck: [1, 2, 3] }, '番号が 0〜3 の4種類なのに W = 3。送り直した0番を，受信側は次の0番（通し番号4）と思って受け取ります。W ≤ 2 なら起こりません。'],
];
// TCP の輻輳ウィンドウ（1往復ごと）。lose：往復の番号 → 'D'（3つの重複 ACK）・'T'（時間切れ）。cap：w がこれを超えた往復で失う（0 なら使わない）
//   スロースタート（w < しきい値）は2倍（しきい値で止める），その後は ＋1。損失で，しきい値 = max(⌊w/2⌋, 2)。Reno の D は w もその値，T と Tahoe は w = 1
export function tcp({ n, ss = 16, lose = new Map(), cap = 0, alg = 'reno' }) {
  let w = 1, th = ss; const R = [];
  for (let i = 1; i <= n; i++) {
    const ev = lose.get(i) || (cap && w > cap ? (w >= 4 ? 'D' : 'T') : ''); const r = { i, w, th, ph: w < th ? 'SS' : 'CA', ev }; R.push(r);
    if (ev) { th = Math.max(Math.floor(w / 2), 2); w = ev === 'D' && alg === 'reno' ? th : 1; } else w = w < th ? Math.min(2 * w, th) : w + 1;
  }
  const sum = R.reduce((s, r) => s + r.w, 0); return { R, sum, avg: sum / n, losses: R.filter(r => r.ev).length };
}
// 2本の通信が容量 C の回線を分け合う。合計が C を超えたら，どちらも減らす。dec：'half'（半分にする）・'sub'（1 減らす）
export function share({ n, C, a, b, dec = 'half' }) { const R = []; for (let i = 1; i <= n; i++) { const over = a + b > C; R.push({ i, a, b, over }); if (over) { if (dec === 'half') { a /= 2; b /= 2; } else { a = Math.max(a - 1, 0); b = Math.max(b - 1, 0); } } else { a++; b++; } } return R; }
