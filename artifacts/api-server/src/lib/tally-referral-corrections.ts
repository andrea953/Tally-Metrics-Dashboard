import { db, referralCategoryCorrectionsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { applyReferralCategoryCorrections, REFERRAL_SOURCE_CATEGORIES, sanitizeReferralSourceForReview, type ReferralSourceCategory } from "./tally-reporting";
import { TALLY_FORM_ID, type TallySourceHistory } from "./tally-source";

export async function withReferralCorrections(history: TallySourceHistory): Promise<TallySourceHistory> {
  const rows = await db.select({
    submissionId: referralCategoryCorrectionsTable.submissionId,
    category: referralCategoryCorrectionsTable.category,
  }).from(referralCategoryCorrectionsTable)
    .where(eq(referralCategoryCorrectionsTable.formId, TALLY_FORM_ID));
  const corrections = new Map<string, ReferralSourceCategory>();
  for (const row of rows) {
    if (!REFERRAL_SOURCE_CATEGORIES.includes(row.category as ReferralSourceCategory)) {
      throw new Error("Stored referral correction has an invalid category");
    }
    corrections.set(row.submissionId, row.category as ReferralSourceCategory);
  }
  const records = applyReferralCategoryCorrections(history.records, corrections).map(record => ({
    ...record,
    ...(record.referralSourceReviewed && !record.referralSourceAnswer ? {
      referralSourceAnswer: sanitizeReferralSourceForReview(
        record.answers.find(answer => answer.question === "Referral source")?.answer,
      ),
    } : {}),
  }));
  return { ...history, records };
}
