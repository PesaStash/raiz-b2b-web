import type { KybDocument } from "../../types/usdKyb.ts";

/** Company uploads matched by the description saved at upload time. */
export const companyDocumentSlots = [
  {
    title: "Certificate of incorporation",
    helper: "From the CAC",
    purpose: "business_formation",
    requirement: "always",
  },
  {
    title: "Status report (Form CAC 1.1)",
    helper: "Shows directors and shareholders",
    purpose: "directors_registry",
    requirement: "always",
  },
  {
    title: "Memorandum and articles",
    helper: "The MEMART filed with the CAC. Not required for sole proprietorships.",
    purpose: "business_formation",
    requirement: "except_sole_prop",
  },
  {
    title: "Proof of business address",
    helper: "Utility bill or bank statement",
    purpose: "proof_of_address",
    requirement: "always",
  },
  {
    title: "Ownership structure chart",
    helper: "Show who owns the business and each owner’s percentage",
    purpose: "ownership_chart",
    // "optional" stays in the type so this can be flipped back without a UI change.
    requirement: "always" as "always" | "optional",
  },
  {
    title: "Proof of nature of business",
    helper:
      "Evidence of what your business does e.g business invoice. Required if you don’t provide a business website.",
    purpose: "proof_of_nature_of_business",
    requirement: "without_website",
  },
] as const;

export type CompanyDocumentSlot = (typeof companyDocumentSlots)[number];

export function businessWebsite(draft: Record<string, unknown> | undefined) {
  const profile = draft?.business_profile;
  const nested =
    profile !== null && typeof profile === "object" && !Array.isArray(profile)
      ? (profile as Record<string, unknown>).primary_website
      : undefined;
  const value =
    typeof nested === "string"
      ? nested
      : typeof draft?.primary_website === "string"
        ? draft.primary_website
        : "";
  return value.trim();
}

export function businessType(draft: Record<string, unknown> | undefined) {
  const profile = draft?.business_profile;
  const nested =
    profile !== null && typeof profile === "object" && !Array.isArray(profile)
      ? (profile as Record<string, unknown>).business_type
      : undefined;
  const value =
    typeof nested === "string"
      ? nested
      : typeof draft?.business_type === "string"
        ? draft.business_type
        : "";
  return value.trim();
}

export function isSoleProprietorship(draft: Record<string, unknown> | undefined) {
  const type = businessType(draft).toLowerCase().replace(/[\s-]+/g, "_");
  return type === "sole_prop" || type === "sole_proprietorship";
}

/**
 * Required while the API still lists `ownership_structure_attestation_or_document`.
 * Return true again once the backend no longer requires it.
 */
export function isOptionalOwnershipRequirement(_key: string) {
  return false;
}

/** The chart upload already covers this API key, so don’t list both. */
export function shownRequirements(keys: string[]) {
  if (!keys.includes("Ownership structure chart")) return keys;
  return keys.filter(
    (key) => key !== "ownership_structure_attestation_or_document",
  );
}

export function slotIsRequired(
  slot: CompanyDocumentSlot,
  draft: Record<string, unknown> | undefined,
) {
  if (slot.requirement === "always") return true;
  if (slot.requirement === "without_website") return !businessWebsite(draft);
  if (slot.requirement === "except_sole_prop") return !isSoleProprietorship(draft);
  return false;
}

/** Slot files are company documents. A person upload with the same description does not count. */
export function companyDocumentFor(
  documents: KybDocument[] | undefined,
  title: string,
) {
  return documents?.find(
    (document) => document.description === title && !document.associated_person_id,
  );
}

export function missingCompanyDocuments(
  documents: KybDocument[] | undefined,
  draft: Record<string, unknown> | undefined,
) {
  return companyDocumentSlots
    .filter(
      (slot) => slotIsRequired(slot, draft) && !companyDocumentFor(documents, slot.title),
    )
    .map((slot) => slot.title);
}

export function isCompanyDocumentRequirement(key: string) {
  return companyDocumentSlots.some((slot) => slot.title === key);
}

export function companyDocumentRequirementMessage(key: string) {
  if (key === "ownership_structure_attestation_or_document")
    return "Upload Ownership structure chart";
  const slot = companyDocumentSlots.find((item) => item.title === key);
  if (!slot) return undefined;
  if (slot.requirement === "without_website")
    return "Upload proof of nature of business, or add a business website.";
  return `Upload ${slot.title}`;
}
