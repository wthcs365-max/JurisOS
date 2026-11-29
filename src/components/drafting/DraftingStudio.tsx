import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Card, CardHeader } from "~/components/ui";
import { Icon } from "~/components/icons";
import {
  TEMPLATES,
  buildPrompt,
  formatSaDate,
  generateDraft,
  getTemplate,
  roleLabel,
  todayIso,
} from "~/lib/drafting/templates";
import type { DraftContext, GeneratedDraft } from "~/lib/drafting/templates";
import { listMatterDocuments, saveDraftDocument } from "~/lib/server/drafting";
import type { DraftingDocumentBrief, DraftingMatter } from "~/lib/server/drafting";

const DEFAULT_TEMPLATE = "POC";

type Facts = {
  court: string;
  caseNumber: string;
  clientName: string;
  opponentName: string;
};

/** Pull the client / opposing party out of the matter's party list. */
function partiesOf(matter: DraftingMatter | undefined): {
  client: { name: string; role: string } | null;
  opponent: { name: string; role: string } | null;
} {
  if (!matter) return { client: null, opponent: null };
  const clientParty =
    matter.parties.find((p) => p.isClient) ??
    matter.parties.find((p) => p.role === "PLAINTIFF" || p.role === "APPLICANT") ??
    matter.parties[0];
  const opponentParty =
    matter.parties.find((p) => p.id !== clientParty?.id && !p.isClient) ??
    matter.parties.find((p) => p.id !== clientParty?.id);
  return {
    client: clientParty ? { name: clientParty.name, role: clientParty.role } : null,
    opponent: opponentParty ? { name: opponentParty.name, role: opponentParty.role } : null,
  };
}

function factsFor(matter: DraftingMatter | undefined): Facts {
  const { client, opponent } = partiesOf(matter);
  return {
    court: matter?.court ?? "",
    caseNumber: matter?.caseNumber ?? "",
    clientName: client?.name ?? "",
    opponentName: opponent?.name ?? "",
  };
}

function contextFor(
  matter: DraftingMatter | undefined,
  facts: Facts,
  today: string,
): DraftContext {
  const { client, opponent } = partiesOf(matter);
  return {
    matterNumber: matter?.matterNumber ?? "—",
    matterTitle: matter?.title ?? "New matter",
    firmName: matter?.firmName ?? "",
    court: facts.court,
    caseNumber: facts.caseNumber,
    caseType: matter?.caseType ?? "",
    judge: matter?.judge ?? "",
    clientName: facts.clientName,
    clientRole: client?.role ?? "PLAINTIFF",
    opponentName: facts.opponentName,
    opponentRole: opponent?.role ?? "DEFENDANT",
    today,
  };
}

export function DraftingStudio({ matters }: { matters: DraftingMatter[] }) {
  const [templateId, setTemplateId] = useState(DEFAULT_TEMPLATE);
  const [matterId, setMatterId] = useState(matters[0]?.id ?? "");
  const [today] = useState(() => todayIso());
  const [online, setOnline] = useState(true);

  const matter = useMemo(() => matters.find((m) => m.id === matterId), [matters, matterId]);
  const template = getTemplate(templateId) ?? TEMPLATES[0]!;

  const [facts, setFacts] = useState<Facts>(() => factsFor(matters[0]));
  const [instructions, setInstructions] = useState("");
  const [draft, setDraft] = useState<GeneratedDraft | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [recentDocs, setRecentDocs] = useState<DraftingDocumentBrief[]>([]);

  const ctx = contextFor(matter, facts, today);
  const prompt = buildPrompt(template, ctx, instructions);

  // Connection state drives the mode badge — drafting itself always works locally.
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

  // Reset the auto-populated facts whenever the matter changes.
  useEffect(() => {
    setFacts(factsFor(matter));
    setDraft(null);
    setSaveMessage(null);
    setSaveError(null);
  }, [matter]);

  // Keep the instruction box seeded from the template (attorney can then edit it).
  useEffect(() => {
    setInstructions("");
    setDraft(null);
    setSaveMessage(null);
    setSaveError(null);
  }, [templateId]);

  // Recent drafts on the selected matter.
  useEffect(() => {
    let cancelled = false;
    if (!matterId) {
      setRecentDocs([]);
      return;
    }
    void listMatterDocuments({ data: { matterId } })
      .then((docs) => {
        if (!cancelled) setRecentDocs(docs);
      })
      .catch(() => {
        if (!cancelled) setRecentDocs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [matterId, saveMessage]);

  function generate() {
    const generated = generateDraft(template, ctx, instructions, online ? "online" : "offline");
    setDraft(generated);
    setDraftTitle(generated.title);
    setSaveMessage(null);
    setSaveError(null);
  }

  async function save() {
    if (!draft || !matter) return;
    setSaving(true);
    setSaveError(null);
    try {
      const result = await saveDraftDocument({
        data: {
          matterId: matter.id,
          title: draftTitle.trim() || draft.title,
          docType: draft.docType,
          templateId: draft.templateId,
          content: draft.content,
        },
      });
      setSaveMessage(`Saved to ${matter.matterNumber} as “${result.title}”.`);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  function setFact<K extends keyof Facts>(key: K, value: Facts[K]) {
    setFacts((f) => ({ ...f, [key]: value }));
  }

  const modeBadge = online ? (
    <Badge tone="green">
      <Icon name="cloud" className="h-3 w-3" />
      Online — drafts sync to the matter
    </Badge>
  ) : (
    <Badge tone="amber">
      <Icon name="cloud" className="h-3 w-3" />
      Offline — draft held locally
    </Badge>
  );

  return (
    <div>
      {/* ── Page header ─────────────────────────────────────────────────── */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            AI Drafting Studio
          </h1>
          <p className="mt-1 text-[13px] text-slate-500">
            Pick a template and a matter — the matter file fills the parties, court and case
            number for you. Prompt on the left, draft on the right.
          </p>
        </div>
        <div className="flex items-center gap-2">{modeBadge}</div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        {/* ── Template selector ─────────────────────────────────────────── */}
        <Card>
          <CardHeader
            title="1 · Template"
            subtitle="Seven pleadings and correspondence types"
            action={<Badge>{TEMPLATES.length}</Badge>}
          />
          <div className="max-h-[420px] space-y-1.5 overflow-y-auto p-3">
            {TEMPLATES.map((t) => {
              const active = t.id === templateId;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTemplateId(t.id)}
                  className={`w-full rounded-md border px-3 py-2 text-left transition-colors ${
                    active
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold">{t.name}</span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide ${
                        active ? "bg-white/15 text-white/80" : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {t.docType === "PLEADING" ? "Pleading" : "Letter"}
                    </span>
                  </div>
                  <p
                    className={`mt-0.5 text-[11.5px] leading-snug ${
                      active ? "text-white/70" : "text-slate-500"
                    }`}
                  >
                    {t.blurb}
                  </p>
                </button>
              );
            })}
          </div>
        </Card>

        {/* ── Matter picker + auto-populated facts ──────────────────────── */}
        <Card>
          <CardHeader
            title="2 · Matter"
            subtitle="Selecting a matter auto-populates the document"
            action={
              matter ? (
                <Badge tone="blue">{matter.documentCount} doc{matter.documentCount === 1 ? "" : "s"}</Badge>
              ) : null
            }
          />
          <div className="space-y-3 p-4">
            <div>
              <label
                htmlFor="matter-picker"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500"
              >
                Matter
              </label>
              <select
                id="matter-picker"
                value={matterId}
                onChange={(e) => setMatterId(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-[13px] text-slate-800 focus:border-slate-500 focus:outline-none"
              >
                {matters.length === 0 ? <option value="">No matters on file</option> : null}
                {matters.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.matterNumber} — {m.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50/60 p-3">
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <Icon name="sparkles" className="h-3.5 w-3.5 text-slate-400" />
                Auto-populated from the matter file
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <Field
                  label="Court"
                  value={facts.court}
                  onChange={(v) => setFact("court", v)}
                  placeholder="High Court — Johannesburg"
                />
                <Field
                  label="Case number"
                  value={facts.caseNumber}
                  onChange={(v) => setFact("caseNumber", v)}
                  placeholder="to be allocated"
                />
                <Field
                  label={`Client (${roleLabel(ctx.clientRole)})`}
                  value={facts.clientName}
                  onChange={(v) => setFact("clientName", v)}
                  placeholder="Client name"
                />
                <Field
                  label={`Opposing party (${roleLabel(ctx.opponentRole)})`}
                  value={facts.opponentName}
                  onChange={(v) => setFact("opponentName", v)}
                  placeholder="Opposing party"
                />
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <Badge>{matter?.matterNumber ?? "—"}</Badge>
                {matter?.caseType ? <Badge tone="slate">{matter.caseType}</Badge> : null}
                {matter?.judge ? <Badge tone="slate">{matter.judge}</Badge> : null}
                <Badge tone="slate">Dated {formatSaDate(today)}</Badge>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* ── Side-by-side: prompt | generated output ─────────────────────── */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {/* Prompt pane */}
        <Card className="flex flex-col">
          <CardHeader
            title="Prompt"
            subtitle="Built from the template and the matter facts"
            action={
              <Button variant="secondary" onClick={generate} disabled={!matter}>
                <Icon name="sparkles" className="h-3.5 w-3.5" />
                Generate draft
              </Button>
            }
          />
          <div className="flex flex-1 flex-col gap-2 p-4">
            <label
              htmlFor="instructions"
              className="text-[11px] font-semibold uppercase tracking-wide text-slate-500"
            >
              Instructions
            </label>
            <textarea
              id="instructions"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              rows={3}
              placeholder={template.instruction(ctx)}
              className="w-full resize-y rounded-md border border-slate-300 bg-white px-2.5 py-2 text-[12.5px] leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
            />
            <p className="text-[11px] text-slate-400">
              Leave blank to draft on the matter facts alone. Blank means the template's default
              instruction is used.
            </p>
            <label className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Prompt
            </label>
            <pre className="max-h-[340px] flex-1 overflow-auto whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-[11.5px] leading-relaxed text-slate-600">
              {prompt}
            </pre>
          </div>
        </Card>

        {/* Output pane */}
        <Card className="flex flex-col">
          <CardHeader
            title="Generated draft"
            subtitle={
              draft
                ? `${draft.templateName} · checksum ${draft.checksum}`
                : "Nothing generated yet"
            }
            action={
              draft ? (
                <Badge tone={online ? "green" : "amber"}>
                  {draft.mode === "online" ? "Online" : "Offline"}
                </Badge>
              ) : null
            }
          />
          <div className="flex flex-1 flex-col gap-2 p-4">
            {draft ? (
              <>
                <label
                  htmlFor="draft-title"
                  className="text-[11px] font-semibold uppercase tracking-wide text-slate-500"
                >
                  Document title
                </label>
                <input
                  id="draft-title"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[13px] text-slate-800 focus:border-slate-500 focus:outline-none"
                />
                <pre className="max-h-[420px] flex-1 overflow-auto whitespace-pre rounded-md border border-slate-200 bg-white p-3 font-mono text-[11.5px] leading-relaxed text-slate-700">
                  {draft.content}
                </pre>
                <div className="flex flex-wrap items-center gap-2">
                  <Button onClick={() => void save()} disabled={!online || !matter || saving}>
                    <Icon name="download" className="h-3.5 w-3.5" />
                    {saving ? "Saving…" : "Save as document"}
                  </Button>
                  <Button variant="secondary" onClick={generate}>
                    <Icon name="sparkles" className="h-3.5 w-3.5" />
                    Regenerate
                  </Button>
                  <span className="text-[11px] text-slate-400">
                    {draft.docType === "PLEADING" ? "Pleading" : "Correspondence"} ·{" "}
                    {draft.content.split("\n").length} lines
                  </span>
                </div>
                {!online ? (
                  <p className="text-[11.5px] text-amber-700">
                    Offline: the draft was generated on this device. Reconnect to save it to the
                    matter.
                  </p>
                ) : null}
                {saveMessage ? (
                  <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-emerald-700">
                    <Icon name="check" className="h-3.5 w-3.5" />
                    {saveMessage} Timeline updated.
                  </p>
                ) : null}
                {saveError ? (
                  <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-red-600">
                    <Icon name="alert" className="h-3.5 w-3.5" />
                    Could not save: {saveError}
                  </p>
                ) : null}
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-md border border-dashed border-slate-200 bg-slate-50/60 px-6 py-14 text-center">
                <Icon name="pen" className="h-6 w-6 text-slate-300" />
                <p className="text-[13px] font-medium text-slate-600">No draft yet</p>
                <p className="max-w-xs text-[12px] leading-relaxed text-slate-500">
                  Choose a template and matter, add any instructions, then press
                  <span className="font-medium text-slate-700"> Generate draft</span>. Generation is a
                  deterministic template fill — no external AI call, so it works offline.
                </p>
              </div>
            )}

            {recentDocs.length > 0 ? (
              <div className="mt-1 border-t border-slate-100 pt-2">
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Recent drafts on this matter
                </p>
                <ul className="space-y-1">
                  {recentDocs.slice(0, 4).map((d) => (
                    <li
                      key={d.id}
                      className="flex items-center justify-between gap-2 rounded px-1 py-0.5 text-[12px] text-slate-600"
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <Icon name="file" className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="truncate">{d.title}</span>
                      </span>
                      <span className="shrink-0 text-[11px] text-slate-400">
                        {d.templateId ?? d.docType}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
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
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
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
    </label>
  );
}
