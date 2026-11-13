import { useState, useMemo, useCallback } from "react";
import { useClerk } from "@clerk/react";
import {
  useGetTallySummary, useGetTallyTrends, useGetTallyPlanners,
  useGetTallyFollowUps, useGetTallyHistoricalDigest,
  getGetTallySummaryQueryKey, getGetTallyTrendsQueryKey,
  getGetTallyPlannersQueryKey, getGetTallyHistoricalDigestQueryKey,
} from "@workspace/api-client-react";
import { DarkModeToggle, PdfExportButton, SplitRefreshButton } from "@/components/dashboard-controls";
import { KpiCards } from "@/components/kpis";
import { TrendsChart, PlannerBarChart } from "@/components/charts";
import { PlannersTable, FollowUpsTable } from "@/components/data-tables";
import { DigestDetails } from "@/components/digest-details";
import { HistoricalDigestCard } from "@/components/historical-digest";
import { DATA_SOURCES } from "@/lib/constants";
import { Link } from "wouter";
import { ArrowRight, ClipboardList, LogOut } from "lucide-react";

export default function Dashboard() {
  const { signOut } = useClerk();
  const [isDark, setIsDark] = useState(false);
  const [plannerFilter, setPlannerFilter] = useState("all");
  const [reportingRange, setReportingRange] = useState<
    "week" | "4weeks" | "12weeks" | "all"
  >("week");

  const [refreshToken, setRefreshToken] = useState<string>();
  const refreshNow = useCallback(() => setRefreshToken(String(Date.now())), []);
  const params = { range: reportingRange, ...(refreshToken ? { refresh: refreshToken } : {}) };
  const summaryQuery = useGetTallySummary(params, { query: { queryKey: getGetTallySummaryQueryKey(params), retry: false } });
  const trendsQuery = useGetTallyTrends(params, { query: { queryKey: getGetTallyTrendsQueryKey(params), retry: false } });
  const plannersQuery = useGetTallyPlanners(params, { query: { queryKey: getGetTallyPlannersQueryKey(params), retry: false } });
  const followUpsQuery = useGetTallyFollowUps();
  const archiveQuery = useGetTallyHistoricalDigest({ query: { queryKey: getGetTallyHistoricalDigestQueryKey(), retry: false } });
  const liveUnavailable = summaryQuery.isError || trendsQuery.isError || plannersQuery.isError;

  const loading = summaryQuery.isLoading || summaryQuery.isFetching ||
                  trendsQuery.isLoading || trendsQuery.isFetching ||
                  plannersQuery.isLoading || plannersQuery.isFetching ||
                  followUpsQuery.isLoading || followUpsQuery.isFetching;

  const maxUpdatedAt = Math.max(
    summaryQuery.dataUpdatedAt || 0,
    trendsQuery.dataUpdatedAt || 0,
    plannersQuery.dataUpdatedAt || 0,
    followUpsQuery.dataUpdatedAt || 0
  );

  const lastRefreshed = maxUpdatedAt > 0
    ? (() => {
        const d = new Date(maxUpdatedAt);
        const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase();
        const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
        return `${time} on ${date}`;
      })()
    : null;

  // Derived filtered data
  const trendsData = useMemo(() => {
    if (!trendsQuery.data) return [];
    return [...trendsQuery.data];
  }, [trendsQuery.data]);

  const plannersData = useMemo(() => {
    if (!plannersQuery.data) return [];
    if (plannerFilter === "all") return plannersQuery.data;
    return plannersQuery.data.filter(p => p.planner === plannerFilter);
  }, [plannersQuery.data, plannerFilter]);

  const followUpsData = useMemo(() => {
    if (!followUpsQuery.data) return [];
    if (plannerFilter === "all") return followUpsQuery.data;
    return followUpsQuery.data.filter(f => f.planner === plannerFilter);
  }, [followUpsQuery.data, plannerFilter]);

  const uniquePlanners = useMemo(() => {
    if (!plannersQuery.data) return [];
    return Array.from(new Set(plannersQuery.data.map(p => p.planner))).sort();
  }, [plannersQuery.data]);

  return (
    <div className="min-h-screen bg-background text-foreground px-5 py-4 pt-[32px] pb-[32px] pl-[24px] pr-[24px] transition-colors duration-200">
      <div className="max-w-[1400px] mx-auto space-y-6">
        
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="pt-2">
            <h1 className="font-bold text-[32px] tracking-tight">Tally Weekly Metrics</h1>
            <p className="text-muted-foreground mt-1.5 text-[14px]">Overview of automated weekly Tally intake and planner booking flow</p>
            
            {DATA_SOURCES.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                <span className="text-[12px] text-muted-foreground shrink-0">Data Sources:</span>
                {DATA_SOURCES.map((source) => (
                  <span
                    key={source}
                    className="text-[12px] font-bold rounded px-2 py-0.5 truncate print:!bg-[rgb(229,231,235)] print:!text-[rgb(75,85,99)]"
                    title={source}
                    style={{ maxWidth: "20ch", backgroundColor: isDark ? "rgba(255,255,255,0.1)" : "rgb(229, 231, 235)", color: isDark ? "#c8c9cc" : "rgb(75, 85, 99)" }}
                  >
                    {source}
                  </span>
                ))}
              </div>
            )}
            {summaryQuery.data && !liveUnavailable && (
              <div className="mt-3 flex items-center gap-2 text-[12px] text-muted-foreground">
                <span
                  className={`h-2 w-2 rounded-full ${
                    summaryQuery.data.sourceStatus === "live"
                      ? "bg-emerald-500"
                      : "bg-amber-500"
                  }`}
                />
                <span>{summaryQuery.data.sourceDetail}</span>
              </div>
            )}
            {lastRefreshed && !liveUnavailable && <p className="text-[12px] text-muted-foreground mt-1.5">Last refresh: {lastRefreshed}</p>}
            {summaryQuery.data && !liveUnavailable && (
              <p className="mt-2 text-[12px] text-muted-foreground">
                {summaryQuery.data.submissionSourceDetail}
              </p>
            )}
            {summaryQuery.data && !liveUnavailable && (
              <div className="mt-2 flex items-start gap-2 text-[12px] text-muted-foreground">
                <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                  summaryQuery.data.calendarSourceStatus === "live" ? "bg-emerald-500" : "bg-amber-500"
                }`} />
                <span>
                  {summaryQuery.data.calendarSourceDetail}
                  {summaryQuery.data.calendarSourceVerifiedAt && (
                    <> Checked {new Date(summaryQuery.data.calendarSourceVerifiedAt).toLocaleString("en-US", {
                      timeZone: "America/Toronto", month: "short", day: "numeric",
                      hour: "numeric", minute: "2-digit",
                    })} Toronto time.</>
                  )}
                </span>
              </div>
            )}
          </div>
          
          <div className="flex flex-col items-end gap-3 pt-2">
            <Link
              href="/submissions"
              className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-card px-3.5 py-2 text-sm font-semibold text-foreground shadow-sm transition-colors hover:bg-muted"
              data-testid="link-open-submissions"
            >
              <ClipboardList size={15} aria-hidden="true" />
              Tally submissions
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={() => void signOut({ redirectUrl: "/" })}
              className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-card px-3.5 py-2 text-sm font-semibold text-foreground shadow-sm transition-colors hover:bg-muted"
              data-testid="button-sign-out"
            >
              <LogOut size={15} aria-hidden="true" />
              Sign out
            </button>
            <div className="flex items-center gap-3 print:hidden">
              <SplitRefreshButton loading={loading} isDark={isDark} onRefresh={refreshNow} />
              <PdfExportButton disabled={loading} isDark={isDark} />
              <DarkModeToggle isDark={isDark} setIsDark={setIsDark} />
            </div>
          </div>
        </div>

        {/* Filters Row */}
        <div className="flex flex-wrap items-end gap-3 mb-6 print:hidden">
          <div className="w-[240px]">
            <label className="text-[13px] font-semibold mb-1.5 block text-muted-foreground uppercase tracking-wide">Reporting window</label>
            <select
              value={reportingRange}
              onChange={(event) =>
                setReportingRange(
                  event.target.value as
                    | "week"
                    | "4weeks"
                    | "12weeks"
                    | "all",
                )
              }
              className="w-full bg-card border border-border text-foreground text-sm rounded-md px-3 py-2 shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all cursor-pointer"
            >
              <option value="week">Current week to date</option>
              <option value="4weeks">Last 4 weeks (28 days)</option>
              <option value="12weeks">Last 12 weeks (84 days)</option>
              <option value="all">History since Aug 1, 2026</option>
            </select>
            {summaryQuery.data && !liveUnavailable && (
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                {summaryQuery.data.periodLabel}
              </p>
            )}
          </div>
          <div className="w-[220px]">
            <label className="text-[13px] font-semibold mb-1.5 block text-muted-foreground uppercase tracking-wide">Planner</label>
            <select 
              value={plannerFilter} 
              onChange={(e) => setPlannerFilter(e.target.value)}
              className="w-full bg-card border border-border text-foreground text-sm rounded-md px-3 py-2 shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all cursor-pointer"
            >
              <option value="all">All Planners</option>
              {uniquePlanners.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
        </div>

        {liveUnavailable ? (
          <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
            <h2 className="font-semibold">Live reporting unavailable</h2>
            <p className="mt-2 text-sm">The current source data could not be checked. No historical totals have been substituted. Your reporting-window selection is unchanged.</p>
            <button type="button" onClick={refreshNow} className="mt-3 rounded-md border border-current px-3 py-1.5 text-sm font-medium">Retry live sources</button>
          </div>
        ) : (
        <>
        <KpiCards data={summaryQuery.data} loading={loading} />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <DigestDetails data={summaryQuery.data} loading={loading} />
          <PlannerBarChart data={plannersData} loading={loading} isDark={isDark} fullIntakeCoverage={summaryQuery.data?.submissionSourceStatus === "full"} />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <TrendsChart data={trendsData} loading={loading} isDark={isDark} />
          <PlannersTable data={plannersData} loading={loading} fullIntakeCoverage={summaryQuery.data?.submissionSourceStatus === "full"} />
        </div>
          <FollowUpsTable
            data={followUpsData}
            loading={loading}
             reportedTotal={summaryQuery.data?.pendingFollowUps ?? null}
             reportedAssigned={summaryQuery.data?.followUpsAssigned ?? null}
          />
        </>
        )}

        <details className="rounded-xl border border-border bg-card">
          <summary className="cursor-pointer p-4 text-sm font-medium">
            Historical reference · Sep 7–14, 2026 · not used for live metrics
          </summary>
          <div className="px-4 pb-4">
            {archiveQuery.isLoading ? <p className="text-sm text-muted-foreground">Loading archived reference…</p>
              : archiveQuery.isError ? <p className="text-sm text-muted-foreground">The archived reference is currently unavailable.</p>
              : <HistoricalDigestCard data={archiveQuery.data} currentPeriod={liveUnavailable ? "" : summaryQuery.data?.periodLabel ?? ""} />}
          </div>
        </details>

      </div>
    </div>
  );
}
