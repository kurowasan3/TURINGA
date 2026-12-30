# TURINGA（情報工学・計算機科学）

TURINGA は，証明とコードの両方で学ぶ情報工学・計算機科学の演習アプリです（v0.1）．
書いたプログラムが中で何をしているか（変数・配列・木・グラフ・スタック・ヒープ・呼び出し）を，1ステップずつ図で見られます．
[Lemma](https://github.com/kurowasan3/lemma) と同じエンジン（復習の時期の推定・自動採点・同期・オフライン）で動き，コードの実行と可視化を足しました．
iPhone・iPad・PC のブラウザで動き，ホーム画面に追加するとアプリとして使えます（PWA）．

名前は，計算とは何かを機械の形で定めたアラン・チューリング（Alan Turing）から．

## 収録

14科目・39分野．記述・証明の問題 **97問**（うち証明を含むもの41問），コードの問題 **69問**（自動テスト849件，うち分野をまたぐ応用7問），アルゴリズムの図解 **28本**，シミュレーター **15種**，証明とコードの結びつき **85本**．

| 科目 | 記述・証明 | コード |
|---|---|---|
| 離散数学と論理 | 9 | 6 |
| アルゴリズム | 21 | 21 |
| データ構造 | 9 | 8 |
| プログラミング | 7 | 5 |
| 計算理論 | 10 | 3 |
| 論理回路 | 5 | — |
| コンピュータアーキテクチャ | 7 | 1 |
| オペレーティングシステム | 7 | 2 |
| ネットワーク | 4 | 3 |
| データベース | 4 | 4 |
| 情報理論と符号 | 4 | 3 |
| 暗号とセキュリティ | 4 | 2 |
| プログラミング言語とコンパイラ | 2 | 3 |
| 機械学習と数値計算 | 4 | 4 |

難易度：0=基礎・1=標準・2=演習・3=院試・4=院試難関（4 はまだ1問です）．

**問題と解説は AI（Claude）が作りました．** 答えは SymPy・数値計算・実行で照合していますが，人による確認はまだです．

## できること

### コード
- **実行**：C・C++・Python．すべて端末の中で動き，コードはどこにも送らない
  - 内蔵の C/C++ 実行系：すぐ動く．範囲外の読み書き・解放後の使用・二重解放・解放し忘れ・未初期化の値・符号つき整数のあふれを，行つきで示す
  - Clang（WebAssembly）：本物のコンパイラ．C++20 まで使える．初回だけ約26MB を読み込む
  - Python：CPython（Pyodide）．初回だけ約13MB を読み込む
- **自動テスト**：例・境界・乱数のテストで採点し，出力の違いを行ごとに並べる．**ランダム比較**は，解答例と食い違う小さな入力を探す
- **可視化**：同じコードを1ステップずつ再生．配列（添字の変数つき）・表・二分ヒープ・連結リスト・木・グラフ・連想配列／スタックとヒープの中身・番地・ポインタの矢印／呼び出し木／そこまでの出力
- **ループ不変条件**：コメントに `//@inv sorted(a, 0, i)`（Python は `#@inv`）と書くと，通るたびに確かめ，破れたステップを示す
- **計算量**：入力の大きさを変えて基本演算の数とメモリを数え，増え方を当てはめる．ソースの形からの目安・問題の目標と並べて見る

### 可視化・シミュレーター
- アルゴリズムの図解 28本（整列・探索・グラフ・動的計画法・再帰・データ構造・メモリ）．入力もコードも変えられる
- 論理回路（式→回路図・真理値表・カルノー図・順序回路），CPU（RISC-V の命令を1つずつ），5段パイプライン，キャッシュ
- スケジューリング，ページ置き換え，アドレス変換と TLB，銀行家のアルゴリズム，競合状態
- 正規表現→NFA→DFA→最小 DFA，チューリング機械，計算量の増え方とマスター定理

### 証明とコードの行き来
- コードの問題から「なぜ正しいか」の証明へ，証明の解説から「それを書く」コードの問題と図解へ移れる

### Lemma と同じもの
- 今日の演習・復習（忘れ方を問題ごとに推定）・段階ヒント・自信度・定着度・検索・問題セット・解法カード・計算トレーニング（基数変換・補数・論理式・合同式など）・アカウントと同期・オフライン・ライト／ダーク

## 分かっている限界

- 内蔵の C/C++ 実行系は C/C++ の一部だけ（継承・クラステンプレートの定義・例外・goto・共用体・ビットフィールド・可変長配列などは使えない）．その場合は Clang で実行できるが，可視化はできない
- 内蔵の実行系と Clang で結果が違いうるところ：
  - 未定義動作（符号つき整数のあふれ・未初期化の値・評価の順が決まらない `i++ + i++` など）の結果は，どの実行系でも「たまたまそうなった値」．内蔵の実行系は，見つけられたものを警告するが，すべては見つけられない（評価の順は調べない）
  - 評価の順が決まっている `a[i++] = i`（C++17 以降は右辺が先）も，内蔵では左から計算する
  - 再帰の深さ：内蔵はブラウザのスタックを使うので，1万段ほどで打ち切ることがある（Clang は 8MB のスタック）
  - `unordered_map`・`unordered_set` を順にたどる順番は，内蔵では入れた順．本物では決まっていない
- Python のコードからは，通信やページの記録に届かないようにしてある（`js`・`pyodide` は使えない）．メモリの上限は決めていない
- 可視化は C が 3,000 ステップ，Python が 1,500 ステップまで．小さい入力で見る
- 計算量の表示は，その入力の作り方での実測と当てはめ．最悪の場合の証明ではない
- パイプラインなどのシミュレーターは，教科書の標準的な仮定（画面に書いてある）で動く

## 問題を足す

書き方は [tools/PROBLEM_GUIDE.md](tools/PROBLEM_GUIDE.md)．

```sh
pip3 install openpyxl jsonschema sympy antlr4-python3-runtime==4.11
python3 tools/validate_new.py new/〇〇.json           # 記述・証明の検査
python3 tools/make_xlsx.py                           # new/*.json → TURINGA問題管理表.xlsx
python3 tools/import_xlsx.py TURINGA問題管理表.xlsx     # content/ と data/ を作り直す
node tools/build_code.mjs                            # content/code/*.txt → data/code.json（解答例を gcc・CPython・内蔵で照合）
node tests/run.mjs                                   # 検査（--e2e でブラウザの通し操作も）
```

- 分野ID・問題ID は変えない・消さない．出さない問題はタグに `非表示`
- 分野は `tools/cs_fields.py`，問題セットは `content/collections/`

## アカウントと同期（Supabase）

アカウントは Lemma と共通の Supabase プロジェクトを使い，学習記録は表 `turinga_state` に保存します．

1. Supabase の SQL Editor で `supabase/schema.sql` を1回実行（表と RLS）
2. 続けて `supabase/guard.sql` を実行（サーバー側の検査）
3. 接続先は `js/config.js`

実行するまでは，記録は端末の中（`turinga.v1`）だけに残ります．書いたコードは端末の中だけに保存し，同期しません．

## 公開する

`main` に push すると GitHub Actions が検査し，通ったら配信用の `dist/` を配置します．

- **GitHub Pages**（既定）：Settings → Pages → Source を「**GitHub Actions**」にする．`https://kurowasan3.github.io/TURINGA/`
- **Cloudflare Pages**：Variables `CF_PAGES_PROJECT`，Secrets `CLOUDFLARE_API_TOKEN`・`CLOUDFLARE_ACCOUNT_ID` を登録するとこちらに配置
- 更新したら `sw.js` の `VERSION` を上げる

ローカルで試すときは `python3 -m http.server` を実行して `http://localhost:8000` を開きます．

## 構成（Lemma に足したもの）

```
js/code/cparse.js・cruntime.js   内蔵の C/C++ 実行系（構文解析 → JavaScript，仮想メモリ，トレース）
js/code/pysrc.js                 Python のトレース（sys.settrace）
js/code/engine.js・worker.js     3つの実行系の窓口（Web Worker の中で動く）
js/code/tracemodel.js・traceview.js   トレースから図を作る・再生する
js/code/complexity.js            計算量の当てはめ・静的な目安・マスター定理
js/code/pages.js                 コード・図解の画面
js/sim/                          論理回路・CPU・OS・ネットワーク・データベース・オートマトン
content/code/                    コードの問題・図解・結びつき → tools/build_code.mjs → data/code.json
vendor/pyodide・vendor/clang     Python と Clang（tools/vendor_toolchains.mjs で取り直せる．ライセンスは vendor/TOOLCHAINS.txt）
```
