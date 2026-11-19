import { useEffect, useRef, useState } from "react";
import {
  getGetBookingReminderQueryKey,
  getGetBookingRemindersQueryKey,
  useGetBookingReminder,
  useGetBookingReminders,
  usePrepareBookingReminders,
  useReconcileBookingReminder,
  useReviewBookingReminder,
  useSendBookingReminder,
  useUpdateBookingReminder,
} from "@workspace/api-client-react";
import type { BookingReminder, GetBookingRemindersStatus } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, ArrowRight, ChevronLeft, FileSearch, Inbox, LockKeyhole, MailCheck, RotateCw, Send, ShieldCheck, Undo2, X,
} from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type Filter = GetBookingRemindersStatus;
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "draft", label: "Drafts" },
  { value: "sent", label: "Sent" },
  { value: "uncertain", label: "Uncertain" },
  { value: "blocked", label: "Blocked" },
  { value: "dismissed", label: "Dismissed" },
];

const STATUS_META: Record<string, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-primary/10 text-primary" },
  sending: { label: "Sending", cls: "bg-amber-500/10 text-amber-800 dark:text-amber-300" },
  sent: { label: "Sent", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  dismissed: { label: "Dismissed", cls: "bg-muted text-muted-foreground" },
  uncertain: { label: "Uncertain", cls: "bg-amber-500/15 text-amber-900 dark:text-amber-200" },
  blocked: { label: "Blocked", cls: "bg-destructive/10 text-destructive" },
};

function StatusPill({ status, testId }: { status: string; testId?: string }) {
  const meta = STATUS_META[status] ?? { label: status, cls: "bg-muted text-muted-foreground" };
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${meta.cls}`} data-testid={testId}>{meta.label}</span>;
}

function fmt(value: string | null | undefined, withTime = false) {
  if (!value) return "";
  const date = new Date(value.length === 10 ? `${value}T12:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "short", day: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
    timeZone: "America/Toronto",
  }).format(date);
}

function errInfo(error: unknown): { status: number | null; message: string } {
  const e = error as { status?: number; data?: { error?: string } | null; message?: string } | null;
  const status = typeof e?.status === "number" ? e.status : null;
  const message = e?.data && typeof e.data.error === "string" ? e.data.error : e?.message || "Request failed.";
  return { status, message };
}

const SUBMISSION_PREFIXES = ["/api/tally/summary", "/api/tally/submissions"];

function useInvalidateAll() {
  const qc = useQueryClient();
  return (id?: string) => {
    void qc.invalidateQueries({ queryKey: getGetBookingRemindersQueryKey() });
    if (id) void qc.invalidateQueries({ queryKey: getGetBookingReminderQueryKey(encodeURIComponent(id)) });
    void qc.invalidateQueries({
      predicate: (q) => typeof q.queryKey[0] === "string" && SUBMISSION_PREFIXES.some((p) => (q.queryKey[0] as string).startsWith(p)),
    });
  };
}

export function BookingReminders({ onOpenSubmission }: { onOpenSubmission: (submissionId: string) => void }) {
  const qc = useQueryClient();
  const invalidate = useInvalidateAll();
  const [status, setStatus] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const params = { page, status };
  const list = useGetBookingReminders(params, {
    query: { queryKey: getGetBookingRemindersQueryKey(params), refetchInterval: 60_000, retry: false },
  });
  const prepare = usePrepareBookingReminders();

  const close = () => {
    if (openId) qc.removeQueries({ queryKey: getGetBookingReminderQueryKey(encodeURIComponent(openId)), exact: true });
    setOpenId(null);
  };

  const data = list.data;
  const total = data?.total ?? 0;
  const pageSize = data?.pageSize ?? 20;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  const runPrepare = () => {
    prepare.mutate(undefined, {
      onSuccess: (res) => { setAnnounce(`Eligibility refreshed. ${res.prepared} new ${res.prepared === 1 ? "draft" : "drafts"} prepared. Nothing was sent.`); invalidate(); },
      onError: (e) => setAnnounce(`Refresh failed: ${errInfo(e).message}`),
    });
  };

  return (
    <section className="mt-10 rounded-2xl border border-border bg-card/60 p-4 sm:p-6" aria-labelledby="reminders-heading" data-testid="section-booking-reminders">
      <p className="sr-only" role="status" aria-live="polite" data-testid="status-reminder-announce">{announce}</p>
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <div className="flex items-center gap-2 text-primary">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10"><MailCheck size={16} aria-hidden="true" /></span>
            <p className="text-xs font-bold uppercase tracking-[0.17em]">EA-approved follow-up</p>
          </div>
          <h2 id="reminders-heading" className="mt-3 text-2xl font-bold tracking-tight">Follow-up drafts</h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted-foreground">
            Booking reminders are for completed submissions without a verified complimentary-consultation match. Partial-form follow-ups ask whether they would like help finding a planner. Drafts are prepared after 24 hours; nothing is emailed until the EA or Andrea reviews and confirms the exact message.
          </p>
          {data && (
            <p className="mt-1.5 text-xs text-muted-foreground" data-testid="text-reminder-scope">
              Scope from {fmt(data.scopeStart)} plus new leads.{" "}
              {data.lastPreparedAt ? `Last prepared ${fmt(data.lastPreparedAt, true)} Toronto time.` : "Not prepared yet."}
            </p>
          )}
        </div>
        <button type="button" onClick={runPrepare} disabled={prepare.isPending}
          className="focus-ring inline-flex min-h-10 items-center gap-2 self-start rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold hover:bg-muted disabled:cursor-wait disabled:opacity-60 md:self-auto"
          data-testid="button-prepare-reminders">
          <RotateCw size={15} aria-hidden="true" className={prepare.isPending ? "animate-spin" : ""} />
          {prepare.isPending ? "Checking eligibility" : "Refresh drafts"}
        </button>
      </div>

      {data?.preparationUnavailable && (
        <div role="alert" className="mt-4 flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm" data-testid="banner-preparation-unavailable">
          <AlertTriangle size={17} className="mt-0.5 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
          <p><span className="font-semibold">Sources unavailable.</span> Tally or calendar data could not be read, so eligibility was not refreshed. Counts below reflect stored drafts only and do not mean zero leads need follow-up.</p>
        </div>
      )}

      {data && (
        <dl className="mt-5 grid grid-cols-3 gap-2 sm:max-w-md">
          {[
            { k: "Pending drafts", v: data.draftCount, id: "draft" },
            { k: "Sent follow-ups", v: data.sentCount, id: "sent" },
            { k: "Uncertain", v: data.uncertainCount, id: "uncertain" },
          ].map((s) => (
            <div key={s.id} className="rounded-xl border border-border bg-background/70 px-3 py-2.5">
              <dt className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">{s.k}</dt>
              <dd className="mt-0.5 text-xl font-bold tabular-nums" data-testid={`text-reminder-count-${s.id}`}>{s.v}</dd>
            </div>
          ))}
        </dl>
      )}
      {data && <p className="mt-2 text-xs text-muted-foreground">Only sent reminders count as EA follow-ups. Pending drafts do not.</p>}

      <div className="mt-5 flex flex-wrap gap-1.5" role="group" aria-label="Filter reminders by status">
        {FILTERS.map((f) => (
          <button key={f.value} type="button" aria-pressed={status === f.value}
            onClick={() => { setStatus(f.value); setPage(1); close(); }}
            className={`focus-ring min-h-9 rounded-full border px-3 text-xs font-semibold transition-colors ${status === f.value ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted"}`}
            data-testid={`button-filter-reminders-${f.value}`}>{f.label}</button>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(340px,1fr)]">
        <div>
          {list.isLoading ? (
            <div className="space-y-2" aria-busy="true" aria-label="Loading reminders">
              {[0, 1, 2].map((i) => <div key={i} className="h-[58px] animate-pulse rounded-xl border border-border bg-card" />)}
            </div>
          ) : list.isError ? (
            <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-5">
              <h3 className="font-semibold">Reminders could not be loaded</h3>
              <p className="mt-1 text-sm text-muted-foreground">{errInfo(list.error).message}</p>
              <button type="button" onClick={() => void list.refetch()} className="focus-ring mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" data-testid="button-retry-reminders">
                <RotateCw size={15} aria-hidden="true" /> Try again
              </button>
            </div>
          ) : total === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-card/70 px-5 py-10 text-center" data-testid="status-reminders-empty">
              <Inbox size={20} className="mx-auto text-muted-foreground" aria-hidden="true" />
              <h3 className="mt-3 font-semibold">{status === "all" ? "No follow-ups in the queue" : `No ${FILTERS.find((f) => f.value === status)?.label.toLowerCase()} follow-ups`}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{data?.preparationUnavailable ? "Sources are unavailable, so eligibility may be incomplete." : ({
                all: "Eligible completed or partial submissions appear here after their 24-hour window.",
                draft: "Eligible completed or partial submissions appear here after their 24-hour window.",
                sent: "Sent follow-ups appear here only after approval and Gmail confirms sending.",
                uncertain: "Messages appear here when sending cannot be confirmed. They are never automatically retried.",
                blocked: "Drafts appear here when booking, identity, or planner details change.",
                dismissed: "Drafts dismissed by the team appear here.",
              })[status]}</p>
            </div>
          ) : (
            <>
              <ul className="space-y-2" aria-label="EA follow-up queue" data-testid="list-reminders">
                {(data?.records ?? []).map((r) => {
                  const active = openId === r.id;
                  return (
                    <li key={r.id}>
                      <button type="button" aria-expanded={active} aria-controls={active ? "reminder-detail" : undefined}
                        onClick={() => (active ? close() : setOpenId(r.id))}
                        className={`focus-ring grid w-full grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded-xl border px-4 py-3 text-left transition-colors sm:grid-cols-[110px_1fr_auto_16px] ${active ? "border-primary/55 bg-primary/[0.045]" : "border-border bg-card hover:border-primary/40"}`}
                        data-testid={`button-open-reminder-${r.id}`}>
                        <span className="text-sm font-semibold tabular-nums" data-testid={`text-reminder-date-${r.id}`}>{fmt(r.submittedAt)}</span>
                        <span className="order-3 col-span-2 flex min-w-0 items-center gap-2 truncate text-sm text-muted-foreground sm:order-none sm:col-span-1" data-testid={`text-reminder-planner-${r.id}`}>
                          <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-foreground">
                            {r.kind === "partial" ? "Partial submission" : "Booking reminder"}
                          </span>
                          <span className="truncate">{r.planner || "Unassigned"}</span>
                        </span>
                        <StatusPill status={r.status} testId={`status-reminder-${r.id}`} />
                        <ArrowRight size={15} aria-hidden="true" className={`hidden text-muted-foreground sm:block ${active ? "rotate-90 text-primary" : ""}`} />
                      </button>
                    </li>
                  );
                })}
              </ul>
              <nav className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-2.5" aria-label="Reminder pages">
                <p className="text-sm text-muted-foreground" data-testid="text-reminder-range">{`${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total}`}</p>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => { setPage((p) => Math.max(1, p - 1)); close(); }} disabled={page <= 1 || list.isFetching} className="focus-ring inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-border hover:bg-muted disabled:opacity-40" aria-label="Previous reminder page" data-testid="button-reminders-previous"><ChevronLeft size={17} aria-hidden="true" /></button>
                  <span className="min-w-12 text-center text-sm font-semibold tabular-nums" data-testid="text-reminder-page">{page} / {pages}</span>
                  <button type="button" onClick={() => { setPage((p) => Math.min(pages, p + 1)); close(); }} disabled={page >= pages || list.isFetching} className="focus-ring inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-border hover:bg-muted disabled:opacity-40" aria-label="Next reminder page" data-testid="button-reminders-next"><ArrowRight size={16} aria-hidden="true" /></button>
                </div>
              </nav>
            </>
          )}
        </div>

        <aside id="reminder-detail" className="min-h-[220px] rounded-2xl border border-border bg-card p-5" aria-label="Opened reminder">
          {openId ? (
            <ReminderDetail key={openId} id={openId} onClose={close} onAnnounce={setAnnounce} onOpenSubmission={onOpenSubmission} invalidate={invalidate} />
          ) : (
            <div className="flex h-full min-h-[180px] flex-col items-center justify-center text-center">
              <LockKeyhole size={19} className="text-muted-foreground" aria-hidden="true" />
              <h3 className="mt-3 text-base font-semibold">Open a reminder</h3>
              <p className="mt-1 max-w-[280px] text-sm text-muted-foreground">Recipient and message text load only when a reminder is opened.</p>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}

function ReminderDetail({ id, onClose, onAnnounce, onOpenSubmission, invalidate }: {
  id: string; onClose: () => void; onAnnounce: (m: string) => void; onOpenSubmission: (id: string) => void; invalidate: (id?: string) => void;
}) {
  const reqId = encodeURIComponent(id);
  const detail = useGetBookingReminder(reqId, { query: { enabled: Boolean(id), queryKey: getGetBookingReminderQueryKey(reqId), retry: false, gcTime: 0, refetchOnWindowFocus: false } });
  const update = useUpdateBookingReminder();
  const review = useReviewBookingReminder();
  const send = useSendBookingReminder();
  const reconcile = useReconcileBookingReminder();
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [notice, setNotice] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [approval, setApproval] = useState<BookingReminder | null>(null);
  const initFor = useRef<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const r = detail.data;
  useEffect(() => {
    if (!r) return;
    const key = `${r.id}:${r.updatedAt}`;
    if (initFor.current !== key) {
      initFor.current = key;
      setSubject(r.subject ?? "");
      setBody(r.body ?? "");
    }
  }, [r]);
  useEffect(() => { if (r) headingRef.current?.focus(); }, [r?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const busy = update.isPending || review.isPending || send.isPending || reconcile.isPending;

  const handleError = (e: unknown, action: string) => {
    const { status, message } = errInfo(e);
    const text = status === 409
      ? "This reminder changed since you opened it. The latest version has been loaded; review it before trying again."
      : `${action} failed: ${message}`;
    setNotice({ tone: "error", text });
    onAnnounce(text);
    if (status === 409) initFor.current = null;
    invalidate(id);
  };
  const ok = (text: string) => { setNotice({ tone: "info", text }); onAnnounce(text); invalidate(id); };

  if (detail.isLoading) {
    return (
      <div aria-busy="true" data-testid="status-reminder-loading">
        <div className="h-5 w-40 animate-pulse rounded bg-muted" />
        <div className="mt-4 space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-muted" />)}</div>
        <p className="sr-only">Loading reminder</p>
      </div>
    );
  }
  if (detail.isError || !r) {
    return (
      <div role="alert">
        <h3 className="text-lg font-semibold">Reminder unavailable</h3>
        <p className="mt-1 text-sm text-muted-foreground">{detail.error ? errInfo(detail.error).message : "This reminder could not be retrieved."}</p>
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={() => void detail.refetch()} className="focus-ring rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" data-testid="button-retry-reminder">Retry</button>
          <button type="button" onClick={onClose} className="focus-ring rounded-lg border border-border px-4 py-2 text-sm font-semibold" data-testid="button-close-reminder-error">Close</button>
        </div>
      </div>
    );
  }

  const isDraft = r.status === "draft";
  const contentRetained = r.subject !== null && r.body !== null;
  const dirty = isDraft && contentRetained && (subject !== (r.subject ?? "") || body !== (r.body ?? ""));
  const subjectInvalid = !subject.trim() || subject.length > 200 || /[\r\n]/.test(subject);
  const bodyInvalid = !body.trim() || body.length > 6000;
  const canSend = r.canApprove && isDraft && contentRetained && !dirty && Boolean(r.recipient) && !busy;

  const save = () => update.mutate({ id: reqId, data: { subject, body, updatedAt: r.updatedAt } }, {
    onSuccess: () => { initFor.current = null; ok("Draft saved. It has not been sent."); },
    onError: (e) => handleError(e, "Save"),
  });
  const doReview = (action: "dismiss" | "restore") => review.mutate({ id: reqId, data: { action, updatedAt: r.updatedAt } }, {
    onSuccess: () => { initFor.current = null; ok(action === "dismiss" ? "Reminder dismissed." : "Reminder restored to drafts."); },
    onError: (e) => handleError(e, action === "dismiss" ? "Dismiss" : "Restore"),
  });
  const doSend = () => {
    if (!canSend || !approval || approval.updatedAt !== r.updatedAt) return;
    setConfirming(false);
    send.mutate({ id: reqId, data: { approved: true, updatedAt: approval.updatedAt } }, {
      onSuccess: (res: BookingReminder) => ok(res.status === "sent" ? "Reminder sent." : `Send recorded with status ${STATUS_META[res.status]?.label ?? res.status}. Do not retry.`),
      onError: (e) => handleError(e, "Send"),
    });
  };
  const doReconcile = () => reconcile.mutate({ id: reqId }, {
    onSuccess: (res: BookingReminder) => ok(`Sent folder checked. Status is now ${STATUS_META[res.status]?.label ?? res.status}.`),
    onError: (e) => handleError(e, "Sent folder check"),
  });

  return (
    <div data-testid={`panel-reminder-${r.id}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
            {r.kind === "partial" ? "Partial submission follow-up" : "Booking reminder"}
          </p>
          <h3 ref={headingRef} tabIndex={-1} className="mt-1.5 text-xl font-bold tracking-tight outline-none" data-testid="text-reminder-title">{fmt(r.submittedAt)}</h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <StatusPill status={r.status} testId="status-reminder-detail" />
            <span>{r.planner || "Unassigned"}</span>
            {r.sentAt && <span data-testid="text-reminder-sent-at">Sent {fmt(r.sentAt, true)}</span>}
          </div>
        </div>
        <button type="button" onClick={onClose} className="focus-ring inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-border hover:bg-muted" aria-label="Close reminder" data-testid="button-close-reminder"><X size={16} aria-hidden="true" /></button>
      </div>

      {r.reason && <p className="mt-3 rounded-lg bg-muted/70 p-3 text-sm" data-testid="text-reminder-reason">{r.reason}</p>}
      {notice && (
        <p role={notice.tone === "error" ? "alert" : "status"} className={`mt-3 rounded-lg p-3 text-sm ${notice.tone === "error" ? "border border-destructive/30 bg-destructive/5" : "bg-primary/[0.06]"}`} data-testid="text-reminder-notice">{notice.text}</p>
      )}

      <dl className="mt-4 grid grid-cols-1 gap-3 border-y border-border py-3 text-sm sm:grid-cols-2">
        <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">From</dt><dd className="mt-0.5 break-all font-medium" data-testid="text-reminder-sender">{r.sender}</dd></div>
        <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">To</dt><dd className="mt-0.5 break-all font-medium" data-testid="text-reminder-recipient">{r.recipient ?? "Not available"}</dd></div>
      </dl>

      {!contentRetained ? (
        <p className="mt-4 rounded-lg bg-muted/70 p-3 text-sm text-muted-foreground" data-testid="status-reminder-content-retained">Message text is no longer retained for this reminder.</p>
      ) : isDraft ? (
        <div className="mt-4 space-y-3">
          <div>
            <label htmlFor="reminder-subject" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Subject</label>
            <input id="reminder-subject" value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value.replace(/[\r\n]/g, " "))}
              aria-invalid={subjectInvalid} aria-describedby={subjectInvalid ? "reminder-subject-error" : undefined}
              className="focus-ring mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" data-testid="input-reminder-subject" />
            {subjectInvalid && <p id="reminder-subject-error" className="mt-1 text-xs text-destructive">Subject is required, single line, up to 200 characters.</p>}
          </div>
          <div>
            <label htmlFor="reminder-body" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Message</label>
            <textarea id="reminder-body" value={body} maxLength={6000} rows={9} onChange={(e) => setBody(e.target.value)}
              aria-invalid={bodyInvalid} aria-describedby="reminder-body-hint"
              className="focus-ring mt-1 w-full resize-y rounded-lg border border-border bg-background px-3 py-2 text-sm leading-6" data-testid="input-reminder-body" />
            <p id="reminder-body-hint" className={`mt-1 text-xs ${bodyInvalid ? "text-destructive" : "text-muted-foreground"}`}>{bodyInvalid ? "Message is required, up to 6000 characters." : `${body.length} / 6000`}</p>
          </div>
        </div>
      ) : (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Subject</p>
          <p className="mt-1 text-sm font-medium" data-testid="text-reminder-subject">{r.subject}</p>
          <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Message</p>
          <p className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-background/70 p-3 text-sm leading-6" data-testid="text-reminder-body">{r.body}</p>
        </div>
      )}

      {r.status === "uncertain" && (
        <p className="mt-4 flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm" data-testid="text-reminder-uncertain">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          Delivery could not be confirmed. Do not resend. Check the Sent folder to settle the status.
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {isDraft && contentRetained && (
          <button type="button" onClick={save} disabled={!dirty || subjectInvalid || bodyInvalid || busy} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold hover:bg-muted disabled:opacity-50" data-testid="button-save-reminder">
            {update.isPending ? "Saving" : "Save edits"}
          </button>
        )}
        {isDraft && (
          <button type="button" onClick={() => doReview("dismiss")} disabled={busy} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold hover:bg-muted disabled:opacity-50" data-testid="button-dismiss-reminder">
            <X size={15} aria-hidden="true" /> Dismiss
          </button>
        )}
        {(r.status === "dismissed" || r.status === "blocked") && (
          <button type="button" onClick={() => doReview("restore")} disabled={busy} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold hover:bg-muted disabled:opacity-50" data-testid="button-restore-reminder">
            <Undo2 size={15} aria-hidden="true" /> Restore
          </button>
        )}
        {(r.status === "uncertain" || r.status === "sending") && (
          <button type="button" onClick={doReconcile} disabled={busy} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold hover:bg-muted disabled:opacity-50" data-testid="button-reconcile-reminder">
            <FileSearch size={15} aria-hidden="true" /> {reconcile.isPending ? "Checking" : "Check Sent folder"}
          </button>
        )}
        <button type="button" onClick={() => onOpenSubmission(r.id)} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/[0.06]" data-testid="button-open-original-submission">
          Open Tally submission <ArrowRight size={15} aria-hidden="true" />
        </button>
      </div>

      {isDraft && (
        <div className="mt-4 rounded-xl border border-border bg-background/70 p-4">
          <button type="button" onClick={() => { setApproval(r); setConfirming(true); }} disabled={!canSend}
            className="focus-ring inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            data-testid="button-review-send-reminder">
            <Send size={15} aria-hidden="true" /> {send.isPending ? "Sending" : "Review and send"}
          </button>
          <p className="mt-2 flex items-start gap-2 text-xs leading-5 text-muted-foreground" data-testid="text-send-eligibility">
            <ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            {!r.canApprove ? "Sign in as ea@moderncents.ca or andrea@moderncents.ca to approve and send. Other team members can edit or dismiss."
              : dirty ? "Save your edits first. Unsaved changes are never sent."
              : !r.recipient ? "No recipient address is available." : "You will see the exact email before it is sent."}
          </p>
        </div>
      )}

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Send this email now?</AlertDialogTitle>
            <AlertDialogDescription>This sends exactly the saved message below. It cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <dl className="space-y-2 rounded-lg border border-border p-3 text-sm" data-testid="confirm-send-preview">
            <div><dt className="text-xs font-semibold uppercase text-muted-foreground">From</dt><dd className="break-all">{approval?.sender}</dd></div>
            <div><dt className="text-xs font-semibold uppercase text-muted-foreground">To</dt><dd className="break-all">{approval?.recipient}</dd></div>
            <div><dt className="text-xs font-semibold uppercase text-muted-foreground">Subject</dt><dd>{approval?.subject}</dd></div>
            <div><dt className="text-xs font-semibold uppercase text-muted-foreground">Message</dt><dd className="mt-1 whitespace-pre-wrap break-words leading-6">{approval?.body}</dd></div>
          </dl>
          {approval?.updatedAt !== r.updatedAt && <p role="alert" className="text-sm text-destructive">This draft changed. Cancel and review the latest version before sending.</p>}
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-send">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={doSend} disabled={!canSend || approval?.updatedAt !== r.updatedAt} data-testid="button-confirm-send">Send email</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-muted-foreground">
        <LockKeyhole size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
        Recipient and message are loaded only while this reminder is open and cleared when it closes.
      </p>
    </div>
  );
}
