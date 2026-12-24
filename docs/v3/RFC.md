# kamado v3 RFC

状態: 合意済み。17章の論点はユーザーが確認して確定した（`Html`型の実体は、実装して計測したうえで`Markup`クラスに決めた）。仕様の変更は、この文書を更新してから実装に反映する。v3はこのリポジトリの`kamado`パッケージで、v2は`v2`ブランチで保守している。

関連: `docs/v3/spike-results.md`（設計判断の根拠にした実測結果）。

## 1. 目的

10万ページ級のフルビルド・差分ビルド・開発サーバーの応答が最速で、かつミニマムな静的ビルドツールである。v2の基本機能を維持し、APIの破壊的変更を許容する。依存は最小限にする（Rustはstdのみ、npmランタイム依存はesbuild/hono/@hono/node-serverのみ）。

完成の定義: 実案件のプロジェクトが、v2と同じ基本要件を満たしてv3で動くこと（ビルド出力がv2と一致、開発サーバー、差分ビルド、v2機能の代替手段がそろっている）。

## 2. 破壊的変更の一覧

| #   | v2                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | v3                                                                                                                                                                                                                                                                                                                    | 移行                                                                                                                                                                                                                         |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | 設定は`kamado.config.{ts,js,...}`、`.kamadorc*`、`package.json`の`kamado`キー                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `kamado.config.jsonc`のみ                                                                                                                                                                                                                                                                                             | 設定をJSONCに書き直す。関数はすべて宣言的オプションに置き換わる                                                                                                                                                              |
| 2   | `defineConfig` / `mergeConfig` / `getConfig`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | JSON Schema（`$schema`）                                                                                                                                                                                                                                                                                              | `$schema`を設定の先頭に書く                                                                                                                                                                                                  |
| 3   | `compilers: (def) => [...]`とコンパイラのプラグインのインターフェース                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 組み込み。コンパイラの種類は`pages` / `styles` / `scripts`の3つ                                                                                                                                                                                                                                                       | 各セクションの設定に書き直す                                                                                                                                                                                                 |
| 4   | Pug（`.pug`）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 廃止                                                                                                                                                                                                                                                                                                                  | Pug → JSXの移行手順書                                                                                                                                                                                                        |
| 5   | ReactによるJSXレンダリング                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | kamado独自の静的JSX                                                                                                                                                                                                                                                                                                   | hooks（`useState`等）とContextを使っていたら書き直す。`external` / `jsxImportSource`は廃止                                                                                                                                   |
| 6   | `compileHooks`（main / layoutのbefore / compiler / after）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | 廃止                                                                                                                                                                                                                                                                                                                  | JSXのコンポーネントで書く                                                                                                                                                                                                    |
| 7   | `transforms`配列（独自transformを含む）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `html.*`の宣言的オプション                                                                                                                                                                                                                                                                                            | §9の対応表                                                                                                                                                                                                                   |
| 8   | `manipulateDOM`のhook、`ctx.getHref` / `ctx.baseURL`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `html.rules`                                                                                                                                                                                                                                                                                                          | §9                                                                                                                                                                                                                           |
| 9   | `injectToHead`の関数、`devServer.transforms`（関数）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `html.inject`（`mode: serve`を含む）                                                                                                                                                                                                                                                                                  | §9                                                                                                                                                                                                                           |
| 10  | `nav`の`filter` / `comparator`、`filterNavigationNode` / `navigationComparator` / `transformBreadcrumbItem`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | JSX側で配列を加工                                                                                                                                                                                                                                                                                                     | §7.3                                                                                                                                                                                                                         |
| 11  | `pageList(fn)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `pages.overrides`（外部JSON）                                                                                                                                                                                                                                                                                         | 関数の結果をprebuildでJSONに書き出す。並び順はメタの`order`で指定する（§4、§6）                                                                                                                                              |
| 12  | `globalData`の`.js`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `.ts` / `.mts` / `.js` / `.mjs`の実行するデータファイルになる（§3.2）。引数は`{ readFile, signal }`で、値はJSONに変換できるものに限る。ほかに対応する形式は`.json` / `.yml` / `.yaml`、文字列として読み込む`.html` / `.txt`                                                                                           | v2の関数の中身を、`readFile`を使うdefault exportの関数へ書き直す。計算だけならprebuildでJSONを生成してもよい                                                                                                                 |
| 13  | `onBeforeBuild` / `onAfterBuild`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 廃止                                                                                                                                                                                                                                                                                                                  | npm scriptsのprebuild / postbuild + `build.report` + 組み込みsitemap                                                                                                                                                         |
| 14  | `layouts.files`（オブジェクトで直接指定）、`contentVariableName`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `layouts.dir`のみ。`content` prop固定                                                                                                                                                                                                                                                                                 | —                                                                                                                                                                                                                            |
| 15  | prettier設定の自動読み込み（入力パスで幅が変わる）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `html.format`で指定。幅の設定はない（折り返さない）                                                                                                                                                                                                                                                                   | `printWidth`は廃止（指定するとエラー）。v2が幅90で折り返していた出力とは、折り返しの位置が一致しない                                                                                                                         |
| 16  | postcss（postcss.configのプラグイン、cssnano）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Rust自作のCSS処理。ユーザーのプラグインは非対応                                                                                                                                                                                                                                                                       | autoprefixer等が必要ならnpm scriptsで別に処理する                                                                                                                                                                            |
| 17  | `banner`に関数（`CreateBanner`）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 文字列とプレースホルダー                                                                                                                                                                                                                                                                                              | §8                                                                                                                                                                                                                           |
| 18  | `devServer.proxy.pathRewrite`が関数                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `rewrite: {from, to}`（正規表現）                                                                                                                                                                                                                                                                                     | —                                                                                                                                                                                                                            |
| 19  | YAMLの日付はfront matterだけ`Date`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | すべて文字列                                                                                                                                                                                                                                                                                                          | `formatDate()`に文字列を渡す                                                                                                                                                                                                 |
| 20  | `.yaml`のデータは無視                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `.yaml`も読み込む                                                                                                                                                                                                                                                                                                     | —                                                                                                                                                                                                                            |
| 21  | 本文中の`<?php ... ?>`がlinkedomにより削除される                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 処理命令のトークンとして保持する                                                                                                                                                                                                                                                                                      | v2のデータ損失を再現しない                                                                                                                                                                                                   |
| 22  | `@kamado-io/*`の6パッケージ                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `kamado` 1つ（全プラットフォームのネイティブのコアを同梱する。§18）と、lintルールの`@kamado-io/oxlint`（§7.2）                                                                                                                                                                                                        | importの指定を変える                                                                                                                                                                                                         |
| 23  | `kamado/compiler` `kamado/data` `kamado/files` `kamado/path` `kamado/utils/dom`等の内部export                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 廃止。プログラムAPIは`build()` / `start()` / `pages()` / `ui()` / `sync()`（と、`sync()`が投げる`SyncError`）のみ                                                                                                                                                                                                     | —                                                                                                                                                                                                                            |
| 24  | Windowsネイティブ                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 非対応（WSL2は対応）                                                                                                                                                                                                                                                                                                  | —                                                                                                                                                                                                                            |
| 25  | リクエストごとの再コンパイル（開発サーバー）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 依存ファイルのstatで判定して再利用する                                                                                                                                                                                                                                                                                | 挙動は同じ（結果は最新になる）                                                                                                                                                                                               |
| 26  | `enum` / `namespace`等を含むTS                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `.tsx`ページでは非対応（erasableな構文のみ）                                                                                                                                                                                                                                                                          | `const`オブジェクトに置き換える                                                                                                                                                                                              |
| 27  | `<title>`の中身は、文字参照を展開したうえでエスケープせずに出力される。`&amp;copy`は`&copy`になり、ブラウザでは©と解釈される。`&lt;/title&gt;`は`</title>`になり、`<title>`が意図より早く閉じて、以降がマークアップとして解釈される（タイトルに外部データが入るサイトではインジェクションになる）                                                                                                                                                                                                                                                                                                       | v2と同じ形で出力する（`A &amp; B`は`A & B`）が、展開すると意味が変わる`&amp;`（後ろの文字とつながって文字参照になる）と`&lt;`（後ろとつながって`</title`になる）だけは展開せずに残す                                                                                                                                  | 影響を受けるのは、v3の列に挙げた2つのパターンを含むタイトルだけ                                                                                                                                                              |
| 28  | `<script>`の開始タグの属性値に`><`を含むと本文が破損する（linkedomの文字列分割）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 再現しない（本文は常に生テキストとして出力する）                                                                                                                                                                                                                                                                      | —                                                                                                                                                                                                                            |
| 29  | `characterEntities`が出力全体（`<script>` `<style>`の中身、コメントを含む）の非ASCIIを置換する                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | テキスト・属性値・コメント・`<title>` / `<textarea>` / `<xmp>`だけを置換する。`<script>` `<style>`の中身は変更しない                                                                                                                                                                                                  | v2の出力はJS / CSSの文字列を破損させていた                                                                                                                                                                                   |
| 30  | 断片（`<html>` / `<!doctype`で始まらない本文）の途中に`<!doctype>`があると、linkedomがdoctype以外の内容を削除する                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 内容を削除しない（doctypeは先頭に出力する）                                                                                                                                                                                                                                                                           | v2のデータ損失を再現しない                                                                                                                                                                                                   |
| 31  | `imageSizes`で破損した画像を処理すると、どの画像かを示さないパーサーエラーになる                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | エラーメッセージに画像のパスを含める。`keepAuthored: true`で手書きの`width` / `height`を残せる                                                                                                                                                                                                                        | —                                                                                                                                                                                                                            |
| 32  | `<script>` / `<style>`の中身をprettierが整形し、minifyが有効なら、そのあと圧縮した結果に置き換える                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 中身は整形しない。minifyが有効なら圧縮する（出力はv2と同じ傾向になる）。`minify: false`、`minify.js: false`、esbuildが見つからないときは、ソースに書かれたまま出力する                                                                                                                                                | 整形済みの出力が必要なら、ソースのJSを整形して書く                                                                                                                                                                           |
| 33  | 先頭の`<?xml ... ?>`をlinkedomが削除する                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | 先頭の`<?xml ?>`は保持し、出力の先頭に置く（#21と同じ理由）。後ろに続くのが`<html`か`<!doctype`なら、`<?xml ?>`がないときと同じく文書として扱い、doctypeのルールも適用する（`<?xml ?>`、`<!DOCTYPE html>`、`<html>`の順に出力する）                                                                                   | 描画モードは移行前と同じ（標準モード）。XHTMLのdoctypeも`<!DOCTYPE html>`に正規化される                                                                                                                                      |
| 34  | `outputPathField`で指定した出力が`.html`以外の拡張子（`.htm`など）のとき、v2は出力の拡張子でコンパイラを選択するので、ページとして処理せず、front matter付きの入力をそのまま出力する                                                                                                                                                                                                                                                                                                                                                                                                                    | 拡張子にかかわらずページとして処理する。front matterを除き、整形・圧縮・doctypeのルールを適用する                                                                                                                                                                                                                     | v2の出力にあったfront matterが出力されなくなり、HTMLとして整形される（出力が変わる）                                                                                                                                         |
| 35  | 大文字で書かれた属性名（`CLASS`、`DATA-X`）を、linkedomは大文字のまま保持し、`getAttribute` / `removeAttribute` / セレクタ（`[data-x]` `.c`）の対象にしない。`setAttribute` / `classList.add`は、小文字の2つ目の属性を追加する（ブラウザは先頭の属性だけを使うので、元の`class`が無効になる）                                                                                                                                                                                                                                                                                                           | 属性名は大文字小文字を区別せず照合する（`html.includes`の`attr`と`bge-import`の`src`を含む）。`<p CLASS=c>`への`addClass`は、既存の`CLASS`の値に追加する（2つ目の`class`は追加しない）                                                                                                                                | 大文字の属性名があるページで、`setAttr` / `addClass`などの出力が変わる                                                                                                                                                       |
| 36  | `@import`の展開（postcss-import）が、`layer()`が2段以上ある取り込みに含まれる外部URLの`@import`を`b.a`の順に出力する。また、先頭に移動した`@layer`の文と外部URLの`@import`が、取り込んだ内容（`@layer`のブロックと文を含む）より先にレイヤーを宣言するため、レイヤーの順序が変わる。さらに、隣り合う無名の`@layer`ブロックを1つにまとめる。取り込みのあとにある`@import`は、エラーや警告を出さずに破棄する                                                                                                                                                                                              | `layer(a)`の中の`layer(b)`は`a.b`の順に出力する。宣言の順序がソースの順序と変わるときは`@layer name;`を追加する。名前が正しくない`@layer`は、宣言の順序の判定で数えない。無名の`@layer`は別のレイヤーのままにする。破棄した`@import`と、取り込みの順に負ける`@layer a, b;`の順は`kamado build`の要約で警告する（§10） | プロジェクトのCSSが`layer()`の入れ子、取り込みと`@layer`の文・外部URLの`@import`・取り込んだファイルの`@layer`の組み合わせ、無名の`layer`を使っていなければ出力は同じ。使っているときは出力の差を`MIGRATION.md` §6で確かめる |
| 37  | `@custom-media`の展開（postcss-custom-media）が、(1)循環する定義のうち循環ごとに1つの名前だけを未定義にし、残りの名前を展開する(2) `not screen and (a)`の定義を否定すると`screen, (a)`（どちらかに一致）になる(3)同じ名前の定義が別々の`@layer`にあると、優先度の高いレイヤーの定義を使う(4)定義を削除して空になった`@layer x {}`も削除する（レイヤー`x`の順序が変わりうる）(5)定義の中の`var(--x)`のような関数の引数も参照として扱い、循環とみなす(6) `--`だけの名前も定義する(7)一致しない定義（不正なクエリ、`foo(x)`のような関数を含むもの）の否定を、定義のまま出力する（`not (--x)`が機能しない） | Media Queries 5 §10に従う。(1)循環に含まれる定義はすべて未定義（参照は書かれたまま残す）(2)否定は`screen and (a)` (3)レイヤーにかかわらず、最後に書かれた定義を使う(4)空の`@layer x {}`は残す(5)関数の引数は参照として扱わない(6) `--`はCSS Values 4が予約する名前なので定義しない(7)否定は、常に一致する`all`になる  | 次のどれもなければ出力は同じ: 循環する定義、`not <media type> and ...`の定義をほかの条件と並べるか`not`の後や括弧の中で使う記述、別々のレイヤーでの同じ名前の定義、定義だけを書いた`@layer`ブロック                          |
| 38  | 開発サーバーが任意の`Host`のリクエストや、別サイトからのリクエストにもレスポンスを返す                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | ホスト名の検査（`localhost`・IP・`devServer.host`・`devServer.allowedHosts`以外には`403`を返す）とクロスサイトの検査（§12）                                                                                                                                                                                           | `localhost`以外の名前で開くなら`devServer.allowedHosts`に足す                                                                                                                                                                |
| 39  | 開発サーバーの`devServer.host: "localhost"`は、OSが最初に返すloopbackのアドレス（macOSでは`::1`）だけで待ち受ける。`http://127.0.0.1:<port>/`に接続できず、待ち受けていない側のアドレスの同じポートを別のプロセスが使用できる                                                                                                                                                                                                                                                                                                                                                                           | `127.0.0.1`と`::1`の両方で待ち受ける（§12）                                                                                                                                                                                                                                                                           | どちらかのアドレスで同じポートを別のツールが使っていると起動しない（`port <port> is already in use on <アドレス> (devServer.port)`）。そのツールを止めるか`devServer.port`を変える                                           |
| 40  | `kamado build <globs>`にディレクトリ、存在しないファイル、どのファイルにも一致しないglobを渡すと、エラーや警告を出さずに、何もビルドしない                                                                                                                                                                                                                                                                                                                                                                                                                                                              | 存在しないファイルはエラー（exit 1）にする。ディレクトリはその中のすべてをビルドする。対象が1つも選択されなかった指定は警告する（§13）                                                                                                                                                                                | 存在しないファイルのパスを直す                                                                                                                                                                                               |
| 41  | `pageList`を設定していないと、`breadcrumbs`と`titleList()`のタイトルは`__NO_TITLE__`（ページ一覧`pageAssetFiles`はメタを含まないため、front matterやsidecarに`title`があっても出力されない）                                                                                                                                                                                                                                                                                                                                                                                                            | ページのメタ（front matter・sidecar・`pages.overrides`のマージ後）の`title`を出力する。タイトルがないときだけ`__NO_TITLE__`を出力する（§7.3）                                                                                                                                                                         | 不要。`__NO_TITLE__`を前提にした出力があれば、v2の基準との差になる（MIGRATION §11）                                                                                                                                          |
| 42  | 引用符のない`url()`の中の`/*`（`url(x/*.png)`）を、cssnanoがコメントの始まりと読み、アドレスを途中で切った壊れたCSSを出力する                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `/*`はアドレスの一部として扱う（CSS Syntax §4.3）                                                                                                                                                                                                                                                                     | 不要。v2で壊れていた`url()`が、書いたとおりに出力される                                                                                                                                                                      |

## 3. 設定（`kamado.config.jsonc`）

形式はJSONCで、`//`と`/* */`のコメントと末尾カンマを使える。`$schema`を指定すると入力補完が使える。相対パスは、設定ファイルのディレクトリを基準に解決する。設定を別のファイルから取り込む仕組みを追加するときも、パスはそのパスが書かれたファイルを基準に解決する。タイプミスを見逃さないように、未知のキーはエラーにする。

```jsonc
{
	"$schema": "./node_modules/kamado/schema.json",
	"dir": { "input": "src", "output": "htdocs" }, // 既定は両方ともrootだが、同じだとエラー（出力が入力を上書きするため）。outputは必ず指定する
	"site": {
		"host": "example.com",
		"baseURL": "https://example.com/",
		"siteName": "Example",
		"siteNameEn": "Example",
	},
	// 未指定ならpackage.jsonのproductionから取得する

	"pages": {
		"files": "**/*.{html,tsx}", // 既定
		"ignore": ["_includes/**"],
		"outputExtension": ".html",
		"outputPathField": null, // meta / front matterのキー名。例: "path"
		"outputPathConflict": "warning", // "error" | "warning" | "silent"
		"layouts": { "dir": "_libs/layouts" },
		"alias": { "@": "_libs" }, // JSXのimportの別名（コンパイル時に書き換え）
		"define": { "process.env.NODE_ENV": "\"production\"" }, // 定数置換
		"overrides": "pages.overrides.json", // 外部JSON（§6）
	},
	"data": { "dir": "_libs/data", "values": {} },

	"html": {
		"doctype": true,
		"format": {
			"useTabs": true,
			"tabWidth": 2,
			"bracketSameLine": true,
		},
		"minify": {
			"booleanAttributes": true,
			"redundantAttributes": true,
			"scriptTypeAttributes": true,
			"styleLinkTypeAttributes": true,
			"css": true,
			"js": true,
		},
		"lineBreak": "\n",
		"encoding": "utf8", // "utf8" | "shift_jis"（§9.5）
		"serializer": "linkedom", // "linkedom" | "spec"（§9.6）
		"entities": "none", // "none" | "all" | { "©": "&copy;" }
		"imageSizes": { "enabled": true, "exclude": [], "keepAuthored": false },
		"rules": [], // §9.1
		"includes": [], // §9.2
		"inject": [], // §9.3
		"overrides": [], // [{ "pages": [glob], ...htmlの任意のオプション }]
		"onError": "silent", // "silent" | "warning" | "error"
	},

	"sitemap": {
		"output": "sitemap.xml",
		"include": ["**/*.html"],
		"exclude": [],
		"lastmod": "none",
		"changefreq": null,
		"priority": null,
	},

	"styles": {
		"files": "**/*.css",
		"ignore": [],
		"alias": { "@": "_libs" },
		"banner": "/*! rev. {{date:YYYY-MM-DD}} */",
		"sourcemap": "onServer",
		"minify": true,
	},
	"scripts": {
		"files": "**/*.{js,ts,jsx,tsx,mjs,cjs}",
		"ignore": [],
		"alias": {},
		"define": {},
		"banner": "",
		"sourcemap": "onServer",
		"minify": true,
		"target": "es2022",
	},

	"devServer": {
		"port": 3000,
		"host": "localhost",
		"allowedHosts": [],
		"open": false,
		"startPath": "/",
		"proxy": {
			"/api": {
				"target": "https://api.example.com",
				"rewrite": { "from": "^/api", "to": "" },
				"changeOrigin": true,
			},
		},
	},
	"build": {
		"jobs": "auto",
		"incremental": false,
		"cacheDir": null,
		"skipUnchanged": false,
		"report": null,
	},
	"ui": {
		// kamado uiの列の名前と説明（§14.2）。キーはメタのキー
		// labelは列の名前で、descriptionはホバー時と列メニューに表示する説明。どちらも文字列か、画面の言語（en・ja）をキーにしたオブジェクトで指定する。画面の言語、enの順に参照する。nullと空の文字列は、指定しない場合と同じ
		// newKeyOriginは、実在のページにまだないキーを追加するときの書き込み先。"inFile"（既定。ページのファイル）か"overrides"（そのページのpages.overridesの項目。§14.2「書き込み先（定義元）」）を指定する。"overrides"にはpages.overridesの設定が必要で、なければ設定エラーになる
		// kamado uiとkamado syncが参照し、buildとdevServerは参照しない
		"keys": {
			"title": {
				"label": { "ja": "タイトル", "en": "Title" },
				"description": "<title>とパンくずに使う",
			},
			"order": { "newKeyOrigin": "overrides" },
		},
		// kamado uiの列の既定の並び順（§14.2）。列の識別子（url・virtual・inputPath・outputPath・parent・depth・meta:<key>。ページの位置を決めるキーはmeta:order）の配列
		// 指定していない列は、既定の並び順で後ろに追加する。画面で並び順を保存した利用者には、保存した並び順を優先する
		"defaultKeyOrder": ["url", "meta:title", "meta:layout", "inputPath"],
		// kamado uiで左端に固定する列の既定値（§14.2）。識別子の配列で、指定した順に固定する。[]ならどの列も固定せず、指定しなければurlだけを固定する
		// 画面で固定する列を保存した利用者には、保存した設定を優先する
		"defaultFixedKeys": ["url", "meta:title"],
		// kamado uiの同期ボタンとkamado syncが実行する操作（§14.2）。nameは空にできず、重複もできない。labelは必須で、形式はkeysと同じ
		"syncFunctions": [
			{
				"name": "import-sheet",
				"label": { "ja": "シートから取り込む", "en": "Import from the sheet" },
				"script": "./scripts/sync-import.mjs",
			},
		],
	},
}
```

### 3.1 `pages.files`の空配列と、`scripts.files`との重複

`pages.files`が`[]`なら、ページは1件もない。`.html`も`.tsx`も処理せず、`styles`と`scripts`だけをビルドする。v2で`createPageCompiler`を使わずにCSS/JSだけを出力していた設定は、v3ではこのように書く。

`pages.files`が`.tsx`を含み、`scripts.files`も`.tsx`を含むと、同じ入力が二重に処理される。これを避けるため、v3は`scripts.files`から`pages.files`に一致するファイルを除外する（ページを優先する）。クライアント側の`.tsx`を`scripts`で扱う場合は、`pages.files`の範囲を狭める。

### 3.2 データファイル（`data.dir`）

`data.dir`の直下のファイルが、`props.data`のキーになる。サブディレクトリは再帰的に探索せず、`.`で始まるファイルは読み込まない。キーは拡張子を除いたファイル名で、同じキーのファイルが2つあればエラーにする。`data.values`は設定に書いた値なので、ファイルより優先する。

- 静的なデータ: `.json`・`.yml`・`.yaml`（値）、`.html`・`.htm`・`.txt`（文字列）。Rustが読み込む。
- 実行するデータ: `.ts`・`.mts`・`.js`・`.mjs`。ページと同じ方法でコンパイルし（`pages.alias`・`pages.define`、importの追跡）、Nodeが実行する。default exportの値、またはdefault exportの関数を呼び出して`await`した値が、キーの値になる。外部の入力（ファイル、HTTP、環境変数、時刻、乱数）を読み込んでよいのは実行するデータファイルだけで、コンポーネントでは読み込まない（§7.2）。
  - 関数は引数として`{ readFile, signal }`を1つ受け取る。`readFile(path)`はファイルをUTF-8の文字列として読み込み、読み込んだファイルを依存として記録する（相対パスは設定ファイルのあるディレクトリを基準にする）。`signal`は`AbortSignal`で、`timeout`を超えると中止される（`fetch(url, { signal })`に渡す）。`node:fs`で読み込んだファイルは記録されないので、変更しても再実行されない。
  - 自分自身、`import`したファイル、`readFile`で読み込んだファイルには、データファイルから書き込まない。書き込みは人による保存と区別できないので、開発サーバーがリクエストのたびに再実行する（§12）。
  - 値はJSONに変換できるものに限る（`null`・真偽値・有限の数・文字列・配列・プレーンオブジェクト）。`undefined`・関数・`Date`・`Map`・クラスのインスタンスなどはエラーにする（キー名と値のパスを示す）。
  - `export const maxAge = <秒>`: 実行からの経過時間がこの値を超えたら、開発サーバーが再実行する。指定しなければ、時間が経過しても再実行しない。
  - `export const timeout = <秒>`: 実行の制限時間（既定60秒）。超えたら失敗として扱う。この値はモジュールを読み込んだあとに参照するので、トップレベルの`await`が終わらないファイルは既定の60秒で停止する。
  - `maxAge`・`timeout`に表記の似た名前（`maxage`・`timeOut`など）のexportは、そのままでは無視されるので、失敗として扱う。ほかの名前のexport（型や補助的な定義）は参照されず、そのまま残る。default exportがPromiseの場合（`export default fetchNews()`）も失敗として扱う。この場合は関数に書き換え、ファイルの実行時に呼び出されるようにする。
  - `.d.ts`・`.d.mts`（型の宣言）はデータファイルとして扱わない。実行するデータファイルは、最大でCPUの数まで同時に起動する。
- 失敗: `kamado build`は毎回すべてを実行し、1つでも失敗（例外、タイムアウト、JSONに変換できない値）したら、ファイル名と理由を赤字で表示してexit 1で終了する。開発サーバーは、前回の値（ディスクのキャッシュを含む）があれば、警告を表示してその値を使い続ける。前回の値がなければ、そのキーを参照したページは500を返す。キーを参照したときに例外を投げるので、ほかのページは影響を受けない。
- ディスクのキャッシュ: 成功した値と、読み込んだファイルの状態を`<cacheDir>/data/<キーを URL エンコードした名前>.json`に書き込む。`cacheDir`は`build.cacheDir`か`--cache-dir`で指定する。既定はOSの一時ディレクトリの下の`kamado/<プロジェクトごとの名前>`で、manifestと同じ場所である。
  - 開発サーバーは、起動時にこのキャッシュを使って起動時間を短縮する。スクリプトと読み込んだファイルが変わっておらず、`maxAge`を超えていないデータファイルは実行しない。
  - 読み込めないキャッシュファイルと、形式が異なるキャッシュファイルは使わない（データファイルを再実行する）。
  - 削除されたデータファイルのJSONは削除しない（同じキーのデータファイルが再び追加されたときに、状態が一致すれば使える）。
  - APIのレスポンスを平文で保存するので、`cacheDir`をプロジェクトの中に指定するなら`.gitignore`の対象にし、コミットやCIのキャッシュの成果物に含めない。
- コンパイルの失敗: データファイルに構文エラーや解決できないimportがあると、`kamado build`はexit 1で終了し、開発サーバーの起動時なら起動の失敗として扱う。稼働中に（ファイルの追加や修正によって）発生した場合は、警告を表示し、前回の計画を使って動作を継続し、次のリクエストで再試行する。
- ログ: `--verbose`と失敗の表示には、ファイル名・キー・判断（実行した・キャッシュを返した・出力のハッシュが同じだった）・所要時間・ハッシュの先頭だけを出力し、値とURLは出力しない（APIのトークンやレスポンスをログに残さないため）。失敗の理由には、データファイルが投げた例外の`message`だけを500字まで出力し、スタックと`cause`は出力しない。kamado自身が値やURLを追加することはない。
- `kamado pages`と`kamado ui`は`data`を使わないので、データファイルを実行しない。

## 4. メタデータ

メタデータの定義元は4種類ある。優先順位は高い順に、`pages.overrides`、sidecar `.json`、ファイル内（`export const meta`またはYAML front matter）である。同じキーの値がオブジェクトでも再帰的にはマージせず、優先順位が上の値で全体を置き換える。

- TSX: `export const meta = { ... }`。RustがJSを実行せずに抽出する。
  - 値に書けるのはリテラルだけである（文字列、数値、真偽値、null、配列、オブジェクト、式を含まないテンプレートリテラル）。`as const`と`satisfies T`は許可する（型注釈の除去と同じ扱い）。式、変数参照、スプレッド、関数呼び出しはビルドエラーにする（行と列を示す）。
  - キー`__proto__`もビルドエラーにする。最上位のキーにも、値の中のオブジェクトのキーにも適用する。引用符の有無、文字列のエスケープ（`\x`の形と、バックスラッシュと`u`の形）、文字列の行継続、識別子のエスケープのどの表記でも同じである。エラーにするのは、オブジェクトリテラルの`__proto__: v`がプロパティではなくプロトタイプを設定し、抽出したメタとモジュールを実行して得る値が一致しなくなるためである。
  - 引用符なしの識別子のキーは、Unicodeエスケープ（バックスラッシュ、`u`、4桁の16進か`{}`の中のコード）を復号した名前をキーにする（`t\u0069tle`はキー`title`）。これはJavaScriptのプロパティ名と同じ扱いである。同じ名前を異なる表記で2回書いた場合は、同じキーの重複になる。`export const m\u0065ta`も`meta`を束縛する宣言として解釈する。
  - 文字列の`\u`のエスケープは、上位と下位のサロゲートのエスケープが続くとき（`\ud83d\ude00`。それぞれ`\u{d83d}`の形でも同じ）、1つの文字として解釈する（`\u{1f600}`と同じ）。対になっていないサロゲートは、書かれたまま残す。
  - TSXの識別子に使える文字は、UnicodeのID_Start・ID_Continue（と`$`・`_`。ID_ContinueにはU+200C・U+200D（ZWNJ・ZWJ）も加える）で判定する。`meta`に固有のルールではなく、キー、`meta`の名前、変数名、JSXのタグ名など、すべての識別子に適用する。
    - エスケープで書いた文字も直接書いた文字も同じ扱いで、JavaScriptの字句規則と一致する（`a·`は識別子、`a²`は識別子でない）。
    - 次の場合はJavaScriptと同じく構文エラーにする。
      - `\`のあとが`u`でない。
      - `\u`のあとが16進4桁でも`{}`の中の16進でもない。
      - コードポイントが文字に対応しない（サロゲート、U+10FFFF超）。
      - エスケープが表す文字をその位置の識別子に使えない（`a\u0020b`、先頭の数字）。
    - private名（`#\u0061`）の先頭のエスケープも、識別子と同じように解釈する。
  - 型の除去は、戻り値の型注釈があるアロー関数と`declare module 'x';`（本体のないambient module）にも対応する（Nodeの型除去と同じ）。
- HTML: 先頭のYAML front matter（`---`で囲む）。gray-matterと同じルールで解釈する: 先頭0バイト目（BOM可）から始まり、`---`の行で閉じる。その直後の改行を1つ除去し、中身が空なら`{}`とする。
  - fence（`---`の行）は、開始行も終了行も、行末に空白かタブがあってよい。エディタの設定や手作業の編集で入りやすく、gray-matterも同じように解釈するためである。
  - 終了行の`---`のあとにある空白・タブは、本文の先頭に残す（gray-matterと同じ）。開始行の空白・タブは、YAMLの前の空白なので破棄する。
  - このルールは1つの関数で判定し、読み込む側（ビルド）と書き込む側（§14.2の書き戻し）で同じものを使う。
  - 次の3点は、意図的にgray-matterと異なる動作にしている。
    1. 終了行は、`---`のあとが空白かタブだけの行とする。意図せず閉じるのを避けるため、`----`や`---foo`の行では閉じない。gray-matterは最初の`\n---`で閉じて、残りを本文にする。
    2. 終了行がなければエラーにする。残りの全体をYAMLとして解釈して本文を空にすることはしない。閉じ忘れによって本文が失われるのを避けるためである。
    3. 開始行は、`---`のあとが空白かタブだけの行とする。言語名（`---yaml`、`--- yaml`）は書けず、その行はfenceではなく本文として扱う。
- sidecar: 同じディレクトリ・同じ名前の`.json`（`page.tsx`に対して`page.json`）。存在しなくてよい。不正なJSONはエラーにする。
- `pages.overrides`: §6を参照。

予約キー`order`は、ナビゲーションと`pages`の並びを決める（§6の「並び順」）。ほかのキーと同じく4種類の定義元のどれにも書け、優先順位もほかのキーと同じである。

対応するYAMLのサブセットは、ブロック/フローのマップとシーケンス、プレーン/シングル/ダブルクォートのスカラー、`|`と`>`（chompingとindent指示子）、コメント、アンカーとエイリアス、`<<`のマージである。YAML 1.2のcoreスキーマに従う。日付は文字列のまま扱う。タグ（`!foo`）、複雑なキー（`?`）、複数ドキュメントはエラーにする。

## 5. ページとファイル

- 出力パス: 入力ディレクトリの構造をそのまま再現し、拡張子を`outputExtension`に置き換える（v2と同じ）。
- `page`（テンプレートに渡すファイル情報）はv2の`CompilableFile`と同じ形である: `inputPath` `outputPath`（絶対）、`fileSlug`（拡張子なしのファイル名。`index`なら親ディレクトリ名）、`filePathStem`（`/`始まり、POSIX、拡張子なし）、`url`、`extension`（小文字）、`date`（ファイルオブジェクトを作成した時刻）。
- `outputPathField`/`outputPathConflict`: v2と同じルールに従う。ただし、`.html`以外の拡張子の出力もページとして処理する（§2の#34）。値は`/`で始まる。`.`と`..`のセグメントは拒否する。`/a/b.ext`はそのまま使い、`/a/b`には`outputExtension`を補い、`/a/b/`は`index<outputExtension>`とする。出力ディレクトリの外を指す値は拒否する。衝突した場合はfront matterの指定を優先し、優先度が同じなら先に現れたページを優先する。既定は`warning`である。
- glob: 使える構文は`**` `*` `?` `[abc]` `[!a]` `{a,b}`（入れ子可）と`\`エスケープである。
  - `{a,b}`を展開した結果は1000パターンまで、グループは入れ子と連続を合わせて32までとし、超えるとエラーにする。`{a,b}`を並べるとパターン数が2^Nに増え、メモリの使用量と、ファイルごとの照合にかかる時間が膨大になるためである。
  - 先頭`!`の否定は、設定ではエラーにする（除外は`ignore`/`exclude`で書く）。適用されないまま、エラーも警告もなく無視されるのを防ぐためである。
  - 大文字小文字を区別し、区切りは`/`とする。`dot: false`で照合する（`.`で始まるセグメントは、パターンに`.`が明示されたときだけ一致する）。拡張グロブ（`@(...)`等）はエラーにする。
  - 走査結果は辞書順にソートする（v2の順序はファイルシステムに依存する）。
- 出力が入力を上書きしないためのルール: `dir.output`は`dir.input`と異なるパスにする。出力ディレクトリが入力ディレクトリの内側にあるとき（`input: "."`、`output: "htdocs"`）、その中のファイルはページとして探索しない。`outputPathField`の指定によって、ページの出力先が別の入力ファイルのパスと一致する場合はビルドエラーにする。
- 探索では、`ignore`に`dir/**`の形で書いたディレクトリに入らない（`node_modules`のような大きなツリーを走査しない）。この場合、`.`で始まるエントリも含めて、そのディレクトリ全体が除外される。
- 古い出力は削除しない（v2と同じ）。
- 出力ディレクトリにあり、対応する入力がないファイルは、開発サーバーが静的に配信する（v2と同じ）。ただし`.html`/`.htm`には、該当する`html.inject`があれば挿入して返す（§9.3）。

## 6. `pages.overrides`

`pages.overrides`はJSONファイルへのパスである。このファイルには仮想ページとメタの上書きを書き、サイト構成のソースとする。手で書いても、prebuildが外部データ（スプレッドシート等）から生成しても、`kamado ui`（§14.2）が書き込んでもよい。prebuildが再生成する運用では、元のデータが基準になり、それ以外の手段で書き込んだ内容は次のprebuildで失われる。

```jsonc
{
	"version": 1,
	"pages": [
		{
			"url": "/service/", // 必須。ページのURL
			"virtual": false, // trueなら入力ファイルがない仮想ページ（nav / breadcrumbs / pagesに現れる）
			"meta": { "title": "…", "navHidden": true, "realHref": "https://…" }, // メタに上書き（最優先）
			"lastmod": "2026-01-02T00:00:00+09:00", // sitemap.lastmod: "manifest"のとき使う
		},
	],
}
```

- `url`が既存ページに一致すれば`meta`を上書きする。一致しなければ`virtual: true`が必要（なければエラー）。
- `url`は、ページのURLと同じ形式にする。`index.html`は`/dir/`、ファイルは出力の拡張子付き（`/a.html`。`outputExtension: ""`なら`/a`）で書く。
  - `?`と`#`、空のセグメント（`//`）、`.`/`..`のセグメントを含む`url`は設定エラーにする。
  - 上記以外でも、そのまま解釈すると別のURLのページになる形式（`/a/index.html`、`/a`）は、正規化せずに設定エラーにする。エラーには、解釈した場合のURLを表示する。形式の異なるエントリを同じページとして解釈すると、重複の判定が、書かれた文字列と一致しなくなるためである。
  - %符号化はデコードしない（`%20`は、ファイル名に含まれる文字列`%20`として扱う）ので、ファイル名のとおりに書く。
- 仮想ページは出力しない。`pages`/`nav()`/`breadcrumbs`/`titleList()`のインデックスにだけ含める。
- 並び順: ナビゲーションと`pages`の並び順は、メタの`order`（§4）で決まる。このファイルの`pages`に書いた順は影響しない（項目を追加・削除・入れ替えしても、並び順は変わらない）。
  - `order`は、兄弟ページの間の並び順にだけ影響する。兄弟ページとは、`parent`（§14.1）が同じページのことである。ディレクトリの`index`のページは、そのディレクトリ自体として扱い、ほかの兄弟ページと並べる。
  - 兄弟ページは`order`の昇順に並べる。`order`がないページは0として扱う。値が同じページはURLの自然順（`@d-zero/shared`の`pathComparator`。`index`が先で、数は数値として比較する）に並べる。
  - ディレクトリの位置は、その`index`のページ（実在でも仮想でもよい）の`order`で決まる。`index`のページがないディレクトリは、`order`のないページと同じく0として扱う。位置を指定したいときは、そのディレクトリを仮想ページにして`order`を書く。ディレクトリの中のページの`order`は判定に使わない（ページを追加・削除するだけでディレクトリの位置が変わらないようにするため）。`/a/`と`/a/index.php`のように、1つのディレクトリを指すページが複数あるときは、URLのバイト順で先になるページの`order`を使う。
  - `pages`は、このツリーを深さ優先（親が先、続けて子）でたどった順になる。`nav()`は（`comparator`を渡さない限り）並べ替えをしないので、この順がナビゲーションの表示順になる。sitemapはURL順に出力するので、この順に影響されない。
  - 値は、数値ならそのまま使い、文字列ならJavaScriptの`parseFloat`と同じ方法で数に変換する（`"03"`は3、`" 2.5 "`は2.5、`"1e3"`は1000）。有限の数にならない値（`"abc"`・空の文字列・`null`・真偽値・配列・オブジェクト）は0とし、エラーにも警告にもしない。メタの値そのものは変換しない（`pages`とテンプレートが参照する値は変わらない）。ルートのページ`/`には兄弟ページがないので、`order`は影響しない。
  - `order`を書かないページは0なので、正の値を書いたページは、書かないページの後ろに並ぶ。先頭に置くには負の値を書く（`-1`）。v2の`pageList()`の戻り値の順を再現するには、一覧に含まれるページの`order`に、一覧の位置を負の数で書く（`-n`〜`-1`）。
  - 自然順は全順序でない（§14.2）。結果が並べ替え前の順に左右されないように、兄弟ページをURLのバイト順に並べてから、`order`と自然順で安定ソートする。
- ファイルが存在しない場合と、JSONが不正な場合はビルドエラーにする。`version`が未知なら拒否する。

## 7. JSX

### 7.1 コンパイルモデル

TSXをRustが「HTML文字列を返すJS」にコンパイルする。コンパイル後のJSはNodeのワーカーが読み込んで実行する。React・仮想DOMは使わない。

- 要素は文字列の連結になる。静的な部分木はモジュールの定数に巻き上げる。
- 式の値のレンダリング: 文字列・数値はエスケープして出力する。コンポーネントの戻り値（ランタイムの`Markup`クラス。文字列のラッパー）はそのまま出力する。配列は平坦化して連結する。`null`/`undefined`/`false`/`true`は出力しない。`0`は`"0"`になる。
- 属性:
  - `className` → `class`、`htmlFor` → `for`に変換する。`style`はオブジェクトを`prop: value;`形式に変換する（ケバブケース、数値にはReactと同じunitlessの表に従い`px`を付ける）。
  - 真偽値は属性の有無で表し、`null`/`undefined`/`false`は出力しない。`dangerouslySetInnerHTML={{ __html }}`はエスケープせずに出力する。`key`と`ref`は無視する。
  - 関数値（`onClick`等）は無視し、警告も表示しない。モジュールの直下で作った要素の`onClick`は、モジュールの読み込み時に、どのページとも無関係に作られる。レンダリング時に記録すると、最初にそのモジュールを読み込んだページが報告されるので、ワーカーの割り当てによって結果が変わる。ソースを解析する検査のほうが正確であり、この検査は§7.2のlintの役割とする。
- 空要素（`br` `img` `input` `meta` `link` `hr`等）は閉じタグを出力しない。`<script>`と`<style>`の子はエスケープしない。
- JSXの空白のルールはReact/TypeScriptの`jsx`変換と同じである（行頭行末の空白と改行の除去、空行の除去、`{" "}`で明示）。
- Reactとの意図的な違いは次のとおり。
  - ①`<html static>`の中に限り、`on*`属性の文字列をそのまま属性として出力する（Reactはすべて破棄する）。テンプレートから移行した静的なページが`onclick="..."`を含むためである。関数の場合と、staticでないレンダリングの場合は破棄する。
  - ②`<html static>`（または、`<html>`のないページの`meta.kdStatic: true`）は、テンプレートに書かれた順を保つモードである。`<head>`の`title`/`meta`/`link`/`script`を巻き上げず（`<head hoist={false}>`ならこの動作だけになる）、`form`/`input`/`button`の属性を書かれた順で出力し、`option`の`selected`も書かれた位置に出力する（Reactは属性の最後）。`option`を囲む`select`に`value`/`defaultValue`があれば、どちらのモードでも`select`が選択する`option`を決め、`selected`は最後に1つ出力する。このモードのために、`html`と`head`の子は遅延評価される形（thunk）にコンパイルする。
  - ③`styleOf(text)`はCSS文字列を`style`のオブジェクトにする。`kamado/jsx`が公開する、ユーザー向けの名前である（もう1つは`html(text)`）。
- レンダリング結果の文字列は、そのまま出力せず、RustのHTML後処理（再パースしたあと、整形と圧縮を兼ねて出力する）で処理する。したがって、エスケープの細かい表記の違い（`&#x27;`と`&#39;`など）は後処理で正規化され、出力に影響しない。

コンパイル結果の保存先: `build`は、ページ（TSX）を1ファイル1モジュールとして書き出さない。連続する64ページを1つの「チャンク」ファイル（`node_modules/.cache/kamado/jsx/__chunks__/<hash>.mjs`）の関数にまとめる。チャンクはランタイムとページがimportするモジュールを1回だけimportし、`pages[i]()`がそのページのexport（`default`）を返す。ページがimportするコンポーネントやレイアウトは、従来どおり1モジュール1ファイルで、全ページで共有する。

- チャンクにする理由: ファイルの作成とNodeの`import()`は、ページ数が数万になるとビルド時間の大半を占める。`import()`はファイルを開いて解決しリンクする処理で、開発に使っているmacOSでは`open`に70〜200µsかかる。チャンクにすると、ページを読み込むCPU時間は1ページあたり約440µsから約30µsになる（20000ページのフルビルドで9sから7s）。HTMLの出力は、チャンクにしても20013ファイルがバイト単位で一致する。その後、レンダリング結果をバッチごとに`feed`で渡すようにして、フルビルドは6.2sになった。
- 副作用:
  - チャンクはページがimportするモジュールを先頭でまとめてimportする。そのため、同じチャンクのいずれかのページのimportが失敗すると、チャンクの全ページが失敗し、エラーは最初にチャンクを読み込んだページの名前で表示される（原因のページとは限らない）。
  - 前回のチャンクのうち、今回のビルドで使わないチャンクはすべて削除する。コンパイル結果の保存先は、`build.cacheDir`に関係なく常に`<プロジェクトのルート>/node_modules/.cache/kamado/jsx`である（`node_modules`をたどってパッケージを解決させるため、プロジェクトの中に置く）。そのため、同じプロジェクトで2つのビルド（開発サーバーを含む）を同時に実行すると、互いのファイルを削除し合ってビルドが正しく動作しなくなる。
  - `node_modules`に書き込めなければ、JSXページのビルドはできない。
- importの変換: `import { a } from "m"`は、チャンクがimportした`m`の名前空間から`const { a } = ...`で取り出す処理に変換する。取り出す位置は、ESMの巻き上げと同じくページの先頭である。ページの`export default`は関数の`default`になり、それ以外の`export`は破棄する（ホストは参照しない。宣言した変数や関数はローカルに残る）。
- チャンクにできないページ（`export * from`/`export { a } from`の再export、`import.meta`、副作用だけの`import "x"`、hashbang）は、従来どおり1ファイルのモジュールとして書き出す。ページが別のモジュールからimportされている場合は、そのページをモジュールとしても書き出すので、実体は関数とモジュールの2つになる。
- 開発サーバーはチャンクを使わない（1ページずつ、モジュールのファイルからレンダリングする）。環境変数`KD_PAGE_CHUNKS=0`を設定すると、`build`でも使わなくなる（出力の比較用）。
- チャンクのファイル名は内容のハッシュである。変更したページだけをレンダリングする差分ビルドは、そのページだけを別のチャンクにする。

### 7.2 コンポーネントと型

- `kamado/jsx`がページ／レイアウトのpropsの型を公開する: `PageProps`、`LayoutProps`、`PageEntry`、`SiteInfo`、`BreadcrumbItem`、`TitleListOptions`、`NavNode`、`GetNavTreeOptions`、およびパンくずの起点を求める`basePathOf`。`page.date`はISO 8601の文字列、`site.*`は`string | null`、`BreadcrumbItem.title`は`string | undefined`。
- 案件ごとの`meta`と`data`のキーは、空のinterface `PageMeta`/`GlobalData`に宣言マージで追加する（`declare module 'kamado/jsx' { interface PageMeta { … } }`）。
- `<html static>`の`static`は、`kamado/jsx`が`@types/react`の`HtmlHTMLAttributes`に宣言マージで追加する。`@types/react`は`kamado`のpeerDependencyである（JSXの型検査に使う。`react`のランタイムは不要）。
- `tsconfig.json`は`"jsx": "preserve"`にする。`html()`の戻り値の型`HtmlChild`は、`@types/react`が子として受け付けるように、`ReactElement`と同じ形で宣言してある（値は`Markup`で、中身は参照できない）。
- hooks（`useState`など）、Context、`Suspense`には対応しない。コンポーネントは純粋関数にする（同じpropsなら同じ出力を返し、モジュールの変数を書き換えない）。ワーカーが並列にレンダリングするので、この取り決めを破ると結果が不定になる。
- `kamado/jsx`の`memo(fn)`は、同じ引数（位置ごとに`Object.is`）の呼び出しの結果を、ワーカーの中で再利用する。`no-module-state`が禁止する「モジュールの変数にデータを蓄積する」実装に代わる、公式の手段である。引数に`props.data`そのものを渡したときは、`fn`の中で参照したキーを、呼び出したページの依存にも記録する（キャッシュが使われても、ページの依存は減らない）。利用者がキーを返すAPIにしていないのは、キーを誤ると古い出力が返るためである。
- **コンポーネントが参照してよい入力はpropsだけである**。ファイル・HTTP・環境変数・現在の時刻・乱数は、データファイル（§3.2）にまとめ、`props.data`で受け取る。コンポーネントの中で読み込むと、差分ビルドと開発サーバーがその入力を検出できず、古いHTMLを返す。
- この取り決めを破るコードは、`@kamado-io/oxlint`（oxlintのルール。§18）がエラーにする。対象は、`react`の値のimport、`'use client'`、`async`のコンポーネント、HTML要素の`on*`（関数）と`ref`、モジュールの変数の書き換え、ファイルの読み込みと`fetch`である。ルールと設定は`packages/@kamado-io/oxlint/README.md`を参照。kamado本体はビルドで検査しない。
- `import`できるのは、相対パスと`pages.alias`で指定した別名のTSX/TS/JSON、npmパッケージ（Nodeが解決し、ESMのみ）である。CSSのimportには対応しない。

### 7.3 ページとレイアウトに渡されるもの

ページのコンポーネントは`props`として次を受け取る。

| 名前                        | 内容                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `page`                      | §5の`page`                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `meta`                      | このページのメタ（§4のマージ後）                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `site`                      | `site.*`                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `data`                      | `data.dir`と`data.values`をマージしたオブジェクト（ファイル名がキー）。実行するデータファイルのキーを含む。実行に失敗したキーは、参照すると例外になる（`dataErrors`としてレンダリングワーカーに渡される。§3.2）                                                                                                                                                                                                                                    |
| `pages`                     | 全ページの一覧（`page`と`meta`）。ワーカーに1回渡した配列を、そのワーカーのすべてのページが共有する（ページごとにはコピーしない。Rustのインデックスを参照するアクセサではない）                                                                                                                                                                                                                                                                    |
| `nav(options?)`             | v2と同じ。`{ ignoreGlobs, baseDepth }`。ツリーのノードは`{ page, meta, children }`。絞り込みと並べ替えは、返された配列に対してJSXで行う                                                                                                                                                                                                                                                                                                            |
| `breadcrumbs`               | v2と同じ。ただしタイトルには、ページのメタのタイトルを使う（v2で`pageList`がないと、メタを含まない一覧から取得するので`__NO_TITLE__`になった。§2 #41）。祖先の`index`ページとページ自身を含む。`{ title, href, depth, meta }`。タイトルがなければ`__NO_TITLE__`。起点は`site.baseURL`のパス部分（`https://example.com/sub/`なら`/sub/`）で、それより浅い階層は含めない（v2は値をそのまま使って階層を数えたので、フルURLを書くと上位2階層が欠けた） |
| `titleList(options?)`       | v2と同じ。ただし各タイトルには、ページのメタのタイトルを使う（v2で`pageList`がないと、`__NO_TITLE__`になった。§2 #41）。`{ separator, baseURL, prefix, suffix, siteName, fallback }`。トップ（`baseURL`と`/`）は除き、残りがなければ`fallback`を使い、最後に`suffix`を区切りなしで付ける（トップは既定で`SITESITE`、`suffix: ''`で`SITE`）。`prefix` / `suffix`はtrimする。`createProps`は既定の`siteName`に`site.siteName`を渡す                  |
| `formatDate(value, format)` | dayjsのトークンのサブセット（`YYYY YY M MM MMM MMMM D DD d dd ddd dddd H HH h hh m mm s ss SSS A a Z ZZ X x`、`[…]`でエスケープ、英語、ローカルのタイムゾーン）。`value`は文字列・数値・Date                                                                                                                                                                                                                                                       |

レイアウトは追加で`content`（ページのレンダリング結果）を受け取る。`content`はエスケープ済みのHTMLとして出力されるので、`{content}`、`dangerouslySetInnerHTML={{ __html: content }}`、`html(content)`のどれでも二重にエスケープされない。`meta.layout`には`layouts.dir`内のファイル名（拡張子なし）を書く。`.html`ページでは、これがレイアウトを使う唯一の手段である。JSXページでは`<Layout>`を直接書いてもよい。存在しないレイアウト名はエラーにする。

差分ビルドは、全ページのURLとメタのダイジェストをJSXページの環境に含める。`pages`/`nav`/`breadcrumbs`/`titleList`のどのフィールドが参照されたかは記録しないので、どのページのメタが変わっても、JSXでレンダリングする全ページが再ビルドされる（`.html`ページは影響を受けない）。フィールド単位の追跡は行わない（参照されたフィールドの記録は、アクセサへの変更とあわせて導入するまで保持しない）。

## 8. バナー

`styles.banner`/`scripts.banner`は文字列で指定する。`{{date:FORMAT}}`（`formatDate`と同じトークン）、`{{year}}`、`{{version}}`（package.jsonのversion）が使える。既定は`rev. YYYY-MM-DD`と`copyright © YYYY`を含むコメントで、空の文字列（`""`）を指定すると無効になる。開発サーバーでは、日本語の「開発中・編集不可」の注意書きに置き換わる（v2と同じ）。CSSは`/*! */`形式にして、圧縮後も残す。

## 9. HTML後処理

パイプラインの順序は次のとおり（パースと出力はそれぞれ1回）。

1. レンダリング結果（または`.html`の本文）を、レイアウトと合成する
2. パース（`<?...?>`は処理命令として保持する）
3. `html.includes`（取り込み。再帰）
4. `html.rules`（宣言的なDOM操作）
5. `html.inject`
6. `imageSizes`
7. 出力（`doctype`、`format`、`minify`、`entities`、`lineBreak`）。DOMをHTMLにシリアライズする形式は`serializer`、書き出すバイト列の文字コードは`encoding`で指定する（§9.5、§9.6）
   - `minify`のうち、属性の整理と値の整形、`<script>`/`<style>`の中身の圧縮は、整形した文字列を再解析せずにシリアライズの前のツリー（画像寸法を付けたあと）に対して行う。`<style>`と`style`属性のCSSはRustのCSS圧縮、`<script>`はesbuildで圧縮する（子プロセスで実行し、結果を内容のハッシュでキャッシュする）。
   - `minify`が有効なとき、整形はタグを詰めて出力する。属性は1行に並べ、隣のノードの位置に移して出力する`>`の前では改行しない。void要素に` /`は付けない（svgとmathの要素では残す）。圧縮した`<script>`/`<style>`の中身は、字下げせずにタグの間に出力する。IEの条件付きコメントの中では、タグを詰めない。
   - `minify`が有効なとき、`basefont`・`frame`・`isindex`には閉じタグを出力しない（v2のminifyが空要素として再解析し、除去していた閉じタグである）。`minify: false`では出力する。IEの条件付きコメントの中はv2も解析しないので、閉じタグを出力する。整形が失敗してそのまま出力されるページと、整形でそのままコピーされる原文（子のある`<pre>`の中、`prettier-ignore`の次の要素）からも、これらの閉じタグを除去する。`<script>` `<style>`の中とコメントは対象にしない。
8. 書き出し。

`<script type="application/ld+json">`（`importmap`、`speculationrules`、`json`で終わるtypeも同じ）の中身は、v2と同じくprettierのJSON整形の結果がそのまま出力になる。オブジェクトは`{ "a": 1 }`のように1行にし、`{`の直後で改行されていれば展開する。複数のオブジェクトを含む配列も展開する。数値は`1.50`を`1.5`にし、文字列は二重引用符で囲み、末尾のカンマは付けない。コメントを含むJSONと、JSONとして解釈できない中身は整形せず、書かれたまま出力する（prettierも後者はそのまま出力する）。

`html.overrides`は、`pages`のglob（出力URLに対して照合する）に一致するページと、開発サーバーが`html.inject`を適用する静的なHTML（§9.3）に限り、`html`の任意のオプションを上書きする。上書きするのは、そのエントリに書いたオプションだけで（`rules`を書けば`rules`全体が置き換わる）、書かなかったオプションは`html`の値のままになる。一致するエントリが複数あれば、書かれた順に適用する。たとえば、整形と圧縮を無効にする、`imageSizes`を無効にする、といった使い方ができる。エントリの中に`overrides`は書けない。

ステージの失敗と`html.onError`: 手順2〜6（パース・取り込み・ルール・inject・画像）は1つの「DOMステージ」で、`doctype`、`format`、`minify`はそれぞれ別のステージである。ステージが失敗したときの動作は、v2の`formatOptions.parseError`と同じで、次のとおりである。

- `silent`（既定）: 何も報告せずにそのステージをスキップし、直前の文字列を次のステージに渡す。
- `warning`: 警告を表示して、`silent`と同じくスキップする。
- `error`: そのページのビルドを失敗にする。

DOMステージが失敗すると（たとえば取り込みのpath traversal）、ルールやinjectも一緒にスキップされるので、CIでは`warning`か`error`を指定する。

`minify`はツリーに対して行うのでDOMステージの中で実行されるが、失敗は`minify`として報告する。DOMステージが失敗してスキップされたページには、`minify`も適用しない。パースの失敗を理由に、`minify`がページ全体の圧縮を中止することはない（v2のminifyは不正なマークアップで例外を投げ、そのページは圧縮されなかった）。

`minify`の中でCSS/JSの1か所を圧縮できなかったとき（esbuildがJSを解釈できない、esbuildが起動できないか途中で異常終了した、`kd_css`がCSSの圧縮を断念した）は、ステージをスキップせずにその箇所だけを元のまま残して残りを圧縮する。この場合の`html.onError`は、報告の方法だけを決める（`silent`は何も表示しない、`warning`は箇所と理由を警告する、`error`はページの失敗にする）。

警告の原因が残っている間は、差分ビルドで`cached`になったページの警告も要約に再掲する（manifestのエントリに警告を保持する）。

### 9.1 `html.rules`

```jsonc
{
	"pages": ["**"],
	"exclude": [],
	"selector": "a[href^='http']",
	"action": "setAttr",
	"name": "rel",
	"value": "noopener",
}
```

`pages`/`exclude`はglob（出力URLに対して照合する）。`selector`はCSSセレクタ（タイプ、`*`、`#id`、`.class`、属性セレクタ全種と`i`フラグ、結合子` ` `>` `+` `~`、`:not` `:is` `:where` `:has`、`:first-child` `:last-child` `:only-child` `:nth-child(an+b)` `:nth-last-child` `:nth-of-type` `:first-of-type` `:last-of-type` `:empty` `:root`。未対応のセレクタはエラー）。

| action                     | 追加のキー                                                                                            | 動作                                                                                     |
| -------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `remove`                   | —                                                                                                     | 要素を削除                                                                               |
| `unwrap`                   | —                                                                                                     | 要素を外して子を残す                                                                     |
| `wrap`                     | `html`                                                                                                | `html`（`{{content}}`を含む）で囲む                                                      |
| `setAttr`                  | `name`, `value`                                                                                       | 属性を設定。`value`は文字列、`{{attr:href}}` `{{url}}` `{{baseURL}}`が使える             |
| `removeAttr`               | `name`（文字列または`/regex/`）                                                                       | 属性を削除                                                                               |
| `addClass` / `removeClass` | `value`                                                                                               | クラスを追加 / 削除                                                                      |
| `insert`                   | `position`（`before` `after` `prepend` `append`）, `html`                                             | HTMLを挿入                                                                               |
| `rewriteUrl`               | `to`（`absolute` / `rootRelative`）, `origin`, `attrs`（既定`href` `src` `srcset` `poster` `action`） | URLを書き換える。危険なスキーム（`javascript:` `data:` `vbscript:` `file:`）は変更しない |

属性の操作とセレクタは、HTML文書のDOM（v2の`manipulateDOM`で使った`setAttribute`/`removeAttribute`/`classList`）と同じように扱う。

- 属性名の照合（`setAttr`、`removeAttr`の文字列、`rewriteUrl`の`attrs`、`{{attr:NAME}}`、セレクタの`[name]` `#id` `.class`）は大文字小文字を区別しない（`data-x`は`DATA-X`と書かれた属性も指す。`removeAttr`の`/regex/`は、書かれた名前に対して照合する）。属性を書き換えても、名前の表記は変わらない（`DATA-X`に`data-x`を設定しても`DATA-X`のまま）。
- 存在しない属性を設定すると、その要素の先頭の属性として追加する（あとから追加した属性ほど前になる）。既存の属性の位置は変わらない。
- `addClass`/`removeClass`と、セレクタの`.class`/`[class~=x]`は、`class`をJavaScriptの空白（U+00A0などを含む）で分割する。`addClass`/`removeClass`は、空の項目と重複を除いて書き戻す。最後のクラスを削除した`class`は出力しない。
- セレクタの属性値は、`i`フラグがない限り完全一致で照合する。ただし、HTMLの仕様が大文字小文字を無視すると定めている属性（`type` `rel` `lang` `dir` `target` `method`など）は、大文字小文字を無視して照合する（`[type=text]`は`type=TEXT`に一致する）。

条件は`selector`で表す。属性値による条件（例: 同じホストでない外部リンク）には、`:not([href*='{{host}}'])`のように`{{host}}`（`site.host`）を使える。`site.host`が未設定のまま`{{host}}`を使うと、何にも一致しないルールになるので、設定エラーにする。

### 9.2 `html.includes`

```jsonc
{ "preset": "ssi" }
{ "preset": "ssi", "dir": "/home/www/document_root/" }
{ "preset": "includeComment", "root": "_libs" }
{ "preset": "burgerEditorImport", "root": "." }
{ "selector": "[data-include]", "attr": "data-include", "root": "_libs", "pick": "section", "replace": "element" }
```

- 取り込んだファイルは、差分ビルドの依存として記録する（存在しないファイルも記録する）。
- パスの起点（`root`）の外に出るパス（`..`による脱出）はエラーにする（path traversalの防御）。起点の内側にとどまる`..`は許可する。境界の判定はパスの文字列だけで行い、シンボリックリンクは解決しない（起点の内側にあるリンクはたどって読み込む。ページの作成者は信頼できることを前提とする）。`root`の相対パスは、設定ファイルのあるディレクトリを基準にする。
- `ssi`は出力ディレクトリのファイルを読み込む。取り込むファイルがこのビルドで生成されるページの場合、並列ビルドでは、生成前と生成後のどちらを読み込むかが決まらない（v2の並行ビルドも同じ）。取り込むファイルには、出力ディレクトリにあらかじめ存在するファイルを指定する。
- 取り込んだファイルの中のincludeも展開する。入れ子は16段までで、循環（自分自身を取り込む）はエラーにする。
- 取り込めない（読み込めない）ファイルの扱いは`html.onError`に従う（`error`は失敗にする、`warning`は警告して空にする、`silent`は空にする）。`kamado build`の警告は、同じ内容につき1件で、最初のページと残りのページ数を表示する。
- 汎用ルール（`selector`）: `attr`の値が取り込むファイルのパスになる（`/`始まりは`root`基準、それ以外は取り込み元のファイル基準）。`pick`は取り込んだファイルの中から使う部分を指定する（セレクタの最初の一致。省略すると全体）。`replace`は`element`（一致した要素を置き換える）か`children`（一致した要素の子を置き換える）。
- 1つの場所（コメントか要素）は、一致する項目のうち、配列で最初の1つだけが取り込む。`selector`の項目は、要素が`selector`に一致し、`attr`の属性を持つときに一致する。先の項目のファイルを読み込めないときも、後の項目は試さず、`html.onError`に従う。
- 1つの`includes`に、同じ`preset`の項目か、`selector`と`attr`が同じ項目を2つ書くと、設定エラーにする。後の項目は使われず、取り込むはずの中身が欠けるためである。`selector`は、読み取った結果が同じものを同じとみなす（要素名と属性名の大文字小文字、空白や引用符の書き方は問わない）。並びの順序や`*`の有無が違うなど、ほかの書き方の違いはエラーにせず、先の項目が取り込む。`html.includes`と、`html.overrides`の各項目の`includes`は別の配列なので、それぞれに1つ書ける。
- `attr`と、`burgerEditorImport`の`src`は、属性名の大文字小文字を区別しない（§9.1と同じ）。
- `preset: "ssi"`: `<!--#include virtual="..." -->`を展開する。起点は出力ディレクトリである（v2と同じ）。`dir`を指定すると、本番サーバーのドキュメントルートを出力ディレクトリに対応づける（v2の`dir`と同じ）。
- `preset: "includeComment"`: `<!-- @include(PATH) -->`を展開する。PATHが`<documentRoot>/`で始まれば入力ディレクトリ基準、`/`で始まれば`root`基準、それ以外は取り込み元のファイル基準になる。
  - 取り込んだファイルにもパイプライン全体を適用する（その中のincludeも再帰的に展開する。v2は最初の1つしか展開しなかった）。
  - 有効な`includes`（`html.overrides`の適用後）に`includeComment`がないページに、このコメントが残るときは、`kamado build`の要約に警告を表示する。コメントは出力にそのまま残り、ビルドは成功する。見た目が崩れず中身だけが欠けるので、`html.onError`の値に関係なく表示する。
    - 対象は、ページ本文と取り込んだファイルのコメントのうち、`html.rules`を適用したあとに残るものである（ルールと`html.inject`が書き込むHTMLは取り込みの対象外なので、含まない）。DOMステージが失敗してスキップしたページは、そのまま出力する本文のコメントが対象である。`<script>`や`<textarea>`の中の文字列は、コメントではないので含まない。
    - 警告はPATHごとに1件で、最初のページ（`pages`の順）と残りのページ数を表示する。`cached`のページも集計に含める。
  - 取り込んだファイルは、末尾の改行も含めて、そのままコメントの位置に挿入される（空白だけのテキストも挿入先に残る）。コメントを単独の行に書き、直後に別の要素が続く場所へ、末尾に改行のあるファイルを取り込むと、整形後の出力に空行が1行できる。出力に空行を入れたくないときは、取り込むファイルの末尾の改行を省く。
  - ファイル全体を取り込む`ssi`と、`pick`を書かない`selector`も同じ動作になる。`pick`を書いた`selector`は、選択した要素だけを取り込むので、ファイルの末尾の改行（要素の外）は含まれない。
- `preset: "burgerEditorImport"`: `[data-bge-container] [data-bgi=import] bge-import`の`src`を参照し、取り込んだファイルのすべての`[data-bge-container]`（文書順）で、外側のcontainerを置き換える（v2の`importBlock`と同じ）。ただし、containerの中のcontainerを、v2は外に移動して兄弟要素にするが、v3は中に残す。`src`は`/`始まりで、`root`基準とする。相対パスはエラーにする。

### 9.3 `html.inject`

```jsonc
{
	"pages": ["**"],
	"exclude": ["/search/**"],
	"position": "head-end",
	"mode": "build",
	"html": "<link rel=\"stylesheet\" href=\"/x.css\">",
}
```

`position`は`head-start`/`head-end`/`body-start`/`body-end`、`mode`は`build`/`serve`/`both`のいずれかである。挿入先にすでに同じマークアップがあれば、重複して挿入しない（内容で判定する。名前では識別しない）。`<head>`/`<body>`のない断片には挿入しない。

静的なHTMLへの挿入（開発サーバー）: 開発サーバーは、出力ディレクトリにあって対応するページのない`.html`/`.htm`（拡張子は大文字小文字を区別しない）にも、`mode`が`serve`または`both`の`html.inject`を挿入して返す（v2の`devServer.transforms`が静的なファイルにも適用されたのと同じ）。ビルドには影響しない。

- URL: 出力ディレクトリからのパスの先頭に`/`を付けた文字列。ファイル名が`index<outputExtension>`のときだけ`/dir/`になる（`legacy/index.htm`は`/legacy/index.htm`）。`pages`/`exclude`のglobと`html.overrides`の`pages`は、このURLと照合する。
- 挿入の方法: 文字列として挿入する。`head-start`/`body-start`は開始タグの直後に改行と挿入内容を、`head-end`/`body-end`は終了タグの直前に挿入内容と改行を入れる（v2の`injectToHead`と同じ）。`includes`、`rules`、`imageSizes`、`doctype`、`entities`、`serializer`、`lineBreak`、整形、圧縮は適用せず、挿入した部分以外のバイトは変わらない。`html.onError`は影響しない（失敗するステージがない）。
- タグの検出: タグ名はASCIIの大文字小文字を区別しない。コメント、`<script>`、`<style>`、`<textarea>`の中身にあるタグは対象にしない。開始タグは、`=`の直後に開いた引用符の外にある`>`で終わるとみなす（引用符のない値の途中の引用符は、引用符として扱わない）。最初の開始タグと、その後ろの最初の終了タグを使う。属性値や`<title>`などの中かどうかは判別しないので、そこに書かれたタグの形をした文字列も対象になる（v2の置換と同じ）。開始タグと終了タグの両方が書かれていない要素には挿入しない（終了タグを省略した文書、`<head>`のない文書、断片）。ページではDOMがこれらのタグを補うので挿入されるが、静的なHTMLではv2と同じく挿入しない。
- 重複: 開始タグと終了タグの間に書かれた文字列に、挿入するマークアップがそのまま含まれていれば挿入しない（ページのようにシリアライズして比較することはしない。引用符や空白の表記が違えば、別のマークアップとして挿入する）。コメントと`<script>`/`<style>`/`<textarea>`の中に書かれたマークアップは、要素ではないので対象にしない。
- そのまま返すファイル: 該当する`html.inject`がないファイル、UTF-8でないファイル（変換しない）、何も挿入されなかったファイル（上の「タグの検出」と「重複」に該当するファイル）。これらのファイルには、挿入の対象でない静的なファイルと同じレスポンスを返す。
- 開発サーバーのレスポンスの違い: 挿入したファイルは、ストリームではなく本文として返すので、Rangeと`Content-Length`は付かず、`Content-Type`は常に`text/html; charset=utf-8`になる（挿入しなかった静的なファイルには`charset`を付けない。§12）。リクエストごとに表示する種別は、`file`でなく`page`になる。

### 9.4 `entities`と`imageSizes`

- `entities`: `"all"`はASCII以外の文字を名前付き文字参照（小文字を優先）に変換する。オブジェクトを指定すると、指定した文字だけを変換する。`<script>`/`<style>`の中は変更しない。
- `imageSizes`: `img`と`picture > source`に`width`/`height`を付ける（png/jpg/jpeg/webp/avif/svg）。画像は出力ディレクトリ基準で解決し、外部URL・`data:` URI・出力ディレクトリの外に出るパスは対象外とする。`exclude`はglob（ページ）で、`keepAuthored: true`は手書きの値を残す。読み込んだ画像は依存として記録する。`width` → `height`の順に、なければ要素の先頭に追加するので、寸法のない画像は`height` `width`の順になる（v2と同じ）。すでにある属性は位置を保つ。

### 9.5 `html.encoding`

ページのバイト列の文字コードを指定する。`"utf8"`（既定）と`"shift_jis"`（別名`shift-jis` `sjis` `cp932` `windows-31j`。WindowsのShift_JIS = CP932）を指定できる。ページごとに`html.overrides`の`pages`（出力URLのglob）で変更できる。ビルドだけに適用され、開発サーバーが生成するページはUTF-8で返す（出力ディレクトリの静的なファイルはそのまま返す。§12）。CSSとJSは常にUTF-8にする。

- 入力はUTF-8のまま書く。手順7の出力のあと（`lineBreak`のあと）に、1回だけ変換する。
- `<meta charset="utf-8">`（`utf8`、大文字小文字、閉じの`/`の有無は問わない）は`<meta charset="shift_jis">`に書き換える（d-zero/builderと同じ）。コメントの中と`<script>`の中身（JSの文字列等）にある`<meta>`は、タグではないので書き換えない。
- Shift_JISにない文字は文字参照にする。名前があれば名前（`©` → `&copy;`）、なければ番号（`〜` U+301C → `&#12316;`）を使う。ただし、書かれた場所によって次のように扱う。
  - `<script>`と`<style>`の中では、参照が解釈されず文字として扱われるので`?`にする（`iconv-lite`と同じ）。中身は、同じ名前の閉じタグ（`</script>`等。`</scripts>`は含まない）までとし、その中に書かれたもう一方の開始タグ（JSの文字列の中の`<style>`等）は、ブラウザと同じく文字として扱う。
  - ほかの生テキスト要素（`<xmp>` `<iframe>` `<noembed>` `<noframes>`、`<plaintext>`は文書の終わりまで）の中も`?`にする。
  - `<title>`と`<textarea>`の中では、参照が解釈されるので文字参照にし、そこに書かれたタグは文字として扱う。
  - `<noscript>`は、その中身を表示するスクリプト無効のブラウザと同じく、HTMLとして解釈する。
  - コメントの中と、引用符で囲んだ属性値の中の`<script>`は、開始タグとして扱わない（引用符が値の始まりになるのは`=`の直後だけで、`data-x=don't`の`'`は文字）。
  - `<svg>`と`<math>`の中の`<style>`と`<script>`では、ブラウザが参照を解釈するので文字参照にする。その中のCDATAセクション（`<![CDATA[`〜`]]>`）では、参照が解釈されないので`?`にする。統合点（SVGの`<foreignObject>` `<desc>` `<title>`、MathMLの`<mi>` `<mo>` `<mn>` `<ms>` `<mtext>`と、`encoding`がHTMLの`<annotation-xml>`）の中はHTMLとして扱う。`<p>`や`<div>`などのHTMLのタグが現れると、`<svg>`と`<math>`は終了したとみなす。どちらもHTMLの構文解析と同じである。
- `?`にした文字は、ビルドの警告に表示する。JSの文字列やCSSの`content`が、書かれた内容から変わるためである。この警告は`html.onError`の値に関係なく常に表示し、無効にする設定はない。文字参照にした文字は、書かれたとおりに表示されるので警告しない。
  - 警告は文字ごとに1件で、その文字を`?`にした最初のページ（`pages`の順）と残りのページ数を表示する（`src/a.html and 119 more pages: Shift_JIS has no U+301C; …`）。レイアウトのスクリプトにある文字を、ページごとに繰り返し警告しないためである。別の文字を含むページがあっても同じである。
  - ページ数は、そのビルドで計画したページの数である。差分ビルドで`cached`になったページで`?`にした文字も、manifestから読み込んで集計に含める（原因が残っている間は警告を再掲する。§9のほかの警告と同じ）。
- 変換表はCP932（NEC行13、IBM拡張を含む）で、`iconv-lite`の`CP932`とBMP全域で同じ結果になる（私用領域は変換しない。`¥`は0x5C、`‾`は0x7E）。`scripts/gen-cp932-table.mjs`がNodeのデコーダ（WHATWG `shift_jis`）から生成する。

### 9.6 `html.serializer`

DOMをHTMLにシリアライズするときの形式を指定する。`"linkedom"`（既定）はv2の中間HTMLと同じ形式で、v2とバイト一致させるために使う。`"spec"`はHTML標準（ブラウザ、jsdom、parse5）の形式で、d-zero/builderの出力と揃う。違いは次のとおり。

|                                  | `linkedom`                                                                                                             | `spec`                                                                                                                                                                                                                                                                                                            |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 属性値の`&`とU+00A0              | そのまま（`&`）／そのまま                                                                                              | `&amp;` ／ `&nbsp;`                                                                                                                                                                                                                                                                                               |
| テキストのU+00A0                 | `&#160;`                                                                                                               | `&nbsp;`                                                                                                                                                                                                                                                                                                          |
| `<title>` `<textarea>`のテキスト | そのまま                                                                                                               | `&` `<` `>` U+00A0をエスケープ                                                                                                                                                                                                                                                                                    |
| 空の属性                         | 既知の真偽属性は名前だけ。空の`class` `id` `style`は削除する                                                           | すべて`name=""`                                                                                                                                                                                                                                                                                                   |
| 空のSVG要素                      | `<path />`                                                                                                             | `<path></path>`                                                                                                                                                                                                                                                                                                   |
| 閉じタグを出力しない空の要素     | `area` `br` `img` `input`ほかと`menuitem`。`basefont` `frame` `isindex`は出力する（`minify`が有効なら手順7で除去する） | 標準のvoid。`basefont` `frame`を含み、`menuitem`を含まない。整形が有効なときも出力しない（整形器が出力から除去する。整形器のパーサーはvoidとして解釈せず、シリアライズ時に除去すると後ろの要素を子として解釈するため）。`bgsound` `isindex`は出力する（パーサーがlinkedomと同じ解釈をし、voidとして扱わないため） |

`html.entities: "all"`はU+00A0を`&nbsp;`に変換する（文字参照の表の先頭にある`NonBreakingSpace`は使わない）。

## 10. CSSとJS

- `styles`: CSS Syntax 3のトークナイザとパーサーで処理し、`@import`の展開と安全な圧縮を行う。`@import`の展開では、aliasは`prefix/`の形式とし、`url()`と文字列の両方を対象とする。メディア条件は`@media`で囲む。リモートURLは残し、同じファイルの重複は除き、循環は検出する。
  - 圧縮の対象: cssnanoの既定のうち、空白・コメント（`/*!`は残す）・空ルール・文字列・数値・色・`url()`・フォント値・セレクタの正規化・重複の削除。`calc`の定数畳み込みと、隣接する同一ブロックのルールの結合も行う。定数畳み込みの結果が小数5桁を超えるときは畳み込まず、書かれたまま出力する（cssnanoは5桁に丸める）。2回圧縮しても結果は変わらない。
  - 圧縮の対象外: `mergeLonghand`（個別指定プロパティの結合）、非隣接ルールの結合、`reduceInitial`、`svgo`。custom propertyと未知のプロパティの値は加工しない（ブラウザの解釈が変わりうるものは、サイズより安全を優先して圧縮しない）。
  - 圧縮後のサイズ: cssnanoの出力に近い。数値目標は設けない。計測方法と実測値は`docs/v3/spike-results.md`の「CSSの圧縮サイズ」に記載し、`scripts/check-css.mjs`がcssnanoの+3%を基準に検査する（基準の詳細は`docs/v3/development.md`）。
  - cssnanoとの意図的な差は、`crates/kd_css/tests/common/mod.rs`の`DECISIONS`に両方の出力とともに記録する。
  - `@import`の展開は、v2のpostcss-importと同じ構造で、ファイルの文を平坦に並べる。参照する仕様はCSS Cascading and Inheritance Level 5（<https://www.w3.org/TR/css-cascade-5/>）である。
    - 並び順: 先頭に`@charset`を1つ、次に全ファイルの`@layer`の文と外部URLの`@import`を文書順に置く。外部の`@import`は、そこに至るまでの取り込みの条件を引き継ぐ。そのあとに、ファイルの残りを取り込みの条件の`@media`/`@supports`/`@layer`で囲み、取り込みの位置に置く。同じ外部の`@import`は1つにまとめる。
    - 出力に含めないもの: `@layer`の文を挟んで連続していない`@import`、ルールのあとの`@import`、読み込むファイルの指定がない`@import`、先頭にない`@charset`。これらはv2と同じく出力に含めず、`kamado build`の要約に警告を表示する（`@import`は仕様（§2）でも無効。v2は警告を表示しなかった）。警告の原因が残っている間は、`cached`のスタイルでも要約に再掲する（§9のページと同じ。manifestのエントリに保持する）。開発サーバーは警告を表示しない。
    - 順が効かない`@layer`の警告: 1つの`@layer a, b;`に並べた順が、その手前の`@import`（取り込んだファイルの本文の`@layer`を含む）が先に宣言するために実際の順にならないとき、`kamado build`の要約に、宣言した順、実際の順、先に宣言した`@import`を表示する（§6.4.3）。順は、親が同じレイヤーの間で比較する。`@media`/`@supports`の条件によって順が変わる場合と、手前の外部URLの`@import`がレイヤーを宣言しうる場合は、実際の順を`can be`と表示する。対象は、ファイルの先頭（`@import`と同じ並び）にあって先頭に移動する文だけである。ルールのあとや`@media`の中の文と、無名の`layer`で取り込んだファイルの中の文は、先頭に移動しないので対象にしない。文がエントリ以外のファイルにあるときは、そのエントリと外側のレイヤー名も表示する。`@layer`の文どうしの食い違いと、順を複数の文に分けて書いたもの（`@layer high; @layer low;`）は警告しない。前者は取り込みがなくても同じであり、後者はどの文も順を示していないためである。`cached`での再掲と開発サーバーの扱いは、前の項の警告と同じである。
    - v2と異なる点（`MIGRATION.md` §6）: (1) `layer()`が2段以上ある取り込みの中の外部`@import`は、外側の条件を外側の`data:`スタイルシートのimportに書く（`a.b`。postcss-importは逆で`b.a`。§6.4.2）。(2)レイヤーの宣言順が、先頭へ移動する前のソースの順と変わるときは、取り込みの位置に`@layer name;`を追加する（§6.4.3）。(3)無名の`@layer`は別々のレイヤーなので、隣り合っていても結合しない。無名の`layer`で取り込んだファイルの`@layer`の文は、先頭に移動せずにファイルのブロックの中に残す。移動すると、文が宣言する名前とファイルのルールが別のレイヤーに入るためである。(4)名前が正しくない`@layer`の文とブロック（識別子でない`@layer low, x y;`や、CSS全体のキーワード`initial`などを名前にしたもの）はブラウザーが無視するので、何も宣言しないものとする。
    - 隣り合う同じ条件のブロックの結合は、v2のcssnanoに合わせる。前のブロックの最後のルールと後ろのブロックの最初のルールが、入れ子のat-ruleを挟まずに並ぶとき、後ろのブロックのルール（入れ子のat-ruleの手前まで）を前のブロックの末尾へ移動する。`@font-face`や`@layer p, q;`などのルール以外の記述とコメントは、後ろのブロックに残る。
  - `@custom-media`は、Media Queries 5 §10（<https://drafts.csswg.org/mediaqueries-5/#custom-mq>）に従って解決し、定義を出力から削除する。`styles.minify`の値によらず解決する。
    - 圧縮しないときの出力: 定義を削除し、参照のある`@media`のプレリュードを置き換えるほかは、書かれたまま出力する。定義は、行に定義と空白しかなければその行ごと削除し、行末にあれば前の空白も削除する。ルールのコピーを作るときは、囲む`@media … {`を元のルールの最初の行に、閉じ括弧を最後の行に置き、本体は書かれたままコピーする。コピーの間は、ルールが行頭にあれば改行と元の字下げにし、行の途中にあれば空白1つにする。
    - 展開の方法: `(--name)`は、定義のクエリリストが一致するときに真になる。出力の形式は、v2のpostcss-custom-media（`@d-zero/postcss-config`が固定するバージョン）と同じである。クエリが参照だけなら、定義のリストに置き換える。定義が括弧で囲んだ特性1つ（`(width < 1px)`。`not`/`and`/`or`を含まない）なら、その場でその特性に置き換える。それ以外は、ルールを`@media <定義>`の中（参照を常に真のクエリ`(max-color:2147477350)`にする）と`@media <定義の否定>`の中（常に偽の`(color:2147477350)`にする）に1回ずつ出力する。その場で置き換えられない参照1つごとに、ルールの数は倍になる。
    - 定義として扱う範囲: トップレベル、`@layer`/`@scope`/`@container`の中、スタイルルールの中にある定義を対象とし、同じ名前ではレイヤーによらず最後に書かれた定義を使う。それ以外のat-rule（`@media`、`@supports`、`@starting-style`など）の中の定義を対象にするかは仕様が定めていないので、v2が対象にするat-ruleに合わせ、定義として扱わず出力にそのまま残す。名前やクエリのない定義も残す。未定義の名前と、循環に含まれる定義は、参照を書かれたまま残す。
    - 文法に合わないクエリ（`cannot (--a)`、`and`と`or`の混在、`foo(x)`のような関数を含むもの）は、v2と同じく展開しない（どう展開してもブラウザでは一致しない）。このようなクエリを定義に書いた名前は偽になるので、その否定は常に一致する`all`にする。
    - 展開で入れ子が深くなりすぎる（パーサーの上限の256段を超える）ルールは、展開せずに残す。
    - 参照として扱うのは、`<media-in-parens>`の位置にある`(--name)`だけである。関数の引数や特性の値の中の名前は、参照として扱わない。
    - v2と異なる点は§2 #37に示す。照合には`scripts/check-css-custom-media.mjs`を使う。
  - `<style>`要素・`style`属性・`media`属性も、同じ圧縮器で処理する（HTML後処理の一部）。
  - `sourcemap`: `true`のとき、または`onServer`を指定して開発サーバーが返すとき、末尾にinlineのsource map（`/*# sourceMappingURL=data:application/json;base64,… */`）を付ける。ルールと宣言の単位で、`@import`で取り込んだ元のファイルを指す（トークン単位ではない）。`minify: false`では、行と、`@custom-media`で書き換えた箇所の単位で指す。
- `scripts`: esbuild（固定バージョン）を使う。`alias`/`define`/`target`（既定`es2022`）/`minify`/`sourcemap`/`banner`に対応する。esbuildはJavaScript側で`bundle: true`として呼び出し、読み込んだファイルの一覧をコアに返して差分ビルドの依存にする。v2は`target`と`define`を渡さないので、既定の`es2022`とesnextで出力が異なる構文を使うコードでは、v2と一致しない（`scripts.target`に`esnext`を指定すれば一致する）。
- HTML内の`<script>`の中身とイベントハンドラ属性は、コアがesbuildの実行ファイルを子プロセスとして直接呼び出して圧縮する（JavaScriptのスレッドを経由しない）。同じ内容は1回だけ圧縮し、結果はキャッシュディレクトリに保存する（キー: esbuildのバージョンと内容）。esbuildが解析できないコードはそのまま残し、`html.onError`に従って報告する（§9のステージの失敗）。解析できなかったことも理由とともにキャッシュに保存するので、次のビルドでも同じく報告する。結果はterser（v2）と同一ではないが、意味は同じである。esbuildの実行ファイルが見つからないときは圧縮せず、`kamado build`では1回だけ警告する。ページごとの失敗にはしない。開発サーバーは何も表示しない。

## 11. 差分ビルド

- manifest: v2と同じ場所（`<os.tmpdir()>/kamado/<basename>-<hash>/`）に置き、`--cache-dir`で上書きできる（相対パスの基準は§13）。形式はバイナリ（`build-manifest.bin`、version 6）である。文字列と（パス、フィンガープリント）の組を1回だけ書き込み、エントリは番号で参照する。各エントリは、その出力を書き出したときの警告文字列と、Shift_JISで`?`にした文字（§9.5）、読み込めなかった取り込みと展開されなかった`@include`のパス（§9.2）も保持する（差分ビルドで`cached`のとき要約に再掲するため）。末尾のSHA-256で切り詰めや破損を検出し、読み込めなければ全ビルドにする。10万ページでも数十MBに収まる（JSONでは数百MBになる）。内容を確認するときは`Manifest::to_json`を使う。
- plan cache（`plan-cache.bin`、同じディレクトリ）: ページごとに、ファイルとsidecarのフィンガープリントとメタを記録する。ファイルのsizeとmtimeが記録と同じなら、読み込みもハッシュ計算もパースもせずにキャッシュのメタを使う（本文はそのページをビルドするときに読み込む）。何も変わっていなければ、差分ビルドはファイルごとのstatだけで終わる。`--force`のときはplan cacheを使わない。
- 同時に書き込む場合: manifest、plan cache、実行するデータファイルの値（`<cacheDir>/data/`、下の項）は、同じディレクトリの一時ファイルに書き込んでからrenameで置き換える。
  - 一時ファイルの名前には、プロセスIDと、書き込みごとに異なる部分を含める。書き込みごとに異なる部分は、manifestとplan cacheではプロセスごとの乱数とプロセス内の連番、データファイルの値では4バイトの乱数である。したがって、別のプロセスとも、同じプロセス内の別の書き込みとも、一時ファイルは重ならない。別のプロセスには、プロセスIDの空間が異なるコンテナで同じボリュームのキャッシュを使うプロセスも含む。同じプロセス内の別の書き込みとは、プログラムAPIで`build()`と`pages()`・`start()`を並行して呼び出す場合や、別々のスレッドから呼び出す場合の書き込みである。
  - 読み込む側が参照するのは古いファイルか新しいファイルのどちらかで、書き込み途中のファイルは参照しない。同時に書き込んだとき（`build --incremental`と`kamado pages --incremental`を並行して実行するなど）は、最後にrenameしたファイルが残り、どの書き込みも失敗しない。
  - 書き込めなかったときは、manifestではビルドのエラー、plan cacheでは`plan cache:`の警告になる。ただし、同時に書き込んだことが原因で、このエラーや警告が発生することはない。データファイルの値は、書き込めなくても何も表示しない。
  - ロックは使わない。先に書き込まれた記録は残らず、その記録の対象は次の実行で再処理する（結果の正しさは変わらず、処理が遅くなるだけである）。
- 各入力と依存のフィンガープリントは、`(size, mtime_ns)`を先に比較し、変わったときだけSHA-256を計算する（`--force`ではすべて再計算する）。ハッシュが一致すれば（early cutoff）再ビルドしない。同じ依存（レイアウトやコンポーネント）のstatは、1ビルドで1回だけ行う。ビルド中に変更された入力は、読み込んだあとに書き換えられた可能性があるので、manifestに「最新」として記録せず、次のビルドで再処理する。
- 既知の限界: `(size, mtime_ns)`が記録と同じなら、内容は変わっていないとみなす。ファイルシステムの時計の粒度の範囲内で同じサイズに書き換えられた変更は検出できない（`--force`ですべて再計算する）。
- 環境ダイジェスト: 設定ファイルの内容、kamadoのバージョン、`pages.overrides`、各ページが参照したメタのフィールドの値を含む。JSXでレンダリングするページの環境ダイジェストには、ページの一覧のフィンガープリントを含め、`data`の値は含めない。ページの一覧は`nav()`・`breadcrumbs`が使い、いずれかのページのURLかメタが変わるとJSXの全ページに影響する。`data`の値は、下のキー単位の依存で判定する。
- 実行するデータファイル（§3.2）: Nodeが`prepare`の前に、実行するデータファイルをすべて実行し、得られた値（または失敗）をコアに渡す。コアは、静的なデータと同じようにキーごとにハッシュを計算する（失敗したキーは理由のハッシュ）。したがって、データファイルを実行した結果が前回と同じなら（early cutoff）、そのキーを参照したページも再ビルドされない。データファイルのコンパイルはページと同じで、import先が変わればファイルを再実行する（`build`は毎回実行するので、判定は値のハッシュだけでよい）。`build`は、成功した値と読み込んだファイルの状態を`<cacheDir>/data/`に書き込む（開発サーバーの起動用。§12）。`build.report.data`には、`--verbose`のためのデータファイルごとの1行（実行したこと・所要時間・値のハッシュの先頭）が入る。値と、データファイルが読み込んだ入力は含めない。
- `data`の依存はキー単位で管理する。レンダリングごとに`data`を`Proxy.revocable`でラップし、ページが参照したトップレベルのキー（存在しないキーも含む）を記録して、レンダリングのあとにrevokeする。入れ子の値はラップせずに返す。
  - manifestのエントリは、参照したキーと、その時点のキーごとの値のハッシュを保持する。次のビルドで現在のハッシュと照合し、1つでも異なればそのページだけを再レンダリングする（early cutoff。再レンダリングして出力が同じなら、そこで処理を終える）。
  - 列挙（`Object.keys`、スプレッド、`JSON.stringify`、`in`）を行ったページ、記録のないページ（初回、manifest欠落）、レンダリングに失敗したページは、全キー依存（`data`全体のハッシュ）とする。
  - 静的解析を採用しない理由: 参照を検出し損ねると、古い出力が残る。Proxyを通る参照には検出漏れがない。
  - version 5以前のmanifestは読み込まずに全ビルドにする。
- `kamado build --verify-deps`は、レンダリングを終えたページを新しいワーカー（ほかのページの状態が残っていない）で再レンダリングし、出力のハッシュが異なるページ（`inputPath`）を列挙したエラーを赤字で表示してexit 1にする。目的は、モジュールの変数にデータ由来の値を蓄積した（§7.2のルール違反）ために、記録されていない参照が出力に混ざったことの検出である。`Date`・乱数・環境変数のような非決定的な値の参照も、同じ方法で検出される。
  - HTMLは書き出しの前に比較するので、失敗したビルドはmanifestを保存しない（次のビルドは全ビルド）。
  - 対象はそのビルドでレンダリングしたページだけである（`cached`のページはレンダリングしない）。
  - ページごとに新しいワーカーを起動し、サイトの全体（`data`とページの一覧）を渡すので、大きなサイトでは`globs`で絞って使う。通常のビルドの速さには影響しない。
- 依存のないファイルはスキップしない（v2と同じ）。manifestのversionが一致しない場合や、manifestが破損している場合は全ビルドにする。

## 12. 開発サーバー

- `data`が変わったとき: ページのキャッシュ全体は破棄しない。JSXでレンダリングしたページは、レンダリング時に参照した`data`のキーのハッシュ（§11）と比較し、変わったページだけを再レンダリングする。レンダリングの最中に`data`が変わっても、ページはレンダリングを始めた時点の`data`のハッシュで記録するので、次のリクエストで再レンダリングされる。参照したキーが分からないレンダリング（記録なし）は、全キー依存とする。
- 実行するデータファイル（§3.2）
  - 起動前: `<cacheDir>/data/`に前回の値があり、ファイルを構成するモジュールと読み込んだファイルが変わらず、`maxAge`を超えていなければ、実行せずに前回の値を使う。そうでなければ実行する。
  - リクエストごと: 構成するファイルと読み込んだファイルの状態（サイズと更新時刻）、`data.dir`のスクリプトの追加と削除、`maxAge`の経過を検査し、古いデータファイルだけを再実行する。
    - 同時のリクエストは1つの実行を待ち、終わってからもう一度検査する。実行中に来たリクエストは、この検査と再実行を共有する（リクエストの数だけ再実行することはない）。
    - 記録する状態は、実行を始める前のものである。実行中や、実行の順番を待つ間に保存した内容は、次の検査で変更になる。前回の計画にもあったファイルは、計画を作り直す前の状態を記録するので、コンパイル中に保存した内容も次の検査で変更になる。`data.dir`のスクリプトの一覧も作り直す前のものを記録するので、作り直している間に追加したファイルは次の検査で見つかる。
    - 起動時のすべてのファイルと、計画の作り直しで新しく加わったファイルは、コンパイルのあとの状態を記録する。コンパイル中に保存した内容は、次の検査では変更にならない（既知の制限）。
    - データファイルが自分で書き換えた内容も、保存と区別しない。そのため、構成するファイルを実行中に書き換えるデータファイルと、`readFile`で読み込んだファイルをそのあとで書き換えるデータファイルは、リクエストのたびに再実行し、起動時にもディスクのキャッシュを使わない。
    - リクエストのパスが素材（`.css`・`.js`・画像・フォントなど、ページの出力に使わない拡張子）のときは検査しない（実行中のデータファイルを待たない）。ページは、出力の拡張子が何であっても検査する。
  - `maxAge`を超えた最初のリクエストは、再実行を待ち、新しい値を使って応答する（古い値は使わない）。
  - 実行が失敗したとき: 前回の値（ディスクのキャッシュを含む）があれば、警告を表示してその値を使い続け、`maxAge`の経過か構成するファイルの変更まで再実行しない（応答しないサービスのためにリクエストを待たせ続けないため）。前回の値がなければ、そのキーを参照するページを500にする（理由を本文に出力する）。この場合は、5秒後以降のリクエストか、ファイルの変更で再実行する。
  - 値が変わったときだけ、コアに全キーの値と失敗を渡す。`data`の変更と同じ扱いで、参照したキーが変わったページだけが再レンダリングされる。
- 待ち受けるアドレス: `devServer.host`が`localhost`のときは名前を解決せず、`127.0.0.1`と`::1`の両方の同じポートで待ち受ける。`localhost`かどうかは、ホスト名の検査と同じく、小文字にして末尾の`.`を除いて比較する。`http://localhost:<port>/`・`http://127.0.0.1:<port>/`・`http://[::1]:<port>/`のどれでも接続できる。
  - 両方で待ち受ける理由: Nodeの`listen`は名前を1つのアドレスに解決するので、`localhost`を渡すと、OSが最初に返すアドレス（macOSでは`::1`）だけで待ち受けることになる。その場合、空いているアドレスの同じポートを別のプロセスが使える状態になる。
  - 名前を解決しない理由: `localhost`はloopback（RFC 6761 §6.3）であり、hostsファイルが別のアドレスを指していても、マシンの外に公開しないためである。
  - マシンにないアドレス（IPv6が無効な環境の`::1`）は対象から除く。どちらかのアドレスでポートが使われていれば起動しない。ほかの値を指定したときは、書かれたとおりのアドレスで待ち受ける。
  - `Location`の表示は`devServer.host`のままとする（IPv6アドレスはURLの表記どおり`[::1]`と括弧で囲む）。Hostのないリクエストも、このホスト宛てとみなす。`::1`を除いたときも表示は変えない（IPv6が無効なら、OSも`localhost`への接続に`::1`を使わない）。
- サーバーにはhonoを使う。`/` → `index.html`、末尾`/` → `index.html`、拡張子なし → `.html`に対応させる。出力ディレクトリ外は403を返す。マップにない場合は出力ディレクトリから静的に配信し（`.html`/`.htm`への`html.inject`は§9.3）、ファイルがなければ404、コンパイルの失敗は500（本文はエラーメッセージ）を返す。
- リクエストの検査: 開発サーバーはソース（inlineのsource map）や`proxy`の転送先のAPIを返す。そのため、どのルートよりも前に、すべてのリクエスト（`proxy`を含む）に対して2つの検査を行い、どちらかに該当すれば`403`（本文は理由）を返す。ログには`blocked`として出力し、本文を`error`に含める。
  - ホスト名: リクエストのURLのホスト名（`Host`）が次のどれでもなければ拒否する: `localhost`とそのサブドメイン（RFC 6761でloopback）、IPリテラル（IPv4と`[...]`のIPv6）、`devServer.host`、`devServer.allowedHosts`。ホスト名は、小文字にして末尾の`.`を除いてから比較する。`Host`のないリクエストは`devServer.host`宛てとみなす。
    - この検査は、DNSリバインディング（攻撃者のドメインを127.0.0.1に向け直し、そのページから同一オリジンとして読み取る攻撃）への対策である。この攻撃では、`Host`が攻撃者のドメイン名になる。
    - `devServer.host`は待ち受けるアドレス（`0.0.0.0`で全インターフェース）で、その名前へのリクエストも許可する。マシンに届く別の名前（`laptop.local`など）は`allowedHosts`に書く。
    - `allowedHosts`の各値は完全一致で比較する。先頭が`.`の値（`.example.test`）は、そのドメインと全サブドメインに一致する。値はASCIIのホスト名（国際化ドメイン名はpunycode）か括弧付きのIPv6アドレスで、スキーム・ポート・パス・`*`を含む値は設定エラーにする。IPアドレスの値はホスト名の検査には影響しない（IPリテラルは常に許可される）が、クロスサイトの検査で、そのアドレスのページからのリクエストを許可するのに使う。`"all"`のような、検査を無効にする値はない。
    - レスポンスの本文では、`allowedHosts`に追加すれば許可されることと、`host`は待ち受けるアドレスの指定にすぎないことを案内する。
  - クロスサイト: `Sec-Fetch-Site: cross-site`のリクエストは、タブで開くトップレベル遷移のGETだけを許可し、ほかは拒否する。このGETは`Sec-Fetch-Mode: navigate`かつ`Sec-Fetch-Dest: document`で、外部のリンクから開く場合にあたる（ブラウザの遷移はGETだけ）。
    - 防ぐ対象は次の3つである。
      - 別サイトの`<script src>`でバンドルを読み取られること。
      - 別サイトのフォームから`proxy`へPOSTされること（`changeOrigin`は`Origin`を書き換えるので、転送先のAPIのCSRF対策も機能しない）。
      - `iframe`/`frame`/`embed`/`object`に埋め込まれること（内容は読み取れないが、クリックジャッキングに悪用されうる）。
    - タブで開く遷移でも、`proxy`の接頭辞の下（接頭辞の末尾の`/`は無視する）は拒否する。別サイトのリンクや`window.open`によって、転送先のAPIの副作用のあるGETが実行されるのを防ぐためである。
    - `cross-site`以外の値は許可する。該当するのは、`same-origin`、`same-site`（別ポートの`localhost`など）、`none`（アドレスバーから開く）、未知の値である。
    - `Origin`のホスト名がリクエストのホスト名と同じなら、同一オリジンとして許可する。LANのIPで開いた自サイトのフォームやfetchには、`Sec-Fetch-*`が付かないためである。
    - ブラウザは`127.0.0.1`と`localhost`を別のサイトとして扱うので、`cross-site`でも`Origin`のホスト名がホスト名の検査を満たせば許可する（同じマシンの別のツールからのfetchやフォーム）。ただし、`Origin`のIPリテラルは、loopback・`devServer.host`・`allowedHosts`に書かれたアドレスだけを許可する。公開アドレスに置かれたページの`Origin`もIPリテラルになるためである。
    - `Sec-Fetch-Site`がないときは`Origin`だけを参照し、同じルールで判定する。
    - `Origin: null`（`sandbox`属性のiframe・別サイトを経由したリダイレクト）は拒否する。自サイトの`sandbox`付きiframeからの送信も許可しない（`Sec-Fetch-Site`も`cross-site`になる）。
    - `Sec-Fetch-*`も`Origin`も送らないクライアント（curlなど）は許可する。
    - レスポンスの本文には`Origin`と`Sec-Fetch-Dest`を含め、アドレスバーから開くか、自分のツールなら`Origin`のホスト名を`allowedHosts`に追加するよう案内する。
    - 限界: ブラウザは`Sec-Fetch-*`をpotentially trustworthyなURL（`https:`、`localhost`、loopbackのIP）宛てにしか送らない（Fetch Metadata Request Headers §3）。loopback以外のホスト（`http://192.168.1.5:3000`や`http://laptop.local:3000`）を平文のまま開いているときは`Origin`だけで判定することになり、`Origin`のないGET（`<script src>`・iframe・`proxy`へのリンク）は防げない。フォームの送信とCORSのfetchは防げる。DNSリバインディングは、ホスト名の検査で防ぐ。
- MIMEは一般的な拡張子の表で決める（表にない拡張子は`application/octet-stream`）。
  - 出力ディレクトリから静的に返すファイル（`html.inject`を挿入しないファイル）の`Content-Type`は、拡張子だけで決め、`charset`を付けない（v2は静的なファイルに`charset`を付けなかった）。内容を検査せずに返すので、ヘッダーでUTF-8と指定すると、ファイル自身の`<meta charset>`・`@charset`を上書きし、Shift_JISのファイルが文字化けする。文字コードは、ファイルに宣言があればその宣言で決まり、なければ読み込む側かブラウザの既定で決まる（宣言もBOMもないUTF-8のファイルは、ブラウザの既定で解釈される）。
  - UTF-8と確認できたときだけ`charset=utf-8`を付ける案は採用しない。すべてのファイルを送信前に読み込むことになり、ストリームと`Range`が使えなくなるためである。
  - kamadoが生成するレスポンス（ページ・スタイル・スクリプト）と、`html.inject`を挿入した静的なHTML（UTF-8と確認したバイト列。§9.3）には、`charset=utf-8`を付ける。
  - ファイルへの`Range`（1つのバイト範囲）付きのリクエストには、`206`を返す（動画のシークと、Safariでの再生のため）。複数の範囲や解釈できない値は無視して全体を返し、ファイルの終わり以降を指す範囲には`416`を返す。`ETag`/`Last-Modified`は返さないので、`If-Range`付きのリクエストには全体を返す。
- プロキシ: 最長一致で転送先を決め、`rewrite`と`changeOrigin`に対応する。転送にはNodeの`fetch`を使い（TLSもNodeが処理する）、リダイレクトは手動、ネットワークエラーは502とする。
- ファイル監視とライブリロードの機能はない（v2と同じ）。リクエストごとに依存のstatを確認し、変更がなければメモリの出力を返す（何も書き出さない）。
- コアはサイトを起動時に計画し、リクエストを「本文」「出力ディレクトリのファイル」「JavaScriptにレンダリングを依頼」「esbuildにビルドを依頼」のどれかに振り分ける。JSXページのレンダリングは専用のワーカー1つが行う。Nodeはモジュールをアンロードできないので、コンポーネント（またはコンポーネントがimportするファイル）が変わったら、ワーカーを再作成して全コンテキストを渡す（古いワーカーは、実行中の処理を終えてから停止する）。メタだけが変わったときは、変わったページの差分を渡す。
- ネイティブコアがpanicしたときは、そのリクエストを500にして、コアのサーバーとレンダリングワーカーを再作成する（プロセスは停止しない）。再作成したサーバーは、その時点の設定とページの一覧を読み込み直す。ただし、ポート、ホスト、`allowedHosts`、`proxy`、`startPath`は、起動時の値のままとする。
- 計画の再作成: 計画（URL → ページの一覧）は、リクエストの処理中に、次のときだけ再作成する。ファイル監視の機能はないので、ページのファイルの追加・削除・移動、`outputPathField`の変更、`pages.overrides`の編集（`kamado ui`による書き込みを含む）は、次の条件で検出する。以下では、計画にないURLへのリクエストをmissと呼ぶ。
  - ページがリクエストされ、`pages.overrides`のsizeかmtimeが前回の計画と異なる場合、または`pages.overrides`が前回の計画の直前（mtimeの粒度の範囲内）に書き込まれていた場合。後者では、同じサイズの書き換えが同じmtimeになりうるので、mtimeの粒度の時間が過ぎたあとに1回読み込み直す。入力ディレクトリは走査しない。ページのファイルをstatで確認し直し、`pages.overrides`と組み合わせ直す（メタのマージ・仮想ページ・並び順）。ページ以外のリクエスト（画像・スタイル・スクリプト）では`pages.overrides`を検査しない。
  - リクエストされたページの入力ファイルがない場合。入力ディレクトリを走査し直す。そのページは一覧から外れ、404になる。
  - リクエストされたページの`outputPathField`の値が、計画の値と異なる場合。ページのファイルをstatで確認し直し、組み合わせ直す（出力先が重なるページが生じうるので、全ページを組み合わせ直す）。
  - リクエストされたページのメタの`order`が、計画の値と異なる場合。§6の解釈で得られる数を比較するので、表記だけが異なる`"3"`と`3`は同じとみなす。`outputPathField`の値が異なるときと同じく、全ページを組み合わせ直す（並び順とページの番号が変わるため）。
  - ページになりうるURLが一覧になく、そのファイルを置くディレクトリ（入力ディレクトリまでの各階層）のmtimeが、前回の走査のあと、または前回確認したときから変わっている場合。入力ディレクトリを走査し直す。
    - ページになりうるURLとは、出力パスが`outputExtension`で終わるURL（`/dir/`と、拡張子のない`/about`を含む。`outputExtension`が空なら、最後のセグメントに`.`のないURL）のうち、出力ディレクトリに同じパスのファイルがないURLである。
    - ファイルの追加・削除・改名はそのディレクトリのmtimeを変え、ディレクトリの改名はその親のmtimeを変える。ファイルの中身の編集は、ディレクトリのmtimeを変えない。
    - `/favicon.ico`のようにページになりえないURLのmissには、何も検査せずに404を返す。
    - 変更された直後（mtimeの粒度の範囲内）のディレクトリは、確認済みとして記録しない。次のmissで、もう一度走査する。
  - `outputPathField`のあるサイトでは、ファイルの中の値がURLを決めるので、ディレクトリのmtimeでは判定できない。ページになりうるURLのmissでは、ディレクトリが変わっていなくても、入力ディレクトリを走査し直す。再作成したあと（走査して見つからなかった場合も）、そのURLを2秒間記録し、その間の同じURLのmissでは再作成しない。リンク切れのURLへのリクエストが繰り返されても、大きなサイトの応答が止まらないようにするためである。
  - 直前の再作成から200 ms以内に発生したmissでは、404を返さず、残りの時間だけ待機してから再作成する。作ったばかりのページをすぐに開き直せるようにするためである。待機中はコアの状態をロックしない（ただし呼び出しは同期なので、Nodeはその間ほかのリクエストを処理できない）。
  - 計画を再作成したリクエストの中では、missになってももう一度再作成しない（ページのファイルをすべて確認し直した直後で、走査したなら全ディレクトリを確認した直後であるため）。
  - 再作成できなかったmissは記録せず、次のリクエストでもう一度再作成する。
  - 1つのリクエストで再作成するのは2回までとする（`pages.overrides`による再作成と、そのあとページのファイルがなくなった場合か、`outputPathField`の値か`order`が変わった場合の再作成）。それでもページのファイルと計画が一致しないときは、404ではなく500にする。本文では、もう一度リクエストするよう案内する。
- 計画を再作成したあとの処理は次のとおり。
  - 読み込んだファイルの(size, mtime)をメモリに保持し（§11のplan cacheと同じルール。ファイルには書き込まない）、変わっていないファイルは読み込み直さない。
  - ページの番号が変わるので、メモリの出力をすべて破棄し、レンダリングワーカーには次のレンダリングで全コンテキストを渡す（新しいワーカーを作り、レンダリング中のリクエストは古いワーカーが完了させる）。
  - レンダリング中のページは、入力ファイルをもとに新しい一覧と対応付ける。一覧から外れたページの結果は破棄する。
  - スタイル・スクリプト・データ・コンパイル済みのモジュールは計画の対象外なので、破棄せずに使い続ける。
  - 計画の再作成は同期呼び出しなので、その間はほかのリクエストも待機する。
- 計画を再作成できないとき（`pages.overrides`が読み込めない、いずれかのページのfront matterが不正など）は、そのリクエストを500にして、前の計画を使い続ける。ページになりうるURLのmissも同じ扱いにする。404を返すと、作ったばかりのページのfront matterが不正であることが分からなくなるためである。
- 起動後に検出しない変更（再起動が必要）: 設定ファイルと`html.*`の変更、スタイルとスクリプトのファイルの追加と削除。なお、他のページのメタの変更は、参照する側のページ自身のファイルが変わるか、メタを変更したページがリクエストされるまでナビゲーションなどに反映されない。
- スタイルには`styles.sourcemap: "onServer"`（既定）でinlineのsource mapを付け、バナーは開発中の警告に置き換える。スクリプトも同様とする（esbuildはJavaScript側で呼び出す）。

## 13. CLI

コマンドは`kamado build [globs...]`、`kamado server`、`kamado pages`、`kamado ui`、`kamado sync <name|path>`、`kamado ui-settings`である。各コマンドが受け付ける位置引数とフラグは決まっており、それ以外を渡すとエラー（exit 1）にする。タイプミスを見逃さないためであり、§3の未知のキーと同じ方針である。

- 共通（`build`・`server`・`pages`・`ui`・`sync`）: `--config/-c`、`--cache-dir <dir>`、`--help/-h`（`ui-settings`は下のとおり）。`--verbose`は`build`と`server`で使える。
- build: 位置引数`globs`、`--incremental`、`--force`、`--skip-unchanged`、`--verify-deps`（§11）、`--jobs <n|auto>`（`auto`は設定の`build.jobs`と同じく既定の数）。
- server: 位置引数はなく、共通のフラグと`--verbose`だけを受け付ける（`--force`・`--incremental`・`--jobs`・`--skip-unchanged`・`--out`・`--port`・`--open`などは渡すとエラー）。
- pages: `--out <file>`、`--incremental`（位置引数と、`--force`・`--jobs`・`--skip-unchanged`・`--verify-deps`・`--verbose`は受け付けず、渡すとエラー）。
- ui: `--port <n>`（既定は`devServer.port + 1`）、`--open`/`--no-open`（既定は`devServer.open`）。`--out`、`--force`、`--jobs`、`--skip-unchanged`、`--incremental`、`--verbose`、`--verify-deps`、位置引数は、`ui`に渡すとエラー。`--port`と`--open`は`ui`だけのフラグで、ほかのコマンドに渡すとエラー。
- sync: 位置引数は1つで、`ui.syncFunctions`の`name`か、スクリプトのパス（§14.2）。`--yes/-y`（差分の確認を省く）。`--out <file>`（差分の全件を書き込むファイル。§14.2「差分の確認」）。`--force`、`--jobs`、`--skip-unchanged`、`--incremental`、`--verbose`、`--verify-deps`、`--port`、`--open`、`--no-open`は、`sync`に渡すとエラー。
- ui-settings: `list`、`reset [--config <file>]`、`delete <config-file>`か`delete --all`（`ui`が保存した設定の確認と削除。§14.2）。`--all`は`ui-settings delete`だけのフラグで、ほかのコマンド・サブコマンドに渡すとエラー。`--config`は`reset`だけで使える。`--cache-dir`、`--port`、`--open`、`--no-open`、`--out`、`--force`、`--jobs`、`--skip-unchanged`、`--verify-deps`、`--incremental`、`--verbose`は、`ui-settings`に渡すとエラー。

設定エラーは赤字で表示してexit 1にする。進捗表示（スピナー、done/total、`Build completed in Xs`）と色分けはv2に準じる。

`build`の要約と`pages`が端末に出す警告は、1件を1行にし、制御文字（改行・ANSIエスケープ・双方向制御など）を`\x1B`のような表記にする。`server`の警告は、エラーのスタックを読めるように改行を残し、行ごとに同じ表記にする。CLIのエラー、`server`のリクエストのログとプロキシのエラー、`server`と`ui`の停止時のエラー、`ui`の警告、esbuildの警告も、改行を残して同じ表記にする。警告とエラーはファイル名やページの中身を引用するので、端末の表示を操作させないためである。`build.report`と`map.json`の`warnings`は書き換えない。

`globs`（複数可）は、ビルドするページ・スタイル・スクリプトを、入力ファイルの指定で絞り込む。

- 相対パスはcwd基準（コマンドを実行した場所からのパス。v2と同じ）とし、絶対パスはそのまま使う。
- `*` `?` `[` `]` `{` `}`を含む値はglobとして扱う。含まない値はファイルのパスとして扱い、そのファイルがなければエラー（exit 1）にする。ディレクトリのパスは、その中のすべてのファイル（`dir/**`）を指す。
- ページ・スタイル・スクリプトが1つも該当しなかった値（一致しないglob、ページでない画像のパスなど）は、警告を表示してビルドを続ける。先頭が`!`の否定パターンはエラーにする。
- 基準のディレクトリの名前に、globで特別な意味のある文字（`(`や`|`を含む）があれば、エスケープして照合する。
- コアは入力ファイルを、設定ファイルのディレクトリ・`dir.input`・たどったパスで識別し、途中のシンボリックリンクを解決しない。`globs`も同じく、指定された表記のまま照合する。cwdはシンボリックリンクを解決した実体のパスなので、CLIは設定ファイルのパスも実体のパスに変換する。
- globの中の`\`はエスケープなので、Windowsでもglobは`/`で区切って書く。

`kamado pages`は、ビルドせずに計画の全ページをJSONの一覧として書き出す（形式は§14.1）。

- 出力先: `--out`がなければ標準出力に、あれば`<file>`に書き込む（相対パスはcwd基準。親ディレクトリがなければ作成する）。
- 位置引数: `globs`のような位置引数は受け付けず、渡すとエラー（exit 1）にする。`build`の`globs`と同じように絞り込めると考えて入力した人が、全ページの一覧が出力されたことに気づかないのを防ぐためである。
- `--incremental`は`build`と同じ意味で、plan cacheを読み込み、変わっていれば更新する（§11）。
- 端末への表示: 計画の前に`Reading pages...`、完了時に`Wrote map.json (1,234 pages) in 0.8s`（`--out`がないときは`Listed 1,234 pages in 0.8s`）を、1行ずつ標準エラーに出力する。計画の警告（§14.1の`warnings`）があれば、完了の行の前に`warning: <警告>`を1件1行で出力する。書式は`build`と同じである（色は付けない）。標準エラーにも出力するのは、一覧をファイルに書き込んだときに、出力先の衝突などを見逃さないためである（JSONの内容は変わらない）。
- `--out`は`pages`と`sync`のフラグで、`build`・`server`・`ui`に渡すとエラーにする（エラーを表示せずに無視することはない）。`--out`が空なら、計画を読み込む前に`--out needs a file name`でエラーにする（`sync`では、スクリプトを実行する前）。書き込めないとき（既存のディレクトリを指定したときなど）は、`cannot write <out>: <理由>`でエラーにする（`sync`も同じ）。
- 計画はRustの同期呼び出しなので、スピナーは動かない。

コマンド名は`kamado`である（`packages/kamado/package.json`の`bin`）。

`kamado ui`は、§14.2の書き戻しを使って、ページのURLとメタの編集、ページの追加・削除、仮想ページへの変換をブラウザで行うコマンドである（開発サーバーとは別のポートで動く）。

`kamado sync`は、プロジェクトのスクリプトを実行する。スクリプトに`write`があれば、外部データとの差分を表示し、確認のあとで外部データへ書き出す。なければ、外部データのページとの差分を、ローカルリポジトリのファイルに適用する（取り込み。§14.2の「同期」）。

`kamado ui-settings`は、`kamado ui`の画面が保存した設定（§14.2）を、プロジェクトごとに表示（`list`）・削除（`reset`・`delete`）する。ビルドもレンダリングもせず、保存先の設定ファイル以外は読み書きしない。

- `list`は、保存済みのプロジェクト（設定ファイルの実体パス）を、保存した日時とともに1行ずつ出力する。設定ファイルがすでにないプロジェクトにはマークを付ける。
- `reset`は、`--config`（既定`./kamado.config.jsonc`）のプロジェクトの設定を削除して、そのプロジェクトを初期値に戻す。
- `delete <config-file>`は、指定したプロジェクトの設定を削除する。指定には、設定ファイルの実体パス、または設定ファイルのあるディレクトリを使う。すでにないプロジェクトは、`list`に表示された表記のパスで指定する。保存された設定がないプロジェクトを指定するとエラーにする。保存先の設定ファイルが破損しているときと新しいバージョンのときも、何も変更せずにエラーにする（破損したファイルを削除するには`--all`を使う）。
- `delete --all`は保存先の設定ファイルそのものを削除する。全プロジェクトの設定と言語の設定が失われる。
- 保存先の設定ファイルが破損しているか新しいバージョンのとき、`list`は読み込めないと表示するだけで、移動も書き込みもしない。`reset`は、破損したファイルを退避して新しく作成する（§14.2）。新しいバージョンのファイルでは、何も変更せずにエラーにする。

プログラムAPI: `build(configPath, options?)`、`start(configPath, options?)`、`pages(configPath, options?)`、`ui(configPath, options?)`、`sync(configPath, target, options?)`。

- 第1引数は設定ファイル（JSONC）の絶対パスの文字列で、オブジェクトは受け取らない（相対パスの基準になるディレクトリが、設定ファイルの場所であるため）。
- `options`はCLIのフラグに対応する。受け付けないキー（タイプミスを含む）を渡すと`unknown option: <key>`で例外にする（§3の未知のキーと同じ方針。TypeScriptの型だけでは、JavaScriptからの誤った呼び出しを検出できないため）。
  - `build`: `incremental`/`force`/`skipUnchanged`/`targets`/`jobs`/`cacheDir`/`onProgress`
  - `start`: `verbose`/`cacheDir`/`write`
  - `pages`: `incremental`/`cacheDir`
  - `ui`: `port`/`open`/`cacheDir`/`write`（ログの行の出力先。`start`と同じ）/`uiDir`/`settingsFile`（設定の保存先。既定は§14.2の場所）
  - `sync`: `yes`/`cacheDir`/`write`（`ctx.log`の行の出力先。各行は`[info] メッセージ`の形式で、末尾に改行が付く。既定は標準エラー）/`signal`（`AbortSignal`。中止すると同期をキャンセルし、スクリプトを停止する。`sync()`はSIGINTなどのシグナルを扱わないので、呼び出し側が中止する手段である）
- `ui()`は、起動したUIの`{ url, close() }`を返す。
- `sync()`の第2引数`target`は`kamado sync`の位置引数と同じである（`name`を先に照合し、一致しなければcwd基準のパスとして扱う。`sync()`でもcwdが基準になる）。`sync()`は差分の適用まで行い、`{ applied, summary, direction }`を返す。
  - `direction`は`import`か`export`である。
  - 差分がないとき（取り込みで`read`が現在と同じ、書き出しで外部データが範囲と同じ）は、`applied`が`false`で、何も書き込まない。
  - 差分があるとき（`read`のない書き出しでは常に）、`yes`がなければ何も書き込まずに例外にする（確認は`kamado sync`が端末で行う。`sync()`は確認を求めない）。
  - スクリプトの失敗（§14.2）・適用できない戻り値・確認されない差分・適用の拒否・キャンセルは、`SyncError`（`Error`を継承する）でrejectする。`kind`は`failed`・`invalid`・`cancelled`・`refused`・`unconfirmed`のどれかである。
    - `failed`には`scriptStack`（スクリプトのスタック）、`invalid`には`problems`（全件）、`refused`には`failures`、`unconfirmed`には`summary`が付く。書き出しで、確認の間にローカルリポジトリが変わったときは、`failures`は空で、理由は`message`に入る。
    - `failed`と`cancelled`には`phase`（`read`か`write`）が付くことがある。`write`は、外部データが書き込み途中の可能性があることを表す。
- `pages()`は§14.1の一覧を`PageMap`として返し、ファイルには書き込まない（`--out`はCLIのフラグである。ファイルに書き込むなら、呼び出し側で`JSON.stringify`する）。Promiseを返すが、計画は同期呼び出しなので、その間はイベントループがブロックされる（戻り値の形を`build()`のPromiseとそろえているだけで、イベントループが空くことは保証しない）。
- `targets`の相対パスは、設定ファイルのディレクトリ基準とする（設定と一緒に渡す値なので、設定の中のパスと同じ。CLIの`globs`だけがcwd基準）。
- `cacheDir`の相対パスの基準も、同じようにAPIとCLIで異なる。APIの`cacheDir`（`build`・`start`・`pages`・`ui`・`sync`）は設定ファイルのディレクトリ基準（設定の`build.cacheDir`と同じ。`/`で始まるパスはそのまま使う）、CLIの`--cache-dir`はコマンドを実行した場所（cwd）基準とする（CLIがcwdで絶対パスにしてから渡す）。同じ相対パスでも、設定ファイルのディレクトリとcwdが異なれば別のキャッシュ（manifestとplan cache）を指す。取り違えても、差分ビルドが毎回coldになるだけで、エラーにはならない。
- globとファイルのパスの扱いはCLIと同じである（一致しないglobは`build.report`の`warnings`、存在しないファイルは例外）。

## 14. ビルドの出力: `build.report`とページの一覧

`build.report`にパスを指定すると、ビルド結果のJSONを書き出す。postbuildのスクリプトで使う。

```jsonc
{
	"version": 1,
	"pages": [
		{ "url": "/a/", "inputPath": "…", "outputPath": "…", "status": "built", "meta": {} },
	],
	// ページ以外の出力（styles / scripts）
	"assets": [
		{ "kind": "style", "inputPath": "…", "outputPath": "…", "status": "cached" },
	],
	"warnings": [],
	"elapsedMs": 1234,
	// 前回のビルドで書き出したページを再レンダリングした理由。再レンダリングしたページがあるときだけ出力する（初回は出力しない）
	"reasons": [["/a/", "data.posts changed"]],
	"data": ["data posts: ran (231ms, hash a1b2c3d4)"],
}
```

- `status`は`built`/`cached`（差分ビルドで省略した）/`unchanged`（`skipUnchanged`で、出力が同じバイト列だった）/`skipped`（`targets`の対象外）/`virtual`（仮想ページ。書き出さない）のどれかである。
- `kind`は`style`/`script`のどちらかである。
- `reasons`は`[url, 理由]`の組で、`kamado build --verbose`ではそのページの行の後ろに出力する。理由は、参照した`data`のキーが変わった（`data.<key> changed`）、全キー依存で`data`が変わった、ページ・importしたモジュール・ページの一覧（`nav()`・`breadcrumbs`）・設定が変わった、のどれかである。値とURLは出力せず、キー名だけを出力する。
- `data`は、実行するデータファイル（§3.2）ごとの1行（`data <key>: ran (<ms>ms, hash <先頭 8 字>)`）で、`--verbose`ではページの行の前に出力する。実行するデータファイルがないときは、`data`自体を出力しない。

### 14.1 ページの一覧: `kamado pages`

`kamado pages`と`pages()`（§13）は、レンダリングせずに計画（§5、§6）の全ページを、1ページ1要素のフラットな配列で書き出す。ディレクトリマップをスプレッドシートなどに出力するための一覧で、`pages.overrides`（§6）とは逆向き（kamadoからスプレッドシートへ）の経路にあたる。`build.report`はビルドが完了しないと書き出されず、`fileSlug`・`filePathStem`・`extension`と階層を含まない。ページの探索とメタの抽出はレンダリングの前に終わるので、レンダリングに依存しない一覧は、ビルドの完了を待たずに`kamado pages`で書き出す。

```jsonc
{
	"version": 1,
	"pages": [
		{
			"url": "/about/history/",
			"inputPath": "/site/src/about/history/index.tsx",
			"outputPath": "/site/htdocs/about/history/index.html",
			"fileSlug": "history",
			"filePathStem": "/about/history/index",
			"extension": ".tsx",
			"depth": 2,
			"parent": "/about/",
			"virtual": false,
			"meta": { "title": "…", "layout": "default" },
		},
	],
	"warnings": [],
}
```

- `url`から`extension`までは§5の`page`と同じである。`meta`は§4のマージ後の全キーで、JSXが参照する内容と一致する。`date`（ビルドを始めた時刻で、ページの情報ではない）は含めない。`breadcrumbs`と`titleList()`が解決するタイトルも含めない（読み込む側が`meta.title`を使う）。`fileSlug`は§5のとおり、`index`のページでは親ディレクトリの名前なので、ルートの`index`では入力ディレクトリの名前になる（`dir.input: "."`ならプロジェクトのディレクトリの名前）
- `depth`は、`nav()`のツリー（`pathListToTree`）と同じ方法で数えた深さである
  - URLを`/`で区切ったときの、最後のセグメントを除いた数（ディレクトリの数）に、そのページがディレクトリの`index`でなければ1を足す。`/`は0、`/about/`と`/a.html`は1、`/about/history/`と`/about/history.html`は2になる
  - `index`とみなすのは、最後のセグメントが空（`/`で終わる）か、拡張子を除いた名前が大文字小文字を区別せずに`index`であるページである（`/a/INDEX.html`、`outputExtension: ""`のときの`/a/index`）
  - ツリーに含まれない拡張子（`.php`など）のページにも、同じ方法で数えた値を付ける
  - ツリーはURLをURLとして解釈するので、ファイル名に`?` `#` `\`を含むページでは深さの算出方法が異なる（ツリーは`?`と`#`以降を除去し、`\`を`/`として解釈する）。一覧はURLの文字列を`/`で区切るルールに従い、そのファイルがある場所の深さを出力する
- `parent`は、ツリーでそのページの親になるディレクトリのURLである
  - `index`のページはディレクトリそのものなので、その1つ上のディレクトリになる（`/about/history/`の親は`/about/`、`/about/`の親は`/`）。ほかのページは、そのページがあるディレクトリになる（`/about/history.html`の親は`/about/`）。`/`は`null`になる
  - 表記は`url`と同じで、再エンコードしない
  - そのURLのページが一覧にあるかは、読み込む側が`url`で検索して判定する。ディレクトリの`index`がないときのほか、`pages.outputExtension`が`.HTML`のように大文字を含み、`index`のURLが`/x/index.HTML`になるときも、`/x/`のページはない
- `virtual`は、`pages.overrides`の仮想ページ（§6）かどうかを表す
  - 仮想ページには入力ファイルがないので、`inputPath`と`extension`は`null`になる。計画は仮想ページにもURLから逆算した入力パスを保持するが、存在しないファイルのパスを一覧に載せると、実在するファイルと取り違えるためである
  - `outputPath`には、ファイルは書き出されないが、そのページが本来置かれる場所（URLから決まる）を出力する。ディレクトリマップには、kamadoが出力しないページ（外部が応答するページ、まだ作っていないページ）の場所も必要なためである。`fileSlug`と`filePathStem`もURLから決まる
- 並び順は計画の順で、`pages`や`nav()`と同じである（メタの`order`で決まる。§6）。`targets`は受け付けず、sitemap（§15）と同じく計画の全ページを出力する
- `warnings`は計画の警告である（`outputPathConflict`、書き込めなかったplan cache）
- 出力は`build.report`と同じcompactなJSONである（プログラムが読み込むので、整形しない）。`kamado pages`は末尾に改行を1つ付ける

### 14.2 ページの編集: `kamado ui`

`kamado ui`と`ui()`（§13）は、§14.1の一覧をブラウザの表で編集し、ソースへ書き戻す。編集の対象は、URLとメタ（§4）と、ページの有無である。ページの有無の編集とは、ページの追加・削除と、ファイルのあるページの仮想ページへの変換・その逆の変換を指す。ページの本文やコンポーネントは編集しない（追加したページのファイルは、最小のひな形から作成する）。ビルドもレンダリングもしない。この節では、ソースへの書き戻しとコアのAPIの仕様を定める。

**書き込み先（定義元）**

- メタのキーは、§4でその値を決めたソース（定義元）に書き込む: `pages.overrides`（`overrides`）、sidecar `.json`（`sidecar`）、ページファイル内（`inFile`。`.html`はfront matter、`.tsx`/`.jsx`は`export const meta`）
  - 新しいキーは、`ui.keys.<key>.newKeyOrigin`（§3）がないか`inFile`なら`inFile`に書き込む。`overrides`なら、そのページの`pages.overrides`の項目に書き込む（項目がなければ、`{ "url": …, "meta": { … } }`の項目を末尾に追加する。`virtual`は書き込まない）。仮想ページにはファイルがないので、`newKeyOrigin`によらず`overrides`にだけ書き込む（仮想ページは、`pages.overrides`の項目としてだけ存在する）
  - `newKeyOrigin`が適用されるのは、実在のページで、そのキーがまだどの定義元にもないときだけである。ページを追加する編集（`create`）が書き込むキーは、URLを指定するための`outputPathField`のキーだけで、`newKeyOrigin`によらずページのファイルに書き込む。仮想ページのファイルを作る編集では、項目のキーをファイルへ移動する。作成後の`set`は新しいキーの書き込みにあたり、同期が行の`meta`を書き込む処理も同じである。すでにあるキーは、上のとおりその値の定義元に書き込む
  - `pages.overrides`の項目を追加するのは、次の3つの場合だけである。`newKeyOrigin`が`overrides`のキーを実在のページに新しく書き込むとき、仮想ページを追加するとき、実在のページを仮想ページにするとき（下の「ページの追加・仮想化・実体化・削除」）
  - 項目のキーをすべて削除しても、項目は削除せず、`{ "url": …, "meta": {} }`の形で残す。`pages.overrides`の項目は人が書いたものである場合もあるので、キーの削除に伴って項目を削除することはしない。項目を削除するのは、ページを削除・実体化するときである
  - キーを削除すると、定義元のソースから削除され、優先順位が下のソースに同じキーがあれば、その値が有効になる（値が空になるのではない）
- 一覧のメタの値は、`{ "value": …, "origin": "inFile" | "sidecar" | "overrides", "editable": true | false, "reason": "…" }`の形で、定義元と、編集できるか（できないときは理由）を返す
- `outputPathField`のキー（§5）は、一覧の`meta`には`editable: false`と理由つきで残し、`columns`には入れない。メタのキーとしての書き込み（set・delete）は`notEditable`で拒否し、URLの変更として扱う（URLの検査を通さずに出力先を変更できないようにするため）。URLがこのキーで決まるかどうかは、計画（§5）と同じく、ページファイルとsidecarだけを参照して判定する（`pages.overrides`にだけあるキーは、URLの決定に使わない）
- `pages.overrides`は、手で書いても、prebuildが生成しても、`kamado ui`が書き込んでもよい。prebuildが再生成する運用では、元のデータが基準になり、`kamado ui`が書き込んだ内容は次のprebuildで失われる

**編集できないもの**（一覧では`editable: false`と`reason`を返し、書き込みは`notEditable`で拒否する）

- YAMLのfront matterのすべてのキー: front matterが次のどれかに該当するとき
  - アンカー・エイリアス・`<<`を含む。パーサーはこれらを読み込み時に展開して値の由来を破棄するので、1つを書き換えると、同じアンカーを参照するほかのキーの意味が変わる
  - マッピングでない
  - ブロックのマッピングでない（`{a: 1}`のようなflow、1列目から始まらないもの）
- YAMLのfront matterにキー`<<`を新しく書き込むこと（パーサーは引用符つきでもマージキーとして解釈する）
- `export const meta`のすべてのキー: オブジェクトリテラルでないとき（`null`、配列）
- `export const meta`に同じキーが2回書かれているときの、そのキー（`a`と`\u0061`のように、表記が違っても同じ名前なら同じキー）。後ろの値が使われるので、どれを書き換えるかが決まらない
- `export const meta`にキー`__proto__`を書き込むこと。値の中のオブジェクトのキー（`{"a":1,"__proto__":{"x":2}}`のような値）も同じである。オブジェクトリテラルの`__proto__: v`は、引用符つきでも、プロパティではなくプロトタイプを設定する。書き込んだ結果を読み込むと、§4のとおりビルドエラーになる。計算されたキー`["__proto__"]`はプロパティになるが、§4のとおり計算されたキーも読み込めないので、この形式も使わない。HTMLのfront matter、sidecar、`pages.overrides`はJSONとYAMLで、`__proto__`は普通のキーなので、同じ値を書き込める（`__proto__`のキーが必要なデータは、そこに書く）
- `outputPathField`のキー（上）

**書き戻し**: 編集しない部分のバイト（コメント・引用符・空白・改行コード・BOM・キーの順）は変えない。編集したキーの値だけを置き換え、追加・削除したエントリの行だけを追加・削除する。ファイルはUTF-8のまま、元のファイルに直接書き込む（`fs::write`。シンボリックリンクの先とパーミッションを維持する）。同じ値をsetしたときは、ファイルのバイトを変えず、書き込みもしない。

- 書き込む前の確認: 書き込む結果を、計画の読み込みと同じ方法で解析し直し、意図した値になることを検証する。意図した値とは、そのキーだけが変わり、ほかのキーとほかのエントリは変わらないこと（HTMLのページは本文も変わらないこと）である。検証で一致しなければ、何も書き込まずに`invalid`で拒否する。書き戻しの誤りで破損したファイルが残るのを防ぐためである
  - `pages.overrides`は、全体を解析し直さずに、編集したエントリを解析し直し、エントリの前と後ろのバイトが元のままであることを検証する。10万ページの`pages.overrides`では、全体を解析し直す時間が、編集にかかる時間の大半を占めるためである
  - `pages.overrides`の項目そのものを変える編集（項目の追加・削除、仮想ページかどうかの変更）では、全体を解析し直して、変更した項目以外が元のままであることを検証する。この編集は続けて計画を読み直し（URLの移動と同じ）、計画がファイル全体を読み込むので、全体を読み込む時間は増えない
- 変更は、すべて書き込むか、1つも書き込まないかのどちらかにする。URLの移動のように複数のファイルに及ぶ変更が途中で失敗したら、すべて取り消して`io`を返す
  - 移動したファイルは元の名前に戻し、書き込んだファイルは元の内容に戻す（元がなかったファイルは削除する）。移動先のために作ったディレクトリも削除する（取り消したあとのツリーは、開始前と同じになる）。空になった元のディレクトリを削除するのは、すべてが成功したあとなので、取り消しの時点では何も削除していない（下の「URLの変更」）
  - ファイルを削除する編集（仮想化・削除）は、削除するファイルをまず同じディレクトリの別の名前（`.<名前>.kamado-removed`）に変更し、ほかの書き込みがすべて成功してから削除する。途中で失敗したときは、名前を戻して取り消す（内容を書き戻すのではないので、パーミッションもシンボリックリンクも元のまま）。その名前のファイルがすでにあれば（中断した編集で残ったもの）、そのファイルは変更せず、番号を付けた空いている名前（`.<名前>.kamado-removed.1`…）を使う
  - 最後の削除は、取り消しの対象にしない。その時点で変更はすべて完了しているので、削除できなかった別名のファイルはそのまま残す（書き込みを取り消しても、すでに削除したファイルは戻らず、サイトに不整合が生じる）。成功のレスポンスに`"warning"`（削除できなかったファイルの名前と理由）を含めて通知する。画面は、実行した操作と一緒に状態欄に表示する
- 値の見えない文字: 書き込む値の文字列とキーが、「名前の文字」（下の`create`）に挙げる文字のうち、`\`以外を含むときは、拒否せず、その文字をエスケープして出力する。対象は、制御文字、双方向制御文字、U+2028・U+2029、見えない文字である。拒否しないのは、外部データの値がこれらの文字を含んでいてもよいためである。そのまま出力すると、レビューや`git diff`で、見た目が同じ別の値になる（ゼロ幅スペース）か、行の表示が変わる（右から左への上書き）。エスケープした値は、読み込むと同じ値に戻る
  - 16進は小文字にする。YAMLのdouble-quotedは`\uXXXX`で、U+FFFFを超える文字は`\UXXXXXXXX`にする。JSONは`\uXXXX`で、U+FFFFを超える文字はサロゲートペアにする
  - `export const meta`は、元の引用符のまま、JSONと同じ`\uXXXX`で出力する。`\t`など名前のある制御文字は、JSONと違い、`\u0009`の形で出力する。サロゲートペアは、§4のとおり1つの文字として読み込む
  - 配列・オブジェクトの中の文字列とキーも同じように扱う
  - ファイルにすでに生の文字で書かれた値と同じ値をsetしたときも、バイトを変えない（上の「書き戻し」のとおり）
  - これらの文字を含まない値の出力形式は変わらない
- YAMLのfront matter: 対象は最上位の階層のキーだけである。値は全体を置き換える。配列とオブジェクトは、JSONと同じ形式の1行のflow（`{"a":1}`）で出力する。編集したキー自身の元の表記は、元の値がブロックスカラー（`|`・`>`）で、新しい値が文字列のときだけ維持する（下の「ブロックスカラー」）
  - 文字列: plainで出力して同じ文字列として読み込めるときは、plainで出力する。そうでなければdouble-quotedで出力する。double-quotedにするのは次のとおり
    - 空の文字列
    - plainで読み込むと別の型（数値・真偽値・`null`）になるもの
    - plainで読み込むとYAML 1.1の暗黙の型になるもの: timestamp（`2026-11-25`、`2026-11-25 10:00:00`）、`_`を含む数（`1_000`、`1_0.5`）、`0b`の2進数（`0b101`）、`:`区切りの60進数（`1:30`、`12:30:45`）
    - 先頭が`- ? : , [ ] { } # & * ! | > ' " % @`かバッククォートのもの。`: `か` #`を含むもの。`:`で終わるもの。前後に空白のあるもの
    - 見えない文字（上の「値の見えない文字」。制御文字は、改行とタブも含めて該当する）を含むもの
  - YAML 1.1の型: kamadoは§4のとおりYAML 1.2のcoreスキーマで解釈し、上のtimestampと数を文字列として読み込む。kamadoの中では差が生じないが、同じfront matterを読み込むgray-matter（js-yaml）などはDateや数として解釈する。型が変わってテンプレートや比較が気づかないうちに正しく動作しなくなるのを避けるため、kamadoの解釈では文字列になる値にも引用符を付ける
    - 解釈の境界はパーサーによって異なる。js-yaml 3は`:`の60進数まで数として解釈する。js-yaml 4は日付と`_`・`0b`の数を解釈し、`:`の60進数は文字列とする。`yaml`はどれも文字列とする
    - そのため、判定の範囲は上に挙げた形式より少し広く、js-yamlが文字列と解釈する形式（`1:99`）にも引用符を付けることがある。余分に引用符を付けても、どのパーサーでも同じ文字列として読み込める
  - 数値: JSONの形式で出力し、`NaN`と無限大は`null`にする
  - ブロックスカラー: 書き換える前の値が`|`（リテラル）か`>`（折りたたみ）で、新しい値が文字列のとき、新しい値も同じ種類のブロックスカラーで出力する
    - 字下げの幅は元の値と同じにする。元に字下げの指示子（`|2`）があれば、指示子も付ける
    - chompingの指示子は、新しい値の末尾の改行の数で決まる。0個は`-`、1個は付けない、2個以上は`+`で、2個目からは空行として出力する
    - `+`で出力するときは、エントリのあとに続く空行が値の末尾の改行として解釈されるので、それらの空行も一緒に置き換える。`+`で出力しないときは、続く空行は値に含まれないので、そのまま残る
    - ヘッダー行の末尾のコメントは、ほかのエントリの行と同じく失われる
    - リテラルでは、値の改行をそのまま改行として出力する
    - 折りたたみでは、段落（空行で区切られた行のまとまり）ごとに、元の行を先頭側と末尾側から新しい値と照合する。新しい値と同じ並びの行はそのまま残し、その間の変わった部分だけを、元の最も長い行の幅で、空白が1つの位置で折り直す。幅は文字数で数え、元が1行だけなら80文字とする。空白が連続する位置と、行頭・行末の空白では折らない。段落の数や空行の数が変わったときは、その段落を折り直す
    - 次の値は、ブロックでは同じ意味で出力できないので、上のplainかdouble-quotedで出力する
      - 空の値と改行だけの値
      - 制御文字（リテラルでも、改行以外はタブを含めて）か見えない文字（U+2028・U+2029を含む。上の「値の見えない文字」）を含むもの
      - 行末に空白のあるもの
      - 折りたたみで、行頭に空白のあるもの
      - 先頭の行が空白で始まるもの（元に字下げの指示子があるときは出力できる）
    - 元のブロックに行がないときも、字下げの幅を決められないので、ブロックにしない
    - パーサーによって解釈が異なる値も、ブロックにしない。`+`で出力すると、最後のエントリでは閉じfenceの直前が空行になり、gray-matterはその1つ目の改行を値に含めない。続く行が、字下げの幅より長い空白だけの行のときは、js-yamlがそれを値の行として解釈する
    - さらに、出力した結果を読み込んで元の値と同じにならなければ、同じくplainかdouble-quotedで出力する
  - キー: 新しいキーは、英字か`_`で始まり、英数字・`_`・`-`・`.`だけで構成され、plainで読み込むと文字列になる名前ならそのまま出力する。そうでなければdouble-quotedで出力する
  - 追加・削除・範囲: キーは最上位の階層の末尾に追加する。削除するのは、そのキーの行（複数行の値を含む）だけである
    - エントリの範囲は、その値の最後の行までとする。あとに続く空行と1列目のコメント行は、次のエントリに属するものとして残す（ブロックスカラーの中のインデントした`#`の行は値）。編集したエントリ自身の行の末尾のコメントは失われる
    - 最後のキーを削除して残りが空白だけになったら、front matterのfenceごと削除する（閉じfenceのあとの改行1つも削除する。コメントが残るならfenceを残す）。終了行の`---`のあとに空白・タブがあるときは、それは本文の先頭なので、本文のバイトを変えないように残す
  - front matterのないファイル: キーを追加するときは、BOMの直後に`---`で囲んだfront matterを作成する。改行コードは、既存のfront matterの最初の改行に合わせる（front matterのないファイルは、ファイルの最初の改行に合わせる。なければ`\n`）
- JSON（sidecarと`pages.overrides`）: メンバーの値だけを置き換える。値はcompactなJSONで出力する
  - 追加するメンバーは、最後のメンバーの後ろに、インデント（タブか空白）と末尾のカンマの有無を、そのオブジェクトの既存のメンバーに合わせて出力する。空のオブジェクトに追加するときは、1行なら`{ "k": v }`、複数行ならその行のインデントに1段加えて出力する。追加する行の改行コードは、そのファイルの最初の改行に合わせる。1段のインデントは、最初のインデントした行に合わせる（なければタブ）
  - 削除するときは、`"key": value`、その後ろのカンマ（最後のメンバーなら前のメンバーのカンマ）、同じ行の末尾の`//`コメントを削除する。前のメンバーとの間のコメントは残す。sidecarが`{}`になっても、ファイルは削除しない
  - `pages.overrides`の`pages`の項目（配列の要素）の追加・削除も、同じルールに従う。追加する項目は最後の項目の後ろにcompactなJSONで出力し、インデントと末尾のカンマの有無は既存の項目に合わせる（空の配列は、1行なら`[v]`、複数行ならその行のインデントに1段加える）
  - キーの追加（`set`）でも、`meta`がないか`null`の項目には、そのキーだけを含む`meta`を作成する（計画は`null`を空のメタとして解釈するので、書き込めなければならない）
  - 項目を削除するときは、その行（複数行の値を含む）、カンマ、同じ行の末尾の`//`コメントを削除する。最後の1つを削除して残りが空白だけになったら`[]`にする
- `export const meta`: オブジェクトリテラルのメンバーの値だけを書き換える
  - キーは、識別子のエスケープを復号した名前で検索する（`\u0061: 2`は`a`。置き換えてもキーの表記は変わらず、キーは追加しない）
  - 値の外側の括弧と符号は値の一部で、置き換えると失われる。`meta`全体を囲む括弧と、`as const`/`satisfies`は維持される
  - 文字列を置き換えるときは、元の値の引用符を維持する。新しい文字列の引用符は、そのオブジェクトの文字列（キーと、入れ子の中も）で多く使われている引用符にする（同数か、文字列がなければ`"`）
  - 新しいキーは、ASCIIの識別子として書ける名前ならそのまま、そうでなければ引用符つきで出力する。配列は`[a, b]`、オブジェクトは`{ k: v }`で出力する（どちらも1行。オブジェクトのキーも同じルール）。数値は、整数はそのまま、`1e15`以上と、`1e-6`より小さい0でない数は指数形式、有限でない数は`null`で出力する
  - 追加する行の改行コードとインデントは、JSONと同じく、そのファイルのものに合わせる
  - テンプレートリテラルの値は、置き換えると引用符つきの文字列になる
  - `export const meta`がないモジュールには、最後の`import`文（import属性と`;`を含む）の直後、なければ先頭のdirective（`'use strict'`）の直後、なければ最初のトークンの前（先頭のコメントの下。pragmaを最初に保つため）に、`export const meta = { … };`を追加する。その行に別の文やブロックコメントが続くときは、文の直後に追加する。追加する行の改行コードは、そのファイルの最初の改行に合わせる
  - 型の注釈（`meta: Meta`）が付いているとき、追加したキーが型検査を通るかどうかを、`kamado`は検査しない

**衝突の検出**: 一覧は、ファイルの内容のSHA-256（16進）を、`input`と`sidecar`についてはページごとに、`overrides`については全体で1つ返す。

- 編集のリクエストでは、その編集の対象になるファイルのSHA-256を`expect`に含める。キーの編集では、そのキーの定義元のファイルが対象になる。URLの移動では、移動するファイルと、あればsidecar、キーを書き換えるファイル、`pages.overrides`に項目があれば`overrides`が対象になる。ページの追加・仮想化・実体化・削除での対象は、下の該当する節に示す。必要な項目がないリクエストは`invalid`で拒否する
- コアは書き込む直前に、そのファイルをディスクから読み直して照合し、1つでも違えば`conflict`で拒否して、何も書き込まない。`null`は、そのファイルがないことを表す。plan cacheのフィンガープリント（§11）は使わない（同じサイズの書き換えはフィンガープリントに現れないため）
- 書き込んだあとは、そのページを読み直して一覧とplan cacheを更新し、新しいSHA-256を返す。`pages.overrides`は全ページで1つのファイルなので、1つのページの編集で、`overrides`のSHA-256は変わる
- `conflict`のレスポンスの`current`は、計画を読み直して作るので、現在のファイルのSHA-256を含み、そのまま次のリクエストの`expect`に使える

**URLの変更**: 定義元に応じて処理する。

- URLが`outputPathField`の値で決まっているページは、その値を書き換える（定義元に書き込む）
- ファイルの位置で決まっているページは、入力ファイルと、あればsidecarを移動する。移動先は、新しいURLから`pages.outputExtension`で逆算した入力パスに、ページ自身の拡張子を付けたものである。`/a/`を`/b/`にすると、`a/index.*`とsidecarだけが移動し、`/a/`の下のページのURLと`parent`は変わらない
  - `.tsx`/`.jsx`のページは、自分の相対パスの`import`・`export ... from`・`import()`（型だけのものと`import type`を含む）を、移動先からも移動前と同じファイルを指すように書き換える。引用符とクエリ・フラグメントはそのまま残す。パス（既存のファイル名）に見えない文字があれば、「値の見えない文字」と同じくエスケープして出力する
  - 相対パスでないもの（パッケージ名など）と、パスとして解釈できないエスケープ（対になっていないサロゲートのエスケープなど）を含むものは変更しない
  - 書き換えたページのメタが変わらないことを、書き込む前に検証する
- 仮想ページは、`pages.overrides`の`url`を書き換える。`pages.overrides`にそのページの項目があれば、どの場合も`url`を新しいものにする（項目のキーが`url`であるため）
- 次のときは、何も書き込まずに拒否する（`invalid`か`collision`）:
  - 新しいURLが§6の形式でない（`?`・`#`・`//`・`.`/`..`のセグメント、`/a/index.html`のような別のURLとして解釈できる形式。解釈した場合のURLをメッセージに含める）
  - 新しいURLが、名前に使えない文字を含む（`create`の「名前の文字」と同じルール）
  - 新しいURLが、すでにあるページのURLと重なる（仮想ページと実在のページの重なりも、どちらの向きでも拒否する）
  - 出力先が、ほかのページ（仮想を含む）と重なる（`outputPathConflict`の設定に関わらない）
  - ファイルの位置からは作れないURLである（最後のセグメントの拡張子が`pages.outputExtension`でもなく、ディレクトリでもない）。`outputPathField`が設定されていれば、メッセージで、そのキーで任意のURLを指定できることを案内する
  - 移動先を調べられない（`NotFound`以外のエラー。途中にファイルがあるなど）。移動先にファイルがあるとはみなさず、`invalid`でそのエラーを返す（`create`と同じ）
  - 移動先に別のファイルがある。入力ファイルでもsidecarでも同じである。ページにsidecarがなくても、移動先に同じ名前の`.json`があれば拒否する。移動したページがそれを自分のsidecarとして読み込むためである
  - 移動先が`pages.files`に一致しない、または`pages.ignore`に一致する（計画に含まれなくなるため）
  - 移動先が`dir.input`の外（入力ディレクトリの中のシンボリックリンクが指す先を含む）か、出力ディレクトリの中にある
  - 新しい出力パスが、いずれかの入力ファイルと同じである
- 大文字小文字を区別しないファイルシステムでは、名前の大文字小文字だけを変える移動は拒否しない。移動先の名前が、移動するファイル自身を指すためである
- `html.*`の`pages`のglob、`sitemap.exclude`、ほかのページの本文のリンク、移動したページを`import`しているほかのモジュールは、更新しない
- 移動がすべて成功したあとに、移動で空になった元のディレクトリを、`dir.input`の手前までさかのぼって削除する。空でないディレクトリは、それより上も含めて残す。`dir.input`そのものと、シンボリックリンクのディレクトリは削除しない。ディレクトリを削除できなくても、移動の失敗とはしない（取り消しの対象は、ファイルの移動と書き込み）。`movePath`も同じである

**パスの変更**（`movePath`）: ファイルの移動先のパスを入力として受け取り、移動する。`moveUrl`は新しいURLから移動先を逆算するが、`movePath`はファイルの位置からURLを決定する（§5）ので、逆算は必要ない。

- 入力は`dir.input`からの相対パスとして解釈し（先頭の`/`も`dir.input`からの意味）、正規化して受け付ける: `\`は`/`に変換し、`./`・`//`・`dir.input`の内側にとどまる`../`は取り除いて短縮する。省略された部分は補う。補う拡張子は、常に元のファイルの拡張子である。末尾が`/`（`.`・`..`で終わるときも）なら`index.<元の拡張子>`、拡張子のない名前なら`<名前>.<元の拡張子>`とする（`customer/sending/`は`customer/sending/index.html`、`customer/sending`は`customer/sending.html`）
- 次のときは、何も書き込まずに`invalid`か`collision`で拒否する:
  - 空のパス、`NUL`を含むパス、正規化した結果が`dir.input`の外になるパス
  - 名前に使えない文字を含むパス（`create`の「名前の文字」と同じルール。`\`は`/`に変換したあとなので、ここには残らない）
  - 移動先を調べられない（`NotFound`以外のエラー）。移動先にファイルがあるとはみなさず、`invalid`でそのエラーを返す（`moveUrl`・`create`と同じ）
  - 拡張子の変更（`.html`と`.htm`、`.tsx`と`.jsx`も含めてすべて）。補ったあとの最後のセグメントが別の拡張子として解釈できる名前（`v1.2`の`.2`）も同じである
  - 現在と同じパス。仮想ページ（ファイルがない）
  - ファイルの位置でURLが決まるページを`moveUrl`で移動するときと同じ検査に該当する
    - 移動先にファイルやsidecarがある
    - 新しいURL・出力先がほかのページと重なる
    - 新しいURLが§6の形式でない
    - 移動先が`pages.files`に一致しない、または`pages.ignore`に一致する
    - 移動先が出力ディレクトリの中にある
    - 新しい出力パスがいずれかの入力ファイルと同じである
- URLがファイルの位置で決まるページは、ファイルと、あればsidecarを移動し、URLは新しい場所のものになる。`.tsx`/`.jsx`の相対パスの書き換えと、`pages.overrides`にそのページの項目があるときの`url`の書き換えは`moveUrl`と同じである
- URLが`outputPathField`の値で決まるページは、ファイルとsidecarだけを移動し、URLは変えない（キーはファイルかsidecarにあるので、一緒に移動する。`pages.overrides`の項目も変えない）

**ページの追加・仮想化・実体化・削除**（`create`・`virtualize`・`materialize`・`deletePage`）: ページの有無と、ページにファイルがあるかどうかを変える。ファイルを削除するとページはURLごとなくなるが、ディレクトリマップを編集しているときは、URLを残して「ここには何も書かれていない」としたいことがある。そのための操作が仮想化で、削除とは別の操作にしている。どの操作も、書き込んだあとに計画を読み直す（`version`は1増える）。

- `create`（追加）: `path`があれば、その場所にページのファイルを作成する
  - `path`は`movePath`と同じ方法（`dir.input`からの相対。`\`を変換し、`./`・`//`・内側の`../`を短縮する）で解釈するが、何も補わない。拡張子を引き継ぐ元のファイルがないので、ファイル名は拡張子まで書く。拡張子は`.html`・`.htm`・`.tsx`・`.jsx`（大文字小文字は区別しない）で、それ以外と、末尾が`/`のパスは`invalid`で拒否する
  - ファイルの中身は、`.html`・`.htm`は空、`.tsx`・`.jsx`は何もレンダリングしないコンポーネントにする（`export default function Page() {\n\treturn null;\n}\n`。作った直後のサイトがビルドできる最小の中身）
  - URLはファイルの位置で決まる（§5）。リクエストの`url`が`null`ならそのURLになる。`url`があって位置のURLと違うときは、`outputPathField`が設定されていればそのキーを作るファイルのメタに書き込み（書き込みの方法はキーの追加と同じ）、設定されていなければ`invalid`で拒否する
  - `url`があるときは、`path`の有無によらず§6の形式でなければ`invalid`で拒否する。`path`もあるときは、ファイルの位置から決まるURLが`url`と違えば上のとおりに扱い、`outputPathField`の値として解釈した結果が`url`と違うときも`invalid`で拒否する
  - `path`が`null`なら仮想ページを追加する。`pages.overrides`の最後の項目の後ろに`{"url":"…","virtual":true}`を追加する（その結果、`pages.overrides`に書いたページの最後に並ぶ。§6）。`url`は必須で、§6の形式でなければ`invalid`で拒否する
  - 名前の文字: 人が書いた新しい名前が、次の文字を含むときは、何も書き込まずに`invalid`で拒否する。メッセージでは、検出した文字を、Rustの文字列での表記（`\n`・`\t`・`\\`、それ以外は`\u{202e}`）で示す。このルールは、`create`の`url`と`path`、`moveUrl`の新しいURL、`movePath`と`materialize`の`path`、`materialize`がURLから決める場所に共通である。そのような名前のファイルを作ると、画面や`git status`での見た目と実体が一致しないファイルが残り、gitにコミットされると、直すのに履歴の整理が必要になるためである
    - 制御文字（C0、DEL、C1。`NUL`・改行・タブを含む）
    - 双方向制御文字（U+061C、U+200E・U+200F、U+202A–U+202E、U+2066–U+2069）。右から左への上書き（U+202E）は、`gnp.html`の名前を`html.png`に見せる
    - 行と段落を区切るU+2028・U+2029
    - 見えない文字。見た目が同じでも別のファイルになる。UnicodeのDefault_Ignorable_Code_Pointから、下の許可する文字を除いたものである。Unicode 16の一覧に基づくので、以降のバージョンで追加された文字は、この一覧に追加するまで名前に使える
      - ソフトハイフンU+00AD、U+200B、U+FEFF、U+180E
      - U+2060–U+206F（非推奨の書式制御を含む）、U+FFF0–U+FFFB（注釈の記号を含む）
      - ハングルとクメールの空白U+115F・U+1160・U+17B4・U+17B5・U+3164・U+FFA0
      - 楽譜の書式U+1BCA0–U+1BCA3・U+1D173–U+1D17A
    - `url`の`\`。URLの区切りでもファイル名の文字でもないので、`/`に変換せずに拒否する。`path`の`\`は、上のとおり`/`に変換する
    - 許可する文字: 見える空白（全角スペースU+3000。日本語の名前で正当に使われる。U+00A0、U+1680、U+2000–U+200A、U+202F、U+205F、U+2800）、U+200C・U+200D・U+034F（文字の組み合わせに必要）、異体字セレクタ、タグ文字（U+E0000–U+E007F。旗の絵文字に必要）。見える空白を拒否しても、名前は安全にならない
    - 読み込むだけの名前は拒否しない。すでにあるページの名前と、`pages.overrides`の`url`の読み込みには、このルールを適用しない（その名前のページがあるサイトをビルドできなくなるため）。`materialize`が、そのような名前の仮想ページのファイルを作るときだけ、このルールを適用する。作成先のURLと違うURLを`outputPathField`のキーに書き込むとき（すでにあるページのURL）は、人が書いた名前ではないので、適用しない
  - 次のときは、何も書き込まずに拒否する:
    - 作成先が`movePath`の検査に該当する（`dir.input`の外、出力ディレクトリの中、`pages.files`に一致しない・`pages.ignore`に一致する）
    - 作成先にファイル（シンボリックリンクを含む）か、同じ名前の`.json`がある（`collision`。作ったページがそれをsidecarとして読み込むため）
    - 作成先を調べられない（`NotFound`以外のエラー。途中にファイルがあるなど）。作成先にファイルがあるとはみなさず、`invalid`でそのエラーを返す。`materialize`がURLから場所を決めるときは、その拡張子の作成先を使えないものとして扱い、次の拡張子を試す。どれも使えなければ、理由に含めて`invalid`にする
    - URLがすでにあるページ（仮想を含む）と同じ、または出力先がほかのページか入力ファイルと重なる（`collision`）
    - `pages.overrides`のないサイトに仮想ページを追加する（`invalid`）
  - `expect`は、仮想ページを追加するときの`overrides`だけである。ファイルを作るときは受け取らない（作成先に何もないことを、ディスクで直接確認する）
- `virtualize`（仮想化）: ファイルのあるページを仮想ページにする。ページのファイルとsidecarを削除し（移動と同じく、空になったディレクトリも削除する）、`pages.overrides`の項目にページを残す
  - 項目の`meta`には、ページのファイルとsidecarのメタ（§4のマージ）を書き込む。`outputPathField`のキーは書き込まない（仮想ページのURLは、項目の`url`で決まる）
  - そのページの項目がすでにあれば、その項目に`"virtual": true`を追加し、項目の`meta`にないキーだけを追加する。`meta`がないか`null`の項目には`meta`を作成する。項目のキーは§4で優先されているので、値は変わらない。既存のキーのバイトと項目の場所も変えない
  - 項目がなければ、最後の項目の後ろに追加する。`order`もメタなので項目の`meta`に移動し、並び順は変わらない（§6）
  - ページの本文は失われる。削除したページを`import`しているほかのモジュールは、更新しない
  - 次のときは、何も書き込まずに`invalid`で拒否する: 仮想ページ。`pages.overrides`のないサイト。ページのファイルかsidecarを読み込めない（計画と同じ方法で読み込むと失敗する）。URLが仮想ページのURLとして解釈できない（`outputPathField`の値で決まったURLのうち、ファイルの位置からは作れないもの。§6の、そのまま解釈すると別のURLのページになる形式）
  - `expect`は`input`・`sidecar`・`overrides`である
- `materialize`（実体化）: 仮想ページのファイルを作る。`path`は`create`と同じ方法で解釈する
  - `path`が`null`なら、URLから`pages.outputExtension`で逆算した場所に作る。拡張子は`.html`・`.tsx`・`.jsx`・`.htm`の順に試し、`pages.files`に一致し`pages.ignore`に一致せず、作成先が空いている（ファイルも同じ名前の`.json`もない）最初のものを使う（どれも該当しなければ`invalid`）
  - ファイルの中身と、位置のURLがページのURLと違うときの扱いは`create`と同じである
  - 項目の`meta`のキーは、作るファイルにキーの追加と同じ方法で書き込む。書き込めないキーがあれば、キーの編集と同じ`code`で拒否して何も書き込まない
  - 項目は削除する。ただし、項目に`lastmod`があるか、`meta`に`outputPathField`のキーがあるときは残す（このキーをファイルに書き込むと、URLがその値で決まるようになるので移動しない）。残す項目からは、`virtual`と移動したキーだけを削除する（`meta`が空になれば`meta`ごと）
  - 仮想ページでなければ`invalid`で拒否する。作成先とURLの検査は`create`と同じである
  - `expect`は`overrides`だけである
- `deletePage`（削除）: ページを削除する。ファイルのあるページは、ファイルとsidecarを削除し（空になったディレクトリも削除する）、`pages.overrides`に項目があれば項目も削除する（残すと、次の計画が「どのページにも一致しない」で失敗する）。仮想ページは、項目を削除する。ページの本文は失われ、削除したページを`import`しているほかのモジュールは更新しない
  - ページのファイルのディレクトリが、実体では`dir.input`の外にあるとき（途中のディレクトリがシンボリックリンク）は、`virtualize`も`deletePage`も`invalid`で拒否する。`dir.input`の外にファイルを作らない・移動しないのと同じく、そこにあるファイルも削除しない（削除したものは戻せない）。ページのファイルそのものがシンボリックリンクのときは、リンクを削除する（指す先は残る）
  - `expect`は、ファイルのあるページは`input`・`sidecar`と、項目があれば`overrides`である。仮想ページは`overrides`である。項目があるかどうかは、ハンドルが読み込んだ時点の内容ではなく、現在のファイルで判定する（読み込んだあとに追加された項目が、対応するページのないまま残るのを防ぐため）
  - レスポンスの`page`は`null`である（ページがないため）

**コアのAPI**（ネイティブ。`packages/kamado`の`ui()`が使う）

```
uiOpen(configPath, optionsJson)    → handle         optionsJson: { cacheDir?, incremental? }
uiPages(handle, queryJson)         → JSON           queryJson:   { offset, limit, q?, sort?, locate? }
uiValues(handle, queryJson)        → JSON           queryJson:   { key, limit }
uiRefresh(handle)                  → { version }
uiEdit(handle, editJson)           → JSON
uiEditBatch(handle, batchJson)     → JSON           batchJson:   { edits: [<editJson の url・expect・change>, …] }
uiSyncPages(handle)                → JSON           { version, overridesHash, inputDir, overridesFile, outputPathField, newKeysInOverrides?, pages, warnings }
uiSyncLocked(handle, queryJson)    → JSON           queryJson:   { urls }
uiServer(handle)                   → { port, open, inputDir, outputDir, overrides, syncFunctions, defaultKeyOrder, defaultFixedKeys }
uiDiffFiles(handle, queryJson)     → JSON           queryJson:   { urls, format }
uiDiff(handle, queryJson)          → JSON           queryJson:   { urls, format, head }
uiClose(handle)                    → { warning }
```

- `uiServer`は、`kamado ui`が待ち受けと表示に使う設定の値を返す
  - `port`と`open`は`devServer.port`と`devServer.open`である（`kamado ui`のポートの既定は`port + 1`）
  - `inputDir`と`outputDir`は`dir.input`と`dir.output`である（絶対パス）
  - `overrides`は`pages.overrides`のファイルである（絶対パス。設定がなければ`null`）
  - `syncFunctions`は`ui.syncFunctions`である（`{ name, label, script }`の配列）。`label`は設定に書かれたまま、`script`は絶対パスで返す。画面には`name`と`label`だけを渡し、パスは渡さない
  - `defaultKeyOrder`と`defaultFixedKeys`は`ui.defaultKeyOrder`と`ui.defaultFixedKeys`である（列の識別子の配列を設定に書かれたまま返す。設定がなければ`null`で、`[]`は`[]`のまま）。この2つは、`kamado ui`のサーバーが画面のHTMLに埋め込んで渡す（`uiPages`の結果にも`GET /api/settings`にも含めない）
- `uiSyncPages`は、同期（§14.2）が使う全ページの一覧を1回で返す
  - 1ページ分のデータは、§14.1の一覧の1件（`kamado pages`と同じ形式・同じ順序。パスは絶対パス）に、`hashes`（`input`と`sidecar`。`uiPages`の行と同じ値）を加えたものである
  - ほかに`version`、`overridesHash`、`inputDir`（絶対パス）、`overridesFile`（`pages.overrides`のファイルの絶対パス。なければ`null`）、`outputPathField`（URLを決めるキー。なければ`null`）、`warnings`を返す
  - `pages.overrides`に項目があるページ（ファイルのあるページ）の行は、その項目のキーの配列`overridesKeys`（キーが1つもない項目は`[]`）も含む。項目のないページと仮想ページ（項目そのもの）の行には含めない
  - `newKeysInOverrides`は、`ui.keys.<key>.newKeyOrigin`（§3）が`overrides`のキーの配列である。該当するキーがなければ含めない。同期は、`overridesKeys`と`newKeysInOverrides`を使って、書き換える`pages.overrides`の未コミットの警告を表示するかどうかを判定する（§14.2）
  - `uiPages`の行は1画面5,000件までで、スラッグ・ステム・拡張子を含まないため、`uiSyncPages`を別に設ける
  - 編集できないキーは含めない（調べるにはページのファイルを読み込んで解析する必要があり、10万ページでは一覧を作る時間の大半を占めるため）
- `uiSyncLocked`は、`{ "urls": [...] }`のページについて、編集できないキーを`{ "version", "locked": { "<url>": { "<key>": "<理由>" } } }`で返す。ページがあるURLごとに1項目を返し、空のオブジェクトの場合もある。ページがないURLは含めない。理由は「編集できないもの」と同じである。`outputPathField`のキーも含む。同期は、キーを書き換えるページと、`outputPathField`のあるサイトでファイルを移動するページについてだけ呼び出す。引数の形式が正しくなければ例外にする
- `uiOpen`は設定を読み込んで計画し、`Plan`・`pages.overrides`の内容・各ファイルのSHA-256をハンドルがメモリに保持する。`incremental`（または`build.incremental`）が有効なときは、前回のplan cache（§11）を読み込んで計画する。plan cacheはハンドルがメモリに保持し続け、変わっていれば`uiClose`で書き込む。編集のたびに書き込まないのは、編集が何度も行われ、大きなサイトではcacheが数十MBになるためである。cacheに反映されていない編集があっても、編集したファイルは更新時刻が変わっているので、次にcacheを読み込む処理がそのファイルを読み直す。`uiClose`の`warning`は、cacheを書き込めなかったときはその理由、それ以外のときは`null`である
- `uiPages`は再計画しない。切り出した範囲の各行については、編集できるキーを判定するために、そのページのファイルを読み込む（ファイルが変わるまで1回だけ）。`q`を渡すと、全ページのURLとメタの文字列値を走査する。`uiRefresh`は、メモリ上のplan cache（§11）を使って再計画する。ファイルに対してはstatだけを実行する。読み込めなかったときは、ハンドルの状態は変わらない
- `uiPages`の`queryJson`と、返すJSONの仕様は次のとおりである（返すJSONの形式は下のコードに示す）
  - `offset`と`limit`（どちらも0以上の整数。`limit`に上限はない）で切り出す
  - `q`があれば、URLかメタの文字列値（最上位の階層）に`q`を含む（大文字と小文字は区別しない）ページだけに絞り込む
  - `locate`（URL。省略可）があるときは、絞り込みと並べ替えのあとの一覧でそのURLのページを探す。あれば、`offset`の代わりに、そのページを含む範囲の先頭（`limit`の倍数）から切り出す（`limit`が0なら渡された`offset`を使う）。なければ、渡された`offset`を使う
  - 返すJSONの`offset`は実際に切り出した先頭、`total`は絞り込み後の件数である
  - `columns`は、全ページのメタのキーの和集合である。`outputPathField`のキーは除き、`order`はどのページにも書かれていなくても含める。並びはキー名のバイト順で、大文字が小文字より前になる
  - `version`は、`uiOpen`で1になり、計画を読み直すたびに増える（`uiRefresh`、URLの移動、`conflict`を返すための読み直し）。キーの編集1回ごとにも1増える。1回の編集で増える値は、計画を読み直す方法にかかわらず1である。一括編集（`uiEditBatch`）でも、含む編集の数にかかわらず1だけ増える。拒否された編集では、`conflict`の読み直しの場合を除いて増えない。拒否された一括編集では増えない
  - `layouts`は、`pages.layouts.dir`の直下にある`.tsx`・`.jsx`のファイルの名前の配列である。名前は拡張子を含まず、重複を除き（`.tsx`と`.jsx`に同じ名前があれば1つ）、名前のバイト順に並べる。名前の決定方法はレイアウトの解決（§7.3）と同じで、`/`・`\`・`NUL`を含む名前と`.`・`..`は含めない。リンクはたどり、ディレクトリは含めない。`pages.layouts.dir`の設定がなければ`null`、ディレクトリがまだなければ`[]`になる。ディレクトリでない場合と読み込めない場合は`uiOpen`と`uiRefresh`のエラーになる（`uiRefresh`ではハンドルは変わらない）。読み込むのは`uiOpen`と`uiRefresh`のときで、`uiPages`のたびには読み込まない（10万ページ級でも`readdir`は1回）
  - `keys`は、`ui.keys`（§3）を設定に書かれたとおりに返すオブジェクトである。キーはメタのキー、値は設定に書かれた項目だけを含む`{ "label"?, "description"?, "newKeyOrigin"? }`である（`label`・`description`は文字列か、言語をキーにした文字列のオブジェクト。`newKeyOrigin`は`"inFile"`か`"overrides"`）。`null`の`label`・`description`・`newKeyOrigin`は返さない（そのキーは`{}`になる）。空の文字列と、画面が参照しない言語名も設定に書かれたとおりに返し、どれを使うかは画面が決定する（§14.2）。何も書かれていなければ`{}`になる。どのページにもないキーも返すが、列は追加されない。設定の値なので、ページの数に依存せず、`<root>`などへの置き換えもしない
- `uiPages`の`sort`は`{ "key", "desc"? }`（`null`なら指定なし）である。全ページを並べ替えた順序を保って絞り込み、その結果を`offset`と`limit`で切り出す（切り出した範囲の中だけを並べ替えるのではない）。全ページを並べ替えた結果は、計画が変わる（バージョンが上がる）まで、同じ`sort`の問い合わせで再利用する。`key`は列の識別子で、`url`・`inputPath`・`virtual`・`outputPath`・`parent`・`depth`のいずれか、メタのキーでは`meta:<key>`である（メタのキーが`url`という名前でも`meta:url`になるので、区別できる）。これ以外の`key`と、真偽値でない`desc`（既定は偽）は例外にする。`meta:order`も例外にする（`order`は同じ親を持つ兄弟ページの中だけで意味を持つ値で、全ページを並べ替えても意味がないため）。`sort`が`null`のときの並びは、計画の順（§6）である
  - 比較には`@d-zero/shared`の自然順（`src/sort/`）を使う。`url`・`inputPath`・`outputPath`・`parent`は`pathComparator`で比較し、メタの値は文字列にして`numericalComparator`で比較する。`inputPath`は`dir.input`からの相対パスを、`outputPath`は`dir.output`からの相対パスを、それぞれ`/`で始めて比較する。`depth`は数値として比較する
  - メタの値を文字列にするとき、文字列はそのまま使い、数値・真偽値・配列・オブジェクトはコアがJSONを出力するときのcompactな形式にする（`Value::to_json`。大きな数や小数の表記は`JSON.stringify`と違うことがあるが、数値として解釈すれば同じ値になる）
  - kamadoのURLにはホスト・クエリ・ハッシュがない（§6）ので、`pathComparator`のうちパスの分割、indexの優先、basename、拡張子、`href`だけを移植する。文字列はJavaScriptと同じくUTF-16コードユニットの順で比較する
  - 値のないページ（そのキーがない、`null`、仮想ページの`inputPath`、ルートのページの`parent`）は、昇順でも降順でも末尾に置く。`virtual`は偽が真より先になる。比較結果が等しいページは、計画の順を保つ
  - 2つの値の比較結果は`@d-zero/shared`と同じで、`crates/kd_core/tests/natural_golden.tsv`（`scripts/generate-natural-golden.mjs`が`@d-zero/shared`から生成する）と照合する。ただし、この比較は全順序ではない。`numericalComparator`は組ごとに共通の接頭辞を除いてから数値を解釈する。そのため`2a`は`10b`の前、`10b`は`1c`の前、`1c`は`2a`の前になり、循環することがある
  - コアの並べ替えは、全順序を前提にしない自前の安定マージソートで、どのような比較結果でもpanicせずに終わる。循環を含む並びは、同じ入力と同じ向きなら同じ出力になるが、V8の`Array.prototype.sort`と同じ並びになることは保証しない。循環がない入力について、並び全体をV8の並びと照合するgoldenは用意しない（2値の比較結果が同じで、並べ替えは安定ソートなので、並びも同じになるとみなす）
- `uiValues`は、メタのキーについて、全ページの値を集計する。`queryJson`は`{ "key": "meta:<key>", "limit" }`である（`key`は`meta:`で始まる列の識別子、`limit`は0以上の整数。それ以外は例外）。返すJSONは`{ "version", "key", "total", "values": [{ "value", "count" }] }`である
  - `values`は、全ページでそのキーの値になっている文字列・数値・真偽値を1つずつ、その値のあるページの数とともに並べた配列である（配列の値は項目ごとに集計する）。件数の多い順で、同じ件数なら計画の順で先に現れた値を先にする
  - `values`は`limit`件までで、`total`は`limit`にかかわらず異なる値の数である
  - `null`・オブジェクト・配列の中の配列は値として集計しない。数値の1と文字列の`"1"`は別の値として扱う
  - 計画は読み直さない（現在の計画を1回走査する）。列の型を選択肢にするとき、画面が選択肢の初期値を作るために使う

- `uiDiffFiles`と`uiDiff`は、「HEADとの差分」（下の「画面とサーバー」）のための関数である。コアはgitを呼び出さない（子プロセスを起動するのはNode側）。`format`は`sha1`か`sha256`（`git rev-parse --show-object-format`の結果）で、それ以外は例外にする。`urls`の中の未知のURLは無視する（画面に表示中の範囲が、計画より古くなっていることがあるため）
  - `uiDiffFiles`は、`urls`のページ（仮想ページを除く）の入力ファイルとsidecar、あれば`pages.overrides`のファイルについて、現在の内容のgit blob idを`{ "files": [{ "path", "blob" }], "overrides": { "path", "blob" } | null }`で返す
    - `path`は設定ファイルのディレクトリからの相対パス（`/`区切り）で、そのディレクトリより上にあるファイル（`dir.input`が`../content`のとき）は`../`で始まる。改行を含むパスは含めない
    - `blob`は`blob <バイト数>\0`に内容を続けたバイト列のハッシュ（`git hash-object`と同じ）で、ファイルがなければ`null`になる。`core.autocrlf`や`.gitattributes`の影響を受けるファイルは、gitが保持するバイト列と内容が違うので、同じidにならない
    - blobは、計画が読み込んだバイト列のSHA-256が変わらない間は再利用する。そのため、表示範囲の変更やページ送りのたびに、ページとsidecarのファイルを読み直してハッシュを計算することはない。全ページで共有する大きな`pages.overrides`についても同じである。計画が読み込んだあとに外部で変更されたファイルは、読み込んでblobを計算し、結果はキャッシュしない
  - `uiDiff`の`head`は、`uiDiffFiles`が返した`path`から、HEADでのそのファイルの状態への対応を表す。状態は次のとおり
    - `null`: HEADにない
    - `"ignored"`: HEADになく、`.gitignore`に一致する
    - `"skip"`: 比較しない（大きすぎる・UTF-8でない・読み込めない）
    - `"same"`: blob idが現在と同じ
    - `{ "oid", "text"? }`: blob idが現在と違う（`text`はHEADの内容）
  - ハンドルは、`text`を解析した結果をoidごとにキャッシュする。上限は、`pages.overrides`の結果が1つ、ページとsidecarの結果が4,096個である。上限に達しているときは、呼び出しの開始時にすべて破棄し、呼び出しの途中では破棄しない。全ファイルのoidが現在と違うサイトで表示範囲が4,096個を超えると、範囲ごとに解析し直す（そのコストは許容する）。キャッシュにないoidで`text`がないパスがあれば、比較せずに`{ "need": ["<path>", …] }`を返す。呼び出し側はそのパスの`text`を追加して呼び出し直す
  - `uiDiff`の結果は`{ "version", "pages": { "<url>": { "url"?: Diff, "inputPath"?: Diff, "meta": { "<key>": Diff } } }, "columns": [...] }`である。差があるページだけを含める
    - `Diff`は`{ "kind": "modified" | "added" | "deleted", "head"?: <HEAD の値>, "revertible": true | false, "writes"?: ["inFile" | "sidecar" | "overrides", …] }`である。`head`は`deleted`と`modified`にだけ付く。`writes`は`revertible`が真のときに付き、戻すときに書き込むファイルの定義元を示す。画面はこれを確認のダイアログに表示する
    - `columns`は、HEADにだけあり、現在はどのページにもないキー（表に表示されなくなった列）のうち、結果に`deleted`として含まれるキーの名前である
  - 現在のメタと、HEADのファイルから同じルール（§4。ページファイル、sidecar、`pages.overrides`の項目をマージする）で作ったメタを、ページごと・キーごとに比較する
    - 値が違えば`modified`、HEADにないキーが現在あれば`added`、HEADにあるキーが現在のマージ後のメタになければ`deleted`とする。キーを削除した結果、優先順位が下のソースの値が有効になっているセルは、値が違えば`modified`とする
    - 定義元のファイルが変わっても、マージ後の値が同じなら差とみなさない。オブジェクトの値は、キーの並びが違うだけなら同じ値とみなす（フォーマッタやエディタがキーを並べ替えても差は生じない）。リストは並びも値の一部とみなす
    - sidecarと`pages.overrides`が`"ignored"`・`"skip"`・`"same"`のときは、現在と同じ内容として比較する（`"skip"`のときは、戻せないものとして扱う）。ページファイルが`"ignored"`か`"skip"`のページは、そのページのすべて（`pages.overrides`の項目も）を比較しない
    - ページファイルが`null`（HEADにない）のページは`added`とし、`url`・`inputPath`・値のあるメタのキーを含める。`pages.overrides`を定義元とする値は、`pages.overrides`のHEADとの比較方法に従う。`revertible`は偽とする
    - `outputPathField`の値は、ページファイルとsidecarのHEADの値と比較し、違えば`url`の差とする
    - 仮想ページは、`outputPathField`のキーを比較せず、`url`の差も`inputPath`の差も含めない。HEADの`pages.overrides`に同じURLの項目がないとき`added`とする
    - renameは検出しない（ファイルのツリー全体をHEADと照合する必要があり、10万ページで遅いため）。HEADにあって現在はないページ（ファイルを削除したページ）は含めない（HEADのツリー全体を再計画する必要があるため）
  - `revertible`は、`uiEdit`の`revert`で書き戻せるかどうかを示す。偽になるのは次の場合である
    - ページファイルがHEADにない（そのページのすべての差が偽になる）
    - キーが編集できない（§14.2の「編集できないもの」）。`outputPathField`の値は、`url`の差としてだけ戻せる
    - HEADの内容を読み取れない（§4の読み込み処理で失敗する）
    - 戻すために、`pages.overrides`に実在のページの項目を追加する必要がある。戻す操作では項目を追加しない。項目を追加するのは、`newKeyOrigin`が`overrides`のキーを新しく書き込むときと、仮想ページを追加する・仮想化するときだけである
    - sidecarが現在なく、戻すためにそのsidecarを作る必要がある
    - 現在の値がすでにHEADと同じで、戻すものがない。ページファイルに同じキーが2回書かれているときも、書き換えるキーを特定できないので偽になる
  - `uiEdit`の`change`では、`{ "op": "revert", "key": "<キー>" | null, "head": { … 上と同じ } }`も指定できる
    - `key`が`null`のときは`outputPathField`の値（`url`の差）を対象にする
    - ソース（ページファイル・sidecar・`pages.overrides`の項目）のうち、そのキーの値がHEADと違うソースだけを、HEADの値に戻す（HEADになければキーを削除する）
    - 書き戻しのルールと`expect`は`set`・`delete`と同じである。複数のファイルを変更するので、「すべて書き込むか、1つも書き込まないか」の処理で適用する
    - `revertible`が偽の差は`notEditable`で拒否する
    - `head`の`oid`がキャッシュになく、`text`もないパスがあれば、書き込まずに`{ "ok": false, "code": "need", "need": [...] }`を返す
    - `version`は1増える

```jsonc
{
	"version": 3,
	"offset": 0,
	"total": 1234,
	"columns": ["layout", "order", "title"],
	"layouts": ["sub", "sub-with-side"], // pages.layouts.dirがなければnull
	"keys": { "title": { "label": { "ja": "タイトル", "en": "Title" } } }, // ui.keys。なければ {}
	"overridesHash": "…", // pages.overridesがなければnull
	"pages": [
		{
			"url": "/about/",
			"inputPath": "…", // 仮想ページはnull
			"outputPath": "…",
			"virtual": false,
			"depth": 1,
			"parent": "/",
			"hashes": { "input": "…", "sidecar": null }, // 存在しないファイルはnull
			"meta": {
				"title": { "value": "…", "origin": "inFile", "editable": true },
			},
		},
	],
	"warnings": [],
}
```

- `uiEdit`の`editJson`の形式は下のコードに示す。ページは`url`で指定する（`create`では、まだ存在しないページのURLを指定する。`path`があれば`null`でもよい）
  - リクエストでファイルのパスを指定するのは、`movePath`・`create`・`materialize`の`path`だけである。この`path`は`dir.input`からの相対パスとして解釈し、`dir.input`の外に出るパスは拒否する。書き込み先は、コアが`dir.input`の中と、設定の`pages.overrides`のファイルから決定する
  - `movePath`の`expect`も`moveUrl`と同じである（移動するファイル、あればsidecar、`pages.overrides`に項目があってURLが変わるなら`overrides`）
  - `delete`は、そのページにないキーを指定されると`invalid`にする

```jsonc
{
	"url": "/about/",
	"expect": { "input": "…", "sidecar": null, "overrides": "…" }, // 変更するファイルだけ
	"change": { "op": "set", "key": "title", "value": "…" },
	// または { "op": "delete", "key": "title" }、{ "op": "moveUrl", "url": "/company/" }、
	// { "op": "movePath", "path": "company/index.html" }、{ "op": "revert", "key": "title", "head": { … } }（`/api/edit`は受け付けない。`/api/revert`だけ）、
	// { "op": "create", "path": "company/index.html" | null }、{ "op": "virtualize" }、
	// { "op": "materialize", "path": "company/index.html" | null }、{ "op": "deletePage" }
}
```

- `uiEdit`の結果は`{ "ok": true, "version": …, "overridesHash": …, "page": <pages の 1 要素>, "warning"?: "…" }`である。`deletePage`では、ページがなくなるので`"page": null`になる。`warning`は、編集が完了したものの、削除対象のファイルを削除できずに別名で残したときだけ付く
  - 失敗は`{ "ok": false, "code": …, "message": "…", "current": <pages の 1 要素> }`で、`code`は次のいずれかである
    - `conflict`: 読み込んだあとにファイルが変更された
    - `invalid`: 値やURLを受け付けられない（§6の形式でない、キーがない、`expect`が足りない、書き込んだ結果が意図どおりに読み取れない）
    - `collision`: URL・出力先・移動先がほかと重なる
    - `notEditable`: 編集できない
    - `notFound`: そのURLのページがない（`current`は付かない）
    - `need`: `revert`に必要なファイルのうち、HEADの内容を渡されていないファイルがある（書き込まずに、必要なパスを`need`に含めて返す）
    - `io`: ファイルの読み書きに失敗した（書き込んだ内容は取り消し済みである）
  - 編集の失敗は例外にせず、結果として返す。例外にするのは、設定を読み込めないとき・計画できないとき・ハンドルが閉じているとき・リクエストの形式が正しくないとき（`url`か`change`がない・`change.op`が不明・`create`に`url`も`path`もない・`offset`か`limit`が整数でないなど）だけである
- 一括編集（`uiEditBatch`）: 複数の編集を、すべて適用するか、1つも適用しないかのどちらかで処理する。リクエストは`{ "edits": [ { "url", "expect", "change" }, … ] }`で、`edits`の1件は`uiEdit`の`editJson`と同じ形式である。ただし、`change.op`に`revert`は指定できない（指定すると`invalid`になる）。リクエストの形式が正しくないときは、`uiEdit`と同じく例外にする
  - 結果: 成功は`{ "ok": true, "version": …, "overridesHash": …, "count": <適用した件数>, "warning"?: "…" }`である。失敗は`{ "ok": false, "code": …, "message": "…", "errors": [ { "index": <edits の番号>, "code": …, "message": "…" }, … ] }`で、何も書き込まない。`errors`が2件以上のとき、`code`は先頭の項目の`code`で、`message`は件数を示す。`index`が`null`の項目は、どの編集にも対応しない失敗である（`pages.overrides`を書き込めない、書き込んだあとの計画を作れない、など）。`edits`が空なら何もせずに`ok`を返し（`count`は0）、`version`も変えず、`warning`も付けない
  - `version`: 成功した一括編集では、含む編集の数にかかわらず1増える。拒否された一括編集では増えない（元に戻したあとの一覧は、開始前と同じである）。ただし、`conflict`で拒否したときは、`uiEdit`と同じくファイルを読み直すので、その分だけ増える。読み直すのは、一覧の`hashes`を現在のファイルの値にし、次のリクエストが受け付けられるようにするためである
  - 全体を1つの変更として扱う: すべての編集が同時に行われたものとして扱う。適用の順は、`edits`の順ではなく、後述の「適用の順」で決める
    - `url`は、どの編集でも、一括編集の開始前のページのURLで指定する。`moveUrl`・`movePath`・`virtualize`・`deletePage`で指定できるのは、開始前のページだけである
    - `create`で作るページのURLは、あとの`materialize`・`set`・`delete`で指定できる。同じ一括編集で削除したURLにページを作る場合も、`materialize`・`set`・`delete`は、作成したページを指す
    - キーの編集（`set`・`delete`）は、ページの追加・移動・実体化がすべて完了したページに適用する。実体化と同じ一括編集の`set`は、実体化したあとのファイルに書き込む。その`set`の`expect`には、まだないファイルの`input`・`sidecar`は不要である。作成した仮想ページへの`set`には、`pages.overrides`の`overrides`が必要である
  - 適用の順: ① `deletePage`・`virtualize`（場所を空ける） ② `moveUrl`、続けて`movePath` ③ `create` ④ `materialize` ⑤ `set`・`delete`。同じ段階の中では`edits`の順に適用する。ただし②の順は、移動先が空く順で決める
    - 作成したページに`materialize`・`set`・`delete`を加えるとき、リクエストの中の並びは関係ない
    - ②では、移動先が同じ一括編集で空く場所なら、空いてから移動する。入れ替え、順送りの移動、循環でも結果が1つに決まる。循環は、移動するファイルやURLと同じ場所に作る一時的な名前（`<名前>-kamado-tmp-<n>`。ルートのURLは`/kamado-tmp-<n>/`）を1つ使って解消する。一時的な名前は終了時には残らない
    - `moveUrl`の順は`moveUrl`どうし、`movePath`の順は`movePath`どうしで決める。`moveUrl`を先に適用するので、別のページの`movePath`で空くURLへ`moveUrl`で移動する編集は`collision`になる
  - `expect`: 一括編集の開始前の状態に対する1組の値である。書き込む前に、すべての編集の`expect`を、ディスクから読み直した内容と照合する（同じファイルは1回だけ読み込む）。1件でも違えば`conflict`にし、何も書き込まない。各編集の`expect`に必要な項目は、`uiEdit`の同じ編集と同じで、足りなければ`invalid`にする。照合は開始前に1回だけ行う。一括編集の途中で前の編集が書き換えたファイルについて、あとの編集の`expect`を再度照合することはしない
  - 書き込む前に全件を検査するもの: 一括編集の中の編集どうしの重なりなど、次の問題をすべて`errors`に含める。1つの編集は、どのルールで検出されても1回だけ含める
    - 同じURL・同じファイルの場所を2つの編集が使う（`create`はURLとパスの両方を使う）。ただし、移動先が、同じ一括編集で削除・移動するページの現在の場所である場合は、重なりとみなさない
    - 同じページを2回移動する
    - 削除するページに対して、移動、仮想化、実体化、キーの書き込みを行う
    - 仮想化するページ、または実体化するページを`movePath`で移動する
    - 同じ場所へ移動する編集は、1件ずつの編集と同じく`invalid`にする
    - 作成するページのURLに、同じ一括編集で削除も移動もしないページがすでにあれば`collision`にする
    - 存在しないページを指定する編集は`notFound`にする
  - 適用するときに検査するもの: ファイルや、一括編集に含まれないページに依存する検査は、各編集を適用するときに`uiEdit`と同じように行う。パスの検査（`dir.input`の外、出力ディレクトリの中、`pages.files`・`pages.ignore`、§6の形式）、移動先とほかのページとの重なり、値の読み戻しがこれに当たる。最初に拒否された1件を`errors`に含めて、すべての変更を元に戻す
  - すべて書き込むか、1つも書き込まないか: 書き込みの途中で1つでも拒否されたら、それまでに書き込んだ内容をすべて元に戻す。書き込んだファイルは元の内容に、移動したファイルは元の場所に戻し、作ったディレクトリは削除する。削除するファイルは、すべての編集が完了するまで別名で残し、完了後に削除する。元に戻せなかったものは`message`に示す。元に戻したあとの一覧は、ディスクから再計画する。`warning`は、`uiEdit`と同じく、削除対象のファイルを削除できずに別名で残したときだけ付く
  - 最後の確認: すべての編集が完了したら、入力ディレクトリを再度走査して、一括編集が保持するページファイルの一覧と比較する。`pages.overrides`については、書き込んだあとの内容が、一括編集が保持する項目のとおりに読み取れるかを検証する。どちらかが違えば、すべての変更を元に戻す。一致すれば、ディスクの内容から計画を再作成し、この計画をもとに結果を返す
  - 大きなサイトでの処理コスト: 件数が多い一括編集でも、1件ごとに全ページや`pages.overrides`の全体を読み直さない
    - `set`・`delete`は、ファイルごとの内容をメモリ上で変更し、ファイルごとに1回だけ書き込む
    - 1つのページファイルへの複数のキーの編集（HTMLのfront matter、`.tsx`・`.jsx`の`meta`）では、ファイルを1回だけ読み込み、まとめて変更し、1回だけ読み戻す（キーごとに全体を読み直さない）。結果は、1つずつ順に編集したときと同じバイト列になる。まとめられないとき（同じキーを2回編集する、`|+`のブロックスカラーの置き換えなど）は1つずつ編集する
    - `.tsx`・`.jsx`の`meta`とJSONでは、削除の前後に連続する値の設定をそれぞれ1回の編集にまとめ、その間で削除を1つずつ処理する。front matterでは、削除もほかの編集と一緒にまとめる
    - `pages.overrides`の項目は、1回の走査で検出し、項目ごとに変更して読み戻す
    - 仮想ページを作る編集と、実在のページを仮想ページにする編集では、メモリ上の`pages.overrides`の文字列の末尾に、その項目だけを追加する（全体を組み立て直さない。位置は1回だけ調べる）
    - 仮想ページを削除する編集と、仮想ページにファイルを与える編集（項目がページとともに削除されるとき）では、項目をモデルから削除する。文字列からは、同じ種類の編集が続く間、項目をまとめて1回で取り除く。まとめて取り除くのは、1つずつ順に削除したときと同じバイト列になる配置の配列に限り、それ以外は1つずつ削除する
    - ページファイルを移動・作成・削除する編集では、入力ディレクトリを一括編集の開始時に1回だけ走査する。そのあとは、保持しているページファイルの一覧に、一括編集による変更を反映する
    - `pages.overrides`の項目を変更する編集は、一括編集の間はメモリ上のモデルに反映し、ファイルには最後に1回だけ書き込む
    - 計画には、変更されたページだけを反映する（ファイルを与えた仮想ページは、計画から外して、ファイルのページに置き換える）。反映できない変更（出力先が重なるなど）のときだけ、その時点の一覧と項目から計画を再作成する
- 計画できないページが1つでもあれば（§4のリテラルでない`export const meta`、不正なfront matter）、`uiOpen`はビルドと同じエラーで失敗する

**同期**（`ui.syncFunctions`。§3）: プロジェクトのスクリプトを実行し、外部データ（スプレッドシートなど）とローカルリポジトリのページの差をkamadoが検出し、確認を経て一方に合わせる。主な用途は、スプレッドシートとディレクトリマップの同期である。方向は次の2つである。

- 取り込み: 外部データに合わせて、ローカルリポジトリのファイルを変更する（一括編集`uiEditBatch`。すべて適用するか、1つも適用しないか）
- 書き出し: ローカルリポジトリのページに合わせて、外部データを変更する（承認されたあとにだけ、スクリプトの`write`が外部に書き込む）

スクリプトは差分を判定しない。範囲を`select`で、外部データの現在の状態を`read`で返し、書き出しでは`write`で書き込むだけである。差分・確認・適用は、どちらの方向もkamadoが担う。ビルド・開発サーバー・`kamado pages`はJSを実行しない。`kamado ui`の起動・一覧の読み込み・読み直しでもスクリプトを実行しない。スクリプトを実行するのは、同期の実行（`kamado sync`、`sync()`、画面の同期の実行API）だけで、**プロジェクトのスクリプトが、実行した人の権限で動作する**（スクリプトの内容はkamadoの対象外である）。

- 前提: ソースの保護はgitに任せる。取り込みの結果は`git diff`と`git status`で確かめる。問題があれば、`git restore`で変更と削除を元に戻し、追加されたファイルを消す。そのあとで外部データを直し、取り込み直す（`git reset`は、`--hard`を付けなければファイルの内容を戻さない）
  - 同期は、外部データとローカルリポジトリの変更を突き合わせるマージ（三方向の比較、衝突の解決）は行わない。保証するのは「適用すると`select`の範囲のローカルリポジトリのページの一覧が、`read`が返した一覧と一致する」ことだけである（書き出しでは、`write`が正しく書き込めば、外部データが範囲の一覧と一致する）。したがって、同じ同期をもう一度実行すると差分は空になる
  - 外部データを書き出したあとにローカルリポジトリで追加したページや値は、`read`が返した一覧になければ、範囲の中に限り、取り込みで削除される
  - 書き出しの結果は、外部データで確かめる（kamadoは外部データを元に戻せない）
- スクリプト: ESMのモジュールで、default exportはオブジェクト`{ select?, read?, write? }`である。kamadoはスクリプトを変換しないので、Nodeが直接importできる形式にする
  - `write`があれば書き出し、なければ取り込みになる。方向はスクリプトの構成で決定し、設定にキーは設けない（`kamado sync <path>`のようにパスで実行するときは、設定がないため）。取り込みには`read`が、書き出しには`write`が必要である
  - どれも関数で、`select`・`read`は`(pages, ctx) => SyncPage[] | Promise<SyncPage[]>`、`write`は`({ rows, changes?, pages }, ctx) => void | Promise<void>`である。default exportがオブジェクトでない場合、`read`も`write`もない場合、`select`/`read`/`write`が関数でない場合は、スクリプトの失敗（下の④）とする
  - `pages`は§14.1の`PageMapEntry`の配列（`kamado pages`と同じ形式・同じ順。`inputPath`と`outputPath`は絶対パス）で、同期を開始した時点のローカルリポジトリのファイルから作る
  - `ctx.log(type, message)`は、`type`が`info`・`warn`・`error`の行を、画面（実行中のダイアログ）と`kamado sync`の標準エラーに出力する。`ctx.inputDir`は`dir.input`の絶対パスで、スプレッドシートに載せるパスを`dir.input`からの相対パスにするために使う
  - スクリプトは設定ファイルのディレクトリを作業ディレクトリとして動作する（`kamado`をどこから実行しても、相対パスはこのディレクトリが基準になる）。スクリプトの標準出力・標準エラーは、変換せずに端末に出力される
- 範囲（`select`）: ローカルリポジトリのうち、外部データが対応する範囲である。`select(pages, ctx)`は、範囲のページと、各ページで対応するキー（`virtual`と`meta`のキー）に絞った行の配列を返す。省略すると、全ページの全項目（`url`・`inputPath`・`virtual`・`meta`の全キー）が範囲になる
  - 差分は常に、`select`の結果と`read`の結果を比較して求める。範囲の外は変更しない。取り込みでは、`select`が返さなかったページは削除されない。`select`の行にない項目（`virtual`と`meta`）と、`meta`の中の`select`にないキーも変更しない
  - `select`が返したページがローカルリポジトリのページでない場合（`inputPath`か`url`が一致しない）と、`read`が範囲の外のページを返した場合は、誤りとする（下の「誤った戻り値」）。`select`の値が`undefined`のキーは、キーがないものとして扱う（子プロセスがJSONに変換してから返すため）
  - `select`の値の意味は方向によって違う。取り込みでは、`select`の値は使わず、範囲（どのページの、どのキーか）だけを決める。書き出しでは、`select`の値が`write`の`rows`になり、`read`と比較する「あるべき姿」（書き出す値そのもの）になる
  - 値の型を合わせる処理（数値を文字列にするなど）は`read`と`write`が担い、`select`は絞り込むだけにする（書き出しで型まで合わせたいときは、`select`で変換してよい）
- 書き出し（`write`がある場合）: `read`は任意である。`read`があれば、kamadoは「`read`の結果（外部データの現在の状態）→`select`の結果（あるべき姿）」の差分を求め、取り込みと同じ確認（下の「差分の確認」）を表示する。差分がなければ`write`を呼び出さず、成功にする
  - 承認されたら、`write({ rows, changes?, pages }, ctx)`を`read`と同じプロセスで呼び出す。`read`で保持した認証や行の位置などを`write`で使えるように、確認の間は子プロセスを終了させない。`rows`は`select`の結果（JSONに変換した値。`select`がなければ全ページ）、`pages`は同期を開始した時点の全ページ（§14.1）、`changes`は確認に表示した差（`read`があるときだけ）である
  - `read`がないと、差分を求められない。そのため、確認では対象の件数だけを表示し、差分は表示せず、毎回確認を求める（`kamado sync`は`--yes`で省略できる。`sync()`は`yes`がなければ例外にする）
  - 外部データが確認の間に変わっても、kamadoは検出できない（必要なら`write`で読み直す）。ローカルリポジトリについては、`write`の前に一覧を再度読み込み、同期を開始したときと違えば、何も書き込まずに`conflict`にする
- 戻り値（`read`と`select`が返す値）: 配列である。`undefined`・`null`を含め、配列以外の値はスクリプトの失敗⑤とする。取り込みで何もしないときは、現在の一覧をそのまま返す（差分が空になる）
  - 配列は、外部データに従った、あるべきページの一覧で、1行は`{ url, inputPath?, virtual?, meta? }`である（`PageMapEntry`をそのまま返してよい。この4つだけを参照し、ほかのフィールドは無視する）
  - `inputPath`は、`dir.input`からの相対パス（`/`区切り）か、`dir.input`の中の絶対パス（相対パスに変換して使う）か、`null`である
  - `virtual`の省略は、現在あるページでは「変えない」を意味し、新しいページでは誤りとする
  - `meta`は、範囲の中のキーについて、そのページのメタの全体を表し、`meta`にないキーは削除する（`meta`自体を省略すれば変更しない）
  - 取り込みでは、範囲のページのうち`read`が返さなかったページは削除される
- 突き合わせ: 推測はしない。`url`だけで判定すると、URLを書き換えた行が「旧ページの削除と空のページの作成」になって本文が失われるため、次の順に判定する
  - ① 行に`inputPath`があり、現在のページの`inputPath`と同じなら、同じページとする。`url`が違えばURLの移動（`moveUrl`）とする
  - ② ①で一致せず、`url`が、まだ対応の決まっていない現在のページと同じなら、同じページとする。現在が仮想ページで、行に`virtual: false`と`inputPath`があれば、そのパスへの`materialize`とする
  - ③ どちらにも一致しない行は新しいページとする。`virtual: true`は仮想ページの`create`、`virtual: false`は`inputPath`があればその場所の`create`、なければ仮想ページの`create`に続けて`materialize`とする。`virtual`の省略は誤りとする
  - ④ どの行にも一致しない現在のページは、削除（`deletePage`）とする
  - `inputPath`を返さないスクリプトでは、URLの変更は「削除と作成」になる
  - ファイルの位置でURLが決まるページは、`inputPath`を変えても何も移動しない。ファイルを移動するとURLが変わるので、`url`を変えずにファイルだけを移動する行は表現できない。移動するには`url`を変える（`inputPath`は変えない）。URLを変えたあとに古い`inputPath`を再び返しても、何も変更しない（同じ結果をもう一度渡したときに、同じ差分が生じないようにするため）
  - ファイルだけを移動する（`movePath`）のは、URLが`pages.outputPathField`のキーで決まるページ（§5）で、行の`inputPath`が現在と違うときだけである
- 同じページの中の差: `virtual`が現在と違えば`virtualize`か`materialize`（`inputPath`があればそのパスへ）とする。`meta`がある行は、値が違うキーと新しいキーを`set`、行にないキーを`delete`とする（`outputPathField`のキーは比較しない。URLは`url`で表す）
  - 値はJSONとして再帰的に比較する（オブジェクトのキーの順は区別せず、配列の順は区別する。`"1"`と`1`は別の値で、型を合わせるのはスクリプトの役割である）。書き込み先は「書き込み先（定義元）」のとおりである
  - 並び（§6）は`meta.order`だけで決まるので、同期には並びのための処理を設けず、`order`もほかのメタのキーと同じように差分として扱う。戻り値の配列の順と`pages.overrides`の項目の順は、並びに関係しない。仮想ページの項目は、`create`と同じく末尾に追加する
  - `select`との関係: 取り込みでは、`select`の行にない項目と、`meta`の中の`select`にないキーは範囲の外なので、現在の値を変更しない。ただし、`read`の行にそのキーがあれば、現在の値と比較し、同じなら差分にしない。適用したあとに同じ同期をもう一度実行したとき、差分が残らないようにするためである。どのページにもない新しいキーは、1回目に`set`になり、2回目は差分が空になる
  - 書き出しの差は、同じルール（同じ`inputPath`、なければ同じ`url`で突き合わせ、両方の行にある項目だけを比較する）で、方向だけ逆にして求める
    - `select`にあって`read`にないページは、外部データへの「追加」とする
    - サイトに存在しないページを表す`read`の行は、外部データからの「削除」とする。`read`の行がリポジトリのページに一致し、そのページが`select`の範囲の外なら、範囲の外は変更しないので無視する
    - `url`が違えば「URL の移動」、`inputPath`が違えば「ファイルの移動」、`virtual`が違えば「仮想化」「実体化」、`meta`のキーの違いは「メタの変更」とする
    - `select`が指定しないキーは範囲の外なので、`read`の行にだけあっても無視する（外部データから削除する変更にしない）
    - 書き出しはローカルリポジトリに書き込まないので、編集できないキーも未コミットの変更も報告しない
- 誤った戻り値: 全件をまとめて報告し、何も適用しない。行の番号は、`read`の行は`row N`、`select`の行は`select row N`と表示する。誤りは次のとおり
  - `read`・`select`の戻り値が配列でない（スクリプトの失敗⑤）。行がオブジェクトでない
  - `select`の行が、ローカルリポジトリのページでない。`read`の行（取り込み）の`url`・`inputPath`が、範囲の外のページと同じである
  - `url`がない。`url`が`/`で始まる文字列でない。同じ`url`が2回ある
  - 同じ`inputPath`が2回ある。`inputPath`が文字列か`null`でない。`inputPath`が`dir.input`の外にある
  - `virtual`が真偽値でない。`virtual: true`の行に`inputPath`がある。新しいページで`virtual`が省略されている
  - `meta`がオブジェクトでない
  - 現在あるページが仮想ページで、行に`inputPath`があるのに`virtual: false`がない（ファイルを与えるのかどうかは、`virtual`で明示する必要がある）
  - 値をJSONにできない戻り値は、この検査の前に、スクリプトの失敗（下の⑤）になる
  - 編集できないキー（上の「編集できないもの」）の値の変更・削除
- 差分の確認: 適用の前に、差分の要約（追加・削除・URLの移動・ファイルの移動・仮想化・実体化・メタの変更の種類ごとの件数と一覧）を表示し、全体について1回だけ承認を求める（1件ずつは選べない）。差分がなければ確認せずに成功にする
  - 未コミットの警告の対象は、削除・仮想化・移動（URLの移動を含む）で変更するファイル（ページのファイルとsidecar）と、同期が書き換える`pages.overrides`である。これらに未コミットの変更（追跡していないファイルと、gitの対象外のファイルも含む）があれば、その件数と名前を警告に表示する。gitが使えないときとHEADがないときは「gitで戻せない」と表示する。gitへの問い合わせが時間切れなどで停止されたときと、「gitがない・リポジトリではない・コミットがない」以外の理由で失敗したときは、「gitで戻せるかは分からない」と表示し、`git status`で確かめるよう案内する
  - 取り込みの適用後は、戻し方（`git restore`で変更と削除を戻し、追加されたファイルを消す）を表示する。上の未コミットの警告の対象のうち、適用前の内容をgitで戻せないファイルがあれば、その名前と、追加されたファイルがその移動先かもしれないことを表示する（`kamado sync --yes`では適用前の警告が出ないため）。gitで戻せないときと、戻せるか分からないときは、戻し方の代わりにそのことを表示する
  - 同期が`pages.overrides`を書き換えるのは、次の場合である
    - 仮想ページを削除する・追加する・仮想化する・実体化するとき
    - 仮想ページのキーを変更するとき
    - 実在のページのキーのうち`pages.overrides`に書き込むキー（すでにそこにあるキーと、`newKeyOrigin`が`overrides`の新しいキー）を変更するとき
    - `pages.overrides`に項目がある実在のページを削除する・URLを移動するとき
  - `kamado sync`は、要約を標準エラーに出力して確認を求める（`--yes`で省略できる）。差分があるのに、端末で実行しておらず`--yes`も付いていないときは、何も適用せずにエラーにする
  - 要約は、合計の行のあとに、0でない種類ごとの件数の行（`by kind: 2 deleted, 3 added, 247 keys changed`）を、変更の並び順で出力する。種類が1つだけのときは、合計と同じ内容になるので出力しない
  - 一覧は先頭の200件までにする。超えるときは、省略した件数を種類ごとに添えて、`--out`を案内する行を出力する。この行は`... and 50 more (3 added, 47 keys changed; all of them: --out <file>)`の形式で、`--out`を付けたときは案内の部分が`all of them are in <file>`になる。未コミットの警告のファイル名は20件までで、残りは件数で示す
  - `--out <file>`を付けると、すべての変更の行と未コミットのすべてのファイル名を、件数の行とともに、同じ書式で`<file>`に書き込む
    - 相対パスはcwdを基準に解釈し、親ディレクトリがなければ作る（`kamado pages --out`と同じ）
    - 書き込みは確認を求める前で、適用より先である。書き込んだら、端末に`Wrote <file> (N changes)`と出力する。`read`のない書き出しでは件数のない`Wrote <file>`を出力し、ファイルには`The script would write N pages outside.`で始まる1文を書き込む
    - `--yes`のときも書き込む（要約は出力せず、この行だけを出力する）。差分がないときは書き込まない（確認もないので、前に書き込んだファイルがあっても変更しない）
    - 端末で実行しておらず`--yes`も付いていないときは、書き込んでからエラーにする。そのため、`--out`だけで全件を確かめられる
    - `sync()`のAPIは`summary`で全件を返すので、`--out`に相当するオプションはない
  - 画面ではダイアログで確認を求める
  - 書き出しでは、同じ要約を「外部データが変わる」と示して表示する（ローカルリポジトリのファイルは変わらないので、未コミットの警告はない）。`read`のない書き出しでは、差分の代わりに対象の件数を表示する
- 適用: 差分から`uiEditBatch`の`edits`を作り、1回で呼び出す。書き出しの適用は`write`の呼び出しで、上の「書き出し」のとおりである
  - `expect`は、スクリプトに渡した一覧を作ったときの`hashes`（ページのファイルとsidecar）と`overridesHash`である。スクリプトの実行中や確認を待つ間にファイルが変われば、何も適用せずに`conflict`にする
  - 適用すると、一覧の`url`・`virtual`・`meta`は戻り値と一致する。`inputPath`は、URLを移動したページでは移動後の場所になり、突き合わせの手がかりとしてだけ使われる。直後に同じ戻り値をもう一度渡すと差分は空になる（この性質は、実際のコアを使って検証する）
  - 例外は、2つのページのURLを互いに入れ替える行である。適用の前後で、`url`と`inputPath`の組の一覧は同じになる（ファイルの内容だけが入れ替わる）。行からは適用の前か後かを区別できないので、同じ戻り値を再び渡すと、もう一度入れ替わる。スクリプトが取り込みのたびに、そのとき渡された一覧から戻り値を作る使い方では起きない
  - 外部から受け取る値（キー、値、URL、パスのすべて）は必ず既存の書き戻しの処理（シリアライズと書き込む前の検証）を経て書き込む
- 適用での拒否: 名前に使えない文字（§14.2の`create`の「名前の文字」）を含む`url`・`inputPath`は、戻り値の検査（「誤った戻り値」）では誤りにならず、適用のときに、コアが`invalid`で拒否する（何も適用しない）。`?`・`#`など§6の形式のエラーと同じ扱いで、一括編集の`errors`には、最初に拒否された編集だけが含まれる。`.tsx`のページのメタに、`__proto__`のキーを値の中に含む値を書き込む行も同じである（`notEditable`。HTMLのfront matter、sidecar、`pages.overrides`へは書き込める）
- スクリプトの失敗: 次の場合は、何も適用せず、差分も求めない
  - ① 関数がthrowした・返したPromiseがrejectした
  - ② 捕捉されなかった例外・rejectionが発生した
  - ③ 戻り値を返す前に子プロセスが終了した（`process.exit`は終了コードが0でも失敗とする。シグナルでの終了も含む）
  - ④ importに失敗した・default exportがオブジェクトでない・`read`も`write`もない・`select`/`read`/`write`が関数でない
  - ⑤ `select`・`read`の戻り値が配列でない（`undefined`・`null`を含む）、またはIPCで送信できない
  - 失敗の内容は`Error`の`message`と`stack`である。Errorでない値は文字列に変換し、③では終了コードかシグナルを示す。子プロセスがIPCを閉じたために停止したときは、その旨を示す（詳しくは下の「実行」）。`kamado sync`は標準エラーに出力してexit 1、`sync()`は失敗の内容を含む`Error`でrejectする
  - 失敗には段階（`phase`）がある。`read`は、`write`が始まる前の失敗を表す。`select`・`read`、確認、`write`の前の一覧の読み直しを含み、外部には何も書き込んでいない。`write`は、書き出しの`write`の実行中の失敗を表す。外部データは途中まで書き込まれている可能性がある
  - `write`の失敗では、ローカルリポジトリは変更していないことと、外部データが途中まで書き込まれている可能性があることを必ず示す。もう一度実行すると残りの差分が検出されることも必ず示す（`SyncError.phase`、`/api/sync/state`の`phase`）。kamadoは外部データを元に戻さず、クリーンアップもしない（クリーンアップはスクリプトが`write`の中で行う）
  - キャンセルは、失敗とは別の終了状態である（`kamado sync`はCtrl-Cでexit 130。SIGTERMとSIGHUPでもキャンセルし、それぞれexit 143と129。差分がなかった場合や確認で`n`と答えた場合も、先にシグナルが届いていればそのコードになり、適用を終えたあとに届いた場合は0。`sync()`は`options.signal`でキャンセルする）。`write`の実行中のキャンセルも同じで、`write`の失敗と同様に、外部データが途中まで書き込まれている可能性があることを示す。タイムアウトは設けない
- 実行: 実行のたびに`child_process.fork`で子プロセスを起動し、`pages`・戻り値・`ctx.log`はIPC（JSON）で受け渡す。環境変数は親プロセスから引き継ぐ（認証情報は環境変数で渡す）
  - 子プロセスは、新しいプロセスグループ（とセッション）の先頭にする（`detached`）。killは、子プロセスが起動したプロセスを含めて、グループ全体に行う。子プロセスが自ら終了したとき（`process.exit`、クラッシュ）も、グループに残ったプロセスをkillする。実行が終わったあとは、正常に終わった場合も、グループのプロセスは残らない
  - 終了するとき（`kamado ui`・`kamado sync`の終了を含む）はグループをkillする。取り込みの子プロセスは、結果を返したら終了する。書き出しの子プロセスは、結果（`select`と`read`の結果）を返したあとも、親プロセスから`write`を受け取るまで待機する（確認の間は終了しない）。確認を破棄したとき（画面を閉じる、キャンセル、次の同期の開始）は、待機している子プロセスをkillする
  - 親プロセスが子プロセスをkillせずに終了したとき（強制終了、ハンドラーのないシグナル）は、どの段階でも、子プロセスが自分のグループをkillして終了する。親の消失は、`process.ppid`が`run`で受け取った親のpidと違うことで判定する。子プロセスは、`run`を受け取ると、別のスレッドで100msごとにこれを確認する（本体のスレッドが`execSync`や計算でふさがっていても気づけるようにする）。確認待ちの子プロセスは、IPCが閉じた時点でグループをkillして終了する。実行中の子プロセスは、IPCが閉じても終了しない（カーネルは、終了するプロセスのIPCを閉じたあとで、その子を別のプロセスに引き継がせる。閉じた時点では親の消失を判定できない）。子プロセスが自ら終了するときも、親が入れ替わっていればグループをkillする。`kamado sync`と`kamado ui`は、SIGINT・SIGTERM・SIGHUPでは、グループをkillしてから終了する
  - 制約: ① スクリプトが`detached`で起動したプロセスは、別のグループなので停止しない（同期のあとも残すプロセスは、この方法で起動する。`exec`と`execFile`は`detached`を引き継がない）。② 停止はSIGKILLなので、スクリプトと起動したプロセスは後始末ができない。③ 子プロセスは制御端末を持たないので、`/dev/tty`を開けない（端末で入力を求める処理は失敗する。認証情報は環境変数で渡す）。端末の`Ctrl-C`と`Ctrl-Z`は、子プロセスに直接は届かない。④ 別のユーザーになったプロセス（`sudo`など）は停止できない
  - 反対に、子プロセスがIPCを閉じると（スクリプトが`process.disconnect()`を呼び出した場合）、親プロセスは子プロセスから何も受け取れない。まだ`written`を受け取っていなければ、以後も届かない。そのため親プロセスは、IPCが閉じたことを検出した時点で、終了していない子プロセスをkillする。待機も時間の計測もしない（実行時間の上限を設けるものではない）。自ら終了した子プロセスは、IPCが閉じたときにはすでに終了しているので、その終了コードを示す
  - IPCが閉じたためにkillしたときは、IPCが閉じたので停止したことを失敗の内容に示す。結果を返す前なら`read`の失敗、`write`の実行中なら`write`の失敗、確認の間なら、待機中に子プロセスが終了したことによる失敗になる。確認の間に閉じたときは、承認されても`write`を送信せず、何も書き込んでいないことを示す
  - 親プロセスから子プロセスへ送るメッセージは`run`と`write`、親プロセスが子プロセスから受け取るメッセージは`log`・`result`・`written`・`failure`だけで、ほかは無視する。トークンと画面のサーバーのURLは子プロセスに渡さない
  - 戻り値は親プロセスで形を検査してから使い、`__proto__`・`constructor`のキーによってオブジェクトが不正に変更されないようにする
  - 端末に出力する外部由来の文字列（要約のURL・パス・キー・値、`ctx.log`、エラーの内容）は、制御文字（C0・C1・ANSIエスケープ・双方向制御）をエスケープして出力する
  - ログは1行が2,000文字までで、超えた部分は切り捨てる。画面は新しい1,000行だけを保持し、古い行は破棄して、破棄した行数を表示する（`kamado sync`の標準エラーには、すべての行を出力する）
- 画面: ツールバーの同期ボタン（`ui.syncFunctions`が空なら表示しない）を押すと、操作を並べたポップオーバーが開く。実行するとモーダルの`<dialog>`を開き、`ctx.log`のログとキャンセルを表示する（実行中は表を編集できない）。実行が終わると、同じダイアログが差分の確認に切り替わる（差分がなければ「変更はありません」と表示する）
  - 失敗（上の「スクリプトの失敗」）では、ダイアログは閉じずに「同期に失敗しました」の表示になり、操作の名前・失敗の内容・`stack`（折りたたみ）とそれまでのログを表示する。ボタンは「閉じる」と「もう一度実行」だけにする（適用には進めない）
  - 戻り値を適用できないとき（問題を全件表示する）と、適用が拒否されたときも、同じ構成のダイアログで、内容と「閉じる」「もう一度実行」を表示する。ファイルが途中で変わったために拒否された場合は、その旨を示す。書き出しで、確認の間にローカルリポジトリが変わったときも同じである
  - 失敗のダイアログを閉じたら、状態欄に失敗を表示して、一覧を読み直す（スクリプト自身がファイルを変更していることがあるため）
  - 実行中（`select`・`read`・書き出しの`write`の実行中）にキャンセルするときは、確認を求める。キャンセルのボタンと`Escape`では、ただちには停止せず、「同期をキャンセルしますか？」と「同期をキャンセルする」「続ける」を表示する。確認の間もスクリプトの実行は続く。確認での`Escape`は「続ける」になる。`write`の実行中は、書き出し先が途中まで書き込まれた状態になる可能性を示す。確認を表示している間にスクリプトが終わったら、確認を閉じて、終わった状態を表示する
  - 差分の確認の「キャンセル」と`Escape`では、ただちにダイアログを閉じる（外部データもローカルリポジトリも変わらない。書き出しで待機している子プロセスは停止する）
  - 書き出しの適用中は、状態が`writing`になり、ダイアログは同じ構成のまま「「<操作の名前>」で書き出しています…」を表示する
  - キャンセルしたら、ダイアログを閉じて状態欄に表示する（`write`の実行中なら、途中まで書き込まれている可能性を示す）
  - 同時に実行できる同期は1つだけである。適用したら一覧を読み直し、状態欄に結果を表示する
  - 文言は、`ui.keys`と同じく画面の文言の辞書で翻訳する。設定の`label`だけは、`ui.keys`と同じルールで選択する（画面の言語、`en`、`name`の順）。`label`・ログ・エラー・要約はすべて文字列として描画する（HTMLとして挿入せず、データからリンクを作らない）
- 同期とページの編集の連動: 編集できる対象を増やしても同期の処理を更新しなければ、その対象が気づかないうちに同期から漏れる。そのため、§4・§5・§6・§14.1・§14.2と、一覧・編集の型（`pages.ts`、`ui/`、`ui.rs`）を変えるときは、同じ変更で同期の差分（`sync/diff.ts`）と一括編集の適用を見直す。編集の種類と`PageMapEntry`のキーについて、同期が使うか使わないかを表で管理し、種類やキーが増えたら型検査が失敗するようにする

**画面とサーバー**（`packages/kamado`の`ui()`。コアのAPIではなく、Node側の仕様）

- 待ち受けるアドレスは`localhost`の2つのループバックアドレス（§12と同じ）だけで、ホストを指定するフラグはない。受け付けるのは`localhost`とIPアドレス宛てのリクエストだけで、別のサイトから送られたことを示すリクエストには`403`を返す（§12のガードと同じルール。サイトの`devServer.allowedHosts`は引き継がない）。エンドポイントは次のとおり（同期のAPIは後述）
  - `GET /`（画面）、`GET /assets/<name>`
  - `GET /api/pages?offset&limit&q&sort&desc&locate`。`limit`は1〜5,000。`offset`と`limit`の誤りは`400`の`invalid`
    - `locate`はURLを1つ指定し、そのページを含む範囲を返す（コアの`uiPages`の`locate`と同じ）
    - `sort`は列の識別子。`meta:<key>`は256文字までで、この制限はサーバーだけにある（コアは長さを制限しない）。`meta:order`は並び順を決める`order`のための列で、並べ替えには使えない
    - `desc`は`true`か`false`。`sort`と`desc`のどちらも渡さないとき（`sort`が空文字で`desc`がないときを含む）は指定なしとして扱う
    - `sort`なしの`desc`、列の識別子でない`sort`（`order`を含む。メタの`order`の識別子は`meta:order`である）、`meta:order`、長すぎる`meta:<key>`、`true`・`false`以外の`desc`は`400`の`invalidSort`
  - `GET /api/values?key&limit`。`key`は`meta:<key>`で256文字まで、`limit`は1〜1,000で既定は100。誤りは`400`の`invalid`
  - `GET /api/git`、`POST /api/diff`、`POST /api/revert`、`POST /api/refresh`、`POST /api/edit`、`GET`と`PUT /api/settings`
- `GET`と`HEAD`以外のリクエスト（`POST`と`PUT`）では、起動のたびに生成する128 bit以上の乱数のトークンを`X-Kamado-Token`に指定しなければならない（なければ`403`）。トークンは画面のHTMLの`<meta name="kamado-token">`にある。`POST`と`PUT`にはさらに`Content-Type: application/json`（`charset`付きでもよい。異なれば`415`）が必要で、`/api/edit`・`/api/diff`・`/api/revert`の本文は1 MiB以下とする（超えれば`413`）
- レスポンスのヘッダー: すべてのレスポンスに`Referrer-Policy: no-referrer`・`X-Content-Type-Options: nosniff`・`Cross-Origin-Resource-Policy: same-origin`と、`Cache-Control: no-store`を付ける。ただし`/assets/`のレスポンスは、プロジェクトのデータを含まず、内容が変わっても名前が変わらない。そのため`no-cache`と`ETag`を付け、変更がなければ`304`を返す。`GET /`には`default-src 'self'`のCSPも付ける
- 存在しないルートには`{ "error": "not-found" }`の`404`、コアが例外を投げたときは`{ "error": "failed", "message" }`の`500`を返す
- `GET /api/git`は、サイトのリポジトリの現在のbranchとcommitを`{ "branch": string | null, "sha": string } | null`で返す
  - 設定ファイルのあるディレクトリで`git`を呼び出して取得する（`git rev-parse --short=7 HEAD`と`git symbolic-ref --quiet --short HEAD`。引数は固定で、リクエストの値は渡さない）。`branch`はdetached HEADのとき`null`で、`sha`は短いハッシュである
  - `git`がない・リポジトリでない・まだコミットがない・2秒以内に結果が返らないときは、エラーにせず本文`null`の`200`を返す
  - リクエストのたびに`git`を起動しないように、結果を最大1秒だけキャッシュする。1秒より古い結果は取得し直す（画面を開いている間にbranchが切り替わることがあるため）
  - `.git`は直接読み込まない（worktree・`packed-refs`・新しいrefの保存形式の扱いは`git`に任せる）。ヘッダーの表示のために未コミットの変更の有無を調べることはしない（`git status`は大きなサイトで時間がかかる）。セルごとの差分は、`POST /api/diff`が表示範囲のページのファイルだけを調べて返す
- `GET /api/pages`のレスポンスは`overridesFile`を含む。これは`pages.overrides`のファイルを、設定ファイルのディレクトリからの相対パスで表したもので、設定がなければ`null`とする。絶対パスは含めない。画面は、凡例とセルの`title`にファイルの名前を表示するためにこの値を使う
- `POST /api/diff`は、表示範囲のページのHEADとの差分を返す（`git`でHEADの状態を調べ、コアの`uiDiffFiles`と`uiDiff`を組み合わせる）
  - 本文は`{ "urls": [...] }`（1〜5,000件の文字列で、1つが4,096文字まで）とし、形式が異なれば`400`の`invalid`を返す
  - レスポンスは`{ "head": { "oid" }, "version", "pages": …, "columns": […] } | null`（`pages`と`columns`は`uiDiff`の結果）である。`git`がない・リポジトリでない・まだコミットがない・タイムアウトしたときは、エラーにせず本文`null`の`200`を返す
  - 最初に`git rev-parse HEAD`で完全なsha（`oid`）を1回だけ確定し、以降の`git`の呼び出しは`<oid>:<path>`で読み取る（途中でbranchが切り替わっても、別のcommitの内容が混ざらない）。オブジェクト形式は`git rev-parse --show-object-format`で取得する
  - 比較するのは、`uiDiffFiles`が返したファイルだけである。`git cat-file --batch-check`で`<oid>:./<path>`のoidを求めて現在のblob idと比較し、異なるファイルだけ`git cat-file --batch`で内容を取得して`uiDiff`に渡す。`./`を付けると、パスは`git`を実行するディレクトリからの相対になるので、設定ファイルがリポジトリのサブディレクトリにあってもよい
  - HEADにないファイルは、`git check-ignore --stdin -z`で`.gitignore`に一致するかを調べる（prebuildが生成する`pages.overrides`のように、追跡しないファイルを「追加」にしないため）
  - パスはstdinで渡す。引数は固定で、リクエストの値は渡さない（`GIT_OPTIONAL_LOCKS=0`）。1回の呼び出しは10秒でタイムアウトとする。内容を取得する`git cat-file --batch`だけは60秒とする（`pages.overrides`は数十MBになりうるため）
  - 環境変数`KAMADO_GIT_TIMEOUT_MS`（開発用）は、`git`を待つすべての制限時間を置き換える（ヘッダー、差分、同期の未コミットの確認）。負荷の高いマシンでもテストが失敗しないように、`vitest.config.ts`が設定する
  - 使う`git`のコマンドは`rev-parse HEAD`・`rev-parse --show-object-format`・`rev-parse --show-cdup`（設定ファイルのディレクトリからリポジトリのルートまでの階層数。それより上のファイルは比較しない）・`cat-file --batch-check`・`cat-file --batch`・`check-ignore --stdin -z`である
  - 1 MiBを超える内容（`pages.overrides`は256 MiBまで）、UTF-8でない内容、リポジトリの外のファイル、改行を含むパスは比較しない（`skip`）
  - symlinkのページファイルと、gitのサブモジュールの中のファイルは扱わない（既知の制限）。symlinkはblobの内容がリンク先のパスになり、常に異なると判定される。サブモジュールの中のファイルは、HEADにないものとして「追加」になる
  - `git status`は呼び出さず、renameは検出しない（理由は`uiDiff`）
- `POST /api/revert`は、セルをHEADの値に戻す
  - 本文は`{ "url", "expect", "key", "head" }`で、形式が異なれば`400`の`invalid`を返す。`key`は列のキーで256文字まで（`url`の列は`null`）、`expect`はオブジェクト、`head`は`POST /api/diff`のレスポンスの`oid`で、40桁か64桁の16進数である
  - サーバーがHEADの内容を`git`で取得し、コアの`uiEdit`の`revert`に渡す（HEADの内容はリクエストから受け取らない）
  - レスポンスとステータスは`/api/edit`と同じである。HEADを読み取れないときは`409`の`noHead`、現在のHEADのoidが`head`と異なるときは何も書き込まずに`409`の`headMoved`を返す（画面に表示した値と異なる値に戻さないため）
  - `/api/edit`は`op: revert`を`400`の`invalid`で拒否する
- `POST /api/edit`の本文は`{ "url", "expect", "change" }`（`expect`と`change`はオブジェクト。`url`は文字列で、`change.op`が`create`のときだけ`null`でもよい。形式が異なれば`400`の`invalid`を返し、コアは呼び出さない）
- 同期のAPIは画面のためのエンドポイントで、`ui.syncFunctions`がなくても存在する。`ui.syncFunctions`がないときは、`GET /api/sync`が空の配列を返し、`POST /api/sync/run`は`404`の`unknown`を返す。`POST`は、既存の書き込みと同じく`X-Kamado-Token`と`Content-Type: application/json`の検査を受け、本文は16 KiB以下とする（超えれば`413`）。`GET`は、既存の`GET`と同じくトークンを検査しない（loopbackとHostの検査は受ける）
  - `GET /api/sync`は`{ "functions": [{ "name", "label" }] }`を返す（`label`は設定に書かれたとおりの値である。スクリプトのパスは返さない）
  - `POST /api/sync/run`は`{ "name" }`だけを受け取り（パスは受け取らない）、`202`で`{ "id" }`を返す。実行中の同期があれば`409`の`busy`、未知の`name`は`404`の`unknown`、本文の形式が異なれば`400`を返す
  - `GET /api/sync/state?id&after`は、`{ "id", "name", "status", "log": [{ "type", "message" }], "next", "dropped", "direction"?, "diffed"?, "targets"?, "phase"?, "failure"?, "problems"?, "summary"?, "applied"?, "refused"? }`を返す。未知の`id`は`404`
    - `status`は`running`・`failed`・`cancelled`・`nochange`・`invalid`・`review`・`writing`・`applied`・`conflict`・`refused`のいずれか。`writing`は書き出しの`write`を実行している間の状態で、`running`と同じく、画面はポーリングを続ける
    - `direction`は`import`か`export`。`select`と`read`の実行が終わり、差分の有無が決まったあとの状態に含まれる。`running`の間と、そこまでに失敗・キャンセルしたときは含まれない
    - `diffed`と`targets`は書き出しのときの項目。`read`がなければ`diffed`は`false`で`summary`は空になる。`targets`は書き出すページ数
    - `phase`は、`failed`では`read`か`write`、`cancelled`では`write`のときだけ含まれる（書き出し先への書き込みが途中で終わっている可能性がある）
    - `log`は`after`番目以降の、保持している行で、画面がポーリングで取得する。1,000行まで保持し、古い行は破棄して、破棄した行数を`dropped`で返す
    - `failure`は`{ "message", "stack" }`、`problems`は`{ "total", "listed" }`（`listed`は200件まで）、`summary`は`{ "counts", "total", "unsaved": { "total", "listed" }, "gitUnavailable", "gitDidNotAnswer"? }`（`unsaved.listed`は50件まで。`gitDidNotAnswer`はgitが応答しなかったときだけ`true`で含める）、`applied`は`{ "count" }`、`refused`は`{ "code", "message", "failures": { "total", "listed" } }`（`listed`は50件まで）
  - `GET /api/sync/changes?id&kind&offset&limit`は、`kind`（`deleted`・`movedUrl`・`movedFile`・`virtualized`・`materialized`・`added`・`meta`）の差分を、`{ "total", "changes": [...] }`で返す。`limit`は1〜500の範囲に丸め、既定は100。未知の`id`と未知の`kind`は`404`、数値でない`offset`・`limit`は`400`
  - `POST /api/sync/apply`は`{ "id" }`だけを受け取り、サーバーが保持している編集を適用して、状態（`/state`と同じ形式）を返す（編集はブラウザから受け取らない）。取り込みでは適用して`applied`などを返し、書き出しでは`write`を開始して`writing`を返す（完了は`/state`で確認する）。確認待ちでなければ`409`の`notReady`、未知の`id`は`404`。1回適用すると、保持している編集は破棄する
  - `POST /api/sync/cancel`は`{ "id" }`を受け取り、`{ "cancelled": true | false }`を返す。`running`と`writing`では子プロセスを停止する。`review`では、保持している結果を破棄し、待機している子プロセスを停止する（状態は`cancelled`になる）。確認待ちのまま次の`run`を開始した場合も、前の実行の確認待ちは破棄する
  - `id`は実行ごとにサーバーが割り当てる（推測できない値）。実行中・確認待ちの状態は、`kamado ui`が終了するときに破棄する（実行中の子プロセスは停止する）
- 編集のレスポンスは、コアの`code`をHTTPのステータスに変換して返す: `conflict`と`collision`は`409`、`invalid`と`notEditable`は`400`、`notFound`は`404`、`io`は`500`。本文は`{ "error": <code>, "message", "current"? }`。`deletePage`が成功したときのレスポンスは`"page": null`とする
- `GET /api/settings`は、画面の設定を`{ "global": { "locale" }, "project": { "pageSize", "updatedAt", "sort"?, "columns"?, "kinds"? } | null, "warning": string | null }`で返す。`project`はこのプロジェクトの設定だけで、ほかのプロジェクトの項目も、設定ファイルのパスも含めない。まだ保存されていなければ`null`とする
- `PUT /api/settings`は`{ "global"?: { "locale"?: "auto" | "en" | "ja" }, "project"?: { "pageSize"?: 100 | 500 | 1000 | 5000, "sort"?: { "key", "desc"? } | null, "columns"?: { "order"?, "pinned"?, "widths"? } | null, "kinds"?: { "meta:<key>": { "type": "enum", "options": [...] } } | null } }`を保存し、保存後の`GET`と同じ形式で返す
  - `sort`は`GET /api/pages`の列の識別子で、`null`を渡すと並べ替えを解除する
  - `columns`は列の並び・固定・幅で、渡すと3つをまとめて置き換え、`null`で既定に戻す
  - `kinds`は列の選択肢で、`columns`とは別に扱う。渡すとすべてを置き換え、`null`と`{}`ですべてを削除する
  - 本文は64 KiB以下とする（超えれば`413`）。許可されない値は`400`の`invalid`とし、未知のフィールドは破棄する。設定ファイルが新しいバージョンのときは`409`の`newer`、ロックを取得できないときは`503`の`locked`、ディスクのエラーは`500`の`failed`を返す（メッセージにパスを入れず、エラーコードだけにする）
  - `PUT`も、前述のトークンと`Content-Type`のルールに従う
- **画面の設定の保存**: `~/.config/kamado/ui-settings.json`（環境変数`KAMADO_UI_SETTINGS`があればそのファイル。`XDG_CONFIG_HOME`は参照しない）に保存する。形式は`{ "version": 1, "global": { "locale": "auto" | "en" | "ja" }, "projects": { "<設定ファイルの実体パス>": { "updatedAt", "pageSize", "sort"?, "columns"?, "kinds"? } } }`である
  - 画面の設定は、言語（`global.locale`）、1画面の行数（`project.pageSize`）、並び（`project.sort`: `{ "key", "desc" }`。なければ計画の順）、列の並び・固定・幅（`project.columns`: `{ "order"?, "pinned"?, "widths"? }`）、選択肢の列（`project.kinds`）からなる。画面で追加した列（「キーの追加」）そのものは保存しない（その列の並び・固定・幅は保存する）
  - プロジェクトは設定ファイル（`kamado.config.jsonc`）の実体パスで判別し、`projects`のキーにもそのパスを使う。許可されない値は既定（`auto`と500）に置き換え、未知のフィールドは破棄する
  - `sort`では、`key`が列の識別子でなければ`sort`全体を破棄し、`desc`が真偽値でなければ偽にする
  - `columns`では、`order`と`pinned`は列の識別子（`sort`の`key`と同じ）の重複のない配列、`widths`は列の識別子から48〜2,000の整数への対応で、識別子でないもの・重複・範囲外の幅は破棄する。どれも500件までとする（3つの項目の合計が本文の64 KiBに収まる大きさ）。`PUT`は、許可されない形式であれば全体を`400`にして何も書き込まない。`columns`が空のオブジェクト`{}`のときは`null`と同じで、既定に戻す
  - `pinned`がないときは設定ファイルの`ui.defaultFixedKeys`（§3）を使い、それもなければ`url`だけを固定する。空の配列は固定なしを表す。`columns`の`order`がないときも同様に`ui.defaultKeyOrder`を使い、それもなければ組み込みの既定の並びにする（後述の「列の既定」）。`columns`を`null`にして既定に戻すと、この既定になる
  - `sort`・`columns`・`kinds`を追加する前のkamadoは、これらを未知のフィールドとして破棄するので、次の保存で失われる（バージョンは1のまま）
  - `kinds`は、列の識別子（`meta:<key>`の列だけ）から`{ "type": "enum", "options": [...] }`への対応である。列の識別子は`meta:<key>`で256文字まで（`sort`の`key`と同じ）。`options`は1〜200個の、200文字（UTF-16のコードユニット）以下の文字列・有限の数値・真偽値で、重複を許さない（数値の1と文字列`"1"`は別の値とする）。`kinds`全体はJSONで12 KiB以下とする（`columns`の48 KiBと合わせて、変更の本文の64 KiBに収まる大きさ）。`PUT`は、許可されないものが1つでもあれば全体を`400`にして何も書き込まない。ファイルの読み込みでは、許可されない列・選択肢を破棄し、先頭から12 KiBに収まる範囲だけを採用する
  - ファイルは所有者だけが読み書きできる（`0600`。ディレクトリは`0700`）。ほかのプロジェクトのパスを含むためである
  - 書き込むときは`<file>.lock`を`wx`で作成してロックを取得する。10秒より古いロックは、異常終了したプロセスが残したものとみなして取得し直す。ロックを取得した状態でファイルを読み込み直し、自分のプロジェクトの項目と`global`だけを置き換え、一時ファイルに書き込んでからrenameする。別のプロジェクトで動く`kamado ui`の保存内容を失わず、書き込みの途中のファイルが読み込まれないようにするためである
  - 破損したファイルは、`kamado ui`の起動時に`<file>.<YYYYMMDDHHmmss>.bak`へ移動し、空の状態から始める。端末の警告にはファイルのパスを、画面の警告にはファイルの名前だけを表示する。次のいずれかの場合に破損とみなす
    - JSONでない
    - トップレベルがオブジェクトでない
    - `version`が1以上の整数でない
    - `global`か`projects`がオブジェクトでない
  - 列の識別子（`sort`の`key`と、`columns`の3つの項目で使うもの）は、そのバージョンのkamadoが認識するものだけを読み込む。新しいバージョンで追加された列（`outputPath`・`parent`・`depth`）を認識しない古いバージョンが保存すると、その列の設定は失われる（`version`を上げない方針の代償で、フィールドを追加したときと同じ）
  - `order`は列の識別子でなく、`meta:order`は並べ替えの`key`にならないので、保存されていれば破棄する（`sort`の`key`が`order`か`meta:order`なら`sort`全体を破棄し、`columns`の一覧からは`order`だけを破棄する）
  - `version`が1より大きいファイルは、新しいkamadoが書き込んだものなので、読み込み・書き込み・移動のいずれもせず、既定値で起動して警告する。古いkamadoが新しいkamadoの設定を失わせないようにするためである
- **列の並び・固定・幅**: 画面の列は、どの行にも必ずある6列（ページそのものの`url`・`virtual`・`inputPath`と、計画が決める`outputPath`・`parent`・`depth`）とメタのキーで、識別子は`url`・`virtual`・`inputPath`・`outputPath`・`parent`・`depth`・`meta:<key>`（`sort`の`key`と同じ）である。`outputPath`・`parent`・`depth`は読み取り専用とする
  - メタの`order`（`meta:order`。並びを決める。§6）は、どのページにもなくても、常に列として表示する（`columns`に必ず含める）。この列では並べ替えができない（`order`は兄弟ページの中だけで有効な値のため）
  - 既定の並びは、この6列のあとにメタのキーを名前順に並べたもので、既定で固定される（左端に留まる）のは`url`だけである。設定ファイルに`ui.defaultKeyOrder`・`ui.defaultFixedKeys`（§3）があれば、それが既定になる（後述の「列の既定」）
  - `order`を設定したあとは、その順に並べ、`order`にない列（あとから追加されたキーなど）を既定の並びで後ろに追加する。固定した列は`order`にかかわらず先頭に、固定した順に並び、`position: sticky`で左端に留まる。画面の外の行は`content-visibility: auto`で描画を省くが、固定した列は、描画を省いた行が画面に入ってくるときも左端に留まる
  - 列の並べ替えは、固定した列どうし、または固定していない列どうしの間でだけできる。この境界を越えて動かすには、列を固定するか固定を解除する。固定を解除した列は、`order`に残っている元の位置に戻る
  - 幅は48〜2,000 pxの整数で、既定は`url` 448・`virtual` 96・`inputPath` 384・`outputPath` 384・`parent` 320・`depth` 96・メタのキー224（既定の幅は保存しない）
  - 操作には、見出しの`⋮`ボタン・`Alt+↓`（見出しでもセルでも）・メニューキー・`Shift+F10`で開く列のメニュー（左に固定/解除、左へ/右へ、昇順/降順/解除、幅を広げる/狭める/戻す）を使う。見出しのドラッグで並べ替え、見出しの右端のドラッグで幅を変えられる（ダブルクリックで既定の幅に戻る）。変えるたびに`columns`の全体を`PUT /api/settings`で保存する（`order`は、列を一度でも並べ替えたあとだけ含める）
  - 現在のサイトにない列は表示しないが、その設定は保持する（500件まで）
  - メタのキーが固定の列と同じ名前（`url`・`virtual`・`inputPath`・`outputPath`・`parent`・`depth`）のときは、その列の見出し・列のメニュー・幅や並びの通知・編集欄の名前を`<key>`（メタ）にして、固定の列と区別する（書き込むキーは`<key>`のまま。列の識別子は`meta:<key>`なので、並び・固定・幅の保存には影響しない）
- **値の編集（真偽値・リスト・選択肢）**: セルの編集欄の種類は、値によって決まる（BurgerEditor v4に合わせる）
  - 真偽値のセルにはチェックボックスを表示し、クリック・`Space`・`Enter`で反転する。そのキーがないページでは、画面に表示中のその列の値が真偽値だけなら、空のチェックボックスを表示し、反転すると`true`を書き込む
  - 文字列・数値・真偽値だけの配列（空の配列も）は、項目ごとの入力欄（追加・削除・上下への移動。追加する項目の型は選べる）で編集し、「JSON として編集」でJSONの欄に切り替えられる（オブジェクトを含む配列とオブジェクトは、JSONの欄だけで編集する）
  - 列のメニューの「選択肢から選ぶ型にする…」は、メタのキーの列を選択肢の列にする。選択肢の初期値は`uiValues`（上限200）で作成し、ダイアログで足したり消したりできる
  - 選択肢の列のセルは、値が1つならセレクトボックス（選ぶと書き込む）で編集する。値が配列のセルと、画面に表示中のその列に配列があるときの値のないセルは、選択肢ごとのチェックボックスで編集する（`Enter`を押すかセルを出たときに書き込む。変更せずに出たら書き込まない）。セルの値が選択肢にないときも、その値を選択肢に追加して表示し、選び直すまで書き換えない。空の選択肢は表示しない。キーを消す操作は、選択肢の列でも`Delete`である。オブジェクトを含む値は、選択肢の列でもJSONの欄で編集する
  - `meta:layout`の列は、`uiPages`の`layouts`が`null`でなければ、何も設定しなくても選択肢の列になり、選択肢には`layouts`を使う（保存した`kinds`に`meta:layout`があっても`layouts`を使う）。選択肢はファイルで決まり、画面で足したり消したりするものではないので、この列のメニューには「選択肢から選ぶ型にする…」「選択肢を編集…」「値の型に戻す」を表示しない
    - 「読み直す」（`uiRefresh`）で`layouts`も読み込み直す。`pages.layouts.dir`がないサイトでは、`layout`の列はほかのキーと同じ扱いになる
- **ファイルの場所の編集**: `inputPath`のセルは、どのページでも編集できる。編集欄には現在の`inputPath`（`dir.input`からの相対パス。仮想ページは空）が入り、Enterで`movePath`を送る。確認のダイアログは表示せず（結果は表とgitの差分で確かめられる）、現在と同じ値なら何も送らない。編集に成功したら、`url`の移動と同じく一覧を読み込み直して、移動したページに移る。仮想ページのセルにパスを入力すると、`materialize`を送る（空のままなら何も送らない）
- **`order`の編集**: `meta:order`の列は、どのページにも`order`がなくても表示され、並べ替えができない（列のメニューの昇順・降順は選べない）。値は、ほかのメタのキーと同じように編集する
  - `order`（§6の解釈による数）を変える編集のあと、コアは計画を読み込み直さずに並びを更新する（並びは、メタの`order`とURLだけで決まる）
  - 画面は、並びの指定がないとき（`sort`が`null`）に限り、編集した行のURLを`locate`に渡して一覧を読み込み直す。行が一覧の別のページに移ったときは、そのページを開き、フォーカスを同じ行の同じ列に残す。その行が`q`の絞り込みに一致しなくなったときは、一覧のページを移動せず、「このページには表示されていません」と付け加える。`sort`がある間は、`order`を変えても行は移動しない
- **ページの追加・仮想化・削除の操作**: ファイルやページがなくなる操作は、ダイアログで確認してから送る。ダイアログは、削除されるファイルの名前（ページのファイルと、あればsidecar。`dir.input`からの相対パス）と、ページの本文も一緒に失われることを表示し、最初のフォーカスを「キャンセル」に置く。`git`の状態（未コミットかどうか）は調べない。ダイアログは、先に要求した編集が終わってから開き、その時点の行のハッシュを`expect`として保持する（ダイアログに表示したファイルを削除するため。開いている間に変わったファイルは`conflict`になる）
  - `inputPath`のセルを空にして確定すると（空白だけも空とみなす）、ファイルを削除することになるので、「仮想化」「削除」「キャンセル」の選択を求める。「仮想化」は`virtualize`、「削除」は`deletePage`を送る。`pages.overrides`のないサイトでは「仮想化」を押せないようにし、その理由を表示する
  - `virtual`のセルは編集できるチェックボックスである（真偽値の列と同じく、クリック・`Space`・`Enter`で反転する）。ファイルのあるページでチェックを入れると、「仮想化」「キャンセル」の選択を求めて`virtualize`を送る（`pages.overrides`のないサイトでは、確認を求めずにその理由を表示する）。仮想ページでチェックを外すと、`path`が`null`の`materialize`を送る（ファイルを追加するだけなので確認を求めない。場所を選ぶなら`inputPath`に書く）。チェックボックスを続けて2回押したときは、1つ目の操作でページがすでにその状態になっているので、2つ目の操作を送らない
  - `url`のセルを空にして確定すると（空白だけも空とみなす）、URLのないページは存在しないので、「削除」「キャンセル」の選択を求めて`deletePage`を送る（仮想ページも同じ）
  - ヘッダーの「ページの追加」は、URLと`inputPath`の欄のあるダイアログを開く。どちらか1つは必要である。`inputPath`があれば`create`を送る（URLの欄が空なら`url`は`null`）。`inputPath`が空なら、ファイルのない仮想ページになるので「仮想ページとして追加しますか」と確認を求めてから、`path`が`null`の`create`を送る（何も削除しないので、このダイアログの最初のフォーカスは追加のボタンに置く。`pages.overrides`のないサイトでは、確認を求めずにその理由を表示する）。ファイルを作成する要求がコアに拒否されたとき（作成先にすでに何かある、URLが位置と合わないなど）は、その理由を表示する
  - 成功したら、画面は一覧をファイルから読み込み直す（ページの並び順が変わるため）。追加・仮想化・実体化したページに移り、そのページが一覧の表示中のページにないとき（一覧の別のページにある、検索に一致しない）は、その旨を付け加える
- **ヘッダーのgitの表示**: ヘッダーに`GET /api/git`の`branch @ sha`を表示する（detached HEADはshaだけ。`null`のときは何も表示しない。読み上げ用の名前は付ける）。取得するのは、最初に一覧を読み込むときと、一覧をファイルから読み込み直すたび（「読み直す」・画面に戻ったとき・移動のあと）である。レスポンスを取得できなかったときと、取得を中止したとき（次の一覧を要求したとき）は、次に一覧を読み込むときに再び取得する。取得できなくても、一覧の読み込みは失敗として扱わない
- **定義元のラベルと凡例**: メタのセルは、値の定義元（§14.2の「書き込み先（定義元）」）がsidecarか`pages.overrides`のとき、セルの下端に小さな文字で「sidecar」「overrides」と表示する（定義元がページのファイルのときは、最も多いので表示しない）
  - 全行を同じ高さにして（ラベルのない行も1行分を確保する）、行の高さがスクロールで変わらないようにする。セルの`title`は「<定義元のファイルの名前>に書いてある値」と表示する（`pages.overrides`は設定の実際のファイル名）
  - 表の下のフッター（`<footer>`）に、凡例の`<p>`を1つ置く。凡例に閉じるボタンはない。フッターには、凡例の右に「既定に戻す」のボタンもある（後述の「列の既定」）。凡例の行は`git`の結果によって表示されたり消えたりするので、表の行が動かないよう、表の上ではなく下に置く。凡例の領域（`<section>`）に、読み上げ用の名前（画面の言語で「印の意味」）を付ける。`<footer>`には名前を付けず、ボタンはその領域の外に置く
  - 凡例には、ラベルの意味を表示する: ラベルなし＝ページのファイル、sidecar＝ページの隣の`.json`、overrides＝`pages.overrides`のファイルの名前（この項目は`pages.overrides`を設定したときだけ）。`git`の結果を取得できたときは、HEAD（`branch @ sha`。ヘッダーの`GET /api/git`で取得できなかったときは、`HEAD`とだけ表示する）との差を示すマークの意味（変更・追加・削除。クリックか`Alt+Backspace`で戻せること）も表示する
  - `overridesFile`は、設定ファイルのディレクトリの外にあるファイルなら、ファイルの名前だけにする
  - セルの左端に定義元のマーク（線）は置かず、定義元はラベルで示す。左の余白は、差分の罫線を表示するために、全セルで24pxにする
- **HEADとの差分の表示と復元**: セルの左端に、HEADと異なる値のマークを5pxの罫線で表示する。種類は3つで、色で区別する: 変更は青、追加は緑、削除は赤（VS Codeの`editorGutter.modifiedBackground`・`addedBackground`・`deletedBackground`の慣例）。罫線は、通常・読み取り専用・フォーカス中の3つの背景（ライトとダーク）に対して3:1以上のコントラストにする。種類の名前は、`title`と`aria-description`の文字でも伝える
  - 罫線の部分は24pxのボタン（WCAG 2.2の2.5.8）で、マウスでだけ使う（`tabindex="-1"`）。キーボードでは、フォーカスのあるセルで`Alt+Backspace`を押すか、列のメニューの「HEAD の値に戻す」で戻す。`revertible`が偽のセルは、罫線だけを表示し、ボタンにしない
  - ボタンかキーを押すと、「今の値 → HEAD の値」と、戻すと書き込むファイル（`writes`）を示す確認のダイアログを表示し、確認されてから`POST /api/revert`を送る。送る`head`と`expect`は、ダイアログを表示した時点（その前の編集が済んだ時点）の値で、確認のボタンを押した時点の値ではない（表示した値と異なる値を書き込まないため）
  - 戻したあとも一覧は読み込み直さず、レスポンスのページの1行を差し替え、そのページの差分を取得し直す
  - HEADにだけあって現在はどのページにもないキーは、`columns`で列として追加し、赤い罫線の空のセルから戻せる。こうして追加する列は、現在の表示範囲のページから削除されたキーの列だけである。そのため、ページ送りや検索で表示範囲が変わると、列が表示されたり消えたりする（全ページのHEADを調べることを避け、10万ページでも速く表示するためである）
  - 差分を取得するのは、一覧を読み込むたび（最初・「読み直す」・移動のあと）の表示範囲のURLと、編集や復元のあとのそのページである。取得できなくても、一覧の読み込みは失敗として扱わない。`git`の結果を取得できないときは、罫線も凡例の差の項目も表示しない
- **画面の言語**: `global.locale`が`ja`か`en`ならその言語を使う。`auto`（既定）は、ブラウザの第一言語（`navigator.languages`の先頭）が`ja`なら日本語、そうでなければ英語とする。画面から言語を切り替えると保存する
  - 画面は設定を読み込んでから最初の描画をする（言語を変えて再描画しない）。読み込めなかったとき（3秒以内にレスポンスがない、またはエラーのとき）は、それ以上待たずに既定値で描画し、設定を読み込めなかったことを画面に表示する。その後の変更からは保存できる
  - 翻訳するのは画面の文言（ボタン、ラベル、状態、エラーの説明）で、サーバーとコアの文言（エラーの`message`、警告、編集できない理由）と、列・キーの名前は翻訳せず、そのまま表示する。ただし`ui.keys`に`label`があれば、それを表示する（後述の「列の名前と説明」）
- **列の既定**（`ui.defaultKeyOrder`・`ui.defaultFixedKeys`。§3）: 列の並びと固定の既定を、リポジトリに置く。どちらも列の識別子（`url`・`virtual`・`inputPath`・`outputPath`・`parent`・`depth`・`meta:<key>`。ページの位置を決めるキーは`meta:order`。画面の設定の`columns.order`・`columns.pinned`と同じ形式）の配列で、メタのキーが固定の列と同名のときも`meta:`で区別する。`ui`を読み込むのは`kamado ui`だけで、起動時に1回だけ読み込む（変えたら起動し直す）
  - 意味は`columns.order`・`columns.pinned`と同じ。`defaultKeyOrder`にない列は、既定の並びで後ろに追加する。`defaultFixedKeys`の列は、並びにかかわらず先頭に、書いた順で固定する。`defaultFixedKeys: []`は固定なしで、書かないときは`url`だけを固定する。`defaultKeyOrder: []`は書かないのと同じ
  - 優先順位は項目ごと（`order`と`pinned`は別々）に、個人が保存した`columns.order`（`columns.pinned`）、設定ファイルの既定、組み込みの既定の順とする。変えるたびに`pinned`と`widths`を保存するので、幅を1回変えた人には、その時点の固定も保存される。以後`defaultFixedKeys`を変えても、その人には適用されない（`order`は、列を一度でも並べ替えたあとだけ保存するので、並べ替えていない人には`defaultKeyOrder`が引き続き適用される）
  - 現在のサイトにない列は、表示しないが、保存するときに削除しない（既定に書いた列も同じ。あとでそのキーのあるページができたとき、既定どおりに表示される）。保存する列のリストは、ほかの保存と同じく合計48 KiBに収める（収まらないときは、最も長いリストの末尾から削除する。前述の「画面の設定の保存」）。このため、極端に長いキーを大量に既定へ書くと、保存したときに末尾の列が失われる（設定の読み込みでは、これを検査しない。数十列・数百バイトのサイトでは起きない）
  - 検証は設定の読み込みで行う。次の場合は、未知のキーと同じく設定エラーとする（パスは`ui.defaultKeyOrder[<i>]`の形式）: 配列でない・要素が文字列でない・列の識別子でない（`meta:`のあとが空の場合を含む）・識別子が256文字（UTF-16のコードユニット。`meta:`を含む）を超える・重複がある・500件を超える。現在のサイトにない`meta:<key>`はエラーにしない
  - 画面への受け渡し: サーバーは、起動時に読み込んだ値を、画面のHTML（`index.html`）を返すときに`<meta name="kamado-column-defaults">`の属性として埋め込む（`{ "order"?, "pinned"? }`のJSONを、属性の値としてエスケープする）。画面は、この値を設定（`GET /api/settings`）とは別にページから読み取るので、設定を読み込めなかったとき（前述の「画面の言語」）も、設定ファイルの既定で描画する。`GET`・`PUT /api/settings`の形式と、`ui-settings.json`の形式・バージョンは変えない
  - 既定に戻す: 表の下のフッター（凡例の右）にボタンを置く。押すと確認のダイアログを開き、確定すると、`PUT /api/settings`に`{ "project": { "columns": null, "sort": null, "kinds": null, "pageSize": 500 } }`を1回送る。続けて画面を、何も設定していないときの表示（設定ファイルの既定があればその表示）に戻し、1ページ目から読み込み直す
    - ダイアログには、削除される設定（列の並び・固定・幅、行の並べ替え、1画面の行数、選択肢から選ぶ列）、ページと言語は変わらないこと、元に戻せないことを表示する。最初のフォーカスは「キャンセル」に置く
    - 画面に表示される結果は、`kamado ui-settings reset`を実行したときと同じである（言語は変わらない）。ただし、`reset`コマンドはこのプロジェクトの項目そのものを削除するのに対し、ボタンは`pageSize`に既定の値を書き込むので、`updatedAt`と`pageSize: 500`だけの項目が残る
- **列の名前と説明**（`ui.keys`。§3）: メタのキーの列に、名前（`label`）と説明（`description`）を付ける
  - チームで共有してリポジトリに置くのは、名前と説明と、列の既定の並び・固定（前述の「列の既定」）である。並び・固定・幅・選択肢の種類を個人が変えた結果は、個人の画面の設定（前述の「画面の設定の保存」）に置く
  - `label`と`description`を読み込むのは`kamado ui`だけで、`newKeyOrigin`は、書き込みをする`kamado ui`と`kamado sync`が読み込む。ビルドと開発サーバーはどちらも読み込まない。設定ファイルは`kamado ui`の起動時に1回だけ読み込むので、`ui.keys`を変えたら起動し直す（「読み直す」が読み込み直すのはページで、設定ではない）
  - 画面の文言の辞書（前述の「画面の言語」）とは別の仕組みで、`ui.keys`の文は辞書に含めない（言語の決定方法だけを共有する）
  - `label`と`description`は、文字列（どの言語でも同じ）か、言語をキーにした、文字列だけのオブジェクトとする。言語名は検査しない。画面が参照するのは画面の言語（`en`・`ja`）と`en`だけで、それ以外の言語名で書いた文は表示されない。訳は「画面の言語 → `en`」の順に探し、どちらもなければ、`label`はキーの名前を表示し（`ui.keys`がないときと同じ表示）、`description`は表示しない。`null`と空の文字列は、書かないのと同じ（空の見出しにしない）。空のキー名は設定エラーとする
  - `newKeyOrigin`は`"inFile"`（既定）か`"overrides"`とする。`null`は書かないのと同じ（`label`・`description`と同じ）で、それ以外の値は設定エラーとする。`outputPathField`のキーは、キーとして`set`できない（§14.2）ので、`newKeyOrigin`を書いても効果がない。`"overrides"`のキーが1つでもあるのに`pages.overrides`が設定されていなければ、設定エラーとする（書き込み先がないまま、書き込むときに初めて拒否されるのを避けるため）。意味は§14.2「書き込み先（定義元）」のとおり、実在のページにそのキーがまだないときの書き込み先だけを決める（すでにあるキーの書き込み先、削除時の対象ファイル、仮想ページは変わらない）
  - 適用されるのはメタのキーの列だけで、固定の列（`url`・`inputPath`・`virtual`など）には適用されない。メタに`url`のようなキーがあるとき、`ui.keys`の`url`は、そのキーの列（`meta:url`）に適用される
  - 表示する場所: 列の見出しには`label`を表示する（`label`がなければキーの名前のまま）。`label`があるときのキーの名前と`description`は、列の見出しのホバー（`title`）と列メニューの先頭に、1行ずつ文字として表示する。固定の列と同じ名前のキーは、`url (meta)`のように区別を付けて表示する。メニューを読み上げで使う人のために、メニューの説明（`aria-describedby`）にも指定する。メニューの名前・選択肢のダイアログ・保存と失敗のメッセージが列を指すときも、`label`を使う
  - 変わるのは表示する名前だけで、内容は変わらない: 編集（`set`・`delete`）・検索・並べ替え・列の設定の識別子には、`label`があってもキー（`meta:<key>`）を使う。どのページにもないキーの列は、`ui.keys`に書いても追加しない（列は、ページにあるキーから決まる）
  - `label`・`description`は設定ファイルの値で、文字として表示する（HTMLやMarkdownとしては扱わない）
  - 言語に応じて文を選択するルールは画面だけに実装し、コアは書かれたとおりに返す。これらを読み込むプログラム（列の名前を出力するCLIなど）をほかに追加するときは、同じルールで選択する
- ブラウザに絶対パスを渡さない。ホームディレクトリやプロジェクトのフォルダ名を、画面に渡さないためである。`inputPath`は`dir.input`から、`outputPath`は`dir.output`からの相対パス（`/`区切り）にし、メッセージと警告の中の設定ファイルのディレクトリ・`dir.input`・`dir.output`は`<root>`・`<input>`・`<output>`に置き換える（ディレクトリの名前が、より長い名前の先頭に一致するだけのときは置き換えない）。`dir.input`の外にあるファイルは、名前だけにする。メタの`reason`にも同じ置き換えを適用する。この3つのディレクトリの外のパスは置き換えない（コアの文言には含まれない）
- 画面は`packages/kamado/client`のReactで、パッケージのビルドで`dist/ui`にまとめる（実行時の依存は増えない）。表はARIAのgridで、1画面に最大5,000行をDOMに置き、画面の外の行は`content-visibility: auto`で描画を省く。画面のボタンはHTMLのInvoker Commands API（`commandfor`・`command`）に依存するので、Chrome 135以降、Firefox 144以降、Safari 26.2以降が必要である（対応していないブラウザではボタンが動作しない）

## 15. sitemap

`sitemap.output`にXMLを出力する。対象は`include`のglob（出力ディレクトリ基準、既定`**/*.html`）から`exclude`を除いたファイルとする。仮想ページ（`pages.overrides`）も含める。`output`は出力ディレクトリの中でなければならない。差分ビルドや`targets`を指定したビルドでも、計画の全ページから毎回出力する。

`index.html`は末尾スラッシュのURLにする。URLの起点は`site.baseURL`（`https://example.com/sub/`のように完全なURL）で、なければ`https://<site.host>`とする。どちらもなければ設定エラーとする。URLに空白や日本語があれば`%XX`に符号化する。

`lastmod`は、`"manifest"`なら`pages.overrides`の値、`"mtime"`なら入力ファイルの更新時刻を使い（仮想ページには出力しない）、`"none"`なら出力しない。

1ファイルに含められるURLは5万件までなので、超えるときは`sitemap-1.xml`、`sitemap-2.xml`、…（`output`のファイル名に`-番号`を付けたもの）に分割し、`output`はそれらを並べたインデックス（`sitemapindex`）にする。分割の基準は件数だけで、1ファイル50MB（非圧縮）の上限は検査しない（`lastmod`などを付けて1件が1KBを超えると、上限を超えうる）。

**古いファイルは削除しない**（§5）ので、ページ数が減って分割がなくなった、または分割数が減ったときは、前のビルドの`sitemap-N.xml`が出力に残る。配信の前の削除は、`build.report`を使うpostbuildで行う。

## 16. 並列モデルと純粋性

- Rustのスレッドプールが、パース・DOM・整形・圧縮・画像・I/Oを処理する。JSXのレンダリングは`worker_threads`が並列に実行する（`--jobs`で数を指定）。
- コンポーネントは純粋関数とする（§7.2）。モジュールの変数にページをまたいで状態を蓄積しない。`ctx.emit`のようなページ間の集計APIは提供しない。集計には`build.report`を使う。レンダリングに依存しない、ページの一覧と階層は、§14.1の方法で取得する。

## 17. 論点と決定

| #   | 論点                                                          | 決定                                                                                                                                                                                                                              |
| --- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q2  | `html.rules`の`pages`は出力URLか入力パスか                    | 出力URL（`/a/b/`や`/a/b.html`）。ユーザーが目にするのはURL                                                                                                                                                                        |
| Q3  | `HTML`ページ（`.html`）でのJSX                                | 不可。`.html`はHTMLとしてのみ扱い、レイアウトだけがJSX                                                                                                                                                                            |
| Q4  | `pages.files`の既定に`.md`を含めるか                          | 含めない（v2にもない）                                                                                                                                                                                                            |
| Q5  | `Html`型の実体（文字列のラッパークラス / ブランド型の文字列） | 文字列のラッパークラス（ランタイムの`Markup`）。`html()`の戻り値の型は`HtmlChild`（§7.2）                                                                                                                                         |
| Q6  | `kamado/jsx`を公開するか                                      | `./jsx`としてexportする。ユーザー向けは`html` / `HtmlChild` / `styleOf`、ページpropsの型（`PageProps`等）と`basePathOf`、`<html static>`の型。コンパイル後のJSが使う`Markup` `el` `k` `c` `a` `render`などは内部APIで、変更しうる |

Q1は欠番である（内容は記録に残っていない）。

| #   | 論点                                                           | 決定                                                                                          |
| --- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Q7  | アドオンをプラットフォーム別のパッケージに分けるか、同梱するか | 同梱する（§18）。ロックファイルを共有する環境の違いに依存しないことと、公開の単純さを優先した |

## 18. 配布

v3は`kamado`と、lintルールの`@kamado-io/oxlint`（§7.2。JavaScriptだけで、ネイティブのコードを含まない）の2パッケージで公開する（v2は`v2`ブランチで保守していて、公開済みのv2はnpmに残る）。

バージョンは`lerna.json`を基準とし、Cargo（`Cargo.toml`の`[workspace.package]`と`Cargo.lock`）のバージョンは、公開のワークフローが揃える。Release PRはCargoのバージョンを変えないので、アドオンをビルドする前に`scripts/sync-cargo-version.mjs`を実行する（コミットしない。アドオンの`version()`は公開したバージョンを返す）。

リリースはRelease PR（`release-automation`）のマージで始まる。公開のパイプラインは`.github/workflows/publish.yml`である。

アドオンは、`kamado`に全プラットフォーム分を同梱する（プラットフォーム別のパッケージには分けない）。Rustのコアは、プラットフォームごとにビルドした共有ライブラリ（N-APIのアドオン、`kd_napi`。`libkd_napi.dylib`/`libkd_napi.so`）で、`kamado`の中に`native/<os>-<arch>/kd_napi.node`として置き、実行時に`process.platform`と`process.arch`で選択する。

- 対象のプラットフォームは、macOS（arm64/x64）とLinux（x64/arm64、glibc）である。WSL2はLinuxとして扱う。Windowsのネイティブとmuslは対象外とする（§2 #24）。日常のCI（`.github/workflows/rust.yml`）で確認しているプラットフォームは、Linux x64、Linux arm64、macOS arm64である。macOS arm64は、毎晩の実行とRelease PRでだけ確認する。macOS x64は公開のワークフロー（`publish.yml`）の実機（`macos-15-intel`）で、公開の前に読み込みを確認する。
- 読み込む場所は、環境変数`KAMADO_NATIVE_ADDON`で指定したファイル（開発用）、同梱した`native/<os>-<arch>/kd_napi.node`、`target/release`、`target/debug`の順である（`packages/kamado/src/native.ts`）。
- 公開（`publish.yml`）は、`main`へのpush（Release PRのマージ）で始まり、次の順に進む。
  1. OSごとにビルドし、読み込みを確認する（Cargoのバージョンはビルドの前に揃える）。
  2. 1つのジョブで同梱し、`yarn pack`を実行する。
  3. 生成したtarballを5つの実機（前述の4つとUbuntu 24.04）で展開し、読み込めることを確認する（`scripts/check-package-addon.mjs`）。
  4. `release-automation publish`を実行する。
- `release-automation publish`は、Release PRを検証して、マージコミットにタグを付ける（Publish App）。タグは、ビルドと確認が成功したあとに作成される。続けて、公開コマンド（`scripts/publish-tarballs.mjs`）が、確認したtarballそのものを`npm publish`する（OIDC Trusted Publishing、provenance）。そのあとで、レジストリのバージョンとdist-tagを確認し、`main`を`dev`に反映する。dist-tagは`release-automation`が決定する（`.github/release-lines.json`の`distTag`）。
- 手動で起動（`workflow_dispatch`）すると、公開の手前までの予行になる。
- npmの信頼設定とprovenanceは、`kamado`と`@kamado-io/oxlint`のそれぞれに必要である。
- `@kamado-io/oxlint`は、同じワークフローで`kamado`より先に、同じバージョン・同じdist-tagで公開する。`kamado`はoxlintに依存しないので、2つ目のpublishが失敗しても、公開済みになるのは、どのパッケージからも依存されていない`@kamado-io/oxlint`だけである。tarballを展開して読み込めることも確認する。
- npmのTrusted Publishingは、まだnpmにないパッケージには設定できないので、最初のバージョンだけは手動で公開する（手順は`docs/v3/development.md`）。それまでは`release-automation publish`が、何も公開しないうちに失敗する。
- どちらのpublishも、そのバージョンがすでにnpmにあればスキップする。失敗したあとの再実行が、先に公開したバージョンのために失敗しないようにするためである。レジストリへの問い合わせでは、200と404だけを有効なレスポンスとして扱い、それ以外は失敗にする。
- Linuxのアドオンはglibc 2.35の環境（`ubuntu-22.04`）でビルドする。バイナリはビルドした環境のglibcに依存するので、新しい環境でビルドすると、Ubuntu 22.04のWSL2などで読み込めない。macOSは`MACOSX_DEPLOYMENT_TARGET=13.5`（Node 24の下限）でビルドする。

**分けない理由**: 実際のプロジェクトでは、macOSやWSL2などの異なる環境の人が同じ`package.json`とロックファイルを共有する。プラットフォーム別のパッケージを`optionalDependencies`で参照する方式（esbuildなど）では、あるプラットフォームで作成したロックファイルが、別のプラットフォームでの解決に失敗することがある。同梱なら、全員が同じ1つのパッケージを取得するだけで、ロックファイルに環境による差が生じない。バイナリは1プラットフォームあたり約2.8 MBで、合計で約11 MBである。分けるとパッケージが5つになり、信頼設定と公開の順序、途中で失敗したときの部分的な公開への対処も必要になる。

サイズが問題になる（対象のプラットフォームが増える、バイナリが大きくなる）ときは、分割を再検討する。移行しても、利用者から見た使い方（`kamado`の`import`やCLI）は変わらない。
