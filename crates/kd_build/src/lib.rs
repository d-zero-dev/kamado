//! Incremental build manifest: verifying traces with stat-first fingerprints.
//!
//! Each output records the input it came from, an environment digest, its
//! own byte size and, for every file the compilation read, a fingerprint
//! `(size, mtime, sha256)`. On the next build an output is skipped when the
//! environment matches, the output file is still there with the same size
//! and every dependency still has the same content.
//!
//! Why stat first: hashing 100k inputs on every run reads gigabytes. A file
//! whose size and mtime are unchanged is accepted without reading it; only a
//! file whose stat changed is hashed, and a hash that still matches (a
//! `touch`, a checkout) counts as unchanged and the stored mtime is refreshed.
//!
//! Why a missing dependency is still recorded: a template that probes for an
//! optional file depends on its absence. Creating the file later must
//! invalidate the output, so the sentinel `missing` is stored as its hash.
//!
//! The manifest lives outside the project tree by default (OS temp dir,
//! namespaced by the project root) so nothing has to be git-ignored; a
//! different version, corrupt data or any malformed entry means "full
//! rebuild" rather than a bad skip. The file is binary (see [`binary`]); the
//! JSON of [`Manifest::to_json`] is for looking at it.

use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::UNIX_EPOCH;

use kd_jsonc::Value;

pub mod binary;

/// Bump when the format or the meaning of recorded data changes.
pub const MANIFEST_VERSION: u64 = 6;

/// Recorded as the hash of a dependency that could not be read.
pub const MISSING_FILE_HASH: &str = "missing";

const FILE_NAME: &str = "build-manifest.bin";

/// Fingerprint of one dependency at the time the output was built.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct Dep {
	pub size: u64,
	pub mtime_sec: i64,
	pub mtime_nsec: u32,
	/// 64 lowercase hex characters, or [`MISSING_FILE_HASH`].
	pub hash: String,
}

/// Reads a file and fingerprints exactly the bytes returned.
///
/// The stat is taken **before** the read. Why: if the file is edited between
/// the two, the recorded mtime is older than the file's real mtime, so the
/// next build sees a stat mismatch, re-hashes, finds different content and
/// rebuilds. Fingerprinting after the output was written (as a separate
/// step) would instead record the new mtime for output built from old bytes,
/// and every later build would report "cached" forever.
///
/// # Example
///
/// ```no_run
/// let (bytes, dep) = kd_build::read_with_fingerprint("/site/src/index.html").unwrap();
/// assert_eq!(dep.size, bytes.len() as u64);
/// ```
pub fn read_with_fingerprint(path: &str) -> io::Result<(Vec<u8>, Dep)> {
	let (size, sec, nsec) = stat(path)
		.ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, format!("cannot stat {path}")))?;
	let bytes = fs::read(path)?;
	let hash = kd_hash::to_hex(&kd_hash::sha256(&bytes));
	Ok((
		bytes,
		Dep {
			size,
			mtime_sec: sec,
			mtime_nsec: nsec,
			hash,
		},
	))
}

/// Whether the file at `path` still has the size and mtime that `dep` recorded (one
/// `stat`, no read). Why: a reader that keeps the bytes of a file can ask this to know
/// whether to read it again.
///
/// # Example
///
/// ```no_run
/// let (_, dep) = kd_build::read_with_fingerprint("/site/logo.png").unwrap();
/// assert!(kd_build::stat_matches("/site/logo.png", &dep));
/// ```
#[must_use]
pub fn stat_matches(path: &str, dep: &Dep) -> bool {
	stat(path).is_some_and(|(size, sec, nsec)| {
		size == dep.size && sec == dep.mtime_sec && nsec == dep.mtime_nsec
	})
}

impl Dep {
	/// The fingerprint of a dependency that does not exist.
	#[must_use]
	pub fn missing() -> Dep {
		Dep {
			size: 0,
			mtime_sec: 0,
			mtime_nsec: 0,
			hash: MISSING_FILE_HASH.to_string(),
		}
	}

	fn is_missing(&self) -> bool {
		self.hash == MISSING_FILE_HASH
	}
}

/// One output's verifying trace.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Entry {
	pub input_path: String,
	pub env: String,
	pub output_size: u64,
	/// Every file the compilation read, including the input itself.
	pub deps: BTreeMap<String, Dep>,
	/// Warnings of the build that wrote this output: re-emitted when the output is
	/// `cached` so a cause that is still there is not silent on the next run.
	pub warnings: Vec<String>,
	/// Characters that became `?` inside `<script>` or `<style>` under Shift_JIS.
	/// Kept so a cached page still feeds the aggregated Shift_JIS warning.
	pub replaced_chars: Vec<char>,
	/// What the includes of the page left to report, when there is anything. Boxed because
	/// nearly every entry has none, and a site has as many entries as pages.
	pub include_notes: Option<Box<IncludeNotes>>,
	/// What of `data` the output depends on. Not part of `env`: a change to a key the
	/// page never read must not rebuild it.
	pub data: DataDeps,
}

/// What the includes of a page left to report. Kept in the manifest so a cached page
/// still feeds the warnings that name the pages of each cause once.
///
/// # Example
///
/// ```
/// assert_eq!(kd_build::IncludeNotes::boxed(Vec::new(), Vec::new()), None);
/// let notes = kd_build::IncludeNotes::boxed(Vec::new(), vec!["/a.html".to_owned()]);
/// assert_eq!(notes.unwrap().unexpanded, ["/a.html"]);
/// ```
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct IncludeNotes {
	/// The messages of the includes that could not be read and were skipped.
	pub failures: Vec<String>,
	/// The paths of the `@include` comments that no preset expanded.
	pub unexpanded: Vec<String>,
}

impl IncludeNotes {
	/// The notes as an entry holds them: `None` when both lists are empty.
	///
	/// # Example
	///
	/// ```
	/// let notes = kd_build::IncludeNotes::boxed(vec!["cannot include".to_owned()], Vec::new());
	/// assert!(notes.is_some());
	/// ```
	#[must_use]
	pub fn boxed(failures: Vec<String>, unexpanded: Vec<String>) -> Option<Box<IncludeNotes>> {
		(!failures.is_empty() || !unexpanded.is_empty()).then(|| {
			Box::new(IncludeNotes {
				failures,
				unexpanded,
			})
		})
	}
}

/// The `data` keys a page that JavaScript renders depends on, with the hash of
/// each at the time the output was written.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub enum DataDeps {
	/// Not a page that reads `data` (HTML, or nothing recorded).
	#[default]
	None,
	/// Every key: the page listed them, failed, or was never traced. The hash is
	/// that of the whole `data`.
	All(String),
	/// The top-level keys the page read, in the order of the first read, each with
	/// its hash (an absent key has the hash of nothing, see `kd_core::data`).
	Keys(Vec<(String, String)>),
}

/// Verifying traces keyed by output path.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Manifest {
	pub entries: BTreeMap<String, Entry>,
}

/// `<basename>-<16 hex of sha256(root)>`: readable and unique per project.
fn cache_namespace(root_dir: &str) -> String {
	let base = root_dir
		.trim_end_matches('/')
		.rsplit('/')
		.next()
		.unwrap_or("");
	let base = if base.is_empty() { "root" } else { base };
	let sanitized: String = base
		.chars()
		.map(|c| {
			if c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '-') {
				c
			} else {
				'_'
			}
		})
		.collect();
	let hash = kd_hash::to_hex(&kd_hash::sha256(root_dir.as_bytes()));
	format!("{sanitized}-{}", &hash[..16])
}

/// Resolves the cache directory: `cache_dir` (relative to the root when not
/// absolute) or `<temp_dir>/kamado/<namespace>`.
///
/// # Example
///
/// ```
/// assert_eq!(kd_build::cache_dir_in("/tmp", "/proj", Some("/abs/cache")), "/abs/cache");
/// assert_eq!(kd_build::cache_dir_in("/tmp", "/proj", Some(".cache")), "/proj/.cache");
/// assert!(kd_build::cache_dir_in("/tmp", "/proj", None).starts_with("/tmp/kamado/proj-"));
/// ```
#[must_use]
pub fn cache_dir_in(temp_dir: &str, root_dir: &str, cache_dir: Option<&str>) -> String {
	match cache_dir {
		Some(dir) if dir.starts_with('/') => dir.to_string(),
		Some(dir) => format!("{}/{dir}", root_dir.trim_end_matches('/')),
		None => format!(
			"{}/kamado/{}",
			temp_dir.trim_end_matches('/'),
			cache_namespace(root_dir)
		),
	}
}

/// [`cache_dir_in`] with the OS temp directory.
#[must_use]
pub fn cache_dir(root_dir: &str, cache_dir: Option<&str>) -> String {
	let temp = std::env::temp_dir();
	cache_dir_in(&temp.to_string_lossy(), root_dir, cache_dir)
}

/// Path of the manifest file inside a cache directory.
#[must_use]
pub fn manifest_path(cache_dir: &str) -> String {
	format!("{}/{FILE_NAME}", cache_dir.trim_end_matches('/'))
}

/// Tells apart the temporary files of one process: two threads writing the
/// same target at once must not write the same temporary file, or the rename
/// that comes second finds nothing to move.
static TEMP_SERIAL: AtomicU64 = AtomicU64::new(0);

/// Tells apart processes whose ids are the same: containers with their own
/// process ids can share one cache directory on a volume.
fn process_nonce() -> u64 {
	use std::hash::{BuildHasher, Hasher};
	static NONCE: OnceLock<u64> = OnceLock::new();
	// The keys of a `RandomState` are random for each process.
	*NONCE.get_or_init(|| {
		std::collections::hash_map::RandomState::new()
			.build_hasher()
			.finish()
	})
}

/// A new name for a temporary file of `target`, next to it.
fn temp_path(target: &Path) -> PathBuf {
	let serial = TEMP_SERIAL.fetch_add(1, Ordering::Relaxed);
	let mut name = target.as_os_str().to_os_string();
	name.push(format!(
		".tmp-{}-{:016x}-{serial}",
		std::process::id(),
		process_nonce()
	));
	PathBuf::from(name)
}

/// Replaces `target` with `bytes` atomically: writes a temporary file next to
/// it, then renames it over `target`. A reader sees the old file or the new
/// one, never a part. When several writers race, the last rename wins and no
/// one fails; there is no lock. The directory of `target` must exist.
///
/// The temporary file is named
/// `<target>.tmp-<process id>-<random number of the process>-<serial>`, the
/// serial counting the writes of the process, so that neither other processes
/// nor other threads write it. It is removed when the write or the rename
/// fails.
///
/// # Errors
///
/// The I/O error of the write or the rename.
///
/// # Examples
///
/// ```
/// let dir = std::env::temp_dir().join(format!("kd_build_doc_{}", std::process::id()));
/// std::fs::create_dir_all(&dir).unwrap();
/// let target = dir.join("cache.bin");
/// kd_build::write_atomically(&target, b"new").unwrap();
/// assert_eq!(std::fs::read(&target).unwrap(), b"new");
/// # std::fs::remove_dir_all(&dir).unwrap();
/// ```
pub fn write_atomically(target: &Path, bytes: &[u8]) -> io::Result<()> {
	let temp = temp_path(target);
	let written = fs::write(&temp, bytes).and_then(|()| fs::rename(&temp, target));
	if written.is_err() {
		let _ = fs::remove_file(&temp);
	}
	written
}

impl Manifest {
	/// Loads a manifest. `None` when the file is missing, unreadable, corrupt,
	/// of another version, or has any malformed entry: all mean "full rebuild".
	#[must_use]
	pub fn load(path: &str) -> Option<Manifest> {
		binary::decode(&fs::read(path).ok()?)
	}

	/// Writes the manifest atomically ([`write_atomically`]): when several
	/// builds write at once, the last one wins.
	///
	/// # Errors
	///
	/// An I/O error, or `InvalidData` for a fingerprint that is not a SHA-256.
	pub fn save(&self, path: &str) -> io::Result<()> {
		let target = Path::new(path);
		if let Some(parent) = target.parent() {
			fs::create_dir_all(parent)?;
		}
		let bytes = binary::encode(self).ok_or_else(|| {
			io::Error::new(io::ErrorKind::InvalidData, "a fingerprint is not a SHA-256")
		})?;
		write_atomically(target, &bytes)
	}

	/// Compact JSON. Numbers that do not fit a double exactly (mtime in
	/// nanoseconds) are split into seconds and nanoseconds.
	#[must_use]
	pub fn to_json(&self) -> String {
		let entries = self
			.entries
			.iter()
			.map(|(output, e)| {
				let deps = e
					.deps
					.iter()
					.map(|(p, d)| {
						(
							p.clone(),
							Value::Array(vec![
								Value::Number(d.size as f64),
								Value::Number(d.mtime_sec as f64),
								Value::Number(f64::from(d.mtime_nsec)),
								Value::String(d.hash.clone()),
							]),
						)
					})
					.collect();
				let warnings = e
					.warnings
					.iter()
					.map(|w| Value::String(w.clone()))
					.collect();
				let replaced: String = e.replaced_chars.iter().collect();
				let data = match &e.data {
					DataDeps::None => None,
					DataDeps::All(hash) => Some(Value::String(hash.clone())),
					DataDeps::Keys(keys) => Some(Value::Object(
						keys.iter()
							.map(|(k, h)| (k.clone(), Value::String(h.clone())))
							.collect(),
					)),
				};
				let mut fields = vec![
					("inputPath".to_string(), Value::String(e.input_path.clone())),
					("env".to_string(), Value::String(e.env.clone())),
					(
						"outputSize".to_string(),
						Value::Number(e.output_size as f64),
					),
					("deps".to_string(), Value::Object(deps)),
					("warnings".to_string(), Value::Array(warnings)),
					("replacedChars".to_string(), Value::String(replaced)),
				];
				let notes = e.include_notes.as_deref();
				for (name, list) in [
					("includeFailures", notes.map(|n| &n.failures)),
					("unexpandedIncludes", notes.map(|n| &n.unexpanded)),
				] {
					// Left out when there is nothing, as `data` is.
					if let Some(list) = list.filter(|l| !l.is_empty()) {
						fields.push((
							name.to_string(),
							Value::Array(list.iter().map(|s| Value::String(s.clone())).collect()),
						));
					}
				}
				if let Some(data) = data {
					fields.push(("data".to_string(), data));
				}
				(output.clone(), Value::Object(fields))
			})
			.collect();
		Value::Object(vec![
			(
				"version".to_string(),
				Value::Number(MANIFEST_VERSION as f64),
			),
			("entries".to_string(), Value::Object(entries)),
		])
		.to_json()
	}
}

/// `(size, mtime_sec, mtime_nsec)` of a file, or `None` when it is missing or
/// not a file: what a fingerprint compares first.
///
/// # Example
///
/// ```no_run
/// let (size, _sec, _nsec) = kd_build::file_stat("/site/src/index.html").unwrap();
/// println!("{size} bytes");
/// ```
#[must_use]
pub fn file_stat(path: &str) -> Option<(u64, i64, u32)> {
	stat(path)
}

/// `(size, mtime_sec, mtime_nsec)` of a file, or `None` when it cannot be stat'ed.
fn stat(path: &str) -> Option<(u64, i64, u32)> {
	let meta = fs::metadata(path).ok()?;
	if !meta.is_file() {
		return None;
	}
	let mtime = meta.modified().ok()?;
	let (sec, nsec) = match mtime.duration_since(UNIX_EPOCH) {
		Ok(d) => (d.as_secs() as i64, d.subsec_nanos()),
		Err(e) => {
			let d = e.duration();
			(-(d.as_secs() as i64), d.subsec_nanos())
		}
	};
	Some((meta.len(), sec, nsec))
}

/// What `stat` found: size and modification time, or nothing.
type Stat = Option<(u64, i64, u32)>;

/// Memoizing fingerprinter for one build: a file referenced by many outputs
/// (a layout, a component) is stat'ed and hashed once. Safe to share across
/// pool threads.
#[derive(Default)]
pub struct Fingerprinter {
	memo: Mutex<HashMap<String, Dep>>,
	/// What `stat` said about a file the first time it was asked: the same
	/// shared component is a dependency of every page, and asking the file
	/// system once per page is the cost of an up-to-date build.
	stats: Mutex<HashMap<String, Stat>>,
}

impl Fingerprinter {
	#[must_use]
	pub fn new() -> Fingerprinter {
		Fingerprinter::default()
	}

	/// Current fingerprint of `path` (stat + content hash), memoized.
	pub fn fingerprint(&self, path: &str) -> Dep {
		if let Some(d) = self
			.memo
			.lock()
			.unwrap_or_else(|e| e.into_inner())
			.get(path)
		{
			return d.clone();
		}
		let dep = match (stat(path), fs::read(path)) {
			(Some((size, sec, nsec)), Ok(bytes)) => Dep {
				size,
				mtime_sec: sec,
				mtime_nsec: nsec,
				hash: kd_hash::to_hex(&kd_hash::sha256(&bytes)),
			},
			_ => Dep::missing(),
		};
		self.memo
			.lock()
			.unwrap_or_else(|e| e.into_inner())
			.insert(path.to_string(), dep.clone());
		dep
	}

	/// Whether `path` still has the content that `recorded` fingerprints
	/// (the file is read only when its stat changed).
	///
	/// # Example
	///
	/// ```no_run
	/// let fp = kd_build::Fingerprinter::new();
	/// let (_, dep) = kd_build::read_with_fingerprint("/site/src/a.tsx").unwrap();
	/// assert!(fp.unchanged("/site/src/a.tsx", &dep));
	/// ```
	#[must_use]
	pub fn unchanged(&self, path: &str, recorded: &Dep) -> bool {
		!matches!(self.verify(path, recorded), Verified::Changed)
	}

	/// `stat`, asked of the file system once per path for the life of the
	/// fingerprinter.
	fn stat_once(&self, path: &str) -> Option<(u64, i64, u32)> {
		if let Some(known) = self
			.stats
			.lock()
			.unwrap_or_else(|e| e.into_inner())
			.get(path)
		{
			return *known;
		}
		let seen = stat(path);
		self.stats
			.lock()
			.unwrap_or_else(|e| e.into_inner())
			.insert(path.to_owned(), seen);
		seen
	}

	/// Checks a recorded dependency against the file system, reading the
	/// file only when its stat changed.
	fn verify(&self, path: &str, recorded: &Dep) -> Verified {
		match self.stat_once(path) {
			None => {
				if recorded.is_missing() {
					Verified::Same
				} else {
					Verified::Changed
				}
			}
			Some((size, sec, nsec)) => {
				if recorded.is_missing() {
					return Verified::Changed;
				}
				if size == recorded.size && sec == recorded.mtime_sec && nsec == recorded.mtime_nsec
				{
					return Verified::Same;
				}
				let current = self.fingerprint(path);
				if current.hash == recorded.hash && !current.is_missing() {
					Verified::Moved(current)
				} else {
					Verified::Changed
				}
			}
		}
	}
}

/// What a recorded dependency turned out to be.
enum Verified {
	/// As recorded.
	Same,
	/// The content is as recorded but the stat moved (a `touch`, a checkout):
	/// the fingerprint to record now.
	Moved(Dep),
	Changed,
}

/// Outcome of checking one recorded output.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Verdict {
	/// Nothing changed at all: the entry is current as it is (and need not
	/// be copied to be kept).
	Unchanged,
	/// The content is as recorded but a modification time moved. The entry
	/// carries the refreshed fingerprints and should be stored again.
	UpToDate(Entry),
	/// Something changed (or nothing can be verified): compile again.
	Stale,
}

/// Decides whether `output_path` can be skipped.
///
/// Stale when: the environment digest differs, the input path differs, no
/// dependency was recorded (nothing to verify — safe side), the output file
/// is missing or has another size, or any dependency's content changed.
///
/// # Example
///
/// ```no_run
/// let manifest = kd_build::Manifest::load("/tmp/kamado/x/build-manifest.bin").unwrap_or_default();
/// let fp = kd_build::Fingerprinter::new();
/// if let Some(entry) = manifest.entries.get("/site/htdocs/index.html") {
///     match kd_build::check(entry, "/site/htdocs/index.html", "/site/src/index.tsx", "env-digest", &fp) {
///         kd_build::Verdict::Unchanged | kd_build::Verdict::UpToDate(_) => println!("cached"),
///         kd_build::Verdict::Stale => println!("rebuild"),
///     }
/// }
/// ```
#[must_use]
pub fn check(
	entry: &Entry,
	output_path: &str,
	input_path: &str,
	env: &str,
	fingerprinter: &Fingerprinter,
) -> Verdict {
	match stat(output_path) {
		Some((size, _, _)) if size == entry.output_size => {}
		_ => return Verdict::Stale,
	}
	check_inputs(entry, input_path, env, fingerprinter)
}

/// Like [`check`] but without looking at the output file: for output that is
/// kept in memory (the dev server writes nothing).
///
/// # Example
///
/// ```no_run
/// let fp = kd_build::Fingerprinter::new();
/// # let entry: kd_build::Entry = unimplemented!();
/// match kd_build::check_inputs(&entry, "/site/src/index.html", "env-digest", &fp) {
///     kd_build::Verdict::Unchanged | kd_build::Verdict::UpToDate(_) => println!("serve from memory"),
///     kd_build::Verdict::Stale => println!("compile again"),
/// }
/// ```
#[must_use]
pub fn check_inputs(
	entry: &Entry,
	input_path: &str,
	env: &str,
	fingerprinter: &Fingerprinter,
) -> Verdict {
	if entry.env != env || entry.input_path != input_path || entry.deps.is_empty() {
		return Verdict::Stale;
	}
	let mut moved: Vec<(&String, Dep)> = Vec::new();
	for (path, recorded) in &entry.deps {
		match fingerprinter.verify(path, recorded) {
			Verified::Same => {}
			Verified::Moved(dep) => moved.push((path, dep)),
			Verified::Changed => return Verdict::Stale,
		}
	}
	if moved.is_empty() {
		return Verdict::Unchanged;
	}
	let mut deps = entry.deps.clone();
	for (path, dep) in moved {
		deps.insert(path.clone(), dep);
	}
	Verdict::UpToDate(Entry {
		input_path: entry.input_path.clone(),
		env: entry.env.clone(),
		output_size: entry.output_size,
		deps,
		warnings: entry.warnings.clone(),
		replaced_chars: entry.replaced_chars.clone(),
		include_notes: entry.include_notes.clone(),
		data: entry.data.clone(),
	})
}

#[cfg(test)]
mod tests {
	use super::*;
	use std::thread;
	use std::time::Duration;

	fn temp_root(name: &str) -> String {
		let dir = std::env::temp_dir().join(format!("kd_build_{name}_{}", std::process::id()));
		let _ = fs::remove_dir_all(&dir);
		fs::create_dir_all(&dir).unwrap();
		dir.to_string_lossy().to_string()
	}

	/// The names of the entries of a directory, sorted.
	fn names_in(dir: &str) -> Vec<String> {
		let mut names: Vec<String> = fs::read_dir(dir)
			.unwrap()
			.map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
			.collect();
		names.sort();
		names
	}

	fn write(root: &str, rel: &str, content: &[u8]) -> String {
		let p = format!("{root}/{rel}");
		fs::create_dir_all(Path::new(&p).parent().unwrap()).unwrap();
		fs::write(&p, content).unwrap();
		p
	}

	#[test]
	fn cache_dir_namespacing() {
		let a = cache_dir_in("/tmp", "/work/project-a", None);
		let b = cache_dir_in("/tmp", "/work/project-b", None);
		assert!(a.starts_with("/tmp/kamado/project-a-"));
		assert_ne!(a, b);
		assert_eq!(a, cache_dir_in("/tmp", "/work/project-a", None));
		assert_eq!(a.len(), "/tmp/kamado/project-a-".len() + 16);
		// Unsafe characters in the basename are replaced; the hash keeps it unique.
		assert!(
			cache_dir_in("/tmp", "/work/my site (2026)", None)
				.starts_with("/tmp/kamado/my_site__2026_-")
		);
		assert!(cache_dir_in("/tmp", "/", None).starts_with("/tmp/kamado/root-"));
		assert_eq!(cache_dir_in("/tmp/", "/p", Some("/abs")), "/abs");
		assert_eq!(
			cache_dir_in("/tmp", "/p/", Some(".kamado/cache")),
			"/p/.kamado/cache"
		);
		assert_eq!(manifest_path("/abs/"), "/abs/build-manifest.bin");
	}

	fn sample() -> Manifest {
		let mut deps = BTreeMap::new();
		deps.insert(
			"/in/index.tsx".to_string(),
			Dep {
				size: 123,
				mtime_sec: 1_700_000_000,
				mtime_nsec: 123_456_789,
				hash: "a".repeat(64),
			},
		);
		deps.insert("/in/optional.json".to_string(), Dep::missing());
		let mut entries = BTreeMap::new();
		entries.insert(
			"/out/index.html".to_string(),
			Entry {
				input_path: "/in/index.tsx".to_string(),
				env: "b".repeat(64),
				output_size: 456,
				deps,
				warnings: vec!["a warning".to_owned()],
				replaced_chars: vec!['〜'],
				include_notes: None,
				data: DataDeps::None,
			},
		);
		Manifest { entries }
	}

	#[test]
	fn the_json_view_shows_what_a_page_read_of_the_data() {
		let mut m = sample();
		let entry = m.entries.get_mut("/out/index.html").unwrap();
		entry.data = DataDeps::Keys(vec![("posts".to_owned(), "c".repeat(64))]);
		assert!(
			m.to_json()
				.ends_with(&format!(r#""data":{{"posts":"{}"}}}}}}}}"#, "c".repeat(64)))
		);
		let entry = m.entries.get_mut("/out/index.html").unwrap();
		entry.data = DataDeps::All("d".repeat(64));
		assert!(
			m.to_json()
				.ends_with(&format!(r#""data":"{}"}}}}}}"#, "d".repeat(64)))
		);
	}

	#[test]
	fn json_view_is_stable_and_the_file_round_trips() {
		let m = sample();
		assert_eq!(
			m.to_json(),
			// Behavior change: the manifest is version 6
			r#"{"version":6,"entries":{"/out/index.html":{"inputPath":"/in/index.tsx","env":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","outputSize":456,"deps":{"/in/index.tsx":[123,1700000000,123456789,"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"],"/in/optional.json":[0,0,0,"missing"]},"warnings":["a warning"],"replacedChars":"〜"}}}"#,
			// Behavior change: the manifest is version 5
			// r#"{"version":5,"entries":{"/out/index.html":{"inputPath":"/in/index.tsx","env":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","outputSize":456,"deps":{"/in/index.tsx":[123,1700000000,123456789,"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"],"/in/optional.json":[0,0,0,"missing"]},"warnings":["a warning"],"replacedChars":"〜"}}}"#, // previous
			// r#"{"version":4,"entries":{"/out/index.html":{"inputPath":"/in/index.tsx","env":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","outputSize":456,"deps":{"/in/index.tsx":[123,1700000000,123456789,"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"],"/in/optional.json":[0,0,0,"missing"]},"warnings":["a warning"],"replacedChars":"〜"}}}"#, // previous
		);
		let root = temp_root("roundtrip");
		let path = manifest_path(&format!("{root}/nested/cache"));
		m.save(&path).unwrap();
		assert_eq!(Manifest::load(&path), Some(m));
		assert!(!Path::new(&format!("{path}.tmp-{}", std::process::id())).exists());
		let _ = fs::remove_dir_all(&root);
	}

	#[test]
	fn threads_of_one_process_saving_a_manifest_at_once_all_succeed() {
		let m = sample();
		let root = temp_root("threads");
		let path = manifest_path(&format!("{root}/cache"));
		let barrier = std::sync::Barrier::new(8);
		let results: Vec<io::Result<()>> = std::thread::scope(|s| {
			let handles: Vec<_> = (0..8)
				.map(|_| {
					s.spawn(|| {
						barrier.wait();
						(0..20).try_for_each(|_| m.save(&path))
					})
				})
				.collect();
			handles.into_iter().map(|h| h.join().unwrap()).collect()
		});
		assert!(results.iter().all(Result::is_ok), "{results:?}");
		assert_eq!(Manifest::load(&path), Some(m));
		assert_eq!(names_in(&format!("{root}/cache")), ["build-manifest.bin"]);
		let _ = fs::remove_dir_all(&root);
	}

	#[test]
	fn write_atomically_replaces_the_file_and_leaves_no_temporary_file() {
		let root = temp_root("atomic");
		fs::create_dir_all(format!("{root}/sub")).unwrap();
		let target = format!("{root}/sub/file.bin");
		write_atomically(Path::new(&target), b"one").unwrap();
		write_atomically(Path::new(&target), b"two").unwrap();
		assert_eq!(fs::read(&target).unwrap(), b"two");
		assert_eq!(names_in(&format!("{root}/sub")), ["file.bin"]);
		let _ = fs::remove_dir_all(&root);
	}

	#[test]
	fn a_failed_rename_leaves_no_temporary_file() {
		let root = temp_root("atomic_fail");
		// A directory with an entry cannot be replaced by a file.
		write(&root, "target/keep", b"x");
		let target = format!("{root}/target");
		assert!(write_atomically(Path::new(&target), b"new").is_err());
		assert_eq!(names_in(&root), ["target"]);
		let _ = fs::remove_dir_all(&root);
	}

	#[test]
	fn a_target_in_a_missing_directory_is_an_error_and_creates_nothing() {
		let root = temp_root("atomic_missing");
		let target = format!("{root}/missing/file.bin");
		let error = write_atomically(Path::new(&target), b"new").unwrap_err();
		assert_eq!(error.kind(), io::ErrorKind::NotFound);
		assert_eq!(names_in(&root), Vec::<String>::new());
		let _ = fs::remove_dir_all(&root);
	}

	#[test]
	fn the_temporary_file_is_named_after_the_target_and_the_process() {
		let target = Path::new("/cache/file.bin");
		let mut name = target.as_os_str().to_os_string();
		name.push(format!(".tmp-{}-", std::process::id()));
		let prefix = name.to_string_lossy().into_owned();
		let first = temp_path(target).to_string_lossy().into_owned();
		let second = temp_path(target).to_string_lossy().into_owned();
		assert!(first.starts_with(&prefix), "{first}");
		assert_ne!(first, second);
		// The random number of the process is the same in every name.
		assert_eq!(first[..prefix.len() + 16], second[..prefix.len() + 16]);
	}

	#[test]
	fn load_returns_none_for_missing_corrupt_or_foreign_manifests() {
		let root = temp_root("load");
		assert_eq!(Manifest::load(&format!("{root}/nope.bin")), None);
		let p = write(&root, "corrupt.bin", b"{not a manifest");
		assert_eq!(Manifest::load(&p), None);
		let p = write(&root, "empty-file.bin", b"");
		assert_eq!(Manifest::load(&p), None);
		// The JSON of an earlier version is not read as a manifest.
		let p = write(&root, "v2.bin", br#"{"version":2,"entries":{}}"#);
		assert_eq!(Manifest::load(&p), None);
		// A good file cut short.
		let good = binary::encode(&sample()).unwrap();
		let p = write(&root, "cut.bin", &good[..good.len() / 2]);
		assert_eq!(Manifest::load(&p), None);
		let p = write(
			&root,
			"empty.bin",
			&binary::encode(&Manifest::default()).unwrap(),
		);
		assert_eq!(Manifest::load(&p), Some(Manifest::default()));
		let _ = fs::remove_dir_all(&root);
	}

	#[test]
	fn read_with_fingerprint_describes_the_bytes_it_returned() {
		let root = temp_root("rwf");
		let a = write(&root, "a.txt", b"alpha");
		let (bytes, dep) = read_with_fingerprint(&a).unwrap();
		assert_eq!(bytes, b"alpha");
		assert_eq!(dep.size, 5);
		assert_eq!(
			dep.hash,
			"8ed3f6ad685b959ead7022518e1af76cd816f8e8ec7ccdda1ed4018e8f2223f8"
		);
		let err = read_with_fingerprint(&format!("{root}/nowhere")).unwrap_err();
		assert_eq!(err.kind(), io::ErrorKind::NotFound);
		assert!(Dep::missing().is_missing());
		let _ = fs::remove_dir_all(&root);
	}

	#[test]
	fn fingerprinter_hashes_bytes_and_memoizes() {
		let root = temp_root("fp");
		let a = write(&root, "a.txt", b"alpha");
		let fp = Fingerprinter::new();
		let first = fp.fingerprint(&a);
		// echo -n 'alpha' | shasum -a 256
		assert_eq!(
			first.hash,
			"8ed3f6ad685b959ead7022518e1af76cd816f8e8ec7ccdda1ed4018e8f2223f8"
		);
		assert_eq!(first.size, 5);
		fs::write(&a, b"changed").unwrap();
		assert_eq!(
			fp.fingerprint(&a),
			first,
			"memoized for the duration of one build"
		);
		assert_eq!(fp.fingerprint(&format!("{root}/nowhere")), Dep::missing());
		// Byte-distinct invalid UTF-8 must not collide.
		let b1 = write(&root, "b1", &[0xC3, 0x28]);
		let b2 = write(&root, "b2", &[0xC4, 0x28]);
		assert_ne!(fp.fingerprint(&b1).hash, fp.fingerprint(&b2).hash);
		let _ = fs::remove_dir_all(&root);
	}

	fn build_entry(input: &str, deps: &[&str], output: &str, env: &str) -> Entry {
		let fp = Fingerprinter::new();
		let mut map = BTreeMap::new();
		for d in deps {
			map.insert(d.to_string(), fp.fingerprint(d));
		}
		Entry {
			input_path: input.to_string(),
			env: env.to_string(),
			output_size: fs::metadata(output).map(|m| m.len()).unwrap_or(0),
			deps: map,
			warnings: Vec::new(),
			replaced_chars: Vec::new(),
			include_notes: None,
			data: DataDeps::None,
		}
	}

	#[test]
	fn check_accepts_unchanged_and_detects_every_kind_of_change() {
		let root = temp_root("check");
		let input = write(&root, "in/page.tsx", b"<p>page</p>");
		let layout = write(&root, "in/layout.tsx", b"<html/>");
		let optional = format!("{root}/in/optional.json");
		let output = write(&root, "out/page.html", b"<html><p>page</p></html>");
		let entry = build_entry(&input, &[&input, &layout, &optional], &output, "env1");
		assert!(entry.deps[&optional].is_missing());

		// Unchanged.
		let fp = Fingerprinter::new();
		assert!(matches!(
			check(&entry, &output, &input, "env1", &fp),
			Verdict::Unchanged
		));

		// Different env / input path / no deps.
		assert_eq!(check(&entry, &output, &input, "env2", &fp), Verdict::Stale);
		assert_eq!(
			check(&entry, &output, "/elsewhere.tsx", "env1", &fp),
			Verdict::Stale
		);
		let mut nodeps = entry.clone();
		nodeps.deps.clear();
		assert_eq!(check(&nodeps, &output, &input, "env1", &fp), Verdict::Stale);

		// Output missing or resized.
		assert_eq!(
			check(
				&entry,
				&format!("{root}/out/gone.html"),
				&input,
				"env1",
				&fp
			),
			Verdict::Stale
		);
		fs::write(&output, b"<html></html>").unwrap();
		assert_eq!(
			check(&entry, &output, &input, "env1", &Fingerprinter::new()),
			Verdict::Stale
		);
		fs::write(&output, b"<html><p>page</p></html>").unwrap();

		// A dependency that was missing now exists.
		fs::write(&optional, b"{}").unwrap();
		assert_eq!(
			check(&entry, &output, &input, "env1", &Fingerprinter::new()),
			Verdict::Stale
		);
		fs::remove_file(&optional).unwrap();

		// A dependency's content changed (same size).
		fs::write(&layout, b"<body/>").unwrap();
		assert_eq!(
			check(&entry, &output, &input, "env1", &Fingerprinter::new()),
			Verdict::Stale
		);
		let _ = fs::remove_dir_all(&root);
	}

	#[test]
	fn check_rehashes_when_only_the_mtime_moved_and_refreshes_it() {
		let root = temp_root("touch");
		let input = write(&root, "in/page.tsx", b"same content");
		let output = write(&root, "out/page.html", b"out");
		let entry = build_entry(&input, &[&input], &output, "env");
		let before = entry.deps[&input].clone();

		// Rewrite identical bytes after a pause so the mtime differs.
		thread::sleep(Duration::from_millis(20));
		fs::write(&input, b"same content").unwrap();
		let now = stat(&input).unwrap();
		assert!(
			(now.1, now.2) != (before.mtime_sec, before.mtime_nsec),
			"mtime must have moved for this test"
		);

		match check(&entry, &output, &input, "env", &Fingerprinter::new()) {
			Verdict::UpToDate(refreshed) => {
				let dep = &refreshed.deps[&input];
				assert_eq!(dep.hash, before.hash);
				assert_eq!(
					(dep.mtime_sec, dep.mtime_nsec),
					(now.1, now.2),
					"stored mtime is refreshed"
				);
			}
			Verdict::Unchanged => panic!("a moved mtime must be reported so it can be stored"),
			Verdict::Stale => panic!("identical content must not be stale"),
		}
		let _ = fs::remove_dir_all(&root);
	}

	#[test]
	fn check_skips_hashing_when_stat_is_unchanged() {
		let root = temp_root("stat_only");
		let input = write(&root, "in/a.tsx", b"abc");
		let output = write(&root, "out/a.html", b"x");
		let mut entry = build_entry(&input, &[&input], &output, "env");
		// Corrupt the recorded hash: if `check` hashed the file it would see a mismatch.
		entry.deps.get_mut(&input).unwrap().hash = "0".repeat(64);
		assert!(matches!(
			check(&entry, &output, &input, "env", &Fingerprinter::new()),
			Verdict::Unchanged
		));
		let _ = fs::remove_dir_all(&root);
	}
}
