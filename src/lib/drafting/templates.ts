/**
 * AI Drafting Studio — template library and deterministic fill engine.
 *
 * Generation is intentionally deterministic: the template text is filled from the
 * matter's own facts (parties, court, case number, firm) plus any instructions the
 * attorney adds. No external AI call is made, so drafting works offline. When the
 * SA LAW BRAIN / Firm Brain generation layer lands, `generateDraft` is the single
 * seam that gets swapped for a model call — the prompt it builds is already the
 * model prompt.
 */

export type DraftDocType = "PLEADING" | "EVIDENCE" | "CORRESPONDENCE";

export type DraftContext = {
  matterNumber: string;
  matterTitle: string;
  firmName: string;
  court: string;
  caseNumber: string;
  caseType: string;
  judge: string;
  clientName: string;
  clientRole: string;
  opponentName: string;
  opponentRole: string;
  today: string; // ISO date (yyyy-mm-dd)
};

export const PARTY_ROLES = [
  "PLAINTIFF",
  "DEFENDANT",
  "APPLICANT",
  "RESPONDENT",
  "THIRD_PARTY",
] as const;

const ROLE_LABEL: Record<string, string> = {
  PLAINTIFF: "Plaintiff",
  DEFENDANT: "Defendant",
  APPLICANT: "Applicant",
  RESPONDENT: "Respondent",
  THIRD_PARTY: "Third Party",
};

export function roleLabel(role: string): string {
  return ROLE_LABEL[role] ?? "Party";
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "2026-08-13" → "13 August 2026" (stable across server and client). */
export function formatSaDate(iso: string): string {
  const [y, m, d] = iso.split("-").map((n) => Number(n));
  if (!y || !m || !d) return iso;
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

// ── Formatting helpers ───────────────────────────────────────────────────────

type BlockKind = "normal" | "centre" | "heading" | "rule";

type Block = { kind: BlockKind; text: string };

const n = (text: string): Block => ({ kind: "normal", text });
const c = (text: string): Block => ({ kind: "centre", text });
const h = (text: string): Block => ({ kind: "heading", text });
const rule = (): Block => ({ kind: "rule", text: "─".repeat(66) });

/**
 * Court / case-number / parties heading used by every pleading in the studio.
 * Follows the layout of an SA High Court pleading: court, case number, then the
 * two parties in the "A / B" convention with the party's role beside each name.
 */
function pleadingHeading(ctx: DraftContext): Block[] {
  const client = ctx.clientName || "Client";
  const opponent = ctx.opponentName || "Opposing party";
  const clientRole = roleLabel(ctx.clientRole);
  const opponentRole = roleLabel(ctx.opponentRole);

  const blocks: Block[] = [
    c("IN THE " + (ctx.court || "COURT").toUpperCase()),
    c(`(Case number: ${ctx.caseNumber || "to be allocated"})`),
    { kind: "normal", text: "" },
  ];

  // In convention: applicant/plaintiff on top, respondent/defendant below.
  const clientIsInitiator = ["PLAINTIFF", "APPLICANT"].includes(ctx.clientRole);
  if (clientIsInitiator) {
    blocks.push(c("In the matter between:"));
    blocks.push(n(`    ${client.toUpperCase()}` + " ".repeat(pad(client, clientRole)) + clientRole));
    blocks.push(n("        and"));
    blocks.push(n(`    ${opponent.toUpperCase()}` + " ".repeat(pad(opponent, opponentRole)) + opponentRole));
  } else {
    blocks.push(c("In the matter between:"));
    blocks.push(n(`    ${opponent.toUpperCase()}` + " ".repeat(pad(opponent, opponentRole)) + opponentRole));
    blocks.push(n("        and"));
    blocks.push(n(`    ${client.toUpperCase()}` + " ".repeat(pad(client, clientRole)) + clientRole));
  }
  blocks.push({ kind: "normal", text: "" });
  return blocks;
}

/** Pad so the party role sits in a right-hand column (min one space). */
function pad(party: string, role: string): number {
  const line = party.length + role.length;
  return Math.max(2, 58 - line);
}

function firmFooter(ctx: DraftContext): Block[] {
  return [
    { kind: "normal", text: "" },
    rule(),
    n(ctx.firmName || "Attorneys for the party"),
    n("Attorneys for the above-named party"),
    n(`Ref: ${ctx.matterNumber}`),
  ];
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

function centre(text: string, width = 66): string {
  if (!text) return "";
  const indent = Math.max(0, Math.floor((width - text.length) / 2));
  return " ".repeat(indent) + text;
}

// ── Template definitions ─────────────────────────────────────────────────────

export type DraftTemplate = {
  id: string;
  /** Short name shown in the selector. */
  name: string;
  /** Full document title used for the saved Document record. */
  documentTitle: (ctx: DraftContext) => string;
  docType: DraftDocType;
  blurb: string;
  /** Default instruction text shown in the prompt pane (editable). */
  instruction: (ctx: DraftContext) => string;
  build: (ctx: DraftContext, instructions: string) => string;
};

function factsSentence(ctx: DraftContext): string {
  const client = ctx.clientName || "the client";
  const opponent = ctx.opponentName || "the opposing party";
  return `${client} (${roleLabel(ctx.clientRole).toLowerCase()}) and ${opponent} (${roleLabel(
    ctx.opponentRole,
  ).toLowerCase()}) in ${ctx.court || "the court"} under case number ${
    ctx.caseNumber || "(to be allocated)"
  }`;
}

export const TEMPLATES: DraftTemplate[] = [
  {
    id: "POC",
    name: "Particulars of Claim",
    docType: "PLEADING",
    blurb: "Combined summons body: parties, jurisdiction, claim and prayer.",
    documentTitle: (ctx) =>
      `Particulars of Claim — ${ctx.clientName || "Plaintiff"} v ${ctx.opponentName || "Defendant"}`,
    instruction: (ctx) =>
      `Draft the Particulars of Claim in the action between ${ctx.clientName} and ${ctx.opponentName}. ` +
      `Plead jurisdiction, the contract or cause of action, the breach, the amount claimed and the prayer. ` +
      `Court: ${ctx.court}. Case number: ${ctx.caseNumber || "to be allocated"}.`,
    build: (ctx, instructions) => {
      const claimAmount = "R 0,00";
      const blocks: Block[] = [
        ...pleadingHeading(ctx),
        c("PARTICULARS OF CLAIM"),
        { kind: "normal", text: "" },
        h("1.  The parties"),
        n(
          `    1.1  The ${roleLabel(ctx.clientRole)} is ${
            ctx.clientName || "the plaintiff"
          }, a party with standing in this honourable court.`,
        ),
        n(
          `    1.2  The ${roleLabel(
            ctx.opponentRole,
          )} is ${ctx.opponentName || "the defendant"}, the party against whom relief is sought.`,
        ),
        { kind: "normal", text: "" },
        h("2.  Jurisdiction"),
        n(
          `    2.1  This honourable court has jurisdiction to hear the matter: the ${
            ctx.opponentRole === "DEFENDANT" ? "defendant" : "respondent"
          } resides, carries on business or the cause of action arose within its area of jurisdiction.`,
        ),
        n(
          `    2.2  The amount claimed falls within the monetary jurisdiction of ${ctx.court || "this court"}.`,
        ),
        { kind: "normal", text: "" },
        h("3.  The cause of action"),
        n(
          "    3.1  The parties concluded an agreement in terms of which the " +
            `${roleLabel(ctx.clientRole).toLowerCase()} would render performance and the ` +
            `${roleLabel(ctx.opponentRole).toLowerCase()} would pay the agreed consideration.`,
        ),
        n("    3.2  A written agreement is attached as annexure \"POC1\"."),
        n(
          `    3.3  The ${roleLabel(ctx.opponentRole).toLowerCase()} breached the agreement by failing to pay the agreed amount when it fell due.`,
        ),
        { kind: "normal", text: "" },
        h("4.  Amount claimed"),
        n(`    4.1  The amount owing and payable is ${claimAmount}.`),
        n(
          "    4.2  Interest is claimed at the prescribed rate from the date of demand to date of payment.",
        ),
        n("    4.3  Costs of suit are claimed on the appropriate scale."),
        { kind: "normal", text: "" },
        h("5.  Prayer"),
        n(
          `    WHEREFORE the ${roleLabel(ctx.clientRole).toLowerCase()} prays for judgment against the ${roleLabel(
            ctx.opponentRole,
          ).toLowerCase()} for:`,
        ),
        n("      (a)  payment of the amount claimed;"),
        n("      (b)  interest at the prescribed rate;"),
        n("      (c)  costs of suit;"),
        n("      (d)  further and/or alternative relief."),
        { kind: "normal", text: "" },
        rule(),
        n(`Dated at Johannesburg on ${formatSaDate(ctx.today)}.`),
        ...firmFooter(ctx),
      ];
      if (instructions.trim()) {
        blocks.push({ kind: "normal", text: "" }, rule(), n("ATTORNEY'S NOTE (drafting instructions)"), n(instructions.trim()));
      }
      return render(blocks);
    },
  },
  {
    id: "PLEA",
    name: "Plea",
    docType: "PLEADING",
    blurb: "Defendant's plea: response to each allegation, admissions and denials.",
    documentTitle: (ctx) =>
      `Plea — ${ctx.opponentName || "Defendant"} in ${ctx.clientName || "Plaintiff"} v ${ctx.opponentName || "Defendant"}`,
    instruction: (ctx) =>
      `Draft the Plea for ${ctx.clientName} in answer to the ${roleLabel(ctx.opponentRole).toLowerCase()}'s particulars of claim. ` +
      `Address each allegation, state the admissions and denials, and plead any special plea or confession and avoidance. ` +
      `Court: ${ctx.court}. Case number: ${ctx.caseNumber || "to be allocated"}.`,
    build: (ctx, instructions) => {
      const blocks: Block[] = [
        ...pleadingHeading(ctx),
        c("PLEA"),
        { kind: "normal", text: "" },
        n(
          `The ${roleLabel(ctx.clientRole)} pleads to the ${roleLabel(
            ctx.opponentRole,
          )}'s particulars of claim as follows:`,
        ),
        { kind: "normal", text: "" },
        h("Ad paragraph 1 (the parties)"),
        n("    1.  The contents of this paragraph are admitted."),
        { kind: "normal", text: "" },
        h("Ad paragraph 2 (jurisdiction)"),
        n(
          `    2.  The contents of this paragraph are denied. The ${roleLabel(
            ctx.clientRole,
          ).toLowerCase()} puts the ${roleLabel(ctx.opponentRole).toLowerCase()} to the proof thereof.`,
        ),
        { kind: "normal", text: "" },
        h("Ad paragraph 3 (the cause of action)"),
        n(
          "    3.  Save for admitting the conclusion of an agreement, the contents of this paragraph are denied.",
        ),
        n(
          `    3.1  It is specifically denied that the ${roleLabel(ctx.opponentRole).toLowerCase()} performed in terms of the agreement.`,
        ),
        n(
          `    3.2  It is denied that any amount is owing and payable to the ${roleLabel(
            ctx.opponentRole,
          ).toLowerCase()}, who is put to the proof thereof.`,
        ),
        { kind: "normal", text: "" },
        h("Ad paragraphs 4 and 5 (amount and prayer)"),
        n(
          `    4.  The contents of these paragraphs are denied, and the ${roleLabel(
            ctx.opponentRole,
          ).toLowerCase()} is put to the proof thereof.`,
        ),
        { kind: "normal", text: "" },
        h("Special plea: prescription"),
        n(
          "    5.  In the event that it is found that a debt is owing (which is denied), the claim has prescribed in terms of section 11 of the Prescription Act 68 of 1969 and is extinguished.",
        ),
        { kind: "normal", text: "" },
        n(
          `    WHEREFORE the ${roleLabel(ctx.clientRole).toLowerCase()} prays that the ${roleLabel(
            ctx.opponentRole,
          ).toLowerCase()}'s claim be dismissed with costs.`,
        ),
        { kind: "normal", text: "" },
        rule(),
        n(`Dated at Johannesburg on ${formatSaDate(ctx.today)}.`),
        ...firmFooter(ctx),
      ];
      if (instructions.trim()) {
        blocks.push(
          { kind: "normal", text: "" },
          rule(),
          n("ATTORNEY'S NOTE (drafting instructions)"),
          n(instructions.trim()),
        );
      }
      return render(blocks);
    },
  },
  {
    id: "NOM",
    name: "Notice of Motion",
    docType: "PLEADING",
    blurb: "Long-form motion: notice, founding affidavit and the order sought.",
    documentTitle: (ctx) =>
      `Notice of Motion — ${ctx.clientName || "Applicant"} v ${ctx.opponentName || "Respondent"}`,
    instruction: (ctx) =>
      `Draft a Notice of Motion for ${ctx.clientName} as applicant against ${ctx.opponentName} as respondent. ` +
      `Set out the order sought, the affidavits in support, and the time limits for opposing. ` +
      `Court: ${ctx.court}. Case number: ${ctx.caseNumber || "to be allocated"}.`,
    build: (ctx, instructions) => {
      const court = ctx.court || "Court";
      const weeks = court.toUpperCase().includes("MAGISTRATE") ? "10" : "15";
      const blocks: Block[] = [
        ...pleadingHeading(ctx),
        c("NOTICE OF MOTION"),
        { kind: "normal", text: "" },
        n(
          `TAKE NOTICE that application will be made to the above-named court on a date and at a time to be `
            + `determined by the Registrar, for an order in the following terms:`,
        ),
        { kind: "normal", text: "" },
        h("1.  The order sought"),
        n(
          "    1.1  That the respondent be ordered to comply with its obligations in terms of the agreement "
            + "annexed to the founding affidavit.",
        ),
        n("    1.2  That the respondent pay the costs of this application."),
        n("    1.3  That the applicant be granted further and/or alternative relief."),
        { kind: "normal", text: "" },
        h("2.  The affidavits"),
        n("    The applicant's founding affidavit is filed herewith, together with the annexures referred to in it."),
        { kind: "normal", text: "" },
        h("3.  Notice of intention to oppose"),
        n(
          `    The respondent shall, within ${weeks} days of service of this notice, deliver a notice of intention to oppose, `
            + "and thereafter an answering affidavit within the period allowed by the rules.",
        ),
        { kind: "normal", text: "" },
        rule(),
        n(`Dated at Johannesburg on ${formatSaDate(ctx.today)}.`),
        ...firmFooter(ctx),
        { kind: "normal", text: "" },
        rule(),
        c("TO: THE REGISTRAR OF THE ABOVE-NAMED COURT"),
        c(`AND TO: ${(ctx.opponentName || "THE RESPONDENT").toUpperCase()}`),
        c(`The ${roleLabel(ctx.opponentRole)}`),
        n(`Served by the Sheriff or the attorney of record.`),
      ];
      if (instructions.trim()) {
        blocks.push(
          { kind: "normal", text: "" },
          rule(),
          n("ATTORNEY'S NOTE (drafting instructions)"),
          n(instructions.trim()),
        );
      }
      return render(blocks);
    },
  },
  {
    id: "ANSAFF",
    name: "Answering Affidavit",
    docType: "PLEADING",
    blurb: "Respondent's answering affidavit: statement of facts and point in limine.",
    documentTitle: (ctx) =>
      `Answering Affidavit — ${ctx.clientName || "Respondent"} in ${ctx.opponentName || "Applicant"} v ${ctx.clientName || "Respondent"}`,
    instruction: (ctx) =>
      `Draft ${ctx.clientName}'s answering affidavit opposing the application by ${ctx.opponentName}. ` +
      `Deal with each paragraph of the founding affidavit, raise a point in limine if applicable, and set out the facts ` +
      `on which the opposition rests. Court: ${ctx.court}. Case number: ${ctx.caseNumber || "to be allocated"}.`,
    build: (ctx, instructions) => {
      const blocks: Block[] = [
        ...pleadingHeading(ctx),
        c("ANSWERING AFFIDAVIT"),
        { kind: "normal", text: "" },
        n(`I, the undersigned, ${ctx.clientName || "the deponent"}, declare under oath as follows:`),
        { kind: "normal", text: "" },
        h("1.  Introduction"),
        n("    1.1  I am the respondent in this application and I am duly authorised to depose to this affidavit."),
        n("    1.2  The facts stated below are within my own knowledge unless I indicate otherwise."),
        { kind: "normal", text: "" },
        h("2.  Point in limine: no cause of action"),
        n(
          "    2.1  The founding affidavit discloses no cause of action on which the relief sought can be granted, "
            + "and the application should be dismissed on that ground alone.",
        ),
        { kind: "normal", text: "" },
        h("3.  Answer to the founding affidavit"),
        n(
          "    3.1  Ad paragraph 1 thereof: the contents are noted where they reflect the identities of the parties, "
            + "and are otherwise denied.",
        ),
        n(
          "    3.2  Ad paragraph 2 thereof: the contents are denied. The applicant must prove the facts alleged at trial "
            + "and does not approach this court with clean hands.",
        ),
        { kind: "normal", text: "" },
        h("4.  The facts relied upon"),
        n(
          `    4.1  ${ctx.clientName || "The respondent"} complied with every obligation that had fallen due, as appears from `
            + "annexure \"RA1\".",
        ),
        n(
          "    4.2  Any delay in performance was caused by the applicant's own conduct in withholding required information.",
        ),
        { kind: "normal", text: "" },
        h("5.  Costs"),
        n("    5.1  There is no reason why costs should not follow the result."),
        { kind: "normal", text: "" },
        n("    WHEREFORE the respondent prays that the application be dismissed with costs."),
        { kind: "normal", text: "" },
        rule(),
        n(`Dated at Johannesburg on ${formatSaDate(ctx.today)}.`),
        { kind: "normal", text: "" },
        n("    _______________________________"),
        n(`    ${ctx.clientName || "Deponent"}`),
        n(`    ${roleLabel(ctx.clientRole)}`),
        { kind: "normal", text: "" },
        n(
          "I certify that the deponent has acknowledged that he/she knows and understands the contents of this affidavit, "
            + "that it was signed and sworn to before me at Johannesburg on the date stated above, and that the regulations "
            + "contained in Government Notice R1258 of 21 July 1972, as amended, have been complied with.",
        ),
        { kind: "normal", text: "" },
        n("    _______________________________"),
        n("    COMMISSIONER OF OATHS"),
        ...firmFooter(ctx),
      ];
      if (instructions.trim()) {
        blocks.push(
          { kind: "normal", text: "" },
          rule(),
          n("ATTORNEY'S NOTE (drafting instructions)"),
          n(instructions.trim()),
        );
      }
      return render(blocks);
    },
  },
  {
    id: "HEADS",
    name: "Heads of Argument",
    docType: "PLEADING",
    blurb: "Argument structure with the authorities and the order sought.",
    documentTitle: (ctx) =>
      `Heads of Argument — ${ctx.clientName || "Party"} in ${ctx.matterTitle}`,
    instruction: (ctx) =>
      `Draft heads of argument for ${ctx.clientName}. Set out the issues, the argument under each heading, ` +
      `the authorities relied on and the order sought. Court: ${ctx.court}. Case number: ${ctx.caseNumber || "to be allocated"}.`,
    build: (ctx, instructions) => {
      const blocks: Block[] = [
        ...pleadingHeading(ctx),
        c(`HEADS OF ARGUMENT ON BEHALF OF ${(ctx.clientName || "THE PARTY").toUpperCase()}`),
        { kind: "normal", text: "" },
        h("1.  The issues"),
        n(
          "    1.1  The issues for determination are (i) whether the party seeking relief has made out a case on the papers, "
            + "and (ii) whether costs should follow the result.",
        ),
        { kind: "normal", text: "" },
        h("2.  The facts"),
        n(`    2.1  The facts appear from the affidavits. Briefly: ${factsSentence(ctx)}.`),
        { kind: "normal", text: "" },
        h("3.  The law"),
        n(
          "    3.1  A party seeking final relief on affidavit must satisfy the court that the facts are such that "
            + "the relief can be granted on the papers (Plascon-Evans Paints Ltd v Van Riebeeck Paints (Pty) Ltd 1984 (3) SA 623 (A)).",
        ),
        n(
          "    3.2  Where the facts are disputed, the court decides the matter on the respondent's version unless it is "
            + "so far-fetched that it can be rejected out of hand.",
        ),
        { kind: "normal", text: "" },
        h("4.  Application of the law to the facts"),
        n(
          "    4.1  Applying the test, the affidavits filed on behalf of this party disclose a clear and undisputed "
            + "entitlement to the relief sought.",
        ),
        { kind: "normal", text: "" },
        h("5.  The order sought"),
        n("    5.1  It is submitted that the order set out in the notice of motion should be granted, with costs."),
        { kind: "normal", text: "" },
        rule(),
        n(`Dated at Johannesburg on ${formatSaDate(ctx.today)}.`),
        ...firmFooter(ctx),
        { kind: "normal", text: "" },
        rule(),
        h("Authorities relied upon"),
        n("    Plascon-Evans Paints Ltd v Van Riebeeck Paints (Pty) Ltd 1984 (3) SA 623 (A)"),
        n("    National Director of Public Prosecutions v Zuma 2009 (2) SA 277 (SCA)"),
      ];
      if (instructions.trim()) {
        blocks.push(
          { kind: "normal", text: "" },
          rule(),
          n("ATTORNEY'S NOTE (drafting instructions)"),
          n(instructions.trim()),
        );
      }
      return render(blocks);
    },
  },
  {
    id: "LOD",
    name: "Letter of Demand",
    docType: "CORRESPONDENCE",
    blurb: "Formal demand with the amount, the deadline and the consequences.",
    documentTitle: (ctx) =>
      `Letter of Demand — ${ctx.matterNumber}`,
    instruction: (ctx) =>
      `Draft a letter of demand from ${ctx.firmName} to ${ctx.opponentName} on behalf of ${ctx.clientName}. ` +
      `Demand performance, state the amount and a reasonable deadline (10 court days), and note the consequences of non-compliance.`,
    build: (ctx, instructions) => {
      const blocks: Block[] = [
        n(ctx.firmName || "Attorneys"),
        n("Attorneys, Conveyancers and Notaries"),
        n(""),
        n(
          `Ref: ${ctx.matterNumber}` +
            (ctx.caseNumber ? `            Case no: ${ctx.caseNumber}` : ""),
        ),
        n(`Date: ${formatSaDate(ctx.today)}`),
        { kind: "normal", text: "" },
        n(`TO: ${ctx.opponentName || "The party"}`),
        n(`    ${roleLabel(ctx.opponentRole)} in the above matter`),
        n("    By electronic mail and by hand"),
        { kind: "normal", text: "" },
        n("Dear Sir / Madam"),
        { kind: "normal", text: "" },
        h(
          `RE: FORMAL DEMAND — ${(ctx.clientName || "OUR CLIENT").toUpperCase()} / ${
            (ctx.opponentName || "YOU").toUpperCase()
          }${ctx.court ? ` — ${ctx.court}` : ""}`,
        ),
        { kind: "normal", text: "" },
        n(
          `1.  We act on behalf of ${ctx.clientName || "our client"}, who is the ${roleLabel(
            ctx.clientRole,
          ).toLowerCase()} in this matter (our ref ${ctx.matterNumber}).`,
        ),
        n(
          "2.  In terms of the agreement between our client and you, you were obliged to render performance on or before the agreed date.",
        ),
        n("3.  You have failed and/or refused to do so notwithstanding demand."),
        n(
          "4.  Our client accordingly holds you liable for payment of the amount of R 0,00, together with interest at the prescribed rate.",
        ),
        n(
          "5.  Demand is hereby made that you comply within 10 (ten) court days of the date of this letter, failing which:",
        ),
        n("    5.1  our client will institute legal proceedings against you without further notice;"),
        n(
          "    5.2  the costs of such proceedings, including attorney and client costs where applicable, will be claimed from you; and",
        ),
        n("    5.3  interest and any other damages suffered will be claimed."),
        n(
          "6.  Should you wish to avoid litigation, please contact the writer within the period stated above so that payment arrangements can be discussed.",
        ),
        n("7.  All of our client's rights remain reserved."),
        { kind: "normal", text: "" },
        n("Yours faithfully"),
        { kind: "normal", text: "" },
        n(""),
        n("_______________________________"),
        n(ctx.firmName || "Attorneys for the client"),
      ];
      if (instructions.trim()) {
        blocks.push(
          { kind: "normal", text: "" },
          rule(),
          n("ATTORNEY'S NOTE (drafting instructions)"),
          n(instructions.trim()),
        );
      }
      return render(blocks);
    },
  },
  {
    id: "SETTLE",
    name: "Settlement Agreement",
    docType: "CORRESPONDENCE",
    blurb: "Full and final settlement: payment terms, breach and confidentiality.",
    documentTitle: (ctx) =>
      `Settlement Agreement — ${ctx.clientName || "Party"} and ${ctx.opponentName || "Party"}`,
    instruction: (ctx) =>
      `Draft a settlement agreement between ${ctx.clientName} and ${ctx.opponentName} recording a full and final `
      + `settlement of ${ctx.matterTitle}. Include payment terms, breach, confidentiality and costs. `
      + `Matter: ${ctx.matterNumber}.`,
    build: (ctx, instructions) => {
      const blocks: Block[] = [
        c("SETTLEMENT AGREEMENT"),
        { kind: "normal", text: "" },
        n(
          `Entered into between ${ctx.clientName || "Party A"} (the "${roleLabel(
            ctx.clientRole,
          )}") and ${ctx.opponentName || "Party B"} (the "${roleLabel(ctx.opponentRole)}"), on ${formatSaDate(ctx.today)}.`,
        ),
        { kind: "normal", text: "" },
        h("1.  Background"),
        n(
          `    1.1  The parties are engaged in litigation in ${ctx.court || "the court"}${
            ctx.caseNumber ? ` under case number ${ctx.caseNumber}` : ""
          } (the "proceedings").`,
        ),
        n(
          `    1.2  The parties have agreed to settle the proceedings on the terms set out below, without admission of liability.`,
        ),
        { kind: "normal", text: "" },
        h("2.  Settlement amount"),
        n("    2.1  The respondent shall pay the applicant the sum of R 0,00 in full and final settlement of all claims."),
        n("    2.2  Payment shall be made into the trust account of the applicant's attorneys within 10 court days of signature."),
        { kind: "normal", text: "" },
        h("3.  Breach"),
        n(
          "    3.1  Should either party fail to comply with these terms, the aggrieved party may, without further notice, "
            + "enforce the agreement as an order of court.",
        ),
        { kind: "normal", text: "" },
        h("4.  Confidentiality"),
        n(
          "    4.1  The terms of this agreement are confidential and may not be disclosed to any third party other than "
            + "the parties' professional advisers.",
        ),
        { kind: "normal", text: "" },
        h("5.  Costs"),
        n("    5.1  Each party shall bear its own costs, unless otherwise stated."),
        { kind: "normal", text: "" },
        h("6.  Whole agreement"),
        n("    6.1  This agreement constitutes the whole of the agreement between the parties."),
        { kind: "normal", text: "" },
        rule(),
        n(`Signed at Johannesburg on ${formatSaDate(ctx.today)}.`),
        { kind: "normal", text: "" },
        n("_____________________________" + "        " + "_____________________________"),
        n(`${ctx.clientName || "Party A"}`.padEnd(34) + `${ctx.opponentName || "Party B"}`),
      ];
      if (instructions.trim()) {
        blocks.push(
          { kind: "normal", text: "" },
          rule(),
          n("ATTORNEY'S NOTE (drafting instructions)"),
          n(instructions.trim()),
        );
      }
      return render(blocks);
    },
  },
];

export function getTemplate(id: string): DraftTemplate | undefined {
  return TEMPLATES.find((t) => t.id === id);
}

// ── Prompt building and deterministic generation ─────────────────────────────

/** The prompt the studio shows (and, later, sends to the model). */
export function buildPrompt(
  template: DraftTemplate,
  ctx: DraftContext,
  instructions: string,
): string {
  const facts = [
    `Matter: ${ctx.matterNumber} — ${ctx.matterTitle}`,
    `Court: ${ctx.court || "—"}`,
    `Case number: ${ctx.caseNumber || "—"}`,
    `Case type: ${ctx.caseType || "—"}`,
    `Client: ${ctx.clientName || "—"} (${roleLabel(ctx.clientRole)})`,
    `Opposing party: ${ctx.opponentName || "—"} (${roleLabel(ctx.opponentRole)})`,
    `Presiding officer: ${ctx.judge || "—"}`,
    `Firm: ${ctx.firmName || "—"}`,
    `Date: ${formatSaDate(ctx.today)}`,
  ].join("\n");

  return [
    `TEMPLATE: ${template.name} (${template.docType})`,
    "",
    "INSTRUCTION",
    template.instruction(ctx),
    "",
    "MATTER FACTS (auto-populated from the matter file)",
    facts,
    "",
    "ADDITIONAL INSTRUCTIONS",
    instructions.trim() || "(none — draft on the matter facts as they stand)",
    "",
    "GROUNDING: SA LAW BRAIN — SAFLII, statutes and court rules (offline briefing pack).",
    "STYLE: firm voice (Firm Brain not yet indexed — base register used).",
  ].join("\n");
}

export type GeneratedDraft = {
  templateId: string;
  templateName: string;
  docType: DraftDocType;
  title: string;
  content: string;
  generatedAt: string;
  mode: "online" | "offline";
  /** Deterministic, so a draft carries a short provenance token. */
  checksum: string;
};

function checksum(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) & 0xffffffff;
  }
  return (hash >>> 0).toString(16).padStart(8, "0").slice(0, 8);
}

/**
 * Deterministic template fill. Same template + same matter + same instructions
 * always produce the same document — no network, no model call.
 */
export function generateDraft(
  template: DraftTemplate,
  ctx: DraftContext,
  instructions: string,
  mode: "online" | "offline",
): GeneratedDraft {
  const content = template.build(ctx, instructions);
  return {
    templateId: template.id,
    templateName: template.name,
    docType: template.docType,
    title: template.documentTitle(ctx),
    content,
    generatedAt: new Date().toISOString(),
    mode,
    checksum: checksum(content),
  };
}
