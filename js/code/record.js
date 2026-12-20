// コードの問題・可視化の課題の記録（state.lrec['code/C-001'] = { best, last, n, t }）と，端末どうしの合わせ方
export const FILE_VERSION = '0.1.0';
export function recordLearn(state, key, score, now = Date.now()) {
  const r = state.lrec || (state.lrec = {});
  const o = r[key] || { best: 0, n: 0 };
  const s = Math.max(0, Math.min(1, Math.round(score * 1000) / 1000));
  r[key] = { best: Math.max(o.best || 0, s), last: s, n: (o.n || 0) + 1, t: now };
  return s > (o.best || 0);
}
// 同期：キーごとに新しい方の last、best は大きい方、n は多い方
export function mergeLrec(a, b) {
  const out = { ...(b || {}) };
  for (const [k, v] of Object.entries(a || {})) {
    const o = out[k];
    if (!o) { out[k] = v; continue; }
    const newer = (v.t || 0) >= (o.t || 0) ? v : o;
    out[k] = { best: Math.max(v.best || 0, o.best || 0), last: newer.last ?? newer.best, n: Math.max(v.n || 0, o.n || 0), t: Math.max(v.t || 0, o.t || 0) };
  }
  return out;
}
// 解けた（自力 1、解答を見てから通した 0.5、通っていない 0.4 以下）
export const codeStatus = (state, id) => { const r = (state.lrec || {})['code/' + id]; return !r ? 'new' : r.best >= 1 ? 'good' : r.best >= 0.5 ? 'mid' : 'weak'; };
export const STATUS_NAME = { new: '未着手', good: '解けた', mid: '解答を見て解いた', weak: '挑戦中' };
