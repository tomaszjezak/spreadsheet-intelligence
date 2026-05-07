import type { SheetState, WorkbookState } from "../types";

const rows = [
  ["Item", "Description", "Quantity", "Unit", "Vendor A", "Vendor B", "Vendor C"],
  ["001", "Concrete mix, 4,000 PSI", "120", "CY", "18240", "17400", ""],
  ["002", "Rebar #5 grade 60", "18", "TON", "21600", "", "20520"],
  ["003", "Formwork panels", "5400", "SF", "35100", "32400", "33900"],
  ["004", "Vapor barrier", "22500", "SF", "", "15750", "16875"],
  ["005", "Anchor bolts", "240", "EA", "3840", "3600", ""],
  ["006", "Expansion joint filler", "800", "LF", "5200", "", "4960"],
  ["007", "Curing compound", "75", "GAL", "1950", "1875", "2025"],
  ["008", "Sawcut control joints", "3100", "LF", "11780", "", "12090"],
  ["Total", "", "", "", "97710", "71025", "90370"],
];

export function createSampleWorkbook(): WorkbookState {
  const sheet: SheetState = {
    id: crypto.randomUUID(),
    name: "Bid Comparison",
    data: rows,
    highlights: {
      "1:6": "warning",
      "2:5": "warning",
      "3:6": "source",
      "4:4": "warning",
      "5:6": "warning",
      "6:5": "warning",
      "8:5": "warning",
    },
    notes: {
      "1:6": "Vendor C did not quote this line item.",
      "2:5": "Vendor B did not quote this line item.",
      "4:4": "Vendor A did not quote this line item.",
    },
  };

  return {
    fileName: "construction-bid-comparison.xlsx",
    sheets: [sheet],
    activeSheetId: sheet.id,
  };
}
