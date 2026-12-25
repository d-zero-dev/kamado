//! `@import` bundling for stylesheets, with the semantics of postcss-import
//! as v2 used it.
//!
//! Only imports in the preamble of a file (before the first rule, after
//! `@charset` and empty `@layer` statements) are inlined. The bundle is a flat
//! list of statements, like postcss-import's: first the one `@charset`, then
//! the *header* (every `@layer` statement and every remote `@import` of every
//! file, in document order, the remote ones with the conditions of the imports
//! they were reached through), then the *body* (the rest of every file, in the
//! place its import had, each run inside the `@media` / `@supports` / `@layer`
//! its import names). Remote imports (`http:`, `https:`, `//`, `data:`) stay
//! imports: a browser ignores an `@import` after a rule, so one inside an
//! inlined file would stop working, and wrapping it in a block would be
//! invalid.
//!
//! The sections cited are those of CSS Cascading and Inheritance Level 5
//! (<https://www.w3.org/TR/css-cascade-5/>).
//!
//! Where it differs from postcss-import, on purpose:
//!
//! - A remote import reached through two or more conditional imports is
//!   written as an import of a `data:` stylesheet that holds the import of
//!   another condition, the way postcss-import writes it. When two of the
//!   conditions have a `layer()`, the outer condition is on the outer import:
//!   postcss-import nests them the other way round, which puts the sheet into
//!   the layer `b.a` for `layer(a)` inside `layer(b)`, where the specification
//!   (§ 6.4.2) has `a.b`, and declares `b` before `a` (§ 6.4.3). So is a
//!   condition around an import with a `layer()`, or the layer would be
//!   declared where the condition does not hold. Otherwise the order changes
//!   nothing a browser does, and the order of postcss-import is kept.
//! - A `@layer` whose name is not a name is dropped by a browser, so it
//!   declares no layer; postcss-import counts it.
//! - A `/*` inside a `url()` without quotes is part of the address (CSS Syntax,
//!   <https://www.w3.org/TR/css-syntax-3/>), and a comment in an `@import` is
//!   not read as part of it.
//! - The layers an import declares are declared in the order they appear in
//!   the source. postcss-import moves the `@layer` statements and the remote
//!   imports in front of the body, which would declare a layer of the body
//!   (the layer of the import, and the `@layer` blocks and statements in the
//!   file) only after them; where that changes the order, `@layer name;` is
//!   written at the place of the import. A remote import without a layer may
//!   declare any layer, so the layers declared in front of it stay in front.
//!   Where an `@layer a, b;` statement then names an order that an import in
//!   front of it has overridden, the bundle has a warning.
//! - Each import into an anonymous layer (`layer` without a name) makes a layer
//!   of its own (§ 6.4.2.1), so it is one `@layer { ... }` around everything
//!   under it, the `@layer` statements too. postcss-import writes a block for
//!   each run, and so a layer for each. Where another layer would be declared
//!   in front of it, or a remote import goes into it, the block has a name that
//!   the header can use, `kamado-anonymous-` with a hash and a number.
//! - A layer statement in front of the last remote import is written as an
//!   import of a `data:` stylesheet when any import is in front of it, not only
//!   a remote one: a browser drops the imports behind a plain statement.
//!
//! An `@import` after an `@layer` statement that follows another `@import` is
//! invalid in CSS (§ 2: imports must be consecutive), and postcss-import drops
//! it; so does this, with a warning. So are an `@import` after a rule, an
//! `@import` that names no file, and a `@charset` that is not first.
//!
//! Resolution order: an alias (`@/x.css` with `alias: { "@": "./styles" }`),
//! then relative to the importing file, then `node_modules` up the tree
//! (`style` field of the package, else a `.css` `main`, else `index.css`).
//! Every candidate that was probed and missing is recorded as a dependency:
//! creating a nearer file later must rebuild the stylesheet.
//!
//! A file imported twice under the same conditions is inlined once (the
//! first one wins), except into two anonymous layers, which are not the same.
//! A file that imports itself, directly or not, is skipped on the way back in.

use std::collections::{BTreeMap, BTreeSet};
use std::fs;

use kd_build::Dep;

/// A run of the bundled text that was copied from a file.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Segment {
	/// Byte offset in the bundled text.
	pub out: usize,
	pub len: usize,
	/// Index into [`Bundle::files`].
	pub file: usize,
	/// Byte offset in that file's text.
	pub src: usize,
}

/// A file that went into the bundle.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BundledFile {
	pub path: String,
	pub text: String,
}

/// The bundled stylesheet and the files it was read from.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Bundle {
	pub css: String,
	/// Fingerprints of every file read, and of every candidate that was probed
	/// and does not exist.
	pub deps: BTreeMap<String, Dep>,
	/// The files that went into `css`, the entry first.
	pub files: Vec<BundledFile>,
	/// Which run of `css` came from where, in order; text the bundler added
	/// (the at-rules that wrap a conditional import) is in no segment.
	pub segments: Vec<Segment>,
	/// Byte offset in `css` where a banner goes: after the leading `@charset`
	/// and the header.
	pub banner_at: usize,
	/// Messages for the build report, each naming a file and a statement: the
	/// statements that were left out (an `@import` that cannot stand where it
	/// is, a `@charset` that is not first), and the `@layer a, b;` statements
	/// whose order an `@import` in front of them overrides.
	pub warnings: Vec<String>,
}

/// An `@import` statement in the preamble of a file.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Import {
	/// Byte range of the whole statement, `@import ...;`.
	start: usize,
	end: usize,
	uri: String,
	/// The `url(...)` or string as it was written.
	full_uri: String,
	layer: Option<String>,
	supports: Option<String>,
	media: Option<String>,
}

/// What an import says about when its sheet applies: the `layer()` it goes
/// into, a `supports()` condition and a media query list. Empty `layer` is an
/// anonymous layer.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
struct Condition {
	layer: Option<String>,
	supports: Option<String>,
	media: Option<String>,
	/// Which of the anonymous layers of the bundle the import makes: each import
	/// makes one of its own (§ 6.4.2.1). 0 when it makes none.
	anonymous: usize,
}

/// The conditions in force, outermost import first.
type Chain = Vec<Condition>;

impl Condition {
	fn of(ctx: &mut Context<'_>, import: &Import) -> Option<Condition> {
		if import.layer.is_none() && import.supports.is_none() && import.media.is_none() {
			return None;
		}
		let anonymous = if import.layer.as_deref() == Some("") {
			ctx.anonymous += 1;
			ctx.anonymous
		} else {
			0
		};
		Some(Condition {
			layer: import.layer.clone(),
			supports: import.supports.clone(),
			media: import.media.clone(),
			anonymous,
		})
	}

	/// What follows the URL in an `@import`: `layer(a) supports(b) screen`.
	fn prelude(&self) -> String {
		let mut parts = Vec::new();
		match self.layer.as_deref() {
			Some("") => parts.push("layer".to_owned()),
			Some(layer) => parts.push(format!("layer({layer})")),
			None => {}
		}
		if let Some(supports) = &self.supports {
			parts.push(format!("supports({supports})"));
		}
		if let Some(media) = &self.media {
			parts.push(media.clone());
		}
		parts.join(" ")
	}
}

/// A layer a statement declares: the media and supports conditions it is under
/// and the names of the layer and of its parents.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
struct Decl {
	wrappers: String,
	path: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Kind {
	/// A remote `@import`.
	Import,
	/// An `@layer` statement of a file.
	Layer,
	/// `@layer name;` for the layer of a local import or a layer the body of
	/// its file declares, so that the layer is declared where the source
	/// declares it. Written only where it changes the order
	/// (`keep_declarations`).
	Declare,
}

/// An `@import` statement: a range of the text of a file.
#[derive(Debug, Clone, Copy)]
struct Origin {
	file: usize,
	start: usize,
	end: usize,
}

/// A statement that goes in front of the body.
#[derive(Debug, Clone)]
struct Header {
	kind: Kind,
	/// The statement as written (for `Declare`, as it will be written).
	text: String,
	/// `Import`: the `url(...)` or string as written.
	uri: String,
	/// Where `text` was written (not meaningful for `Declare`).
	file: usize,
	src: usize,
	chain: Chain,
	declares: Vec<Decl>,
	/// `Declare`: the file the import names has nothing for the body to declare
	/// the layer with, so the statement is the only place that does.
	pinned: bool,
	/// `Declare`: the `@import` that brought the layer in, which a warning about
	/// the order names (`order_warnings`). `None` for a layer of the body of a
	/// file until the file is imported.
	origin: Option<Origin>,
	/// `Layer`: the file is imported into an anonymous layer. The statement stays
	/// in the body, and is here for the warnings about the order
	/// (`order_warnings`) and for the layers it declares (`declarations_of`).
	in_body: bool,
}

/// A run of text of a file that goes in the body, with the conditions it is
/// under.
#[derive(Debug, Clone)]
struct Chunk {
	file: usize,
	from: usize,
	to: usize,
	chain: Chain,
	/// The end of an imported file: its trailing white space is dropped.
	last_of_file: bool,
	/// The run is empty and stands for an import inside an anonymous layer whose
	/// file has nothing to declare the layer of the import with. The header has
	/// no name for that layer, so `@layer name;` is written here.
	declares: bool,
	/// The `@layer { ... }` blocks in the run, as where the name goes (an offset
	/// in the file) and the number of the layer, in order.
	blocks: Vec<(usize, usize)>,
	/// The names that the blocks get, by the same offset (`name_anonymous_layers`).
	names: Vec<(usize, String)>,
}

/// The header and the body of one file, with its imports inlined.
#[derive(Default)]
struct Flat {
	header: Vec<Header>,
	body: Vec<Chunk>,
}

/// A statement that was written in a file.
struct Statement {
	text: String,
	file: usize,
	src: usize,
}

/// Where the aliases point and how to read files.
struct Context<'a> {
	/// `(prefix, absolute directory or package name)`; a prefix matches when
	/// the import starts with `prefix/`.
	alias: &'a [(String, String)],
	deps: BTreeMap<String, Dep>,
	files: Vec<BundledFile>,
	/// Files being inlined right now (cycle guard).
	stack: Vec<String>,
	/// `(file, conditions)` pairs that were inlined already. Two anonymous layers
	/// are two conditions.
	done: BTreeSet<(String, Chain)>,
	/// The `@charset` statements of the files, in the order met.
	charsets: Vec<Statement>,
	warnings: Vec<String>,
	/// The number of anonymous layers met.
	anonymous: usize,
}

/// The text being written, and where its runs came from.
#[derive(Default)]
struct Out {
	text: String,
	segments: Vec<Segment>,
}

impl Out {
	fn add(&mut self, text: &str) {
		self.text.push_str(text);
	}

	/// Writes `text`, which is at `src` in the file `file`.
	fn copy(&mut self, file: usize, src: usize, text: &str) {
		if text.is_empty() {
			return;
		}
		self.segments.push(Segment {
			out: self.text.len(),
			len: text.len(),
			file,
			src,
		});
		self.text.push_str(text);
	}
}

/// Inlines the imports of `entry`.
///
/// # Errors
///
/// A message naming the file when a file cannot be read or an import cannot
/// be resolved. A statement that has to be left out (see the documentation of
/// the module) is no error: the bundle is returned, and the statement is in
/// [`Bundle::warnings`], as is an `@layer a, b;` statement whose order an
/// `@import` in front of it overrides.
///
/// # Example
///
/// ```no_run
/// let bundle = kd_core::style_import::bundle("/site/src/css/main.css", &[]).unwrap();
/// println!("{} bytes from {} files", bundle.css.len(), bundle.deps.len());
/// for warning in &bundle.warnings {
///     eprintln!("{warning}");
/// }
/// ```
pub fn bundle(entry: &str, alias: &[(String, String)]) -> Result<Bundle, String> {
	let mut ctx = Context {
		alias,
		deps: BTreeMap::new(),
		files: Vec::new(),
		stack: Vec::new(),
		done: BTreeSet::new(),
		charsets: Vec::new(),
		warnings: Vec::new(),
		anonymous: 0,
	};
	let mut flat = parse_file(&mut ctx, entry, &Vec::new(), true)?;
	let mut out = Out::default();
	if let Some(charset) = pick_charset(&ctx.charsets)? {
		// The entry's own is a run of the entry; one taken from an imported file
		// is put on top by the bundler and maps to nothing.
		if charset.file == 0 {
			out.copy(charset.file, charset.src, &charset.text);
		} else {
			out.add(&charset.text);
		}
		out.add("\n");
	}
	for warning in order_warnings(&flat.header, &ctx.files) {
		warn(&mut ctx, warning);
	}
	let header = flat.header.into_iter().flat_map(declarations_of).collect();
	let mut header = keep_declarations(header);
	name_anonymous_layers(&ctx.files, &mut header, &mut flat.body);
	write_header(&mut out, &header);
	let banner_at = out.text.len();
	write_body(&mut out, &ctx.files, &flat.body, 0);
	Ok(Bundle {
		css: out.text,
		deps: ctx.deps,
		files: ctx.files,
		segments: out.segments,
		banner_at,
		warnings: ctx.warnings,
	})
}

/// Reads a file, records its fingerprint and keeps its text; the index of the
/// file in `ctx.files` and the text.
fn read(ctx: &mut Context<'_>, path: &str) -> Result<(usize, String), String> {
	let (bytes, dep) =
		kd_build::read_with_fingerprint(path).map_err(|e| format!("cannot read {path}: {e}"))?;
	ctx.deps.insert(path.to_owned(), dep);
	let text = String::from_utf8(bytes).map_err(|_| format!("{path}: file is not valid UTF-8"))?;
	// A byte order mark is not part of the stylesheet; inlined, it would end up
	// in front of the first selector of the file and stop it from matching.
	let text = match text.strip_prefix('\u{feff}') {
		Some(rest) => rest.to_owned(),
		None => text,
	};
	ctx.files.push(BundledFile {
		path: path.to_owned(),
		text: text.clone(),
	});
	Ok((ctx.files.len() - 1, text))
}

/// The one `@charset` of the bundle: the entry's, else the first of the
/// imported files. Like postcss-import, differing ones are an error.
fn pick_charset(charsets: &[Statement]) -> Result<Option<&Statement>, String> {
	let Some(first) = charsets.first() else {
		return Ok(None);
	};
	let value = |s: &str| {
		s.to_ascii_lowercase()
			.split_whitespace()
			.collect::<String>()
	};
	let expected = value(&first.text);
	if charsets.iter().any(|other| value(&other.text) != expected) {
		return Err("Incompatible @charset statements in the imported stylesheets".to_owned());
	}
	Ok(Some(first))
}

fn parse_file(
	ctx: &mut Context<'_>,
	path: &str,
	chain: &Chain,
	is_entry: bool,
) -> Result<Flat, String> {
	let (index, text) = read(ctx, path)?;
	ctx.stack.push(path.to_owned());
	let result = parse_text(ctx, path, index, &text, chain, is_entry);
	ctx.stack.pop();
	result
}

/// Cuts a file at its preamble statements: the `@layer` statements and the
/// remote imports go to the header, a local import is replaced by the header
/// and the body of the file it names, and what is left is the body.
fn parse_text(
	ctx: &mut Context<'_>,
	path: &str,
	index: usize,
	text: &str,
	chain: &Chain,
	is_entry: bool,
) -> Result<Flat, String> {
	let mut flat = Flat::default();
	let mut last = 0;
	if let Some((from, to)) = charset_range(text) {
		ctx.charsets.push(Statement {
			text: text[from..to].trim().to_owned(),
			file: index,
			src: from,
		});
		last = to;
	}
	let (imports, layers) = scan_preamble(text);
	let first_import = imports.first().map(|i| i.start);
	let known: Vec<usize> = imports.iter().map(|i| i.start).collect();
	let leading_charset = charset_range(text).map(|(from, _)| from);
	let mut events: Vec<(usize, usize, Event<'_>)> = imports
		.iter()
		.map(|i| (i.start, i.end, Event::Import(i)))
		.chain(layers.iter().map(|&(s, e)| (s, e, Event::Layer)))
		.chain(
			misplaced_statements(text, &known, leading_charset)
				.into_iter()
				.map(|(s, e, name)| (s, e, Event::Dropped(name))),
		)
		.collect();
	events.sort_by_key(|e| e.0);
	let push_run = |flat: &mut Flat, from: usize, to: usize, tail: bool| {
		if to > from {
			flat.body.push(Chunk {
				file: index,
				from,
				to,
				chain: chain.clone(),
				last_of_file: tail && !is_entry,
				declares: false,
				blocks: Vec::new(),
				names: Vec::new(),
			});
		}
	};
	// A statement under an anonymous layer stays where it is, in the block of the
	// file: moved to the header, it would be in a layer of its own, and the names
	// it declares would be in another layer than the rules of the file.
	let in_body = is_anonymous(chain);
	for (start, end, event) in events {
		if !(in_body && matches!(event, Event::Layer)) {
			push_run(&mut flat, last, start, false);
		}
		// The line break after a statement that moves to the header goes with
		// it.
		let after = &text[end..];
		let line_breaks = after.len() - after.trim_start_matches(['\n', '\r']).len();
		let import = match event {
			Event::Import(import) => import,
			Event::Dropped(name) => {
				let statement = text[start..end].trim();
				warn(ctx, dropped_warning(path, name, statement));
				last = end + line_breaks;
				continue;
			}
			Event::Layer => {
				let text = text[start..end].to_owned();
				let declares = layer_statement_declares(chain, &text);
				flat.header.push(Header {
					kind: Kind::Layer,
					text,
					uri: String::new(),
					file: index,
					src: start,
					chain: chain.clone(),
					declares,
					pinned: false,
					origin: None,
					in_body,
				});
				if !in_body {
					last = end + line_breaks;
				}
				continue;
			}
		};
		let statement = &text[import.start..import.end];
		if first_import.is_some_and(|f| layers.iter().any(|&(s, _)| s > f && s < import.start)) {
			warn(ctx, dropped_warning(path, "import", statement.trim()));
			last = end + line_breaks;
			continue;
		}
		let mut inner = chain.clone();
		inner.extend(Condition::of(ctx, import));
		if is_remote(&import.uri) {
			let lead = statement.len() - statement.trim_start().len();
			let declares = remote_import_declares(&inner);
			flat.header.push(Header {
				kind: Kind::Import,
				text: statement.trim().to_owned(),
				uri: import.full_uri.clone(),
				file: index,
				src: import.start + lead,
				chain: inner,
				declares,
				pinned: false,
				origin: None,
				in_body: false,
			});
			last = end + line_breaks;
			continue;
		}
		last = end;
		let target = resolve(ctx, path, &import.uri)?;
		if ctx.stack.contains(&target) {
			continue;
		}
		if !ctx.done.insert((target.clone(), inner.clone())) {
			continue;
		}
		let origin = Origin {
			file: index,
			start: import.start,
			end: import.end,
		};
		let declared_at = import.layer.is_some().then_some(flat.header.len());
		flat.header.extend(declared_at.map(|_| Header {
			origin: Some(origin),
			..declare_layer(&inner)
		}));
		let mut child = parse_file(ctx, &target, &inner, false)?;
		let has_text = child.body.iter().any(|c| !is_blank(&ctx.files, c));
		let declares_nothing = !has_text && !child.body.iter().any(|c| c.declares);
		if let Some(at) = declared_at {
			if !is_anonymous(&inner) {
				flat.header[at].pinned = declares_nothing;
			} else if !names_a_layer(import) {
				// Nothing is in the layer, and nothing else can name it.
				if !has_text && !child.header.iter().any(|h| h.kind == Kind::Import) {
					flat.header.truncate(at);
					child.header.clear();
				}
			} else if declares_nothing {
				flat.body.push(Chunk {
					file: index,
					from: import.end,
					to: import.end,
					chain: inner,
					last_of_file: false,
					declares: true,
					blocks: Vec::new(),
					names: Vec::new(),
				});
			}
		}
		flat.header
			.extend(child.header.into_iter().map(|mut header| {
				if header.kind == Kind::Declare {
					header.origin.get_or_insert(origin);
				}
				header
			}));
		flat.body.extend(child.body);
	}
	push_run(&mut flat, last, text.len(), true);
	// A file that ends with a statement that moved or was left out ends with
	// the run before it.
	if !is_entry
		&& last >= text.len()
		&& let Some(run) = flat.body.last_mut()
		&& run.file == index
	{
		run.last_of_file = true;
	}
	// The source declares the layers of the body here, before what comes after
	// the import; the bundle writes every body after the header. `@layer name;`
	// for each is a candidate that `keep_declarations` keeps only where leaving it
	// out would change the order. The body of the entry comes after the whole
	// header in the source too.
	let mut declared_in_body: Vec<Header> = Vec::new();
	for c in flat
		.body
		.iter_mut()
		.filter(|c| !is_entry && c.file == index)
	{
		let run = &text[c.from..c.to];
		let mut declare = |conditions: Chain, inner: &[String]| {
			let mut chain = c.chain.clone();
			chain.extend(conditions);
			declared_in_body.push(declare_path(&chain, inner));
		};
		let mut named = body_layers(run).into_iter();
		let mut passed = 0;
		for block in anonymous_blocks(run) {
			for (conditions, inner) in named.by_ref().take(block.after - passed) {
				declare(conditions, &inner);
			}
			passed = block.after;
			ctx.anonymous += 1;
			c.blocks.push((c.from + block.at, ctx.anonymous));
			let mut inner = block.parent;
			inner.push(anonymous_segment(ctx.anonymous));
			declare(block.conditions, &inner);
		}
		for (conditions, inner) in named {
			declare(conditions, &inner);
		}
	}
	flat.header.extend(declared_in_body);
	Ok(flat)
}

/// Whether the import puts its sheet into a layer that has a name.
fn names_a_layer(import: &Import) -> bool {
	import.layer.as_deref().is_some_and(|l| !l.is_empty())
}

/// Whether a layer of the chain is anonymous.
fn is_anonymous(chain: &Chain) -> bool {
	chain.iter().any(|c| c.anonymous > 0)
}

/// Whether a run of the body is white space alone.
fn is_blank(files: &[BundledFile], chunk: &Chunk) -> bool {
	files[chunk.file].text[chunk.from..chunk.to]
		.trim()
		.is_empty()
}

/// What the bundler found in the preamble of a file.
enum Event<'a> {
	/// A local or remote `@import`.
	Import(&'a Import),
	/// An `@layer` statement.
	Layer,
	/// A statement that is left out; `import` or `charset`.
	Dropped(&'static str),
}

/// Reports a warning once: a file imported under several conditions is read
/// for each of them.
fn warn(ctx: &mut Context<'_>, message: String) {
	if !ctx.warnings.contains(&message) {
		ctx.warnings.push(message);
	}
}

/// `statement` with each run of line breaks as one space, without the
/// indentation around it: the build report has a line for each warning.
fn one_line(statement: &str) -> String {
	statement
		.split(['\n', '\r', '\x0C'])
		.map(str::trim)
		.filter(|line| !line.is_empty())
		.collect::<Vec<_>>()
		.join(" ")
}

/// The warning for an `@import` or `@charset` that is left out (postcss-import
/// words them like this).
fn dropped_warning(path: &str, name: &str, statement: &str) -> String {
	let statement = one_line(statement);
	if name == "charset" {
		return format!("{path}: @charset must precede all other statements: {statement}");
	}
	let params = statement
		.split_at_checked("@import".len())
		.filter(|(word, _)| word.eq_ignore_ascii_case("@import"))
		.map_or(statement.as_str(), |(_, rest)| rest)
		.trim_end_matches(';');
	if parse_import(0, 0, params).is_none() {
		return format!("{path}: Unable to find uri in '{statement}'");
	}
	format!(
		"{path}: @import statements must precede all other statements (besides @charset or empty @layer) and be consecutive: {statement}"
	)
}

/// The `@import` and `@charset` statements of the top level of a file that the
/// bundler does not read as part of its preamble: after a rule or an at-rule
/// that is not `@layer`, with nothing to import, or a `@charset` that is not
/// the first thing in the file. postcss-import drops them; `known` are the
/// offsets of the imports that were read and `charset_at` is where the leading
/// `@charset` starts. The ranges are those of the statements with their `;`.
fn misplaced_statements(
	text: &str,
	known: &[usize],
	charset_at: Option<usize>,
) -> Vec<(usize, usize, &'static str)> {
	let bytes = text.as_bytes();
	let mut found = Vec::new();
	let mut i = 0;
	while i < bytes.len() {
		match bytes[i] {
			b' ' | b'\t' | b'\n' | b'\r' | 0x0C => i += 1,
			// A `}` that closes nothing.
			b'}' => i += 1,
			b'/' if bytes.get(i + 1) == Some(&b'*') => {
				i = text[i + 2..]
					.find("*/")
					.map_or(bytes.len(), |p| i + 2 + p + 2);
			}
			b'<' if text[i..].starts_with("<!--") => i += 4,
			b'-' if text[i..].starts_with("-->") => i += 3,
			b'@' => {
				let name_end = text[i + 1..]
					.find(|c: char| !(c.is_ascii_alphanumeric() || c == '-' || c == '_'))
					.map_or(bytes.len(), |p| i + 1 + p);
				let name = text[i + 1..name_end].to_ascii_lowercase();
				let Some((end, terminator)) = find_statement_end(text, name_end) else {
					break;
				};
				if terminator == b';' {
					if name == "import" && known.binary_search(&i).is_err() {
						found.push((i, end + 1, "import"));
					} else if name == "charset" && charset_at != Some(i) {
						found.push((i, end + 1, "charset"));
					}
					i = end + 1;
				} else {
					i = skip_block(text, end);
				}
			}
			_ => {
				let Some((end, terminator)) = find_statement_end(text, i) else {
					break;
				};
				i = if terminator == b';' {
					end + 1
				} else {
					skip_block(text, end)
				};
			}
		}
	}
	found
}

/// The layers that the `@layer` blocks and statements in a run of a body
/// declare, in order, each as its names inside the layers of the run (`@layer
/// a { @layer b; }` gives `["a"]` and `["a", "b"]`), with the `@media` and
/// `@supports` it is inside (as conditions, outermost first). An anonymous
/// block has no name to declare, nor have the layers inside it. A layer inside
/// a rule or another at-rule (`@container`, `@scope`) depends on what the
/// bundler does not read, and so does an invalid `@layer` (no name, a block
/// with two names), which a browser drops: neither is listed.
fn body_layers(text: &str) -> Vec<(Chain, Vec<String>)> {
	layers_and_blocks(text).0
}

/// An `@layer { ... }` block of a run of a body.
struct AnonymousBlock {
	/// The `@media` and `@supports` it is inside, outermost first.
	conditions: Chain,
	/// The named layers it is inside, within the layers of the run.
	parent: Vec<String>,
	/// Where a name goes: the offset behind its `@layer`.
	at: usize,
	/// How many of the layers of `body_layers` are in front of it.
	after: usize,
}

/// The anonymous blocks in a run of a body, in order, where `body_layers` looks
/// for the named ones. What is inside an anonymous block is not looked at: only
/// the block itself declares the layers in it.
fn anonymous_blocks(text: &str) -> Vec<AnonymousBlock> {
	layers_and_blocks(text).1
}

fn layers_and_blocks(text: &str) -> (Vec<(Chain, Vec<String>)>, Vec<AnonymousBlock>) {
	let mut out = (Vec::new(), Vec::new());
	// Most runs have no layer in them.
	if text
		.as_bytes()
		.windows(6)
		.any(|w| w.eq_ignore_ascii_case(b"@layer"))
	{
		body_layers_in(text, 0, text.len(), &Vec::new(), &[], &mut out);
	}
	out
}

fn body_layers_in(
	text: &str,
	from: usize,
	to: usize,
	conditions: &Chain,
	parent: &[String],
	out: &mut (Vec<(Chain, Vec<String>)>, Vec<AnonymousBlock>),
) {
	let bytes = text.as_bytes();
	let path_of = |name: Vec<String>| {
		let mut path = parent.to_vec();
		path.extend(name);
		path
	};
	let mut i = from;
	while i < to {
		match bytes[i] {
			b' ' | b'\t' | b'\n' | b'\r' | 0x0C | b'}' => i += 1,
			b'/' if bytes.get(i + 1) == Some(&b'*') => {
				i = text[i + 2..].find("*/").map_or(to, |p| i + 2 + p + 2);
			}
			b'<' if text[i..].starts_with("<!--") => i += 4,
			b'-' if text[i..].starts_with("-->") => i += 3,
			_ => {
				let name_end = (bytes[i] == b'@').then(|| {
					text[i + 1..]
						.find(|c: char| !(c.is_ascii_alphanumeric() || c == '-' || c == '_'))
						.map_or(to, |p| i + 1 + p)
				});
				// A statement also ends at the `}` of the block it is in, or at the
				// end of the text (CSS Syntax § 5.4.2).
				let (end, terminator) = find_statement_end(text, name_end.unwrap_or(i))
					.filter(|&(end, _)| end < to)
					.unwrap_or((to, b';'));
				let name = name_end.map(|n| text[i + 1..n].to_ascii_lowercase());
				let prelude = name_end.map(|n| without_comments(&text[n..end]));
				let prelude = prelude.as_deref().map(str::trim).unwrap_or_default();
				let names = name_end
					.filter(|_| name.as_deref() == Some("layer"))
					.and_then(|n| layer_names(&text[n..end]));
				if terminator == b';' {
					for name in names.into_iter().flatten() {
						out.0.push((conditions.clone(), path_of(name)));
					}
					i = end + 1;
					continue;
				}
				let close = skip_block(text, end).min(to);
				// A block that the text ends in has no `}` to leave out.
				let closed = close > end + 1 && bytes[close - 1] == b'}';
				let inner = (end + 1, if closed { close - 1 } else { close });
				match name.as_deref() {
					Some("layer") if prelude.is_empty() => out.1.push(AnonymousBlock {
						conditions: conditions.clone(),
						parent: parent.to_vec(),
						at: name_end.unwrap_or(i),
						after: out.0.len(),
					}),
					Some("layer") => {
						// A block has one name.
						if let Some(Ok([name])) = names.map(<[_; 1]>::try_from) {
							let path = path_of(name);
							out.0.push((conditions.clone(), path.clone()));
							body_layers_in(text, inner.0, inner.1, conditions, &path, out);
						}
					}
					Some(rule @ ("media" | "supports")) if !prelude.is_empty() => {
						let mut nested = conditions.clone();
						nested.push(Condition {
							layer: None,
							// As `supports()` of an import has it: without the parentheses
							// that the at-rule needs around it.
							supports: (rule == "supports")
								.then(|| unwrap_parens(prelude).to_owned()),
							media: (rule == "media").then(|| prelude.to_owned()),
							anonymous: 0,
						});
						body_layers_in(text, inner.0, inner.1, &nested, parent, out);
					}
					_ => {}
				}
				i = close;
			}
		}
	}
}

/// The names an `@layer` lists, each as the identifiers that `.` joins, or
/// `None` when the prelude is no such list: a browser drops that `@layer`, so
/// it declares nothing. A comment may stand next to a `.` or a `,`, but does
/// not join two identifiers.
fn layer_names(prelude: &str) -> Option<Vec<Vec<String>>> {
	// A comment as a character that no identifier has.
	let text = replace_comments(prelude, "\0");
	let gap = |c: char| c.is_ascii_whitespace() || c == '\0';
	let mut rest = text.trim_start_matches(gap);
	let mut names = Vec::new();
	loop {
		let mut name = Vec::new();
		loop {
			let (ident, after) = rest.split_at(ident_len(rest));
			if !is_layer_ident(ident) {
				return None;
			}
			name.push(canonical_ident(ident));
			match after.trim_start_matches('\0').strip_prefix('.') {
				Some(next) => rest = next.trim_start_matches('\0'),
				None => {
					rest = after.trim_start_matches(gap);
					break;
				}
			}
		}
		names.push(name);
		if rest.is_empty() {
			return Some(names);
		}
		rest = rest.strip_prefix(',')?.trim_start_matches(gap);
	}
}

/// The identifiers of the layer that `layer(a.b)` names, split at each `.`
/// that no escape takes.
fn layer_parts(layer: &str) -> Vec<String> {
	let mut parts = Vec::new();
	let mut part = String::new();
	let mut escaped = false;
	for c in layer.chars() {
		if c == '.' && !escaped {
			parts.push(canonical_ident(trim_ident(&part)));
			part.clear();
			continue;
		}
		escaped = c == '\\' && !escaped;
		part.push(c);
	}
	parts.push(canonical_ident(trim_ident(&part)));
	parts
}

/// `text` without the white space around it; a space that is escaped stays.
fn trim_ident(text: &str) -> &str {
	let space = |c: char| c.is_ascii_whitespace();
	let text = text.trim_start_matches(space);
	let trimmed = text.trim_end_matches(space);
	let escapes = trimmed.len() - trimmed.trim_end_matches('\\').len();
	if escapes % 2 == 1 && trimmed.len() < text.len() {
		&text[..=trimmed.len()]
	} else {
		trimmed
	}
}

/// The identifier `raw` stands for, written one way (CSSOM, "serialize an
/// identifier"), so that `\61` and `a` are one name.
fn canonical_ident(raw: &str) -> String {
	// Most names have no escape, and are written that way already.
	if !raw.contains('\\') {
		return raw.to_owned();
	}
	let value = unescape_ident(raw);
	let hyphen_first = value.starts_with('-');
	let mut out = String::with_capacity(raw.len());
	for (i, c) in value.chars().enumerate() {
		let digit_first = c.is_ascii_digit() && (i == 0 || i == 1 && hyphen_first);
		if c.is_ascii_control() || digit_first {
			out.push_str(&format!("\\{:x} ", u32::from(c)));
		} else if value == "-" || c.is_ascii() && !c.is_ascii_alphanumeric() && !"-_".contains(c) {
			out.push('\\');
			out.push(c);
		} else {
			out.push(c);
		}
	}
	out
}

/// The value of the identifier `raw`: each escape as the character it stands
/// for (CSS Syntax § 4.3.7).
fn unescape_ident(raw: &str) -> String {
	let mut out = String::with_capacity(raw.len());
	let mut chars = raw.chars().peekable();
	while let Some(c) = chars.next() {
		if c != '\\' {
			out.push(c);
			continue;
		}
		let Some(first) = chars.next() else {
			out.push('\u{fffd}');
			break;
		};
		let Some(mut code) = first.to_digit(16) else {
			out.push(first);
			continue;
		};
		for _ in 0..5 {
			let Some(digit) = chars.peek().and_then(|c| c.to_digit(16)) else {
				break;
			};
			code = code * 16 + digit;
			chars.next();
		}
		// One white space ends the escape and is part of it.
		if chars.next_if_eq(&'\r').is_some() {
			chars.next_if_eq(&'\n');
		} else {
			chars.next_if(char::is_ascii_whitespace);
		}
		let escaped = char::from_u32(code).filter(|&c| c != '\0');
		out.push(escaped.unwrap_or('\u{fffd}'));
	}
	out
}

/// The length of the name code points and escapes at the start of `s` (CSS
/// Syntax § 4.3.11).
fn ident_len(s: &str) -> usize {
	let mut chars = s.char_indices().peekable();
	while let Some((i, c)) = chars.next() {
		if c == '\\' {
			match chars.next() {
				None | Some((_, '\n' | '\r' | '\x0C')) => return i,
				Some((_, first)) if first.is_ascii_hexdigit() => {
					for _ in 0..5 {
						if chars.next_if(|(_, c)| c.is_ascii_hexdigit()).is_none() {
							break;
						}
					}
					// One white space ends the escape and is part of it.
					if chars.next_if(|&(_, c)| c == '\r').is_some() {
						chars.next_if(|&(_, c)| c == '\n');
					} else {
						chars.next_if(|(_, c)| c.is_ascii_whitespace());
					}
				}
				Some(_) => {}
			}
		} else if !(c.is_ascii_alphanumeric() || matches!(c, '-' | '_') || !c.is_ascii()) {
			return i;
		}
	}
	s.len()
}

/// Whether `s` is one name of a layer: an identifier (no white space, not
/// starting with a digit; an escape or a character outside ASCII is part of
/// it) that is none of the CSS-wide keywords.
fn is_layer_ident(s: &str) -> bool {
	!s.is_empty()
		&& ident_len(s) == s.len()
		&& s != "-"
		&& !s
			.strip_prefix('-')
			.unwrap_or(s)
			.starts_with(|c: char| c.is_ascii_digit())
		&& !["initial", "inherit", "unset", "revert", "revert-layer"]
			.iter()
			.any(|keyword| unescape_ident(s).eq_ignore_ascii_case(keyword))
}

/// `s` without the parentheses around all of it: `(a)` gives `a`, but
/// `(a) and (b)` stays as it is.
fn unwrap_parens(s: &str) -> &str {
	let Some(inner) = s.strip_prefix('(').and_then(|r| r.strip_suffix(')')) else {
		return s;
	};
	let mut depth = 0usize;
	for c in inner.chars() {
		match c {
			'(' => depth += 1,
			')' if depth == 0 => return s,
			')' => depth -= 1,
			_ => {}
		}
	}
	inner
}

/// The offset after the block that opens at `open` (a `{`), or the end of the
/// text when it does not close.
fn skip_block(text: &str, open: usize) -> usize {
	let bytes = text.as_bytes();
	let mut depth = 0usize;
	let mut i = open;
	while i < bytes.len() {
		match bytes[i] {
			b'"' | b'\'' => i = string_end(bytes, i),
			b'/' if bytes.get(i + 1) == Some(&b'*') => i = comment_end(text, i),
			b'(' if opens_a_bare_url(text, i) => i = bare_url_end(bytes, i),
			b'{' => {
				depth += 1;
				i += 1;
			}
			b'}' => {
				depth = depth.saturating_sub(1);
				i += 1;
				if depth == 0 {
					return i;
				}
			}
			_ => i += 1,
		}
	}
	bytes.len()
}

/// The segments of a layer path: the names in the chain, outermost first (a
/// name with dots is a short form of nested layers). An anonymous layer is a
/// segment that only the paths inside it have.
fn layer_path(chain: &Chain) -> Vec<String> {
	let mut path = Vec::new();
	for condition in chain {
		match condition.layer.as_deref() {
			Some("") => path.push(anonymous_segment(condition.anonymous)),
			Some(layer) => path.extend(layer_parts(layer)),
			None => {}
		}
	}
	path
}

/// The segment of a layer path that stands for an anonymous layer. No name has
/// the character it starts with.
fn anonymous_segment(number: usize) -> String {
	format!("\0{number}")
}

/// The number of the anonymous layer a segment stands for.
fn anonymous_number(segment: &str) -> Option<usize> {
	segment.strip_prefix('\0')?.parse().ok()
}

/// The conditions that are not layers, which is what decides whether two
/// declarations of a layer are the same.
fn wrappers_key(chain: &Chain) -> String {
	chain
		.iter()
		.filter(|c| c.media.is_some() || c.supports.is_some())
		.map(|c| format!("{:?}|{:?}", c.media, c.supports))
		.collect::<Vec<_>>()
		.join(";")
}

/// The layers `@layer a, b.c;` declares under `chain`.
fn layer_statement_declares(chain: &Chain, statement: &str) -> Vec<Decl> {
	let prelude = statement.get(6..).unwrap_or_default().trim_end();
	let names = layer_names(prelude.strip_suffix(';').unwrap_or(prelude)).unwrap_or_default();
	let wrappers = wrappers_key(chain);
	let parent = layer_path(chain);
	names
		.into_iter()
		.map(|name| {
			let mut path = parent.clone();
			path.extend(name);
			Decl {
				wrappers: wrappers.clone(),
				path,
			}
		})
		.collect()
}

/// `text` without its `/* ... */` comments.
fn without_comments(text: &str) -> String {
	replace_comments(text, "")
}

/// `text` with `gap` in place of each `/* ... */` comment. In a string or in a
/// `url()` without quotes, `/*` is not a comment (CSS Syntax § 4.3).
fn replace_comments(text: &str, gap: &str) -> String {
	// Every at-rule of a body comes here, and most have no comment.
	if !text.contains("/*") {
		return text.to_owned();
	}
	let bytes = text.as_bytes();
	let mut out = String::with_capacity(text.len());
	// Where the run that is copied as it is starts.
	let mut from = 0;
	let mut i = 0;
	while i < bytes.len() {
		match bytes[i] {
			b'\\' => i += 2,
			b'"' | b'\'' => i = string_end(bytes, i),
			b'(' if opens_a_bare_url(text, i) => i = bare_url_end(bytes, i),
			b'/' if bytes.get(i + 1) == Some(&b'*') => {
				out.push_str(&text[from..i]);
				out.push_str(gap);
				i = comment_end(text, i);
				from = i;
			}
			_ => i += 1,
		}
	}
	out.push_str(&text[from..]);
	out
}

/// Where the comment that opens at `at` ends: behind its `*/`, or at the end of
/// the text.
fn comment_end(text: &str, at: usize) -> usize {
	text[at + 2..]
		.find("*/")
		.map_or(text.len(), |p| at + 2 + p + 2)
}

/// Where the string whose quote is at `at` ends: behind the closing quote, or
/// at the end of the text.
fn string_end(bytes: &[u8], at: usize) -> usize {
	let mut i = at + 1;
	while i < bytes.len() && bytes[i] != bytes[at] {
		i += if bytes[i] == b'\\' { 2 } else { 1 };
	}
	(i + 1).min(bytes.len())
}

/// Where the `url()` without quotes that opens at `open` ends: behind its `)`,
/// or at the end of the text. Nothing in between starts a comment or a string.
fn bare_url_end(bytes: &[u8], open: usize) -> usize {
	let mut i = open;
	while i < bytes.len() && bytes[i] != b')' {
		i += if bytes[i] == b'\\' { 2 } else { 1 };
	}
	(i + 1).min(bytes.len())
}

/// Whether the `(` at `at` opens a `url()` whose address is not in quotes.
fn opens_a_bare_url(text: &str, at: usize) -> bool {
	let before = &text.as_bytes()[..at];
	let Some(start) = before.len().checked_sub(3) else {
		return false;
	};
	before[start..].eq_ignore_ascii_case(b"url")
		&& !before[..start]
			.last()
			.is_some_and(|&c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_'))
		&& !text[at + 1..].trim_start().starts_with(['"', '\''])
}

/// The layer a remote import puts its sheet in, if it names one.
fn remote_import_declares(chain: &Chain) -> Vec<Decl> {
	let path = layer_path(chain);
	if path.is_empty() {
		return Vec::new();
	}
	vec![Decl {
		wrappers: wrappers_key(chain),
		path,
	}]
}

/// The media and supports conditions of a chain.
fn without_layers(chain: &Chain) -> Chain {
	chain
		.iter()
		.filter(|c| c.media.is_some() || c.supports.is_some())
		.map(|c| Condition {
			layer: None,
			anonymous: 0,
			..c.clone()
		})
		.collect()
}

/// `@layer a.b;` for the layer a local import puts its sheet in, under the
/// media and supports conditions of the import.
fn declare_layer(chain: &Chain) -> Header {
	declare_path(chain, &[])
}

/// `@layer a.b.c;` for the layer `inner` (`["c"]`) inside the layers of
/// `chain` (`a.b`), under the media and supports conditions of the chain.
fn declare_path(chain: &Chain, inner: &[String]) -> Header {
	let mut path = layer_path(chain);
	path.extend(inner.iter().cloned());
	let conditions = without_layers(chain);
	Header {
		kind: Kind::Declare,
		// The names of the anonymous layers in it come later
		// (`name_anonymous_layers`).
		text: declaration(&path, |_| None),
		uri: String::new(),
		file: 0,
		src: 0,
		declares: vec![Decl {
			wrappers: wrappers_key(&conditions),
			path,
		}],
		chain: conditions,
		pinned: false,
		origin: None,
		in_body: false,
	}
}

/// Drops the `@layer name;` that would not change the order in which the
/// layers are declared. The order the source means is that of every statement
/// of the header, the written ones at the place of their import; the body then
/// declares the layer of every import that has rules, and the layers of the
/// `@layer` blocks and statements in it, in the order of those statements.
///
/// A statement is decided one at a time from the last (a written one is what
/// an earlier one has to come in front of). Left out, it no longer declares
/// the layers it is the first to declare; each is then first declared where it
/// is next named. That changes the order when a sibling of the layer (a layer
/// of the same parent, § 6.4.3) that the source declares after the statement is
/// declared in between. Deciding by the next statement alone would miss a
/// written one that comes in between: `@layer one;` left out in front of
/// `@layer two;` and `@layer one, two;` declares `two` first. Once the body is
/// reached nothing can come in between: what the body declares before the
/// layer, the statements in front of this one declared already.
///
/// A statement under a condition declares nothing where the condition does
/// not hold, so it is decided where its own condition holds: alone, and
/// together with each other condition (a layer it would let come first is
/// declared by a statement under one condition). A condition holds only when
/// the conditions it is nested in do. Every combination of conditions would
/// grow as 2 to their number.
///
/// A remote import may declare any layer (inside its own, if it has one), so
/// it counts as declaring a layer no statement names: the layers the source
/// declares in front of it stay in front of it.
///
/// Each statement looks only at the statements kept after it, up to the next
/// place its layer is named, and stops at the body: the `@layer` blocks of a
/// body, which come one after another, are each decided in a few steps.
/// Recomputing the whole order for each statement grows as the square of
/// their number, seconds for a few thousand blocks on every rebuild.
fn keep_declarations(items: Vec<Header>) -> Vec<Header> {
	let mut keep = vec![true; items.len()];
	// A statement that something before it declares already is never needed.
	// Deciding it below would drop it too; this is for speed, as every
	// `@layer` block of a body is a statement here.
	let mut declared: BTreeSet<(&str, &[String])> = BTreeSet::new();
	for (item, kept) in items.iter().zip(keep.iter_mut()) {
		if item.kind == Kind::Declare {
			let d = &item.declares[0];
			if declared.contains(&(d.wrappers.as_str(), d.path.as_slice())) {
				*kept = false;
				continue;
			}
		}
		for d in &item.declares {
			for n in 1..=d.path.len() {
				declared.insert((d.wrappers.as_str(), &d.path[..n]));
			}
		}
	}
	// Only the body declares anything, in the order of the statements, unless
	// the file of an import has no body to declare its layer with. Deciding
	// each statement below would drop all of them too; this is for speed.
	if items.iter().all(|h| h.kind == Kind::Declare && !h.pinned) {
		return Vec::new();
	}
	let mut seen_imports: BTreeSet<String> = BTreeSet::new();
	let unknown: Vec<Option<Decl>> = items
		.iter()
		.enumerate()
		.map(|(i, h)| {
			if h.kind != Kind::Import {
				return None;
			}
			// The same import is written once (`write_header`).
			if !seen_imports.insert(import_statement(h)) {
				return None;
			}
			let mut path = h
				.declares
				.first()
				.map(|d| d.path.clone())
				.unwrap_or_default();
			path.push(format!("\0remote{i}"));
			Some(Decl {
				wrappers: wrappers_key(&h.chain),
				path,
			})
		})
		.collect();
	let decls_of = |j: usize| items[j].declares.iter().chain(&unknown[j]);
	let mut conditions: Vec<&str> = (0..items.len())
		.flat_map(decls_of)
		.map(|d| d.wrappers.as_str())
		.filter(|w| !w.is_empty())
		.collect();
	conditions.sort_unstable();
	conditions.dedup();
	// A condition with the conditions it is nested in.
	let with_outer = |w: &str| -> BTreeSet<&str> {
		conditions
			.iter()
			.copied()
			.filter(|outer| !w.is_empty() && nests_in(w, outer))
			.collect()
	};
	// Where the source first declares each layer, under the conditions that
	// hold. The body declares nothing first: each of its layers is the layer
	// of a statement.
	let mut first: BTreeMap<BTreeSet<&str>, BTreeMap<&[String], usize>> = BTreeMap::new();
	// The statements kept after the one being decided, last first.
	let mut kept_after: Vec<usize> = Vec::new();
	for i in (0..items.len()).rev() {
		if items[i].kind != Kind::Declare || !keep[i] {
			if keep[i] {
				kept_after.push(i);
			}
			continue;
		}
		let own = &items[i].declares[0];
		let base = with_outer(&own.wrappers);
		let mut worlds = vec![base.clone()];
		worlds.extend(conditions.iter().map(|k| {
			let mut world = base.clone();
			world.extend(with_outer(k));
			world
		}));
		worlds.sort();
		worlds.dedup();
		let changes = worlds.into_iter().any(|world| {
			let holds = |d: &Decl| d.wrappers.is_empty() || world.contains(d.wrappers.as_str());
			let first = first.entry(world.clone()).or_insert_with(|| {
				let mut at = BTreeMap::new();
				for j in 0..items.len() {
					for d in decls_of(j).filter(|d| holds(d)) {
						for n in 1..=d.path.len() {
							at.entry(&d.path[..n]).or_insert(j);
						}
					}
				}
				at
			});
			(1..=own.path.len())
				.map(|n| &own.path[..n])
				.filter(|layer| first.get(layer) == Some(&i))
				.any(|layer| {
					let parent = &layer[..layer.len() - 1];
					// Whether `d` names the layer, or else declares a sibling of it
					// first, which would then come before it.
					let mut verdict = |d: &Decl| -> Option<bool> {
						if d.path.starts_with(layer) {
							return Some(false);
						}
						let sibling = d.path.len() > parent.len() && d.path.starts_with(parent);
						(sibling
							&& first
								.get(&d.path[..=parent.len()])
								.is_some_and(|&at| at > i))
						.then_some(true)
					};
					let in_header = kept_after
						.iter()
						.rev()
						.flat_map(|&j| decls_of(j))
						.filter(|d| holds(d))
						.find_map(&mut verdict);
					match in_header {
						Some(changes) => changes,
						// The body names it, and nothing comes first in between.
						None if !items[i].pinned => false,
						None => items[i + 1..]
							.iter()
							.filter(|h| h.kind == Kind::Declare && !h.pinned)
							.flat_map(|h| &h.declares)
							.filter(|d| holds(d))
							.find_map(&mut verdict)
							.unwrap_or(true),
					}
				})
		});
		keep[i] = changes;
		if changes {
			kept_after.push(i);
		}
	}
	items
		.into_iter()
		.zip(keep)
		.filter_map(|(item, keep)| keep.then_some(item))
		.collect()
}

/// A warning for each `@layer a, b;` statement whose order does not hold
/// because an `@import` in front of it declares one of the layers first: the
/// first declaration of a layer is what orders it (§ 6.4.3). The layers a
/// statement lists are compared with their siblings, since the order is between
/// those.
///
/// An order that the statements alone would override is not reported: that one
/// `@layer` statement stands against another is so with or without the imports.
/// An order spread over several statements (`@layer high; @layer low;`) is not
/// reported either, as no statement names it.
///
/// `items` are the statements of the header in the order of the source, and a
/// statement is judged alone and together with each other condition, both as in
/// `keep_declarations`. The order is only what `can be` when the layers are in
/// another one where some condition holds, or when a remote sheet in front may
/// have declared them.
fn order_warnings(items: &[Header], files: &[BundledFile]) -> Vec<String> {
	let declared = first_declarations(items);
	if declared.places.is_empty() {
		return Vec::new();
	}
	let mut warnings = Vec::new();
	// The statements whose order holds, by conditions and names. The same again
	// further down holds too, as this one declares the names in front of it.
	let mut kept: BTreeSet<(&str, Vec<&[String]>)> = BTreeSet::new();
	for (at, item) in items.iter().enumerate() {
		if !lists_an_order(item) {
			continue;
		}
		let own = item.declares[0].wrappers.as_str();
		// The names as written, each once: a repeated one declares nothing.
		let mut listed: BTreeSet<&[String]> = BTreeSet::new();
		let names: Vec<&[String]> = item
			.declares
			.iter()
			.map(|d| d.path.as_slice())
			.filter(|&path| listed.insert(path))
			.collect();
		let key = (own, names);
		if kept.contains(&key) {
			continue;
		}
		let names = &key.1;
		let siblings = siblings(names);
		let found = std::iter::once(None)
			.chain(overriding_cases(&declared, items, &siblings, at, own).map(Some))
			.map(|other| (other, overridden(&declared, &siblings, at, own, other)))
			.find(|(_, found)| !found.by.is_empty());
		let Some((other, found)) = found else {
			kept.insert(key);
			continue;
		};
		let ordered = order_under(&declared, names, at, own, other);
		// Each condition under which one of the layers is declared may give
		// another order.
		let conditions = || -> BTreeSet<&str> {
			siblings
				.values()
				.flatten()
				.flat_map(|&layer| declared.places[layer].keys().copied())
				.filter(|wrappers| adds_a_case(own, wrappers))
				.collect()
		};
		let unsure = found.remote_in_front
			|| std::iter::once(None)
				.chain(conditions().into_iter().map(Some))
				.any(|other| order_under(&declared, names, at, own, other) != ordered);
		warnings.push(order_warning(
			items, files, item, &ordered, &found.by, unsure,
		));
	}
	warnings
}

/// Whether the statement names an order.
fn lists_an_order(header: &Header) -> bool {
	header.kind == Kind::Layer && header.declares.len() > 1
}

/// Where the layers that the statements order are first declared.
struct Declared<'a> {
	/// By any statement of the header, under each condition.
	places: BTreeMap<&'a [String], Firsts<'a>>,
	/// By the `@layer` statements alone.
	stated: BTreeMap<&'a [String], Firsts<'a>>,
	/// Each remote import, with the layer its sheet goes into (none: the sheet
	/// may declare any layer).
	remotes: Vec<(usize, &'a [String])>,
}

/// Only the layers that a statement orders are recorded: most declarations of a
/// header are of others.
fn first_declarations(items: &[Header]) -> Declared<'_> {
	let places: BTreeMap<&[String], Firsts<'_>> = items
		.iter()
		.filter(|h| lists_an_order(h))
		.flat_map(|h| &h.declares)
		.flat_map(|d| (1..=d.path.len()).map(|n| (&d.path[..n], BTreeMap::new())))
		.collect();
	let mut declared = Declared {
		stated: places.clone(),
		places,
		remotes: Vec::new(),
	};
	if declared.places.is_empty() {
		return declared;
	}
	for (i, item) in items.iter().enumerate() {
		if item.kind == Kind::Import {
			let layer = item.declares.first().map_or(&[][..], |d| &d.path);
			declared.remotes.push((i, layer));
		}
		for (k, d) in item.declares.iter().enumerate() {
			for n in 1..=d.path.len() {
				let path = &d.path[..n];
				let by_statements = (item.kind == Kind::Layer).then_some(&mut declared.stated);
				for map in std::iter::once(&mut declared.places).chain(by_statements) {
					let Some(found) = map.get_mut(path) else {
						continue;
					};
					// After one under no condition, a declaration is never the
					// first.
					if !found.contains_key("") {
						found.entry(&d.wrappers).or_insert((i, k));
					}
				}
			}
		}
	}
	declared
}

/// What a statement orders: under each layer, the layers in it that `names`
/// declare, in the order they declare them.
fn siblings<'a>(names: &[&'a [String]]) -> BTreeMap<&'a [String], Vec<&'a [String]>> {
	let mut siblings: BTreeMap<&[String], Vec<&[String]>> = BTreeMap::new();
	let mut listed: BTreeSet<&[String]> = BTreeSet::new();
	for name in names {
		for n in 1..=name.len() {
			if listed.insert(&name[..n]) {
				siblings.entry(&name[..n - 1]).or_default().push(&name[..n]);
			}
		}
	}
	siblings
}

/// Whether something can be declared under `wrappers` and not where the
/// conditions of `own` hold.
fn adds_a_case(own: &str, wrappers: &str) -> bool {
	!wrappers.is_empty() && !nests_in(own, wrappers)
}

/// The conditions under which an import can take the order from the statement at
/// `at` though none does without them. Judging every condition instead costs
/// the square of their number.
///
/// An import takes the order where it declares a later sibling first, and the
/// statements alone would declare an earlier one first. A condition brings that
/// about by having an import declare a later one, or, where an import does so
/// already, by having a statement declare an earlier one.
fn overriding_cases<'a>(
	declared: &Declared<'a>,
	items: &[Header],
	siblings: &BTreeMap<&[String], Vec<&[String]>>,
	at: usize,
	own: &str,
) -> impl Iterator<Item = &'a str> {
	let imports = |place: (usize, usize)| place.0 < at && items[place.0].kind != Kind::Layer;
	let later = || siblings.values().flat_map(|layers| &layers[1..]);
	let mut cases: BTreeSet<&str> = later()
		.flat_map(|&later| &declared.places[later])
		.filter(|&(_, &place)| imports(place))
		.map(|(&wrappers, _)| wrappers)
		.collect();
	if later().any(|&later| first_under(&declared.places[later], own, None).is_some_and(imports)) {
		cases.extend(
			siblings
				.values()
				.flat_map(|layers| &layers[..layers.len() - 1])
				.flat_map(|&earlier| &declared.stated[earlier])
				.filter(|&(_, &place)| place.0 < at)
				.map(|(&wrappers, _)| wrappers),
		);
	}
	cases.retain(|wrappers| adds_a_case(own, wrappers));
	cases.into_iter()
}

/// The imports that take the order from a statement.
struct Overridden<'a> {
	/// Each statement of the header that declares a layer in front of one that
	/// the `@layer` statement has before it, with the deepest such layer.
	by: BTreeMap<usize, &'a [String]>,
	/// Whether a remote sheet in front of one of them may have declared the
	/// layers.
	remote_in_front: bool,
}

/// What takes the order from the statement at `at`, where the conditions of
/// `own` and of `other` hold.
fn overridden<'a>(
	declared: &Declared<'_>,
	siblings: &BTreeMap<&'a [String], Vec<&'a [String]>>,
	at: usize,
	own: &str,
	other: Option<&str>,
) -> Overridden<'a> {
	// The statement itself declares each of them, so one is found.
	let first = |map: &BTreeMap<&[String], Firsts<'_>>, path: &[String]| {
		first_under(&map[path], own, other).unwrap_or((at, 0))
	};
	let mut found = Overridden {
		by: BTreeMap::new(),
		remote_in_front: false,
	};
	for (&parent, layers) in siblings {
		let places: Vec<_> = layers
			.iter()
			.map(|&layer| {
				(
					first(&declared.places, layer),
					first(&declared.stated, layer),
				)
			})
			.collect();
		// The latest first declaration of those in front.
		let mut latest = (0, 0);
		for (n, &later) in layers.iter().enumerate() {
			let (place, stated) = places[n];
			let by = place.0;
			// Those in front are looked through only where one of them is
			// declared after this one, as every pair of a long statement is too
			// many.
			if by < at
				&& latest > place
				&& places[..n]
					.iter()
					.any(|earlier| earlier.0 > place && earlier.1 < stated)
			{
				let named = found.by.entry(by).or_insert(later);
				if later.len() > named.len() {
					*named = later;
				}
				found.remote_in_front |= declared
					.remotes
					.iter()
					.any(|&(remote, layer)| remote < by && parent.starts_with(layer));
			}
			latest = latest.max(place);
		}
	}
	found
}

/// `names` in the order they are first declared in where the conditions of
/// `own` and of `other` hold.
fn order_under<'a>(
	declared: &Declared<'_>,
	names: &[&'a [String]],
	at: usize,
	own: &str,
	other: Option<&str>,
) -> Vec<&'a [String]> {
	let mut ordered = names.to_vec();
	ordered.sort_by_cached_key(|path| {
		(1..=path.len())
			.map(|n| first_under(&declared.places[&path[..n]], own, other).unwrap_or((at, 0)))
			.collect::<Vec<_>>()
	});
	ordered
}

/// The warning for the statement `item`, whose layers are in the order
/// `ordered` because of the statements of the header in `by`.
fn order_warning(
	items: &[Header],
	files: &[BundledFile],
	item: &Header,
	ordered: &[&[String]],
	by: &BTreeMap<usize, &[String]>,
	unsure: bool,
) -> String {
	// The names are given as inside the layers the statement is in.
	let outer = item
		.chain
		.iter()
		.filter_map(|c| c.layer.as_deref())
		.map(|l| layer_parts(l).len())
		.sum::<usize>();
	let name = |path: &[String]| path[outer..].join(".");
	let written: Vec<String> = item.declares.iter().map(|d| name(&d.path)).collect();
	let ordered: Vec<String> = ordered.iter().map(|path| name(path)).collect();
	// A statement of the sources is named once, with each layer it declared
	// first: the file, the statement, and those layers.
	let mut causes: Vec<(usize, &str, Vec<String>)> = Vec::new();
	for (&at, &path) in by {
		let header = &items[at];
		let (file, statement) = match header.origin {
			Some(o) => (o.file, &files[o.file].text[o.start..o.end]),
			None => (header.file, header.text.as_str()),
		};
		match causes.iter_mut().find(|c| c.0 == file && c.1 == statement) {
			Some(cause) => cause.2.push(name(path)),
			None => causes.push((file, statement, vec![name(path)])),
		}
	}
	let causes: Vec<String> = causes
		.into_iter()
		.map(|(file, statement, layers)| {
			format!(
				"{} ({}) declares {} first",
				one_line(statement),
				files[file].path,
				layers.join(" and ")
			)
		})
		.collect();
	// A file may be bundled into several entries, and the names above are only a
	// part of the whole names inside its layers.
	let bundle = if item.file == 0 {
		String::new()
	} else {
		let inside = match outer {
			0 => String::new(),
			_ => format!(" inside layer {}", shown(&item.declares[0].path[..outer])),
		};
		format!(" (bundled into {}{inside})", files[0].path)
	};
	format!(
		"{}: @layer {}; does not set this order: the layers {} in the order {}, because {}{bundle}",
		files[item.file].path,
		written.join(", "),
		if unsure { "can be" } else { "are" },
		ordered.join(", "),
		causes.join(" and ")
	)
}

/// The name of a layer for a message: an anonymous one has none.
fn shown(path: &[String]) -> String {
	path.iter()
		.map(|name| {
			if name.starts_with('\0') {
				"(anonymous)"
			} else {
				name.as_str()
			}
		})
		.collect::<Vec<_>>()
		.join(".")
}

/// Where a layer is first declared under each condition (by [`wrappers_key`]):
/// the statement of the header, and which of its names.
type Firsts<'a> = BTreeMap<&'a str, (usize, usize)>;

/// The first of `found` that is declared where the conditions of `own` and of
/// `other` hold.
fn first_under(found: &Firsts<'_>, own: &str, other: Option<&str>) -> Option<(usize, usize)> {
	std::iter::once("")
		.chain(with_outer_conditions(own))
		.chain(other.into_iter().flat_map(with_outer_conditions))
		.filter_map(|wrappers| found.get(wrappers))
		.min()
		.copied()
}

/// The key of the conditions and of each set of them they are nested in: the
/// keys `outer` for which `nests_in(wrappers, outer)` holds.
fn with_outer_conditions(wrappers: &str) -> impl Iterator<Item = &str> {
	wrappers
		.match_indices(';')
		.map(|(at, _)| &wrappers[..at])
		.chain(std::iter::once(wrappers))
}

/// Whether the conditions `inner` holds under include all of `outer`'s: the
/// keys of [`wrappers_key`] list the conditions outermost first, so `outer`
/// is the first parts of `inner`.
fn nests_in(inner: &str, outer: &str) -> bool {
	inner == outer
		|| inner
			.strip_prefix(outer)
			.is_some_and(|rest| rest.starts_with(';'))
}

/// The statement a remote import is written as: as written in the source, or,
/// under conditions, with them. Two imports with the same statement are one.
fn import_statement(item: &Header) -> String {
	if item.chain.is_empty() {
		item.text.clone()
	} else {
		format!("@import {};", import_params(&item.uri, &item.chain))
	}
}

/// Gives a name to the anonymous layers that need one: those that a statement
/// of the header is about, because it has to declare the layer in front of
/// another one, or because a remote import goes into the layer that something
/// else is in too. Each block and each import without a name makes a layer of
/// its own, so only a name says that two of them are one layer.
///
/// Two bundles may be loaded in one page, where a name that both have is one
/// layer. The names have a hash of the sources in them for that.
fn name_anonymous_layers(files: &[BundledFile], header: &mut [Header], body: &mut [Chunk]) {
	let mut stated: BTreeMap<usize, usize> = BTreeMap::new();
	for item in header.iter() {
		let numbers: BTreeSet<usize> = item
			.declares
			.iter()
			.flat_map(|d| &d.path)
			.filter_map(|segment| anonymous_number(segment))
			.collect();
		for number in numbers {
			*stated.entry(number).or_default() += 1;
		}
	}
	let in_body: BTreeSet<usize> = body
		.iter()
		.filter(|c| !is_blank(files, c))
		.flat_map(|c| {
			let layers = c.chain.iter().map(|condition| condition.anonymous);
			layers.chain(c.blocks.iter().map(|&(_, number)| number))
		})
		.collect();
	stated.retain(|number, statements| *statements > 1 || in_body.contains(number));
	if stated.is_empty() {
		return;
	}
	let mut sources = Vec::new();
	for file in files {
		sources.extend_from_slice(file.text.as_bytes());
		sources.push(0);
	}
	let hash = kd_hash::to_hex(&kd_hash::sha256(&sources));
	let names: BTreeMap<usize, String> = stated
		.into_keys()
		.enumerate()
		.map(|(i, number)| {
			let name = format!("kamado-anonymous-{}-{}", &hash[..8], i + 1);
			(number, name)
		})
		.collect();
	let name_chain = |chain: &mut Chain| {
		for condition in chain {
			if let Some(name) = names.get(&condition.anonymous) {
				condition.layer = Some(name.clone());
			}
		}
	};
	for item in header {
		name_chain(&mut item.chain);
		if item.kind == Kind::Declare {
			item.text = declaration(&item.declares[0].path, |number| names.get(&number));
		}
	}
	for chunk in body {
		name_chain(&mut chunk.chain);
		chunk.names = chunk
			.blocks
			.iter()
			.filter_map(|(at, number)| Some((*at, names.get(number)?.clone())))
			.collect();
	}
}

/// A statement that stays in the body as a declaration of each layer it names,
/// which `keep_declarations` keeps where the header needs it; another item as it
/// is.
fn declarations_of(item: Header) -> Vec<Header> {
	if !item.in_body {
		return vec![item];
	}
	item.declares
		.iter()
		.map(|d| Header {
			kind: Kind::Declare,
			text: declaration(&d.path, |_| None),
			declares: vec![d.clone()],
			chain: without_layers(&item.chain),
			uri: String::new(),
			in_body: false,
			..item
		})
		.collect()
}

/// `@layer a.b;` for a layer path, with the name of each anonymous layer in it.
fn declaration<'a>(path: &'a [String], name_of: impl Fn(usize) -> Option<&'a String>) -> String {
	let names: Vec<&str> = path
		.iter()
		.map(|segment| {
			anonymous_number(segment)
				.and_then(&name_of)
				.unwrap_or(segment)
				.as_str()
		})
		.collect();
	format!("@layer {};", names.join("."))
}

/// Writes the header, one statement per line.
fn write_header(out: &mut Out, items: &[Header]) {
	let last = items.iter().rposition(|h| h.kind == Kind::Import);
	// The imports written so far: cssnano drops an import that is the same as an
	// earlier one, and a browser loads the sheet once anyway.
	let mut written: BTreeSet<String> = BTreeSet::new();
	for (i, item) in items.iter().enumerate() {
		if item.kind == Kind::Import {
			let statement = import_statement(item);
			if !written.insert(statement.clone()) {
				continue;
			}
			if item.chain.is_empty() {
				out.copy(item.file, item.src, &item.text);
			} else {
				out.add(&statement);
			}
			out.add("\n");
			continue;
		}
		// A statement between imports would end the imports of the browser, so
		// it is written as an import of a `data:` stylesheet, and so is one
		// with conditions in front of the last import (the conditions go on
		// the import). Such an import is one that a statement can be behind too.
		let before_last = last.is_some_and(|l| i < l);
		if before_last && !(written.is_empty() && item.chain.is_empty()) {
			let sheet = item.text.trim_end_matches(';');
			let data = format!("'data:text/css;base64,{}'", base64(sheet.as_bytes()));
			let statement = format!("@import {};", import_params(&data, &item.chain));
			// The layers are declared where the first of two is. The minifier keeps
			// the last of them, as cssnano does.
			if written.insert(statement.clone()) {
				out.add(&statement);
				out.add("\n");
			}
		} else if item.chain.is_empty() {
			if item.kind == Kind::Layer {
				out.copy(item.file, item.src, &item.text);
			} else {
				out.add(&item.text);
			}
			out.add("\n");
		} else {
			let (prefix, closers) = wrappers(&item.chain);
			out.add(&prefix);
			if item.kind == Kind::Layer {
				out.copy(item.file, item.src, &item.text);
			} else {
				out.add(&item.text);
			}
			out.add("\n");
			out.add(&closers);
		}
	}
}

/// What follows `@import` for a sheet under `chain`. One condition is written
/// after the URL. For more, an import is the content of a `data:` stylesheet
/// that the next one imports, and so on.
///
/// The order only matters for the layers: the sheet is in the layer `a.b` when
/// the import with `layer(b)` is the content of the sheet that the import with
/// `layer(a)` loads. postcss-import writes it the other way round, which is
/// `b.a`, and the layers are declared in that order. A condition around the
/// import that names a layer has to be on the outside too: inside, the layer
/// would be declared where the condition does not hold. Otherwise the order
/// does not change what a browser does, and the order of postcss-import is
/// kept, to write what v2 wrote.
fn import_params(uri: &str, chain: &Chain) -> String {
	let Some((first, rest)) = chain.split_first() else {
		return uri.to_owned();
	};
	let mut params;
	if rest.iter().all(|c| c.layer.is_none()) {
		params = format!("{uri} {}", first.prelude());
		for condition in rest {
			params = nested(&params, condition);
		}
	} else {
		let (innermost, outer) = chain.split_last().expect("the chain is not empty");
		params = format!("{uri} {}", innermost.prelude());
		for condition in outer.iter().rev() {
			params = nested(&params, condition);
		}
	}
	params
}

/// The import `params` as the content of a `data:` stylesheet that is imported
/// under `condition`.
fn nested(params: &str, condition: &Condition) -> String {
	format!(
		"'data:text/css;base64,{}' {}",
		base64(format!("@import {params}").as_bytes()),
		condition.prelude()
	)
}

/// The at-rules that open for `chain`, outermost first (per import: `@media`,
/// `@supports`, `@layer`, the nesting postcss-import writes: a media condition
/// that is false must also hide the layer), and the `}` lines that close them.
fn wrappers(chain: &[Condition]) -> (String, String) {
	let mut prefix = String::new();
	let mut count = 0;
	for condition in chain {
		if let Some(media) = &condition.media {
			prefix.push_str(&format!("@media {media} {{\n"));
			count += 1;
		}
		if let Some(supports) = &condition.supports {
			// `supports(display: grid)` names a condition; the at-rule needs it in
			// parentheses (`supports(not (x))` becomes `(not (x))`).
			prefix.push_str(&format!("@supports ({supports}) {{\n"));
			count += 1;
		}
		match condition.layer.as_deref() {
			Some("") => {
				prefix.push_str("@layer {\n");
				count += 1;
			}
			Some(layer) => {
				prefix.push_str(&format!("@layer {layer} {{\n"));
				count += 1;
			}
			None => {}
		}
	}
	(prefix, "}\n".repeat(count))
}

/// Writes the body: the runs of a list whose first `open` conditions the text
/// is inside of already (none for the whole body).
///
/// Everything an import brings into an anonymous layer is written in one block,
/// with the imports of the file inside it: split in two, it would be two
/// layers. The runs of one file that follow each other (what was between them
/// has moved to the header or been left out) stay in one block under their
/// conditions.
fn write_body(out: &mut Out, files: &[BundledFile], body: &[Chunk], open: usize) {
	let mut i = 0;
	while i < body.len() {
		let first = &body[i];
		let count =
			|same: &dyn Fn(&Chunk) -> bool| body[i..].iter().take_while(|c| same(c)).count();
		if let Some(at) = first.chain[open..].iter().position(|c| c.anonymous > 0) {
			let inside = open + at + 1;
			// The number of the layer is only in the chains of the import that
			// makes it, so the conditions in front of it are the same too.
			let layer = first.chain[inside - 1].anonymous;
			let end = i + count(&|c| {
				c.chain
					.get(inside - 1)
					.is_some_and(|c| c.anonymous == layer)
			});
			write_anonymous_layer(out, files, &body[i..end], open, inside);
			i = end;
			continue;
		}
		let runs = if first.chain.len() == open || first.declares {
			1
		} else {
			count(&|c| c.file == first.file && c.chain == first.chain && !c.declares)
		};
		if first.declares {
			write_declaration(out, &first.chain[open..]);
		} else if runs == 1 {
			write_chunk(out, files, first, open);
		} else {
			write_joined_runs(out, files, &body[i..i + runs], open);
		}
		i += runs;
	}
}

/// Writes the block of an anonymous layer: `runs` are all that is in it, and
/// its condition is the last of the first `inside` ones. Without a run that has
/// text, the layer has no effect and is left out.
fn write_anonymous_layer(
	out: &mut Out,
	files: &[BundledFile],
	runs: &[Chunk],
	open: usize,
	inside: usize,
) {
	if runs.iter().all(|c| is_blank(files, c)) {
		return;
	}
	let (prefix, closers) = wrappers(&runs[0].chain[open..inside]);
	out.add(&prefix);
	write_body(out, files, runs, inside);
	out.add(&closers);
}

/// Writes `@layer name;` for the layer of the last condition, inside the
/// others.
fn write_declaration(out: &mut Out, chain: &[Condition]) {
	let Some((last, outer)) = chain.split_last() else {
		return;
	};
	let mut conditions = outer.to_vec();
	conditions.push(Condition {
		layer: None,
		..last.clone()
	});
	let (prefix, closers) = wrappers(&conditions);
	out.add(&prefix);
	out.add(&format!(
		"@layer {};\n",
		last.layer.as_deref().unwrap_or_default()
	));
	out.add(&closers);
}

/// Writes runs of one file under the same conditions inside one set of
/// at-rules; the last run loses its trailing white space.
fn write_joined_runs(out: &mut Out, files: &[BundledFile], runs: &[Chunk], open: usize) {
	if runs.iter().all(|c| is_blank(files, c)) {
		return;
	}
	let (prefix, closers) = wrappers(&runs[0].chain[open..]);
	out.add(&prefix);
	for (n, run) in runs.iter().enumerate() {
		let text = &files[run.file].text[run.from..run.to];
		let text = if n + 1 == runs.len() {
			text.trim_end()
		} else {
			text
		};
		copy_run(out, run, text);
	}
	out.add("\n");
	out.add(&closers);
}

/// Copies `text`, the run or the start of it, with the names of its anonymous
/// blocks.
fn copy_run(out: &mut Out, run: &Chunk, text: &str) {
	let mut from = 0;
	for (at, name) in &run.names {
		let at = at - run.from;
		out.copy(run.file, run.from + from, &text[from..at]);
		out.add(" ");
		out.add(name);
		from = at;
	}
	out.copy(run.file, run.from + from, &text[from..]);
}

/// Writes a run of a file: as it is when it is not under a condition that is
/// not open yet, else inside the at-rules of the conditions. An imported file
/// loses its trailing white space and ends with a line break.
fn write_chunk(out: &mut Out, files: &[BundledFile], chunk: &Chunk, open: usize) {
	let text = &files[chunk.file].text[chunk.from..chunk.to];
	let plain = chunk.chain.len() == open && !chunk.last_of_file;
	if text.trim().is_empty() {
		if plain {
			out.copy(chunk.file, chunk.from, text);
		}
		return;
	}
	if plain {
		copy_run(out, chunk, text);
		return;
	}
	let (prefix, closers) = wrappers(&chunk.chain[open..]);
	out.add(&prefix);
	copy_run(out, chunk, text.trim_end());
	out.add("\n");
	out.add(&closers);
}

/// Standard base64, padded.
fn base64(bytes: &[u8]) -> String {
	const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
	let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
	for group in bytes.chunks(3) {
		let n = (u32::from(group[0]) << 16)
			| (u32::from(group.get(1).copied().unwrap_or(0)) << 8)
			| u32::from(group.get(2).copied().unwrap_or(0));
		out.push(char::from(TABLE[(n >> 18) as usize & 63]));
		out.push(char::from(TABLE[(n >> 12) as usize & 63]));
		out.push(if group.len() > 1 {
			char::from(TABLE[(n >> 6) as usize & 63])
		} else {
			'='
		});
		out.push(if group.len() > 2 {
			char::from(TABLE[n as usize & 63])
		} else {
			'='
		});
	}
	out
}

/// The range of a leading `@charset` rule with the white space after it.
fn charset_range(text: &str) -> Option<(usize, usize)> {
	let head = text.trim_start();
	// Bytes, not a string slice: the eighth byte may be inside a character.
	if !head
		.as_bytes()
		.get(..8)
		.is_some_and(|b| b.eq_ignore_ascii_case(b"@charset"))
	{
		return None;
	}
	let end = head.find(';')?;
	let from = text.len() - head.len();
	let after = &head[end + 1..];
	Some((from, text.len() - after.trim_start().len()))
}

fn is_remote(uri: &str) -> bool {
	let lower = uri.trim_start().to_ascii_lowercase();
	lower.starts_with("http://")
		|| lower.starts_with("https://")
		|| lower.starts_with("//")
		|| lower.starts_with("data:")
}

fn resolve(ctx: &mut Context<'_>, importer: &str, uri: &str) -> Result<String, String> {
	for (prefix, target) in ctx.alias {
		if let Some(rest) = uri
			.strip_prefix(prefix.as_str())
			.and_then(|r| r.strip_prefix('/'))
		{
			let candidate = kd_site::path::join(target, rest);
			return probe_file(ctx, &candidate).ok_or_else(|| {
				format!(
					"{importer}: cannot resolve @import \"{uri}\" (alias {prefix:?} -> {candidate})"
				)
			});
		}
	}
	let base = kd_site::path::dirname(importer);
	let relative = kd_site::path::join(&base, uri);
	if let Some(found) = probe_file(ctx, &relative) {
		return Ok(found);
	}
	// Packages: `node_modules` of this directory and of every parent.
	let mut dir = base;
	loop {
		let candidate =
			kd_site::path::join(&format!("{}/node_modules", dir.trim_end_matches('/')), uri);
		if let Some(found) = probe_package(ctx, &candidate) {
			return Ok(found);
		}
		let parent = kd_site::path::dirname(&dir);
		if parent == dir || parent.is_empty() {
			break;
		}
		dir = parent;
	}
	Err(format!("{importer}: cannot resolve @import \"{uri}\""))
}

fn is_file(path: &str) -> bool {
	fs::metadata(path).is_ok_and(|m| m.is_file())
}

fn is_dir(path: &str) -> bool {
	fs::metadata(path).is_ok_and(|m| m.is_dir())
}

/// A file as written or with `.css` appended. A probe that fails is recorded
/// as a missing dependency.
fn probe_file(ctx: &mut Context<'_>, path: &str) -> Option<String> {
	for candidate in [path.to_owned(), format!("{path}.css")] {
		if is_file(&candidate) {
			return Some(candidate);
		}
		ctx.deps.insert(candidate, Dep::missing());
	}
	None
}

/// A file, or a package directory: `style`, a `.css` `main`, else
/// `index.css`.
fn probe_package(ctx: &mut Context<'_>, path: &str) -> Option<String> {
	if let Some(found) = probe_file(ctx, path) {
		return Some(found);
	}
	if !is_dir(path) {
		return None;
	}
	let manifest = format!("{path}/package.json");
	let mut entry = None;
	if let Ok((bytes, dep)) = kd_build::read_with_fingerprint(&manifest) {
		ctx.deps.insert(manifest.clone(), dep);
		if let Ok(value) = kd_jsonc::parse(&String::from_utf8_lossy(&bytes)) {
			let field = |name: &str| value.get(name).and_then(|v| v.as_str()).map(str::to_owned);
			entry = field("style").or_else(|| field("main").filter(|m| m.ends_with(".css")));
		}
	} else {
		ctx.deps.insert(manifest, Dep::missing());
	}
	let main = kd_site::path::join(path, entry.as_deref().unwrap_or("index.css"));
	probe_file(ctx, &main)
}

/// The imports of the preamble of a stylesheet and the byte ranges of its `@layer` statements.
fn scan_preamble(text: &str) -> (Vec<Import>, Vec<(usize, usize)>) {
	let bytes = text.as_bytes();
	let mut imports = Vec::new();
	let mut layers = Vec::new();
	let mut i = 0;
	while i < bytes.len() {
		match bytes[i] {
			b' ' | b'\t' | b'\n' | b'\r' | 0x0C => i += 1,
			b'/' if bytes.get(i + 1) == Some(&b'*') => {
				i = text[i + 2..]
					.find("*/")
					.map_or(bytes.len(), |p| i + 2 + p + 2);
			}
			b'<' if text[i..].starts_with("<!--") => i += 4,
			b'-' if text[i..].starts_with("-->") => i += 3,
			b'@' => {
				let name_end = text[i + 1..]
					.find(|c: char| !(c.is_ascii_alphanumeric() || c == '-' || c == '_'))
					.map_or(bytes.len(), |p| i + 1 + p);
				let name = text[i + 1..name_end].to_ascii_lowercase();
				let Some((prelude_end, terminator)) = find_statement_end(text, name_end) else {
					break;
				};
				match (name.as_str(), terminator) {
					("charset", b';') => i = prelude_end + 1,
					("layer", b';') => {
						layers.push((i, prelude_end + 1));
						i = prelude_end + 1;
					}
					("import", b';') => {
						if let Some(import) =
							parse_import(i, prelude_end + 1, &text[name_end..prelude_end])
						{
							imports.push(import);
						}
						i = prelude_end + 1;
					}
					_ => break,
				}
			}
			_ => break,
		}
	}
	(imports, layers)
}

/// The `;` or `{` that ends the prelude starting at `from`, outside strings,
/// comments and brackets.
fn find_statement_end(text: &str, from: usize) -> Option<(usize, u8)> {
	let bytes = text.as_bytes();
	let mut i = from;
	let mut depth = 0usize;
	while i < bytes.len() {
		match bytes[i] {
			b'"' | b'\'' => i = string_end(bytes, i),
			b'/' if bytes.get(i + 1) == Some(&b'*') => i = comment_end(text, i),
			b'(' if opens_a_bare_url(text, i) => i = bare_url_end(bytes, i),
			b'(' | b'[' => {
				depth += 1;
				i += 1;
			}
			b')' | b']' => {
				depth = depth.saturating_sub(1);
				i += 1;
			}
			b';' if depth == 0 => return Some((i, b';')),
			b'{' if depth == 0 => return Some((i, b'{')),
			_ => i += 1,
		}
	}
	None
}

/// `url("x") layer(a) supports(display: grid) screen and (min-width: 1px)`.
fn parse_import(start: usize, end: usize, params: &str) -> Option<Import> {
	// A comment separates what is on its two sides, and is no part of it.
	let params = replace_comments(params, " ");
	let params = params.trim();
	let (uri, rest) = take_uri(params)?;
	let full_uri = params[..params.len() - rest.len()].trim().to_owned();
	let mut rest = rest.trim_start();
	let mut layer = None;
	let mut supports = None;
	loop {
		let lower = rest.to_ascii_lowercase();
		if layer.is_none() && supports.is_none() && is_keyword(&lower, "layer") {
			if lower[5..].starts_with('(') {
				let (inner, after) = take_parens(&rest[5..])?;
				layer = Some(trim_ident(inner).to_owned());
				rest = after.trim_start();
			} else {
				layer = Some(String::new());
				rest = rest[5..].trim_start();
			}
		} else if supports.is_none() && lower.starts_with("supports(") {
			let (inner, after) = take_parens(&rest[8..])?;
			supports = Some(inner.trim().to_owned());
			rest = after.trim_start();
		} else {
			break;
		}
	}
	let media = (!rest.is_empty()).then(|| rest.to_owned());
	Some(Import {
		start,
		end,
		uri,
		full_uri,
		layer,
		supports,
		media,
	})
}

fn is_keyword(lower: &str, word: &str) -> bool {
	lower.starts_with(word)
		&& lower[word.len()..]
			.chars()
			.next()
			.is_none_or(|c| !(c.is_ascii_alphanumeric() || c == '-' || c == '_'))
}

/// The inside of `( ... )` at the start of `s` and what follows it.
fn take_parens(s: &str) -> Option<(&str, &str)> {
	let bytes = s.as_bytes();
	if bytes.first() != Some(&b'(') {
		return None;
	}
	let mut depth = 0usize;
	let mut i = 0;
	while i < bytes.len() {
		match bytes[i] {
			b'(' => depth += 1,
			b')' => {
				depth -= 1;
				if depth == 0 {
					return Some((&s[1..i], &s[i + 1..]));
				}
			}
			b'"' | b'\'' => {
				let quote = bytes[i];
				i += 1;
				while i < bytes.len() && bytes[i] != quote {
					i += if bytes[i] == b'\\' { 2 } else { 1 };
				}
			}
			_ => {}
		}
		i += 1;
	}
	None
}

/// A string or `url(...)` at the start of `s`, and what follows it.
fn take_uri(s: &str) -> Option<(String, &str)> {
	let lower = s.to_ascii_lowercase();
	if lower.starts_with("url(") {
		let (inner, after) = take_parens(&s[3..])?;
		let inner = inner.trim();
		let uri = if inner.starts_with(['"', '\'']) {
			take_string(inner)?.0
		} else {
			inner.to_owned()
		};
		return Some((uri, after));
	}
	if s.starts_with(['"', '\'']) {
		return take_string(s);
	}
	None
}

/// A quoted string at the start of `s` (escapes resolved) and what follows.
fn take_string(s: &str) -> Option<(String, &str)> {
	let quote = s.chars().next()?;
	let mut out = String::new();
	let mut chars = s[1..].char_indices();
	while let Some((i, c)) = chars.next() {
		if c == quote {
			return Some((out, &s[1 + i + 1..]));
		}
		if c == '\\' {
			if let Some((_, escaped)) = chars.next() {
				out.push(escaped);
			}
		} else {
			out.push(c);
		}
	}
	None
}

#[cfg(test)]
mod tests {
	use super::*;

	struct Dir(String);

	impl Dir {
		fn new(name: &str) -> Dir {
			let root = format!(
				"{}/kd_import_{name}_{}",
				std::env::temp_dir().display(),
				std::process::id()
			)
			.replace("//", "/");
			let _ = fs::remove_dir_all(&root);
			fs::create_dir_all(&root).unwrap();
			Dir(root)
		}

		fn write(&self, rel: &str, text: &str) -> String {
			let path = format!("{}/{rel}", self.0);
			fs::create_dir_all(std::path::Path::new(&path).parent().unwrap()).unwrap();
			fs::write(&path, text).unwrap();
			path
		}
	}

	impl Drop for Dir {
		fn drop(&mut self) {
			let _ = fs::remove_dir_all(&self.0);
		}
	}

	fn css(dir: &Dir, entry: &str, alias: &[(String, String)]) -> String {
		bundle(&format!("{}/{entry}", dir.0), alias).unwrap().css
	}

	#[test]
	fn the_preamble_is_scanned_up_to_the_first_rule() {
		let text = "@charset \"utf-8\";\n/* c */ @import 'a.css';\n@layer x, y;\n@import url(b.css) screen;\na { color: red }\n@import 'late.css';";
		let uris: Vec<(String, Option<String>)> = scan_preamble(text)
			.0
			.into_iter()
			.map(|i| (i.uri, i.media))
			.collect();
		assert_eq!(
			uris,
			[
				("a.css".to_owned(), None),
				("b.css".to_owned(), Some("screen".to_owned()))
			]
		);
	}

	#[test]
	fn the_forms_of_an_import_are_parsed() {
		let parsed = |params: &str| parse_import(0, 0, params).unwrap();
		let a = parsed(
			" url( \"x y.css\" ) layer(base) supports(display: grid) screen and (min-width: 1px)",
		);
		assert_eq!(a.uri, "x y.css");
		assert_eq!(a.layer.as_deref(), Some("base"));
		assert_eq!(a.supports.as_deref(), Some("display: grid"));
		assert_eq!(a.media.as_deref(), Some("screen and (min-width: 1px)"));
		let b = parsed("'a.css' layer");
		assert_eq!((b.layer.as_deref(), b.media), (Some(""), None));
		let c = parsed("url(plain.css)");
		assert_eq!(c.uri, "plain.css");
		assert!(parse_import(0, 0, "not-a-uri").is_none());
	}

	#[test]
	fn the_comments_of_an_import_are_not_part_of_it() {
		let parsed = |params: &str| parse_import(0, 0, params).unwrap();
		let a = parsed(" /* 1 */ 'a.css' /* 2 */ layer(low) /* 3 */");
		assert_eq!(
			(a.uri.as_str(), a.layer.as_deref(), a.media.as_deref()),
			("a.css", Some("low"), None)
		);
		let b = parsed("url(a.css)/* 4 */supports(display: grid)/* 5 */screen/* 6 */and (color)");
		assert_eq!(
			(b.supports.as_deref(), b.media.as_deref()),
			(Some("display: grid"), Some("screen and (color)"))
		);
		// In a string or in a `url()` without quotes, `/*` is part of the address.
		assert_eq!(parsed("'a/*b*/.css'").uri, "a/*b*/.css");
		assert_eq!(parsed("URL( a/*b*/.css )").uri, "a/*b*/.css");
		assert_eq!(parsed("url(\"a/*b*/.css\" /* 7 */)").uri, "a/*b*/.css");
	}

	#[test]
	fn an_import_with_comments_is_inlined_like_one_without() {
		let dir = Dir::new("import-comments");
		dir.write("a.css", "a{b:c}\n");
		let plain = dir.write("plain.css", "@import 'a.css' layer(low);\n");
		let commented = dir.write(
			"commented.css",
			"@import /* 1 */ 'a.css' /* 2 */ layer(low) /* 3 */;\n",
		);
		let plain = bundle(&plain, &[]).unwrap();
		let commented = bundle(&commented, &[]).unwrap();
		assert_eq!(commented.css, plain.css);
		assert_eq!(commented.warnings, plain.warnings);

		dir.write("r.css", "@import url(https://example.com/x.css);\n");
		dir.write(
			"rc.css",
			"@import url(https://example.com/x.css) /* 4 */;\n",
		);
		let plain = dir.write("layered.css", "@import 'r.css' layer(a);\n");
		let commented = dir.write("layered-commented.css", "@import 'rc.css' layer(a);\n");
		assert_eq!(
			bundle(&commented, &[]).unwrap().css,
			bundle(&plain, &[]).unwrap().css
		);
	}

	#[test]
	fn a_layer_statement_that_a_browser_drops_declares_nothing() {
		let dir = Dir::new("declare-invalid");
		dir.write("a.css", "a{b:c}\n");
		// `x y` is not a name, so the first statement does not declare `low`.
		let entry = dir.write(
			"main.css",
			"@import 'a.css' layer(low);\n@layer low, x y;\n@layer high;\n",
		);
		let css = bundle(&entry, &[]).unwrap().css;
		assert!(
			css.starts_with("@layer low;\n@layer low, x y;\n@layer high;\n"),
			"{css}"
		);
	}

	#[test]
	fn a_name_with_an_escape_in_it_declares_its_layer() {
		let dir = Dir::new("declare-escapes");
		dir.write("a.css", "a{b:c}\n");
		let entry = dir.write(
			"main.css",
			"@import 'a.css' layer(low);\n@layer tw\\:x, low;\n",
		);
		let bundled = bundle(&entry, &[]).unwrap();
		assert!(
			bundled
				.css
				.starts_with("@layer low;\n@layer tw\\:x, low;\n"),
			"{}",
			bundled.css
		);
		assert_eq!(
			bundled.warnings,
			[format!(
				"{0}/main.css: @layer tw\\:x, low; does not set this order: the layers are in the order low, tw\\:x, because @import 'a.css' layer(low); ({0}/main.css) declares low first",
				dir.0
			)]
		);

		// An escaped `.` is part of the name, in `layer()` too.
		let dotted = warnings_of(
			"escaped-dot",
			&[(
				"main.css",
				"@import 'a.css' layer(sm\\.x);\n@layer low, sm\\.x;\n",
			)],
		);
		assert_eq!(
			dotted,
			[
				"main.css: @layer low, sm\\.x; does not set this order: the layers are in the order sm\\.x, low, because @import 'a.css' layer(sm\\.x); (main.css) declares sm\\.x first"
			]
		);

		let body = warnings_of(
			"escaped-body",
			&[
				("main.css", "@import 'a.css';\n@layer low, tw\\:x;\n"),
				("a.css", "@layer tw\\:x { a{b:c} }\n"),
			],
		);
		assert_eq!(
			body,
			[
				"main.css: @layer low, tw\\:x; does not set this order: the layers are in the order tw\\:x, low, because @import 'a.css'; (main.css) declares tw\\:x first"
			]
		);
	}

	#[test]
	fn slash_star_in_an_address_without_quotes_does_not_start_a_comment() {
		let dir = Dir::new("url-slash-star");
		dir.write("a.css", "a{b:c}\n");
		let entry = dir.write(
			"main.css",
			"@import url(https://example.com/*.css);\n@import 'a.css';\n",
		);
		let bundled = bundle(&entry, &[]).unwrap();
		assert!(bundled.css.contains("a{b:c}"), "{}", bundled.css);
		assert!(!bundled.css.contains("a.css"), "{}", bundled.css);

		// Nor in a rule: the layer block behind it is read.
		let found = warnings_of(
			"url-slash-star-body",
			&[
				("main.css", "@import 'a.css';\n@layer w, z;\n"),
				("a.css", "a{background:url(x/*.png)}\n@layer z { a{b:c} }\n"),
			],
		);
		assert_eq!(
			found,
			[
				"main.css: @layer w, z; does not set this order: the layers are in the order z, w, because @import 'a.css'; (main.css) declares z first"
			]
		);
	}

	#[test]
	fn imports_are_inlined_in_place_with_their_conditions() {
		let dir = Dir::new("inline");
		dir.write("lib/a.css", "a { color: red }\n");
		dir.write("lib/b.css", "b { color: blue }\n");
		dir.write(
			"main.css",
			"@import 'lib/a.css';\n@import url(\"lib/b.css\") layer(x) supports(display: grid) screen;\nmain { color: green }\n",
		);
		assert_eq!(
			css(&dir, "main.css", &[]),
			"a { color: red }\n\n@media screen {\n@supports (display: grid) {\n@layer x {\nb { color: blue }\n}\n}\n}\n\nmain { color: green }\n"
		);
	}

	#[test]
	fn nested_imports_resolve_against_the_importing_file() {
		let dir = Dir::new("nested");
		dir.write("css/base/reset.css", "reset{}\n");
		dir.write("css/base/index.css", "@import './reset.css';\nbase{}\n");
		dir.write("css/main.css", "@import 'base/index.css';\nmain{}\n");
		assert_eq!(
			css(&dir, "css/main.css", &[]),
			"reset{}\n\nbase{}\n\nmain{}\n"
		);
	}

	#[test]
	fn an_alias_replaces_its_prefix_and_a_missing_extension_is_added() {
		let dir = Dir::new("alias");
		dir.write("styles/parts/card.css", "card{}\n");
		dir.write("pages/x.css", "@import '@/parts/card';\nx{}\n");
		let alias = [("@".to_owned(), format!("{}/styles", dir.0))];
		assert_eq!(css(&dir, "pages/x.css", &alias), "card{}\n\nx{}\n");
	}

	#[test]
	fn packages_resolve_through_style_main_or_index_and_nearer_ones_win() {
		let dir = Dir::new("packages");
		dir.write(
			"node_modules/with-style/package.json",
			r#"{ "style": "dist/s.css", "main": "x.js" }"#,
		);
		dir.write("node_modules/with-style/dist/s.css", "style{}\n");
		dir.write(
			"node_modules/with-main/package.json",
			r#"{ "main": "m.css" }"#,
		);
		dir.write("node_modules/with-main/m.css", "main-field{}\n");
		dir.write("node_modules/plain/index.css", "index{}\n");
		dir.write("node_modules/@scope/pkg/file.css", "scoped{}\n");
		dir.write("app/node_modules/plain/index.css", "nearer{}\n");
		dir.write(
			"app/main.css",
			"@import 'with-style';\n@import 'with-main';\n@import 'plain';\n@import '@scope/pkg/file.css';\n",
		);
		assert_eq!(
			css(&dir, "app/main.css", &[]),
			"style{}\n\nmain-field{}\n\nnearer{}\n\nscoped{}\n\n"
		);
	}

	#[test]
	fn a_file_imported_twice_or_in_a_cycle_is_inlined_once() {
		let dir = Dir::new("dedupe");
		dir.write("a.css", "@import 'b.css';\na{}\n");
		dir.write("b.css", "@import 'a.css';\nb{}\n");
		dir.write(
			"main.css",
			"@import 'a.css';\n@import 'b.css';\n@import 'a.css' print;\nmain{}\n",
		);
		// Behavior change: a file is inlined once per chain of conditions, so the `b` that `a` imports under `print` is inlined under `print` as well
		assert_eq!(
			css(&dir, "main.css", &[]),
			"\nb{}\n\na{}\n\n\n@media print {\n\nb{}\n}\n@media print {\n\na{}\n}\n\nmain{}\n"
		);
		// assert_eq!( // previous
		// 	css(&dir, "main.css", &[]), // previous
		// 	"\nb{}\n\na{}\n\n\n@media print {\n\na{}\n}\n\nmain{}\n" // previous
		// ); // previous
	}

	#[test]
	fn remote_imports_stay_and_an_imported_charset_goes() {
		let dir = Dir::new("remote");
		dir.write("a.css", "@charset \"utf-8\";\na{}\n");
		dir.write(
			"main.css",
			"@charset \"utf-8\";\n@import url(https://example.com/f.css);\n@import 'a.css';\n",
		);
		assert_eq!(
			css(&dir, "main.css", &[]),
			"@charset \"utf-8\";\n@import url(https://example.com/f.css);\na{}\n\n"
		);
	}

	#[test]
	fn a_remote_import_in_the_middle_goes_to_the_top_after_the_charset() {
		let dir = Dir::new("remote-hoist");
		dir.write("x.css", "a{b:c}\n");
		dir.write(
			"main.css",
			"@charset \"utf-8\";\n@import 'x.css';\n@import url(https://example.com/font.css);\nb{}\n",
		);
		assert_eq!(
			css(&dir, "main.css", &[]),
			"@charset \"utf-8\";\n@import url(https://example.com/font.css);\na{b:c}\n\nb{}\n"
		);
		// The map still points every run at the file it came from.
		let bundle = bundle(&format!("{}/main.css", dir.0), &[]).unwrap();
		for seg in &bundle.segments {
			assert_eq!(
				bundle.css[seg.out..seg.out + seg.len],
				bundle.files[seg.file].text[seg.src..seg.src + seg.len]
			);
		}
	}

	#[test]
	fn a_file_that_starts_with_multibyte_text_is_inlined() {
		let dir = Dir::new("multibyte");
		dir.write("a.css", "/* ベース */\n.日本語{color:red}\n");
		dir.write("b.css", ".日本語{color:blue}\n");
		dir.write("main.css", "@import 'a.css';\n@import 'b.css';\n");
		let out = css(&dir, "main.css", &[]);
		assert!(
			out.contains("ベース") && out.contains("color:blue"),
			"{out}"
		);
	}

	#[test]
	fn a_byte_order_mark_is_not_inlined() {
		let dir = Dir::new("bom");
		dir.write("a.css", "\u{feff}a{color:red}\n");
		dir.write("main.css", "\u{feff}@import 'a.css';\nb{}\n");
		assert_eq!(css(&dir, "main.css", &[]), "a{color:red}\n\nb{}\n");
	}

	#[test]
	fn what_was_read_and_what_was_probed_in_vain_are_dependencies() {
		let dir = Dir::new("deps");
		dir.write("pkg/node_modules/lib/index.css", "lib{}\n");
		let entry = dir.write("pkg/main.css", "@import 'lib';\n");
		let bundle = bundle(&entry, &[]).unwrap();
		let keys: Vec<&str> = bundle.deps.keys().map(|k| &k[dir.0.len() + 1..]).collect();
		assert_eq!(
			keys,
			[
				"pkg/lib",
				"pkg/lib.css",
				"pkg/main.css",
				"pkg/node_modules/lib",
				"pkg/node_modules/lib.css",
				"pkg/node_modules/lib/index.css",
				"pkg/node_modules/lib/package.json",
			]
		);
		assert_eq!(bundle.deps[&format!("{}/pkg/lib", dir.0)], Dep::missing());
		assert_ne!(bundle.deps[&entry], Dep::missing());
	}

	#[test]
	fn every_segment_is_a_copy_of_a_run_of_its_file() {
		let dir = Dir::new("segments");
		dir.write(
			"a.css",
			"@charset \"utf-8\";\n/* あ */ a { color : red }\n\n",
		);
		dir.write("b.css", "b { margin : 0 }\n");
		let entry = dir.write(
			"main.css",
			"@import 'a.css' screen;\n@import 'b.css';\n@import url(https://example.com/x.css);\nmain { top : 0 }\n",
		);

		let bundle = bundle(&entry, &[]).unwrap();

		assert_eq!(bundle.files.len(), 3);
		assert_eq!(bundle.files[0].path, entry);
		for seg in &bundle.segments {
			assert_eq!(
				&bundle.css[seg.out..seg.out + seg.len],
				&bundle.files[seg.file].text[seg.src..seg.src + seg.len],
				"{seg:?}"
			);
		}
		// What is in no segment: the at-rule the media condition adds (16 and
		// 2 bytes) and the line break the bundler puts after each imported
		// file (it drops the trailing white space of the file first).
		let covered: usize = bundle.segments.iter().map(|s| s.len).sum();
		// The line break after the hoisted remote import is one more, and the
		// `@charset` of `a.css` (17 bytes and a line break) is put on top.
		assert_eq!(bundle.css.len() - covered, 16 + 2 + 1 + 1 + 1 + 18);
		assert!(bundle.segments.iter().any(|s| s.file == 1));
		assert!(bundle.segments.iter().any(|s| s.file == 2));
	}

	#[test]
	fn a_layer_order_after_the_imports_goes_in_front_of_the_imported_layers() {
		let dir = Dir::new("layer-order");
		dir.write("a.css", "a{b:c}\n");
		dir.write("b.css", "b{b:c}\n");
		dir.write(
			"main.css",
			"@import 'a.css' layer(one);\n@import 'b.css' layer(two);\n@layer two, one;\nx{y:z}\n",
		);
		// Behavior change: `one` is declared before `two`, as the imports do, so `@layer one;` is written in front of the order that names `two` first
		assert_eq!(
			css(&dir, "main.css", &[]),
			"@layer one;\n@layer two, one;\n@layer one {\na{b:c}\n}\n\n@layer two {\nb{b:c}\n}\n\nx{y:z}\n"
		);
		// assert_eq!( // previous
		// 	css(&dir, "main.css", &[]), // previous
		// 	"@layer two, one;\n@layer one {\na{b:c}\n}\n\n@layer two {\nb{b:c}\n}\n\nx{y:z}\n" // previous
		// ); // previous
	}

	/// The warnings of the bundle of `main.css`, whose files are `files`, with
	/// the directory left out of the paths.
	fn warnings_of(name: &str, files: &[(&str, &str)]) -> Vec<String> {
		let dir = Dir::new(name);
		dir.write("a.css", "a{b:c}\n");
		dir.write("b.css", "b{b:c}\n");
		for (file, text) in files {
			dir.write(file, text);
		}
		bundle(&format!("{}/main.css", dir.0), &[])
			.unwrap()
			.warnings
			.iter()
			.map(|warning| warning.replace(&format!("{}/", dir.0), ""))
			.collect()
	}

	#[test]
	fn a_layer_order_that_an_earlier_import_overrides_is_reported() {
		let found = warnings_of(
			"order-overridden",
			&[(
				"main.css",
				"@import 'a.css' layer(low);\n@import 'b.css' layer(high);\n\n@layer high, low;\n",
			)],
		);
		assert_eq!(
			found,
			[
				"main.css: @layer high, low; does not set this order: the layers are in the order low, high, because @import 'a.css' layer(low); (main.css) declares low first"
			]
		);
	}

	#[test]
	fn every_import_that_declared_a_layer_first_is_named_once_in_one_warning() {
		let found = warnings_of(
			"order-two-imports",
			&[(
				"main.css",
				"@import 'a.css' layer(a);\n@import 'b.css' layer(b);\n@layer c, b, a;\n",
			)],
		);
		assert_eq!(
			found,
			[
				"main.css: @layer c, b, a; does not set this order: the layers are in the order a, b, c, because @import 'a.css' layer(a); (main.css) declares a first and @import 'b.css' layer(b); (main.css) declares b first"
			]
		);
		let partly = warnings_of(
			"order-partly",
			&[(
				"main.css",
				"@import 'a.css' layer(one);\n@layer two, one, three;\n",
			)],
		);
		assert_eq!(
			partly,
			[
				"main.css: @layer two, one, three; does not set this order: the layers are in the order one, two, three, because @import 'a.css' layer(one); (main.css) declares one first"
			]
		);
	}

	#[test]
	fn the_order_of_nested_names_is_compared_between_their_siblings() {
		let siblings = warnings_of(
			"order-nested",
			&[(
				"main.css",
				"@import 'a.css' layer(a.x);\n@layer a.y, a.x;\n",
			)],
		);
		assert_eq!(
			siblings,
			[
				"main.css: @layer a.y, a.x; does not set this order: the layers are in the order a.x, a.y, because @import 'a.css' layer(a.x); (main.css) declares a.x first"
			]
		);
		let parents = warnings_of(
			"order-parents",
			&[(
				"main.css",
				"@import 'a.css' layer(a.x);\n@layer b.y, a.x;\n",
			)],
		);
		assert_eq!(
			parents,
			[
				"main.css: @layer b.y, a.x; does not set this order: the layers are in the order a.x, b.y, because @import 'a.css' layer(a.x); (main.css) declares a first"
			]
		);
		// The layers under one parent stay together, whatever the statement puts
		// between them.
		let apart = warnings_of(
			"order-apart",
			&[(
				"main.css",
				"@import 'a.css' layer(q.y);\n@layer p.x, q.y, p.z;\n",
			)],
		);
		assert_eq!(
			apart,
			[
				"main.css: @layer p.x, q.y, p.z; does not set this order: the layers are in the order q.y, p.x, p.z, because @import 'a.css' layer(q.y); (main.css) declares q first"
			]
		);
	}

	#[test]
	fn an_order_in_an_imported_file_names_the_layers_inside_its_import() {
		let found = warnings_of(
			"order-inner",
			&[
				("main.css", "@import 'in.css' layer(y);\n"),
				("in.css", "@import 'a.css' layer(p);\n@layer q, p;\n"),
			],
		);
		assert_eq!(
			found,
			[
				"in.css: @layer q, p; does not set this order: the layers are in the order p, q, because @import 'a.css' layer(p); (in.css) declares p first (bundled into main.css inside layer y)"
			]
		);
	}

	#[test]
	fn a_layer_that_the_body_of_an_imported_file_declared_first_is_reported() {
		let found = warnings_of(
			"order-body",
			&[
				("main.css", "@import 'z.css';\n@layer w, z;\n"),
				("z.css", "@layer z {\na{b:c}\n}\n"),
			],
		);
		assert_eq!(
			found,
			[
				"main.css: @layer w, z; does not set this order: the layers are in the order z, w, because @import 'z.css'; (main.css) declares z first"
			]
		);
		// The import named is the one that brought the block in.
		let nested = warnings_of(
			"order-body-nested",
			&[
				("main.css", "@import 'mid.css';\n@layer w, z;\n"),
				("mid.css", "@import 'z.css';\n"),
				("z.css", "@layer z {\na{b:c}\n}\n"),
			],
		);
		assert_eq!(
			nested,
			[
				"main.css: @layer w, z; does not set this order: the layers are in the order z, w, because @import 'z.css'; (mid.css) declares z first"
			]
		);
	}

	#[test]
	fn a_layer_that_a_remote_import_declared_first_is_reported() {
		let found = warnings_of(
			"order-remote",
			&[(
				"main.css",
				"@import url(https://example.com/x.css) layer(low);\n@layer high, low;\n",
			)],
		);
		assert_eq!(
			found,
			[
				"main.css: @layer high, low; does not set this order: the layers are in the order low, high, because @import url(https://example.com/x.css) layer(low); (main.css) declares low first"
			]
		);
		// A remote import inside a layered import is in that layer.
		let inside = warnings_of(
			"order-remote-inside",
			&[
				(
					"main.css",
					"@import 'r.css' layer(low);\n@layer high, low;\n",
				),
				("r.css", "@import url(https://example.com/x.css);\n"),
			],
		);
		assert_eq!(
			inside,
			[
				"main.css: @layer high, low; does not set this order: the layers are in the order low, high, because @import 'r.css' layer(low); (main.css) declares low first"
			]
		);
	}

	#[test]
	fn the_conditions_decide_whether_the_order_is_or_can_be() {
		let import = warnings_of(
			"order-print",
			&[(
				"main.css",
				"@import 'a.css' layer(low) print;\n@import 'b.css' layer(high);\n@layer high, low;\n",
			)],
		);
		assert_eq!(
			import,
			[
				"main.css: @layer high, low; does not set this order: the layers can be in the order low, high, because @import 'a.css' layer(low) print; (main.css) declares low first"
			]
		);
		let block = warnings_of(
			"order-print-block",
			&[
				("main.css", "@import 'z.css';\n@layer w, z;\n"),
				("z.css", "@media print {\n@layer z {\na{b:c}\n}\n}\n"),
			],
		);
		assert_eq!(
			block,
			[
				"main.css: @layer w, z; does not set this order: the layers can be in the order z, w, because @import 'z.css'; (main.css) declares z first"
			]
		);
		// Under `print`, `high` is declared first and the order holds.
		let held = warnings_of(
			"order-print-earlier",
			&[(
				"main.css",
				"@import 'b.css' layer(high) print;\n@import 'a.css' layer(low);\n@layer high, low;\n",
			)],
		);
		assert_eq!(
			held,
			[
				"main.css: @layer high, low; does not set this order: the layers can be in the order low, high, because @import 'a.css' layer(low); (main.css) declares low first"
			]
		);
		// Under `print`, `low` is still declared first: the condition changes
		// nothing.
		let lost = warnings_of(
			"order-print-both",
			&[(
				"main.css",
				"@import 'a.css' layer(low) print;\n@import 'b.css' layer(high) print;\n@import 'a.css' layer(low);\n@layer high, low;\n",
			)],
		);
		assert_eq!(
			lost,
			[
				"main.css: @layer high, low; does not set this order: the layers are in the order low, high, because @import 'a.css' layer(low); (main.css) declares low first"
			]
		);
		// Under `print`, `b` is declared in front of `c`: the order is another.
		let between = warnings_of(
			"order-print-between",
			&[(
				"main.css",
				"@import 'a.css' layer(a);\n@import 'b.css' layer(b) print;\n@layer c, b, a;\n",
			)],
		);
		assert_eq!(
			between,
			[
				"main.css: @layer c, b, a; does not set this order: the layers can be in the order a, c, b, because @import 'a.css' layer(a); (main.css) declares a first"
			]
		);
		// The statement is under the condition of its file: wherever it applies,
		// the order is overridden.
		let own = warnings_of(
			"order-own-condition",
			&[
				("main.css", "@import 'in.css' screen;\n"),
				("in.css", "@import 'a.css' layer(p);\n@layer q, p;\n"),
			],
		);
		assert_eq!(
			own,
			[
				"in.css: @layer q, p; does not set this order: the layers are in the order p, q, because @import 'a.css' layer(p); (in.css) declares p first (bundled into main.css)"
			]
		);
	}

	#[test]
	fn each_statement_whose_order_is_overridden_is_reported() {
		let found = warnings_of(
			"order-two-files",
			&[
				(
					"main.css",
					"@import 'a.css' layer(low);\n@import 's.css';\n@import 't.css';\n",
				),
				("s.css", "@layer high, low;\n"),
				("t.css", "@layer high, low;\n"),
			],
		);
		assert_eq!(
			found,
			[
				"s.css: @layer high, low; does not set this order: the layers are in the order low, high, because @import 'a.css' layer(low); (main.css) declares low first (bundled into main.css)",
				"t.css: @layer high, low; does not set this order: the layers are in the order low, high, because @import 'a.css' layer(low); (main.css) declares low first (bundled into main.css)"
			]
		);
		// A statement that holds does not answer for one with other names.
		let later = warnings_of(
			"order-after-held",
			&[(
				"main.css",
				"@import 'a.css' layer(low);\n@layer low, high;\n@layer high, low;\n",
			)],
		);
		assert!(later.is_empty(), "{later:?}");
		let other = warnings_of(
			"order-held-other",
			&[(
				"main.css",
				"@import 'a.css' layer(low);\n@layer base, high;\n@layer extra, low;\n",
			)],
		);
		assert_eq!(
			other,
			[
				"main.css: @layer extra, low; does not set this order: the layers are in the order low, extra, because @import 'a.css' layer(low); (main.css) declares low first"
			]
		);
	}

	#[test]
	fn a_remote_sheet_in_front_leaves_the_order_open() {
		let found = warnings_of(
			"order-unsure",
			&[(
				"main.css",
				"@import url(https://example.com/x.css);\n@import 'a.css' layer(low);\n@layer high, low;\n",
			)],
		);
		assert_eq!(
			found,
			[
				"main.css: @layer high, low; does not set this order: the layers can be in the order low, high, because @import 'a.css' layer(low); (main.css) declares low first"
			]
		);
		// A sheet in the layer `w` declares nothing outside it.
		let elsewhere = warnings_of(
			"order-remote-elsewhere",
			&[(
				"main.css",
				"@import url(https://example.com/x.css) layer(w);\n@import 'a.css' layer(low);\n@layer high, low;\n",
			)],
		);
		assert_eq!(
			elsewhere,
			[
				"main.css: @layer high, low; does not set this order: the layers are in the order low, high, because @import 'a.css' layer(low); (main.css) declares low first"
			]
		);
	}

	#[test]
	fn a_layer_order_warning_is_one_line_with_the_names_rebuilt() {
		let found = warnings_of(
			"order-lines",
			&[(
				"main.css",
				"@import url('a.css')\n\tlayer(low);\n@layer high, /* c */\n  low;\n",
			)],
		);
		assert_eq!(
			found,
			[
				"main.css: @layer high, low; does not set this order: the layers are in the order low, high, because @import url('a.css') layer(low); (main.css) declares low first"
			]
		);
	}

	#[test]
	fn one_import_that_declared_two_layers_first_is_named_once() {
		let found = warnings_of(
			"order-one-import",
			&[
				("main.css", "@import 'z.css';\n@layer c, b, a;\n"),
				("z.css", "@layer a { a{b:c} }\n@layer b { b{b:c} }\n"),
			],
		);
		assert_eq!(
			found,
			[
				"main.css: @layer c, b, a; does not set this order: the layers are in the order a, b, c, because @import 'z.css'; (main.css) declares a and b first"
			]
		);
	}

	#[test]
	fn two_spellings_of_a_name_are_one_layer() {
		let escaped = warnings_of(
			"order-spelled",
			&[("main.css", "@import 'a.css' layer(a);\n@layer b, \\61;\n")],
		);
		assert_eq!(
			escaped,
			[
				"main.css: @layer b, a; does not set this order: the layers are in the order a, b, because @import 'a.css' layer(a); (main.css) declares a first"
			]
		);
		// The space that ends a hex escape is not a part of the name.
		let hex = warnings_of(
			"order-spelled-hex",
			&[(
				"main.css",
				"@import 'a.css' layer(\\31 );\n@layer low, \\31 ;\n",
			)],
		);
		assert_eq!(
			hex,
			[
				"main.css: @layer low, \\31 ; does not set this order: the layers are in the order \\31 , low, because @import 'a.css' layer(\\31 ); (main.css) declares \\31  first"
			]
		);
	}

	#[test]
	fn an_identifier_is_written_one_way() {
		for (written, one) in [
			(r"\61", "a"),
			("\\31 x", "\\31 x"),
			(r"\31", "\\31 "),
			(r"\000031 x", "\\31 x"),
			(r"tw\3a x", r"tw\:x"),
			(r"tw\:x", r"tw\:x"),
			("e\\ ", "e\\ "),
			("\\-", "\\-"),
			("-\\31", "-\\31 "),
			("\u{540d}\\524d", "\u{540d}\u{524d}"),
		] {
			assert_eq!(canonical_ident(written), one, "{written}");
		}
		assert_eq!(
			layer_names("\\31\r\nx"),
			Some(vec![vec!["\\31 x".to_owned()]])
		);
		assert_eq!(layer_names("a\\\nb"), None);
		assert_eq!(layer_names(r"a\/*x*/"), None);
		assert_eq!(layer_names(r"\69 nitial"), None);
		assert_eq!(
			layer_names(r"\000031 x"),
			Some(vec![vec!["\\31 x".to_owned()]])
		);
		assert_eq!(layer_parts("a . b"), ["a", "b"]);
		assert_eq!(trim_ident(" e\\ "), "e\\ ");
		assert_eq!(trim_ident("e\\\\ "), "e\\\\");
		assert_eq!(layer_parts(r"a\\.b"), [r"a\\", "b"]);
	}

	#[test]
	fn what_a_url_is_and_what_a_name_orders() {
		// `image-url(` is not `url(`, and `\)` does not end an address.
		for (name, rule) in [
			("order-image-url", "a{b:image-url(/* ) } */ c)}"),
			("order-escaped-paren", "a{background:url(x\\)/*.png)}"),
		] {
			let found = warnings_of(
				name,
				&[
					("main.css", "@import 'r.css';\n@layer w, z;\n"),
					("r.css", &format!("{rule}\n@layer z {{ a{{b:c}} }}\n")),
				],
			);
			assert_eq!(
				found,
				[
					"main.css: @layer w, z; does not set this order: the layers are in the order z, w, because @import 'r.css'; (main.css) declares z first"
				],
				"{name}"
			);
		}
		// A quoted address is a string: what follows the string is read on.
		let dir = Dir::new("url-quoted");
		dir.write("a.css", "a{b:c}\n");
		let entry = dir.write(
			"main.css",
			"@import url(\"https://example.com/a)/*.css\");\n@import 'a.css';\n",
		);
		let css = bundle(&entry, &[]).unwrap().css;
		assert!(css.contains("a{b:c}") && !css.contains("'a.css'"), "{css}");

		for (name, main, message) in [
			(
				"order-repeated",
				"@import 'a.css' layer(low);\n@layer high, low, high;\n",
				"main.css: @layer high, low, high; does not set this order: the layers are in the order low, high, because @import 'a.css' layer(low); (main.css) declares low first",
			),
			(
				"order-deepest",
				"@import 'a.css' layer(a.x);\n@layer b, a.y, a.x;\n",
				"main.css: @layer b, a.y, a.x; does not set this order: the layers are in the order a.x, a.y, b, because @import 'a.css' layer(a.x); (main.css) declares a.x first",
			),
			(
				"order-all-in-front",
				"@import 'a.css' layer(q);\n@import 'b.css' layer(r);\n@import 'a.css' layer(p);\n@layer p, q, r;\n",
				"main.css: @layer p, q, r; does not set this order: the layers are in the order q, r, p, because @import 'a.css' layer(q); (main.css) declares q first and @import 'b.css' layer(r); (main.css) declares r first",
			),
			(
				"order-remote-behind",
				"@import 'a.css' layer(low);\n@import url(https://example.com/x.css);\n@layer high, low;\n",
				"main.css: @layer high, low; does not set this order: the layers are in the order low, high, because @import 'a.css' layer(low); (main.css) declares low first",
			),
		] {
			assert_eq!(
				warnings_of(name, &[("main.css", main)]),
				[message],
				"{name}"
			);
		}
		let outer = warnings_of(
			"order-two-outer",
			&[
				("main.css", "@import 'in.css' layer(y.z);\n"),
				("in.css", "@import 'a.css' layer(p);\n@layer q, p;\n"),
			],
		);
		assert_eq!(
			outer,
			[
				"in.css: @layer q, p; does not set this order: the layers are in the order p, q, because @import 'a.css' layer(p); (in.css) declares p first (bundled into main.css inside layer y.z)"
			]
		);
		// Where the statement applies, `low` is declared first whatever else holds.
		let screen = warnings_of(
			"order-screen",
			&[
				(
					"main.css",
					"@import 'a.css' layer(low) screen;\n@import 'b.css' layer(high) print;\n@import 'in.css' screen;\n",
				),
				("in.css", "@layer high, low;\n"),
			],
		);
		assert_eq!(
			screen,
			[
				"in.css: @layer high, low; does not set this order: the layers are in the order low, high, because @import 'a.css' layer(low) screen; (main.css) declares low first (bundled into main.css)"
			]
		);
	}

	#[test]
	fn an_order_inside_an_anonymous_layer_that_an_import_overrides_is_reported() {
		let found = warnings_of(
			"order-anonymous",
			&[
				("main.css", "@import 'in.css' layer;\n"),
				(
					"in.css",
					"@import 'z.css';\n@import 'a.css' layer(p);\n@layer q, p, z;\n",
				),
				("z.css", "@layer z {\na{b:c}\n}\n"),
			],
		);
		assert_eq!(
			found,
			[
				"in.css: @layer q, p, z; does not set this order: the layers are in the order z, p, q, because @import 'z.css'; (in.css) declares z first and @import 'a.css' layer(p); (in.css) declares p first (bundled into main.css inside layer (anonymous))"
			]
		);
		// In front of the imports, the statement sets the order.
		let in_front = warnings_of(
			"order-anonymous-in-front",
			&[
				("main.css", "@import 'in.css' layer;\n"),
				("in.css", "@layer q, p;\n@import 'a.css' layer(p);\n"),
			],
		);
		assert!(in_front.is_empty(), "{in_front:?}");
	}

	#[test]
	fn a_layer_of_one_name_in_another_anonymous_layer_overrides_no_order() {
		let found = warnings_of(
			"order-anonymous-other",
			&[
				(
					"main.css",
					"@import 'p.css' layer;\n@import 'a.css' layer(p);\n@import 'q.css' layer;\n",
				),
				("p.css", "@import 'a.css' layer(p);\n"),
				("q.css", "@layer q, p;\n"),
			],
		);
		assert!(found.is_empty(), "{found:?}");
		// The layer around the anonymous one is named, and so is the one in it.
		let nested = warnings_of(
			"order-anonymous-nested",
			&[
				("main.css", "@import 'mid.css' layer(y);\n"),
				("mid.css", "@import 'low.css' layer;\n"),
				("low.css", "@import 'in.css' layer(w);\n"),
				("in.css", "@import 'a.css' layer(p);\n@layer q, p;\n"),
			],
		);
		assert_eq!(
			nested,
			[
				"in.css: @layer q, p; does not set this order: the layers are in the order p, q, because @import 'a.css' layer(p); (in.css) declares p first (bundled into main.css inside layer y.(anonymous).w)"
			]
		);
	}

	#[test]
	fn a_condition_under_which_a_statement_declares_a_layer_is_judged_too() {
		// Without `print`, `@layer low;` alone puts `low` first. Under it, the
		// statements would put `high` first, and the import puts `low` first.
		let found = warnings_of(
			"order-condition-statement",
			&[
				(
					"main.css",
					"@import 'a.css' layer(low);\n@import 'h.css' print;\n@layer low;\n@layer high, low;\n",
				),
				("h.css", "@layer high;\n"),
			],
		);
		assert_eq!(
			found,
			[
				"main.css: @layer high, low; does not set this order: the layers are in the order low, high, because @import 'a.css' layer(low); (main.css) declares low first"
			]
		);
	}

	#[test]
	fn an_order_that_no_hoisted_statement_names_is_not_reported() {
		let cases: [(&str, &[(&str, &str)]); 12] = [
			(
				"the order written in two statements",
				&[(
					"main.css",
					"@import 'a.css' layer(low);\n@layer high;\n@layer low;\n",
				)],
			),
			(
				"a statement against a statement",
				&[(
					"main.css",
					"@layer a, b;\n@import 'a.css' layer(a);\n@layer b, a;\n",
				)],
			),
			(
				"the statement of an imported file first",
				&[
					("main.css", "@import 'l.css';\n@layer a, b;\n"),
					("l.css", "@layer b, a;\n"),
				],
			),
			(
				"a statement after a rule",
				&[(
					"main.css",
					"@import 'a.css' layer(low);\nx{y:z}\n@layer high, low;\n",
				)],
			),
			(
				"a statement after a rule in an imported file",
				&[
					(
						"main.css",
						"@import 'a.css' layer(low);\n@import 'r.css';\n",
					),
					("r.css", "x{y:z}\n@layer high, low;\n"),
				],
			),
			(
				"a statement in a media query",
				&[
					(
						"main.css",
						"@import 'a.css' layer(low);\n@import 'r.css';\n",
					),
					("r.css", "@media print { @layer high, low; }\n"),
				],
			),
			(
				"a statement in a file of an anonymous layer",
				&[
					("main.css", "@import 'in.css' layer;\n"),
					("in.css", "@import 'a.css' layer(p);\n@layer q, p;\n"),
				],
			),
			(
				"a statement with a name that is not one",
				&[(
					"main.css",
					"@import 'a.css' layer(low);\n@layer high x, low;\n",
				)],
			),
			(
				"a statement with a keyword for a name",
				&[(
					"main.css",
					"@import 'a.css' layer(low);\n@layer high, low, initial;\n",
				)],
			),
			(
				"a keyword written with an escape",
				&[(
					"main.css",
					"@import 'a.css' layer(low);\n@layer high, low, \\69 nitial;\n",
				)],
			),
			(
				"two names that a comment joins",
				&[(
					"main.css",
					"@import 'a.css' layer(low);\n@layer hi/**/gh, low;\n",
				)],
			),
			(
				"a name over two lines",
				&[(
					"main.css",
					"@import 'a.css' layer(low);\n@layer high\nx, low;\n",
				)],
			),
		];
		for (i, (case, files)) in cases.iter().enumerate() {
			let found = warnings_of(&format!("order-unnamed-{i}"), files);
			if *case == "a statement in a file of an anonymous layer" {
				// Behavior change: the order of a statement inside an anonymous layer is reported too.
				assert_eq!(found.len(), 1, "{case}: {found:?}");
				// assert!(found.is_empty(), "{case}: {found:?}"); // previous
				continue;
			}
			assert!(found.is_empty(), "{case}: {found:?}");
		}
	}

	#[test]
	fn a_statement_in_the_wrong_case_after_a_rule_says_why_it_is_left_out() {
		assert_eq!(
			warnings_of(
				"left-out-case",
				&[("main.css", "x{y:z}\n@IMPORT 'a.css';\n")]
			),
			[
				"main.css: @import statements must precede all other statements (besides @charset or empty @layer) and be consecutive: @IMPORT 'a.css';"
			]
		);
	}

	#[test]
	fn a_layer_order_that_holds_is_not_reported() {
		let cases: [(&str, &[(&str, &str)]); 10] = [
			(
				"same order",
				&[(
					"main.css",
					"@import 'a.css' layer(low);\n@import 'b.css' layer(high);\n@layer low, high;\n",
				)],
			),
			(
				"in front of the imports",
				&[(
					"main.css",
					"@layer high, low;\n@import 'a.css' layer(low);\n@import 'b.css' layer(high);\n",
				)],
			),
			(
				"no name declared before",
				&[(
					"main.css",
					"@import 'a.css' layer(one);\n@layer two, three;\n",
				)],
			),
			(
				"a statement of an imported file behind an import",
				&[
					(
						"main.css",
						"@import 'a.css' layer(base);\n@import 'l.css' layer(y);\n",
					),
					("l.css", "@layer p, q;\n.l{b:c}\n"),
				],
			),
			(
				"a remote import between layered imports",
				&[(
					"main.css",
					"@import 'a.css' layer(b);\n@import url(https://example.com/x.css);\n@import 'b.css' layer(a);\n@layer b, a;\n",
				)],
			),
			(
				"an anonymous layer in front",
				&[
					("main.css", "@import 'z.css' layer;\n@layer w, z;\n"),
					("z.css", "@layer z {\na{b:c}\n}\n"),
				],
			),
			(
				"a name written twice",
				&[("main.css", "@import 'a.css' layer(a);\n@layer a, b, a;\n")],
			),
			(
				"a layer and its parent",
				&[("main.css", "@import 'a.css' layer(a.x);\n@layer a.x, a;\n")],
			),
			(
				"a parent that a name in front has declared already",
				&[(
					"main.css",
					"@import 'a.css' layer(a.z);\n@layer b;\n@layer a.x, b, a.y;\n",
				)],
			),
			(
				"the order of an imported file written in front of its import",
				&[
					("main.css", "@layer y.q, y.p;\n@import 'in.css' layer(y);\n"),
					("in.css", "@import 'a.css' layer(p);\n@layer q, p;\n"),
				],
			),
		];
		for (i, (case, files)) in cases.iter().enumerate() {
			let found = warnings_of(&format!("order-holds-{i}"), files);
			assert!(found.is_empty(), "{case}: {found:?}");
		}
	}

	#[test]
	fn a_left_out_statement_over_several_lines_is_reported_on_one_line() {
		let found = warnings_of(
			"left-out-lines",
			&[(
				"main.css",
				"x{y:z}\n@import url('a.css')\n\tlayer(low);\n@import\r\n\n  foo;\n@import\x0Curl(b.css);\n@charset\r\"utf-8\";\n",
			)],
		);
		assert_eq!(
			found,
			[
				"main.css: @import statements must precede all other statements (besides @charset or empty @layer) and be consecutive: @import url('a.css') layer(low);",
				"main.css: Unable to find uri in '@import foo;'",
				"main.css: @import statements must precede all other statements (besides @charset or empty @layer) and be consecutive: @import url(b.css);",
				"main.css: @charset must precede all other statements: @charset \"utf-8\";"
			]
		);
	}

	#[test]
	fn a_layer_order_after_a_rule_stays_where_it_is() {
		let dir = Dir::new("layer-late");
		dir.write("a.css", "a{b:c}\n");
		dir.write("main.css", "@import 'a.css';\nx{y:z}\n@layer one, two;\n");
		assert_eq!(
			css(&dir, "main.css", &[]),
			"a{b:c}\n\nx{y:z}\n@layer one, two;\n"
		);
	}

	fn every_segment_is_a_copy(bundle: &Bundle) {
		for seg in &bundle.segments {
			assert_eq!(
				&bundle.css[seg.out..seg.out + seg.len],
				&bundle.files[seg.file].text[seg.src..seg.src + seg.len],
				"{seg:?}"
			);
		}
	}

	#[test]
	fn a_layer_statement_between_a_conditional_one_and_a_remote_import_does_not_end_the_imports() {
		let dir = Dir::new("remote-after-conditional-layer");
		dir.write("a.css", "@layer p, q;\n");
		dir.write("b.css", "@layer r;\n");
		dir.write("c.css", "@import url(https://example.com/c.css);\n");
		let entry = dir.write(
			"main.css",
			"@import 'a.css' screen;\n@import 'b.css';\n@import 'c.css';\nx{y:z}\n",
		);
		// `@layer r;` as it is would make a browser drop the import behind it.
		let css = bundle(&entry, &[]).unwrap().css;
		let expected = format!(
			"@import 'data:text/css;base64,{}' screen;\n@import 'data:text/css;base64,{}';\n@import url(https://example.com/c.css);\n",
			base64(b"@layer p, q"),
			base64(b"@layer r"),
		);
		assert!(css.starts_with(&expected), "{css}");
	}

	#[test]
	fn a_layer_statement_that_is_written_as_an_import_is_written_once() {
		let dir = Dir::new("remote-after-same-layer");
		dir.write("a.css", "@layer p, q;\n");
		dir.write("b.css", "@layer q, p;\n");
		dir.write("a2.css", "@layer p, q;\n");
		dir.write("c.css", "@import url(https://example.com/c.css);\n");
		let entry = dir.write(
			"main.css",
			"@import 'a.css' screen;\n@import 'b.css' screen;\n@import 'a2.css' screen;\n@import 'c.css';\nx{y:z}\n",
		);
		// The minifier keeps the last of two equal imports, which would put `q`
		// in front of `p`.
		let css = bundle(&entry, &[]).unwrap().css;
		let expected = format!(
			"@import 'data:text/css;base64,{}' screen;\n@import 'data:text/css;base64,{}' screen;\n@import url(https://example.com/c.css);\n",
			base64(b"@layer p, q"),
			base64(b"@layer q, p"),
		);
		assert!(css.starts_with(&expected), "{css}");
	}

	#[test]
	fn a_condition_around_a_remote_import_with_a_layer_is_around_the_layer() {
		let dir = Dir::new("remote-layer-in-condition");
		dir.write(
			"a.css",
			"@import url(https://example.com/a.css) layer(p);\n",
		);
		let entry = dir.write("main.css", "@import 'a.css' print;\nx{y:z}\n");
		// The other way round, `p` would be declared on a screen too.
		let css = bundle(&entry, &[]).unwrap().css;
		let expected = format!(
			"@import 'data:text/css;base64,{}' print;\n",
			base64(b"@import url(https://example.com/a.css) layer(p)"),
		);
		assert!(css.starts_with(&expected), "{css}");
	}

	#[test]
	fn a_remote_import_in_a_layered_file_goes_after_the_layer_statement_with_its_layer() {
		let dir = Dir::new("remote-layered");
		dir.write(
			"_b.css",
			"@import url('https://example.com/f.css');\n.b { color: blue; }\n",
		);
		let entry = dir.write(
			"main.css",
			"@layer x, y;\n@import './_b.css' layer(y);\n.a { color: red; }\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		assert_eq!(
			bundle.css,
			"@layer x, y;\n@import url('https://example.com/f.css') layer(y);\n@layer y {\n.b { color: blue; }\n}\n\n.a { color: red; }\n"
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn a_remote_import_takes_the_conditions_of_the_imports_it_was_reached_through() {
		let dir = Dir::new("remote-conditions");
		dir.write(
			"_b.css",
			"@import url('https://example.com/f.css');\n.b { color: blue; }\n",
		);
		let entry = dir.write(
			"main.css",
			"@import './_b.css' layer(y) supports(display: grid) screen;\n.a { color: red; }\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		assert_eq!(
			bundle.css,
			"@import url('https://example.com/f.css') layer(y) supports(display: grid) screen;\n@media screen {\n@supports (display: grid) {\n@layer y {\n.b { color: blue; }\n}\n}\n}\n\n.a { color: red; }\n"
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn a_remote_import_with_a_condition_of_its_own_adds_it_after_those_of_the_file() {
		let dir = Dir::new("remote-own");
		dir.write(
			"_b.css",
			"@import url('https://example.com/f.css') layer(z) print;\n.b { color: blue; }\n",
		);
		let entry = dir.write(
			"main.css",
			"@import './_b.css' layer(y);\n.a { color: red; }\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		// `layer(z) print` inside `layer(y)`: the layer is `y.z`, so the sheet is
		// imported by one import whose sheet is the import of the inner one.
		assert_eq!(
			bundle.css,
			"@import 'data:text/css;base64,QGltcG9ydCB1cmwoJ2h0dHBzOi8vZXhhbXBsZS5jb20vZi5jc3MnKSBsYXllcih6KSBwcmludA==' layer(y);\n@layer y {\n.b { color: blue; }\n}\n\n.a { color: red; }\n"
		);
	}

	#[test]
	fn conditions_nest_with_the_outermost_import_outermost() {
		let dir = Dir::new("remote-two-levels");
		dir.write(
			"_c.css",
			"@import url('https://example.com/f.css');\n.c{}\n",
		);
		dir.write("_b.css", "@import './_c.css' layer(b) print;\n.b{}\n");
		let entry = dir.write("main.css", "@import './_b.css' layer(a) screen;\n.a{}\n");
		let bundle = bundle(&entry, &[]).unwrap();
		// The inner import is the content of the data sheet that the import of
		// `layer(a) screen` loads: the layer is `a.b`, not `b.a`.
		assert_eq!(
			bundle.css,
			"@import 'data:text/css;base64,QGltcG9ydCB1cmwoJ2h0dHBzOi8vZXhhbXBsZS5jb20vZi5jc3MnKSBsYXllcihiKSBwcmludA==' layer(a) screen;\n@media screen {\n@layer a {\n@media print {\n@layer b {\n.c{}\n}\n}\n}\n}\n@media screen {\n@layer a {\n\n.b{}\n}\n}\n\n.a{}\n"
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn conditions_with_a_layer_in_only_one_nest_the_way_postcss_import_writes_them() {
		let dir = Dir::new("remote-one-layer");
		dir.write(
			"_c.css",
			"@import url('https://example.com/f.css');\n.c{}\n",
		);
		dir.write("_b.css", "@import './_c.css' print;\n.b{}\n");
		let entry = dir.write("main.css", "@import './_b.css' screen;\n.a{}\n");
		let bundle = bundle(&entry, &[]).unwrap();
		// Which media query is outside makes no difference to a browser.
		assert_eq!(
			bundle.css,
			"@import 'data:text/css;base64,QGltcG9ydCB1cmwoJ2h0dHBzOi8vZXhhbXBsZS5jb20vZi5jc3MnKSBzY3JlZW4=' print;\n@media screen {\n@media print {\n.c{}\n}\n}\n@media screen {\n\n.b{}\n}\n\n.a{}\n"
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn the_same_remote_import_is_written_once() {
		let dir = Dir::new("remote-twice");
		dir.write(
			"_b.css",
			"@import url('https://example.com/f.css');\n.b{}\n",
		);
		dir.write(
			"_c.css",
			"@import url('https://example.com/f.css');\n.c{}\n",
		);
		dir.write(
			"_d.css",
			"@import url('https://example.com/f.css');\n.d{}\n",
		);
		let entry = dir.write(
			"main.css",
			"@import './_b.css';\n@import './_c.css';\n@import './_d.css' layer(y);\n.a{}\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		assert_eq!(
			bundle.css,
			"@import url('https://example.com/f.css');\n@import url('https://example.com/f.css') layer(y);\n.b{}\n\n.c{}\n\n@layer y {\n.d{}\n}\n\n.a{}\n"
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn the_layer_statements_of_an_imported_file_go_to_the_header_with_its_conditions() {
		let dir = Dir::new("layer-statement");
		dir.write("_b.css", "@layer p, q;\n.b { color: blue; }\n");
		let entry = dir.write(
			"main.css",
			"@import './_b.css' layer(y);\n.a { color: red; }\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		assert_eq!(
			bundle.css,
			"@layer y {\n@layer p, q;\n}\n@layer y {\n.b { color: blue; }\n}\n\n.a { color: red; }\n"
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn a_layer_statement_between_remote_imports_is_an_import_of_a_data_sheet() {
		let dir = Dir::new("layer-between");
		dir.write("_b.css", "@layer p, q;\n.b { color: blue; }\n");
		let entry = dir.write(
			"main.css",
			"@import url('https://example.com/e.css');\n@import './_b.css' layer(y);\n@import url('https://example.com/f.css');\n.a { color: red; }\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		assert_eq!(
			bundle.css,
			format!(
				"@import url('https://example.com/e.css');\n@import 'data:text/css;base64,{}' layer(y);\n@import url('https://example.com/f.css');\n@layer y {{\n.b {{ color: blue; }}\n}}\n\n.a {{ color: red; }}\n",
				base64(b"@layer p, q")
			)
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn an_import_after_a_layer_statement_that_follows_an_import_is_left_out_with_a_warning() {
		let dir = Dir::new("import-after-layer");
		dir.write("_b.css", ".b { color: blue; }\n");
		dir.write("_c.css", ".c { color: green; }\n");
		let entry = dir.write(
			"main.css",
			"@import './_b.css';\n@layer x;\n@import './_c.css';\n.a { color: red; }\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		assert_eq!(
			bundle.css,
			"@layer x;\n.b { color: blue; }\n\n.a { color: red; }\n"
		);
		assert_eq!(bundle.warnings.len(), 1);
		assert!(
			bundle.warnings[0].starts_with(&format!(
				"{entry}: @import statements must precede all other statements"
			)) && bundle.warnings[0].ends_with("@import './_c.css';"),
			"{:?}",
			bundle.warnings
		);
		assert!(bundle.files.iter().all(|f| !f.path.ends_with("_c.css")));
	}

	#[test]
	fn an_import_or_charset_after_a_rule_is_left_out_with_a_warning() {
		let dir = Dir::new("late");
		dir.write("_b.css", ".b { color: blue; }\n");
		let entry = dir.write(
			"main.css",
			"@import './_b.css';\na { color: red; }\n@import url('https://example.com/late.css');\n@media print { @import 'inside.css'; }\n@charset \"utf-8\";\nc { color: green; }\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		assert_eq!(
			bundle.css,
			".b { color: blue; }\n\na { color: red; }\n@media print { @import 'inside.css'; }\nc { color: green; }\n"
		);
		assert_eq!(bundle.warnings.len(), 2, "{:?}", bundle.warnings);
		assert!(bundle.warnings[0].ends_with("@import url('https://example.com/late.css');"));
		assert_eq!(
			bundle.warnings[1],
			format!("{entry}: @charset must precede all other statements: @charset \"utf-8\";")
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn the_runs_of_an_anonymous_layer_that_a_left_out_import_splits_stay_one_layer() {
		let dir = Dir::new("late-anonymous");
		dir.write(
			"_b.css",
			".x { color: red; }\n@import 'late.css';\n.y { color: blue; }\n",
		);
		let entry = dir.write("main.css", "@import './_b.css' layer;\n");
		let bundle = bundle(&entry, &[]).unwrap();
		assert_eq!(
			bundle.css,
			"@layer {\n.x { color: red; }\n.y { color: blue; }\n}\n\n"
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn a_warning_is_reported_once_for_a_file_imported_under_several_conditions() {
		let dir = Dir::new("late-twice");
		dir.write("_b.css", ".b { color: blue; }\n@import 'late.css';\n");
		let entry = dir.write(
			"main.css",
			"@import './_b.css' print;\n@import './_b.css' screen;\n",
		);
		assert_eq!(bundle(&entry, &[]).unwrap().warnings.len(), 1);
	}

	#[test]
	fn a_layer_statement_under_an_anonymous_layer_stays_in_its_block() {
		let dir = Dir::new("anonymous-statement");
		dir.write("_b.css", "@layer p, q;\n@layer q { .q { color: red; } }\n");
		let entry = dir.write("main.css", "@import './_b.css' layer;\n");
		let bundle = bundle(&entry, &[]).unwrap();
		assert_eq!(
			bundle.css,
			"@layer {\n@layer p, q;\n@layer q { .q { color: red; } }\n}\n\n"
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn a_file_imported_into_an_anonymous_layer_is_in_one_block_with_its_imports() {
		let dir = Dir::new("anonymous-imports");
		dir.write("a.css", ".x { color: red !important; }\n");
		dir.write("b.css", ".x { color: green; }\n");
		dir.write(
			"in.css",
			"@import 'a.css' layer(p);\n@import 'b.css';\n@layer p { .x { color: blue !important; } }\n",
		);
		let entry = dir.write("main.css", "@import 'in.css' layer;\n.z { top: 0; }\n");
		let bundle = bundle(&entry, &[]).unwrap();
		// Both blocks of `p` are one layer, in which the later rule wins.
		assert_eq!(
			bundle.css,
			"@layer {\n@layer p {\n.x { color: red !important; }\n}\n\n.x { color: green; }\n\n@layer p { .x { color: blue !important; } }\n}\n\n.z { top: 0; }\n"
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn a_layer_statement_after_an_import_in_an_anonymous_layer_names_the_layer_of_the_import() {
		let dir = Dir::new("anonymous-imports-statement");
		dir.write("a.css", ".a { top: 0; }\n");
		dir.write("in.css", "@import 'a.css' layer(p);\n@layer q, p;\n");
		let entry = dir.write("main.css", "@import 'in.css' layer;\n");
		let bundle = bundle(&entry, &[]).unwrap();
		assert_eq!(
			bundle.css,
			"@layer {\n@layer p {\n.a { top: 0; }\n}\n\n@layer q, p;\n}\n\n"
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn the_conditions_inside_and_around_an_anonymous_layer_stay_where_they_are() {
		let dir = Dir::new("anonymous-imports-conditions");
		dir.write("a.css", ".a { top: 0; }\n");
		dir.write(
			"in.css",
			"@import 'a.css' layer(p) print;\n.i { top: 0; }\n",
		);
		dir.write(
			"out.css",
			"@import 'in.css' layer screen;\n.o { top: 0; }\n",
		);
		let entry = dir.write("main.css", "@import 'out.css' layer(w);\n");
		let bundle = bundle(&entry, &[]).unwrap();
		assert_eq!(
			bundle.css,
			"@layer w {\n@media screen {\n@layer {\n@media print {\n@layer p {\n.a { top: 0; }\n}\n}\n\n.i { top: 0; }\n}\n}\n}\n@layer w {\n\n.o { top: 0; }\n}\n\n"
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn each_import_into_an_anonymous_layer_is_a_block_of_its_own() {
		let dir = Dir::new("anonymous-each");
		dir.write("a.css", ".a { top: 0; }\n");
		dir.write("b.css", ".b { top: 0; }\n");
		dir.write(
			"in.css",
			"@import 'a.css' layer;\n@import 'b.css' layer;\n.i { top: 0; }\n",
		);
		let entry = dir.write(
			"main.css",
			"@import 'in.css' layer;\n@import 'b.css' layer;\n",
		);
		assert_eq!(
			bundle(&entry, &[]).unwrap().css,
			"@layer {\n@layer {\n.a { top: 0; }\n}\n\n@layer {\n.b { top: 0; }\n}\n\n.i { top: 0; }\n}\n\n@layer {\n.b { top: 0; }\n}\n\n"
		);
	}

	#[test]
	fn a_file_imported_into_two_anonymous_layers_is_in_both() {
		let dir = Dir::new("anonymous-twice");
		dir.write("a.css", ".a { top: 0; }\n");
		dir.write("b.css", "@import 'a.css';\n.b { top: 0; }\n");
		// `a.css` is in the layer of `b.css` too, and twice in none.
		dir.write("c.css", "@import 'a.css';\n@import 'a.css';\n");
		let entry = dir.write(
			"main.css",
			"@import 'a.css' layer;\n@import 'b.css' layer;\n@import 'c.css' layer;\n@import 'a.css' layer;\n",
		);
		assert_eq!(
			bundle(&entry, &[]).unwrap().css,
			"@layer {\n.a { top: 0; }\n}\n\n@layer {\n.a { top: 0; }\n\n.b { top: 0; }\n}\n\n@layer {\n.a { top: 0; }\n\n}\n\n@layer {\n.a { top: 0; }\n}\n\n"
		);
	}

	#[test]
	fn the_layer_of_an_empty_file_is_declared_inside_an_anonymous_layer() {
		let dir = Dir::new("anonymous-empty");
		dir.write("empty.css", "\n");
		dir.write("nested.css", "@import 'empty.css' layer(n) print;\n");
		dir.write("a.css", ".a { top: 0; }\n");
		dir.write(
			"in.css",
			"@import 'empty.css' layer(p);\n@import 'nested.css' layer(r.s);\n@import 'a.css' layer(q);\n@layer p { .x { top: 0; } }\n",
		);
		let entry = dir.write("main.css", "@import 'in.css' layer;\n");
		// Left out, `q` would come in front of `p` and `r`.
		assert_eq!(
			bundle(&entry, &[]).unwrap().css,
			"@layer {\n@layer p;\n\n@layer r.s {\n@media print {\n@layer n;\n}\n}\n\n@layer q {\n.a { top: 0; }\n}\n\n@layer p { .x { top: 0; } }\n}\n\n"
		);
		// Nothing is in the layers, so their order means nothing.
		dir.write(
			"in.css",
			"@import 'empty.css' layer(p);\n@import 'nested.css' layer(q);\n",
		);
		let css = bundle(&entry, &[]).unwrap().css;
		assert!(css.trim().is_empty(), "{css}");
	}

	#[test]
	fn a_charset_in_the_middle_of_an_imported_file_is_left_out_with_a_warning() {
		let dir = Dir::new("late-charset");
		let b = dir.write("_b.css", ".x { color: red; }\n@charset \"utf-8\";\n");
		let entry = dir.write("main.css", "@import './_b.css';\n");
		let bundle = bundle(&entry, &[]).unwrap();
		assert_eq!(bundle.css, ".x { color: red; }\n\n");
		assert_eq!(
			bundle.warnings,
			[format!(
				"{b}: @charset must precede all other statements: @charset \"utf-8\";"
			)]
		);
	}

	#[test]
	fn a_stray_closing_brace_does_not_hide_the_statements_after_it() {
		let dir = Dir::new("stray-brace");
		let entry = dir.write(
			"main.css",
			"a { color: red; }\n}\n@import 'late.css';\nb { color: blue; }\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		assert_eq!(bundle.css, "a { color: red; }\n}\nb { color: blue; }\n");
		assert_eq!(bundle.warnings.len(), 1);
	}

	#[test]
	fn a_file_is_inlined_again_under_other_conditions() {
		let dir = Dir::new("again");
		dir.write("a.css", "a{}\n");
		let entry = dir.write(
			"main.css",
			"@import 'a.css';\n@import 'a.css' print;\n@import 'a.css' print;\n",
		);
		assert_eq!(
			bundle(&entry, &[]).unwrap().css,
			"a{}\n\n@media print {\na{}\n}\n\n\n"
		);
	}

	#[test]
	fn the_names_in_a_layer_statement_are_read_without_the_comments_in_it() {
		let dir = Dir::new("declare-comments");
		dir.write("a.css", "a{b:c}\n");
		let entry = dir.write(
			"main.css",
			"@layer one /* first */, two;\n@import 'a.css' layer(one);\nx{y:z}\n",
		);
		assert!(
			bundle(&entry, &[])
				.unwrap()
				.css
				.starts_with("@layer one /* first */, two;\n@layer one {\n"),
		);
	}

	#[test]
	fn the_layer_of_a_nested_name_is_declared_with_its_parents() {
		let dir = Dir::new("declare-dots");
		dir.write("a.css", "a{b:c}\n");
		let entry = dir.write(
			"main.css",
			"@import 'a.css' layer(one.two);\n@layer three;\nx{y:z}\n",
		);
		assert!(
			bundle(&entry, &[])
				.unwrap()
				.css
				.starts_with("@layer one.two;\n@layer three;\n"),
		);
	}

	#[test]
	fn a_declaration_between_remote_imports_is_an_import_of_a_data_sheet() {
		let dir = Dir::new("declare-between");
		dir.write("a.css", "a{b:c}\n");
		let entry = dir.write(
			"main.css",
			"@import url('https://example.com/e.css');\n@import 'a.css' layer(one) screen;\n@import url('https://example.com/f.css');\n@layer two;\n",
		);
		let css = bundle(&entry, &[]).unwrap().css;
		// `@layer one` is the content of a data sheet that is imported under the
		// media query.
		assert!(
			css.starts_with(&format!(
				"@import url('https://example.com/e.css');\n@import 'data:text/css;base64,{}' screen;\n@import url('https://example.com/f.css');\n",
				base64(b"@layer one")
			)),
			"{css}"
		);
	}

	#[test]
	fn conditions_nest_through_three_levels_with_supports_and_layers() {
		let dir = Dir::new("remote-three-levels");
		dir.write(
			"_c.css",
			"@import url('https://example.com/f.css');\n.c{}\n",
		);
		dir.write("_b.css", "@import './_c.css' layer(c);\n.b{}\n");
		dir.write(
			"_a.css",
			"@import './_b.css' layer(b) supports(display: grid);\n.a{}\n",
		);
		let entry = dir.write("main.css", "@import './_a.css' layer(a);\n");
		let css = bundle(&entry, &[]).unwrap().css;
		// From the inside: `layer(c)`, then `layer(b) supports(display: grid)`,
		// and the import of `layer(a)` outermost.
		let inner = base64(b"@import url('https://example.com/f.css') layer(c)");
		let middle = base64(
			format!("@import 'data:text/css;base64,{inner}' layer(b) supports(display: grid)")
				.as_bytes(),
		);
		assert!(
			css.contains(&format!(
				"@import 'data:text/css;base64,{middle}' layer(a);\n"
			)),
			"{css}"
		);
	}

	#[test]
	fn an_import_that_names_no_file_is_left_out_with_a_warning() {
		let dir = Dir::new("no-uri");
		let entry = dir.write("main.css", "@import foo;\na { color: red; }\n");
		let bundle = bundle(&entry, &[]).unwrap();
		assert_eq!(bundle.css, "a { color: red; }\n");
		assert_eq!(
			bundle.warnings,
			[format!("{entry}: Unable to find uri in '@import foo;'")]
		);
	}

	#[test]
	fn the_layer_of_a_local_import_is_declared_where_the_source_declares_it() {
		let dir = Dir::new("declare");
		dir.write("a.css", "a{b:c}\n");
		dir.write("b.css", "b{b:c}\n");
		let entry = dir.write(
			"main.css",
			"@import 'a.css' layer(one);\n@import 'b.css' layer(two);\n@layer two, one;\nx{y:z}\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		// `one` is declared first, as the first import does, and `two` by the
		// statement, which names it first.
		assert!(
			bundle.css.starts_with("@layer one;\n@layer two, one;\n"),
			"{}",
			bundle.css
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn a_layer_that_is_declared_already_or_by_the_next_statement_first_is_not_declared_again() {
		let dir = Dir::new("declare-not");
		dir.write("a.css", "a{b:c}\n");
		dir.write("b.css", "b{b:c}\n");
		let before = dir.write(
			"before.css",
			"@layer one, two;\n@import 'a.css' layer(one);\n@import 'b.css' layer(two);\nx{y:z}\n",
		);
		assert!(
			bundle(&before, &[])
				.unwrap()
				.css
				.starts_with("@layer one, two;\n@layer one {\n"),
			"declared in front of the imports already"
		);
		let after = dir.write(
			"after.css",
			"@import 'a.css' layer(one);\n@layer one, two;\nx{y:z}\n",
		);
		assert!(
			bundle(&after, &[])
				.unwrap()
				.css
				.starts_with("@layer one, two;\n@layer one {\n"),
			"the statement names it first"
		);
		let nothing = dir.write("nothing.css", "@import 'a.css' layer(one);\nx{y:z}\n");
		assert!(
			bundle(&nothing, &[])
				.unwrap()
				.css
				.starts_with("@layer one {\n"),
			"nothing is declared after it"
		);
	}

	#[test]
	fn layers_that_a_later_statement_declares_in_the_same_order_are_not_declared_again() {
		let dir = Dir::new("declare-run");
		dir.write("a.css", "a{b:c}\n");
		dir.write("b.css", "b{b:c}\n");
		dir.write("c.css", "c{b:c}\n");
		dir.write(
			"main.css",
			"@import 'a.css' layer(one);\n@import 'b.css' layer(two);\n@import 'c.css' layer(two);\n@layer one, two;\nx{y:z}\n",
		);
		// The statement declares `one` and then `two`, as the imports do: nothing
		// is written for them, and `two` does not come in front of `one`.
		assert_eq!(
			css(&dir, "main.css", &[]),
			"@layer one, two;\n@layer one {\na{b:c}\n}\n\n@layer two {\nb{b:c}\n}\n\n@layer two {\nc{b:c}\n}\n\nx{y:z}\n"
		);
	}

	#[test]
	fn a_layer_that_the_body_of_an_imported_file_declares_is_declared_at_the_import() {
		let dir = Dir::new("declare-body");
		dir.write("a.css", "@layer z {\na{b:c}\n}\n");
		let entry = dir.write("main.css", "@import 'a.css';\n@layer w, z;\nx{y:z}\n");
		let bundle = bundle(&entry, &[]).unwrap();
		// The block of `a.css` declares `z` before the statement declares `w`; in
		// the bundle the block comes after the statement.
		assert!(
			bundle
				.css
				.starts_with("@layer z;\n@layer w, z;\n@layer z {\n"),
			"{}",
			bundle.css
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn a_layer_inside_another_is_ordered_only_against_its_siblings() {
		let dir = Dir::new("declare-nested-body");
		dir.write("a.css", "@layer x {\na{b:c}\n}\n");
		dir.write("b.css", "b{b:c}\n");
		let entry = dir.write(
			"main.css",
			"@import 'a.css' layer(a);\n@import 'b.css' layer(b);\n@layer a, b;\nx{y:z}\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		// `a.x` is declared after `b` in the bundle, but `b` is not a sibling of
		// `x`: nothing has to be written for it.
		assert!(
			bundle.css.starts_with("@layer a, b;\n@layer a {\n"),
			"{}",
			bundle.css
		);
	}

	#[test]
	fn the_layers_of_a_body_are_its_layer_blocks_and_statements_with_their_names() {
		let path = |names: &[&str]| names.iter().map(|&n| n.to_owned()).collect::<Vec<_>>();
		let paths = |text: &str| -> Vec<Vec<String>> {
			body_layers(text).into_iter().map(|(_, p)| p).collect()
		};
		assert_eq!(
			paths(
				"a{b:c}\n@layer x.y {\n@layer z;\n@LAYER w { b{c:d} }\n}\n@layer p, /* c */ q;\n"
			),
			[
				path(&["x", "y"]),
				path(&["x", "y", "z"]),
				path(&["x", "y", "w"]),
				path(&["p"]),
				path(&["q"]),
			]
		);
		assert_eq!(
			paths(
				"@layer { @layer a; }\n@container (width > 1px) { @layer b {} }\nc{ content: '@layer d;' }\n"
			),
			Vec::<Vec<String>>::new(),
			"an anonymous block, another at-rule and a string declare nothing"
		);
		assert_eq!(
			paths("@layer p, q { a{b:c} }\n@layer;\n@layer a, ;\n@layer .b {}\n"),
			Vec::<Vec<String>>::new(),
			"an invalid prelude, which a browser drops, declares nothing"
		);
	}

	/// `(media, supports)` of a condition.
	type Wrapper = (Option<String>, Option<String>);

	/// What `body_layers` finds, as the wrappers of each condition and the path.
	fn found(text: &str) -> Vec<(Vec<Wrapper>, Vec<String>)> {
		body_layers(text)
			.into_iter()
			.map(|(conditions, path)| {
				(
					conditions
						.into_iter()
						.map(|c| (c.media, c.supports))
						.collect(),
					path,
				)
			})
			.collect()
	}

	fn names(names: &[&str]) -> Vec<String> {
		names.iter().map(|&n| n.to_owned()).collect()
	}

	#[test]
	fn a_layer_inside_media_or_supports_in_a_body_is_under_its_conditions() {
		let print = (Some("print".to_owned()), None);
		let grid = (None, Some("display: grid".to_owned()));
		let screen = (Some("screen".to_owned()), None);
		assert_eq!(
			found(
				"@media print {\n@supports (display: grid) {\n@layer x;\n}\n}\n@layer y { @media screen { @layer z {} } }\n"
			),
			[
				(vec![print, grid], names(&["x"])),
				(vec![], names(&["y"])),
				(vec![screen], names(&["y", "z"])),
			]
		);
	}

	#[test]
	fn a_statement_ends_at_the_end_of_its_block_or_of_the_text() {
		assert_eq!(
			found("@layer a { @layer b }\n"),
			[(vec![], names(&["a"])), (vec![], names(&["a", "b"]))],
			"a statement that the `}}` of its block ends"
		);
		assert_eq!(
			found("@layer a { @layer b;"),
			[(vec![], names(&["a"])), (vec![], names(&["a", "b"]))],
			"the last statement of a block the text ends in"
		);
		assert_eq!(
			found("@media print { @layer y;"),
			[(vec![(Some("print".to_owned()), None)], names(&["y"]))],
			"a statement in a media block the text ends in"
		);
	}

	#[test]
	fn a_layer_is_declared_when_two_conditions_hold_and_a_third_does_not() {
		let dir = Dir::new("declare-two-conditions");
		dir.write("a.css", "a{b:c}\n");
		dir.write("b.css", "@layer y;\n");
		dir.write("c.css", "c{b:c}\n");
		let entry = dir.write(
			"main.css",
			"@import 'c.css' layer(x) print;\n@import 'a.css' layer(x) (min-width: 1px);\n@import 'b.css' (min-width: 2px);\nx{y:z}\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		// At 2px wide and not in print, only the second import declares `x`
		// before `y`.
		assert!(
			bundle.css.starts_with(
				"@media print {\n@layer x;\n}\n@media (min-width: 1px) {\n@layer x;\n}\n@media (min-width: 2px) {\n@layer y;\n}\n@media print {\n@layer x {\n"
			),
			"{}",
			bundle.css
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn a_layer_in_front_of_a_remote_import_in_its_parent_layer_is_declared() {
		let dir = Dir::new("declare-before-remote-in-layer");
		dir.write("g.css", "g{b:c}\n");
		dir.write(
			"f.css",
			"@import 'g.css' layer(x);\n@import url(https://example.com/r.css);\nf{b:c}\n",
		);
		let entry = dir.write("main.css", "@import 'f.css' layer(a);\nx{y:z}\n");
		let bundle = bundle(&entry, &[]).unwrap();
		// The remote sheet is in `a` and may declare `a.y` before `a.x`.
		assert!(
			bundle.css.starts_with(
				"@layer a.x;\n@import url(https://example.com/r.css) layer(a);\n@layer a {\n"
			),
			"{}",
			bundle.css
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn a_layer_in_front_of_a_conditional_remote_import_is_declared() {
		let dir = Dir::new("declare-before-conditional-remote");
		dir.write("a.css", "a{b:c}\n");
		let entry = dir.write(
			"main.css",
			"@import 'a.css' layer(one);\n@import url(https://example.com/r.css) print;\nx{y:z}\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		// In print the remote sheet may declare layers before `one`.
		assert!(
			bundle.css.starts_with(
				"@layer one;\n@import url(https://example.com/r.css) print;\n@layer one {\n"
			),
			"{}",
			bundle.css
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn a_layer_declared_already_is_not_declared_again_under_a_condition() {
		let dir = Dir::new("declare-once-conditional");
		dir.write("a.css", "a{b:c}\n");
		dir.write("b.css", "b{b:c}\n");
		dir.write("c.css", "c{b:c}\n");
		let entry = dir.write(
			"main.css",
			"@import 'a.css' layer(one);\n@import 'b.css' layer(one) screen;\n@import 'c.css' layer(two);\n@layer two, one;\nx{y:z}\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		// The first import declares `one`; the one under `screen` does not
		// declare it first.
		assert!(
			bundle
				.css
				.starts_with("@layer one;\n@layer two, one;\n@layer one {\n"),
			"{}",
			bundle.css
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn the_layer_of_an_empty_file_is_declared_where_nothing_after_names_it() {
		let dir = Dir::new("declare-empty-last");
		dir.write("a.css", "a{b:c}\n");
		dir.write("e.css", "\n");
		let entry = dir.write(
			"main.css",
			"@import 'a.css' layer(x);\n@import 'e.css' layer(one);\nx{y:z}\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		// The body has no block for `one`: the statement is what declares it, and
		// `x` has to come before it.
		assert!(
			bundle
				.css
				.starts_with("@layer x;\n@layer one;\n@layer x {\n"),
			"{}",
			bundle.css
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn a_layer_block_written_in_capitals_in_a_body_counts() {
		let dir = Dir::new("declare-body-capitals");
		dir.write("a.css", "@LAYER z {\na{b:c}\n}\n");
		let entry = dir.write("main.css", "@import 'a.css';\n@layer w, z;\nx{y:z}\n");
		let bundle = bundle(&entry, &[]).unwrap();
		assert!(
			bundle.css.starts_with("@layer z;\n@layer w, z;\n"),
			"{}",
			bundle.css
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn the_layers_in_a_file_imported_into_an_anonymous_layer_are_not_declared() {
		let dir = Dir::new("declare-body-anonymous");
		dir.write("a.css", "@layer z {\na{b:c}\n}\n");
		let entry = dir.write("main.css", "@import 'a.css' layer;\n@layer w, z;\nx{y:z}\n");
		let bundle = bundle(&entry, &[]).unwrap();
		// The `z` of the file is inside the anonymous layer, which has no name
		// to write.
		// Behavior change: the anonymous layer keeps its place in front of `w`, with a name.
		assert!(
			without_hash(&bundle.css).starts_with(
				"@layer kamado-anonymous-#-1;\n@layer w, z;\n@layer kamado-anonymous-#-1 {\n"
			),
			"{}",
			bundle.css
		);
		// assert!(bundle.css.starts_with("@layer w, z;\n@layer {\n"), "{}", bundle.css); // previous
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn a_remote_import_under_a_condition_in_a_layer_declares_nothing_where_it_does_not_hold() {
		let dir = Dir::new("declare-conditional-remote-in-layer");
		dir.write(
			"r.css",
			"@import url(https://example.com/r.css) print;\nf{b:c}\n",
		);
		dir.write("b.css", "b{b:c}\n");
		let entry = dir.write(
			"main.css",
			"@import 'r.css' layer(a);\n@import 'b.css' layer(b);\n@layer b, a;\nx{y:z}\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		// Out of print the remote import declares nothing, and the statement
		// would declare `b` first: `a` has to be declared in front of it.
		let a = bundle.css.find("@layer a;\n");
		let order = bundle.css.find("@layer b, a;\n");
		assert!(a.is_some() && a < order, "{}", bundle.css);
	}

	#[test]
	fn a_name_that_is_not_an_identifier_declares_nothing() {
		assert!(is_layer_ident("a-b_c"));
		assert!(is_layer_ident("名前"));
		assert!(!is_layer_ident("1a"));
		assert!(!is_layer_ident("b a"));
		assert!(!is_layer_ident(""));
		assert_eq!(
			body_layers("@layer y x {}\n@layer a .b;\n@media print { @layer b a{c:d} }\n"),
			Vec::<(Chain, Vec<String>)>::new()
		);
	}

	#[test]
	fn the_names_of_an_at_layer_are_identifiers_joined_by_dots() {
		let listed = |names: &[&[&str]]| {
			Some(
				names
					.iter()
					.map(|parts| parts.iter().map(|&p| p.to_owned()).collect::<Vec<_>>())
					.collect::<Vec<_>>(),
			)
		};
		assert_eq!(
			layer_names(" a, b.c ,--1, -d "),
			listed(&[&["a"], &["b", "c"], &["--1"], &["-d"]])
		);
		// An escape is part of the name, also of a `.`, a `,` or a space.
		assert_eq!(
			layer_names(r"tw\:x, a\.b.c\,d, \31 x, e\ "),
			listed(&[&[r"tw\:x"], &[r"a\.b", r"c\,d"], &[r"\31 x"], &[r"e\ "]])
		);
		assert_eq!(
			layer_names("a/**/./**/b/**/, /**/c/**/"),
			listed(&[&["a", "b"], &["c"]])
		);
		for dropped in [
			"",
			"a b",
			"a .b",
			"a. b",
			"a.",
			".a",
			"a,",
			"a,,b",
			"a:b",
			"1a",
			"-1",
			"-",
			"a/**/b",
			"x, initial",
			"Revert-Layer",
			"inherit",
			"unset",
			"revert",
			"a\\",
		] {
			assert_eq!(layer_names(dropped), None, "{dropped}");
		}
	}

	#[test]
	fn the_parentheses_around_a_whole_condition_are_left_out() {
		assert_eq!(unwrap_parens("(display: grid)"), "display: grid");
		assert_eq!(unwrap_parens("((a) or (b))"), "(a) or (b)");
		assert_eq!(unwrap_parens("(a) and (b)"), "(a) and (b)");
		assert_eq!(unwrap_parens("not (a)"), "not (a)");
	}

	#[test]
	fn a_supports_block_in_a_body_is_the_same_condition_as_supports_of_an_import() {
		let dir = Dir::new("declare-body-supports");
		dir.write(
			"a.css",
			"@supports (display: grid) {\n@layer z {\na{b:c}\n}\n}\n",
		);
		let entry = dir.write(
			"main.css",
			"@import 'a.css' supports(display: grid);\n@layer w, z;\nx{y:z}\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		assert!(
			bundle.css.starts_with(
				"@supports (display: grid) {\n@supports (display: grid) {\n@layer z;\n}\n}\n@layer w, z;\n"
			),
			"{}",
			bundle.css
		);
	}

	#[test]
	fn conditions_nest_in_the_conditions_they_start_with() {
		assert!(nests_in("A;B;C", "A"));
		assert!(nests_in("A;B;C", "A;B"));
		assert!(nests_in("A", "A"));
		assert!(!nests_in("A;B", "A;BC"));
		assert!(!nests_in("AB", "A"));
		assert!(!nests_in("A", "A;B"));
	}

	#[test]
	fn a_layer_under_three_nested_conditions_is_decided_with_all_of_them() {
		let dir = Dir::new("declare-three-conditions");
		dir.write("a.css", "a{b:c}\n");
		dir.write("y.css", "@layer y;\n");
		dir.write(
			"mid.css",
			"@import 'a.css' layer(x) (min-width: 3px);\n@import 'y.css' (min-width: 4px);\n",
		);
		dir.write("outer.css", "@import 'mid.css' (min-width: 2px);\n");
		let entry = dir.write(
			"main.css",
			"@import 'outer.css' (min-width: 1px);\nx{y:z}\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		// Where all four hold, `x` is declared before `y`, as in the source.
		let x = bundle.css.find("@layer x;\n");
		let y = bundle.css.find("@layer y;\n");
		assert!(x.is_some() && x < y, "{}", bundle.css);
	}

	#[test]
	fn the_same_remote_import_twice_counts_once() {
		let dir = Dir::new("declare-remote-twice");
		dir.write("a.css", "a{b:c}\n");
		dir.write(
			"main.css",
			"@import url(https://example.com/x.css);\n@import 'a.css' layer(a);\n@import url(https://example.com/x.css);\nx{y:z}\n",
		);
		// The second import is not written, so nothing comes between the first
		// and the body that declares `a`.
		assert_eq!(
			css(&dir, "main.css", &[]),
			"@import url(https://example.com/x.css);\n@layer a {\na{b:c}\n}\n\nx{y:z}\n"
		);
	}

	#[test]
	fn a_layer_of_a_body_under_a_media_query_is_declared_under_it() {
		let dir = Dir::new("declare-body-media");
		dir.write("a.css", "@media print {\n@layer z {\na{b:c}\n}\n}\n");
		let entry = dir.write("main.css", "@import 'a.css';\n@layer w, z;\nx{y:z}\n");
		let bundle = bundle(&entry, &[]).unwrap();
		// In print, the source declares `z` before `w`.
		assert!(
			bundle
				.css
				.starts_with("@media print {\n@layer z;\n}\n@layer w, z;\n"),
			"{}",
			bundle.css
		);
	}

	#[test]
	fn a_layer_in_front_of_a_remote_import_without_a_layer_is_declared() {
		let dir = Dir::new("declare-before-remote");
		dir.write("a.css", "a{b:c}\n");
		dir.write("b.css", "b{b:c}\n");
		let entry = dir.write(
			"main.css",
			"@import 'b.css' layer(b);\n@import url(https://example.com/x.css);\n@import 'a.css' layer(a);\nx{y:z}\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		// The remote sheet may declare layers of its own (`@layer a, b;`): `b`
		// has to be declared before it, as the source does.
		assert!(
			bundle
				.css
				.starts_with("@layer b;\n@import url(https://example.com/x.css);\n@layer b {\n"),
			"{}",
			bundle.css
		);
	}

	#[test]
	fn layers_under_many_conditions_that_the_body_declares_in_order_are_not_declared() {
		let dir = Dir::new("declare-many-conditions");
		dir.write("a.css", "a{b:c}\n");
		let imports: String = (1..=9)
			.map(|n| format!("@import 'a.css' layer(l{n}) (min-width: {n}px);\n"))
			.collect();
		let entry = dir.write("main.css", &format!("{imports}x{{y:z}}\n"));
		let bundle = bundle(&entry, &[]).unwrap();
		// Nothing comes in front of the body, which declares them in order.
		assert!(
			bundle
				.css
				.starts_with("@media (min-width: 1px) {\n@layer l1 {\n"),
			"{}",
			bundle.css
		);
	}

	#[test]
	fn a_layer_that_the_next_statement_declares_is_declared_when_another_comes_in_between() {
		let dir = Dir::new("declare-between");
		dir.write("a.css", "a{b:c}\n");
		dir.write("b.css", "b{b:c}\n");
		dir.write("c.css", "c{b:c}\n");
		let entry = dir.write(
			"main.css",
			"@import 'a.css' layer(one);\n@import 'b.css' layer(two);\n@import 'c.css' layer(three);\n@layer one, three;\nx{y:z}\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		// `two` has to be declared before the statement declares `three`, and
		// `one` before `two`.
		assert!(
			bundle
				.css
				.starts_with("@layer one;\n@layer two;\n@layer one, three;\n"),
			"{}",
			bundle.css
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn a_layer_that_a_remote_import_of_the_file_declares_first_is_not_declared_again() {
		let dir = Dir::new("declare-by-remote");
		dir.write(
			"_b.css",
			"@import url('https://example.com/f.css');\nb{c:d}\n",
		);
		let entry = dir.write(
			"main.css",
			"@import './_b.css' layer(y);\n@layer x, y;\nx{y:z}\n",
		);
		assert!(
			bundle(&entry, &[])
				.unwrap()
				.css
				.starts_with("@import url('https://example.com/f.css') layer(y);\n@layer x, y;\n"),
		);
	}

	#[test]
	fn the_layer_of_an_import_of_a_file_with_nothing_in_it_is_declared_by_a_statement() {
		let dir = Dir::new("declare-empty");
		dir.write("empty.css", "\n");
		dir.write("b.css", "b{c:d}\n");
		let entry = dir.write(
			"main.css",
			"@import 'empty.css' layer(one);\n@import 'b.css' layer(two);\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		// The body writes no block for `one`: without the statement it would
		// not be declared, and a later `@layer one` would come after `two`.
		assert!(bundle.css.starts_with("@layer one;\n"), "{}", bundle.css);
	}

	#[test]
	fn a_file_that_ends_with_a_statement_that_moved_ends_with_its_last_run() {
		let dir = Dir::new("ends-with-header");
		dir.write(
			"_b.css",
			"/* b */\n\n\n@import url('https://example.com/f.css');\n",
		);
		let entry = dir.write(
			"main.css",
			"@import './_b.css' layer(y);\n.a { color: red; }\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		assert_eq!(
			bundle.css,
			"@import url('https://example.com/f.css') layer(y);\n@layer y {\n/* b */\n}\n\n.a { color: red; }\n"
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn an_anonymous_layer_has_no_name_to_declare() {
		let dir = Dir::new("declare-anonymous");
		dir.write("a.css", "a{b:c}\n");
		let entry = dir.write("main.css", "@import 'a.css' layer;\n@layer two;\nx{y:z}\n");
		// Behavior change: the anonymous layer keeps its place in front of `two`, with a name.
		assert!(without_hash(&bundle(&entry, &[]).unwrap().css).starts_with(
			"@layer kamado-anonymous-#-1;\n@layer two;\n@layer kamado-anonymous-#-1 {\n"
		),);
		// assert!(bundle(&entry, &[]).unwrap().css.starts_with("@layer two;\n@layer {\n")); // previous
	}

	/// The CSS with `#` for the hash in the names of the anonymous layers.
	fn without_hash(css: &str) -> String {
		let mut out = String::new();
		for (i, part) in css.split("kamado-anonymous-").enumerate() {
			if i == 0 {
				out.push_str(part);
				continue;
			}
			let (hash, rest) = part.split_at(8);
			assert!(hash.bytes().all(|b| b.is_ascii_hexdigit()), "{hash}");
			out.push_str("kamado-anonymous-#");
			out.push_str(rest);
		}
		out
	}

	#[test]
	fn an_anonymous_layer_has_a_name_only_where_the_order_needs_it() {
		let dir = Dir::new("anonymous-name-needed");
		dir.write("a.css", ".a { top: 0; }\n");
		dir.write("b.css", ".b { top: 0; }\n");
		let entry = dir.write(
			"main.css",
			"@layer two;\n@import 'a.css' layer;\n@import 'b.css' layer(two);\n",
		);
		assert_eq!(
			bundle(&entry, &[]).unwrap().css,
			"@layer two;\n@layer {\n.a { top: 0; }\n}\n\n@layer two {\n.b { top: 0; }\n}\n\n"
		);
		// The one behind `two` comes after it anyway.
		dir.write(
			"main.css",
			"@import 'a.css' layer;\n@import 'two.css';\n@import 'b.css' layer;\n",
		);
		dir.write("two.css", "@layer two;\n");
		assert_eq!(
			without_hash(&bundle(&entry, &[]).unwrap().css),
			"@layer kamado-anonymous-#-1;\n@layer two;\n@layer kamado-anonymous-#-1 {\n.a { top: 0; }\n}\n\n\n@layer {\n.b { top: 0; }\n}\n\n"
		);
	}

	#[test]
	fn an_anonymous_block_of_an_imported_file_gets_a_name_behind_its_at_layer() {
		let dir = Dir::new("anonymous-block-name");
		dir.write(
			"a.css",
			"@layer p { @LAYER/**/{ .a { top: 0; } } }\n@layer { .b { top: 0; } }\n",
		);
		let entry = dir.write(
			"main.css",
			"@import 'a.css';\n@layer two, p.q;\n.x { top: 0; }\n",
		);
		let bundle = bundle(&entry, &[]).unwrap();
		assert_eq!(
			without_hash(&bundle.css),
			"@layer p.kamado-anonymous-#-1;\n@layer kamado-anonymous-#-2;\n@layer two, p.q;\n@layer p { @LAYER kamado-anonymous-#-1/**/{ .a { top: 0; } } }\n@layer kamado-anonymous-#-2 { .b { top: 0; } }\n\n.x { top: 0; }\n"
		);
		every_segment_is_a_copy(&bundle);
	}

	#[test]
	fn a_remote_import_in_an_anonymous_layer_is_in_the_layer_of_the_file() {
		let dir = Dir::new("anonymous-remote");
		dir.write(
			"a.css",
			"@layer q, p;\n@import url(https://example.com/a.css) layer(p);\n.a { top: 0; }\n",
		);
		let entry = dir.write("main.css", "@import 'a.css' layer;\n");
		let css = bundle(&entry, &[]).unwrap().css;
		let name = css
			.strip_prefix("@layer ")
			.and_then(|rest| rest.split_once(".q;"))
			.expect("the layer is declared first")
			.0;
		assert_eq!(
			css,
			format!(
				"@layer {name}.q;\n@import 'data:text/css;base64,{}' layer({name});\n@layer {name} {{\n@layer q, p;\n.a {{ top: 0; }}\n}}\n\n",
				base64(b"@import url(https://example.com/a.css) layer(p)")
			)
		);
		// Alone in the layer, it needs no name for it.
		dir.write("a.css", "@import url(https://example.com/a.css);\n");
		assert_eq!(
			bundle(&entry, &[]).unwrap().css.trim_end(),
			"@import url(https://example.com/a.css) layer;"
		);
	}

	#[test]
	fn the_names_of_the_anonymous_layers_of_two_bundles_are_not_the_same() {
		let dir = Dir::new("anonymous-hash");
		dir.write("a.css", ".a { top: 0; }\n");
		dir.write("b.css", ".b { top: 0; }\n");
		let one = dir.write("one.css", "@import 'a.css' layer;\n@layer two;\n");
		let other = dir.write("other.css", "@import 'b.css' layer;\n@layer two;\n");
		let first_line = |entry: &str| {
			let css = bundle(entry, &[]).unwrap().css;
			css.lines().next().unwrap_or_default().to_owned()
		};
		assert_ne!(first_line(&one), first_line(&other));
		assert_eq!(
			first_line(&one),
			first_line(&one),
			"each build has the same"
		);
	}

	#[test]
	fn the_layer_of_a_conditional_import_is_declared_under_its_condition() {
		let dir = Dir::new("declare-conditional");
		dir.write("a.css", "a{b:c}\n");
		let entry = dir.write(
			"main.css",
			"@import 'a.css' layer(one) screen;\n@layer two;\nx{y:z}\n",
		);
		assert!(
			bundle(&entry, &[])
				.unwrap()
				.css
				.starts_with("@media screen {\n@layer one;\n}\n@layer two;\n"),
		);
	}

	#[test]
	fn base64_is_the_standard_padded_encoding() {
		assert_eq!(base64(b""), "");
		assert_eq!(base64(b"M"), "TQ==");
		assert_eq!(base64(b"Ma"), "TWE=");
		assert_eq!(base64(b"Man"), "TWFu");
		assert_eq!(base64(b"Many hands"), "TWFueSBoYW5kcw==");
	}

	#[test]
	fn the_charset_of_an_imported_file_goes_on_top_when_the_entry_has_none() {
		let dir = Dir::new("charset-up");
		dir.write("a.css", "a{b:c}\n");
		dir.write("c.css", "@charset \"UTF-8\";\nc{d:e}\n");
		dir.write("main.css", "@import 'a.css';\n@import 'c.css';\nx{y:z}\n");
		assert_eq!(
			css(&dir, "main.css", &[]),
			"@charset \"UTF-8\";\na{b:c}\n\nc{d:e}\n\nx{y:z}\n"
		);
	}

	#[test]
	fn charsets_that_differ_are_an_error() {
		let dir = Dir::new("charset-clash");
		dir.write("c.css", "@charset \"UTF-8\";\nc{d:e}\n");
		let entry = dir.write("main.css", "@charset \"ascii\";\n@import 'c.css';\n");
		assert!(
			bundle(&entry, &[])
				.unwrap_err()
				.contains("Incompatible @charset")
		);
	}

	#[test]
	fn an_import_that_cannot_be_found_names_the_file_and_the_specifier() {
		let dir = Dir::new("missing");
		let entry = dir.write("main.css", "@import './nope.css';\n");
		let e = bundle(&entry, &[]).unwrap_err();
		assert_eq!(e, format!("{entry}: cannot resolve @import \"./nope.css\""));
	}
}
