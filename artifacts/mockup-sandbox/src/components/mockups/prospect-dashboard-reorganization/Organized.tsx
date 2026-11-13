import { useState } from "react";
import { ArrowRight, ClipboardList, Download, LogOut, Printer, RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import "./_group.css";

type Range = "week" | "month" | "quarter" | "year";
type TrendInterval = "month" | "quarter" | "year";

const planners = ["Andrea", "Jennifer", "Vikki", "Shay"] as const;
const sources = ["Tally API", "Slack #tally", "Google Calendar"];
const referralRows = [
  { category: "AOP.ca", submissions: 22, color: "#3B82F6" },
  { category: "Referral", submissions: 17, color: "#8B5CF6" },
  { category: "Google search/internet search", submissions: 14, color: "#FACC15" },
  { category: "Reddit", submissions: 9, color: "#F97316" },
  { category: "Facebook (forum)", submissions: 7, color: "#0EA5E9" },
  { category: "Other", submissions: 6, color: "#FB7185" },
  { category: "Not specified", submissions: 4, color: "#C084FC" },
];
const plannerRows = [
  { planner: "Andrea", preferred: 24, assigned: 19, bookings: 12 },
  { planner: "Jennifer", preferred: 21, assigned: 17, bookings: 10 },
  { planner: "Vikki", preferred: 18, assigned: 16, bookings: 9 },
  { planner: "Shay", preferred: 16, assigned: 14, bookings: 8 },
];

function PreviewButton({ children, label }: { children: React.ReactNode; label: string }) {
  return <button type="button" aria-label={label} title={`${label} (preview only)`} className="preview-icon-button">{children}</button>;
}

function KpiCards() {
  const cards = [
    ["Total Submissions", "83", "71 completed · 12 partial · unique submission IDs"],
    ["Completed Submission Match Rate", "38.0%", "27 matched / 71 eligible completed · 4 excluded"],
    ["Recognized Calendar Bookings", "39", "0 confirmed consultation-like events excluded by title"],
    ["EA Follow-ups Sent", "54", "Confirmed sends by Toronto send date · drafts excluded"],
  ];
  return <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
    {cards.map(([title, value, detail]) => <Card key={title}><CardContent className="p-6">
      <p className="text-sm font-medium text-muted-foreground">{title}</p>
      <p className="mt-1.5 text-3xl font-bold text-[#0079F2]">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
    </CardContent></Card>)}
  </div>;
}

function ReferralSourceChart({ periodLabel, plannerLabel }: { periodLabel: string; plannerLabel: string }) {
  return <Card className="flex h-[440px] min-w-0 flex-col">
    <CardHeader className="flex-row items-center justify-between space-y-0 px-4 pb-2 pt-4">
      <div><CardTitle className="text-base">Referral sources</CardTitle>
        <p className="mt-1 text-xs text-muted-foreground">Tally submissions · {periodLabel} · {plannerLabel}</p></div>
      <PreviewButton label="Export chart data"><Download size={14} /></PreviewButton>
    </CardHeader>
    <CardContent className="flex min-h-0 flex-1 flex-col pt-2">
      <div className="flex flex-1 flex-col justify-center gap-3 px-1 py-2">
        {referralRows.map(({ category, submissions, color }) => <div key={category} className="grid grid-cols-[minmax(120px,155px)_1fr_28px] items-center gap-2 text-[11px]">
          <span className="truncate text-muted-foreground" title={category}>{category}</span>
          <div className="h-3 rounded-sm bg-muted"><div className="h-full rounded-sm" style={{ width: `${submissions / 22 * 100}%`, backgroundColor: color }} /></div>
          <span className="text-right tabular-nums">{submissions}</span>
        </div>)}
      </div>
      <p className="mt-2 text-[11px] leading-4 text-muted-foreground">Rule-based grouping counts each submission once. Mixed answers are separated, uncategorized answers appear in the review list, and blanks are “Not specified”.</p>
    </CardContent>
  </Card>;
}

function DigestDetails({ periodLabel }: { periodLabel: string }) {
  return <Card className="h-[440px] min-w-0 overflow-hidden">
    <CardHeader className="pb-3"><CardTitle className="text-base">Recorded client-selected planner preference</CardTitle>
      <p className="text-xs text-muted-foreground">Recorded Tally form preferences—not planner assignments or total calendar bookings. Window: {periodLabel}.</p>
    </CardHeader>
    <CardContent><div className="overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[460px] text-sm">
      <thead className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground"><tr>
        <th className="px-3 py-2.5 font-semibold">Preference</th><th className="px-3 py-2.5 text-right">Leads</th><th className="px-3 py-2.5 text-right">Complete</th><th className="px-3 py-2.5 text-right">Partial</th><th className="px-3 py-2.5 text-right">Matched</th>
      </tr></thead><tbody>
        {[["Andrea", 24, 21, 3, 9], ["Jennifer", 21, 19, 2, 7], ["Vikki", 18, 16, 2, 6], ["Shay", 16, 15, 1, 5], ["No preference", 4, 0, 4, 0]].map(row =>
          <tr key={row[0]} className="border-b border-border last:border-0"><th className="px-3 py-2.5 text-left font-medium">{row[0]}</th>{row.slice(1).map((v, i) => <td key={i} className="px-3 py-2.5 text-right tabular-nums">{v}</td>)}</tr>)}
      </tbody></table></div></CardContent>
  </Card>;
}

function ReferralSourceReviewCard({ periodLabel, plannerLabel }: { periodLabel: string; plannerLabel: string }) {
  return <section aria-label="Referral answers to review">
    <Card className="overflow-hidden"><details className="group">
      <summary className="focus-ring flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
        <span><span className="block text-sm font-semibold">Referral answers to review</span><span className="mt-0.5 block text-xs text-muted-foreground">{periodLabel} · {plannerLabel}</span></span>
        <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">3 to review</span>
      </summary>
      <div className="border-t border-border p-4 text-sm text-muted-foreground">
        <p>These example uncategorized answers are shown for layout only. Saving category changes is disabled in this standalone preview.</p>
        <ul className="mt-3 space-y-2"><li className="rounded-lg bg-muted/40 p-3">“A colleague told me to reach out” <span className="float-right text-xs">Jun 18</span></li><li className="rounded-lg bg-muted/40 p-3">“Saw your interview online” <span className="float-right text-xs">Jun 16</span></li><li className="rounded-lg bg-muted/40 p-3">“Found you through a friend” <span className="float-right text-xs">Jun 13</span></li></ul>
      </div>
    </details></Card>
  </section>;
}

function ReferralSourceMatchTable({ periodLabel, plannerLabel }: { periodLabel: string; plannerLabel: string }) {
  const rows = referralRows.slice(0, 6).map((r, i) => ({ ...r, eligible: [18, 14, 12, 8, 6, 5][i], matched: [8, 6, 4, 3, 2, 1][i] }));
  return <Card className="min-w-0">
    <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 px-4 pb-2 pt-4"><div><CardTitle className="text-base">Verified meetings by referral source</CardTitle>
      <p className="mt-1 text-xs text-muted-foreground">Submission cohort · forms submitted in {periodLabel} · {plannerLabel} · not counted by appointment date</p></div>
      <PreviewButton label="Export matching data"><Download size={14} /></PreviewButton>
    </CardHeader>
    <CardContent className="pt-2"><div className="overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[600px] text-sm">
      <thead className="bg-muted/40 text-left text-xs text-muted-foreground"><tr><th className="px-3 py-2.5">Referral source</th><th className="px-3 py-2.5 text-right">Eligible completed submissions</th><th className="px-3 py-2.5 text-right">Verified matches</th><th className="px-3 py-2.5 text-right">Observed match rate</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.category} className="border-t border-border"><th className="px-3 py-2.5 text-left font-medium">{r.category}</th><td className="px-3 py-2.5 text-right tabular-nums">{r.eligible}</td><td className="px-3 py-2.5 text-right tabular-nums">{r.matched}</td><td className="px-3 py-2.5 text-right tabular-nums">{(r.matched / r.eligible * 100).toFixed(1)}%</td></tr>)}</tbody>
    </table></div><p className="mt-3 text-xs text-muted-foreground">Small samples are descriptive, not reliable comparisons. A verified match confirms association, not causation.</p></CardContent>
  </Card>;
}

function AdHocTrackerCard({ periodLabel, plannerLabel }: { periodLabel: string; plannerLabel: string }) {
  const values = [["Requests", "14", "All planners · includes partials · 11 completed"], ["Verified matches", "5", "Meeting host: " + plannerLabel + " · 9 eligible"], ["No verified match", "6", "All planners · not proof of no booking"], ["Ad hoc calendar bookings", "7", "Confirmed ad hoc meetings by appointment date and actual host"]];
  return <section aria-labelledby="adhoc-heading" className="rounded-2xl border border-border bg-card p-4 sm:p-5">
    <div><p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">Ad hoc tracker</p><h2 id="adhoc-heading" className="mt-1.5 text-lg font-bold">Ad hoc advice requests</h2>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">Ad hoc intent means the structured Relationship answer “I just have a couple of questions that I’m seeking advice on.” {periodLabel} · Meetings: {plannerLabel}</p></div>
    <dl className="mt-4 grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">{values.map(([label, value, hint]) => <div key={label} className={`rounded-xl border p-3.5 ${label === "Verified matches" ? "border-primary/40 bg-primary/[0.05]" : "border-border bg-background/60"}`}><dt className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">{label}</dt><dd className="mt-1.5 text-2xl font-bold tabular-nums">{value}</dd><p className="mt-1 text-xs leading-5 text-muted-foreground">{hint}</p></div>)}</dl>
    <p className="mt-3 text-xs leading-5 text-muted-foreground">Matches are unique-email completed submissions with a confirmed later ad hoc meeting. This is not a conversion rate for all leads.</p>
  </section>;
}

function PlannerBarChart() {
  return <Card className="flex h-[400px] flex-col"><CardHeader className="flex-row items-center justify-between space-y-0 px-4 pt-4 pb-2"><CardTitle className="text-base">Planner Selection, Assignment &amp; Calendar</CardTitle><PreviewButton label="Export planner data"><Download size={14} /></PreviewButton></CardHeader>
    <CardContent className="flex-1 pt-4"><div className="flex h-full flex-col justify-center gap-5">{plannerRows.map(r => <div key={r.planner} className="grid grid-cols-[76px_1fr] items-center gap-3 text-xs"><span>{r.planner}</span><div className="space-y-1.5">{[[r.preferred, "#795EFF"], [r.assigned, "#0079F2"], [r.bookings, "#009118"]].map(([n, color], i) => <div key={i} className="h-2.5 rounded-sm bg-muted"><div className="h-full rounded-sm" style={{ width: `${Number(n) / 24 * 100}%`, backgroundColor: String(color) }} /></div>)}</div></div>)}
      <div className="flex flex-wrap gap-4 pl-[89px] text-[11px] text-muted-foreground"><span>■ Client-selected forms</span><span>■ Assigned</span><span>■ Recognized bookings</span></div></div></CardContent></Card>;
}

function TrendSection({ plannerLabel }: { plannerLabel: string }) {
  const [trendInterval, setTrendInterval] = useState<TrendInterval>("month");
  const trends = [
    { label: "Aug", values: [12, 10, 8, 6, 4] }, { label: "Sep", values: [17, 13, 11, 8, 5] },
    { label: "Oct", values: [20, 16, 13, 9, 6] }, { label: "Nov", values: [22, 17, 14, 9, 7] },
  ];
  return <section className="space-y-3 rounded-2xl border border-border bg-muted/30 p-3 sm:p-4">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-bold tracking-tight">Trends across verified history</h2><p className="text-xs text-muted-foreground">Since Aug 1, 2026 · {plannerLabel} · not affected by the reporting window above</p></div>
      <div className="flex rounded-lg border border-border bg-card p-0.5" role="group" aria-label="Trend interval">{(["month", "quarter", "year"] as const).map(i => <button key={i} type="button" aria-pressed={trendInterval === i} onClick={() => setTrendInterval(i)} className={`focus-ring min-h-9 rounded-md px-3 text-xs font-semibold capitalize ${trendInterval === i ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>{i === "month" ? "Monthly" : i === "quarter" ? "Quarterly" : "Annually"}</button>)}</div>
    </div>
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <Card className="h-[370px]"><CardHeader><CardTitle className="text-base">Recognized calendar bookings</CardTitle><p className="text-xs text-muted-foreground">Confirmed meetings by appointment date · {trendInterval} view</p></CardHeader><CardContent className="flex h-[245px] items-end justify-around gap-4 border-b border-border px-5">{[22, 28, 34, 39].map((n, i) => <div key={n} className="flex h-full flex-1 flex-col items-center justify-end gap-2"><div className="w-full max-w-12 rounded-t bg-[#0079F2]" style={{ height: `${n * 5}px` }} /><span className="text-xs text-muted-foreground">{trends[i].label}</span></div>)}</CardContent></Card>
      <Card className="h-[370px]"><CardHeader><CardTitle className="text-base">Referral source trends</CardTitle><p className="text-xs text-muted-foreground">Tally submissions by source · {trendInterval} view</p></CardHeader><CardContent><div className="flex h-[245px] items-end justify-around gap-4 border-b border-border px-4">{trends.map(t => <div key={t.label} className="flex h-full flex-1 items-end justify-center gap-0.5">{t.values.map((v, i) => <div key={i} className="w-3 rounded-t-sm" style={{ height: `${v * 5}px`, backgroundColor: referralRows[i].color }} />)}</div>)}</div><div className="mt-2 flex justify-around text-xs text-muted-foreground">{trends.map(t => <span key={t.label}>{t.label}</span>)}</div></CardContent></Card>
    </div>
  </section>;
}

function PlannersTable() {
  return <Card><CardHeader className="px-5 pt-5 pb-3"><CardTitle className="text-base">Planner assignments &amp; bookings</CardTitle><p className="text-xs text-muted-foreground">Intake assignment first; client preference used when unassigned. Calendar bookings attributed to actual host.</p></CardHeader><CardContent><div className="overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[600px] text-sm"><thead className="bg-muted/40 text-left text-xs text-muted-foreground"><tr>{["Planner", "Client-selected", "Assigned", "Recognized bookings", "Completed submissions"].map(x => <th key={x} className="px-3 py-2.5">{x}</th>)}</tr></thead><tbody>{plannerRows.map(r => <tr key={r.planner} className="border-t border-border"><th className="px-3 py-2.5 text-left">{r.planner}</th><td className="px-3 py-2.5">{r.preferred}</td><td className="px-3 py-2.5">{r.assigned}</td><td className="px-3 py-2.5">{r.bookings}</td><td className="px-3 py-2.5">{[21, 19, 16, 15][planners.indexOf(r.planner as typeof planners[number])]}</td></tr>)}</tbody></table></div></CardContent></Card>;
}

function HistoricalDigest() {
  return <details className="rounded-xl border border-border bg-card"><summary className="cursor-pointer p-4 text-sm font-medium">Historical reference · Sep 7–14, 2026 · not used for live metrics</summary><div className="grid grid-cols-1 gap-3 px-4 pb-4 sm:grid-cols-3">{[["Completed submissions", "64"], ["Recognized bookings", "31"], ["Verified matches", "22"]].map(([k, v]) => <div key={k} className="rounded-lg border border-border bg-muted/20 p-4"><p className="text-xs text-muted-foreground">{k}</p><p className="mt-1 text-2xl font-bold text-primary">{v}</p></div>)}</div></details>;
}

function DashSection({ id, title, description, children }: { id: string; title: string; description: string; children: React.ReactNode }) {
  return <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-4 space-y-3 sm:space-y-4">
    <div className="border-b border-border pb-2"><h2 id={`${id}-heading`} className="text-lg font-bold tracking-tight">{title}</h2><p className="text-xs text-muted-foreground">{description}</p></div>
    {children}
  </section>;
}
const SECTIONS = [["overview", "Overview"], ["referrals", "Referral sources"], ["planners", "Planners"], ["adhoc", "Ad hoc requests"], ["trends", "Trends"], ["reference", "Historical reference"]];

export function Organized() {
  const [plannerFilter, setPlannerFilter] = useState("all");
  const [reportingRange, setReportingRange] = useState<Range>("week");
  const [period, setPeriod] = useState("Jun 15–21, 2026");
  const plannerLabel = plannerFilter === "all" ? "all planners" : plannerFilter;
  const periodLabel = period || "Jun 15–21, 2026";
  return <div className="prospect-dashboard-reorganization min-h-screen bg-background px-4 py-5 text-foreground transition-colors duration-200 sm:px-6 sm:py-8">
    <div className="mx-auto max-w-[1400px] space-y-5 sm:space-y-6">
      <header className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
        <div className="min-w-0"><h1 className="text-[26px] font-bold tracking-tight sm:text-[32px]">Prospect Tracking</h1>
          <div className="mt-3 flex min-w-0 flex-wrap items-center gap-1.5"><span className="shrink-0 text-xs text-muted-foreground">Sources</span>{sources.map(source => <span key={source} className="max-w-full truncate rounded-md px-2 py-1 text-[11px] font-semibold" style={{ maxWidth: "20ch", backgroundColor: "rgb(229, 231, 235)", color: "rgb(75, 85, 99)" }}>{source}</span>)}</div>
          <details className="mt-3 max-w-3xl rounded-lg border border-border bg-card/60"><summary className="focus-ring flex min-h-10 cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 rounded-lg px-3 py-2 text-xs text-muted-foreground"><span className="h-2 w-2 rounded-full bg-emerald-500" /><span className="font-semibold text-foreground">Source status</span><span>Live sources checked</span><span className="sm:ml-auto">Refreshed 9:42 am on Jun 21</span></summary><div className="space-y-2 border-t border-border px-3 py-3 text-xs leading-relaxed text-muted-foreground"><p>Tally API and Slack #tally source data verified for this preview fixture.</p><p>Submission and follow-up details are illustrative only.</p><p>Google Calendar coverage checked Jun 21 at 9:30 AM Toronto time.</p></div></details>
        </div>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 print:hidden lg:justify-end"><div className="flex items-center gap-2">
          <button type="button" className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold shadow-sm"><ClipboardList size={15} />Tally submissions<ArrowRight size={14} /></button>
          <button type="button" aria-label="Sign out (preview only)" title="Authentication is not available in this preview" className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-medium text-muted-foreground hover:bg-muted"><LogOut size={15} /><span className="sr-only sm:not-sr-only">Sign out</span></button>
        </div><div className="flex items-center gap-2"><PreviewButton label="Refresh data"><RefreshCw size={14} /></PreviewButton><PreviewButton label="Export as PDF"><Printer size={14} /></PreviewButton></div></div>
      </header>

      <p className="rounded-lg border border-dashed border-primary/50 bg-primary/5 px-3 py-2 text-xs font-semibold text-primary">Layout preview · sample data only · not live Modern Cents figures</p>
      <section aria-label="Report filters" className="rounded-2xl border border-border bg-card/70 p-3 shadow-sm sm:p-4"><div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:max-w-[820px]">
        <div><label htmlFor="filter-range" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Reporting window</label><select id="filter-range" value={reportingRange} onChange={e => { setReportingRange(e.target.value as Range); setPeriod(e.target.value === "week" ? "Jun 15–21, 2026" : e.target.value === "month" ? "June 2026" : e.target.value === "quarter" ? "Q2 2026" : "2026"); }} className="focus-ring min-h-11 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm shadow-sm"><option value="week">Weekly</option><option value="month">Monthly</option><option value="quarter">Quarterly</option><option value="year">Annually</option></select></div>
        <div><label htmlFor="filter-period" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Period</label><select id="filter-period" value={periodLabel} onChange={e => setPeriod(e.target.value)} className="focus-ring min-h-11 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm shadow-sm">{[periodLabel, "Jun 8–14, 2026", "Jun 1–7, 2026"].map(p => <option key={p}>{p}</option>)}</select></div>
        <div><label htmlFor="filter-planner" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Planner</label><select id="filter-planner" value={plannerFilter} onChange={e => setPlannerFilter(e.target.value)} className="focus-ring min-h-11 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm shadow-sm"><option value="all">All planners</option>{planners.map(p => <option key={p}>{p}</option>)}</select></div>
      </div><p className="mt-2 text-xs text-muted-foreground"><span className="font-semibold text-foreground">{periodLabel}</span> · verified coverage Jun 1–21, 2026</p>{plannerFilter !== "all" && <p className="mt-1 max-w-3xl text-xs text-muted-foreground">Showing {plannerFilter}: submissions count by intake assignment first, falling back to the client's recorded preference when unassigned. Bookings count by the actual calendar host.</p>}</section>

      <nav aria-label="Dashboard sections" className="-mx-1 overflow-x-auto"><ul className="flex min-w-max gap-1 px-1 text-xs font-semibold">{SECTIONS.map(([id, label]) => <li key={id}><a href={`#${id}`} className="focus-ring inline-flex min-h-9 items-center rounded-full border border-border bg-card px-3 text-muted-foreground hover:bg-muted hover:text-foreground">{label}</a></li>)}</ul></nav>
      <DashSection id="overview" title="Overview" description={`Headline counts for the selected window · ${plannerLabel}`}><KpiCards /></DashSection>
      <DashSection id="referrals" title="Referral sources" description="Where prospects heard about Modern Cents, and which sources led to verified meetings"><ReferralSourceChart periodLabel={periodLabel} plannerLabel={plannerLabel} /><ReferralSourceMatchTable periodLabel={periodLabel} plannerLabel={plannerLabel} /><ReferralSourceReviewCard periodLabel={periodLabel} plannerLabel={plannerLabel} /></DashSection>
      <DashSection id="planners" title="Planners" description="Client-selected preferences, intake assignments and recognized bookings by planner"><div className="grid grid-cols-1 gap-4 lg:grid-cols-2"><PlannerBarChart /><DigestDetails periodLabel={periodLabel} /></div><PlannersTable /></DashSection>
      <DashSection id="adhoc" title="Ad hoc requests" description="Advice-only requests, tracked separately from planning prospects"><AdHocTrackerCard periodLabel={periodLabel} plannerLabel={plannerLabel} /></DashSection>
      <div id="trends" className="scroll-mt-4"><TrendSection plannerLabel={plannerLabel} /></div>
      <div id="reference" className="scroll-mt-4"><HistoricalDigest /></div>
      <p className="text-center text-[11px] text-muted-foreground">Organized layout preview using sample data · figures and interactions are local fixtures only.</p>
    </div>
  </div>;
}

export default Organized;
