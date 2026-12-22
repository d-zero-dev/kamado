# v2のoracle（更新しないコピー）

`nav()`、`breadcrumbs`、`titleList()`のv3の実装を、v2の実装と比較する差分テストで使う。oracleは、テストで正しい結果の基準にする実装のことで、ここにはv2の実装のコピーを置いている。`src/page-data/*.spec.ts`が`src/page-data/v2.test-util.ts`を介して読み込む。

- コピー元: kamado 2.0.0-alpha.17（`v2`ブランチの`packages/@kamado-io/page-compiler/src/features/{nav,breadcrumbs,title-list}.ts`）。変更を加えずにコピーした。
- v2は保守だけを続けていて、この3つの挙動は変わらない前提なので、このコピーは更新しない。v3の挙動を変えるときは、意図した差としてRFCに書き、specで差を明示する。
- 型だけの`import type ... from 'kamado/files'`は、テストの実行時に取り除かれるので、解決できなくてよい。`@d-zero/shared`（`path-list-to-tree`）はrootのdevDependencyにある。
- `src/`の外に置いているのは、ビルド（`tsc`の`rootDir`）の対象にしないためである。
