#!/bin/sh
# Read-only preflight, not an installer. Run on an isolated Mac user.
set -eu
if [ "$(uname -s)" != Darwin ] || [ "$(uname -m)" != arm64 ]; then
  echo "FAIL: requires native macOS arm64"; exit 1
fi
echo "macOS: $(sw_vers -productVersion)"
echo "Architecture: $(uname -m)"
echo "Model: $(sysctl -n hw.model)"
command -v cargo >/dev/null || { echo "FAIL: cargo missing"; exit 1; }
command -v rustc >/dev/null || { echo "FAIL: rustc missing"; exit 1; }
command -v python3 >/dev/null || { echo "FAIL: Python 3 missing"; exit 1; }
python3 -c 'import sys; assert sys.version_info >= (3,9); print(sys.version.split()[0])'
rustc --version
cargo --version
if [ ! -d "/Applications/Google Chrome.app" ]; then echo "WARN: Google Chrome not found in /Applications"; fi
if /usr/bin/say -v '?' | grep -E 'vi[_-]VN' >/dev/null; then
  echo "Vietnamese system voice available"
else
  echo "WARN: no listed Vietnamese system TTS voice"
fi
if command -v swift >/dev/null; then
  swift -e 'import Speech; import Foundation; let r = SFSpeechRecognizer(locale: Locale(identifier: "vi-VN")); print("vi-VN recognizer exists: \(r != nil)"); print("on-device supported: \(r?.supportsOnDeviceRecognition ?? false)")'
else
  echo "WARN: Swift unavailable; on-device locale not probed"
fi
echo "Preflight complete. Microphone, TCC, real ChatGPT handoff and signing remain separate tests."
