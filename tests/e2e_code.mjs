// コード・可視化・シミュレーターの通し操作（Playwright・Chromium）
//   node tests/e2e_code.mjs        SHOTS=フォルダ を付けるとスクリーンショットを保存
import fs from 'fs';
import path from 'path';
import { chromium, startServer, openPage, root, PHONE, PC } from './ui_screens.mjs';
import { SIMS } from '../js/sim/index.js';
const D = JSON.parse(fs.readFileSync(path.join(root, 'data/code.json'), 'utf8')), P = (id) => D.problems.find(p => p.id === id);
const out = process.env.SHOTS || null; if (out) fs.mkdirSync(out, { recursive: true });
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } };
const srv = await startServer(), U = srv.url, browser = await chromium.launch();
const shot = async (page, name, full = false) => { if (out) await page.screenshot({ path: `${out}/${name}.png`, fullPage: full }); };
// 横にはみ出していないか（表や図は枠の中で横に動かす）
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const edit = async (page, lang, src) => { await page.click(`.wb-l [data-l="${lang}"]`); await page.locator('.wb-ed textarea').fill(src); };
const done = (page) => page.waitForFunction(() => document.querySelector('[data-a="stop"]').hidden && document.querySelector('.wb-o').innerHTML, null, { timeout: 90000 });
try {
  const { page, ctx } = await openPage(browser, { seeded: false });
  // 1. 一覧
  await page.goto(U + '#code'); await page.waitForSelector('.cd-row');
  ok(await page.locator('.cd-row').count() === D.problems.length, `問題の一覧（${D.problems.length}問）`); ok(await overflow(page) <= 0, '一覧が横にはみ出さない'); await shot(page, 'code-list');
  // 2. まちがった答え → 差の表・正しい答え → 正解と記録
  await page.goto(U + '#code=C-002'); await page.waitForSelector('.wb'); await shot(page, 'problem', true);
  await edit(page, 'c', P('C-002').ref.c.replace(/return 0;/, 'printf("9\\n"); return 0;')); await page.click('[data-a="judge"]'); await done(page);
  ok(await page.locator('.jd-c.ng').count() > 0 && await page.locator('.cmp tr.ng').count() > 0, 'まちがった答え：通らないテストと，出力の違い'); ok((await page.locator('#cst').innerText()).trim() !== '解けた', 'まちがったら「解けた」にしない'); await shot(page, 'judge-ng', true);
  await edit(page, 'c', P('C-002').ref.c); await page.click('[data-a="judge"]'); await done(page);
  ok((await page.locator('.wb-o .result').first().innerText()).includes(`正解（${P('C-002').tests.length} / ${P('C-002').tests.length}）`), '正しい答えで正解'); ok(await page.locator('.jd-c.ok').count() === P('C-002').tests.length, '全部のテストに印');
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('turinga.v1')).lrec['code/C-002'].best === 1), '記録が残る');
  // 3. 可視化：構造・メモリ・呼び出し・出力，スライダー，行の指定
  await page.click('.wb-sm [data-sm="0"]').catch(() => {}); await page.click('[data-a="trace"]'); await page.waitForSelector('.tv');
  const total = await page.locator('.tv-sl').evaluate(x => +x.max + 1); ok(total > 20, `トレースのステップ ${total}`);
  await page.locator('.tv-sl').evaluate((x) => { x.value = Math.floor(x.max * 0.7); x.dispatchEvent(new Event('input')); }); ok(await page.locator('.tv-arr .v td').count() > 2, '配列の図'); await shot(page, 'trace-struct', true);
  await page.click('.tv-tabs [data-t="mem"]'); ok(await page.locator('.m-fr').count() >= 1 && (await page.locator('.m-wrap').textContent()).includes('0x'), 'スタックの表示（番地つき）'); await shot(page, 'trace-mem', true);
  await page.click('.tv-tabs [data-t="out"]'); ok(await page.locator('.tv-out').count() === 1, '出力の表示');
  const n0 = await page.locator('.tv-n').innerText(); await page.click('[data-act="next"]'); ok(await page.locator('.tv-n').innerText() !== n0, '1つ進む');
  await page.locator('.tv-sp').selectOption('35'); await page.click('[data-act="first"]'); await page.click('[data-act="play"]'); await page.waitForTimeout(500); ok(!(await page.locator('.tv-n').innerText()).startsWith('1 /'), '再生で進む'); await page.click('[data-act="play"]');
  ok(await overflow(page) <= 0, '可視化が横にはみ出さない');
  // 4. 計算量・ランダム比較
  await page.click('[data-a="cost"]'); await done(page); ok((await page.locator('.cost-r').innerText()).includes('O(n²)') && await page.locator('svg.cost circle').count() >= 4, `計算量の計測（挿入ソートは n²）：${(await page.locator('.cost-r').innerText()).slice(0, 60)}`); await shot(page, 'cost', true);
  await page.click('[data-a="stress"]'); await done(page); ok((await page.locator('.wb-o').innerText()).includes('同じ結果'), '正しいコードはランダム比較で違いが出ない');
  await edit(page, 'c', '#include <stdio.h>\nint main(void){int n,a[5000];scanf("%d",&n);for(int i=0;i<n;i++)scanf("%d",&a[i]);int c=0;for(int i=0;i+1<n;i++)if(a[i]>a[i+1])c++;printf("%d\\n",c);}'); await page.click('[data-a="stress"]'); await done(page); ok((await page.locator('.wb-o').innerText()).includes('違いが見つかりました'), 'まちがったコードはランダム比較で反例が出る');
  // 5. メモリのまちがい：行つきの説明
  await edit(page, 'c', '#include <stdio.h>\n#include <stdlib.h>\nint main(void){\n  int *p = malloc(4 * sizeof(int));\n  p[4] = 1;\n  free(p);\n}'); await page.click('[data-a="run"]'); await done(page); ok((await page.locator('.wb-err').innerText()).includes('5行目'), '範囲外の書き込みを行つきで示す'); await shot(page, 'memerr', true);
  // 無限ループは止められる
  await edit(page, 'c', 'int main(void){ volatile int x = 0; while (1) x++; }'); await page.click('[data-a="run"]'); await page.waitForTimeout(600); if (await page.locator('[data-a="stop"]').isVisible()) await page.click('[data-a="stop"]'); await page.waitForFunction(() => !document.querySelector('[data-a="run"]').disabled, null, { timeout: 30000 }); ok(true, '無限ループを中止できる');
  // 6. 証明との行き来
  const pid = P('C-002').proofs[0].id; await page.locator(`#plinks [data-pid="${pid}"]`).click(); await page.waitForSelector('#conf button'); ok((await page.locator('.pid').first().innerText()).includes(pid), `コードの問題から証明の問題へ（${pid}）`);
  await page.goto(U + '#settings'); await page.waitForTimeout(700); await page.click('#amode [data-m="self"]'); await page.goto(U + '#today'); await page.waitForTimeout(700); await page.evaluate((i) => __lemma.open([i]), pid); await page.waitForSelector('#conf button'); await page.locator('#conf button').nth(1).click(); await page.click('#reveal'); await page.waitForTimeout(400); await page.locator('#self button[data-g="full"]').click(); await page.waitForTimeout(900);
  ok(await page.locator('a[href="#code=C-002"]').count() >= 1, '証明の解説からコードの問題へ戻れる'); await shot(page, 'proof-links', true); await page.locator('a[href="#code=C-002"]').first().click(); await page.waitForSelector('.wb'); ok(await page.locator('#plinks .lv-good').count() === 1, '解いた証明に「解けた」の印'); ok(page.errors.length === 0, `エラーなし ${page.errors}`);
  // 7. Python
  await edit(page, 'py', P('C-002').ref.py); await page.click('[data-a="judge"]'); await done(page); ok((await page.locator('.wb-o .result').first().innerText()).includes('正解'), `Python で正解：${(await page.locator('.wb-o').innerText()).slice(0, 80)}`);
  await page.click('[data-a="trace"]'); await page.waitForSelector('.tv', { timeout: 60000 }); await page.locator('.tv-sl').evaluate((x) => { x.value = Math.floor(x.max * 0.6); x.dispatchEvent(new Event('input')); }); ok(await page.locator('.tv-arr').count() > 0, 'Python の可視化'); await shot(page, 'trace-py', true);
  await edit(page, 'py', 'import js\njs.fetch("/")\n'); await page.click('[data-a="run"]'); await done(page); ok((await page.locator('.wb-err').innerText()).includes('ModuleNotFoundError'), 'Python から通信の機能に届かない'); await edit(page, 'py', 'print(sum(range(5)))\n'); await page.click('[data-a="run"]'); await done(page); ok((await page.locator('.wb-o').innerText()).includes('10'), '隔離したあとも Python が動く');
  // 8. 図解すべて・シミュレーターすべて：図が出る・はみ出さない・エラーが無い
  for (const a of D.algos) { await page.goto(U + '#viz=algo/' + a.id); await page.waitForSelector('.tv', { timeout: 30000 }).catch(() => {}); const m = await page.locator('.tv-sl').count() ? await page.locator('.tv-sl').evaluate((x) => { x.value = Math.floor(x.max * 0.55); x.dispatchEvent(new Event('input')); return +x.max; }) : 0; await page.waitForTimeout(60); const t = await page.locator('.tv-pane').innerText().catch(() => ''); ok(await page.evaluate(() => { const c = document.querySelector('.tv-code'), l = c?.querySelector('li.now'); if (!l) return !c; const a = c.getBoundingClientRect(), b = l.getBoundingClientRect(); return b.top >= a.top - 2 && b.bottom <= a.bottom + 2; }), `図解 ${a.id}：今の行が見えている`); ok(m > 10 && !t.includes('まだ見せる変数がありません'), `図解 ${a.id}（${m}）`); ok(await overflow(page) <= 0, `図解 ${a.id} がはみ出さない`); await shot(page, 'algo-' + a.id); }
  for (const id of Object.keys(SIMS)) { await page.goto(U + '#viz=sim/' + id); await page.waitForTimeout(500); ok((await page.locator('#sm').innerText()).length > 40 && await page.locator('#sm .result.ng').count() === 0, `シミュレーター ${id}`); ok(await overflow(page) <= 0, `シミュレーター ${id} がはみ出さない（${await overflow(page)}）`); await shot(page, 'sim-' + id, true); }
  await page.goto(U + '#viz=sim/arq'); await page.waitForSelector('#ad svg'); ok((await page.locator('#ao .cost-o').allInnerTexts()).slice(0, 2).join() === '32,12', '再送：Go-Back-N の時刻と回数'); await shot(page, 'arq-gbn', true);
  await page.locator('.sm-ps .chip').nth(5).click(); ok((await page.locator('#ao .result').innerText()).includes('0 番を 4 番と思って'), '再送：番号の取り違え'); await page.locator('#tr').evaluate((x) => { x.value = 9; x.dispatchEvent(new Event('input')); }); ok((await page.locator('#tk').innerText()) === 't = 9' && await page.locator('.nw .in').count() > 0, '再送：時刻を戻す'); await shot(page, 'arq-seq', true);
  await page.fill('#fW', '99'); await page.locator('#fW').press('Tab'); ok(await page.locator('#ao .result.ng').count() === 1, '再送：範囲外の説明');
  await page.goto(U + '#viz=sim/tcp'); await page.waitForSelector('#to svg'); ok(await page.locator('#to svg circle').count() === 2 && (await page.locator('#to table').innerText()).includes('次は w = 10'), '輻輳制御：損失の印と次の w'); await shot(page, 'tcp-one', true); await page.click('#tb [data-k="2"]'); ok((await page.locator('#to').innerText()).includes('等しい分け方に近づきます'), '輻輳制御：2本'); ok(await overflow(page) <= 0, '輻輳制御がはみ出さない'); await shot(page, 'tcp-two', true);
  await page.goto(U + '#viz=sim/txn'); await page.waitForSelector('#sc'); await page.click('[data-m="99"]'); ok((await page.locator('#to .result').innerText()).includes('T1 → T2 → T1'), 'トランザクション：閉路を示す'); ok(await page.locator('#to svg .e').count() === 2, 'トランザクション：先行グラフの辺'); await shot(page, 'txn-graph', true);
  await page.click('#tm [data-k="l"]'); await page.click('[data-m="99"]'); ok((await page.locator('#to .result').innerText()).includes('デッドロック'), 'トランザクション：2相ロックのデッドロック'); ok(await overflow(page) <= 0, 'トランザクションがはみ出さない'); await shot(page, 'txn-lock', true);
  await page.fill('#sc', 'r1(x) q'); await page.locator('#sc').press('Tab'); ok(await page.locator('#to .result.ng').count() === 1, 'トランザクション：読めない入力の説明'); await page.fill('#sc', 'r1(x) w2(y)'); await page.locator('#sc').press('Tab'); await page.click('#tm [data-k="g"]'); await page.click('[data-m="99"]'); ok((await page.locator('#to .result').innerText()).includes('衝突直列化できる'), 'トランザクション：自分で書いた順');
  await page.goto(U + '#viz'); await page.waitForSelector('#vq'); await page.fill('#vq', 'キャッシュ'); ok(await page.locator('.zk-card:visible').count() >= 1 && await page.locator('.zk-card:visible').count() < 6, '図解を名前で探せる');
  ok(page.errors.length === 0, `ページのエラーなし ${page.errors.slice(0, 3)}`); await ctx.close();
  // 9. 広い画面・ダーク
  { const { page, ctx } = await openPage(browser, { seeded: false, viewport: PC, scheme: 'dark' }); for (const [h, nm] of [['#viz=algo/bst', 'pc-bst'], ['#viz=algo/pointers', 'pc-pointers'], ['#viz=sim/cpu', 'pc-cpu'], ['#code=C-018', 'pc-problem']]) { await page.goto(U + h); await page.waitForTimeout(1200); if (await page.locator('.tv-sl').count()) await page.locator('.tv-sl').evaluate((x) => { x.value = Math.floor(x.max * 0.7); x.dispatchEvent(new Event('input')); }); if (nm === 'pc-pointers') await page.click('.tv-tabs [data-t="mem"]'); await page.waitForTimeout(150); ok(await overflow(page) <= 0, `広い画面 ${nm}`); await shot(page, nm, true); } ok(page.errors.length === 0, `エラーなし ${page.errors}`); await ctx.close(); }
} finally { await browser.close(); srv.close(); }
console.log(bad ? `e2e_code：${bad} / ${n} 件失敗` : `e2e_code：${n} 件 OK`); process.exit(bad ? 1 : 0);
