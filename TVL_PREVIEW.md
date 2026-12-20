# TVL Open Skydive — restricted preview (not a release)

Base: upstream 079368875624da78feb16c1e210181566b34ca36. Main is unchanged.
Do not install on a primary Mac until native tests and security review pass.
This prototype deliberately does not offer model chat or general GUI automation.
Only direct commands open a fixed app or https://chatgpt.com/, or generate a mailto draft.
Examples: Mở ChatGPT; Mở Excel; Giao việc cho Dot: Tìm 5 tin mới.
Set TVL_DOT_EMAIL locally to the actual address from the Dot profile (never commit it).
Use the account authorized by Dot; review recipient and message, then send manually.
No ChatGPT cookies/session tokens or unofficial APIs. No claim of delivery or execution.
Voice recognition requires Apple's on-device vi-VN support; otherwise fail closed.
Fixed Vietnamese spoken confirmations use local system voice Linh if installed; text remains visible.
Screen feed and grab_main are blocked. Process argument visibility and mail-handler behavior remain risks.
Do not grant Accessibility, Screen Recording, or Full Disk Access during preview validation.
Existing upstream UI/settings/dependency paths require further review; this is not
an OS sandbox or guarantee of no network. Email handler may sync drafts to its provider.
Native acceptance gates: clean macOS arm64 build; test speech locale; verify permissions
and network traffic; adversarial prompt/voice tests; check all GUI/MCP paths; signing,
notarization and provenance; manual email draft with dummy recipient. No real account testing.
