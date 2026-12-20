// Real Chrome offline fixture. No browser account, extensions or external pages.
// Test the exact same DOM function used in the unpacked extension.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {existsSync} from "node:fs";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {fillComposer} from "../extension/policy.js";
const path = process.env.TVL_CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
assert.ok(existsSync(path),"Chrome binary unavailable");
const profile = await mkdtemp(join(tmpdir(),"tvl-chrome-test-"));
const url="https://chatgpt.com/c/12345678-1234-1234-1234-123456789abc";
const chrome=spawn(path,["--headless=new","--no-first-run","--no-default-browser-check",
  "--disable-background-networking","--disable-component-update","--disable-sync",
  "--no-proxy-server","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost",
  "--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],
  {stdio:"ignore"});
let ws;
try {
  let port;
  for(let i=0;i<100;i++){
    if(chrome.exitCode!==null)throw new Error("Chrome exited");
    try {port=await readFile(join(profile,"DevToolsActivePort"),"utf8");break;}catch(_){await sleep(100);}
  }
  assert.ok(port,"Chrome DevTools unavailable");
  const [number,endpoint]=port.trim().split("\n");
  assert.match(number,/^[0-9]+$/);
  assert.match(endpoint,/^\/devtools\/browser\//);
  ws=new WebSocket("ws://127.0.0.1:"+number+endpoint);
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error("WebSocket timeout")),5000);
    ws.addEventListener("open",()=>{clearTimeout(timer);resolve();},{once:true});
    ws.addEventListener("error",()=>{clearTimeout(timer);reject(new Error("WebSocket failed"));},{once:true});
  });
  let seq=0;
  const pending=new Map();
  function call(method,params={},sessionId){
    return new Promise((resolve,reject)=>{
      const id=++seq;
      const timer=setTimeout(()=>{pending.delete(id);reject(new Error("Timeout "+method));},10000);
      pending.set(id,{resolve,reject,timer});
      ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));
    });
  }
  const fixture=Buffer.from("<!doctype html><html><body></body></html>").toString("base64");
  ws.addEventListener("message",event=>{
    const msg=JSON.parse(event.data);
    if(msg.id && pending.has(msg.id)){
      const p=pending.get(msg.id);pending.delete(msg.id);clearTimeout(p.timer);
      if(msg.error)p.reject(new Error(msg.error.message));else p.resolve(msg.result);
    } else if(msg.method==="Fetch.requestPaused"){
      const p=msg.params;
      // Exactly one synthetic document is fulfilled; every other request fails.
      const promise=p.request.url===url && p.resourceType==="Document" ?
        call("Fetch.fulfillRequest",{requestId:p.requestId,responseCode:200,responseHeaders:[{name:"Content-Type",value:"text/html; charset=utf-8"}],body:fixture},msg.sessionId) :
        call("Fetch.failRequest",{requestId:p.requestId,errorReason:"BlockedByClient"},msg.sessionId);
      promise.catch(()=>{});
    }
  });
  const {targetId}=await call("Target.createTarget",{url:"about:blank"});
  const {sessionId}=await call("Target.attachToTarget",{targetId,flatten:true});
  const send=(method,params)=>call(method,params,sessionId);
  await send("Page.enable",{});
  await send("Fetch.enable",{patterns:[{urlPattern:"*"}]});
  const nav=await send("Page.navigate",{url});
  assert.ok(!nav.errorText, nav.errorText);
  async function evaluate(expression){
    const r=await send("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});
    if(r.exceptionDetails)throw new Error("Fixture JS failed: "+r.exceptionDetails.text);
    return r.result.value;
  }
  let ready=false;
  for(let i=0;i<50;i++){
    try {ready=await evaluate("location.href === "+JSON.stringify(url)+" && !!document.body");}catch(_){}
    if(ready)break;
    await sleep(100);
  }
  assert.ok(ready,"offline fixture not loaded");
  const set=html=>evaluate("document.body.innerHTML="+JSON.stringify(html)+";window.sends=0;document.querySelector('button')?.addEventListener('click',()=>window.sends++);true");
  const fill=(body,target=url)=>evaluate("("+fillComposer.toString()+")("+JSON.stringify(target)+","+JSON.stringify(body)+")");
  const body="Tìm việc & <test>";
  await set('<textarea id="prompt-textarea"></textarea><button>Send</button>');
  assert.equal((await fill(body)).ok,true);
  assert.equal(await evaluate("document.querySelector('textarea').value"),body);
  assert.equal(await evaluate("window.sends"),0);
  console.log("PASS real textarea, no send");
  await set('<div id="prompt-textarea" contenteditable="true"><p><br></p></div>');
  assert.equal((await fill(body)).ok,true);
  assert.equal(await evaluate("document.querySelector('#prompt-textarea').innerText"),body);
  assert.equal(await evaluate("document.querySelectorAll('#prompt-textarea test').length"),0);
  console.log("PASS real editable literal text");
  await set('<textarea id="prompt-textarea">Existing</textarea>');
  assert.equal((await fill(body)).code,"occupied");
  assert.equal(await evaluate("document.querySelector('textarea').value"),"Existing");
  console.log("PASS existing draft untouched");
  await set('<textarea id="prompt-textarea"></textarea>');
  assert.equal((await fill(body,url.replace("abc","def"))).code,"target");
  assert.equal(await evaluate("document.querySelector('textarea').value"),"");
  console.log("PASS wrong chat untouched");
  await set('<textarea id="prompt-textarea"></textarea><textarea id="prompt-textarea"></textarea>');
  assert.equal((await fill(body)).code,"composer");
  console.log("PASS ambiguous composer rejected");
  await set('<textarea id="prompt-textarea"></textarea>');
  await evaluate("document.querySelector('textarea').addEventListener('focus',()=>history.pushState({},'', '/c/changed'));true");
  assert.equal((await fill(body)).code,"changed");
  console.log("PASS route change during focus");
} finally {
  if(ws)ws.close();
  chrome.kill("SIGTERM");
  for(let i=0;i<30&&chrome.exitCode===null;i++)await sleep(100);
  if(chrome.exitCode===null)chrome.kill("SIGKILL");
  await rm(profile,{recursive:true,force:true,maxRetries:3});
}
