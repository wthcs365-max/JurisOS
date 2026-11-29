import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "~/components/layout/AppShell";
import { Icon } from "~/components/icons";
import { Card } from "~/components/ui";
import { DraftingStudio } from "~/components/drafting/DraftingStudio";
import { listDraftingMatters } from "~/lib/server/drafting";
import type { DraftingMatter } from "~/lib/server/drafting";

type LoaderData = { matters: DraftingMatter[] } | { error: string };

export const Route = createFileRoute("/drafting")({
  loader: async (): Promise<LoaderData> => {
    try {
      return { matters: await listDraftingMatters() };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  },
  component: DraftingPage,
});

function DraftingPage() {
  const loaderData = Route.useLoaderData();

  if ("error" in loaderData) {
    return (
      <AppShell pageTitle="AI Drafting Studio">
        <Card className="p-8">
          <div className="flex items-start gap-3">
            <Icon name="alert" className="mt-0.5 h-5 w-5 text-red-500" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Could not load matters</h2>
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

  return (
    <AppShell pageTitle="AI Drafting Studio">
      {loaderData.matters.length === 0 ? (
        <Card className="p-8">
          <h2 className="text-sm font-semibold text-slate-900">No matters yet</h2>
          <p className="mt-1 text-[13px] text-slate-500">
            Create a matter in Matters OS first — the studio drafts from the matter file.
          </p>
        </Card>
      ) : (
        <DraftingStudio matters={loaderData.matters} />
      )}
    </AppShell>
  );
}
