---
name: merged
metadata:
  internal: true
argument-hint: '[PR番号] [--wait-for-queue]'
allowed-tools: Bash(node ${CLAUDE_SKILL_DIR}/scripts/wait-merged.mjs *)
description: このリポジトリのPRのマージ後手順。外部作者への完了コメント、owner以外が立てたissueへの報告、デフォルトブランチ以外へのマージで閉じなかったissueのクローズ。CIが通ったPRを開いた直後にprスキルが起動し、マージの操作を検知して自動で進む。ユーザーが「マージした」と言ったときや、`/merged <n>`でも起動する
---

PR: $ARGUMENTS

# ルール

- **ユーザーに提示せずにGitHubへ書き込まない**。コメントもクローズも1件ずつユーザーに提示し、`AskUserQuestion`（種別: confirmation）で同意を得てから行う。応答の本文に質問を書くとターンが終わり、残りの手順が実行されない
- ownerは、このセッションを動かしているメンテナーを指す。`gh api user --jq .login`で1回取得し、`gh pr view <n> --json author --jq .author.login` / `gh issue view <m> --json author --jq .author.login`と比較する。取得したログインは、現在使っている`gh`のトークンの所有者であり、メンテナー本人とは限らない（`GH_TOKEN`、bot、別アカウント）。投稿文を提示するときに、取得したログインも明示する。`gh repo view --json owner`は組織を返すので使わない。bot作者（`--jq .author.is_bot`が`true`。Renovate等）は、コメントを待っている人がいないので、ownerと同じ扱いにする

# 手順

1. マージを待つ。前述のPR番号がなければユーザーに質問する。同じPRの監視がこのセッションで動いていれば、起動せずにその終了を待つ。動いていなければ、`node ${CLAUDE_SKILL_DIR}/scripts/wait-merged.mjs <n>`をBashツールの`run_in_background`で起動し、終了の通知を待つ（出力をポーリングしない）。スクリプトは30秒待機してからPRの確認を始め、その後は30秒ごとに、マージされるかキューから外れるまで監視する。最初に待機するのは、「マージした」と伝えられた時点では、merge queueに入れただけの場合が多いためである。ボタンを押した直後はキューへの登録がAPIにまだ反映されておらず、すぐに確認すると、キューに入れていない開いたままのPRと区別できない

   前述の引数に`--wait-for-queue`があれば、同じフラグをスクリプトにも付ける。マージの操作（キュー入り、自動マージの設定、マージ）がされるまで最長12時間待ち、そのままマージまで監視する

   終了コードごとに次のとおり対応する

   - `0`（マージされた）: 次に進む
   - `3`（開いたままで、キューにも自動マージにも入っていない）: キューのCIが失敗したか、マージ結果に競合が生じてキューから外れた（またはキューに入れていない）。`gh pr checks <n>`と`gh pr view <n> --json mergeable,mergeStateStatus`で原因を調査し、ユーザーに伝えて停止する
   - `2`（マージされずに閉じた）、`1`（エラー）: 出力を提示して停止する
   - `4`（時間切れ）: 60分たってもまだマージを待っているなら、最後の状態を伝え、もう一度起動するかをユーザーに質問する。12時間たってもマージの操作がされていないなら、そう伝えて停止する（「マージした」と伝えられたら、フラグなしで起動する）

   マージされたら`gh pr view <n> --json state,mergedAt,baseRefName,author,closingIssuesReferences`を実行する

2. ownerを特定し、PR作者と各linked issueの起票者がownerかどうかを判定する
3. PRの作者がowner以外のときだけ、完了コメントをPRに付ける。内容は、マージされた変更、意図的に外した内容、計画と結果が異なる点とする。PR本文はレビュー前に書かれたものなので、このコメントで、マージされたPRの実際の内容を記録する。owner自身のPRには付けない（PR本文と会話に記録がある）
4. linked issueの起票者がowner以外のときだけ、そのissueに報告コメントを付ける。内容は、何をどのPRで行ったかとする。ownerが立てたissueには報告しない（PRにすでに書かれており、ownerは返事を待っていない）
5. デフォルトブランチ以外へのPR（`v2`ブランチへの保守PR等）では、すべてのlinked issueのクローズを確認する。`Fixes #N`ではissueが閉じないので、起票者にかかわらず`gh issue view <m> --json state`を確認し、開いていれば`gh issue close <m> --reason completed`で閉じる。手順4で報告コメントを付けるissueでは、`--comment "Fixed by #<n> (merged into <base>)."`を付けて、報告とクローズを1回で行う
6. 投稿したコメントと閉じたissueを報告する
