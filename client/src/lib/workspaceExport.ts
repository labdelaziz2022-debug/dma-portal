import { downloadCsv } from './format';

export function exportWorkspaceRows(filename:string,rows:readonly object[]) {
 const columns=[...new Set(rows.flatMap(row=>Object.keys(row)))];
 const cell=(value:unknown)=>{const text=value===null||value===undefined?'':typeof value==='object'?JSON.stringify(value):String(value);return `"${(/^[\s\uFEFF]*[=+@-]/.test(text)?"'":'')+text.replace(/"/g,'""')}"`;};
 downloadCsv(filename,[columns.map(cell).join(','),...rows.map(row=>columns.map(key=>cell((row as Record<string,unknown>)[key])).join(','))].join('\r\n'));
}
