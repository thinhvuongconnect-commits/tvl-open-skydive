#!/usr/bin/env bash
# Local development bundle only. Never installs, changes keychain, or uploads.
set -euo pipefail
if [[ "${1:-}" != "--candidate" ]] || [[ "$#" != "1" ]]; then
  echo "TVL candidate only. Read TVL_PREVIEW.md first. Explicit --candidate required." >&2
  exit 2
fi
[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]] || {
  echo "Native macOS arm64 required" >&2; exit 2;
}
cd "$(dirname "$0")/.."
cargo test --locked
cargo build --release --locked
BIN="target/release/open-skydive"
file "$BIN" | grep -q 'arm64'
WORK="$(mktemp -d target/tvl-candidate.XXXXXX)"
APP="$WORK/TVL Open Skydive Candidate.app"
mkdir -p "$APP/Contents/MacOS"
cp "$BIN" "$APP/Contents/MacOS/open-skydive"
cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "https://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>TVL Open Skydive Candidate</string>
  <key>CFBundleDisplayName</key><string>TVL Open Skydive Candidate</string>
  <key>CFBundleIdentifier</key><string>com.tvl.open-skydive.candidate</string>
  <key>CFBundleExecutable</key><string>open-skydive</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>15.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSMicrophoneUsageDescription</key>
  <string>TVL ghi âm khi anh bật microphone để nhận dạng lệnh cục bộ. Không tự gửi âm thanh lên máy chủ.</string>
  <key>NSSpeechRecognitionUsageDescription</key>
  <string>TVL chỉ dùng Speech Recognition khi nhận dạng trên thiết bị được hỗ trợ.</string>
</dict>
</plist>
PLIST
/usr/bin/plutil -lint "$APP/Contents/Info.plist"
/usr/bin/codesign --force --sign - "$APP"
/usr/bin/codesign --verify --deep --strict "$APP"
/usr/bin/shasum -a 256 "$APP/Contents/MacOS/open-skydive"
echo "Development candidate only (ad-hoc, not notarized): $APP"
echo "No app installed. No keychain changed. Do not distribute or install on a primary Mac."
