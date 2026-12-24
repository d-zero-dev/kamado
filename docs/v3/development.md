# v3の開発手順

Rustのワークスペース（`crates/`）、Node側のパッケージ（`packages/kamado`と`packages/@kamado-io/oxlint`）、ベンチマーク・比較ツール（`benchmarks/`）の使い方をまとめる。仕様は`RFC.md`、設計判断の根拠は`spike-results.md`を参照。

このリポジトリの`kamado`はv3で、npmのワークスペースは`packages/kamado`と`packages/@kamado-io/oxlint`の2つである。Lernaはバージョンの管理と公開のために残している。`forcePublish`により、2つは常に同じバージョンになる。v2は正式版を公開しないままv3に移り、コードはロックした`v2`ブランチに残してある（このブランチにはない）。v2の出力と比較する必要がある処理では、公開済みのv2をnpmから取得し、比較の基準（oracle）として使う（「v2のoracle」を参照）。

## Rust

Rustのクレートはすべて標準ライブラリのみに依存する。外部クレートを足してはいけない（CIが検証する）。

```sh
cargo fmt --all -- --check
cargo clippy --locked --offline --all-targets -- -D warnings
cargo test --locked --offline --workspace
node scripts/check-rust-no-external-crates.mjs
```

前提: `cargo test`の前に、リポジトリのルートで`yarn install`を済ませておく。一部のテストは`node_modules`にあるesbuildの実行ファイルを呼び出し、見つからなければ「run `yarn install`」で失敗する。この実行ファイルは、Nodeが`esbuild`パッケージから解決する`@esbuild/<os>-<arch>`なので（`crates/kd_core/src/minifiers.rs`の`esbuild_for_tests`）、Nodeも必要である。Rustのテストが依存する`node_modules`の中身はこのesbuildの実行ファイルだけで、oracle（prettierなど）を実行時に呼び出すテストはない。oracleの出力は、`scripts/`のスクリプトで表とgolden（期待する出力を保存したファイル）に事前に書き出し、コミットしてある。コミットしないコーパスを読み込む`--ignored`のテストでは、先に`scripts/fuzz-*.mjs`でコーパスを作る（「何を更新したら、何を作り直すか」を参照）。

ツールチェーンのバージョンは`.github/actions/setup-rust/action.yml`の1か所で固定し、各ワークフローはこのactionでインストールする。バージョンの更新はRenovateがPRにし、必須チェックが成功すると自動でマージされる。必須チェックはrustfmt・clippy・`cargo test`をLinuxで実行する。新しいバージョンのrustfmtやclippyが指摘を出すと失敗するので、そのPRに修正を追加する。

手元でCIと同じバージョンを使うには、`rustup toolchain install <バージョン> --component rustfmt --component clippy`でインストールする。`yarn lint`と`yarn lint:check`のrustfmtとclippyは、`scripts/cargo-ci.mjs`がactionのバージョンを読み取って実行する。`cargo`を直接呼ぶときは`cargo +<バージョン> …`とする。

`Cargo.toml`の`rust-version`はビルドに必要な下限で、CIのバージョンとは別に手動で上げる（Renovateは上げない）。`rust-toolchain.toml`は置かない。置くと、ローカルの`stable`とは別のツールチェーンが再インストールされ、環境によっては中途半端な状態で失敗する。

## クレートの構成

| クレート    | 担当                                                                                                                                                                  | 依存するクレート               |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `kd_hash`   | SHA-256とSHA-1（gitのblob idを作るため。完全性の検査には使わない）                                                                                                    | なし                           |
| `kd_jsonc`  | JSONCのパーサーと決定的なJSON出力（`Value`型と、バッファへ直接書き込む`write_json`）、書式を保つ書き換え（`edit`）、見えない文字の判定（`is_unseen`）とそのエスケープ | なし                           |
| `kd_glob`   | globのマッチと、探索を枝刈りするための判定                                                                                                                            | なし                           |
| `kd_yaml`   | YAMLのサブセットとfront matterの分割、書式を保つ書き換え（`edit`）                                                                                                    | `kd_jsonc`                     |
| `kd_pool`   | スレッドプール                                                                                                                                                        | なし                           |
| `kd_image`  | 画像（png / jpeg / webp / avif / svg）の寸法の読み取り                                                                                                                | なし                           |
| `kd_css`    | CSSのトークナイザ・パーサー・圧縮（cssnano相当）・`@custom-media`の解決（圧縮しないときも）                                                                           | なし                           |
| `kd_js`     | TS / TSX / JSXのパーサー、型の除去、JSX → 文字列連結へのコンパイル、静的なmetaの抽出と書式を保つ書き換え（`meta_edit`）                                               | `kd_jsonc`                     |
| `kd_html`   | HTMLのパーサー、DOM、セレクタ、宣言的ルール、取り込み、挿入（DOMと、静的なHTMLへの文字列）、画像寸法の付与、整形と圧縮（1つの出力処理に統合）                         | `kd_image`                     |
| `kd_site`   | 出力パス・URLの対応付け、URLの階層（`depth`と親）、`outputPathField`、衝突、探索、メタデータのマージ、overrides                                                       | `kd_glob` `kd_jsonc`           |
| `kd_build`  | 差分ビルドのmanifest（バイナリ形式、statを先に比較するフィンガープリント）、キャッシュファイルの原子的な置き換え（`write_atomically`）                                | `kd_hash` `kd_jsonc`           |
| `kd_config` | `kamado.config.jsonc`の型・既定値・検証                                                                                                                               | `kd_glob` `kd_jsonc` `kd_site` |
| `kd_core`   | ビルドの組み立て（設定 → 探索 → メタ → 差分判定 → HTML・CSS・JS → 書き出し）、開発サーバーの中核、ページの編集（`ui`）                                                | 上のすべて                     |
| `kd_napi`   | Node-APIの接続層とアロケータ。`unsafe`を使うのはこのクレートだけ                                                                                                      | `kd_core` `kd_hash` `kd_jsonc` |

依存は一方向で、表の下にあるクレートが上にあるクレートに依存する。最上位は、表の最後の`kd_napi`である。`kd_jsonc`、`kd_glob`、`kd_yaml`は、ユーザーが書いた内容を解析するので、入れ子の深さや計算量を制限している。

## N-APIアドオン（`crates/kd_napi`）

```sh
cargo build --locked --offline --release -p kd_napi
node --test crates/kd_napi/check/load.check.mjs
```

`*.check.mjs`は、ネイティブのビルドが必要なのでVitestの対象にしていない（`yarn test`では実行されない）。

ページの編集（`ui*`。RFC §14.2）は、`yarn build`のあとに`node --test crates/kd_napi/check/ui.check.mjs`を実行し、実際のアドオンを通して確かめる。同じ処理は、コアの単体テスト（`crates/kd_core/src/ui/tests.rs`）がアドオンなしで検証する。`ui.check.mjs`は、JSONがアドオンを経由してもRFCの形式であることと、編集がディスクのファイルだけを変更することを検証する。

ファイルを書き戻す実装は3つある（`kd_yaml::edit`のfront matter、`kd_jsonc::edit`のJSONC、`kd_js::meta_edit`の`export const meta`）。書き戻しのルールは「変更しない部分のバイトを変えない」である。同じ書式で出力するoracleがないため、YAMLとTSは手書きのテストだけで検証する。JSONCは、後述の表にある`jsonc-parser`のgoldenと、結果の値だけを照合する。

ページの編集のうち、次の処理はコアの単体テストが検証する。

- ページの追加・仮想化（ファイルを削除し、URLとメタだけを残す）・実体化（仮想ページにファイルを作る）・削除と、行に必ず含まれる列: `page_tests.rs`
- 一括編集（`uiEditBatch`）: `batch_tests.rs`
- 同期のためのコアの戻り値（`uiSyncPages`・`uiSyncLocked`・`uiServer`の`syncFunctions`）: `sync_tests.rs`
- 移動の順序を決める関数: `moves.rs`の中のテスト

`batch_tests.rs`は、一括編集のコストが件数に比例することも検証する。実時間ではなく処理の回数を計測し、件数を2倍にしても回数が変わらないことを確認する（`ui.rs`の`counters`。テストのビルドにだけあり、それ以外では何もしない）。計測の対象は主に、`pages.overrides`の配列を読み込む回数、全ページを走査する回数、ページのファイルを読み戻す回数の3つである。ほかに、項目をまとめて削除する回数なども計測する。

まとめて編集する関数（`kd_yaml::edit::edit_keys`・`kd_js::meta_edit::edit_keys`・`kd_jsonc::edit::edit_members`・`Trusted::delete_elements`・`Appender`）については、それぞれのクレートのテストが、固定シードの乱数を使い、1つずつ編集した結果とバイト単位で同じになることを検証する。

件数に対する処理時間の増加は、次のように測る。実在のページ1つと空の`pages.overrides.json`のサイトに、仮想ページN件を返す取り込みのスクリプトを渡し、Nを2倍ずつ増やしながら`kamado sync <スクリプト> --yes`の時間を比べる。1ページのキーの数Kを増やす場合と、仮想ページの削除、実体化、仮想化の一括編集も、同じ方法で測る。

同期（`ui.syncFunctions`、`kamado sync`、`sync()`。RFC §14.2）は、次のテストで検証する。スクリプトは実際の子プロセスで実行する。

- 次の各部分は、それぞれの`*.spec.ts`で検証する。
  - 差分（`packages/kamado/src/sync/diff.ts`）
  - 子プロセス（`runner.ts`。IPCを閉じた子プロセスを停止することは`runner-closed-channel.spec.ts`、スクリプトが起動したプロセスも停止することは`runner-process-group.spec.ts`。`kamado`自体が終了する場合は、`runScript`を別のプロセスで実行して確かめる）
  - 未コミットの確認（`unsaved.ts`。実際のgitを使う）
  - 処理の流れ（`session.ts`）
  - 画面向けのサーバーの処理（`controller.ts`、`ui/app.ts`の`/api/sync...`）
  - CLI（`command.ts`。`--out`のファイルの書き込みは`out-file.spec.ts`）
  - `sync()`の`signal`による中止（`sync.ts`）: `sync-signal.spec.ts`
  - 画面の端末を閉じたとき（SIGHUP）に、実行中のスクリプトが停止すること（`ui/start.ts`）: `ui/start-hangup-sync.spec.ts`
- 範囲（`select`）と書き出しの差分（`compare.ts`）: `compare.spec.ts`
- スクリプトの形式と、書き出しのライフサイクル（確認のあいだ終了せずに待機する子プロセス、`write`の失敗とキャンセル）: `script-shapes.spec.ts`
- 書き出しの流れ（`session.ts`・`controller.ts`・`command.ts`）: `export-flow.spec.ts`
- 画面（`client/src/sync-view.tsx`）の状態ごとの描画: `sync-view.spec.tsx`

`select`つきの取り込みと書き出しは、`yarn build`のあとに`node --test crates/kd_napi/check/sync-select.check.mjs`を実行し、実際のコアを通して確かめる。検証する内容は次のとおり。

- 範囲の外のキーとページが変わらない。
- 同じ取り込みをもう一度実行すると変更なしになる。
- 書き出しは確認の前に何も書き込まず、サイトのファイルを変更しない。
- 確認のあいだにファイルが変わった場合は書き込まず、変わらなかった場合は書き込む。

同期が正しく動作するために必要な次の性質は、`yarn build`のあとに`node --test crates/kd_napi/check/sync.check.mjs`を実行し、実際のコアで書き戻して確かめる。

- 渡された一覧をそのまま返すと、変更なしになる。
- 適用したあとの一覧は、戻り値と一致する（`url`・`virtual`・`meta`）。
- 適用した直後に同じ戻り値をもう一度渡すと、変更なしになる（URLの入れ替えを除く）。
- スクリプトが失敗した場合と、途中でファイルが変わった場合は、1バイトも変更しない。
- 引用符・バッククォート・`${}`・`*/`・改行・`---`・`__proto__`・見えない文字（双方向制御文字、ゼロ幅スペースなど。エスケープで書き込む）を含む値とキーは、読み戻しても同じになる。ただし`export const meta`では、`__proto__`のキーを、最上位でも値の中でも書き込まずに拒否する。

ケースは固定シードの乱数で作るので、失敗したときにシードを特定できる。

各シードは、`ui`の設定がないサイトと、一部のキーの`ui.keys.<key>.newKeyOrigin`を`overrides`にしたサイトの両方で実行する。書き込み先が違っても一覧は同じになるので、後者では次の点も確かめる。

- 実在のページの各キーは、あるべき場所（`pages.overrides`の項目・sidecar・ページのファイルのいずれか1つ）にだけある。
- 新しいキーを`pages.overrides`に書くシードでは、そのファイルが途中で変わった場合に全体を拒否する。

ページの編集や一覧を変えたときに同期が追従しているかは、`sync/coverage.spec.ts`が`diff.ts`の`EDIT_OPS`・`ENTRY_FIELDS`の表をコアのソースと比較して検査する（`CLAUDE.md`の「連動して変える箇所」）。

画面の各部をつなぐ処理（`app.tsx`の同期ボタンとダイアログ）にはテストがなく、不具合はブラウザでの確認でしか見つけられない。同期の操作を設定したgitのサイトで`kamado ui`を開き、次の点を確かめる。

- 「同期」ボタンの操作の一覧が表示され、言語を切り替えるとラベルも切り替わる。
- 実行中にログが表示され、キャンセルできる。
- 差分の確認に件数のタブが表示される。件数が0のタブは薄く表示され、押せない。未コミットの変更があるファイルを削除する差分では、警告が表示される。
- 「適用」のあとの一覧と状態欄が正しい。
- 失敗したときに、メッセージ・詳細・ログ・「もう一度実行」が表示される。
- 戻り値が不正なときに、修正が必要な点の一覧が表示される。
- 実行中に`Escape`かキャンセルのボタンを押すと、停止せずに確認（「続ける」と「同期をキャンセルする」）が表示される。`Escape`でも「続ける」に戻る。
- 書き出しが、次のように動作する。
  - 差分の確認に外部データが変わることが表示され、承認の前には何も書き込まれていない。
  - `read`のない書き出しでは、対象の件数だけが表示される。
  - 「書き出す」のあとに`writing`の表示になり、完了すると状態欄に表示される。
  - `write`の実行中にキャンセルすると、書き出し先が途中までしか書き換わらない可能性があることが、確認に表示される。
  - 差分の確認の「キャンセル」では、確認を表示せずにダイアログがただちに閉じ、待機していた子プロセスが停止する。実行中の「キャンセル」では確認を表示する。

`kamado sync <name>`は、端末がある場合、端末がない場合、`--yes`を付けた場合の3通りで実行する。

シグナルで止めたときの`cli.ts`の動作（質問の中止と終了コード、閉じた端末やパイプの読み手への書き込みの失敗）は、`yarn build`のあとに`node --test crates/kd_napi/check/sync-signals.check.mjs`を実行し、実際のアドオンとCLIを通して確かめる。このテストの端末は作り物なので、端末を閉じたときに固まらないことは、実際の端末でしか確かめられない。`cli.ts`の起動の処理かシグナルの処理を変えたら、終わらない`read`のスクリプトと差分を返すスクリプトを用意する。次の場面で端末のウィンドウを閉じて、`ps`で`kamado`とスクリプトのプロセスが残っていないことを確かめる。

- `kamado sync`でスクリプトの実行中（出力を`2>&1 | cat`に渡した場合も）
- `kamado sync`の`[y/N]`の質問中
- `kamado ui`で同期の実行中

10万ページの計測には、front matterだけのHTMLを100個ずつのディレクトリに置いたサイトを使えばよい（`benchmarks`の生成器は使わない）。一覧の取得（`uiSyncPages`）が約0.1秒、スクリプトに`pages`を渡して戻り値を受け取る処理が約0.5秒、差分が約0.6秒になる。編集できないキーの取得（`uiSyncLocked`）は、10万件で約25秒かかる。ただし取得するのはキーを書き換えるページだけなので、1,000ページを変えるなら全体で2〜3秒になる。

ページの一覧（`kamado pages`・`pages()`。RFC §14.1）では、`Value`のツリーを作らずに、`&Page`から1つのバッファへ一覧の文字列を直接書き込む（`crates/kd_core/src/page_map.rs`の`write_entry_open`）。コアは件数と警告を一覧とは別に返し（`page_list`）、アドオンの`pages`は`{ summary, map }`を返すので、`kamado pages`は一覧を読み込み直さない。出力は、テストが`Value`のツリーで組み立てた基準（`oracle_entry`）の全文と照合する（`page_map.rs`と`ui/sync_tests.rs`）。

アドオンの戻り値の形式、警告が配列で渡されること、計画の失敗が例外になることは、`yarn build`のあとに`node --test crates/kd_napi/check/pipeline.check.mjs`を実行し、実際のアドオンを通して確かめる（Vitestのspecは`native`を差し替えているので、形式の不一致を検出できない）。

一覧の項目を足すときは、書き出す関数（`write_entry_open`）、基準（`oracle_entry`）、同期の表（`ENTRY_FIELDS`。`packages/kamado/src/sync/diff.ts`）の3か所を直す。`sync/coverage.spec.ts`は、`write_entry_open`の文字列から項目を読み取って表と比較する。

相対パスの`cacheDir`の基準（APIは設定ファイルのディレクトリ、CLIの`--cache-dir`はcwd。RFC §13）は、`yarn build`のあとに`node --test crates/kd_napi/check/cache-dir.check.mjs`を実行し、実際のアドオンとCLIを通して確かめる。

`data`のキー単位の依存（RFC §11）は、`node --test crates/kd_napi/check/data-keys.check.mjs`を実行し、同じく実際のアドオンとCLIを通して確かめる。対象は、参照したキーが変わったページだけを再レンダリングすることと、`--verify-deps`が状態を持ち越すページを検出することである。実行するデータファイル（RFC §3.2。実行・`readFile`・`maxAge`・時間制限・失敗・ディスクのキャッシュ・開発サーバー）も、同じ前提（`cargo build --release -p kd_napi`と`yarn build`）で`node --test crates/kd_napi/check/data-scripts.check.mjs`を実行して確かめる。

10万ページで計測するときは、`node benchmarks/v3/generate-jsx-fixtures.ts --pages=100000 --out=<dir>`で作ったサイトに`kamado build --incremental`を2回実行する。次に、使われていないキーのファイルを`data.dir`に足して内容を変え、もう1回実行する（全ページが`cached`になることを確かめる）。

`kamado ui`の画面は`packages/kamado/client`（React）にある。`yarn build`が型を検査し、`scripts/build-ui.mjs`がesbuildで`packages/kamado/dist/ui`にバンドルする（`yarn dev`では画面は再ビルドされない）。Reactは`packages/kamado`のdevDependenciesで、バンドルに含まれるので、パッケージの実行時の依存は増えない。

画面のロジックはDOMに依存しない関数（`client/src/logic/`）に分けてVitestで検証し、サーバー（`src/ui/`）は`app.request`で検証する。小さなコンポーネント（`column-menu.tsx`・`options-dialog.tsx`）は、`react-dom/server`でHTMLにレンダリングして検証する（`client/src/*.spec.tsx`。操作は検証しない）。サーバーが実際のコアの戻り値を正しく中継し、絶対パスを出力しないことは、`ui.check.mjs`が実際のアドオンで検証する。画面が参照するJSONの項目も、このテストで固定する。配布物に画面が含まれていることは、`node scripts/check-package-ui.mjs packages/kamado`が検証する。ローカルでは`yarn build`のあとに実行し、publishのワークフローでは、展開したパッケージに対して実行する。

画面の設定の保存（`packages/kamado/src/ui/settings.ts`）は、一時ディレクトリのファイルを使ってVitestで検証する。対象は、同時に保存しても項目が失われないこと、破損したファイルの退避、新しいバージョンのファイルに書き込まないこと、パスがブラウザに渡らないことである。`kamado ui-settings`は、`KAMADO_UI_SETTINGS`に一時ファイルを指定して試せる。ルートの`vitest.config.ts`も、同じ環境変数に一時ディレクトリのファイルを指定している。設定ファイルを明示しない`ui()`のテストが、実行する人の`~/.config/kamado/ui-settings.json`を読み込んだり、破損したファイルを退避したりするのを防ぐためである。表示言語の辞書（`client/src/i18n/messages.ts`）は、両言語に同じ項目があることをVitestで検証する。

`ui.check.mjs`は、一時的なリポジトリで`git init`・`git commit`を実行し、`/api/diff`と`/api/revert`（HEADとの差分）も検証する。`packages/kamado/src/ui/head*.spec.ts`と同じく、`git`の実行ファイルが必要である。

一括編集（`uiEditBatch`）を呼び出すのは同期（`packages/kamado/src/sync/session.ts`）だけで、表の編集からは呼び出さない。ブラウザでは、前述の同期の確認の中で確かめる。

画面の描画と操作は、ブラウザで確かめる（操作を検証するコンポーネントのテストはない）。ブラウザは、Invoker Commands API（`commandfor`・`command`）に対応したChrome 135以降、Firefox 144以降、Safari 26.2以降を使う。セルの文字は、透明なボタンを重ねているのでドラッグでは範囲選択できない（選びたいときはダブルクリックで編集に入る）。

`benchmarks/v3/generate-jsx-fixtures.ts`でサイトを作るか、front matterのあるHTMLを数千ページ置いたサイトを作り、`kamado ui --no-open --port <n>`を起動してchrome-devtoolsで開く。そのうえで、次の点を確かめる。

表示とセルの操作:

- 1画面を5,000行にして、初回の表示（目安は1秒未満。500行で約130 ms）、矢印キーでの移動、セルの編集から表示までの時間を測る。
- セルを押すと選択され、ダブルクリックで編集に入る。真偽値のチェックボックスを押すと値が反転する。

ソート:

- 列のメニューで、昇順・降順・解除を選べる。
- メタの`order`の列は、どのページにも書かれていなくても表示される。この列では昇順・降順を選べない。
- 並べ替えを解除したまま`order`の値を変えると、行がその場所へ移動する。ほかの列で並べ替えているときは、行が移動しない。
- 1画面を100行にして、行が別のページへ移動する値にすると、そのページが開き、フォーカスが同じ行の同じ列に残る。検索で絞り込んでいて行が検索結果から外れるときは、ページは切り替わらず「このページには表示されていません」が表示される。
- `aria-sort`が変わる。ページを送っても、全件を対象にした並び順になっている。検索と組み合わせられる。開き直しても並べ替えが保持される。
- 10万ページのサイトでは、`sort`を指定した表示の時間も測る。

列の固定・並べ替え・幅（見出しの`⋮`と`Alt+↓`のメニュー、見出しのドラッグ、右端のドラッグ）:

- 固定した列が、横にスクロールしても左端に残る（5,000行の下部までスクロールしたときも確かめる）。
- ドラッグの途中で、行の再描画によって動作が遅くなることがない。
- 開き直しても、並び順・固定・幅が保持される。
- 固定した列と固定していない列の境界を越える移動は、ドラッグでも「左へ移動」「右へ移動」でもできない。
- メニューをキーボードだけで開いて使え、`Esc`で元の場所にフォーカスが戻る。
- 並べ替えや幅の変更が、状態の表示（`role="status"`）で通知される。

値の編集:

- 真偽値のチェックボックスを、クリックと`Space`で切り替えられる。
- リストの追加・削除・上下への移動・JSONへの切り替えで、編集欄が閉じない。
- 列のメニューで選択肢の列にすると、選択肢が既存の値から作られる。
- セレクトボックスと複数選択で保存できる。選択肢にない値は書き換えられない。開き直しても選択肢が保持される。
- 10万ページのサイトでは、`uiValues`の時間も測る。

HEADとの差分（`git`のリポジトリにしたサイトで、値の変更、キーの追加と削除、新しいページのファイルの追加をしてから確かめる）:

- 変更・追加・削除を示す帯が、セルの左端に青・緑・赤で表示される（ライトとダークの両方）。
- 帯を押すか`Alt+Backspace`を押すと確認のダイアログが表示され、戻すと帯が消える。戻すときに書き込まれるファイルが、ダイアログに表示される。
- コミットして「読み直す」を押すと、帯が消える。
- 列のメニューの項目、ラベル、凡例が表示され、全行が同じ高さになっている。
- ブランチを切り替えたあとは、`headMoved`になり、何も書き込まれない。
- 10万ページのサイトでは、`POST /api/diff`（5,000行）の時間を測り、ページを送るときにファイルを読み込み直さないことも確かめる。

ページの追加・仮想化・削除（`pages.overrides`を設定したサイトと、設定していないサイトの両方で確かめる）:

- 「ページの追加」で、`inputPath`だけ・URLと`inputPath`・URLだけ（仮想ページの確認が表示される）の3通りを足すと、足したページに移動する。
- `inputPath`のセルを空にすると「仮想化」「削除」「キャンセル」が表示される。削除されるファイルの名前が表示され、最初のフォーカスは「キャンセル」にある。`pages.overrides`のないサイトでは「仮想化」を押せない。
- `virtual`のチェックボックスを、クリックと`Space`でオン・オフを切り替えられる（オンにするときだけ確認が表示される）。
- 仮想ページの`inputPath`にパスを書くと、ファイルが作成され、メタがファイルへ移動する。
- `url`のセルを空にすると、削除の確認が表示される。
- `order`・`outputPath`・`parent`・`depth`の列は読み取り専用で、列のメニューから並べ替えられる。
- 凡例は表の下にあり、差分のマークの有無が変わっても表の行の位置が動かない。
- 10万ページのサイトでは、`pages.overrides`に項目を追加・削除する編集の時間も測る（計画の再読み込みを含む）。

言語・設定・アクセシビリティ・失敗からの回復:

- 表示言語が自動で判定され（ブラウザの言語を変えて開く）、切り替えられる。
- 設定が保存され、開き直しても保持される。
- キーボードだけで編集でき、スクリーンリーダーにgridとして認識される（`take_snapshot`）。
- 保存の失敗（ファイルを画面の外で書き換えて`conflict`を起こす）から回復できる。

`ui.keys`を書いたサイト:

- 見出しが`label`になる。ホバーするとキーの名前と`description`が表示され、列のメニューの先頭にも同じ文が表示される。
- 選択肢のダイアログと、保存・失敗のメッセージでは、列の名前が`label`で表示される。
- 言語を`ja`と`en`で切り替えると、訳も切り替わる。
- `label`のないキーと固定の列は変わらない。

画面の各部をつなぐ処理（`app.tsx`）にはテストがなく、不具合はこの確認でしか見つけられない。

`ui.keys`の項目を足すときや変えるときは、`schema.json`・`kd_config`・コアの戻り値・`ui.check.mjs`・RFC §14.2・READMEを同じPRでそろえる。`ui.defaultKeyOrder`・`ui.defaultFixedKeys`（列の既定）も同じである。さらに、画面が読み込むHTMLの`<meta name="kamado-column-defaults">`（`ui/app.ts`と`client/index.html`）と、`layout.ts`の`stateOf`の第2引数をそろえる。次の2つは定義が2か所にあり、片方を変えたらもう片方も変える。

- 1画面の行数の既定500: `src/ui/settings.ts`と`client/src/logic/column-defaults.ts`
- `ColumnDefaults`の型: `src/ui/app.ts`と`client/src/logic/layout.ts`

列の既定は、`ui.defaultKeyOrder`と`ui.defaultFixedKeys`を書いたサイトをブラウザで開き、次の点を確かめる。

- 保存した設定がないときに、既定の並び順と固定で表示される。
- 設定を保存した項目（`order`・`pinned`のどちらか）だけは保存した設定が優先され、もう一方は既定のままになる。
- 設定の読み込みに失敗したとき（`KAMADO_UI_SETTINGS`に破損したファイルを指定する）も、既定どおりに描画される。
- 現在のサイトにまだないキーを既定に書いても、列は表示されない。並び順を保存しても、そのキーは保持される。
- キーに`"`・`<`・`&`を含む列を既定に書いても、画面の表示や動作に問題が生じない（キーをHTMLの属性に埋め込むため）。

「既定に戻す」ボタン（フッター。`app.tsx`の`confirmReset`と`reset-dialog.tsx`）は、ブラウザで次の点を確かめる。

- フッターに凡例と並んで表示される。凡例のないサイト、凡例が複数行になる狭い幅、日本語の画面でもレイアウトが崩れない。
- 確認のダイアログが表示され、最初のフォーカスが「キャンセル」にある。確定したときは`onCancel`が呼び出されず、閉じるとフォーカスが表に戻る。
- 確定すると、列・並べ替え・行数・選択肢の列が設定ファイルの既定に戻り、`ui-settings.json`の`columns`・`sort`・`kinds`が削除される。言語の設定は保持される。

panicの確認（`panic.check.mjs`）だけは、意図的にpanicする`panicCheck()`を加えた別のビルドを使う。公開するアドオンには、この関数を含めない（Cargoのfeature `panic-check`）。

```sh
cargo build --locked --offline --release -p kd_napi --features panic-check --target-dir target/panic-check
node --test crates/kd_napi/check/panic.check.mjs
```

アドオンの関数がpanicしても、Nodeのプロセス全体は異常終了せず、`kamado: internal error (a panic in the native core): <メッセージ>`というJSの`Error`が投げられる（`crates/kd_napi/src/lib.rs`の`guard`）。この`Error`の`code`は`KAMADO_PANIC`である。panicをJSの例外に変換するために、リリースのプロファイルは`panic = "unwind"`で、ハンドラは`extern "C"`ではなく通常のRustの関数にしてある（`extern "C"`の境界でpanicすると、`guard`に届く前にabortする）。`unwind`にしたことでアドオンのサイズは約19%増えた（2.85 MBから3.40 MB、macOS arm64）。3000ページのビルド時間は、ばらつきの範囲を超える変化がなかった。

panicは、途中まで更新した状態を残す可能性がある。開発サーバーのハンドルでpanicすると、そのハンドルに「使えない」というフラグが付き、その呼び出しと以降の呼び出しは`code`が`KAMADO_SERVE_POISONED`の`Error`を投げる（`crates/kd_napi/src/serve.rs`。使えないかどうかを判定するのはこのファイルだけである）。開発サーバー（`packages/kamado/src/server/app.ts`）は、この`code`を受け取ると`serveOpen`でハンドルを開き直す。レンダリングワーカーも停止し、コンテキスト全体を再送させる。そのリクエストには500を返す。同時に失敗したリクエストがあっても、開き直すのは1回である。開き直せなかったとき（設定が編集中で読み込めないなど）は、1秒の間は同じ失敗を返し、リクエストのたびに計画を再作成することはしない。ほかのハンドル（別のプロジェクトの開発サーバーやビルド）は、引き続き使える。

ビルドのハンドル（`crates/kd_napi/src/session.rs`）にはフラグを付けない。`prepare`は処理の最後にハンドルを表に登録し、`finish`は最初に表から外すので、panicしても中途半端な状態が残らない。ビルドのJS側は、失敗すると`abort`で表から外す。

## Node側のパッケージ（`packages/kamado`）

v3の本体パッケージ（`packages/kamado`、npm名`kamado`）である。CLI、`build()`/`start()`/`pages()`/`ui()`/`sync()`、JSXのレンダリングワーカー、開発サーバー（hono）、esbuildの呼び出し、アドオンの読み込みを含み、ランタイム依存は`esbuild`と`hono`/`@hono/node-server`だけである。使い方は`packages/kamado/README.md`を参照。設定の補完用に`schema.json`を同梱している（キーは`kd_config`のテストが双方向に照合する）。

```sh
cargo build --release -p kd_napi   # アドオンを先に作る
yarn build                         # TypeScriptをコンパイル
node packages/kamado/dist/cli.js build --config path/to/kamado.config.jsonc --verbose --incremental
```

アドオンは、`KAMADO_NATIVE_ADDON`で指定したファイルを使う。指定がなければ`target/release`、`target/debug`の順に探す。

## Node側のパッケージ（`packages/@kamado-io/oxlint`）

`kamado/jsx`のTSXに向けたoxlintのルールである（npm名`@kamado-io/oxlint`。`kamado`と同じバージョンで公開する）。kamadoは1回だけHTMLにレンダリングしてJavaScriptを配信しないので、意味のないコードをエラーにする。対象は、`react`の値、関数の`onClick`、`'use client'`、`async`のコンポーネント、モジュールの変数の書き換え、コンポーネントの中の`fs`と`fetch`である。ルールの一覧と使い方は`packages/@kamado-io/oxlint/README.md`を参照。

```sh
yarn build                                    # tscでdist/ を作る
yarn vitest run packages/@kamado-io/oxlint    # ルールのspecと、実際のoxlintを実行するspec
```

テストは2層ある。ルールはoxlintとESLintに共通のAPIで書いてあるので、ルールごとのspec（`src/rules/*.spec.ts`）は、ESLintの`Linter`でJSとJSXの範囲を検証する。`src/oxlint.spec.ts`は、実際のoxlintを子プロセスで実行して、TypeScriptの構文（`import type`など）、パッケージ名でのプラグインの解決（`exports`と`dist/`）、`overrides`、設定ファイルの2つの形式（`.oxlintrc.json`と`oxlint.config.mts`）を検証する。

期待する結果は、`fixtures/app/`のファイルに`// ✗ ルール名`の注釈で書く（行末のコメントはその行を、単独のコメントは次の行を指す）。ルールを足すときは、ルールのspecと、`invalid.tsx`への注釈つきの例を足す（`oxlint.spec.ts`が、すべてのルールが`invalid.tsx`で報告されることを検証する）。oxlintは`dist/`を読み込むので、specを実行する前に`yarn build`が必要である。

ルールの名前は`@kamado-io/<ルール>`で、`meta.name`が接頭辞になる（`@d-zero/oxlint-plugin`の`@d-zero/no-click-event`と同じ形式）。

バージョンの上げ方（安定版から）は次のとおり。ルールの追加と、既存のルールの検出範囲の拡大は、マイナーとして扱う。ルールの削除、名前や`messageId`の変更、報告の縮小（検出していたコードを検出しなくなること）は、メジャーとして扱う。このパッケージには`recommended`がなく、利用者がルールを自分で挙げるので、新しいルールは自動では有効にならない。既存のルールの拡大では、同じ名前のまま新しい報告が出るので、利用者のlintが失敗するようになることがある。そのため、変更の説明（コミットの本文）に、新しく報告されるコードを書く。`kamado`と同じバージョンで公開するので、このパッケージだけの変更でも、バージョンは`kamado`と一緒に上がる。

`eslint`（このパッケージのdevDependencies）は、`.github/renovate.json`のグループに入れていない。型とルールのspecにだけ使うので、バージョンが上がってもビルドと型検査は通るためである。`oxlint`は、ルートの`oxlint-tsgolint`と同じ`oxlint`のグループに入っている（ルートのlintが使うバージョンとそろえる）。`oxlint`が上がると、`oxlint.spec.ts`の期待する結果（行とルール）が変わることがある。その場合はRenovateのPRの中で直す。

新しいパッケージの最初の公開は、パッケージごとに1回だけ手作業で行う。npmのTrusted Publishingは、まだnpmにないパッケージには設定できない。そのため、新しいパッケージ（`@kamado-io/oxlint`もこれに該当した）は、最初のバージョンだけを次の手順で公開する。**そのパッケージを含む最初のRelease PRをマージする前に**済ませる（npmにないパッケージがあると、`release-automation publish`は何も公開しないうちに拒否する）。

1. 古い成果物がtarballに入らないように、`packages/@kamado-io/oxlint/dist`を消してから`yarn build`し、`yarn workspace @kamado-io/oxlint pack --out "$PWD/kamado-io-oxlint.tgz"`でtarballを作る。バージョンは`package.json`の現在のバージョンで、`lerna.json`と同じである。
2. `@kamado-io`に権限のあるアカウントで`npm login`し、`npm publish ./kamado-io-oxlint.tgz --access public --tag <dist-tag>`を実行する。dist-tagは、`release-automation`が公開に付けるものと同じにする（`.github/release-lines.json`の、そのパッケージを公開する系列の`distTag`。現行系列は`latest`）。自分のディレクトリに置いたtarballだけを使い、公開したら消す。
3. npmのTrusted Publisherを登録する。登録する内容は、GitHub Actions、リポジトリ`d-zero-dev/kamado`、ワークフロー`publish.yml`、Environment`release`である（`npm trust github <パッケージ> --file publish.yml --repository d-zero-dev/kamado --environment release --allow-publish`。npm 11.19以降）。2FAが必要なので、ターミナルのアプリで実行する。登録のあとで、OIDCのトークン交換が通ることを確かめる（`npm trust list`の表示が正しくても、レジストリの内部で有効になっていない登録がある）。

手作業で公開したバージョンにはprovenanceが付かない（npmがprovenanceを付けるのは、CIのOIDCで公開したときだけである）。次のバージョンからは、Release PRをマージすると、同じワークフローがprovenance付きで公開する。

## テストの時間の制限

`yarn test`（Vitest）のテストとフックの制限は、すべて`vitest.config.ts`の10分である。`vitest`を直接起動しても同じになる。この制限は、終わらないテストを止めるためにあり、遅いテストを見つけるためのものではない。

テストやフックに個別の制限は書かない（lintがerrorにする）。負荷の高いマシンでは、重いテストに限らず、どのテストも長く止まることがある（ふだん0.2秒のテストが207秒かかった例がある）。そのため、所要時間に合わせた制限を付けても、必要な長さは予測できない。SAP HANAの約700件のシステムテストを調べた研究でも、負荷などで起きる時間切れのうち、テストごとに最適化した制限で防げたのは80%で、全体で1つの長い制限では99.5%だった（[Berndt et al., ICSE-SEIP 2024](https://arxiv.org/abs/2402.05223)）。

何かが起きるのを待つ処理には、`waitFor`を使う（「lint」を参照）。待ちの失敗は、テストの制限を待たずに30秒で報告される。操作が決まった時間内に間に合うことを、テストの前提にしない。たとえば処理の途中で取り消すテストには、数百ミリ秒で終わる処理ではなく、取り消されるまで終わらない処理を使う。

製品が`git`の応答を待つ時間（`kamado ui`のヘッダーは2秒、差分は10秒など）も、負荷の高いマシンでは超えることがある。そのため、`vitest.config.ts`が環境変数`KAMADO_GIT_TIMEOUT_MS`（`packages/kamado/src/git-timeout.ts`）で、Vitestのすべてのテストの待ち時間を10分にしている。`node --test`で実行する`crates/kd_napi/check/*.check.mjs`は`vitest.config.ts`を読み込まないので、製品の既定の時間で動く。負荷の高いマシンで実行するときは、この環境変数をミリ秒で指定する。製品の既定の時間を検査するテストでは、`vi.stubEnv('KAMADO_GIT_TIMEOUT_MS', '')`で元に戻す。

Vitestがワーカー（テストファイルを実行するプロセス）の起動を待つ時間は、Vitestのソースに固定された60秒と90秒で、設定では変えられない。負荷がとても高いと、起動が間に合わなかったファイルが`Failed to start forks worker`で失敗する。これは`vitest.config.ts`の制限とは別の時間切れで、そのファイルのテストは1件も実行されていない。負荷を下げてから実行し直す。

Rustのテストでも、処理が遅くないことを実時間では検査しない。負荷の高いマシンでは、ふだん1秒以内に終わるテストが40秒以上かかることがある。上限を広げると、遅い実装に戻っても成功してしまう。代わりに、同じ処理を何回したかを`counters`（`kd_core`の`ui.rs`と、`kd_html`・`kd_jsonc`・`kd_css`の`counters.rs`。テスト以外のビルドでは何もしない）で数え、入力の大きさから決まる回数と比べる。例外は`crates/kd_css/tests/units.rs`の2件で、極端に遅くないことだけを10分の上限で検査する。1件は、`tests/`から回数が見えないので、回数を`src/merge.rs`のテストが検査する。もう1件（深い入れ子など）は、性質の異なる10種類の入力をまとめて試し、数える処理を1つに決められない。

CIのテストのジョブ（`test.yml`の`test`と`full-ci.yml`の`test-macos`）は、全体で60分を超えると打ち切る。止まるテストが複数あっても、ランナーを長く占有しないためである。

負荷は、macOSでは`taskpolicy -b yarn test`（CPUとディスクの割り当てを絞る低い優先度）で再現できる。

## 必須チェック`ci-ok`

`.github/workflows/test.yml`の`ci-ok`は、`needs`のジョブの`test`と`rust-test`が`success`で、`commit-check`が`success`か、PR以外のイベントでの`skipped`のときだけ成功する。`commit-check`はPRでだけ実行するので、merge queueと`sync/**`では`skipped`になる。`needs`に条件付きのジョブを足すときは、スクリプトの`skipped`を許す例外にも足す。ランナーが割り当てられずに実行されなかったジョブは、`needs.*.result`の`failure`/`cancelled`に現れないことがあるので、この実行のジョブの`conclusion`もAPIで読む。ジョブidで照合するので、`needs`のジョブには`name:`・matrix・`uses:`を付けない。`lines-check`（単独で必須チェック）と`ci-ok`以外のジョブは、すべて`needs`に入れる（specが検査する）。`scripts/ci-ok.spec.ts`がこのスクリプトを`bash`と`jq`で実行するので、`yarn test`には`jq`が必要である。

PRとmerge queueのCIは、macOSを使わない。GitHubのmacOSのランナーは不足していて、割り当てられずに失敗することが多いためである。macOSでは、毎晩の実行とRelease PRのFull CI（`full-ci.yml`）で、`rust.yml`と`yarn test`を実行する。macOSに関わる変更をマージ前に確かめるときは、`gh workflow run full-ci.yml --ref <ブランチ>`でFull CIを起動する。

## lint

`yarn lint`（修正あり）と`yarn lint:check`（修正なし。CI）は、oxlint（型情報つき）、stylelint、markuplint、oxfmt、textlint、rustfmt、clippyをこの順に実行する。ESLint・Prettier・cspellは使わない。

- 型情報つきのoxlint: `lib/*.d.ts`などの宣言を読み込むので、`yarn build`のあとに実行する。pre-commitのoxlintは型情報なしで実行されるので、型情報を使うルールの違反はCIで初めて報告される。
- `oxlint --disable-nested-config`: `packages/@kamado-io/oxlint/fixtures/app/`には、`.oxlintrc.json`と`oxlint.config.mts`の両方がある（どちらでも同じ報告になることを`oxlint.spec.ts`で検証するため）。oxlintは1つのディレクトリに両方あると設定の読み込みで失敗するので、ルートのlintでは入れ子の設定を探索しない。対象外の指定は`oxlint.config.mts`の`ignorePatterns`に書く。
- 待ち時間（`no-restricted-properties`。specと`*.test-util.ts`）: `vi.waitFor`・`vi.waitUntil`・`expect.poll`はerrorにする。どれも1秒で打ち切られ、負荷の高いマシンでは失敗するためである。何かが起きるのを待つときは、`packages/kamado/src/wait-for.test-util.ts`の`waitFor`（10ミリ秒ごとに調べ、最長30秒待つ）を使う。
- `repo/no-test-timeout`（`scripts/oxlint-plugin.mjs`。specと`*.test-util.ts`）: テストやフックに書いた個別の制限（最後の引数、オプションの`timeout`、`vi.setConfig`の`testTimeout`と`hookTimeout`）をerrorにする。同じファイルの定数に書いたオプションも調べる。`vitest`から別の名前で`import`した関数と、ほかのファイルのオプションは調べない。理由は「テストの時間の制限」を参照。`scripts/oxlint-plugin.mjs`は、このリポジトリだけで使うoxlintのルールを置くファイルである。
- `@d-zero/no-click-event`: ボタンのクリックの処理には`command`/`commandfor`（Invoker Commands API）を使い、`onClick`・`addEventListener('click')`は書かない。リポジトリ全体でerrorにしている。`kamado ui`の画面（`packages/kamado/client`）のmarkuplintでも、`security/no-event-handler-attr`を`click`だけに絞って同じことを検査する（`.markuplintrc.json`）。`onChange`・`onKeyDown`などその他のイベントは許可する。markuplintのReactの仕様に属性として定義されていないイベント（`onDoubleClick`・`onPointer*`）は、`no-unknown-attr`の`allowAttrs`に挙げてある。新しいイベントを使うときは、`allowAttrs`に足す。
- markuplint: 対象は`packages/kamado/client`である。`@d-zero/markuplint-config`の`index`はclassの命名（`l-`/`p-`/`c-`）を含むので、`base`と`jsx`だけをextendsする。`index.html`はReactがコンポーネントを描画する先のHTMLで、`h1`は`app.tsx`が描画するので、`a11y/required-h1`をこの1ファイルだけ無効にしてある。ポインタ専用のボタン（`aria-hidden="true"`と`tabIndex={-1}`。`grid-row.tsx`の`cell-hit`と`check`）は、設計上、支援技術に公開しないので、`a11y/wai-aria/interaction-in-hidden`をその形のボタンだけ無効にしてある（`nodeRules`）。設定ファイルはJSONでコメントを書けないので、理由をここに書く。
- stylelint: 対象は`packages/**/*.css`である（現在は`kamado ui`の`style.css`だけ）。`@d-zero/stylelint-config`の`base`と`order`をextendsする。`base`はルートの`stylelint.base.mjs`を経由して読み込み、インストール済みのstylelintにないルール（`declaration-block-single-line-max-declarations`）を1つ除いている。`base`では、論理プロパティ（`margin-inline-start`、`inset-block-start`など）と個別のtransformプロパティ（`translate`、`rotate`）の使用が必須になる。`values`（`display`・`flex`・`z-index`・単位の表記）と`name`（classの命名）は入れていない。
- 抑制: oxlintのルールと実装が合わないために抑制した箇所には、行の抑制（`oxlint-disable-next-line <ルール> -- <理由>`）か、ファイルの先頭の抑制に理由を書く。`jsx/runtime.ts`の`typescript/no-base-to-string`は、Reactの` + value`と同じ変換（`valueOf`が先）を保つために、ファイル全体で無効にしてある（`String(value)`では、`valueOf`のあるオブジェクトで結果が変わる）。文字列の`[...text]`は、UTF-16で2単位になる文字を分割しないために使っている（`unicorn/prefer-spread`と`typescript/no-misused-spread`が矛盾するので、後者を行ごとに無効にしてある）。
- `@d-zero/eslint-config`と`eslint`: `scripts/pug-to-tsx-types.spec.ts`が、変換器の出力するimportの並び順を`import-x/order`で検証するので、oracleとしてルートのdevDependenciesに残している。`yarn lint`では使わず、Renovateの対象からも外してある。ルートの`eslint`も、設定が固定するバージョンのままにする。ESLint専用だったルール（`import-x`・`sort-class-members`・`eslint-plugin-regexp`・`#private`の強制）はoxlintに移していない。

## 何を更新したら、何を作り直すか

テーブルとgoldenファイルは、v2が使っていたライブラリ（oracle）の出力から作ってコミットしている。実行時はそのライブラリに依存しない。oracleのバージョンは、v2に合わせて固定する方針である（「v2のoracle」）。例外は`mdn-data`と`jsonc-parser`である。この2つはv2からバージョンが決まらないので、Renovateが上げる（後述）。バージョンを変えたときは、次のスクリプトを実行して差分を確かめる（スクリプトの先頭のコメントに詳細がある）。oracleを入れる場所（ルートの`devDependencies`）は「v2のoracle」を参照。

| 契機                                                                                                                                                                                                                                                                                                                                                  | 実行するスクリプト                         | 書き出すもの                                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `character-entities`のバージョンを変えた（「v2のoracle」の4。生成のあとに`cargo fmt --all`）                                                                                                                                                                                                                                                          | `scripts/generate-entities.mjs`            | `crates/kd_html/src/entities_table.rs`                                                   |
| `prettier-v2`のバージョンを変えた（同上。生成のあとに`cargo fmt --all`）                                                                                                                                                                                                                                                                              | `scripts/generate-prettier-tables.mjs`     | `crates/kd_html/src/print/tables.rs`（構造が変わると失敗する）、`entity_names.rs`        |
| `html-minifier-terser`のバージョンを変えた（同上）                                                                                                                                                                                                                                                                                                    | `scripts/generate-minifier-tables.mjs`     | `crates/kd_html/src/minify/tables.rs`                                                    |
| 同上                                                                                                                                                                                                                                                                                                                                                  | `scripts/generate-minify-golden.mjs`       | `crates/kd_html/tests/minify_golden/`                                                    |
| `cssnano`のバージョンを変えた（「v2のoracle」の3。設定はv2のstyle-compilerと同じ）                                                                                                                                                                                                                                                                    | `scripts/generate-css-golden.mjs`          | `crates/kd_css/tests/golden/`                                                            |
| 同上                                                                                                                                                                                                                                                                                                                                                  | `scripts/generate-css-rule-tests.mjs`      | `crates/kd_css/tests/rules.rs`                                                           |
| 同上、または`mdn-data`を上げた（プロパティ名の元データ）                                                                                                                                                                                                                                                                                              | `scripts/generate-css-tables.mjs`          | `crates/kd_css/src/color_table.rs`、`property_table.rs`                                  |
| `esbuild-v2`のバージョンを変えた（「v2のoracle」の4）                                                                                                                                                                                                                                                                                                 | `scripts/generate-jsx-entities.mjs`        | `crates/kd_js/src/jsx_entities.rs`                                                       |
| `react` / `react-dom`を上げた                                                                                                                                                                                                                                                                                                                         | `scripts/generate-jsx-tables.mjs`          | `packages/kamado/src/jsx/attr-table.ts`、`crates/kd_js/src/react_attrs.rs`               |
| `react-dom`を上げた（PugからTSXへの変換器が使う、小文字の属性名からReactの表記への対応表）                                                                                                                                                                                                                                                            | `scripts/generate-react-prop-names.mjs`    | `scripts/react-prop-names.mjs`（構造が変わると失敗する）                                 |
| Nodeを上げた（型の除去の挙動が変わりうる）                                                                                                                                                                                                                                                                                                            | `scripts/generate-kd-js-golden.mjs`        | `crates/kd_js/tests/ts_golden/`                                                          |
| Nodeを上げた（Shift_JISのデコーダ）                                                                                                                                                                                                                                                                                                                   | `scripts/gen-cp932-table.mjs`              | `crates/kd_html/src/cp932_table.rs`                                                      |
| NodeのUnicodeのバージョンが変わった（`kd_js`の識別子の文字の表。生成したファイルはrustfmtの整形結果と同じなので、整形は不要）                                                                                                                                                                                                                         | `scripts/generate-js-identifier-table.mjs` | `crates/kd_js/src/id_table.rs`                                                           |
| HTMLのgoldenのケースを足した、または`kamado-v2`を上げた（v2のDOMのシリアライズがoracle）                                                                                                                                                                                                                                                              | `scripts/generate-html-golden.mjs`         | `crates/kd_html/tests/golden/`                                                           |
| 属性・クラスのgoldenのケースを足した、または`kamado-v2`を上げた（`html.rules`の属性・クラスの操作と`html.imageSizes`のv2のDOMでの結果がoracle）                                                                                                                                                                                                       | `scripts/generate-html-attr-golden.mjs`    | `crates/kd_html/tests/attr_golden/`                                                      |
| `path-list-to-tree.ts`か`random.test-util.ts`を変えた（`kamado pages`の`depth`と`parent`を`nav()`のツリーに合わせる。oracleは`pathListToTree`）                                                                                                                                                                                                       | `scripts/generate-page-map-golden.mjs`     | `crates/kd_site/tests/page_map_golden.tsv`                                               |
| `@d-zero/shared`を上げた、または`random.test-util.ts`を変えた（`kamado ui`のソートと、RFC §6の計画の並び順で使う自然順を、`pathComparator`と`numericalComparator`で2つの値を比較した結果に合わせる。並び全体は比較しない。2つの値の比較結果が同じで安定ソートなら並びも同じになるので、循環しない入力の並び全体をV8の並びと照合するgoldenは作らない） | `scripts/generate-natural-golden.mjs`      | `crates/kd_core/tests/natural_golden.tsv`                                                |
| Nodeの`parseFloat`の解釈が変わった、または`random.test-util.ts`を変えた（メタの`order`が文字列のときに数値へ変換する方法を、エンジンの`Number.isFinite(parseFloat(s)) ? parseFloat(s) : 0`に合わせる。並び順そのもの（`nav_order.rs`）にはgoldenがなく、単体テストで検証する）                                                                        | `scripts/generate-order-golden.mjs`        | `crates/kd_core/tests/order_golden.tsv`                                                  |
| `jsonc-parser`を上げた、またはJSONCの編集のケースを足した（`kd_jsonc::edit`の結果を、oracleの`modify`が出力する値に合わせる。比較するのは値で、バイトではない）                                                                                                                                                                                       | `scripts/generate-jsonc-edit-golden.mjs`   | `crates/kd_jsonc/tests/edit_golden.json`、`crates/kd_jsonc/tests/edit_array_golden.json` |

生成したファイルをコミットする前に、`git diff`で変化がoracleの更新によるものか確かめ、`cargo test --locked --offline --workspace`を通す。`scripts/react-prop-names.mjs`はRustが読み込まないので、`yarn test`の`scripts/pug-to-tsx-types.spec.ts`が、生成済みの表と、インストールされているreact-domから作る表が一致するかを検証する。

生成したファイルの先頭にある元データのバージョンは、最後に生成したときの記録で、テストの比較対象ではない。次のspecは、コミットしたファイルの先頭にあるバージョンを使って表を再生成し、比較する: `pug-to-tsx-types.spec.ts`、`generate-css-tables.spec.ts`、`generate-prettier-tables.spec.ts`、`generate-jsx-entities.spec.ts`、`generate-jsx-tables.spec.ts`、`generate-entities.spec.ts`、`generate-minifier-tables.spec.ts`、`generate-js-identifier-table.spec.ts`。`cargo fmt`が整形するRustの表は、文字列の外の空白と末尾のカンマを除いて比較する。これらの表は、バージョンを上げても内容が変わらなければ、作り直さなくてよい。golden（`generate-minify-golden.mjs`など、前述の表で同じ契機の行にあるスクリプトの出力）にはバージョンを比較するテストがないので、バージョンを上げたら作り直す。

`scripts/generate-jsx-tables.mjs`は、実行時の出力（ランタイムとRustのコンパイラ）が参照する表`PROPS`などを作る。`attr-table.ts`には、変換器が参照する別の表`ELEMENT_BOOLEAN_PROPS`も出力する（`option`の`selected`と`input`の`checked`。Reactは`pushAttribute`ではなく、その要素専用のコードで出力する）。`scripts/generate-react-prop-names.mjs`は、変換器だけが参照する表を作る。`generate-jsx-tables.mjs`のあとは、Rustの表を整形するために`cargo fmt --all`を実行する。変換器は`dist`の`attr-table.js`を読み込むので、`yarn build`も実行し直す。

`property_table.rs`は、kd_cssが値を書き換えるプロパティの一覧である。一覧にないプロパティの値は、空白を削るだけになる（RFC §10）。元データの`mdn-data`は、ルートの`devDependencies`に固定し、Renovateが上げる（`.github/renovate.json`の`mdn-data`のグループ）。cssnanoはすべてのプロパティの値を書き換え、プロパティの一覧を参照しない。そのため一覧のバージョンはv2からは決まらず、このリポジトリで宣言する。一覧が大きいほどcssnanoの出力に近づく。新しいバージョンで外されたプロパティは、`generate-css-tables.mjs`の`extras`に足して一覧に残す（外すと、cssnanoが書き換える値をkd_cssが書き換えなくなる）。`color_table.rs`の元データの`@colordx/core`は、cssnanoのcolorminが依存するバージョンのままにする（「v2のoracle」の3）。

`yarn test`の`scripts/generate-css-tables.spec.ts`は、コミットした2つの表が、インストールされている依存から生成器が作る表と同じか、`mdn-data`が宣言したバージョンかを検証する。プロパティの一覧が変わるバージョンへ、表を作り直さずに上げたPRは、このテストで失敗する。作り直したら、`cargo test --locked --offline -p kd_css`と、ランダム入力の差分テスト（`fuzz-css.mjs` → `generate-css-oracle.mjs` → `check-css.mjs`）を通す。

`jsonc-parser`（VS CodeがJSONCの編集に使うライブラリ）は、`kd_jsonc::edit`の結果の値を照合するoracleで、v2では使っていない。ルートの`devDependencies`に固定し、Renovateが上げる（`.github/renovate.json`の`jsonc-parser`のグループ）。バージョンを上げたら、同じPRで`scripts/generate-jsonc-edit-golden.mjs`を実行してgoldenを作り直し、`cargo test --locked --offline -p kd_jsonc`を通す。goldenは2つあり、`edit_golden.json`がオブジェクトのメンバー（`set_member`・`delete_member`）、`edit_array_golden.json`が配列の要素（`push_element`・`delete_element`。`pages.overrides`の項目の追加と削除に使う）を対象にする。

このoracleは、`]`の前に空白のない配列（`[1, 2]`）の最後の要素を削除すると、要素を残して区切りだけを削除する（`[12]`）。oracleが要素を削除できていないケースは、生成器がgoldenから除外する（`kd_jsonc::edit`の単体テストで検証する）。`scripts/generate-jsonc-edit-golden.spec.ts`はoracleのこの振る舞いを検証しているので、oracleが修正されたバージョンに上げると失敗する。そのときは生成器の除外を外す。

ランダム入力の差分テスト（`scripts/fuzz-*.mjs`）のコーパスは、シードで決まるのでコミットしない。前述のテーブルを作り直したときと、`kd_html`/`kd_css`/`kd_js`の挙動を変えたときに、その分野のテストを実行する。各スクリプトの先頭に、対応する`--ignored`のテストと環境変数が書いてある。`fuzz-html-pipeline.mjs`と`fuzz-html-chain.mjs`は、コード（`<script>` `<style>`、`style`属性、イベントハンドラ）を含むページをコーパスから除く（v3はコードを整形しない。RFC §2）。コードの部分は、圧縮の差分テスト（`fuzz-html-minify.mjs`、`check-kd-js-*.mjs`）で検証する。

PugからTSXへの変換器（`scripts/pug-to-tsx.mjs`）には、回帰テスト（`scripts/pug-to-tsx.spec.ts`）がある。小さなPugのプロジェクトを変換し、出力を検証して、`@d-zero/tsconfig`（strictest）の型検査に通すテストである。`case`とレイアウトのmixinなどは、変換結果をesbuildとkamadoのランタイムで描画し、Pug 3.0.3が同じテンプレートで出力した文字列（手で書いた期待値）と比較する。Pugはこのリポジトリの依存ではない。期待値を追加するときは、リポジトリの外の一時ディレクトリにPug 3.0.3をインストールし、テストの表のファイルを書き出して、実際のPugの出力と一致するか確かめる（`pug.renderFile(<ページ>, { basedir: '<プロジェクト>/__assets/_libs', ...<props> })`）。Pugがエラーにするテンプレートは、期待値の表に入れない。`hiddenComponent`などの部品は`scripts/pug-to-tsx-types.spec.ts`で検証する。変換器は、変換するプロジェクトの`pug-lexer`/`pug-parser`/`acorn`を読み込む。このリポジトリでは、テストのためにそれらをdevDependenciesに入れている。変換器そのものは、パッケージに含まれない（`docs/v3/MIGRATION.md` §3.4）。

書き出したTSXを解析して、どこからも参照されない宣言を検出する処理には、このリポジトリの`typescript`のパーサーを使う（`scripts/pug-to-tsx-types.mjs`の`readNames`）。そのため`typescript`は、型検査のためだけの依存ではない。プロジェクトのTypeScriptを使わないのは、解析の対象が変換器自身の出力で、プロジェクトにTypeScriptがあるとは限らないためである。

テストは`yarn build`が済んでいるときに実行される。済んでいなければ、ローカルではスキップし、CIでは失敗する。これらの依存を足す前の`node_modules`のままだと失敗するので、`yarn install`を済ませておく。テストが使うのは、このリポジトリが固定したバージョン（`acorn` 8など）で、利用者のプロジェクトのバージョンではない。変換器は、`acorn` 7（Pugが依存するバージョン）の場合は理由を表示して停止する。

| 分野                       | スクリプト                                                                                                                                                                                                              | 対応する検証                                  |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| HTMLのパース・シリアライズ | `fuzz-html-differential.mjs`（`html-fuzz.mjs`が生成器）                                                                                                                                                                 | `crates/kd_html/tests/differential.rs`        |
| prettierの出力             | `fuzz-html-print.mjs` / `fuzz-html-json.mjs` / `fuzz-html-pipeline.mjs`                                                                                                                                                 | `crates/kd_html/tests/print_differential.rs`  |
| 圧縮                       | `fuzz-html-minify.mjs` / `fuzz-html-minify-attrs.mjs`                                                                                                                                                                   | `crates/kd_html/tests/minify_differential.rs` |
| HTMLの処理全体             | `fuzz-html-chain.mjs`                                                                                                                                                                                                   | `crates/kd_core`の`chain_matches_v2`          |
| CSS                        | `fuzz-css.mjs`と`generate-css-oracle.mjs`、`check-css.mjs`                                                                                                                                                              | `crates/kd_css/tests/differential.rs`         |
| CSSの`@import`             | `check-css-import.mjs`（`cargo build -p kd_napi`と`yarn build`が必要）                                                                                                                                                  | `crates/kd_core/src/style_import.rs`のテスト  |
| CSSの`@custom-media`       | `check-css-custom-media.mjs`（`cargo build --release --offline -p kd_css --example minify`が必要。oracleはv2の`@d-zero/postcss-config`が固定する`postcss-custom-media`で、devDependenciesのバージョンをそれに合わせる） | `crates/kd_css/src/custom_media.rs`のテスト   |
| JS / TS / JSX              | `check-kd-js-js.mjs` / `check-kd-js-types.mjs` / `check-kd-js-jsx.mjs`（`jsx-fuzz.mjs`）                                                                                                                                | 各スクリプトを直接実行                        |

`check-css.mjs`は、次の5種類の失敗がすべて0件のときに成功する。

- `rust`: kd_cssがエラーを返す
- `parse`: 出力をpostcssが解析できない
- `equivalence`（レポートでは`unexplained`）: kd_cssの出力をcssnanoで処理した文字列が、元の入力をcssnanoで処理した文字列と一致しない
- `size`: ファイルがcssnanoの出力の +3%と8バイトを超える。または、全ファイルの合計が +3%を超える
- `idempotence`: 2回圧縮すると結果が変わる

`equivalence`か`size`の失敗があれば、次の3つのどれかに分ける。

1. kd_cssが意味を変えている場合は、`crates/kd_css/src/`を直す。
2. kd_cssが意図的にcssnanoと異なる出力をする場合は、`crates/kd_css/tests/common/mod.rs`の`DECISIONS`に両側の出力とともに記録する。
   - `size`では、cssnanoとの違いがこの記録だけで説明できるファイルを除外し、`larger than the bound by listed decisions only`として報告する。判定は`differential.rs`と同じで、`examples/minify.rs`が`DECISIONS`を参照して理由を返す。対象は、cssnanoの出力`<n>.out`が`<n>.in`と同じ場所にあるファイルだけである（`<n>.out`は`generate-css-oracle.mjs`が書き出す）。
   - `equivalence`では、cssnanoが意味を変える差（cssnanoは不正な宣言を有効にし、kd_cssは不正なまま残す）の場合、記録しても両側が一致しない。そのため一致しないときは、入力に該当する記録の差をkd_cssの出力から元に戻し（`examples/minify.rs`の`undone`）、それをcssnanoで処理して再比較する。一致すれば`by listed decisions only`として数える（`scripts/css-oracle.mjs`の`matchesWithDecisionsUndone`）。
   - `size`ではこの再比較を使わないので、該当するファイルが上限を超えれば`size`の失敗として残る。再比較で除外すると、cssnanoなら圧縮できる別の箇所をkd_cssが圧縮できていないことまで検出できなくなるためである。
3. cssnanoが圧縮しきれていない書式だけの差で、意味が同じ場合は、`check-css.mjs`の`benign`に名前をつけて足す。`benign`は`equivalence`だけが使い、`size`は使わない。

入れ子のルールを含むルールの宣言と、ルールの中のブロックの宣言は、cssnanoが途中までしか圧縮しないので、そのままでは比較できない。cssnanoは値を変換するだけで、宣言を結合せず、展開した個別指定のプロパティを一括指定に戻さない。`check-css.mjs`は、`benign`で説明できない差の場合だけ、次の順に再比較する（`scripts/css-oracle.mjs`）。

- (a)両側の宣言を、cssnanoがトップレベルで圧縮する形にそろえて比較する（値まで比較する）。
- (b)それでも一致しない場合は、連続する宣言のまとまりを1つのプレースホルダーに置き換えて比較する。構造（セレクタ、at-rule、入れ子）と、入れ子のルールに対する宣言の位置は比較するが、値は比較しない。

(b)で比較した宣言は、値の誤りを検出できない。kd_cssはその宣言を、ほかの宣言と同じ処理で圧縮する。cssnanoが隣り合う同名のブロックを結合しないために同じルールが2つ残る差は、結合した結果をcssnanoでもう一度処理して比較する。

`fuzz-html-chain.mjs`の第4引数に`on`（圧縮あり）を渡して作ったコーパスでは、`chain_matches_v2`に`KD_CHAIN_MINIFY=on`を付けて実行する（JS/CSSの圧縮は両側とも無効にする）。付けない場合（または`off`の場合）は、v3の圧縮が無効になる。ほかの値はエラーになる。

`scripts/`と`benchmarks/`も、`yarn lint`（oxlintとoxfmt）の対象である。`benchmarks/v2-baseline/`は単独のプロジェクトなので対象外。

## v2のoracle

v3は「v2と出力がバイト一致する」ことを目標にしているので、実際のv2と比較する箇所が4つある。いずれも公開済みのv2のパッケージ（`2.0.0-alpha.17`）をnpmから取得して使い、このリポジトリにv2のソースは置かない。

**1. DOMのシリアライズ（goldenとランダム入力の差分テスト）**: ルートの`devDependencies`にある`"kamado-v2": "npm:kamado@2.0.0-alpha.17"`は、v2の`kamado`に別名を付けた依存である。次のスクリプトが`import { domSerialize } from 'kamado-v2/utils/dom'`で使う。

- `scripts/generate-html-golden.mjs`
- `scripts/generate-html-attr-golden.mjs`
- `scripts/fuzz-html-differential.mjs`
- `scripts/fuzz-html-chain.mjs`
- `scripts/v2-print.mjs`

別名にしているのは、このブランチの`kamado`（v3、ワークスペース）と同じ名前のパッケージを、同じ`node_modules`に入れられないためである。`yarn install`でインストールされる。

**2. ビルド全体の比較（基準の出力）**: `benchmarks/v2-baseline/`は、v2のビルド（`kamado`、`@kamado-io/page-compiler`、`@kamado-io/jsx-compiler`）を固定したバージョンで実行する、単独のyarnプロジェクトである（`package.json`と`yarn.lock`があり、ルートのワークスペースには入らない）。初回だけ、そのディレクトリで依存をインストールする。

```sh
cd benchmarks/v2-baseline && yarn install
```

そのあと、リポジトリのルートから次のコマンドを実行する。fixtureはv2用に作る（`--target=v2`）。

```sh
node benchmarks/v3/generate-jsx-fixtures.ts --pages=1000 --target=v2 --out=/tmp/fixtures-v2
node benchmarks/v2-baseline/run.ts /tmp/fixtures-v2 --out=/tmp/out-v2
```

v3の出力と比べるには、「比較ハーネスとベンチマーク」の`compare-outputs.ts`を使う。

**3. CSSの処理（`kd_css`と`@import`の展開）**: v2の`@kamado-io/style-compiler`が使う`cssnano`・`postcss`・`postcss-import`を、同じバージョンでルートの`devDependencies`に固定する（`2.0.0-alpha.17`が固定しているバージョンは`npm view @kamado-io/style-compiler@2.0.0-alpha.17 dependencies`で調べられる）。`cssnano`が依存する`cssnano-preset-default`などは固定せず、バージョン範囲からの解決に任せる。解決されるバージョンは、利用者が`2.0.0-alpha.17`を現在インストールした場合と同じになるが、v2の開発時の`yarn.lock`とは異なることがある。`@custom-media`のoracleである`postcss-custom-media`も、v2の`@d-zero/postcss-config`が固定するバージョンのままにする。これらはRenovateの対象から外してある（`.github/renovate.json`）。使うスクリプトは次のとおり。

- `scripts/css-oracle.mjs`（`cssnano`をv2のstyle-compilerと同じ設定で実行する。次のスクリプトが使う）
- `scripts/generate-css-golden.mjs`、`scripts/generate-css-rule-tests.mjs`
- `scripts/fuzz-css.mjs`（コーパスを作る）、`scripts/generate-css-oracle.mjs`、`scripts/check-css.mjs`
- `scripts/check-css-import.mjs`（`postcss-import`を直接読み込む）、`scripts/check-css-custom-media.mjs`

`crates/kd_css/tests/rules.rs`は`generate-css-rule-tests.mjs`が書き出すので、手では編集しない。手で書くテストは`crates/kd_css/tests/rules_hand.rs`に置く。

**4. HTMLの整形・圧縮とJSX（`kd_html`・`kd_js`のテーブルと、ランダム入力の差分テスト）**: v2の`@kamado-io/page-compiler`が使う`prettier`・`html-minifier-terser`・`character-entities`と、`@kamado-io/jsx-compiler`が使う`esbuild`を、同じバージョンでルートの`devDependencies`に固定する（`npm view @kamado-io/page-compiler@2.0.0-alpha.17 dependencies`と`npm view @kamado-io/jsx-compiler@2.0.0-alpha.17 dependencies`で調べられる）。

`esbuild`は`kamado`のランタイム依存でもあるので、oracleには`kamado-v2`と同じく`npm:`で`esbuild-v2`という別名を付ける。ルートの`esbuild`はoracleではなく、Renovateが通常どおり上げる。`prettier`にも同じように別名`prettier-v2`を付けていて、ルートに`prettier`はない。`yarn lint`の整形にはoxfmtを使い、prettierはoracleとしてだけ入れている。`html-minifier-terser`（`@types/html-minifier-terser`も）と`character-entities`には別名を付けない。これらのoracleはRenovateの対象から外してある（`.github/renovate.json`）。使うスクリプトは次のとおり。

- `scripts/generate-prettier-tables.mjs`（`prettier-v2`のプラグインから表を読み取る）、`scripts/generate-jsx-entities.mjs`（`esbuild-v2`の出力から取得する）、`scripts/generate-entities.mjs`、`scripts/generate-minifier-tables.mjs`、`scripts/generate-minify-golden.mjs`
- `scripts/v2-print.mjs`（`prettier-v2`と`html-minifier-terser`をv2と同じ設定で実行する。`fuzz-html-print.mjs`・`fuzz-html-json.mjs`・`fuzz-html-pipeline.mjs`・`fuzz-html-chain.mjs`・`fuzz-html-minify.mjs`が使う）、`scripts/check-kd-js-jsx.mjs`（`esbuild-v2`でケースをバンドルする）
- `benchmarks/v3/html-normalize.ts`: 比較ハーネスの`--semantic`が、文字参照を展開するために`character-entities`の表を参照する。oracleではなく、WHATWGの名前付き文字参照の表として使う。移行する利用者がリポジトリをcloneして実行するので、oracleを外すときもこの依存は残す

別名のesbuildを足すと、`yarn install`がどちらのバージョンの`@esbuild/<os>-<arch>`を最上位に置くかが定まらない。そのため、`kd_core`のテストが呼び出す実行ファイルは、Nodeが`esbuild`パッケージから解決するファイルにしてある（`esbuild_for_tests`。ランタイムの`findEsbuildBinary`と同じ解決）。

oracleのバージョンを変えるときの手順は次のとおり。

1. 1のoracleは、ルートの`package.json`の`kamado-v2`のバージョンを上げる（バージョンは固定する。`^`は付けない）。`yarn install`のあと、前述の5つのスクリプトのうち出力を書き出す2つ（`generate-html-golden.mjs`と`generate-html-attr-golden.mjs`）を実行し、`git diff`で`crates/kd_html/tests/golden/`と`crates/kd_html/tests/attr_golden/`の変化がv2の変更によるものか確かめる。ランダム入力のスクリプトも実行し、差がないことを確かめる。
2. 2のoracleは、`benchmarks/v2-baseline/package.json`の3つのパッケージ（`kamado`、`@kamado-io/page-compiler`、`@kamado-io/jsx-compiler`）を同じバージョンにそろえて上げ、そのディレクトリで`yarn install`して`yarn.lock`を更新する。
3. 3のoracleは、v2の`@kamado-io/style-compiler`が固定するバージョンが変わったときだけ、ルートの`cssnano`・`postcss`・`postcss-import`をそれに合わせる。`postcss-custom-media`は、v2の`@d-zero/postcss-config`が固定するバージョンが変わったときに、同じ要領で合わせる。`yarn install`のあと、`generate-css-golden.mjs`と`generate-css-rule-tests.mjs`を実行して`git diff`を確かめ、`cargo test --locked --offline -p kd_css`を通す。ランダム入力（`fuzz-css.mjs` → `generate-css-oracle.mjs` → `check-css.mjs`）と、`check-css-import.mjs`・`check-css-custom-media.mjs`も実行する。`check-css-import.mjs`の`INTENDED`と`check-css-custom-media.mjs`の`INTENDED`は、oracleが出力する文字列を含むので、バージョンを変えると書式の差で失敗することがある。失敗した文字列が書式だけの差か、意味の差かを見分けてから直す。
4. 4のoracleは、v2の`@kamado-io/page-compiler`が固定するバージョンが変わったときに、ルートの`prettier-v2`・`html-minifier-terser`（と`@types/html-minifier-terser`）・`character-entities`をそれに合わせる。`@kamado-io/jsx-compiler`が固定するバージョンが変わったときは、`esbuild-v2`を合わせる。
   - `yarn install`のあと、「何を更新したら、何を作り直すか」の表から、変えた依存に該当するスクリプトを実行する（`print/tables.rs`と`entities_table.rs`は生成のあとに`cargo fmt --all`）。`git diff`で、変化がv2のバージョンの差によるものか確かめ、`cargo test --locked --offline --workspace`と`yarn test`を通す。
   - `prettier-v2`なら`fuzz-html-print.mjs`・`fuzz-html-json.mjs`・`fuzz-html-pipeline.mjs`・`fuzz-html-chain.mjs`・`fuzz-html-minify.mjs`、`esbuild-v2`なら`check-kd-js-jsx.mjs`（手書きと`fuzz`、`KD_JS_FUNCTION=1`も）を実行して、差がないことを確かめる。差があれば、v2のバージョンによる差かkd_html・kd_jsによる差かを見分け、後者を直す。
5. v2のAPIが変わってimportに失敗するようになったら、スクリプトを合わせる。v2の出力が変わったなら、変わった理由がRFC §2の意図した差に当たるか確かめ、当たらなければv3を直す。
6. v2の保守が終わってoracleを更新しなくなったら、`kamado-v2`のバージョン、`benchmarks/v2-baseline/`、CSSの`cssnano`・`postcss`・`postcss-import`・`postcss-custom-media`のバージョン、`prettier-v2`・`esbuild-v2`・`html-minifier-terser`・`character-entities`のバージョンは固定したままでよい（goldenはコミット済みで、kamadoの実行時はこれらの依存を使わない）。`character-entities`は比較ハーネスの`--semantic`も参照するので、外さない。

`benchmarks/v2-baseline/.yarn/`は`.gitignore`の対象である。

## 比較ハーネスとベンチマーク

```sh
# JSXのfixtureを生成（シードと件数が同じなら同じツリーになる）
node benchmarks/v3/generate-jsx-fixtures.ts --pages=1000 --out=/tmp/fixtures

# 2つの出力ディレクトリを比較（差分があれば終了コード1）
node benchmarks/v3/compare-outputs.ts <baselineDir> <candidateDir> --json=report.json
```

比較の判定は`benchmarks/v3/compare-trees.ts`に書いてある。`.css`/`.js`/`.map`はサイズが増えないことを、それ以外はバイト一致を条件にする。

`--semantic`（と`--diff=<相対パス>`）は、利用者がv2からの移行を確かめるためのオプションである（MIGRATION §10.1）。ページを`benchmarks/v3/html-normalize.ts`で正規化してから比較し、`equivalent`を数える。v3の開発でv2との一致を確かめるときは付けない（バイト単位で比較する）。

`v2`ブランチにあった`yarn bench`（このブランチにはない）は、10万ページ級では生成器がファイルを一斉に開くため`EMFILE`で失敗する（macOSの上限は約6万）。v2の基準値は5万ページまでで測る。10万ページの基準は、`benchmarks/v3/generate-jsx-fixtures.ts`のfixtureを、前述の`benchmarks/v2-baseline/run.ts`で処理して測る。

開発サーバーの応答時間は`benchmarks/v3/serve-latency.ts`で測る（ビルド済みの`dist`とreleaseのアドオンが必要）。このスクリプトはfixtureを作って`start()`で起動し、ヒット・ページになりうるURLのmiss・`/favicon.ico`を各N回リクエストしてp50とp99を出力する。計画を再作成するリクエスト（`pages.overrides`の変更、ページファイルの追加と削除）の時間も1回ずつ出力する。`KAMADO_NATIVE_ADDON=<path>`で変更前のアドオンを指定すると、同じ手順で比べられる。`KD_TIMING=1`を付けると、計画が再作成されるたびに`replan (walk)`か`replan (assemble)`の行が出力されるので、行を数えれば再作成の回数が分かる。

```sh
node benchmarks/v3/serve-latency.ts --pages=1000 --requests=200
```

## JSXコンパイラの検証

`kd_js`が出力するJSを、esbuildとReact 19の`renderToStaticMarkup`（v2のjsx-compilerの処理）と比較する。ビルドはページを「チャンクの関数」としてコンパイルするので、その形式（`KD_JS_FUNCTION=1`）でも同じ比較をする。

```sh
cargo build --release --offline -p kd_js --example compile
node scripts/check-kd-js-jsx.mjs                 # 手書きのケース
node scripts/check-kd-js-jsx.mjs fuzz 3000 7     # ランダムなコンポーネント
KD_JS_FUNCTION=1 node scripts/check-kd-js-jsx.mjs fuzz 3000 7   # 関数形式
```

`KD_PAGE_CHUNKS=0`を付けると、`build`もチャンクを使わずに、ページを1ファイルのモジュールとして書き出す。出力が同じことを確かめるときに使う。

## 性能の見方

`KD_TIMING=1 KAMADO_TIMING=1 node packages/kamado/dist/cli.js build ...`を実行すると、段階ごとの時間（Rust側とJS側）が標準エラーに出力される。`core finish: summed over N threads`の行は、書き出しの段階（`finish: pages and assets`）で、ページがHTMLの段階と書き込みに使った時間を、N本のスレッドで合算した値である。実時間（スレッド数 × 段階の時間）と見比べると、ページの処理がどちらで待っているかの目安になる。スレッドがコア数より多いと、スレッドが実行されていない時間も、そのとき処理していた側（HTMLの段階か書き込み）に計上されるので、CPUの計測ではなく目安として読む。HTMLの段階には文字コードの変換が含まれる。

`sample`（macOS）や`perf`（Linux）で調べるときは、`strip = "symbols"`を外したビルド（`CARGO_PROFILE_RELEASE_STRIP=none CARGO_PROFILE_RELEASE_DEBUG=1 cargo build --release -p kd_napi --target-dir <別の場所>`）を`KAMADO_NATIVE_ADDON`で指定する。

HTMLの段階だけの時間は、`cargo run --release -p kd_html --example stage_bench -- <出力ディレクトリ> [件数]`で測る（1スレッド、1ページあたりの平均）。件数のあとに次の3行が出力される。

- `format`とその内訳（パース・空白の前処理・docの構築・docの出力・解放。`steps sum`が`format`と近ければ内訳は合っている）
- `minify`
- DOMの段階（パース・シリアライズ・ツリーの解放。includesなどのルールは含まない）とencode（UTF-8とShift_JIS）

内訳の計測には`print::format`の中身をコピーしたコードを使うので、`format`を変えたら同じように直す。`REPEAT=n`を付けると、`format`だけをn回実行する（サンプリングプロファイラ用）。

`stage_bench`で変更の前後を比べるときは、出力と時間を別々に調べる。

- 出力: `DUMP=<dir>`を付けると、`REPEAT`の最後の回の`format`の出力を、読み込んだ順に`<dir>/<n>.html`として書き出し、`<dir>/index.txt`に番号と元のパスを書き込む。変更前後のバイナリで書き出して`diff -r -x index.txt`を実行すれば、出力が変わっていないことをバイト単位で確かめられる。整形に失敗したページは空のファイルになる。失敗した件数が出力され、`index.txt`のそのページの行に`(did not format)`が付く。変更前後の両方で失敗したページは、空のファイルどうしの比較で一致と判定される。
- 時間: マシンの負荷が高いと時間（µs）がばらつく。`/usr/bin/time -l env REPEAT=n <stage_bench> ...`が出力する`instructions retired`（macOS）は負荷に左右されないので、変更の前後はこの値で比べる。

ファイルを検査するセキュリティソフトのない環境で、フルビルド（cold）の時間を測るには、GitHub Actionsの`Bench cold build`（`.github/workflows/bench-cold.yml`、手動実行）を使う。ページ数を指定するとfixtureを生成し、coldのビルドと`--incremental`のビルドを2回ずつ実行し、段階別の時間をジョブのサマリーに出力する。`--incremental`の2回目が、変更のない差分ビルド（warm）に当たる。ubuntu（x64/arm64）とmacOSで実行される。

環境によっては、ページごとの時間の大半が`open`やファイルの作成に費やされる（開発に使っているmacOSでは`open`が70〜200µs）。その場合は、CPUの最適化よりファイルの数を減らすほうが効果が大きい。
