// コードの入力欄：行番号・色分け・タブと自動の字下げ。textarea の上に色つきの文字を重ねる
import { highlight } from './traceview.js';
export const FILE_VERSION = '0.1.0';
export function mountEditor(host, { value = '', lang = 'c', onInput = () => {}, onRun = () => {} } = {}) {
  host.innerHTML = `<div class="ed"><div class="ed-g" aria-hidden="true"></div><div class="ed-m"><pre class="ed-h" aria-hidden="true"></pre><textarea class="ed-t" spellcheck="false" autocapitalize="off" autocorrect="off" autocomplete="off" wrap="off" aria-label="コード"></textarea></div></div>`;
  const t = host.querySelector('textarea'), h = host.querySelector('.ed-h'), g = host.querySelector('.ed-g'), m = host.querySelector('.ed-m'); let L = lang, marks = new Map();
  const draw = () => { h.innerHTML = highlight(t.value, L) + '\n '; const n = t.value.split('\n').length; g.innerHTML = Array.from({ length: n }, (_, i) => { const k = marks.get(i + 1); return `<span class="${k ? k.c : ''}"${k ? ` title="${k.m.replace(/"/g, '&quot;')}"` : ''}>${i + 1}</span>`; }).join(''); t.style.height = 'auto'; const H = h.offsetHeight; t.style.height = H + 'px'; t.style.width = Math.max(m.clientWidth, h.scrollWidth) + 'px'; };
  const ins = (s, back = 0) => { const a = t.selectionStart; t.setRangeText(s, a, t.selectionEnd, 'end'); if (back) t.selectionStart = t.selectionEnd = a + s.length - back; fire(); };
  const fire = () => { if (marks.size) marks = new Map(); draw(); onInput(t.value); };
  t.addEventListener('input', fire);
  t.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onRun(); return; }
    if (e.key === 'Escape') { t.blur(); return; }           // Tab で次へ進めるように，Esc で入力欄を出る
    if (e.key === 'Tab') { e.preventDefault(); const a = t.selectionStart, b = t.selectionEnd; if (a !== b || e.shiftKey) { const s = t.value.lastIndexOf('\n', a - 1) + 1; const c = t.value.slice(s, b), d = e.shiftKey ? c.replace(/^ {1,4}/gm, '') : c.replace(/^/gm, '    '); t.setRangeText(d, s, b, 'select'); fire(); } else ins('    '); return; }
    if (e.key === 'Enter') { e.preventDefault(); const s = t.value.slice(0, t.selectionStart), l = s.slice(s.lastIndexOf('\n') + 1), w = /^\s*/.exec(l)[0], o = L === 'py' ? /:\s*(#.*)?$/.test(l) : /\{\s*$/.test(l), c = t.value[t.selectionEnd] === '}'; if (o && c && L !== 'py') ins(`\n${w}    \n${w}`, w.length + 1); else ins('\n' + w + (o ? '    ' : '')); return; }
    if (e.key === '}' && L !== 'py') { const a = t.selectionStart, s = t.value.lastIndexOf('\n', a - 1) + 1; if (a === t.selectionEnd && /^ {4,}$/.test(t.value.slice(s, a))) { t.setRangeText('', a - 4, a, 'end'); } }
  });
  t.value = value; draw(); const ro = new ResizeObserver(draw); ro.observe(m);
  return { get: () => t.value, set: (v, l = L) => { t.value = v; L = l; marks = new Map(); draw(); }, mark: (a) => { marks = new Map(a.map(x => [x.l, x])); draw(); }, goto: (l) => { const p = t.value.split('\n').slice(0, l - 1).join('\n').length + (l > 1 ? 1 : 0); t.focus(); t.setSelectionRange(p, p); }, destroy: () => ro.disconnect() };
}
