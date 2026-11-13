import { useMemo, useState } from "react";
import { BarChart, Bar, Legend, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CsvExportButton } from "@/components/dashboard-controls";
import { CustomLegend, REFERRAL_SOURCE_COLORS, REFERRAL_SOURCE_ORDER, formatDateRange, type TrendInterval } from "@/components/chart-shared";
import type { ReferralSourcePeriod, ReferralSourceTrends } from "@workspace/api-client-react";

type Mode = "count" | "share";
const KEY: Record<TrendInterval, "monthly" | "quarterly" | "annual"> = { month: "monthly", quarter: "quarterly", year: "annual" };

function totalOf(p: ReferralSourcePeriod) { return p.sources.reduce((s, x) => s + x.submissions, 0); }
function pct(n: number, d: number) { return d > 0 ? `${((n / d) * 100).toFixed(1)}%` : "—"; }

function TrendTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload.__period as ReferralSourcePeriod;
  const total = totalOf(p);
  const items = payload.filter((e: any) => (p.sources.find((s) => s.category === e.dataKey)?.submissions ?? 0) > 0).reverse();
  return (
    <div className="max-w-[280px] rounded-md border border-[#e0e0e0] bg-[#fffdf8] px-3.5 py-2.5 text-[12px] text-[#1a1a1a] shadow-sm">
      <div className="font-semibold">{p.period}{p.partial ? " · partial period" : ""}</div>
      <div className="text-[11px] text-[#555]">{formatDateRange(p.startDate, p.endDate)} · {total} submissions</div>
      {items.map((e: any) => {
        const n = p.sources.find((s) => s.category === e.dataKey)?.submissions ?? 0;
        return (
          <div key={e.dataKey} className="mt-1 flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: e.color }} />
            <span className="truncate text-[#444]">{e.dataKey}</span>
            <span className="ml-auto whitespace-nowrap font-semibold tabular-nums">{n} · {pct(n, total)}</span>
          </div>
        );
      })}
    </div>
  );
}

export function ReferralSourceTrendChart({
  data, loading, isDark, interval, plannerLabel,
}: {
  data: ReferralSourceTrends | null; loading: boolean; isDark: boolean; interval: TrendInterval; plannerLabel: string;
}) {
  const [mode, setMode] = useState<Mode>("count");
  const [focus, setFocus] = useState<string>("all");
  const gridColor = isDark ? "rgba(255,255,255,0.08)" : "#e5e5e5";
  const tickColor = isDark ? "#98999C" : "#71717a";
  const periods = useMemo(() => data?.[KEY[interval]] ?? [], [data, interval]);
  const categories = REFERRAL_SOURCE_ORDER.filter((c) => periods.some((p) => p.sources.some((s) => s.category === c && s.submissions > 0)));
  const activeFocus = categories.some(category => category === focus) ? focus : "all";
  const shown = activeFocus !== "all" ? [activeFocus] : categories;
  const chartData = periods.map((p) => {
    const total = totalOf(p);
    const row: Record<string, unknown> = { period: p.period + (p.partial ? "*" : ""), __period: p };
    for (const c of categories) {
      const n = p.sources.find((s) => s.category === c)?.submissions ?? 0;
      row[c] = mode === "count" ? n : total > 0 ? (n / total) * 100 : 0;
    }
    return row;
  });
  const csv = periods.flatMap((p) => {
    const total = totalOf(p);
    return p.sources.map((s) => ({
      interval, period: p.period, startDate: p.startDate, endDate: p.endDate, partial: p.partial, planner: plannerLabel,
      category: s.category, submissions: s.submissions, periodTotal: total, share: total > 0 ? (s.submissions / total).toFixed(4) : "",
    }));
  });
  const fullPeriods = periods.filter((p) => !p.partial).length;
  const empty = periods.every((p) => p.sources.length === 0);

  return (
    <Card className="min-w-0" data-testid="card-referral-trends">
      <CardHeader className="space-y-3 px-4 pb-2 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="text-base">Referral sources over time</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              Distinct Tally submissions by submission date · all verified history since Aug 1, 2026 · {plannerLabel}
            </p>
          </div>
          <CsvExportButton data={csv} filename={`tally-referral-trends-by-${interval}.csv`} isDark={isDark} loading={loading} />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex rounded-md border border-border p-0.5" role="group" aria-label="Show counts or share of submissions">
            {(["count", "share"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} data-testid={`button-referral-mode-${m}`}
                className={`focus-ring rounded px-2.5 py-1.5 text-xs font-medium transition-colors ${mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
                {m === "count" ? "Count" : "% share"}
              </button>
            ))}
          </div>
          <div className="min-w-[180px]">
            <label htmlFor="referral-focus" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Focus source</label>
            <select id="referral-focus" value={activeFocus} onChange={(e) => setFocus(e.target.value)} data-testid="select-referral-focus"
              className="focus-ring min-h-9 w-full cursor-pointer rounded-md border border-border bg-card px-2 py-1 text-xs text-foreground">
              <option value="all">All sources</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-2">
        {loading ? <Skeleton className="h-[320px] w-full" /> : data === null ? (
          <div className="flex h-[200px] items-center justify-center rounded-lg border border-dashed border-border px-5 text-center text-sm text-muted-foreground">
            Unavailable — complete Tally history could not be verified. This is not a zero.
          </div>
        ) : empty ? (
          <div className="flex h-[200px] items-center justify-center rounded-lg border border-dashed border-border px-5 text-center text-sm text-muted-foreground">
            No Tally submissions in verified history for {plannerLabel}.
          </div>
        ) : (
          <div className="h-[320px] w-full">
            <ResponsiveContainer width="100%" height={320} debounce={0}>
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }} accessibilityLayer>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="period" tick={{ fontSize: 11, fill: tickColor }} stroke={tickColor} />
                <YAxis allowDecimals={mode === "share"} domain={mode === "share" && shown.length > 1 ? [0, 100] : [0, "auto"]}
                  tickFormatter={(v) => (mode === "share" ? `${v}%` : String(v))} tick={{ fontSize: 12, fill: tickColor }} stroke={tickColor} />
                <Tooltip content={<TrendTooltip />} isAnimationActive={false} cursor={{ fill: isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)" }} />
                {shown.length > 1 && <Legend content={<CustomLegend />} />}
                {shown.map((c) => (
                  <Bar key={c} dataKey={c} name={c} stackId={shown.length > 1 ? "s" : undefined} fill={REFERRAL_SOURCE_COLORS[c as keyof typeof REFERRAL_SOURCE_COLORS]}
                    isAnimationActive={false} maxBarSize={64} radius={shown.length === 1 ? [4, 4, 0, 0] : undefined} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
          {mode === "share" ? "Share = source submissions ÷ all submissions in that period (for this planner filter). " : ""}
          Periods marked * are partial (history begins Aug 1, 2026 or the period is in progress) — do not compare them directly with full periods.
          {interval === "year" && periods.length < 2 && " Fewer than two years are available, so there is insufficient history for an annual change."}
          {interval !== "year" && fullPeriods < 2 && " Fewer than two full periods exist so far; treat changes as preliminary."}
          {" "}Independent of the KPI reporting window. Categories include manual corrections.
        </p>
        {!loading && data !== null && !empty && (
          <details className="mt-2 text-xs">
            <summary className="focus-ring cursor-pointer font-medium text-muted-foreground">Data table (counts and shares)</summary>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[480px] text-left">
                <caption className="sr-only">Referral source submissions and share of period total by {interval}</caption>
                <thead className="text-muted-foreground">
                  <tr><th scope="col" className="py-1 pr-2 font-semibold">Source</th>
                    {periods.map((p) => <th key={p.startDate} scope="col" className="py-1 pr-2 text-right font-semibold">{p.period}{p.partial ? " (partial)" : ""}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((c) => (
                    <tr key={c} className="border-t border-border">
                      <th scope="row" className="py-1 pr-2 font-medium">{c}</th>
                      {periods.map((p) => {
                        const n = p.sources.find((s) => s.category === c)?.submissions ?? 0;
                        return <td key={p.startDate} className="py-1 pr-2 text-right tabular-nums">{n} ({pct(n, totalOf(p))})</td>;
                      })}
                    </tr>
                  ))}
                  <tr className="border-t border-border font-semibold">
                    <th scope="row" className="py-1 pr-2">Period total</th>
                    {periods.map((p) => <td key={p.startDate} className="py-1 pr-2 text-right tabular-nums">{totalOf(p)}</td>)}
                  </tr>
                </tbody>
              </table>
            </div>
          </details>
        )}
      </CardContent>
    </Card>
  );
}


