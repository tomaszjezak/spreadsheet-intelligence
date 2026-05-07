import * as XLSX from "xlsx";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import pdfWorker from "pdfjs-dist/legacy/build/pdf.worker.mjs?url";
import type { Attachment } from "../types";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

function rowsToText(rows: string[][]): string {
  return rows.map((row) => row.join("\t")).join("\n");
}

async function readTextFile(file: File): Promise<Attachment> {
  const text = await file.text();

  return {
    id: crypto.randomUUID(),
    name: file.name,
    type: file.type || "text/plain",
    text,
  };
}

async function readSpreadsheetFile(file: File): Promise<Attachment> {
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellText: false, cellDates: true });
  const rows: string[][] = [];

  workbook.SheetNames.forEach((sheetName) => {
    const worksheet = workbook.Sheets[sheetName];
    const sheetRows = XLSX.utils.sheet_to_json<string[]>(worksheet, {
      header: 1,
      blankrows: false,
      raw: false,
      defval: "",
    });
    rows.push([`[${sheetName}]`]);
    rows.push(...sheetRows.map((row) => row.map((cell) => String(cell ?? ""))));
  });

  return {
    id: crypto.randomUUID(),
    name: file.name,
    type: file.type || "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    text: rowsToText(rows),
    rows,
  };
}

async function readPdfFile(file: File): Promise<Attachment> {
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const pages: string[] = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    pages.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
  }

  return {
    id: crypto.randomUUID(),
    name: file.name,
    type: file.type || "application/pdf",
    text: pages.join("\n\n"),
  };
}

export async function readAttachment(file: File): Promise<Attachment> {
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith(".xlsx") || lowerName.endsWith(".xls") || lowerName.endsWith(".csv")) {
    return readSpreadsheetFile(file);
  }

  if (lowerName.endsWith(".pdf") || file.type === "application/pdf") {
    return readPdfFile(file);
  }

  return readTextFile(file);
}
