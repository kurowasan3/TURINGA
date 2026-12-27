# 1. 現状の技術構成

ビルドのない静的な PWA（ES Modules）。サーバー側は同期用の Supabase だけ。

| 部分 | 場所 | 役割 |
|---|---|---|
| Lemma 共通エンジン | `js/*.js` | 採点・学習記録・復習の推定・同期・解法カード・画面 |
| コード実行 | `js/code/` | 内蔵の C/C++（`cparse.js`＋`cruntime.js`），Clang（WASM），Python（Pyodide），トレースと図 |
| シミュレーター | `js/sim/` | 12本（論理回路・CPU・パイプライン・キャッシュ・スケジューリング・ページ置き換え・アドレス変換・銀行家・競合状態・オートマトン・チューリング機械・計算量） |
| 配信 | `sw.js`・`tools/build_dist.py` | オフライン用の Service Worker，CSP つきの `dist/` |

## データの流れ

- **記述問題**：`new/A1〜A3.json`（ここを直す）→ `tools/make_xlsx.py` → 管理表（git に入れない）→ `tools/import_xlsx.py` → `content/`・`data/`
- **コード問題・図解**：`content/code/*.txt`（ここを直す）→ `node tools/build_code.mjs` → `data/code.json`

`content/problems/` と `data/` は生成物なので，直接は直さない。何も変えずに作り直すと，変わるのは日付とデータの版だけ（確認ずみ）。

> `tools/make_xlsx.py` は，1つめの引数をそのまま出力先の名前として使う。`--help` を付けると，その名前のファイルができる。

## 内蔵の C/C++ 実行系

ソースを JavaScript に変換して動かす。仮想メモリ1バイトごとに「値がある・未初期化・解放ずみ・範囲外」を記録した影のメモリを持ち，まちがいをその場で見つける。Worker の中で動き，時間の上限を超えると Worker ごと止める。
