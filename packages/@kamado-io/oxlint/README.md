# @kamado-io/oxlint

[kamado](https://github.com/d-zero-dev/kamado)のTSX（`kamado/jsx`）向けの、oxlintのルール。

kamadoは、ページを1回だけHTMLにレンダリングし、JavaScriptを配信しない。そのため、Reactでは有効でも、kamadoでは意味のないコードがある。hooksは動作せず、関数の`onClick`はHTMLから除去され、`async`のコンポーネントは完了を待たずに処理される。このパッケージは、こうしたコードをlintのエラーにする。kamado本体はビルド時に検査しないので、hooksのように実行時に失敗するコードも、`onClick`のようにエラーを表示せずに除去されるコードも、このルールで検出する。ルールはoxlintとESLintに共通のAPIで書いてあり、どちらでも動作する。

## 使い方

```sh
yarn add -D @kamado-io/oxlint oxlint
```

`oxlint` 1.77.0以上が必要である（それより古いバージョンでは動作を確認していない）。`eslint`（9以上）は、ESLintで使うときと、型の宣言をTypeScriptから参照するときだけ必要になる。

プラグインを読み込んで、ルールを有効にする。`.oxlintrc.json`には次のように書く。oxlintの既定のルール（`correctness`）も、引き続き有効である。

```json
{
	"jsPlugins": ["@kamado-io/oxlint"],
	"rules": {
		"@kamado-io/no-async-component": "error",
		"@kamado-io/no-client-directive": "error",
		"@kamado-io/no-function-event-handler": "error",
		"@kamado-io/no-ignored-props": "error",
		"@kamado-io/no-module-state": "error",
		"@kamado-io/no-react-runtime": "error",
		"@kamado-io/no-untracked-input": "error"
	},
	"overrides": [
		{
			"files": ["data/**"],
			"rules": {
				"@kamado-io/no-async-component": "off",
				"@kamado-io/no-untracked-input": "off"
			}
		}
	]
}
```

TypeScriptの設定ファイル（`oxlint.config.mts`）にも、同じキーで書ける。

```ts
// oxlint.config.mts
export default {
	jsPlugins: ['@kamado-io/oxlint'],
	rules: {
		'@kamado-io/no-async-component': 'error',
		// …
	},
};
```

ルールの名前は`@kamado-io/<ルール>`の形式である。

ルールを適用するファイルは、設定の`files`で指定する。ページとレイアウト、それらがimportするコンポーネント（`.tsx`）を基本とし、コンポーネントからimportする`.ts`にも適用するとよい。`data.dir`のファイルでは、`no-untracked-input`と`no-async-component`を無効にする。データのファイル（`.ts`など）はページより前に実行され、ファイルの読み込み・`fetch`・環境変数・時刻・乱数・非同期処理を書けるためである。

## ルール

報告のメッセージは英語で表示される（oxlintとESLintの出力に合わせている）。

| ルール                                 | 禁止するコード                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 直し方                                                                                                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@kamado-io/no-react-runtime`          | `react`と`react-dom`（`react/jsx-runtime`などのサブパスも含む）の値の`import`、`export … from`、`require()`、`import()`、`import x = require()`。`import type`と、型だけの`import { type X }`・`export { type X } from`は許可する                                                                                                                                                                                                                                                                                                    | 消す。型は`import type`で読み込む。fragmentは`<>…</>`で書く                                                                                                           |
| `@kamado-io/no-function-event-handler` | HTMLの要素（小文字のタグ。`<my-button>`も含む）の`on*`属性に、文字列と判定できない値を渡すこと（関数、名前、呼び出し、`a ?? b`など）。文字列（リテラル、テンプレート、`'a(' + id + ')'`）、`undefined`、`null`、`false`と、両方の分岐がこれらの値である三項演算子は許可する。コンポーネント（`<List onRender={fn} />`）のpropsは対象外                                                                                                                                                                                               | 消す。文字列（`onClick="go()"`）は`<html static>`の中でだけ属性として出力される                                                                                       |
| `@kamado-io/no-client-directive`       | `'use client'`と`'use server'`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 消す。kamadoのコンポーネントは、すべて1回だけレンダリングされる                                                                                                       |
| `@kamado-io/no-ignored-props`          | HTMLの要素の`ref`、`suppressHydrationWarning`、`suppressContentEditableWarning`                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 消す。クライアントのコードがないので、指定しても何も起きない                                                                                                          |
| `@kamado-io/no-async-component`        | JSXを返す`async`の関数と、default exportにした`async`の関数（`export default async function`のほか、`export default Page;`と`export { Page as default }`で名前を渡す形も含む）                                                                                                                                                                                                                                                                                                                                                       | `async`を外して、データはレンダリングの前に`data.dir`へ置く                                                                                                           |
| `@kamado-io/no-module-state`           | 関数の中から、そのファイルで宣言した変数（`let`・`const`・関数・クラス）を書き換えること。代入（分割代入と`for…of`の左辺も含む）、`++`、`delete`、`o.a = 1`、変更メソッド（`push`・`set`・`add`・`sort`・`delete`・`clear`など。名前で判定する）、`Object.assign(o, …)`と`Reflect.set(o, …)`。TypeScriptの`as`・`!`・`?.`が付いていても検出する                                                                                                                                                                                      | 値を関数の中に置くか、propsから計算する。ページ間で使い回す結果は`kamado/jsx`の`memo`で保持する。ページは並列にレンダリングされるので、書き換えの結果は順序に依存する |
| `@kamado-io/no-untracked-input`        | `fs`・`node:fs`・`fs/promises`・`node:fs/promises`・`fs-extra`の読み込み。`http`・`https`（`node:`付きも含む）・`axios`・`undici`のimport。`child_process`のimport。`fetch`（呼び出しのほか、`urls.map(fetch)`のような参照、`globalThis.fetch`と`const { fetch } = globalThis`も含む）と`XMLHttpRequest`。モジュールのトップレベルの`await`（`for await`も含む）。`process.env`、引数なしの`new Date()`と`Date.now()`、`Math.random()`。`import`・`export … from`・`require()`・`import()`・`import x = require()`のどれでも検出する | 必要なデータを`data.dir`のデータファイル（`.ts`）で読み込み、propsから受け取る。差分ビルドが変更を検出する                                                            |

`no-module-state`は、モジュールの読み込み時に実行される書き換えを許可する。対象は、トップレベルの文、即時実行関数（`(() => { … })()`）、トップレベルの`forEach`・`map`などのコールバックである（`ITEMS.forEach((i) => { byId[i] = i; })`で表を作るコード）。それ以外の関数の中の書き換えは、関数が呼び出される時期にかかわらず報告する。`register(() => { n++; })`のように渡した関数は、あとでレンダリング中に呼び出される可能性があるためである。

importした値については、`no-module-state`は書き換えだと判定できるもの（`config.a = 1`、`delete config.a`、`Object.assign(config, …)`）だけを報告する。`items.sort()`のようなメソッドは、ライブラリの関数（`_.set(o, 'a', 1)`）と区別できないので報告しない。

## 検出できないものと誤検出

ルールはソースコードを解析するだけで、実行はせず、型の情報も使わない。次のものは検出できない。

- propsの展開で渡される関数（`<button {...rest}>`の`rest.onClick`）
- JSXを変数に入れてから返す`async`の関数（`const el = <b />; return el;`）、`memo(async () => …)`のようにラップした関数、default exportでない名前で渡す`async`の関数
- モジュールの外の変数や、`globalThis`への書き込み
- importした値のメソッドによる書き換え（`items.sort()`）
- ここに挙げたもの以外のライブラリによる読み込みと通信（`got`、`node-fetch`、`graceful-fs`、`node:net`、`node:dns`など）、環境変数、日時、乱数

次のものは、確実に判定できなくても報告する（誤検出がありうる）。

- `onClick={handler}`のように、文字列の可能性がある名前。文字列なら、リテラルをその場に書く
- 変更メソッドと同じ名前のメソッドがある別の値（`const d = dayjs(); d.add(1, 'day')`）。ファイルで宣言した変数のメソッドは、名前だけで書き換えと判定する
- `on`で始まる属性。すべてイベントとして扱う（Reactや、kamadoのランタイムの判定と同じ）

## ESLintで使う

同じプラグインを、ESLintのflat configでも読み込める。

```js
import kamado from '@kamado-io/oxlint';

export default [
	{
		files: ['**/*.tsx'],
		plugins: { '@kamado-io': kamado },
		rules: { '@kamado-io/no-react-runtime': 'error' },
	},
];
```

## ライセンス

MIT
