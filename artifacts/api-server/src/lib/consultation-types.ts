export type ConsultationType = "ad_hoc" | "complimentary" | "unspecified";

/** Only the structured Relationship answer determines intake routing. */
export function consultationTypeFromRelationship(value: unknown): ConsultationType {
  const answer = Array.isArray(value) && value.length === 1 ? value[0] : value;
  if (typeof answer !== "string" || !answer.trim()) return "unspecified";
  const normalized = answer.normalize("NFKC").replace(/[’‘]/g, "'").trim()
    .replace(/\s+/g, " ").replace(/[.!]+$/, "").toLowerCase();
  return normalized === "i just have a couple of questions that i'm seeking advice on"
    ? "ad_hoc" : "complimentary";
}
