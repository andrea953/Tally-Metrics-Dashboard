import { useState, useMemo, useCallback } from "react";
import { useClerk } from "@clerk/react";
import {
  useGetTallySummary, useGetTallyTrends, useGetTallyPlanners,
  useGetTallyHistoricalDigest,
  getGetTallySummaryQueryKey, getGetTallyTrendsQueryKey,
  getGetTallyPlannersQueryKey, getGetTallyHistoricalDigestQueryKey,
} from "@workspace/api-client-react";
import { DarkModeToggle, PdfExportButton, SplitRefreshButton } from "@/components/dashboard-controls";
import { KpiCards } from "@/components/kpis";
import { TrendsChart, PlannerBarChart, ReferralSourceChart, ReferralSourceMatchChart, ReferralSourceTrendChart } from "@/components/charts";
import { ReferralSourceReviewCard } from "@/components/referral-source-review";
import { PlannersTable } from "@/components/data-tables";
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
  const summaryQuery = useGetTallySummary(params, { query: { queryKey: getGetTallySummaryQueryKey(params), retry: false, staleTime: 30_000, refetchOnWindowFocus: true } });
  const trendsQuery = useGetTallyTrends(params, { query: { queryKey: getGetTallyTrendsQueryKey(params), retry: false } });
  const plannersQuery = useGetTallyPlanners(params, { query: { queryKey: getGetTallyPlannersQueryKey(params), retry: false } });
  const archiveQuery = useGetTallyHistoricalDigest({ query: { queryKey: getGetTallyHistoricalDigestQueryKey(), retry: false } });
  const liveUnavailable = summaryQuery.isError || trendsQuery.isError || plannersQuery.isError;

  const loading = summaryQuery.isLoading || summaryQuery.isFetching ||
                  trendsQuery.isLoading || trendsQuery.isFetching ||
                  plannersQuery.isLoading || plannersQuery.isFetching;

  const maxUpdatedAt = Math.max(
    summaryQuery.dataUpdatedAt || 0,
    trendsQuery.dataUpdatedAt || 0,
    plannersQuery.dataUpdatedAt || 0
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

  const uniquePlanners = useMemo(() => {
    if (!plannersQuery.data) return [];
    return Array.from(new Set(plannersQuery.data.map(p => p.planner))).sort();
  }, [plannersQuery.data]);

  return (
    <div className="min-h-screen bg-background px-4 py-5 text-foreground transition-colors duration-200 sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1400px] space-y-5 sm:space-y-6">
        
        {/* Header */}
        <header className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
          <div className="min-w-0">
            <h1 className="text-[26px] font-bold tracking-tight sm:text-[32px]">Prospect Tracking</h1>
            <p className="mt-1 text-[13px] text-muted-foreground sm:text-sm">Overview of automated weekly Tally intake and planner booking flow</p>
            
            {DATA_SOURCES.length > 0 && (
              <div className="mt-3 flex min-w-0 flex-wrap items-center gap-1.5">
                <span className="shrink-0 text-xs text-muted-foreground">Sources</span>
                {DATA_SOURCES.map((source) => (
                  <span
                    key={source}
                    className="max-w-full truncate rounded-md px-2 py-1 text-[11px] font-semibold print:!bg-[rgb(229,231,235)] print:!text-[rgb(75,85,99)]"
                    title={source}
                    style={{ maxWidth: "20ch", backgroundColor: isDark ? "rgba(255,255,255,0.1)" : "rgb(229, 231, 235)", color: isDark ? "#c8c9cc" : "rgb(75, 85, 99)" }}
                  >
                    {source}
                  </span>
                ))}
              </div>
            )}
            {summaryQuery.data && !liveUnavailable && (
              <details className="mt-3 max-w-3xl rounded-lg border border-border bg-card/60">
                <summary className="focus-ring flex min-h-10 cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 rounded-lg px-3 py-2 text-xs text-muted-foreground [&::-webkit-details-marker]:hidden">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${
                    summaryQuery.data.sourceStatus === "live" &&
                    summaryQuery.data.calendarSourceStatus === "live"
                      ? "bg-emerald-500"
                      : "bg-amber-500"
                  }`} />
                  <span className="font-semibold text-foreground">Source status</span>
                  <span>{summaryQuery.data.sourceStatus === "live" && summaryQuery.data.calendarSourceStatus === "live" ? "Live sources checked" : "Some source data may be limited"}</span>
                  {lastRefreshed && <span className="sm:ml-auto">Refreshed {lastRefreshed}</span>}
                </summary>
                <div className="space-y-2 border-t border-border px-3 py-3 text-xs leading-relaxed text-muted-foreground">
                  <p>{summaryQuery.data.sourceDetail}</p>
                  <p>{summaryQuery.data.submissionSourceDetail}</p>
                  <p className="flex items-start gap-2">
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
                  </p>
                </div>
              </details>
            )}
          </div>
          
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 print:hidden lg:justify-end">
            <div className="flex items-center gap-2">
              <Link
                href="/submissions"
                className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground shadow-sm transition-colors hover:bg-muted"
                data-testid="link-open-submissions"
              >
                <ClipboardList size={15} aria-hidden="true" />
                Tally submissions
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={() => void signOut({ redirectUrl: "/" })}
                className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                data-testid="button-sign-out"
                aria-label="Sign out"
              >
                <LogOut size={15} aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">Sign out</span>
              </button>
            </div>
            <div className="flex items-center gap-2">
              <SplitRefreshButton loading={loading} isDark={isDark} onRefresh={refreshNow} />
              <PdfExportButton disabled={loading} isDark={isDark} />
              <DarkModeToggle isDark={isDark} setIsDark={setIsDark} />
            </div>
          </div>
        </header>

        {/* Filters Row */}
        <div className="grid grid-cols-1 gap-3 print:hidden sm:max-w-[500px] sm:grid-cols-2">
          <div className="min-w-0">
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Reporting window</label>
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
              className="focus-ring min-h-11 w-full cursor-pointer rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground shadow-sm transition-all"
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
          <div className="min-w-0">
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Planner</label>
            <select 
              value={plannerFilter} 
              onChange={(e) => setPlannerFilter(e.target.value)}
              className="focus-ring min-h-11 w-full cursor-pointer rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground shadow-sm transition-all"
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
          <ReferralSourceChart
            data={summaryQuery.data?.referralSources ?? null}
            loading={loading}
            isDark={isDark}
            periodLabel={summaryQuery.data?.periodLabel}
          />
          <DigestDetails data={summaryQuery.data} loading={loading} />
        </div>
        <ReferralSourceReviewCard
          data={summaryQuery.data?.referralSourceReview ?? null}
          loading={loading}
          periodLabel={summaryQuery.data?.periodLabel}
        />
        <ReferralSourceMatchChart
          data={summaryQuery.data?.referralSourceMatches ?? null}
          loading={loading}
          isDark={isDark}
          periodLabel={summaryQuery.data?.periodLabel}
          matchingDetail={summaryQuery.data?.matching?.detail}
        />
        <ReferralSourceTrendChart
          data={summaryQuery.data?.referralSourceTrends ?? null}
          loading={loading}
          isDark={isDark}
        />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <PlannerBarChart data={plannersData} loading={loading} isDark={isDark} fullIntakeCoverage={summaryQuery.data?.submissionSourceStatus === "full"} />
          <TrendsChart data={trendsData} loading={loading} isDark={isDark} />
        </div>
        <PlannersTable data={plannersData} loading={loading} fullIntakeCoverage={summaryQuery.data?.submissionSourceStatus === "full"} />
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
