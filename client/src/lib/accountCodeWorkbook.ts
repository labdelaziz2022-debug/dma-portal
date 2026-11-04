import type { AccountCodeResultRow, AccountCodesSummary } from "../api/types";

export type UploadedCell = string | number | boolean | Date | null;

export interface UploadedCodeTable {
  fileName: string;
  sheetName: string;
  headers: string[];
  rows: UploadedCell[][];
  displayRows: string[][];
  defaultCodeColumnIndex: number;
  truncatedRowCount: number;
}

export interface UploadedCodeSelection {
  codes: string[];
  sourceRowIndexes: number[];
}

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const MAX_ROWS = 2_000;
const MAX_COLUMNS = 60;

function uniqueHeaders(values: string[], columnCount: number): string[] {
  const seen = new Map<string, number>();
  return Array.from({ length: columnCount }, (_, index) => {
    const base = values[index]?.trim() || `Column ${index + 1}`;
    const normalized = base.toLocaleLowerCase();
    const count = (seen.get(normalized) ?? 0) + 1;
    seen.set(normalized, count);
    return count === 1 ? base : `${base} (${count})`;
  });
}

function detectCodeColumn(headers: string[]): number {
  const normalized = headers.map((header) => header.toLocaleLowerCase().replace(/[^a-z0-9]/g, ""));
  const priorities = ["accountcode", "clientcode", "code", "value"];
  for (const name of priorities) {
    const index = normalized.indexOf(name);
    if (index >= 0) return index;
  }
  const partial = normalized.findIndex((header) => header.includes("accountcode") || header.endsWith("code"));
  return partial >= 0 ? partial : 0;
}

function delimiterFor(text: string): string {
  const firstRecord = text.split(/\r?\n/, 1)[0] ?? "";
  const counts = [",", ";", "\t"].map((delimiter) => ({
    delimiter,
    count: firstRecord.split(delimiter).length - 1,
  }));
  counts.sort((left, right) => right.count - left.count);
  return counts[0].count > 0 ? counts[0].delimiter : ",";
}

function parseDelimited(text: string): string[][] {
  const delimiter = delimiterFor(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === delimiter) { row.push(cell); cell = ""; }
    else if (char === "\n") {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  row.push(cell.replace(/\r$/, ""));
  if (row.some((value) => value.length > 0)) rows.push(row);
  return rows;
}

function asDisplay(value: UploadedCell): string {
  if (value === null) return "";
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function finalizeTable(
  fileName: string,
  sheetName: string,
  rawRows: UploadedCell[][],
  displayRows: string[][],
): UploadedCodeTable {
  if (displayRows.length === 0) throw new Error("The uploaded file is empty.");
  const columnCount = Math.min(MAX_COLUMNS, displayRows.reduce((max,row) => Math.max(max,row.length),1));
  const headers = uniqueHeaders(displayRows[0].slice(0, columnCount), columnCount);
  const sourceRows = rawRows.slice(1).filter((row, index) => {
    const display = displayRows[index + 1] ?? row.map(asDisplay);
    return display.slice(0, columnCount).some((value) => value.trim().length > 0);
  });
  const sourceDisplays = displayRows.slice(1).filter((row) => row.slice(0, columnCount).some((value) => value.trim().length > 0));
  const truncatedRowCount = Math.max(0, sourceRows.length - MAX_ROWS);
  const rows = sourceRows.slice(0, MAX_ROWS).map((row) => Array.from({ length: columnCount }, (_, index) => row[index] ?? null));
  const displays = sourceDisplays.slice(0, MAX_ROWS).map((row) => Array.from({ length: columnCount }, (_, index) => row[index] ?? ""));
  if (rows.length === 0) throw new Error("The uploaded file has headers but no data rows.");
  return {
    fileName,
    sheetName,
    headers,
    rows,
    displayRows: displays,
    defaultCodeColumnIndex: detectCodeColumn(headers),
    truncatedRowCount,
  };
}

export async function loadAccountCodeFile(file: File): Promise<UploadedCodeTable> {
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("The file is larger than 15 MB.");
  const extension = file.name.split(".").pop()?.toLocaleLowerCase();
  if (extension === "csv") {
    const rows = parseDelimited(await file.text());
    return finalizeTable(file.name, "CSV", rows, rows);
  }
  if (extension !== "xlsx") throw new Error("Upload a .csv or .xlsx file.");
  const { Workbook } = await import("exceljs");
  const workbook = new Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error("The workbook does not contain a worksheet.");
  const rowCount = Math.min(sheet.actualRowCount, MAX_ROWS + 1);
  const columnCount = Math.min(MAX_COLUMNS, Math.max(1, sheet.actualColumnCount));
  const rawRows: UploadedCell[][] = [];
  const displayRows: string[][] = [];
  for (let rowIndex = 1; rowIndex <= rowCount; rowIndex += 1) {
    const rawRow: UploadedCell[] = [];
    const displayRow: string[] = [];
    for (let columnIndex = 1; columnIndex <= columnCount; columnIndex += 1) {
      const cell = sheet.getCell(rowIndex, columnIndex);
      const value = cell.value;
      rawRow.push(value instanceof Date || typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? value : value === null ? null : cell.text);
      displayRow.push(cell.text ?? "");
    }
    rawRows.push(rawRow);
    displayRows.push(displayRow);
  }
  const table = finalizeTable(file.name, sheet.name, rawRows, displayRows);
  return { ...table, truncatedRowCount: Math.max(table.truncatedRowCount, sheet.actualRowCount - MAX_ROWS - 1) };
}

export function selectUploadedCodes(table: UploadedCodeTable, codeColumnIndex: number): UploadedCodeSelection {
  const codes: string[] = [];
  const sourceRowIndexes: number[] = [];
  table.displayRows.forEach((row, sourceIndex) => {
    const code = (row[codeColumnIndex] ?? "").trim();
    if (!code) return;
    codes.push(code);
    sourceRowIndexes.push(sourceIndex);
  });
  return { codes, sourceRowIndexes };
}

function download(filename: string, bytes: Uint8Array) {
  const arrayBuffer = bytes.buffer instanceof ArrayBuffer
    ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
    : Uint8Array.from(bytes).buffer;
  const url = URL.createObjectURL(new Blob([arrayBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}



export async function downloadEnrichedAccountCodeWorkbook(
  table: UploadedCodeTable,
  codeColumnIndex: number,
  resultRows: AccountCodeResultRow[],
  summary: AccountCodesSummary,
): Promise<void> {
  const { Workbook } = await import("exceljs");
  const workbook = new Workbook();
  workbook.creator = "EFG ET Portal";
  workbook.created = new Date();
  const summarySheet = workbook.addWorksheet("Summary", { views: [{ showGridLines: false }] });
  summarySheet.addRows([
    ["Account code reconciliation"],
    ["Source file", table.fileName],
    ["Source worksheet", table.sheetName],
    ["Code column", table.headers[codeColumnIndex]],
    ["Inputs checked", summary.inputCount],
    ["Found inputs", summary.foundInputCount],
    ["Missing inputs", summary.missingInputCount],
    ["Inputs with duplicate market/type slots", summary.ambiguousInputCount],
    ["Database matches", summary.matchedRowCount],
  ]);
  summarySheet.getCell("A1").font = { name: "Arial", size: 15, bold: true, color: { argb: "FF075C42" } };
  summarySheet.getColumn(1).width = 25;
  summarySheet.getColumn(2).width = 42;
  summarySheet.getColumn(1).font = { name: "Arial", bold: true, color: { argb: "FF315D4C" } };
  summarySheet.getColumn(2).font = { name: "Arial" };

  const output = workbook.addWorksheet("Reconciliation", { views: [{ state: "frozen", ySplit: 1, showGridLines: false }] });
  const portalHeaders = [
    "Portal match status", "Matched account code", "Account code type", "Account code type ID",
    "Client ID", "Market", "Market ID", "All matches",
    "Rows in same market/type slot", "Clients in same market/type slot", "Also used in other markets", "Also used under other types", "Duplicate input",
  ];
  output.addRow([...table.headers, ...portalHeaders]);
  const selected = selectUploadedCodes(table, codeColumnIndex);
  const sourceToInput = new Map(selected.sourceRowIndexes.map((sourceIndex, inputIndex) => [sourceIndex, inputIndex + 1]));
  const matches = new Map<number, AccountCodeResultRow[]>();
  resultRows.forEach((row) => matches.set(row.inputOrder, [...(matches.get(row.inputOrder) ?? []), row]));
  table.rows.forEach((sourceRow, sourceIndex) => {
    const inputOrder = sourceToInput.get(sourceIndex);
    const rows = inputOrder ? matches.get(inputOrder) ?? [] : [];
    if (!inputOrder) {
      output.addRow([...sourceRow, "Skipped - blank code", ...Array.from({ length: portalHeaders.length - 1 }, () => "")]);
      return;
    }
    const expanded = rows.length ? rows : [{ inputOrder, requestedValue: selected.codes[inputOrder - 1], matchStatus: "Missing" } as AccountCodeResultRow];
    expanded.forEach((row) => output.addRow([
      ...sourceRow,
      row.matchStatus,
      row.accountCodeValue ?? "",
      row.accountCodeType ?? "",
      row.accountCodeTypeId ?? "",
      row.clientId ?? "",
      row.market ?? "",
      row.marketId ?? "",
      row.matchCount ?? 0,
      row.slotMatchCount ?? 0,
      row.slotClientCount ?? 0,
      row.multipleMarkets ? "Yes" : "No",
      row.multipleTypes ? "Yes" : "No",
      row.inputDuplicateCount > 1 ? "Yes" : "No",
    ]));
  });
  output.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: table.headers.length + portalHeaders.length } };
  const header = output.getRow(1);
  header.height = 28;
  header.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF075C42" } };
    cell.font = { name: "Arial", bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { vertical: "middle", horizontal: "center" };
  });
  output.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    row.font = { name: "Arial", size: 10 };
    const statusCell = row.getCell(table.headers.length + 1);
    const status = String(statusCell.value ?? "");
    statusCell.font = { name: "Arial", bold: true, color: { argb: status === "Missing" ? "FF9B2D28" : status === "Duplicate slot" ? "FF8A620E" : "FF087452" } };
    statusCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: status === "Missing" ? "FFFFEBE9" : status === "Duplicate slot" ? "FFFFF2BF" : "FFEEF8F3" } };
  });
  output.columns.forEach((column, index) => {
    let width = Math.min(42, Math.max(12, String(output.getCell(1, index + 1).value ?? "").length + 2));
    for (let row = 2; row <= Math.min(output.rowCount, 200); row += 1) width = Math.min(42, Math.max(width, String(output.getCell(row, index + 1).text ?? "").length + 2));
    column.width = width;
  });
  const buffer = await workbook.xlsx.writeBuffer();
  const stem = table.fileName.replace(/\.[^.]+$/, "").replace(/[^a-z0-9_-]+/gi, "-") || "account-codes";
  download(`${stem}-enriched.xlsx`, new Uint8Array(buffer));
}
