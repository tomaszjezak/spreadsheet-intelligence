import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { X } from "lucide-react";
import type { ChartSpec } from "../types";

interface ChartDrawerProps {
  chart: ChartSpec | null;
  onClose: () => void;
}

export function ChartDrawer({ chart, onClose }: ChartDrawerProps) {
  if (!chart) return null;

  return (
    <section className="chart-drawer" aria-label="Generated chart">
      <header>
        <h2>{chart.title}</h2>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close chart">
          <X size={18} />
        </button>
      </header>
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={chart.rows}>
          <CartesianGrid strokeDasharray="3 3" stroke="#dfe5dc" />
          <XAxis dataKey={chart.xKey} tick={{ fontSize: 12 }} />
          <YAxis yAxisId="left" tick={{ fontSize: 12 }} />
          <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 12 }} />
          <Tooltip />
          <Legend />
          <Bar yAxisId="left" dataKey="total" name="Total quote" fill="#2f6f5e" radius={[4, 4, 0, 0]} />
          <Bar yAxisId="right" dataKey="coverage" name="Coverage %" fill="#f39c3d" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </section>
  );
}
