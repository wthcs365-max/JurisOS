import { createServerFn } from "@tanstack/react-start";
import { prisma } from "~/lib/db";

// ── Types (serialisable — dates are ISO strings) ─────────────────────────────

export type DeadlineStatus = "OPEN" | "DONE" | "SNOOZED";

export type DeadlineCalendarItem = {
  id: string;
  title: string;
  description: string | null;
  dueAt: string; // ISO
  status: DeadlineStatus;
  rule: string | null;
  matterId: string;
  matterTitle: string;
  matterCourt: string | null;
};

export type MatterBrief = {
  id: string;
  matterNumber: string;
  title: string;
};

export type CreateDeadlineInput = {
  matterId: string;
  title: string;
  dueAt: string; // ISO
  rule?: string | null;
};

// ── Helpers ──────────────────────────────────────────────────────────────────

async function meUserId(): Promise<string | null> {
  const user = await prisma.user.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  return user?.id ?? null;
}

// ── Server functions ─────────────────────────────────────────────────────────

export const listDeadlines = createServerFn({ method: "GET" }).handler(
  async (): Promise<DeadlineCalendarItem[]> => {
    const deadlines = await prisma.deadline.findMany({
      include: { matter: { select: { title: true, court: true } } },
      orderBy: { dueAt: "asc" },
    });
    return deadlines.map((d) => ({
      id: d.id,
      title: d.title,
      description: d.description,
      dueAt: d.dueAt.toISOString(),
      status: d.status as DeadlineStatus,
      rule: d.rule,
      matterId: d.matterId,
      matterTitle: d.matter.title,
      matterCourt: d.matter.court,
    }));
  },
) as unknown as () => Promise<DeadlineCalendarItem[]>;

/** Light matter list for the calculator's "attach to matter" picker. */
export const listMattersBrief = createServerFn({ method: "GET" }).handler(
  async (): Promise<MatterBrief[]> => {
    const matters = await prisma.matter.findMany({
      where: { status: "ACTIVE" },
      orderBy: { updatedAt: "desc" },
      take: 100,
      select: { id: true, matterNumber: true, title: true },
    });
    return matters;
  },
) as unknown as () => Promise<MatterBrief[]>;

/** Persist a deadline computed by the (client-side) engine. */
export const createComputedDeadline = createServerFn({ method: "POST" }).handler(
  async ({ data }): Promise<{ id: string; title: string; dueAt: string }> => {
    const input = data as unknown as CreateDeadlineInput;
    const me = await meUserId();
    const due = new Date(input.dueAt);

    const deadline = await prisma.deadline.create({
      data: {
        matterId: input.matterId,
        title: input.title,
        dueAt: due,
        rule: input.rule ?? null,
        status: "OPEN",
      },
    });

    await prisma.timelineEvent.create({
      data: {
        matterId: input.matterId,
        eventType: "Deadline added",
        title: `Deadline added: ${input.title}`,
        details: `Due ${due.toLocaleDateString("en-ZA")}. Rule: ${input.rule ?? "manual"}`,
        userId: me ?? undefined,
        occurredAt: new Date(),
      },
    });

    return { id: deadline.id, title: deadline.title, dueAt: deadline.dueAt.toISOString() };
  },
) as unknown as (opts: { data: CreateDeadlineInput }) => Promise<{ id: string; title: string; dueAt: string }>;

/** Mark a deadline done; auto-logs a TimelineEvent on the matter. */
export const markDeadlineDone = createServerFn({ method: "POST" }).handler(
  async ({ data }): Promise<{ id: string; status: DeadlineStatus }> => {
    const { id } = data as unknown as { id: string };
    const existing = await prisma.deadline.findUnique({ where: { id } });
    if (!existing) throw new Error("Deadline not found");

    const me = await meUserId();
    const updated = await prisma.deadline.update({
      where: { id },
      data: { status: "DONE", completedAt: new Date() },
    });

    await prisma.timelineEvent.create({
      data: {
        matterId: existing.matterId,
        eventType: "Deadline completed",
        title: `Deadline completed: ${existing.title}`,
        details: `Marked done on ${new Date().toLocaleDateString("en-ZA")}.`,
        userId: me ?? undefined,
        occurredAt: new Date(),
      },
    });

    return { id: updated.id, status: updated.status as DeadlineStatus };
  },
) as unknown as (opts: { data: { id: string } }) => Promise<{ id: string; status: DeadlineStatus }>;

/** Snooze a deadline by +3/+7/+14 days; auto-logs a TimelineEvent. */
export const snoozeDeadline = createServerFn({ method: "POST" }).handler(
  async ({ data }): Promise<{ id: string; dueAt: string; status: DeadlineStatus }> => {
    const { id, days } = data as unknown as { id: string; days: number };
    if (![3, 7, 14].includes(days)) throw new Error("Snooze must be +3, +7 or +14 days");

    const existing = await prisma.deadline.findUnique({ where: { id } });
    if (!existing) throw new Error("Deadline not found");

    const me = await meUserId();
    const newDue = new Date(existing.dueAt.getTime() + days * 86_400_000);
    const updated = await prisma.deadline.update({
      where: { id },
      data: { dueAt: newDue, status: "OPEN" },
    });

    await prisma.timelineEvent.create({
      data: {
        matterId: existing.matterId,
        eventType: "Deadline snoozed",
        title: `Deadline snoozed: ${existing.title}`,
        details: `Pushed ${days} day${days === 1 ? "" : "s"} to ${newDue.toLocaleDateString("en-ZA")}.`,
        userId: me ?? undefined,
        occurredAt: new Date(),
      },
    });

    return { id: updated.id, dueAt: updated.dueAt.toISOString(), status: updated.status as DeadlineStatus };
  },
) as unknown as (opts: { data: { id: string; days: number } }) => Promise<{
  id: string;
  dueAt: string;
  status: DeadlineStatus;
}>;
