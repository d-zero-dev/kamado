# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# [3.0.0-alpha.10](https://github.com/d-zero-dev/kamado/compare/v3.0.0-alpha.9...v3.0.0-alpha.10) (2026-12-31)

### Bug Fixes

* **deps:** update dependency @hono/node-server to v2.2.0 ([b60efab](https://github.com/d-zero-dev/kamado/commit/b60efab17077f3d3f7f5e7f5fa583f762fcf300e))
* **deps:** update dependency hono to v5.0.6 ([433abee](https://github.com/d-zero-dev/kamado/commit/433abee9c151ca35c46232aa0a08261ebf360e3d))


# [3.0.0-alpha.9](https://github.com/d-zero-dev/kamado/compare/v3.0.0-alpha.8...v3.0.0-alpha.9) (2026-12-25)

### Bug Fixes

* **deps:** update dependency @hono/node-server to v2.1.13 ([02aee56](https://github.com/d-zero-dev/kamado/commit/02aee56254837febd4089738eaa96a89be22848b))
* **deps:** update dependency hono to v4.13.23 ([e60086f](https://github.com/d-zero-dev/kamado/commit/e60086fa431f8c9d56d7cbcbb2c7158b333301b4))
* **deps:** update dependency hono to v5 ([fc83ec9](https://github.com/d-zero-dev/kamado/commit/fc83ec97fa55b0329b17bbe68df640d1cae94139))
* **deps:** update dependency hono to v5.0.1 ([3360840](https://github.com/d-zero-dev/kamado/commit/3360840c2cffbc7afb4238c182f53f7380ba2d24))
* **deps:** update dependency hono to v5.0.2 ([d72537a](https://github.com/d-zero-dev/kamado/commit/d72537ae59fb55c255dd9815b53cea40d7f4cfd4))
* **deps:** update dependency hono to v5.0.4 ([1d72077](https://github.com/d-zero-dev/kamado/commit/1d720775ccc33ec70eb5cc7a72eac5dd0b1773a6))
* **deps:** update dependency hono to v5.0.5 ([dacc696](https://github.com/d-zero-dev/kamado/commit/dacc69694a4649e91ffc43e39090038e1f7c452b))
* **deps:** update hono ([6c244ec](https://github.com/d-zero-dev/kamado/commit/6c244ece444a433c6ebcef54a58cad5131dc1a2d))
* **github:** fail ci-ok unless every job it needs succeeded ([8f4f530](https://github.com/d-zero-dev/kamado/commit/8f4f530373936fe88b7f63e87e96ddf5bc3d4e53))
* **kamado:** do not guess the object format when git does not answer ([810c55e](https://github.com/d-zero-dev/kamado/commit/810c55e4c6531a9001627c9890572170ba03cda6))
* **kamado:** run a data file again for what was saved while it ran ([09c92f9](https://github.com/d-zero-dev/kamado/commit/09c92f9921efa0934e2c9f94014dc49ea7c89b29))
* **kamado:** spell out control characters in errors and other terminal output ([be9c062](https://github.com/d-zero-dev/kamado/commit/be9c06233c535b208fd57f0da5e1fc52aa34cad8))
* **kamado:** spell out control characters in terminal warnings ([b5b1791](https://github.com/d-zero-dev/kamado/commit/b5b1791af146de0708a3946924ab0423b5b07e1b))
* **kamado:** stop a sync script that closed its channel to kamado ([b54180e](https://github.com/d-zero-dev/kamado/commit/b54180e7d721f9e458f4f933b0a9b7a4f4e5abc5))
* **kamado:** stop what a sync script started when the sync is stopped ([e596e55](https://github.com/d-zero-dev/kamado/commit/e596e55914e10a22d41d620b6fedfade32eaef37))
* **kamado:** tell how to undo an import with git restore ([d789bbb](https://github.com/d-zero-dev/kamado/commit/d789bbb1023124bc99a68884a409362ec84bb70d))
* **kamado:** tell the count and the warnings of kamado pages without reading the list ([252ede6](https://github.com/d-zero-dev/kamado/commit/252ede65b5732af5556cc608c419effbe11a23c4))
* **kamado:** write the cache of a data file to a temporary file of its own ([d9fe350](https://github.com/d-zero-dev/kamado/commit/d9fe350c1007e66defc3b5a835bdbf8160abe56f))
* **repo:** convert declarations, attributes and parameters in the order and values of Pug ([6523017](https://github.com/d-zero-dev/kamado/commit/6523017055248e6bebb7d6f7dab10591bef75ca2))
* **repo:** convert or stop on what pug-to-tsx wrote differently from Pug ([8a35314](https://github.com/d-zero-dev/kamado/commit/8a3531417ee3e136e21f494b15f2f91720f6d427))
* **repo:** follow what nested includes and mixins write in pug-to-tsx ([3a2a311](https://github.com/d-zero-dev/kamado/commit/3a2a31197a0de82300c18fa1376092ac3699404b))
* **repo:** give each atomic write of a cache file a temporary file of its own ([e6f8bb3](https://github.com/d-zero-dev/kamado/commit/e6f8bb3f7c0c22c6fc7644e6cf574f2ffc36b0e8))
* **repo:** give each include place to the first entry that finds it ([35286d6](https://github.com/d-zero-dev/kamado/commit/35286d6d4539967213132b1b4821058b5092efc3))
* **repo:** keep an anonymous layer in front of the layers declared after it ([ca6d62b](https://github.com/d-zero-dev/kamado/commit/ca6d62b66c93db9c196fcc7f5050d8cc4e5aa815))
* **repo:** keep an empty layer that no block in front of it declares ([694ac21](https://github.com/d-zero-dev/kamado/commit/694ac21b74d1debb87225f52cd1ff79c8db77d5f))
* **repo:** keep the arguments of a mixin to the mixin in pug-to-tsx ([fb27706](https://github.com/d-zero-dev/kamado/commit/fb27706b6d591e8dccfd7e215b22461f825d6290))
* **repo:** keep the remote imports behind a layer statement working ([9afe913](https://github.com/d-zero-dev/kamado/commit/9afe9134f0529786efb2bd3c17671c675f03e016))
* **repo:** read a variable in pug-to-tsx as Pug has it where it is read ([b3815dd](https://github.com/d-zero-dev/kamado/commit/b3815ddeef4f0991c8706e395b4299062dd0c70b))
* **repo:** read comments, url() and layer names in stylesheet imports as a browser does ([1b7cc0c](https://github.com/d-zero-dev/kamado/commit/1b7cc0c2b012f95bfa42fae6a0448940b9cd982b))
* **repo:** read the escapes of identifiers as the characters they spell ([5e73a76](https://github.com/d-zero-dev/kamado/commit/5e73a76140f82de7bd6605db17dbe317af1d7984))
* **repo:** refuse includes entries that repeat an earlier one ([f0d9444](https://github.com/d-zero-dev/kamado/commit/f0d94441e5c4996df9fc0c2873c713cd6370ff7b))
* **repo:** regenerate the property table of kd_css for mdn-data 2.39.0 ([96ab16f](https://github.com/d-zero-dev/kamado/commit/96ab16fe2c1e9e8edd433209e2bb860952f69774))
* **repo:** save the plan cache safely from threads of one process ([6acd22b](https://github.com/d-zero-dev/kamado/commit/6acd22bb1570645747bb943ea247ae4f5bff250c)), closes [#435](https://github.com/d-zero-dev/kamado/issues/435)
* **repo:** share the unseen characters between the names and the values the editor writes ([7778bf7](https://github.com/d-zero-dev/kamado/commit/7778bf732eb4042e51342613cafae03026a8131f))
* **repo:** stop pug-to-tsx from leaving an include stale or lost without saying so ([30d8434](https://github.com/d-zero-dev/kamado/commit/30d8434c04f2ff502d4cd79ffdabbd0bc3bce695))
* **repo:** warn about an order that has no effect inside an anonymous layer ([7246a26](https://github.com/d-zero-dev/kamado/commit/7246a26c765eaefb8bd450574ca6e4b57805aba2))
* **repo:** warn about include comments that nothing expands ([ee751ba](https://github.com/d-zero-dev/kamado/commit/ee751ba298b4d55dd16321c4e2b52b5cd75e8d4b))
* **repo:** write one block for an import into an anonymous layer ([bb474d9](https://github.com/d-zero-dev/kamado/commit/bb474d9c46d9985856443323e8af6e997896bfb2)), closes [#646](https://github.com/d-zero-dev/kamado/issues/646)
* **repo:** write the list of the pages straight into one string ([28561fe](https://github.com/d-zero-dev/kamado/commit/28561fe910dd642f7e5215ca6ee464ea130517c8))
* **repo:** write the values in a script or a style of pug-to-tsx as Pug does ([15c4f49](https://github.com/d-zero-dev/kamado/commit/15c4f49bc3fb7a845ddf600d04608f297953a89d))
* **repo:** write unseen characters as escapes in export const meta ([ae064f5](https://github.com/d-zero-dev/kamado/commit/ae064f5664d30500f8c10b560ed7540098f8d40e))
* **repo:** write unseen characters as escapes in the front matter ([56952b5](https://github.com/d-zero-dev/kamado/commit/56952b5e11996667aa95d01c66008014561b9471))
* **repo:** write unseen characters as escapes in the JSON edits ([2622c2c](https://github.com/d-zero-dev/kamado/commit/2622c2cb404d1d7588c38baeee371f3d94ae57ba))

### Features

* **kamado:** add the signal option to sync() ([64eea60](https://github.com/d-zero-dev/kamado/commit/64eea60c742c4d1b7282876cf4c4bc40b8f06744))
* **repo:** convert case and the mixins of a layout in pug-to-tsx ([ecc98eb](https://github.com/d-zero-dev/kamado/commit/ecc98eb9fdd2c2888e7ce0b0489ab85ab139eb63))
* **repo:** warn when the order of an `@layer` statement loses to the imports ([cd1f93f](https://github.com/d-zero-dev/kamado/commit/cd1f93f2750b19ac6f6214d86258837b4945b664))


# [3.0.0-alpha.8](https://github.com/d-zero-dev/kamado/compare/v3.0.0-alpha.7...v3.0.0-alpha.8) (2026-11-27)

### Bug Fixes

* **repo:** edit many keys of one file, and add or remove many items of an array, in one pass ([4685175](https://github.com/d-zero-dev/kamado/commit/46851757b4c3ef69428cffa211d76f8b953cdd4c))
* **repo:** keep front matter fences and block scalars when rewriting YAML front matter ([cce0240](https://github.com/d-zero-dev/kamado/commit/cce0240e94b8ce6786d0cc4a208319dafd8dcf54))
* **repo:** read the fences of a front matter in pug-to-tsx as kamado does ([5cf3aa8](https://github.com/d-zero-dev/kamado/commit/5cf3aa8b9c4d1423f57ceaa26252ae878be4c797))
* **repo:** refuse names that hide or change a page name when kamado ui and sync make or move it ([2ee1208](https://github.com/d-zero-dev/kamado/commit/2ee12089402bd19aceaf8b1979a147a25f630bfa))
* **repo:** refuse the key __proto__ in the meta of a module, read or written ([8516958](https://github.com/d-zero-dev/kamado/commit/8516958d86abfe8e1c3c0de10d3a80e182bfa352))
* **repo:** write a new key where newKeyOrigin says, and keep batch edits linear in their size ([63c53b6](https://github.com/d-zero-dev/kamado/commit/63c53b6cfa0cb2b68794e8101e6cacc1e6296087))

### Features

* **kamado:** count the kinds of change in the summary of kamado sync, and write them all with --out ([c9a2164](https://github.com/d-zero-dev/kamado/commit/c9a2164b70644cd54f0fde717c8c253772beef02))
* **repo:** read ui.keys.<key>.newKeyOrigin, where a new key of a real page is written ([7c9ef41](https://github.com/d-zero-dev/kamado/commit/7c9ef412d8e497fee9f39ba0ecb7041ddbb0350e))


# [3.0.0-alpha.7](https://github.com/d-zero-dev/kamado/compare/v3.0.0-alpha.6...v3.0.0-alpha.7) (2026-11-13)

### Bug Fixes

* **repo:** detect a write of a generator without changing the files it would write ([b9a4d8b](https://github.com/d-zero-dev/kamado/commit/b9a4d8b9cafcb6ba5e8edd58490e976ce13a3809))
* **repo:** leave the CHANGELOGs out of oxfmt in lint-staged ([5cf985c](https://github.com/d-zero-dev/kamado/commit/5cf985c9d85c51fc5f9a6d259c52a95fb303c609))
* **repo:** name the page that was made, not the one moved off its url, in a batch ([5002524](https://github.com/d-zero-dev/kamado/commit/500252462785c9492657a836c723091e46b1d113))

### Features

* **kamado:** add the sync to the screen of the editor ([ad8ebf3](https://github.com/d-zero-dev/kamado/commit/ad8ebf34f00ddc760ef785844c34cd4b3a69d997))
* **kamado:** expose the batch edit of the editor through the native addon ([62ab561](https://github.com/d-zero-dev/kamado/commit/62ab561fce68956eef6ee539332d629c8354f516))
* **kamado:** give a sync script select, read and write, and confirm an export ([b5bf449](https://github.com/d-zero-dev/kamado/commit/b5bf4491dd3a5344bc2a0ab6f8cb94c11cf37826))
* **kamado:** lay out the columns of kamado ui by the config, and reset them ([4399a38](https://github.com/d-zero-dev/kamado/commit/4399a3832a9289e6603708c00c2575f8018b8b6c))
* **kamado:** read ui.keys from the config ([9913cf6](https://github.com/d-zero-dev/kamado/commit/9913cf64fccc6d70f9a1ccaa77150136eaa0cf46))
* **kamado:** record the data a page reads and add memo and --verify-deps ([cee6f3e](https://github.com/d-zero-dev/kamado/commit/cee6f3e8844bba36ddaef2dbba35ce14b04fd6bb))
* **kamado:** return ui.keys in the answer of the page list ([30674b9](https://github.com/d-zero-dev/kamado/commit/30674b93163dbb61e0077f54bf74413dcde1986c))
* **kamado:** run a sync script and apply what it returns ([c07d2dc](https://github.com/d-zero-dev/kamado/commit/c07d2dcc9a8cd46a00cb9203ae1975e992deb601))
* **kamado:** run the data files that are scripts in a build and in the dev server ([fa90658](https://github.com/d-zero-dev/kamado/commit/fa906588f9302b460824eb190bfb3fa5b0718abf))
* **kamado:** send the commands of the reset button and its dialog through the Invoker Commands API ([53653d7](https://github.com/d-zero-dev/kamado/commit/53653d78d2e870259e0e722fe54a8d44ce8056f6))
* **kamado:** show an export, its writing and its cancel question in the sync dialog ([302dc4f](https://github.com/d-zero-dev/kamado/commit/302dc4f24a1fa869b3ec417e1f5aa5fb8e5e54b6))
* **kamado:** show the key order as a column and follow a page that its edit moves ([04aa443](https://github.com/d-zero-dev/kamado/commit/04aa4439c46d60f7af67a29abe9c5d33addc0bf0))
* **kamado:** show the label and the description of ui.keys in kamado ui ([90f04c2](https://github.com/d-zero-dev/kamado/commit/90f04c29af03a51d68dfdd828482a13c2fad75db))
* **oxlint:** add oxlint rules for the JSX of kamado ([892b129](https://github.com/d-zero-dev/kamado/commit/892b12928f6aef05bdf970d7d2e2b4aedc9419ce))
* **oxlint:** flag the environment, the clock and randomness in no-untracked-input ([b3a17b7](https://github.com/d-zero-dev/kamado/commit/b3a17b77f3972318dadb90e898bf87dfa7c6d883))
* **oxlint:** point no-module-state to memo of kamado/jsx ([d3b1ba6](https://github.com/d-zero-dev/kamado/commit/d3b1ba6e35a8982e8f77a9e1f050f98bc22afdaa))
* **repo:** expose the list for a sync through the native addon ([9f80d90](https://github.com/d-zero-dev/kamado/commit/9f80d904a65e1bfc234c8254de0cf7e0002ee45d))
* **repo:** let the core take the values of data files that are scripts ([ab8fc57](https://github.com/d-zero-dev/kamado/commit/ab8fc5757c4bb07bd4533de94f0ab9de7e6b29a0))
* **repo:** list every page for a sync in the editor core ([1270e1f](https://github.com/d-zero-dev/kamado/commit/1270e1f9d8afe0ea891fdeed441afc59c496e392))
* **repo:** make several page edits as one in the editor core ([67d69b8](https://github.com/d-zero-dev/kamado/commit/67d69b8711b8d9359cf34543ff3e94a730879692))
* **repo:** order the pages by the meta key order and the URLs ([4e4e744](https://github.com/d-zero-dev/kamado/commit/4e4e744e210ae80128b5729bb4ccc6ddb021131f))
* **repo:** read the default columns of kamado ui from the config ([678dc9b](https://github.com/d-zero-dev/kamado/commit/678dc9b9eebd148c174087439cad190a659b9107))
* **repo:** read the ranges of every entry of a JSONC container in one pass ([8ea386e](https://github.com/d-zero-dev/kamado/commit/8ea386e4b7db928dd9a7d0347976c7a0a885192e))
* **repo:** read ui.syncFunctions of the config ([5bb479d](https://github.com/d-zero-dev/kamado/commit/5bb479dc0f88b45e97e0cf5881947ed421d0a04c))
* **repo:** rebuild a JSX page only when a key of data that it read changes ([dea384d](https://github.com/d-zero-dev/kamado/commit/dea384d967511e1a654373b3b06b5edb815ef0a9))


# [3.0.0-alpha.6](https://github.com/d-zero-dev/kamado/compare/v3.0.0-alpha.5...v3.0.0-alpha.6) (2026-11-11)

### Bug Fixes

- **kamado:** reject unknown CLI flags and API option keys for build, pages, start, and ui ([d839ada](https://github.com/d-zero-dev/kamado/commit/d839ada84927262a02a9760631fcfaee6e1b98a2))
- **repo:** compare the generated tables apart from the version in their header ([ddf6460](https://github.com/d-zero-dev/kamado/commit/ddf6460845e1154a4a645ef5ab9352550c1b74dd))

### Features

- **kamado:** export page and layout prop types from kamado/jsx ([970e747](https://github.com/d-zero-dev/kamado/commit/970e7478841c6d1f8edfa04de1232f12b3f0a658))
- **repo:** import PageProps from kamado/jsx in pug-to-tsx ([13d1283](https://github.com/d-zero-dev/kamado/commit/13d12832e1d332ae1760217e2002215c84b35724))
- **repo:** store pipeline warnings on manifest entries and re-emit them when cached ([1e69e02](https://github.com/d-zero-dev/kamado/commit/1e69e0283868de701dce8638962540d2e7596889))

# [3.0.0-alpha.5](https://github.com/d-zero-dev/kamado/compare/v3.0.0-alpha.4...v3.0.0-alpha.5) (2026-11-11)

### Bug Fixes

- **kamado:** send the static files of the dev server with no charset ([bcbb188](https://github.com/d-zero-dev/kamado/commit/bcbb188d80b29a03062488b3d673450a040ae3e7))
- **kamado:** write the byte values of head.ts in decimal ([26df2fd](https://github.com/d-zero-dev/kamado/commit/26df2fd788c4678d01984da26ab70caeb539f78f))
- **repo:** convert mixins defined below the top, and include files live with --include-comment ([85c76bc](https://github.com/d-zero-dev/kamado/commit/85c76bc56c3a1cb414a262dbf5e477e47811d4b2))
- **repo:** name the tsconfig of the screen when it is bundled ([0013106](https://github.com/d-zero-dev/kamado/commit/0013106cee7f6a5b6daa03c4087b836593fce41a))

### Features

- **kamado:** add the pages command and the pages() API ([3bdffa8](https://github.com/d-zero-dev/kamado/commit/3bdffa8d77e1b77c76e0863fe3c2ba7ae9523136))
- **kamado:** add the screen of kamado ui ([fb88297](https://github.com/d-zero-dev/kamado/commit/fb882978df32eb122b3c3eab9ca3716aff9a6987))
- **kamado:** add, make virtual and remove pages in kamado ui, and show what the plan made ([3a23b18](https://github.com/d-zero-dev/kamado/commit/3a23b187ebb22f4609366247be4b978e0a6e29de))
- **kamado:** declare the editor functions of the addon ([734c4b0](https://github.com/d-zero-dev/kamado/commit/734c4b0bc3388f22828dbc6ca26ca659b1afb8c7))
- **kamado:** edit lists, choices and booleans in kamado ui ([e8b955f](https://github.com/d-zero-dev/kamado/commit/e8b955fa07e62442b600c494b7314311f69e8b3f))
- **kamado:** edit the path of a page file, choose layouts and show the branch in kamado ui ([3f51011](https://github.com/d-zero-dev/kamado/commit/3f5101196d9051468b2a88d06ed49db9400a676f))
- **kamado:** keep the layout of the columns of kamado ui in the settings ([83fa244](https://github.com/d-zero-dev/kamado/commit/83fa2443f9e627d462216a1af831c67d95ba185b))
- **kamado:** pin, reorder and resize the columns of kamado ui ([aa123a0](https://github.com/d-zero-dev/kamado/commit/aa123a0b1c55aa1b8f00669a4b787a604f9822d4))
- **kamado:** read the difference from HEAD and put a value back in the server of kamado ui ([a1d44df](https://github.com/d-zero-dev/kamado/commit/a1d44dffc851bc3c8e6071025d70157914b60193))
- **kamado:** save the settings of kamado ui and add the ui-settings command ([c5084fc](https://github.com/d-zero-dev/kamado/commit/c5084fc5d41c530b1abc3e4c3c9dc1e8b64f1fd1))
- **kamado:** serve the editor of the pages with kamado ui ([f151c3a](https://github.com/d-zero-dev/kamado/commit/f151c3a61601051dfe8e859156e4eed149791f24))
- **kamado:** serve the values of a key and keep the kinds of columns ([4391a76](https://github.com/d-zero-dev/kamado/commit/4391a76c8b9f7fe6881bd3eab567dc78b47f3bae))
- **kamado:** show where a value is written and how it differs from HEAD in kamado ui ([329c6d2](https://github.com/d-zero-dev/kamado/commit/329c6d2005de4a0d59cdd5f60362b16b37f2139e))
- **kamado:** sort the rows of kamado ui by a column and keep the order ([9729328](https://github.com/d-zero-dev/kamado/commit/97293281b501deaa3ae61d643c99b997f4e8ac4d))
- **repo:** add and remove the items of an array in the edits of kd_jsonc ([119b702](https://github.com/d-zero-dev/kamado/commit/119b7027f39a01456740fdf81d75fa3340c36f1b))
- **repo:** add the editor of the pages to the core ([538f04b](https://github.com/d-zero-dev/kamado/commit/538f04bad8e7cd22540f7d9c335ac47bb42a5c3b))
- **repo:** add, make virtual, give a file to and remove pages in the editor of the core ([cd83baa](https://github.com/d-zero-dev/kamado/commit/cd83baab0cbababdab541fc30204f190638a96d9))
- **repo:** compare pages with HEAD and put a value back in the editor of the core ([21a72b9](https://github.com/d-zero-dev/kamado/commit/21a72b92ea5b8576810ceb9f03117b7152251752))
- **repo:** count the depth and parent of a page URL as the navigation tree does ([0834274](https://github.com/d-zero-dev/kamado/commit/08342749186c2c94e48069e6526a329937fb79a8))
- **repo:** count the values of a metadata key in the editor core ([e883f3c](https://github.com/d-zero-dev/kamado/commit/e883f3cf2b911b7e91245e8b866bd83594476019))
- **repo:** edit export const meta in place ([bf3e87b](https://github.com/d-zero-dev/kamado/commit/bf3e87b1647f3569cd8e4bc3f7031bd9720432d6))
- **repo:** edit JSONC text in place ([f315743](https://github.com/d-zero-dev/kamado/commit/f315743738346e3fd0ec987fed43dcb2b9022ec6))
- **repo:** edit YAML front matter in place ([c2088ad](https://github.com/d-zero-dev/kamado/commit/c2088ad94fb23d4491b4e8aac16167488adbff37))
- **repo:** export the difference from HEAD through the addon ([e2cde56](https://github.com/d-zero-dev/kamado/commit/e2cde56da19f66410eebd792d78d2494102eb92b))
- **repo:** list layouts and move page files by path in the editor of the core ([96b84a4](https://github.com/d-zero-dev/kamado/commit/96b84a49561d5b9be623e0bfee8da0bed144cb39))
- **repo:** list the pages of the plan without rendering them ([aec288e](https://github.com/d-zero-dev/kamado/commit/aec288e679f64b2a331b81c8d28f412929be55f6))
- **repo:** make not_a_page_path public ([4492f41](https://github.com/d-zero-dev/kamado/commit/4492f4100deb238ed7c8a4316b4a16cbd974db0a))
- **repo:** make the id git gives a blob in kd_hash ([2d9cc10](https://github.com/d-zero-dev/kamado/commit/2d9cc10b5d0afa7b4917d41e82b8b89a98d3b28b))
- **repo:** plan again inside a dev server request ([c9da878](https://github.com/d-zero-dev/kamado/commit/c9da878aef79e1a72d31449fa11c64b47db52729))
- **repo:** sort the pages of the editor over every page in the natural order ([7ff85b9](https://github.com/d-zero-dev/kamado/commit/7ff85b9787622f06ec2af49b769c22e8f4c1ea11))
- **repo:** tell the editor's settings to the program that serves it ([53e80f4](https://github.com/d-zero-dev/kamado/commit/53e80f4149aab44fcf8bdba142f09f608a4be9dd))

# [3.0.0-alpha.4](https://github.com/d-zero-dev/kamado/compare/v3.0.0-alpha.3...v3.0.0-alpha.4) (2026-11-02)

### Bug Fixes

- **repo:** write [@layer](https://github.com/layer) name; only where leaving it out would change the layer order ([9ff5861](https://github.com/d-zero-dev/kamado/commit/9ff58619db088afef0c3eeac2081f42982f6e24c))

# [3.0.0-alpha.3](https://github.com/d-zero-dev/kamado/compare/v3.0.0-alpha.2...v3.0.0-alpha.3) (2026-11-02)

### Bug Fixes

- **github:** use a fixed fixture path in the cold bench workflow ([73c09f0](https://github.com/d-zero-dev/kamado/commit/73c09f06269068cad189ea78b62e17a9e3a2f9c4)), closes [#341](https://github.com/d-zero-dev/kamado/issues/341)
- **kamado:** listen on both loopback addresses for localhost ([cacca9e](https://github.com/d-zero-dev/kamado/commit/cacca9eebf3c0e2dcb0c083ff3fecc0b83fd518c))
- **kamado:** open the dev server again when telling it to forget an answer left it unusable ([79b45b3](https://github.com/d-zero-dev/kamado/commit/79b45b3bb2c1f405b4a62d8c465bb1ce6b10678c))
- **kamado:** resolve the globs of kamado build from the cwd and those of build() from the config ([857a080](https://github.com/d-zero-dev/kamado/commit/857a0805f0648025cdc431cb82934f99278329aa))
- **kamado:** run the table generator on react-dom 19.3.0 and add the booleans of one element ([9dd72dd](https://github.com/d-zero-dev/kamado/commit/9dd72dd8920b8fcc617c6e17bf4fb9bb8b4e9a4d))
- **kamado:** write the selected of an option where it was given in a static page ([f007697](https://github.com/d-zero-dev/kamado/commit/f0076972098ed3f5a70a7b2baecb03445653f327))
- **repo:** add the doctype to a page that starts with an XML declaration ([44f3fc3](https://github.com/d-zero-dev/kamado/commit/44f3fc351fd89b5152c7be4cfe4b426e3df6b554))
- **repo:** classify what is left of the css corpus check against cssnano ([7f7983e](https://github.com/d-zero-dev/kamado/commit/7f7983e7a5d926897f7d28b1de8f4ff6e0bd876e))
- **repo:** declare the names of a mixin object pattern apart so that only assigned ones are let ([de2870f](https://github.com/d-zero-dev/kamado/commit/de2870f4666e6f77bec06f985c04e9decd023b10))
- **repo:** detect a duplicate key in a JSONC object in linear time ([71e08ef](https://github.com/d-zero-dev/kamado/commit/71e08efc849e95ae46cdeee8baceb09860384f1b))
- **repo:** drop the closing tags of frame, basefont and isindex in the HTML pipeline ([26d8466](https://github.com/d-zero-dev/kamado/commit/26d846616cedc44dddb400a3dea97183f68a3226))
- **repo:** join the adjacent blocks of a named layer the way cssnano does ([ce859b2](https://github.com/d-zero-dev/kamado/commit/ce859b2fc0afc309ac4e277b65e568c185fa71de))
- **repo:** keep selected and the layout name in the Pug converter output ([60f4581](https://github.com/d-zero-dev/kamado/commit/60f45810d4a972d2b08abd1ad63d3b1735a7decf))
- **repo:** keep the conditions and the layer order of imports of imported stylesheets ([43349dd](https://github.com/d-zero-dev/kamado/commit/43349ddba7c9c632257af3575ba431ea20551111))
- **repo:** keep the final HTML of true in data-_, aria-_ and draggable as Pug wrote it ([d657f48](https://github.com/d-zero-dev/kamado/commit/d657f488edd024a51848ddb998303699af76eb90))
- **repo:** keep the line breaks and indentation inside pre and textarea in pug-to-tsx ([eae5d7c](https://github.com/d-zero-dev/kamado/commit/eae5d7cad036d118bc823770d497febc20628471))
- **repo:** keep the line breaks of a mixin or an include called inside a pre in pug-to-tsx ([bddb8a6](https://github.com/d-zero-dev/kamado/commit/bddb8a6d4d44b937d878d55314d6c22e5d8c0515)), closes [#343](https://github.com/d-zero-dev/kamado/issues/343)
- **repo:** keep the line breaks of a script block as written in pug-to-tsx ([dca79e7](https://github.com/d-zero-dev/kamado/commit/dca79e72e1bfec68030ad76700275c55687d393d))
- **repo:** keep the line breaks of an extending file included in a pre in pug-to-tsx ([cdde1be](https://github.com/d-zero-dev/kamado/commit/cdde1be7d69692310ac78c24a70a8e5eac31bf4f))
- **repo:** keep the script and style ranges of Shift_JIS output apart ([0407fa5](https://github.com/d-zero-dev/kamado/commit/0407fa53716d012d33b3cfdfb7b954e744d815a5)), closes [#294](https://github.com/d-zero-dev/kamado/issues/294)
- **repo:** leave out the closing tags of frame, basefont and isindex the way v2's minifier did ([70555e4](https://github.com/d-zero-dev/kamado/commit/70555e4556c70f030d58540799fc9fec3d4517ab))
- **repo:** limit the expansion of brace groups in a glob ([d428cd1](https://github.com/d-zero-dev/kamado/commit/d428cd16d1ba8e6626b7e7213789d34d52f8c422))
- **repo:** loop over an object by its keys in the each of the Pug converter ([8584e24](https://github.com/d-zero-dev/kamado/commit/8584e24b0fad57a18e23a7211ca4e85e633be265))
- **repo:** make the JSON of a dev server answer outside the guard of its state ([2bb6eea](https://github.com/d-zero-dev/kamado/commit/2bb6eeab64d08a585e8240004c28a1cca2d44a98))
- **repo:** make the property table of kd_css from the declared mdn-data ([6310b16](https://github.com/d-zero-dev/kamado/commit/6310b165eaaffb9f3b2120e057b452825614923a))
- **repo:** mark every declaration of a run when comparing nested blocks ([c463fd3](https://github.com/d-zero-dev/kamado/commit/c463fd35661a0d2d08c4cf6d943759bcbddad6bc))
- **repo:** match the css checks to the pinned oracle ([0ab0bd6](https://github.com/d-zero-dev/kamado/commit/0ab0bd650b7b17a0fed14124fed5fd52a4632777))
- **repo:** order and prune the imports of the Pug converter as import-x/order does ([10db2f6](https://github.com/d-zero-dev/kamado/commit/10db2f6b582edbc43aa52a92c57aea3e0bacd6a1))
- **repo:** parse the constant selectors of images and includes once ([5f8d9fa](https://github.com/d-zero-dev/kamado/commit/5f8d9fa9ec16d9f1fceb42519025f08deda92f2b))
- **repo:** put added attributes first and match attribute names without case in the HTML rules ([76fbc34](https://github.com/d-zero-dev/kamado/commit/76fbc3488f16a69957c6ecb6e4533ab853b57dc0))
- **repo:** read a page as a browser does when it is encoded as Shift_JIS ([218c61c](https://github.com/d-zero-dev/kamado/commit/218c61c12a36dbdc7148f5c254d56b76444c5c90))
- **repo:** refuse an override url with a query, a fragment, an empty or a dot segment ([560c1c4](https://github.com/d-zero-dev/kamado/commit/560c1c440630f47ab198ea81cc4746b68315ad6f))
- **repo:** refuse an override url written another way than its page url ([6660ef0](https://github.com/d-zero-dev/kamado/commit/6660ef09ab574fc71a9115616164a2675c0ad2d9)), closes [#293](https://github.com/d-zero-dev/kamado/issues/293)
- **repo:** report a CSS or JS text the minifier cannot minify by html.onError ([1935d1a](https://github.com/d-zero-dev/kamado/commit/1935d1aab1071b6c9e3736e9cff0e4633e1997b8)), closes [#292](https://github.com/d-zero-dev/kamado/issues/292)
- **repo:** resolve custom media in a style sheet that is not minified ([36fbe29](https://github.com/d-zero-dev/kamado/commit/36fbe290b82adc44c5d0c4475a00169b6b274e1e))
- **repo:** resolve custom media references the way Media Queries 5 means them ([fb1e783](https://github.com/d-zero-dev/kamado/commit/fb1e783ec6c3ac47e2fda9417429d230491de6f5))
- **repo:** resolve custom media when styles.minify is off ([a191b9a](https://github.com/d-zero-dev/kamado/commit/a191b9a0b8fd5fcd7a9df0b2fdb427af3d08c351))
- **repo:** run generate-react-prop-names.mjs through a symbolic link ([788a91e](https://github.com/d-zero-dev/kamado/commit/788a91e96a64877bbd82a09649f1cdf8433e1782))
- **repo:** slice conditional comment data by bytes, not chars ([b777717](https://github.com/d-zero-dev/kamado/commit/b777717de4ab476568ffd8454489824b4bfec886))
- **repo:** stop using a dev server of the native core after a panic in it ([ccb4465](https://github.com/d-zero-dev/kamado/commit/ccb446538ef10fa38bf88161a19cedcbedac87f2))
- **repo:** throw a JS Error when the native core panics instead of aborting Node ([6ed6f5a](https://github.com/d-zero-dev/kamado/commit/6ed6f5a12df7a3e5a4915e497acb7910164e6142))
- **repo:** walk real directories before symlinks so the kept path is stable ([c40e59b](https://github.com/d-zero-dev/kamado/commit/c40e59bb2c2745f469f82db48bba9d03c8a60a04))
- **repo:** warn of an attribute name that the Pug converter's output loses ([6a68a94](https://github.com/d-zero-dev/kamado/commit/6a68a94d3ab4d731812e5ed48918b6415e676285))
- **repo:** warn once for each character that Shift_JIS output turned into ? ([8e753eb](https://github.com/d-zero-dev/kamado/commit/8e753ebd0db05f28191d40068452348cc6ce6bc7)), closes [#296](https://github.com/d-zero-dev/kamado/issues/296)
- **repo:** write a mixin argument that the body assigns to as let in the Pug converter ([e0577ca](https://github.com/d-zero-dev/kamado/commit/e0577cac3e867b32b8d8439e145555dd373dab02))
- **repo:** write the null branch of a condition as undefined in pug-to-tsx ([a123296](https://github.com/d-zero-dev/kamado/commit/a123296ff92a6e7002392796da106565307df22f))
- **repo:** write the Pug converter output so that typed eslint has nothing to fix ([76cbc79](https://github.com/d-zero-dev/kamado/commit/76cbc7931ddb7b9acdb5f5c21b6196cb198c769e)), closes [#320](https://github.com/d-zero-dev/kamado/issues/320)
- **repo:** write the top-level declarations of a mixin file in the Pug converter ([21dcbe6](https://github.com/d-zero-dev/kamado/commit/21dcbe6c8eea2eacc1d15b7d1ff2ad367117ec4b))

### Features

- **kamado:** answer a byte range of a file in the dev server ([9cfaced](https://github.com/d-zero-dev/kamado/commit/9cfacede2e215c2488d81b13913802e5b27ab216)), closes [#220](https://github.com/d-zero-dev/kamado/issues/220) [#220](https://github.com/d-zero-dev/kamado/issues/220)
- **kamado:** drop the print width from the HTML formatter and its config ([61b5a91](https://github.com/d-zero-dev/kamado/commit/61b5a91a7a5e0d3667e21f026292d13f8d8cd89b))
- **kamado:** open the dev server's native core again after a panic ([a07d97b](https://github.com/d-zero-dev/kamado/commit/a07d97b52c12a650989835a425d450360e0ff74b)), closes [#295](https://github.com/d-zero-dev/kamado/issues/295)
- **kamado:** refuse requests to other hosts and from other sites on the dev server ([0ea0f0a](https://github.com/d-zero-dev/kamado/commit/0ea0f0ab3b8e0f9f1017103e75affd1f559f8d87))
- **repo:** accept devServer.allowedHosts in the config ([54d84e2](https://github.com/d-zero-dev/kamado/commit/54d84e28a4124009d60f8175dee1f8cd34fb06a2))
- **repo:** add a string splice of html.inject for files sent as they are ([6ecbc6e](https://github.com/d-zero-dev/kamado/commit/6ecbc6e155803e5f174fb94e5e541939d813b4a9))
- **repo:** compare migrated pages by their meaning in the output harness ([624bffb](https://github.com/d-zero-dev/kamado/commit/624bffbe3f05a787fa844b9aa828e8e1c5d95310))
- **repo:** cut the allocations and the byte-by-byte scans in the HTML format parser ([e62d498](https://github.com/d-zero-dev/kamado/commit/e62d4982a66cbbb1ccbaae021dd6f6681867f7ad)), closes [#341](https://github.com/d-zero-dev/kamado/issues/341)
- **repo:** find the siblings of a node of the HTML formatter without searching ([98315f7](https://github.com/d-zero-dev/kamado/commit/98315f764837e2a072cc554e3dbc3be272887bd6))
- **repo:** let stage_bench keep what the HTML formatter gave, to compare two builds ([8ecc59e](https://github.com/d-zero-dev/kamado/commit/8ecc59e723b3c21d96beedd842fcaa4b3f639e3f))
- **repo:** match absolute build targets against the input files and warn of unused ones ([af0e78c](https://github.com/d-zero-dev/kamado/commit/af0e78c8e03a5066c92d0e5ece0dcce13237f905))
- **repo:** minify the attributes and the code on the tree, not on the formatted text ([0d21e79](https://github.com/d-zero-dev/kamado/commit/0d21e79f594cd54b3937a2025c71ba6401a77627))
- **repo:** reserve the token, node, document and output buffers of the HTML formatter up front ([145045b](https://github.com/d-zero-dev/kamado/commit/145045b5b9a6294ac4d0bd0f59ca30f119ce1b88))
- **repo:** warn when Shift_JIS output turns characters into ? in a script ([b8ee3bd](https://github.com/d-zero-dev/kamado/commit/b8ee3bd0faf4929db972e2247bbc1c515ba9d258))
- **repo:** write html.inject into the static HTML files the dev server sends ([41a56e1](https://github.com/d-zero-dev/kamado/commit/41a56e1b555c562de2d56fd0a31345fa0a73b89d))

# [3.0.0-alpha.2](https://github.com/d-zero-dev/kamado/compare/v3.0.0-alpha.1...v3.0.0-alpha.2) (2026-10-09)

### Features

- **kamado:** type the result of html() as a child that React accepts ([78ed12a](https://github.com/d-zero-dev/kamado/commit/78ed12a1040ced0207e46faaddb1cea3e24e2b3d))
- **repo:** add a script that prunes the newline expressions of converted TSX ([53a0375](https://github.com/d-zero-dev/kamado/commit/53a0375eddd079ad2e87da5885a88442f126f9e3))
- **repo:** make the converted TSX of pug-to-tsx pass the strictest type check ([1af36f0](https://github.com/d-zero-dev/kamado/commit/1af36f0df370eec31ab1773aa890bf38b05fa6dd))

# [3.0.0-alpha.1](https://github.com/d-zero-dev/kamado/compare/v2.0.0-alpha.17...v3.0.0-alpha.1) (2026-10-07)

- feat(repo)!: make v3 the kamado package and move v2 to its own branch ([945f10a](https://github.com/d-zero-dev/kamado/commit/945f10ade55c996755b6d7348572a2588833896e)), closes [#277](https://github.com/d-zero-dev/kamado/issues/277)

### Bug Fixes

- **github:** keep the platform directory of the addons and harden the sync ([fe7a829](https://github.com/d-zero-dev/kamado/commit/fe7a829402003c00887506176d310171593a2c2f))
- **kamado:** keep the frozen v2 copy out of the build ([03fd9f9](https://github.com/d-zero-dev/kamado/commit/03fd9f91c129bd049ad37472339363d0ec4f4d6f))
- **repo:** apply the kd_html review findings and grow the linkedom corpus to 308 cases ([6b1e67b](https://github.com/d-zero-dev/kamado/commit/6b1e67b37b381b9f3831cd52b01a84285a7f33d1))
- **repo:** dev server request paths, cancelled renders and the plan cache's depth and format ([a1bc6f1](https://github.com/d-zero-dev/kamado/commit/a1bc6f1b47da6a51c63d7d9b5188da3199fb2df8))
- **repo:** drop manifest entries of outputs a failed build rewrote, and watch shadowing files ([d14051e](https://github.com/d-zero-dev/kamado/commit/d14051e85c37206c5ad559cf3afa9c3eb9f29671))
- **repo:** fix six findings of the review of the pull request ([2c0a7ba](https://github.com/d-zero-dev/kamado/commit/2c0a7ba7da43b2f6f722d6aedcf027940edabdde))
- **repo:** fix the findings of the QA and PdM reviews of the v3 branch ([260baf0](https://github.com/d-zero-dev/kamado/commit/260baf04f021fb765e34e26a5b06b6784dd3f7c6))
- **repo:** fix the findings of the review of the last twelve commits ([fd235fb](https://github.com/d-zero-dev/kamado/commit/fd235fb1be8b37ac3b4cfe1706fb1c6993ed7e43))
- **repo:** fix the findings of the review of the whole v3 branch ([2a3fba0](https://github.com/d-zero-dev/kamado/commit/2a3fba0a65b52667dc0138d05055f3d35e843535))
- **repo:** follow postcss-import for conditions and remote imports, and fix review findings ([6a7c50b](https://github.com/d-zero-dev/kamado/commit/6a7c50bca4c3295c06ca5086781afbc170aa211a))
- **repo:** harden the v3 parsers and the build against unsafe inputs ([1549881](https://github.com/d-zero-dev/kamado/commit/15498812294213d4eaae5caa3eed578b8e5466b8))
- **repo:** hoist layer orders and charsets of imported styles like postcss-import ([583887a](https://github.com/d-zero-dev/kamado/commit/583887a9ce55e2b37a47f38a91389c4aa48387a3))
- **repo:** keep a script banner closed, and say when esbuild's other outputs are dropped ([5d5bf8b](https://github.com/d-zero-dev/kamado/commit/5d5bf8bfd8194da22d2cb9556fa5cd8db2c0dded))
- **repo:** keep an edit made just after a build began from being taken as current ([74cd0d4](https://github.com/d-zero-dev/kamado/commit/74cd0d4c1227ac6666b8cbd8b15a1565cd0d50bd))
- **repo:** keep closures whole across threads, hash package.json, reuse memory of ended threads ([e1dd21c](https://github.com/d-zero-dev/kamado/commit/e1dd21c48da95c5598336c91cfb26c51a3d5400e))
- **repo:** keep the dev server renderer in step after an error, a late change or a lost worker ([0742353](https://github.com/d-zero-dev/kamado/commit/0742353e6655e7b7d5950b5def28e42ad24e33fe))
- **repo:** limit on* strings to static pages, harden the Pug converter ([fca8960](https://github.com/d-zero-dev/kamado/commit/fca896014d707a78ce1828245e718afefb246287))
- **repo:** make grill-me template comply with textlint jtf-style ([dcb8ac2](https://github.com/d-zero-dev/kamado/commit/dcb8ac2988cff070b49a602ee36c38a2b1d3fc36))
- **repo:** match linkedom on raw-text elements and end-of-input tags, add differential fuzzing ([19fcdf4](https://github.com/d-zero-dev/kamado/commit/19fcdf431771005814fcf9973f4f5bad1c11c98b))
- **repo:** update the Cargo version in the release commit ([38d261e](https://github.com/d-zero-dev/kamado/commit/38d261eb74c4a5a939eaa885f99f849e4c0eb07d))

### Features

- **github:** publish kamado with the addons of all platforms ([64d57cf](https://github.com/d-zero-dev/kamado/commit/64d57cf1f2e4f9be8d696b46b07996a7a32d8bac))
- **repo:** add declarative DOM rules and a regex subset to kd_html ([55d0eaf](https://github.com/d-zero-dev/kamado/commit/55d0eaf63aee8f77917c85171ac061c31bdec70d))
- **repo:** add dependency-free JSONC, glob and YAML parsers ([9e9a0b3](https://github.com/d-zero-dev/kamado/commit/9e9a0b36e3136a449d2d83078976242d109beeb0))
- **repo:** add html.includes to kd_html (ssi, includeComment, burgerEditorImport, selector) ([efcb467](https://github.com/d-zero-dev/kamado/commit/efcb467494f48ded8b63aa066d63455215b40697))
- **repo:** add html.inject and serializer entity modes to kd_html ([41edb62](https://github.com/d-zero-dev/kamado/commit/41edb62901205f65f414048ab8b7948b2d88fcc4))
- **repo:** add inline source maps to stylesheets ([ef749e5](https://github.com/d-zero-dev/kamado/commit/ef749e55dd4dfbe1d3ae2400dba2cc6168c12ef2))
- **repo:** add kd_config, the kamado.config.jsonc schema with defaults ([b663664](https://github.com/d-zero-dev/kamado/commit/b663664916e2209d4543ffad47dfd84bf0a40353))
- **repo:** add kd_core, the build export of the addon and the kamado-v3 CLI ([022e2df](https://github.com/d-zero-dev/kamado/commit/022e2dfcd6fac340c67b85e27300e6c4ff1bf7f8))
- **repo:** add kd_html arena DOM, an htmlparser2 parser port and a linkedom-compatible serializer ([702eb74](https://github.com/d-zero-dev/kamado/commit/702eb740c51d7eabf72723eb307acebfb7fc6df0))
- **repo:** add kd_html character references generated from WHATWG data ([8c613df](https://github.com/d-zero-dev/kamado/commit/8c613df4598fc1c60d22ccd7b24909afcf796389))
- **repo:** add kd_image and html.imageSizes ([5b9be9f](https://github.com/d-zero-dev/kamado/commit/5b9be9ff20ad984bdac09c2265b8d281d387e525))
- **repo:** add kd_js, the TSX to JavaScript compiler ([6448956](https://github.com/d-zero-dev/kamado/commit/6448956d4606f3f477f4767b5d80cf90ff6aa981))
- **repo:** add kd_site path mapping, overrides, conflicts and discovery ([d68ace1](https://github.com/d-zero-dev/kamado/commit/d68ace11bb5238abebb9fd931958f9fc23e9987f))
- **repo:** add page metadata merging and the pages.overrides format ([88c9384](https://github.com/d-zero-dev/kamado/commit/88c93847b5fa611767e018f8a272c264f02b9361))
- **repo:** add the dev server, stylesheet builds and a work-in-progress kd_css ([de3dda0](https://github.com/d-zero-dev/kamado/commit/de3dda0fd83cd5a6506ba1da4f35b812cd461376))
- **repo:** add the JSX runtime that compiled pages render with ([4f5931c](https://github.com/d-zero-dev/kamado/commit/4f5931cc8919adbf02a76f061ae4aae8348866e1))
- **repo:** add the kd_build incremental manifest with stat-first fingerprints ([6ea73f3](https://github.com/d-zero-dev/kamado/commit/6ea73f3f4f760fcf373fba8b4993081f41eb3a9e))
- **repo:** add the kd_html page glue that classifies fragments and documents like v2's getDOM ([94c1e66](https://github.com/d-zero-dev/kamado/commit/94c1e661257a14628d46399ca6371daaf2f1a38c))
- **repo:** add the kd_html selector engine for declarative rules ([5bae8c6](https://github.com/d-zero-dev/kamado/commit/5bae8c6f735e6f075da8c30e611dcbc185d7acf3))
- **repo:** add the kd_pool thread pool ([b3fc25d](https://github.com/d-zero-dev/kamado/commit/b3fc25d652ca101c9b428156a75529a996aed5ae))
- **repo:** add the v3 Rust workspace, RFC and parity harness ([eeffe59](https://github.com/d-zero-dev/kamado/commit/eeffe59cb4cc50a78b640d098e52033638fc467d))
- **repo:** build pages into chunk files, one function per page ([e78e9eb](https://github.com/d-zero-dev/kamado/commit/e78e9ebf1d545491bac4c95ec1680963fce80151))
- **repo:** build scripts with esbuild under the control of the core ([2a3bda6](https://github.com/d-zero-dev/kamado/commit/2a3bda64ccfc3aa3ba8071200952cddd667d5154))
- **repo:** convert files of mixins with markup, mixin blocks and Pug code ([3b41145](https://github.com/d-zero-dev/kamado/commit/3b411450e932d1b937a71a436865dfd2bf817f60))
- **repo:** convert mixins and raw markup from Pug, add html() to the JSX runtime ([070b2d9](https://github.com/d-zero-dev/kamado/commit/070b2d9302286ae894b009a2d678032f06df5eff))
- **repo:** convert Pug to TSX with a script, and treat project paths in script aliases as paths ([78df6a2](https://github.com/d-zero-dev/kamado/commit/78df6a2f7a51d3190bb211352dfc0a752dad40a0))
- **repo:** convert raw HTML lines, comments and filters of Pug, keep style text ([5aff50f](https://github.com/d-zero-dev/kamado/commit/5aff50f9959d294380259fbed1421c9888f5e04b)), closes [--#include](https://github.com/--/issues/include)
- **repo:** finish kd_css, a cssnano-equivalent CSS minifier ([463265a](https://github.com/d-zero-dev/kamado/commit/463265a552741ccb575b90a39c9972abe789bed6))
- **repo:** format JSON in script elements the way prettier does ([9c62452](https://github.com/d-zero-dev/kamado/commit/9c624523a95ac47b03df68bf2f4863882405a6c6))
- **repo:** inline [@import](https://github.com/import) in stylesheets like postcss-import did ([9c4d833](https://github.com/d-zero-dev/kamado/commit/9c4d833e3320734a01c0c2abf9ab5354a95202ad))
- **repo:** keep a template's order with html static, convert extends and pretty ([5cd67fc](https://github.com/d-zero-dev/kamado/commit/5cd67fc591502de8c6375f4abb40dff5cb30a2e6))
- **repo:** keep the Cargo version equal to the lerna version ([36da100](https://github.com/d-zero-dev/kamado/commit/36da100da5ef573272306ee09008cd4afee94d50))
- **repo:** minify inline scripts and event handlers with esbuild ([bc133dd](https://github.com/d-zero-dev/kamado/commit/bc133ddd62a7817226ffe4eb50ef7e4b5f126b01))
- **repo:** port html-minifier-terser's HTML minifier to kd_html::minify ([1545369](https://github.com/d-zero-dev/kamado/commit/1545369843b197647d051fd82e4857c550cf89b5))
- **repo:** port nav, breadcrumbs, titleList and formatDate to kamado-v3 ([5fc3056](https://github.com/d-zero-dev/kamado/commit/5fc305642233c04e19c6f34462e2ca113f772a5c))
- **repo:** port prettier's HTML printer to kd_html::print ([2a422bf](https://github.com/d-zero-dev/kamado/commit/2a422bf19e0b2a476fccc374f4cebb265a0d7147))
- **repo:** render JSX pages and layouts from Node, in worker threads ([69a9b1a](https://github.com/d-zero-dev/kamado/commit/69a9b1aa6b4abafec4730fd299e11b3e399ace0f))
- **repo:** render JSX pages in two steps: prepare, render, finish ([e6c28e1](https://github.com/d-zero-dev/kamado/commit/e6c28e127af151fd6ffe342f09d5cf4fab507ca7))
- **repo:** render the banner of built CSS and JS files in Rust ([baac96c](https://github.com/d-zero-dev/kamado/commit/baac96c777a6ca3d4f21df0c5a82c05e23703aa1))
- **repo:** replace pages.define names in JSX modules like esbuild's define ([3ba0496](https://github.com/d-zero-dev/kamado/commit/3ba04964cec066fb1e0b58955d4e21840a481755))
- **repo:** resolve custom media, import every BurgerEditor container ([dae1154](https://github.com/d-zero-dev/kamado/commit/dae1154c1b0b366dadd74d57347d0d99f45f3c25))
- **repo:** run pages through the HTML stages in kd_core ([3a22b16](https://github.com/d-zero-dev/kamado/commit/3a22b163e59b8ffe2692ae4db46cf1cbbe5d15f6))
- **repo:** ship a JSON Schema for kamado.config.jsonc ([d7b7ddb](https://github.com/d-zero-dev/kamado/commit/d7b7ddbd9563a1cdb489035ead61d6b28002097c))
- **repo:** show how many pages are rendered while a build runs ([f1126da](https://github.com/d-zero-dev/kamado/commit/f1126da7c326fff3a0ac4e400c4967e6ac5a7c49))
- **repo:** split a sitemap of more than 50000 addresses into files and an index ([426ca15](https://github.com/d-zero-dev/kamado/commit/426ca15275f7c3c2f607f5590f31ccfa9452d242))
- **repo:** support :where and :has in the kd_html selector engine ([2422bbe](https://github.com/d-zero-dev/kamado/commit/2422bbe7eabea6627cbbf1c4ea1fec3be09eb60b))
- **repo:** write pages as Shift_JIS, and the markup as the HTML standard says ([4a8b779](https://github.com/d-zero-dev/kamado/commit/4a8b779f6adbf0c33ae07534c2ecccf40447043d))
- **repo:** write sitemap.xml at the end of a build ([07cc87d](https://github.com/d-zero-dev/kamado/commit/07cc87dcf1aee331b3a171aedc7f70c7808b80ad))

### BREAKING CHANGES

- `kamado` is v3. v2 users stay on the 2.x releases (v2
  branch).

# [2.0.0-alpha.17](https://github.com/d-zero-dev/kamado/compare/v2.0.0-alpha.16...v2.0.0-alpha.17) (2026-08-12)

- refactor(page-compiler)!: drop host option and align hook types with linkedom ([ea9e4ef](https://github.com/d-zero-dev/kamado/commit/ea9e4ef277744e1cc8829fe47fd73c9f63f88be4))
- refactor(kamado)!: rewrite utils/dom on linkedom and drop url option ([ae36e68](https://github.com/d-zero-dev/kamado/commit/ae36e68accd671ba0ef73c89f46395de555421c4))
- feat(page-compiler)!: resolve compileHooks and transforms once per context ([33132ee](https://github.com/d-zero-dev/kamado/commit/33132ee68f8c7f9438206342a6fbccf2a05a167c))

### Bug Fixes

- **github:** automerge renovate vulnerability alert PRs ([d80f29e](https://github.com/d-zero-dev/kamado/commit/d80f29ebb9b78167e2bad340cf64cb2615bf5a4d))
- **github:** force renovate direct merge to preserve branch protection bypass ([7d399bf](https://github.com/d-zero-dev/kamado/commit/7d399bf5dfb5647f4fae3960908a45b2330d3590))
- **jsx-compiler:** fold toolchain/options into cacheDigest, key cache by filePath ([ed56d32](https://github.com/d-zero-dev/kamado/commit/ed56d32a35b4ae05ed37c0bb3ac9b09c8158d7c8))
- **kamado:** accept --!> comment terminator and detect head without getter side effect ([42558a0](https://github.com/d-zero-dev/kamado/commit/42558a0363676349ef478d9288c9e245a8f784d2))
- **kamado:** harden getDOM for linkedom edge cases ([a3d3400](https://github.com/d-zero-dev/kamado/commit/a3d340012b6f41299735a8b2d3b92d867d7ae774))
- **kamado:** harden incremental-build cache correctness ([d4bd38a](https://github.com/d-zero-dev/kamado/commit/d4bd38a1e01cb5244f8f1adb665f9449a2878f3c))
- **kamado:** preserve non-targeted cache entries when --force meets a target glob ([a0b6506](https://github.com/d-zero-dev/kamado/commit/a0b65062a16bdb8ca43030df511bf09974f69ba0))
- **kamado:** reject dangerous schemes and strip userinfo in resolveHref ([e694275](https://github.com/d-zero-dev/kamado/commit/e6942755dcc94b7b09fe3a765a7386d4617c28fa))
- **kamado:** resolve eslint/prettier hex-literal casing conflict ([f57d135](https://github.com/d-zero-dev/kamado/commit/f57d1356bc5b518001d8e5e44786aeb970aa78f9))
- **page-compiler:** block path traversal in imageSizes file resolution ([a06d0f4](https://github.com/d-zero-dev/kamado/commit/a06d0f4d62236fc24aa0f88308a7663a4f234161))
- **page-compiler:** close incremental-build staleness gaps in bundled compilers ([6f5509e](https://github.com/d-zero-dev/kamado/commit/6f5509e64cbf583aabee038a897314870c91e79b))
- **page-compiler:** harden resolveBaseURL against bad config and devServer gaps ([c53bfc0](https://github.com/d-zero-dev/kamado/commit/c53bfc04f70dcd4095ad247a7262f45f1f8b3067))
- **page-compiler:** iterate querySelectorAll result defensively ([7908097](https://github.com/d-zero-dev/kamado/commit/7908097c2affa22ac4687748b18951d63f59c699))
- **page-compiler:** tighten imageSizes URL/extension guards and selector scope ([491f2e7](https://github.com/d-zero-dev/kamado/commit/491f2e7bd22896348144d322a50a3ace6d3cf058))
- **page-compiler:** trim src and key imageSizes cache by file path ([e659f6f](https://github.com/d-zero-dev/kamado/commit/e659f6f71e3a544b67562e3340b520822e11156e))
- **repo:** sync lerna.json version field with installed lerna 10.0.0 ([ded33be](https://github.com/d-zero-dev/kamado/commit/ded33be5d2f71f5e8ea0968a75c945b28f6c74f9))

### Features

- **jsx-compiler:** add JSX/TSX compiler package for React SSR ([77c6dc5](https://github.com/d-zero-dev/kamado/commit/77c6dc5158342814cdd997e24312d39a3777702e))
- **kamado:** add incremental builds with verifying traces ([9adfae9](https://github.com/d-zero-dev/kamado/commit/9adfae9e1353ee8833399702da2d3842d09b5c21))
- **kamado:** add shared compiler helpers and unified cache clearing ([ad148e4](https://github.com/d-zero-dev/kamado/commit/ad148e419b5d8a3ad2c5274b3a059c34e5a209b7))
- **kamado:** default incremental cache to a temp dir, add --cache-dir and --force ([54b2625](https://github.com/d-zero-dev/kamado/commit/54b2625e3048fcc9ac7fe84dfdadf05ef0404c94))
- **kamado:** measure no-change incremental rebuilds in the benchmark ([6b7d0a1](https://github.com/d-zero-dev/kamado/commit/6b7d0a1b426221f0d6dd1472376572c4da298a50))
- **kamado:** optimize the build pipeline and add skip-unchanged writes ([445ae6a](https://github.com/d-zero-dev/kamado/commit/445ae6a705b749947ce05347b61e240f4842684d))
- **page-compiler:** add ctx.getHref/baseURL to manipulateDOM hook context ([5cb2009](https://github.com/d-zero-dev/kamado/commit/5cb200942ce0ca978f0f0ae0c3fa5753fa1478cd))
- **page-compiler:** report incremental-build inputs from the bundled compilers ([93d371c](https://github.com/d-zero-dev/kamado/commit/93d371c6ff8827b57bf82174f4a7d55d01534bb1))
- **pug-compiler:** cache compiled templates per build context ([fe7da15](https://github.com/d-zero-dev/kamado/commit/fe7da15ac55258a19068e95c2b56e55a0c30a7e1))
- **pug-compiler:** report pug includes for the incremental-build manifest ([2fc928d](https://github.com/d-zero-dev/kamado/commit/2fc928d8df9f2ffef204bd76930b2a89da8c8be9))
- **script-compiler:** add inline sourcemap option ([ef1747e](https://github.com/d-zero-dev/kamado/commit/ef1747e3f7afb2a36e1f87c3c48b2c20f16ee418))
- **script-compiler:** bundle in memory and select output by path ([fb87d98](https://github.com/d-zero-dev/kamado/commit/fb87d986b777371be39bf7efd0a63df7eeb672fc))
- **script-compiler:** default sourcemap to 'onServer' ([e3c1a53](https://github.com/d-zero-dev/kamado/commit/e3c1a536d4287f7f64f75a4d8cbf15140b7dbc63))
- **script-compiler:** support 'onServer' for sourcemap option ([fdec413](https://github.com/d-zero-dev/kamado/commit/fdec413b7ed109b1554ba1ff06985a577f421718))
- **style-compiler:** add inline sourcemap option ([4660ded](https://github.com/d-zero-dev/kamado/commit/4660dedbc13985bfa41e1ce578d6a986efb0bc00))
- **style-compiler:** build the PostCSS processor once per context ([3c0e50f](https://github.com/d-zero-dev/kamado/commit/3c0e50f8621c8d92eff3a2f83bcdf239ef224f51))
- **style-compiler:** default sourcemap to 'onServer' ([0e8f13e](https://github.com/d-zero-dev/kamado/commit/0e8f13e7042083ee20ffd988c0011b7dbe117ef2))
- **style-compiler:** support 'onServer' for sourcemap option ([10c8019](https://github.com/d-zero-dev/kamado/commit/10c80194b62a5e075928d4543ec9eea7822f450f))

### BREAKING CHANGES

- DomSerializeOptions no longer accepts `url`. The
  previous lib.dom-shaped Window/Element types are replaced with linkedom
  derived DomWindow/DomElement types, so hook signatures change.
- function forms of `compileHooks` and `transforms` are now
  resolved once per build/serve context instead of once per file. Resolved
  hooks and transform instances are shared by all pages of a context and may
  run concurrently, so factories must be file-independent and instances must
  not keep per-page mutable state. See MILESTONE.md for the migration guide.

  Details:
  - pass the compile cache flag through the transpile layer into compile hook
    compilers (CompilerFunction gains an optional 4th `cache` parameter)
  - hoist parseErrorMode resolution out of the per-file path
  - add specs for cache-flag plumbing and once-per-context hook resolution

- ManipulateDOMOptions no longer accepts `host`; it
  existed only to pass `url` into the (now removed) DomSerializeOptions.
  Hook signatures use DomElement/DomWindow from kamado/utils/dom.

# [2.0.0-alpha.16](https://github.com/d-zero-dev/kamado/compare/v2.0.0-alpha.15...v2.0.0-alpha.16) (2026-05-12)

- refactor(page-compiler)!: route all transform failures through formatOptions.parseError ([4b1d189](https://github.com/d-zero-dev/kamado/commit/4b1d1897c4db2daadba7a4555f916f6682eed48c))

### Features

- **kamado:** add outputPathConflict policy for output-path collisions ([e75dcbb](https://github.com/d-zero-dev/kamado/commit/e75dcbb6a5bc39e524811c9a0c49386043f40f3c))

### BREAKING CHANGES

- `PrettierOptions.parseError` and the `PrettierParseErrorMode`
  type are removed. The `DefaultPageTransformsOptions` interface is removed and
  `createDefaultPageTransforms()` no longer takes an argument. The unified type
  is now `ParseErrorMode` exported from the package entry. Error message format
  changed to `Transform '<name>' failed on <source>: <original>`.

Tests cover prettier, minifier, and custom-transform failure under each of the
three modes, plus pipeline continuation (a second failure after the first is
still logged) and the `inputPath` -> `outputPath` fallback in the message.

# [2.0.0-alpha.15](https://github.com/d-zero-dev/kamado/compare/v2.0.0-alpha.14...v2.0.0-alpha.15) (2026-05-12)

### Bug Fixes

- **page-compiler:** include source file path when Prettier formatting fails ([8e38f28](https://github.com/d-zero-dev/kamado/commit/8e38f2872b030a674548070ea5cad08b8adb9b6d))

### Features

- **page-compiler:** add formatOptions.parseError for prettier error policy ([41047c2](https://github.com/d-zero-dev/kamado/commit/41047c2eb7c841cf83e840e2b040ec5a0a8d6976))

# [2.0.0-alpha.14](https://github.com/d-zero-dev/kamado/compare/v2.0.0-alpha.13...v2.0.0-alpha.14) (2026-05-11)

### Features

- **kamado:** add outputPathField for frontmatter-driven output overrides ([44278cf](https://github.com/d-zero-dev/kamado/commit/44278cf1a507bb5ef89b8a9be439096d72360cb6))

# [2.0.0-alpha.13](https://github.com/d-zero-dev/kamado/compare/v2.0.0-alpha.12...v2.0.0-alpha.13) (2026-04-10)

### Bug Fixes

- **github:** add dist-tag detection to publish workflow ([8b8cda9](https://github.com/d-zero-dev/kamado/commit/8b8cda9d80dbbb0f165a1f5386ebf9a95ee37267))
- **kamado:** change changeOrigin default to false and update docs ([add5398](https://github.com/d-zero-dev/kamado/commit/add5398052f4a001394ab003d15d727b1577df74))

### Features

- **kamado:** add proxy support for dev server ([795dd6a](https://github.com/d-zero-dev/kamado/commit/795dd6ae950ec8491ac17bf97270778029fdd036))
- **kamado:** allow pathRewrite to return Promise<string> ([2c0e633](https://github.com/d-zero-dev/kamado/commit/2c0e6332381e0ddd583499345fbb5ef62b295558))

# [2.0.0-alpha.12](https://github.com/d-zero-dev/kamado/compare/v2.0.0-alpha.11...v2.0.0-alpha.12) (2026-04-07)

**Note:** Version bump only for package kamado-monorepo

# [2.0.0-alpha.11](https://github.com/d-zero-dev/kamado/compare/v2.0.0-alpha.10...v2.0.0-alpha.11) (2026-04-07)

### Bug Fixes

- **repo:** add repository field to [@kamado-io](https://github.com/kamado-io) packages for OIDC provenance ([90201ed](https://github.com/d-zero-dev/kamado/commit/90201edd92e1e5ac1e889e73ec64fd1f6a1b9e78))

# [2.0.0-alpha.10](https://github.com/d-zero-dev/kamado/compare/v2.0.0-alpha.9...v2.0.0-alpha.10) (2026-04-07)

### Bug Fixes

- **kamado:** fix repository URL typo in package.json ([91d2240](https://github.com/d-zero-dev/kamado/commit/91d2240ce07f0e1dfe360cedd53210cb991bec02))

# [2.0.0-alpha.9](https://github.com/d-zero-dev/kamado/compare/v2.0.0-alpha.8...v2.0.0-alpha.9) (2026-04-07)

### Bug Fixes

- **repo:** add supply chain attack mitigations ([0dae91d](https://github.com/d-zero-dev/kamado/commit/0dae91d9721999377eb2bd5498ca9223cc0fd0a6))

# [2.0.0-alpha.8](https://github.com/d-zero-dev/kamado/compare/v2.0.0-alpha.7...v2.0.0-alpha.8) (2026-03-24)

**Note:** Version bump only for package kamado-monorepo

# [2.0.0-alpha.7](https://github.com/d-zero-dev/kamado/compare/v2.0.0-alpha.6...v2.0.0-alpha.7) (2026-03-23)

**Note:** Version bump only for package kamado-monorepo

# [2.0.0-alpha.6](https://github.com/d-zero-dev/kamado/compare/v2.0.0-alpha.5...v2.0.0-alpha.6) (2026-03-23)

**Note:** Version bump only for package kamado-monorepo

# [2.0.0-alpha.5](https://github.com/d-zero-dev/kamado/compare/v2.0.0-alpha.4...v2.0.0-alpha.5) (2026-03-23)

### Bug Fixes

- add meta property to BreadcrumbItem for metadata access ([#106](https://github.com/d-zero-dev/kamado/issues/106)) ([beec417](https://github.com/d-zero-dev/kamado/commit/beec4170eb662d1b1bcf5eebfdf9945c13b8c160))
- improve breadcrumb meta type safety and test coverage ([#106](https://github.com/d-zero-dev/kamado/issues/106)) ([729bea2](https://github.com/d-zero-dev/kamado/commit/729bea22e94785fb9197a8a79167f91902021e7d))

# [2.0.0-alpha.4](https://github.com/d-zero-dev/kamado/compare/v2.0.0-alpha.3...v2.0.0-alpha.4) (2026-03-13)

**Note:** Version bump only for package kamado-monorepo

# [2.0.0-alpha.3](https://github.com/d-zero-dev/kamado/compare/v2.0.0-alpha.2...v2.0.0-alpha.3) (2026-03-12)

### Bug Fixes

- **page-compiler:** prevent false prefix match in ancestor path traversal ([fd5781a](https://github.com/d-zero-dev/kamado/commit/fd5781a2fe0f4d5b23eb083c2a6e7142dfec7194))

# [2.0.0-alpha.2](https://github.com/d-zero-dev/kamado/compare/v2.0.0-alpha.1...v2.0.0-alpha.2) (2026-03-12)

### Bug Fixes

- security, performance, and robustness improvements across packages ([d352a2b](https://github.com/d-zero-dev/kamado/commit/d352a2b4c05eab35a1ef0acc321e41f4bef03c28))

### Features

- **page-compiler:** add comparator option for navigation sort order ([9b3d070](https://github.com/d-zero-dev/kamado/commit/9b3d070f147aec26423ea776b2b8f3e12d0c3138))

### Reverts

- Revert "chore: update yarn.lock" ([1d58d1e](https://github.com/d-zero-dev/kamado/commit/1d58d1e9ce45716c064a6ac959bb01c0b25f9882))

# [2.0.0-alpha.1](https://github.com/d-zero-dev/kamado/compare/v2.0.0-alpha.0...v2.0.0-alpha.1) (2026-02-07)

### Bug Fixes

- **kamado:** correct lifecycle hook parameter types from Config to Context ([cac8c31](https://github.com/d-zero-dev/kamado/commit/cac8c31cbf36ee3042db7faea538f73ef280c295))

- feat(kamado)!: add Compilers callback API types ([c47a4b5](https://github.com/d-zero-dev/kamado/commit/c47a4b52f17000825d8acf3da453c94a46a9c917))
- feat(style-compiler)!: convert styleCompiler to createStyleCompiler generic factory ([2571217](https://github.com/d-zero-dev/kamado/commit/2571217adb54b6ee88c0c46be5c5595c42cd8089))
- feat(script-compiler)!: convert scriptCompiler to createScriptCompiler generic factory ([77bc9ca](https://github.com/d-zero-dev/kamado/commit/77bc9ca83fcc343aa7760b53e2effeea5a27b0a2))
- feat(pug-compiler)!: add generic MetaData type parameter to createCompileHooks ([51319e2](https://github.com/d-zero-dev/kamado/commit/51319e266cfea6cd4be6317e0dc80b26170d8a4b))
- feat(page-compiler)!: convert pageCompiler to createPageCompiler generic factory ([606037c](https://github.com/d-zero-dev/kamado/commit/606037c56377bf3631a491efe657c877d209ceaf))
- feat(page-compiler)!: convert defaultPageTransforms to generic factory function ([c7523d4](https://github.com/d-zero-dev/kamado/commit/c7523d4d3809812476469eff5f6800ff24b1501d))
- feat(page-compiler)!: add generic MetaData type parameter to interfaces and transforms ([3b48bd9](https://github.com/d-zero-dev/kamado/commit/3b48bd94bd76004772566d35182207dd014037a6))
- feat(kamado)!: add generic MetaData type parameter to core interfaces ([c0fe5f9](https://github.com/d-zero-dev/kamado/commit/c0fe5f9fb40852c9a2aa7b3cb73c17cdd5dc4eaa))
- refactor(page-compiler)!: rename filter to filterNavigationNode ([83d3573](https://github.com/d-zero-dev/kamado/commit/83d35738a2a41dba9f3ed76ccef0c88bbf5eda1c))
- refactor(page-compiler)!: rename transformNode to filter ([21ee93e](https://github.com/d-zero-dev/kamado/commit/21ee93e51af1a9585ca4f5528b50a88a560d8e3d))
- refactor(page-compiler)!: change transformNode return type to boolean ([fafc368](https://github.com/d-zero-dev/kamado/commit/fafc368183d50ddf7924f60d75f5c7a9d71ca1a1))
- refactor(page-compiler)!: use addMetaData API from @d-zero/shared 0.18.0 ([1742e52](https://github.com/d-zero-dev/kamado/commit/1742e529ad1da9402d02ec2493de85577a630b45))
- refactor(page-compiler)!: simplify title handling and use metaData.title ([5616bee](https://github.com/d-zero-dev/kamado/commit/5616bee0b80bb4aed34943ccb7ccec35567dc4d1))
- refactor(kamado)!: change pageList return type from title to PageData ([436fdde](https://github.com/d-zero-dev/kamado/commit/436fddebe7a6841ceb5716afbf5a06be42afa5e1))
- refactor(kamado)!: remove deprecated title.ts and title auto-population ([0dd6870](https://github.com/d-zero-dev/kamado/commit/0dd6870e3f806b6c5b23cc404356724c4cb15486))
- refactor(kamado)!: extract getContentFromFile and getContentFromFileObject functions ([4421f8f](https://github.com/d-zero-dev/kamado/commit/4421f8fc3ede85b058dce4266afe741441ee55b7))

### Features

- **kamado:** add createCompileFunctions utility ([f91c7d1](https://github.com/d-zero-dev/kamado/commit/f91c7d180be2ca1ab12eb8614e94b8ee6046b9a0))
- **kamado:** add default generic parameters to user-facing types ([387d820](https://github.com/d-zero-dev/kamado/commit/387d820b17db7da0256cb003236d045f71d057dd))
- **kamado:** add defineConfig helper for type-safe configuration ([41cb4c4](https://github.com/d-zero-dev/kamado/commit/41cb4c4e2394a6bb35888a71df352407ebcbb5ef))
- **kamado:** change MetaData to empty interface and document Config<M> invariance ([414956b](https://github.com/d-zero-dev/kamado/commit/414956b09c6d73cc504dbf4d9aab24d9077f962a))

### BREAKING CHANGES

- Config.compilers is now a callback function instead of
  an array. Users must use `compilers: (def) => [def(factory(), opts)]`
  form for type-safe compiler definition.

Add CompilerDefine<M>, CustomCompilerFactory<M>, and Compilers<M> types.
Update mergeConfig default to callback form.

Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>

- Replace styleCompiler constant with
  createStyleCompiler<M>() factory function to support generic
  MetaData type parameter
- Replace scriptCompiler constant with
  createScriptCompiler<M>() factory function to support generic
  MetaData type parameter
- createCompileHooks now requires a generic type
  parameter <M extends MetaData> and returns () => CompileHooksObject<M>
  to support type-safe custom metadata
- Replace pageCompiler constant with
  createPageCompiler<M>() factory function. NavNode type now includes
  custom metadata via Node<NavNodeMetaData & M>. Breadcrumbs and nav
  features are generalized to propagate type-safe metadata throughout
  the compilation pipeline.
- Replace defaultPageTransforms constant with
  createDefaultPageTransforms<M>() factory function to support
  generic MetaData type parameter
- Add generic type parameter <M extends MetaData> to
  PageCompilerOptions, CompileData, CompileHook, CompilerFunction, and
  all transform functions to propagate type-safe metadata support from
  the kamado package
- Add generic type parameter <M extends MetaData> to
  Config, Context, UserConfig, and related interfaces/functions for
  type-safe custom metadata support
- Rename PageCompilerOptions.filter to filterNavigationNode

More descriptive name to clarify this filters navigation nodes specifically.

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>

- Rename transformNode/transformNavNode to filter

* Rename GetNavTreeOptions.transformNode to filter
* Rename PageCompilerOptions.transformNavNode to filter
* Rename internal transformTreeNodes to filterTreeNodes
* Update JSDoc with @param descriptions

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>

- transformNode now returns boolean instead of NavNode

* Return true to keep the node, false to remove it
* Simplifies the API by focusing on filtering rather than transformation
* Remove tests for node property transformation (no longer supported)

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>

- NavNode now uses node.meta.title instead of node.title

* Use pathListToTree addMetaData option instead of filter with @ts-ignore
* Remove generic type parameter <TOut> from getNavTree and related types
* Access title via node.meta.title (type-safe)
* Simplify JSDoc comments

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>

- Remove getTitle, getTitleFromStaticFile, and optimizeTitle

* Remove getTitle and getTitleFromStaticFile functions
* Remove optimizeTitle option from PageCompilerOptions and feature options
* Replace getTitleFromDOM with getTitleFromHtmlString (public API)
* Update breadcrumbs and nav to use metaData.title instead of title
* Add ./title export for users to use in pageList hook
* Update tests to use metaData.title in mock data

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>

- pageList hook now returns PageData[] instead of
  (CompilableFile & { title?: string })[]

* Add PageData interface extending CompilableFile with optional metaData
* Title should now be set via metaData.title instead of title property
* Update documentation to reflect new PageData type and metaData usage

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>

- kamado no longer auto-populates pageList titles.
  Users should set titles via config.pageList hook, or rely on
  page-compiler's getTitle fallback in breadcrumbs/nav.

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>

- Remove get() method from FileObject and CompilableFile interfaces

* Add getContentFromFile() for CompilableFile (parses front matter, merges JSON metadata)
* Add getContentFromFileObject() for FileObject (simple read, no parsing)
* Remove get() method from types.ts and get-file.ts implementation
* Update internal usages in create-compiler.ts and deprecated/title.ts
* Add unit tests for new functions

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>

# [2.0.0-alpha.0](https://github.com/d-zero-dev/kamado/compare/v1.3.0...v2.0.0-alpha.0) (2026-02-03)

### Bug Fixes

- **page-compiler:** remove characterEntities from defaultPageTransforms ([cda1331](https://github.com/d-zero-dev/kamado/commit/cda1331aa9173ebd0d41f30b9be01da4648d33cf))
- **page-compiler:** use domSerialize and pass parent elements to imageSizes ([d8f71ad](https://github.com/d-zero-dev/kamado/commit/d8f71ad6a4907f447fa469c95c1b1fe4032ac007))

- refactor(page-compiler)!: move format transforms to transform directory ([329d266](https://github.com/d-zero-dev/kamado/commit/329d2661c39d451dfe3afae78dbe6475c0a1cf1a))
- refactor(page-compiler)!: replace individual format options with unified transforms option ([10b26ec](https://github.com/d-zero-dev/kamado/commit/10b26ec68c28c32285b80f28e9fd475543aba66d))
- refactor(kamado)!: unify Transform interface for page-compiler and devServer ([513e654](https://github.com/d-zero-dev/kamado/commit/513e654b0c794cadda2ba3074b6b82947b600d98))
- refactor(page-compiler)!: update pageTransform option names in pageCompiler ([59b8f88](https://github.com/d-zero-dev/kamado/commit/59b8f88563149aef301cd56dfd6afb52165de299))
- refactor(page-compiler)!: rename pageTransform API hooks ([365a5a1](https://github.com/d-zero-dev/kamado/commit/365a5a1a39d69eb786ffff2bab91d9c5fabf1d44))
- refactor(page-compiler)!: rename format files to page-transform ([4496365](https://github.com/d-zero-dev/kamado/commit/4496365bae291d941d383ae0237fa3d2f451a214))
- refactor(page-compiler)!: rename format files to page-transform ([b4e324a](https://github.com/d-zero-dev/kamado/commit/b4e324a8913dbf0a71b96eacb797dc5363f02a16))
- refactor(page-compiler)!: rename formatHtml to pageTransform ([bba3fd3](https://github.com/d-zero-dev/kamado/commit/bba3fd3f2369911c5637ce27b7a9922171c04614))
- refactor(page-compiler)!: split formatHtml into modular pipeline processors ([2c5bb43](https://github.com/d-zero-dev/kamado/commit/2c5bb435ccc84748ed6e1cbecc83646d9c7ba6df))
- refactor(kamado)!: change computeOutputPath signature to context pattern ([c5643b8](https://github.com/d-zero-dev/kamado/commit/c5643b831cf7552d2fc07bfa4b809c2a701f8f7d))
- refactor(kamado)!: apply context+options pattern to getAssetGroup ([a602d92](https://github.com/d-zero-dev/kamado/commit/a602d92cd279fbd0c2fb25a7e056feaf98a05a56))
- refactor(pug-compiler)!: remove index.ts and use pug-compiler.ts ([f8c798b](https://github.com/d-zero-dev/kamado/commit/f8c798b2402b3f48ebb80e9a37422e3a4f6ed255))
- refactor(style-compiler)!: remove index.ts and use style-compiler.ts ([552bb73](https://github.com/d-zero-dev/kamado/commit/552bb73bc6db73a58f28807208fa69863d57e5f2))
- refactor(script-compiler)!: remove index.ts and use script-compiler.ts ([657147d](https://github.com/d-zero-dev/kamado/commit/657147d3317f0c416599d4f8d9c8a98d83dfb90e))
- feat(page-compiler)!: add compile parameter to hook signatures ([b6d714b](https://github.com/d-zero-dev/kamado/commit/b6d714bd1dacfdd0c0b4f73e9d9f36739a6ca3c8))
- refactor(kamado)!: add compile parameter to CustomCompileFunction ([1dbd6d0](https://github.com/d-zero-dev/kamado/commit/1dbd6d01d053e2f4ee78bab06372ebe4c71d20d3))
- feat(kamado)!: remove features export completely ([8237c75](https://github.com/d-zero-dev/kamado/commit/8237c75608961ff72abfab944b94ed6c6dda5057))
- docs(kamado)!: update compiler API documentation to use CustomCompiler ([77213e7](https://github.com/d-zero-dev/kamado/commit/77213e7fbb922a33a0f1a9078c0886f773bd5384))
- feat(style-compiler)!: use createCustomCompiler from kamado ([9568803](https://github.com/d-zero-dev/kamado/commit/9568803835e4d98ba3dce5e49287ff533fd72ed2))
- feat(script-compiler)!: use createCustomCompiler from kamado ([ba49260](https://github.com/d-zero-dev/kamado/commit/ba492605e6c79376dcf34c8615f1497521631f5f))
- feat(page-compiler)!: use createCustomCompiler from kamado ([5727e7e](https://github.com/d-zero-dev/kamado/commit/5727e7e6364a212f26a422b169ecfeab72de46f4))
- feat(kamado)!: rename compiler API types to custom compiler ([4ad3229](https://github.com/d-zero-dev/kamado/commit/4ad322969ba727e0fe5c066366633ca1b75aea91))

### Features

- **page-compiler:** add function support to transforms option ([ced2d4c](https://github.com/d-zero-dev/kamado/commit/ced2d4cdeefab2a470360c8b5e00b97f093f0727))
- **repo:** add monorepo-architect skill ([be31ef4](https://github.com/d-zero-dev/kamado/commit/be31ef4756a96acd905bca215ab4842b0248fd6b))

### BREAKING CHANGES

- Move and refactor format/ transforms to transform/ directory

File movements and removals:

- Delete format/build-transform-context.ts (no longer needed)
- Delete format/preprocess-content.ts (functionality removed)
- Delete format/postprocess-content.ts (functionality removed)
- Move format/character-entities.ts -> transform/character-entities.ts
- Move format/doctype.ts -> transform/doctype.ts
- Move format/line-break.ts -> transform/line-break.ts
- Move format/manipulate-dom.ts -> transform/manipulate-dom.ts
- Move format/minifier.ts -> transform/minifier.ts
- Move format/prettier.ts -> transform/prettier.ts

All transform factory functions now:

- Accept options parameter only (no context parameter)
- Return Transform object directly
- Have simpler, unified API surface
- Remove unused preprocess/postprocess transform builders

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>

- Replace granular formatting options with flexible Transform Pipeline

Removed options:

- imageSizes (boolean | ImageSizesOptions)
- minifier (boolean | HMTOptions)
- prettier (boolean | PrettierOptions)
- lineBreak ('\n' | '\r\n')
- characterEntities (boolean)

Added option:

- transforms: Transform[] | ((defaultTransforms: readonly Transform[]) => Transform[])

Users must now configure transforms explicitly or use defaultPageTransforms.
Function variant allows extending defaults without importing defaultPageTransforms.

Migration guide:

```typescript
// Before
pageCompiler({ imageSizes: true, minifier: { collapseWhitespace: true } });

// After (using defaults)
pageCompiler({ transforms: defaultPageTransforms });

// After (customizing)
import { manipulateDOM, minifier } from '@kamado-io/page-compiler';
pageCompiler({
	transforms: [
		manipulateDOM({ imageSizes: true }),
		minifier({ options: { collapseWhitespace: true } }),
	],
});

// After (extending defaults without import)
pageCompiler({
	transforms: (defaults) => [customTransform, ...defaults],
});
```

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>

- Rename ResponseTransform to Transform and extend TransformContext

Type changes:

- ResponseTransform -> Transform
- Transform.name is now required (was optional)
- TransformContext extended with filePath, outputDir, and compile properties

This unifies the transform interfaces between page-compiler and devServer.transforms,
enabling better code reuse and consistency across the compilation pipeline.

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>

- Update pageTransform call to use new option names

Updated option names when calling pageTransform:

- beforeSerialize -> preprocessContent
- afterSerialize -> manipulateDOM
- replace -> postprocessContent

This aligns the pageCompiler implementation with the renamed pageTransform API.

- Rename pageTransform hook APIs for clarity

API renames:

- beforeSerialize -> preprocessContent (content preprocessing before DOM parsing)
- afterSerialize -> manipulateDOM (DOM manipulation after parsing)
- replace -> postprocessContent (content postprocessing after serialization)

Updated type definitions and internal implementations:

- PageCompilerOptions, PageTransformOptions interfaces
- PreprocessContentContext, ManipulateDOMContext, PostprocessContentContext types
- preprocessContent(), manipulateDOM(), postprocessContent() processor functions
- Updated JSDoc comments to reflect new phase names

* Rename format processor files to match pageTransform API

File renames:

- before-serialize.ts -> preprocess-content.ts
- dom-serialize.ts -> manipulate-dom.ts
- replace.ts -> postprocess-content.ts

This is the first step of the breaking change.
The next commit will update internal implementations and API names.

- Rename format.ts to page-transform.ts

* Rename src/format.ts to src/page-transform.ts
* Rename src/format.spec.ts to src/page-transform.spec.ts
* Update package.json exports: ./format -> ./page-transform
* Update all import statements to use ./page-transform.js
* Update README.md import examples

This aligns file names with the function name pageTransform.

Migration:

- Import from '@kamado-io/page-compiler/page-transform' instead of '@kamado-io/page-compiler/format'

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>

- Replace formatHtml with pageTransform

* Rename formatHtml function to pageTransform
* Rename FormatHtmlContext to PageTransformContext
* Rename FormatHtmlOptions to PageTransformOptions
* Reorganize options by transformation phase (beforeFormat, domManipulation, afterFormat)
* Update all documentation and examples

The transformation pipeline is now explicitly divided into three phases:

1. Phase 1: beforeFormat - String transformations before DOM parsing
2. Phase 2: domManipulation - DOM-based transformations
3. Phase 3: afterFormat - String transformations after DOM serialization

Migration:

- Import { pageTransform } instead of { formatHtml }
- Use PageTransformContext instead of FormatHtmlContext
- Use PageTransformOptions instead of FormatHtmlOptions
- Function signature and options remain the same

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>

- Add boolean support to minifier option type

Split the 130+ line formatHtml function into 9 separate processor functions:

- buildTransformContext: Builds TransformContext for hooks
- beforeSerialize: Executes beforeSerialize hook
- domSerialize: DOM serialization with image size injection
- characterEntities: Converts characters to HTML entities
- doctype: Inserts DOCTYPE declaration
- prettier: Formats HTML with Prettier
- minifier: Minifies HTML with html-minifier-terser
- lineBreak: Normalizes line breaks
- replace: Final content replacement

Each processor follows a curried pattern: initialized with context/options,
returns a function that processes content. Processors are executed in a
pipeline array for clear, sequential transformation flow.

Type change:

- PageCompilerOptions.minifier: HMTOptions → HMTOptions | boolean
  (now supports false to disable minification)

Benefits:

- Single responsibility: Each function has one clear purpose
- Testability: Individual processors can be tested independently
- Maintainability: Easy to add, modify, or remove processing steps
- Readability: Main function is now a clear pipeline

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>

- computeOutputPath now takes a single context object
  instead of 4 separate parameters

* Add ComputeOutputPathContext interface to types.ts
* Update computeOutputPath signature (4 params → context object)
* Update call site in get-file.ts
* Update JSDoc example code
* Update 9 test cases in output-path.spec.ts

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>

- getAssetGroup function signature changed from
  getAssetGroup(options) to getAssetGroup(context, options?).

Before:
getAssetGroup({
inputDir: '/path',
outputDir: '/path',
compilerEntry: {...},
glob: '\*_/_.html'
})

After:
getAssetGroup(
{ inputDir: '/path', outputDir: '/path', compilerEntry: {...} },
{ glob: '\*_/_.html' }
)

- Split GetAssetsOptions into GetAssetGroupContext + GetAssetGroupOptions
- Update internal call sites in build.ts and assets.spec.ts
- All 155 tests passing

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>

- Internal file structure changed. Public API unchanged.

* Create src/pug-compiler.ts (re-exports)
* Rename src/index.spec.ts to src/pug-compiler.spec.ts
* Update spec import path
* Update package.json (main, types, exports)
* Delete src/index.ts

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>

- Internal file structure changed. Public API unchanged.

* Create src/style-compiler.ts (move impl from index.ts)
* Update package.json (main, types, exports)
* Delete src/index.ts

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>

- Internal file structure changed. Public API unchanged.

* Create src/script-compiler.ts (move impl from index.ts)
* Update package.json (main, types, exports)
* Delete src/index.ts

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>

- beforeSerialize and afterSerialize hook signatures changed

The PageCompilerOptions hook signatures now include a compile parameter
enabling hooks to compile dependencies during page processing:

beforeSerialize:
Old: (content, isServe, context) => Promise<string> | string
New: (content, isServe, context, compile) => Promise<string> | string

afterSerialize:
Old: (elements, window, isServe, context) => Promise<void> | void
New: (elements, window, isServe, context, compile) => Promise<void> | void

Also adapts the internal compiler function to the new CustomCompileFunction
signature.

Migration: Update all beforeSerialize and afterSerialize hook implementations
to accept the compile parameter.

- CustomCompileFunction signature changed to include compile parameter

The CustomCompileFunction interface now requires a compile parameter as the
second argument, enabling compilers to recursively compile other files during
compilation (e.g., layouts, includes).

Old signature:
(compilableFile, log?, cache?) => Promise<string | ArrayBuffer>

New signature:
(compilableFile, compile, log?, cache?) => Promise<string | ArrayBuffer>

Changes:

- Add new compiler.ts with CompileFunction interface and createCompiler
- Update CustomCompileFunction to accept compile parameter
- Refactor builder and server to use centralized createCompiler
- Add comprehensive JSDoc comments for all compiler interfaces
- Export CompileFunction from compiler/index.ts

Migration: All custom compilers must update their function signature to accept
the compile parameter, even if not used.

- Remove ./features export from kamado package

Changes:

- Move features/title.ts to deprecated/title.ts (remove getTitleFromStaticFile)
- Delete features directory files (breadcrumbs, nav, title-list)
- Remove "./features" from package.json exports
- These features are already migrated to @kamado-io/page-compiler

Migration: Import from @kamado-io/page-compiler instead of kamado/features

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>

- Update documentation to reflect renamed compiler types

Type renames in documentation:

- CompilerPlugin -> CustomCompilerPlugin
- Compiler -> CustomCompiler
- CompileFunction -> CustomCompileFunction

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>

- Update import to use renamed createCustomCompiler function

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>

- Update import to use renamed createCustomCompiler function

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>

- Update import to use renamed createCustomCompiler function

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>

- Rename all compiler-related types and functions

Type renames:

- Compiler -> CustomCompiler
- CompilerPlugin -> CustomCompilerPlugin
- CompileFunction -> CustomCompileFunction
- CompilerWithMetadata -> CustomCompilerWithMetadata
- CompilerMetadataOptions -> CustomCompilerMetadataOptions
- CompilerFactoryResult -> CustomCompilerFactoryResult
- createCompiler -> createCustomCompiler

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>

# [1.3.0](https://github.com/d-zero-dev/kamado/compare/v1.2.0...v1.3.0) (2026-01-29)

### Bug Fixes

- **page-compiler:** use Context to determine isServe flag correctly ([b4d4715](https://github.com/d-zero-dev/kamado/commit/b4d4715ee2db985a5023a7f6750ec682fd6157fe))

### Features

- **kamado:** add response transform API for dev server ([4290f69](https://github.com/d-zero-dev/kamado/commit/4290f69d90e735e602c32f66c15fddcfb408b0f9))
- **kamado:** add server start path configuration ([a133234](https://github.com/d-zero-dev/kamado/commit/a133234c7b44ea1e2c2617341f388d6f845bc610))
- **kamado:** introduce Context type to separate config from execution mode ([9d47de5](https://github.com/d-zero-dev/kamado/commit/9d47de5a1621077f1673ae894546e05e30994997))
- **page-compiler:** add dev-transform utilities for Transform API ([629b48b](https://github.com/d-zero-dev/kamado/commit/629b48bc5e7608a7f828d899fa7ee5b34fa0966d))
- **page-compiler:** add formatHtml to package.json exports ([093945f](https://github.com/d-zero-dev/kamado/commit/093945f0f2e0cba47f42e291a8549c40dbb2254a))
- **page-compiler:** add TransformContext to afterSerialize hook ([086ecd1](https://github.com/d-zero-dev/kamado/commit/086ecd19663811ae60ad1d93a9111f8b2a4b66a9))
- **page-compiler:** add TransformContext to beforeSerialize hook ([bcee5e6](https://github.com/d-zero-dev/kamado/commit/bcee5e64099b3d339b4e84e5dd13268423ee6188))

# [1.2.0](https://github.com/d-zero-dev/kamado/compare/v1.1.0...v1.2.0) (2026-01-09)

### Bug Fixes

- **kamado:** apply AND condition for glob filtering in getAssetGroup ([d885e24](https://github.com/d-zero-dev/kamado/commit/d885e247598087529ef40f8be337cd2ccb25dc18))

### Features

- **page-compiler:** add transform options to breadcrumbs and navigation features ([f50c9d8](https://github.com/d-zero-dev/kamado/commit/f50c9d86586c7c643d3e303e22e64dca663df333))

## [Unreleased]

### Deprecated

- **kamado:** `kamado/features` module is now deprecated and will be removed in v2.0.0
  - `getBreadcrumbs` - use `@kamado-io/page-compiler` instead
  - `getNavTree` - use `@kamado-io/page-compiler` instead
  - `titleList` - use `@kamado-io/page-compiler` instead
  - `getTitle` - use `@kamado-io/page-compiler` instead
  - `getTitleFromStaticFile` - use `@kamado-io/page-compiler` instead

# [1.1.0](https://github.com/d-zero-dev/kamado/compare/v1.0.0...v1.1.0) (2026-01-07)

### Bug Fixes

- **kamado:** add error handling for missing config file ([7dcbe37](https://github.com/d-zero-dev/kamado/commit/7dcbe374d307475c56d55129d348a9fd1da45dfa))

### Features

- **kamado:** add --config CLI option to specify config file path ([893c8bc](https://github.com/d-zero-dev/kamado/commit/893c8bc731bb3c44d3cb5c87f83035f7b3efc3a4))
- **kamado:** add pageList config option type definition ([e62f4ff](https://github.com/d-zero-dev/kamado/commit/e62f4ff3ab60c1e9dcfed5bc1e50ce245ee8c698))
- **kamado:** add pageList to config merge ([8a4b904](https://github.com/d-zero-dev/kamado/commit/8a4b904be54d292c3d9927b6eeabc950735eba84))
- **kamado:** add safe option to getTitle for error handling ([1323d7e](https://github.com/d-zero-dev/kamado/commit/1323d7e19b4f45964e34821997516d58c96e9a3f))
- **kamado:** add urlToFile utility function for URL to CompilableFile conversion ([3442322](https://github.com/d-zero-dev/kamado/commit/34423222b658e0b11efe6bee4fd5647d3459bd4d))
- **kamado:** implement pageList option in global data ([74f2e00](https://github.com/d-zero-dev/kamado/commit/74f2e002a7361f4c003a08aaa9f5354a1fbf1dcd))

# [1.0.0](https://github.com/d-zero-dev/kamado/compare/v1.0.0-alpha.1...v1.0.0) (2026-01-05)

**Note:** Version bump only for package kamado-monorepo

# [1.0.0-alpha.1](https://github.com/d-zero-dev/kamado/compare/v0.1.0-alpha.7...v1.0.0-alpha.1) (2025-12-21)

### Bug Fixes

- **page-compiler:** pass cache parameter to layout.get() ([9e85f62](https://github.com/d-zero-dev/kamado/commit/9e85f6230787c70a5c84c730194f868b20248748))
- **style-compiler:** pass cache parameter to file.get() ([39c038b](https://github.com/d-zero-dev/kamado/commit/39c038b78ce5b3b2bd82e73d393dfa1b678bffcf))

- feat(kamado)!: add flexible extension config and guaranteed compilation order ([e16a8c7](https://github.com/d-zero-dev/kamado/commit/e16a8c744b0a06bbbe5d16399c38490a968432fa))

### Features

- **page-compiler:** adapt to new compiler API with metadata ([94bafe6](https://github.com/d-zero-dev/kamado/commit/94bafe668e46becedebdbb9a3cc6b1cdf73674ec))
- **page-compiler:** add cache parameter to getLayout get method ([8746095](https://github.com/d-zero-dev/kamado/commit/8746095416b33cff0b56915fbdf142bce26e55ec))
- **script-compiler:** adapt to new compiler API with metadata ([04647b9](https://github.com/d-zero-dev/kamado/commit/04647b9d152e0958bdb6380b852a5f1bd4ac5c6e))
- **style-compiler:** adapt to new compiler API with metadata ([4de9112](https://github.com/d-zero-dev/kamado/commit/4de91124a90b7493de0c3f3234dba6b85e40ea85))

### BREAKING CHANGES

- createCompiler API has been completely redesigned

The createCompiler function now requires a factory function that

returns CompilerFactoryResult with defaultFiles and

defaultOutputExtension. It returns CompilerWithMetadata instead

of CompilerPlugin.

Improvements:

- Added flexible extension configuration for both input and

  output files

- Compilation order is now guaranteed

- Removed unused files: extension.ts, wildcard-glob.ts,

  files/types.ts, config/defaults.ts

Refactored data and file processing logic for better

maintainability. Updated documentation to reflect the new API.

# [1.0.0-alpha.0](https://github.com/d-zero-dev/kamado/compare/v0.1.0-alpha.7...v1.0.0-alpha.0) (2025-12-21)

### Bug Fixes

- **page-compiler:** pass cache parameter to layout.get() ([9e85f62](https://github.com/d-zero-dev/kamado/commit/9e85f6230787c70a5c84c730194f868b20248748))
- **style-compiler:** pass cache parameter to file.get() ([39c038b](https://github.com/d-zero-dev/kamado/commit/39c038b78ce5b3b2bd82e73d393dfa1b678bffcf))

- feat(kamado)!: add flexible extension config and guaranteed compilation order ([e16a8c7](https://github.com/d-zero-dev/kamado/commit/e16a8c744b0a06bbbe5d16399c38490a968432fa))

### Features

- **page-compiler:** adapt to new compiler API with metadata ([94bafe6](https://github.com/d-zero-dev/kamado/commit/94bafe668e46becedebdbb9a3cc6b1cdf73674ec))
- **script-compiler:** adapt to new compiler API with metadata ([04647b9](https://github.com/d-zero-dev/kamado/commit/04647b9d152e0958bdb6380b852a5f1bd4ac5c6e))
- **style-compiler:** adapt to new compiler API with metadata ([4de9112](https://github.com/d-zero-dev/kamado/commit/4de91124a90b7493de0c3f3234dba6b85e40ea85))

### BREAKING CHANGES

- createCompiler API has been completely redesigned

The createCompiler function now requires a factory function that

returns CompilerFactoryResult with defaultFiles and

defaultOutputExtension. It returns CompilerWithMetadata instead

of CompilerPlugin.

Improvements:

- Added flexible extension configuration for both input and

  output files

- Compilation order is now guaranteed

- Removed unused files: extension.ts, wildcard-glob.ts,

  files/types.ts, config/defaults.ts

Refactored data and file processing logic for better

maintainability. Updated documentation to reflect the new API.

# [0.1.0-alpha.7](https://github.com/d-zero-dev/kamado/compare/v0.1.0-alpha.6...v0.1.0-alpha.7) (2025-12-18)

### Bug Fixes

- **kamado:** add error handling for compile function ([d4140f6](https://github.com/d-zero-dev/kamado/commit/d4140f64255efa13a4601946f82da4132c529100))
- **script-compiler:** use temporary directory for esbuild output ([ffa9cbe](https://github.com/d-zero-dev/kamado/commit/ffa9cbef130ed703621f33069db5c6e51dc242e6))

### Features

- **kamado:** add cache parameter to file content retrieval ([f94396d](https://github.com/d-zero-dev/kamado/commit/f94396d489fec699ff0184928fdb2399cd18d511))
- **page-compiler:** pass cache parameter to file.get() ([e895bff](https://github.com/d-zero-dev/kamado/commit/e895bffece2864e246e4a25bae386ab16df8659e))

# [0.1.0-alpha.6](https://github.com/d-zero-dev/kamado/compare/v0.1.0-alpha.5...v0.1.0-alpha.6) (2025-12-15)

### Features

- **pug-compiler:** add pug compiler package ([6f0e1df](https://github.com/d-zero-dev/kamado/commit/6f0e1df23b01f56fbcd7128e19d44b5e6bc6196e))
- **pug-compiler:** refactor API and add createCompileHooks helper ([41c4c1a](https://github.com/d-zero-dev/kamado/commit/41c4c1a717e2ad9e1e515825052e1df938dd1c64))

# [0.1.0-alpha.5](https://github.com/d-zero-dev/kamado/compare/v0.1.0-alpha.4...v0.1.0-alpha.5) (2025-12-15)

### Features

- **kamado:** add url option to JSDOM for domain configuration ([eb52576](https://github.com/d-zero-dev/kamado/commit/eb52576ad8844520b0cfb135ba79856f77f93998))
- **page-compiler:** add host option and URL resolution for JSDOM ([34d7c7a](https://github.com/d-zero-dev/kamado/commit/34d7c7aea686ba5387adc460f201880ff0afc53a))

# [0.1.0-alpha.4](https://github.com/d-zero-dev/kamado/compare/v0.1.0-alpha.3...v0.1.0-alpha.4) (2025-12-11)

### Bug Fixes

- **script-compiler:** use dynamic import for esbuild to avoid runtime error ([1775694](https://github.com/d-zero-dev/kamado/commit/17756949b8e486c571279a3a254d279d61e3753c))

# [0.1.0-alpha.3](https://github.com/d-zero-dev/kamado/compare/v0.1.0-alpha.2...v0.1.0-alpha.3) (2025-12-04)

**Note:** Version bump only for package kamado-monorepo

# [0.1.0-alpha.2](https://github.com/d-zero-dev/kamado/compare/v0.1.0-alpha.1...v0.1.0-alpha.2) (2025-12-04)

### Features

- **kamado:** add computeOutputPath function and export path utilities ([5571c4b](https://github.com/d-zero-dev/kamado/commit/5571c4ba48e487a16f7db772b5dd2d3dfa42d3fa))
- **kamado:** add data and path module exports to package.json ([290b888](https://github.com/d-zero-dev/kamado/commit/290b888fa531c96b29b76b9e840803ceaaec758f))
- **kamado:** implement core features including CLI, builder, compiler, and server ([9abd284](https://github.com/d-zero-dev/kamado/commit/9abd284bd9ea62ad3c1c10ada879ca4c6c5cf9df))

# 0.1.0-alpha.1 (2025-12-02)

### Features

- **repo:** first commit ([4ded5bb](https://github.com/d-zero-dev/kamado/commit/4ded5bb71a280f9635c797f6f663a42a9ea2591e))
