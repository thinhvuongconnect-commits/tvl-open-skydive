//! TVL preview: deterministic local commands, no model or arbitrary input execution.
#[derive(Debug, PartialEq, Eq)]
pub enum Request {
    Dot(String),
    OpenApp(&'static str),
    ChatGpt,
}

pub fn preview_mode() -> bool { true }

pub fn parse(text: &str) -> Option<Request> {
    let text = text.trim();
    let lower = text.to_lowercase();
    for prefix in ["giao việc cho dot", "giao cho dot"] {
        if let Some(rest) = lower.strip_prefix(prefix)
            && (rest.is_empty() || rest.starts_with(':') || rest.starts_with(char::is_whitespace))
        {
            let body = text.get(prefix.len()..)?.trim().trim_start_matches(':').trim();
            return Some(Request::Dot(body.to_string()));
        }
    }
    let app = lower.strip_prefix("mở ")?.trim().trim_end_matches(['.', '!']).trim();
    if app == "chatgpt" || app == "chat gpt" {
        return Some(Request::ChatGpt);
    }
    let name = match app {
        "finder" => "Finder",
        "safari" => "Safari",
        "chrome" | "google chrome" => "Google Chrome",
        "ghi chú" | "notes" => "Notes",
        "lịch" | "calendar" => "Calendar",
        "excel" | "microsoft excel" => "Microsoft Excel",
        "figma" => "Figma",
        "obsidian" => "Obsidian",
        _ => return None,
    };
    Some(Request::OpenApp(name))
}

fn valid_address(address: &str) -> bool {
    let Some((local, domain)) = address.split_once('@') else { return false };
    !local.is_empty() && local.len() <= 64 && address.len() <= 254
        && !local.starts_with('.') && !local.ends_with('.') && !local.contains("..")
        && local.bytes().all(|c| c.is_ascii_alphanumeric() || b"._+-".contains(&c))
        && domain.contains('.') && domain.split('.').all(|label| {
            !label.is_empty() && label.len() <= 63 && !label.starts_with('-') && !label.ends_with('-')
                && label.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
        })
}

fn encode(value: &str) -> String {
    use std::fmt::Write;
    let mut encoded = String::new();
    for b in value.bytes() {
        if b.is_ascii_alphanumeric() || b"-._~".contains(&b) {
            encoded.push(char::from(b));
        } else {
            let _ = write!(encoded, "%{b:02X}");
        }
    }
    encoded
}

/// Build an inert mailto draft; never send a message or infer an address.
pub fn draft(address: &str, body: &str) -> Result<String, &'static str> {
    if !valid_address(address) { return Err("Địa chỉ Dot không hợp lệ hoặc chưa cấu hình."); }
    if body.trim().is_empty() || body.len() > 3000 || body.chars().any(|c| c.is_control()) {
        return Err("Nội dung phải có từ 1 đến 3000 byte, không chứa ký tự điều khiển.");
    }
    Ok(format!("mailto:{address}?subject={}&body={}", encode("Giao việc cho Dot"), encode(body)))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn vietnamese_commands() {
        assert_eq!(parse("Mở ChatGPT."), Some(Request::ChatGpt));
        assert_eq!(parse("mở Excel"), Some(Request::OpenApp("Microsoft Excel")));
        assert_eq!(parse("Giao việc cho Dot: Tìm 5 tin mới"), Some(Request::Dot("Tìm 5 tin mới".into())));
        assert_eq!(parse("giao cho dot Tìm việc"), Some(Request::Dot("Tìm việc".into())));
    }
    #[test]
    fn reject_arbitrary_launch_and_prefix_confusion() {
        for input in ["mở Terminal", "mở https://example.org", "mở Safari; rm", "giao cho dotcom: x", "đừng mở Safari", "mở Safari rồi gửi"] {
            assert_eq!(parse(input), None, "{input}");
        }
    }
    #[test]
    fn draft_rejects_recipient_and_header_injection() {
        for address in ["", "a@b", "a@b.com?bcc=x", "a@b.com,c@d.com", "a\r\n@b.com", "a@b..com", "a@@b.com"] {
            assert!(draft(address, "test").is_err(), "{address}");
        }
        assert!(draft("dot@example.org", "hello\r\nBcc: bad").is_err());
        assert!(draft("dot@example.org", "").is_err());
        assert!(draft("dot@example.org", &"a".repeat(3001)).is_err());
    }
    #[test]
    fn draft_encodes_utf8_and_query_delimiters() {
        let uri = draft("dot@example.org", "Việc &bcc=x? #").unwrap();
        assert_eq!(uri, "mailto:dot@example.org?subject=Giao%20vi%E1%BB%87c%20cho%20Dot&body=Vi%E1%BB%87c%20%26bcc%3Dx%3F%20%23");
        assert_eq!(uri.matches('&').count(), 1);
    }
}
