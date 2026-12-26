// 入出力はすべて端末内。外部依存なし。
export const LIMITS=Object.freeze({bytes:1024*1024,output:4*1024*1024,depth:64,nodes:100000,rows:5000,cols:200,cells:100000});
export class DataError extends Error{
  constructor(message,text="",index=0){super(message);this.name="DataError";const p=position(text,index);this.line=p.line;this.column=p.column;}
}
export function position(text,index){
  let line=1,column=1;
  for(let i=0;i<Math.min(index,text.length);){
    const c=text[i++];
    if(c==="\r"){if(text[i]==="\n"&&i<index)i++;line++;column=1;}
    else if(c==="\n"){line++;column=1;}
    else {if(c.charCodeAt(0)>=0xD800&&c.charCodeAt(0)<=0xDBFF&&i<index&&text.charCodeAt(i)>=0xDC00&&text.charCodeAt(i)<=0xDFFF)i++;column++;}
  }return {line,column};
}
const bytes=s=>new TextEncoder().encode(s).length;
export function inputBytes(s){return bytes(String(s));}
// textareaはCRLF/CRをLFに変えるため、元の文字列と表示を分けて扱う。
export function displayText(raw){return String(raw).replace(/\r\n?/g,"\n");}
function rawOffset(raw,visibleOffset){
  let i=0,n=0;while(n<visibleOffset&&i<raw.length){i+=raw[i]==="\r"&&raw[i+1]==="\n"?2:1;n++;}return i;
}
export function replaceVisibleText(raw,start,end,inserted){
  const old=displayText(raw),intended=old.slice(0,start)+displayText(inserted)+old.slice(end);
  const candidate=raw.slice(0,rawOffset(raw,start))+inserted+raw.slice(rawOffset(raw,end));
  return displayText(candidate)===intended?candidate:intended;
}
export function reconcileVisibleText(raw,visible){
  const old=displayText(raw);if(old===visible)return raw;
  let start=0,end=old.length,newEnd=visible.length;
  while(start<end&&start<newEnd&&old[start]===visible[start])start++;
  while(end>start&&newEnd>start&&old[end-1]===visible[newEnd-1]){end--;newEnd--;}
  return replaceVisibleText(raw,start,end,visible.slice(start,newEnd));
}
function checkInput(s){if(typeof s!=="string")throw new TypeError("文字列を指定してください");if(s.length>LIMITS.bytes||bytes(s)>LIMITS.bytes)throw new DataError("入力はUTF-8で1 MiB以内にしてください");return s.charCodeAt(0)===0xFEFF?s.slice(1):s;}
export class JsonNumber{constructor(raw){this.raw=raw;Object.freeze(this);}}
const numberPattern=/-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y;
export function parseJSON(source){
  const s=checkInput(source);let i=0,nodes=0;
  const fail=(m,at=i)=>{throw new DataError(m,s,at);};
  const ws=()=>{while(i<s.length&&" \t\r\n".includes(s[i]))i++;};
  const consume=c=>{if(s[i]!==c)fail("「"+c+"」が必要です");i++;};
  function str(){
    const start=i++;while(i<s.length){
      const at=i,c=s[i++];
      if(c==='"'){try{return JSON.parse(s.slice(start,i));}catch{fail("文字列の形式が正しくありません",start);}}
      if(c.charCodeAt(0)<32)fail("文字列内の改行・制御文字はエスケープしてください",at);
      if(c==="\\"){
        if(i>=s.length)fail("エスケープが途中で終わっています");
        const e=s[i++];if(e==="u"){for(let k=0;k<4;k++){if(i>=s.length||!/[0-9a-f]/i.test(s[i]))fail("Unicodeエスケープには16進数4桁が必要です");i++;}}
        else if(!'"\\/bfnrt'.includes(e))fail("無効なエスケープです",i-1);
      }
    }fail("文字列の閉じ引用符がありません",s.length);
  }
  function val(depth){
    if(depth>LIMITS.depth)fail("JSONの入れ子は64階層以内にしてください");
    if(++nodes>LIMITS.nodes)fail("JSONの要素数上限を超えました");
    ws();const c=s[i];
    if(c==='"')return str();
    if(c==="{"){
      i++;ws();const m=new Map();if(s[i]==="}"){i++;return m;}
      while(true){
        if(s[i]!=='"')fail("オブジェクトのキーは二重引用符で囲んでください");
        const at=i,k=str();if(m.has(k))fail("同じキーが重複しています",at);
        ws();consume(":");m.set(k,val(depth+1));ws();
        if(s[i]==="}"){i++;return m;}consume(",");ws();
      }
    }
    if(c==="["){
      i++;ws();const a=[];if(s[i]==="]"){i++;return a;}
      while(true){a.push(val(depth+1));ws();if(s[i]==="]"){i++;return a;}consume(",");ws();}
    }
    for(const [literal,value] of [["true",true],["false",false],["null",null]]){
      if(c===literal[0]){for(let k=0;k<literal.length;k++)if(s[i+k]!==literal[k])fail("無効なJSONの値です",i+k);i+=literal.length;return value;}
    }
    if(c==="-"||(c&&/[0-9]/.test(c))){
      numberPattern.lastIndex=i;const m=numberPattern.exec(s);if(!m)fail("数値の形式が正しくありません");i=numberPattern.lastIndex;return new JsonNumber(m[0]);
    }
    fail(i>=s.length?"JSONの値がありません":"無効なJSONの値です");
  }
  const result=val(0);ws();if(i!==s.length)fail("JSONの後ろに余分な文字があります");return result;
}
export function stringifyJSON(value,indent=2){
  if(![0,2,4].includes(indent))throw new TypeError("未対応のインデント");
  let length=0;const parts=[];
  const put=s=>{length+=s.length;if(length>LIMITS.output)throw new DataError("出力が4 MiBを超えます");parts.push(s);};
  const newline=d=>{if(indent)put("\n"+" ".repeat(indent*d));};
  function walk(v,d){
    if(d>LIMITS.depth+2)throw new DataError("出力の入れ子が深すぎます");
    if(v instanceof JsonNumber){put(v.raw);return;}
    if(v===null||typeof v==="boolean"||typeof v==="string"){put(JSON.stringify(v));return;}
    if(Array.isArray(v)){
      put("[");v.forEach((x,j)=>{if(j)put(",");newline(d+1);walk(x,d+1);});if(v.length)newline(d);put("]");return;
    }
    if(v instanceof Map){put("{");let j=0;for(const [k,x] of v){if(j++)put(",");newline(d+1);put(JSON.stringify(k));put(indent?": ":":");walk(x,d+1);}if(v.size)newline(d);put("}");return;}
    throw new TypeError("未対応のJSON値です");
  }
  walk(value,0);const out=parts.join("");if(bytes(out)>LIMITS.output)throw new DataError("出力が4 MiBを超えます");return out;
}
function tableBounds(rows,cols){if(rows>LIMITS.rows)throw new DataError("データ行は5,000行以内にしてください");if(cols>LIMITS.cols)throw new DataError("列は200列以内にしてください");if(rows*cols>LIMITS.cells)throw new DataError("表は100,000セル以内にしてください");}
export function jsonToTable(value){
  const list=Array.isArray(value)?value:[value];if(list.length===0)return {columns:[],rows:[]};
  const records=list.every(x=>x instanceof Map),anyRecord=list.some(x=>x instanceof Map);
  if(anyRecord&&!records)throw new DataError("配列にオブジェクトと他の値が混在しています。どちらかに揃えてください");
  if(!records){tableBounds(list.length,1);return {columns:["値"],rows:list.map(x=>[cellText(x)])};}
  const columns=[],seen=new Set();for(const row of list)for(const k of row.keys())if(!seen.has(k)){seen.add(k);columns.push(k);if(columns.length>LIMITS.cols)throw new DataError("列は200列以内にしてください");}
  tableBounds(list.length,columns.length);
  return {columns,rows:list.map(row=>columns.map(k=>row.has(k)?cellText(row.get(k)):""))};
}
function cellText(v){return typeof v==="string"?v:stringifyJSON(v,0);}
function delimiterCheck(delimiter){if(![",","\t",";"].includes(delimiter))throw new TypeError("未対応の区切り文字");}
export function parseCSV(source,{delimiter=",",header=true}={}){
  delimiterCheck(delimiter);const s=checkInput(source);
  if(!s.length)throw new DataError("CSVの入力が空です");
  let i=0,state="start",field="",row=[],rows=[],starts=[],rowStart=0,cells=0;
  const fail=(m,at=i)=>{throw new DataError(m,s,at);};
  function pushField(){row.push(field);field="";if(row.length>LIMITS.cols)fail("列は200列以内にしてください");if(++cells>LIMITS.cells+LIMITS.cols)fail("表のセル数上限を超えました");}
  function pushRow(){pushField();rows.push(row);starts.push(rowStart);row=[];if(rows.length>LIMITS.rows+(header?1:0))fail("データ行は5,000行以内にしてください");}
  while(i<s.length){
    const c=s[i];
    if(state==="quoted"){
      if(c==='"'){if(s[i+1]==='"'){field+='"';i+=2;}else{state="closed";i++;}}
      else{field+=c;i++;}continue;
    }
    if(c===delimiter){pushField();state="start";i++;continue;}
    if(c==="\r"||c==="\n"){
      pushRow();if(c==="\r"&&s[i+1]==="\n")i+=2;else i++;state="start";rowStart=i;continue;
    }
    if(state==="closed")fail("閉じ引用符の後には区切り文字または改行が必要です");
    if(c==='"'){if(state!=="start")fail("引用符はフィールドの先頭に置いてください");state="quoted";i++;continue;}
    field+=c;state="plain";i++;
  }
  if(state==="quoted")fail("閉じていないCSV引用符があります",s.length);
  if(rowStart<s.length||row.length||state!=="start")pushRow();
  const width=rows[0].length;
  for(let r=1;r<rows.length;r++)if(rows[r].length!==width)fail("列数が先頭行と異なります（"+width+"列を想定）",starts[r]);
  const columns=header?rows.shift():Array.from({length:width},(_,j)=>"列"+(j+1));
  if(header){const seen=new Set();for(const k of columns){if(!k.trim())fail("空の列名は使用できません",0);if(seen.has(k))fail("列名が重複しています",0);seen.add(k);}}
  tableBounds(rows.length,columns.length);return {columns,rows};
}
export function selectColumns(table,indices){
  if(!Array.isArray(indices)||new Set(indices).size!==indices.length||indices.some(i=>!Number.isInteger(i)||i<0||i>=table.columns.length))throw new TypeError("列指定が正しくありません");
  return {columns:indices.map(i=>table.columns[i]),rows:table.rows.map(r=>indices.map(i=>r[i]))};
}
// CSVの表計算式を既定で無効化。NFKCは検査だけに使い、元の文字列は変えない。
export function protectFormula(value){
  const s=String(value),n=s.normalize("NFKC");
  return /^[\t\r\n]/.test(n)||/^[\s\u0000-\u001f\u007f\u200b-\u200d\u2060\ufeff]*[=+\-@]/u.test(n)?{value:"'"+s,changed:true}:{value:s,changed:false};
}
export function tableToCSV(table,{delimiter=",",protect=true}={}){
  delimiterCheck(delimiter);tableBounds(table.rows.length,table.columns.length);
  if(!table.columns.length)return {text:"",protectedCells:0};
  let count=0,length=0;const lines=[];
  const escape=v=>{
    let value=String(v);if(protect){const p=protectFormula(value);value=p.value;if(p.changed)count++;}
    return value.includes(delimiter)||/["\r\n]/.test(value)||/^\s|\s$/.test(value)?'"'+value.replace(/"/g,'""')+'"':value;
  };
  for(const row of [table.columns,...table.rows]){const line=row.map(escape).join(delimiter);length+=line.length+2;if(length>LIMITS.output)throw new DataError("出力が4 MiBを超えます");lines.push(line);}
  const text=lines.join("\r\n");if(bytes(text)>LIMITS.output)throw new DataError("出力が4 MiBを超えます");return {text,protectedCells:count};
}
export function tableToJSON(table,indent=2){tableBounds(table.rows.length,table.columns.length);return stringifyJSON(table.rows.map(row=>new Map(table.columns.map((k,i)=>[k,row[i]]))),indent);}
export function findMatches(text,query,max=1000){
  if(!query)return {positions:[],truncated:false};
  const positions=[];let start=0;
  for(;;){const i=text.indexOf(query,start);if(i<0)return {positions,truncated:false};if(positions.length>=max)return {positions,truncated:true};positions.push(i);start=i+Math.max(1,query.length);}
}
export function filterRows(table,query,max=100){let matches=0;const rows=[];for(const [index,row] of table.rows.entries()){if(!query||row.some(c=>c.includes(query))){matches++;if(rows.length<max)rows.push({index,row});}}return {matches,rows};}
