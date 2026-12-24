---
name: major-rotation
description: 系列の移行（次メジャーの開始、次メジャーの正式版化、旧系列の終了）。系列定義・Renovate・CI・SECURITY.md・文書・GitHubの設定をまとめて切り替える
when_to_use: 系列移行のIssue（rotation・end of support）を渡されたとき、またはユーザーが次メジャーの開始を指示したとき
disable-model-invocation: true
---

系列の定義は`.github/release-lines.json`に従う。この手順では、まずこのファイルを変更し、`release-automation lines-check`が報告する不一致を修正していく。

リポジトリ外への書き込み（ブランチの作成・ロック、Ruleset、Environment、dist-tag、IssueのClose）は、対象と内容を示してユーザーの承認を得てから行う。

現在の系列は、`dev`（現行v3。プレリリースだけ。`distTag: latest`）と`v1`（旧。不具合修正のみ。`distTag: legacy-v1`）である。`v2`は正式版がなく、系列ではない（ブランチはロックして残している）。

# 1. どの移行かを決める

| 契機                                                      | 移行                    |
| --------------------------------------------------------- | ----------------------- |
| ユーザーが次メジャーの開始を指示した                      | A. 次メジャーの開始     |
| ユーザーが次メジャーの正式版化を指示した                  | B. 次メジャーの正式版化 |
| rotation Issue（`Rotate the release lines after vX.0.0`） | C. 正式版の公開後の整理 |
| end of support Issue（`End of support for vN on ...`）    | D. 旧系列の終了         |

次の2点を1つずつ確認する：対象のメジャー番号、移行の種類。

# 2. 移行ごとの変更

## A. 次メジャーの開始

前提：`dev`が正式版である（`release-automation classify`で現行系列が`[stable]`）。プレリリース中（現在のv3）なら、開始できないことをユーザーに伝えて停止する。

1. `dev`の先頭から`v<次>`ブランチを作成する
2. 系列定義に`{ "branch": "v<次>", "role": "next" }`を追加する
3. 手順3の一覧を修正する
4. `v<次>`にRulesetを作成し、承認を求めるRulesetの`approvals`の対象に`v<次>`を追加する（オーケストレーションの`/repo-setup`の「次メジャー系列のブランチ」）。`approvals`の対象にないブランチのPRは、Approveがなくてもマージできてしまう
5. 最初のRelease PRは、`v<次>`の`package.json`／`lerna.json`を`<次>.0.0-alpha.0`にしたPRの後、手動起動で作成する

`v<次>`の公開にも、`dev`と同じ`publish.yml`（アドオンのビルドとsmoke）が必要である。`v<次>`の`publish.yml`には、`dev`の`publish.yml`のコピーを置く。

## B. 次メジャーの正式版化（v3を正式版にするとき）

前提：現行系列がrcまで進んでいる。kamadoはv3が`dev`にあるので、`v3`ブランチは作成せず、次の順に進む。

1. `dev`のRelease PRを`promote=stable`で手動起動する（`npm-publish`スキル）。このRelease PRは、正式版になる旧系列（v1）の定期lock file maintenanceを停止するRenovateのルールを含む
2. 正式版の公開を確認する（`latest`が`3.0.0`になる）

次メジャーが`v<次>`ブランチにあるとき（Aを終えた後で、現行が正式版の場合）は、`v<次>`がrcまで進んでいることを前提に、次の順に進む。

1. 現行の最新の正式版タグから`v<現行>`ブランチを作成する：`git push origin v<現行の最新タグ>^{commit}:refs/heads/v<現行>`。Rulesetも作成し、`approvals`の対象に追加する（オーケストレーションの`/repo-setup`の「旧系列のブランチ」）
2. 系列定義を変更する：`dev`は現行のまま、`v<現行>`を`previous`として追加し、`v<次>`を外す
3. `v<次>`を`dev`にマージするPRを作成する（`dev`のバージョンが`<次>.0.0-rc.n`になる）。系列定義の変更も同じPRに入れる
4. 手順3の一覧を修正する。`v<現行>`には、旧系列に必要なファイルをそろえるPRを別に作成する（baseは`v<現行>`。オーケストレーションの`/repo-setup`の「系列のブランチに置くもの」）
5. マージ後、`Release PR`を`promote=stable`で手動起動する。このRelease PRは、正式版になる旧系列の定期lock file maintenanceを停止するRenovateのルールを含む
6. `v<次>`ブランチをロックする（削除しない）

## C. 正式版の公開後の整理

Issueに書かれた公開結果とlock file maintenanceの停止を確認し、次を行う。

1. 系列定義の旧系列に`successorStable`は書かない（`v<次>.0.0`のタグから判定できる）
2. `.github/release-lines.json`の`dev`の`distTag: latest`を外す（正式版の公開は、自動判定で`latest`になる）。`SECURITY.md`の「インストールするバージョン」の、v3のプレリリースを`latest`で配布するという記述も修正する
3. `SECURITY.md`の旧系列の行にサポート終了日を書く（`release-automation classify`が出力する日付）
4. npmのdist-tag：旧系列の次の公開で`v<旧>`が付くことを確認する（`distTag`で`legacy-v1`を固定している旧系列は、固定を外すか、その名前のままにするかをユーザーに確認する）。`latest`が新しいメジャーを指していることを確認する
5. 手順3の一覧のうち、未対応の箇所を修正する

## D. 旧系列の終了

**終了日より前に、終了の効力が生じるPRのマージと設定変更をしない**。PRの準備はしてよい。

終了日以降に、次を行う：

1. 系列定義から系列を外す
2. Renovateの`baseBranchPatterns`と旧系列のルールから外す
3. ワークフローの`branches:`から外す
4. `SECURITY.md`の行を「End of life」にする
5. ブランチをロックする（削除しない。タグも残す。オーケストレーションの`/repo-setup`の「系列でないブランチのロック」のRulesetの`include`に追加する）
6. Rulesetの`approvals`の対象と、Environmentの`release`のDeployment branchesから外す
7. その系列の`release-blocker`のIssueと、脆弱性の監査のIssue（`Vulnerable dependencies on v<旧>`）を、終了したことを書いてCloseする

# 3. 系列名を書いている場所

- `.github/release-lines.json`（`dev`のファイルのコピーが`v1`にも必要。`publishCommand`は`dev`にだけ書く）
- `.github/renovate.json`（`baseBranchPatterns`、旧系列のルール）
- `.github/workflows/*.yml`の`branches:`（`test.yml`、`rust.yml`、`full-ci.yml`、`verify-release-pr.yml`、`publish.yml`）
- `SECURITY.md`
- CLAUDE.mdと、スキル（`git`・`impl`・`pr`・`merged`・`npm-publish`）に書いたブランチ名
- GitHubのRuleset（ブランチごとのものと、`approvals`の対象）とEnvironmentのDeployment branches
- GitHubのIssueのラベル`v<番号>`（次メジャーの開始で作成し、系列の状態が変わるたびに説明と色を直す。終了した系列のラベルは消さない。`/repo-setup`のreferences/labels.md）

`release-automation lines-check`は、最初の4つを、そのブランチにあるファイルで検査する。旧系列にも同じファイルがあるので、それぞれのブランチで修正する。`branches:`に足りない系列を検出するのは`test.yml`だけなので、ほかのワークフローと残りの場所は目視で確認する。

# 4. 検証

- [ ] `release-automation classify`がエラー0件で、系列が意図どおり
- [ ] `release-automation lines-check`がエラー0件
- [ ] 各系列のブランチへのPRで`ci-ok`・`full-ci-ok`が実行される
- [ ] Nightlyの次の実行で、全系列のFull CIが起動するか再利用される
- [ ] Renovateの次の実行で、Dependency Dashboardの対象ブランチが系列と一致する

すべて満たされるまでIssueをCloseしない。
