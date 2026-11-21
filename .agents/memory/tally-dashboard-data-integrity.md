---
name: Tally dashboard data integrity
description: Rules for presenting weekly Tally reporting data without unsupported assumptions.
---

Only display metrics, planner names, and lead-level details that appear in an explicit weekly digest or can be verified from the connected source. Never fill missing history or follow-up details with representative records.

Use calendar weekly, monthly, quarterly, or annual reporting windows. Long-term referral and booking trends use monthly, quarterly, or annual buckets over verified available history, independently of the selected KPI period. Mark incomplete periods and never extrapolate missing history.

**Why:** The user wants longer-term patterns rather than weekly submission comparisons; constraining a trend to one selected week hides those patterns.

Reporting dates must follow source activity in the Toronto timezone. Never carry an older digest's booking, partial-submission, or follow-up counts into a newer intake window; unknown counts are unavailable, not zero.

**Why:** The user found that refreshing “Latest week” still showed the historical September window despite newer Slack submissions. Updating the dates without separating period-specific digest metrics would misrepresent the newer week.

**Why:** An early dashboard version used invented sample names and trends, which looked authoritative and caused confusion about the source.

**How to apply:** Label the exact reporting window and source, distinguish recorded selected preference from Target_Planner and booking calendar, show a transparent unavailable state for omitted fields, and disclose limited history on longer ranges. Do not describe available-source history as lifetime history. A zero recorded preference does not prove zero clients or appointments, especially when other forms lack the preference field.

Keep earlier source-verified digests accessible as separately dated historical references when recent reporting windows lack comparable data.

Do not present planner-selection or client-preference comparison widgets in the live dashboard. Keep planner assignments and recognized bookings. Jennifer is retired from future planner flows effective 2026-11-21; retain historical source records and calendar reporting only through Nov 20, 2026.

**Why:** The user requested that Jennifer be removed from all future planner flows, while historical records remain unchanged.

**How to apply:** Exclude Jennifer from future planner filters, booking-link routing, assignments, and calendar matching. Preserve source rows and historical calendar results before the retirement cutoff. Do not treat absent selections on newer forms as lack of interest.

**Why:** Changing the selected period otherwise made previously visible, verified figures disappear from the dashboard. Retaining a reference gives context without misreporting older numbers as current-period totals.

**How to apply:** Show the digest's own dates prominently and explain that its counts are not totals for the selected reporting window.

Planner bookings and EA follow-ups are tracked in Superadvisor.

**Why:** The user identified Superadvisor as the system for both records.

**How to apply:** Use verified Superadvisor records for EA follow-up status and lead-level booking outcomes. Slack intake notifications cannot establish either on their own. Calendar appointment totals are a separate authorized source, as described below.

The Relationship choice “I just have a couple of questions that I'm seeking advice on.” routes to an Ad Hoc Consultation, not a complimentary consultation.

**Why:** The user explicitly identified this routing rule and requested separate ad hoc booking tracking.

**How to apply:** Classify only the structured Relationship response, not narrative mentions of advice or ad hoc work. Match ad hoc consultations separately from complimentary consultations, using confirmed ad hoc calendar events and the same strict client-email identity checks. The user says ad hoc prospects do not need an intake planner: request and unmatched totals stay planner-neutral; attribute verified matches and bookings only to the actual meeting host. Do not show an unassigned-intake breakdown for ad hoc consultations. Do not send complimentary-booking reminder links to ad hoc prospects; an ad hoc reminder workflow has not been authorized.

Use all four planner Google calendars for confirmed events named “Complimentary Consultation with ______”, plus the verified branded introductory scheduler format. Exclude unrelated meetings and cancelled events, and count shared calendar copies only once.

**Why:** The user explicitly chose all four planner calendars and supplied this consultation naming pattern. A user-confirmed missed consultation established that the scheduler also creates “[client] with [planner full name] at Modern Cents” events; relying on the original prefix alone undercounts genuine intake bookings.

**How to apply:** Accept the alternate branded format only when the named planner matches the organizer, the description explicitly identifies a 30-minute introductory discussion, and the duration is 30 minutes. Do not infer consultation type from a matching attendee alone. Calendar booking totals use appointment start dates in the Toronto reporting timezone. Keep selected planner preference and target assignment distinct from the appointment's planner. A weekly calendar count is not a conversion numerator for that week's submissions: appointments may originate from older leads. Leave conversion and booked-by-preference unavailable until a verified submission-to-event match exists. Calendars do not establish EA task status.

Use an observed email-match rate for verified completed-submission coverage, not an all-lead conversion claim. An email association with a later appointment does not prove when or why it was booked. Repeated submission emails and multi-client appointments require stronger source linkage; never assign them to a submission by guessing.

**Why:** Slack contains completed notification records but does not establish partial-intake coverage, and some consultation events have multiple external attendees. A precise-looking percentage must not imply coverage of these missing or ambiguous records.

**How to apply:** Explain the eligible denominator, exclusions, and calendar observation end alongside results. Treat “no verified match” as an observation, not a confirmed failure to book. Preserve separately dated historical digest metrics and appointment-date totals.

Show mixed or uncategorized referral answers only in the authenticated team review list. Redact email addresses and phone-like values, do not make submitted URLs clickable or fetch them, and never log the raw answer.

**Why:** The user chose a review list after being told referral text may contain personal details.

**How to apply:** Keep review data behind team authentication, include only the referral answer and the minimum submission context needed to inspect it, and render untrusted text through normal escaped UI components.

Treat a manual referral review choice as a submission-specific analytics correction, not an edit to the original Tally answer or a new global classification rule.

**Why:** The user requested per-answer dropdown corrections separately from explicit broad rules for “online” and the Wealthy Barber podcast. A reviewer resolving one ambiguous answer does not establish how unrelated answers should be interpreted.

**How to apply:** Preserve the source answer, make corrections reversible, and use the same corrected category throughout referral totals, trends, and booking-match comparisons. Expand automatic grouping only when the user explicitly supplies a general rule.

Planner filtering must apply to the whole live dashboard. Intake cohorts use assignment first, then recorded preference; appointment-date booking totals use the actual attributed calendar planner.

**Why:** The original selector changed only the planner chart/table and left headline and referral data unchanged. Intake ownership and meeting host can differ; treating them as identical would create misleading conversion claims.

**How to apply:** Explain the two attribution rules in the UI. Keep full-history identity uniqueness checks before cohort filtering, so selecting one planner cannot turn a repeated email into a verified unique lead.