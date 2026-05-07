export type CellKey = `${number}:${number}`;

export type CellHighlight = "ai" | "warning" | "selected" | "source";

export interface SheetState {
  id: string;
  name: string;
  data: string[][];
  highlights: Record<CellKey, CellHighlight>;
  notes: Record<CellKey, string>;
}

export interface WorkbookState {
  fileName: string;
  sheets: SheetState[];
  activeSheetId: string;
}

export interface Attachment {
  id: string;
  name: string;
  type: string;
  text: string;
  rows?: string[][];
}

export interface AssistantMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
}

export interface QuoteIssue {
  row: number;
  column: number;
  item: string;
  reason: string;
}

export interface VendorSummary {
  vendor: string;
  quoted: number;
  missing: number;
  total: number;
  coverage: number;
}

export interface QuoteAnalysis {
  vendorSummaries: VendorSummary[];
  issues: QuoteIssue[];
  lowestCompleteVendor?: VendorSummary;
  lowestRawVendor?: VendorSummary;
  totalColumns: number[];
}

export interface ChartSpec {
  title: string;
  xKey: string;
  series: string[];
  rows: Record<string, string | number>[];
}
