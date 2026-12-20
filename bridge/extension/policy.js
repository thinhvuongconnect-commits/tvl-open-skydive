const CHAT = /^https:\/\/chatgpt\.com\/(?:g\/g-[A-Za-z0-9_-]{3,200}\/)?c\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function validUrl(url) {
  return typeof url === "string" && CHAT.test(url) && !/[\r\n]/.test(url);
}

export function sameTab(tab, target) {
  return Number.isInteger(target?.id) && tab?.id === target.id && tab.url === target.url && validUrl(tab.url);
}

export function validTask(reply, now = Date.now() / 1000) {
  return reply?.ok === true && typeof reply.id === "string" &&
    /^[0-9a-f]{1,32}-[0-9a-f]{1,32}$/.test(reply.id) &&
    typeof reply.body === "string" && reply.body.trim() !== "" &&
    new TextEncoder().encode(reply.body).length <= 8192 &&
    !/[\x00-\x08\x0b-\x1f\x7f-\x9f]/.test(reply.body) &&
    Number.isInteger(reply.expires) && reply.expires > now && reply.expires <= now + 305;
}

// Serialized into an isolated world by chrome.scripting. Do not close over
// imports. Only touches one empty composer; never clicks a send button or
// synthesizes Enter. No fallback to arbitrary editable controls.
export function fillComposer(expectedUrl, body) {
  if (window.top !== window || location.href !== expectedUrl ||
      !/^https:\/\/chatgpt\.com\/(?:g\/g-[A-Za-z0-9_-]{3,200}\/)?c\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(expectedUrl) ||
      location.origin !== "https://chatgpt.com") return {ok:false, code:"target"};
  if (typeof body !== "string" || !body.trim() || new TextEncoder().encode(body).length > 8192 ||
      /[\x00-\x08\x0b-\x1f\x7f-\x9f]/.test(body)) {
    return {ok:false, code:"body"};
  }
  const nodes = document.querySelectorAll("#prompt-textarea");
  if (nodes.length !== 1) return {ok:false, code:"composer"};
  const node = nodes[0];
  const textarea = node instanceof HTMLTextAreaElement;
  if ((!textarea && !node.isContentEditable) || node.getClientRects().length === 0 ||
      node.getAttribute("aria-disabled") === "true" || node.disabled || node.readOnly ||
      node.closest("[inert]")) return {ok:false, code:"composer"};
  const value = () => textarea ? node.value : (node.innerText || node.textContent || "");
  const empty = () => textarea ? node.value === "" :
    node.textContent === "" && !node.querySelector("img, video, audio, input, [contenteditable=false]");
  if (!empty()) return {ok:false, code:"occupied"};
  node.focus();
  if (document.activeElement !== node || location.href !== expectedUrl || !empty()) {
    return {ok:false, code:"changed"};
  }
  if (!textarea) {
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(node);
    selection.removeAllRanges();
    selection.addRange(range);
  }
  // Browser insertion preserves literal text rather than interpreting HTML.
  // If current Chrome/ChatGPT rejects this, fail closed, no auto retry.
  let accepted = false;
  try { accepted = document.execCommand("insertText", false, body); }
  catch (_) { return {ok:false, code:"insert"}; }
  return {ok:accepted && value() === body, code:accepted && value() === body ? "filled" : "insert"};
}
