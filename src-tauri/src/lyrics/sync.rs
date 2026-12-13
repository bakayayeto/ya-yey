use crate::lyrics::parser::LyricLine;

/// Deterministic O(log N) binary search for the active lyric line at `position_ms`,
/// applying the user's per-track sync offset (`user_offset_ms`).
/// Positive `user_offset_ms` advances lyrics earlier (useful if lyrics appear late).
pub fn find_active_line_index(
    lines: &[LyricLine],
    position_ms: i64,
    user_offset_ms: i64,
) -> Option<usize> {
    if lines.is_empty() {
        return None;
    }

    let effective_pos = position_ms.saturating_add(user_offset_ms);
    if effective_pos < lines[0].time_ms {
        return None;
    }

    let next_idx = lines.partition_point(|line| line.time_ms <= effective_pos);
    next_idx.checked_sub(1)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_lines() -> Vec<LyricLine> {
        vec![
            LyricLine { time_ms: 5_000, text: "Line 1".into() },
            LyricLine { time_ms: 10_000, text: "Line 2".into() },
            LyricLine { time_ms: 15_000, text: "Line 3".into() },
            LyricLine { time_ms: 25_000, text: "Line 4".into() },
        ]
    }

    #[test]
    fn returns_none_before_first_line() {
        let lines = sample_lines();
        assert_eq!(find_active_line_index(&lines, 0, 0), None);
        assert_eq!(find_active_line_index(&lines, 4_999, 0), None);
    }

    #[test]
    fn finds_exact_boundaries_and_midpoints() {
        let lines = sample_lines();
        assert_eq!(find_active_line_index(&lines, 5_000, 0), Some(0));
        assert_eq!(find_active_line_index(&lines, 9_999, 0), Some(0));
        assert_eq!(find_active_line_index(&lines, 10_000, 0), Some(1));
        assert_eq!(find_active_line_index(&lines, 24_999, 0), Some(2));
        assert_eq!(find_active_line_index(&lines, 99_000, 0), Some(3));
    }

    #[test]
    fn applies_positive_and_negative_user_offsets() {
        let lines = sample_lines();
        // Lyrics appear 500ms early when offset = +500
        assert_eq!(find_active_line_index(&lines, 9_600, 500), Some(1));
        // Lyrics delayed by 500ms when offset = -500
        assert_eq!(find_active_line_index(&lines, 10_400, -500), Some(0));
    }

    #[test]
    fn handles_empty_lines() {
        assert_eq!(find_active_line_index(&[], 5_000, 0), None);
    }
}
