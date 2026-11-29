import { createServerFn } from "@tanstack/react-start";
import { prisma } from "~/lib/db";
import type { DraftDocType } from "~/lib/drafting/templates";

// ── Types (serialisable — no Prisma models cross the wire) ───────────────────

export type DraftingParty = {
  id: string;
  name: string;
  role: string;
  isClient: boolean;
};

export type DraftingMatter = {
  id: string;
  matterNumber: string;
  title: string;
  caseNumber: string | null;
  court: string | null;
  caseType: string | null;
  judge: string | null;
  firmName: string;
  parties: DraftingParty[];
  documentCount: number;
  lastDraftedAt: string | null; // ISO
};

export type DraftingDocumentBrief = {
  id: string;
  title: string;
  docType: string;
  templateId: string | null;
  createdAt: string; // ISO
};

export type SaveDraftInput = {
  matterId: string;
  title: string;
  docType: DraftDocType;
  templateId: string;
  content: string;
};

export type SaveDraftResult = {
  id: string;
  title: string;
  createdAt: string;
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
      .slice(0, 80) || "draft"
  );
}

// ── Server functions ─────────────────────────────────────────────────────────

/** Matters that can be drafted into — active matters with their parties. */
export const listDraftingMatters = createServerFn({ method: "GET" }).handler(
  async (): Promise<DraftingMatter[]> => {
    const matters = await prisma.matter.findMany({
      include: {
        firm: { select: { name: true } },
        parties: { orderBy: { createdAt: "asc" } },
        documents: { select: { id: true, createdAt: true }, orderBy: { createdAt: "desc" } },
      },
      orderBy: [{ status: "asc" }, { openedAt: "desc" }],
    });

    return matters.map((m) => ({
      id: m.id,
      matterNumber: m.matterNumber,
      title: m.title,
      caseNumber: m.caseNumber,
      court: m.court,
      caseType: m.caseType,
      judge: m.judge,
      firmName: m.firm.name,
      parties: m.parties.map((p) => ({
        id: p.id,
        name: p.name,
        role: p.role as string,
        isClient: p.isClient,
      })),
      documentCount: m.documents.length,
      lastDraftedAt: m.documents[0]?.createdAt.toISOString() ?? null,
    }));
  },
) as unknown as () => Promise<DraftingMatter[]>;

/** Documents already drafted into a matter — shown in the studio's recent list. */
export const listMatterDocuments = createServerFn({ method: "GET" }).handler(
  async ({ data }): Promise<DraftingDocumentBrief[]> => {
    const { matterId } = data as unknown as { matterId: string };
    if (!matterId) return [];
    const docs = await prisma.document.findMany({
      where: { matterId },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { id: true, title: true, docType: true, templateId: true, createdAt: true },
    });
    return docs.map((d) => ({
      id: d.id,
      title: d.title,
      docType: d.docType as string,
      templateId: d.templateId,
      createdAt: d.createdAt.toISOString(),
    }));
  },
) as unknown as (opts: { data: { matterId: string } }) => Promise<DraftingDocumentBrief[]>;

/**
 * Save the generated draft as a Document on the matter and auto-log a
 * TimelineEvent so the matter timeline shows the draft.
 */
export const saveDraftDocument = createServerFn({ method: "POST" }).handler(
  async ({ data }): Promise<SaveDraftResult> => {
    const input = data as unknown as SaveDraftInput;
    if (!input?.matterId) throw new Error("Select a matter before saving the draft");
    if (!input.content?.trim()) throw new Error("There is nothing to save yet — generate a draft first");

    const matter = await prisma.matter.findUnique({
      where: { id: input.matterId },
      select: { id: true, title: true },
    });
    if (!matter) throw new Error("Matter not found");

    const me = await meUserId();
    const title = input.title?.trim() || "Untitled draft";
    const fileName = `${slugify(title)}.txt`;

    // Versioning: a same-titled draft on the same matter becomes v2, v3, …
    const previous = await prisma.document.count({
      where: { matterId: input.matterId, title },
    });

    const doc = await prisma.document.create({
      data: {
        matterId: input.matterId,
        title,
        docType: input.docType,
        templateId: input.templateId,
        content: input.content,
        fileName,
        version: previous + 1,
        uploadedBy: me ?? undefined,
      },
    });

    await prisma.timelineEvent.create({
      data: {
        matterId: input.matterId,
        eventType: "Drafted",
        title: `Draft saved: ${title}`,
        details: `Generated in the AI Drafting Studio from the ${input.templateId} template (v${doc.version}).`,
        userId: me ?? undefined,
        occurredAt: new Date(),
      },
    });

    return { id: doc.id, title: doc.title, createdAt: doc.createdAt.toISOString() };
  },
) as unknown as (opts: { data: SaveDraftInput }) => Promise<SaveDraftResult>;
