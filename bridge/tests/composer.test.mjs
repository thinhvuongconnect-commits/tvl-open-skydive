import {test} from "node:test";
import assert from "node:assert/strict";
import {fillComposer} from "../extension/policy.js";
const url = "https://chatgpt.com/c/12345678-1234-1234-1234-123456789abc";

function fixture({existing="", hidden=false, disabled=false, ambiguous=false, changeOnFocus=false, editable=false, success=true, rich=false}={}) {
  let node, insertions = [], sendCalls = 0;
  class TextArea {
    constructor() { this.value=existing; this.disabled=disabled; }
    getClientRects() {return hidden?[]:[{}];}
    getAttribute() {return null;}
    closest() {return null;}
    focus() {document.activeElement=this; if(changeOnFocus)location.href=url+"/changed";}
    click() {sendCalls++;}
    querySelector() {return rich?{}:null;}
  }
  globalThis.HTMLTextAreaElement=TextArea;
  globalThis.location={href:url,origin:"https://chatgpt.com"};
  globalThis.window={getSelection:()=>({removeAllRanges(){},addRange(){}})};
  window.top=window;
  if (editable) {
    node={
      isContentEditable:true, innerText:existing, textContent:existing,
      getClientRects:()=>hidden?[]:[{}], getAttribute:()=>null, closest:()=>null,
      querySelector:()=>rich?{}:null, focus(){document.activeElement=this; if(changeOnFocus)location.href=url+"/changed";}
    };
  } else node=new TextArea();
  globalThis.document={
    activeElement:null,
    querySelectorAll(selector){assert.equal(selector,"#prompt-textarea");return ambiguous?[node,node]:[node];},
    createRange:()=>({selectNodeContents(){}}),
    execCommand(command,show,text){
      insertions.push([command,show,text]);
      assert.equal(command,"insertText");
      if(success) {if(editable)node.innerText=node.textContent=text;else node.value=text;}
      return success;
    }
  };
  return {node,insertions,sendCalls:()=>sendCalls};
}

test("textarea: literal Vietnamese and no send",()=>{
  const f=fixture();const body="Tìm việc & <test>\nDòng hai";
  assert.equal(fillComposer(url,body).ok,true);
  assert.equal(f.node.value,body);
  assert.deepEqual(f.insertions,[["insertText",false,body]]);
  assert.equal(f.sendCalls(),0);
});
test("contenteditable literal text only",()=>{
  const f=fixture({editable:true});
  assert.equal(fillComposer(url,"xin chào").ok,true);
  assert.equal(f.node.textContent,"xin chào");
});
test("wrong conversation, invalid destination, changed tab in focus",()=>{
  let f=fixture();
  assert.equal(fillComposer(url+"/wrong","hello").code,"target");
  assert.equal(f.insertions.length,0);
  f=fixture({changeOnFocus:true});
  assert.equal(fillComposer(url,"hello").code,"changed");
  assert.equal(f.insertions.length,0);
});
test("nonempty including whitespace never overwritten",()=>{
  for(const existing of ["existing"," "]) {
    let f=fixture({existing});
    assert.equal(fillComposer(url,"hello").code,"occupied");
    assert.equal(f.node.value,existing);
    assert.equal(f.insertions.length,0);
  }
});
test("hidden disabled or ambiguous composer",()=>{
  for(const opts of [{hidden:true},{disabled:true},{ambiguous:true}]) {
    const f=fixture(opts);
    assert.equal(fillComposer(url,"hello").code,"composer");
    assert.equal(f.insertions.length,0);
  }
});
test("rich draft and failed insertion stop; no retry",()=>{
  let f=fixture({editable:true,rich:true});
  assert.equal(fillComposer(url,"new").code,"occupied");
  assert.equal(f.insertions.length,0);
  f=fixture({success:false});
  assert.equal(fillComposer(url,"new").code,"insert");
  assert.equal(f.insertions.length,1);
});
