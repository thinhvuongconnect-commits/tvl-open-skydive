import {validUrl, sameTab, validTask, fillComposer} from "./policy.js";

const host = "com.tvl.dot_bridge";
const $ = id => document.getElementById(id);
let target = null, task = null, busy = false;
const status = message => { $("status").textContent = message; };
const active = async () => (await chrome.tabs.query({active:true,currentWindow:true}))[0];
const native = request => chrome.runtime.sendNativeMessage(host, request);
const messages = {
  empty:"Không có việc đang chờ. Hãy nói hoặc nhập lệnh giao việc cho Dot.",
  expired:"Việc đã hết hạn 5 phút. Hãy giao lại.",
  changed:"Việc đã thay đổi. Mở lại cửa sổ và kiểm tra.",
  busy:"Cầu nối đang bận. Hãy kiểm tra lại.",
  unsafe:"Cầu nối không hợp lệ. Không chuyển dữ liệu."
};
const guard = async () => {
  if (!sameTab(await active(), target)) throw new Error("Đã đổi tab hoặc hội thoại. Mở lại TVL ở đúng Dot.");
};
function clearTask() {
  task = null;
  $("preview").textContent = "";
  $("preview").hidden = $("fill").hidden = $("discard").hidden = true;
  $("fill").disabled = $("discard").disabled = true;
}

async function init() {
  const tab = await active();
  if (!Number.isInteger(tab?.id) || !validUrl(tab.url)) {
    $("target").textContent = "Chưa xác định được hội thoại ChatGPT.";
    status("Mở đúng hội thoại riêng của Dot trong tài khoản anh muốn dùng, rồi bấm lại TVL. Không dùng link chia sẻ.");
    return;
  }
  target = {id:tab.id, url:tab.url};
  $("target").textContent = (tab.title || "Hội thoại ChatGPT") + "\n" + new URL(tab.url).pathname;
  $("read").disabled = false;
}

$("read").addEventListener("click", async () => {
  if (busy || !target) return;
  busy = true; $("read").disabled = true; clearTask();
  try {
    await guard();
    const reply = await native({op:"peek", url:target.url});
    await guard();
    if (!validTask(reply)) { status(messages[reply?.code] || "Không nhận được bản nháp hợp lệ."); return; }
    task = reply;
    $("preview").textContent = task.body;
    $("preview").hidden = $("fill").hidden = $("discard").hidden = false;
    $("fill").disabled = $("discard").disabled = false;
    status("Kiểm tra nội dung và đúng tài khoản/hội thoại trước khi điền.");
  } catch (_) {
    status("Không nhận được việc. Kiểm tra đúng tab và cài đặt cầu nối.");
  } finally { busy = false; $("read").disabled = false; }
});

$("fill").addEventListener("click", async () => {
  if (busy || !task) return;
  busy = true; $("read").disabled = $("fill").disabled = $("discard").disabled = true;
  const expected = task;
  try {
    await guard();
    if (!validTask(expected)) throw new Error("Bản nháp đã hết hạn.");
    const reply = await native({op:"consume",url:target.url,id:expected.id});
    if (!validTask(reply) || reply.id !== expected.id || reply.body !== expected.body) {
      throw new Error("Bản nháp đã đổi hoặc không còn. Không điền.");
    }
    await guard();
    const results = await chrome.scripting.executeScript({target:{tabId:target.id,frameIds:[0]},func:fillComposer,args:[target.url,reply.body]});
    if (results.length !== 1 || results[0].result?.ok !== true) {
      status("Không xác nhận được đã điền. Kiểm tra ô chat; không tự thử lại. Giao lại việc nếu cần.");
    } else {
      status("Đã điền bản nháp. Anh kiểm tra nội dung và tự bấm Gửi trong ChatGPT.");
    }
  } catch (_) {
    status("Handoff bị dừng. Kiểm tra ô chat trước khi giao lại. Không tự gửi hoặc thử lại.");
  } finally {
    clearTask(); busy = false; $("read").disabled = false;
  }
});

$("discard").addEventListener("click", async () => {
  if (busy || !task) return;
  busy = true; $("read").disabled = $("fill").disabled = $("discard").disabled = true;
  try {
    await guard();
    const reply = await native({op:"discard",url:target.url,id:task.id});
    status(reply?.ok ? "Đã bỏ bản nháp." : "Không bỏ được. Không thực hiện hành động khác.");
  } catch (_) { status("Không bỏ được bản nháp."); }
  finally { clearTask(); busy = false; $("read").disabled = false; }
});

init().catch(() => status("Không truy cập được tab hiện tại."));
