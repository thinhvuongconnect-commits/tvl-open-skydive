# TVL Open Skydive — V1.0 release candidate, NOT an installable release

Base upstream: 079368875624da78feb16c1e210181566b34ca36. Main remains unchanged.
Security preview stays hard-disabled for arbitrary model tools, mouse/keyboard,
shell, screen capture, MCP, live cloud audio, remote bridges and auto-send.

## Direct Dot handoff (no email)

1. Speak or type: `Giao việc cho Dot: Tìm 5 tin tuyển dụng mới`.
   `Hỏi Dot: ...` and `Nói với Dot: ...` use the same draft handoff.
2. TVL stages one local draft (maximum 8192 UTF-8 bytes), with a five-minute
   validity window. Chrome is activated, but TVL does not select an account.
3. Open the exact private Dot conversation in whichever Chrome profile/ChatGPT
   account you want. Click the TVL extension, then "Nhận việc đang chờ".
4. Inspect the tab title, full conversation pathname and draft. Click "Điền vào ô
   chat này". The extension requires the same tab ID and exact conversation
   URL at each step, including in the page. It inserts only into a single,
   visible, empty supported composer. No automatic Send or Enter.
5. Check the account, recipient conversation and message; click Send yourself.

This is direct UI handoff, not an API integration or confirmation that Dot
received/ran a job. It supports canonical private /c/UUID and
/g/g-ID/c/UUID routes without query/hash. Other or changed routes stop safely.
The app never assumes an account or the correctness of a page title. The user
identifies Dot; switching accounts or profiles is allowed. No cookie, token,
password, conversation history, API key, clipboard or account data is extracted.
No URL is hardcoded or committed, no email, no server, no background polling.
The task text enters the normal ChatGPT UI once the user requests insertion.
ChatGPT may process drafts/telemetry; do not assume only sent content goes cloud.
The extension requires activeTab, scripting, nativeMessaging and no host permissions.
Those permissions still grant access to the page after user invocation; review
the small extension sources. The five-minute TTL restricts use, not automatic
disk erasure; an expired draft is removed on the next valid read. A failed
insertion consumes the task to avoid duplicates; inspect before reissuing.
The local queue is not encrypted and is protected only from other OS users,
not same-user malware. System backup may retain the file. Don't dictate secrets.

## Local Mac operations

Open allowlisted apps and Desktop/Downloads/Documents, set volume 0–100.
No arbitrary paths, shell, clicks, key presses or file modification. Fixed
Vietnamese feedback uses on-device recognition only if Apple's vi-VN recognizer
supports it, and local TTS voice Linh if installed. Otherwise use typed commands.

## Native validation plan (do not run on a primary Mac yet)

Use a clean Apple Silicon Mac or isolated test account/VM. No Full Disk
Access, Accessibility or Screen Recording. Check source and locked dependencies
before compiling. No notarized or signed distributable exists.

- Run `sh bridge/preflight.sh` (read-only checks).
- Run `python3 -m unittest discover -s bridge/tests -p test_host.py -v`.
- Run `node --test bridge/tests/*.test.mjs`.
- Run `cargo test --locked`, `cargo build --release --locked`.
- Optional real-browser offline fixture: install a reviewed Playwright version
  in an isolated test environment and its Chromium; then run
  `python3 -m unittest discover -s bridge/tests -p test_dom.py -v`.
  This intercepts navigation and uses fake pages only, not real ChatGPT.
- Alternatively with Node 22+ and a reviewed Chrome install, run
  `node bridge/tests/chrome-smoke.mjs`. This starts a temporary headless
  browser profile, intercepts the single synthetic conversation URL and
  blocks other page requests. It tests composer insertion, not the full
  Chrome extension/native-messaging connection or real account.
- On a test Chrome profile, load unpacked `bridge/extension` in chrome://extensions.
  Note its ID. Requires Python 3.9+, no pip dependencies for the bridge.
- Review registration by running
  `python3 bridge/install.py --extension-id <ID>`. Only after review add
  `--apply`. Per-user manifest and private host copy only, no sudo.
- Use a disposable test conversation and harmless dummy task. Verify wrong
  account, wrong tab, existing draft, redirect, task expiry, repeated imports,
  microphone permissions, network behavior, and manual send separately.
- Native test runner verifies compile/architecture, not physical microphone
  or live signed-in ChatGPT. No production release until those are verified,
  dependency and upstream GUI audit is complete, and signed/notarized binary
  provenance is established. The candidate is still not an OS sandbox.

Uninstall (test account): remove the unpacked extension via chrome://extensions.
Manually review and remove the exact user NativeMessagingHosts manifest
`com.tvl.dot_bridge.json` and ~/.tvl-dot-bridge (contains any pending task).
No automatic uninstall or changes to other profiles. The host copy is not
automatically updated; reinstall only after review. No public personal data.
