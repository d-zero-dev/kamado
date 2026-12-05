---
name: npm-publish
description: リリース（Release PR の確認とマージ、昇格の指示、公開の監視と検証、失敗時の復旧）
when_to_use: ユーザーが「リリースして」「publish して」「Release PR を見て」「/npm-publish」と指示した場合
disable-model-invocation: true
---

# 仕組み

- 利用者に影響する変更が3日たつと、`Release PR` ワークフローが系列ごとに Release PR を作る。手動起動なら待たずに作れる
- Release PR をマージすると `Publish` ワークフローが公開し、npm の版と dist-tag を確かめ、現行系列なら `main` を `dev` に反映する
- このリポジトリのレビュー方式は共同開発。Approve と Full CI の後に自動でマージされる。必要な Approve は、公開ブランチ `main` への Release PR が2件（旧系列 `v1` は1件）
- 系列：`dev`（現行 v3。プレリリースだけ。`latest` で公開する。`main` から公開）、`v1`（旧。不具合修正のみ。`legacy-v1` で公開）。定義の正は `.github/release-lines.json`
- 公開パッケージ：`kamado`（`packages/kamado`。**無スコープ**なので、`npm view` 等のコマンド例にスコープを付けない）、`@kamado-io/oxlint`（`packages/@kamado-io/oxlint`。`kamado/jsx` 向けの oxlint の規則。スコープ付き）。`lerna.json` の `forcePublish` で、2つとも同じ版で上がる
- **公開は取り消せない**。マージ・手動起動・再実行の前に、対象と内容を示してユーザーの確認を取る
- タグの作成、`npm publish`、`main` や系列のブランチへの直接の push はしない。すべてワークフローが行う

# v3 の公開の流れ

v3 は、ネイティブアドオン（Rust の `kd_napi`）をプラットフォームごとにビルドし、`kamado` に全プラットフォーム分（`native/<os>-<arch>/kd_napi.node`）を同梱して公開する（`docs/v3/RFC.md` §18）。`publish.yml` は、`main` への push（Release PR のマージ）で始まり、次の順に進む。どこかで失敗したら、次へ進まない。

1. `addon`：4 プラットフォーム（darwin-arm64、darwin-x64、linux-x64、linux-arm64）の実機で、Cargo の版をリリースの版に揃えて（`scripts/sync-cargo-version.mjs`。Release PR は Cargo の版を変えない。コミットしない）、アドオンをビルドし、読み込みを確認する
2. `package`：集めて `native/` に置き、`yarn build` と `yarn pack` で tarball を作る。`@kamado-io/oxlint` も pack し、展開して読み込めることを確認する
3. `smoke`：`kamado` の tarball を 5 つの実機で展開し、同梱のアドオンが読み込めることを確認する（`scripts/check-package-addon.mjs`）
4. `publish`：`release-automation publish` が、Release PR を確かめ、マージコミットにタグを付け（Publish App）、`scripts/publish-tarballs.mjs`（`.github/release-lines.json` の `publishCommand`）で、確認した tarball そのものを `@kamado-io/oxlint`、`kamado` の順に公開し（OIDC、provenance）、版と dist-tag を確かめ、`main` を `dev` に反映する。**`push` のときだけ**。手で起動（`workflow_dispatch`）したときは 3 までの予行になる

タグは、ビルドと smoke が成功したあとに作られる。dist-tag は `release-automation` が決める（`release-lines.json` の `distTag`）。

v2 のリリースは `v2` ブランチで行う（Release PR の対象ではない。公開済みの v2 は npm に残る）。

# 1. 状況の確認

```bash
gh pr list --repo d-zero-dev/kamado --label release --state open
gh run list --repo d-zero-dev/kamado --workflow release-pr.yml --limit 3
gh issue list --repo d-zero-dev/kamado --label release-blocker --state open
```

- Release PR がなければ、直近の `Release PR` 実行のジョブサマリーで系列ごとの判断（`reason`）を確かめ、ユーザーに伝える
- `release-blocker` Issue があれば、その系列の新しい Release PR は作られない。Nightly の失敗を直して再実行するのが先

# 2. Release PR を作る（待たずに出す場合）

ユーザーに系列と昇格の有無を確認してから、手動起動する。

```bash
gh workflow run release-pr.yml --repo d-zero-dev/kamado -f line=<branch> -f promote=none
```

- 昇格（alpha→beta、beta→rc、rc→正式版）は `promote` に `beta`・`rc`・`stable` を指定する。ユーザーが明示したときだけ
- v3 の正式版は、`dev` の Release PR を `promote=stable` で作る。その前に、`major-rotation` スキルを確認する
- 最初の Release PR を、`main` の完全な Ruleset より前に作ると、`Release PR` ワークフローが auto-merge の有効化で赤になる（PR は作られている）。Ruleset を作ってから、もう一度手動起動する

# 3. Release PR の確認

```bash
gh pr view <number> --repo d-zero-dev/kamado
gh pr diff <number> --repo d-zero-dev/kamado
gh pr checks <number> --repo d-zero-dev/kamado
```

ユーザーに示すもの：バージョン、変更履歴、利用者に影響する変更の一覧、`full-ci-ok` と `release-pr-verified` の結果。

- Release PR には push しない
- 利用者に届く変更（`feat`・`fix`、公開パッケージの `dependencies` の変更）が変われば、未承認の Release PR は自動で作り直される。CI の設定や lint の設定など、利用者に届かない変更だけでは作り直されない。作り直したいときは、その Release PR を閉じて、手動起動する
- 承認済み（1件でも Approve がある）Release PR は凍結されている。後続の変更は次の Release PR に入る

あわせて、前回タグ以降の破壊的変更マーカーと、振る舞いの変更の段落を集めて、リリース内容として示す。

```bash
git log <last-tag>..<Release PR のベース> --format=%s | grep -E '^[a-z]+(\([^)]*\))?!:'
git log <last-tag>..<Release PR のベース> --format=%B | grep -iE '^(\* +)?BREAKING[ -]CHANGE:'
git log <last-tag>..<Release PR のベース> --grep='^Behavior change'
```

- マーカー付きコミットが 1 つでもあれば、Release PR のバージョンが変わる。`X.0.0-alpha.n`（v3 の alpha はここ）ではプレリリース番号が進むだけだが、安定版（`1.0.0` 以降）とマイナー / パッチのプレリリースではメジャーに跳ねる（段階ごとの効果と、付けてよい条件は `git` スキルの「破壊的変更と振る舞いの変更」）
- 想定しないバージョンになっていたら、マージせず、ユーザーに示して判断を仰ぐ（Release PR には push しない。誤って付いたマーカーなら、`dev` の履歴は変えられないので、ユーザーの判断で扱いを決める）

# 4. マージ

共同開発：人間が必要な数（`main` への Release PR は2件）Approve すれば、Full CI の後に自動でマージされる。1人目の Approve で凍結される。エージェントは Approve もマージもしない。

マージの前に、次を確かめる。

- `.yarnrc.yml` の `npmMinimalAgeGate` を外していない（自社パッケージの依存取り込みで一時的に外した場合の復元忘れは、サプライチェーン保護が効かなくなる）
- `kamado` と `@kamado-io/oxlint` の npm の Trusted Publisher が、`publish.yml` と Environment `release` で登録されている（最初のリリースの前に）

# 5. 公開の監視と検証

`publish.yml` は、4プラットフォームのビルドと5実機の smoke があるので、時間がかかる。バックグラウンドで完了を待つ。

```bash
gh run list --repo d-zero-dev/kamado --workflow publish.yml --limit 1
gh run watch <run-id> --repo d-zero-dev/kamado --exit-status
```

完了後、**公開した全パッケージ**の版と dist-tag を確かめる。

```bash
npm view kamado dist-tags
npm view @kamado-io/oxlint dist-tags
npm view kamado@<version> dist.attestations.provenance.predicateType
npm view @kamado-io/oxlint@<version> dist.attestations.provenance.predicateType
gh api repos/d-zero-dev/kamado/git/ref/tags/v<version>
```

- 現行系列（v3）では、`latest` が動く（`distTag: latest`）。正式版の後は、`release-lines.json` の `distTag` を外す（`major-rotation`）
- 公開の証明（provenance）は `https://slsa.dev/provenance/v1`
- 公開された tarball に 4 プラットフォーム分の `native/<os>-<arch>/kd_napi.node` が入っていることも確かめる：`npm pack kamado@<version>` を一時ディレクトリで展開し、`node scripts/check-package-addon.mjs <展開先>/package`
- 現行系列では、`dev` に反映されたことも確かめる（`gh api repos/d-zero-dev/kamado/compare/dev...main --jq .ahead_by` が `0`）

**ここが success の判定点**。npm 上の状態を確認するまで、リリース完了と判断しない。

# 6. 失敗したとき

| 段階                                              | 対処                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `addon`・`package`・`smoke` の失敗                | 公開もタグ付けもされていない。ログを示してユーザーに原因を伝える。一時的な失敗（runner の確保、ネットワーク）なら `gh run rerun <run-id> --failed`。コードの不具合なら、再実行は同じコミットで動くので直らない。修正を `dev` に入れ、新しい Release PR で出す（公開が未完了の間は、新しい Release PR は作られない。ユーザーに相談する） |
| 検証（`was not generated by the Release App` 等） | 公開されていない。Release PR を作り直す                                                                                                                                                                                                                                                                                                 |
| 未公開のパッケージ（`was never published`）       | ユーザーにプレースホルダー版の手動公開と Trusted Publisher の設定を依頼し（`docs/v3/development.md`）、`Publish` を再実行する                                                                                                                                                                                                           |
| 公開（3回の再試行後も失敗）                       | 原因（npm の障害、認証、sigstore の一時的な 409 等）を調べてユーザーに示す。直ったら `gh run rerun <run-id> --failed`。`scripts/publish-tarballs.mjs` は、`@kamado-io/oxlint` を先に公開し、npm にある版は飛ばすので、再実行で足りないものだけが公開される（`kamado` が出ずに、oxlint だけが先に出ても害はない）                        |
| 公開が `E404` で失敗する（登録は正しく見える）    | Trusted Publisher の登録が、レジストリの内部で効いていない可能性がある。ユーザーに、登録の入れ直し（`npm trust revoke` → `npm trust github`）を依頼する                                                                                                                                                                                 |
| `dev` への反映（競合・`ci-ok` の失敗）            | 原因を直して `Publish` を再実行する。`dev` へ手で push しない                                                                                                                                                                                                                                                                           |

- publish の前に確認したいとき：`gh workflow run publish.yml --repo d-zero-dev/kamado --ref <branch>` で予行ができる（`publish` ジョブは動かない）
- 誤ったバージョンを公開した：unpublish は原則不可。`npm deprecate <package>@<version> "<理由>"` で非推奨化し、修正版を新バージョンとして Release PR で出す。この判断は必ずユーザーに確認を取る
- 恒久的に公開できないバージョンは、ユーザーの明示の指示があれば欠番にできる。その場合も、次のバージョンは Release PR で出す
