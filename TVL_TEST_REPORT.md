# V1.0 candidate test evidence

2026-12-21 (Asia/Ho_Chi_Minh). Local isolated Linux x86_64 development environment.
No real user account, credentials, Dot conversation, microphone, or physical Mac used.

Executed:
- Python standard library unittest: 13/13 passed, including a full native-host
  subprocess with native messaging frame and a dummy HOME.
- Node test runner: 15/15 passed, including route checks, mocked DOM behavior,
  popup action ordering, account/tab changes, and once-only draft consumption.
- Syntax checks: popup.js and preflight.sh passed.

Initial GitHub Actions run 50668795678: Linux bridge job succeeded; macos-15
runner succeeded for native arm64 architecture check, standalone Rust
tests and Python/Node bridge tests. Full Cargo test failed at two E0283
type inference sites in agent.rs. Fix applied in a later commit; revalidation
required. See the Actions run for final status.

Run 50668965085: macOS 15.8.3 arm64 VirtualMac2,1. Real Chrome offline
fixture passed all six scenarios (textarea, editable, existing draft, wrong
chat, ambiguous composer, route change during focus). The preflight found a
Vietnamese system voice and vi-VN recognizer, but reported on-device
recognition=false. The new optional local Whisper adapter is not validated
with real model or microphone; no assets were fetched.

Not verified:
- Real browser fixture launch was blocked in local Linux: installed Chromium
  launcher points to missing browser binary. The separate macOS Chrome fixture
  passed; this does not test a real signed-in account.
- Rust compiler and macOS unavailable locally. Standalone Rust suite ran on
  native CI; full Cargo build awaits final CI status.
- Actual Chrome native messaging/ChatGPT UI compatibility, Vietnamese microphone
  quality, TCC, live network and prompt injection, dependency audit, packaging,
  signing and notarization remain release gates.

The test suite uses synthetic URLs and a fake environment. Successful unit tests
are not evidence that a real Dot received a message or that the app is secure.
Do not publish a DMG or recommend installation on a primary Mac yet.
