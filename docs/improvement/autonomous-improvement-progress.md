# 改善の履歴

新しいものを上に書く。

## 2026-12-27（3）データベースの理論と実装をつなぐ

- **対象領域**：データベース（P2・P3，ロードマップの段3）
- **ブランチ**：`feat/database-practice`（`fix/content-and-pipeline` の上に作成）
- **発見した問題**：データベースの記述4問は，コードにもシミュレーターにもつながっていなかった。また，同期のテスト（`server_guard`）が時々失敗していた（テスト側の時刻の問題。修正ずみ）
- **改善内容**：コード問題 C-044（衝突直列化可能性の判定）・C-045（候補キー），シミュレーター「トランザクションの順序」を追加。テスト30件，乱数での突き合わせ，ブラウザでの操作の検査を追加
- **変更ファイル**：`content/code/04_systems.txt`・`content/code/sim_links.json`・`data/code.json`（生成），`js/sim/db.js`（新規）・`js/sim/index.js`・`js/code/gens.js`・`sw.js`・`tests/`・`README.md`・`docs/improvement/`
- **テスト結果**：`node tests/run.mjs`，ブラウザテスト5本に合格。よくあるまちがい17通りは，すべてテストで見つかる
- **未解決事項**：DB-01-001（結合）はまだつながっていない。新しい2問とシミュレーターの説明文は，人による確認がまだ
- **次の作業**：[ロードマップ](09-roadmap.md) の段4（ネットワーク）

## 2026-12-27（2）問題・テスト・表示

- **対象領域**：記述問題，コード問題，パイプライン，計算量の実測（P0・P1・P3・P5）
- **ブランチ**：`fix/content-and-pipeline`（`fix/exec-correctness` の上に作成）
- **発見した問題**：条件不足と証明の抜け23問，テストで見つからないまちがい，入力の制約が足りない36問，停止の二重計上，誤差の大きい当てはめの断定 → [3](03-problems-audit.md)・[5](05-visualization-audit.md)・[6](06-simulator-audit.md)・[7](07-tests-audit.md)
- **改善内容**：上を修正。テスト12件と，パイプラインと当てはめの検査を追加。監査資料を作成
- **変更ファイル**：`new/`・`content/`・`data/`（生成），`js/sim/cpu.js`・`js/code/complexity.js`・`js/code/pages.js`・`tools/build_code.mjs`・`tests/sim.test.mjs`・`sw.js`・`README.md`・`docs/improvement/`
- **テスト結果**：`node tests/run.mjs` 32項目，ブラウザテスト5本，変異テスト（144 / 150，残りは答えが変わらない書きかえ），`validate_new.py`（既存の問題と同じという指摘だけ）
- **未解決事項**：[8](08-candidates.md) の「未」
- **次の作業**：[ロードマップ](09-roadmap.md) の段3

## 2026-12-27（1）実行系の正確さと安全性

- **対象領域**：内蔵の C/C++ 実行系，Python の実行（P0）
- **ブランチ**：`fix/exec-correctness`（[プルリクエスト](https://github.com/kurowasan3/TURINGA/pull/1)）
- **発見した問題・改善内容**：[4](04-execution-audit.md)
- **変更ファイル**：`js/code/cparse.js`・`js/code/cruntime.js`・`js/code/engine.js`・`tests/`・`sw.js`・`README.md`
- **テスト結果**：単体テストと，ブラウザテスト5本に合格
- **未解決事項**：[4](04-execution-audit.md) の「残っている限界」

# 人による確認が必要なこと

AI の検証や自動テストでは代わりにならないもの。確認したら，日付と確認した人を書く。

| 内容 | 状態 |
|---|---|
| 記述問題97問の正しさ。とくに，今回直した23問（一覧は [3](03-problems-audit.md)） | 未確認 |
| 新しいコード問題 C-044・C-045 と，シミュレーター「トランザクションの順序」の説明文 | 未確認 |
| 解法カード18枚（`reviewed` はすべて false） | 未確認 |
| 問題の難しさと，想定時間が合っているか | 未確認 |
| 図解とシミュレーターの見やすさ（実機・読み上げ・色覚） | 未確認 |
| 教科書や規格との照合 | 未実施 |

# 続け方

自動で定期的に動く設定は**していない**。続けるときは，このファイルと [ロードマップ](09-roadmap.md) を読んで，次の段から始める。
