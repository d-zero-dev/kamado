# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 概要

kamadoはオンデマンド静的サイトジェネレータ（v3）である。コアはRust（標準ライブラリのみ）で書き、Node側には薄い層（CLI、`build()`/`start()`/`pages()`/`ui()`/`sync()`、JSXのレンダリングワーカー、開発サーバー、esbuildの呼び出し、ネイティブアドオンの読み込み）だけを置く。npmパッケージは`kamado`と、`kamado/jsx`向けのoxlintのルール`@kamado-io/oxlint`の2つである（Lernaはバージョンの管理とpublishのために残している）。v2（`@kamado-io/*-compiler`を含む）は、正式版を公開せずに終了した。`v2`ブランチはロックして残してあり、このブランチにはない。

## プロジェクト構成

作業前に以下のファイルを確認し、プロジェクトの状態を把握すること:

- `package.json`: scripts、devDependencies、Volta（Node 26/Yarn 4）。ワークスペースは`packages/*`と`packages/@kamado-io/*`
- `lerna.json`: バージョン（このファイルの値が基準。リリースのたびに変わるのでここには書かない）とpublishの設定。`packages/*`と`packages/@kamado-io/*`
- `Cargo.toml`: Rustのワークスペース（`crates/*`）。外部クレートなし
- `crates/`: Rustのコア（`kd_*`）。各クレートの担当は`docs/v3/development.md`
- `packages/kamado/`: Node側のパッケージ（npm名`kamado`、bin `kamado`、`kamado/jsx`）。公開のパイプラインは`.github/workflows/publish.yml`（Release PRのマージで開始する。`docs/v3/RFC.md` §18）
- `packages/@kamado-io/oxlint/`: `kamado/jsx`のTSXを検査するoxlintのルール（npm名`@kamado-io/oxlint`）。`kamado`と同じバージョン・同じ`publish.yml`で公開する。テストと、新しいパッケージを最初に公開する手順は`docs/v3/development.md`
- `docs/v3/`: 仕様`RFC.md`、v2からの移行手順`MIGRATION.md`、開発手順`development.md`、設計判断の根拠`spike-results.md`
- `benchmarks/v3/`: 比較ハーネスとfixture生成器。`benchmarks/v2-baseline/`: v2の基準出力を生成する独立したプロジェクト（専用の`yarn.lock`がある）
- `scripts/`: テーブルとgoldenファイルの生成、差分テスト、`check-rust-no-external-crates.mjs`
- `README.md`、`MIGRATION.md`（v1 → v2。v2の記録）、`tsconfig.json`

## コマンド

Node:

- `yarn build`: Node側のビルド（`lerna run build`）
- `yarn dev`: `lerna run dev`
- `yarn test`: Vitestでテスト（テストとフックの制限は`vitest.config.ts`の10分。個別の制限は書かない）
- `yarn lint`: oxlint（型情報つき。先に`yarn build`が必要）/stylelint/markuplint/oxfmt/textlint/rustfmt/clippyを直列実行（修正あり）。CIは`yarn lint:check`（修正なし）。詳細は`docs/v3/development.md`の「lint」
- リリースはRelease PRで行う（`yarn release*`はない）。`Release PR`ワークフローが系列ごとにRelease PRを作成する。マージすると、`publish.yml`がCargoのバージョンをリリースのバージョンに揃え（この変更はコミットしない）、アドオンをビルドして公開する。手順は`.claude/skills/npm-publish/SKILL.md`、系列の移行は`.claude/skills/major-rotation/SKILL.md`

Rust（リポジトリルートから。`yarn install`を先に実行する。理由は`docs/v3/development.md`）:

- `cargo fmt --all`: 整形（CIは`--check`）
- `cargo clippy --locked --offline --all-targets -- -D warnings`
- `cargo test --locked --offline --workspace`
- `cargo build --locked --offline --release -p kd_napi`: Nodeから使うアドオンのビルド。`yarn build`のあとにCLIや`*.check.mjs`を実行する場合に必要

`yarn bench`はない。ビルドの比較と計測は`benchmarks/v3/`（手順は`docs/v3/development.md`）。

### コマンド制約

- **Node側はyarnのみ使用**: npm/pnpm/bun/denoによるコマンド実行は禁止。Rustの作業に限り`cargo`を使ってよい
- **パッケージディレクトリにcdしない**: 常にリポジトリルートから実行
- **ビルドは`yarn build`のみ**: `npx tsc`、`lerna run build --scope`等の個別指定は禁止（Rustは前述の`cargo`コマンドを使う）
- **git worktreeでのビルドは`NX_WORKSPACE_ROOT_PATH`が必須**: `NX_WORKSPACE_ROOT_PATH=<worktreeの絶対パス> yarn build`で実行する。リポジトリの中に作成したworktree（`.claude/worktrees/*`など）で`yarn build`だけを実行すると、Nxがメインのチェックアウトをルートと判定する。ビルドは成功と表示されるが、成果物はメイン側に書き込まれ、worktreeには生成されない
- **main / dev / v1ブランチでの作業・コミット禁止**: 作業開始前に`git branch --show-current`で現在のブランチを確認し、`main`/`dev`/`v1`にいる場合は`git switch -c <topic>`でトピックブランチを作ってから作業する
- **コマンドの連続実行禁止**: `&&`、`;`、改行でコマンドを連結しない。1回のBash呼び出しで1コマンドのみ実行する。連結されたコマンドはsettings.jsonのpermissions allow/denyでパターンマッチできず、毎回ユーザーの手動承認が必要になり効率が大幅に低下する

## クレート・パッケージの依存関係

- Rustの依存の向きは一方向で、`kd_napi`が最上位（`kd_napi` → `kd_core` → `kd_config` → `kd_site`/`kd_glob`/`kd_jsonc` …）。依存関係の表は`docs/v3/development.md`
- Nodeの`packages/kamado`はビルド済みのアドオン（`kd_napi`）を読み込む。ランタイム依存は`esbuild`と`hono`/`@hono/node-server`だけ

## 依存関係の追加

### Rust

- **外部クレートは追加しない**（標準ライブラリのみ）。サプライチェーンを増やさないための方針であり、`node scripts/check-rust-no-external-crates.mjs`がCIで検証する。ワークスペース内のクレート同士のpath依存は可
- 標準ライブラリで足りない処理は、そのクレートに自前で実装する（テーブルや、比較の基準にする出力であるoracleとの比較は`docs/v3/development.md`）

### npm

- ルートの`kamado-v2`（`npm:kamado@2.0.0-alpha.17`）は、v2の出力をoracleとして使うスクリプト（`kamado-v2/utils/dom`）のための別名であり、パッケージとしては使わない。バージョンを上げる場合や外す場合は`docs/v3/development.md`の「v2のoracle」を参照
- バージョンは固定で追加する（`yarn add foo@1.2.3`）。`^`/`~`を付けない（`.yarnrc.yml`の`defaultSemverRangePrefix: ''`で既定になっている）
- 追加したら`.github/renovate.json`の`packageRules`を確認する。そのパッケージが既存の`groupName`グループに入るべきか、新しいグループを作るべきかを判断する
  - `config:recommended`は`group:monorepos`を含むため、同一monorepoから公開されるパッケージ群は設定なしで自動的にまとめられる。手動で設定する必要はない
  - 手動の設定が必要なのは、ベンダーが異なり、Renovateが関連を推測できないパッケージの組み合わせである:
    - 本体と型定義のペア（`debug` + `@types/debug`）。DefinitelyTypedは別リポジトリで公開されるため自動グループ化されない
    - peer dependencyの関係にある別ベンダーのパッケージ（`hono` + `@hono/node-server`）
    - `resolutions`で固定しているパッケージと、それを利用するパッケージ
    - 自社の`@d-zero/*`パッケージ群（configsとruntimeで分ける）
    - `typescript` + `@d-zero/tsconfig`
  - グループ化の基準は「片方だけバージョンが上がった状態でビルドと型チェックが通るか」。通らないなら同じ`groupName`にまとめる
- グループ化を怠ると、Renovateが個別にPRを作成し、片方だけマージされた中間状態でCIが失敗する。結果として**両方のPRがマージできなくなる**
- グループ化の現状は`git branch -r --list 'origin/renovate/*'`で確認できる。`*-monorepo`サフィックスのブランチは`group:monorepos`による自動グループ

## ドキュメント原則

情報の役割は置き場所で決まる。コードにはHow、テストコードにはWhat、コミットログにはWhy、コードコメントにはWhy notを書く（Whyが必要なときはWhyも書く）。

- JSDocは公開API（export）のAPIユーザー向け文書とする: 実装を読まない利用者が、IDEのホバー表示で読む。そのため、WHAT/HOW/WHYを適切に書き、`@example`を必須とする
- 非公開APIのJSDocは必須にしない: ただし、複雑な内部モジュールの設計WHY/Why notはファイルレベルJSDocに書くことを推奨する
- **実装計画に依存する表現の禁止**: 実装計画を知らないと意味が分からない表現（Phase/Step番号、「本PR」「今回」「旧実装」「導入予定」）をJSDoc・テスト名・ドキュメントに書かない。現在の挙動と、意図的に設けていないもの（Why not）として、それだけで意味が通じるように書く。コードコメント・JSDoc・テスト名にissue/PR番号も書かず、理由そのものを書く（例外はPR本文とコミットメッセージ）
- ドキュメントと実装の矛盾: 実装を基準にしてドキュメントを修正する。ただし`docs/v3/RFC.md`は仕様なので逆に扱い、実装がRFCと一致しなければ実装の誤りを疑う

## 判断基準

- 変更・修正・レビュー指摘を採用するかは、次の2つの基準で決める。1つは、静的サイトジェネレータとして`docs/v3/RFC.md`が定める振る舞いであること（RFCが決めていない出力はv2と一致すること。RFC §1の完成の定義）。もう1つは、10万ページ級でのビルド・差分ビルド・開発サーバーの応答の速度を低下させないこと。製品の振る舞いに関わらない変更（tooling・docs・CI・skills）では、「宣言した意図に対する正しさ」と「既存コードとの一貫性」で決める。実装コスト、diffの大きさ、影響件数、「軽微」は基準ではなく、スキップ・先送り・質問の理由にならない
- 基準で決まることは質問せずに実行する。質問するのは、基準で決まらないことと、リポジトリ外への書き込みについてである（質問の種別は`impl`スキルが定める）。Claudeは「持ち越す」「スキップする」「そのままにする」を自分で決定しない。これらは質問に対するユーザーの回答としてのみ成立する。応答・PR本文・コミットに「あとで」「別PRで」「意図的に変更しない」と書く場合は、その根拠となる質問と回答を示せなければならない
- レビュー指摘は、修正するか、証拠を添えてユーザーに提示する。「false positive」「元からあった」「意図どおり」はユーザーに対する主張であり、これを理由にClaudeが単独で指摘を完了にしてはならない

## 連動して変える箇所

- ページの編集と同期（`kamado ui`の同期ボタン、`kamado sync`、`sync()`）は、同じ変更で見直す: 同期は、スクリプトが返したページの一覧と現在の一覧の差からページの編集（`uiEditBatch`）を作成し、適用する。編集できる対象が増えたのに同期だけが追従しないと、気づかないうちに、その対象が同期から漏れる
- 対象: RFC §4・§5・§6・§14.1・§14.2、`packages/kamado/src/pages.ts`、`packages/kamado/src/ui/`の編集の型、`crates/kd_core/src/ui.rs`、`crates/kd_core/src/page_map.rs`、`crates/kd_napi/src/ui.rs`。これらを変えるPRは、同じPRで`packages/kamado/src/sync/diff.ts`（差分と、`EDIT_OPS`・`ENTRY_FIELDS`の表）、一括適用、そのspec、RFCの「同期」の節、`SyncPage`の型を見直す。変えないなら理由をPR本文に書く
- 検出: `EDIT_OPS`は編集の種類ごとに、`ENTRY_FIELDS`は一覧の項目ごとに、同期が使うか使わないか（理由つき）を保持する。型に値を追加すると型検査が失敗する。`sync/coverage.spec.ts`は表をコアのソースと比較する（Rustにだけ追加した場合も失敗する）。失敗したら、表に追加するだけで済ませず、追加した値を同期がどう扱うかを決める

## セキュリティ

### 機密情報の取り扱い

- `.env`、`.env.*`等の機密ファイルを読み取り・編集・コミットしない（機密ファイルの判断は`.gitignore`を参考にすること）
- コミット前に`git diff --staged`で機密情報（APIキー、トークン、パスワード、企業名、顧客情報）が含まれていないか確認する
- サンプル値には、例示用に予約された値を使う: ドメインは`example.com`/`*.example`/`*.test`等（RFC 2606/6761）、IPはTEST-NET。実在する無関係なドメイン、誰も取得していない架空のドメイン、案件識別子、実データ・実コーパスの断片を成果物に残さない（詳細は`.claude/skills/git/SKILL.md`の「サンプル値の慣例チェック」）
- 環境変数やシークレットをコード内にハードコードしない

### サプライチェーン保護

- **yarn dlxは完全禁止**: ローカルパッケージを使わずリモートから直接実行するため、サプライチェーン攻撃に脆弱
- **npxは原則使わない**: package.jsonのscriptsで定義されたコマンドを`yarn <script>`で実行すること
- 新しい依存パッケージの追加は慎重に行う。既存の依存で解決できないかを先に確認する
- `yarn add`する前にパッケージの信頼性（ダウンロード数、メンテナンス状況、既知の脆弱性）を確認する
- `yarn add`する場合はバージョンを固定する（例: `yarn add foo@1.2.3`）
- lockfile（yarn.lock）の手動編集は禁止

## スキル

タスクに応じて`.claude/skills/`配下のスキルを参照すること。

| スキル          | パス                                      | 用途                                                                                                                                                                 |
| --------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product Manager | `.claude/skills/product-manager/SKILL.md` | リポジトリ分析、ドキュメント整合チェック、PRレビュー                                                                                                                 |
| QA Engineer     | `.claude/skills/qa-engineer/SKILL.md`     | コードレビュー、テスト品質チェック、カバレッジ改善                                                                                                                   |
| Impl            | `.claude/skills/impl/SKILL.md`            | 合意済み計画の実装・検証・持ち越しのIssue化・PR作成・マージ後に行う持ち越しの一覧の確認。`/impl CSSのbugを片付けて`のように、Issueの番号や種類を指定しても起動できる |
| Grill me        | `.claude/skills/grill-me/SKILL.md`        | 計画・設計の前提を掘り下げて合意形成する                                                                                                                             |
| Git             | `.claude/skills/git/SKILL.md`             | コミット規約・コミット前コンテンツチェック・破壊的変更の扱い                                                                                                         |
| PR              | `.claude/skills/pr/SKILL.md`              | PR作成フロー（base追従・本文の節構成・pushはユーザーが実行・CI監視・マージの検知）                                                                                   |
| Merged          | `.claude/skills/merged/SKILL.md`          | マージ後の手順（外部作者への完了コメント・issueへの報告）                                                                                                            |
| Analyze issue   | `.claude/skills/analyze-issue/SKILL.md`   | Issueの種別・重大度・領域のラベルを決める（Issueの分類が話題になると、自動で読み込まれる）                                                                           |
| Create issue    | `.claude/skills/create-issue/SKILL.md`    | 原因まで調査してIssueを起票する（持ち越しの引き継ぎ先）                                                                                                              |
| npm publish     | `.claude/skills/npm-publish/SKILL.md`     | リリース（Release PRの確認とマージ、公開の監視と検証、失敗時の復旧）                                                                                                 |
| Major rotation  | `.claude/skills/major-rotation/SKILL.md`  | 系列の移行（次メジャーの開始・正式版化・公開後の整理・旧系列の終了）                                                                                                 |
