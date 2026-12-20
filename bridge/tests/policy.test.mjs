import {test} from "node:test";
import assert from "node:assert/strict";
import {validUrl,sameTab,validTask} from "../extension/policy.js";
const url="https://chatgpt.com/c/12345678-1234-1234-1234-123456789abc";
test("canonical chat URLs, no alternate destinations",()=>{
  assert.equal(validUrl(url),true);
  assert.equal(validUrl(url.replace("/c/","/g/g-dot/c/")),true);
  for (const u of [url+"?x=1",url+"#x",url+"\n",url+"/",url.replace("/c/","/share/"),url.replace("chatgpt.com","chatgpt.com@evil.test"),"https://chatgpt.com/"]) assert.equal(validUrl(u),false,u);
});
test("same tab requires ID AND exact URL",()=>{
  let target={id:1,url};
  assert.equal(sameTab({...target},target),true);
  assert.equal(sameTab({id:2,url},target),false);
  assert.equal(sameTab({id:1,url:url.replace("abc","def")},target),false);
});
test("task expires, limits UTF8 and control bytes",()=>{
  const task={ok:true,id:"a-b",body:"Nghiên cứu tiếng Việt",expires:1300};
  assert.equal(validTask(task,1000),true);
  for (const o of [{expires:1000},{expires:1400},{body:"a".repeat(8193)},{body:"x\0y"},{body:""},{id:"!"},{ok:false}]) assert.equal(validTask({...task,...o},1000),false);
});
