import { useMemo } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Forecast, Gap } from "../api/types";
import { inr, inrShort, shortDate } from "../lib/format";
import { useT } from "../lib/i18n";

type Row = {
  day: string;
  actual: number | null;
  yhat: number | null;
  band: [number, number] | null;
};

type Props = {
  forecast: Forecast | null | undefined;
  gap?: Gap | null;
  historyDays?: number;
  forecastDays?: number;
  height?: number;
  compact?: boolean;
};

export function ForecastChart({ forecast, gap, historyDays = 30, forecastDays = 30, height = 200, compact = false }: Props) {
  const { t } = useT();
  const data = useMemo<Row[]>(() => {
    const hist = (forecast?.history ?? []).slice(-historyDays);
    const pts = (forecast?.points ?? []).slice(0, forecastDays);
    const rows: Row[] = hist.map((h) => ({ day: h.day, actual: (h.inflow_paise ?? 0) / 100, yhat: null, band: null }));
    // Bridge: forecast line starts at the last actual point so the two lines join.
    if (rows.length && pts.length) {
      const last = rows[rows.length - 1];
      last.yhat = last.actual;
      last.band = last.actual != null ? [last.actual, last.actual] : null;
    }
    for (const p of pts) {
      rows.push({
        day: p.day,
        actual: null,
        yhat: (p.yhat_paise ?? 0) / 100,
        band: [(p.lo_paise ?? p.yhat_paise ?? 0) / 100, (p.hi_paise ?? p.yhat_paise ?? 0) / 100],
      });
    }
    return rows;
  }, [forecast, historyDays, forecastDays]);

  if (!data.length) return <div className="skeleton" style={{ height }} />;

  const gapDate = gap?.gap_date && gap.gap_paise > 0 ? gap.gap_date : null;
  const gapRow = gapDate ? data.find((r) => r.day === gapDate) : undefined;
  const asOf = forecast?.as_of;

  return (
    <div className="chart-card">
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={data} margin={{ top: 10, right: 12, left: compact ? -14 : 0, bottom: 0 }}>
          <CartesianGrid stroke="#EEF1F5" vertical={false} />
          <XAxis
            dataKey="day"
            tickFormatter={shortDate}
            tick={{ fontSize: 10, fill: "#707070" }}
            minTickGap={compact ? 24 : 32}
            tickLine={false}
            axisLine={{ stroke: "#EBEBEB" }}
          />
          <YAxis
            tickFormatter={(v: number) => inrShort(v * 100)}
            tick={{ fontSize: 10, fill: "#707070" }}
            width={compact ? 44 : 50}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            formatter={(v: unknown, name: string) => {
              if (Array.isArray(v)) return [`${inr(v[0] * 100)} – ${inr(v[1] * 100)}`, t("ch.range")];
              return [inr(Number(v) * 100), name === "actual" ? t("ch.actual") : t("ch.forecast")];
            }}
            labelFormatter={(l: string) => shortDate(l)}
            contentStyle={{ borderRadius: 10, border: "none", boxShadow: "0 5px 20px rgba(0,41,112,.15)", fontSize: 12 }}
          />
          <Area dataKey="band" stroke="none" fill="#00BAF2" fillOpacity={0.14} isAnimationActive={false} connectNulls />
          <Line dataKey="actual" stroke="#002970" strokeWidth={2} dot={false} isAnimationActive={false} connectNulls={false} />
          <Line dataKey="yhat" stroke="#00BAF2" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} connectNulls />
          {asOf && data.some((r) => r.day === asOf) && <ReferenceLine x={asOf} stroke="#CACACA" strokeDasharray="2 3" label={compact ? undefined : { value: t("ch.today"), fontSize: 10, fill: "#707070", position: "top" }} />}
          {gapDate && <ReferenceLine x={gapDate} stroke="#EB5757" strokeWidth={1.5} label={{ value: `${t("ch.gap")} ${shortDate(gapDate)}`, fill: "#EB5757", fontSize: 10, position: "insideTopRight" }} />}
          {gapRow && gapRow.yhat != null && <ReferenceDot x={gapDate!} y={gapRow.yhat} r={5} fill="#EB5757" stroke="#fff" strokeWidth={2} />}
        </ComposedChart>
      </ResponsiveContainer>
      <div className="legend">
        <span><i style={{ borderColor: "#002970" }} />{t("ch.actual")}</span>
        <span><i style={{ borderColor: "#00BAF2", borderTopStyle: "dashed" }} />{t("ch.forecast")}</span>
        {gapDate && <span><i style={{ borderColor: "#EB5757" }} />{t("ch.gap")}</span>}
      </div>
    </div>
  );
}
