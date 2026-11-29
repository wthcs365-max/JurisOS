import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "~/components/layout/AppShell";
import { ClientOnboarding } from "~/components/onboarding/ClientOnboarding";
import { getOnboardingDefaults } from "~/lib/server/onboarding";
import type { OnboardingDefaults } from "~/lib/server/onboarding";

type LoaderData =
  | { defaults: OnboardingDefaults; error: null }
  | { defaults: null; error: string };

export const Route = createFileRoute("/onboarding")({
  loader: async (): Promise<LoaderData> => {
    try {
      return { defaults: await getOnboardingDefaults(), error: null };
    } catch (e) {
      return { defaults: null, error: e instanceof Error ? e.message : String(e) };
    }
  },
  component: OnboardingPage,
});

function OnboardingPage() {
  const loaderData = Route.useLoaderData();

  return (
    <AppShell>
      <ClientOnboarding defaults={loaderData.defaults} defaultsError={loaderData.error} />
    </AppShell>
  );
}
