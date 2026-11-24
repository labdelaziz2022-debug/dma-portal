import {downloadCsv} from './format';
export const executionColumns=['orderDate','clientName','nin','broker','bloomberg','direction','market','currency','dollarRate','system','localAmount','usdAmount','buyQuantity','sellQuantity','netQuantity','quantity'];
export const summaryColumns=['clientName','nin','broker','bloomberg','market','buyUsd','sellUsd','grossUsd','netUsd','buyQuantity','sellQuantity','netQuantity','quantity','recordCount','clients','securities','brokers','activeDays','localTotals'];
export const analysisColumnLabel=(key:string)=>({clientName:'End client',nin:'NIN',buyQuantity:'Buy quantity',sellQuantity:'Sell quantity',netQuantity:'Net executed quantity',bloomberg:'Bloomberg',buyUsd:'Buy USD',sellUsd:'Sell USD',grossUsd:'Gross USD',netUsd:'Net buying USD',usdAmount:'Executed value USD',localAmount:'Local executed value',localTotals:'Local totals by currency',recordCount:'Analysis records',system:'Internal system',orderDate:'Order date',dollarRate:'Dollar rate'}[key]??key.replace(/([a-z])([A-Z])/g,'$1 $2'));
const value=(raw:unknown)=>raw&&typeof raw==='object'?JSON.stringify(raw):raw??'';
export function analysisCsv(rows:Record<string,unknown>[],columns:readonly string[]):string {
 const cell=(input:unknown)=>{const text=String(value(input));return `"${(/^[\s\uFEFF]*[=+@-]/.test(text)?"'":'')+text.replace(/"/g,'""')}"`;};
 return [columns.map(key=>cell(analysisColumnLabel(key))).join(','),...rows.map(row=>columns.map(key=>cell(row[key])).join(','))].join('\r\n');
}
export async function downloadClientAnalysis(rows:Record<string,unknown>[],columns:string[],format:'csv'|'xlsx',name:string){
 if(format==='csv'){downloadCsv(`${name}.csv`,analysisCsv(rows,columns));return;}
 const {default:ExcelJS}=await import('exceljs');
 const workbook=new ExcelJS.Workbook();const sheet=workbook.addWorksheet('Execution analysis');
 sheet.columns=columns.map(key=>({key,header:analysisColumnLabel(key),width:key==='localTotals'?40:22}));
 for(const row of rows)sheet.addRow(Object.fromEntries(columns.map(key=>[key,value(row[key])])));
 sheet.views=[{state:'frozen',ySplit:1}];sheet.autoFilter={from:{row:1,column:1},to:{row:Math.max(1,sheet.rowCount),column:columns.length}};
 sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF123C50'}};
 const buffer=await workbook.xlsx.writeBuffer();const blob=new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`${name}.xlsx`;link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
