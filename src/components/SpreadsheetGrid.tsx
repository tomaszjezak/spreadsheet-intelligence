import type { SheetState } from "../types";
import { cellKey, columnName } from "../lib/spreadsheet";

interface SpreadsheetGridProps {
  sheet: SheetState;
  selectedCell: { row: number; col: number };
  onSelectCell: (row: number, col: number) => void;
  onChangeCell: (row: number, col: number, value: string) => void;
}

export function SpreadsheetGrid({ sheet, selectedCell, onSelectCell, onChangeCell }: SpreadsheetGridProps) {
  const columnCount = sheet.data[0]?.length ?? 0;

  return (
    <div className="sheet-shell" aria-label="Spreadsheet canvas">
      <div className="formula-bar">
        <div className="name-box">
          {columnName(selectedCell.col)}
          {selectedCell.row + 1}
        </div>
        <div className="fx">fx</div>
        <input
          aria-label="Formula bar"
          value={sheet.data[selectedCell.row]?.[selectedCell.col] ?? ""}
          onChange={(event) => onChangeCell(selectedCell.row, selectedCell.col, event.target.value)}
        />
      </div>
      <div className="grid-wrap">
        <table className="spreadsheet">
          <thead>
            <tr>
              <th className="corner" />
              {Array.from({ length: columnCount }, (_, index) => (
                <th key={index}>{columnName(index)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.data.map((row, rowIndex) => (
              <tr key={rowIndex}>
                <th className="row-head">{rowIndex + 1}</th>
                {row.map((cell, colIndex) => {
                  const key = cellKey(rowIndex, colIndex);
                  const highlight = sheet.highlights[key];
                  const selected = selectedCell.row === rowIndex && selectedCell.col === colIndex;
                  return (
                    <td
                      key={key}
                      className={[highlight ? `cell-${highlight}` : "", selected ? "cell-selected" : ""].join(" ")}
                      title={sheet.notes[key] ?? ""}
                      onClick={() => onSelectCell(rowIndex, colIndex)}
                    >
                      <input
                        aria-label={`${columnName(colIndex)}${rowIndex + 1}`}
                        value={cell}
                        onFocus={() => onSelectCell(rowIndex, colIndex)}
                        onChange={(event) => onChangeCell(rowIndex, colIndex, event.target.value)}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
