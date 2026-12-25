---
name: pr
description: プルリクエストの作成とプッシュ（プリフライトチェック、base追従、コンフリクト検知、PR本文の節構成、Draft PRの仕上げ、CI監視、マージの検知。マージ後はmergedスキルへ）
---

1. `dev`・`main`・`v1`ではないトピックブランチにいることを確認する。baseは、トピックブランチの作成元のブランチ（通常は`dev`。旧系列v1の修正は`v1`。`main`はRelease PRだけを受け付けるのでbaseにしない）とする。以下、`<base>`はPRのbase（手順1で決めたブランチ。通常`dev`）を指す。
2. base追従（コンフリクト予防）: `git fetch origin <base>`を実行し、`git log HEAD..origin/<base> --oneline`でbaseが進んでいないか確認する。進んでいればpush前に`git merge origin/<base>`で取り込む。**rebaseはしない**。worktreeではrebase中の`git commit --amend`でhuskyのフックの解決に失敗することがあり、mergeならレビュー済みの履歴がそのまま残る。ドキュメント系のコンフリクトは機械的に解決せず、base側で追加された内容を方針（README / JSDoc / `docs/v3`の役割分担）に沿って取り込むこと。
3. **プリフライトチェック（必須。省略不可）:**
   - `yarn build`、`yarn lint`（型情報つきのoxlintが`yarn build`の出力を参照するので、buildを先に実行する。rustfmtとclippyも含む）、`yarn test`がこのセッション内でまだ実行・成功していない場合、続行する前に**今すぐ実行**する。baseを取り込んだ場合は取り込み後に再実行する。
   - Rust（`crates/`、`Cargo.toml`、`scripts/`）に変更がある場合は、`cargo test --locked --offline --workspace`、`node scripts/check-rust-no-external-crates.mjs`も実行する（CIの`rust.yml`と同じ。コマンドは1回の呼び出しに1つ）。
   - すべて成功しなければならない。失敗があれば続行前に修正する。
   - `yarn lint`でoxfmtが意図しない再整形をした場合は注意する。コミット済みの整形と一致しない差分は、oxfmtのバージョン差異によるずれの可能性がある。自分の変更と無関係な再整形は取り込まず、ユーザーに報告する。
4. 適切な`git`コマンドを使って現在のトピックブランチの変更をレビューする。
   - 機密・案件情報とサンプル値の慣例を再確認する。base branchとの全diff（`git diff origin/<base>...HEAD`）に対して、`.claude/skills/git/SKILL.md`の「機密・案件情報の検出」と「サンプル値の慣例チェック」を再実行し、コミット単位のチェックで検出できなかった企業名・顧客情報・実在ドメイン・未取得ドメイン・案件識別子・実データ断片がないかをPR全体で確認する。検出したら汎用値に書き換えて追加コミットする。
5. PR bodyを一時ファイルに保存する: scratchpadディレクトリにPR body（markdown）を書き出す。タイトルは英語、本文は日本語で書く。**PR bodyはdiffの要約であり、会話の要約ではない**。セッション中に出てきた顧客名・案件名・社外秘情報は、diff自体に含まれていない限り書き込まない。元のIssueがあれば、最初の行に`Fixes #N`と書く（複数なら`Fixes #1, fixes #2`）。Draft PRの本文は丸ごと置き換わるので、書かないとIssueとの紐づけが消える。以下の3つの節は、見出しの文字列をこのとおりに書く（スクリプトとレビューが見出しで節を検索する）。
   - `## 振る舞いの変更`: diffがランタイムの振る舞い、公開API（`build()` / `start()` / `pages()`、CLI、`kamado/jsx`）、設定（`kamado.config.jsonc`、`schema.json`）の意味、出力フォーマット（生成されるHTML / CSS / JS、`build.report`）を変えるときに置く。docsやテストだけのPRには置かない。v2からの破壊的変更は`docs/v3/RFC.md` §2の一覧にも追記する。`product-manager`のレビューがこの節を検査する。変更ごとに次の内容を書く。
     - (a)判定: `not breaking`か`breaking`。`not breaking`は、意図された使い方が引き続き動作する変更で、その理由を書く。`breaking`は、意図された使い方が動作しなくなる変更である。許されるかどうかは現バージョン段階で決まり、`git`スキルの「破壊的変更と振る舞いの変更」に従う。許される段階でも、この節にbefore → afterとユーザーがすることを書く。安定版ではマイグレーションガイドをこの節に書く
     - (b)影響するデータ・API・オプション
     - (c)before → afterの例
     - (d)ユーザーがすること
   - `## 対象外`: 持ち越しの一覧。マージ後に`impl`の手順15がスクリプトで読み込む。1件につき`- `の箇条書きを1つ書く。各項目には、この会話がなくてもIssueにできるだけの内容（最小の入力、観察した出力、疑われる原因とそのファイル）を書き、末尾に` — Filed as #N`を付ける。`impl`から呼び出された場合、この節は計画ファイルの`Carry-over`の一覧をそのまま転記したものであり、`impl`の手順12がコミット前に全項目をIssueにしている。このスキルを単独で実行するときも同じ形式で書き、`gh pr create`の前に1件ずつ`create-issue`スキルでIssueにしてマーカーを付ける。マーカーのない項目はメモではなく、未完了の作業である。何もなければ節の本文を`なし`にする（スクリプトが解釈する表記。節ごと省いてもよい）。「変更しないと決めたもの」は持ち越しではないので、次の節に書く。
   - `## 意図的に変更しないもの`: 変更しないという決定と、そのユーザーの理由（`impl`から呼び出された場合は計画の`Decisions`の`leave as is`の項目）。なければ省く。
6. pushとPR作成: このリポジトリをプロジェクトルートにしたセッションでは、pushとPR作成はユーザーが`!`で実行する（`.claude/settings.json`でdenyされている）。プロジェクトルートがオーケストレーションディレクトリ（`d-zero-dev/repos-manager`）のときだけはClaudeが実行してよく、その前にdiffとPR本文の全文を提示して同意を得る。ユーザーが実行するときは、そのまま実行できる`!`付きの1行を提示する。`&&`でつなぐのは、ユーザーの操作を1回で済ませるためである。ルート`CLAUDE.md`の「コマンドの連続実行禁止」はClaudeが実行するコマンドの決まりで、この1行には当てはまらない。ファイルパス引数は必ずダブルクオーテーションで囲む。

   計画の段階でDraft PRを作成してあれば（番号は計画の`要求`にある。計画がなければ`gh pr list --head <branch> --json number,isDraft`で確認する）、新しく作成せずに仕上げる。

   ```
   ! git push && gh pr edit <number> --title "<title>" --body-file "<PR body の一時ファイルパス>" && gh pr ready <number>
   ```

   Draft PRがなければ作成する。

   ```
   ! git push -u origin <branch> && gh pr create --base <base> --title "<title>" --body-file "<PR body の一時ファイルパス>"
   ```

7. マージ可能性の確認（CIの監視では検出できない）:
   - PRを作成するかReadyにしたら、まず`gh pr view <number> --json mergeable,mergeStateStatus`で`CONFLICTING` / `DIRTY`になっていないかを確認する。`gh pr checks --watch`はステータスチェックだけを対象にするため、コンフリクトがあっても通知しない。
   - `CONFLICTING`ならCIを待たずに手順2のbase追従（merge + 方針に沿った解決）に戻り、解決後にpushする（手順6と同じ主体が行う。Claudeが行うときは、追加のdiffを提示して同意を得てから行う）。
8. CI監視:
   - `gh pr checks --watch`をバックグラウンドで実行し、CIの完了を待つ（フォアグラウンドで実行すると、ターン内のタイムアウトで出力が欠ける）。
   - テストが途中で失敗した場合は完了を待たずに修正作業に戻る。
   - すべてのテストが成功したら、`gh pr view <number> --json mergeable,mergeStateStatus`で再度`CONFLICTING` / `DIRTY`になっていないか確認する（CI実行中にbaseが進んで新たにコンフリクトが発生している可能性があるため）。
   - `CONFLICTING`なら手順7の対処に戻る。問題なければ`gh pr view <number> --web`でブラウザを開き、マージ可能であることと、マージのしかた（次の項目）をユーザーに報告する。
   - マージのしかた: ほかの人が承認すると、`auto-merge.yml`が自動でマージに進める。Adminが自分で作成したPRなら、承認を待たずに、GitHubの「Merge when ready」を押すか`! gh pr merge <number> --auto`を実行する。baseが`dev`か次メジャー系列（`v<番号>`）ならmerge queueを通る。キューはPRのマージ結果でCIをもう一度実行し、そのCIが失敗したらPRを外すので、原因を修正して入れ直す。旧系列にはキューがない。
9. マージの検知: ブラウザを開いて報告したら、返事を待たずに同じターンで、Skillツールで`merged`スキルを`<number> --wait-for-queue`付きで起動する。ユーザーがマージの操作をしたことを検知し、「マージした」と伝えられなくても、マージ後の手順（完了コメント、linked issueへの報告、デフォルトブランチ以外へのマージで閉じなかったissueのクローズ）まで進む。監視が終了した後に「マージした」と伝えられたら、フラグなしのPR番号だけで起動する。`impl`から呼び出されたPRでは、続けて`impl`の手順15（`## 対象外`の一覧の確認）を実行する。
