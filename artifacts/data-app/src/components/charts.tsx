import React from "react";
import { BarChart, ComposedChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CHART_COLORS } from "@/lib/constants";
import { CsvExportButton } from "@/components/dashboard-controls";
import type { PlannerMetric, ReferralSourceMatchMetric, ReferralSourceMetric, TallySummary, TallyTrend } from "@workspace/api-client-react";

type ReferralSourceTrends = NonNullable<TallySummary["referralSourceTrends"]>;
type ReferralSourceTrendPeriod = ReferralSourceTrends["weekly"][number];

const REFERRAL_SOURCE_ORDER = [
  "AOP.ca",
  "Reddit",
  "Facebook (forum)",
  "Referral",
  "Google search/internet search",
  "AI",
  "Media",
  "FPAC",
  "Other website redirect",
  "Multiple sources",
  "Needs review",
  "Other",
  "Not specified",
] as const;

const REFERRAL_SOURCE_COLORS: Record<ReferralSourceMetric["category"], string> = {
  "AOP.ca": "#3B82F6",
  Reddit: "#F97316",
  "Facebook (forum)": "#0EA5E9",
  Referral: "#8B5CF6",
  "Google search/internet search": "#FACC15",
  AI: "#2DD4BF",
  Media: "#DB2777",
  FPAC: "#D946EF",
  "Other website redirect": "#22D3EE",
  "Multiple sources": "#F43F5E",
  "Needs review": "#A3E635",
  Other: "#FB7185",
  "Not specified": "#C084FC",
};

function CustomTooltip({ active, payload, label }: any) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div style={{ backgroundColor: "#fff", borderRadius: "6px", padding: "10px 14px", border: "1px solid #e0e0e0", color: "#1a1a1a", fontSize: "13px" }}>
      <div style={{ marginBottom: "6px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
        {label}
      </div>
      {payload.map((entry: any, index: number) => (
        <div key={index} style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "3px" }}>
          {entry.color && entry.color !== "#ffffff" && (
            <span style={{ display: "inline-block", width: "10px", height: "10px", borderRadius: "2px", backgroundColor: entry.color, flexShrink: 0 }} />
          )}
          <span style={{ color: "#444" }}>{entry.name}</span>
          <span style={{ marginLeft: "auto", fontWeight: 600 }}>
            {typeof entry.value === "number" ? entry.value.toLocaleString() : entry.value}
          </span>
        </div>
      ))}
    </div>
  );
}

function CustomLegend({ payload }: any) {
  if (!payload || payload.length === 0) return null;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "8px 16px", fontSize: "13px", marginTop: "8px" }}>
      {payload.map((entry: any, index: number) => (
        <div key={index} style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <span style={{ display: "inline-block", width: "10px", height: "10px", borderRadius: "2px", backgroundColor: entry.color, flexShrink: 0 }} />
          <span>{entry.value}</span>
        </div>
      ))}
    </div>
  );
}

export function TrendsChart({ data, loading, isDark }: { data: TallyTrend[]; loading: boolean; isDark: boolean }) {
  const gridColor = isDark ? "rgba(255,255,255,0.08)" : "#e5e5e5";
  const tickColor = isDark ? "#98999C" : "#71717a";

  return (
    <Card className="flex flex-col h-[400px]">
      <CardHeader className="px-4 pt-4 pb-2 flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">Weekly Submission Trend</CardTitle>
        <CsvExportButton data={data} filename="tally-trends.csv" isDark={isDark} loading={loading} />
      </CardHeader>
      <CardContent className="flex-1 min-h-0 pt-4">
        {loading ? <Skeleton className="w-full h-full" /> : (
          <ResponsiveContainer width="100%" height="100%" debounce={0}>
            <BarChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="week" tick={{ fontSize: 12, fill: tickColor }} stroke={tickColor} />
              <YAxis tick={{ fontSize: 12, fill: tickColor }} stroke={tickColor} />
              <Tooltip content={<CustomTooltip />} isAnimationActive={false} cursor={{ stroke: tickColor, strokeDasharray: '3 3' }} />
              <Legend content={<CustomLegend />} />
              <Bar dataKey="submissions" name="Completed submissions" fill={CHART_COLORS.blue} isAnimationActive={false} radius={[3, 3, 0, 0]} />
              {data.some((week) => week.assignedBookings !== null) && (
                <Bar dataKey="assignedBookings" name="Consultation bookings" fill={CHART_COLORS.purple} isAnimationActive={false} radius={[3, 3, 0, 0]} />
              )}
            </BarChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}

export function ReferralSourceChart({
  data,
  loading,
  isDark,
  periodLabel,
}: {
  data: ReferralSourceMetric[] | null;
  loading: boolean;
  isDark: boolean;
  periodLabel?: string;
}) {
  const gridColor = isDark ? "rgba(255,255,255,0.08)" : "#e5e5e5";
  const tickColor = isDark ? "#98999C" : "#71717a";

  return (
    <Card className="flex h-[440px] min-w-0 flex-col">
      <CardHeader className="flex-row items-center justify-between space-y-0 px-4 pb-2 pt-4">
        <div className="min-w-0">
          <CardTitle className="text-base">Referral sources</CardTitle>
          <p className="mt-1 truncate text-xs text-muted-foreground" title={periodLabel}>
            Tally submissions · {periodLabel ?? "selected reporting window"} · all planners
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

export function ReferralSourceMatchChart({
  data,
  loading,
  isDark,
  periodLabel,
  matchingDetail,
}: {
  data: ReferralSourceMatchMetric[] | null;
  loading: boolean;
  isDark: boolean;
  periodLabel?: string;
  matchingDetail?: string | null;
}) {
  const gridColor = isDark ? "rgba(255,255,255,0.08)" : "#e5e5e5";
  const tickColor = isDark ? "#98999C" : "#71717a";

  return (
    <Card className="flex min-h-[420px] min-w-0 flex-col">
      <CardHeader className="flex-row items-center justify-between space-y-0 px-4 pb-2 pt-4">
        <div className="min-w-0">
          <CardTitle className="text-base">Verified meetings by referral source</CardTitle>
          <p className="mt-1 truncate text-xs text-muted-foreground" title={periodLabel}>
            {periodLabel ?? "Selected reporting window"}
          </p>
        </div>
        <CsvExportButton data={data ?? []} filename="tally-referral-source-meetings.csv" isDark={isDark} loading={loading} />
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col pt-2">
        {loading ? <Skeleton className="h-full w-full" /> : data === null ? (
          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border px-5 text-center text-sm text-muted-foreground">
            Referral-source meeting matches are unavailable because complete Tally and calendar history could not be verified.
          </div>
        ) : data.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border px-5 text-center text-sm text-muted-foreground">
            No Tally submissions in this reporting window.
          </div>
        ) : (
          <>
            <div className="min-h-[300px] flex-1">
              <ResponsiveContainer width="100%" height="100%" debounce={0}>
                <BarChart data={data} layout="vertical" margin={{ top: 8, right: 16, left: 4, bottom: 4 }} accessibilityLayer>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: tickColor }} stroke={tickColor} />
                  <YAxis type="category" dataKey="category" width={155} tick={{ fontSize: 11, fill: tickColor }} stroke={tickColor} />
                  <Tooltip content={<CustomTooltip />} isAnimationActive={false} cursor={{ fill: isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)" }} />
                  <Legend content={<CustomLegend />} />
                  <Bar dataKey="eligibleSubmissions" name="Eligible completed submissions" fill={CHART_COLORS.blue} isAnimationActive={false} radius={[0, 3, 3, 0]} />
                  <Bar dataKey="matchedSubmissions" name="Verified meeting matches" fill={CHART_COLORS.green} isAnimationActive={false} radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
              {matchingDetail ?? "Eligible counts include completed submissions with one valid client email appearing once in verified submission history. Partial, missing-email, and repeated-email submissions are excluded. No verified match is not proof that no meeting was booked."}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function ReferralSourceTrendChart({
  data,
  loading,
  isDark,
}: {
  data: ReferralSourceTrends | null;
  loading: boolean;
  isDark: boolean;
}) {
  const [granularity, setGranularity] = React.useState<"weekly" | "monthly">("weekly");
  const gridColor = isDark ? "rgba(255,255,255,0.08)" : "#e5e5e5";
  const tickColor = isDark ? "#98999C" : "#71717a";
  const periods: ReferralSourceTrendPeriod[] = data?.[granularity] ?? [];
  const categories = REFERRAL_SOURCE_ORDER.filter(category =>
    periods.some(period => period.sources.some(source => source.category === category)),
  );
  const chartData = periods.map(period => {
    const counts = Object.fromEntries(period.sources.map(source => [source.category, source.submissions]));
    return {
      period: period.period,
      ...Object.fromEntries(categories.map(category => [category, counts[category] ?? 0])),
    };
  });

  return (
    <Card className="flex h-[440px] min-w-0 flex-col">
      <CardHeader className="flex-row items-center justify-between gap-3 space-y-0 px-4 pb-2 pt-4">
        <div className="min-w-0">
          <CardTitle className="text-base">Referral sources over time</CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">
            Distinct Tally submissions · selected reporting window
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <CsvExportButton
            data={chartData}
            filename={`tally-referral-trends-${granularity}.csv`}
            isDark={isDark}
            loading={loading}
          />
          <div className="flex rounded-md border border-border p-0.5" role="group" aria-label="Referral trend interval">
            {(["weekly", "monthly"] as const).map(interval => (
              <button
                key={interval}
                type="button"
                aria-pressed={granularity === interval}
                onClick={() => setGranularity(interval)}
                className={`rounded px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  granularity === interval
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {interval === "weekly" ? "Week" : "Month"}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col pt-2">
        {loading ? <Skeleton className="mt-3 h-full w-full" /> : data === null ? (
          <div className="mt-3 flex flex-1 items-center justify-center rounded-lg border border-dashed border-border px-5 text-center text-sm text-muted-foreground">
            Referral-source trends are unavailable because complete Tally history was not verified for this period.
          </div>
        ) : periods.every(period => period.sources.length === 0) ? (
          <div className="mt-3 flex flex-1 items-center justify-center rounded-lg border border-dashed border-border px-5 text-center text-sm text-muted-foreground">
            No Tally submissions in this reporting window.
          </div>
        ) : (
          <div className="mt-3 min-h-0 flex-1">
            <ResponsiveContainer width="100%" height="100%" debounce={0}>
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }} accessibilityLayer>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="period" tick={{ fontSize: 11, fill: tickColor }} stroke={tickColor} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: tickColor }} stroke={tickColor} />
                <Tooltip content={<CustomTooltip />} isAnimationActive={false} />
                <Legend content={<CustomLegend />} />
                {categories.map(category => (
                  <Bar
                    key={category}
                    dataKey={category}
                    name={category}
                    stackId="sources"
                    fill={REFERRAL_SOURCE_COLORS[category]}
                    isAnimationActive={false}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
          Categories use the current rule-based grouping. “Needs review” and blank “Not specified” answers remain separate.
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
