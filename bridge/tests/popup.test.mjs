import {test} from "node:test";
import assert from "node:assert/strict";
const url="https://chatgpt.com/c/12345678-1234-1234-1234-123456789abc";
let count=0;

async function fixture(options={}) {
  const logs=[], pending={ok:true,id:"a-b",body:"Tìm 5 tin mới",expires:Math.floor(Date.now()/1000)+200};
  const state={tab:{id:1,url,title:"Dot test"},reply:pending,consume:pending,results:[{result:{ok:true}}], ...options};
  const ids=["target","read","preview","fill","discard","status"];
  const els=Object.fromEntries(ids.map(id=>[id,{textContent:"",disabled:true,hidden:false,
    addEventListener(event,callback){assert.equal(event,"click");this.action=callback;}}]));
  globalThis.document={getElementById:id=>els[id]};
  globalThis.chrome={
    tabs:{query:async()=>[state.tab]},
    runtime:{sendNativeMessage:async(host,request)=>{
      assert.equal(host,"com.tvl.dot_bridge"); logs.push(request);
      return request.op==="peek"?state.reply:request.op==="consume"?state.consume:{ok:true};
    }},
    scripting:{executeScript:async request=>{logs.push({scripting:request});return state.results;}}
  };
  await import("../extension/popup.js?test="+(++count));
  await new Promise(resolve=>setImmediate(resolve));
  return {state,els,logs,pending};
}
test("opening popup does not read or fill anything automatically",async()=>{
  const f=await fixture();
  assert.equal(f.logs.length,0);
  assert.equal(f.els.read.disabled,false);
  await f.els.read.action();
  assert.deepEqual(f.logs,[{op:"peek",url}]);
  assert.equal(f.els.preview.textContent,f.pending.body);
  assert.equal(f.els.fill.disabled,false);
});
test("wrong tab never contacts native host",async()=>{
  const f=await fixture({tab:{id:1,url:"https://example.org/",title:"wrong"}});
  assert.equal(f.els.read.disabled,true);
  await f.els.read.action();
  assert.equal(f.logs.length,0);
});
test("account/conversation switch stops before consumption",async()=>{
  const f=await fixture();
  await f.els.read.action();
  f.state.tab={id:2,url,title:"another account"};
  await f.els.fill.action();
  assert.deepEqual(f.logs,[{op:"peek",url}]);
});
test("explicit fill imports exactly once, to selected main frame only",async()=>{
  const f=await fixture();
  await f.els.read.action();
  await f.els.fill.action();
  assert.equal(f.logs.length,3);
  assert.deepEqual(f.logs[1],{op:"consume",url,id:f.pending.id});
  assert.deepEqual(f.logs[2].scripting.target,{tabId:1,frameIds:[0]});
  assert.deepEqual(f.logs[2].scripting.args,[url,f.pending.body]);
  await f.els.fill.action();
  assert.equal(f.logs.length,3);
});
test("changed native reply cannot be inserted",async()=>{
  const f=await fixture();
  await f.els.read.action();
  f.state.consume={...f.pending,body:"different"};
  await f.els.fill.action();
  assert.equal(f.logs.length,2);
  assert.equal(f.logs.some(x=>x.scripting),false);
});
test("discard is explicit and never invokes the page",async()=>{
  const f=await fixture();
  await f.els.read.action();
  await f.els.discard.action();
  assert.deepEqual(f.logs,[{op:"peek",url},{op:"discard",url,id:f.pending.id}]);
});
