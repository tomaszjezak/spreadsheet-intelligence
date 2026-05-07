# Spreadsheet Intelligence

An Excel-like spreadsheet workspace with an AI assistant layered directly over the sheet.

The prototype supports:

- Excel and CSV import
- Spreadsheet-style editing with formula bar, sheet tabs, and export
- AI-highlighted edits
- Vendor quote gap detection
- True-total analysis rows for partial quotes
- Decision columns for cheapest vendor comparisons
- Yes/no column generation from abstract prompts
- PDF, CSV, Excel, and text attachments for assistant context
- Vendor quote charts

## Run Locally

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

## Test

```bash
npm run build
npm run test:ui
```

## Production Notes

This is a client-side prototype. For production, spreadsheet and PDF parsing should be isolated server-side or moved to maintained parser services, and the assistant action layer should be connected to the selected production LLM.
