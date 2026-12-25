# kamado v2 → v3移行手順

この文書は、AIが上から順に実行できる手順書である。各ステップには「やること」と「確認すること」を書いている。仕様の根拠は`docs/v3/RFC.md`にある（破壊的変更の一覧は§2）。

v3はこのリポジトリの`packages/kamado`である（npm名は`kamado`、binは`kamado`、JSXのランタイムは`kamado/jsx`）。alphaの開発中で、プレリリースをdist-tag `latest`で公開する（`docs/v3/RFC.md` §18）。ただし`3.0.0-alpha.8`までは`alpha`で公開したので、それより新しいバージョンが公開されるまでは`kamado@alpha`を指定する。v2は正式版を公開しないままv3に移り、サポートの対象ではない。コードはロックした`v2`ブランチに残してある。公開済みのv2（`kamado@2.0.0-alpha.17`など）はnpmに残っている。`@kamado-io/*`の5つのパッケージ（page/script/style/pug/jsxのコンパイラ）はv3にはなく、機能は`kamado`に組み込まれている（RFC §2の #3、#22）。同じスコープには、`kamado/jsx`向けのoxlintのルール`@kamado-io/oxlint`を新たに追加した（`packages/@kamado-io/oxlint`）。

v3は、出力（HTML）がv2とバイト単位で一致することを目標にしている。移行の合格条件は「同じ入力から作ったv2とv3の出力ディレクトリを比べて差がない（差があるなら§11の意図した差だけ）」ことである。

## 0. 進め方

1. v2のままビルドして、基準の出力を残す（§1）。
2. v3の設定とソースを用意する（§2〜§9）。ソースはコピーして直し、v2のツリーは変更しない。
3. v3でビルドして、基準と比べる（§10）。差があれば§11の表で意図した差かどうかを確かめ、違えば原因を直す。
4. 開発サーバーと差分ビルドを確かめる（§10）。

迷ったら、まず出力の差を見る。ソースを見て推測するより、差のある1ページの内容を絞り込んで原因を探すほうが速く確実である。

## 1. 基準の出力を作る

```sh
# v2のプロジェクトで
yarn kamado build --force
cp -R <output dir> /tmp/baseline-v2   # 出力ディレクトリの全体を保存
```

- 確認: 出力ディレクトリのファイル数を控える。
- 出力をリポジトリにコミットしているなら、コミット済みの出力も基準になる。`/tmp/baseline-v2`とは別のディレクトリに取り出す（`<ブランチ>:<output dir>`と書くと、`<output dir>/`を付けずに取り出せる）。

  ```sh
  mkdir -p /tmp/baseline-v2-committed
  git archive <ブランチ>:<output dir> | tar -x -C /tmp/baseline-v2-committed
  ```

  公開中の出力が古いバージョンのv2でビルドされているときは、現在のv2でビルドし直した出力（`/tmp/baseline-v2`）と、コミット済みの出力の両方と比べる。v2のバージョンの違いで出力が変わっていることがある。

- v3の整形には幅の設定がない。`html.format.printWidth`は廃止したので、書くと設定エラーになる。長い行も折り返さず、改行するのは強制改行のときだけである。v2が幅100000で整形していた出力（`.html`の既定）とは、100000桁を超える行（巨大な`data:` URIを含む属性など）を除いてバイト単位で一致する。v2のprettierの設定は、入力の種類によって異なる（`.pug`/`.tsx`は幅90など）。幅90で折り返された出力とは、長い行の折り返しの位置が一致しない（意味は同じ）。基準の出力で、属性が1行ずつに折り返されていないかを確かめる。

## 2. 設定ファイル（TS / JS → `kamado.config.jsonc`）

v3の設定はJSONCだけで書く（関数は書けない）。ファイルは`package.json`と同じディレクトリに置く。相対パスは設定ファイルのディレクトリを基準にする。

| v2                                                            | v3                                                                                                       |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `dir: { root, input, output }`                                | `dir: { input, output }`（rootは設定ファイルの場所）。`input`と`output`には異なるディレクトリを指定する  |
| `pkg.production.{host,baseURL,siteName,siteNameEn}`           | `site.{host,baseURL,siteName,siteNameEn}`（未指定なら`package.json`の`production`から読み込む）          |
| `compilers: (def) => [def(createPageCompiler(), {...}), ...]` | `pages` / `styles` / `scripts`の3セクション                                                              |
| `createPageCompiler`の`files` / `ignore`                      | `pages.files` / `pages.ignore`（既定`**/*.{html,tsx}`）                                                  |
| `createPageCompiler`を使わない（CSS / JSだけを出力する）設定  | `"pages": { "files": [] }`（ページなし。何にも一致しないglobを書かない。RFC §3.1）                       |
| `layouts: { dir }`                                            | `pages.layouts.dir`                                                                                      |
| `globalData: { dir, data }`                                   | `data: { dir, values }`                                                                                  |
| `outputPathField` / `outputPathConflict`                      | `pages.outputPathField` / `pages.outputPathConflict`                                                     |
| `createScriptCompiler`の`alias` / `minifier`                  | `scripts.alias` / `scripts.minify`                                                                       |
| `createStyleCompiler`の`alias`                                | `styles.alias`                                                                                           |
| `banner`（文字列または関数）                                  | `styles.banner` / `scripts.banner`（文字列。`{{date:YYYY-MM-DD}}` `{{year}}` `{{version}}`。`""`で無効） |
| `devServer: { port, host, open, startPath }`                  | 同じ名前。`allowedHosts`が加わる（§8）                                                                   |
| `devServer.proxy[prefix].pathRewrite: (p) => ...`             | `rewrite: { from: "^/api", to: "" }`（`from`は正規表現）                                                 |
| `onBeforeBuild` / `onAfterBuild`                              | §7                                                                                                       |
| `pageList(fn)`（スプレッドシート由来など）                    | `pages.overrides`（prebuildがJSONに書き出す。§2.1）                                                      |

例:

```jsonc
{
	"$schema": "./node_modules/kamado/schema.json",
	"dir": { "input": "src", "output": "htdocs" },
	"pages": {
		"ignore": ["_libs/**"],
		"layouts": { "dir": "src/_libs/layouts" },
		"alias": { "@": "./src/_libs" },
	},
	"data": { "dir": "src/_libs/data" },
	"html": { "format": { "useTabs": false } },
	"scripts": { "alias": { "@": "./src/js" } },
	"styles": { "alias": { "@": "./src/css" } },
}
```

未知のキーはエラーになる。エラーメッセージのパス（`pages.files`など）を見て直す。

### 2.1 `pageList`と関連する設定

`pageList()`でページ一覧を返し、`transformBreadcrumbItem`/`filterNavigationNode`で加工する構成は、次のように置き換える。

- 一覧はprebuildでJSONにする（`pages.overrides`、RFC §6）。
  - `url`はページのURLと同じ形式にする（`/a/index.html`ではなく`/a/`、ファイルは`/a.html`）。形式が違うと設定エラーになる。
  - `meta`には一覧に値があるキーだけを書く。`null`を書くと、ページ自身のfront matterにある同じキーの値が使われなくなる（v2は一覧のメタをナビゲーション用にだけ使い、ページ自身の変数はfront matterから取得した）。
  - 並び順はメタの`order`で決まる（RFC §6）。`pages.overrides`の項目の順は並び順に影響しない。v2の`pageList()`の戻り値の順を保つには、戻り値での位置を負の数で`meta.order`に書く（`-n`〜`-1`。`order`を書かないページは0なので、書いたページがその前に並ぶ）。並べ替えの対象は同じ階層のページだけなので、別のディレクトリのページの`order`は、同じ階層での相対的な順序に影響しない。
  - `pageList`にディレクトリ自身が載っていない（`index`のページがない）ときは、そのディレクトリの`order`を0とみなして同じ階層のページと並べるので、位置がv2と変わることがある。位置を合わせるには、ディレクトリを仮想ページ（入力ファイルのないページ）にして`order`を書く。
  - 既存のサイトがfront matterなどで`order`を独自の意味に使っているときは、その値でナビゲーションと`pages`の並び順が変わる（`order`は予約キーになった）。
- 一覧にないページ: v2は一覧に載らないページを`nav()`と`breadcrumbs`に出力しなかった。v3は常にすべてのページを索引に入れる。ナビゲーションから隠すなら、そのページに`{ "url": "/x/", "meta": { "navHidden": true } }`を書く。ページのタイトル（`<title>`とパンくず）は、v3ではページ自身のfront matterの値になる（v2は一覧になければサイト名）。
- `transformBreadcrumbItem`の処理はコンポーネントに書く（`link.href`を`link.meta.realHref ?? link.href`に置き換える）。`filterNavigationNode`の代わりに、`nav()`の結果を再帰的に絞り込むヘルパーを書く（子から先に絞り込み、`keep(node)`が偽なら除く）。
- HTMLを変換していた処理は、次の設定に置き換える。
  - `<!-- @include(...) -->`のコメントを出力するtransform: `html.includes`の`includeComment`（`root`は`/`で始まるパスの基準ディレクトリ）。
  - BurgerEditorの`importBlock`: `burgerEditorImport`（`root`は入力ディレクトリ）。
  - `data-bgi-ver`を削除する正規表現: `html.rules`の`removeAttr`。
  - `©`などを実体参照にするtransform: `html.entities`。
  - 全ページから要素を削除していた`manipulateDOM`: `html.rules`の`remove`。
- 別のコンパイラ設定が同じファイルを別のtransformで処理していたとき（サブサイトだけ`manipulateDOM`とincludeを外していた、など）は、`html.overrides`の`pages`にURLのglobを書いて、`includes`/`rules`を`[]`にする。
  - `includes`を`[]`にしたページ（`includeComment`のない`includes`にしたページも同じ）では、`<!-- @include(…) -->`は展開されず、コメントのまま出力に残る。`kamado build`は、パスごとに1件、最初のページと残りのページ数を警告する。
  - そのページでも別のディレクトリから展開するときは、`html.overrides`の中に、別の`root`の`includeComment`を書く。下の例では、`/sub/`以下のページの`@include(/header.html)`が`sub-inc/header.html`になる。`/`で始まるパスは`root`が基準で、相対パスの`root`は設定ファイルのあるディレクトリが基準である。
  - `html.overrides`の`includes`は`html.includes`全体を置き換える。そのページで使い続ける取り込み（`burgerEditorImport`など）も、同じ配列に書く。

  ```jsonc
  "html": {
  	"includes": [{ "preset": "includeComment", "root": "inc" }],
  	"overrides": [
  		{ "pages": ["/sub/**"], "includes": [{ "preset": "includeComment", "root": "sub-inc" }] }
  	]
  }
  ```

- ビルド出力を`include`していたPug（出力の`header.html`を別のPugが読み込む）は、v3では出力の順序に依存させず、元のコンポーネントを直接呼び出す。

次に、`pageList`を`pages.overrides`に書き出すprebuildの例を示す。v2の`pageList(pageAssetFiles, config)`の本体を`scripts/page-list.mjs`に移し（引数と戻り値の形式はv2のまま。`kamado-v2`には依存させない）、`"prebuild"`が呼び出す`scripts/prebuild.mjs`でその結果をJSONにする。`pageList`に渡す一覧は、入力ディレクトリのページファイルから作り、`url`はv2の`pageAssetFiles`と同じ形式にする。`pageList`が`fileSlug`などほかのフィールドや`config`の値を参照するなら、同じように足して渡す。v2の`date`は読み込んだ時刻（`new Date()`）なので、`lastmod`にはコピーしない。

```js
// scripts/prebuild.mjs
import { readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { pageList } from './page-list.mjs';

const input = 'src';
const ignore = ['_libs/**']; // pages.ignoreと同じ

// ページのURL（RFC §6）。`index.html`は`/dir/`、それ以外は拡張子`.html`付き
// （`pages.outputExtension`が既定のとき。`""`なら`.html`を付けない）
const urlOf = (file) =>
	`/${file.replace(/\.(?:html|tsx)$/, '.html').replace(/(?<=\/|^)index\.html$/, '')}`;

// v2の`pageAssetFiles`にあたる、入力ディレクトリのページファイルの一覧
const files = readdirSync(input, { recursive: true, withFileTypes: true })
	.filter((entry) => entry.isFile())
	.map((entry) =>
		path
			.relative(input, path.join(entry.parentPath, entry.name))
			.split(path.sep)
			.join('/'),
	)
	.filter(
		(file) =>
			/\.(?:html|tsx)$/.test(file) &&
			!ignore.some((glob) => path.matchesGlob(file, glob)),
	)
	.toSorted()
	.map((file) => ({ inputPath: path.join(input, file), url: urlOf(file) }));
const existing = new Set(files.map((file) => file.url));

const pages = (await pageList(files, { dir: { input, output: 'htdocs' } })).map(
	({ url, metaData }) => {
		// `/a/index.html`の形式のURLは、v3では`/a/`
		const normalized = url.replace(/(?<=\/)index\.html$/, '');
		// `null`を書くと、ページ自身のfront matterにある同じキーの値が使われなくなるので、一覧に値があるキーだけを書く
		const meta = Object.fromEntries(
			Object.entries(metaData ?? {}).filter(([, value]) => value != null && value !== ''),
		);
		return {
			url: normalized,
			// 入力ファイルがないURLは仮想ページ
			...(existing.has(normalized) ? {} : { virtual: true }),
			...(Object.keys(meta).length > 0 ? { meta } : {}),
		};
	},
);

writeFileSync(
	'pages.overrides.json',
	`${JSON.stringify({ version: 1, pages }, null, '\t')}\n`,
);
```

`package.json`に`"prebuild": "node scripts/prebuild.mjs"`、`kamado.config.jsonc`に`"pages": { "overrides": "pages.overrides.json" }`を書く。`pageList`が`/`、`/a/index.html`、`/a/b.html`、`/ext/`を返し、`/ext/`の入力ファイルがないなら、次のJSONが書き出される。このとき、`kamado build`は`1 virtual`と表示する。

```json
{
	"version": 1,
	"pages": [
		{ "url": "/", "meta": { "title": "Home" } },
		{ "url": "/a/", "meta": { "title": "A", "navHidden": true } },
		{ "url": "/a/b.html", "meta": { "title": "B" } },
		{
			"url": "/ext/",
			"virtual": true,
			"meta": { "title": "External", "realHref": "https://example.com/" }
		}
	]
}
```

## 3. ページ: Pug → JSX

v3のページは`.html`（front matter付き）と`.tsx`の2種類である。Pugは廃止した。

### 3.1 ファイルの置き換え

- `foo.pug`は`foo.tsx`にして、同じ場所に置く。出力パスは変わらない（拡張子だけ`.html`になる）。
- `foo.pug`のメタ（Pug内の変数やfront matter）は`export const meta = { ... }`にする。書けるのはリテラルだけで、式や変数は書けない。キー`__proto__`も書けない。オブジェクトリテラルの`__proto__`はプロトタイプを設定するので、ビルドエラーになる。このキーが必要なデータは、sidecar（ページと同名の`.json`）、`pages.overrides`、HTMLのfront matterに書く。
- 同名の`foo.json`（sidecar）はそのまま使える。優先順位は高い順に、`pages.overrides`、sidecar `.json`、ファイル内の`meta`である。
- ページは`export default`でコンポーネントを書く。propsの型（`PageProps`、レイアウトは`LayoutProps`）は`kamado/jsx`からimportする。

```tsx
export const meta = { title: 'About', layout: 'default' };

export default ({ meta }: { meta: { title: string } }) => (
	<main>
		<h1>{meta.title}</h1>
	</main>
);
```

### 3.2 Pugの構文 → JSX

| Pug                               | JSX                                                                                                                            |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `div.card(data-x='1')`            | `<div className="card" data-x="1">`                                                                                            |
| `#id` / `.a.b`                    | `id="..."` / `className="a b"`                                                                                                 |
| `p= text`（エスケープあり）       | `<p>{text}</p>`                                                                                                                |
| `p!= html`（エスケープなし）      | `<p dangerouslySetInnerHTML={{ __html: html }} />`                                                                             |
| `if cond` / `else`                | `{cond ? <A /> : <B />}`、または`{cond && <A />}`                                                                              |
| `each item in items`              | `{items.map((item) => <li>{item}</li>)}`（`key`は不要）                                                                        |
| `case value`と`when` / `default`  | `?:`の入れ子。変換スクリプトは`switch`にする                                                                                   |
| `mixin card(title)`と`+card('x')` | コンポーネント`const Card = ({ title }) => ...`と`<Card title="x" />`                                                          |
| `include ./header`                | `import { Header } from './_libs/Header'`と`<Header />`                                                                        |
| `extends layout`と`block content` | レイアウトのコンポーネント。`meta.layout`に`layouts.dir`のファイル名（拡張子なし）を書く。レイアウトは`content` propを受け取る |
| `:markdown`などのフィルター       | 事前にHTMLにして`.html` / データにする、またはJSで変換して`dangerouslySetInnerHTML`                                            |
| `- const x = ...`（コード）       | コンポーネントの本体のJS                                                                                                       |
| コメント`//-`                     | `{/* ... */}`                                                                                                                  |
| コメント`//`（HTMLに出る）        | `{html('<!-- ... -->')}`（`html`は`kamado/jsx`）                                                                               |
| `doctype html`                    | 書かない（`html.doctype`が出力する）                                                                                           |
| `pretty`オプション                | 書かない（整形は`html.format`）                                                                                                |
| `script.` / `style.`のブロック    | `<script dangerouslySetInnerHTML={{ __html: code }} />`                                                                        |

注意:

- JSXの空白はReactと同じルールで扱う（行頭と行末の空白と改行は除去される。意図した空白は`{' '}`と書く）。Pugとの空白の差は、出力を比較して見つける。
- `<br>`などの空要素は`<br />`と書く。
- HTMLの要素に渡した関数のprops（`onClick`など）は無視される。警告は表示されないので、`@kamado-io/oxlint`で見つける（§3.4の「型検査とlintに通す」）。
- hooks（`useState`など）とContextは使えない。コンポーネントは純粋関数にする（同じpropsから同じ出力を返し、モジュールの変数を書き換えない）。ワーカーが並列にレンダリングするので、純粋関数でないと結果が不定になる。重い計算の結果をページ間で使い回したいときは、モジュールの変数ではなく`kamado/jsx`の`memo(fn)`を使う。モジュールの変数にデータを蓄積しているページは、`kamado build --verify-deps`（新しいワーカーで再レンダリングしてHTMLを比較する）で検出できる。
- `import`できるのは、相対パスと`pages.alias`の別名で指定したTS/TSX/JSONと、npmパッケージ（ESM）である。CSSはimportできない。
- TSは、型を取り除くだけで実行できる（erasableな）構文だけを使える（`enum`/`namespace`/パラメータプロパティは不可。`const`オブジェクトで置き換える）。

### 3.3 ページに渡されるもの

ページには`page`、`meta`、`site`、`data`、`pages`、`nav(options)`、`breadcrumbs`、`titleList(options)`、`formatDate(value, format)`が渡される。レイアウトには、さらに`content`が渡される。v2の`pageList`は`pages`、`filters.date`は`formatDate`、`pkg`は`site`にあたる（`pkg.production.*`の値は`site.*`）。

`titleList`の動作はv2と同じである。トップページをtitlesから除き、`fallback`（既定はsiteName）に`suffix`（既定はsiteName）を区切りなしで続けるので、トップページでは既定で`siteName`が2回並ぶ（`SITESITE`）。v2のサイトでこの重複を避けていたなら、v3でも同じ引数を渡せば同じ`<title>`になる（1回にするなら`suffix: ''`）。

- `nav`の`filter`/`comparator`と、`breadcrumbs`の変換（`transformBreadcrumbItem`）は廃止した。返された配列をJSX側で加工する。
- `breadcrumbs`の起点は、`site.baseURL`のパス部分である（`https://example.com/sub/`なら`/sub/`）。v2は値を変換せずに使って階層を計算したので、フルURLを書くと上位2階層が欠けていた（出力が変わる）。
- YAMLの日付（`date: 2026-01-02`）は文字列のまま渡される（v2はfront matterだけ`Date`）。`formatDate()`に渡せば同じ表示になる。
- front matterのfence（`---`の行）の解釈は、v2（gray-matter）と3つの点で異なる（RFC §4）。
  - fenceの終了行は、`---`のあとが空白かタブだけの行である。`----`や`---foo`の行では閉じない（v2は最初の`\n---`で閉じる）。
  - 終了行がないとエラーになる（v2は残りすべてをYAMLとして解釈し、本文が空になる）。
  - fenceの開始行に言語名（`---yaml`）は書けない。書いた行はfenceとして解釈されない。

### 3.4 変換スクリプトと、変換で見つかった注意点

変換スクリプト（`scripts/pug-to-tsx.mjs`）と、不要な改行を削除するツール（`scripts/prune-jsx-newlines.mjs`）は、npmパッケージ`kamado`に含まれていない。案件ごとに内容を確かめ、直しながら使うツールなので、このリポジトリをcloneして使う。cloneしたリポジトリではNode 26とYarn 4（Voltaかcorepack）が必要である。

```sh
# プロジェクトで、インストール済みのkamadoのバージョンを確かめる（例: 3.0.0-alpha.2）
node -p "require('kamado/package.json').version"

git clone https://github.com/d-zero-dev/kamado.git
cd kamado
git checkout v<バージョン>
yarn install
yarn build
```

- 変換スクリプトは、cloneの`packages/kamado/dist`（`yarn build`が生成する）を読み込む。バージョンによって変換ルールが違うので、この節もcheckoutしたタグの`docs/v3/MIGRATION.md`で読む。
- PugとJavaScriptのパーサー（`pug-lexer`、`pug-parser`、`acorn` 8以上）は、変換するプロジェクトから読み込む。プロジェクトの`node_modules`のコードが実行されるので、信頼できるプロジェクトだけで使う。v2のPugの構成なら、`pug-lexer`と`pug-parser`は、通常は依存の依存としてインストールされている。`acorn`は、Pugが依存する7系しかないことがあり、7系では新しい構文を解析できない。その場合は、プロジェクトのdevDependenciesに`acorn` 8以上を足す。pnpmやYarnのPnPのように依存の依存を`node`から参照できない構成では、3つともdevDependenciesに足す。PnPなら`nodeLinker: node-modules`にするか、`yarn node`で実行する。
- 変換スクリプトは、書き出したTSXの解析にcloneの`typescript`を使う（cloneの`yarn install`でインストールされる）。プロジェクトにTypeScriptは必要ない。
- 不要な改行を削除するツールが実行するkamadoは、既定ではプロジェクトの`node_modules/kamado`である（`--cli`で変えられる）。
- この節の`scripts/...`はcloneの中のパスで、`<clone>`はcloneしたディレクトリを指す。

`node <clone>/scripts/pug-to-tsx.mjs <project> <out>`は、`__assets`の`.pug`をコンポーネント（`.tsx`）に変換する。Pugの構文は次のように変換される。

- `include`: コンポーネントの呼び出しになる（includeする側のpropsとスコープの変数を渡す）。includeしたファイルが宣言・代入する変数は、Pugと同じく、includeする側の変数になる。`include`より後で（includeする側、後続の`include`、呼び出すmixinが）読む名前は、`include`の直後にその値の代入があるものとして変換する。値がリテラルでない名前は、後述の一覧のとおり停止する。`each`・mixin・`+mixin`のブロックの中で`include`するファイルの宣言は、Pugと同じく、その中だけで有効になる。`extends`するファイルをincludeするときは、includeする側の`block`を渡さない。mixinの定義のほかに出力のあるファイルは、includeした場所にその出力を書く（中の`include`の出力も含む）。
- `each`: `_eachOf(...).map`になる（配列はindex、オブジェクトはkeyで繰り返すPugと同じ動作）。補助関数`_eachOf`は、`each`のあるファイルの中に出力される。手で書くなら、配列は`.map`、オブジェクトは`Object.entries`でよい。
- `if`: `&&`/`?:`になる。`else if`は入れ子の`?:`になる。
- `case`: `switch`を使う即時関数になる。本文のない`when`は、次の`when`に落ちる。`when 'a', 'b'`は、Pugと同じく最後の値だけに一致し、`warning:`を表示する（複数の値に一致させるなら、`when`を分ける）。`if`の中の`- break`は、後に続く内容を各分岐に移して変換する。
- `pkg.production.*`は`site.*`、`filters.date`は`formatDate`になる。
- `mixin`: 大文字で始まるコンポーネントになる。要素や`block`、分岐、ほかのmixinの中で定義したmixinも、同じモジュールのコンポーネントになり、呼び出す側がその場の変数を渡す。これらは、別のモジュールが呼び出すときと、`pre`用（`〜Pre`）か文字列用（`〜InText`。後述）のコンポーネントもあるときにexportし、どこからも呼び出されないものは出力しない。`extends`するファイルの最上位で定義したmixinも同じである。
  - `extends`したページは、レイアウト（さらにその先のレイアウトも）のmixinを呼び出せる。ページは、定義したファイルからimportする。`include`したファイルがさらに`include`したmixinと、要素などの中で定義したmixinも同じである。`extends`するファイルを`include`したときも、そのファイルとレイアウトのmixinを呼び出せる。
  - importする名前が、ファイル自身のコンポーネントやほかのimportと同じになるとき（`index.pug`が`layouts/index.pug`を`extends`する、`a/box.pug`と`b/box.pug`を両方`include`するなど）は、番号を付けた名前（`Index2`、`Box2`）でimportする。
  - `+mixin`の引数は、Pugと同じく、そのmixinの中だけの変数になる。省略した引数は`title={undefined}`のように空にして渡す（呼び出しは`{...props}`を展開するので、空にしないと、呼び出し元やページの同じ名前の値が渡る）。`{ lead, sub }`のような分割代入の引数は、そのキーを空にしてから、渡したオブジェクトを展開する。
  - 次の引数は、`_arg0`などの名前の別のpropで渡す。呼び出すmixinには、テンプレートの値がそのまま届く。
    - 本文から（間接を含めて）呼ぶmixinが、同じ名前の外の変数を読む引数。
    - `page`・`site`・`data`のように、`PageProps`のキーと同じ名前の引数。
    - 別の変数名に取り出すキー（`{ label: own }`）と同じ名前を、本文が読む引数。
    - `children`・`key`・`ref`という名前の引数（JSXが自分で使う名前）。
    - 本文（と呼ぶmixin）が外の変数を読むmixinの、`{ lead, sub }`のような分割代入の引数（渡したオブジェクトの余分なキーが、外の値を上書きしないように）。
    - `{ ...rest }`だけの分割代入、リテラル以外の計算キーを持つ分割代入、`{ a } = { a: 'd' }`のように全体の初期値がある分割代入。
  - `props`・`html`と、`_eachOf`・`_escape`・`_classes`・`_style`・`_raw`・`_json`・`_data`・`_vars`・`_entries`・`_arg0`などの名前の引数は、コンポーネントのコードが使う名前なので、`_props`のように名前を変える。
  - 本文が`attributes`を読むmixinには、空のオブジェクトを渡す（Pugは、属性のない呼び出しでも`attributes`を空のオブジェクトにする）。
  - `...items`の引数には、残りの引数を配列で渡す（なければ空の配列）。
  - `block`を書くmixinをブロックなしで呼ぶときは、`children={undefined}`を渡す（呼び出し元のブロックが入らないように）。
  - mixinやレイアウトが`pre`の中に`block`を書くときは、渡す中身の改行と字下げを文字列として保持する。
  - ループの中の呼び出しは、ループの変数を、中で定義したmixinにだけ渡す（Pugのmixinは、外で定義するとループの変数が見えない）。
  - どこからも呼ばないmixinのうち出力しないものは、変換できない内容があっても停止しない（Pugも実行しない）。
  - mixinは、自分の引数とローカル変数を、中で定義したmixin（中で`include`したファイルのmixinを含む）にだけ渡す。
  - `mixin`の引数の初期値がpropsの値を読むときは、propsから取り出してから使う。`[a, b]`のような配列の引数は、`_arg0`などの名前の1つのpropで渡す。
  - `+mixin`に渡すブロックの中で宣言した変数は、Pugと同じく、ブロックの中だけで有効になる。
  - mixinの引数のうち、本文が参照しないものは取り出さない。その初期値が関数を呼ぶなど副作用を持ちうるときは、引数がないときに実行する文として出力する。
  - Pugのmixinは定義した場所の変数を読み書きするので、変換すると結果が変わるmixinではスクリプトが停止する。要素などの中で定義したmixinのうち、該当するのは、宣言していない変数に代入するもの（`- n++`）と、参照する変数と同じ名前の変数が呼び出す場所の`each`にあるものである。
  - 同じファイルで2度定義したmixinと、要素などの中で定義したmixinの名前が、includeしたファイルのmixinやファイル自身のコンポーネントの名前と同じ場合も停止する。
  - 同じ`each`の中で定義して呼び出すmixinも、そのループの変数を参照していると停止する（結果は変わらないが、スクリプトは判別しない）。
  - 最上位で定義したmixinが外の変数に代入する場合は、代入した値をあとで読むもの（テンプレート、ほかのmixin、同じmixinの次の呼び出し）があるときに停止する。ないときは、コンポーネントのローカル変数への代入として変換する。
  - 最上位で定義したmixinが外の配列やオブジェクトの中身を変える場合（`- list.push(x)`）は、同じ値を参照するので、そのまま変換する。コードの行（`- var n = list.length`）がその値を読むとき、呼び出しが`block`の中にあってほかの場所も値を読むとき、値がmixinのファイルの先頭の定数のときは停止する。
  - `include`したmixinのファイルの先頭で宣言し、あとの行で変える変数（`- var n = 1`のあとの`- n = 2`）は、最後の値がリテラルなら、呼び出しごとに渡す。リテラルでないときは、その変数を参照するmixinを呼び出すと停止する。

`include`したPug以外のファイルは、`html()`で出力する。

中身を文字として読む要素（`script`・`style`・`title`・`textarea`・`xmp`）は、中身を1つの文字列にして出力する（`textarea`は`html()`、ほかは`dangerouslySetInnerHTML`）。

- `=`と`#{…}`は、Pugと同じくエスケープした値になる（補助関数`_escape`がファイルの中に出力される）。`!=`と`!{…}`は、そのままの値になる。値がなければ空になる。
- `if`、`else`のない`each`、`//`のコメント、属性のないタグも、文字列にする。
- 中で呼び出すmixinと`include`するPugのファイルは、文字列を返す専用のコンポーネント（`〜InText`）として出力する。mixinやレイアウトがこれらの要素の中に`block`を書くときは、渡す中身も文字列にする。
- `title`と`textarea`の中身が1つの文字列か値だけなら、ほかの要素と同じ書き方になる。
- `#{'script'}`のように名前が文字列のタグは、その名前の要素として扱う。名前を変数で決めるタグ（`#{tag}`）はビルドまで名前が分からないので、この書き方にならない。変数の値が`script`などになる箇所は、出力を手で直す。

- データのディレクトリの直下にある`.html`・`.htm`・`.txt`は、`props.data`の値を参照する。サブディレクトリのファイルとほかの拡張子のファイルは`props.data`のキーにならないので（`docs/v3/RFC.md` §3.2）、次の項目以降のとおりに扱う。
- `--include-comment=<root>`（プロジェクトからの相対パス。プロジェクト自体は`.`）を付けると、`<root>`の下のファイルは`<!-- @include(/<rootからのパス>) -->`になり、`root`が同じ`includeComment`（`html.includes`）がビルドのたびに読み込む。設定の`root`は設定ファイルのあるディレクトリが基準なので、設定ファイルがプロジェクトの直下にないときは、同じディレクトリをプロジェクトからのパスで書く。`props.data`を参照するファイルは、`<root>`の下にあっても`@include`にならない。`html.overrides`で`includes`を置き換えたページでは、この`@include`は展開されないか、そのエントリの`root`から読み込まれる（§2.1）。
- `--include-comment`は1つだけ指定できる。`html.includes`に`includeComment`を2つ書くと、ビルドは設定エラーになる（`docs/v3/RFC.md` §9.2）。ファイルが複数のディレクトリにあるときは、共通の親を`root`にする（`__assets/_libs`と`htdocs`なら`.`）。`root`の下のファイルは`@include`で読み込めるので、`root`は必要な範囲で最も下の共通の親にする。`/`で始まる`@include`をすでに書いているサイトでは、そのパスも新しい`root`に合わせて直す。
- `--copy=<path>`（プロジェクトからの相対パス。ファイルかディレクトリで、存在しないパスはエラーになる。複数指定できる）に当たるファイルは（`props.data`を参照するファイルは除く）、変換した時点の内容を文字列として書き込み、あとでファイルを直しても出力に反映されないことを`warning:`で通知する。`<root>`の下にあっても`--copy`が優先される。出力の最後の行は、写したファイルの数（`copies of files that are not Pug: <数>`）である。
- 次の`include`が1つでもあると、変換は何も書き出さずに失敗し、`refused:`の行で該当するファイルを示す。
  - `<root>`の下になく、`--copy`にも当たらないファイル
  - 中身を文字として読む要素（`script` `style` `title` `textarea` `xmp`と、`#{…}`で名前を決めるタグ。`| <script>`や条件付きコメントのような生のHTML行で開いた範囲も含む）の中に入り、`--copy`に当たらないファイル。ビルドはそこの`@include`を展開しない
  - 存在しないファイル
  - フィルタ付きの`include`（`include:markdown`など）。フィルタは適用できないので、`--copy`でも拒否する。手で直す

  どのページからも使われていないファイルの`include`も対象になる。どこからも呼ばず、出力もしないmixinの中の`include`は、ファイルが存在しない場合を除いて対象にならない。変換しないファイルは`--skip=<パスに含まれる文字列>`で外す。

- 開始タグと終了タグを別のファイルに分けた断片は、`--copy`にする。`includeComment`はファイルごとにHTMLとして解析するので、入れ子が変わる。変換スクリプトはこの断片を検出しない

`pre`/`textarea`の中で呼び出した`mixin`と`include`には、改行と字下げを文字列として保持する別のコンポーネント（`Sample`に対する`SamplePre`）を同じファイルに追加して使う。`foo`と`foo-pre`のように名前が衝突するときは停止する。

表現できない構文があると停止するので（一覧は次の注意点の中にある）、手で直す。出力は必ず読む。変換で見つかった注意点は次のとおり。

- 属性名はReactの表記にする: `charset` → `charSet`、`itemprop` → `itemProp`、`itemtype` → `itemType`、`itemid` → `itemID`。小文字のままだと、`<meta charset>`は先頭に配置されず、`<meta itemprop>`（パンくずの`position`）が`<head>`に移動される。ほかの属性（`datetime` → `dateTime`、`srcset` → `srcSet`など）も、`@types/react`の型に合う表記で出力する。対応表は、react-domの`possibleStandardNames`から`scripts/generate-react-prop-names.mjs`が生成する。出力のHTMLは、どちらの表記でも同じになる。
- 型検査とlintに通す: 変換結果は、`@d-zero/tsconfig`（strictest）の型検査と、型情報を使うlint（`@d-zero/eslint-config` v5のESLint、または`@d-zero/oxlint-config` v6のoxlint）に通る。プロジェクトの`tsconfig.json`などに次の設定を足す。
  - `"jsx": "preserve"`と`"allowImportingTsExtensions": true`を足す。`include`には`**/*.tsx`を足す（`**/*.ts`は`.d.ts`も対象に含む）。型情報を使うESLintは、その`tsconfig.json`を`parserOptions.project`に使い、oxlintは`--type-aware`でその`tsconfig.json`を読み込む。
  - `@types/react`は`kamado`のpeerDependencyである（バージョンはパッケージに合わせる）。プロジェクトのdevDependencyにもバージョンを固定して足してよい。`react`自体は必要ない（型だけを参照する）。`html()`の戻り値の型`HtmlChild`と、`<html static>`の`static`は`kamado/jsx`が宣言する。ページ／レイアウトのprops型（`PageProps`等）と`basePathOf`も`kamado/jsx`からimportする。
  - 変換スクリプトは`<out>/__assets/kamado-jsx.d.ts`も書き出す。中身は`command`/`commandfor`（Invoker Commands）の型を拡張する宣言だけである（`static`の型は`kamado/jsx`にある）。`__assets`に置く。
  - 数字の文字列（`maxlength="255"`）は、`maxLength={255}`のように数値で出力する。`on*`の文字列属性（`oncontextmenu="return false;"`）は、型が関数なので、型の付かないスプレッド構文（`{...{ oncontextmenu: "..." }}`）で出力する。
  - PugのJavaScriptの無名関数の引数は`(item: any) =>`と型を付け、オブジェクトリテラルの定数は`Record<string, any>`にする。`var`と`let`の変数、値が数値か真偽値の定数、あとで別の値や要素を入れるオブジェクトと配列は`any`にする（Pugは、変数に別の型の値を代入でき、数値も属性に書ける）。使わない`props`の引数は`_props`にする。
  - Pugで宣言して、どこからも参照しない変数と関数（`- const url = ...`だけで`url`を使わない、`- function helper() {}`を呼び出さない）は出力しない。属性の値の文字列（`property="og:url"`）の中の名前は、参照とみなさない。初期値に副作用がありうる宣言（関数の呼び出し、`new`、代入、`x++`、タグ付きテンプレート、`await`など。`- const x = track()`）は、削除すると動作が変わりうるので出力し、`warning:`を表示する。該当する箇所は手で直す。
  - `style`のCSSの文字列と、`hidden="until-found"`（`@types/react`の型にない値）は`as any`を付けて出力する。条件式の分岐にある`false`と`null`（`cond ? "_blank" : false`、`cond ? "noopener" : null`）は`undefined`にする。Pugは`false`や`null`の属性を出力せず、`undefined`と同じように扱う。`disabled`のような真偽値のpropは、`false`に意味があるので残し、`null`だけを`undefined`にする。
  - 型検査を通すために、出力には`any`が含まれる。出力は必ず読み、必要なら型を付け直す。
  - importは`@d-zero/eslint-config`（v5）の`import-x/order`の並び順で出力し、`import type { PageProps } from 'kamado/jsx'`も同じルールで並べる。並び順は、組み込み、パッケージ、`../`、`./`、indexの順で、グループの間は空行、グループの中はパスの昇順である。indexは`.`/`./`/`./index`/`./index.js`だけで、`./index.tsx`は`./`に分類される。oxlintにはimportの並び順のルールがないので、oxlintだけで検査するプロジェクトでは並び順は強制されない（出力の並び順は変わらない）。
  - 分割代入は、再代入される名前だけを`let`にして`const`と分ける（オブジェクトパターンの引数も同じ）。プロパティごとに分け、`...rest`を含む階層や分けられないまとまりは、`let`にする名前を別名で受け取り、そのあとで`let a = _a;`と宣言する。
  - oxlintを使うなら、`@kamado-io/oxlint`をdevDependencyに足して、ルールを有効にする。hooks、`async`のコンポーネント、HTMLの要素の関数の`on*`、モジュールの変数の書き換え、コンポーネントの中のファイルの読み込みと`fetch`がエラーになる。設定の例は`packages/@kamado-io/oxlint/README.md`にある。
  - lintには、変換結果のTSXにだけ適用する設定を足す（ESLintはflat config。oxlintは`oxlint.config.mts`の`overrides`）。次のルールは変換結果と合わない。ルール名はESLintの名前で、oxlintでは`@typescript-eslint/`が`typescript/`になる。
    - `@typescript-eslint/no-explicit-any`: 外す。`--fix`（lint-stagedのpre-commitも）が`any`を`unknown`に書き換えるので、型検査に通らなくなる。
    - `@typescript-eslint/no-unused-vars`: `argsIgnorePattern: '^_'`にする。使わない`props`の引数は`_props`で出力される。あとから`props`を使わなくなったコンポーネントも、`_props`に直す。
    - `unicorn/no-unreadable-iife`: 外す。条件式を含む出力が、即時実行関数になる。
    - `unicorn/filename-case`: ページ（`__assets/htdocs/`の下）だけ外す。ファイル名が出力のURLになるので、変えられない。
    - `no-irregular-whitespace`: `skipJSXText: true`にする。全角空白がテキストに含まれる。
    - Pugに書かれていたコードを違反とするルール（`unicorn/explicit-length-check`、`unicorn/no-array-for-each`、`regexp/no-unused-capturing-group`など）: 案件に合わせて外すか、コードを直す。変換前はlintの対象外だった。

ESLintの例:

```js
{
	files: ['__assets/**/*.tsx'],
	rules: {
		'@typescript-eslint/no-explicit-any': 'off',
		'@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
		'unicorn/no-unreadable-iife': 'off',
		'no-irregular-whitespace': ['error', { skipJSXText: true }],
	},
},
{
	files: ['__assets/htdocs/**/*.tsx'],
	rules: { 'unicorn/filename-case': 'off' },
},
```

oxlintの例を次に示す。変換結果が`typescript/no-explicit-any`と`unicorn/filename-case`に違反することは、`@d-zero/oxlint-config` v6（執筆時は`6.0.0-alpha.3`）で確かめた。ほかのルールは、違反が報告されたら同じ要領で外す。

```js
overrides: [
	{
		files: ['__assets/**/*.tsx'],
		rules: { 'typescript/no-explicit-any': 'off' },
	},
	{
		files: ['__assets/htdocs/**/*.tsx'],
		rules: { 'unicorn/filename-case': 'off' },
	},
],
```

- `&nbsp;`などの実体参照は、そのままテキストに書く（`{"&nbsp;"}`と文字列にすると`&amp;nbsp;`になる）。
- ほかの子と並べる生のHTMLは、`kamado/jsx`の`html()`で書く（`import { html } from 'kamado/jsx'`、`{html(markup)}`）。Pugの`!{}`と`include`したテキストは、`html()`の呼び出しに置き換える。
- `<option selected>`: 変換スクリプトは`selected`を変換せずに残す。
  - `<html static>`（`kdStatic`のページ）では、書いた位置に出力される（Pugと同じ順）。staticでないページでは、Reactと同じく属性の最後に出力される。
  - 囲む`<select>`に`value`/`defaultValue`を書いたときは、`select`の値で選択される`option`が決まる（`option`の`selected`は無視され、選択された`option`の最後に`selected`が付く）。
  - 値なしの`selected`（`option(selected)`）と`checked`（`input(checked)`）は、`selected`、`checked`と値なしの属性で出力する（`checked=""`にすると、空文字列は偽なので、レンダリング結果から除去される）。属性名と同じ文字列の真偽値属性（`disabled="disabled"`、`selected="selected"`、`checked="checked"`）も、`disabled`などの値なしの属性で出力する。型がbooleanなので、文字列のままでは型検査に通らない。
- `<link media="all">`は空にならず、`all`のまま出力される（v2と同じ）。
- JSXに書けない属性名（絵文字など、`⚠️="..."`のようなマーク）はReactが出力しない。静的なマークアップなら`html.inject`にHTML文字列として書く。`@click`や`[x]`のようにXMLのNameでない名前には、変換スクリプトが`warning:`を表示する（変換結果にはスプレッド構文として残るが、レンダリングで属性が除去される）。`:foo`や`日本語`はXMLのNameなので出力される。
- React 19は`<img>`ごとに`<link rel="preload" as="image">`を`<head>`に追加する（Pugでは出力されない）。`<html static>`のページでは追加されない。それ以外のページで不要なら、`html.rules`で消す: `{ "selector": "link[rel=preload][as=image]", "action": "remove" }`。
- Pugの`pretty`（`createCompileHooks`の既定は`true`）は、インラインでないタグの前と、ブロックを含むタグの閉じタグの前に改行を入れる。この改行は空白として出力に残り、インライン要素の隣では見た目も変わる。変換スクリプトに`--pretty`を付けると、同じルールで`{"\n"}`を書き出す（付けなければ空白は入らない）。v2の出力と揃えるなら`--pretty`を付け、`pretty: false`の基準と比べるなら付けない。
  - `--pretty`が出力する`{"\n"}`の大半は不要である。ブロックどうしの間には、kamadoのHTML整形（`html.format`）が改行を入れる。
  - 必要な`{"\n"}`は2種類ある。1つは、Pugがインラインとしない`button`/`input`/`label`/`select`/`time`/`svg`/`picture`/`iframe`などが、テキストやインラインの隣にある箇所である（表示上の空白になる）。もう1つは、インラインの親の中のブロックのように、整形で空白が詰められる箇所である（バイトが変わる）。どちらもルールでは判別できない。
  - 不要な行は`scripts/prune-jsx-newlines.mjs`が削除する。`--pretty`で変換して基準と一致させてから、`node <clone>/scripts/prune-jsx-newlines.mjs <project> --output <出力ディレクトリ> <TSX のあるディレクトリ>...`を実行する。ツールはビルドの出力を基準にして、ファイルごとに`{"\n"}`の行をすべて削除し、ビルドして比較する。出力が変わるなら半分ずつに分け、必要な行だけを残す。`pretty: false`の基準と比べるときは`--pretty`を付けないので、このツールは必要ない。
  - 使うときの前提と注意:
    - `<project>`は`kamado.config.jsonc`のあるディレクトリで、`--output`と各パスはそこからの相対パスで書く。
    - 実行するkamadoは、既定ではプロジェクトの`node_modules/kamado`である（npmからインストールしたパッケージで、native addonも含まれている）。cloneのkamadoを使うなら`--cli <clone>/packages/kamado/dist/cli.js`で指定し、cloneで`yarn build`に加えてnative addonもビルドする（Rustが必要。`cargo build --locked --offline --release -p kd_napi`。`docs/v3/development.md`）。その場合も、変換したTSXは`kamado/jsx`をプロジェクトから読み込むので、プロジェクトに同じバージョンの`kamado`が必要である。オプションは`scripts/prune-jsx-newlines.mjs`の先頭の説明を読む。
    - このツールはソースを書き換える。作業ツリーに未コミットの変更がない状態で実行する。エラーや中断（Ctrl-C）のときは、ソースは元に戻る。
    - 基準は実行時点の出力で、移行前の出力ではない。すでにある差は残る。ビルドが決定的でない（日時や乱数が出力に含まれる）と、基準にできないので停止する。
    - ビルドに使われないファイル（未使用のコンポーネントなど）は、出力が変わらないので、該当する行がすべて削除される。そのようなファイルは手で確かめる。
    - ビルドの回数に比例して時間がかかる（必要な行が多いファイルほど増える）。`--incremental`は試行を速くするが、キャッシュに依存するので、必要な行まで削除することがある。最後の確認は常に全体のビルドで行い、一致しなければ失敗し、ソースは元に戻る。
    - プロジェクトのコードと`--cli`のコードが実行される。信頼できるプロジェクトだけで使う。
  - 削除した結果が基準と一致するかは、案件のHTMLによる。インラインの隣に`button`などの要素がない案件では、すべて削除されて一致する。フォームやヘッダーにそうした要素が多い案件では、必要な行が残る。`--pretty`なしで変換すると、表示が変わる箇所を見落とすので勧めない（`pretty: false`が基準のときを除く）。
- Pugの出力順を保つ: 変換スクリプトは`<html static>`を出力する。
  - `<html static>`では、Reactによる移動（`<head>`の`async`な`script`が`title`の前に移動する）と、`form`/`input`/`button`の属性の並べ替え（`action`と`name`が後ろに移動する）が無効になり、書いた順で出力される。
  - `--pages=<ディレクトリ>`（既定`htdocs`）で指定したディレクトリの下にある`<html>`のないページ（フラグメント）と、`extends`したページには、`export const meta = { kdStatic: true }`を出力する。
  - `<html static>`の外で評価される子があるページは、手で書くときも`kdStatic`が必要である（レイアウトの外側で評価される子や、`k('html', ...)`経由の`html`は対象外）。
- `on*`属性の文字列（`oncontextmenu="return false;"`）は、`<html static>`（`kdStatic`のページ）の中でだけ出力される。それ以外では、Reactと同じく`on*`をすべて除去する（データ由来のpropsが実行可能な属性にならないようにするため）。
- `style`をCSSの文字列で渡す箇所（`style=\`anchor-name: ${x}\``）は、手で書くコンポーネントでは、`kamado/jsx`の`styleOf()`を通してオブジェクトにする。変換スクリプトは、`<html static>`がそのまま出力するので、文字列のまま渡す。値がオブジェクトや`false`になりうる式は、Pugと同じ文字列を作る補助関数`_style`を通す。
- `data-*`/`aria-*`と`draggable`/`spellcheck`/`contenteditable`に`true`と`false`を渡す箇所: Pugは`true`を空の属性（`data-x=""`）で出力し、`false`なら属性を出力しない。Reactは`"true"`と`"false"`を出力する。変換スクリプトは`true`を`""`、`false`を`undefined`にして出力し、最終的なHTMLを移行前に合わせる。
- 属性の値がオブジェクトか配列のリテラルの箇所（`data-options={ a: 1 }`）: 変換スクリプトは、Pugと同じくJSONの文字列にする。`data-*`は、値がオブジェクトになりうる式（変数や関数の呼び出し）も、JSONの文字列にする補助関数`_json`を通す。ほかの属性に渡す変数は、値が変換時には分からないので、そのまま出力する。オブジェクトや配列を持つ変数を渡す箇所は、`JSON.stringify(x)`に直す。
- `title`や`href`のように文字列を取る属性に真偽値を渡す箇所: Pugは`true`を空の属性で出力し、Reactは属性を出力しない。変換スクリプトは、式の形から真偽値だと分かるもの（`title=a == b`、`title=!a`）を、`data-*`と同じ形で出力する。変数はそのまま出力する。
- エスケープしない属性（`href!=url`）: Pugは値をそのまま書き、Reactは必ずエスケープする。変換スクリプトは、ブラウザが読む値に戻してからReactに渡す（`&amp;`は`&`になる）。変換時に値が分からない式は、同じ処理をする補助関数`_raw`を通す。`?a=1&b=2`の`&b=`は、そのまま扱う。値に`"`があるとき、または`&amp;`・`&lt;`・`&gt;`・`&quot;`・`&apos;`・`&nbsp;`・`&copy;`と数値以外の文字参照や`;`のない文字参照があるときは、変換時に停止するか、ビルドがエラーになる。文字をそのまま書き、`&`は`&amp;`と書く。
- `p= x`と`#{x}`の値が真偽値か配列になる箇所: Pugは`true`や`1,2`を出力する。JSXは、真偽値を出力せず、配列の要素を区切らずに出力する。変換スクリプトは、式の形から真偽値か配列だと分かるもの（`!x`、比較、`[a, b]`、`list.map(...)`など）を`String()`で文字列にする。変数の値は変換時には分からないので、変数はそのまま出力する。真偽値か配列を持つ変数を出力する箇所は、`String(x)`に直す。
- `if (x)`の式が`0`を返す箇所: Pugは何も出力せず、JSXの`x && <b/>`は`0`を出力する。変換スクリプトは`!!`を付ける（`!x`や比較のように、条件がすでに真偽値の式なら付けない）。
- 未宣言の変数への代入（`- isHome = false`）には、変換スクリプトが`let`を追加する。
- `#{tag}`（動的なタグ名）は、大文字の変数に入れたコンポーネントとして書く（文字列の型を`k()`が受け取る）。
- `class`の値は、配列とオブジェクトをPugと同じ規則でクラス名の並びにする補助関数`_classes`を通す。値だけの`class=a`は、値がないときに`class`属性を出力しないように`|| undefined`を付ける。
- `extends`/`block`: レイアウトは`slots`のpropsを受け取るコンポーネントになり、ページは`slots={{ content: (...) }}`を渡す。`block vars`の`var opts = ...`は、propsの既定値と、ページから渡す値になる。レイアウトの宣言する変数をページの`block`が読むときは、値がリテラルなら、ページにも同じ宣言を出力する。
- 変換スクリプトは、次の場合にそのファイルを`not converted:`にする（ページのファイルがそうなると、終了コードは1になる。`pre`やexportのための再変換で失敗した場合は、どのファイルでも1になり、そのファイルをimportするファイルも出力しない）。Pugを直して変換し直すか、出力を手で書く。コード中の`if`/ループは、参照する変数をpropsから取得して変換する。
  - 構文: `while`、`each ... of`、`yield`、`block append`/`block prepend`、`&attributes`（要素と`+mixin`）、`data/<名前>.html`のないフィルタ`:名前`、コードの行（`- ...`）か`include`の下に字下げしたブロック、大文字で始まるタグ（JSXではコンポーネントになる）。
  - コード: 解析できない式と文（`- continue`、`- if (x) break`など）。`- break`は、`when`の直下の文か、その中の`if`の直下の文だけを変換する。自分自身を参照する宣言（`var title = title || "x"`）。カンマで並べた式の出力（`!{a, b}`）。`each`の対象の式が、その`each`の変数と同じ名前を読む。読んだあとで宣言する`var`のうち、分割代入、データファイルと同じ名前、`each`の中のもの。
  - 変数の名前が、コンポーネントのコードが使う名前（`props`・`_eachOf`・`_escape`・`_classes`・`_style`・`_raw`・`_json`・`_data`・`_vars`・`_entries`・`_arg0`など。`html()`を出力するファイルでは`html`も）と同じ。変数名を変える（mixinの引数は、変換スクリプトが変える）。
  - 中身を文字として読む要素（`script`など）の中に、属性のあるタグ、終了タグのないタグ、コードの行、`else`のある`each`、`case`のどれかがある。
  - `var`で同じ名前を複数の分岐で宣言し、それが分割代入かデータファイルと同じ名前である。または、`each`の中にあって、値を入れない分岐がある（Pugでは前の回の値が残っている）。
  - エスケープしない属性（`href!=`）の値に、前述の文字がある。
  - `if`・`case`・タグの中で宣言した名前を、その外で参照する（`include`したファイルや呼び出すmixinが参照する場合を含む）。Pugでは参照できるが、変換結果では参照できない。
  - `+mixin`: 定義も`include`もされていない名前（レイアウトが、継承するページのmixinを呼び出す場合と、`+#{name}`のように名前を実行時に決める場合を含む）。仮引数より多い引数、またはスプレッド。属性を渡す呼び出し（`+card()(class='a')`）で、mixinが`attributes`を読む。`attributes`という名前の引数（Pugは、渡した値を呼び出しの属性で置き換える）。
  - 最上位で定義したmixinが外の変数に代入し、その値をあとで読むものがある。または、外の配列やオブジェクトの中身を変え、前述の条件に当てはまる。
  - 呼び出すmixinが、`include`したファイルの変数を参照し、そのファイルがその変数をリテラルではない値に変える。または、そのファイルの宣言のあとで、ページやほかのファイルがその変数を変える（変換結果のmixinは、自分のファイルの定数を参照する）。
  - `include`したファイルが宣言または代入する、値がリテラルではない名前を、`include`より後で読む。`each`の中の`include`が宣言する名前を、同じ`each`の中の`include`より前で読む（Pugでは前の回の値が残っている）。
  - ループの変数が外側の同じ名前の変数を隠し、ループの中で呼ぶmixinが外側の変数を読む。
  - mixinの`...[a, b]`のような、残りの引数を分割する引数。名前を変えた引数（`props`など）と同じ名前を、mixinの中で`include`するファイルが読む。
  - mixinの引数やローカル変数を、中で定義したmixinが読み、そのmixinが呼ぶ外のmixinも同じ名前の外の変数を読む（両方の値は渡せない）。
  - `mixin`の引数の初期値が、mixinの外の変数に代入する（`a = n++`）。どこからも参照されない分割代入の引数の初期値が、副作用を持ちうる。
  - `//`のコメントの本文に`#{...}`がある（Pugは実行する）。
  - mixinの定義: 同じファイルで2度定義した名前。要素などの中で定義したmixinの名前が、`include`したファイルのmixinや、ファイル自身のコンポーネント（`index.pug`なら`Index`や`IndexBody`、`IndexPre`）と同じ。`extends`するページの`mixin index`のように、最上位のmixinでも、モジュールが宣言するコンポーネントと同じ名前は停止する。`pre`と、中身を文字として読む要素の中で呼び出すときに追加する`〜Pre`・`〜InText`と同じ名前のmixinがある。要素などの中で定義したmixinが、宣言していない変数に代入する、または呼び出す場所の`each`の変数を参照する。
  - `extends`するページ（またはページが最上位で`include`したファイル）に、レイアウトのmixin（レイアウトが`include`するものを含む）と同じ名前の別のmixinがある（Pugはレイアウトのものを使う）。呼び出さなくても停止する。
  - レイアウトのmixinを呼び出すページ:
    - mixinが、レイアウトの宣言する変数（`block vars`の既定値、ページの値から計算した宣言、定義を囲む`each`の変数や、定義を囲むmixinの引数とローカル変数）を参照し、ページから渡せない。ページが`block vars`で同じ変数を渡すときと、ファイルの先頭の、リテラルとほかの定数だけから計算する定数（`const B = A + 'b'`）は変換できる。あとで代入し直す、`n++`する、`list.push(x)`のように値を変えうるメソッドを呼ぶ変数は、定数にしない（`map`や`join`のように読むだけのメソッドは除く）。
    - mixinが参照する定数と同じ名前の変数を、ページが宣言する。
    - mixinが参照する名前を、呼び出す場所の`each`が宣言する。
  - ファイル内で定義したmixinと同じ名前のmixinを`include`する場合は、定義が`include`より後ならそのまま変換し（Pugも後の定義を使う）、定義が前の場合と、`include`と定義の間で呼び出す場合（ほかのmixinを経由する呼び出しを含む）は停止する。
  - レイアウトが、ページの`block`の中で宣言した変数を、そのblockより後で読む（Pugはその値を使うが、レイアウトのコンポーネントはpropsを読む）。レイアウトか`block vars`で宣言する。
  - `extends`するページの`block`とレイアウトの変数:
    - レイアウトの宣言する変数のうち、値がリテラルではないものを、ページの`block`が読む。または、レイアウトの宣言する変数をページの`block`が変更する。
    - レイアウトの既定の`block`が宣言する変数を、その`block`を置き換えるページか、レイアウトのほかの場所が読む。
    - ページの複数の`block`が同じ変数を使い、ページに書いた順序とレイアウトの中の順序が違う。
    - `block vars`か、レイアウトのコードだけの`block`に、名前の宣言以外の文がある。
  - テンプレートの変数・関数・クラスの名前が、そのファイルが描画するコンポーネントの名前と同じ（`each Item in items`の中で`+item`を呼ぶなど）。変数名を変える。
  - `include`したファイルの、要素などの中で定義したmixinを呼び出し、そのmixinが次のどれかを参照する。
    - そのファイルで宣言した変数（定数にできないもの）。`extends`するファイルを`include`したときは、そのファイルの最上位のmixinも同じ条件になる。
    - 定義を囲む`each`の変数か、定義を囲むmixinの引数。
    - 呼び出す場所の`each`が宣言する名前。
    - 呼び出す側が同じ名前で宣言し直す定数。
  - `include`と`extends`で参照するファイルを変換できないときは、参照する側も同じ理由で`not converted:`になる。
  - 出力先（`<out>`）の外に書くことになるファイル（プロジェクトの外のファイルを`include`するなど）。

  `not converted:`とは別に、`include`の対象によっては`refused:`になる。条件は前述の一覧のとおり。

- mixinと本文が同じファイルにあるとき（`header.c-header ...`と`mixin ...`が並ぶ）は、mixinは名前付きexport、本文は`export default`のコンポーネント（`〜Body`）になる。mixinに渡すブロック（`+pSub`の下に書いた中身と、mixinの中の`block`/`if block`）は`children`になる。mixinのほかに`//`のコメントがあるだけのファイルも、本文のあるファイルになる（コメントは`include`した場所に出力される）。`locals["blocks-v2"]`はデータファイルの値（`props.data`）になる。データファイルの名前（`blog_news.yml`なら`blog_news`）をPugの変数として参照していた箇所は、`data.blog_news`になる。
- mixinだけのファイルの先頭にある宣言（`- const TABLE = { ... }`）は、モジュールのトップレベルの定数になり、どのmixinからも参照できる。どのmixinも参照しない宣言は出力しない。ページが渡す値や`locals`/`block`を参照する宣言（`- const t = pageTitle`）は定数にできないので、`warning:`を表示して出力しない。手で書く。mixinがその定数に代入する（`- X = ...`）ときも`warning:`を表示する。
- Pugの代入（`- breadcrumbs = pageBreadcrumbs`、`- x = true` ... `- x = false`）は、その位置で実行され、propsの名前への代入はローカル変数（初期値はpropsの値）への代入になる。includeしたファイルとmixinには、その変数が渡される。代入より前にその名前を読むか、分岐やループの中で代入する場合も、初期値はページの値（`props`と`meta`）になる。代入した名前を読む宣言（`- x = 2`のあとの`- var y = x + 1`）は、コンポーネントの先頭に移さず、その位置に残す。複数の分岐で宣言する`- var`（`if`と`else`の両方で`- var m = ...`）は、1つの変数への代入になる。宣言より前に読む`- var`と、読んだあとで宣言し直す`- var`は、代入として扱う（コンポーネントの宣言はJSXより先に実行されるので、宣言のままではすべての箇所が後の値になる）。mixinと`+mixin`のブロックの中では、その先頭で宣言してから代入する。mixinを呼ぶファイルで値が変わる名前は、モジュールの定数にせず、呼び出しごとに渡す。どこからも読まない、宣言していない名前への、リテラルの代入は出力しない。
- `//`のコメントは、Pugと同じくHTMLコメントになる（JSXには書けないので`html("<!--...-->")`で出力する）。`//-`のコメントは出力しない。
- データ: `data.yml`と`blocks.js`のようなファイルは、Pugではファイル名がそのまま変数（`data`、`blocks`）だった。v3では`data.<ファイル名>`（`data.data`、`data.blocks`）になる。`.js`のデータが文字列を返すだけなら、中身のHTMLをそのままデータのディレクトリに置く（`blocks.html`）。名前が重なるときは§4の注意を読む。
- レイアウトの指定は拡張子なしにする（`"layout": "sub.pug"` → `"sub"`）。
  - 変換スクリプトは、`__assets`の下のsidecarの最上位の`layout`と、`.html`のfront matterにある`layout`のうち、`.pug`で終わるものを対象にする。拡張子を外したコピーを`<out>`の同じパスに書き込む（ソースは書き換えない）。sidecarは、同じ場所に同名のページ`.pug`/`.html`/`.tsx`/`.jsx`がある`.json`である。ページと対でないJSONはデータなので読み込まない。
  - 書き込んだファイルは`layout rewritten: <パス>`と表示される。
  - 次の3つの場合は`warning:`が表示される。
    - 名前に一致する変換済みの`.pug`がない（レイアウトを手で書くなら、その名前の`.tsx`を置く）。
    - `.json`が不正で読み込めない（コピーは書き込まない）。
    - `layout`を最上位の文字列として取得できない（コピーは書き込まない）。
  - `layout`をページの`export const meta`に書いた`.tsx`は、手で書くファイルなので対象外である。
- `scripts.files`は、ページ以外の入力に合わせて絞ると意図が明確になる（`"js/**/*.ts"`など）。`alias`の相対パスは、`__assets/_libs`のように`.`がなくても、プロジェクトに存在するパスならパスとして扱われる。

## 4. データ

- `globalData.dir`の`.json`/`.yml`/`.yaml`（v2は`.yaml`を無視）と、文字列として読み込む`.html`/`.txt`、実行する`.ts`/`.mts`/`.js`/`.mjs`が使える。キーはファイル名（拡張子なし）になる。
- 外部の入力は、データファイル（`.ts`/`.mts`/`.js`/`.mjs`）にまとめる。コンポーネントの中の`fs`・`fetch`・環境変数・`new Date()`・`Math.random()`は、差分ビルドと開発サーバーが検出できない入力なので、データファイルに移す。データファイルの書き方（`readFile`、`maxAge`、`timeout`、失敗の扱い）はRFC §3.2にある。`@kamado-io/oxlint`の`no-untracked-input`が、ページでのこうした記述をエラーにする。
- v2の`.js`のデータ（default export、関数）は、実行するデータファイルとして動く。ただし、関数が受け取る引数は、v2の引数から`{ readFile, signal }`に変わる。ファイルを読み込むなら、`fs`の代わりに、渡された`readFile`を使う（読み込んだファイルが依存として記録される）。値はJSONに変換できる値に限る（`Date`などはエラー）。計算だけの処理は、そのままdefault exportの値にするか、prebuildでJSONに書き出してもよい。使い方の全体はRFC §3.2にある。
- `.js`を`.html`に置き換えるときは、先に名前の衝突がないかを確かめる。データのディレクトリに同じ名前の`.html`がすでにあると、v3は警告を出さずにその`.html`を`data.<名前>`として読み込む。たとえば`blocks.js`が`bge-blocks.html`を読み込み、別の`blocks2.js`が`blocks.html`を読み込む構成を考える。`blocks.js`を消して、`bge-blocks.html`の中身を`blocks.html`に置くと、既存の`blocks.html`が`data.blocks`になり、別の中身になる。置き換える前に、同じ名前の`.html`がないかを調べる。衝突するときは、どちらかのデータの名前を変える（`blocks2.js`の出力は`blocks2.html`にする）。参照するページの`data.<名前>`も直す。
- `globalData.data`（設定内のリテラル）は`data.values`になる。同じキーがあれば設定の値が優先される。

## 5. HTML後処理（transforms / manipulateDOM / injectToHead / SSI）

v2の既定のtransform（doctype → prettier → minifier → lineBreak）は、v3でも既定のままである。独自のtransformは宣言的オプションに置き換える。

| v2                                                           | v3                                                                                                                               |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `manipulateDOM`で要素を削除                                  | `html.rules`: `{ "selector": "...", "action": "remove" }`                                                                        |
| 属性の追加・変更・削除、クラスの追加・削除                   | `setAttr` / `removeAttr`（名前は`/regex/`も可）/ `addClass` / `removeClass`                                                      |
| 要素を囲む・囲みを外す、HTMLの挿入                           | `wrap` / `unwrap` / `insert`                                                                                                     |
| `ctx.getHref` / `ctx.baseURL`でURLを書き換え                 | `rewriteUrl`（`absolute` / `rootRelative`、`origin`）                                                                            |
| `injectToHead({ content, position, filter })`                | `html.inject`: `{ "html": "...", "position": "head-end", "pages": [...], "mode": "build" }`（`mode: "serve"`は開発サーバー限定） |
| `devServer.transforms`（開発サーバーのレスポンスの変換）     | `html.inject`の`mode: "serve"`（出力ディレクトリの静的な`.html`/`.htm`にも挿入される。§8）                                       |
| `createSSIShim`                                              | `html.includes`: `{ "preset": "ssi", "dir": "..." }`                                                                             |
| `<!-- @include(...) -->`の独自実装                           | `{ "preset": "includeComment", "root": "..." }`                                                                                  |
| BurgerEditorのimportブロック                                 | `{ "preset": "burgerEditorImport", "root": "src" }`（`root`は入力ディレクトリ）                                                  |
| `characterEntities`                                          | `html.entities`: `"all"`または`{ "©": "&copy;" }`                                                                                |
| imageSizes                                                   | `html.imageSizes`: `{ "enabled": true, "exclude": [...], "keepAuthored": false }`                                                |
| 特定のページだけ整形・圧縮を無効にする                       | `html.overrides`: `[{ "pages": ["/php/**"], "format": false, "minify": false }]`                                                 |
| `formatOptions.parseError`（`silent` / `warning` / `error`） | `html.onError`（同じ3値）                                                                                                        |

`html.rules`などの`pages`は、出力URLに対するglobである（入力パスではない）。

`setAttr`/`removeAttr`/`addClass`/`removeClass`は、`manipulateDOM`で書いた`setAttribute`/`removeAttribute`/`classList`と同じ結果になる。属性は要素の先頭に追加される（`RFC.md` §9.1）。異なるのは、属性名の大文字と小文字を区別せずに照合する点である（`RFC.md` §2の #35）。`onclick`を消す`removeAttr`は、`ONCLICK`と書かれた属性も削除する。`<p CLASS=c>`への`addClass`は、v2では2つ目の`class`を先頭に追加していたが、v3では`CLASS`に追記する。`{{attr:href}}`も`HREF`と書かれた属性を参照する。ただし、`/regex/`の形式の名前は、ソースに書かれた表記に対する正規表現として照合する。

## 6. スタイルとスクリプト

- スタイル（`styles.files`、既定`**/*.css`）は、v3が自前で処理する（`@import`の展開、alias、圧縮、バナー、source map）。postcss.configのプラグインは使えない。autoprefixerなどが必要なら、npm scriptsで別に処理してからkamadoに渡す。
- `@import`は、alias（`@/x.css`）、importしているファイルからの相対パス、`node_modules`（パッケージの`style` → `.css`の`main` → `index.css`）の順に解決する。
- PostCSSのプラグインのうち、`@custom-media`は組み込みである（D-ZEROの`@d-zero/postcss-config`の`postcss-custom-media`）。
  - 定義はどのファイルにあっても使え、出力からは削除される。ただし、`@layer`/`@scope`/`@container`とスタイルルール以外のat-rule（たとえば`@media`/`@supports`）の中に書いた定義は、v2と同じく使わずに出力に残す。
  - `@media (--name)`のようにクエリが参照だけなら、定義のリストに置き換わる。
  - 定義が括弧で囲んだ特性1つ（`(width < 1px)`。`not`/`and`/`or`を含まない）なら、`and`の隣でも`(not (--name))`のような括弧の中でも、その場でその特性に置き換わる。
  - それ以外の定義（リスト、media type、`(a) and (b)`や`not (a)`）を、ほかの条件と並べるか`not`の後や括弧の中に書いたときは、v2と同じくルールを`@media <定義>`の中と`@media <定義の否定>`の中に1回ずつ出力する。その場で置き換えられない参照1つごとに、そのルールのCSSは倍になる。
  - 別の定義を参照する定義も、`true`/`false`の定義も使える。未定義の名前と、循環する定義（Media Queries 5では、循環に含まれる定義はすべて未定義）は置き換えない。
  - `styles.minify: false`でも置き換える（v2は常に展開していて、ブラウザは`@custom-media`を解釈しないため）。圧縮しないときは、定義を削除し（行に定義のほかに何もなければ行ごと）、参照を置き換えるほかは書かれたまま出力する。ルールのコピーを作るときは、囲む`@media`を元のルールの最初の行に並べる。v2との差は§11にある。
- ほかのPostCSSプラグイン（autoprefixer、`postcss-extend-rule`、`postcss-base64`、`postcss-math`/`postcss-calc`、`postcss-color-mod-function`、`postcss-clip-path-polyfill`）は使えない。案件のCSSがこれらを使っているかは、`@extend`、`base64(`、`color-mod(`、`math(`を検索して確かめる。autoprefixerだけは、最新ブラウザ向けのbrowserslistなら追加するプレフィックスが数個（`-webkit-box-decoration-break`など）なので、ソースに書けばよい。
- postcss-importと同じ扱い:
  - `@import`のあとに書いた`@layer a, b;`（順序の宣言）は、取り込んだ内容より前、バナーより前に移動する。取り込んだファイルの中の外部URLの`@import`と`@layer`の文も同じく先頭に移動する。
  - 取り込んだファイルの`@charset`は先頭に1つだけ残り、値が違えばエラーになる。
  - 外部URLの`@import`は、取り込みの条件（`layer()`、`supports()`、メディア条件）を引き継いで出力する（`@import url("f.css") layer(y)`）。同じ外部URLの`@import`は1つにまとまる。
  - `@layer`の文を挟んで続いていない`@import`、ルールのあとの`@import`、読み込むファイルを指定していない`@import`、先頭にない`@charset`は、v2と同じく出力に含めない。v3は`kamado build`の要約に警告を表示する（v2は何も表示しなかった）。
- v2と違う点（レイヤー）:
  - `@media`などの条件で取り込んだ`@layer`の文、条件のない`@layer`の文、外部URLの`@import`がこの順に並ぶとき、v2の出力では、ブラウザーが外部URLの`@import`を無視する。v3は、間の`@layer`の文も`data:`スタイルシートの`@import`にするので、外部のCSSが読み込まれる。
  - `layer()`が2段以上ある取り込みの中の外部URLの`@import`は、外側の条件を外側に出力する（`layer(a)`の中の`layer(b)`は`a.b`）。v2のpostcss-importは逆の順で出力するので`b.a`になり、レイヤーの並び順も変わる。`print`などの条件で取り込んだファイルの中の`layer()`付きの`@import`も、条件を外側に出力する（v2は、条件が成り立たないときもレイヤーを宣言する）。
  - `@layer`の文や外部URLの`@import`を先頭に移動すると、レイヤーが最初に宣言される順がソースの順と変わるときは、取り込みの位置に`@layer one;`を追加する（`@import "a.css" layer(one); @import "b.css" layer(two); @layer two, one;`は`one`、`two`の順。v2は`two`、`one`）。変わらないときは何も追加しない（`@layer one, two;`ならv2と同じ）。順序は、親が同じレイヤーの間で比較する。
    - `@import`のあとの`@layer two, one;`のように1つの文に並べた順が、手前の`@import`が先に宣言するために効かないときは、`kamado build`の要約に警告を表示する（宣言した順、実際の順、先に宣言した`@import`）。順を効かせるには、その`@layer two, one;`を、エントリのファイルの最初の`@import`より前に書く（`@import`の間に書くと、そのあとの`@import`は無効になる）。前に書いた文のレイヤーは、取り込みのどのレイヤーよりも先に宣言される。`reset`などを`two`より先にしたいときは、`@layer reset, two, one;`のように、先にするレイヤーもすべて並べる。`layer()`で取り込んだファイルの文は、外側のレイヤー名を付けて書く（`layer(y)`で取り込んだファイルの`@layer q, p;`は、`@layer y.q, y.p;`と書く）。警告しないのは次の文である。順を複数の文に分けて書いたもの（`@layer two; @layer one;`）。`@layer`の文どうしの食い違い。ルールのあとや`@media`の中の文。開発サーバーも警告しない。
    - 取り込んだファイルの本文にある`@layer x { … }`と`@layer x;`（`@media`/`@supports`の中ならその条件のもとで）も、取り込みの位置で宣言されたとみなす（`@import "a.css"; @layer w, z;`で`a.css`に`@layer z { … }`があるなら`@layer z;`を追加する。v2は`w`、`z`の順）。
    - 外部URLの`@import`は、読み込むスタイルシートがどのレイヤーを宣言するかを判定できないので、その手前で宣言されたレイヤーは手前に残す（`@import "b.css" layer(b); @import url(x.css); @import "a.css" layer(a);`は`@layer b;`を`@import url(x.css)`の前に出力する。`x.css`に`@layer a, b;`があっても`b`が先）。
  - 名前が正しくない`@layer`の文とブロック（`@layer low, x y;`のように名前に空白があるものや、`initial`などを名前にしたもの）はブラウザーが無視するので、v3はレイヤーを宣言していないとみなす。`@import "a.css" layer(low); @layer low, x y; @layer high;`では、v3は取り込みの位置に`@layer low;`を追加して、順を`low`、`high`にする。v2は追加しないので、ブラウザーでの順は`high`、`low`になる。
  - 隣り合う無名の`@layer`ブロックは、v2のcssnanoは1つにまとめるが、別のレイヤーなのでv3ではまとめない。無名の`layer`で取り込んだファイルは、その中の`@import`で取り込んだファイルを含めて1つの無名のブロックにする。中の`@layer`の文は、v2と違い、先頭に移動せずそのブロックの中に残す。同じファイルを無名の`layer`で2回取り込むと、別々のレイヤーになるので、v3は両方を出力する（v2は2回目を出力しない）。
  - 無名の`layer`で取り込んだあとに別の`@layer`の文があるとき（`@import "a.css" layer; @layer two;`）、v2は文を先頭に移動するので、無名のレイヤーが`two`より優先される。v3はソースのとおりに`two`を優先する。そのために、無名のレイヤーに`kamado-anonymous-`で始まる名前を付けて、`two`より前に宣言する。取り込んだファイルに外部URLの`@import`があるときも、同じレイヤーに入れるために名前を付ける。どちらでもないときは、無名のまま出力する。v2の順に合わせて書いたCSSは、表示が変わることがある。
  - 空の`@layer x { }`は、同じレイヤーを宣言するブロックが前にあるときだけ削除する。v2のcssnanoは、無名の`@layer`の外にある`x`、別の無名の`@layer`の中の`x`、`@media`か`@supports`の中の`x`も同じレイヤーとみなして削除するので、レイヤーの順が変わる。
- スクリプト（`scripts.files`、既定`**/*.{js,ts,jsx,tsx,mjs,cjs}`）は、esbuild（`bundle: true`）で処理する。`alias`/`define`/`target`（既定`es2022`）/`minify`/`sourcemap`/`banner`が使える。`pages.files`に一致するファイルはスクリプトとして扱わない（`.tsx`はページ）。
- v2と出力を揃えたいとき: v2はesbuildに`target`を渡さない（esnext）。`es2022`向けに構文が変換されるコードでは`"scripts": { "target": "esnext" }`にする。
- `<script>`の中身とイベントハンドラはesbuildで圧縮される。v2（terser）とバイトは違うが、意味は同じである。

## 7. onBeforeBuild / onAfterBuild

廃止した。ビルド全体で1回だけの処理はkamadoの外で実行する。

- 前処理（データ生成、ファイルのコピー）は、`package.json`の`"prebuild"`に書く。
- 後処理（古い出力の削除、別サイトへのコピー、通知）は、`"postbuild"`に書く。何が出力されたかは、`build.report`に書き出されるJSON（`version`/`pages`/`assets`/`warnings`）で分かる。`"build": { "report": "build-report.json" }`を設定する。
- sitemap.xmlは組み込みである: `"sitemap": { "exclude": [...], "lastmod": "manifest" }`。URLの起点は`site.baseURL`になる（なければ`https://<site.host>`）。
- 古い出力は削除されない（v2と同じ）。削除するなら、`build.report`を使うpostbuildで消す。

## 8. 開発サーバー

`kamado server`で起動する（設定は`devServer`）。v2との違いなどは次のとおり。

- ファイルを監視しない（v2と同じ）。リクエストごとに依存のstatを確認し、変更がなければメモリ上の出力を返す。
- `html.inject`の`mode: "serve"`と`"both"`は、ページだけでなく、出力ディレクトリにあって対応するページのない`.html`/`.htm`にも挿入する（v2の`devServer.transforms`と同じ。kamadoがビルドしない静的なサイトの開発時に、CSSなどを足す使い方を想定している）。
  - 文字列を挿入するだけで、`includes`・`rules`・整形・圧縮は適用されず、挿入以外のバイトは変わらない。
  - 挿入先の開始タグと終了タグの両方が書かれていないファイル（終了タグを省略した文書、`<head>`のない文書、断片）、UTF-8でないファイル、すでに同じマークアップがあるファイルは、変更せずに返す。
  - 挿入したファイルは`Content-Type: text/html; charset=utf-8`で返し、変更せずに返すファイルには`charset`を付けない（RFC §9.3、§12）。
  - `pages`のglobと`html.overrides`の`pages`は、ファイルのパス（`index<outputExtension>`は`/dir/`）と照合する（RFC §9.3）。
- ページファイルの追加・削除・移動、`outputPathField`の変更、`pages.overrides`の編集は、再起動しなくても、次のリクエストから反映される（RFC §12）。
  - ページになりうるURLがリクエストされたとき、そのファイルを置くディレクトリが前回の計画から変わっていれば、入力ディレクトリを再走査する。`outputPathField`を使うサイトでは、ページになりうるURLが見つからないたびに再走査する（同じURLは2秒間キャッシュする）。`/favicon.ico`のようなページになりえないURLでは何もしない。
  - 計画の再作成が発生したリクエストは、その分遅くなる（手元の計測で、1,000ページで約0.2秒、10万ページで約1.5秒）。直前の再作成から0.2秒以内のリクエストは、残りの時間を待ってから再作成する。
  - `pages.overrides`が不正だと、ページのリクエストだけが500になり、画像やスタイルのリクエストは影響を受けない。
- 設定ファイル・`html.*`の変更と、スタイル・スクリプトのファイルの追加と削除は、再起動すると反映される。
- コンポーネントを直すと、次のリクエストでレンダリングワーカーが再作成される（初回は少し遅い）。
- ブラウザのライブリロードはない。
- `devServer.host`が`localhost`（既定）のときは、`127.0.0.1`と`::1`の両方で待ち受ける。`http://127.0.0.1:<port>/`でも`http://[::1]:<port>/`でも開ける（v2はOSが最初に返すアドレスだけで、macOSでは`::1`だけだった）。そのため、どちらかのアドレスで同じポートを別のツールが使っていると、`port <port> is already in use on <アドレス> (devServer.port)`を表示して起動しない。そのツールを止めるか、`devServer.port`を変える。
- `localhost`（とそのサブドメイン）、IPアドレス、`devServer.host`以外のホスト名で開くと`403`になる。DNSリバインディングと、別サイトからソースや`proxy`の先のAPIを読み取られることへの対策である。
  - `laptop.local`やトンネルのドメインで開くなら、`devServer.allowedHosts`に足す（`".example.test"`のように先頭が`.`の値はサブドメインにも一致する）。`devServer.host`は待ち受けるアドレスで、`0.0.0.0`にしてもホスト名で開けるようにはならない。
  - 別のサイトからのリクエスト（`<script src>`、フォームの送信、`iframe`への埋め込み）も`403`になる。外部のリンクからタブで開くリクエストは許可されるが、`devServer.proxy`の接頭辞の下へのリンクは許可されない（アドレスバーから開けば許可される）。
  - 同じマシンの別のツール（`http://127.0.0.1:5173`など）からのリクエストは許可される。別のマシンのツールからのリクエストを許可するには、そのホスト名かIPアドレスを`allowedHosts`に足す。
  - ブラウザは、判定に使う`Sec-Fetch-*`ヘッダーを`https:`と`localhost`宛てにしか送信しない。そのため、`localhost`以外のホスト（LANのIPアドレスや`laptop.local`）を平文のHTTPで開いているときは、フォームの送信とfetchだけが検査され、`<script src>`や`iframe`は許可される。

## 9. d-zero/builder（11ty）からの移行

kamadoの前身の`@d-zero/builder`（Eleventyベース）で作られた案件も、同じ手順（変換スクリプトでPug → TSX、`.html`はそのまま）でv3に移行できる。Shift_JISとCRLFで配信するサイトでも、下の対応表の設定でbuilderの出力に揃えられる。builderの設定とv3の対応は次のとおり。

| builder（`eleventy.config.mjs`）                                                  | v3                                                                                                                                     |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `charset: { encoding: 'shift_jis', overrides: [{ paths, encoding: 'utf8' }] }`    | `html.encoding: "shift_jis"`と、`html.overrides`の`{ "pages": [...], "encoding": "utf8" }`。`pages`は出力URL（`/a/index.html`は`/a/`） |
| `lineBreak: '\r\n'`                                                               | `html.lineBreak: "crlf"`                                                                                                               |
| `prettier: { tabWidth: 4, useTabs: true }`                                        | `html.format: { "tabWidth": 4, "useTabs": true }`                                                                                      |
| `minifier: { minifyCSS: false }`（HTML Minifierの他の機能は何も有効にならない）   | `html.minify: { "redundantAttributes": false, "css": false }`（空の`class=""`を残し、`style`属性を圧縮しない）                         |
| `characterEntities: true`                                                         | `html.entities: "all"`                                                                                                                 |
| builderがDOMをjsdomでシリアライズする（属性の`&amp;`、`<path></path>`、`&nbsp;`） | `html.serializer: "spec"`                                                                                                              |
| `autoDecode`（開発サーバーがShift_JISの出力をUTF-8に戻す機能）                    | 不要。開発サーバーが生成するページは常にUTF-8で返す。出力ディレクトリの静的なファイルはそのまま返す（RFC §9.5）                        |
| ソースがShift_JISのHTML・JSX・CSS（builderの`autoDecode`の対象外）                | 未対応。`<path>: file is not valid UTF-8`で失敗する（lossy変換はしない）。`iconv -f CP932 -t UTF-8`等でUTF-8にしてから移行する         |
| `ssi`（開発サーバーで`<!--#include virtual-->`を展開）                            | ビルドでは何もしない（コメントのまま残る）。展開が必要なら`html.includes`の`ssi`                                                       |
| `banner()`                                                                        | `styles.banner` / `scripts.banner`の文字列（`{{date:YYYY-MM-DD}}` `{{year}}`）                                                         |
| `eleventy-pug-plugin`の`filters.cjs`（`:name`が`data/<name>.html`を返す）         | `data/<name>.html`を置く。変換スクリプトは`:name`を`html(data[name])`にする                                                            |

builderの出力と揃えるときの違いは次のとおり。

- インラインの`<script>`: builderはterser、v3はesbuildで圧縮する。意味は同じで、バイトは違う（GTMのスニペットなど）。
- 画像の寸法: builderは、属性に書いた`height`があっても画像の実寸で上書きすることがある。v3の`html.imageSizes`（既定）はv2と同じである（書いてあれば残す）。SVGの寸法の丸め処理も違う。画像は出力ディレクトリから読み込むので、出力ディレクトリに画像が必要である。
- `.html`に混ざったSSIのコメント: そのまま残る（HTMLのコメントは削除されない）。
- Pugが`include`する出力ディレクトリのファイル（`../../../<出力ディレクトリ>/img/icon.svg`のようなSVG）: 変換スクリプトは、その時点のファイルを読み込んで文字列にする。
- 生のHTMLを書いたPug（`<meta ...>`の行、`| <!--#include ... -->`）は`html("...")`になる。`//`のコメントもHTMLのコメントとして残る。
- 参照できないパッケージ（`node_modules`がない）のTSは、`scripts.files`を絞って後回しにできる。

## 10. 検証

### 10.1 出力の比較

```sh
yarn kamado build --force   # v3のプロジェクトで（§1の`kamado`はv2、ここはv3）
node <clone>/benchmarks/v3/compare-outputs.ts /tmp/baseline-v2 <v3 output dir> --semantic
node <clone>/benchmarks/v3/compare-outputs.ts /tmp/baseline-v2 <v3 output dir> --diff=<ページの相対パス>
```

`<clone>`は、§3.4でcloneして`yarn install`したこのリポジトリである（比較のスクリプトはnpmパッケージに含まれていない）。比べる相手は、§1で作った基準である（コミット済みの出力を取り出したなら、`/tmp/baseline-v2-committed`とも比べる）。

`--semantic`を付けると、バイトが違うページ（`.html`/`.htm`）を、意味の変わらない差を正規化してから比較する。prettierの幅の違い（§1）で折り返しの位置が違うだけのページは、この比較で一致する。正規化の対象と、例外の扱いは次のとおり。

- 描画されない空白: 連続する空白、ブロックの要素の境目の空白、続く空白（コメント、表示されない要素、インラインのタグをまたいでも1つにする）、`button`・`select`・`textarea`の内側の端、`head`の要素の間と`title`の前後。`pre`・`listing`・`textarea`の中は書かれたまま比較する（開始タグの直後の改行1つはパーサーと同じく除く）
- 属性の順と引用符、タグ名と属性名の大文字小文字、空の値と値なし（`disabled=""`と`disabled`）、`class`の値の中の空白
- 文字参照の表記（`&nbsp;`と`&#160;`、`&amp;`と`&`）、doctypeの大文字小文字、自己終了の`/`、省略した`</head>`
- UTF-8でないページ（Shift_JISなど）は、バイトのまま比較する（文字参照と空白は正規化する）

結果の見方は次のとおり。

- `identical`（バイト単位で一致）と`equivalent`（正規化すると一致）の割合を見る。`different`のページは、`--diff=<ページの相対パス>`で正規化後の差を行単位で見て、§11の表と照らし合わせる。`--diff`はページだけを比較し、差がなければ終了コード0、あれば1を返す。
- `smaller`/`larger`はCSS/JS/ソースマップについての結果で、サイズだけを比較する。`smaller`は合格で、`larger`があると終了コードは1になる。v3のCSSが大きくなる原因は、§11のCSSの圧縮結果の差（custom propertyを書かれたまま出力する、v2のautoprefixerが削除した古いプレフィックスが残るなど）である。中身を見て、意図した差かどうかを確かめる。
- `equivalent`のうち、正規化の対象から外した箇所が違うページは、「equivalent pages left to check」に種類ごとの件数が表示される（終了コードは1）。そのページも`--diff`で、対象から外した箇所の差を見られる。
  - `inline-script`: `<script>`の中身。§11の圧縮器の違い（terserとesbuild）によるもので、処理の内容が同じかを確かめる。
  - `inline-style`: `<style>`の中身と`style`属性の値。§11のCSSの圧縮結果と引用符の差かどうかを確かめる。
  - `empty-class`: 空の`class=""`が付いている要素。`class=""`の要素は、CSSの`[class]`に一致し、`:not([class])`には一致しない。`class`属性がない要素は、その逆になる。v3の出力のCSSファイルと、そのページの`<style>`から、一致するかどうかが変わりうるセレクタ（`[class]`、`:not([class])`、`[class=""]`）が「selectors that test the class attribute」に一覧で表示される。増減した要素に一致するセレクタがあるかを確かめる。`[class^=icon-]`のように値の中身を判定するセレクタは、空の値に一致しないので一覧に表示されない。
- 違う`.css`については、ベンダープレフィックスの付いた宣言（プロパティ、値、セレクタ、at-ruleのどこかにプレフィックスがある宣言）のうち、片方にだけある宣言が「prefixes」に表示される（`-`はv2だけ、`+`はv3だけ）。v3はプレフィックスを追加も削除もしない（§11の注）。`-`が1つでもあると終了コードは1になる。`-`のうち対象のブラウザで必要な宣言は、ソースに書く。`+`（v2のautoprefixerが削除していた古いプレフィックスが残った宣言）は一覧に表示されるだけである。空白の表記は正規化するが、値の表記が違う宣言（`#fff`と`#ffffff`）は両方に表示される。
- 一覧（差のあるファイル、prefixes、セレクタ）は、それぞれ`--show`（既定20）の件数まで表示される。
- 正規化の限界: 空白は、要素の既定の`display`と`white-space`で判定する。CSSでこれらを変えている要素（`div`を`display: inline`にする、`white-space: pre`を付けるなど）では、同じ表示でも`different`になることも、境目の空白の違いが`equivalent`に含まれることもある。ほかにも、同じ表示が`different`になることがある（次の文字が空白で始まるときの、インラインの要素の中の末尾の空白、`</p>`・`<body>`・`<tbody>`などの省略、`noscript`の中）。HTMLのコメント、`<?php ?>`、`xmp`・`iframe`・`noembed`・`noframes`の中は書かれたまま比較する。
- `extra`（v3だけにあるファイル）: v2の設定でビルドしていなかったスタイルやスクリプトが、v3では出力されている場合に表示される。意図した出力かどうかを確かめる。
- 一部だけをビルドする`kamado build <パス>`のパスは、v2と同じく、コマンドを実行した場所からのパスで書く（`yarn kamado build src/css/style.css`）。v2と違い、存在しないファイルはエラーになり、ディレクトリを渡すとその中をすべてビルドし、何にも該当しなかったパスには警告が表示される（RFC §2の #40）。スクリプトや手順書に書いたパスは、ここで確かめる。

### 10.2 差分ビルド

```sh
yarn kamado build --incremental        # 初回: すべてbuilt
yarn kamado build --incremental        # 2回目: すべてcached
# ページを1つ直して
yarn kamado build --incremental        # そのページだけbuilt
```

- 共有のレイアウトやコンポーネントを直すと、それを使うページだけが再ビルドされる。
- データファイル（`data.dir`）を直すと、そのキー（ファイル名）を参照したJSXのページだけが再ビルドされる（`props.data`の列挙やスプレッドは、全キーを参照したとみなす）。`kamado build --verbose`は、再レンダリングしたページの理由（`data.<key> changed`など）を表示する。
- v3のmanifestはバージョンが変わったので、更新後の最初の差分ビルドは全ページを再生成する。
- どれかのページのメタ（front matter、sidecar、`pages.overrides`）を直すと、`pages`/`nav`などを参照するかどうかにかかわらず、JSXでレンダリングする全ページが再ビルドされる（`.html`ページは再ビルドされない）。

### 10.3 開発サーバー

`kamado server`を起動し、ページ・CSS・JS・出力ディレクトリの静的ファイルを開く。コンポーネントを1つ直して再読み込みし、変更が反映されることを確かめる。プロキシを使うなら`devServer.proxy`の経路も確かめる。`mode: "serve"`の`html.inject`を書いているなら、静的なHTMLにも挿入されていることを確かめる。

## 11. 出力に差が生じる既知の点

次の表は意図した差である（`docs/v3/RFC.md` §2の番号つき）。これ以外の差は、v3の不具合か移行の誤りである。

| 内容                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | RFC       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `pages`と`nav()`の並び順は、メタの`order`とURLで決まる（親のページが子より先、同じ階層のページは`order`の昇順で、同じならURLの自然順。`/2.html`は`/10.html`より前）。`pages.overrides`の項目の順は並び順に影響しない。`pages`を階層にせず順に出力するテンプレートでは、出力の順が変わる（sitemapはURL順なので変わらない）。`order`は予約キーで、サイトが別の意味で使っていると並び順が変わる                                                                                  | #11（§6） |
| 本文中の`<?php ... ?>`を、v2は削除した。v3は保持する                                                                                                                                                                                                                                                                                                                                                                                                                          | #21       |
| `<title>`中の`&amp;`と`&lt;`の扱い（展開すると意味が変わる文字の並びだけは展開しない）                                                                                                                                                                                                                                                                                                                                                                                        | #27       |
| `<script>`の開始タグの属性値に`><`を含むとき、v2は本文が破損した                                                                                                                                                                                                                                                                                                                                                                                                              | #28       |
| `characterEntities`を、v2は`<script>` / `<style>`の中でも置換した。v3は置換しない                                                                                                                                                                                                                                                                                                                                                                                             | #29       |
| 断片の途中の`<!doctype>`で、v2は内容を欠落させた                                                                                                                                                                                                                                                                                                                                                                                                                              | #30       |
| 先頭の`<?xml ... ?>`を、v2は削除した。v3は先頭に保持し、そのあとにdoctypeを補う                                                                                                                                                                                                                                                                                                                                                                                               | #33       |
| `outputPathField`が`.html`以外の拡張子（`.htm`など）を指すページを、v2は処理せず、front matter付きの入力のまま書き込んだ。v3は処理する                                                                                                                                                                                                                                                                                                                                        | #34       |
| `breadcrumbs`の起点（`site.baseURL`のパス部分）                                                                                                                                                                                                                                                                                                                                                                                                                               | §7.3      |
| YAMLの日付が文字列                                                                                                                                                                                                                                                                                                                                                                                                                                                            | #19       |
| `@custom-media`の循環する定義、`not screen and (...)`のような定義の否定、別々の`@layer`にある同じ名前の定義、定義を削除して空になった`@layer`、定義の中の`var(--x)`、`--`だけの名前、一致しない定義への`not (--x)`（v2は循環ごとに1つの名前だけを未定義にして残りを展開し、否定を`screen, (...)`と誤って変換し、優先度の高いレイヤーの定義を使い、空の`@layer`を削除し、`var(--x)`の名前も参照とみなし、`--`も定義し、一致しない定義への`not (--x)`を効果のない形で出力した） | #37       |
| CSSの圧縮結果（cssnanoと同じ意味で、バイトは違いうる。サイズは近い。`initial`を`normal`に縮める`reduce-initial`などは移植していない）。値の形、隣り合う`@media`の結合、custom propertyの値、プレフィックス（autoprefixerによる追加と削除をしない）は下の注を参照                                                                                                                                                                                                              | §10       |
| HTML内のCSS（`<style>`と`style`属性）の引用符。下の注を参照                                                                                                                                                                                                                                                                                                                                                                                                                   | #32       |
| `<script>`の圧縮結果（terserとesbuild）                                                                                                                                                                                                                                                                                                                                                                                                                                       | §10       |
| prettierの幅（入力ごとから統一へ）                                                                                                                                                                                                                                                                                                                                                                                                                                            | #15       |
| minifyを有効にしたとき、属性を囲む引用符の選択（値に`"`があるとv2は`'`で囲むことがあり、v3は`"`と`&quot;`）、minifyのパーサーによる不正なマークアップの補正（`<col>`に`<colgroup>`、閉じ忘れの補完）、続く`<?php ?>` / `<% %>`の間の空白（v2は詰める）は再現しない                                                                                                                                                                                                            | §9        |
| minifyを無効にしたとき（`minify: false`、`minify.js: false`、esbuildが見つからない）、v2は整形済みのJS / CSSを出力し、v3は書かれたまま出力する（CSSファイルの`styles.minify: false`でも`@custom-media`は§6のとおり置き換える）                                                                                                                                                                                                                                                | #32       |
| `calc()`の結果が小数5桁を超えるとき、v3は計算結果に置き換えず、書かれたまま出力する（`calc(60/17*1em)`は、v2が`3.52941em`にする）。5桁以内の定数畳み込みは同じ                                                                                                                                                                                                                                                                                                                | §10       |
| cssnanoが行いkd_cssが行わない結合は3つ: 共通の宣言がある離れたルールの結合、`:is()`へのまとめ、隣り合う無名の`@layer`ブロックの結合。kd_cssが行うのは、隣り合う同一ブロック（名前のある`@layer`を含む）のルールの結合だけ。無名の`@layer`は別々のレイヤーなので、結合すると意味が変わる。ほかの2つは、意味は同じで、バイトが違う                                                                                                                                              | §10       |
| v2のminify（html-minifier-terser）が不正なマークアップで例外を投げ、そのページが圧縮されずに出力されていたとき、v3は圧縮する。v2の出力は整形済みのまま`<meta charset="UTF-8" />`が残り、v3は`<meta charset="UTF-8">`になる                                                                                                                                                                                                                                                    | §9        |
| `pageList`を設定していないv2では、`breadcrumbs`と`titleList()`のタイトルが`__NO_TITLE__`になった（v2のページ一覧はメタを含まない。front matterやsidecarに`title`があっても出力されない）。v3はページのメタのタイトルを出力する。例（`/a/b/c.html`とその祖先の`index`のsidecarに`title`がある）: v2 `<title>__NO_TITLE__ \| __NO_TITLE__ \| __NO_TITLE__Site</title>`、v3 `<title>C \| B \| ASite</title>`。`pageList`を設定したv2との違いは§2.1                               | #41       |
| HTMLのコメント（JSXには書けない）。`<head>`内の並び（React 19による移動）                                                                                                                                                                                                                                                                                                                                                                                                     | §7.1      |
| フォームの属性の並び（`action`と`method`はReactが最後に出力する）                                                                                                                                                                                                                                                                                                                                                                                                             | §7.1      |
| 名前が正しくない`@layer`の文（`@layer low, x y;`など）があるCSSで、v3は`@layer low;`などを追加することがある（§6）                                                                                                                                                                                                                                                                                                                                                            | #36       |
| 引用符のない`url()`の中の`/*`（`url(x/*.png)`）を、v2はコメントと読んで壊れたCSSを出力した。v3はアドレスの一部として扱う                                                                                                                                                                                                                                                                                                                                                      | #42       |

HTML内のCSSの引用符（上の表）: v2はprettierで整形してからhtml-minifier-terser（clean-css）で圧縮する。prettierが引用符を`'`から`"`に変える（属性内は`&quot;`）ので、`url('x')`は`url(&quot;x&quot;)`に変わり、`style="font-family:'Helvetica Neue', Arial"`は`font-family:&quot`に破損する。v3はRustの圧縮器で、引用符が不要な値からは引用符を外す（`url(x)`、`font-family:Helvetica Neue,Arial`、`<style>`内は`font-family:Foo Bar`）。v3は元のCSSの意味を保つ。v2の出力と比べて差があれば、まずこの差かどうかを確かめる（v2で破損していた箇所は、v3では正しく出力される）。

CSSの圧縮結果の違い（表の「CSSの圧縮結果」の行）は、値の形の違いで、意味は同じである。v2の出力と比べると、たとえば次の違いが見つかる。`border: #ccc solid 1px`は`1px solid #ccc`に、`animation: spin 1s infinite linear`は`1s linear infinite`に、`rotate(360deg)`は`rotate(1turn)`に、`unicode-range: U+0000-00FF`は`u+00??`になる。ほかに次の違いがある。

- `display: block flow`は`block`に、`display: inline flow-root`は`inline-block`になる。v3はどこに書かれていても（CSSファイル、`<style>`、`style`属性）この形にする。v2はHTMLの`<style>`の中では、書かれたまま残した。
- 間にほかのルールがなく隣り合う、同じ条件の`@media`は1つにまとめる（`@media screen and (min-width:769px){A}@media screen and (min-width:769px){B}`は`{AB}`）。ルールの順序は変わらない。間にルールがある`@media`はまとめない（RFC §10の、隣接する同一ブロックのルールの結合と同じ）。
- custom propertyの値は、v3は書かれたまま出力する（`--x: rgba(0, 0, 0, 0.24)`、`calc(3 / 18 * 1em)`）。v2は値を縮める（`#0000003d`、`0.16667em`）。
- プレフィックス: v2はautoprefixerが、依存パッケージのCSSに書かれた古いプレフィックス（`-moz-column-gap`、`-o-object-fit`、`-moz-appearance: auto`）を削除し、足りないプレフィックス（`-webkit-text-decoration-skip-ink`など）を追加した。v3は書かれたまま出力し、追加も削除もしない。移行の作業: v2のautoprefixerに頼り、ソースのCSSにプレフィックスを書いていなかったなら、v3の出力にはプレフィックスが付かない。対象のブラウザで必要なプレフィックスは、ソースに書くか、別の工程（npm scripts）で足す（§6）。

`.htm`のページ（表の #34の行）: v2は出力の拡張子で処理を選択するので、`.html`以外の出力（`.htm`など）は処理せず、入力をそのまま書き込む。v2の出力に`---`で囲んだfront matterが残っているページが該当する。v3は拡張子によらずページとして処理するので、front matterが除去され、doctypeのルールと、整形と圧縮が適用される。`.htm`をほかのテンプレートエンジンの入力にしているときは、出力を確かめる。

`<style>`の中の`<![CDATA[ ... ]]>`は、ブラウザもスタイルシート全体を破棄する。`[`の中に`{}`が含まれ、ルールが閉じないためである。v3は`<style></style>`にする。

v1（kamado 1.x）から直接移行すると、基準がv2の出力ではないので、v2の挙動に合わせた次の差も生じる。

- `class`の値は、解析時に正規化される。重複するクラスと連続する空白が1つになり、`class="a a"`は`class="a"`に、`class="a  b"`は`class="a b"`になる。v2が使っていたDOM実装（linkedom）と同じ挙動で、描画には影響しない。

## 12. 困ったとき

- 設定エラーのときは、キーのパスと理由を表示して停止する。
- ページのビルドに失敗したとき（JSXの構文エラー、存在しないレイアウト、`meta`に書かれた式）は、ファイルと行・列を表示する。
- レンダリングの途中で失敗したときは`Failed to render <path>: <message>`と表示する。`<path>`のコンポーネントを調べる。
- 速度を確かめるには、`KAMADO_TIMING=1`（JavaScript側）と`KD_TIMING=1`（コア側）を付けて実行する。フェーズごとの時間が表示される。
