# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 概要

kamado — オンデマンド静的サイトジェネレータ（v3）。コアは Rust（標準ライブラリのみ）で書き、Node 側は薄い層（CLI、`build()`/`start()`/`pages()`/`ui()`/`sync()`、JSX の描画ワーカー、開発サーバー、esbuild の呼び出し、ネイティブアドオンの読み込み）だけを持つ。npm パッケージは`kamado`と、`kamado/jsx`向けの oxlint の規則`@kamado-io/oxlint`の 2 つ（Lerna は版の管理と publish のために残している）。v2（`@kamado-io/*-compiler`を含む）は`v2`ブランチで保守していて、このブランチには無い。

## プロジェクト構成

作業前に以下のファイルを確認し、プロジェクトの状態を把握すること:

- `package.json` — scripts、devDependencies、Volta（Node 26/Yarn 4）。ワークスペースは`packages/*`と`packages/@kamado-io/*`
- `lerna.json` — 版（正本。リリースのたびに変わるのでここには書かない）と publish の設定。`packages/*`と`packages/@kamado-io/*`
- `Cargo.toml` — Rust のワークスペース（`crates/*`）。外部クレートなし
- `crates/` — Rust のコア（`kd_*`）。各クレートの担当は`docs/v3/development.md`
- `packages/kamado/` — Node 側のパッケージ（npm 名`kamado`、bin `kamado`、`kamado/jsx`）。公開のパイプラインは`.github/workflows/publish.yml`（Release PR のマージで始まる。`docs/v3/RFC.md` §18）
- `packages/@kamado-io/oxlint/` — `kamado/jsx`の TSX 向けの oxlint の規則（npm 名`@kamado-io/oxlint`）。`kamado`と同じ版・同じ`publish.yml`で公開する。テストと、新しいパッケージの最初の公開の手順は`docs/v3/development.md`
- `docs/v3/` — 仕様`RFC.md`、v2 からの移行手順`MIGRATION.md`、開発手順`development.md`、設計判断の根拠`spike-results.md`
- `benchmarks/v3/` — 比較ハーネスと fixture 生成器。`benchmarks/v2-baseline/` — v2 の基準出力を作る単独のプロジェクト（自前の`yarn.lock`）
- `scripts/` — テーブルと golden ファイルの生成、差分テスト、`check-rust-no-external-crates.mjs`
- `README.md`、`MIGRATION.md`（v1 → v2。v2 の記録）、`tsconfig.json`

## コマンド

Node:

- `yarn build` — Node 側のビルド（`lerna run build`）
- `yarn dev` — `lerna run dev`
- `yarn test` — Vitest でテスト（test-timeout 60000）
- `yarn lint` — oxlint（型情報つき。先に`yarn build`が要る）/stylelint/markuplint/oxfmt/textlint/rustfmt/clippy を直列実行（修正あり）。CI は`yarn lint:check`（修正なし）。詳細は`docs/v3/development.md`の「lint」
- リリースは Release PR で行う（`yarn release*`は無い）。`Release PR`ワークフローが系列ごとに Release PR を作り、マージすると`publish.yml`が、Cargo の版をリリースの版に揃えて（コミットしない）アドオンをビルドし、公開する。手順は`.claude/skills/npm-publish/SKILL.md`、系列の移行は`.claude/skills/major-rotation/SKILL.md`

Rust（リポジトリルートから。`yarn install`を先に済ませる。理由は`docs/v3/development.md`）:

- `cargo fmt --all` — 整形（CI は`--check`）
- `cargo clippy --locked --offline --all-targets -- -D warnings`
- `cargo test --locked --offline --workspace`
- `cargo build --locked --offline --release -p kd_napi` — Node から使うアドオン。`yarn build`のあと CLI や`*.check.mjs`を動かすのに要る

`yarn bench`は無い。ビルドの比較と計測は`benchmarks/v3/`（手順は`docs/v3/development.md`）。

### コマンド制約

- **Node 側は yarn のみ使用**: npm/pnpm/bun/deno によるコマンド実行は禁止。Rust の作業に限り`cargo`を使ってよい
- **パッケージディレクトリに cd しない**: 常にリポジトリルートから実行
- **ビルドは`yarn build`のみ**: `npx tsc`、`lerna run build --scope`等の個別指定は禁止（Rust は上の`cargo`コマンド）
- **main / dev / v1 ブランチでの作業・コミット禁止**: 作業開始前に`git branch --show-current`で現ブランチを確認し、`main`/`dev`/`v1`にいる場合は`git switch -c <topic>`でトピックブランチを作ってから作業する
- **コマンドの連続実行禁止**: `&&`、`;`、改行によるコマンド連結をしない。1回の Bash 呼び出しで1コマンドのみ実行する。連結されたコマンドは settings.json の permissions allow/deny でパターンマッチできず、毎回ユーザーの手動承認が必要になり効率が大幅に低下する

## クレート・パッケージの依存関係

- Rust の依存の向きは一方向で、`kd_napi`が最上位（`kd_napi` → `kd_core` → `kd_config` → `kd_site`/`kd_glob`/`kd_jsonc` …）。表は`docs/v3/development.md`
- Node の`packages/kamado`は、ビルド済みのアドオン（`kd_napi`）を読み込む。ランタイム依存は`esbuild`と`hono`/`@hono/node-server`だけ

## 依存関係の追加

### Rust

- **外部クレートは追加しない**（標準ライブラリのみ）。サプライチェーンを増やさないための方針で、`node scripts/check-rust-no-external-crates.mjs`が CI で検証する。ワークスペース内のクレート同士の path 依存は可
- 標準ライブラリで足りない処理は、そのクレートに自前で実装する（テーブルや oracle との比較は`docs/v3/development.md`）

### npm

- ルートの`kamado-v2`（`npm:kamado@2.0.0-alpha.17`）は、v2 の出力を oracle として使うスクリプト（`kamado-v2/utils/dom`）のための別名で、パッケージとして使うものではない。上げる・外す場合は`docs/v3/development.md`の「v2 の oracle」を参照
- バージョンは固定で追加する（`yarn add foo@1.2.3`）。`^`/`~`を付けない（`.yarnrc.yml`の`defaultSemverRangePrefix: ''`で既定化されている）
- **追加したら`.github/renovate.json`の`packageRules`を確認する**。そのパッケージが既存の`groupName`グループに入るべきか、新しいグループを作るべきかを判断する
  - `config:recommended`は`group:monorepos`を含むため、同一 monorepo から公開されるパッケージ群は設定なしで自動的に束ねられる。手で書く必要はない
  - 手当てが必要なのは Renovate が推測できない**ベンダー横断の結合**:
    - 本体と型定義のペア（`debug` + `@types/debug`）。DefinitelyTyped は別リポジトリで公開されるため自動グループ化されない
    - peer dependency で結ばれた別ベンダーのパッケージ（`hono` + `@hono/node-server`）
    - `resolutions`で固定しているパッケージとその利用側
    - 自前の`@d-zero/*`パッケージ群（configs と runtime で分ける）
    - `typescript` + `@d-zero/tsconfig`
  - グループ化の基準は「**片方だけバージョンが上がった状態でビルドと型チェックが通るか**」。通らないなら同じ`groupName`にまとめる
- グループ化を怠ると、Renovate が個別に PR を作り、片方だけマージされた中間状態で CI が赤になる。結果として**両方の PR がマージできなくなる**
- グルーピングの現状は`git branch -r --list 'origin/renovate/*'`で確認できる。`*-monorepo`サフィックスのブランチは`group:monorepos`による自動グループ

## ドキュメント原則

情報は置き場で役割が決まる。**コードには How、テストコードには What、コミットログには Why、コードコメントには Why not**（Why が必要なときは Why も書く）。

- **JSDoc = 公開 API（export）の API ユーザー向け文書**: IDE ホバーで実装を読まない読者に届くため、WHAT/HOW/WHY を適切に書き、`@example`を必須とする
- **非公開 API の JSDoc は必須にしない**: ただし複雑な内部モジュールの設計 WHY/Why not はファイルレベル JSDoc が推奨置き場
- **計画相対概念の禁止**: 実装計画に由来する相対概念（Phase/Step 番号、「本 PR」「今回」「旧実装」「導入予定」）を JSDoc・テスト名・ドキュメントに書かない。現在の挙動と意図的な不在（Why not）として自己完結に書く。コードコメント・JSDoc・テスト名に issue/PR 番号も書かず、理由そのものを書く（例外は PR 本文とコミットメッセージ）
- **ドキュメントと実装の矛盾**: 実装が正としてドキュメントを直す。ただし`docs/v3/RFC.md`は仕様なので逆で、RFC と食い違う実装は実装の側を疑う

## 判断基準

- **変更・修正・レビュー指摘を採用するかは 2 つで決める**: 静的サイトジェネレータとして`docs/v3/RFC.md`が定める振る舞いであること（RFC が決めていない出力は v2 と一致すること。RFC §1 の完成の定義）と、10 万ページ級でのビルド・差分ビルド・開発サーバー応答の速さを損なわないこと。製品の振る舞いでない変更（tooling・docs・CI・skills）では「宣言した意図に対する正しさ」と「既存コードとの一貫性」。実装コスト、diff の大きさ、影響件数、「軽微」は基準ではなく、スキップ・先送り・質問の理由にならない
- **基準が決めることは聞かずにやる**。質問は、基準が決めないことと、リポジトリ外への書き込みのためにある（質問の種別は`impl`スキルが定める）。Claude は「持ち越す」「スキップする」「そのままにする」を自分で決めない。それらは質問に対するユーザーの回答としてだけ存在し、「あとで」「別 PR で」「意図的に変更しない」と書く応答・PR 本文・コミットは、その質問と回答を指せなければならない
- **レビュー指摘は直すか、証拠を添えてユーザーに出す**。「false positive」「元からあった」「意図どおり」はユーザーに対して主張することであって、Claude が 1 人で指摘を閉じる手段ではない

## 連動して変える箇所

- **ページの編集と同期（`kamado ui`の同期ボタン、`kamado sync`、`sync()`）は、同じ変更で見直す**: 同期は、スクリプトが返したページの一覧と今の一覧の差から、ページの編集（`uiEditBatch`）を作って適用する。編集できるものが増えたのに同期だけが追従しないと、同期が黙って欠けるため
- **対象**: RFC §4・§5・§6・§14.1・§14.2、`packages/kamado/src/pages.ts`、`packages/kamado/src/ui/`の編集の型、`crates/kd_core/src/ui.rs`、`crates/kd_core/src/page_map.rs`、`crates/kd_napi/src/ui.rs`。これらを変える PR は、同じ PR で`packages/kamado/src/sync/diff.ts`（差分と、`EDIT_OPS`・`ENTRY_FIELDS`の表）、一括適用、その spec、RFC の「同期」の節、`SyncPage`の型を見直す。変えないなら理由を PR 本文に書く
- **検出**: `EDIT_OPS`は編集の種類を、`ENTRY_FIELDS`は一覧の項目を、同期が使うか使わないか（理由つき）で持つ。型に値が増えると型検査が落ち、`sync/coverage.spec.ts`は表をコアのソースと比べる（Rust にだけ足されても落ちる）。落ちたら、表に足すだけで済ませず、同期がそれをどう扱うかを決める

## セキュリティ

### 機密情報の取り扱い

- `.env`、`.env.*`等の機密ファイルを読み取り・編集・コミットしない（機密ファイルの判断は`.gitignore`を参考にすること）
- コミット前に`git diff --staged`で機密情報（API キー、トークン、パスワード、企業名、顧客情報）が含まれていないか確認する
- **サンプル値は予約済み慣例に従う**: ドメインは`example.com`/`*.example`/`*.test`等（RFC 2606/6761）、IP は TEST-NET。実在の無関係ドメイン、未取得の創作ドメイン、案件識別子、実データ・実コーパスの断片を成果物に残さない（詳細は`.claude/skills/git/SKILL.md`のサンプル値慣例チェック）
- 環境変数やシークレットをコード内にハードコードしない

### サプライチェーン保護

- **yarn dlx は完全禁止**: ローカルパッケージを使わずリモートから直接実行するため、サプライチェーン攻撃に脆弱
- **npx は原則使わない**: package.json の scripts で定義されたコマンドを`yarn <script>`で実行すること
- 新しい依存パッケージの追加は慎重に。既存の依存で解決できないか先に確認する
- `yarn add`する前にパッケージの信頼性（ダウンロード数、メンテナンス状況、既知の脆弱性）を確認する
- `yarn add`する場合はバージョンを固定する（例: `yarn add foo@1.2.3`）
- lockfile（yarn.lock）の手動編集は禁止

## スキル

タスクに応じて`.claude/skills/`配下のスキルを参照すること。

| スキル          | パス                                      | 用途                                                                                                                                                                         |
| --------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product Manager | `.claude/skills/product-manager/SKILL.md` | リポジトリ分析、ドキュメント整合チェック、PR レビュー                                                                                                                        |
| QA Engineer     | `.claude/skills/qa-engineer/SKILL.md`     | コードレビュー、テスト品質チェック、カバレッジ改善                                                                                                                           |
| Plan review     | `.claude/skills/plan-review/SKILL.md`     | plan モードの計画（impl のフェーズ A）を別コンテキストのサブエージェントがレビューし、判定が「書き直す」なら計画の全体を書き直して再レビューする（`/plan-review`でだけ起動） |
| Impl            | `.claude/skills/impl/SKILL.md`            | 合意済み計画の実装・検証・持ち越しの Issue 化・PR 作成・マージ後の台帳確認                                                                                                   |
| Grill me        | `.claude/skills/grill-me/SKILL.md`        | 計画・設計の前提を掘り下げて合意形成する                                                                                                                                     |
| Git             | `.claude/skills/git/SKILL.md`             | コミット規約・コミット前コンテンツチェック・破壊的変更の扱い                                                                                                                 |
| PR              | `.claude/skills/pr/SKILL.md`              | PR 作成フロー（base 追従・本文の節構成・push はユーザー実行・CI 監視）                                                                                                       |
| Merged          | `.claude/skills/merged/SKILL.md`          | マージ後の手順（外部作者への完了コメント・issue への報告）                                                                                                                   |
| Create issue    | `.claude/skills/create-issue/SKILL.md`    | 原因まで調べて Issue を起票する（持ち越しの引き継ぎ先）                                                                                                                      |
| npm publish     | `.claude/skills/npm-publish/SKILL.md`     | リリース（Release PR の確認とマージ、公開の監視と検証、失敗時の復旧）                                                                                                        |
| Major rotation  | `.claude/skills/major-rotation/SKILL.md`  | 系列の移行（次メジャーの開始・正式版化・公開後の整理・旧系列の終了）                                                                                                         |
