// 計算トレーニング：テンプレートから問題をその場で作り、入力した答えを自動採点する
import { parse, toTeX } from './parser.js';
import { parseSpec, checkField } from './answer.js';

export const FILE_VERSION = '0.34.0';

// ---------------------------------------------------------------- 乱数・分数
const ri = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const nz = (a, b) => { let v; do v = ri(a, b); while (v === 0); return v; };
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
function frac(n, d) { if (d < 0) { n = -n; d = -d; } const g = gcd(n, d); return { n: n / g, d: d / g }; }
const fplain = (f) => f.d === 1 ? `${f.n}` : `${f.n}/${f.d}`;
const ftex = (f) => f.d === 1 ? `${f.n}` : `${f.n < 0 ? '-' : ''}\\dfrac{${Math.abs(f.n)}}{${f.d}}`;
const tex = (plain) => { try { return toTeX(parse(plain)); } catch { return plain; } };

// ---------------------------------------------------------------- 問題テンプレート
// 各関数は { q: 問題の TeX, ask: 問い方, ans: 採点用の答え（入力書式）, a: 答えの TeX, form?: 'factor'|'expand' }
const B = (x, b) => x.toString(b).toUpperCase(), sub = (x, b) => `${x}_{(${b})}`, txt = (s) => `\\text{${s}}`;
const bin8 = (x) => (x & 255).toString(2).padStart(8, '0');
const modpow = (a, e, m) => { let r = 1; a %= m; while (e) { if (e & 1) r = r * a % m; a = a * a % m; e >>= 1; } return r; };
const C = (n, k) => { let r = 1; for (let i = 0; i < k; i++) r = r * (n - i) / (i + 1); return Math.round(r); };
const GEN = {
  base: [
    () => { const x = ri(20, 255); return { q: sub(x, 10), ask: '2進数で表せ', ans: B(x, 2), a: sub(B(x, 2), 2) }; },
    () => { const x = ri(17, 255); return { q: sub(B(x, 2), 2), ask: '10進数で表せ', ans: `${x}`, a: `${x}` }; },
    () => { const x = ri(160, 4095), h = B(x, 16); return { q: sub(x, 10), ask: '16進数で表せ', ans: `語句{ ${h} / 0x${h} }`, a: sub(`\\mathrm{${h}}`, 16) }; },
    () => { const x = ri(160, 4095); return { q: sub(`\\mathrm{${B(x, 16)}}`, 16), ask: '10進数で表せ', ans: `${x}`, a: `${x}` }; },
    () => { const x = ri(16, 255), h = B(x, 16); return { q: sub(bin8(x), 2), ask: '16進数で表せ', ans: `語句{ ${h} / 0x${h} }`, a: sub(`\\mathrm{${h}}`, 16) }; },
    () => { const n = pick([1, 3, 5, 7, 9, 11, 13, 15]), x = n / 16; return { q: sub(x, 10), ask: '2進小数で表せ（0.… の形）', ans: x.toString(2), a: sub(x.toString(2), 2) }; },
  ],
  comp: [
    () => { const x = -ri(2, 127); return { q: `${x}`, ask: '8ビットの2の補数で表せ', ans: bin8(x), a: bin8(x) }; },
    () => { const x = -ri(2, 127); return { q: bin8(x), ask: '8ビットの2の補数とみて10進数にせよ', ans: `${x}`, a: `${x}` }; },
    () => { const a = ri(60, 127), b = ri(60, 127), r = (a + b) << 24 >> 24; return { q: `${a}+${b}`, ask: '符号つき8ビットで計算した結果（あふれに注意）', ans: `${r}`, a: `${r}` }; },
    () => { const n = pick([8, 12, 16]); return { q: txt(`符号つき ${n} ビット（2の補数）`), ask: '表せる最小の整数', ans: `-2^${n - 1}`, a: `-2^{${n - 1}}=${-(2 ** (n - 1))}` }; },
    () => { const x = ri(16, 255), y = ri(16, 255), o = pick([['AND', x & y], ['OR', x | y], ['XOR', x ^ y]]); return { q: `${bin8(x)}\\ \\mathrm{${o[0]}}\\ ${bin8(y)}`, ask: '結果を2進数で答えよ', ans: B(o[1], 2), a: bin8(o[1]) }; },
    () => { const x = ri(3, 60), k = ri(1, 3); return { q: `${x} \\ll ${k}`, ask: '左シフトの結果（10進数）', ans: `${x << k}`, a: `${x << k}` }; },
  ],
  bool: [
    () => { const v = [ri(0, 1), ri(0, 1), ri(0, 1)], r = (v[0] & v[1]) | (1 - v[2]); return { q: `A=${v[0]},\\ B=${v[1]},\\ C=${v[2]}`, ask: '$AB+\\overline{C}$ の値', ans: `${r}`, a: `${r}` }; },
    () => { const v = [ri(0, 1), ri(0, 1), ri(0, 1)], r = v[0] ^ v[1] ^ v[2]; return { q: `A=${v[0]},\\ B=${v[1]},\\ C=${v[2]}`, ask: '$A\\oplus B\\oplus C$ の値', ans: `${r}`, a: `${r}` }; },
    () => { const n = ri(2, 5); return { q: `n=${n}`, ask: '$n$ 変数の論理関数は何通りあるか', ans: `2^(2^${n})`, a: `2^{2^{${n}}}=2^{${2 ** n}}` }; },
    () => { const p = pick([['A+AB', 'A'], ['A+\\overline{A}B', 'A+B'], ['(A+B)(A+\\overline{B})', 'A'], ['AB+A\\overline{B}', 'A'], ['(A+B)(A+C)', 'A+BC'], ['A(\\overline{A}+B)', 'AB']]); const k = { A: 1, 'A+B': 2, 'A+BC': 3, AB: 4 }; return { q: p[0], ask: '簡単にした式の番号（1：$A$　2：$A+B$　3：$A+BC$　4：$AB$）', ans: `${k[p[1]]}`, a: `${k[p[1]]}\\ (${p[1]})` }; },
    () => { const n = ri(2, 6); return { q: txt(`${2 ** n}本の入力から1本を選ぶマルチプレクサ`), ask: '選択線は何本要るか', ans: `${n}`, a: `${n}` }; },
  ],
  mod: [
    () => { const m = pick([7, 11, 13, 17, 19]), a = ri(2, m - 1), e = ri(5, 40); return { q: `${a}^{${e}}\\bmod ${m}`, ask: '値を求めよ', ans: `${modpow(a, e, m)}`, a: `${modpow(a, e, m)}` }; },
    () => { let m, a; do { m = ri(5, 31); a = ri(2, m - 1); } while (gcd(a, m) !== 1); let x = 1; while (a * x % m !== 1) x++; return { q: `${a}x\\equiv 1\\pmod{${m}}`, ask: '$0<x<' + m + '$ の解', ans: `${x}`, a: `${x}` }; },
    () => { const g = ri(2, 15), a = g * ri(4, 20), b = g * ri(4, 20); return { q: `\\gcd(${a},${b})`, ask: '最大公約数', ans: `${gcd(a, b)}`, a: `${gcd(a, b)}` }; },
    () => { const [p, q] = pick([[3, 11], [5, 11], [7, 11], [5, 17], [11, 13], [7, 13]]); return { q: `n=${p}\\times ${q}`, ask: 'オイラー関数 $\\varphi(n)$', ans: `${(p - 1) * (q - 1)}`, a: `${(p - 1) * (q - 1)}` }; },
  ],
  count: [
    () => { const n = ri(6, 12), k = ri(2, 4); return { q: txt(`${n}ビットの列のうち 1 がちょうど ${k} 個`), ask: '何通りか', ans: `${C(n, k)}`, a: `\\binom{${n}}{${k}}=${C(n, k)}` }; },
    () => { const n = ri(5, 12); return { q: txt(`${n}頂点の完全グラフ`), ask: '辺の数', ans: `${n * (n - 1) / 2}`, a: `${n * (n - 1) / 2}` }; },
    () => { const n = ri(4, 12); return { q: txt(`節点が ${2 ** n - 1} 個の完全二分木`), ask: '葉の数', ans: `${2 ** (n - 1)}`, a: `2^{${n - 1}}=${2 ** (n - 1)}` }; },
    () => { const k = ri(10, 30), n = 2 ** k - ri(1, 2 ** (k - 2)); return { q: txt(`${n.toLocaleString('en').replace(/,/g, '{,}')}個の整列ずみの要素`), ask: '二分探索で調べる回数の最大', ans: `${Math.floor(Math.log2(n)) + 1}`, a: `${Math.floor(Math.log2(n)) + 1}` }; },
    () => { const n = ri(3, 7); return { q: txt(`ハノイの塔，円盤 ${n} 枚`), ask: '最小の手数', ans: `${2 ** n - 1}`, a: `2^{${n}}-1=${2 ** n - 1}` }; },
  ],
  loop: [
    () => { const n = pick([8, 10, 16, 20]); return { q: `\\texttt{for i in 0..${n - 1}: for j in 0..i: c++}`, ask: '最後の c の値（j は i を含む）', ans: `${n * (n + 1) / 2}`, a: `${n * (n + 1) / 2}` }; },
    () => { const k = ri(4, 12), n = 2 ** k; return { q: `\\texttt{i=1; while i<${n}: i=2i; c++}`, ask: '最後の c の値', ans: `${k}`, a: `${k}` }; },
    () => { const a = pick([2, 3, 4, 8]), b = 2; return { q: `T(n)=${a}T(n/${b})+n,\\ T(n)=\\Theta(n^x)\\ ${a === 2 ? '\\text{（}\\log\\text{ の因子は除く）}' : ''}`, ask: '$x$ を求めよ', ans: a === 3 ? 'log(3)/log(2)' : `${Math.log2(a)}`, a: a === 3 ? '\\log_2 3' : `${Math.log2(a)}` }; },
    () => { const n = ri(5, 9); const f = [0, 1]; for (let i = 2; i <= n; i++) f[i] = f[i - 1] + f[i - 2]; return { q: `F_0=0,\\ F_1=1,\\ F_n=F_{n-1}+F_{n-2}`, ask: `素朴な再帰で $F_{${n}}$ を求めるとき，関数が呼ばれる回数（最初の1回を含む）`, ans: `${2 * (f[n] + f[n - 1]) - 1}`, a: `2F_{${n + 1}}-1=${2 * (f[n] + f[n - 1]) - 1}` }; },
  ],
  net: [
    () => { const p = ri(20, 30); return { q: `/${p}`, ask: '使えるホストの数（ネットワークとブロードキャストを除く）', ans: `${2 ** (32 - p) - 2}`, a: `2^{${32 - p}}-2=${2 ** (32 - p) - 2}` }; },
    () => { const p = ri(25, 30), m = 256 - 2 ** (32 - p); return { q: `255.255.255.x = /${p}`, ask: '$x$ を求めよ', ans: `${m}`, a: `${m}` }; },
    () => { const p = ri(25, 29), h = ri(1, 254), z = 2 ** (32 - p); return { q: `192.168.1.${h}/${p}`, ask: 'ネットワークアドレスの最後の数', ans: `${h - h % z}`, a: `192.168.1.${h - h % z}` }; },
    () => { const s = pick([1, 2, 5, 10]), r = pick([10, 50, 100]); return { q: txt(`${s} MB を ${r} Mbps で送る（1 MB = 10⁶ バイト）`), ask: '送信にかかる時間は何秒か', ans: `${s * 8}/${r}`, a: ftex(frac(s * 8, r)) }; },
  ],
  info: [
    () => { const n = pick([2, 4, 8, 16, 32, 64]); return { q: txt(`${n}通りが同じ確率`), ask: 'エントロピーは何ビットか', ans: `${Math.log2(n)}`, a: `${Math.log2(n)}` }; },
    () => { const x = ri(0, 255), y = ri(0, 255), d = B(x ^ y, 2).replace(/0/g, '').length; return { q: `${bin8(x)},\\ ${bin8(y)}`, ask: 'ハミング距離', ans: `${d}`, a: `${d}` }; },
    () => { const d = ri(3, 11); return { q: txt(`最小距離 ${d} の符号`), ask: '訂正できる誤りの最大のビット数', ans: `${Math.floor((d - 1) / 2)}`, a: `\\lfloor(${d}-1)/2\\rfloor=${Math.floor((d - 1) / 2)}` }; },
    () => { const [p, l] = pick([[['1/2', '1/4', '1/4'], '3/2'], [['1/2', '1/4', '1/8', '1/8'], '7/4'], [['1/4', '1/4', '1/4', '1/4'], '2']]); return { q: txt(`確率 ${p.join(', ')}`), ask: 'エントロピーは何ビットか', ans: l, a: tex(l) }; },
  ],
};
export const TOPICS = [
  { id: 'base', name: '基数変換', sub: '2進・10進・16進・2進小数', icon: '0x' },
  { id: 'comp', name: '補数とビット演算', sub: '2の補数・あふれ・AND/OR/XOR・シフト', icon: '~x' },
  { id: 'bool', name: '論理式', sub: '値・簡単化・関数の数', icon: 'A·B' },
  { id: 'mod', name: '合同式', sub: 'べき乗・逆元・最大公約数・φ関数', icon: 'mod' },
  { id: 'count', name: '数え上げ', sub: 'ビット列・グラフ・木・二分探索', icon: 'nCk' },
  { id: 'loop', name: 'ループと漸化式', sub: 'くり返しの回数・分割統治・再帰の呼び出し', icon: 'T(n)' },
  { id: 'net', name: 'ネットワーク', sub: 'サブネット・送信時間', icon: '/24' },
  { id: 'info', name: '情報と符号', sub: 'エントロピー・ハミング距離・誤り訂正', icon: 'H' },
  { id: 'mix', name: 'ミックス', sub: 'すべての分野から', icon: '∗' },
];
export function makeProblem(topic) {
  const t = topic === 'mix' ? pick(TOPICS.map(x => x.id).filter(x => x !== 'mix')) : topic;
  for (let tries = 0; tries < 20; tries++) {
    const p = pick(GEN[t])();
    try {
      const spec = parseSpec(p.ans);
      const f = spec.parts[0].fields[0];
      if (checkField(f, { mode: 'plain', text: f.kind === 'expr' ? f.value.src : f.kind === 'word' ? f.alts[0] : f.src }).ok !== true) continue;
      return { ...p, topic: t, field: f };
    } catch { /* 作り直す */ }
  }
  throw new Error('問題を作れませんでした');
}

// 「因数分解せよ」は積の形、「展開せよ」は和の形で答えているか
function formOK(text, form) {
  if (!form) return true;
  let ast;
  try { ast = parse(text.replace(/^[^=]*=(?!=)/, '')); } catch { return true; }
  while (ast.t === 'neg') ast = ast.a;
  if (form === 'factor') return ast.t === 'bin' && (ast.op === '*' || ast.op === '^');
  if (form === 'expand') {
    const noProd = (a) => a.t === 'num' || a.t === 'var' || (a.t === 'bin' && a.op === '^' && a.a.t === 'var') || (a.t === 'neg' && noProd(a.a)) ||
      (a.t === 'bin' && a.op === '*' && (a.a.t === 'num' || a.a.t === 'var' || a.a.t === 'bin' && a.a.op === '^') && (a.b.t === 'var' || a.b.t === 'bin' && a.b.op === '^' && a.b.a.t === 'var' || a.b.t === 'num'));
    const terms = (a) => a.t === 'bin' && (a.op === '+' || a.op === '-') ? [...terms(a.a), ...terms(a.b)] : [a];
    return terms(ast).every(noProd);
  }
  return true;
}

// ---------------------------------------------------------------- 画面
const KEYS = ['^', '(', ')', '/', '-', '.', 'A', 'B', 'C', 'D', 'E', 'F', 'log'];

export function renderDrillHome(view, ctx) {
  const st = ctx.state.drill || (ctx.state.drill = { size: 10, best: {} });
  view.innerHTML = `
    <div class="fade-in">
      <div class="kicker">計算トレーニング</div>
      <h1>計算</h1>
      <p class="sub">情報工学・計算機科学でくり返し使う計算を、その場で作る問題で反復します。2進数は 0 と 1 をそのまま並べて答えます。</p>
      <div class="toolbar"><span class="muted">1セット</span>
        <select id="dsize">${[5, 10, 20].map(n => `<option value="${n}" ${n === st.size ? 'selected' : ''}>${n}問</option>`).join('')}</select></div>
      <div class="drill-grid">${TOPICS.map(t => {
        const b = st.best[t.id];
        return `<button class="drill-card" data-t="${t.id}">
          <span class="dicon">${t.icon}</span>
          <b>${t.name}</b><span>${t.sub}</span>
          <small>${b ? `ベスト ${b.ok}/${b.n}・${fmtTime(b.ms)}` : 'まだ記録なし'}</small>
        </button>`;
      }).join('')}</div>
    </div>`;
  view.querySelector('#dsize').addEventListener('change', (e) => { st.size = +e.target.value; ctx.save(); });
  view.querySelectorAll('.drill-card').forEach(b => b.addEventListener('click', () => runDrill(view, ctx, b.dataset.t)));
}

function fmtTime(ms) { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}分${String(s % 60).padStart(2, '0')}秒`; }

function runDrill(view, ctx, topic) {
  const st = ctx.state.drill;
  const n = st.size || 10;
  const probs = [];
  for (let i = 0; i < n; i++) probs.push(makeProblem(topic));
  const res = [];
  const t0 = Date.now();
  let i = 0;
  ctx.setImmersive(true);
  const T = TOPICS.find(t => t.id === topic);

  function show() {
    const p = probs[i];
    view.innerHTML = `
      <div class="fade-in drill">
        <div class="player-top"><button class="icon-btn" id="dquit" aria-label="やめる">×</button>
          <div class="progress"><div style="width:${Math.round(i / n * 100)}%"></div></div>
          <span class="count">${i + 1} / ${n}</span></div>
        <div class="kicker">${T.name}</div>
        <div class="dq"><div class="dask">${p.ask.replace(/\$([^$]+)\$/g, (_, m) => `<span class="m">$${m}$</span>`)}</div><div class="dexpr" id="dexpr"></div></div>
        <div class="answer-row"><input class="answer-input" id="dans" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="${p.form === 'factor' ? '例：(x+1)(2x-3)' : p.form === 'expand' ? '例：x^3+2x^2-x+5' : '答えを入力'}"></div>
        <div class="preview" id="dpv"></div>
        <div class="keypad" id="dkp">${KEYS.map(k => `<button type="button" data-k="${k}">${k}</button>`).join('')}</div>
        <div class="btn-row"><button class="btn primary" id="dgo">判定</button></div>
        <div id="dfb"></div>
      </div>`;
    ctx.tex(view.querySelector('#dexpr'), p.q, true);
    ctx.math(view.querySelector('.dask'));
    const inp = view.querySelector('#dans'), pv = view.querySelector('#dpv');
    inp.focus({ preventScroll: true });
    inp.addEventListener('input', () => {
      const v = inp.value.trim();
      if (!v) { pv.textContent = ''; return; }
      try { ctx.tex(pv, toTeX(parse(v.replace(/^[^=]*=(?!=)/, '')))); pv.className = 'preview'; } catch { pv.textContent = '…'; pv.className = 'preview err'; }
    });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); view.querySelector('#dgo')?.click(); } });
    view.querySelectorAll('#dkp button').forEach(b => {
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => {
        const k = b.dataset.k, ins = { sin: 'sin(', cos: 'cos(', log: 'log(', '√': 'sqrt(' }[k] ?? k;
        const s = inp.selectionStart ?? inp.value.length, e2 = inp.selectionEnd ?? s;
        inp.value = inp.value.slice(0, s) + ins + inp.value.slice(e2);
        inp.focus(); inp.setSelectionRange(s + ins.length, s + ins.length);
        inp.dispatchEvent(new Event('input'));
      });
    });
    view.querySelector('#dquit').addEventListener('click', () => { ctx.setImmersive(false); renderDrillHome(view, ctx); });
    view.querySelector('#dgo').addEventListener('click', () => {
      const v = inp.value.trim();
      if (!v) return;
      const r = checkField(p.field, { mode: 'plain', text: v });
      if (r.syntax) { view.querySelector('#dfb').innerHTML = `<div class="inline-err">${ctx.esc(r.error || '書き方を確かめてください')}</div>`; return; }
      let ok = r.ok === true, note = '';
      if (ok && !formOK(v, p.form)) { ok = false; note = p.form === 'factor' ? '値は合っていますが、因数分解した形（積の形）で答えます。' : '値は合っていますが、展開した形（和の形）で答えます。'; }
      res.push(ok);
      ctx.play(ok ? 'correct' : 'wrong');
      inp.readOnly = true;
      view.querySelector('#dgo').remove();
      const fb = view.querySelector('#dfb');
      fb.innerHTML = `<div class="result ${ok ? 'ok' : 'ng'} fade-in"><span class="mark">${ok ? ctx.ICON.ok : ctx.ICON.ng}</span><div>${ok ? '正解' : '違います'}${note ? `<small>${note}</small>` : ''}</div></div>
        ${ok ? '' : `<div class="solution"><div class="title">答</div><div class="dans" id="dkey"></div></div>`}
        <button class="btn primary block" id="dnext" style="margin-top:12px">${i + 1 < n ? '次へ' : '結果を見る'}</button>`;
      if (!ok) ctx.tex(fb.querySelector('#dkey'), p.a, true);
      const next = () => { i++; i < n ? show() : finish(); };
      fb.querySelector('#dnext').addEventListener('click', next);
      if (ok) setTimeout(() => { if (document.body.contains(fb) && fb.querySelector('#dnext')) next(); }, 650);
    });
  }

  function finish() {
    const ms = Date.now() - t0, ok = res.filter(Boolean).length;
    const prev = st.best[topic];
    const better = !prev || ok / n > prev.ok / prev.n || (ok / n === prev.ok / prev.n && ms < prev.ms);
    if (better) st.best[topic] = { ok, n, ms, at: Date.now() };
    ctx.save();
    ctx.play('finish');
    view.innerHTML = `
      <div class="fade-in">
        <div class="kicker">${T.name}</div>
        <h1>${ok} / ${n} 正解</h1>
        <div class="stat-row">
          <div class="stat"><b>${Math.round(ok / n * 100)}%</b><span>正答率</span></div>
          <div class="stat"><b>${fmtTime(ms)}</b><span>かかった時間</span></div>
          <div class="stat"><b>${Math.round(ms / n / 1000)}秒</b><span>1問あたり</span></div>
        </div>
        ${better ? '<p class="sub">自己ベストを更新しました。</p>' : ''}
        <div class="btn-row"><button class="btn" id="dagain">もう一度</button><button class="btn primary" id="dhome">計算トップへ</button></div>
      </div>`;
    ctx.setImmersive(false);
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    ctx.birdSay(pick(ok === n
      ? ['全問正解！ 計算が安定してきました。', 'パーフェクト！ 手が覚えてきましたね。', '全問正解です。次は時間を少し縮めてみよう。']
      : ok >= n * 0.7
        ? ['いい調子です。間違えた形を、次はゆっくり確かめよう。', 'あと少しで全問正解！ 間違えた1問を見直そう。', 'だいぶ安定してきました。ミスの形をメモしておくと減らせます。']
        : ['計算はまず正確さから。符号と係数を1つずつ確認しよう。', '焦らなくて大丈夫。途中式を1行ずつ書くとミスが減ります。', 'ゆっくりでいいので、まずは全部合わせることを目指そう。']), { sound: false });
    view.querySelector('#dagain').addEventListener('click', () => runDrill(view, ctx, topic));
    view.querySelector('#dhome').addEventListener('click', () => renderDrillHome(view, ctx));
  }
  show();
}
