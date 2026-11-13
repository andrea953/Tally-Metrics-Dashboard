import assert from "node:assert/strict";
import test from "node:test";
import { safeRequestLogUrl } from "./safe-request-url";

test("removes query strings and redacts Clerk session IDs from request logs", () => {
  assert.equal(
    safeRequestLogUrl("/api/__clerk/v1/client/sessions/sess_example/tokens?client_id=example"),
    "/api/__clerk/v1/client/sessions/[redacted]/tokens",
  );
});

test("keeps ordinary path names while removing query parameters", () => {
  assert.equal(safeRequestLogUrl("/api/tally/summary?range=week"), "/api/tally/summary");
});
