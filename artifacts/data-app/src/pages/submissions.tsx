import { useEffect, useState } from "react";
import { useClerk } from "@clerk/react";
import {
  getGetTallySubmissionQueryKey,
  getGetTallySubmissionsQueryKey,
  useGetTallySubmission,
  useGetTallySubmissions,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, ChevronLeft, ClipboardList, FileCheck2, LockKeyhole, LogOut, RotateCw } from "lucide-react";
import { Link } from "wouter";
import { BookingReminders } from "@/components/booking-reminders/booking-reminders";

function wordCountLabel(total: number) {
  return `${total} ${total === 1 ? "submission" : "submissions"}`;
}

function formatSubmittedDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "America/Toronto",
  }).format(date);
}

function formatCheckedDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Toronto",
  }).format(date);
}

function getRequestedSubmissionId() {
  if (typeof window === "undefined") return null;
  const id = new URLSearchParams(window.location.search).get("submission");
  return id && id.length <= 100 && !/[\u0000-\u001f\u007f]/.test(id) ? id : null;
}

function setRequestedSubmissionId(id: string | null) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("submission", id);
  else url.searchParams.delete("submission");
  window.history.replaceState(
    window.history.state,
    "",
    `${url.pathname}${url.search}${url.hash}`,
  );
}

function bookingStatusLabel(status: string) {
  switch (status) {
    case "verified_booked": return "Meeting matched";
    case "no_verified_match": return "No verified match";
    case "not_verifiable": return "Not verifiable";
    case "calendar_unavailable": return "Calendar unavailable";
    case "partial_submission": return "Partial submission";
    default: return "Status unavailable";
  }
}

function bookingStatusClass(status: string) {
  switch (status) {
    case "verified_booked": return "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
    case "no_verified_match": return "bg-muted text-muted-foreground";
    case "not_verifiable":
    case "calendar_unavailable": return "bg-amber-500/10 text-amber-800 dark:text-amber-300";
    default: return "bg-accent text-accent-foreground";
  }
}

function consultationLabel(type: string) {
  switch (type) {
    case "ad_hoc": return "Ad hoc";
    case "complimentary": return "Complimentary";
    default: return "Unspecified type";
  }
}

function bookingTypeNote(type: string) {
  return type === "ad_hoc"
    ? "Ad hoc request: Relationship answer “I just have a couple of questions that I’m seeking advice on.” Status refers to a confirmed ad hoc meeting matched by the client email. A missing match is not proof that no meeting exists."
    : type === "complimentary"
      ? "Status refers to a confirmed complimentary-consultation event matched by the client email. A missing match is not proof that no meeting exists."
      : "Consultation type could not be determined from the Relationship answer. A missing match is not proof that no meeting exists.";
}

function formatMeetingDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-CA", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Toronto",
  }).format(date);
}

export default function Submissions() {
  const { signOut } = useClerk();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(getRequestedSubmissionId);
  const params = { status: "all" as const, page };
  const requestId = selectedId ? encodeURIComponent(selectedId) : "";
  const listQuery = useGetTallySubmissions(params, {
    query: { queryKey: getGetTallySubmissionsQueryKey(params), retry: false },
  });
  const detailQuery = useGetTallySubmission(requestId, {
    query: {
      enabled: Boolean(selectedId),
      queryKey: getGetTallySubmissionQueryKey(requestId),
      retry: false,
    },
  });

  useEffect(() => {
    if (!selectedId) return;
    return () => {
      queryClient.removeQueries({ queryKey: getGetTallySubmissionQueryKey(encodeURIComponent(selectedId)), exact: true });
    };
  }, [selectedId, queryClient]);

  const closeDetail = () => {
    if (selectedId) queryClient.removeQueries({ queryKey: getGetTallySubmissionQueryKey(encodeURIComponent(selectedId)), exact: true });
    setSelectedId(null);
    setRequestedSubmissionId(null);
  };

  const records = listQuery.data?.records ?? [];
  const total = listQuery.data?.total ?? 0;
  const pageSize = listQuery.data?.pageSize ?? 20;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <main className="min-h-[100dvh] bg-background px-4 py-5 sm:px-7 sm:py-8 lg:px-10">
      <div className="page-enter mx-auto max-w-6xl">
        <SiteHeader signedIn onSignOut={() => signOut({ redirectUrl: "/" })} />
        <section className="mt-10" aria-labelledby="submissions-heading">
          <div className="flex flex-col justify-between gap-5 border-b border-border pb-7 sm:flex-row sm:items-end">
            <div>
              <div className="flex items-center gap-2 text-primary">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10">
                  <ClipboardList size={16} aria-hidden="true" />
                </span>
                <p className="text-xs font-bold uppercase tracking-[0.17em]">Private team view</p>
              </div>
              <h1 id="submissions-heading" className="mt-4 text-3xl font-bold tracking-tight sm:text-[38px]">Tally submissions</h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
                Open a record to view its answers. Booking status is specific to each record’s consultation type (ad hoc or complimentary). Calendar matches require a unique client email; no verified match does not confirm that no meeting was booked.
              </p>
              {listQuery.data && (
                <p className="mt-2 text-xs text-muted-foreground" data-testid="text-submission-coverage">
                  Showing submissions since {formatSubmittedDate(listQuery.data.coverageStart)}. Last checked {formatCheckedDate(listQuery.data.verifiedAt)} Toronto time.
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground" data-testid="text-submission-total">
                {listQuery.isLoading ? "Loading records" : wordCountLabel(total)}
              </div>
              <button
                type="button"
                onClick={() => void listQuery.refetch()}
                disabled={listQuery.isFetching}
                className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold hover:bg-muted disabled:cursor-wait disabled:opacity-60"
                data-testid="button-refresh-submissions"
              >
                <RotateCw size={15} aria-hidden="true" className={listQuery.isFetching ? "animate-spin" : ""} />
                Refresh
              </button>
            </div>
          </div>

          {listQuery.isLoading ? (
            <div className="mt-6 space-y-3" aria-label="Loading submissions" aria-busy="true">
              {[0, 1, 2, 3, 4].map((item) => <div key={item} className="h-[74px] animate-pulse rounded-xl border border-border bg-card" />)}
            </div>
          ) : listQuery.isError ? (
            <div role="alert" className="mt-6 rounded-xl border border-destructive/30 bg-destructive/5 p-6">
              <h2 className="font-semibold">Submissions could not be loaded</h2>
              <p className="mt-1 text-sm text-muted-foreground">Your access or the source may be temporarily unavailable. No response details were loaded.</p>
              <button type="button" onClick={() => void listQuery.refetch()} className="focus-ring mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" data-testid="button-retry-submissions">
                <RotateCw size={15} aria-hidden="true" /> Try again
              </button>
            </div>
          ) : total === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-border bg-card/70 px-6 py-16 text-center" data-testid="status-submissions-empty">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
                <FileCheck2 size={21} aria-hidden="true" />
              </span>
              <h2 className="mt-5 text-lg font-semibold">No submissions yet</h2>
              <p className="mt-2 text-sm text-muted-foreground">New Tally records will appear here once they arrive.</p>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.7fr)]">
              <div>
                <div className="hidden grid-cols-[0.95fr_0.7fr_1.15fr_1fr_1fr_24px] gap-3 px-4 pb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground sm:grid">
                  <span>Submitted</span><span>Status</span><span>Meeting</span><span>Client preference</span><span>Assigned planner</span><span />
                </div>
                <div className="space-y-2" aria-label="Tally submissions list" data-testid="list-submissions">
                  {records.map((record) => {
                    const active = selectedId === record.id;
                    return (
                      <button
                        key={record.id}
                        type="button"
                        aria-expanded={active}
                        aria-controls={active ? "submission-detail" : undefined}
                        onClick={() => {
                          if (active) closeDetail();
                          else {
                            setSelectedId(record.id);
                            setRequestedSubmissionId(record.id);
                          }
                        }}
                        className={`focus-ring grid w-full grid-cols-1 gap-2 rounded-xl border px-4 py-3.5 text-left transition-colors sm:grid-cols-[0.95fr_0.7fr_1.15fr_1fr_1fr_24px] sm:items-center sm:gap-3 ${active ? "border-primary/55 bg-primary/[0.045]" : "border-border bg-card hover:border-primary/40 hover:bg-card"}`}
                        data-testid={`button-open-submission-${record.id}`}
                      >
                        <span className="flex items-center justify-between gap-2 sm:block">
                          <span className="block text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground sm:hidden">Submitted</span>
                          <span className="text-sm font-semibold tabular-nums" data-testid={`text-submitted-date-${record.id}`}>{formatSubmittedDate(record.submittedAt)}</span>
                        </span>
                        <span className="flex items-center justify-between gap-2 sm:block">
                          <span className="block text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground sm:hidden">Status</span>
                          <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${record.completed ? "bg-primary/10 text-primary" : "bg-accent text-accent-foreground"}`} data-testid={`status-submission-${record.id}`}>
                            {record.completed ? "Completed" : "Partial"}
                          </span>
                        </span>
                        <span className="flex min-w-0 items-center justify-between gap-2 sm:block">
                          <span className="block shrink-0 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground sm:hidden">Meeting</span>
                          <span className="min-w-0 text-right sm:text-left">
                            <span className="mb-1 block text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground" data-testid={`text-consultation-type-${record.id}`}>{consultationLabel(record.consultationType)}</span>
                            <span className={`inline-flex max-w-full items-center rounded-full px-2.5 py-1 text-xs font-semibold ${bookingStatusClass(record.bookingStatus)}`} data-testid={`status-booking-${record.id}`}>
                              <span className="sr-only">{consultationLabel(record.consultationType)} booking: </span>{bookingStatusLabel(record.bookingStatus)}
                            </span>
                            {record.meetingAt && (
                              <span className="mt-1 block text-xs text-muted-foreground" data-testid={`text-booking-date-${record.id}`}>
                                {formatMeetingDate(record.meetingAt)}
                                {record.meetingPlanner ? ` · ${record.meetingPlanner}` : ""}
                              </span>
                            )}
                          </span>
                        </span>
                        <span className="flex items-center justify-between gap-2 sm:block">
                          <span className="block text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground sm:hidden">Client preference</span>
                          <span className="max-w-full truncate text-sm text-foreground" title={record.consultationType === "ad_hoc" ? "No intake planner required" : record.preference} data-testid={`text-preference-${record.id}`}>{record.consultationType === "ad_hoc" ? "Not required" : record.preference || "Not specified"}</span>
                        </span>
                        <span className="flex items-center justify-between gap-2 sm:block">
                          <span className="block text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground sm:hidden">Assigned planner</span>
                          <span className="max-w-full truncate text-sm text-muted-foreground" title={record.consultationType === "ad_hoc" ? "No intake planner required" : record.assignment} data-testid={`text-assignment-${record.id}`}>{record.consultationType === "ad_hoc" ? "Not required" : record.assignment || "Unassigned"}</span>
                        </span>
                        <span className="hidden justify-end text-muted-foreground sm:flex">
                          <ArrowRight size={16} aria-hidden="true" className={active ? "rotate-90 text-primary" : ""} />
                        </span>
                      </button>
                    );
                  })}
                </div>
                <nav className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3" aria-label="Submission pages">
                  <p className="text-sm text-muted-foreground" data-testid="text-page-range">
                    {total ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total}` : "0 records"}
                  </p>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => { setPage((value) => Math.max(1, value - 1)); closeDetail(); }} disabled={page <= 1 || listQuery.isFetching} className="focus-ring inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-border hover:bg-muted disabled:opacity-40" aria-label="Previous page" data-testid="button-previous-page">
                      <ChevronLeft size={17} aria-hidden="true" />
                    </button>
                    <span className="min-w-14 text-center text-sm font-semibold tabular-nums" data-testid="text-current-page">{page} / {pages}</span>
                    <button type="button" onClick={() => { setPage((value) => Math.min(pages, value + 1)); closeDetail(); }} disabled={page >= pages || listQuery.isFetching} className="focus-ring inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-border hover:bg-muted disabled:opacity-40" aria-label="Next page" data-testid="button-next-page">
                      <ArrowRight size={16} aria-hidden="true" />
                    </button>
                  </div>
                </nav>
              </div>

              <aside id="submission-detail" className="min-h-[250px] rounded-2xl border border-border bg-card p-5 sm:p-6" aria-live="polite" aria-label="Selected submission details">
                {!selectedId ? (
                  <div className="flex h-full min-h-[210px] flex-col items-center justify-center text-center">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
                      <FileCheck2 size={19} aria-hidden="true" />
                    </span>
                    <h2 className="mt-4 text-base font-semibold">Choose a submission</h2>
                    <p className="mt-1.5 max-w-[260px] text-sm leading-5 text-muted-foreground">Open a row to load that record’s answers securely.</p>
                  </div>
                ) : detailQuery.isLoading ? (
                  <div aria-busy="true" data-testid="status-detail-loading">
                    <div className="h-5 w-40 animate-pulse rounded bg-muted" />
                    <div className="mt-3 h-4 w-28 animate-pulse rounded bg-muted" />
                    <div className="mt-8 space-y-4">{[0, 1, 2].map((item) => <div key={item} className="h-16 animate-pulse rounded-lg bg-muted" />)}</div>
                    <p className="sr-only">Loading response details</p>
                  </div>
                ) : detailQuery.isError ? (
                  <div role="alert">
                    <h2 className="text-lg font-semibold">Response unavailable</h2>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">This response could not be retrieved. Try reopening the record.</p>
                    <button type="button" onClick={() => void detailQuery.refetch()} className="focus-ring mt-4 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground" data-testid="button-retry-detail">Retry details</button>
                  </div>
                ) : detailQuery.data ? (
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">Opened response</p>
                        <h2 className="mt-2 text-xl font-bold tracking-tight" data-testid={`text-detail-title-${detailQuery.data.id}`}>{formatSubmittedDate(detailQuery.data.submittedAt)}</h2>
                        <p className="mt-1 text-sm text-muted-foreground">{detailQuery.data.completed ? "Completed submission" : "Partial submission"}</p>
                      </div>
                      <button type="button" onClick={closeDetail} className="focus-ring inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-border hover:bg-muted" aria-label="Close response details" data-testid="button-close-detail">
                        <ChevronLeft size={17} aria-hidden="true" />
                      </button>
                    </div>
                    {detailQuery.data.consultationType !== "ad_hoc" && <div className="mt-5 grid grid-cols-1 gap-3 border-y border-border py-4 text-sm sm:grid-cols-2">
                      <div><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Client preference</p><p className="mt-1 font-medium">{detailQuery.data.preference || "Not specified"}</p></div>
                      <div><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Assigned planner</p><p className="mt-1 font-medium">{detailQuery.data.assignment || "Unassigned"}</p></div>
                    </div>}
                    <section className="mt-4 rounded-xl border border-border bg-background/70 p-4" aria-label="Calendar booking match">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground" data-testid={`detail-consultation-type-${detailQuery.data.id}`}>{consultationLabel(detailQuery.data.consultationType)} meeting booking</p>
                      <p className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${bookingStatusClass(detailQuery.data.bookingStatus)}`} data-testid={`detail-booking-status-${detailQuery.data.id}`}>
                        {bookingStatusLabel(detailQuery.data.bookingStatus)}
                      </p>
                      {detailQuery.data.meetingAt && (
                        <p className="mt-2 text-sm font-medium" data-testid={`detail-booking-date-${detailQuery.data.id}`}>
                          {formatMeetingDate(detailQuery.data.meetingAt)}
                          {detailQuery.data.meetingPlanner ? ` · ${detailQuery.data.meetingPlanner}` : ""}
                        </p>
                      )}
                      <p className="mt-2 text-xs leading-5 text-muted-foreground">
                        {bookingTypeNote(detailQuery.data.consultationType)}
                      </p>
                    </section>
                    {detailQuery.data.answers.length ? (
                      <dl className="mt-5 space-y-4" data-testid={`list-response-answers-${detailQuery.data.id}`}>
                        {detailQuery.data.answers.map((item, index) => (
                          <div key={`${item.question}-${index}`} className="border-b border-border/70 pb-4 last:border-0">
                            <dt className="text-xs font-bold uppercase tracking-[0.08em] text-muted-foreground" data-testid={`text-answer-question-${detailQuery.data?.id}-${index}`}>{item.question}</dt>
                            <dd className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-6 text-foreground" data-testid={`text-answer-value-${detailQuery.data?.id}-${index}`}>{item.answer || "No response provided"}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : (
                      <p className="mt-6 rounded-lg bg-muted/70 p-4 text-sm text-muted-foreground" data-testid="status-no-answers">No answer fields were included for this submission.</p>
                    )}
                    <p className="mt-5 flex items-start gap-2 text-xs leading-5 text-muted-foreground">
                      <LockKeyhole size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                      Answers are shown only for the record you opened and are not stored in browser storage.
                    </p>
                  </div>
                ) : null}
              </aside>
            </div>
          )}
        </section>
        <BookingReminders
          onOpenSubmission={(id) => {
            setSelectedId(id);
            setRequestedSubmissionId(id);
            requestAnimationFrame(() => document.getElementById("submission-detail")?.scrollIntoView({ behavior: "smooth", block: "start" }));
          }}
        />
      </div>
    </main>
  );
}

function SiteHeader({ signedIn, onSignOut }: { signedIn: boolean; onSignOut?: () => void }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
      <Link href="/" className="focus-ring inline-flex items-center gap-3 rounded-md" data-testid="link-brand-dashboard">
        <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="" className="h-9 w-9" />
        <span>
          <span className="block text-sm font-bold tracking-tight">Modern Cents</span>
          <span className="block text-[11px] font-medium text-muted-foreground">Prospect Tracking</span>
        </span>
      </Link>
      <nav className="flex items-center gap-2" aria-label="Account navigation">
        <Link href="/" className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground" data-testid="link-return-dashboard">
          <ArrowLeft size={15} aria-hidden="true" /> Dashboard
        </Link>
        {signedIn ? (
          <button type="button" onClick={onSignOut} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold hover:bg-muted" data-testid="button-sign-out">
            <LogOut size={15} aria-hidden="true" /> Sign out
          </button>
        ) : null}
      </nav>
    </header>
  );
}
