//! Optional, fail-closed local Whisper experiment. No downloads or cloud fallback.
//! The user must explicitly provision/review the binary and opt in.
use anyhow::{Result, anyhow, bail};

pub fn enabled() -> bool {
    cfg!(target_os = "macos") && matches!(std::env::var("TVL_WHISPER_ENABLE").as_deref(), Ok("1"))
}

#[cfg(target_os = "macos")]
mod mac {
    use super::*;
    use std::{
        io::{Read, Write}, os::unix::fs::MetadataExt,
        path::{Path, PathBuf}, process::{Command, Stdio},
        time::{Duration, Instant},
    };

    // Published SHA-256 of multilingual ggml-small.bin, model revision
    // c521a4b02f422512d734391fdf08bb08c0862f68 in ggerganov/whisper.cpp on HF.
    const MODEL_SHA: &str = "1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b";
    // Legacy sandbox-exec is an additional guard, not an OS security guarantee.
    // If unavailable or rejected, the backend MUST fail rather than run unconfined.
    const PROFILE: &str = "(version 1)(allow default)(deny network*)(deny file-write*)";

    fn valid_hash(s: &str) -> bool {
        s.len() == 64 && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    }

    fn private_file(path: &Path, uid: u32, executable: bool) -> Result<()> {
        let m = std::fs::symlink_metadata(path)?;
        let mode = m.mode() & 0o7777;
        let allowed = if executable { mode == 0o500 || mode == 0o700 } else { mode == 0o400 || mode == 0o600 };
        if !m.is_file() || m.uid() != uid || !allowed { bail!("unsafe local speech asset"); }
        Ok(())
    }

    fn verify_sha(path: &Path, expected: &str) -> Result<()> {
        if !valid_hash(expected) { bail!("invalid expected SHA-256"); }
        let out = Command::new("/usr/bin/shasum").env_clear().env("PATH","/usr/bin:/bin").args(["-a","256"]).arg(path).output()?;
        let s = String::from_utf8(out.stdout)?;
        if !out.status.success() || s.split_whitespace().next() != Some(expected) {
            bail!("local speech asset hash mismatch");
        }
        Ok(())
    }

    fn assets() -> Result<(PathBuf,PathBuf,PathBuf)> {
        if !enabled() { bail!("local Whisper not enabled"); }
        let home = dirs::home_dir().ok_or_else(|| anyhow!("home unavailable"))?;
        let root = home.join(".tvl-whisper");
        let uid = std::fs::metadata(&home)?.uid();
        let m = std::fs::symlink_metadata(&root)?;
        if !m.is_dir() || m.uid() != uid || m.mode() & 0o777 != 0o700 {
            bail!("unsafe local speech directory");
        }
        let cli = root.join("whisper-cli");
        let model = root.join("ggml-small.bin");
        private_file(&cli, uid, true)?;
        private_file(&model, uid, false)?;
        let expected = std::env::var("TVL_WHISPER_CLI_SHA256")
            .map_err(|_| anyhow!("reviewed CLI SHA-256 is required"))?;
        verify_sha(&cli, &expected)?;
        verify_sha(&model, MODEL_SHA)?;
        if !Path::new("/usr/bin/sandbox-exec").is_file() { bail!("local sandbox unavailable"); }
        Ok((root,cli,model))
    }

    pub fn check() -> Result<()> { assets().map(|_| ()) }

    pub fn transcribe(wav: Vec<u8>) -> Result<String> {
        if wav.len() > 2_000_000 || wav.len() < 44 || &wav[..4] != b"RIFF" {
            bail!("invalid local speech frame");
        }
        let (root,cli,model) = assets()?;
        let mut child = Command::new("/usr/bin/sandbox-exec")
            .args(["-p",PROFILE]).arg(cli).arg("-m").arg(model)
            // Pinned CLI uses the input name as its default output base. With stdin "-"
            // it disables the segment callback, silently yielding no text. Set a
            // non-stdout output base but enable no file output formats. The sandbox
            // continues to deny all file writes and network access.
            .args(["-l","vi","-nt","-np","-t","4","--no-gpu","-of","tvl-unused","-"])
            .current_dir(root).env_clear().env("PATH","/usr/bin:/bin")
            .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn()?;
        let mut input = child.stdin.take().ok_or_else(|| anyhow!("missing speech pipe"))?;
        let output = child.stdout.take().ok_or_else(|| anyhow!("missing text pipe"))?;
        let writer = std::thread::spawn(move || input.write_all(&wav));
        let reader = std::thread::spawn(move || -> std::io::Result<Vec<u8>> {
            let mut buf=Vec::new();
            output.take(8193).read_to_end(&mut buf)?;
            Ok(buf)
        });
        let start=Instant::now();
        let status = loop {
            if let Some(status)=child.try_wait()? { break status; }
            if start.elapsed() > Duration::from_secs(45) {
                let _=child.kill();
                let _=child.wait();
                bail!("offline recognition timed out");
            }
            std::thread::sleep(Duration::from_millis(30));
        };
        if !status.success() { bail!("offline recognition failed; no cloud fallback"); }
        writer.join().map_err(|_| anyhow!("audio pipe failed"))??;
        let data=reader.join().map_err(|_| anyhow!("text pipe failed"))??;
        if data.len() > 8192 { bail!("offline transcript too large"); }
        let text = String::from_utf8(data)?.trim().to_string();
        if text.is_empty() { bail!("offline transcript is empty; no cloud fallback"); }
        Ok(text)
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        #[test]
        fn only_strict_hashes() {
            assert!(valid_hash(MODEL_SHA));
            assert!(!valid_hash("abc"));
            assert!(!valid_hash(&"Z".repeat(64)));
        }
        #[test]
        fn sandbox_policy_no_network_or_writes() {
            assert!(PROFILE.contains("(deny network*)"));
            assert!(PROFILE.contains("(deny file-write*)"));
        }
        #[test]
        #[ignore = "requires pinned model, reviewed locally built CLI and synthetic WAV"]
        fn synthetic_vietnamese_offline() {
            let path=std::env::var("TVL_WHISPER_TEST_WAV").expect("fixture WAV path");
            let text=transcribe(std::fs::read(path).expect("fixture WAV")).expect("offline recognizer");
            let normalized=text.to_lowercase();
            assert!(normalized.contains("xin chào") && normalized.contains("tiếng việt"),
                    "synthetic fixture transcript: {text}");
        }
    }
}

pub fn check() -> Result<()> {
    #[cfg(target_os = "macos")]
    { mac::check() }
    #[cfg(not(target_os = "macos"))]
    { bail!("local Whisper requires macOS") }
}

pub fn transcribe(wav: Vec<u8>) -> Result<String> {
    #[cfg(target_os = "macos")]
    { mac::transcribe(wav) }
    #[cfg(not(target_os = "macos"))]
    { let _=wav; bail!("local Whisper requires macOS") }
}
