//! The tokenizer. It is driven by the parser: it never decides whether `/`
//! starts a regular expression (the parser asks for a re-scan where an
//! expression is expected), never splits `>>` for type arguments (the parser
//! re-scans there too) and never reads template literals or JSX on its own.
//! That keeps every context decision in the one place that knows the grammar.

use std::fmt;

/// What a token is.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
	Eof,
	/// An identifier or a keyword; the parser compares the text. The text is as written: a name
	/// spelled with an escape is compared by [`ident_name`], which decodes it.
	Ident,
	/// `#name`.
	Private,
	Num,
	BigInt,
	Str,
	/// A punctuator; its text is in the token's `punct`.
	Punct,
	/// The opening backtick of a template literal.
	Backtick,
	/// A regular expression literal (only produced by [`Lexer::rescan_regex`]).
	Regex,
}

/// One token.
#[derive(Debug, Clone, Copy)]
pub struct Token {
	pub kind: Kind,
	pub start: usize,
	pub end: usize,
	/// A line terminator lies between the previous token and this one.
	pub nl_before: bool,
	/// The text of a punctuator, `""` for other kinds.
	pub punct: &'static str,
}

impl Token {
	pub const EOF: Token = Token {
		kind: Kind::Eof,
		start: 0,
		end: 0,
		nl_before: false,
		punct: "",
	};
}

/// A syntax error with the position it was found at.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SyntaxError {
	pub message: String,
	pub offset: usize,
	pub line: usize,
	pub column: usize,
}

impl fmt::Display for SyntaxError {
	fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
		write!(f, "{}:{}: {}", self.line, self.column, self.message)
	}
}

impl std::error::Error for SyntaxError {}

/// Line and column (both 1-based, columns in characters) of `offset`.
#[must_use]
pub fn position(src: &str, offset: usize) -> (usize, usize) {
	let upto = &src[..offset.min(src.len())];
	let line = upto.matches('\n').count() + 1;
	let column = upto.rsplit('\n').next().map_or(0, |l| l.chars().count()) + 1;
	(line, column)
}

pub struct Lexer<'s> {
	pub src: &'s str,
	bytes: &'s [u8],
	pub pos: usize,
}

const PUNCTS: [&str; 58] = [
	">>>=", "...", "===", "!==", "**=", "<<=", ">>=", ">>>", "&&=", "||=", "??=", "=>", "==", "!=",
	"<=", ">=", "&&", "||", "??", "?.", "++", "--", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=",
	"<<", ">>", "**", "{", "}", "(", ")", "[", "]", ";", ",", "<", ">", "+", "-", "*", "/", "%",
	"&", "|", "^", "!", "~", "?", ":", "=", ".", "@",
];

/// The name that the text of an identifier token spells: the text itself, or, if it has an
/// escape, the characters that the escapes spell (`m\u0065ta` is `meta`, as it is when the
/// module runs). The tokenizer refuses an escape that spells no identifier, so a token that came
/// from it always decodes; the text of anything else has to be checked by its reader.
///
/// # Example
///
/// ```
/// use kd_js::lexer::ident_name;
/// assert_eq!(ident_name(r"m\u0065ta"), "meta");
/// assert_eq!(ident_name("meta"), "meta");
/// ```
pub fn ident_name(text: &str) -> std::borrow::Cow<'_, str> {
	if text.contains('\\') {
		std::borrow::Cow::Owned(crate::strings::decode(&format!("\"{text}\"")))
	} else {
		std::borrow::Cow::Borrowed(text)
	}
}

/// Whether `c` can start an identifier: `$`, `_`, or a character with the Unicode property
/// ID_Start (what ECMAScript names for an identifier; the table is generated, from Node, by
/// `scripts/generate-js-identifier-table.mjs`).
pub fn is_id_start(c: char) -> bool {
	if c.is_ascii() {
		return c == '$' || c == '_' || c.is_ascii_alphabetic();
	}
	in_ranges(&crate::id_table::ID_START, c)
}

/// Whether `c` can be in an identifier after its first character: what starts one, a digit, or a
/// character with the property ID_Continue, and the zero width non-joiner and joiner (which
/// ECMAScript adds to ID_Continue).
pub fn is_id_part(c: char) -> bool {
	if c.is_ascii() {
		return c == '$' || c == '_' || c.is_ascii_alphanumeric();
	}
	c == '\u{200C}' || c == '\u{200D}' || in_ranges(&crate::id_table::ID_CONTINUE, c)
}

/// Whether `c` is in one of the inclusive ranges, which are in order and do not overlap.
fn in_ranges(ranges: &[(u32, u32)], c: char) -> bool {
	let c = c as u32;
	ranges
		.binary_search_by(|&(first, last)| {
			if last < c {
				std::cmp::Ordering::Less
			} else if first > c {
				std::cmp::Ordering::Greater
			} else {
				std::cmp::Ordering::Equal
			}
		})
		.is_ok()
}

fn is_line_terminator(c: char) -> bool {
	matches!(c, '\n' | '\r' | '\u{2028}' | '\u{2029}')
}

fn is_js_space(c: char) -> bool {
	matches!(
		c,
		' ' | '\t' | '\u{0B}' | '\u{0C}' | '\u{A0}' | '\u{FEFF}' | '\u{1680}' | '\u{2000}'
			..='\u{200A}' | '\u{202F}' | '\u{205F}' | '\u{3000}'
	)
}

impl<'s> Lexer<'s> {
	#[must_use]
	pub fn new(src: &'s str) -> Lexer<'s> {
		let mut lexer = Lexer {
			src,
			bytes: src.as_bytes(),
			pos: 0,
		};
		// A hashbang is a comment on the first line.
		if src.starts_with("#!") {
			lexer.pos = src.find(['\n', '\r']).unwrap_or(src.len());
		}
		lexer
	}

	pub fn error(&self, offset: usize, message: impl Into<String>) -> SyntaxError {
		let (line, column) = position(self.src, offset);
		SyntaxError {
			message: message.into(),
			offset,
			line,
			column,
		}
	}

	fn char_at(&self, at: usize) -> Option<char> {
		self.src.get(at..)?.chars().next()
	}

	/// Skips white space and comments; whether a line terminator was seen.
	fn skip_trivia(&mut self) -> Result<bool, SyntaxError> {
		let mut newline = false;
		loop {
			let Some(&b) = self.bytes.get(self.pos) else {
				return Ok(newline);
			};
			match b {
				b' ' | b'\t' | 0x0B | 0x0C => self.pos += 1,
				b'\n' | b'\r' => {
					newline = true;
					self.pos += 1;
				}
				b'/' => match self.bytes.get(self.pos + 1) {
					Some(b'/') => {
						self.pos += 2;
						while let Some(c) = self.char_at(self.pos) {
							if is_line_terminator(c) {
								break;
							}
							self.pos += c.len_utf8();
						}
					}
					Some(b'*') => {
						let start = self.pos;
						self.pos += 2;
						loop {
							match self.bytes.get(self.pos) {
								None => return Err(self.error(start, "unterminated comment")),
								Some(b'*') if self.bytes.get(self.pos + 1) == Some(&b'/') => {
									self.pos += 2;
									break;
								}
								Some(_) => {
									let c = self.char_at(self.pos).unwrap_or(' ');
									if is_line_terminator(c) {
										newline = true;
									}
									self.pos += c.len_utf8();
								}
							}
						}
					}
					_ => return Ok(newline),
				},
				b if b >= 0x80 => {
					let c = self.char_at(self.pos).unwrap_or(' ');
					if is_js_space(c) {
						self.pos += c.len_utf8();
					} else if is_line_terminator(c) {
						newline = true;
						self.pos += c.len_utf8();
					} else {
						return Ok(newline);
					}
				}
				_ => return Ok(newline),
			}
		}
	}

	/// The next token.
	///
	/// # Errors
	///
	/// A [`SyntaxError`] for an unterminated string or comment, or a
	/// character that starts no token.
	#[allow(clippy::should_implement_trait)]
	pub fn next(&mut self) -> Result<Token, SyntaxError> {
		let nl_before = self.skip_trivia()?;
		let start = self.pos;
		let make = |kind, end, punct| Token {
			kind,
			start,
			end,
			nl_before,
			punct,
		};
		let Some(&b) = self.bytes.get(start) else {
			return Ok(make(Kind::Eof, start, ""));
		};
		match b {
			b'0'..=b'9' => return self.number(start, nl_before),
			b'.' if self.bytes.get(start + 1).is_some_and(u8::is_ascii_digit) => {
				return self.number(start, nl_before);
			}
			b'"' | b'\'' => {
				self.pos = self.string(start, b)?;
				return Ok(make(Kind::Str, self.pos, ""));
			}
			b'`' => {
				self.pos = start + 1;
				return Ok(make(Kind::Backtick, self.pos, ""));
			}
			b'#' => {
				let mut end = start + 1;
				// the name after `#` may start with an escape, which is no `is_id_start` character
				// by itself: `ident_end` checks what it spells
				let first = self.char_at(end);
				if first.is_some_and(|c| is_id_start(c) || c == '\\') {
					end = self.ident_end(end)?;
					self.pos = end;
					return Ok(make(Kind::Private, end, ""));
				}
				return Err(self.error(start, "unexpected `#`"));
			}
			_ => {}
		}
		if let Some(c) = self.char_at(start)
			&& (is_id_start(c) || c == '\\')
		{
			let end = self.ident_end(start)?;
			self.pos = end;
			return Ok(make(Kind::Ident, end, ""));
		}
		for p in PUNCTS {
			if self.src[start..].starts_with(p) {
				// `?.` followed by a digit is `?` then `.5`.
				if p == "?." && self.bytes.get(start + 2).is_some_and(u8::is_ascii_digit) {
					continue;
				}
				self.pos = start + p.len();
				return Ok(make(Kind::Punct, self.pos, p));
			}
		}
		Err(self.error(
			start,
			format!(
				"unexpected character {:?}",
				self.char_at(start).unwrap_or('\0')
			),
		))
	}

	/// The end of the identifier that starts at `from` (whose first character the caller has
	/// checked, unless it is a backslash).
	///
	/// A character may be spelled as an escape (a backslash, `u` and the code of the character,
	/// four digits or braces). The escape that is accepted is the one JavaScript accepts: the code
	/// must be a character that can be in an identifier at that place. A text that only looks like an
	/// escape (`a\u0020b`, `\uZZZZ`, a lone surrogate, `a\x61`) is a syntax error, as it is in
	/// JavaScript, so a reader of the source never takes it for the name that it does not
	/// spell. Reading the escape character by character also keeps the end of the token on the
	/// boundary of a character.
	fn ident_end(&self, from: usize) -> Result<usize, SyntaxError> {
		let mut end = from;
		while let Some(c) = self.char_at(end) {
			if is_id_part(c) {
				end += c.len_utf8();
			} else if c == '\\' {
				let (spelled, next) = self.escape_at(end)?;
				let allowed = if end == from {
					is_id_start(spelled)
				} else {
					is_id_part(spelled)
				};
				if !allowed {
					return Err(self.error(
						end,
						"this escape spells a character that cannot be in an identifier here",
					));
				}
				end = next;
			} else {
				break;
			}
		}
		Ok(end)
	}

	/// The character that the escape at `at` (a backslash) spells in an identifier, and where
	/// the escape ends.
	fn escape_at(&self, at: usize) -> Result<(char, usize), SyntaxError> {
		let bad = || {
			self.error(
				at,
				"an escape in an identifier is `\\u` and four hexadecimal digits, or `\\u{` and the code of a character in braces",
			)
		};
		// What the escape is made of, to say where it ends: the backslash and the `u`, then the
		// digits (and the braces around them).
		const OPENING: usize = "\\u".len();
		let body = self.src[at + 1..].strip_prefix('u').ok_or_else(bad)?;
		let (digits, consumed) = match body.strip_prefix('{') {
			Some(braced) => {
				// the digits end at the first character that is none, so that a `\u{` without its
				// brace is refused without a look at the rest of the source
				let digits_len = braced
					.find(|c: char| !c.is_ascii_hexdigit())
					.filter(|&n| braced[n..].starts_with('}'))
					.ok_or_else(bad)?;
				(
					&braced[..digits_len],
					OPENING + "{".len() + digits_len + "}".len(),
				)
			}
			None => {
				let digits = body.get(..4).ok_or_else(bad)?;
				(digits, OPENING + digits.len())
			}
		};
		if digits.is_empty() || !digits.bytes().all(|b| b.is_ascii_hexdigit()) {
			return Err(bad());
		}
		let spelled = u32::from_str_radix(digits, 16)
			.ok()
			.and_then(char::from_u32)
			.ok_or_else(bad)?;
		Ok((spelled, at + consumed))
	}

	fn number(&mut self, start: usize, nl_before: bool) -> Result<Token, SyntaxError> {
		let b = self.bytes;
		let mut i = start;
		let mut kind = Kind::Num;
		if b[i] == b'0' && matches!(b.get(i + 1), Some(b'x' | b'X' | b'o' | b'O' | b'b' | b'B')) {
			i += 2;
			while b
				.get(i)
				.is_some_and(|c| c.is_ascii_alphanumeric() || *c == b'_')
			{
				i += 1;
			}
			if b[i - 1] == b'n' {
				kind = Kind::BigInt;
			}
		} else {
			while b.get(i).is_some_and(|c| c.is_ascii_digit() || *c == b'_') {
				i += 1;
			}
			if b.get(i) == Some(&b'n') {
				i += 1;
				kind = Kind::BigInt;
			} else {
				if b.get(i) == Some(&b'.') {
					i += 1;
					while b.get(i).is_some_and(|c| c.is_ascii_digit() || *c == b'_') {
						i += 1;
					}
				}
				if matches!(b.get(i), Some(b'e' | b'E')) {
					let mut j = i + 1;
					if matches!(b.get(j), Some(b'+' | b'-')) {
						j += 1;
					}
					if b.get(j).is_some_and(u8::is_ascii_digit) {
						i = j;
						while b.get(i).is_some_and(|c| c.is_ascii_digit() || *c == b'_') {
							i += 1;
						}
					}
				}
			}
		}
		if self.char_at(i).is_some_and(is_id_start) {
			return Err(self.error(i, "an identifier cannot directly follow a number"));
		}
		self.pos = i;
		Ok(Token {
			kind,
			start,
			end: i,
			nl_before,
			punct: "",
		})
	}

	fn string(&self, start: usize, quote: u8) -> Result<usize, SyntaxError> {
		let mut i = start + 1;
		loop {
			match self.bytes.get(i) {
				None | Some(b'\n' | b'\r') => {
					return Err(self.error(start, "unterminated string"));
				}
				Some(b'\\') => {
					// An escaped line break (including CRLF) continues the string.
					i += 1;
					if self.bytes.get(i) == Some(&b'\r') && self.bytes.get(i + 1) == Some(&b'\n') {
						i += 1;
					}
					i += self.char_at(i).map_or(1, char::len_utf8);
				}
				Some(&c) if c == quote => return Ok(i + 1),
				Some(_) => i += self.char_at(i).map_or(1, char::len_utf8),
			}
		}
	}

	/// Re-scans the current `/` or `/=` token as a regular expression
	/// literal. `start` is the token's start.
	///
	/// # Errors
	///
	/// A [`SyntaxError`] for an unterminated literal.
	pub fn rescan_regex(&mut self, start: usize, nl_before: bool) -> Result<Token, SyntaxError> {
		let mut i = start + 1;
		let mut in_class = false;
		loop {
			let Some(c) = self.char_at(i) else {
				return Err(self.error(start, "unterminated regular expression"));
			};
			if is_line_terminator(c) {
				return Err(self.error(start, "unterminated regular expression"));
			}
			i += c.len_utf8();
			match c {
				'\\' => i += self.char_at(i).map_or(0, char::len_utf8),
				'[' => in_class = true,
				']' => in_class = false,
				'/' if !in_class => break,
				_ => {}
			}
		}
		while self.char_at(i).is_some_and(is_id_part) {
			i += self.char_at(i).map_or(1, char::len_utf8);
		}
		self.pos = i;
		Ok(Token {
			kind: Kind::Regex,
			start,
			end: i,
			nl_before,
			punct: "",
		})
	}

	/// Re-scans a token that starts with `>` as just `>` (so that `>>` in
	/// `Array<Array<T>>` closes one type argument list at a time).
	pub fn split_gt(&mut self, tok: Token) -> Token {
		self.pos = tok.start + 1;
		Token {
			kind: Kind::Punct,
			start: tok.start,
			end: tok.start + 1,
			nl_before: tok.nl_before,
			punct: ">",
		}
	}

	/// Scans one template chunk starting at `from` (just after a backtick or
	/// a `}`): the end of the chunk's text and whether it ended with `${`
	/// (`false`: with the closing backtick). `pos` is left after the
	/// terminator.
	///
	/// # Errors
	///
	/// A [`SyntaxError`] for an unterminated template.
	pub fn template_chunk(&mut self, from: usize) -> Result<(usize, bool), SyntaxError> {
		let mut i = from;
		loop {
			match self.bytes.get(i) {
				None => return Err(self.error(from, "unterminated template literal")),
				Some(b'\\') => {
					i += 1;
					i += self.char_at(i).map_or(1, char::len_utf8);
				}
				Some(b'`') => {
					self.pos = i + 1;
					return Ok((i, false));
				}
				Some(b'$') if self.bytes.get(i + 1) == Some(&b'{') => {
					self.pos = i + 2;
					return Ok((i, true));
				}
				Some(_) => i += self.char_at(i).map_or(1, char::len_utf8),
			}
		}
	}

	/// The text of a token.
	#[must_use]
	pub fn text(&self, tok: Token) -> &'s str {
		&self.src[tok.start..tok.end]
	}
}

#[cfg(test)]
mod tests {
	use super::*;

	fn tokens(src: &str) -> Vec<(Kind, String)> {
		let mut lexer = Lexer::new(src);
		let mut out = Vec::new();
		loop {
			let tok = lexer.next().unwrap();
			if tok.kind == Kind::Eof {
				return out;
			}
			out.push((tok.kind, lexer.text(tok).to_owned()));
		}
	}

	/// The first error of reading all of `src`, or `None` if it is read to the end.
	fn first_error(src: &str) -> Option<SyntaxError> {
		let mut lexer = Lexer::new(src);
		loop {
			match lexer.next() {
				Ok(tok) if tok.kind == Kind::Eof => return None,
				Ok(_) => {}
				Err(e) => return Some(e),
			}
		}
	}

	#[test]
	fn punctuators_are_matched_longest_first() {
		let t = tokens("a >>>= b ?? c ?.d ... =>");
		let texts: Vec<&str> = t.iter().map(|(_, s)| s.as_str()).collect();
		assert_eq!(texts, ["a", ">>>=", "b", "??", "c", "?.", "d", "...", "=>"]);
	}

	#[test]
	fn optional_chain_before_a_digit_is_a_conditional() {
		let texts: Vec<String> = tokens("a?.5:1").into_iter().map(|(_, s)| s).collect();
		assert_eq!(texts, ["a", "?", ".5", ":", "1"]);
	}

	#[test]
	fn numbers_strings_and_bigints() {
		let t = tokens("0x1F 1_000 .5e-3 10n 'a\\'b' \"c\"");
		let kinds: Vec<Kind> = t.iter().map(|(k, _)| *k).collect();
		assert_eq!(
			kinds,
			[
				Kind::Num,
				Kind::Num,
				Kind::Num,
				Kind::BigInt,
				Kind::Str,
				Kind::Str
			]
		);
	}

	#[test]
	fn comments_and_newlines_are_trivia_with_a_newline_flag() {
		let mut lexer = Lexer::new("a // x\n/* y\n */ b /* z */ c");
		let a = lexer.next().unwrap();
		let b = lexer.next().unwrap();
		let c = lexer.next().unwrap();
		assert!(!a.nl_before);
		assert!(b.nl_before);
		assert!(!c.nl_before);
	}

	#[test]
	fn a_slash_is_a_punctuator_until_the_parser_rescans_it() {
		let mut lexer = Lexer::new("/ab[/]c/gi.test");
		let slash = lexer.next().unwrap();
		assert_eq!(slash.punct, "/");
		let re = lexer.rescan_regex(slash.start, false).unwrap();
		assert_eq!(lexer.text(re), "/ab[/]c/gi");
	}

	#[test]
	fn template_chunks_stop_at_substitutions_and_the_closing_backtick() {
		let mut lexer = Lexer::new("`a${b}c`");
		let tick = lexer.next().unwrap();
		assert_eq!(tick.kind, Kind::Backtick);
		let (end, more) = lexer.template_chunk(tick.end).unwrap();
		assert_eq!((end, more), (2, true));
		let b = lexer.next().unwrap();
		assert_eq!(lexer.text(b), "b");
		let close = lexer.next().unwrap();
		assert_eq!(close.punct, "}");
		let (end, more) = lexer.template_chunk(close.end).unwrap();
		assert_eq!((end, more), (7, false));
	}

	#[test]
	fn errors_carry_a_line_and_column() {
		let mut lexer = Lexer::new("a\n  'oops");
		lexer.next().unwrap();
		let err = lexer.next().unwrap_err();
		assert_eq!((err.line, err.column), (2, 3));
	}

	#[test]
	fn an_identifier_may_spell_a_character_as_an_escape() {
		for src in [
			r"\u0061",
			r"\u{61}bc",
			r"a\u200d",
			r"a\u0062c",
			r"a\u0030",
			r"\u{0000061}",
			r"\u0024a",
			r"\u005fa",
			r"a\u0300",
		] {
			assert_eq!(tokens(src), [(Kind::Ident, src.to_owned())], "{src}");
		}
		for src in [r"#a\u0062", r"#\u0061", r"#\u{61}b"] {
			assert_eq!(tokens(src), [(Kind::Private, src.to_owned())], "{src}");
		}
	}

	#[test]
	fn the_characters_of_an_identifier_are_the_ones_of_id_start_and_id_continue() {
		// as `a²` is no name in JavaScript (U+00B2 is a number, not a letter) and `a·` is one
		// (U+00B7 continues an identifier, as it does in Catalan)
		for src in [
			"a\u{b7}",
			r"a\u00b7",
			r"\u2118",
			"\u{2118}",
			"\u{1d49c}x",
			"a\u{1d7d8}",
			r"a\u{1d7d8}",
			"変数1",
			"\u{e9}t\u{e9}",
		] {
			assert_eq!(tokens(src), [(Kind::Ident, src.to_owned())], "{src:?}");
		}
		for src in [
			"a\u{b2}",
			r"a\u00b2",
			"\u{1d7d8}a",
			r"\u{1d7d8}a",
			"\u{b7}a",
			r"\u00b7a",
			"a\u{2118}\u{d7}",
		] {
			let outcome = first_error(src);
			assert!(outcome.is_some(), "{src:?} was accepted as an identifier");
		}
	}

	#[test]
	fn what_starts_an_identifier_and_what_continues_it() {
		// the middle dot, the superscript two, the zero width joiner and a combining mark only
		// continue; a letter of the supplementary planes, and `\u{2118}` (which ID_Start has as
		// Other_ID_Start), start
		for (c, start, part) in [
			('a', true, true),
			('$', true, true),
			('_', true, true),
			('7', false, true),
			('-', false, false),
			('\u{b7}', false, true),
			('\u{b2}', false, false),
			('\u{200c}', false, true),
			('\u{200d}', false, true),
			('\u{300}', false, true),
			('\u{2118}', true, true),
			('\u{1d49c}', true, true),
			('\u{1d7d8}', false, true),
			('\u{d7}', false, false),
			('\u{10ffff}', false, false),
		] {
			assert_eq!(is_id_start(c), start, "start: U+{:x}", c as u32);
			assert_eq!(is_id_part(c), part, "part: U+{:x}", c as u32);
		}
		assert!(first_error("\u{200d}a").is_some());
		assert!(first_error("a\u{200d}").is_none());
	}

	#[test]
	fn the_search_in_the_ranges_finds_what_a_linear_search_finds() {
		use crate::id_table::{ID_CONTINUE, ID_START};
		// both ends of every range, and the characters next to them: the places where a
		// binary search is wrong when it is
		for table in [&ID_START[..], &ID_CONTINUE[..]] {
			let linear = |code: u32| {
				table
					.iter()
					.any(|&(first, last)| first <= code && code <= last)
			};
			for &(first, last) in table {
				for code in [first - 1, first, last, last + 1] {
					if let Some(c) = char::from_u32(code) {
						assert_eq!(in_ranges(table, c), linear(code), "U+{code:x}");
					}
				}
			}
			assert!(!in_ranges(table, '\u{7f}'));
			assert!(!in_ranges(table, char::MAX));
		}
	}

	#[test]
	fn the_tables_of_id_start_and_id_continue_are_in_order() {
		use crate::id_table::{ID_CONTINUE, ID_START};
		for table in [&ID_START[..], &ID_CONTINUE[..]] {
			assert!(table[0].0 >= 0x80, "ASCII is not in the table");
			for range in table {
				assert!(range.0 <= range.1);
			}
			for pair in table.windows(2) {
				assert!(pair[0].1 + 1 < pair[1].0, "{pair:?} overlap or touch");
			}
		}
		// every start is a continuation
		for &(first, last) in &ID_START {
			for code in first..=last {
				assert!(is_id_part(char::from_u32(code).unwrap()), "U+{code:x}");
			}
		}
	}

	#[test]
	fn an_escape_that_is_no_identifier_character_is_a_syntax_error_at_the_escape() {
		// JavaScript refuses all of these. The tokenizer must neither take them for an
		// identifier nor cut a multi-byte character in two (`\u` followed by a wide character).
		// The offset is where the escape starts.
		for (src, at) in [
			(r"a\u0020b", 1),
			(r"\u0031a", 0),
			(r"a\uZZZZ", 1),
			(r"\uZZZZ", 0),
			(r"\uD83D", 0),
			(r"a\u{D800}", 1),
			(r"a\u{110000}", 1),
			(r"a\u{FFFFFFFFF}", 1),
			(r"a\u{}", 1),
			(r"a\u{zz}", 1),
			(r"a\u{61 }", 1),
			(r"a\u{61", 1),
			(r"a\u{", 1),
			(r"a\u12", 1),
			(r"a\u", 1),
			(r"a\", 1),
			(r"\", 0),
			(r"\ a", 0),
			(r"\u+061", 0),
			(r"\u200d", 0),
			(r"\u0300", 0),
			("a\\u\u{65e5}\u{672c}", 1),
			("\\u\u{65e5}\u{672c}", 0),
			(r"\x", 0),
			(r"a\x61", 1),
			(r"#a\u0020b", 2),
			(r"#\u0020", 1),
			(r"#\u0031", 1),
		] {
			let err = first_error(src).unwrap_or_else(|| panic!("{src:?} was accepted"));
			assert_eq!((err.line, err.offset), (1, at), "{src:?}");
		}
	}

	#[test]
	fn unicode_identifiers_and_a_hashbang_are_accepted() {
		let t = tokens("#!/usr/bin/env node\nconst 変数 = 1;");
		assert_eq!(t[0].1, "const");
		assert_eq!(t[1].1, "変数");
	}
}
