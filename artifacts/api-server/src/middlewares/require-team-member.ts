import { clerkClient, getAuth } from "@clerk/express";
import type { RequestHandler } from "express";

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_USER = 60;
const requestWindows = new Map<string, { count: number; resetAt: number }>();

export function normalizeAllowedEmailDomain(value?: string): string | undefined {
  const domain = value?.trim().toLowerCase().replace(/^@/, "");
  if (!domain || domain.length > 253 ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) {
    return undefined;
  }
  return domain;
}

export function isAllowedTeamEmail(email: string | undefined, domain: string): boolean {
  if (!email) return false;
  const at = email.lastIndexOf("@");
  return at > 0 && email.slice(at + 1).toLowerCase() === domain;
}

function consumeUserRequest(userId: string, now = Date.now()): boolean {
  if (requestWindows.size > 10_000) {
    for (const [id, window] of requestWindows) {
      if (window.resetAt <= now) requestWindows.delete(id);
    }
    if (requestWindows.size > 10_000) {
      const oldestId = requestWindows.keys().next().value;
      if (oldestId) requestWindows.delete(oldestId);
    }
  }

  const current = requestWindows.get(userId);
  if (!current || current.resetAt <= now) {
    requestWindows.set(userId, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }

  current.count++;
  return current.count <= MAX_REQUESTS_PER_USER;
}

/**
 * Protects all Tally reporting and submission data. The verified primary
 * email is checked on the server; frontend checks are never treated as access.
 */
export const requireTeamMember: RequestHandler = async (req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Vary", "Cookie");
  if (!process.env.CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) {
    res.locals.teamEmail = "preview@moderncents.ca";
    next();
    return;
  }
  const { userId } = getAuth(req);
  if (!userId) {
    res.status(401).json({ error: "Sign in to view Tally submissions." });
    return;
  }

  if (!consumeUserRequest(userId)) {
    res.setHeader("Retry-After", "60");
    res.status(429).json({ error: "Too many submission requests. Try again shortly." });
    return;
  }

  const allowedDomain = normalizeAllowedEmailDomain(process.env.TALLY_ALLOWED_EMAIL_DOMAIN);
  if (!allowedDomain) {
    req.log.error("Tally team access domain is not configured");
    res.status(503).json({ error: "Team access is temporarily unavailable." });
    return;
  }

  try {
    const user = await clerkClient.users.getUser(userId);
    const primaryEmail = user.emailAddresses.find(
      (email) =>
        email.id === user.primaryEmailAddressId &&
        email.verification?.status === "verified",
    )?.emailAddress;

    if (!isAllowedTeamEmail(primaryEmail, allowedDomain)) {
      res.status(403).json({ error: "This account is not approved to view submissions." });
      return;
    }

    res.locals.teamEmail = primaryEmail?.toLowerCase();
    next();
  } catch (error) {
    req.log.error({ err: error, userId }, "Could not verify Tally team access");
    res.status(503).json({ error: "Team access could not be verified. Try again shortly." });
  }
};
