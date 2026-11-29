import { createServerFn } from "@tanstack/react-start";
import { prisma } from "~/lib/db";
import type { ClientRole, IntakeFacts, OpponentRole } from "~/lib/onboarding/affidavit";
import { matterTitleFor } from "~/lib/onboarding/affidavit";

// ── Types (serialisable — no Prisma models cross the wire) ───────────────────

export type OnboardingDefaults = {
  firmName: string;
  /** The number the next matter will be opened under. */
  nextMatterNumber: string;
  /** Courts already on the firm's file, offered as intake suggestions. */
  knownCourts: string[];
};

export type CreateIntakeMatterInput = {
  facts: IntakeFacts;
  clientRole: ClientRole;
  opponentRole: OpponentRole;
  /** Optional — derived from the parties when blank. */
  matterTitle: string;
  affidavitTitle: string;
  affidavitContent: string;
};

export type CreateIntakeMatterResult = {
  matterId: string;
  matterNumber: string;
  documentId: string;
  documentTitle: string;
  matterTitle: string;
};

// ── Helpers ──────────────────────────────────────────────────────────────────

async function meUserId(): Promise<string | null> {
  const user = await prisma.user.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  return user?.id ?? null;
}

function slugify(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "affidavit"
  );
}

async function nextMatterNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const count = await prisma.matter.count();
  return `JUR-${year}-${String(count + 1).padStart(3, "0")}`;
}

/** Intake facts folded onto the matter file, so nothing captured is lost. */
function descriptionFor(facts: IntakeFacts): string {
  const lines = [
    facts.clientIdNumber.trim() && `Client ID: ${facts.clientIdNumber.trim()}`,
    facts.natureOfDispute.trim() && `Nature of dispute: ${facts.natureOfDispute.trim()}`,
    facts.keyDates.trim() && `Key dates: ${facts.keyDates.trim()}`,
    facts.reliefSought.trim() && `Relief sought: ${facts.reliefSought.trim()}`,
  ].filter((line): line is string => Boolean(line));
  return lines.join("\n");
}

// ── Server functions ─────────────────────────────────────────────────────────

/** Firm name, the number the new matter will take, and court suggestions. */
export const getOnboardingDefaults = createServerFn({ method: "GET" }).handler(
  async (): Promise<OnboardingDefaults> => {
    const [firm, courts, nextNumber] = await Promise.all([
      prisma.firm.findFirst({ select: { name: true } }),
      prisma.matter.findMany({
        where: { court: { not: null } },
        select: { court: true },
        distinct: ["court"],
        orderBy: { court: "asc" },
        take: 12,
      }),
      nextMatterNumber(),
    ]);

    const known = courts
      .map((row) => row.court)
      .filter((court): court is string => Boolean(court?.trim()));

    const standard = [
      "High Court — Johannesburg",
      "High Court — Pretoria",
      "High Court — Durban",
      "High Court — Cape Town",
      "Magistrate's Court — Germiston",
      "Magistrate's Court — Johannesburg",
      "CCMA — Johannesburg",
    ];

    return {
      firmName: firm?.name ?? "",
      nextMatterNumber: nextNumber,
      knownCourts: Array.from(new Set([...known, ...standard])).slice(0, 12),
    };
  },
) as unknown as () => Promise<OnboardingDefaults>;

/**
 * Open the matter and file the generated affidavit on it in one step: matter,
 * both parties, the affidavit as a versioned Document, and the timeline entries
 * that record what happened. Everything in one transaction — either the client
 * is onboarded completely or not at all.
 */
export const createMatterFromIntake = createServerFn({ method: "POST" }).handler(
  async ({ data }): Promise<CreateIntakeMatterResult> => {
    const input = data as unknown as CreateIntakeMatterInput;
    const facts = input?.facts;

    if (!facts?.clientName?.trim()) throw new Error("A client name is required");
    if (!facts.opponentName?.trim()) throw new Error("The opposing party is required");
    if (!facts.court?.trim()) throw new Error("The court is required");
    if (!input.affidavitContent?.trim()) {
      throw new Error("There is no affidavit to save — capture the client's facts first");
    }

    const me = await meUserId();
    const matterTitle = input.matterTitle?.trim() || matterTitleFor(facts);
    const affidavitTitle = input.affidavitTitle?.trim() || "Initial Affidavit";
    const description = descriptionFor(facts);
    const fileName = `${slugify(affidavitTitle)}.txt`;

    const created = await prisma.$transaction(async (tx) => {
      const firm = await tx.firm.findFirst({ select: { id: true } });
      if (!firm) throw new Error("No firm configured — run the seed first.");

      const year = new Date().getFullYear();
      const count = await tx.matter.count();
      const matterNumber = `JUR-${year}-${String(count + 1).padStart(3, "0")}`;

      const matter = await tx.matter.create({
        data: {
          matterNumber,
          title: matterTitle,
          description: description || null,
          caseNumber: null,
          court: facts.court.trim(),
          caseType:
            input.clientRole === "APPLICANT" ? "Civil — Application" : "Civil — Action",
          judge: null,
          budget: null,
          status: "ACTIVE",
          firmId: firm.id,
          parties: {
            create: [
              {
                name: facts.clientName.trim(),
                role: input.clientRole,
                isClient: true,
              },
              {
                name: facts.opponentName.trim(),
                role: input.opponentRole,
                isClient: false,
              },
            ],
          },
        },
      });

      const document = await tx.document.create({
        data: {
          matterId: matter.id,
          title: affidavitTitle,
          docType: "PLEADING",
          templateId: "INITAFF",
          content: input.affidavitContent,
          fileName,
          version: 1,
          uploadedBy: me ?? undefined,
        },
      });

      await tx.timelineEvent.createMany({
        data: [
          {
            matterId: matter.id,
            eventType: "Created",
            title: "Matter created",
            details: `Opened as ${matterNumber} from Client Onboarding.`,
            userId: me ?? undefined,
            occurredAt: new Date(),
          },
          {
            matterId: matter.id,
            eventType: "Onboarding",
            title: "Client intake captured",
            details: `Intake recorded for ${facts.clientName.trim()} against ${facts.opponentName.trim()} in ${facts.court.trim()}.`,
            userId: me ?? undefined,
            occurredAt: new Date(),
          },
          {
            matterId: matter.id,
            eventType: "Drafted",
            title: `Initial affidavit drafted: ${affidavitTitle}`,
            details:
              "Generated from the client intake facts (deterministic template fill, no external AI call). Attorney to settle before signature.",
            userId: me ?? undefined,
            occurredAt: new Date(),
          },
        ],
      });

      return { matter, document, matterNumber };
    });

    return {
      matterId: created.matter.id,
      matterNumber: created.matterNumber,
      documentId: created.document.id,
      documentTitle: created.document.title,
      matterTitle: created.matter.title,
    };
  },
) as unknown as (opts: { data: CreateIntakeMatterInput }) => Promise<CreateIntakeMatterResult>;
