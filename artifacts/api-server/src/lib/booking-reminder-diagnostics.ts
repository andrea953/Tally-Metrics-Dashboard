// Only fixed, allow-listed diagnostics may leave the Gmail boundary.
// Never persist or log provider error messages, email content, or credentials.
export type MailFailureCode =
  | "authorization_required" | "wrong_mailbox" | "permission_denied"
  | "workspace_policy" | "rate_limited" | "daily_limit"
  | "invalid_message" | "request_rejected" | "service_unavailable"
  | "connection_failed" | "invalid_response";

export type MailFailure = {
  code: MailFailureCode;
  httpStatus?: number;
  providerReason?: string;
};

const PROVIDER_REASONS = new Set([
  "authError", "invalidCredentials", "insufficientPermissions", "domainPolicy",
  "rateLimitExceeded", "userRateLimitExceeded", "dailyLimitExceeded",
  "invalidArgument", "badRequest", "forbidden", "accessNotConfigured",
]);

export async function diagnoseMailResponse(response: Response): Promise<MailFailure> {
  let providerReason: string | undefined;
  try {
    const data: unknown = await response.json();
    if (data && typeof data === "object" && "error" in data) {
      const error = data.error;
      if (error && typeof error === "object" && "errors" in error && Array.isArray(error.errors)) {
        for (const item of error.errors) {
          if (item && typeof item === "object" && "reason" in item &&
              typeof item.reason === "string" && PROVIDER_REASONS.has(item.reason)) {
            providerReason = item.reason;
            break;
          }
        }
      }
    }
  } catch { /* Non-JSON proxy errors are classified by HTTP status only. */ }
  const status = response.status;
  let code: MailFailureCode;
  if (status === 401 || ["authError", "invalidCredentials"].includes(providerReason ?? "")) code = "authorization_required";
  else if (providerReason === "domainPolicy") code = "workspace_policy";
  else if (providerReason === "dailyLimitExceeded") code = "daily_limit";
  else if (status === 429 || ["rateLimitExceeded", "userRateLimitExceeded"].includes(providerReason ?? "")) code = "rate_limited";
  else if (status === 403) code = "permission_denied";
  else if (status === 400 || status === 413 || status === 415 || status === 422) code = "invalid_message";
  else if (status >= 500 || status === 408) code = "service_unavailable";
  else code = "request_rejected";
  return { code, httpStatus: status, ...(providerReason ? { providerReason } : {}) };
}

export function mailFailureMessage(failure: MailFailure, phase: "mailbox" | "send", uncertain = false): string {
  const descriptions: Record<MailFailureCode, string> = {
    authorization_required: "Gmail authorization was rejected. Reconnect the EA Gmail integration.",
    wrong_mailbox: "The connected Gmail account is not ea@moderncents.ca. Connect the EA mailbox instead.",
    permission_denied: phase === "mailbox"
      ? "Gmail denied access to the mailbox profile. Check the integration permissions and Google Workspace restrictions."
      : "Gmail denied permission to send. Check the integration's send permission and Google Workspace restrictions.",
    workspace_policy: "Google Workspace policy blocked this Gmail request. Ask your Workspace administrator to review the integration's access.",
    rate_limited: "Gmail or its connection service temporarily rate-limited this request. Wait before reviewing another attempt.",
    daily_limit: "Gmail reported a daily usage limit. Wait for the limit to reset before reviewing another attempt.",
    invalid_message: phase === "mailbox"
      ? "The mailbox check was rejected as an invalid request. Ask the app administrator to check the integration."
      : "Gmail rejected the email request as invalid or unsupported. Review the recipient and saved email before approving again.",
    request_rejected: "Gmail or its connection service rejected the request. Ask the app administrator to check the diagnostic logs.",
    service_unavailable: "Gmail or its connection service was temporarily unavailable.",
    connection_failed: "The Gmail connection request failed or timed out.",
    invalid_response: "Gmail returned an unexpected response.",
  };
  return `${descriptions[failure.code]} ${uncertain
    ? "Delivery is uncertain. Do not resend; use Check Sent first."
    : phase === "mailbox"
      ? "The mailbox check failed before sending; no send request was made."
      : "The send request was rejected; no automatic retry was made."}`;
}

export class MailboxCheckError extends Error {
  constructor(public readonly diagnostic: MailFailure) {
    super(mailFailureMessage(diagnostic, "mailbox"));
    this.name = "MailboxCheckError";
  }
}
