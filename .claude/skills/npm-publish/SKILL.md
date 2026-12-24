---
name: npm-publish
description: リリース（Release PRの確認とマージ、昇格の指示、公開の監視と検証、失敗時の復旧）
when_to_use: ユーザーが「リリースして」「publishして」「Release PRを見て」「/npm-publish」と指示した場合
disable-model-invocation: true
---

# 仕組み

- 利用者に影響する変更が3日たつと、`Release PR`ワークフローが系列ごとにRelease PRを作成する。手動起動なら待たずに作成できる
- Release PRをマージすると`Publish`ワークフローが公開し、npmのバージョンとdist-tagを確認し、現行系列なら`main`を`dev`に反映する
- このリポジトリのコードオーナーは2人なので、人間のApproveが1件付くと、Full CIの後に自動でマージされる。`main`へのRelease PRも、旧系列`v1`へのRelease PRも同じである
- 系列：`dev`（現行v3。プレリリースだけ。`latest`で公開する。`main`から公開）、`v1`（旧。不具合修正のみ。`legacy-v1`で公開）。定義は`.github/release-lines.json`に従う
- 公開パッケージ：`kamado`（`packages/kamado`。**無スコープ**なので、`npm view`等のコマンド例にスコープを付けない）、`@kamado-io/oxlint`（`packages/@kamado-io/oxlint`。`kamado/jsx`向けのoxlintのルール。スコープ付き）。`lerna.json`の`forcePublish`で、2つとも同じバージョンに上がる。`v1`では`kamado`と`@kamado-io/`の`page-compiler`・`pug-compiler`・`script-compiler`・`style-compiler`の5つで、変更のあったパッケージだけのバージョンが上がる
- **公開は取り消せない**。マージ・手動起動・再実行の前に、対象と内容を示してユーザーの確認を得る
- タグの作成、`lerna version`、`npm publish`、`main`や系列のブランチへの直接のpushを、手動で実行しない。すべてワークフローが行う

# v3の公開の流れ

v3では、ネイティブアドオン（Rustの`kd_napi`）をプラットフォームごとにビルドし、`kamado`に全プラットフォームのアドオン（`native/<os>-<arch>/kd_napi.node`）を同梱して公開する（`docs/v3/RFC.md` §18）。`publish.yml`は、`main`へのpush（Release PRのマージ）で開始し、次の順に進む。途中で失敗すると、次の段階へは進まない。

1. `addon`：4プラットフォーム（darwin-arm64、darwin-x64、linux-x64、linux-arm64）の実機で、Cargoのバージョンをリリースのバージョンに揃えて（`scripts/sync-cargo-version.mjs`）アドオンをビルドし、読み込みを確認する。Release PRはCargoのバージョンを変更しない。ここで揃えたバージョンもコミットしない
2. `package`：アドオンを集めて`native/`に置き、`yarn build`と`yarn pack`でtarballを作成する。`@kamado-io/oxlint`もpackし、展開して読み込めることを確認する
3. `smoke`：`kamado`のtarballを5つの実機で展開し、同梱のアドオンが読み込めることを確認する（`scripts/check-package-addon.mjs`）
4. `publish`：`release-automation publish`が、Release PRを検証し、マージコミットにタグを付ける（Publish App）。続けて`scripts/publish-tarballs.mjs`（`.github/release-lines.json`の`publishCommand`）で、確認したものと同じtarballを`@kamado-io/oxlint`、`kamado`の順に公開し（OIDC、provenance）、バージョンとdist-tagを確認し、`main`を`dev`に反映する。**`push`のときだけ**実行される。手動で起動（`workflow_dispatch`）したときは、3までを予行として実行する

タグは、ビルドとsmokeが成功したあとに作成される。dist-tagは`release-automation`が決定する（`release-lines.json`の`distTag`）。

`v1`のRelease PRは、`v1`の`publish.yml`が`v1`へのpushで開始して公開する。アドオンがないので、`yarn build`のあとに`release-automation publish`がタグ付けと公開を行う。`dev`には反映しない。

v2は、正式版を公開せずに終了した。`v2`ブランチはロックしてあり、公開済みのプレリリースはnpmに残る。

# 1. 状況の確認

```bash
gh pr list --repo d-zero-dev/kamado --label release --state open
gh run list --repo d-zero-dev/kamado --workflow release-pr.yml --limit 3
gh issue list --repo d-zero-dev/kamado --label release-blocker --state open
```

- Release PRがなければ、直近の`Release PR`実行のジョブサマリーで系列ごとの判断（`reason`）を確認し、ユーザーに伝える
- `release-blocker` Issueがあれば、その系列の新しいRelease PRは作成されない。先にNightlyの失敗を修正して再実行する

# 2. Release PRの作成（待たずに作成する場合）

ユーザーに系列と昇格の有無を確認してから、手動起動する。

```bash
gh workflow run release-pr.yml --repo d-zero-dev/kamado -f line=<branch> -f promote=none
```

- `<branch>`は`dev`（現行系列）か`v1`（旧系列）
- 昇格（alpha→beta、beta→rc、rc→正式版）は`promote`に`beta`・`rc`・`stable`を指定する。指定するのは、ユーザーが明示したときだけである。途中の段階を飛ばせる（alpha→正式版など）。戻ることと、同じ段階への昇格はできない
- v3の正式版は、`dev`のRelease PRを`promote=stable`で作成する。その前に、`major-rotation`スキルを確認する
- 最初のRelease PRを、`main`の完全なRulesetより前に作成すると、`Release PR`ワークフローがauto-mergeの有効化で失敗する（PRは作成されている）。Rulesetを作成してから、もう一度手動起動する

# 3. Release PRの確認

```bash
gh pr view <number> --repo d-zero-dev/kamado
gh pr diff <number> --repo d-zero-dev/kamado
gh pr checks <number> --repo d-zero-dev/kamado
```

ユーザーに次の内容を提示する：バージョン、変更履歴、利用者に影響する変更の一覧、`full-ci-ok`と`release-pr-verified`の結果。

- Release PRにはpushしない。内容を変えたいときは、系列のブランチに修正を入れる
- 利用者に影響する変更（`feat`・`fix`、公開パッケージの`dependencies`の変更）か、`@d-zero/release-automation`のバージョンが変われば、未承認のRelease PRは自動で再作成される。CIの設定やlintの設定など、利用者に影響しない変更だけでは再作成されない（判断は`up-to-date`）。再作成したいときは、そのRelease PRを閉じて、手動起動する
- 承認済み（1件でもApproveがある）Release PRは凍結されている。後続の変更は次のRelease PRに入る

あわせて、前回タグ以降の破壊的変更マーカーと、振る舞いの変更の段落を集めて、リリース内容として提示する。

```bash
git log <last-tag>..<Release PR のベース> --format=%s | grep -E '^[a-z]+(\([^)]*\))?!:'
git log <last-tag>..<Release PR のベース> --format=%B | grep -iE '^(\* +)?BREAKING[ -]CHANGE:'
git log <last-tag>..<Release PR のベース> --grep='^Behavior change'
```

- マーカー付きコミットの効果は、系列の現在のバージョンで決まる。プレリリース（v3のalphaはここ）ではプレリリース番号が進むだけである。安定版（`1.0.0`以降）では、PRのCI（`commit-check`）が失敗する。それでもコミットが入っていると、次のバージョンが系列のメジャーを超えるので、Release PRは作成されない（段階ごとの効果と、付けてよい条件は`git`スキルの「破壊的変更と振る舞いの変更」）
- 想定しないバージョンになっていたら、Approveを依頼せず、ユーザーに提示して判断を求める（Release PRにはpushしない。誤って付いたマーカーなら、`dev`の履歴は変更できないので、扱いはユーザーの判断に従う）

# 4. マージ

人間のApproveが1件付くと、Release PRは凍結され、Full CIの後に自動でマージされる。エージェントはApproveもマージもしない。

Approveを依頼する前に、次を確認する（Approveが付くと、そのまま公開まで進む）。

- `.yarnrc.yml`の`npmMinimalAgeGate`を外していない（自社パッケージの依存取り込みで一時的に外したまま復元を忘れると、サプライチェーン保護が機能しなくなる）
- `kamado`と`@kamado-io/oxlint`のnpmのTrusted Publisherが、`publish.yml`とEnvironment `release`で登録されている（最初のリリースの前に）

# 5. 公開の監視と検証

`publish.yml`は、4プラットフォームのビルドと5実機のsmokeを実行するので時間がかかる。バックグラウンドで完了を待つ。

```bash
gh run list --repo d-zero-dev/kamado --workflow publish.yml --limit 1
gh run watch <run-id> --repo d-zero-dev/kamado --exit-status
```

完了後、**公開した全パッケージ**のバージョンとdist-tagを確認する。

```bash
npm view kamado dist-tags
npm view @kamado-io/oxlint dist-tags
npm view kamado@<version> dist.attestations.provenance.predicateType
npm view @kamado-io/oxlint@<version> dist.attestations.provenance.predicateType
gh api repos/d-zero-dev/kamado/git/ref/tags/v<version>
```

- 現行系列（v3）では、`latest`が新しいバージョンを指す（`distTag: latest`）。正式版の後は、`release-lines.json`の`distTag`を外す（`major-rotation`）
- 旧系列（`v1`）では、Release PRがバージョンを変えたパッケージの`legacy-v1`が、新しいバージョンを指す。`latest`は変わらない
- 公開の証明（provenance）は`https://slsa.dev/provenance/v1`
- v3では、公開されたtarballに4プラットフォーム分の`native/<os>-<arch>/kd_napi.node`が入っていることも確認する：`npm pack kamado@<version>`を一時ディレクトリで展開し、`node scripts/check-package-addon.mjs <展開先>/package`
- 現行系列では、`dev`に反映されたことも確認する（`gh api repos/d-zero-dev/kamado/compare/dev...main --jq .ahead_by`が`0`）

**この確認をもって公開の成功と判定する**。npm上の状態を確認するまで、リリース完了と判断しない。

# 6. 失敗したとき

| 段階                                                     | 対処                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `addon`・`package`・`smoke`の失敗                        | 公開もタグ付けもされていない。ログを提示してユーザーに原因を伝える。一時的な失敗（runnerの確保、ネットワーク）なら`gh run rerun <run-id> --failed`。コードの不具合なら、再実行しても同じコミットが対象になるので解消しない。修正を`dev`に入れ、新しいRelease PRで公開する。ただし、公開が未完了の間は新しいRelease PRが作成されないので、ユーザーに相談する |
| 検証（`was not generated by the Release App`等）         | 公開されていない。Release PRを再作成する                                                                                                                                                                                                                                                                                                                    |
| 未公開のパッケージ（`was never published`）              | ユーザーにプレースホルダーのバージョンの手動公開とTrusted Publisherの設定を依頼し（`docs/v3/development.md`）、`Publish`を再実行する                                                                                                                                                                                                                        |
| 公開（3回試しても失敗）                                  | 原因（npmの障害、認証、sigstoreの一時的な409等）を調査してユーザーに提示する。解消したら`gh run rerun <run-id> --failed`。`scripts/publish-tarballs.mjs`は、`@kamado-io/oxlint`を先に公開し、npmにあるバージョンはスキップするので、再実行で不足しているパッケージだけが公開される（`kamado`が公開されず、oxlintだけが先に公開されても害はない）            |
| 公開が`E404`で失敗する（登録は正しく見える）             | Trusted Publisherの登録が、レジストリの内部で有効になっていない可能性がある。ユーザーに、再登録（`npm trust revoke` → `npm trust github`）を依頼する                                                                                                                                                                                                        |
| `dev`への反映（競合・`ci-ok`の失敗）                     | 原因を修正して`Publish`を再実行する。`dev`へ手動でpushしない                                                                                                                                                                                                                                                                                                |
| Release PRの`test`・`full`が、整形の検査かtextlintで失敗 | 生成したファイル（`CHANGELOG.md`。メジャーの最初の正式版では`.github/renovate.json`も）が検査の対象に入っている。対象外にする設定（`.oxfmtrc.json`の`ignorePatterns`、`.textlintignore`）を確認し、修正を系列のブランチに入れてから、Release PRを再作成する                                                                                                 |

- publishの前に確認したいとき：`gh workflow run publish.yml --repo d-zero-dev/kamado --ref <branch>`で予行ができる（`publish`ジョブは実行されない）
- 誤ったバージョンを公開したとき：unpublishは原則不可。`npm deprecate <package>@<version> "<理由>"`で非推奨化し、修正版を新しいバージョンとしてRelease PRで公開する。この判断は必ずユーザーに確認する
- 恒久的に公開できないバージョンは、ユーザーの明示的な指示があれば欠番にできる。その場合も、次のバージョンはRelease PRで公開する
