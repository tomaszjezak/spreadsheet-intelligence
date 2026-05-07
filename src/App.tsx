import { Download, FileSpreadsheet, FolderOpen, Plus, Table2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { AssistantPanel } from "./components/AssistantPanel";
import { ChartDrawer } from "./components/ChartDrawer";
import { SpreadsheetGrid } from "./components/SpreadsheetGrid";
import { readAttachment } from "./lib/attachments";
import {
  analyzeQuotes,
  addVendorDecisionColumns,
  addTrueTotalRows,
  addYesNoColumn,
  applyQuoteAnalysis,
  convertUnitText,
  createVendorChart,
  fillFromAttachments,
} from "./lib/intelligence";
import { createSampleWorkbook } from "./lib/sampleData";
import { ensureGrid, exportWorkbook, readWorkbook, setCellValue } from "./lib/spreadsheet";
import type { AssistantMessage, Attachment, ChartSpec, SheetState, WorkbookState } from "./types";

function updateActiveSheet(workbook: WorkbookState, updater: (sheet: SheetState) => SheetState): WorkbookState {
  return {
    ...workbook,
    sheets: workbook.sheets.map((sheet) => (sheet.id === workbook.activeSheetId ? updater(sheet) : sheet)),
  };
}

function getActiveSheet(workbook: WorkbookState): SheetState {
  return workbook.sheets.find((sheet) => sheet.id === workbook.activeSheetId) ?? workbook.sheets[0];
}

function assistantMessage(text: string, role: "user" | "assistant" = "assistant"): AssistantMessage {
  return {
    id: crypto.randomUUID(),
    role,
    text,
  };
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

export default function App() {
  const [workbook, setWorkbook] = useState<WorkbookState>(() => createSampleWorkbook());
  const [selectedCell, setSelectedCell] = useState({ row: 0, col: 0 });
  const [assistantExpanded, setAssistantExpanded] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [chart, setChart] = useState<ChartSpec | null>(null);
  const [messages, setMessages] = useState<AssistantMessage[]>([
    assistantMessage(
      "I can inspect partial vendor quotes, standardize units, fill blank cells from attached PDFs or sheets, and generate charts. AI edits are highlighted orange.",
    ),
  ]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeSheet = getActiveSheet(workbook);
  const quoteAnalysis = useMemo(() => analyzeQuotes(activeSheet), [activeSheet]);

  async function handleWorkbookImport(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    const imported = await readWorkbook(file);
    setWorkbook(imported);
    setSelectedCell({ row: 0, col: 0 });
    setChart(null);
    setMessages((current) => [
      ...current,
      assistantMessage(`Opened ${file.name}. I found ${imported.sheets.length} sheet${imported.sheets.length === 1 ? "" : "s"} and kept it editable.`),
    ]);
  }

  function handleCellChange(row: number, col: number, value: string) {
    setWorkbook((current) =>
      updateActiveSheet(current, (sheet) => {
        const updated = setCellValue(sheet, row, col, value, false);
        return {
          ...updated,
          data: ensureGrid(updated.data),
        };
      }),
    );
  }

  async function handleAttach(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    try {
      const parsed = await Promise.all(Array.from(files).map(readAttachment));
      setAttachments((current) => [...current, ...parsed]);
      setMessages((current) => [
        ...current,
        assistantMessage(`Attached ${parsed.map((file) => file.name).join(", ")}. I can use that context to fill or reconcile this sheet.`),
      ]);
    } finally {
      setBusy(false);
    }
  }

  function runAssistant() {
    const request = prompt.trim();
    if (!request) return;
    setPrompt("");
    setBusy(true);
    setMessages((current) => [...current, assistantMessage(request, "user")]);

    window.setTimeout(() => {
      let response = "";
      const lower = request.toLowerCase();

      if (lower.includes("chart") || lower.includes("graph")) {
        const nextChart = createVendorChart(getActiveSheet(workbook));
        setChart(nextChart);
        response = nextChart
          ? "I created a vendor totals and quote coverage chart from the current sheet."
          : "I could not find enough vendor quote columns to chart yet.";
        setMessages((current) => [...current, assistantMessage(response)]);
        setBusy(false);
        return;
      }

      setWorkbook((current) => {
        const sheet = getActiveSheet(current);

        if (
          lower.includes("add") &&
          lower.includes("row") &&
          (lower.includes("true total") || lower.includes("total") || lower.includes("partial"))
        ) {
          const result = addTrueTotalRows(sheet);
          response =
            result.rowsAdded > 0
              ? `I added ${result.rowsAdded} AI analysis rows to the sheet: raw submitted totals, missing quote counts, estimated true totals, coverage, and a recommendation.`
              : "I could not identify vendor quote columns to add true-total rows.";
          return updateActiveSheet(current, () => result.sheet);
        }

        if (
          lower.includes("add") &&
          lower.includes("column") &&
          (lower.includes("cheapest") || lower.includes("missing") || lower.includes("actually cheapest") || lower.includes("vendors"))
        ) {
          const result = addVendorDecisionColumns(sheet);
          response =
            result.added > 0
              ? `I added ${result.added} decision columns so you can see line-level cheapest vendors, prices, quote coverage, and whether missing items make the comparison partial.`
              : "I could not identify vendor quote columns to build cheapest-vendor decision columns.";
          return updateActiveSheet(current, () => result.sheet);
        }

        if (lower.includes("add") && lower.includes("column")) {
          const result = addYesNoColumn(sheet, request);
          response = `I added a "${result.columnName}" column with yes/no-style values and highlighted the new cells orange.`;
          return updateActiveSheet(current, () => result.sheet);
        }

        if (lower.includes("partial") || lower.includes("missing") || lower.includes("quote") || lower.includes("vendor")) {
          const analyzed = applyQuoteAnalysis(sheet);
          const analysis = analyzeQuotes(analyzed);
          const partials = analysis.vendorSummaries
            .filter((vendor) => vendor.missing > 0)
            .map((vendor) => `${vendor.vendor}: ${vendor.missing} missing`)
            .join("; ");
          const lowestRaw = analysis.lowestRawVendor
            ? `${analysis.lowestRawVendor.vendor} at ${formatMoney(analysis.lowestRawVendor.total)}`
            : "none";
          const lowestComplete = analysis.lowestCompleteVendor
            ? `${analysis.lowestCompleteVendor.vendor} at ${formatMoney(analysis.lowestCompleteVendor.total)}`
            : "no complete vendor";
          response = `I flagged ${analysis.issues.length} missing quote cells. Lowest raw total is ${lowestRaw}, but the lowest complete bid is ${lowestComplete}. ${partials || "No partial quotes detected."}`;
          return updateActiveSheet(current, () => analyzed);
        }

        if (lower.includes("fill") || lower.includes("document") || lower.includes("attachment") || lower.includes("pdf")) {
          const result = fillFromAttachments(sheet, attachments);
          response = attachments.length
            ? `I filled ${result.changed} blank cell${result.changed === 1 ? "" : "s"} from the attached context and highlighted them orange.`
            : "Attach a PDF, CSV, text file, or workbook first, then I can fill values from that context.";
          return updateActiveSheet(current, () => result.sheet);
        }

        if (lower.includes("unit") || lower.includes("square feet") || lower.includes("sqft") || lower.includes(" sf") || lower.includes("feet")) {
          const result = convertUnitText(sheet, request);
          response =
            result.changed > 0
              ? `I standardized ${result.changed} unit cell${result.changed === 1 ? "" : "s"} and highlighted the edits orange.`
              : "I looked for unit cells to standardize, but did not find matching values in the current sheet.";
          return updateActiveSheet(current, () => result.sheet);
        }

        response =
          "I understood the request as a spreadsheet transformation. In this prototype I can flag partial quotes, standardize units, fill from attachments, and create vendor charts.";
        return current;
      });

      setMessages((current) => [...current, assistantMessage(response)]);
      setBusy(false);
    }, 450);
  }

  return (
    <main className="app">
      <input
        ref={fileInputRef}
        className="hidden-input"
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={(event) => handleWorkbookImport(event.currentTarget.files)}
      />
      <header className="topbar">
        <div className="brand">
          <Table2 size={22} />
          <div>
            <strong>Spreadsheet Intelligence</strong>
            <span>{workbook.fileName}</span>
          </div>
        </div>
        <div className="toolbar" aria-label="Workbook tools">
          <button type="button" onClick={() => fileInputRef.current?.click()}>
            <FolderOpen size={16} /> Open
          </button>
          <button type="button" onClick={() => exportWorkbook(workbook)}>
            <Download size={16} /> Export
          </button>
          <button
            type="button"
            onClick={() => {
              const sheet: SheetState = {
                id: crypto.randomUUID(),
                name: `Sheet${workbook.sheets.length + 1}`,
                data: ensureGrid([]),
                highlights: {},
                notes: {},
              };
              setWorkbook((current) => ({
                ...current,
                sheets: [...current.sheets, sheet],
                activeSheetId: sheet.id,
              }));
            }}
          >
            <Plus size={16} /> Sheet
          </button>
        </div>
      </header>

      <section className="ribbon" aria-label="Analysis summary">
        <div>
          <FileSpreadsheet size={18} />
          <span>{activeSheet.name}</span>
        </div>
        <div className="metric">
          <strong>{quoteAnalysis.vendorSummaries.length}</strong>
          <span>vendors</span>
        </div>
        <div className="metric">
          <strong>{quoteAnalysis.issues.length}</strong>
          <span>missing quotes</span>
        </div>
        <div className="metric">
          <strong>{quoteAnalysis.lowestCompleteVendor?.vendor ?? "None"}</strong>
          <span>lowest complete</span>
        </div>
      </section>

      <div className="workspace">
        <SpreadsheetGrid
          sheet={activeSheet}
          selectedCell={selectedCell}
          onSelectCell={(row, col) => setSelectedCell({ row, col })}
          onChangeCell={handleCellChange}
        />
        <ChartDrawer chart={chart} onClose={() => setChart(null)} />
      </div>

      <nav className="sheet-tabs" aria-label="Sheet tabs">
        {workbook.sheets.map((sheet) => (
          <button
            key={sheet.id}
            type="button"
            className={sheet.id === workbook.activeSheetId ? "active" : ""}
            onClick={() => setWorkbook((current) => ({ ...current, activeSheetId: sheet.id }))}
          >
            {sheet.name}
          </button>
        ))}
      </nav>

      <AssistantPanel
        expanded={assistantExpanded}
        messages={messages}
        prompt={prompt}
        attachments={attachments}
        busy={busy}
        onPromptChange={setPrompt}
        onSubmit={runAssistant}
        onToggle={() => setAssistantExpanded((current) => !current)}
        onAttach={handleAttach}
      />
    </main>
  );
}
