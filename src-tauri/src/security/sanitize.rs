use url::Url;

/// Returns true if the character is a Unicode bidirectional control character
/// that could spoof displayed text direction.
fn is_bidi_control(c: char) -> bool {
    matches!(
        c,
        '\u{200E}' | '\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2066}'..='\u{2069}' | '\u{061C}'
    )
}

/// Sanitize a single-line string (track title, artist, lyric line) by stripping
/// control characters, newlines, and bidi spoofing characters, then truncating safely.
pub fn sanitize_single_line(input: &str, max_chars: usize) -> String {
    let mut out = String::with_capacity(input.len().min(max_chars));
    let mut count = 0usize;
    let mut prev_was_space = false;

    for ch in input.chars() {
        if count >= max_chars {
            break;
        }
        if is_bidi_control(ch) || ch == '\0' {
            continue;
        }
        if ch.is_control() {
            if matches!(ch, '\n' | '\r' | '\t') && !prev_was_space && !out.is_empty() {
                out.push(' ');
                count += 1;
                prev_was_space = true;
            }
            continue;
        }
        if ch.is_whitespace() {
            if !prev_was_space && !out.is_empty() {
                out.push(' ');
                count += 1;
                prev_was_space = true;
            }
            continue;
        }
        out.push(ch);
        count += 1;
        prev_was_space = false;
    }

    out.trim_end().to_string()
}

/// Sanitize multi-line text (e.g., raw LRC or plain lyrics) preserving LF line breaks
/// while removing control characters, NUL bytes, and bidi overrides.
pub fn sanitize_multiline(input: &str, max_chars: usize) -> String {
    let mut out = String::with_capacity(input.len().min(max_chars));
    let mut count = 0usize;

    for ch in input.chars() {
        if count >= max_chars {
            break;
        }
        if is_bidi_control(ch) || ch == '\0' || ch == '\r' {
            continue;
        }
        if ch == '\n' {
            out.push('\n');
            count += 1;
            continue;
        }
        if ch.is_control() {
            continue;
        }
        out.push(ch);
        count += 1;
    }

    out
}

/// Validate a Spotify Client ID (ASCII alphanumeric, 16..=64 chars).
pub fn validate_spotify_client_id(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(String::new());
    }
    if !(16..=64).contains(&trimmed.len()) {
        return Err("Spotify Client ID must be between 16 and 64 characters.".into());
    }
    if !trimmed.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err("Spotify Client ID must contain only ASCII letters and digits.".into());
    }
    Ok(trimmed.to_string())
}

/// Validate that an external URL uses HTTPS and points to an allowlisted host.
pub fn validate_https_url(raw: &str, allowed_hosts: &[&str]) -> Result<Url, String> {
    let parsed = Url::parse(raw).map_err(|e| format!("Invalid URL: {e}"))?;
    if parsed.scheme() != "https" {
        return Err("Only HTTPS URLs are permitted.".into());
    }
    let host = parsed
        .host_str()
        .ok_or_else(|| "URL is missing a host.".to_string())?;
    if !allowed_hosts
        .iter()
        .any(|allowed| host.eq_ignore_ascii_case(allowed))
    {
        return Err(format!("Host '{host}' is not in the allowlist."));
    }
    Ok(parsed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_control_and_bidi_chars() {
        let dirty = "  Hello\u{202E} \x07World\n\tAgain\0  ";
        assert_eq!(sanitize_single_line(dirty, 100), "Hello World Again");
    }

    #[test]
    fn truncates_unicode_safely() {
        let jp = "こんにちは世界";
        assert_eq!(sanitize_single_line(jp, 5), "こんにちは");
    }

    #[test]
    fn validates_spotify_client_id() {
        assert!(validate_spotify_client_id("a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6").is_ok());
        assert!(validate_spotify_client_id("short").is_err());
        assert!(validate_spotify_client_id("bad_id_with_symbols!@#$%^&*()1234").is_err());
        assert_eq!(validate_spotify_client_id("   ").unwrap(), "");
    }

    #[test]
    fn validates_https_allowlist() {
        assert!(validate_https_url(
            "https://accounts.spotify.com/authorize?client_id=abc",
            &["accounts.spotify.com"]
        )
        .is_ok());
        assert!(validate_https_url("http://accounts.spotify.com/authorize", &["accounts.spotify.com"]).is_err());
        assert!(validate_https_url("https://evil.example.com/", &["accounts.spotify.com"]).is_err());
    }
}
