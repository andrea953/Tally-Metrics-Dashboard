import test from "node:test";
import assert from "node:assert/strict";
import { isAllowedTeamEmail, normalizeAllowedEmailDomain } from "./require-team-member";

test("normalizes a configured email domain and rejects malformed configuration", () => {
  assert.equal(normalizeAllowedEmailDomain(" @ModernCents.ca "), "moderncents.ca");
  assert.equal(normalizeAllowedEmailDomain(undefined), undefined);
  assert.equal(normalizeAllowedEmailDomain("moderncents"), undefined);
  assert.equal(normalizeAllowedEmailDomain("evil..example"), undefined);
});

test("allows only addresses at the exact configured domain", () => {
  assert.equal(isAllowedTeamEmail("staff@moderncents.ca", "moderncents.ca"), true);
  assert.equal(isAllowedTeamEmail("STAFF@MODERNCENTS.CA", "moderncents.ca"), true);
  assert.equal(isAllowedTeamEmail("staff@sub.moderncents.ca", "moderncents.ca"), false);
  assert.equal(isAllowedTeamEmail("staff@moderncents.ca.attacker.test", "moderncents.ca"), false);
  assert.equal(isAllowedTeamEmail(undefined, "moderncents.ca"), false);
});
