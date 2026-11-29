import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AppShell } from "~/components/layout/AppShell";
import { Icon } from "~/components/icons";
import { Card } from "~/components/ui";
import { DeadlineCalculator } from "~/components/deadlines/DeadlineCalculator";
import { DeadlineCalendar } from "~/components/deadlines/DeadlineCalendar";
import { RulesDatabase } from "~/components/deadlines/RulesDatabase";
import { listDeadlines, listMattersBrief } from "~/lib/server/deadlines";
import type { DeadlineCalendarItem, MatterBrief } from "~/lib/server/deadlines";

type LoaderData = { deadlines: DeadlineCalendarItem[]; matters: MatterBrief[] } | { error: string };

export const Route = createFileRoute("/deadlines")({
  loader: async (): Promise<LoaderData> => {
    try {
      const [deadlines, matters] = await Promise.all([listDeadlines(), listMattersBrief()]);
      return { deadlines, matters };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  },
  component: DeadlinesPage,
});

function DeadlinesPage() {
  const loaderData = Route.useLoaderData();

  if ("error" in loaderData) {
    return (
      <AppShell pageTitle="Deadline Engine">
        <Card className="p-8">
          <div className="flex items-start gap-3">
            <Icon name="alert" className="mt-0.5 h-5 w-5 text-red-500" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Could not load deadlines
              </h2>
              <p className="mt-1 text-[13px] text-slate-500">
                The database may not be seeded. Run{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[12px] text-slate-700">
                  bunx prisma db seed
                </code>{" "}
                from{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[12px] text-slate-700">
                  /home/team/shared/site
                </code>
                .
              </p>
              <p className="mt-2 text-[12px] text-slate-400">{loaderData.error}</p>
            </div>
          </div>
        </Card>
      </AppShell>
    );
  }

  const [deadlines, setDeadlines] = useState<DeadlineCalendarItem[]>(loaderData.deadlines);
  const [matters, setMatters] = useState<MatterBrief[]>(loaderData.matters);

  async function refresh() {
    const rows = await listDeadlines();
    setDeadlines(rows);
    const ms = await listMattersBrief();
    setMatters(ms);
  }

  return (
    <AppShell>
      {/* Page header */}
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Deadline Engine
        </h1>
        <p className="mt-1 text-[13px] text-slate-500">
          Rules-based calculation, firm calendar and the searchable rules database.
          Calculations run locally — server persists only saved deadlines.
        </p>
      </div>

      {/* Calculator + Calendar */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="lg:col-span-1">
          <DeadlineCalculator matters={matters} />
        </div>
        <div className="lg:col-span-2">
          <DeadlineCalendar deadlines={deadlines} onChanged={refresh} />
        </div>
      </div>

      {/* Rules DB */}
      <div className="mt-5">
        <RulesDatabase />
      </div>
    </AppShell>
  );
}
