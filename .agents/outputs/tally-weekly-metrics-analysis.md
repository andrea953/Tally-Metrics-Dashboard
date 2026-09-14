# Tally Weekly Metrics: Operations Analysis

**Reporting period:** Eight weeks ending September 13, 2026  
**Latest week:** September 7–13, 2026  
**Data status:** Sample data structured to match the planned automated weekly Tally reporting routine

## Executive summary

Weekly intake is moving in the right direction. Submissions increased from 31 to 48 over the eight-week period, a **54.8% increase**, while assigned bookings increased from 17 to 31, an **82.4% increase**. The latest week produced a **75.0% calendar conversion rate** and a **64.6% submission-to-booking rate**.

Planner demand and assignment are concentrated. Adam accounts for **38.7% of bookings**, followed by Courtney at **29.0%**. The largest operational gap is among clients who submitted with no planner preference: 13 such submissions resulted in five assignments and four bookings.

The immediate service risk is manageable but visible. Five clients are in the EA follow-up queue, including one overdue item and two due today. The team should clear these three time-sensitive records first, then use the remaining two scheduled items to keep the queue from rolling into the next weekly report.

## 1. Intake and booking momentum

### Eight-week totals

| Metric | Total | Notes |
|---|---:|---|
| Submissions | 310 | Grew from 31 to 48 per week |
| Calendar conversions | 218 | 70.3% of submissions across the full period |
| Assigned bookings | 186 | 60.0% of submissions across the full period |
| Calendar-to-booking completion | 85.3% | 186 bookings from 218 calendar conversions |

The weekly series has two small pullbacks, during the weeks of August 3 and August 24, but neither changed the overall direction. The latest week is the high point for all three funnel stages: 48 submissions, 36 calendar conversions, and 31 assigned bookings.

Bookings are growing faster than submissions. This indicates that the process is not merely attracting more intake; it is also moving a greater share of that intake toward a planner booking. The latest comparison supports that conclusion: assigned bookings rose **14.8%** versus the prior period, compared with a **9.1%** increase in submissions.

## 2. Funnel performance

The latest weekly funnel is:

1. **48 submissions**
2. **36 calendar conversions** — 75.0% of submissions
3. **31 assigned bookings** — 64.6% of submissions and 86.1% of calendar conversions

The largest drop occurs before calendar conversion: 12 of 48 submissions did not convert to the calendar step. A further five calendar conversions did not become assigned bookings.

### Recommended funnel monitoring

Track both losses separately:

- **Submission → calendar conversion:** identifies issues with intent, scheduling friction, calendar availability, or the form-to-calendar handoff.
- **Calendar conversion → completed booking:** identifies assignment delays, rescheduling, cancellation, or follow-up gaps.

This separation is important because a single overall conversion rate cannot show where the process is losing clients.

## 3. Planner demand and assignment

| Planner selection | Preferred | Assigned | Bookings | Booking rate | Share of bookings |
|---|---:|---:|---:|---:|---:|
| Adam | 14 | 13 | 12 | 85.7% | 38.7% |
| Courtney | 12 | 11 | 9 | 75.0% | 29.0% |
| Shawn | 9 | 7 | 6 | 66.7% | 19.4% |
| No preference | 13 | 5 | 4 | 30.8% | 12.9% |

Adam has the highest demand, booking count, and reported conversion rate. Courtney is the second-largest source of bookings and is close to matching stated preference with assignment. Shawn has a smaller demand base and a two-client preference-to-assignment gap.

The **no-preference segment requires attention**. It contains 27.1% of submissions but generates only 12.9% of bookings. This segment has the largest assignment gap and the lowest reported booking rate. Because these clients have not selected a planner, they should be the easiest group to route based on availability. The current result suggests that routing speed, calendar coverage, or ownership may need improvement.

### Recommended operating action

Create a simple service standard for no-preference submissions:

- Assign an owner within one business day.
- Route to the planner with suitable capacity and earliest calendar availability.
- Flag any unassigned record before the weekly report closes.

## 4. EA follow-up risk

The current follow-up queue contains:

- **1 overdue**
- **2 due today**
- **2 scheduled**

The overdue item should be handled first. The two due-today items should be completed or rescheduled with a documented next action before the end of the day. If these three items are cleared, the queue returns to a controlled state with only two future commitments.

For ongoing monitoring, the dashboard should distinguish:

- New follow-ups created this week
- Follow-ups completed this week
- Open queue at week end
- Median time to first follow-up
- Overdue count and oldest overdue age

Those measures will reveal whether the EA queue is keeping pace as submission volume grows.

## 5. Conversion tracking roadmap

The first production version should preserve one record per Tally submission with stable identifiers and timestamps for each funnel event:

- Tally submission received
- Planner preference selected
- Planner assigned
- Calendar link opened or calendar step reached
- Booking created
- Booking completed, cancelled, or rescheduled
- EA follow-up created and completed

The most useful future conversion measures will be:

1. Submission-to-calendar conversion
2. Submission-to-booking conversion
3. Booking-to-completed-meeting conversion
4. Conversion by selected planner
5. Conversion by assigned planner
6. Conversion for no-preference submissions
7. Median time from submission to assignment
8. Median time from submission to booking

Selected planner and assigned planner must remain separate fields. Combining them would hide routing changes and make it impossible to determine whether planner preference affects conversion.

## Recommended next actions

1. **Connect the automated reporting routine.** Replace the sample response with the routine's real weekly output and retain historical snapshots.
2. **Prioritize no-preference routing.** Review why eight of 13 no-preference submissions were not represented as assigned in the latest sample week.
3. **Clear time-sensitive follow-ups.** Resolve the overdue item and the two items due today.
4. **Define funnel event timestamps.** Add the event fields needed to separate calendar conversion, assigned booking, and completed meeting conversion.
5. **Review planner capacity weekly.** Watch whether booking concentration around Adam reflects client preference, planner availability, or routing behavior.

## Interpretation note

This report analyzes the representative sample dataset used to build the dashboard. Its findings demonstrate the intended calculations and operating questions. They should not be treated as conclusions about actual Modern Cents performance until the automated weekly Tally reporting routine is connected.