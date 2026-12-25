//! The pages of a site as one list (`kamado pages`, RFC §14.1): what the plan knows, written
//! before anything is rendered. The plan is what a build starts from (the files found, the
//! metadata of every source merged, `pages.overrides` applied), so the list costs what planning
//! costs and does not wait for the pages to be built.

#[cfg(test)]
use kd_jsonc::Value;

use crate::session::{Planned, plan_pages};
use crate::{BuildOptions, Loaded, Page, Plan};

/// The list of the pages of the plan, as `kamado pages` writes it, and what the caller asks of
/// it besides its text. See [`page_list`].
///
/// # Example
///
/// ```no_run
/// let loaded = kd_core::load("/site/kamado.config.jsonc").unwrap();
/// let list = kd_core::page_list(&loaded, &kd_core::BuildOptions::default()).unwrap();
/// list.warnings.iter().for_each(|warning| eprintln!("warning: {warning}"));
/// println!("{} pages", list.count);
/// ```
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PageList {
	/// The JSON of RFC §14.1, in one line: `{"version":1,"pages":[...],"warnings":[...]}`.
	pub json: String,
	/// How many pages the list has.
	pub count: usize,
	/// The warnings of the plan (the same as `warnings` in `json`).
	pub warnings: Vec<String>,
}

/// Plans the pages of the site and lists them, as the JSON of RFC §14.1: for each page the
/// fields of its `page` (URL, input and output path, slug, stem and extension), how deep it is
/// and which directory it hangs from, whether it is virtual, and its merged `meta`, in the
/// order of the plan (the order of `pages` and `nav()`); then the warnings of the plan. The
/// count of the pages and the warnings come with it, so that a caller that only writes the text
/// (`kamado pages`) has no need to read the text to tell them.
///
/// The text is written from the pages of the plan straight into one string: a list of a hundred
/// thousand pages is tens of megabytes, and building a tree of values for it would copy every
/// `meta` and hold the pages twice.
///
/// Nothing is rendered or written, except the plan cache of an incremental plan
/// (`options.incremental` or `build.incremental`). `options.targets` is not read: every page
/// of the plan is listed, as the sitemap does.
///
/// # Errors
///
/// A message for any problem with the plan: an invalid glob, an unreadable page or
/// `pages.overrides`, invalid front matter, a sidecar or `meta`.
///
/// # Example
///
/// ```no_run
/// let loaded = kd_core::load("/site/kamado.config.jsonc").unwrap();
/// let list = kd_core::page_list(&loaded, &kd_core::BuildOptions::default()).unwrap();
/// assert!(list.json.starts_with(r#"{"version":1,"pages":["#));
/// assert_eq!(list.count, 0);
/// ```
pub fn page_list(loaded: &Loaded, options: &BuildOptions) -> Result<PageList, String> {
	let Planned { plan, .. } = plan_pages(loaded, options, None)?;
	Ok(PageList {
		json: map_json(&plan),
		count: plan.pages.len(),
		warnings: plan.warnings,
	})
}

/// The text of the list of the pages of the site, without the count and the warnings that
/// [`page_list`] returns with it: the JSON of RFC §14.1.
///
/// # Errors
///
/// As [`page_list`].
///
/// # Example
///
/// ```no_run
/// let loaded = kd_core::load("/site/kamado.config.jsonc").unwrap();
/// let json = kd_core::pages(&loaded, &kd_core::BuildOptions::default()).unwrap();
/// assert!(json.starts_with(r#"{"version":1,"pages":["#));
/// ```
pub fn pages(loaded: &Loaded, options: &BuildOptions) -> Result<String, String> {
	page_list(loaded, options).map(|list| list.json)
}

/// The text of the whole list: a page at a time, each appended to the one string.
pub(crate) fn map_json(plan: &Plan) -> String {
	// About what a page of a small site takes; a large `meta` grows it, once.
	let mut out = String::with_capacity(64 + plan.pages.len() * 320);
	out.push_str(r#"{"version":1,"pages":["#);
	for (i, page) in plan.pages.iter().enumerate() {
		if i > 0 {
			out.push(',');
		}
		write_entry(page, &mut out);
	}
	out.push_str(r#"],"warnings":["#);
	for (i, warning) in plan.warnings.iter().enumerate() {
		if i > 0 {
			out.push(',');
		}
		kd_jsonc::write_json_string(warning, &mut out);
	}
	out.push_str("]}");
	out
}

/// One page of the list. A virtual page has no input file, so no input path and no extension:
/// the plan derives them from the URL, and a path that does not exist must not be taken for
/// one that does. Its output path stays, the place where the page would be written (and is not).
pub(crate) fn write_entry(page: &Page, out: &mut String) {
	write_entry_open(page, out);
	out.push('}');
}

/// The entry of `write_entry` without its closing `}`, for a caller that goes on with more
/// members (`kamado ui`'s sync adds the hashes of the files). Outside the tests, this is the
/// only place the members of an entry and their order are written; a member added here is
/// added to `oracle_entry` (the reference the tests hold this text against) and said in
/// `ENTRY_FIELDS` of `packages/kamado/src/sync/diff.ts`, which `sync/coverage.spec.ts` reads
/// from the literals of this function.
pub(crate) fn write_entry_open(page: &Page, out: &mut String) {
	let f = &page.file;
	let (depth, parent) = kd_site::url_depth_and_parent(&f.url);
	let string = |key: &str, text: &str, out: &mut String| {
		out.push_str(key);
		kd_jsonc::write_json_string(text, out);
	};
	// A virtual page has no such file: `null`.
	let real = |key: &str, text: &str, out: &mut String| {
		if page.is_virtual {
			out.push_str(key);
			out.push_str("null");
		} else {
			string(key, text, out);
		}
	};
	string(r#"{"url":"#, &f.url, out);
	real(r#","inputPath":"#, &f.input_path, out);
	string(r#","outputPath":"#, &f.output_path, out);
	string(r#","fileSlug":"#, &f.file_slug, out);
	string(r#","filePathStem":"#, &f.file_path_stem, out);
	real(r#","extension":"#, &f.extension, out);
	out.push_str(r#","depth":"#);
	out.push_str(&depth.to_string());
	out.push_str(r#","parent":"#);
	match &parent {
		Some(parent) => kd_jsonc::write_json_string(parent, out),
		None => out.push_str("null"),
	}
	out.push_str(r#","virtual":"#);
	out.push_str(if page.is_virtual { "true" } else { "false" });
	out.push_str(r#","meta":{"#);
	for (i, (key, value)) in page.meta.iter().enumerate() {
		if i > 0 {
			out.push(',');
		}
		kd_jsonc::write_json_string(key, out);
		out.push(':');
		value.write_json(out);
	}
	out.push('}');
}

/// A reference writer of an entry of RFC §14.1 for the tests: it builds a `Value` tree and
/// chooses the members and their order by itself, so the tests hold `write_entry_open` against
/// it for those. Both write strings and numbers with `kd_jsonc`, so the escapes are held by the
/// literal texts of the tests.
#[cfg(test)]
pub(crate) fn oracle_entry(page: &Page) -> Value {
	let f = &page.file;
	let (depth, parent) = kd_site::url_depth_and_parent(&f.url);
	let real = |text: &str| {
		if page.is_virtual {
			Value::Null
		} else {
			Value::String(text.to_owned())
		}
	};
	Value::Object(vec![
		("url".to_owned(), Value::String(f.url.clone())),
		("inputPath".to_owned(), real(&f.input_path)),
		(
			"outputPath".to_owned(),
			Value::String(f.output_path.clone()),
		),
		("fileSlug".to_owned(), Value::String(f.file_slug.clone())),
		(
			"filePathStem".to_owned(),
			Value::String(f.file_path_stem.clone()),
		),
		("extension".to_owned(), real(&f.extension)),
		("depth".to_owned(), Value::Number(depth as f64)),
		(
			"parent".to_owned(),
			parent.map_or(Value::Null, Value::String),
		),
		("virtual".to_owned(), Value::Bool(page.is_virtual)),
		("meta".to_owned(), Value::Object(page.meta.clone())),
	])
}

/// The reference text of the whole list: the entries of `oracle_entry`, then the warnings.
#[cfg(test)]
pub(crate) fn oracle_map(plan: &Plan) -> String {
	Value::Object(vec![
		("version".to_owned(), Value::Number(1.0)),
		(
			"pages".to_owned(),
			Value::Array(plan.pages.iter().map(oracle_entry).collect()),
		),
		(
			"warnings".to_owned(),
			Value::Array(
				plan.warnings
					.iter()
					.map(|w| Value::String(w.clone()))
					.collect(),
			),
		),
	])
	.to_json()
}

#[cfg(test)]
mod tests {
	use super::*;
	use std::fs;

	struct Site {
		root: String,
	}

	impl Site {
		fn new(name: &str) -> Site {
			let root = format!(
				"{}/kd_page_map_{name}_{}",
				std::env::temp_dir().display(),
				std::process::id()
			)
			.replace("//", "/");
			let _ = fs::remove_dir_all(&root);
			fs::create_dir_all(format!("{root}/src")).unwrap();
			Site { root }
		}

		fn write(&self, rel: &str, text: &str) {
			let path = format!("{}/{rel}", self.root);
			fs::create_dir_all(std::path::Path::new(&path).parent().unwrap()).unwrap();
			fs::write(&path, text).unwrap();
		}

		fn config(&self, extra: &str) -> Loaded {
			self.config_text(&format!(
				r#"{{ "dir": {{ "input": "src", "output": "out" }}, "build": {{ "cacheDir": ".cache" }}{extra} }}"#
			))
		}

		fn config_text(&self, text: &str) -> Loaded {
			self.write("kamado.config.jsonc", text);
			crate::load(&format!("{}/kamado.config.jsonc", self.root)).unwrap()
		}

		fn map(&self, extra: &str) -> Value {
			self.map_with(extra, &BuildOptions::default())
		}

		fn map_with(&self, extra: &str, options: &BuildOptions) -> Value {
			let json = pages(&self.config(extra), options).unwrap();
			kd_jsonc::parse(&json).unwrap()
		}
	}

	impl Drop for Site {
		fn drop(&mut self) {
			let _ = fs::remove_dir_all(&self.root);
		}
	}

	fn entries(map: &Value) -> &[Value] {
		map.get("pages").unwrap().as_array().unwrap()
	}

	fn text<'a>(entry: &'a Value, key: &str) -> &'a str {
		entry.get(key).unwrap().as_str().unwrap()
	}

	fn urls(map: &Value) -> Vec<&str> {
		entries(map).iter().map(|e| text(e, "url")).collect()
	}

	fn entry<'a>(map: &'a Value, url: &str) -> &'a Value {
		entries(map)
			.iter()
			.find(|e| text(e, "url") == url)
			.unwrap_or_else(|| panic!("no page {url}"))
	}

	#[test]
	fn a_page_has_its_files_its_place_and_the_meta_of_every_source() {
		let site = Site::new("fields");
		site.write("src/index.html", "---\ntitle: Home\n---\n<p>home</p>");
		site.write("src/about/index.html", "<p>about</p>");
		site.write(
			"src/about/index.json",
			r#"{ "title": "About", "layout": "sub" }"#,
		);
		site.write(
			"src/about/history.tsx",
			"export const meta = { title: \"History\" };\nexport default () => null;\n",
		);
		let loaded = site.config("");
		let json = pages(&loaded, &BuildOptions::default()).unwrap();
		let root = &site.root;
		// The order of the plan (the order of `pages` and `nav()`), no date, one line.
		assert_eq!(
			json,
			format!(
				concat!(
					r#"{{"version":1,"pages":["#,
					// Behavior change: the order of `pages` is the one `order` and the URLs make (RFC section 6): a page before what hangs from it, the children in the natural order of their URLs
					r#"{{"url":"/","inputPath":"{root}/src/index.html","outputPath":"{root}/out/index.html","fileSlug":"src","filePathStem":"/index","extension":".html","depth":0,"parent":null,"virtual":false,"meta":{{"title":"Home"}}}},"#,
					r#"{{"url":"/about/","inputPath":"{root}/src/about/index.html","outputPath":"{root}/out/about/index.html","fileSlug":"about","filePathStem":"/about/index","extension":".html","depth":1,"parent":"/","virtual":false,"meta":{{"title":"About","layout":"sub"}}}},"#,
					r#"{{"url":"/about/history.html","inputPath":"{root}/src/about/history.tsx","outputPath":"{root}/out/about/history.html","fileSlug":"history","filePathStem":"/about/history","extension":".tsx","depth":2,"parent":"/about/","virtual":false,"meta":{{"title":"History"}}}}"#,
					// r#"{{"url":"/about/history.html","inputPath":"{root}/src/about/history.tsx","outputPath":"{root}/out/about/history.html","fileSlug":"history","filePathStem":"/about/history","extension":".tsx","depth":2,"parent":"/about/","virtual":false,"meta":{{"title":"History"}}}},"#,
					// r#"{{"url":"/about/","inputPath":"{root}/src/about/index.html","outputPath":"{root}/out/about/index.html","fileSlug":"about","filePathStem":"/about/index","extension":".html","depth":1,"parent":"/","virtual":false,"meta":{{"title":"About","layout":"sub"}}}},"#,
					// r#"{{"url":"/","inputPath":"{root}/src/index.html","outputPath":"{root}/out/index.html","fileSlug":"src","filePathStem":"/index","extension":".html","depth":0,"parent":null,"virtual":false,"meta":{{"title":"Home"}}}}"#, // previous
					r#"],"warnings":[]}}"#,
				),
				root = root
			)
		);
	}

	#[test]
	fn the_file_of_overrides_orders_the_pages_and_adds_the_virtual_ones() {
		let site = Site::new("overrides");
		site.write("src/index.html", "---\ntitle: Home\n---\n<p>home</p>");
		site.write("src/about/index.html", "---\ntitle: About\n---\n<p>a</p>");
		site.write(
			"pages.json",
			r#"{ "version": 1, "pages": [
				{ "url": "/about/", "meta": { "title": "About (sheet)" } },
				{ "url": "/service/", "virtual": true, "meta": { "title": "Service", "realHref": "https://example.com/" } }
			] }"#,
		);
		let map = site.map(r#", "pages": { "overrides": "pages.json" }"#);
		// The entries of the file do not place the pages.
		// Behavior change: the entries of `pages.overrides` no longer place a page (RFC section 6): the root first, then its children in the natural order of their URLs
		assert_eq!(urls(&map), ["/", "/about/", "/service/"]);
		// assert_eq!(urls(&map), ["/about/", "/service/", "/"]); // previous
		assert_eq!(
			Value::Object(vec![(
				"meta".to_owned(),
				entry(&map, "/about/").get("meta").unwrap().clone()
			)])
			.to_json(),
			r#"{"meta":{"title":"About (sheet)"}}"#
		);

		// A page without an input file: no input, no extension, but the place where
		// the output would be, and a flag to tell it from the others.
		let service = entry(&map, "/service/");
		assert!(service.get("inputPath").unwrap().is_null());
		assert!(service.get("extension").unwrap().is_null());
		assert_eq!(
			text(service, "outputPath"),
			format!("{}/out/service/index.html", site.root)
		);
		assert_eq!(text(service, "fileSlug"), "service");
		assert_eq!(text(service, "filePathStem"), "/service/index");
		assert_eq!(service.get("virtual").unwrap().as_bool(), Some(true));
		assert_eq!(service.get("depth").unwrap().as_f64(), Some(1.0));
		assert_eq!(text(service, "parent"), "/");
		assert_eq!(
			service
				.get("meta")
				.unwrap()
				.get("realHref")
				.unwrap()
				.as_str(),
			Some("https://example.com/")
		);
		assert_eq!(
			entry(&map, "/about/").get("virtual").unwrap().as_bool(),
			Some(false)
		);
	}

	#[test]
	fn the_pages_listed_are_the_pages_a_build_makes() {
		// What a walk leaves out: `pages.ignore`, a directory that starts with a dot, files
		// that `pages.files` does not name (`.htm`, `.txt`), and the output directory inside
		// the input directory.
		let site = Site::new("same_as_build");
		site.write("index.html", "<p>home</p>");
		site.write("a/b.html", "<p>b</p>");
		site.write("a/c.htm", "<p>c</p>");
		site.write("_parts/x.html", "<p>x</p>");
		site.write(".hidden/y.html", "<p>y</p>");
		site.write("notes.txt", "notes");
		site.write("out/old.html", "<p>old</p>");
		let loaded = site.config_text(
			r#"{ "dir": { "input": ".", "output": "out" }, "pages": { "ignore": ["_parts/**"] }, "build": { "cacheDir": ".cache" } }"#,
		);
		let json = pages(&loaded, &BuildOptions::default()).unwrap();
		let map = kd_jsonc::parse(&json).unwrap();
		let report = crate::build(
			&loaded,
			&BuildOptions {
				jobs: Some(1),
				..Default::default()
			},
		)
		.unwrap();
		let built: Vec<&str> = report.pages.iter().map(|p| p.url.as_str()).collect();
		assert_eq!(urls(&map), built);
		// Behavior change: the order of `pages` is the one `order` and the URLs make (RFC section 6): a page before what hangs from it, the children in the natural order of their URLs
		assert_eq!(built, ["/", "/a/b.html"]);
		// assert_eq!(built, ["/a/b.html", "/"]); // previous
	}

	#[test]
	fn a_page_that_moved_by_the_output_path_field_is_listed_where_it_went() {
		let site = Site::new("moved");
		site.write(
			"src/100.html",
			"---\npath: \"/legacy/a.html\"\n---\n<p>a</p>",
		);
		let map = site.map(r#", "pages": { "outputPathField": "path" }"#);
		let moved = entry(&map, "/legacy/a.html");
		assert_eq!(
			text(moved, "inputPath"),
			format!("{}/src/100.html", site.root)
		);
		assert_eq!(
			text(moved, "outputPath"),
			format!("{}/out/legacy/a.html", site.root)
		);
		assert_eq!(text(moved, "filePathStem"), "/legacy/a");
		assert_eq!(moved.get("depth").unwrap().as_f64(), Some(2.0));
		assert_eq!(text(moved, "parent"), "/legacy/");
	}

	#[test]
	fn the_warnings_of_the_plan_are_listed() {
		let site = Site::new("warnings");
		site.write(
			"src/100.html",
			"---\npath: \"/legacy/a.html\"\n---\n<p>a</p>",
		);
		site.write(
			"src/200.html",
			"---\npath: \"/legacy/a.html\"\n---\n<p>b</p>",
		);
		let map = site.map(r#", "pages": { "outputPathField": "path" }"#);
		assert_eq!(urls(&map), ["/legacy/a.html"]);
		let warnings = map.get("warnings").unwrap().as_array().unwrap();
		assert_eq!(warnings.len(), 1);
		assert!(warnings[0].as_str().unwrap().contains("/legacy/a.html"));
	}

	#[test]
	fn a_virtual_root_is_at_depth_zero_and_has_no_parent() {
		let site = Site::new("virtual_root");
		site.write("src/a.html", "<p>a</p>");
		site.write(
			"pages.json",
			r#"{ "version": 1, "pages": [ { "url": "/", "virtual": true, "meta": { "title": "Home" } } ] }"#,
		);
		let map = site.map(r#", "pages": { "overrides": "pages.json" }"#);
		let root = entry(&map, "/");
		assert_eq!(root.get("virtual").unwrap().as_bool(), Some(true));
		assert!(root.get("inputPath").unwrap().is_null());
		assert!(root.get("extension").unwrap().is_null());
		assert_eq!(
			text(root, "outputPath"),
			format!("{}/out/index.html", site.root)
		);
		assert_eq!(root.get("depth").unwrap().as_f64(), Some(0.0));
		assert!(root.get("parent").unwrap().is_null());
	}

	#[test]
	fn without_an_output_extension_a_page_is_its_path_and_an_index_is_its_directory() {
		let site = Site::new("no_extension");
		site.write("src/a/index.html", "<p>a</p>");
		site.write("src/a/b.html", "<p>b</p>");
		let map = site.map(r#", "pages": { "outputExtension": "" }"#);
		// Behavior change: the order of `pages` is the one `order` and the URLs make (RFC section 6): a page before what hangs from it, the children in the natural order of their URLs
		assert_eq!(urls(&map), ["/a/", "/a/b"]);
		// assert_eq!(urls(&map), ["/a/b", "/a/"]); // previous
		let b = entry(&map, "/a/b");
		// The extension is the one of the source; the URL has none.
		assert_eq!(text(b, "extension"), ".html");
		assert_eq!(text(b, "outputPath"), format!("{}/out/a/b", site.root));
		assert_eq!(b.get("depth").unwrap().as_f64(), Some(2.0));
		assert_eq!(text(b, "parent"), "/a/");
		let dir = entry(&map, "/a/");
		assert_eq!(dir.get("depth").unwrap().as_f64(), Some(1.0));
		assert_eq!(text(dir, "parent"), "/");
	}

	#[test]
	fn an_index_written_with_a_capital_extension_is_counted_as_one_but_is_no_directory_page() {
		// `index.HTML` keeps its name in the URL (only a lower case extension drops it), so
		// no page has the URL `/x/` that its siblings hang from.
		let site = Site::new("capital_extension");
		site.write("src/x/index.html", "<p>x</p>");
		site.write("src/x/a.html", "<p>a</p>");
		let map = site.map(r#", "pages": { "outputExtension": ".HTML" }"#);
		// Behavior change: the order of `pages` is the one `order` and the URLs make (RFC section 6): a page before what hangs from it, the children in the natural order of their URLs
		assert_eq!(urls(&map), ["/x/index.HTML", "/x/a.HTML"]);
		// assert_eq!(urls(&map), ["/x/a.HTML", "/x/index.HTML"]); // previous
		let index = entry(&map, "/x/index.HTML");
		assert_eq!(index.get("depth").unwrap().as_f64(), Some(1.0));
		assert_eq!(text(index, "parent"), "/");
		let a = entry(&map, "/x/a.HTML");
		assert_eq!(a.get("depth").unwrap().as_f64(), Some(2.0));
		assert_eq!(text(a, "parent"), "/x/");
		assert!(!urls(&map).contains(&"/x/"));
	}

	#[test]
	fn a_plan_cache_that_cannot_be_written_is_a_warning_of_the_list() {
		let site = Site::new("cache_blocked");
		site.write("src/index.html", "<p>home</p>");
		// A file where the cache directory has to be made.
		site.write("blocked", "not a directory");
		let map = site.map_with(
			"",
			&BuildOptions {
				incremental: true,
				cache_dir: Some(format!("{}/blocked/cache", site.root)),
				..Default::default()
			},
		);
		assert_eq!(urls(&map), ["/"]);
		let warnings = map.get("warnings").unwrap().as_array().unwrap();
		assert_eq!(warnings.len(), 1);
		assert!(
			warnings[0].as_str().unwrap().starts_with("plan cache: "),
			"{warnings:?}"
		);
	}

	#[test]
	fn a_site_without_pages_has_an_empty_list() {
		let site = Site::new("empty");
		let json = pages(&site.config(""), &BuildOptions::default()).unwrap();
		assert_eq!(json, r#"{"version":1,"pages":[],"warnings":[]}"#);
	}

	#[test]
	fn an_incremental_map_keeps_the_plan_cache_and_sees_what_changed() {
		let site = Site::new("incremental");
		site.write("src/index.html", "---\ntitle: Home\n---\n<p>home</p>");
		let cache = format!("{}/cache", site.root);
		let options = BuildOptions {
			incremental: true,
			cache_dir: Some(cache.clone()),
			..Default::default()
		};
		let first = site.map_with("", &options);
		assert!(std::path::Path::new(&format!("{cache}/plan-cache.bin")).exists());
		assert_eq!(
			entry(&first, "/")
				.get("meta")
				.unwrap()
				.get("title")
				.unwrap()
				.as_str(),
			Some("Home")
		);
		// The file is read again when its size or time is not what the cache recorded.
		site.write(
			"src/index.html",
			"---\ntitle: Welcome home\n---\n<p>home</p>",
		);
		let second = site.map_with("", &options);
		assert_eq!(
			entry(&second, "/")
				.get("meta")
				.unwrap()
				.get("title")
				.unwrap()
				.as_str(),
			Some("Welcome home")
		);
	}

	#[test]
	fn incremental_maps_of_one_process_at_once_warn_of_nothing() {
		let site = Site::new("threads");
		for i in 0..50 {
			site.write(&format!("src/p{i}.html"), "---\ntitle: P\n---\n<p>p</p>");
		}
		site.config("");
		let config = format!("{}/kamado.config.jsonc", site.root);
		let cache = format!("{}/cache", site.root);
		let options = BuildOptions {
			incremental: true,
			cache_dir: Some(cache.clone()),
			..Default::default()
		};
		for _ in 0..10 {
			// A cold cache: every map learns something and writes it.
			let _ = fs::remove_dir_all(&cache);
			let barrier = std::sync::Barrier::new(4);
			let warnings: Vec<Value> = std::thread::scope(|s| {
				let handles: Vec<_> = (0..4)
					.map(|_| {
						s.spawn(|| {
							let loaded = crate::load(&config).unwrap();
							barrier.wait();
							let json = crate::pages(&loaded, &options).unwrap();
							kd_jsonc::parse(&json)
								.unwrap()
								.get("warnings")
								.unwrap()
								.clone()
						})
					})
					.collect();
				handles.into_iter().map(|h| h.join().unwrap()).collect()
			});
			assert!(
				warnings.iter().all(|w| w.as_array().unwrap().is_empty()),
				"{warnings:?}"
			);
		}
	}

	#[test]
	fn a_map_that_is_not_incremental_leaves_no_plan_cache() {
		let site = Site::new("cold");
		site.write("src/index.html", "<p>home</p>");
		let cache = format!("{}/cache", site.root);
		let options = BuildOptions {
			cache_dir: Some(cache.clone()),
			..Default::default()
		};
		site.map_with("", &options);
		assert!(!std::path::Path::new(&format!("{cache}/plan-cache.bin")).exists());
	}

	#[test]
	fn the_incremental_switch_of_the_config_counts_too() {
		let site = Site::new("config_incremental");
		site.write("src/index.html", "<p>home</p>");
		let loaded = site.config_text(
			r#"{ "dir": { "input": "src", "output": "out" }, "build": { "cacheDir": "cache", "incremental": true } }"#,
		);
		pages(&loaded, &BuildOptions::default()).unwrap();
		assert!(std::path::Path::new(&format!("{}/cache/plan-cache.bin", site.root)).exists());
	}

	#[test]
	fn a_plan_that_cannot_be_made_is_an_error() {
		let site = Site::new("error");
		site.write("src/index.html", "<p>home</p>");
		let loaded = site.config(r#", "pages": { "overrides": "missing.json" }"#);
		let error = pages(&loaded, &BuildOptions::default()).unwrap_err();
		assert!(error.contains("cannot read pages.overrides"), "{error}");
	}

	#[test]
	fn a_list_of_a_plan_that_cannot_be_made_is_an_error() {
		let site = Site::new("list_error");
		site.write("src/index.html", "<p>home</p>");
		let loaded = site.config(r#", "pages": { "overrides": "missing.json" }"#);
		let error = page_list(&loaded, &BuildOptions::default()).unwrap_err();
		assert!(error.contains("cannot read pages.overrides"), "{error}");
	}

	#[test]
	fn the_text_of_the_list_is_the_text_a_tree_of_values_writes() {
		// What the writer does by itself: the fields of an entry, the escapes of a string, the
		// `null` of a virtual page, the depth and the parent; what it leaves to the `meta`: its
		// nesting, numbers of every kind and empty containers.
		let site = Site::new("same_text");
		site.write("src/index.html", "<p>home</p>");
		site.write(
			"src/index.json",
			"{ \"k\\\"e\\\\y\": 1, \"title\": \"q\\\"uote \\\\ back \\u0001 \\n é 日本\", \"nested\": { \"a\": [1, 2.5, 1e20, -0.5, true, null, {}, []], \"b\": {} } }",
		);
		site.write("src/日本/ページ.html", "<p>p</p>");
		site.write(
			"pages.json",
			r#"{ "version": 1, "pages": [
				{ "url": "/virtual/", "virtual": true, "meta": { "title": "V \"quoted\"" } }
			] }"#,
		);
		let loaded = site.config(r#", "pages": { "overrides": "pages.json" }"#);
		let Planned { plan, .. } = plan_pages(&loaded, &BuildOptions::default(), None).unwrap();
		assert!(plan.pages.iter().any(|p| p.is_virtual));
		let json = pages(&loaded, &BuildOptions::default()).unwrap();
		assert_eq!(json, oracle_map(&plan));
		// The comparison is not an empty one.
		assert!(
			json.contains(r#""title":"q\"uote \\ back \u0001 \n é 日本""#),
			"{json}"
		);
		assert!(json.contains(r#""k\"e\\y":1"#), "{json}");
		assert!(json.contains(r#""inputPath":null"#), "{json}");
		assert!(json.contains(r#""parent":null"#), "{json}");
	}

	#[test]
	fn the_text_of_the_list_with_warnings_is_the_text_a_tree_of_values_writes() {
		let site = Site::new("same_text_warnings");
		site.write(
			"src/100.html",
			"---\npath: \"/legacy/a.html\"\n---\n<p>a</p>",
		);
		site.write(
			"src/200.html",
			"---\npath: \"/legacy/a.html\"\n---\n<p>b</p>",
		);
		let loaded = site.config(r#", "pages": { "outputPathField": "path" }"#);
		let Planned { plan, .. } = plan_pages(&loaded, &BuildOptions::default(), None).unwrap();
		assert_eq!(plan.warnings.len(), 1);
		assert_eq!(
			pages(&loaded, &BuildOptions::default()).unwrap(),
			oracle_map(&plan)
		);
	}

	#[test]
	fn several_warnings_are_written_apart_by_a_comma_and_escaped() {
		let site = Site::new("many_warnings");
		for (file, url) in [
			("100.html", "/legacy/a\\\"1\\\".html"),
			("200.html", "/legacy/a\\\"1\\\".html"),
			("300.html", "/legacy/b.html"),
			("400.html", "/legacy/b.html"),
		] {
			site.write(
				&format!("src/{file}"),
				&format!("---\npath: \"{url}\"\n---\n<p>p</p>"),
			);
		}
		let loaded = site.config(r#", "pages": { "outputPathField": "path" }"#);
		let Planned { plan, .. } = plan_pages(&loaded, &BuildOptions::default(), None).unwrap();
		assert_eq!(plan.warnings.len(), 2, "{:?}", plan.warnings);
		let list = page_list(&loaded, &BuildOptions::default()).unwrap();
		assert_eq!(list.json, oracle_map(&plan));
		assert_eq!(list.warnings, plan.warnings);
		assert_eq!(list.count, 2);
		let map = kd_jsonc::parse(&list.json).unwrap();
		let written: Vec<&str> = map
			.get("warnings")
			.unwrap()
			.as_array()
			.unwrap()
			.iter()
			.map(|w| w.as_str().unwrap())
			.collect();
		assert_eq!(written, list.warnings);
		// A quote in a warning is written as an escaped one.
		assert!(list.json.contains(r#"\"1\""#), "{}", list.json);
	}

	#[test]
	fn the_list_tells_how_many_pages_it_has_and_the_warnings_apart_from_its_text() {
		let empty = Site::new("list_empty");
		let list = page_list(&empty.config(""), &BuildOptions::default()).unwrap();
		assert_eq!(list.count, 0);
		assert!(list.warnings.is_empty());
		assert_eq!(list.json, r#"{"version":1,"pages":[],"warnings":[]}"#);

		let one = Site::new("list_one");
		one.write("src/index.html", "<p>home</p>");
		let loaded = one.config("");
		let list = page_list(&loaded, &BuildOptions::default()).unwrap();
		assert_eq!(list.count, 1);
		assert!(list.warnings.is_empty());
		assert_eq!(
			list.json,
			format!(
				concat!(
					r#"{{"version":1,"pages":[{{"url":"/","inputPath":"{root}/src/index.html","#,
					r#""outputPath":"{root}/out/index.html","fileSlug":"src","filePathStem":"/index","#,
					r#""extension":".html","depth":0,"parent":null,"virtual":false,"meta":{{}}}}],"#,
					r#""warnings":[]}}"#,
				),
				root = one.root
			)
		);

		let warned = Site::new("list_warnings");
		warned.write(
			"src/100.html",
			"---\npath: \"/legacy/a.html\"\n---\n<p>a</p>",
		);
		warned.write(
			"src/200.html",
			"---\npath: \"/legacy/a.html\"\n---\n<p>b</p>",
		);
		let list = page_list(
			&warned.config(r#", "pages": { "outputPathField": "path" }"#),
			&BuildOptions::default(),
		)
		.unwrap();
		assert_eq!(list.count, 1);
		assert_eq!(list.warnings.len(), 1);
		assert!(list.warnings[0].contains("/legacy/a.html"));
		let map = kd_jsonc::parse(&list.json).unwrap();
		assert_eq!(
			map.get("pages").unwrap().as_array().unwrap().len(),
			list.count
		);
		assert_eq!(
			map.get("warnings").unwrap().as_array().unwrap()[0].as_str(),
			Some(list.warnings[0].as_str())
		);
	}
}
