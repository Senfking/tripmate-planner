// Verified pre-arrival forms (digital arrival cards) by destination.
//
// The AI entry-requirements lookup tends to miss these: it answers "no visa
// needed" and stops, while the traveller still can't board or clear
// immigration without the card. This list is the source of truth for the
// countries in it. Each entry was checked against the official portal or an
// embassy page; re-check before changing one, and add a country only after
// the same check. Last verified: Dec 2026.
//
//  TH  TDAC: all non-Thai nationals, by air, land or sea, children
//      included, every entry, within 3 days before arrival. Free.
//      Mandatory since 1 May 2025 (replaced the paper TM6).
//  SG  SG Arrival Card: all travellers, Singapore residents included,
//      within 3 days before arrival (arrival day counts). Free. Not needed
//      when transiting without clearing immigration.
//  MY  MDAC: foreign visitors, within 3 days before arrival. Free.
//      Singapore citizens are exempt.
//  PH  eTravel: all arriving passengers, Filipinos included, within 72
//      hours before arrival. Free. Airlines may check it at boarding.
//  ID  All Indonesia: foreign visitors, within 3 days before arrival. Free.
//      Covers immigration, customs and health in one form.

import type { EntryRequirementDoc, EntryRequirementsResult } from "@/hooks/useEntryRequirements";

export interface EntryForm {
  /** Name shown to the traveller; also the acknowledgement key. Keep stable. */
  name: string;
  /** Official portal, the only place to fill it in. */
  url: string;
  /** What to do, in one or two plain sentences. */
  description: string;
  /** Short timing line for the to-do row. */
  when: string;
  /** Passports that don't need it (ISO 3166-1 alpha-2). */
  exempt: string[];
  /** Matches the AI's names for the same form, so it isn't listed twice. */
  matches: RegExp;
}

export const ENTRY_FORMS: Record<string, EntryForm> = {
  TH: {
    name: "Thailand Digital Arrival Card (TDAC)",
    url: "https://tdac.immigration.go.th",
    description:
      "Everyone who isn't Thai fills it in online, children included, for every entry by air, land or sea. Show the QR code at immigration.",
    when: "Within 3 days before you arrive · free · one per traveller",
    exempt: ["TH"],
    matches: /\btdac\b|arrival card|tm\.?\s?6|immigration (?:card|form)/i,
  },
  SG: {
    name: "SG Arrival Card",
    url: "https://eservices.ica.gov.sg/sgarrivalcard/",
    description:
      "Everyone entering Singapore submits it online, residents included. Not needed if you transit without passing immigration.",
    when: "Within 3 days before you arrive · free · one per traveller",
    exempt: [],
    matches: /\bsgac\b|arrival card|health declaration/i,
  },
  MY: {
    name: "Malaysia Digital Arrival Card (MDAC)",
    url: "https://imigresen-online.imi.gov.my/mdac/main",
    description: "Foreign visitors submit it online before arriving. Singapore citizens don't need it.",
    when: "Within 3 days before you arrive · free · one per traveller",
    exempt: ["MY", "SG"],
    matches: /\bmdac\b|arrival card/i,
  },
  PH: {
    name: "Philippines eTravel registration",
    url: "https://etravel.gov.ph",
    description:
      "Every arriving passenger registers online and gets a QR code. Airlines may ask for it at boarding.",
    when: "Within 72 hours before you arrive · free · one per traveller",
    exempt: [],
    matches: /e-?travel|arrival card|one health pass/i,
  },
  ID: {
    name: "All Indonesia arrival card",
    url: "https://allindonesia.imigrasi.go.id",
    description:
      "Foreign visitors fill in one online form for immigration, customs and health before arriving. It isn't a visa.",
    when: "Within 3 days before you arrive · free · one per traveller",
    exempt: ["ID"],
    matches: /all indonesia|arrival card|e-?cd\b|customs declaration/i,
  },
};

/** The verified form this traveller needs for this destination, if any. */
export function entryFormFor(destinationIso: string | null | undefined, nationalities: (string | null | undefined)[]): EntryForm | null {
  const form = destinationIso ? ENTRY_FORMS[destinationIso.toUpperCase()] : undefined;
  if (!form) return null;
  const nats = nationalities.filter((n): n is string => !!n).map((n) => n.toUpperCase());
  // A traveller with an exempt passport (e.g. a Thai dual national) uses it.
  if (nats.some((n) => form.exempt.includes(n))) return null;
  return form;
}

export function isPassportDoc(doc: Pick<EntryRequirementDoc, "name">) {
  return /^passport(\s|$|:|\()/i.test(doc.name.trim());
}

/**
 * Put the verified form into the AI result: first among the documents,
 * marked official with its link, replacing the AI's own version of it, and
 * set as the required entry form so the panel never says "all clear".
 */
export function withVerifiedEntryForm(
  result: EntryRequirementsResult,
  destinationIso: string | null | undefined,
  nationalities: (string | null | undefined)[],
): EntryRequirementsResult {
  const form = entryFormFor(destinationIso, nationalities);
  if (!form) return result;
  const others = (result.documents_needed ?? []).filter((d) => !form.matches.test(d.name));
  const doc: EntryRequirementDoc = {
    name: form.name,
    description: form.description,
    mandatory: true,
    url: form.url,
    when: form.when,
    verified: true,
  };
  const passportAt = others.findIndex(isPassportDoc);
  const documents_needed = passportAt >= 0
    ? [...others.slice(0, passportAt + 1), doc, ...others.slice(passportAt + 1)]
    : [doc, ...others];
  return {
    ...result,
    documents_needed,
    entry_form_required: { type: form.name, url: form.url },
  };
}
