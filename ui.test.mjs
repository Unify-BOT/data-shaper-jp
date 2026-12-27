// CI専用。実サービスや認証済みブラウザに触れない、自己完結のローカル実画面試験。
import test from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {createHmac} from "node:crypto";
import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawn,spawnSync} from "node:child_process";
import {once} from "node:events";
const src=new URL(".",import.meta.url),delay=ms=>new Promise(r=>setTimeout(r,ms));
const allowed={"/":"index.html","/index.html":"index.html","/style.css":"style.css","/app.mjs":"app.mjs","/core.mjs":"core.mjs","/favicon.svg":"favicon.svg"};
const mime={"index.html":"text/html;charset=utf-8","style.css":"text/css;charset=utf-8","app.mjs":"text/javascript;charset=utf-8","core.mjs":"text/javascript;charset=utf-8","favicon.svg":"image/svg+xml"};
async function until(fn,limit=6000){const stop=Date.now()+limit;while(Date.now()<stop){try{const r=await fn();if(r)return r;}catch{}await delay(70);}throw new Error("ブラウザ試験が時間内に完了しませんでした");}
test("実Chromium: PC・390・320px、変換・検索・CSV保存", {timeout:90000},async()=>{
 const chrome=process.env.CHROME_BIN||["google-chrome","google-chrome-stable","chromium"].find(x=>spawnSync(x,["--version"],{stdio:"ignore"}).status===0);
 assert.ok(chrome,"Chrome/Chromiumが必要です（CIには事前導入済み）");
 const temp=await mkdtemp(join(tmpdir(),"tool-ui-"));let proc,ws,server;const requests=[],errors=[];
 try{
  server=createServer(async(req,res)=>{try{const name=allowed[new URL(req.url,"http://localhost").pathname];if(!name){res.writeHead(404).end();return;}const b=await readFile(new URL(name,src));res.writeHead(200,{"Content-Type":mime[name],"Cache-Control":"no-store"}).end(b);}catch{res.writeHead(500).end();}});
  server.listen(0,"127.0.0.1");await once(server,"listening");const origin="http://127.0.0.1:"+server.address().port;
  proc=spawn(chrome,["--headless=new","--remote-debugging-port=0","--remote-debugging-address=127.0.0.1","--user-data-dir="+join(temp,"profile"),"--disable-extensions","--disable-background-networking","--disable-component-update","--no-first-run","--no-default-browser-check","--disable-gpu","about:blank"],{stdio:["ignore","ignore","ignore"]});
  const port=await until(async()=>{const x=await readFile(join(temp,"profile","DevToolsActivePort"),"utf8");return Number(x.split("\n")[0]);},15000);
  const page=await until(async()=>{const list=await(await fetch("http://127.0.0.1:"+port+"/json/list")).json();return list.find(x=>x.type==="page");});
  ws=new WebSocket(page.webSocketDebuggerUrl);
  await Promise.race([once(ws,"open"),delay(5000).then(()=>{throw new Error("CDP接続失敗");})]);
  let id=0;const calls=new Map();
  ws.addEventListener("message",e=>{const m=JSON.parse(e.data);
    if(m.id&&calls.has(m.id)){const {resolve,reject,timer}=calls.get(m.id);clearTimeout(timer);calls.delete(m.id);m.error?reject(new Error("ブラウザコマンド失敗："+m.error.message)):resolve(m.result);}
    if(m.method==="Network.requestWillBeSent")requests.push(m.params.request.url);
    if(m.method==="Runtime.exceptionThrown")errors.push(m.params.exceptionDetails.text||"JS例外");
  });
  const cdp=(method,params={})=>new Promise((resolve,reject)=>{const n=++id,timer=setTimeout(()=>{calls.delete(n);reject(new Error("CDP応答なし："+method));},8000);calls.set(n,{resolve,reject,timer});ws.send(JSON.stringify({id:n,method,params}));});
  const run=async expression=>{const r=await cdp("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error("画面試験スクリプト例外");return r.result.value;};
  await cdp("Page.enable");await cdp("Runtime.enable");await cdp("Network.enable");
  for(const width of [1280,390,320]){
    await cdp("Emulation.setDeviceMetricsOverride",{width,height:900,deviceScaleFactor:1,mobile:width<500});
    await cdp("Page.navigate",{url:origin+"/"});await until(()=>run("document.readyState==='complete' && document.getElementById('run')?.disabled"));
    assert.equal(await run("innerWidth"),width);assert.ok(await run("document.documentElement.scrollWidth<=innerWidth+1"),"初期状態の横溢れ "+width);
    await run("document.getElementById('sample').click();document.getElementById('run').click();true");
    assert.ok(await run("document.getElementById('output').value.includes('123456789012345678')&&!document.getElementById('copy').disabled"));
    await run(`(()=>{const f=document.getElementById('input');f.value='{\\n "a":[1,]\\n}';f.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('run').click();return true})()`);
    assert.ok(await run("!document.getElementById('error').hidden&&document.getElementById('error').textContent.includes('2行')&&document.getElementById('copy').disabled"));
    await run(`(()=>{const m=document.getElementById('mode');m.value='jsoncsv';m.dispatchEvent(new Event('change',{bubbles:true}));const f=document.getElementById('input');f.value=JSON.stringify([{名前:'=1+1',メモ:'<literal>'},{名前:'青空',メモ:'0012'}]);f.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    if(width<500){assert.ok(await run("getComputedStyle(document.querySelector('.mobile-run')).display!=='none'&&!document.getElementById('run-inline').disabled"));await run("document.getElementById('run-inline').click();true");}
    else await run("document.getElementById('run').click();true");
    assert.ok(await run("document.getElementById('output').value.includes(\"'=1+1\")&&document.getElementById('tbody').textContent.includes('<literal>')&&!document.querySelector('#tbody literal')"));
    assert.ok(await run("document.querySelectorAll('#tbody tr').length===2"));
    await run(`(()=>{const f=document.getElementById('search');f.value='青空';f.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    assert.equal(await run("document.querySelectorAll('#tbody tr').length"),1);
    await run("document.querySelectorAll('#columns input')[1].click();true");assert.ok(await run("document.getElementById('table-count').textContent.includes('1列')"));
    await run("document.getElementById('all-cols').click();true");
    assert.ok(await run("document.documentElement.scrollWidth<=innerWidth+1"),"表表示時の横溢れ "+width);
    if(width===390){
      // CSV保存のUTF-8 BOM・CRLFを実際のダウンロードファイルで確認。
      await cdp("Page.setDownloadBehavior",{behavior:"allow",downloadPath:temp});
      await run("document.getElementById('download').click();true");
      const bytes=await until(async()=>{const b=await readFile(join(temp,"data-shaper.csv"));return b.length?b:null;});
      assert.deepEqual([...bytes.subarray(0,3)],[0xef,0xbb,0xbf]);
      assert.ok(bytes.toString().includes("\r\n"));
    }
    await run(`(()=>{const m=document.getElementById('mode');m.value='csvjson';m.dispatchEvent(new Event('change',{bubbles:true}));document.getElementById('sample').click();document.getElementById('run').click();return true})()`);
    const result=await run("JSON.parse(document.getElementById('output').value)");
    assert.equal(result[0]["数量"],"003");assert.ok(result[1]["メモ"].includes("\r\n"));
    assert.ok(await run("document.documentElement.scrollWidth<=innerWidth+1"),"CSV逆変換時の横溢れ "+width);
  }
  assert.equal(errors.length,0,"画面のJavaScript例外");
  assert.ok(requests.every(u=>u.startsWith(origin+"/")||u.startsWith("blob:")||u==="about:blank"),"外部URLへのリクエストが発生しました");
 }finally{if(ws)ws.close();if(proc&&!proc.killed){proc.kill();await Promise.race([once(proc,"exit").catch(()=>{}),delay(2000)]);}if(server)await new Promise(r=>server.close(r));await rm(temp,{recursive:true,force:true}).catch(()=>{});}
});
