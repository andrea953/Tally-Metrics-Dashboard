import { pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

// Keep the source answer in Tally, not in this correction log.
export const referralCategoryCorrectionsTable = pgTable("referral_category_corrections", {
  formId: text("form_id").notNull(),
  submissionId: text("submission_id").notNull(),
  category: text("category").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.formId, table.submissionId] }),
]);

export const insertReferralCategoryCorrectionSchema = createInsertSchema(referralCategoryCorrectionsTable)
  .omit({ updatedAt: true });
export type InsertReferralCategoryCorrection = z.infer<typeof insertReferralCategoryCorrectionSchema>;
export type ReferralCategoryCorrection = typeof referralCategoryCorrectionsTable.$inferSelect;
