# kamado v3

コアをRustで書いた、オンデマンドの静的サイトジェネレータ。ページの形式はHTML（front matter付き）とTSXの2種類で、出力にランタイムJavaScriptを含めない。

- 10万ページ級のサイトで、ビルドと開発サーバーの応答を速くすることを目的としている。Rust側は標準ライブラリだけで書いてあり、npmの依存は`esbuild`と`hono`/`@hono/node-server`だけである。
- 出力のHTMLはv2とバイト単位で一致する（意図した差は`docs/v3/RFC.md`を参照）。
- v2からの移行手順は`docs/v3/MIGRATION.md`にある（AIが上から順に実行できる手順書）。

> alphaの開発中で、npmではプレリリース（`3.0.0-alpha.N`）だけを公開している。v2は正式版を公開しないままv3に移り、サポートの対象ではない（コードは、リポジトリの`v2`ブランチに残してある）。

## 設定

プロジェクトのルートに`kamado.config.jsonc`を置く。関数は書けない。相対パスは設定ファイルのディレクトリを基準に解決され、未知のキーはエラーになる。

```jsonc
{
	"$schema": "./node_modules/kamado/schema.json",
	"dir": { "input": "src", "output": "htdocs" },
	"site": { "baseURL": "https://example.com/" },
	"pages": { "ignore": ["_libs/**"], "layouts": { "dir": "src/_libs/layouts" } },
	"html": { "format": { "useTabs": false } },
	"sitemap": { "lastmod": "mtime" },
}
```

`schema.json`には、設定のキーの一覧（未知のキーの検出用）と、値の型、列挙できる候補が定義されている。既定値が書かれているのは一部（5個）だけである。`html.rules`/`html.includes`/`html.inject`/`html.overrides`の項目は型のない`object`として扱われ、中身はRust側で設定を読み込むときに検証される。エディタに`$schema`を読み込ませると、キーの補完と簡易的な検証が使える。オプションの意味と既定値は`docs/v3/RFC.md`の§3以降にある。

| セクション  | 内容                                                                                           |
| ----------- | ---------------------------------------------------------------------------------------------- |
| `dir`       | 入力と出力のディレクトリ（異なること）                                                         |
| `site`      | `host` / `baseURL` / `siteName` / `siteNameEn`（未指定なら`package.json`の`production`）       |
| `pages`     | 対象のglob、出力パス、レイアウト、`alias` / `define`、メタデータの`overrides`                  |
| `data`      | JSON / YAML / HTML / テキスト、実行するスクリプト（`.ts`/`.js`等）のデータと、設定内のリテラル |
| `html`      | doctype・整形・圧縮・文字参照・画像寸法・DOMルール・取り込み・headへの挿入・ページ別の上書き   |
| `sitemap`   | `sitemap.xml`（`false`で無効）                                                                 |
| `styles`    | `@import`の展開、alias、banner、sourcemap、圧縮                                                |
| `scripts`   | esbuildでのバンドル（alias / define / target / banner / sourcemap / 圧縮）                     |
| `devServer` | `port` / `host` / `allowedHosts` / `open` / `startPath` / `proxy`                              |
| `build`     | `jobs` / `incremental` / `cacheDir` / `skipUnchanged` / `report`                               |

## コマンド

```sh
kamado build [globs...] [--incremental] [--force] [--skip-unchanged] [--verify-deps]
                         [--jobs <n|auto>] [--cache-dir <dir>] [-c, --config <file>] [--verbose]
kamado server           [--cache-dir <dir>] [-c, --config <file>] [--verbose]
kamado pages            [--out <file>] [--incremental] [--cache-dir <dir>] [-c, --config <file>]
kamado ui               [--port <n>] [--open | --no-open] [--cache-dir <dir>] [-c, --config <file>]
kamado sync <name|path> [-y, --yes] [--out <file>] [--cache-dir <dir>] [-c, --config <file>]
kamado ui-settings      list | reset [-c, --config <file>] | delete <config-file> | delete --all
kamado --help           (-h)
```

- `--config`/`-c`を省略すると、カレントディレクトリの`kamado.config.jsonc`を使う。`--cache-dir`は、差分ビルドのmanifestやplan cacheの保存先を変更する（`build`・`server`・`pages`・`ui`・`sync`で使える。`sync`では、ページの一覧を作るためのplan cacheの保存先になる）。相対パスは、コマンドを実行したディレクトリ（cwd）を基準に解決される。
- 実行するデータファイル: `data.dir`の`.ts`/`.mts`/`.js`/`.mjs`では、値、または`{ readFile, signal }`を受け取る関数（`await`できる）をdefault exportする。値はJSONに変換できるものに限る。`export const maxAge = <秒>`（開発サーバーが時間の経過でも再実行する）と`export const timeout = <秒>`（既定は60秒）も書ける。データファイルから、自分自身、`import`したファイル、`readFile`で読み込んだファイルに書き込まない（書き込むと、開発サーバーがリクエストのたびに再実行する）。`build`は、データファイルが1つでも失敗すると終了コード1で終了する。仕様は`docs/v3/RFC.md` §3.2にある。`build()`の`report.data`には、`--verbose`で表示するための行が、データファイルごとに1行ずつ入る（実行したこと・所要時間・値のハッシュの先頭）。
- `build`は、設定で対象にしたものをすべて出力する。
  - `globs`を渡すと、指定した入力だけを出力する。相対パスは、コマンドを実行したディレクトリを基準に解決される。ディレクトリを指定すると、その中のすべてが対象になる。存在しないファイルと、先頭が`!`の否定はエラーになり、どの入力にも一致しない指定は警告になる。
  - `--incremental`は、前回から変更のない対象をスキップする（`--force`を付けると無視される）。
  - `--jobs`は並列度（JSXのレンダリングワーカーとRustのスレッドの数）で、`auto`（既定）では使えるCPUの数から決まる。
  - JSXのページは、参照した`data`のキーが変わったときだけ再レンダリングする（`--verbose`を付けると理由を出力する）。
  - `--verify-deps`は、レンダリングしたページを新しいワーカーで再レンダリングしてHTMLを比較する。モジュールの変数にデータを蓄積しているページを検出すると、失敗として扱う。
  - 重い計算を全ページで1回だけにしたいときは、`kamado/jsx`の`memo(fn)`を使う。引数は`Object.is`で比較される。`props.data`を渡すと、参照したキーが、呼び出したページの依存になる。
- `pages`は、ビルドせずに全ページの一覧をJSONで書き出す。
  - 出力先は標準出力か`--out`のファイルで、相対パスはコマンドを実行したディレクトリを基準に解決される。ディレクトリマップ（ページの一覧）をスプレッドシートにコピーするために使う（形式は`docs/v3/RFC.md` §14.1）。
  - 1ページが1要素で、URL・入出力のパス・`fileSlug`・`filePathStem`・`extension`・階層（`depth`と、親のディレクトリを示す`parent`）・仮想ページかどうか・マージ後の`meta`を含む。入力ファイルのない仮想ページ（`pages.overrides`）では、`inputPath`と`extension`が`null`になる。仮想ページは書き出されないが、`outputPath`には、書き出されるとした場合の場所が入る。
  - `globs`や、使わないフラグ（`--force`・`--jobs`・`--skip-unchanged`・`--verbose`）を渡すとエラーになる。`--incremental`を付けると、plan cacheを読み込んで更新する。端末では、読み込みの開始と終了（計画の警告があれば`warning: ...`も）を標準エラーに出力する。
- `server`は、リクエストごとに依存ファイルをstatし、変わっていなければ前回の結果を返す。
  - ファイルは書き出さず、ライブリロードの機能もない。コンポーネントを変更すると、ワーカーを再作成して反映する。
  - 応答するのは`localhost`・IPアドレス・`devServer.host`・`devServer.allowedHosts`宛てのリクエストだけで、別のサイトからのリクエストには`403`を返す（`docs/v3/RFC.md` §12）。`devServer.host`が`localhost`（既定）なら、`127.0.0.1`と`::1`の両方で待ち受ける。
  - 位置引数や、使わないフラグ（`--force`・`--incremental`・`--jobs`・`--skip-unchanged`・`--out`・`--port`など）を渡すとエラーになる。
- `ui`は、ページのURLとメタ（front matterなど）をブラウザの表で編集し、元のファイルへ書き戻すコマンドである。ページの追加と削除、仮想ページへの変更もできる。ページを表示する機能はなく、ビルドもレンダリングもしない（詳しくは下の「`kamado ui`」）。`globs`や、使わないフラグ（`--out`・`--force`・`--jobs`・`--skip-unchanged`・`--incremental`・`--verbose`）を渡すとエラーになる。`--port`と`--open`/`--no-open`は`ui`専用のフラグで、ほかのコマンドに渡すとエラーになる。
- `sync`は、プロジェクトのスクリプトを実行する。スクリプトは、`ui.syncFunctions`の`name`かファイルのパスで指定する。書き方は下の「同期スクリプトの書き方」にある。
  - スクリプトに`write`があれば書き出しになる。外部データとの差分を表示し、確認のうえで`write`が外部に書き込む。
  - `write`がなければ取り込みになる。外部データのページとの差分を表示し、確認のうえでローカルリポジトリのファイルに適用する。
  - `--yes`を付けると確認を省略する（端末以外で実行するときは`--yes`が必要）。スクリプトが失敗したときと、返した内容が適用できないときは、何も適用しない。
  - 位置引数は1つである。`--yes`は`sync`専用のフラグで、ほかのコマンドに渡すとエラーになる。
- `ui-settings`は、`kamado ui`の画面が保存した設定を、プロジェクトごとに一覧・削除する（下の「画面の設定」）。ビルドもレンダリングもしない。`--all`は`ui-settings delete`専用のフラグで、ほかのコマンドに渡すとエラーになる。

## `kamado ui`

```sh
kamado ui            # http://localhost:<devServer.port + 1>/ を開く
kamado ui --port 4000 --no-open
```

- `Ctrl-C`（`SIGINT`）・`SIGTERM`・`SIGHUP`（端末を閉じた）で終了する。実行中の同期のスクリプトと、それが起動したプロセスも停止する。
- 待ち受けるのは`localhost`（`127.0.0.1`と`::1`）だけで、ほかのホストや別のサイトからのリクエストには`403`を返す。LANに公開する設定はない。ポートの既定は`devServer.port`に1を足した値、`--open`の既定は`devServer.open`である。開発サーバー（`kamado server`）とは別のプロセスで、同時に実行できる。
- ファイルを書き換えるリクエスト（`POST`と、設定を保存する`PUT`）は、起動のたびに生成するトークン（秘密の値）が付いたものだけを受け付ける。トークンは画面のHTMLに含まれる。画面と、画面が使うAPI以外からは書き込めない。
- 画面は1ページを1行とする表で、1画面に最大5,000行を表示する（100・500・1,000・5,000から選ぶ。ページ送りがある）。
  - 検索: 検索欄に入力すると、URLとメタの文字列値への部分一致で絞り込む。
  - 列: どの行にもある固定の6列と、メタのすべてのキーの列がある（既定では、固定の6列のあとにキー名の順で並ぶ）。固定の6列は、`url`・`virtual`・`inputPath`と、読み取り専用の`outputPath`・`parent`・`depth`である。`inputPath`は`dir.input`からの相対パス、`outputPath`は出力ファイル（`dir.output`からの相対パス）、`parent`は1つ上のページのURL、`depth`は階層の深さを示す。
  - 並びを決めるメタの`order`（下の「並び順」）は、どのページにも書かれていなくても常に列として表示される（この列では並べ替えができない）。
  - 列の並びを保存したあとに追加された列は、保存した並びの最後に表示される（列を移動して位置を変えられる）。古いバージョンのkamadoが同じ設定ファイルを保存すると、そのバージョンが認識しない列（`outputPath`・`parent`・`depth`）の並び・固定・幅と、その列による並べ替えの設定は失われる。
  - メタのキーが固定の列と同じ名前（`url`・`virtual`・`inputPath`・`outputPath`・`parent`・`depth`）のときは、メタの列を「url（メタ）」のように区別できる名前で表示する。
  - ヘッダーには、サイトのリポジトリのbranchと短いcommit hashを`main @ 51df987`の形で表示する。detached HEADのときはhashだけを表示し、リポジトリでないときは何も表示しない。この表示は、一覧をファイルから再読み込みするたびに更新される。
  - 並べ替え: 列のメニュー（後述）から、その列の昇順・降順・解除（計画の順）を選ぶ。表示中の1画面ではなく全ページが並べ替えの対象になり、1ページ目に戻る。順序は`@d-zero/shared`と同じ自然順（`page2`は`page10`より前。`url`・`inputPath`・`outputPath`・`parent`はディレクトリ・index・ファイル名の順）である。値のないページ（そのキーがない、`null`、仮想ページの`inputPath`、ルートのページの`parent`）は、昇順でも降順でも末尾になる。
  - 値を編集しても行の位置は変わらず、一覧を再読み込みするまで並べ替えは行われない。ただし、並べ替えを解除しているときに`order`を編集すると、一覧を再取得し、並びの中で行が移動した先を表示する。移動先がページ送りの別のページなら、そのページを開く。フォーカスは同じ行の同じ列に残る。
  - 列の操作: 見出しの`⋮`ボタン（キーボードでは、見出しかセルで`Alt+↓`かメニューキー）でメニューを開き、左に固定・左右へ移動・並べ替え・幅の変更ができる。キーボードでは、`Tab`で見出しの行（`⋮`ボタン）に移り、`←`・`→`で列を選んで`Enter`・`Space`・`↓`でメニューを開く。見出しの名前は列をドラッグするためのハンドルで、クリックしても何も起きない。見出しをドラッグすると列の位置を、見出しの右端をドラッグすると幅を変えられる。
  - 固定した列は、横にスクロールしても左端に残る。既定で固定されるのは`url`だけである。列の位置は、固定した列どうし、固定していない列どうしの中で入れ替えられる。
  - 絶対パスの扱い: 設定ファイルの場所、`dir.input`、`dir.output`は、画面でもエラーメッセージでも`<root>`・`<input>`・`<output>`に置き換え、マシンの絶対パスを表示しない。ほかの場所のパスは置き換えない。
  - 表示言語: ブラウザの言語が日本語なら日本語、それ以外は英語で表示し、画面の「Language/言語」で切り替えられる。翻訳の対象は画面の文言だけで、サーバーとコアが返すエラーや警告、編集できない理由、列とキーの名前は英語のままになる。
  - 対応ブラウザ: `<dialog>`・`content-visibility`・ARIAのgridが使える現行のブラウザが必要である。ボタンはHTMLのInvoker Commands API（`commandfor`・`command`）を使うので、Chrome 135以降、Firefox 144以降、Safari 26.2以降でないと動作しない。
  - セルの文字は、ドラッグでは範囲選択できない（セルに透明なボタンを重ねているため）。選択したいときは、ダブルクリックして編集を始める。
- 画面はキーボードで操作できる（ARIAのgrid）。
  - 移動: 矢印、`Home`/`End`（`Ctrl`を付けると表の端）、`PageUp`/`PageDown`。
  - 編集: `Enter`・`F2`・ダブルクリックで始める。`Enter`を押すかセルを出ると保存し、`Escape`で取り消す。JSONの欄だけは`Ctrl`/`⌘` + `Enter`で保存する。
  - 真偽値と`virtual`は、`Enter`・`Space`・チェックボックスのクリックで反転する。
  - `Delete`は、そのキーを削除する。`Alt+Backspace`は、そのセルの値をHEADの値に戻す（下の「値の書き込み先と、HEADとの差」）。
- 値の編集方法はBurgerEditor v4に合わせてある。入力欄の型は、値によって決まる。
  - 真偽値: チェックボックス。そのキーがないページでも、表示中の画面でその列の値が真偽値だけなら、空のチェックボックスを表示し、反転すると`true`を書き込む。
  - 数値: 数値の欄。空にすると`null`になる。
  - `2026-01-02`や`2026-01-02T03:04:05Z`のように全体が日付の文字列: 日付の欄。文字列に書かれている日付をそのまま使い、時刻は保存すると失われる。`+09:00`の付いた文字列や空白の入った文字列は、日付として扱わない。
  - 文字列・数値・真偽値だけの配列（空の配列も含む）: リスト。項目ごとに入力欄があり、項目の追加・削除・上下への移動ができる。「JSON として編集」でJSONの欄に切り替えられる。
  - それ以外の配列とオブジェクト: JSONの欄。JSONとして正しくなるまで保存しない（`5`と書けば数値になる）。
  - それ以外の値と`null`: 文字列の欄。`null`は空で表示され、編集すると文字列になる。
- 何も変えずに編集を終えたセルは、書き込まない。JSONの欄で内容が正しくないまま`Enter`を押すと、編集欄を開いたまま理由を表示する。正しくないままセルを出ると、保存せずに編集を破棄し、理由を表示する（数値の欄に数値でない文字が入っている場合も同じ）。日本語入力の変換を確定する`Enter`では保存しない。
- 「キーの追加」では、名前と型を選ぶ。すでにある名前は無視される。追加した列のセルを編集すると、そのページにキーが追加される（文字列のキーは空のままでは追加されないので、値を入力する）。
- 選択肢の列: 列のメニューの「選択肢から選ぶ型にする…」で、メタのキーの列を、値を選択肢から選ぶ列にできる。
  - 選択肢の初期値は、全ページのその列の値（文字列・数値・真偽値。配列は項目ごと）を多い順に並べたもので、ダイアログで足したり消したりできる（最大200個。数値の1と文字列の`"1"`は別の選択肢になる）。選択肢はプロジェクトの設定（`kinds`）に保存される。
  - 値が1つのセルは、セレクトボックスで編集する（選ぶとすぐに保存される）。値が配列のセルは、選択肢ごとのチェックボックスで編集する（`Enter`を押すかセルを出ると保存される。何も変えずに出ると書き込まない）。
  - ページの値が選択肢にない場合も、その値を選べる状態で表示し、選び直すまで書き換えない。
  - 元に戻すには、メニューの「値の型に戻す」を選ぶ。
  - `pages.layouts.dir`を設定したサイトでは、`layout`の列は何も設定しなくても選択肢の列になる。選択肢は、`layouts.dir`の直下にある`.tsx`・`.jsx`のファイル名（拡張子なし）である。ファイルを足したときは、「読み直す」を押すと選択肢に表示される。この列のメニューには、型を変える項目は表示されない。
- URLの欄を編集すると、ページのファイルとsidecar（ページの隣に置くJSONファイル）を、新しいURLの場所へ移動する。
  - `outputPathField`でURLが決まるページでは、そのキーの値を書き換える。`/a/`を`/b/`に変えても、`/a/`の下のページは移動しない。
  - `inputPath`の欄を編集しても、ファイルを移動できる。値は`dir.input`からの相対パスで、`customer/sending/`と書くと`customer/sending/index.html`になる。拡張子は変えられない。`outputPathField`でURLが決まるページでは、ファイルだけが移動し、URLは変わらない。
  - どちらの移動でも、空になった元のディレクトリは削除される（空でなければ残る）。編集できないセルは読み取り専用で、理由が表示される。ルールと一覧は`docs/v3/RFC.md` §14.2にある。
- ページの追加・仮想化・削除: 仮想ページは、`pages.overrides`にURLとメタだけがあり、ファイルのないページである。仮想ページを書き込むには、設定に`pages.overrides`が必要である。
  - ヘッダーの「ページの追加」を押すと、URLと`inputPath`を入力するダイアログが開く。`inputPath`を入力すると、その場所にページのファイルを作成する。ファイル名は拡張子まで書く。拡張子は`.html`・`.htm`・`.tsx`・`.jsx`で、`.html`・`.htm`は空のファイル、`.tsx`・`.jsx`は何もレンダリングしないコンポーネントになる。URLを空にすると、ファイルの位置に応じたURLになる。`inputPath`が空なら、確認のうえで、仮想ページを`pages.overrides`に追加する。
  - `inputPath`のセルを空にすると、ファイルがなくなり、ページはURLごと失われる。そのため、「仮想化」（URLとメタを`pages.overrides`に残して、ファイルだけを削除する）と「削除」（ページ全体を削除する）のどちらにするかの確認が表示される。
  - `virtual`のセルはチェックボックスで、オンにすると確認のうえで仮想化する。オフにすると、URLの場所にファイルを作り、ファイルのあるページにする（メタはファイルへ移動する）。仮想ページの`inputPath`にパスを書いても、その場所にファイルを作れる。
  - `url`のセルを空にすると、確認のうえでページを削除する（仮想ページも同じ）。
  - 仮想化と削除では、ページのファイルとsidecarを削除する。**本文も一緒に失われ**、画面からは元に戻せない（コミットしてあればgitから戻せる。未コミットかどうかは検査しない）。確認のダイアログには、削除されるファイルの名前が表示される。
  - ファイルを削除する編集では、対象のファイルをまず`.<名前>.kamado-removed`に改名し、ほかの書き込みが終わってから削除する。途中で失敗すると、名前を元に戻す。最後の削除だけが失敗したときは、改名したファイルが`dir.input`に残る（編集は成功として扱い、状態欄にそのファイルの名前を表示する）。次の編集では、残ったファイルと名前が重複しないように、番号を付けた名前を使う。
- 値は、そのキーの値を決めている定義元（front matter・sidecar `.json`・`pages.overrides`）に書き込む。キーを削除すると、優先順位が下の定義元の値が使われる。`pages.overrides`をprebuildで毎回再生成する運用では、元のデータが優先され、`kamado ui`が書き込んだ内容は次のprebuildで失われる。YAMLのアンカー・エイリアス・`<<`を使ったfront matterがあるファイルでは、どのキーも編集できない。
- 値の書き込み先と、HEADとの差:
  - 値がsidecarか`pages.overrides`に書かれているセルには、下端に小さく「sidecar」「overrides」と表示される（ページのファイルにある値には表示されない）。ラベルの意味（`pages.overrides`のファイルの名前も含む）は、表の下に1行で表示される。
  - サイトがgitのリポジトリにあるときは、HEAD（現在チェックアウトしているコミット）と値が違うセルの左端に、5pxの帯を表示する。変更は青、追加は緑、削除は赤である。色のほかに、`title`と読み上げ用の文字でも種類を示す。
  - 帯を押すか、セルで`Alt+Backspace`を押すと、確認のダイアログに現在の値・HEADの値・書き込むファイルが表示される。確認すると値を戻す（列のメニューにも同じ項目がある）。戻すのは、値がHEADと違うファイルのそのキーだけで、`pages.overrides`への項目の追加や、sidecarの作成はしない。HEADにないページ（新しいファイル）と、編集できないキーは戻せない。
  - gitがないとき、リポジトリでないとき、まだコミットがないときは、何も表示しない。比較するのは表示している行のファイルだけで、`git status`は使わない。`.gitignore`に一致するファイル（prebuildが生成する`pages.overrides`など）は比較しない。`core.autocrlf`などによってファイルの内容がgitに保存されているものと異なるリポジトリでは、全ファイルを差があるものとして比較するので、処理に時間がかかる。
- ページの一覧は、次のときに読み込む。ファイルの監視はしない。
  - 画面を開いたとき
  - 別のタブから戻ったとき
  - 「読み直す」のボタンを押したとき
  - URLやファイルの場所を変えたあと
  - ページを追加・仮想化・削除したあと
- 一覧を読み込んだあとでファイルが変更されていたら、書き込まずに「別の場所で変更された」と表示して再読み込みする。書き込んだ内容は、`kamado server`のページを再読み込みすると反映される（開発サーバーはリクエストのときに一覧を再作成する）。
- 画面の設定: 表示言語、1画面の行数、並び順、列の並び・固定・幅、列の選択肢は、`~/.config/kamado/ui-settings.json`に保存され、次に開いたときに使われる。
  - 言語は全プロジェクトで共通である。行数と並び順と列の設定と選択肢は、プロジェクトごとに保存される（設定ファイルの実体パスで区別する）。
  - このファイルは所有者だけが読み書きできる。ほかのプロジェクトのパスも含むので、リポジトリには置かない。環境変数`KAMADO_UI_SETTINGS`で別のファイルを指定できる（試用のため）。
  - 並び順・列の設定・選択肢に対応していない古いkamadoが同じファイルを保存すると、それらの設定は失われる（設定ファイルのバージョンは1のまま変わらない）。
  - ファイルが破損しているときは、`ui-settings.json.<日時>.bak`へ移動して新しく作成する。新しいバージョンのkamadoが書き込んだファイルは、使用も書き換えもせず、既定値で動作する。どちらの場合も、端末と画面に警告を表示する。
  - `kamado ui-settings list`は、設定が保存されているプロジェクトを一覧表示する（設定ファイルがすでにないプロジェクトにはマークが付く）。
  - `kamado ui-settings reset`は、`--config`（既定は`./kamado.config.jsonc`）のプロジェクトの設定を削除して、初期値に戻す。設定ファイルに`ui.defaultKeyOrder`・`ui.defaultFixedKeys`があれば、その値が初期値になる（下の「列の既定」）。言語の設定は変えない。
  - `kamado ui-settings delete <config-file>`は、指定したプロジェクトの設定を削除する。引数には、設定ファイルか、設定ファイルのあるディレクトリを指定する（すでにないプロジェクトは、`list`に表示されたパスで指定する）。画面の設定を保存したファイルが破損しているときと、新しいバージョンのkamadoが書き込んだものであるときは、何も変えずにエラーにする。`delete --all`は、そのファイル自体を削除し、全プロジェクトの設定と言語の設定を消去する。
- 列の既定: `kamado.config.jsonc`の`ui.defaultKeyOrder`（列の並び）と`ui.defaultFixedKeys`（左端に固定する列）で、サイトごとの列の既定をリポジトリに置ける。
  - 値は、列の識別子（`url`・`virtual`・`inputPath`・`outputPath`・`parent`・`depth`・`meta:<key>`。ページの位置を決めるキーは`meta:order`）の配列である。`defaultKeyOrder`にない列は後ろに追加される。`defaultFixedKeys`の列は、書いた順に固定される（`[]`は固定なし、省略すると`url`だけ）。
  - 画面で並びや固定を保存した人には、保存した設定が優先される（項目ごと）。列の幅を変えただけでも、その時点の固定の設定が保存されるので、以後に`defaultFixedKeys`を変えても、その人には反映されない。並びは、列を並べ替えたときだけ保存されるので、それまでは変更が反映される。
  - 変更が反映されないときは、表の下の「既定に戻す」ボタンで、このプロジェクトの画面の設定（列・並べ替え・行数・選択肢の列）を消すと、この既定に戻る（確認のダイアログが表示される。ページと言語は変わらない）。
  - 設定ファイルは、起動時に1回だけ読み込まれる。例: `{ "ui": { "defaultKeyOrder": ["url", "meta:title", "inputPath"], "defaultFixedKeys": ["url", "meta:title"] } }`。
- 列の名前と説明: `kamado.config.jsonc`の`ui.keys`で、メタのキーの列に名前（`label`）と説明（`description`）を付けられる。個人の画面の設定とは違い、リポジトリでチームと共有する。`label`と`description`を参照するのは`kamado ui`だけで、`newKeyOrigin`（後述）は、書き込みをする`kamado ui`と`kamado sync`が参照する。ビルドと開発サーバーはどちらも参照しない。
  - `label`と`description`は、文字列か、言語をキーにした文字列のオブジェクトである。言語名は検査されない。画面が参照するのは画面の言語（`en`・`ja`）と`en`だけで、それ以外の名前は書いても表示されない。
  - 画面の言語、`en`の順に探す。どちらもないとき、`label`はキーの名前になり、`description`は表示されない。`null`と空の文字列は、書かないのと同じ扱いになる。
  - 列の見出しには`label`を表示し、キーの名前と`description`は、見出しのホバーと列メニューの先頭に表示する。メニューの名前、選択肢のダイアログ、保存や失敗のメッセージでも、列の名前に`label`を使う。
  - 編集・検索・並べ替えと、保存した列の設定では、`label`を付けてもキーを使う。固定の列には適用されず、どのページにもないキーの列は追加されない。
  - `newKeyOrigin`は、ページにまだないキーを、`kamado ui`や`kamado sync`でファイルのあるページに追加するときの書き込み先である。`"inFile"`（既定）はページのファイル（front matter、`export const meta`）、`"overrides"`は`pages.overrides`のそのページの項目（なければ追加する）を指す。`"overrides"`には`pages.overrides`の設定が必要である（なければ設定エラー）。ページにすでにあるキー、キーの削除、仮想ページには影響しない。外部データで管理する`order`などを、ページのファイルを書き換えずに`pages.overrides`に集めたいときに使う。例: `{ "ui": { "keys": { "order": { "newKeyOrigin": "overrides" } } } }`。
  - 設定ファイルは、起動時に1回だけ読み込まれる。`ui.keys`を変えたら`kamado ui`を再起動する（「読み直す」はページを読み直すが、設定は読み直さない）。
  - 例: `{ "ui": { "keys": { "title": { "label": { "ja": "タイトル", "en": "Title" }, "description": "<title>とパンくずに使う" } } } }`と書くと、`title`の列の名前は、日本語の画面では「タイトル」、英語の画面では「Title」になる。
- 同期: `ui.syncFunctions`に操作を登録すると、ヘッダーに緑の「同期」ボタンが表示される。詳しくは「同期スクリプトの書き方」を参照。
  - ボタンを押すと操作の一覧が開き、選ぶとスクリプトを実行する。実行中はダイアログにログとキャンセルが表示され、表は編集できない。
  - 実行が終わると、同じダイアログが差分の確認に変わる。件数と、削除・URLの移動・ページの追加・メタの変更ごとの一覧を表示し、ファイルの移動・仮想化・実体化（仮想ページをファイルのあるページにすること）があれば、それも表示する。
  - 取り込みは「適用」で適用する。書き出しは「書き出す」で外部データへ書き込み、書き込み中は「「<操作の名前>」で書き出しています…」と表示される。
  - 実行中に「キャンセル」か`Escape`を押すと、確認のあとでスクリプトを停止する。失敗したときは、メッセージと詳細とログを表示し、「もう一度実行」を選べる。
  - スクリプトを実行するのは、この操作と`kamado sync`だけである。`kamado ui`を開いただけでは実行しない。
- 画面の部品（`packages/kamado/client`）は、パッケージのビルド（`yarn build`）で`dist/ui`にまとめられる。`yarn dev`（`tsc --watch`）では、画面は再ビルドされない。

## 並び順

ナビゲーション（`nav()`）と`pages`の並びは、メタの`order`で決まる。`order`は、front matter・`export const meta`・sidecar `.json`・`pages.overrides`の`meta`のどれにも書ける。優先順位はほかのキーと同じである。`pages.overrides`の項目の順は、並びに影響しない。

- `order`は兄弟ページの間だけで比較される。兄弟ページとは、`parent`（`kamado pages`の一覧にある）が同じページのことである。ディレクトリの`index`のページは、そのディレクトリを表すものとして、ほかの兄弟ページと並ぶ。
- 兄弟ページは`order`の昇順に並び、`order`がないページは0として扱われる。同じ値どうしはURLの自然順になる（`index`が先で、数字の部分は数値として比較する）。`pages`は、この順にツリーをたどった並び（親が先、続けて子）になる。
- ディレクトリの位置は、その`index`のページ（ファイルのあるページでも仮想ページでも）の`order`で決まる。`index`のページがないディレクトリは0として扱われる。位置を指定したいときは、そのディレクトリを仮想ページにして`order`を書く。
- 値は、数値か、`parseFloat`で解釈できる文字列（`"03"`は3）で書く。数値にならない値は0として扱われ、エラーにはならない。ファイルに書いた値は変更されない。
- `order`を書かないページは0なので、正の値を書いたページは、書かないページの後ろに並ぶ。先頭に出すには負の値を書く。

```html
---
title: 会社情報
order: -1
---
```

スプレッドシートなどの行の順を取り込むときは、行の番号を`meta.order`に書いて返す（`kamado sync`は、`order`をほかのメタのキーと同じように適用する。下の「同期スクリプトの書き方」を参照）。戻り値の配列の順は、並びに影響しない。

## 同期スクリプトの書き方

スプレッドシートなどkamadoの外部にあるデータと、サイトのディレクトリマップ（ページの一覧）を同期するための仕組みである。スクリプトを1つ書いて設定に登録すると、`kamado sync`と、`kamado ui`の画面の「同期」ボタンから実行できる。

- 取り込み（外部 → kamado）: スクリプトが、外部データのページ（`read`）を返す。kamadoが現在の一覧との差分（追加・削除・URLの移動・仮想化・メタの変更）を検出し、確認を経て、ローカルリポジトリのファイルに適用する。
- 書き出し（kamado → 外部）: スクリプトに、外部データの現在の内容を返す処理（`read`）と、外部に書き込む処理（`write`）を書く。kamadoが外部データとの差分を検出して表示し、承認されたあとにだけ`write`を呼び出す。

どちらの場合も、差分を判定するのはスクリプトではなくkamadoである。スクリプトの役割は、対応する範囲の指定（`select`）、外部データの現在の内容の取得（`read`）、外部への書き込み（`write`）だけである。

### 登録と実行

`kamado.config.jsonc`の`ui.syncFunctions`に、操作ごとに`name`・`label`・`script`を書く。

```jsonc
{
	"ui": {
		"syncFunctions": [
			{
				"name": "export-sheet",
				"label": { "ja": "シートへ書き出す", "en": "Export to the sheet" },
				"script": "./scripts/sheet-export.mjs",
			},
			{
				"name": "import-sheet",
				"label": { "ja": "シートから取り込む", "en": "Import from the sheet" },
				"script": "./scripts/sheet-import.mjs",
			},
		],
	},
}
```

- `name`は、空でなく、操作ごとに異なる文字列にする（文字の制限はない）。`kamado sync <name>`のように指定する。
- `label`は画面に表示する名前で、必須である。文字列か、言語（`en`・`ja`）をキーにした文字列のオブジェクトで書く（画面の言語、`en`、`name`の順に探す）。
- `script`は、設定ファイルのあるディレクトリからの相対パスで書く（絶対パスも可）。
- スクリプトは、同期を実行したときだけ実行される。`kamado build`・`kamado server`・`kamado pages`と、`kamado ui`の起動・読み込みでは実行されない。

```sh
kamado sync import-sheet          # 差分を表示し、yと答えると適用する
kamado sync import-sheet --yes    # 確認なしで適用する（端末以外では確認できないので、--yesを付ける）
kamado sync ./scripts/sheet-import.mjs   # 登録していないスクリプトをパスで指定する（コマンドを実行したディレクトリからの相対パス）
```

`--yes`（`-y`）を付けると、差分の要約は表示されず、適用した件数だけが表示される。適用せずに差分を見たいときは、`--yes`を付けずに、端末以外（標準入力を端末に接続しないなど）で実行する。この場合は要約を表示し、適用せずにエラーで終了する。

要約には、まず合計の行を表示し、種類が2つ以上あれば種類ごとの件数の行（`by kind: 2 deleted, 3 added, 247 keys changed`）を続ける。一覧は先頭の200件までで、超えるときは、残りの件数を種類ごとに添えた行（`... and 50 more (3 added, 47 keys changed; all of them: --out <file>)`）を表示する。

`--out <file>`を付けると、すべての変更の行と、未コミットのファイル名のすべてを`<file>`に書き込む。書き込むのは確認を求める前（適用より先）で、`--yes`のときも書き込む。相対パスは、コマンドを実行したディレクトリを基準に解決される。差分がなければ書き込まない。端末以外で`--yes`も付けずに実行したときは、書き込んでからエラーで終了するので、適用せずに全件を確かめられる。

`kamado sync <引数>`は、引数が`name`に一致すればその操作を実行し、一致しなければパスとして解釈する。ログと差分の要約は標準エラーに出力される。終了コードは次のとおり。

- 0: 終わったとき（適用した・差分がない・確認で`n`と答えた）
- 1: 失敗したときと、適用できなかったとき
- 130・143・129: `Ctrl-C`（`SIGINT`）・`SIGTERM`・`SIGHUP`（端末を閉じた）で停止させたとき。実行中でも、確認の質問の途中でもキャンセルになる。差分がなかった場合や`n`と答えた場合も、先にシグナルが届いていればこのコードになる。適用（書き出し）を終えたあとに届いた場合は0

`kamado ui`では、ヘッダーの「同期」ボタンから操作を選ぶ。実行中はログが表示され、終わると差分の確認が表示される。

**同期では、あなたのスクリプトがあなたの権限で実行される**。認証情報（APIのキーなど）は環境変数で渡し、スクリプトやリポジトリに書かない。スクリプトは、`kamado`を実行したプロセスの環境変数を引き継ぐ。

### スクリプトの形

スクリプトはESMのモジュールで、オブジェクト`{ select?, read?, write? }`をdefault exportする。`kamado`はスクリプトを変換しないので、Nodeが直接読み込めるJavaScript（`.mjs`、または`"type": "module"`のパッケージの`.js`）にする。`write`があれば書き出し、なければ取り込みになる（取り込みには`read`が必要）。

```js
// scripts/sheet-import.mjs（取り込み）
/** @type {import('kamado').SyncImport} */
export default {
	read: async (pages, ctx) => {
		ctx.log('info', `${pages.length} pages now`);
		return rows; // 外部データのページ（下の「戻り値」）
	},
};
```

```js
// scripts/sheet-export.mjs（書き出し）
/** @type {import('kamado').SyncExport} */
export default {
	read: async () => rowsOfTheSheet, // 外部データの現在の内容。省略すると、差分は表示されない
	write: async ({ rows, changes }, ctx) => {
		// 承認されたあとにだけ呼び出される。外部への書き込みは、ここだけで行う
	},
};
```

| メンバー | 役割                                                                                                                                                                                                                                                                               |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `select` | ローカルリポジトリのうち、外部データが対応する範囲（ページと、各ページで対応するメタのキー）を返す。省略すると、全ページの全項目が範囲になる。範囲の外は変更しない                                                                                                                 |
| `read`   | 外部データにあるページを返す（`SyncPage`の配列）                                                                                                                                                                                                                                   |
| `write`  | 書き出しの処理の本体。`({ rows, changes?, pages }, ctx)`で呼び出される。`rows`は`select`の結果（省略したら全ページ）、`changes`は確認に表示した差分（`read`があるときだけ）、`pages`は全ページ。`read`と同じプロセスで実行されるので、`read`で保持した値（認証、行の位置）を使える |

型は`kamado`からimportできる。`SyncScript`・`SyncImport`・`SyncExport`・`SyncWriteInput`・`SyncPage`・`SyncContext`・`Label`がある（TypeScriptなら`import type { SyncImport } from 'kamado'`）。

第1引数`pages`（`select`と`read`が受け取る）は、同期を始めた時点のローカルリポジトリのファイルから作った、全ページの配列である。`kamado pages`が書き出す一覧と同じ形式・同じ順で、1件は次のとおり（型は`PageMapEntry`）。

| フィールド                              | 意味                                                                                                                                                                                                           |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `url`                                   | ページのURL（`/`、`/about/`、`/about/history.html`）。`/`で始まる                                                                                                                                              |
| `inputPath`                             | ページのファイルの絶対パス。ファイルのない仮想ページは`null`                                                                                                                                                   |
| `outputPath`                            | 書き出される場所の絶対パス（仮想ページは書き出されないが、書き出されるとした場合の場所が入る）                                                                                                                 |
| `fileSlug`・`filePathStem`・`extension` | ファイル名から決まる値（`extension`は`.html`・`.tsx`など。仮想ページは`null`）。`index`のページの`fileSlug`は親のディレクトリの名前で、ルートでは入力ディレクトリの名前（`src`など）になる。同期では参照しない |
| `depth`・`parent`                       | URLの階層の深さと、親のディレクトリのURL（ルートは`null`）                                                                                                                                                     |
| `virtual`                               | `pages.overrides`だけにあるページ（ファイルがなく、URLだけのページ）なら`true`                                                                                                                                 |
| `meta`                                  | ページのメタ（front matter・sidecar・`pages.overrides`をマージした全キー）。値はJSON                                                                                                                           |

第2引数`ctx`:

- `ctx.log(type, message)`は、`type`が`'info'`・`'warn'`・`'error'`の1行を、実行中の画面と`kamado sync`の標準エラーに出力する。2,000文字を超える行は切り詰められる。画面は最新の1,000行だけを保持し、古い行は破棄して、破棄した行数を表示する。`kamado sync`の標準エラーには、すべての行が出力される。制御文字は、目に見える文字に変換して出力される。標準エラーの行は`[info] メッセージ`の形になる。
- `ctx.inputDir`は、`dir.input`の絶対パスである。シートに載せるパスを、マシンに依存しない相対パスにするために使う（`path.relative(ctx.inputDir, page.inputPath)`）。

スクリプトの標準出力・標準エラーは、端末にそのまま出力される。標準入力は読み取れない。スクリプトは、設定ファイルのあるディレクトリで実行される。相対パス（`readFile('./data.csv')`）は、`kamado`をどこから実行しても、設定ファイルのあるディレクトリを基準に解決される。スクリプトの隣のファイルは、`new URL('./data.json', import.meta.url)`でも指定できる。

### 戻り値（`select`と`read`）

`select`と`read`は、どちらもページの配列を返す（`undefined`・`null`・配列でない値は失敗になる）。何も変えないときは、現在の一覧（`pages`）をそのまま返す。

配列の1件（`SyncPage`）は`{ url, inputPath?, virtual?, meta? }`である。`pages`の1件をそのまま返してもよい（この4つだけを参照し、ほかのフィールドは無視する）。配列の順に意味はない。

#### 範囲（`select`）

`select`は、外部データが対応する範囲を決める。範囲の外は変更されない。たとえばシートに`title`の列しかないとき、`select`で`title`だけを返すと、取り込みでも書き出しでも、ほかのキー（`layout`など）が削除されたり、毎回「変更」と表示されたりしない。

```js
export default {
	// シートの列はtitleだけ。対象のページは /products/ の下だけ
	select: (pages) =>
		pages
			.filter((page) => page.url.startsWith('/products/'))
			.map((page) => ({
				url: page.url,
				inputPath: page.inputPath,
				meta: { title: page.meta.title },
			})),
	read: async () => await rowsOfTheSheet(), // 同じ範囲の、シートの現在の内容
};
```

- 省略すると、全ページの全項目（`virtual`と`meta`の全キー）が範囲になる。
- 取り込みでは、`select`は範囲を決めるだけで、その値は使われない（`meta`は、キーの名前が範囲になる）。
  - `select`が返さなかったページは残る。`select`の行にない項目（`virtual`・`meta`）と、`select`の`meta`にないキーは、現在のまま残る。
  - `select`が返したページを`read`が返さなければ、そのページは削除される。`read`が範囲の外のページを返すとエラーになる。
- 書き出しでは、`select`の値が、書き出す値そのもの（`write`の`rows`）になる。
  - `read`が返す外部データと比較し、異なる箇所が差分になる。
  - `select`に含まれないキーは範囲の外なので、`read`の行にだけあっても無視する（外部から削除する差分にはしない）。書き出しで外部のキーを消したいときは、`write`の中で消す。
- `select`に、ローカルリポジトリにないページを入れるとエラーになる。
- 値の型の変換（数値を文字列にするなど）は、`read`と`write`で行う。`select`では絞り込みだけをする。

適用したあとに同じ同期をもう一度実行すると、`select`の結果と`read`の結果が一致するので、差分は空になる。

1件の各フィールドは次のとおり。

- `url`: 必須。`/`で始まる文字列。同じ`url`は2回書けない。
- `inputPath`: ページのファイルの場所。`dir.input`からの相対パス（`/`区切り。`about/index.html`）か、`dir.input`の中の絶対パスで書く。`null`か省略は「指定しない」を意味する。同じ`inputPath`は2回書けない。`virtual: true`の行には書けない。
- `virtual`: ファイルのないページなら`true`、ファイルのあるページなら`false`。既存のページでは、省略は「変えない」を意味する。**新しいページでは必須**。
- `meta`: そのページのメタの全体。書いたキーは、値が違えば書き換えられ、なかったキーは追加され、**書かなかったキーは削除される**。`meta`自体を省略すると、メタは変更されない。値はJSON（文字列・数値・真偽値・`null`・配列・オブジェクト）である。`"1"`と`1`は別の値として扱われるので、型はスクリプトで合わせる。空の文字列`''`と、キーがないことも区別される（`title: ''`と書くと、`title`は空の値になる）。シートの空のセルをキーがないものとして扱うなら、そのキーを`meta`に入れない。

#### ページの対応付け

kamadoは、返された行が現在のどのページに対応するかを、次の順で決定する（ページの内容が似ているかどうかは判定に使わない）。

1. 行の`inputPath`が現在のページのファイルと同じなら、同じページとみなす。`url`が違えば、URLの移動になる（ファイルも新しいURLの場所へ移動する）。
2. 1で一致せず、行の`url`が、まだ対応の決まっていない現在のページの`url`と同じなら、同じページとみなす。
3. どちらにも一致しない行は、新しいページになる。`virtual: true`なら仮想ページを作る。`virtual: false`なら、`inputPath`があればその場所に、なければURLの場所にファイルを作る（`.html`は空のファイル。メタはそのファイルに書き込む）。
4. どの行にも一致しない現在のページは、削除になる（ファイルも削除される）。

このため、**URLを書き換えても本文を残したいなら、`inputPath`の列を残して返す**。`inputPath`を返さないと、URLを変えた行は、古いページの削除と、空の新しいページの作成になる。

URLがファイルの場所で決まるページ（ほとんどのページ）では、`inputPath`を変えても何も移動しない（ファイルを移動するとURLが変わるため。ページを移動するには`url`を変える）。URLを変えたあと、古い`inputPath`のまま同じ戻り値をもう一度返しても、何も変わらない。URLが`pages.outputPathField`のキーで決まるページだけは、`inputPath`を変えるとファイルが移動する。

仮想ページを実体化する（ファイルのあるページにする）には、`virtual: false`を返す。ファイルのあるページを仮想化する（ファイルとsidecarは削除され、メタは`pages.overrides`に残る）には、`virtual: true`を返す。仮想化には`pages.overrides`の設定が必要である。

#### 返してはいけないもの（全件まとめて報告され、何も適用されない）

報告の`row N (<url>)`のNは、`read`が返した配列のN番目の行を指す（1から数える）。`select`の行は`select row N`と表示される。報告は、行そのものの誤り（行の順）が先で、そのあとに、ページの対応付けで見つかった誤り（新しいページの`virtual`の省略、編集できないキーの変更）が続く。

次のどれかに該当する戻り値は使えない。

- `select`・`read`の戻り値が配列でない（失敗になる）。行がオブジェクトでない。
- `select`の行が、ローカルリポジトリのページでない。取り込みの`read`の行の`url`・`inputPath`が、範囲の外のページと同じである。
- `url`がない。`url`が`/`で始まらない。同じ`url`が2回ある。
- 同じ`inputPath`が2回ある。`inputPath`が文字列か`null`でない。`inputPath`が`dir.input`の外にある。
- `virtual`が真偽値でない。`virtual: true`の行に`inputPath`がある。新しいページの`virtual`を省略している。
- `meta`がオブジェクトでない。
- 既存のページが仮想ページで、行に`inputPath`があるのに`virtual: false`を書いていない（ファイルのあるページにするのかどうかを、`virtual`で明示する必要がある）。
- 編集できないキー（YAMLのアンカーを使ったfront matterなど）の値を、変更・削除している。

### 例

外部パッケージなしで試せるように、JSONのファイルを「外部データ」に見立てた例を示す。

```js
// scripts/export.mjs（書き出し）
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// the file next to the script: a relative path would be relative to the directory of the config file
const SHEET = new URL('./sheet.json', import.meta.url);

/**
 * 書き出す行。`select`（書き出したあとの内容）と`write`（書き込む内容）に使う。
 * @param {import('kamado').PageMapEntry[]} pages
 * @param {import('kamado').SyncContext} ctx
 */
const toRows = (pages, ctx) =>
	pages.map((page) => ({
		url: page.url,
		// マシンに依存しない、dir.inputからの相対パス。仮想ページはnull
		inputPath:
			page.inputPath === null ? null : path.relative(ctx.inputDir, page.inputPath),
		virtual: page.virtual,
		// 実際のシートでは、よく見るキー（titleなど）を列にする。ここでは全キーを書く
		meta: page.meta,
	}));

/** @type {import('kamado').SyncExport} */
export default {
	// 書き出す範囲と値。書き出しでは、この値が外部に書き込まれる
	select: toRows,
	// 外部データの現在の内容。kamadoがselectの結果と比較して、差分を確認に表示する
	read: async () => JSON.parse(readFileSync(SHEET, 'utf8')),
	// 承認されたあとにだけ呼び出される。外部への書き込みは、ここだけで行う
	write: async ({ rows }, ctx) => {
		writeFileSync(SHEET, JSON.stringify(rows, null, '\t'));
		ctx.log('info', `wrote ${rows.length} rows`);
	},
};
```

```js
// scripts/import.mjs（取り込み）
import { readFileSync } from 'node:fs';

const SHEET = new URL('./sheet.json', import.meta.url);

/** @type {import('kamado').SyncImport} */
export default {
	// selectは省略している（全ページの全項目が範囲）。シートに一部のキーしかないなら、selectで絞る
	read: async (pages, ctx) => {
		const rows = JSON.parse(readFileSync(SHEET, 'utf8'));
		ctx.log('info', `${rows.length} rows in the sheet`);
		return rows.map((row) => ({
			url: row.url,
			// 書き出したinputPathを残す。URLを書き換えた行が、移動として扱われる
			inputPath: row.inputPath,
			virtual: row.virtual,
			// メタの全体。ここにないキーは削除される（書き出したメタをそのまま返せば、何も変わらない）
			meta: row.meta,
		}));
	},
};
```

`SHEET`は、スクリプトの隣のファイルを指す。`readFileSync('./sheet.json')`のように相対パスで書くと、設定ファイルのあるディレクトリを基準に解決される。

書き出しで`read`を省略すると、差分は表示できない。確認には対象の件数だけを表示し、毎回確認を求める。`read`の行がリポジトリのページに一致し、そのページが`select`の範囲の外なら、その行は無視する（範囲の外は変更しない）。外部からの「削除」になるのは、サイトに存在しないページの行だけである。最小の書き出しスクリプトは、`select`も省略した`{ write }`である。この場合は、全ページを`write`に渡し、毎回確認だけを求める。

Google Sheetsを使う場合のスクリプトの骨組みは、次のとおり（`googleapis`はこのプロジェクトにインストールする。認証情報は環境変数で渡し、リポジトリには入れない）。

```js
import path from 'node:path';

import { google } from 'googleapis';

// GOOGLE_APPLICATION_CREDENTIALS（サービスアカウントの鍵のパス）とSHEET_IDを環境変数に設定しておく
const auth = new google.auth.GoogleAuth({
	scopes: ['https://www.googleapis.com/auth/spreadsheets'],
});
const sheets = google.sheets({ version: 'v4', auth });

// シートの列はurl・inputPath・virtual・titleの4つ。selectで、この範囲だけに絞る
const select = (pages, ctx) =>
	pages.map((page) => ({
		url: page.url,
		inputPath:
			page.inputPath === null ? null : path.relative(ctx.inputDir, page.inputPath),
		virtual: page.virtual,
		meta: { title: page.meta.title ?? '' },
	}));

/** シートの行をSyncPageに変換する（取り込みと書き出しのreadで使う） */
async function readSheet() {
	const answer = await sheets.spreadsheets.values.get({
		spreadsheetId: process.env.SHEET_ID,
		range: 'pages!A2:D',
	});
	return (answer.data.values ?? []).map(([url, inputPath, virtual, title]) => ({
		url,
		// 空のセルは空の文字列で渡される
		inputPath: inputPath === '' ? null : inputPath,
		virtual: virtual === 'TRUE',
		meta: { title: title ?? '' },
	}));
}

/** @type {import('kamado').SyncExport} */
export default {
	select,
	read: readSheet,
	write: async ({ rows }, ctx) => {
		const header = ['url', 'inputPath', 'virtual', 'title'];
		const values = rows.map((row) => [
			row.url,
			row.inputPath ?? '',
			row.virtual,
			row.meta.title,
		]);
		await sheets.spreadsheets.values.update({
			spreadsheetId: process.env.SHEET_ID,
			range: 'pages!A1',
			valueInputOption: 'RAW',
			requestBody: { values: [header, ...values] },
		});
		ctx.log('info', `wrote ${values.length} rows`);
	},
};
```

取り込みのスクリプトは、同じ`select`と`readSheet`を使い、`write`のない`{ select, read: readSheet }`にする（`select`と`readSheet`を別のモジュールに置けば、取り込みと書き出しの2つの操作で使い回せる）。シートの空のセルは空の文字列で渡されるので、`inputPath`は空なら`null`にし、`virtual`は文字列`"TRUE"`・`"FALSE"`を真偽値に変換する。メタのキーの空のセルについては、キーを入れないか、空の文字列を値にするかを決める（前述のとおり、別の値として扱われる）。

### 書き出しと取り込みを繰り返すときの注意

- シートに`url`と`inputPath`の列を残す。取り込みでは、書き出したときの`inputPath`をそのまま返す。
- 値の型はスクリプトで合わせる。シートの数値や真偽値は、文字列で渡されることが多い。メタの`1`と`"1"`は別の値として比較され、違えば書き換えられる。
- 取り込みの前にコミットしておく。結果は`git diff`と`git status`で確かめる。不要なら、変更・削除されたファイルを`git restore <ファイル>`で戻し、取り込みが追加したファイル（`git status`で`??`と表示される）を消してから、シートを直して取り込み直す。`git restore .`や`??`のファイルをまとめて消すことは、取り込みと関係のない変更やファイルも失う。`git reset`は、`--hard`を付けなければファイルの内容を戻さない。同期は、シートとリポジトリの両方の変更をマージしない。書き出したあとにリポジトリで足したページや値は、次に`read`が返した一覧になければ、範囲の中に限り削除される。
- 2つのページが互いのURLを取る行（入れ替え）では、適用の前後で`url`と`inputPath`の組の一覧が同じになる。そのため、同じ戻り値をもう一度返すと、再び入れ替わる。取り込みのたびに、渡された一覧から戻り値を作り直す使い方では起きない。

### 確認と失敗時の動作

- 差分があると、適用の前に要約を表示する。要約には、削除・URLの移動・ファイルの移動・仮想化・実体化・追加・メタの変更の件数と一覧が含まれる。承認は全体に対して1回である。差分がなければ、確認を求めずに終わる（画面には「変更はありません」と表示される）。
- 要約の警告には、コミットされていない変更（まだコミットしていない新しいファイルと、gitの対象外のファイルも含む）があるファイルの名前を表示する。gitが使えないときは「gitで戻せない」と、gitが失敗したり時間内に応答しなかったりして確認できないときは「gitで戻せるかは分からない」と表示する。適用後には戻し方を表示し、戻せないファイルがあれば名前をもう一度表示する（追加されたファイルがその移動先かもしれないので、消す前に確かめる）。警告の対象は、削除・仮想化・移動によって元の場所からなくなるファイルと、同期が書き換える`pages.overrides`である。`pages.overrides`を書き換えるのは、次のときである。
  - 仮想ページを削除・追加・仮想化・実体化するとき
  - 仮想ページのキーを変えるとき
  - ファイルのあるページのキーのうち、`pages.overrides`に書き込むキー（すでにそこにあるキーと、`newKeyOrigin`が`overrides`の新しいキー）を変えるとき
  - `pages.overrides`に項目があり、ファイルもあるページを削除するときと、そのURLを移動するとき
- 書き出しの確認では、外部データが変わることを示して、同じ要約を表示する（ローカルリポジトリのファイルは変わらないので、未コミットの警告はない）。`read`がなければ、差分の代わりに対象の件数を表示し、毎回確認を求める。`kamado sync`では、`y`と答えると書き出す（`--yes`で省略できる）。
- 適用は、すべて適用されるか、1つも適用されないかのどちらかである。スクリプトの実行中や確認を待つ間にファイルが変更されていたら、何も適用せずに通知する。その場合は、もう一度実行する。書き出しでも、`write`の前にローカルリポジトリのページを再度読み込み、変更されていれば何も書き込まない。確認の間に**外部データが変わっても、kamadoは検出できない**（必要なら`write`の中で読み直す）。
- スクリプトが失敗したときは、何も適用しない。画面には「同期に失敗しました」と、メッセージ・詳細（スタック）・ログが表示され、「もう一度実行」を選べる。`kamado sync`は標準エラーに出力し、終了コード1で終了する。実行にタイムアウトはない（停止するにはキャンセルする）。次の場合は、いずれも失敗になる。
  - 例外を投げた、Promiseがrejectした、捕捉されない例外が発生した。
  - `read`の結果を返す前に終了した（`process.exit()`は、終了コードが0でも失敗になる）。
  - 読み込みに失敗した、default exportがオブジェクトでない、`read`も`write`もない。
  - `select`・`read`が配列を返さない（`undefined`・`null`、JSONに変換できない値を含む）。
- `write`が失敗したとき（書き出しの途中）は、ローカルリポジトリは変わらないが、**外部データは途中まで書き込まれている可能性がある**。kamadoは外部データを元に戻さず、後処理もしない（必要なら`write`の中で`try`/`catch`する）。画面と`kamado sync`は、その可能性があることを表示する。もう一度実行すると、`read`が外部データの現在の内容を読み込むので、書き込めなかった残りの差分だけが表示される。`SyncError`の`phase`は`write`になる。
- 実行中（`select`・`read`・`write`の実行中）に画面の「キャンセル」か`Escape`を押すと、確認のあとでスクリプトのプロセス（と、スクリプトが起動したプロセス）を停止する。`write`の実行中は、外部データが途中まで書き込まれた状態になる可能性があることを確認に表示する。差分の確認の「キャンセル」では、確認を求めずに直ちに閉じ、待機中のスクリプトのプロセスを停止する。`kamado sync`の`Ctrl-C`では、直ちに停止する（`write`の実行中なら、外部データが途中まで書き込まれている可能性があることを表示する）。

### スクリプトが起動したプロセス

スクリプトは、新しいプロセスグループの先頭で実行される。スクリプトが起動したプロセス（`child_process`で起動した`git`やCLIなど）も同じグループに入る。このグループは、同期が終わったとき（成功・失敗・キャンセル）と`kamado`が終了したとき（Ctrl-C、端末を閉じる、強制終了を含む）にまとめて停止する。`execSync`などでスクリプトがふさがっていても停止する。書き出しの確認を待つ間は停止しない。

- 停止は`SIGKILL`で行う。スクリプトと、起動したプロセスの、シグナルのハンドラーや`finally`は実行されない（`git`の実行中に停止すると、`.git/index.lock`が残ることがある）。
- 同期のあとも残したいプロセスは、`spawn(command, args, { detached: true, stdio: 'ignore' }).unref()`で起動する（別のグループになる）。`exec`と`execFile`は`detached`を引き継がない。`stdio`が既定のパイプのままだと、スクリプトのプロセスがなくなったあと、出力した時点で終了することがある。
- `sudo`などで別のユーザーになったプロセスは、停止できない。
- スクリプトは制御端末を持たない。`/dev/tty`を開けないので、`ssh`のパスワード入力のように端末で入力を求める処理は失敗する。認証情報は環境変数で渡す。端末の`Ctrl-C`と`Ctrl-Z`は、スクリプトに直接は届かない（`Ctrl-C`は`kamado`が受けてグループを停止する。`Ctrl-Z`で`kamado sync`を中断しても、スクリプトは中断されない）。

### よくある間違い

- 行の順をページの並びにしたいのに、配列の順だけで返す（配列の順は並びに影響しない）。`meta.order`に行の番号を書く。
- 取り込みで、`select`の範囲のページを`read`が返さない（**範囲のページのうち、返さなかったものは削除される**）。シートに一部のページしかないなら、`select`でそのページだけに絞る。
- 取り込みの`meta`に変えたいキーだけを書いて、`select`で絞らない。**`select`の範囲のキーのうち、書かなかったものは削除される**。シートに一部のキーしかないなら、`select`でそのキーだけに絞る（`select`を省略すると、全キーが範囲になる）。
- 書き出しの`select`の値に、取り込み用の見本（`title: ''`など）を入れる（書き出しでは、`select`の値が書き出す値になる）。
- 新しいページに`virtual`を書き忘れる（エラーになる）。
- URLを書き換えたのに`inputPath`を返さない（削除と空のページの作成になり、本文が失われる）。
- `inputPath`に絶対パスを載せたシートをチームで共有する（絶対パスはマシンごとに違う）。`ctx.inputDir`からの相対パスにする。
- 書き出しで、`write`の前（`read`や`select`の中）に外部データへ書き込む。確認の前に書き込むと、承認もキャンセルも意味がなくなる。外部への書き込みは`write`の中だけで行う。
- スクリプトの中で`process.exit()`を呼び出す（失敗になる）。

## プログラムからの使用

```ts
import path from 'node:path';

import { build, pages, start, sync, ui } from 'kamado';

// All take the absolute path of the config file, not an object.
const config = path.resolve('kamado.config.jsonc');

const report = await build(config, { incremental: true });
console.log(report.pages.length);

// The pages of the plan, without building: URL, paths, depth, parent and meta of each.
const map = await pages(config, { incremental: true });
console.log(map.pages.filter((page) => page.depth <= 2).map((page) => page.url));

const server = await start(config);
console.log(server.location);
await server.close();

// The editor of the pages (what `kamado ui` runs): it listens until it is closed.
const editor = await ui(config, { open: false });
console.log(editor.url);
await editor.close();

// Runs a sync script (an operation of ui.syncFunctions by its name, or a file): an import applies
// the outside data to the site, and an export (a script with `write`) writes the site out.
// Without `yes: true` it changes nothing and throws (an export without `read` always throws).
const { applied, summary } = await sync(config, 'import-sheet', { yes: true });
console.log(applied, summary.counts);
```

`sync(config, target, options?)`は`kamado sync`と同じ動作をする。第2引数は、`name`かスクリプトのパスである。相対パスは、プロセスのカレントディレクトリを基準に解決される。オプションは次のとおり。

- `yes`: 確認なしで適用する。指定しないと、差分があれば何も適用せずに例外を投げる
- `cacheDir`
- `write`: `ctx.log`の行の出力先。既定は標準エラー
- `signal`: `AbortSignal`。中止すると、スクリプトと起動したプロセスを停止し、`kind`が`cancelled`の`SyncError`でrejectする（`write`の実行中なら`phase`は`write`）。適用済みの変更は残る。`sync()`はシグナル（`SIGINT`など）を扱わず、端末の`Ctrl-C`はスクリプトに届かないので、`SIGINT`を自分で処理して動き続けるプログラムは、これで中止する

スクリプトのプロセスの扱いは、`kamado sync`と同じである（上の「スクリプトが起動したプロセス」）。

戻り値は`{ applied, summary, direction }`である（`direction`は取り込みなら`import`、書き出しなら`export`）。失敗したとき（スクリプトの失敗、適用できない戻り値、適用の拒否、確認されていない差分）は、`SyncError`でrejectする。`SyncError`には、`kind`（`failed`・`invalid`・`cancelled`・`refused`・`unconfirmed`）と、`problems`・`failures`・`summary`・`scriptStack`・`phase`がある。`phase`は失敗した段階を示し、`write`なら外部データが途中まで書き込まれている可能性がある（`read`なら`write`が始まる前で、何も書き込んでいない）。

`ui()`のオプションは`port`・`open`・`cacheDir`・`write`（ログの行の出力先）・`uiDir`（画面の配布物。既定はパッケージの`dist/ui`）・`settingsFile`（画面の設定の保存先。既定は前述の場所）で、`{ url, close() }`を返す。`close()`は待ち受けを終了する（`build.incremental`のときは、plan cacheも書き込む）。`ui()`は`SIGINT`・`SIGTERM`・`SIGHUP`のハンドラーを登録し、受け取ると待ち受けと実行中の同期を停止して、プロセスを終了する（呼び出し元のプログラムも終了する）。

`build()`・`start()`・`pages()`・`ui()`の第1引数には、設定ファイルの絶対パスを渡す（設定ファイルのあるディレクトリが、相対パスの基準になるため）。対応しないオプションのキー（タイプミスを含む）を渡すと、`unknown option: <key>`の例外を投げる。

`pages()`のオプションは`incremental`と`cacheDir`で、`PageMap`（`docs/v3/RFC.md` §14.1）を返す。ファイルには書き込まない（必要なら、`JSON.stringify`して自分で書き込む）。

`build()`のオプションはCLIのフラグと同じである（`incremental`/`force`/`skipUnchanged`/`targets`/`jobs`/`cacheDir`）。

- `cacheDir`の相対パスは、設定ファイルのディレクトリを基準に解決される。CLIの`--cache-dir`はcwdが基準なので、同じ相対パスでも別のキャッシュを指す（`/`で始まるパスは同じ）。
- `targets`の相対パスは、設定ファイルのディレクトリを基準に解決される。globとパスの扱いはCLIと同じで、存在しないファイルは例外になり、どの入力にも一致しない指定は`report.warnings`に入る。

`report`には、各ページのURL・入出力のパス・状態（`built`/`cached`/…）・メタデータが入る。差分ビルドで`cached`になったページやスタイルの警告は、原因が残っている間は要約に再び表示される。

## 対応プラットフォーム

Rustのアドオン（`.node`）を使うので、プラットフォームごとにビルドが必要である。CI（`.github/workflows/rust.yml`）でビルドとテストをするのは、次の3つである。

| プラットフォーム          | 状態                                    |
| ------------------------- | --------------------------------------- |
| macOS arm64               | CIで確認（`macOS-latest`）              |
| Linux x64（glibc）        | CIで確認（`ubuntu-latest`）             |
| Linux arm64（glibc）      | CIで確認（`ubuntu-24.04-arm`）          |
| macOS x64                 | 対象だがCIでは確認していない            |
| Linux x64 / arm64（musl） | 対象だがCIでは確認していない            |
| Windows（ネイティブ）     | 非対応（WSL上のLinuxはLinuxとして扱う） |

Nodeは24.11以上が必要である（`engines`）。

## 開発

ビルド・テスト・ベンチマークの手順は`docs/v3/development.md`にある。
