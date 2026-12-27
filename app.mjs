import{LIMITS,DataError,inputBytes,displayText,replaceVisibleText,reconcileVisibleText,parseJSON,stringifyJSON,jsonToTable,parseCSV,selectColumns,tableToCSV,tableToJSON,findMatches,filterRows}from"./core.mjs";
const $=id=>document.getElementById(id),input=$("input"),output=$("output"),mode=$("mode"),notice=$("status"),error=$("error"),run=$("run"),search=$("search");
let sourceTable=null,selected=[],resultTable=null,ready=false,matchIndex=-1,resultFormat="JSON",fileEpoch=0,inputRaw="",outputRaw="";
const fmt=n=>n.toLocaleString("ja-JP");
const size=n=>n<1024?fmt(n)+" B":n<1048576?(n/1024).toFixed(1)+" KiB":(n/1048576).toFixed(2)+" MiB";
const delim=()=>$("delimiter").value==="tab"?"\t":$("delimiter").value;
const isJSON=()=>mode.value!=="csvjson";
const tableMode=()=>["jsoncsv","csvjson"].includes(mode.value);
const jsonExample='[\n  {"店舗":"青空書店","商品":"ノート","数量":3,"商品番号":123456789012345678,"メモ":"限定, 春"},\n  {"店舗":"山風文具","商品":"鉛筆","数量":12,"商品番号":9007199254740993,"メモ":"再入荷\\n確認済み"}\n]';
const csvExample='店舗,商品,数量,商品番号,メモ\r\n青空書店,ノート,003,001234,"限定, 春"\r\n山風文具,鉛筆,12,009999,"再入荷\r\n確認済み"';
function setStatus(text){notice.textContent=text;}
function showError(e){
  error.hidden=false;error.textContent=(e instanceof DataError?e.message+"（"+e.line+"行 "+e.column+"列）":e?.message||"処理できませんでした。");
  setStatus("入力を確認してください。");ready=false;outputRaw="";$("copy").disabled=true;$("download").disabled=true;output.value="";$("output-count").textContent="0 B";$("protection-count").textContent="";
}
function clearError(){error.hidden=true;error.textContent="";}
function counts(){const n=inputBytes(inputRaw);$("input-count").textContent=size(n)+" / 1 MiB";run.disabled=!input.value.length||n>LIMITS.bytes;$("run-inline").disabled=run.disabled;}
function clearResult(){
  sourceTable=null;resultTable=null;selected=[];ready=false;outputRaw="";output.value="";$("output-count").textContent="0 B";$("protection-count").textContent="";$("preview-section").hidden=true;$("columns").replaceChildren();$("thead").replaceChildren();$("tbody").replaceChildren();$("copy").disabled=true;$("download").disabled=true;matchIndex=-1;updateSearch();clearError();
}
function changed(raw=inputRaw){inputRaw=raw;fileEpoch++;clearResult();counts();setStatus(input.value?"変換するボタンで結果を確認してください。":"入力してください。1 MiBまで処理できます。");}
function modeChanged(){
  $("input-format").textContent=isJSON()?"JSON":"CSV";resultFormat=mode.value==="jsoncsv"?"CSV":"JSON";$("output-format").textContent=resultFormat;
  input.placeholder=isJSON()?"ここにJSONを貼り付けてください":"ここにCSVを貼り付けてください";
  $("indent-wrap").hidden=mode.value==="compact"||mode.value==="jsoncsv";
  $("delimiter-wrap").hidden=!tableMode();$("header-wrap").hidden=mode.value!=="csvjson";
  $("csv-options").hidden=resultFormat!=="CSV";$("formula-note").hidden=resultFormat!=="CSV";
  changed();
}
function currentIndices(){return selected.flatMap((on,i)=>on?[i]:[]);}
function setOutput(text){outputRaw=text;output.value=text;ready=true;$("output-count").textContent=size(inputBytes(text));$("copy").disabled=!text.length;$("download").disabled=!text.length;matchIndex=-1;updateSearch();}
function renderColumns(){
  const box=$("columns");box.replaceChildren();
  sourceTable.columns.forEach((name,index)=>{const label=document.createElement("label");label.className="check";const check=document.createElement("input");check.type="checkbox";check.checked=selected[index];check.addEventListener("change",()=>{selected[index]=check.checked;renderTableResult();});
    label.append(check,document.createTextNode(name||"（空の列名）"));box.appendChild(label);});
  $("preview-section").hidden=false;
}
function cell(tag,text){const el=document.createElement(tag);el.textContent=String(text);return el;}
function preview(){
  if(!resultTable)return;
  const t=resultTable,filtered=filterRows(t,search.value,100),head=$("thead"),body=$("tbody");head.replaceChildren();body.replaceChildren();
  const row=document.createElement("tr");const first=cell("th","#");first.scope="col";row.appendChild(first);
  t.columns.forEach(c=>{const th=cell("th",c);th.scope="col";row.appendChild(th);});head.appendChild(row);
  const frag=document.createDocumentFragment();
  for(const item of filtered.rows){const tr=document.createElement("tr");tr.appendChild(cell("td",item.index+1));for(const v of item.row)tr.appendChild(cell("td",v));frag.appendChild(tr);}body.appendChild(frag);
  $("table-count").textContent=fmt(t.rows.length)+"行・"+fmt(t.columns.length)+"列";
  $("preview-hint").textContent=(!t.columns.length?"列が選択されていません。":fmt(filtered.matches)+"行が一致・先頭"+fmt(filtered.rows.length)+"行を表示。");
}
function renderTableResult(){
  clearError();try{const indices=currentIndices();resultTable=selectColumns(sourceTable,indices);
    if(!indices.length&&sourceTable.columns.length){ready=false;outputRaw="";output.value="";$("output-count").textContent="0 B";$("copy").disabled=true;$("download").disabled=true;$("protection-count").textContent="";setStatus("出力する列を1つ以上選択してください。");matchIndex=-1;updateSearch();preview();return;}
    if(mode.value==="jsoncsv"){const r=tableToCSV(resultTable,{delimiter:delim(),protect:$("protect").checked});$("protection-count").textContent=$("protect").checked?"式の無効化 "+fmt(r.protectedCells)+"セル":"式の無効化なし";setOutput(r.text);}
    else{$("protection-count").textContent="";setOutput(tableToJSON(resultTable,Number($("indent").value)));}
    setStatus("変換できました。内容を確認してから保存してください。");preview();
  }catch(e){showError(e);}
}
function convert(){
  clearResult();try{
    if(mode.value==="format"||mode.value==="compact"){const parsed=parseJSON(inputRaw);setOutput(stringifyJSON(parsed,mode.value==="compact"?0:Number($("indent").value)));setStatus("有効なJSONです。整形が完了しました。");}
    else{sourceTable=mode.value==="jsoncsv"?jsonToTable(parseJSON(inputRaw)):parseCSV(inputRaw,{delimiter:delim(),header:$("header").checked});
      selected=sourceTable.columns.map(()=>true);renderColumns();renderTableResult();}
  }catch(e){showError(e);}
}
function updateSearch(){
  const q=search.value,m=findMatches(output.value,q);
  $("search-count").textContent=!q?"未検索":fmt(m.positions.length)+(m.truncated?"件以上":"件");
  $("next").disabled=!q||!m.positions.length;
  if(resultTable)preview();
}
function nextMatch(){const q=search.value,m=findMatches(output.value,q);if(!m.positions.length)return;matchIndex=(matchIndex+1)%m.positions.length;output.focus();output.setSelectionRange(m.positions[matchIndex],m.positions[matchIndex]+q.length);$("search-count").textContent=(matchIndex+1)+" / "+m.positions.length+(m.truncated?"+":"");}
run.addEventListener("click",convert);
$("run-inline").addEventListener("click",()=>{if(run.disabled)return;convert();(ready?$("result-panel"):$("error")).scrollIntoView({block:"start",behavior:"auto"});});
mode.addEventListener("change",modeChanged);
input.addEventListener("input",()=>changed(reconcileVisibleText(inputRaw,input.value)));
input.addEventListener("paste",e=>{
  if(!e.clipboardData||!Array.from(e.clipboardData.types).includes("text/plain"))return;
  e.preventDefault();const start=input.selectionStart,end=input.selectionEnd,text=e.clipboardData.getData("text/plain"),raw=replaceVisibleText(inputRaw,start,end,text);
  if(inputBytes(raw)>LIMITS.bytes){clearResult();showError(new DataError("入力はUTF-8で1 MiB以内にしてください"));return;}
  input.value=displayText(raw);changed(raw);const cursor=start+displayText(text).length;input.setSelectionRange(cursor,cursor);
});
$("sample").addEventListener("click",()=>{const raw=isJSON()?jsonExample:csvExample;input.value=raw;changed(raw);input.focus();});
$("clear").addEventListener("click",()=>{input.value="";changed("");input.focus();});
for(const id of ["delimiter","header","indent"]){$(id).addEventListener("change",()=>{if(input.value)convert();else changed();});}
$("protect").addEventListener("change",()=>{const on=$("protect").checked,n=$("formula-note");n.classList.toggle("warning",!on);n.textContent=on?"危険な先頭文字に「'」を付けて、表計算ソフトの式としての実行を防ぎます。":"注意：表計算式の無効化を解除しています。保存したCSVを表計算ソフトで開く場合は必ず確認してください。";if(sourceTable)renderTableResult();});
$("all-cols").addEventListener("click",()=>{if(!sourceTable)return;selected.fill(true);renderColumns();renderTableResult();});
$("no-cols").addEventListener("click",()=>{if(!sourceTable)return;selected.fill(false);renderColumns();renderTableResult();});
search.addEventListener("input",()=>{matchIndex=-1;updateSearch();});
$("next").addEventListener("click",nextMatch);
$("file").addEventListener("change",async(e)=>{
  const f=e.target.files?.[0];if(!f)return;clearResult();const epoch=++fileEpoch;
  try{if(f.size>LIMITS.bytes)throw new DataError("ファイルは1 MiB以内にしてください");const buffer=await f.arrayBuffer();if(epoch!==fileEpoch)return;const text=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(buffer);input.value=text;changed(text);setStatus("ファイルを読み込みました。選択した形式を確認して変換してください。");}
  catch(err){if(epoch===fileEpoch)showError(err instanceof DataError?err:new DataError("UTF-8のテキストファイルを選んでください"));}
  finally{e.target.value="";}
});
$("copy").addEventListener("click",async()=>{if(!ready||!outputRaw)return;try{await navigator.clipboard.writeText(outputRaw);setStatus("変換結果をコピーしました。");}catch{output.focus();output.select();setStatus("結果を選択しました。端末のコピー操作でコピーしてください。");}});
$("download").addEventListener("click",()=>{if(!ready||!outputRaw)return;const csv=resultFormat==="CSV",content=(csv&&$("bom").checked?"\uFEFF":"")+outputRaw;const url=URL.createObjectURL(new Blob([content],{type:csv?"text/csv;charset=utf-8":"application/json;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download=csv?"data-shaper.csv":"data-shaper.json";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);setStatus("変換結果を保存しました。");});
input.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.key==="Enter"){e.preventDefault();if(!run.disabled)convert();}});
modeChanged();
