# 11. 公開資料との照合

2026-12-29 に，[人が確かめるものの一覧](10-review-list.md) の段1（外の知識に頼った説明）の13件を，AI（Claude）が公開資料と照らした。**人による確認ではない。**

はっきりした誤りは見つからなかった。4件は，条件や時点の書き方を直した。

## 根拠の強さ

| 印 | 意味 |
|---|---|
| 本文 | 原論文・規格・講義資料などの，該当する部分の本文を読んだ |
| 抜粋 | 百科事典の本文か，検索結果に出た抜粋で確かめた。根拠はやや弱い |
| 計算 | すべての場合を計算して確かめた |

## 直した4件

| 問題 | 根拠 | 分かったこと | 直したこと |
|---|---|---|---|
| C-064 | 本文・抜粋 | 離散対数には，量子計算機なら多項式時間の方法がある（[Wikipedia](https://en.wikipedia.org/wiki/Discrete_logarithm)）。鍵の長さは C-042 と同じ | 「量子計算機を使わずに」「多項式時間で」を足した。鍵の長さに時点と，移行が進んでいることを書いた |
| C-042 | 本文 | 112ビット以上の強さの RSA・有限体と楕円曲線の鍵共有は，2030年より後に非推奨，2035年より後に使用不可（[NIST IR 8547](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf)，2026年10月）。新しい用途では OAEP への対応が必須（[RFC 8017](https://www.rfc-editor.org/rfc/rfc8017) 7節） | 時点と，移行が進んでいることを書いた |
| CR-01-001 | 抜粋 | 大きな数を多項式時間で素因数分解する，量子計算機でない方法は知られていない。無いという証明もない（[Wikipedia](https://en.wikipedia.org/wiki/Integer_factorization)） | 「速く」を「多項式時間で」にした |
| CR-02-002 | 本文 | bcrypt は，Argon2 も scrypt も使えない古い仕組みに限る（[OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)） | 例を「Argon2id，scrypt など」にした |

## 合っていた9件（変えていない）

| 項目 | 根拠 | 資料 |
|---|---|---|
| C-054 おつりの上限 | 本文 | [Kozen・Zaks（1994年）](https://compbio.fmph.uniba.sk/vyuka/vkti1/old/2019/handouts/Kozen1994.pdf) の定理2.2。最小の反例 $x$ は $c_3+1<x<c_{k-1}+c_k$ |
| C-065 分離定理 | 本文 | [KTH の講義資料](https://people.kth.se/~skoglund/edu/infotheory/slides/lec4.pdf)。情報源にも，定常でエルゴード的という条件がある |
| C-044 直列化可能性の判定 | 本文・抜粋 | [Papadimitriou（1979年）](https://www.cs.purdue.edu/homes/bb/cs542-16Spr/SCDU-Papa-79.pdf) の定理1は，直列化可能性の判定が NP 完全であること。「ビュー直列化可能性」の名前での記述は，[Wikipedia](https://en.wikipedia.org/wiki/Database_transaction_schedule)（出典なし）と検索結果の抜粋で見ただけ |
| 注記 C-020 → DS-04-001 | 本文 | [プリンストン大の講義資料](https://www.cs.princeton.edu/~wayne/kleinberg-tardos/pdf/UnionFind.pdf) 37ページ。要素を作る操作も入れた $m\ge n$ 回の操作で $O(m\log n)$ |
| C-053 切手 | 抜粋 | [Wikipedia](https://en.wikipedia.org/wiki/Coin_problem)。3種類には[場合分けで計算する公式](https://arxiv.org/pdf/2203.11457)があるが，2種類のときのような簡単な式は知られていない |
| C-057 次数の列 | 抜粋 | [MathWorld](https://mathworld.wolfram.com/Erdos-GallaiTheorem.html) |
| C-060 機械の能力 | 抜粋 | [Wikipedia](https://en.wikipedia.org/wiki/Counter_machine)。値に上限のないカウンタが2つあれば，チューリング機械のまねができる |
| IT-01-001 符号化定理 | 抜粋 | [スタンフォード大](https://web.stanford.edu/class/engr76/lectures/lecture3_notes.pdf)（下限）と[ニューヨーク大](https://cs.nyu.edu/home/people/in_memoriam/roweis/csc310-2005/notes/lec5x.pdf)（まとめるほど近づく）の講義資料 |
| LC-01-002 XOR と NAND | 計算 | 3個以下の2入力 NAND の回路をすべて調べ，XOR は作れなかった。4個では作れた。定数0・1を使ってもよいときも同じ |

## 変わるかもしれないこと

2026-12-29 の時点で，次のことが動いている。C-064・C-042・CR-01-001 は，ときどき見直す。

- [Anthropic](https://www.anthropic.com/news/joint-statement-cryptography) と [OpenAI](https://openai.com/index/joint-statement-recent-advances-cryptography/) が，2026-12-05 に暗号の弱点を見つけたと発表した。方式の名前は明かされておらず，RSA や離散対数を使う方式に及ぶかは分からない
- [NIST](https://www.nist.gov/pqc/nist-statement-implications-recent-research-cryptographic-security) は 2026-12-03 に，移行の期限を早めた予定を近く出すと述べた。上の2030年・2035年は変わりうる
- Google が2026年11月に，素因数分解の手間についての新しい証明を主張した（[解説記事](https://postquantum.com/security-pqc/cogentic-factoring-proof/)）。独立した検証は見つからなかった。多項式時間の方法ではない
