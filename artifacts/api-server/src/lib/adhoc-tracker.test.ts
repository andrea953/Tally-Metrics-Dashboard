import test from "node:test";
import assert from "node:assert/strict";
import { consultationTypeFromRelationship } from "./consultation-types";
import { summarizeAdHoc } from "./adhoc-tracker";
import { matchSubmissionBookings } from "./tally-matching";
import { fetchCalendarHistory, summarizeCalendarEvents, type SourcedCalendarEvent } from "./tally-calendar";
import { buildReminderCandidate } from "./booking-reminder-rules";
import { fetchTallySource, type TallySourceHistory } from "./tally-source";

const relationship = "I just have a couple of questions that I'm seeking advice on.";
function intake(id: string, changes: Partial<TallySourceHistory["records"][number]> = {}) {
  return { id, submittedAt: "2026-10-20T15:00:00Z", completed: true,
    preference: "Vikki", assignment: "Andrea", referralSource: "Referral" as const,
    consultationType: "ad_hoc" as const, answers: [{question:"Relationship",answer:relationship}], ...changes };
}
function history(records = [intake("one")]): Pick<TallySourceHistory, "records" | "submissions"> {
  return { records, submissions: records.filter(r => r.completed).map(r => ({
    id:r.id, submittedAt:r.submittedAt, preference:r.preference, assignment:r.assignment,
    weekStart:"2026-10-19", email:`${r.id}@example.invalid`,
  })) };
}
function meeting(changes: Partial<SourcedCalendarEvent["event"]> = {}): SourcedCalendarEvent {
  return {planner:"Vikki",calendarId:"vikki@moderncents.ca",event:{
    id:"event-one",iCalUID:"uid-one",status:"confirmed",
    summary:"Ad Hoc Planning Consultation with Example Client",
    start:{dateTime:"2026-11-02T10:00:00-05:00"},
    organizer:{email:"vikki@moderncents.ca"},
    attendees:[{email:"vikki@moderncents.ca",organizer:true},{email:"one@example.invalid",responseStatus:"accepted"}],
    ...changes,
  }};
}

test("routes only the structured ad hoc Relationship choice, with punctuation and apostrophe normalization", () => {
  assert.equal(consultationTypeFromRelationship([relationship]), "ad_hoc");
  assert.equal(consultationTypeFromRelationship(" I just have a couple of questions that I’m seeking advice on "), "ad_hoc");
  assert.equal(consultationTypeFromRelationship("A comprehensive financial plan"), "complimentary");
  for(const answer of [null,{},[],["a","b"],""]) assert.equal(consultationTypeFromRelationship(answer),"unspecified");
  assert.notEqual(consultationTypeFromRelationship("Questions about ad hoc"),"ad_hoc");
});

test("keeps ad hoc bookings separate from complimentary counts and statuses", () => {
  const h = history();
  for(const summary of ["Ad Hoc Planning Consultation with Example", "Ad-Hoc Planning Consultation with Example", "Ad Hoc- Example- 60-Minute Meeting with Shay"]) {
    const event = meeting({summary});
    assert.equal(matchSubmissionBookings(h.submissions,[event],"ad_hoc").get("one")?.bookingStatus,"verified_booked");
    assert.equal(matchSubmissionBookings(h.submissions,[event]).get("one")?.bookingStatus,"no_verified_match");
    assert.equal(summarizeCalendarEvents([event],"2026-08-01","2026-11-14").reduce((s,d)=>s+d.bookings,0),0);
  }
  assert.notEqual(matchSubmissionBookings(h.submissions,[meeting({summary:"Planning consultation with Example"})],"ad_hoc").get("one")?.bookingStatus,"verified_booked");
  assert.notEqual(matchSubmissionBookings(h.submissions,[meeting({summary:"Ad Hoc Discovery Meeting"})],"ad_hoc").get("one")?.bookingStatus,"verified_booked");
});

test("separates intake cohort, future matches and actual appointment-date host counts", () => {
  const h=history([intake("one"),intake("partial",{completed:false}),intake("complimentary",{consultationType:"complimentary"})]);
  const event=meeting();
  const copy={...event,planner:"Shay",calendarId:"shay@moderncents.ca"};
  const october=summarizeAdHoc(h,[event,copy],"2026-10-01","2026-11-01");
  assert.equal(october.intakeSubmissions,2);
  assert.equal(october.completedSubmissions,1);
  assert.equal(october.matchedSubmissions,1);
  assert.equal(october.calendarBookings,0);
  assert.equal(october.byPlanner.find(p=>p.planner==="Vikki")?.matchedSubmissions,1);
  assert.equal(october.byPlanner.find(p=>p.planner==="Andrea")?.matchedSubmissions,0);
  const november=summarizeAdHoc(h,[event,copy],"2026-11-01","2026-12-01");
  assert.equal(november.intakeSubmissions,0);
  assert.equal(november.calendarBookings,1);
  assert.equal(november.byPlanner.find(p=>p.planner==="Vikki")?.calendarBookings,1);
  assert.equal(summarizeAdHoc(h,[event],"2026-10-01","2026-11-01","Vikki").intakeSubmissions,2);
  assert.equal(summarizeAdHoc(h,[event],"2026-10-01","2026-11-01","Vikki").matchedSubmissions,1);
  assert.equal(summarizeAdHoc(h,[event],"2026-11-01","2026-12-01","Vikki").calendarBookings,1);
});

test("retains full-history identity ambiguity, excludes cancellations/declines and distinguishes unavailable calendars", () => {
  const h=history([intake("one"),intake("duplicate",{assignment:"Jennifer",submittedAt:"2026-08-20T15:00:00Z"})]);
  h.submissions[1].email=h.submissions[0].email;
  const result=summarizeAdHoc(h,[meeting()],"2026-10-01","2026-11-01","Andrea");
  assert.equal(result.eligibleSubmissions,0);
  assert.equal(result.notVerifiableSubmissions,1);
  assert.equal(result.matchedSubmissions,0);
  const unavailable=summarizeAdHoc(history(),undefined,"2026-10-01","2026-11-01");
  assert.equal(unavailable.calendarBookings,null);
  assert.equal(unavailable.matchedSubmissions,null);
  assert.equal(unavailable.eligibleSubmissions,null);
  assert.equal(summarizeAdHoc(history(),[],"2026-10-01","2026-11-01").calendarBookings,0);
  for(const event of [meeting({status:"cancelled"}),meeting({attendees:[{email:"one@example.invalid",responseStatus:"declined"}]})]) {
    assert.equal(summarizeAdHoc(history(),[event],"2026-10-01","2026-11-01").matchedSubmissions,0);
  }
});

test("finds ad hoc calendar formats through bounded paginated cue searches", async () => {
  const seen:string[]=[];
  const snapshot=await fetchCalendarHistory("2026-11-14",async path=>{
    const url=new URL(path,"https://example.invalid"); const cue=url.searchParams.get("q")!;
    seen.push(cue);
    return Response.json({items:path.includes("vikki%40")&&["ad hoc","ad-hoc"].includes(cue)?[meeting().event]:[]});
  });
  assert(seen.includes("ad hoc")&&seen.includes("ad-hoc"));
  assert.equal(snapshot.records?.length,1);
  assert.equal(matchSubmissionBookings(history().submissions,snapshot.records,"ad_hoc").get("one")?.bookingStatus,"verified_booked");
});

test("never prepares or sends complimentary-link reminders for ad hoc prospects, including older records without a type field", () => {
  const h=history();
  const matches=matchSubmissionBookings(h.submissions,[]);
  assert.equal(buildReminderCandidate(h,"one",matches,"2026-10-01",new Date("2026-11-13")),null);
  delete h.records[0].consultationType;
  assert.equal(buildReminderCandidate(h,"one",matches,"2026-10-01",new Date("2026-11-13")),null);
});

test("extracts ad hoc routing only from Relationship, not narrative answers", async () => {
  const snapshot=await fetchTallySource(async()=>Response.json({
    page:1,hasMore:false,totalNumberOfSubmissionsPerFilter:{all:2,completed:2,partial:0},
    questions:[{id:"relationship",title:"Relationship"},{id:"summary",title:"Summary of your financial situation"}],
    submissions:[
      {id:"ad-hoc",isCompleted:true,submittedAt:"2026-10-20T15:00:00Z",responses:[{questionId:"relationship",answer:[relationship]}]},
      {id:"narrative",isCompleted:true,submittedAt:"2026-10-20T15:00:00Z",responses:[{questionId:"summary",answer:relationship}]},
    ],
  }),"2026-11-13T15:00:00Z");
  assert.equal(snapshot.records[0].consultationType,"ad_hoc");
  assert.equal(snapshot.records[1].consultationType,"unspecified");
});
