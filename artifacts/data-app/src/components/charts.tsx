import { BarChart, ComposedChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CHART_COLORS } from "@/lib/constants";
import { CsvExportButton } from "@/components/dashboard-controls";
import { CustomTooltip, CustomLegend, REFERRAL_SOURCE_COLORS } from "@/components/chart-shared";
import type { PlannerMetric, ReferralSourceMetric } from "@workspace/api-client-react";

export { BookingTrendChart } from "@/components/booking-trend-chart";
export { ReferralSourceTrendChart } from "@/components/referral-trend-chart";
export { ReferralSourceMatchTable } from "@/components/referral-match-table";

export function ReferralSourceChart({
  data,
  loading,
  isDark,
  periodLabel,
  plannerLabel,
}: {
  data: ReferralSourceMetric[] | null;
  loading: boolean;
  isDark: boolean;
  periodLabel?: string;
  plannerLabel?: string;
}) {
  const gridColor = isDark ? "rgba(255,255,255,0.08)" : "#e5e5e5";
  const tickColor = isDark ? "#98999C" : "#71717a";

  return (
    <Card className="flex h-[440px] min-w-0 flex-col">
      <CardHeader className="flex-row items-center justify-between space-y-0 px-4 pb-2 pt-4">
        <div className="min-w-0">
          <CardTitle className="text-base">Referral sources</CardTitle>
          <p className="mt-1 truncate text-xs text-muted-foreground" title={periodLabel}>
            Tally submissions · {periodLabel ?? "selected reporting window"} · {plannerLabel ?? "all planners"}
          </p>
        </div>
        <CsvExportButton data={data ?? []} filename="tally-referral-sources.csv" isDark={isDark} loading={loading} />
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col pt-2">
        {loading ? <Skeleton className="h-full w-full" /> : data === null ? (
          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border px-5 text-center text-sm text-muted-foreground">
            Referral-source data is unavailable because complete Tally history was not verified for this period.
          </div>
        ) : data.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border px-5 text-center text-sm text-muted-foreground">
            No Tally submissions in this reporting window.
          </div>
        ) : (
          <div className="min-h-0 flex-1">
            <ResponsiveContainer width="100%" height="100%" debounce={0}>
              <BarChart data={data} layout="vertical" margin={{ top: 8, right: 16, left: 4, bottom: 4 }} accessibilityLayer>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: tickColor }} stroke={tickColor} />
                <YAxis type="category" dataKey="category" width={155} tick={{ fontSize: 11, fill: tickColor }} stroke={tickColor} />
                <Tooltip content={<CustomTooltip />} isAnimationActive={false} cursor={{ fill: isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)" }} />
                <Bar dataKey="submissions" name="Tally submissions" isAnimationActive={false} radius={[0, 3, 3, 0]}>
                  {data.map((item) => (
                    <Cell key={item.category} fill={REFERRAL_SOURCE_COLORS[item.category]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
          Rule-based grouping counts each submission once. Mixed answers are separated, uncategorized answers appear in the review list, and blanks are “Not specified”.
        </p>
      </CardContent>
    </Card>
  );
}

export function PlannerBarChart({ data, loading, isDark, fullIntakeCoverage = false }: { data: PlannerMetric[]; loading: boolean; isDark: boolean; fullIntakeCoverage?: boolean }) {
  const gridColor = isDark ? "rgba(255,255,255,0.08)" : "#e5e5e5";
  const tickColor = isDark ? "#98999C" : "#71717a";

  return (
    <Card className="flex flex-col h-[400px]">
      <CardHeader className="px-4 pt-4 pb-2 flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">Planner Selection, Assignment & Calendar</CardTitle>
        <CsvExportButton data={data} filename="planner-assignments.csv" isDark={isDark} loading={loading} />
      </CardHeader>
      <CardContent className="flex-1 min-h-0 pt-4">
        {loading ? <Skeleton className="w-full h-full" /> : (
          <ResponsiveContainer width="100%" height="100%" debounce={0}>
            <ComposedChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="planner" tick={{ fontSize: 12, fill: tickColor }} stroke={tickColor} />
              <YAxis tick={{ fontSize: 12, fill: tickColor }} stroke={tickColor} />
              <Tooltip content={<CustomTooltip />} isAnimationActive={false} cursor={false} />
              <Legend content={<CustomLegend />} />
              <Bar dataKey="preferred" name={fullIntakeCoverage ? "Client-selected forms" : "Client-selected (completed only)"} fill={CHART_COLORS.purple} fillOpacity={0.8} activeBar={{ fillOpacity: 1 }} isAnimationActive={false} radius={[2, 2, 0, 0]} />
              <Bar dataKey="assigned" name="Assigned" fill={CHART_COLORS.blue} fillOpacity={0.8} activeBar={{ fillOpacity: 1 }} isAnimationActive={false} radius={[2, 2, 0, 0]} />
              {data.some((planner) => planner.bookings !== null) && (
                <Bar dataKey="bookings" name="Recognized bookings" fill={CHART_COLORS.green} fillOpacity={0.8} activeBar={{ fillOpacity: 1 }} isAnimationActive={false} radius={[2, 2, 0, 0]} />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
