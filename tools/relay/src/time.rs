//! Times as logs give them (RFC 3339) and as people read them, without a calendar library.

/// Milliseconds since the epoch of `2026-12-01T09:29:23.124Z` (or with `+hh:mm`).
pub fn parse(stamp: &str) -> Option<i64> {
    let b = stamp.as_bytes();
    let n = |from: usize, len: usize| stamp.get(from..from + len)?.parse::<i64>().ok();
    if b.len() < 20 || b[4] != b'-' || b[7] != b'-' || b[10] != b'T' || b[13] != b':' || b[16] != b':' {
        return None;
    }
    let (y, m, d) = (n(0, 4)?, n(5, 2)?, n(8, 2)?);
    let mut rest = &stamp[19..];
    let mut ms = 0;
    if let Some(fraction) = rest.strip_prefix('.') {
        let digits = fraction.bytes().take_while(u8::is_ascii_digit).count();
        ms = format!("{:0<3}", &fraction[..digits])[..3].parse().ok()?;
        rest = &fraction[digits..];
    }
    let offset = match rest.as_bytes().first()? {
        b'Z' => 0,
        sign @ (b'+' | b'-') => {
            (rest.get(1..3)?.parse::<i64>().ok()? * 60 + rest.get(4..6)?.parse::<i64>().ok()?) * if *sign == b'+' { 60 } else { -60 }
        }
        _ => return None,
    };
    // Days since the epoch of a civil date (Howard Hinnant's algorithm).
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let day_of_era =
        y.rem_euclid(400) * 365 + y.rem_euclid(400) / 4 - y.rem_euclid(400) / 100 + (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d
            - 1;
    let days = era * 146097 + day_of_era - 719468;
    Some(((days * 24 + n(11, 2)?) * 60 + n(14, 2)?) * 60000 + (n(17, 2)? - offset) * 1000 + ms)
}

/// `2026-12-01 09:29 UTC`.
pub fn words(ms: i64) -> String {
    let (days, minutes) = (ms.div_euclid(86_400_000), ms.rem_euclid(86_400_000) / 60000);
    let z = days + 719468;
    let (era, day_of_era) = (z.div_euclid(146097), z.rem_euclid(146097));
    let year_of_era = (day_of_era - day_of_era / 1460 + day_of_era / 36524 - day_of_era / 146096) / 365;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let mp = (5 * day_of_year + 2) / 153;
    let (d, m) = (day_of_year - (153 * mp + 2) / 5 + 1, if mp < 10 { mp + 3 } else { mp - 9 });
    let y = year_of_era + era * 400 + if m <= 2 { 1 } else { 0 };
    format!("{y:04}-{m:02}-{d:02} {:02}:{:02} UTC", minutes / 60, minutes % 60)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn there_and_back() {
        assert_eq!(parse("1970-01-01T00:00:00Z"), Some(0));
        assert_eq!(parse("2026-12-01T09:29:23.124Z"), Some(1796117363124));
        assert_eq!(parse("2026-12-01T10:29:23.1+01:00"), Some(1796117363100));
        assert_eq!(parse("2024-02-29T23:59:59.999999Z"), Some(1709251199999));
        assert_eq!(parse("yesterday"), None);
        assert_eq!(words(1796117363124), "2026-12-01 09:29 UTC");
        assert_eq!(words(1709251199999), "2024-02-29 23:59 UTC");
    }
}
