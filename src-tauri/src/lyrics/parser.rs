use serde::{Deserialize, Serialize};

use crate::security::sanitize::{sanitize_multiline, sanitize_single_line};

const MAX_LRC_CHARS: usize = 200_000;
const MAX_LINE_CHARS: usize = 512;
const MAX_OFFSET_MS: i64 = 30_000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricLine {
    pub time_ms: i64,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedLyrics {
    pub lines: Vec<LyricLine>,
    pub offset_ms: i64,
    pub is_synced: bool,
    pub plain_lines: Vec<String>,
    pub instrumental: bool,
}

/// Parse a timestamp token like "01:23.45", "1:23.456", "01:23:45", or "01:23".
fn parse_timestamp_ms(token: &str) -> Option<i64> {
    let token = token.trim();
    let (mins_str, rest) = token.split_once(':')?;
    if mins_str.is_empty() || !mins_str.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let mins: i64 = mins_str.parse().ok()?;
    if mins > 999 {
        return None;
    }

    let (secs_str, frac_ms) = if let Some((s, frac)) = rest.split_once('.').or_else(|| rest.split_once(':')) {
        if frac.is_empty() || !frac.chars().all(|c| c.is_ascii_digit()) {
            return None;
        }
        let ms = match frac.len() {
            1 => frac.parse::<i64>().ok()? * 100,
            2 => frac.parse::<i64>().ok()? * 10,
            3 => frac.parse::<i64>().ok()?,
            _ => frac[..3].parse::<i64>().ok()?,
        };
        (s, ms)
    } else {
        (rest, 0)
    };

    if secs_str.is_empty() || !secs_str.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let secs: i64 = secs_str.parse().ok()?;
    if secs >= 60 {
        return None;
    }

    Some(mins * 60_000 + secs * 1_000 + frac_ms)
}

/// Strip enhanced LRC inline word timestamps such as `<01:23.45>`.
fn strip_inline_timestamps(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();

    while let Some(c) = chars.next() {
        if c == '<' {
            let mut candidate = String::new();
            let mut closed = false;
            for inner in chars.by_ref() {
                if inner == '>' {
                    closed = true;
                    break;
                }
                candidate.push(inner);
                if candidate.len() > 16 {
                    break;
                }
            }
            if closed && parse_timestamp_ms(&candidate).is_some() {
                continue;
            }
            out.push('<');
            out.push_str(&candidate);
            if closed {
                out.push('>');
            }
        } else {
            out.push(c);
        }
    }

    out
}

/// Parse an LRC document into sorted, sanitized `ParsedLyrics`.
pub fn parse_lrc(raw: &str) -> ParsedLyrics {
    let clean = sanitize_multiline(raw, MAX_LRC_CHARS);
    let mut offset_ms: i64 = 0;
    let mut raw_entries: Vec<(i64, usize, String)> = Vec::new();

    for (line_idx, raw_line) in clean.lines().enumerate() {
        let trimmed = raw_line.trim();
        if trimmed.is_empty() {
            continue;
        }

        // Check for [offset:+/-ms] tag
        if let Some(rest) = trimmed.strip_prefix("[offset:").and_then(|s| s.strip_suffix(']')) {
            if let Ok(parsed) = rest.trim().parse::<i64>() {
                offset_ms = parsed.clamp(-MAX_OFFSET_MS, MAX_OFFSET_MS);
            }
            continue;
        }

        // Extract all leading [timestamp] tags
        let mut cursor = trimmed;
        let mut timestamps: Vec<i64> = Vec::new();

        while cursor.starts_with('[') {
            if let Some(close_idx) = cursor.find(']') {
                let tag_body = &cursor[1..close_idx];
                if let Some(ms) = parse_timestamp_ms(tag_body) {
                    timestamps.push(ms);
                    cursor = &cursor[close_idx + 1..];
                    continue;
                }
            }
            break;
        }

        if timestamps.is_empty() {
            continue;
        }

        let stripped = strip_inline_timestamps(cursor);
        let text = sanitize_single_line(&stripped, MAX_LINE_CHARS);

        for ts in timestamps {
            raw_entries.push((ts, line_idx, text.clone()));
        }
    }

    // Apply LRC offset tag (per spec: positive offset shifts lyrics earlier)
    for entry in &mut raw_entries {
        entry.0 = entry.0.saturating_sub(offset_ms).max(0);
    }

    raw_entries.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)));

    let lines: Vec<LyricLine> = raw_entries
        .into_iter()
        .map(|(time_ms, _, text)| LyricLine { time_ms, text })
        .collect();

    let is_synced = !lines.is_empty();
    ParsedLyrics {
        lines,
        offset_ms,
        is_synced,
        plain_lines: Vec::new(),
        instrumental: false,
    }
}

/// Build a `ParsedLyrics` representation for unsynced plain lyrics.
pub fn parse_plain_lyrics(raw: &str) -> ParsedLyrics {
    let clean = sanitize_multiline(raw, MAX_LRC_CHARS);
    let plain_lines: Vec<String> = clean
        .lines()
        .map(|line| sanitize_single_line(line, MAX_LINE_CHARS))
        .filter(|line| !line.is_empty())
        .collect();

    ParsedLyrics {
        lines: Vec::new(),
        offset_ms: 0,
        is_synced: false,
        plain_lines,
        instrumental: false,
    }
}

pub fn instrumental_lyrics() -> ParsedLyrics {
    ParsedLyrics {
        lines: Vec::new(),
        offset_ms: 0,
        is_synced: false,
        plain_lines: Vec::new(),
        instrumental: true,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_standard_and_millisecond_timestamps() {
        let lrc = "\
[ar:Artist]
[ti:Song]
[00:05.50]First line
[00:12.125]Second line
[01:02.0]Third line
[01:10]Fourth line
";
        let parsed = parse_lrc(lrc);
        assert!(parsed.is_synced);
        assert_eq!(parsed.lines.len(), 4);
        assert_eq!(parsed.lines[0], LyricLine { time_ms: 5_500, text: "First line".into() });
        assert_eq!(parsed.lines[1], LyricLine { time_ms: 12_125, text: "Second line".into() });
        assert_eq!(parsed.lines[2], LyricLine { time_ms: 62_000, text: "Third line".into() });
        assert_eq!(parsed.lines[3], LyricLine { time_ms: 70_000, text: "Fourth line".into() });
    }

    #[test]
    fn parses_multi_timestamp_chorus_lines_and_sorts() {
        let lrc = "\
[00:10.00][00:40.00]Chorus line
[00:20.00]Verse line
";
        let parsed = parse_lrc(lrc);
        assert_eq!(parsed.lines.len(), 3);
        assert_eq!(parsed.lines[0].time_ms, 10_000);
        assert_eq!(parsed.lines[1].time_ms, 20_000);
        assert_eq!(parsed.lines[1].text, "Verse line");
        assert_eq!(parsed.lines[2].time_ms, 40_000);
        assert_eq!(parsed.lines[2].text, "Chorus line");
    }

    #[test]
    fn applies_offset_and_clamps_to_zero() {
        let lrc = "\
[offset:500]
[00:00.20]Intro
[00:10.00]Drop
";
        let parsed = parse_lrc(lrc);
        assert_eq!(parsed.offset_ms, 500);
        assert_eq!(parsed.lines[0].time_ms, 0);
        assert_eq!(parsed.lines[1].time_ms, 9_500);
    }

    #[test]
    fn strips_enhanced_inline_timestamps_and_ignores_malformed_lines() {
        let lrc = "\
[bad:timestamp]Should ignore
[00:99.00]Invalid seconds
[00:08.00]<00:08.00>Hello <00:08.50>world!
";
        let parsed = parse_lrc(lrc);
        assert_eq!(parsed.lines.len(), 1);
        assert_eq!(parsed.lines[0].text, "Hello world!");
    }

    #[test]
    fn preserves_unicode_and_cjk_lyrics() {
        let lrc = "[00:03.20]夜に駆ける — 밤양갱\n";
        let parsed = parse_lrc(lrc);
        assert_eq!(parsed.lines.len(), 1);
        assert_eq!(parsed.lines[0].text, "夜に駆ける — 밤양갱");
    }
}
