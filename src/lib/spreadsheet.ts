import * as XLSX from "xlsx";
import type { CellKey, SheetState, WorkbookState } from "../types";

const MIN_ROWS = 30;
const MIN_COLS = 16;

export function cellKey(row: number, col: number): CellKey {
  return `${row}:${col}` as CellKey;
}

export function columnName(index: number): string {
  let name = "";
  let n = index + 1;

  while (n > 0) {
    const remainder = (n - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    n = Math.floor((n - 1) / 26);
  }

  return name;
}

export function ensureGrid(data: string[][], minRows = MIN_ROWS, minCols = MIN_COLS): string[][] {
  const width = Math.max(minCols, ...data.map((row) => row.length), 1);
  const height = Math.max(minRows, data.length);

  return Array.from({ length: height }, (_, rowIndex) =>
    Array.from({ length: width }, (_, colIndex) => data[rowIndex]?.[colIndex] ?? ""),
  );
}

export function trimGrid(data: string[][]): string[][] {
  let lastRow = data.length - 1;
  let lastCol = 0;

  while (lastRow > 0 && data[lastRow].every((cell) => !String(cell).trim())) {
    lastRow -= 1;
  }

  for (let row = 0; row <= lastRow; row += 1) {
    for (let col = data[row].length - 1; col >= 0; col -= 1) {
      if (String(data[row][col]).trim()) {
        lastCol = Math.max(lastCol, col);
        break;
      }
    }
  }

  return data.slice(0, lastRow + 1).map((row) => row.slice(0, lastCol + 1));
}

export async function readWorkbook(file: File): Promise<WorkbookState> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array", cellText: false, cellDates: true });

  const sheets: SheetState[] = workbook.SheetNames.map((sheetName) => {
    const worksheet = workbook.Sheets[sheetName];
    const rawRows = XLSX.utils.sheet_to_json<string[]>(worksheet, {
      header: 1,
      blankrows: true,
      raw: false,
      defval: "",
    });

    return {
      id: crypto.randomUUID(),
      name: sheetName,
      data: ensureGrid(rawRows.map((row) => row.map((cell) => String(cell ?? "")))),
      highlights: {},
      notes: {},
    };
  });

  const fallbackSheet: SheetState = {
    id: crypto.randomUUID(),
    name: "Sheet1",
    data: ensureGrid([]),
    highlights: {},
    notes: {},
  };

  const safeSheets = sheets.length ? sheets : [fallbackSheet];

  return {
    fileName: file.name,
    sheets: safeSheets,
    activeSheetId: safeSheets[0].id,
  };
}

export function exportWorkbook(workbookState: WorkbookState): void {
  const workbook = XLSX.utils.book_new();

  workbookState.sheets.forEach((sheet) => {
    const worksheet = XLSX.utils.aoa_to_sheet(trimGrid(sheet.data));
    XLSX.utils.book_append_sheet(workbook, worksheet, sheet.name.slice(0, 31) || "Sheet");
  });

  const baseName = workbookState.fileName.replace(/\.[^.]+$/, "") || "spreadsheet-intelligence";
  XLSX.writeFile(workbook, `${baseName}-ai-edited.xlsx`);
}

export function setCellValue(sheet: SheetState, row: number, col: number, value: string, highlight = true): SheetState {
  const data = ensureGrid(sheet.data);
  data[row][col] = value;

  return {
    ...sheet,
    data,
    highlights: highlight
      ? {
          ...sheet.highlights,
          [cellKey(row, col)]: "ai",
        }
      : sheet.highlights,
  };
}

export function patchSheet(
  sheet: SheetState,
  updater: (draft: string[][]) => { data: string[][]; highlights: Record<CellKey, "ai" | "warning" | "source">; notes?: Record<CellKey, string> },
): SheetState {
  const result = updater(ensureGrid(sheet.data));

  return {
    ...sheet,
    data: ensureGrid(result.data),
    highlights: {
      ...sheet.highlights,
      ...result.highlights,
    },
    notes: {
      ...sheet.notes,
      ...result.notes,
    },
  };
}

export function parseNumber(value: string): number | null {
  if (!String(value).trim()) return null;
  const normalized = String(value)
    .replace(/[$,\s]/g, "")
    .replace(/[()]/g, "-");
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}
