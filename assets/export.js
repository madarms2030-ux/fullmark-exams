// A small standards-based XLSX writer: stored ZIP entries, inline text and numeric cells.
const utf8=new TextEncoder();
const esc=t=>String(t??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function crc(bytes){let x=-1;for(const b of bytes){x^=b;for(let i=0;i<8;i++)x=(x>>>1)^((x&1)?0xedb88320:0)}return (x^-1)>>>0}
function fields(items){let size=items.reduce((a,[n])=>a+n,0),out=new Uint8Array(size),v=new DataView(out.buffer),i=0;for(const [n,x] of items){if(n===4)v.setUint32(i,x,true);else v.setUint16(i,x,true);i+=n}return out}
function zip(parts){
 const local=[],central=[];let offset=0,cs=0;
 for(const [name,text] of Object.entries(parts)){
  const n=utf8.encode(name),s=utf8.encode(text),c=crc(s);
  const common=[[2,20],[2,0],[2,0],[2,0],[2,33],[4,c],[4,s.length],[4,s.length],[2,n.length],[2,0]];
  const h=fields([[4,0x04034b50],...common]);local.push(h,n,s);
  const d=fields([[4,0x02014b50],[2,20],...common,[2,0],[2,0],[2,0],[4,0],[4,offset]]);central.push(d,n);cs+=d.length+n.length;offset+=h.length+n.length+s.length;
 }
 const count=Object.keys(parts).length,end=fields([[4,0x06054b50],[2,0],[2,0],[2,count],[2,count],[4,cs],[4,offset],[2,0]]);
 return new Blob([...local,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
export function workbook(rows){
 const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/package/2006/relationships',office='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 const data=rows.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((v,j)=>{const ref=String.fromCharCode(65+j)+(i+1);return typeof v==='number'?'<c r="'+ref+'"><v>'+v+'</v></c>':'<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+esc(v)+'</t></is></c>'}).join('')+'</row>').join('');
 return zip({'[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
 '_rels/.rels':'<Relationships xmlns="'+rel+'"><Relationship Id="r1" Type="'+office+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':'<workbook xmlns="'+main+'" xmlns:r="'+office+'"><sheets><sheet name="فل مارك" sheetId="1" r:id="r1"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':'<Relationships xmlns="'+rel+'"><Relationship Id="r1" Type="'+office+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
 'xl/worksheets/sheet1.xml':'<worksheet xmlns="'+main+'"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"/></sheetViews><sheetData>'+data+'</sheetData></worksheet>'});
}
export function csv(rows){return new Blob(['\uFEFF'+rows.map(r=>r.map(v=>{let s=String(v??'');if(/^[\s]*[=+@-]|^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'})}
export function download(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),2000)}
