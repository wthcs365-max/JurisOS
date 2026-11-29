import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Badge, Button, Card, CardHeader } from "~/components/ui";
import { Icon } from "~/components/icons";
import { formatSaDate, todayIso } from "~/lib/drafting/templates";
import {
  EMPTY_INTAKE,
  PROCEEDING_TYPES,
  contextFor,
  generateInitialAffidavit,
  matterTitleFor,
  missingIntakeFields,
} from "~/lib/onboarding/affidavit";
import type { ClientRole, IntakeFacts, OpponentRole } from "~/lib/onboarding/affidavit";
import { createMatterFromIntake, getOnboardingDefaults } from "~/lib/server/onboarding";
import type { CreateIntakeMatterResult, OnboardingDefaults } from "~/lib/server/onboarding";

type ProceedingId = "APPLICATION" | "ACTION";

export function ClientOnboarding({
  defaults,
  defaultsError,
}: {
  defaults: OnboardingDefaults | null;
  defaultsError: string | null;
}) {
  const [facts, setFacts] = useState<IntakeFacts>(EMPTY_INTAKE);
  const [proceeding, setProceeding] = useState<ProceedingId>("APPLICATION");
  const [matterTitle, setMatterTitle] = useState("");
  const [affidavitTitle, setAffidavitTitle] = useState("");
  const [today] = useState(() => todayIso());
  const [online, setOnline] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<CreateIntakeMatterResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [firmName, setFirmName] = useState(defaults?.firmName ?? "");
  const [nextMatterNumber, setNextMatterNumber] = useState(
    defaults?.nextMatterNumber ?? "JUR-—",
  );

  useEffect(() => {
    if (defaults?.firmName) setFirmName(defaults.firmName);
    if (defaults?.nextMatterNumber) setNextMatterNumber(defaults.nextMatterNumber);
  }, [defaults]);

  // Connection state only drives the badge — intake and drafting run locally.
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  const roles = PROCEEDING_TYPES.find((p) => p.id === proceeding) ?? PROCEEDING_TYPES[0]!;
  const clientRole: ClientRole = roles.clientRole;
  const opponentRole: OpponentRole = roles.opponentRole;

  const ctx = useMemo(
    () =>
      contextFor(facts, {
        clientRole,
        opponentRole,
        firmName,
        matterNumber: nextMatterNumber,
        today,
      }),
    [facts, clientRole, opponentRole, firmName, nextMatterNumber, today],
  );

  // Live draft: every keystroke re-fills the affidavit deterministically.
  const draft = useMemo(
    () => generateInitialAffidavit(ctx, online ? "online" : "offline"),
    [ctx, online],
  );

  const missing = useMemo(() => missingIntakeFields(facts), [facts]);
  const requiredMissing = !facts.clientName.trim() || !facts.opponentName.trim() || !facts.court.trim();
  const derivedTitle = matterTitleFor(facts);
  const titleValue = affidavitTitle.trim() || draft.title;

  function setFact<K extends keyof IntakeFacts>(key: K, value: IntakeFacts[K]) {
    setFacts((f) => ({ ...f, [key]: value }));
    setSaved(null);
    setError(null);
  }

  async function create() {
    setSaving(true);
    setError(null);
    try {
      const result = await createMatterFromIntake({
        data: {
          facts,
          clientRole,
          opponentRole,
          matterTitle: matterTitle.trim() || derivedTitle,
          affidavitTitle: titleValue,
          affidavitContent: draft.content,
        },
      });
      setSaved(result);
      setNextMatterNumber(result.matterNumber);
      // Refresh the suggested number for the next client.
      void getOnboardingDefaults()
        .then((next) => setNextMatterNumber(next.nextMatterNumber))
        .catch(() => undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  function reset() {
    setFacts(EMPTY_INTAKE);
    setProceeding("APPLICATION");
    setMatterTitle("");
    setAffidavitTitle("");
    setSaved(null);
    setError(null);
  }

  return (
    <div>
      {/* ── Page header ─────────────────────────────────────────────────── */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Client Onboarding
          </h1>
          <p className="mt-1 text-[13px] text-slate-500">
            Capture the client's facts — the initial affidavit drafts itself on the right. Open the
            matter and file the affidavit in one step.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={online ? "green" : "amber"}>
            <Icon name="cloud" className="h-3 w-3" />
            {online ? "Online — ready to file" : "Offline — draft held locally"}
          </Badge>
          <Badge tone="blue">{nextMatterNumber}</Badge>
        </div>
      </div>

      {defaultsError ? (
        <Card className="mb-4 p-4">
          <p className="flex items-start gap-2 text-[12.5px] text-amber-800">
            <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            Firm details could not be loaded ({defaultsError}). You can still capture the facts —
            saving will fail until the database is reachable.
          </p>
        </Card>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        {/* ── Intake form ──────────────────────────────────────────────── */}
        <Card>
          <CardHeader
            title="1 · Client facts"
            subtitle="Everything here is written into the affidavit"
            action={<Badge>{missing.length === 0 ? "Complete" : `${missing.length} outstanding`}</Badge>}
          />
          <div className="space-y-4 p-4">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Field
                label="Client full name"
                value={facts.clientName}
                onChange={(v) => setFact("clientName", v)}
                placeholder="Thandiwe Mokoena"
              />
              <Field
                label="Client ID number"
                value={facts.clientIdNumber}
                onChange={(v) => setFact("clientIdNumber", v)}
                placeholder="800101 5009 087"
                hint={
                  facts.clientIdNumber.trim() &&
                  facts.clientIdNumber.replace(/\D/g, "").length !== 13
                    ? "An SA identity number has 13 digits"
                    : undefined
                }
              />
              <Field
                label="Opposing party"
                value={facts.opponentName}
                onChange={(v) => setFact("opponentName", v)}
                placeholder="Kgosi Logistics (Pty) Ltd"
              />
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-500">Court</span>
                <input
                  value={facts.court}
                  onChange={(e) => setFact("court", e.target.value)}
                  list="onboarding-courts"
                  placeholder="High Court — Johannesburg"
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[12.5px] text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
                />
                <datalist id="onboarding-courts">
                  {(defaults?.knownCourts ?? []).map((court) => (
                    <option key={court} value={court} />
                  ))}
                </datalist>
              </label>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-medium text-slate-500">
                How the client comes to court
              </p>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {PROCEEDING_TYPES.map((p) => {
                  const active = p.id === proceeding;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setProceeding(p.id);
                        setSaved(null);
                      }}
                      className={`rounded-md border px-3 py-2 text-left transition-colors ${
                        active
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      <span className="block text-[12.5px] font-semibold">{p.name}</span>
                      <span
                        className={`mt-0.5 block text-[11px] leading-snug ${
                          active ? "text-white/70" : "text-slate-500"
                        }`}
                      >
                        {p.blurb}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <Area
              label="Nature of dispute"
              value={facts.natureOfDispute}
              onChange={(v) => setFact("natureOfDispute", v)}
              placeholder="One paragraph per line. The client concluded a written service agreement with the opposing party on 3 March 2026; invoices totalling R 184 500 were rendered and remain unpaid."
            />
            <Area
              label="Key dates"
              value={facts.keyDates}
              onChange={(v) => setFact("keyDates", v)}
              placeholder="One date per line, e.g. 3 March 2026 — agreement concluded"
            />
            <Area
              label="Relief sought"
              value={facts.reliefSought}
              onChange={(v) => setFact("reliefSought", v)}
              placeholder="One prayer per line, e.g. Payment of the sum of R 184 500"
            />

            <div>
              <Field
                label="Matter title (optional)"
                value={matterTitle}
                onChange={setMatterTitle}
                placeholder={derivedTitle}
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Left blank, the matter is opened as “{derivedTitle}”.
              </p>
            </div>
          </div>
        </Card>

        {/* ── Live affidavit ───────────────────────────────────────────── */}
        <Card className="flex flex-col">
          <CardHeader
            title="2 · Initial affidavit"
            subtitle={`Drafted from the facts · checksum ${draft.checksum}`}
            action={
              <Badge tone={draft.missing.length === 0 ? "green" : "amber"}>
                {draft.missing.length === 0
                  ? "All facts captured"
                  : `${draft.missing.length} placeholder${draft.missing.length === 1 ? "" : "s"}`}
              </Badge>
            }
          />
          <div className="flex flex-1 flex-col gap-2 p-4">
            <label
              htmlFor="affidavit-title"
              className="text-[11px] font-semibold uppercase tracking-wide text-slate-500"
            >
              Document title
            </label>
            <input
              id="affidavit-title"
              value={affidavitTitle}
              onChange={(e) => {
                setAffidavitTitle(e.target.value);
                setSaved(null);
              }}
              placeholder={draft.title}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[13px] text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
            />
            <pre className="max-h-[520px] min-h-[320px] flex-1 overflow-auto whitespace-pre rounded-md border border-slate-200 bg-white p-3 font-mono text-[11.5px] leading-relaxed text-slate-700">
              {draft.content}
            </pre>

            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => void create()} disabled={!online || requiredMissing || saving}>
                <Icon name="plus" className="h-3.5 w-3.5" />
                {saving ? "Opening matter…" : "Create matter & save affidavit"}
              </Button>
              <Button variant="secondary" onClick={reset} disabled={saving}>
                <Icon name="x" className="h-3.5 w-3.5" />
                Clear form
              </Button>
              <span className="text-[11px] text-slate-400">
                Dated {formatSaDate(today)} · {draft.content.split("\n").length} lines
              </span>
            </div>

            {requiredMissing ? (
              <p className="text-[11.5px] text-slate-500">
                A client name, opposing party and court are needed before the matter can be opened.
              </p>
            ) : null}

            {!online ? (
              <p className="text-[11.5px] text-amber-700">
                Offline: the affidavit was drafted on this device. Reconnect to open the matter and
                save it.
              </p>
            ) : null}

            {saved ? (
              <div className="rounded-md border border-emerald-200 bg-emerald-50/60 p-3">
                <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-emerald-800">
                  <Icon name="check" className="h-4 w-4" />
                  Matter {saved.matterNumber} opened · affidavit filed as v1
                </p>
                <p className="mt-1 text-[12px] text-emerald-900/80">
                  {saved.matterTitle} — “{saved.documentTitle}” is on the matter file and the
                  timeline records the intake.
                </p>
                <Link
                  to="/matters/$matterId"
                  params={{ matterId: saved.matterId }}
                  className="mt-2 inline-flex items-center gap-1 text-[12.5px] font-medium text-emerald-900 underline underline-offset-2 hover:text-emerald-700"
                >
                  Open the matter
                  <Icon name="arrowRight" className="h-3.5 w-3.5" />
                </Link>
              </div>
            ) : null}

            {error ? (
              <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-red-600">
                <Icon name="alert" className="h-3.5 w-3.5" />
                Could not open the matter: {error}
              </p>
            ) : null}

            <p className="border-t border-slate-100 pt-2 text-[11px] leading-relaxed text-slate-400">
              The affidavit is a deterministic fill of the facts above — no external AI call, so it
              works offline. It is a draft: settle it with the client before signature.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-medium text-slate-500">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[12.5px] text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
      />
      {hint ? <span className="mt-0.5 block text-[11px] text-amber-700">{hint}</span> : null}
    </label>
  );
}

function Area({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-medium text-slate-500">{label}</span>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={3}
        placeholder={placeholder}
        className="w-full resize-y rounded-md border border-slate-300 bg-white px-2.5 py-2 text-[12.5px] leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
      />
    </label>
  );
}
