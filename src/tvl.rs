//! TVL restricted release candidate: direct, deterministic local commands.
use std::{io::{self, Write}, path::Path, time::{SystemTime, UNIX_EPOCH}};

#[derive(Debug, PartialEq, Eq)]
pub enum Request {
    Dot(String),
    OpenApp(&'static str),
    OpenFolder(&'static str),
    Volume(u8),
    ChatGpt,
}

pub fn preview_mode() -> bool { true }

pub fn parse(text: &str) -> Option<Request> {
    let text = text.trim();
    let lower = text.to_lowercase();
    for prefix in ["giao việc cho dot", "giao cho dot", "hỏi dot", "nói với dot"] {
        if let Some(rest) = lower.strip_prefix(prefix)
            && (rest.is_empty() || rest.starts_with([':', ',']) || rest.starts_with(char::is_whitespace))
        {
            let body = text.get(prefix.len()..)?.trim().trim_start_matches([':', ',']).trim();
            return Some(Request::Dot(body.to_string()));
        }
    }
    let clean = lower.trim_end_matches(['.', '!']).trim();
    if let Some(n) = clean.strip_prefix("âm lượng ").or_else(|| clean.strip_prefix("đặt âm lượng ")) {
        let n = n.trim_end_matches('%').trim();
        if n.is_empty() || !n.bytes().all(|b| b.is_ascii_digit()) { return None; }
        let p: u8 = n.parse().ok()?;
        return (p <= 100).then_some(Request::Volume(p));
    }
    let app = clean.strip_prefix("mở ")?.trim();
    match app {
        "chatgpt" | "chat gpt" => return Some(Request::ChatGpt),
        "desktop" | "màn hình nền" => return Some(Request::OpenFolder("Desktop")),
        "downloads" | "tải xuống" => return Some(Request::OpenFolder("Downloads")),
        "documents" | "tài liệu" => return Some(Request::OpenFolder("Documents")),
        _ => {}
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

pub fn valid_body(body: &str) -> bool {
    !body.trim().is_empty() && body.len() <= 8192
        && !body.chars().any(|c| c.is_control() && c != '\n' && c != '\t')
}

fn wire(id: &str, created: u64, body: &str) -> String {
    format!("TVL1\n{id}\n{created}\n{body}")
}

/// Publish a single task locally. No URL, account, API key, clipboard, or email.
/// An existing pending task is never overwritten. Chrome claims it once.
#[cfg(unix)]
pub fn enqueue(home: &Path, body: &str) -> io::Result<()> {
    use std::os::unix::fs::{MetadataExt, OpenOptionsExt};
    if !valid_body(body) {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "invalid task"));
    }
    let root = home.join(".tvl-dot-bridge");
    let meta = std::fs::symlink_metadata(&root)?;
    let uid = std::fs::metadata(home)?.uid();
    if !meta.is_dir() || meta.uid() != uid || meta.mode() & 0o777 != 0o700 {
        return Err(io::Error::new(io::ErrorKind::PermissionDenied, "unsafe bridge directory"));
    }
    let origin = std::fs::symlink_metadata(root.join("origin.txt"))?;
    if !origin.is_file() || origin.uid() != uid || origin.mode() & 0o777 != 0o600 {
        return Err(io::Error::new(io::ErrorKind::PermissionDenied, "unsafe registration"));
    }
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map_err(io::Error::other)?;
    let id = format!("{:x}-{:x}", std::process::id(), now.as_nanos());
    let temp = root.join(format!(".new-{id}"));
    let mut f = std::fs::OpenOptions::new().write(true).create_new(true).mode(0o600).open(&temp)?;
    let result = (|| {
        f.write_all(wire(&id, now.as_secs(), body).as_bytes())?;
        f.sync_all()?;
        drop(f);
        // Publication is atomic and fails if the pending slot is occupied.
        std::fs::hard_link(&temp, root.join("pending.txt"))
    })();
    let _ = std::fs::remove_file(temp);
    result
}

#[cfg(not(unix))]
pub fn enqueue(_home: &Path, _body: &str) -> io::Result<()> {
    Err(io::Error::new(io::ErrorKind::Unsupported, "TVL requires macOS"))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn vietnamese_commands() {
        assert_eq!(parse("Mở ChatGPT."), Some(Request::ChatGpt));
        assert_eq!(parse("mở Excel"), Some(Request::OpenApp("Microsoft Excel")));
        assert_eq!(parse("Mở tải xuống"), Some(Request::OpenFolder("Downloads")));
        assert_eq!(parse("Đặt âm lượng 25%"), Some(Request::Volume(25)));
        assert_eq!(parse("Giao việc cho Dot: Tìm 5 tin mới"), Some(Request::Dot("Tìm 5 tin mới".into())));
        assert_eq!(parse("Giao cho Dot, Tìm việc"), Some(Request::Dot("Tìm việc".into())));
        assert_eq!(parse("Hỏi Dot: Hôm nay làm gì?"), Some(Request::Dot("Hôm nay làm gì?".into())));
    }
    #[test]
    fn reject_arbitrary_commands() {
        for input in ["mở Terminal", "mở https://example.org", "mở Safari; rm", "giao cho dotcom: x", "đừng mở Safari", "mở Safari rồi gửi", "âm lượng 101", "âm lượng 2; do shell script", "mở /etc"] {
            assert_eq!(parse(input), None, "{input}");
        }
    }
    #[test]
    fn body_and_wire() {
        assert!(valid_body("Tìm việc\nViệt Nam & ? < >"));
        assert!(!valid_body(""));
        assert!(!valid_body("x\0y"));
        assert!(!valid_body(&"a".repeat(8193)));
        assert_eq!(wire("a-b", 123, "Xin chào\nDot"), "TVL1\na-b\n123\nXin chào\nDot");
    }
    #[cfg(unix)]
    #[test]
    fn single_slot_private() {
        use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
        let home = std::env::temp_dir().join(format!("tvl-test-{}-{}", std::process::id(), SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()));
        std::fs::create_dir(&home).unwrap();
        let root = home.join(".tvl-dot-bridge");
        std::fs::DirBuilder::new().mode(0o700).create(&root).unwrap();
        let origin = root.join("origin.txt");
        std::fs::write(&origin, "test").unwrap();
        std::fs::set_permissions(&origin, std::fs::Permissions::from_mode(0o600)).unwrap();
        enqueue(&home, "one").unwrap();
        assert_eq!(std::fs::metadata(root.join("pending.txt")).unwrap().permissions().mode() & 0o777, 0o600);
        assert_eq!(enqueue(&home, "two").unwrap_err().kind(), io::ErrorKind::AlreadyExists);
        assert!(std::fs::read_to_string(root.join("pending.txt")).unwrap().ends_with("\none"));
        std::fs::remove_dir_all(home).unwrap();
    }
}
