import { BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CsvExportButton } from "@/components/dashboard-controls";
import { formatDateRange, type TrendInterval } from "@/components/chart-shared";
import type { TallyTrend } from "@workspace/api-client-react";

const BOOKING_COLOR = "#0079F2";

function BookingTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload as TallyTrend;
  return (
    <div className="rounded-md border border-[#e0e0e0] bg-[#fffdf8] px-3.5 py-2.5 text-[13px] text-[#1a1a1a] shadow-sm">
      <div className="font-semibold">{row.period}{row.partial ? " · partial period" : ""}</div>
      <div className="mt-0.5 text-[11px] text-[#555]">{formatDateRange(row.startDate, row.endDate)}</div>
      <div className="mt-1.5 flex items-center gap-2">
        <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: BOOKING_COLOR }} />
        <span>Meetings held/scheduled</span>
        <span className="ml-auto font-semibold">{row.assignedBookings === null ? "Unknown" : row.assignedBookings.toLocaleString()}</span>
      </div>
    </div>
  );
}

export function BookingTrendChart({
  data, loading, error, isDark, interval, plannerLabel, onRetry,
}: {
  data: TallyTrend[] | undefined; loading: boolean; error: boolean; isDark: boolean;
  interval: TrendInterval; plannerLabel: string; onRetry: () => void;
}) {
  const gridColor = isDark ? "rgba(255,255,255,0.08)" : "#e5e5e5";
  const tickColor = isDark ? "#98999C" : "#71717a";
  const rows = data ?? [];
  const chartRows = rows.map((r) => ({ ...r, bar: r.assignedBookings ?? 0 }));
  const unknownCount = rows.filter((r) => r.assignedBookings === null).length;
  const csv = rows.map((r) => ({
    interval, period: r.period, startDate: r.startDate, endDate: r.endDate, partial: r.partial,
    planner: plannerLabel, meetingDateBookings: r.assignedBookings ?? "unknown",
  }));

  return (
    <Card className="flex min-w-0 flex-col" data-testid="card-booking-trend">
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 px-4 pb-2 pt-4">
        <div className="min-w-0">
          <CardTitle className="text-base">Prospect booking trends</CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">
            Consultations counted by appointment date · all verified history since Aug 1, 2026 · {plannerLabel} (calendar host)
          </p>
        </div>
        <CsvExportButton data={csv} filename={`prospect-bookings-by-${interval}.csv`} isDark={isDark} loading={loading} />
      </CardHeader>
      <CardContent className="pt-2">
        {loading ? <Skeleton className="h-[280px] w-full" /> : error ? (
          <div role="alert" className="flex h-[280px] flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border px-5 text-center text-sm text-muted-foreground">
            Booking trends could not be loaded.
            <button type="button" onClick={onRetry} className="focus-ring rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted" data-testid="button-retry-booking-trend">Retry</button>
          </div>
        ) : rows.length === 0 ? (
          <div className="flex h-[280px] items-center justify-center rounded-lg border border-dashed border-border px-5 text-center text-sm text-muted-foreground">
            No verified history periods yet.
          </div>
        ) : (
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height={280} debounce={0}>
              <BarChart data={chartRows} margin={{ top: 10, right: 10, left: -18, bottom: 0 }} accessibilityLayer>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="period" tick={{ fontSize: 11, fill: tickColor }} stroke={tickColor} />
                <YAxis allowDecimals={false} domain={[0, "auto"]} tick={{ fontSize: 12, fill: tickColor }} stroke={tickColor} />
                <Tooltip content={<BookingTooltip />} isAnimationActive={false} cursor={{ fill: isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)" }} />
                <Bar dataKey="bar" name="Bookings" isAnimationActive={false} radius={[4, 4, 0, 0]} maxBarSize={56}>
                  {chartRows.map((r) => (
                    <Cell key={r.startDate} fill={BOOKING_COLOR} fillOpacity={r.assignedBookings === null ? 0 : r.partial ? 0.5 : 1} stroke={r.partial ? BOOKING_COLOR : undefined} strokeDasharray={r.partial ? "4 3" : undefined} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
          Lighter dashed bars are partial periods (coverage begins Aug 1, 2026 or the period is still in progress) and are not comparable to full periods.
          {unknownCount > 0 && ` ${unknownCount} period${unknownCount === 1 ? "" : "s"} unknown because the calendar could not be verified — shown empty, not as zero.`}
          {" "}Independent of the KPI reporting window.
          {interval === "year" && rows.length < 2 && " Fewer than two years are available, so an annual trend or year-over-year change cannot yet be established."}
        </p>
        {rows.length > 0 && !loading && !error && (
          <details className="mt-2 text-xs">
            <summary className="focus-ring cursor-pointer font-medium text-muted-foreground">Data table</summary>
            <table className="mt-2 w-full text-left">
              <caption className="sr-only">Prospect bookings by {interval}</caption>
              <thead className="text-muted-foreground"><tr><th className="py-1 font-semibold">Period</th><th className="py-1 font-semibold">Dates</th><th className="py-1 text-right font-semibold">Bookings</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.startDate} className="border-t border-border">
                    <td className="py-1">{r.period}{r.partial ? " (partial)" : ""}</td>
                    <td className="py-1 text-muted-foreground">{formatDateRange(r.startDate, r.endDate)}</td>
                    <td className="py-1 text-right tabular-nums">{r.assignedBookings ?? "Unknown"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}
      </CardContent>
    </Card>
  );
}
