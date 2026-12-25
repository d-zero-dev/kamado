//! Decoding and encoding of string literals.

/// The value of a JavaScript string literal (`raw` includes the quotes).
///
/// A malformed escape is kept as written: the parser has already accepted the literal. What is
/// decoded is every string the compiler and the meta reader take the value of: module specifiers,
/// the constants of `export const meta`, the keys of its objects, the literal attributes of JSX.
///
/// A `\u` escape of a high surrogate that is followed by one of a low surrogate is one
/// character, as it is to a JavaScript engine (`'\ud83d\ude00'` is `😀`), whichever way each is
/// written (`\uD83D` or `\u{D83D}`). A surrogate with no partner is kept as written.
///
/// # Example
///
/// ```
/// assert_eq!(kd_js::strings::decode(r"'\ud83d\ude00'"), "😀");
/// assert_eq!(kd_js::strings::decode(r"'\ud83d'"), r"\ud83d");
/// ```
#[must_use]
pub fn decode(raw: &str) -> String {
	decoded(raw).0
}

/// The value of a JavaScript string literal like [`decode`], or `None` if an escape in it is
/// kept as written, because it has no value that a Rust string can hold (a surrogate with no
/// partner) or is malformed. What is read from it is not the string a JavaScript
/// engine reads, and a caller that rewrites the literal has to leave it as it is.
///
/// # Example
///
/// ```
/// assert_eq!(kd_js::strings::decode_checked(r"'a\u00e9'"), Some("a\u{e9}".to_string()));
/// assert_eq!(kd_js::strings::decode_checked(r"'a\ud83d'"), None);
/// ```
#[must_use]
pub fn decode_checked(raw: &str) -> Option<String> {
	let (value, kept) = decoded(raw);
	(!kept).then_some(value)
}

/// The value of the literal, and whether an escape was kept as written.
fn decoded(raw: &str) -> (String, bool) {
	let mut kept = false;
	let inner = &raw[1..raw.len().saturating_sub(1).max(1)];
	let mut out = String::with_capacity(inner.len());
	let mut chars = inner.chars().peekable();
	while let Some(c) = chars.next() {
		if c != '\\' {
			out.push(c);
			continue;
		}
		let Some(e) = chars.next() else {
			kept = true;
			out.push('\\');
			break;
		};
		match e {
			'n' => out.push('\n'),
			't' => out.push('\t'),
			'r' => out.push('\r'),
			'b' => out.push('\u{8}'),
			'f' => out.push('\u{c}'),
			'v' => out.push('\u{b}'),
			'0' if !chars.peek().is_some_and(char::is_ascii_digit) => out.push('\0'),
			'x' => {
				let hex: String = chars.clone().take(2).collect();
				match u32::from_str_radix(&hex, 16).ok().and_then(char::from_u32) {
					Some(ch) if hex.len() == 2 => {
						out.push(ch);
						chars.nth(1);
					}
					_ => {
						kept = true;
						out.push_str("\\x");
					}
				}
			}
			'u' => match unicode_escape(chars.clone()) {
				Some((unit, len)) => {
					let pair = (0xd800..0xdc00)
						.contains(&unit)
						.then(|| low_surrogate(&chars, len));
					match pair.flatten() {
						Some((low, low_len)) => {
							let ch = 0x10000 + ((unit - 0xd800) << 10) + (low - 0xdc00);
							out.push(char::from_u32(ch).unwrap_or('\u{fffd}'));
							chars.nth(len + low_len - 1);
						}
						None => match char::from_u32(unit) {
							Some(ch) => {
								out.push(ch);
								chars.nth(len - 1);
							}
							// a surrogate that has no partner
							None => {
								kept = true;
								out.push_str("\\u");
							}
						},
					}
				}
				None => {
					kept = true;
					out.push_str("\\u");
				}
			},
			'\r' => {
				if chars.peek() == Some(&'\n') {
					chars.next();
				}
			}
			'\n' | '\u{2028}' | '\u{2029}' => {}
			other => out.push(other),
		}
	}
	(out, kept)
}

/// The code point of the `\u` escape whose digits start `rest` (`HHHH` or `{H…}`), and how many
/// characters of `rest` the digits take. `None` if they are not the digits of one. A surrogate is
/// a value here, not yet a character.
fn unicode_escape(rest: impl Iterator<Item = char> + Clone) -> Option<(u32, usize)> {
	let braced = rest.clone().next() == Some('{');
	let digits: String = if braced {
		rest.clone().skip(1).take_while(|&c| c != '}').collect()
	} else {
		rest.clone().take(4).collect()
	};
	let len = if braced {
		digits.chars().count() + 2
	} else {
		4
	};
	let ok = !digits.is_empty()
		&& digits.chars().all(|c| c.is_ascii_hexdigit())
		&& (braced || digits.len() == 4)
		// the closing brace of the braced form is there
		&& (!braced || rest.clone().nth(len - 1) == Some('}'));
	if !ok {
		return None;
	}
	Some((u32::from_str_radix(&digits, 16).ok()?, len))
}

/// The low surrogate that the escape right after the `skip` characters of `rest` spells, and how
/// many characters it takes with its `\u`: `None` if what follows is not the escape of one.
fn low_surrogate(
	rest: &std::iter::Peekable<std::str::Chars<'_>>,
	skip: usize,
) -> Option<(u32, usize)> {
	let mut after = rest.clone().skip(skip);
	if after.next()? != '\\' || after.next()? != 'u' {
		return None;
	}
	let (low, len) = unicode_escape(after)?;
	(0xdc00..0xe000).contains(&low).then_some((low, len + 2))
}

/// A JavaScript string literal (double quotes) for `text`.
///
/// # Example
///
/// ```
/// assert_eq!(kd_js::strings::quote("a\"b"), r#""a\"b""#);
/// ```
#[must_use]
pub fn quote(text: &str) -> String {
	quoted(text, '"', false)
}

/// A JavaScript string literal for `text` written with `quote` (`'` or `"`).
///
/// # Example
///
/// ```
/// assert_eq!(kd_js::strings::quote_with("it's", '\''), r"'it\'s'");
/// assert_eq!(kd_js::strings::quote_with("say \"hi\"", '"'), r#""say \"hi\"""#);
/// ```
#[must_use]
pub fn quote_with(text: &str, quote: char) -> String {
	quoted(text, quote, false)
}

/// A JavaScript string literal for `text` written with `quote` (`'` or `"`), where every
/// character that is not seen (`kd_jsonc::is_unseen`: the controls of C0 and C1, DEL, the
/// separators of lines and paragraphs, the bidirectional controls and the invisible
/// characters) is written as a `\uXXXX` escape, a surrogate pair beyond U+FFFF.
///
/// It differs from [`quote_with`] in those characters only. Why a function of its own: the output
/// of `quote` is the code that is generated, and a byte that changes there changes the
/// fingerprints of a build; this one is for what a person is shown in a diff (the values and the
/// paths that `kamado ui` and `kamado sync` write), where a character that is not seen must be
/// seen.
///
/// # Example
///
/// ```
/// assert_eq!(
///     kd_js::strings::quote_visible("a\u{202e}b", '\''),
///     r"'a\u202eb'"
/// );
/// ```
#[must_use]
pub fn quote_visible(text: &str, quote: char) -> String {
	quoted(text, quote, true)
}

fn quoted(text: &str, quote: char, visible: bool) -> String {
	// a delimiter other than `'` is `"`: any other character would not be a string literal that
	// escapes `${`
	let quote = if quote == '\'' { '\'' } else { '"' };
	let mut out = String::with_capacity(text.len() + 2);
	out.push(quote);
	for c in text.chars() {
		match c {
			c if c == quote => {
				out.push('\\');
				out.push(c);
			}
			'\\' => out.push_str("\\\\"),
			'\n' => out.push_str("\\n"),
			'\r' => out.push_str("\\r"),
			'\u{2028}' => out.push_str("\\u2028"),
			'\u{2029}' => out.push_str("\\u2029"),
			c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
			c if visible && kd_jsonc::is_unseen(c) => {
				kd_jsonc::push_escape(c, kd_jsonc::Escape::Json, &mut out);
			}
			c => out.push(c),
		}
	}
	out.push(quote);
	out
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn a_surrogate_pair_is_one_character() {
		assert_eq!(decode(r"'\ud83d\ude00'"), "😀");
		assert_eq!(decode(r"'a\uD834\uDD73b'"), "a\u{1d173}b");
		assert_eq!(decode(r"'\u{1f600}'"), "😀");
		// a surrogate that has no partner is kept as written
		assert_eq!(decode(r"'\ud83d'"), r"\ud83d");
		assert_eq!(decode(r"'\ud83dx'"), r"\ud83dx");
		assert_eq!(decode(r"'\ude00'"), r"\ude00");
		assert_eq!(decode(r"'\ud83d\u0041'"), r"\ud83dA");
		assert_eq!(decode(r"'\ude00\ud83d'"), r"\ude00\ud83d");
	}

	#[test]
	fn a_surrogate_pair_is_found_wherever_it_sits_and_however_each_half_is_written() {
		// a high surrogate with no partner before a pair, two low ones, and what follows a pair
		assert_eq!(decode(r"'\ud83d\ud83d\ude00'"), r"\ud83d😀");
		assert_eq!(decode(r"'\ude00\ude00'"), r"\ude00\ude00");
		assert_eq!(decode(r"'\ud83d\ude00x'"), "😀x");
		assert_eq!(decode(r"'\ud83d\ude00\ud83d\ude00'"), "😀😀");
		// a JavaScript engine reads these as the same string
		assert_eq!(decode(r"'\u{D83D}\uDE00'"), "😀");
		assert_eq!(decode(r"'\uD83D\u{DE00}'"), "😀");
		assert_eq!(decode(r"'\u{d83d}\u{de00}'"), "😀");
		assert_eq!(decode(r"'\u{d83d}'"), r"\u{d83d}");
		assert_eq!(decode(r"'\ud83d\u{41}'"), r"\ud83dA");
		// what is not the digits of an escape is kept as written
		assert_eq!(decode(r"'\ud83d\u+e00'"), r"\ud83d\u+e00");
		assert_eq!(decode(r"'\u{110000}'"), r"\u{110000}");
		assert_eq!(decode(r"'\u{}'"), r"\u{}");
	}

	#[test]
	fn a_control_character_without_a_name_in_json_is_written_as_u_xxxx() {
		// the tab and the backspace are `\u0009` and `\u0008` here, not `\t` and `\b` (the form of
		// JSON, which `kd_jsonc` writes)
		assert_eq!(
			quote_visible("a\tb\u{8}c\u{c}", '\''),
			r"'a\u0009b\u0008c\u000c'"
		);
		assert_eq!(quote_visible("a\tb", '\''), quote_with("a\tb", '\''));
		assert_eq!(quote("a\u{202e}"), "\"a\u{202e}\"");
	}

	#[test]
	fn a_literal_with_an_escape_that_is_kept_as_written_is_not_decoded_exactly() {
		assert_eq!(
			decode_checked(r"'a\u00e9\n\x41\ud83d\ude00'"),
			Some("aé\nA😀".to_string())
		);
		for kept in [
			r"'a\ud83d'",
			r"'\ude00'",
			r"'\ud83dx'",
			r"'\u{d83d}'",
			r"'\xZZ'",
			r"'\u12'",
		] {
			assert_eq!(decode_checked(kept), None, "{kept}");
			// `decode` gives the same text it always gave
			assert!(decode(kept).contains('\\'), "{kept}");
		}
	}

	#[test]
	fn a_visible_quote_round_trips_through_decode() {
		let s = "a'b\"c\\d\ne\u{2028}f\u{1}g日本\u{202e}\u{1d173}\u{85}\u{7f}\u{200d}😀";
		for q in ['\'', '"'] {
			assert_eq!(decode(&quote_visible(s, q)), s, "{q}");
		}
		assert_eq!(quote_visible("a'b\"", '\''), r#"'a\'b"'"#);
		assert_eq!(quote_visible("a'b\"", '"'), r#""a'b\"""#);
	}

	#[test]
	fn single_quoting_round_trips_through_decode() {
		let s = "a'b\"c\\d\ne\u{2028}f\u{1}g日本";
		assert_eq!(decode(&quote_with(s, '\'')), s);
		assert_eq!(decode(&quote_with(s, '"')), s);
	}

	#[test]
	fn escapes_are_decoded() {
		assert_eq!(decode(r#""a\nb\t\x41B\u{43}\0""#), "a\nb\tABC\0");
		assert_eq!(decode("'it\\'s'"), "it's");
		assert_eq!(decode("'a\\\nb'"), "ab");
	}

	#[test]
	fn quoting_round_trips_through_decode() {
		let s = "a\"b\\c\nd\u{2028}e\u{1}f日本";
		assert_eq!(decode(&quote(s)), s);
	}
}
