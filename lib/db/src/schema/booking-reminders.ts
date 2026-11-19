import { boolean, date, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const bookingReminderSettingsTable = pgTable("booking_reminder_settings", {
  id: text("id").primaryKey(),
  scopeStart: date("scope_start", { mode: "string" }).notNull(),
  lastPreparedAt: timestamp("last_prepared_at", { withTimezone: true }),
  preparationUnavailable: boolean("preparation_unavailable").notNull().default(false),
});

export const bookingRemindersTable = pgTable("booking_reminders", {
  formId: text("form_id").notNull(),
  submissionId: text("submission_id").notNull(),
  kind: text("kind").notNull().default("booking"),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull(),
  planner: text("planner").notNull(),
  status: text("status").notNull().default("draft"),
  recipient: text("recipient"),
  subject: text("subject"),
  body: text("body"),
  messageToken: text("message_token").notNull(),
  gmailMessageId: text("gmail_message_id"),
  reason: text("reason"),
  attemptedAt: timestamp("attempted_at", { withTimezone: true }),
  attemptCount: integer("attempt_count").notNull().default(0),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [primaryKey({ columns: [table.formId, table.submissionId] })]);

export const insertBookingReminderSchema = createInsertSchema(bookingRemindersTable);
export type InsertBookingReminder = z.infer<typeof insertBookingReminderSchema>;
export type BookingReminderRow = typeof bookingRemindersTable.$inferSelect;
