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
The 2026-12-21 macOS 15.8.3 arm64 VM probe returned vi-VN recognizer exists=true,
on-device supported=false. This does not establish support on a physical Mac.
An experimental, opt-in local Whisper adapter is included to handle this gap.

### Local Vietnamese Whisper experiment

No model or executable is downloaded or installed automatically. Before testing
on an isolated Mac, review the actual whisper.cpp source/build and its transitive
libraries. Provision the reviewed arm64 CLI and multilingual small model as
~/.tvl-whisper/whisper-cli (mode 0500 or 0700) and
~/.tvl-whisper/ggml-small.bin (mode 0400 or 0600), directory mode 0700.
The published model revision and SHA-256 are pinned:
https://huggingface.co/ggerganov/whisper.cpp/blob/c521a4b02f422512d734391fdf08bb08c0862f68/ggml-small.bin
(SHA-256 1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b).
CLI smoke-test source: https://github.com/ggml-org/whisper.cpp/commit/2eeeba56e9edd762b4b38467bab96c2517163158
(verified upstream release v1.8.3, 2026-01-15). Do not trust an arbitrary
prebuilt binary solely because a hash was supplied.

After audit, launch the test app with TVL_WHISPER_ENABLE=1 and
TVL_WHISPER_CLI_SHA256=<reviewed CLI SHA-256>. The adapter checks hashes,
ownership and private modes before each use, clears the child environment,
feeds WAV over stdin, specifies Vietnamese and CPU mode, limits audio/output
and runtime, and requests the legacy macOS sandbox to deny network and file
writes. Failure stays local; no automatic cloud fallback. Legacy sandbox-exec
is not a complete security boundary and could fail depending on macOS version.
The separate isolated CI smoke test builds the pinned source, downloads only
the pinned public model, and generates synthetic Vietnamese speech. It never
uses actual user audio or credentials. See CI for result. Real microphone
and native UI have not been tested.
Verify latency, recognition errors, dependencies and network behavior before use.
Turning off the mic invalidates pending transcripts from its stopped session;
it does not retract an already-staged draft or sent message.

## Native validation plan (do not run on a primary Mac yet)

Use a clean Apple Silicon Mac or isolated test account/VM. No Full Disk
Access, Accessibility or Screen Recording. Check source and locked dependencies
before compiling. No notarized or signed distributable exists.

- Run `sh bridge/preflight.sh` (read-only checks).
- Run `python3 -m unittest discover -s bridge/tests -p test_host.py -v`.
- Run `node --test bridge/tests/*.test.mjs`.
- Run `cargo test --locked`, `cargo build --release --locked`.
- Development-only bundle: `bash scripts/bundle-macos.sh --candidate` after
  source review in a test account. It builds/tests into a unique target/
  directory, uses a separate bundle ID and ad-hoc signature, and never
  installs apps or changes the keychain. Not a notarized production deliverable.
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
