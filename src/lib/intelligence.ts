import type { Attachment, CellKey, ChartSpec, QuoteAnalysis, SheetState } from "../types";
import { cellKey, parseNumber, patchSheet } from "./spreadsheet";

const MATERIAL_HINTS = ["item", "material", "description", "scope", "qty", "quantity", "unit"];
const VENDOR_HINTS = ["vendor", "supplier", "bidder", "quote", "price", "total"];

function norm(value: string): string {
  return value.trim().toLowerCase();
}

function isLikelyVendorHeader(value: string): boolean {
  const normalized = norm(value);
  if (!normalized) return false;
  return VENDOR_HINTS.some((hint) => normalized.includes(hint)) || /^[a-z ]+\s+[abc]$/i.test(value);
}

function findHeaderRow(sheet: SheetState): number {
  const searchRows = sheet.data.slice(0, 8);
  let bestRow = 0;
  let bestScore = -1;

  searchRows.forEach((row, index) => {
    const score = row.reduce((sum, cell) => {
      const normalized = norm(cell);
      const materialScore = MATERIAL_HINTS.some((hint) => normalized.includes(hint)) ? 1 : 0;
      const vendorScore = isLikelyVendorHeader(cell) ? 2 : 0;
      return sum + materialScore + vendorScore;
    }, 0);
    if (score > bestScore) {
      bestScore = score;
      bestRow = index;
    }
  });

  return bestRow;
}

function isTotalRow(row: string[]): boolean {
  return row.some((cell) => norm(cell) === "total" || norm(cell).includes("grand total"));
}

function inferVendorColumns(sheet: SheetState, headerRow: number): number[] {
  const headers = sheet.data[headerRow] ?? [];
  const explicit = headers
    .map((header, index) => ({ header, index }))
    .filter(({ header }) => isLikelyVendorHeader(header))
    .map(({ index }) => index);

  if (explicit.length >= 2) return explicit;

  return headers
    .map((_, index) => index)
    .filter((index) => {
      if (index < 2) return false;
      const numericCells = sheet.data
        .slice(headerRow + 1)
        .filter((row) => !isTotalRow(row))
        .filter((row) => parseNumber(row[index] ?? "") !== null).length;
      return numericCells >= 2;
    });
}

function findItemColumn(sheet: SheetState, headerRow: number): number {
  const headers = sheet.data[headerRow] ?? [];
  const descriptionIndex = headers.findIndex((header) => {
    const normalized = norm(header);
    return normalized.includes("description") || normalized.includes("material") || normalized.includes("item");
  });
  return descriptionIndex >= 0 ? descriptionIndex : 0;
}

function activeRows(sheet: SheetState, headerRow: number): { row: string[]; index: number }[] {
  return sheet.data
    .map((row, index) => ({ row, index }))
    .filter(({ index, row }) => index > headerRow && row.some((cell) => String(cell).trim()) && !isTotalRow(row));
}

function firstEmptyColumn(data: string[][], headerRow: number): number {
  const width = Math.max(...data.map((row) => row.length), 1);
  for (let col = 0; col < width; col += 1) {
    if (!String(data[headerRow]?.[col] ?? "").trim() && data.every((row) => !String(row[col] ?? "").trim())) {
      return col;
    }
  }
  return width;
}

function firstEmptyRow(data: string[][]): number {
  for (let row = data.length - 1; row >= 0; row -= 1) {
    if (data[row].some((cell) => String(cell).trim())) {
      return row + 2;
    }
  }
  return 1;
}

export function analyzeQuotes(sheet: SheetState): QuoteAnalysis {
  const headerRow = findHeaderRow(sheet);
  const vendorColumns = inferVendorColumns(sheet, headerRow);
  const itemColumn = findItemColumn(sheet, headerRow);
  const bodyRows = activeRows(sheet, headerRow);

  const vendorSummaries = vendorColumns.map((column) => {
    const total = bodyRows.length;
    const quotedRows = bodyRows.filter(({ row }) => parseNumber(row[column] ?? "") !== null);
    const quoted = quotedRows.length;
    const totalPrice = quotedRows.reduce((sum, { row }) => sum + (parseNumber(row[column] ?? "") ?? 0), 0);

    return {
      vendor: sheet.data[headerRow]?.[column] || `Column ${column + 1}`,
      quoted,
      missing: Math.max(total - quoted, 0),
      total: totalPrice,
      coverage: total ? quoted / total : 0,
    };
  });

  const issues = vendorColumns.flatMap((column) =>
    bodyRows
      .filter(({ row }) => parseNumber(row[column] ?? "") === null)
      .map(({ row, index }) => ({
        row: index,
        column,
        item: row[itemColumn] || `Row ${index + 1}`,
        reason: `${sheet.data[headerRow]?.[column] || `Column ${column + 1}`} is missing a quote.`,
      })),
  );

  const completeVendors = vendorSummaries.filter((vendor) => vendor.missing === 0);
  const lowestCompleteVendor = completeVendors.sort((a, b) => a.total - b.total)[0];
  const lowestRawVendor = [...vendorSummaries].sort((a, b) => a.total - b.total)[0];

  return {
    vendorSummaries,
    issues,
    lowestCompleteVendor,
    lowestRawVendor,
    totalColumns: vendorColumns,
  };
}

export function addTrueTotalRows(sheet: SheetState): { sheet: SheetState; rowsAdded: number } {
  const headerRow = findHeaderRow(sheet);
  const vendorColumns = inferVendorColumns(sheet, headerRow);
  if (!vendorColumns.length) return { sheet, rowsAdded: 0 };

  const bodyRows = activeRows(sheet, headerRow);
  const analysis = analyzeQuotes(sheet);
  const estimateByVendor = new Map<string, number>();

  vendorColumns.forEach((column) => {
    const vendor = sheet.data[headerRow]?.[column] || `Column ${column + 1}`;
    const estimatedTotal = bodyRows.reduce((sum, { row }) => {
      const quoted = parseNumber(row[column] ?? "");
      if (quoted !== null) return sum + quoted;
      const comparableQuotes = vendorColumns
        .map((vendorColumn) => parseNumber(row[vendorColumn] ?? ""))
        .filter((value): value is number => value !== null);
      const conservativeFill = comparableQuotes.length ? Math.max(...comparableQuotes) : 0;
      return sum + conservativeFill;
    }, 0);
    estimateByVendor.set(vendor, estimatedTotal);
  });

  const lowestEstimated = [...estimateByVendor.entries()].sort((a, b) => a[1] - b[1])[0];

  const nextSheet = patchSheet(sheet, (data) => {
    const highlights: Record<CellKey, "ai" | "warning" | "source"> = {};
    const notes: Record<CellKey, string> = {};
    const startRow = firstEmptyRow(data);
    const labelColumn = Math.max(findItemColumn(sheet, headerRow), 0);
    const rowLabels = [
      "AI Raw Submitted Total",
      "AI Missing Quote Count",
      "AI Estimated True Total",
      "AI Quote Coverage",
      "AI Recommendation",
    ];

    rowLabels.forEach((label, offset) => {
      const rowIndex = startRow + offset;
      data[rowIndex] = data[rowIndex] ?? [];
      data[rowIndex][labelColumn] = label;
      highlights[cellKey(rowIndex, labelColumn)] = "ai";
      notes[cellKey(rowIndex, labelColumn)] = "AI added this comparison row.";
    });

    analysis.vendorSummaries.forEach((vendor) => {
      const column = vendorColumns.find((vendorColumn) => (data[headerRow]?.[vendorColumn] || `Column ${vendorColumn + 1}`) === vendor.vendor);
      if (column === undefined) return;
      const estimated = estimateByVendor.get(vendor.vendor) ?? vendor.total;
      const values = [
        String(Math.round(vendor.total)),
        String(vendor.missing),
        String(Math.round(estimated)),
        `${vendor.quoted}/${vendor.quoted + vendor.missing}`,
        lowestEstimated?.[0] === vendor.vendor
          ? "Best estimated true total"
          : vendor.missing > 0
            ? "Partial quote; adjusted upward"
            : "Complete quote",
      ];

      values.forEach((value, offset) => {
        const rowIndex = startRow + offset;
        data[rowIndex][column] = value;
        highlights[cellKey(rowIndex, column)] = "ai";
        notes[cellKey(rowIndex, column)] =
          offset === 2
            ? "AI estimated this by filling each missing line with the highest comparable quote on that line."
            : "AI computed this from the vendor quote table.";
      });
    });

    return { data, highlights, notes };
  });

  return { sheet: nextSheet, rowsAdded: 5 };
}

export function addVendorDecisionColumns(sheet: SheetState): { sheet: SheetState; added: number } {
  const headerRow = findHeaderRow(sheet);
  const vendorColumns = inferVendorColumns(sheet, headerRow);
  if (!vendorColumns.length) return { sheet, added: 0 };

  const bodyRows = activeRows(sheet, headerRow);
  const analysis = analyzeQuotes(sheet);
  const completeVendorNames = new Set(
    analysis.vendorSummaries.filter((vendor) => vendor.missing === 0).map((vendor) => vendor.vendor),
  );

  const nextSheet = patchSheet(sheet, (data) => {
    const highlights: Record<CellKey, "ai" | "warning" | "source"> = {};
    const notes: Record<CellKey, string> = {};
    const startCol = firstEmptyColumn(data, headerRow);
    const headers = ["Line Cheapest Vendor", "Line Cheapest Price", "Quote Coverage", "Bid Completeness"];

    headers.forEach((header, offset) => {
      data[headerRow][startCol + offset] = header;
      highlights[cellKey(headerRow, startCol + offset)] = "ai";
      notes[cellKey(headerRow, startCol + offset)] = "AI added this decision column.";
    });

    bodyRows.forEach(({ row, index }) => {
      const quoted = vendorColumns
        .map((column) => ({
          vendor: data[headerRow]?.[column] || `Column ${column + 1}`,
          value: parseNumber(row[column] ?? ""),
        }))
        .filter((quote): quote is { vendor: string; value: number } => quote.value !== null)
        .sort((a, b) => a.value - b.value);

      const cheapest = quoted[0];
      const coverage = vendorColumns.length ? `${quoted.length}/${vendorColumns.length}` : "";
      const completeVendors = quoted.filter((quote) => completeVendorNames.has(quote.vendor)).map((quote) => quote.vendor);
      const completeness =
        quoted.length === vendorColumns.length
          ? "All vendors quoted"
          : completeVendors.length
            ? `Partial line; complete bidders: ${completeVendors.join(", ")}`
            : "Partial line; compare carefully";

      const values = [cheapest?.vendor ?? "No quotes", cheapest ? String(cheapest.value) : "", coverage, completeness];
      values.forEach((value, offset) => {
        data[index][startCol + offset] = value;
        highlights[cellKey(index, startCol + offset)] = "ai";
        notes[cellKey(index, startCol + offset)] = "AI computed this from vendor quote coverage.";
      });
    });

    return { data, highlights, notes };
  });

  return { sheet: nextSheet, added: 4 };
}

function titleCase(value: string): string {
  return value
    .replace(/[^a-z0-9 ]/gi, " ")
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function inferRequestedColumnName(prompt: string): string {
  const match =
    prompt.match(/(?:add|create|insert)\s+(?:a\s+|an\s+)?(?:new\s+)?column\s+(?:for|called|named)\s+([^:,.]+)/i) ??
    prompt.match(/column\s+(?:for|called|named)\s+([^:,.]+)/i) ??
    prompt.match(/(?:add|create|insert)\s+(?:a\s+|an\s+)?(?:new\s+)?([^:,.]+?)\s+column/i);
  const raw = match?.[1]?.replace(/\b(just|yes|no|values|value|with)\b/gi, "").trim();
  return raw ? titleCase(raw) : "AI Field";
}

export function addYesNoColumn(sheet: SheetState, prompt: string): { sheet: SheetState; columnName: string; changed: number } {
  const headerRow = findHeaderRow(sheet);
  const itemColumn = findItemColumn(sheet, headerRow);
  const columnName = inferRequestedColumnName(prompt);
  let changed = 0;

  const nextSheet = patchSheet(sheet, (data) => {
    const highlights: Record<CellKey, "ai" | "warning" | "source"> = {};
    const notes: Record<CellKey, string> = {};
    const col = firstEmptyColumn(data, headerRow);
    data[headerRow][col] = columnName;
    highlights[cellKey(headerRow, col)] = "ai";
    notes[cellKey(headerRow, col)] = "AI added this yes/no column.";

    activeRows(sheet, headerRow).forEach(({ row, index }) => {
      const rowText = row.join(" ").toLowerCase();
      const itemText = String(row[itemColumn] ?? "").toLowerCase();
      const madeInAmerica = /made in america|made in usa|usa|u\.s\.a|domestic|american/i.test(rowText);
      const likelyImported = /import|china|mexico|canada|overseas|foreign/i.test(rowText);
      const value = /made in amer/i.test(prompt)
        ? madeInAmerica
          ? "Yes"
          : likelyImported
            ? "No"
            : itemText
              ? "No"
              : ""
        : "";

      data[index][col] = value;
      changed += 1;
      highlights[cellKey(index, col)] = "ai";
      notes[cellKey(index, col)] = value
        ? `AI inferred ${value} from available row text.`
        : "AI added the field; attach source data or ask me to fill it.";
    });

    return { data, highlights, notes };
  });

  return { sheet: nextSheet, columnName, changed };
}

export function applyQuoteAnalysis(sheet: SheetState): SheetState {
  const analysis = analyzeQuotes(sheet);
  return patchSheet(sheet, (data) => {
    const highlights: Record<CellKey, "ai" | "warning" | "source"> = {};
    const notes: Record<CellKey, string> = {};

    analysis.issues.forEach((issue) => {
      const key = cellKey(issue.row, issue.column);
      highlights[key] = "warning";
      notes[key] = issue.reason;
    });

    return { data, highlights, notes };
  });
}

export function createVendorChart(sheet: SheetState): ChartSpec | null {
  const analysis = analyzeQuotes(sheet);
  if (!analysis.vendorSummaries.length) return null;

  return {
    title: "Vendor Quote Coverage and Totals",
    xKey: "vendor",
    series: ["total", "coverage"],
    rows: analysis.vendorSummaries.map((vendor) => ({
      vendor: vendor.vendor,
      total: Math.round(vendor.total),
      coverage: Math.round(vendor.coverage * 100),
    })),
  };
}

export function convertUnitText(sheet: SheetState, prompt: string): { sheet: SheetState; changed: number } {
  const wantsSquareFeet = /square feet|sq\.?\s*ft|sqft|sf/i.test(prompt);
  const wantsFeet = /\bfeet\b|\bft\b/i.test(prompt);
  const target = wantsSquareFeet ? "SF" : wantsFeet ? "FT" : "";
  if (!target) return { sheet, changed: 0 };

  let changed = 0;
  const nextSheet = patchSheet(sheet, (data) => {
    const highlights: Record<CellKey, "ai" | "warning" | "source"> = {};
    const notes: Record<CellKey, string> = {};
    const next = data.map((row, rowIndex) =>
      row.map((cell, colIndex) => {
        const trimmed = String(cell).trim();
        const normalized = trimmed.toLowerCase();
        const isSquareFeet = ["square feet", "sq ft", "sq. ft.", "sqft", "sf"].includes(normalized);
        const isFeet = ["feet", "foot", "ft", "lf", "linear feet"].includes(normalized);
        if ((wantsSquareFeet && isSquareFeet) || (!wantsSquareFeet && wantsFeet && isFeet)) {
          if (trimmed !== target) {
            changed += 1;
            highlights[cellKey(rowIndex, colIndex)] = "ai";
            notes[cellKey(rowIndex, colIndex)] = `AI standardized unit to ${target}.`;
            return target;
          }
        }
        return cell;
      }),
    );

    return { data: next, highlights, notes };
  });

  return { sheet: nextSheet, changed };
}

export function fillFromAttachments(sheet: SheetState, attachments: Attachment[]): { sheet: SheetState; changed: number } {
  if (!attachments.length) return { sheet, changed: 0 };
  const combined = attachments.map((attachment) => attachment.text).join("\n").toLowerCase();
  let changed = 0;

  const nextSheet = patchSheet(sheet, (data) => {
    const highlights: Record<CellKey, "ai" | "warning" | "source"> = {};
    const notes: Record<CellKey, string> = {};
    const next = data.map((row, rowIndex) =>
      row.map((cell, colIndex) => {
        if (String(cell).trim()) return cell;
        const rowText = row.join(" ").toLowerCase();
        if (!rowText || !combined.includes(rowText.split(/\s+/).find((word) => word.length > 4) ?? "__no_match__")) {
          return cell;
        }
        const dollars = combined.match(/\$?\d{1,3}(?:,\d{3})*(?:\.\d{2})?/g);
        const candidate = dollars?.[changed % dollars.length]?.replace("$", "") ?? "";
        if (!candidate) return cell;
        changed += 1;
        highlights[cellKey(rowIndex, colIndex)] = "ai";
        notes[cellKey(rowIndex, colIndex)] = "AI filled this value from attached context.";
        return candidate;
      }),
    );
    return { data: next, highlights, notes };
  });

  return { sheet: nextSheet, changed };
}
