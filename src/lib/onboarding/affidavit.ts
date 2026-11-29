/**
 * Client Onboarding — intake facts → initial affidavit.
 *
 * Same generation pattern as the AI Drafting Studio (src/lib/drafting/templates.ts):
 * the document is a deterministic fill of the facts the attorney captured on the
 * intake form. No external AI call is made, so onboarding works offline. When the
 * SA LAW BRAIN / Firm Brain layer lands, `generateInitialAffidavit` is the seam
 * that gets swapped for a model call — the intake facts are already the prompt.
 */

import { formatSaDate, roleLabel, todayIso } from "~/lib/drafting/templates";
import type { DraftDocType } from "~/lib/drafting/templates";

export type ClientRole = "APPLICANT" | "PLAINTIFF";
export type OpponentRole = "RESPONDENT" | "DEFENDANT";

export const PROCEEDING_TYPES: {
  id: "APPLICATION" | "ACTION";
  name: string;
  clientRole: ClientRole;
  opponentRole: OpponentRole;
  blurb: string;
}[] = [
  {
    id: "APPLICATION",
    name: "Application (motion)",
    clientRole: "APPLICANT",
    opponentRole: "RESPONDENT",
    blurb: "Client brings the application on affidavit",
  },
  {
    id: "ACTION",
    name: "Action (summons)",
    clientRole: "PLAINTIFF",
    opponentRole: "DEFENDANT",
    blurb: "Client institutes action by summons",
  },
];

/** The facts the attorney captures on the intake form. */
export type IntakeFacts = {
  clientName: string;
  clientIdNumber: string;
  opponentName: string;
  court: string;
  natureOfDispute: string;
  keyDates: string;
  reliefSought: string;
};

export const EMPTY_INTAKE: IntakeFacts = {
  clientName: "",
  clientIdNumber: "",
  opponentName: "",
  court: "",
  natureOfDispute: "",
  keyDates: "",
  reliefSought: "",
};

/** Intake facts plus the file context the affidavit is written against. */
export type IntakeContext = IntakeFacts & {
  clientRole: ClientRole;
  opponentRole: OpponentRole;
  firmName: string;
  matterNumber: string; // the number it will be filed under, or "to be allocated"
  caseNumber: string;
  today: string; // ISO date (yyyy-mm-dd)
};

export type GeneratedAffidavit = {
  templateId: "INITAFF";
  templateName: string;
  docType: DraftDocType;
  title: string;
  content: string;
  generatedAt: string;
  mode: "online" | "offline";
  /** Deterministic, so a draft carries a short provenance token. */
  checksum: string;
  /** Intake fields still blank — the draft marks them for the attorney. */
  missing: string[];
};

// ── Formatting helpers (mirroring the drafting studio's block renderer) ──────

type BlockKind = "normal" | "centre" | "heading" | "rule";

type Block = { kind: BlockKind; text: string };

const n = (text: string): Block => ({ kind: "normal", text });
const c = (text: string): Block => ({ kind: "centre", text });
const h = (text: string): Block => ({ kind: "heading", text });
const rule = (): Block => ({ kind: "rule", text: "─".repeat(66) });

function centre(text: string, width = 66): string {
  if (!text) return "";
  const indent = Math.max(0, Math.floor((width - text.length) / 2));
  return " ".repeat(indent) + text;
}

function render(blocks: Block[]): string {
  return blocks
    .map((b) => {
      switch (b.kind) {
        case "centre":
          return centre(b.text);
        case "heading":
          return b.text.toUpperCase();
        default:
          return b.text;
      }
    })
    .join("\n");
}

/** Split a free-text answer into the paragraphs the attorney typed. */
function paragraphs(text: string): string[] {
  return text
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0);
}

function pad(party: string, role: string): number {
  return Math.max(2, 58 - (party.length + role.length));
}

// ── The affidavit ────────────────────────────────────────────────────────────

const FIELD_LABELS: Record<keyof IntakeFacts, string> = {
  clientName: "client name",
  clientIdNumber: "client ID number",
  opponentName: "opposing party",
  court: "court",
  natureOfDispute: "nature of dispute",
  keyDates: "key dates",
  reliefSought: "relief sought",
};

export function missingIntakeFields(facts: IntakeFacts): string[] {
  return (Object.keys(FIELD_LABELS) as (keyof IntakeFacts)[])
    .filter((key) => !facts[key]?.trim())
    .map((key) => FIELD_LABELS[key]!);
}

export function affidavitTitle(ctx: IntakeContext): string {
  const client = ctx.clientName.trim() || "Client";
  const opponent = ctx.opponentName.trim() || "Opposing party";
  return `Initial Affidavit — ${client} v ${opponent}`;
}

export function matterTitleFor(facts: IntakeFacts): string {
  const client = facts.clientName.trim();
  const opponent = facts.opponentName.trim();
  if (client && opponent) return `${client} v ${opponent}`;
  return client || opponent || "New matter";
}

function heading(ctx: IntakeContext): Block[] {
  const client = ctx.clientName.trim() || "Client";
  const opponent = ctx.opponentName.trim() || "Opposing party";
  const clientRole = roleLabel(ctx.clientRole);
  const opponentRole = roleLabel(ctx.opponentRole);

  return [
    c("IN THE " + (ctx.court.trim() || "COURT").toUpperCase()),
    c(`(Case number: ${ctx.caseNumber.trim() || "to be allocated"})`),
    { kind: "normal", text: "" },
    c("In the matter between:"),
    n(`    ${client.toUpperCase()}` + " ".repeat(pad(client, clientRole)) + clientRole),
    n("        and"),
    n(`    ${opponent.toUpperCase()}` + " ".repeat(pad(opponent, opponentRole)) + opponentRole),
    { kind: "normal", text: "" },
  ];
}

function firmFooter(ctx: IntakeContext): Block[] {
  return [
    { kind: "normal", text: "" },
    rule(),
    n(ctx.firmName || "Attorneys for the party"),
    n(`Attorneys for the ${roleLabel(ctx.clientRole).toLowerCase()}`),
    n(`Ref: ${ctx.matterNumber}`),
  ];
}

/**
 * Deterministic affidavit fill. The same intake facts always produce the same
 * document — no network, no model call. Blank intake fields are left as clearly
 * marked placeholders so nothing is silently invented.
 */
function build(ctx: IntakeContext): string {
  const client = ctx.clientName.trim() || "the client";
  const opponent = ctx.opponentName.trim() || "the opposing party";
  const clientRole = roleLabel(ctx.clientRole);
  const opponentRole = roleLabel(ctx.opponentRole);
  const idNumber = ctx.clientIdNumber.trim();
  const court = ctx.court.trim() || "the above-named court";

  const blocks: Block[] = [...heading(ctx), c("FOUNDING AFFIDAVIT")];

  let para = 0;
  const section = (title: string, items: string[], placeholder: string): Block[] => {
    const p = ++para;
    const out: Block[] = [{ kind: "normal", text: "" }, h(`${p}.  ${title}`)];
    if (items.length === 0) {
      out.push(n(`    ${p}.1  [${placeholder}]`));
    } else {
      items.forEach((item, i) => out.push(n(`    ${p}.${i + 1}  ${item}`)));
    }
    return out;
  };

  // 1 · Introduction
  blocks.push(
    ...section(
      "Introduction",
      [
        `I, the undersigned, ${client}, do hereby make oath and state as follows.`,
        `I am the ${clientRole.toLowerCase()} in this matter and the deponent to this affidavit. The facts stated in this affidavit are within my own knowledge unless I indicate otherwise.`,
        "I am duly authorised to depose to this affidavit.",
      ],
      "",
    ),
  );

  // 2 · The parties
  blocks.push(
    ...section(
      "The parties",
      [
        `The ${clientRole.toLowerCase()} is ${client}${
          idNumber ? `, holder of identity number ${idNumber},` : " (identity number to be confirmed)"
        } of such address as may be furnished to the Registrar.`,
        `The ${opponentRole.toLowerCase()} is ${opponent}, against whom the relief set out below is sought.`,
      ],
      "",
    ),
  );

  // 3 · Jurisdiction
  blocks.push(
    ...section(
      "Jurisdiction",
      [
        `This honourable court has jurisdiction to hear this matter: the ${opponentRole.toLowerCase()} resides, carries on business, or the cause of action arose within the area of jurisdiction of ${court}.`,
      ],
      "",
    ),
  );

  // 4 · Nature of the dispute
  blocks.push(
    ...section(
      "The nature of the dispute",
      paragraphs(ctx.natureOfDispute),
      "The nature of the dispute is to be recorded here — capture it on the intake form.",
    ),
  );

  // 5 · Chronology
  blocks.push(
    ...section(
      "The material chronology",
      paragraphs(ctx.keyDates).map((line) => `On or about ${line}`),
      "The key dates are to be recorded here — capture them on the intake form.",
    ),
  );

  // 6 · The relief sought
  const relief = paragraphs(ctx.reliefSought);
  const p = ++para;
  blocks.push(
    { kind: "normal", text: "" },
    h(`${p}.  The relief sought`),
    n(
      `    WHEREFORE the ${clientRole.toLowerCase()} prays for an order in the following terms:`,
    ),
  );
  if (relief.length === 0) {
    blocks.push(n("      (a)  [The relief sought is to be settled with the client.]"));
  } else {
    relief.forEach((item, i) => {
      const letter = String.fromCharCode(97 + (i % 26));
      blocks.push(n(`      (${letter})  ${item.replace(/^[a-z][).]\s*/i, "")}`));
    });
  }
  const nextLetter = String.fromCharCode(97 + Math.min(relief.length, 24));
  blocks.push(
    n(`      (${nextLetter})  costs of this application; and`),
    n("      further and/or alternative relief."),
  );

  // Attestation
  blocks.push(
    { kind: "normal", text: "" },
    rule(),
    n(`${clientRole.toUpperCase()}'S AFFIDAVIT`),
    { kind: "normal", text: "" },
    n("_______________________________"),
    n(`    ${client}`),
    n(`    ${clientRole}`),
    { kind: "normal", text: "" },
    n(
      `I certify that the deponent has acknowledged that he/she knows and understands the contents of this affidavit, that it was signed and sworn to before me at ${
        court.includes("—") ? court.split("—").pop()!.trim() : "Johannesburg"
      } on the date stated above, and that the regulations contained in Government Notice R1258 of 21 July 1972, as amended, have been complied with.`,
    ),
    { kind: "normal", text: "" },
    n("_______________________________"),
    n("    COMMISSIONER OF OATHS"),
    { kind: "normal", text: "" },
    rule(),
    n(`Prepared from the client intake record on ${formatSaDate(ctx.today)}.`),
    n("Draft for the attorney to settle before signature."),
    ...firmFooter(ctx),
  );

  return render(blocks);
}

function checksum(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) & 0xffffffff;
  }
  return (hash >>> 0).toString(16).padStart(8, "0").slice(0, 8);
}

export function generateInitialAffidavit(
  ctx: IntakeContext,
  mode: "online" | "offline",
): GeneratedAffidavit {
  const content = build(ctx);
  return {
    templateId: "INITAFF",
    templateName: "Initial Affidavit",
    docType: "PLEADING",
    title: affidavitTitle(ctx),
    content,
    generatedAt: new Date().toISOString(),
    mode,
    checksum: checksum(content),
    missing: missingIntakeFields(ctx),
  };
}

/** Build the context from intake facts plus the file defaults. */
export function contextFor(
  facts: IntakeFacts,
  opts: {
    clientRole: ClientRole;
    opponentRole: OpponentRole;
    firmName: string;
    matterNumber: string;
    today?: string;
  },
): IntakeContext {
  return {
    ...facts,
    clientRole: opts.clientRole,
    opponentRole: opts.opponentRole,
    firmName: opts.firmName,
    matterNumber: opts.matterNumber,
    caseNumber: "",
    today: opts.today ?? todayIso(),
  };
}
