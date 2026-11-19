import test from "node:test";
import assert from "node:assert/strict";
import { diagnoseMailResponse, mailFailureMessage } from "./booking-reminder-diagnostics";
import { sendReminderEmail, type GmailRequest } from "./booking-reminder-gmail";

const mail = {
  recipient: "sample@example.invalid", subject: "Consultation", body: "Hello",
  messageToken: "00000000-0000-4000-a000-000000000001",
};
const profile = () => Response.json({ emailAddress: "ea@moderncents.ca" });

test("HTTP statuses and allow-listed provider reasons produce distinct diagnostics", async () => {
  for (const [status, reason, code] of [
    [401, "", "authorization_required"],
    [403, "insufficientPermissions", "permission_denied"],
    [403, "domainPolicy", "workspace_policy"],
    [403, "rateLimitExceeded", "rate_limited"],
    [403, "userRateLimitExceeded", "rate_limited"],
    [403, "dailyLimitExceeded", "daily_limit"],
    [429, "", "rate_limited"],
    [400, "", "invalid_message"],
    [503, "", "service_unavailable"],
  ] as const) {
    const response = Response.json({ error: { message: "private provider payload", errors: [{ reason }] } }, { status });
    const diagnostic = await diagnoseMailResponse(response);
    assert.equal(diagnostic.code, code);
    assert.equal(diagnostic.httpStatus, status);
    assert.ok(!JSON.stringify(diagnostic).includes("private"));
    assert.ok(!mailFailureMessage(diagnostic, "send").includes("private"));
  }
});

test("arbitrary provider text and malformed responses are not exposed", async () => {
  const diagnostic = await diagnoseMailResponse(Response.json({
    error: { message: "secret", errors: [{ reason: "contact private@example.invalid token=secret" }] },
  }, { status: 403 }));
  assert.deepEqual(diagnostic, { code: "permission_denied", httpStatus: 403 });
  assert.deepEqual(await diagnoseMailResponse(new Response("<html>secret</html>", { status: 502 })), {
    code: "service_unavailable", httpStatus: 502,
  });
});

test("mailbox-check failures never POST and say no send request was made", async () => {
  for (const outcome of ["401", "403", "429", "wrong", "network", "malformed"] as const) {
    let posts = 0;
    const call: GmailRequest = async (_path, options) => {
      if (options?.method === "POST") posts++;
      if (outcome === "network") throw new Error("private connection details");
      if (outcome === "wrong") return Response.json({ emailAddress: "private@example.invalid" });
      if (outcome === "malformed") return Response.json({});
      return Response.json({}, { status: Number(outcome) });
    };
    const result = await sendReminderEmail(mail, call);
    assert.equal(result.status, "rejected");
    assert.ok("reason" in result && result.reason?.includes("no send request was made"));
    assert.ok(!JSON.stringify(result).includes("private"));
    assert.equal(posts, 0);
  }
});

test("send rejections retain safe reasons and are never automatically retried", async () => {
  for (const status of [400, 401, 403, 429]) {
    let posts = 0;
    const call: GmailRequest = async (path) => {
      if (path.endsWith("/profile")) return profile();
      posts++;
      return Response.json({ error: { message: "private email contents" } }, { status });
    };
    const result = await sendReminderEmail(mail, call);
    assert.equal(result.status, "rejected");
    assert.ok("reason" in result && result.reason?.includes("no automatic retry"));
    assert.ok(!JSON.stringify(result).includes("private"));
    assert.equal(posts, 1);
  }
});

test("ambiguous sends keep uncertain status and Check Sent guidance", async () => {
  for (const outcome of ["408", "503", "network", "invalid-response"] as const) {
    let posts = 0;
    const call: GmailRequest = async (path) => {
      if (path.endsWith("/profile")) return profile();
      posts++;
      if (outcome === "network") throw new Error("private network details");
      if (outcome === "invalid-response") return Response.json({});
      return Response.json({}, { status: Number(outcome) });
    };
    const result = await sendReminderEmail(mail, call);
    assert.equal(result.status, "uncertain");
    assert.ok("reason" in result && result.reason?.includes("Do not resend; use Check Sent first"));
    assert.equal(posts, 1);
  }
});
