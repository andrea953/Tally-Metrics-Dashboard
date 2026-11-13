import { useState, useCallback } from "react";
import { useClerk } from "@clerk/react";
import {
  useGetTallySummary, useGetTallyTrends, useGetTallyPlanners,
  useGetTallyHistoricalDigest,
  getGetTallySummaryQueryKey, getGetTallyTrendsQueryKey,
  getGetTallyPlannersQueryKey, getGetTallyHistoricalDigestQueryKey,
} from "@workspace/api-client-react";
import { DarkModeToggle, PdfExportButton, SplitRefreshButton } from "@/components/dashboard-controls";
import { KpiCards } from "@/components/kpis";
import { PlannerBarChart, ReferralSourceChart, ReferralSourceMatchTable, ReferralSourceTrendChart, BookingTrendChart } from "@/components/charts";
import { TREND_INTERVALS, formatDateRange, type TrendInterval } from "@/components/chart-shared";
import { ReferralSourceReviewCard } from "@/components/referral-source-review";
import { PlannersTable } from "@/components/data-tables";
import { DigestDetails } from "@/components/digest-details";
import { HistoricalDigestCard } from "@/components/historical-digest";
import { AdHocTrackerCard } from "@/components/ad-hoc-tracker";
import { DATA_SOURCES } from "@/lib/constants";
import { Link } from "wouter";
import { ArrowRight, ClipboardList, LogOut } from "lucide-react";

type Range = "week" | "month" | "quarter" | "year";
type Planner = "all" | "Andrea" | "Jennifer" | "Vikki" | "Shay";
const PLANNERS = ["Andrea", "Jennifer", "Vikki", "Shay"] as const;

export default function Dashboard() {
  const { signOut } = useClerk();
  const [isDark, setIsDark] = useState(false);
  const [plannerFilter, setPlannerFilter] = useState<Planner>("all");
  const [reportingRange, setReportingRange] = useState<Range>("week");
  const [period, setPeriod] = useState<string | undefined>(undefined);
  const [trendInterval, setTrendInterval] = useState<TrendInterval>("month");

  const [refreshToken, setRefreshToken] = useState<string>();
  const refreshNow = useCallback(() => setRefreshToken(String(Date.now())), []);
  const params = {
    range: reportingRange,
    planner: plannerFilter,
    ...(period ? { period } : {}),
    ...(refreshToken ? { refresh: refreshToken } : {}),
  };
  const trendParams = { ...params, interval: trendInterval };
  const summaryQuery = useGetTallySummary(params, { query: { queryKey: getGetTallySummaryQueryKey(params), retry: false, staleTime: 30_000, refetchOnWindowFocus: true } });
  const trendsQuery = useGetTallyTrends(trendParams, { query: { queryKey: getGetTallyTrendsQueryKey(trendParams), retry: false } });
  const plannersQuery = useGetTallyPlanners(params, { query: { queryKey: getGetTallyPlannersQueryKey(params), retry: false } });
  const archiveQuery = useGetTallyHistoricalDigest({ query: { queryKey: getGetTallyHistoricalDigestQueryKey(), retry: false } });
  const plannerLabel = plannerFilter === "all" ? "all planners" : plannerFilter;
  const reporting = summaryQuery.data?.reporting;
  const liveUnavailable = summaryQuery.isError || plannersQuery.isError;

  const loading = summaryQuery.isLoading || summaryQuery.isFetching ||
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

  const plannersData = plannersQuery.data ?? [];

  return (
    <div className="min-h-screen bg-background px-4 py-5 text-foreground transition-colors duration-200 sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1400px] space-y-5 sm:space-y-6">
        
        {/* Header */}
        <header className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
          <div className="min-w-0">
            <h1 className="text-[26px] font-bold tracking-tight sm:text-[32px]">Prospect Tracking</h1>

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
        <section aria-label="Report filters" className="print:hidden">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:max-w-[760px]">
            <div className="min-w-0">
              <label htmlFor="filter-range" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Reporting window</label>
              <select id="filter-range" data-testid="select-range" value={reportingRange}
                onChange={(e) => { setReportingRange(e.target.value as Range); setPeriod(undefined); }}
                className="focus-ring min-h-11 w-full cursor-pointer rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground shadow-sm">
                <option value="week">Weekly</option>
                <option value="month">Monthly</option>
                <option value="quarter">Quarterly</option>
                <option value="year">Annually</option>
              </select>
            </div>
            <div className="min-w-0">
              <label htmlFor="filter-period" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Period</label>
              <select id="filter-period" data-testid="select-period"
                value={period ?? reporting?.period ?? ""}
                disabled={!reporting || reporting.periods.length === 0}
                onChange={(e) => setPeriod(e.target.value || undefined)}
                className="focus-ring min-h-11 w-full cursor-pointer rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground shadow-sm disabled:cursor-wait disabled:opacity-60">
                {!reporting && <option value="">Loading periods…</option>}
                {reporting?.periods.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </select>
            </div>
            <div className="min-w-0">
              <label htmlFor="filter-planner" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Planner</label>
              <select id="filter-planner" data-testid="select-planner" value={plannerFilter}
                onChange={(e) => setPlannerFilter(e.target.value as Planner)}
                className="focus-ring min-h-11 w-full cursor-pointer rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground shadow-sm">
                <option value="all">All planners</option>
                {PLANNERS.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
          </div>
          {reporting && !liveUnavailable && (
            <p className="mt-2 text-xs text-muted-foreground" data-testid="text-reporting-window">
              <span className="font-semibold text-foreground">{formatDateRange(reporting.startDate, reporting.endDate)}</span>
              {reporting.partial && <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 dark:bg-amber-900/50 dark:text-amber-100">Partial period</span>}
              <span> · verified coverage {formatDateRange(reporting.coverageStart, reporting.coverageEnd)}</span>
            </p>
          )}
          {plannerFilter !== "all" && (
            <p className="mt-1 max-w-3xl text-xs text-muted-foreground" data-testid="text-planner-filter-explainer">
              Showing {plannerFilter}: submissions count by intake assignment first, falling back to the client's recorded preference when unassigned. Client-selected counts describe preferences within this cohort, not every submission naming this planner. Bookings count by the actual calendar host.
            </p>
          )}
        </section>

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
            plannerLabel={plannerLabel}
          />
          <DigestDetails data={summaryQuery.data} loading={loading} />
        </div>
        <ReferralSourceReviewCard
          data={summaryQuery.data?.referralSourceReview ?? null}
          loading={loading}
          periodLabel={summaryQuery.data?.periodLabel}
          plannerLabel={plannerLabel}
        />
        <ReferralSourceMatchTable
          data={summaryQuery.data?.referralSourceMatches ?? null}
          loading={loading}
          isDark={isDark}
          periodLabel={summaryQuery.data?.periodLabel}
          plannerLabel={plannerLabel}
          matchingDetail={summaryQuery.data?.matching?.detail}
        />
        <AdHocTrackerCard
          data={summaryQuery.data?.adHocTracker}
          loading={loading}
          periodLabel={summaryQuery.data?.periodLabel}
          plannerLabel={plannerLabel}
        />
        <PlannerBarChart data={plannersData} loading={loading} isDark={isDark} fullIntakeCoverage={summaryQuery.data?.submissionSourceStatus === "full"} />

        <section aria-labelledby="trends-heading" className="space-y-3 rounded-2xl border border-border bg-muted/30 p-3 sm:p-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <h2 id="trends-heading" className="text-lg font-bold tracking-tight">Trends across verified history</h2>
              <p className="text-xs text-muted-foreground">Since Aug 1, 2026 · {plannerLabel} · not affected by the reporting window above</p>
            </div>
            <div className="flex rounded-lg border border-border bg-card p-0.5" role="group" aria-label="Trend interval">
              {TREND_INTERVALS.map((i) => (
                <button key={i.value} type="button" aria-pressed={trendInterval === i.value} onClick={() => setTrendInterval(i.value)}
                  data-testid={`button-trend-interval-${i.value}`}
                  className={`focus-ring min-h-9 rounded-md px-3 text-xs font-semibold transition-colors ${trendInterval === i.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
                  {i.label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <BookingTrendChart
              data={trendsQuery.data}
              loading={trendsQuery.isLoading || trendsQuery.isFetching}
              error={trendsQuery.isError}
              isDark={isDark}
              interval={trendInterval}
              plannerLabel={plannerLabel}
              onRetry={() => void trendsQuery.refetch()}
            />
            <ReferralSourceTrendChart
              data={summaryQuery.data?.referralSourceTrends ?? null}
              loading={loading}
              isDark={isDark}
              interval={trendInterval}
              plannerLabel={plannerLabel}
            />
          </div>
        </section>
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
