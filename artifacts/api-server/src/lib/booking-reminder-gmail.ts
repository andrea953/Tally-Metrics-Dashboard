import { ReplitConnectors } from "@replit/connectors-sdk";
import { REMINDER_SENDER } from "./booking-reminder-rules";
import { diagnoseMailResponse, MailboxCheckError, mailFailureMessage, type MailFailure } from "./booking-reminder-diagnostics";
import { logger } from "./logger";

export type GmailRequest = (path: string, options?: {
  method?: string; headers?: Record<string, string>; body?: string;
}) => Promise<Response>;
const request: GmailRequest = (path, options) => {
  // The connector SDK cannot cancel requests. Expiry after POST is uncertain,
  // not permission to retry a request that may still finish at Gmail.
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    new ReplitConnectors().proxy("google-mail", path, options),
    new Promise<Response>((_, reject) => {
      timer = setTimeout(() => reject(new Error("EA mailbox request timed out")), 15_000);
    }),
  ]).finally(() => clearTimeout(timer));
};
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid EA mailbox response");
  return value as Record<string, unknown>;
}

export async function assertReminderMailbox(call: GmailRequest = request): Promise<void> {
  let response: Response;
  try {
    response = await call("/gmail/v1/users/me/profile", { method: "GET" });
  } catch {
    throw new MailboxCheckError({ code: "connection_failed" });
  }
  if (!response.ok) throw new MailboxCheckError(await diagnoseMailResponse(response));
  let profile: Record<string, unknown>;
  try { profile = object(await response.json()); }
  catch { throw new MailboxCheckError({ code: "invalid_response" }); }
  if (typeof profile.emailAddress !== "string") {
    throw new MailboxCheckError({ code: "invalid_response" });
  }
  if (profile.emailAddress.toLowerCase() !== REMINDER_SENDER) {
    throw new MailboxCheckError({ code: "wrong_mailbox" });
  }
}

function failedDelivery(diagnostic: MailFailure, phase: "mailbox" | "send", uncertain = false) {
  logger.warn({ phase, ...diagnostic, deliveryUncertain: uncertain }, "EA follow-up Gmail request failed");
  return {
    status: uncertain ? "uncertain" as const : "rejected" as const,
    reason: mailFailureMessage(diagnostic, phase, uncertain),
  };
}

export function reminderMessageId(token: string): string {
  if (!/^[a-f0-9-]{36}$/.test(token)) throw new Error("Invalid reminder message identifier");
  return `<prospect-followup.${token}@moderncents.ca>`;
}

export function encodeReminderEmail(input: { recipient: string; subject: string; body: string; messageToken: string }): string {
  if (!/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(input.recipient) ||
      /[\u0000-\u0020\u007f]/.test(input.recipient) ||
      input.recipient.length > 254 || /[\u0000-\u001f\u007f]/.test(input.subject) ||
      !input.subject.trim() || input.subject.length > 200 || !input.body.trim() || input.body.length > 6000) {
    throw new Error("Invalid email content");
  }
  // Fold UTF-8 encoded words without splitting a character or accepting header injection.
  const chunks: string[] = [];
  let chunk = "";
  for (const character of input.subject) {
    if (Buffer.byteLength(chunk + character) > 42) { chunks.push(chunk); chunk = ""; }
    chunk += character;
  }
  if (chunk) chunks.push(chunk);
  const subject = chunks.map(value => `=?UTF-8?B?${Buffer.from(value).toString("base64")}?=`).join("\r\n ");
  const body = Buffer.from(input.body.replace(/\r?\n/g, "\r\n"), "utf8").toString("base64").match(/.{1,76}/g)?.join("\r\n") ?? "";
  return Buffer.from([
    `From: ${REMINDER_SENDER}`, `To: ${input.recipient}`, `Subject: ${subject}`,
    `Message-ID: ${reminderMessageId(input.messageToken)}`, `Date: ${new Date().toUTCString()}`,
    "MIME-Version: 1.0", 'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64", "", body,
  ].join("\r\n")).toString("base64url");
}

export async function sendReminderEmail(
  input: Parameters<typeof encodeReminderEmail>[0],
  call: GmailRequest = request,
): Promise<{ status: "sent"; gmailMessageId: string } | { status: "rejected" | "uncertain"; reason?: string }> {
  // Fail before POST if the sender is wrong or the content is unsafe.
  try { await assertReminderMailbox(call); } catch (error) {
    return failedDelivery(error instanceof MailboxCheckError ? error.diagnostic : { code: "connection_failed" }, "mailbox");
  }
  const raw = encodeReminderEmail(input);
  try {
    const response = await call("/gmail/v1/users/me/messages/send", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ raw }),
    });
    // A proxy timeout (including HTTP 408) can occur after Gmail accepted mail.
    if (!response.ok) return failedDelivery(
      await diagnoseMailResponse(response), "send",
      ![400, 401, 403, 404, 413, 415, 422, 429].includes(response.status),
    );
    const message = object(await response.json());
    if (typeof message.id !== "string" || !/^[A-Za-z0-9_-]{1,200}$/.test(message.id)) {
      return failedDelivery({ code: "invalid_response" }, "send", true);
    }
    return { status: "sent", gmailMessageId: message.id };
  } catch {
    // A timeout or lost response can mean Gmail already sent it. Never retry here.
    return failedDelivery({ code: "connection_failed" }, "send", true);
  }
}

export async function findSentReminder(token: string, call: GmailRequest = request) {
  await assertReminderMailbox(call);
  const messageId = reminderMessageId(token);
  const query = new URLSearchParams({ q: `in:sent rfc822msgid:${messageId}`, maxResults: "2" });
  const response = await call(`/gmail/v1/users/me/messages?${query}`, { method: "GET" });
  if (!response.ok) throw new Error("Sent-mail verification unavailable");
  const list = object(await response.json());
  if (list.messages === undefined && list.resultSizeEstimate === 0) return null;
  if (!Array.isArray(list.messages)) throw new Error("Invalid sent-mail verification");
  if (list.messages.length === 0) return null;
  if (list.messages.length !== 1 || list.nextPageToken) throw new Error("Ambiguous sent-mail verification");
  const id = object(list.messages[0]).id;
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,200}$/.test(id)) throw new Error("Invalid sent-mail verification");
  const detail = await call(`/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=Message-ID`, { method: "GET" });
  if (!detail.ok) throw new Error("Sent-mail verification unavailable");
  const message = object(await detail.json());
  const headers = object(message.payload).headers;
  if (!Array.isArray(message.labelIds) || !message.labelIds.includes("SENT") ||
      !Array.isArray(headers) || !headers.some(value => {
        const header = object(value);
        return typeof header.name === "string" && header.name.toLowerCase() === "message-id" && header.value === messageId;
      })) return null;
  if (typeof message.internalDate !== "string" || !/^\d{10,16}$/.test(message.internalDate)) throw new Error("Sent-mail timestamp unavailable");
  const at = new Date(Number(message.internalDate));
  if (!Number.isFinite(at.getTime())) throw new Error("Sent-mail timestamp unavailable");
  return { gmailMessageId: id, sentAt: at };
}
