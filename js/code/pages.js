// コード：問題の一覧・問題を解く画面・自由に書く画面／可視化：アルゴリズムの図解
//   #code            一覧        #code=C-001  問題       #code=free  自由に書く
//   #viz             入口        #viz=algo/bubble  図解   #viz=sim/logic など  シミュレーター（js/sim/）
import { run, compareOut, stopAllRuns } from './runner.js';
import { mountTrace, highlight, invHTML } from './traceview.js';
import { mountEditor } from './editor.js';
import { gen, GEN_NAMES } from './gens.js';
import { fit, staticEstimate } from './complexity.js';
import { recordLearn, codeStatus, STATUS_NAME } from './record.js';
export const FILE_VERSION = '0.1.0';

let C = null, D = null, loading = null, live = [];
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)], e = (s) => C.esc(s ?? '');
export function loadCode(fetchJSON) { if (D) return Promise.resolve(D); return loading || (loading = fetchJSON('data/code.json').then(d => { d.byId = Object.fromEntries(d.problems.map(p => [p.id, p])); d.algoById = Object.fromEntries(d.algos.map(p => [p.id, p])); D = d; return d; }).catch(x => { loading = null; throw x; })); }
export function stopCode() { live.forEach(f => { try { f(); } catch { /* 無視 */ } }); live = []; stopAllRuns(); }
const LANGS = { c: 'C', cpp: 'C++', py: 'Python' };
const KEY = 'turinga.code.v1';
const local = (f) => { let d = {}; try { d = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { /* 保存できない環境 */ } const r = f(d); try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* 無視 */ } return r; };
const pref = (k, v) => local(d => { d._p = d._p || {}; if (v !== undefined) d._p[k] = v; return d._p[k]; });
const stat = (s) => `<span class="lv lv-${s}">${STATUS_NAME[s]}</span>`;
export const head = (t, k, sub = '', back = '#code', bl = 'コード') => `<a class="back" href="${back}">‹ ${e(bl)}</a><div class="kicker">${e(k)}</div><h1>${e(t)}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}`;

export async function renderCode(view, arg, ctx) {
  C = ctx; stopCode(); if (!D) { view.innerHTML = '<p class="muted" style="padding:40px 4px">読み込んでいます…</p>'; try { await loadCode(ctx.fetchJSON); } catch (x) { view.innerHTML = `<p class="muted" style="padding:40px 4px">問題を読み込めませんでした（${e(x.message)}）。通信できる場所でもう一度開いてください。</p>`; return; } }
  if (arg === 'free' || arg?.startsWith('free/')) return freePage(view, arg.slice(5)); if (D.byId[arg]) return problemPage(view, D.byId[arg]); listPage(view);
}
export async function renderViz(view, arg, ctx) {
  C = ctx; stopCode(); if (!D) { view.innerHTML = '<p class="muted" style="padding:40px 4px">読み込んでいます…</p>'; try { await loadCode(ctx.fetchJSON); } catch (x) { view.innerHTML = `<p class="muted" style="padding:40px 4px">読み込めませんでした（${e(x.message)}）。</p>`; return; } }
  const [k, id] = String(arg || '').split('/'); if (k === 'algo' && D.algoById[id]) return algoPage(view, D.algoById[id]);
  if (k === 'sim') { const m = await import('../sim/index.js'); if (m.SIMS[id]) { view.innerHTML = ''; const f = await m.renderSim(view, id, { ...C, head, D, onStop: (z) => live.push(z) }); if (f) live.push(f); return; } } hubPage(view);
}

// ---------------------------------------------------------------- 一覧
const lvName = (l) => C.LEVELS[l];
function listPage(view) {
  const st = C.state(), by = new Map(); for (const p of D.problems) { const f = C.fieldByKey(p.f), k = p.uses ? '分野をまたぐ応用' : f ? f.subject : 'その他'; if (!by.has(k)) by.set(k, []); by.get(k).push(p); } const n = D.problems.filter(p => codeStatus(st, p.id) === 'good').length;
  view.innerHTML = `<div class="fade-in"><div class="kicker">TURINGA · コード</div><h1>コード</h1><p class="sub">書いて，自動テストで確かめ，中で何が起きているかを1行ずつ見ます。C・C++ はすぐに，Python は初回だけ読み込みのあとに動きます。</p>
    <div class="zk-grid"><a class="zk-card" href="#code=free">${ic('M4 5h16v14H4zM8 10l3 2-3 2M13 15h3')}<b>自由に書く</b><span>好きなプログラムを実行・可視化・計算量の計測</span></a><a class="zk-card" href="#viz">${ic('M4 19V9M9 19V5M14 19v-7M19 19V8')}<b>アルゴリズムの図解</b><span>${D.algos.length}本の動くプログラムとシミュレーター</span></a></div>
    <p class="muted small">解けた問題 ${n} / ${D.problems.length}</p><label class="small cd-flt"><input type="checkbox" id="onlynew"> 解けていない問題だけ</label>
    ${[...by].map(([s, ps]) => `<h2>${e(s)}</h2><div class="cd-list">${ps.map(p => { const z = codeStatus(st, p.id); return `<a class="cd-row" data-z="${z}" href="#code=${p.id}"><span><b>${e(p.title)}</b><small class="muted">${e(lvName(p.lv))}・${e(p.sum)}${p.proofs.length ? '・証明あり' : ''}</small></span>${stat(z)}</a>`; }).join('')}</div>`).join('')}</div>`;
  $('#onlynew', view).addEventListener('change', (x) => { $$('.cd-row', view).forEach(a => { a.hidden = x.target.checked && a.dataset.z === 'good'; }); $$('h2', view).forEach(h => { const b = h.nextElementSibling; if (b?.classList.contains('cd-list')) h.hidden = [...b.children].every(c => c.hidden); }); });
}
const ic = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

// ---------------------------------------------------------------- 証明・記述問題との結びつき（問題の画面からも使う）
export const withNote = (row, s) => (s ? `<div class="cd-lk">${row}<p class="cd-nt"><b>前提の違い</b>　${s}</p></div>` : row);   // s は build_code.mjs で作った HTML
export function proofLinks(p, label = 'この問題とつながる証明・記述') {
  const xs = p.proofs.filter(x => C.entryById(x.id)); if (!xs.length) return ''; const L = C.state().log || [];
  return `<section class="cd-link"><h2>${label}</h2><div class="cd-list">${xs.map(x => { const en = C.entryById(x.id), z = L.filter(l => l.p === x.id).at(-1), g = z && ((z.ok ?? z.g >= 3) ? 'full' : 'part'); return withNote(`<button class="cd-row" data-pid="${x.id}"><span><b>${en.th || x.id}</b><small class="muted">${e(x.why)}</small></span><span class="lv lv-${g === 'full' ? 'good' : g ? 'weak' : 'new'}">${g === 'full' ? '解けた' : g ? '要復習' : '未着手'}</span></button>`, x.note); }).join('')}</div></section>`;
}
// 応用の問題と，その部品になる問題の行き来
function partLinks(p) {
  const st = C.state(), row = (q, why) => `<a class="cd-row" href="#code=${q.id}"><span><b>${e(q.title)}</b><small class="muted">${why}</small></span>${stat(codeStatus(st, q.id))}</a>`, sec = (t, xs) => (xs.length ? `<section class="cd-link"><h2>${t}</h2><div class="cd-list">${xs.join('')}</div></section>` : '');
  return sec('使う部品（先に解くとよい問題）', (p.uses || []).map(u => row(D.problems.find(q => q.id === u.id), u.why))) + sec('この問題を使う応用', D.problems.filter(q => (q.uses || []).some(u => u.id === p.id)).map(q => row(q, e(q.sum))));
}
export const bindProofs = (root) => $$('[data-pid]', root).forEach(b => b.addEventListener('click', () => C.openIds([b.dataset.pid])));
// 記述問題 pid からたどれる，コードの問題と図解
export async function linksOf(pid, fetchJSON) { const d = await loadCode(fetchJSON); return { code: d.problems.filter(p => p.proofs.some(x => x.id === pid)).map(p => { const x = p.proofs.find(x => x.id === pid); return { id: p.id, title: p.title, why: x.back || p.sum, note: x.note }; }), viz: d.algos.filter(a => (a.proofs || []).includes(pid)).map(a => ({ href: `#viz=algo/${a.id}`, title: a.title })).concat((d.simLinks || []).filter(s => s.p.includes(pid)).map(s => ({ href: `#viz=sim/${s.id}`, title: s.title }))) }; }

// ---------------------------------------------------------------- 問題
function problemPage(view, p) {
  const f = C.fieldByKey(p.f); const prv = D.problems[D.problems.indexOf(p) + 1];
  view.innerHTML = `<div class="fade-in cd-page">${head(p.title, `${p.id} · ${f ? `${f.subject}・${f.name}` : ''}`)}
    <div class="cd-meta"><span class="chip">${e(lvName(p.lv))}</span><span id="cst">${stat(codeStatus(C.state(), p.id))}</span><span class="chip">目標 ${e(p.goal)}</span></div>
    <div class="cd-two"><div class="cd-q"><section class="panel cd-st">${p.q}<h3>入力</h3>${p.in}<h3>出力</h3>${p.out}${p.samples.map((s, i) => `<div class="cd-sm"><div><b>例${i + 1} 入力</b><pre>${e(s.in)}</pre></div><div><b>出力</b><pre>${e(s.out)}</pre></div></div>${s.note ? `<p class="small muted">${s.note}</p>` : ''}`).join('')}</section>
      <details class="cd-hint"><summary>ヒント（${p.hints.length}段階）</summary><ol>${p.hints.map((h, i) => `<li><details data-h="${i}"><summary>${['方針', '道具', '最初の一手', '細部'][i] || `ヒント${i + 1}`}</summary><div>${h}</div></details></li>`).join('')}</ol></details></div>
      <div class="cd-w" id="wb"></div></div>
    <details class="cd-sol" id="sol"><summary>解説と解答例</summary><div class="cd-solb"></div></details>
    <div id="plinks">${proofLinks(p)}</div><div id="parts">${partLinks(p)}</div>${prv ? `<a class="btn block" href="#code=${prv.id}">次の問題：${e(prv.title)} ›</a>` : ''}</div>`;
  C.math(view); bindProofs(view);
  const wb = workbench($('#wb', view), { p, onJudge: (ok, n, total) => { const rv = local(d => !!d[p.id]?.rev); const best = C.state().lrec?.['code/' + p.id]?.best || 0; recordLearn(C.state(), 'code/' + p.id, ok ? (rv && best < 1 ? 0.5 : 1) : 0.4 * n / total); C.save(); $('#cst', view).innerHTML = stat(codeStatus(C.state(), p.id)); if (ok) { C.play('ok'); } } });
  $('#sol', view).addEventListener('toggle', async (x) => {
    const b = $('.cd-solb', x.target); if (!x.target.open || b.dataset.on) return;
    if (codeStatus(C.state(), p.id) !== 'good') { local(d => { (d[p.id] = d[p.id] || {}).rev = 1; }); }
    b.dataset.on = 1; b.innerHTML = `${p.exp}${p.inv ? `<h3>ループ不変条件</h3><p>${p.inv}</p>` : ''}<h3>解答例</h3>${Object.keys(p.ref).map(l => `<details class="cd-ref"><summary>${LANGS[l]}</summary><pre class="cd-src">${highlight(p.ref[l], l)}</pre><button class="btn" data-l="${l}">この解答を可視化する</button></details>`).join('')}`; C.math(b);
    $$('[data-l]', b).forEach(q => q.addEventListener('click', () => { wb.traceRef(q.dataset.l); }));
  });
}

// ---------------------------------------------------------------- 書いて動かす部品
const STARTER = { c: '#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n', cpp: '#include <iostream>\n#include <vector>\nusing namespace std;\n\nint main() {\n    \n    return 0;\n}\n', py: '' };
function workbench(host, { p = null, free = null, onJudge = () => {} } = {}) {
  const id = p ? p.id : 'free'; const sv = () => local(d => d[id]) || {}; let lang = free?.lang || sv().lang || pref('lang') || 'cpp'; const starter = (l) => (p ? p.start?.[l] ?? STARTER[l] : STARTER[l]); const src0 = (l) => free && free.lang === l ? free.src : sv().src?.[l] ?? starter(l);
  let eng = pref('eng') || 'builtin', TV = null, busy = false;
  host.innerHTML = `<div class="wb"><div class="wb-top"><div class="segment wb-l" role="group" aria-label="言語">${Object.entries(LANGS).map(([k, n]) => `<button data-l="${k}" aria-pressed="${k === lang}" class="${k === lang ? 'on' : ''}">${n}</button>`).join('')}</div><select class="wb-e" aria-label="C・C++ の実行のしかた"><option value="builtin">内蔵（すぐ動く・メモリの誤りを調べる）</option><option value="clang">Clang（本物のコンパイラ・初回26MB）</option></select><button class="chip wb-r" title="書きはじめの形に戻す">最初に戻す</button></div>
    <div class="wb-ed"></div>
    <details class="wb-io" ${p ? '' : 'open'}><summary>入力（標準入力）</summary><textarea class="wb-in" rows="4" spellcheck="false" aria-label="標準入力"></textarea>${p ? `<div class="wb-sm">${p.samples.map((s, i) => `<button class="chip" data-sm="${i}">例${i + 1}</button>`).join('')}<button class="chip" data-sm="r">ランダム</button></div>` : ''}</details>
    <div class="wb-bt">${p ? '<button class="btn primary" data-a="judge">採点する</button>' : ''}<button class="btn${p ? '' : ' primary'}" data-a="run">実行</button><button class="btn" data-a="trace">可視化</button><button class="btn" data-a="cost">計算量</button>${p ? '<button class="btn" data-a="stress">ランダム比較</button>' : ''}<button class="btn" data-a="stop" hidden>中止</button></div>
    <p class="wb-s muted small" role="status"></p><div class="wb-o"></div></div>`;
  const O = $('.wb-o', host), inp = $('.wb-in', host), ST = $('.wb-s', host), sel = $('.wb-e', host); inp.value = free?.stdin ?? sv().stdin ?? (p ? p.samples[0].in : ''); sel.value = eng;
  const ed = mountEditor($('.wb-ed', host), { value: src0(lang), lang, onInput: (v) => local(d => { const q = d[id] = d[id] || {}; q.src = q.src || {}; q.src[lang] = v; q.lang = lang; }), onRun: () => act('run') }); live.push(() => ed.destroy());
  const showE = () => { sel.hidden = lang === 'py'; }; showE();
  sel.addEventListener('change', () => { eng = sel.value; pref('eng', eng); });
  $$('.wb-l button', host).forEach(b => b.addEventListener('click', () => { lang = b.dataset.l; pref('lang', lang); local(d => { (d[id] = d[id] || {}).lang = lang; }); $$('.wb-l button', host).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); free = null; ed.set(sv().src?.[lang] ?? starter(lang), lang); showE(); clear(); }));
  $('.wb-r', host).addEventListener('click', () => { const old = ed.get(); ed.set(starter(lang)); local(d => { if (d[id]?.src) delete d[id].src[lang]; }); C.toast('最初の形に戻しました'); ST.innerHTML = '<button class="chip">書いたコードに戻す</button>'; $('button', ST).addEventListener('click', () => { ed.set(old); local(d => { const q = d[id] = d[id] || {}; (q.src = q.src || {})[lang] = old; }); ST.textContent = ''; }); });
  inp.addEventListener('input', () => local(d => { (d[id] = d[id] || {}).stdin = inp.value; }));
  let seed = 0; $$('[data-sm]', host).forEach(b => b.addEventListener('click', () => { inp.value = b.dataset.sm === 'r' ? gen(p.gen, p.small || 6, ++seed) : p.samples[+b.dataset.sm].in; }));
  $$('[data-a]', host).forEach(b => b.addEventListener('click', () => act(b.dataset.a)));
  const clear = () => { TV?.stop(); TV = null; O.innerHTML = ''; ST.textContent = ''; };
  const job = (x = {}) => ({ lang, engine: eng, src: ed.get(), ...x });
  const busyOn = (on) => { busy = on; $$('[data-a]', host).forEach(b => { if (b.dataset.a === 'stop') b.hidden = !on; else b.disabled = on; }); };
  async function act(a) {
    if (a === 'stop') return stopAllRuns(); if (busy) return; if (!ed.get().trim()) { ST.textContent = 'まずコードを書いてください。'; return; } clear(); busyOn(true); const onStatus = (s) => { ST.textContent = s || ''; };
    try { await ({ run: doRun, judge: doJudge, trace: () => doTrace(), cost: doCost, stress: doStress }[a])(onStatus); } catch (x) { O.innerHTML = `<div class="result ng">実行できませんでした：${e(x.message)}</div>`; } busyOn(false);
  }
  const marks = (r) => { const m = r.warns.map(w => ({ l: w.l, m: w.m, c: 'w' })); if (r.error?.line) m.push({ l: r.error.line, m: r.error.msg, c: 'e' }); ed.mark(m); };
  const fails = (rs) => { if (rs.fail) { O.innerHTML = `<div class="result ng">${e(rs.fail)}</div>`; return true; } return false; };
  const errHTML = (r) => (r.error ? `<div class="result ng wb-err"><b>${r.error.kind === 'compile' ? 'コンパイルできません' : r.error.kind === 'unsupported' ? '内蔵の実行系が対応していない書き方です' : r.error.kind === 'limit' ? '打ち切り' : '実行時エラー'}</b>${r.error.line ? `<button class="chip" data-goto="${r.error.line}">${r.error.line}行目</button>` : ''}<p>${e(r.error.msg)}</p>${r.error.kind === 'unsupported' ? '<button class="btn" data-clang>Clang に切り替えて実行（初回は約26MBの読み込み）</button>' : ''}</div>` : '');
  const warnHTML = (r) => (r.warns.length ? `<ul class="wb-w">${r.warns.slice(0, 8).map(w => `<li><button class="chip" data-goto="${w.l}">${w.l}行目</button>${e(w.m)}</li>`).join('')}</ul>` : '') + (r.leaks?.length ? `<p class="small wb-leak">解放していないヒープの領域が ${r.leaks.length} 個（${r.leaks.reduce((s, x) => s + x.n, 0)} バイト）残っています。確保した行：${[...new Set(r.leaks.map(x => x.l))].slice(0, 6).join('，')}</p>` : '');
  const bindO = (root = O) => { $$('[data-goto]', root).forEach(b => b.addEventListener('click', () => ed.goto(+b.dataset.goto))); $$('[data-clang]', root).forEach(b => b.addEventListener('click', () => { eng = 'clang'; sel.value = eng; pref('eng', eng); act(p ? 'judge' : 'run'); })); };
  const outHTML = (r) => `<h3>出力${r.ms !== undefined && r.ok ? `<small class="muted">　${r.ms < 1 ? '1ミリ秒未満' : Math.round(r.ms) + 'ミリ秒'}${r.ops ? `・${lang === 'py' ? '実行した行' : '基本演算'} ${r.ops.toLocaleString('ja-JP')}` : ''}${r.code ? `・終了コード ${r.code}` : ''}</small>` : ''}</h3><pre class="wb-out">${e(r.out.slice(0, 20000)) || '<span class="muted">（出力はありません）</span>'}</pre>${r.err ? `<h3>標準エラー出力</h3><pre class="wb-out">${e(r.err.slice(0, 4000))}</pre>` : ''}${r.inv?.length ? `<h3>不変条件</h3>${invHTML(r.inv)}` : ''}`;
  async function doRun(onStatus) { const rs = await run(job({ inputs: [inp.value] }), { onStatus }); if (fails(rs)) return; const r = rs[0]; marks(r); O.innerHTML = errHTML(r) + outHTML(r) + warnHTML(r); bindO(); }
  async function doJudge(onStatus) {
    const T = p.tests.map(t => ({ name: t.name, in: t.in ?? gen(...t.g), out: t.out })); let n = 0; const rows = []; O.innerHTML = `<div class="jd">${T.map((t, i) => `<button class="jd-c" data-i="${i}" title="${e(t.name)}" aria-label="テスト${i + 1} ${e(t.name)}">${i + 1}</button>`).join('')}</div><div class="jd-d"></div>`;
    const rs = await run(job({ inputs: T.map(t => t.in) }), { limit: 12000, onStatus, onEach: (i, r) => { const c = r.ok ? compareOut(r.out, T[i].out, p.tol || 0) : { ok: false, rows: [] }; rows[i] = { r, c }; if (c.ok) n++; const b = $(`.jd-c[data-i="${i}"]`, O); if (b) { b.classList.add(c.ok ? 'ok' : 'ng'); } } });
    if (fails(rs)) return; if (rs.killed === 'stop') { ST.textContent = '中止しました。'; return; } const ok = n === T.length, bad = rows.findIndex(x => x && !x.c.ok); marks((rows[bad] || rows[0]).r);
    const D0 = $('.jd-d', O), show = (i) => { const x = rows[i]; if (!x) { D0.innerHTML = '<p class="muted small">前のテストで止まったので，まだ実行していません。</p>'; return; } const t = T[i]; $$('.jd-c', O).forEach(b => b.classList.toggle('on', +b.dataset.i === i)); D0.innerHTML = `<h3>テスト${i + 1}：${e(t.name)}</h3>${errHTML(x.r)}${t.in.length < 1500 ? `<div class="cd-sm"><div><b>入力</b><pre>${e(t.in)}</pre></div></div>` : `<p class="small muted">入力は大きいので省きます（${t.in.length.toLocaleString('ja-JP')}文字）</p>`}${x.r.ok || x.r.out ? cmpHTML(x.c.rows.length ? x.c : compareOut(x.r.out, t.out, p.tol || 0)) : ''}${warnHTML(x.r)}<button class="btn" data-v>この入力で可視化</button>`; bindO(D0); $('[data-v]', D0).addEventListener('click', () => { inp.value = t.in; act('trace'); }); };
    $$('.jd-c', O).forEach(b => b.addEventListener('click', () => show(+b.dataset.i))); const slow = Math.max(...rows.map(x => x?.r.ms || 0));
    O.insertAdjacentHTML('afterbegin', `<div class="result ${ok ? 'ok' : 'ng'}" role="status"><b>${ok ? `正解（${n} / ${T.length}）` : `${n} / ${T.length} 通過`}</b>${ok ? `<span>　いちばん遅いテスト ${slow < 1 ? '1ミリ秒未満' : Math.round(slow) + 'ミリ秒'}</span>` : ''}</div>`); if (ok) { D0.innerHTML = `${p.proofs.length ? '<p>動くことは確かめられました。次は，<b>なぜ必ず正しいのか</b>を証明で確かめましょう（下の「つながる証明・記述」）。</p>' : ''}${warnHTML(rows.find(x => x.r.warns.length || x.r.leaks?.length)?.r || rows[0].r)}`; bindO(D0); } else show(bad < 0 ? rows.length : bad); onJudge(ok, n, T.length);
  }
  const cmpHTML = (c) => `<table class="cmp"><tr><th></th><th>あなたの出力</th><th>正しい出力</th></tr>${c.rows.slice(Math.max(0, c.first - 3), Math.max(0, c.first - 3) + 14).map((r, i) => `<tr class="${r.ok ? '' : 'ng'}"><td>${Math.max(0, c.first - 3) + i + 1}</td><td>${r.got === undefined ? '<i>（なし）</i>' : e(r.got)}</td><td>${r.want === undefined ? '<i>（なし）</i>' : e(r.want)}</td></tr>`).join('')}</table>${c.ok ? '<p class="small muted">一致しました。</p>' : ''}`;
  async function doTrace(onStatus = (s) => { ST.textContent = s || ''; }, over = null) {
    const j = over || job(); const rs = await run({ ...j, engine: 'builtin', mode: 'trace', inputs: [inp.value], opt: j.lang === 'py' ? { maxSteps: 1500, cap: 120 } : { maxSteps: 3000, cap: 120 } }, { onStatus, limit: 20000 }); if (fails(rs)) return; const r = rs[0]; if (!over) marks(r);
    if (!r.steps.length) { O.innerHTML = errHTML(r).replace('Clang に切り替えて実行', 'Clang で実行だけする') + (eng === 'clang' && r.error?.kind === 'unsupported' ? '<p class="small muted">可視化は内蔵の実行系で行うので，この書き方は図にできません。</p>' : ''); bindO(); return; }
    O.innerHTML = `${over ? '<p class="small muted">解答例を動かしています（あなたのコードはそのままです）。</p>' : ''}<div class="wb-tv"></div>${errHTML(r)}${r.ok ? '' : ''}${warnHTML(r)}`; TV = mountTrace($('.wb-tv', O), r, { src: j.src, lang: j.lang }); live.push(() => TV?.stop()); bindO(); O.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  async function doCost(onStatus) { const g = p ? p.scale : free0(); await costPanel(O, { job: job({ engine: 'builtin' }), gen: g.g, ns: g.ns, pick: !p, goal: p?.goal, onStatus }); }
  const free0 = () => ({ g: pref('cg') || 'one', ns: [8, 16, 32, 64, 128, 256, 512] });
  async function doStress(onStatus) {
    const N = 60, ins = []; for (let k = 1; k <= N; k++) ins.push(gen(p.gen, Math.max(1, Math.min(p.small || 6, 1 + (k >> 2))), 1000 + k)); const rl = p.ref.c ? 'c' : 'cpp';
    const want = await run({ lang: rl, engine: 'builtin', src: p.ref[rl], inputs: ins }, { onStatus: () => onStatus('比べる相手（解答例）を実行しています') }); let hit = -1; const got = await run(job({ inputs: ins }), { onStatus, onEach: (i, r) => { if (hit < 0 && !(r.ok && compareOut(r.out, want[i].out, p.tol || 0).ok)) hit = i; } }); if (fails(got)) return;
    if (got.length < N && hit < 0) { ST.textContent = '中止しました。'; return; } if (hit < 0) { O.innerHTML = `<div class="result ok"><b>${N}個の小さなランダム入力で，解答例と同じ結果でした</b></div>`; return; }
    const r = got[hit]; marks(r); O.innerHTML = `<div class="result ng"><b>${hit + 1}個目のランダム入力で違いが見つかりました</b></div>${errHTML(r)}<div class="cd-sm"><div><b>入力</b><pre>${e(ins[hit])}</pre></div></div>${cmpHTML(compareOut(r.out, want[hit].out, p.tol || 0))}<button class="btn" data-v>この入力で可視化</button>`; bindO(); $('[data-v]', O).addEventListener('click', () => { inp.value = ins[hit]; act('trace'); });
  }
  return { traceRef: async (l) => { if (busy) return; clear(); busyOn(true); await doTrace(undefined, { lang: l, src: p.ref[l] }); busyOn(false); }, ed };
}

// ---------------------------------------------------------------- 計算量の計測
export async function costPanel(O, { job, gen: g, ns, pick = false, goal = '', onStatus = () => {} }) {
  const py = job.lang === 'py'; let pts = [], err = null; const N = ns, K = py ? 1 : 3; const ins = N.flatMap(n => Array.from({ length: K }, (_, j) => gen(g, n, 5 + j)));   // C/C++ は乱数の入力3通りの平均
  const raw = await run({ ...job, mode: py ? 'count' : 'run', inputs: ins, opt: { maxOps: 3e8, timeLimit: 6000 } }, { onStatus: (s) => onStatus(s || '大きさを変えながら数えています'), limit: 9000 }); if (raw.fail) throw new Error(raw.fail);
  const rs = N.map((n, i) => { const c = raw.slice(i * K, i * K + K), bad = c.find(r => !r.ok); return !c.length || bad ? bad : { ...c[0], ops: Math.round(c.reduce((s, r) => s + r.ops, 0) / c.length), heap: Math.max(...c.map(r => r.heap)), stack: Math.max(...c.map(r => r.stack)) }; }).filter(Boolean);
  let mem = rs; if (py && rs[0]?.ok) mem = await run({ ...job, mode: 'mem', inputs: ins.slice(0, rs.filter(r => r.ok).length), opt: { timeLimit: 6000 } }, { onStatus: () => onStatus('メモリを測っています'), limit: 9000 }); onStatus('');
  rs.forEach((r, i) => { if (r.ok) pts.push({ n: N[i], y: r.ops, m: py ? mem[i]?.heap || 0 : r.heap + r.stack, r }); else err = err || { n: N[i], ...r.error }; });
  const F = fit(pts), M = fit(pts.map(q => ({ n: q.n, y: q.m }))), st = staticEstimate((rs.find(r => r.static) || {}).static); const W = 520, H = 250, L = 56, B = 32; let chart = '';
  if (pts.length >= 2) {
    const lx = Math.log2(pts[0].n), hx = Math.log2(pts.at(-1).n), ly = Math.floor(Math.log10(Math.max(1, Math.min(...pts.map(q => q.y))))), hy = Math.ceil(Math.log10(Math.max(...pts.map(q => q.y), 10))); const X = (n) => L + (W - L - 90) * (Math.log2(n) - lx) / (hx - lx || 1), Y = (y) => H - B - (H - B - 14) * (Math.log10(Math.max(y, 1)) - ly) / (hy - ly || 1);
    const curve = (m) => Array.from({ length: 41 }, (_, k) => { const n = 2 ** (lx + (hx - lx) * k / 40); return `${X(n).toFixed(1)},${Math.max(4, Y(m.c0 + m.c1 * m.f(n))).toFixed(1)}`; }).join(' ');
    chart = `<svg class="cost" viewBox="0 0 ${W} ${H}" role="img" aria-label="n と基本演算の数の両対数グラフ">${Array.from({ length: hy - ly + 1 }, (_, k) => `<line class="gr" x1="${L}" x2="${W - 90}" y1="${Y(10 ** (ly + k))}" y2="${Y(10 ** (ly + k))}"/><text x="${L - 6}" y="${Y(10 ** (ly + k)) + 4}" text-anchor="end">${ly + k < 4 ? (10 ** (ly + k)).toLocaleString('ja-JP') : `10^${ly + k}`}</text>`).join('')}${pts.map(q => `<text x="${X(q.n)}" y="${H - 12}" text-anchor="middle">${q.n}</text>`).join('')}${F?.f ? `<polyline class="ft" points="${curve(F)}"/><text class="lb" x="${W - 86}" y="${Math.max(14, Y(F.c0 + F.c1 * F.f(pts.at(-1).n)) + 4)}">${F.name}</text>` : ''}${pts.map(q => `<circle cx="${X(q.n)}" cy="${Y(q.y)}" r="4.5"/>`).join('')}</svg>`;
  }
  const say = (z) => (z ? `<b class="cost-o">${e(z.name)}</b>${z.f ? `<small>${z.sure ? '当てはまりは良好' : z.rival.length ? `${e(z.rival.slice(0, 2).join('・'))} とも区別がつきにくい` : 'ばらつきがある'}（誤差 ${(z.err * 100).toFixed(1)}%）</small>` : '<small>どの式ともずれが大きい（入力しだいで手間が変わる・n が小さすぎるなど）</small>'}` : '<small>点が足りません</small>');
  O.innerHTML = `${pick ? `<div class="cost-g"><label>入力の形 <select>${Object.entries(GEN_NAMES).map(([k, n]) => `<option value="${k}" ${k === g ? 'selected' : ''}>${e(n)}</option>`).join('')}</select></label><label>n の並び <input value="${N.join(', ')}" aria-label="n の並び"></label><button class="btn">測り直す</button></div>` : ''}
    <div class="cost-r"><div><span>時間（実測の増え方）</span>${say(F)}</div><div><span>メモリ（実測${py ? '・ヒープ' : '・スタックとヒープの最大'}）</span>${say(M)}</div><div><span>ソースの形からの目安</span>${st ? `<b class="cost-o">${e(st.text)}${st.unsure ? '？' : ''}</b><small>${st.recs.length ? `再帰 ${st.recs.map(r => `${e(r.n)}（呼び出し ${r.calls} か所）`).join('・')} は含まない` : `ループの入れ子 ${st.depth} 重`}</small>` : '<small>調べられませんでした</small>'}</div>${goal ? `<div><span>この問題の目標</span><b class="cost-o">${e(goal)}</b></div>` : ''}</div>
    ${chart}${pts.length ? `<div class="tv-scroll"><table class="cost-t"><tr><th>n</th><th>${py ? '実行した行の数' : '基本演算'}</th><th>前の n との比</th>${F?.f ? `<th>÷ ${e(F.name.slice(2, -1))}</th>` : ''}<th>メモリ（バイト）</th></tr>${pts.map((q, i) => `<tr><td>${q.n}</td><td>${q.y.toLocaleString('ja-JP')}</td><td>${i ? '×' + (q.y / pts[i - 1].y).toFixed(2) : '—'}</td>${F?.f ? `<td>${(q.y / F.f(q.n)).toPrecision(3)}</td>` : ''}<td>${q.m.toLocaleString('ja-JP')}</td></tr>`).join('')}</table></div>` : ''}
    ${err ? `<p class="result ng">n = ${err.n} で止まりました：${e(err.msg)}</p>` : ''}${st?.loops.length ? `<details class="small"><summary>ループごとの読み取り</summary><ul>${st.loops.map(l => `<li>${l.l}行目（${l.depth + 1}重目）<code>${e(l.kind)} ${e(l.head.slice(0, 60))}</code> → ${{ n: 'n に比例と見る', 'n?': 'n に比例かもしれない', log: '半分・倍に進む（log n）', 'log?': '範囲を縮める（log n かもしれない）', sqrt: '√n 回', 1: '定数回', '?': '読み取れない' }[l.by]}</li>`).join('')}</ul></details>` : ''}
    <p class="muted small">実測は，この入力の作り方${K > 1 ? `（乱数の入力${K}通りの平均）` : ''}での，読み込みと出力も含むプログラム全体の増え方です。${goal ? '目標が1回の操作や問い合わせあたりの手間のときは，比べる範囲が違います。' : ''}最悪の場合の証明にはなりません（たとえば入力の並びで速さが変わるアルゴリズムは，入力の形を変えて比べてください）。${py ? 'Python は実行した行の数を数えるので，sort や in など1行の中の仕事は含まれません。' : '標準ライブラリの sort などは，中の比較の回数も数えています。'}</p>`;
  if (pick) $('.cost-g button', O).addEventListener('click', async () => { const k = $('select', O).value, v = $('.cost-g input', O).value.split(/[,，\s]+/).map(Number).filter(x => Number.isInteger(x) && x > 0 && x <= 200000).sort((a, b) => a - b).slice(0, 14); pref('cg', k); if (v.length < 3) { C.toast('n は3つ以上並べてください'); return; } O.innerHTML = '<p class="muted small">測っています…</p>'; await costPanel(O, { job, gen: k, ns: v, pick, goal, onStatus }); });
}

// ---------------------------------------------------------------- 自由に書く
function freePage(view, from) {
  const a = D.algoById[from]; view.innerHTML = `<div class="fade-in cd-page">${head('自由に書く', 'コード', 'C・C++・Python を，この端末の中だけで実行します（コードはどこにも送りません）。')}
    <details class="cd-hint"><summary>図と不変条件の書き方</summary><div class="small"><p>コメントに次の行を書くと，可視化に反映されます（Python は <code>#@</code>）。</p><ul><li><code>//@inv sorted(a, 0, i)</code>　その場所に来るたびに条件を確かめ，破れたステップを示します。<code>forall(k, 0, i, a[k] &lt;= x)</code>・<code>exists(…)</code> も使えます。Python では <code>#@inv all(a[k] &lt;= x for k in range(i))</code> のように普通の式で書きます</li><li><code>//@view tree h n=size</code>　配列を二分ヒープの木として描く（番号が1からなら <code>base=1</code>）</li><li><code>//@view graph g n=n seen=visited dist=d cur=u</code>　隣接リスト・隣接行列をグラフとして描く</li><li><code>//@view hide tmp</code>　その変数を構造の画面に出さない</li></ul><p>連結リストや木は，構造体（クラス）どうしのポインタから自動で描きます。2次元の表では，マスを1つ書いたとき，その値を計算するために読んだ同じ表のマスから，自動で矢印を引きます。</p></div></details>
    <div id="wb"></div></div>`; workbench($('#wb', view), { free: a ? { lang: a.lang, src: a.src, stdin: a.in } : null });
}

// ---------------------------------------------------------------- 可視化の入口と図解
function hubPage(view) {
  const cats = new Map(); for (const a of D.algos) { if (!cats.has(a.cat)) cats.set(a.cat, []); cats.get(a.cat).push(a); }
  import('../sim/index.js').then(({ SIMS }) => { const gr = {}; for (const [id, s] of Object.entries(SIMS)) (gr[s.cat] ||= []).push([id, s]);
    view.innerHTML = `<div class="fade-in"><div class="kicker">TURINGA · 可視化</div><h1>可視化</h1><p class="sub">本物のプログラムを動かし，変数・メモリ・構造の変化をそのまま図にします。入力もコードも変えられます。</p>
      <input class="search-input" id="vq" type="search" placeholder="探す（例：クイックソート、キャッシュ）" aria-label="可視化を探す">
      ${[...cats].map(([c, as]) => `<h2>${e(c)}</h2><div class="zk-grid">${as.map(a => `<a class="zk-card t" href="#viz=algo/${a.id}" data-q="${e((a.title + a.sum + c).toLowerCase())}"><b>${e(a.title)}<em class="zk-count">${e(a.cost)}</em></b><span>${e(a.sum)}</span></a>`).join('')}</div>`).join('')}
      ${Object.entries(gr).map(([c, ss]) => `<h2>${e(c)}</h2><div class="zk-grid">${ss.map(([id, s]) => `<a class="zk-card t" href="#viz=sim/${id}" data-q="${e((s.title + s.sum + c).toLowerCase())}"><b>${e(s.title)}</b><span>${e(s.sum)}</span></a>`).join('')}</div>`).join('')}
      <h2>道具</h2><div class="zk-grid"><a class="zk-card t" href="#code=free" data-q="自由 コード"><b>自由に書く</b><span>自分のコードを可視化する</span></a><a class="zk-card t" href="#graph" data-q="グラフ 関数"><b>グラフ</b><span>増え方の比較など，式を入れて描く</span></a><a class="zk-card t" href="#drill" data-q="計算 基数 補数"><b>計算トレーニング</b><span>基数変換・補数・論理式・合同式などの反復</span></a></div></div>`;
    $('#vq', view).addEventListener('input', (x) => { const q = x.target.value.trim().toLowerCase(); $$('.zk-card', view).forEach(a => { a.hidden = !!q && !a.dataset.q.includes(q); }); $$('h2', view).forEach(h => { h.hidden = [...(h.nextElementSibling?.children || [])].every(y => y.hidden); }); }); });
}
function algoPage(view, a) {
  const ps = D.problems.filter(p => (a.code || []).includes(p.id));
  view.innerHTML = `<div class="fade-in cd-page">${head(a.title, `可視化 · ${a.cat}`, '', '#viz', '可視化')}<div class="cd-meta"><span class="chip">${e(a.cost)}</span><span class="chip">メモリ ${e(a.mem)}</span><span class="chip">${LANGS[a.lang]}</span></div><p>${a.note}</p>
    <div class="al-in"><label>入力 <textarea rows="${Math.min(6, a.in.split('\n').length)}" spellcheck="false">${e(a.in.trimEnd())}</textarea></label><div class="wb-bt">${a.g ? '<button class="btn" data-a="rnd">ランダム</button>' : ''}<button class="btn primary" data-a="go">この入力で動かす</button><a class="btn" href="#code=free/${a.id}">コードを書き換える</a>${a.g ? '<button class="btn" data-a="cost">計算量を測る</button>' : ''}</div></div>
    <p class="wb-s muted small" role="status"></p><div class="al-tv"></div><div class="al-c"></div>
    ${a.ask ? `<details class="cd-hint"><summary>動かす前に予想する</summary><p>${a.ask.q}</p><details><summary>答え</summary><p>${a.ask.a}</p></details></details>` : ''}
    ${ps.length ? `<section class="cd-link"><h2>このアルゴリズムを書く</h2><div class="cd-list">${ps.map(p => `<a class="cd-row" href="#code=${p.id}"><span><b>${e(p.title)}</b><small class="muted">${e(p.sum)}</small></span>${stat(codeStatus(C.state(), p.id))}</a>`).join('')}</div></section>` : ''}
    ${proofLinks({ proofs: (a.proofs || []).map(id => ({ id, why: 'なぜ正しいか・どれだけ速いかを証明する' })) })}</div>`;
  C.math(view); bindProofs(view); const ta = $('.al-in textarea', view), ST = $('.wb-s', view); let TV = null, sd = 0;
  const go = async () => { TV?.stop(); const rs = await run({ lang: a.lang, engine: 'builtin', src: a.src, mode: 'trace', inputs: [ta.value + '\n'], opt: { maxSteps: 3000, cap: 120 } }, { onStatus: (s) => { ST.textContent = s || ''; }, limit: 20000 }); if (!view.contains(ST)) return; const r = rs[0]; if (rs.fail || !r.steps.length) { $('.al-tv', view).innerHTML = `<div class="result ng">${e(rs.fail || r.error?.msg)}</div>`; return; } TV = mountTrace($('.al-tv', view), r, { src: a.src, lang: a.lang, tab: a.tab || 'struct' }); live.push(() => TV.stop()); const L = a.src.split('\n'), rd = r.steps.findLastIndex(s => /scanf|cin\s*>>/.test(L[s.l - 1] || '')), fn = r.steps.findIndex(s => s.fr.length > 1); const k = a.at ? r.steps.findIndex(s => s.l === a.at) : fn > 0 ? fn : rd < r.steps.length / 2 ? rd + 1 : 0; if (k > 0) TV.go(k); };  // 図が空の入力の読み込みは飛ばし，最初の関数呼び出し（なければ入力を読み終えたところ）から見せる（戻れば見られる）
  $$('[data-a]', view).forEach(b => b.addEventListener('click', async () => { if (b.dataset.a === 'rnd') { ta.value = gen(a.g.g, a.g.n, ++sd).trimEnd(); go(); } else if (b.dataset.a === 'go') go(); else { b.disabled = true; try { await costPanel($('.al-c', view), { job: { lang: a.lang, engine: 'builtin', src: a.src }, gen: a.g.g, ns: a.g.ns, goal: '', onStatus: (s) => { ST.textContent = s || ''; } }); } catch (x) { ST.textContent = x.message; } b.disabled = false; } })); go();
}
