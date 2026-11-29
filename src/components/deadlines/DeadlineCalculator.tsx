import { useMemo, useState } from "react";
import { Badge, Button, Card, CardHeader } from "../ui";
import { Icon } from "../icons";
import {
  COURT_LABELS,
  COURT_ORDER,
  HOLIDAYS_YEAR,
  RULES,
  computeDeadline,
  dateKey,
  formatDue,
  ruleLabel,
  type DeadlineRule,
} from "~/lib/deadlineEngine";
import { createComputedDeadline } from "~/lib/server/deadlines";
import type { MatterBrief } from "~/lib/server/deadlines";

export function DeadlineCalculator({ matters }: { matters: MatterBrief[] }) {
  const today = useMemo(() => {
    const d = new Date();
    return dateKey(d);
  }, []);
  const [servedDate, setServedDate] = useState(today);
  const [ruleId, setRuleId] = useState<string>(RULES[0]?.id ?? "");
  const [matterId, setMatterId] = useState<string>("");
  const [saved, setSaved] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rule: DeadlineRule | undefined = RULES.find((r) => r.id === ruleId);
  const result = useMemo(() => {
    if (!servedDate || !rule) return null;
    try {
      return computeDeadline(servedDate, rule);
    } catch {
      return null;
    }
  }, [servedDate, rule]);

  const dueLabel = result ? formatDue(result.dueAt) : "—";

  async function saveDeadline() {
    if (!result || !matterId) return;
    setSaving(true);
    setError(null);
    setSaved(null);
    try {
      const title = rule
        ? `${rule.title} — ${rule.ruleNumber}`
        : "Deadline";
      await createComputedDeadline({
        data: {
          matterId,
          title,
          dueAt: result.dueAt.toISOString(),
          rule: rule ? `${rule.source} — ${rule.days} ${rule.unit ?? "days"}` : null,
        },
      });
      setSaved("Saved to matter — appears in the calendar below.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Deadline Calculator"
        subtitle={`Rule engine · SA public holidays ${HOLIDAYS_YEAR} hardcoded (update yearly)`}
        action={<Icon name="clock" className="h-4 w-4 text-slate-400" />}
      />
      <div className="space-y-3.5 px-4 py-4">
        {/* Served date */}
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Served date
          </span>
          <input
            type="date"
            value={servedDate}
            onChange={(e) => {
              setServedDate(e.target.value);
              setSaved(null);
            }}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-slate-800 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
          />
        </label>

        {/* Rule selector grouped by court */}
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Rule
          </span>
          <select
            value={ruleId}
            onChange={(e) => {
              setRuleId(e.target.value);
              setSaved(null);
            }}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-slate-800 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
          >
            {COURT_ORDER.map((court) => (
              <optgroup key={court} label={COURT_LABELS[court]}>
                {RULES.filter((r) => r.court === court).map((r) => (
                  <option key={r.id} value={r.id}>
                    {ruleLabel(r)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>

        {/* Optional matter */}
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Attach to matter <span className="font-normal normal-case text-slate-400">(optional)</span>
          </span>
          <select
            value={matterId}
            onChange={(e) => {
              setMatterId(e.target.value);
              setSaved(null);
            }}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-slate-800 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
          >
            <option value="">— none —</option>
            {matters.map((m) => (
              <option key={m.id} value={m.id}>
                {m.matterNumber} · {m.title}
              </option>
            ))}
          </select>
        </label>

        {/* Result */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Due date
          </p>
          <p className="mt-1 text-lg font-semibold tracking-tight text-slate-900">
            {dueLabel}
          </p>
          {rule ? (
            <p className="mt-0.5 text-[11px] text-slate-500">
              {rule.source} · {rule.unit === "hours" ? `${rule.days} hours` : `${rule.days} ${rule.counting === "calendar" ? "calendar" : rule.counting === "business" ? "business" : "business + holidays"} day${rule.days === 1 ? "" : "s"}`}
              {rule.diesNon ? " · dies non applied" : ""}
            </p>
          ) : null}

          {result ? (
            <ol className="mt-3 space-y-1.5 border-t border-slate-200 pt-3">
              {result.steps.map((s, i) => (
                <li key={i} className="flex items-start gap-2 text-[12px]">
                  <span
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold ${
                      i === result.steps.length - 1
                        ? "bg-slate-900 text-white"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="font-medium text-slate-800">{s.label}</p>
                    <p className="text-slate-500">
                      {s.detail ?? s.date}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={() => void saveDeadline()}
            disabled={!matterId || saving}
            className="flex-1 justify-center"
          >
            <Icon name="plus" className="h-3.5 w-3.5" />
            {saving ? "Saving…" : "Save to matter"}
          </Button>
        </div>
        {saved ? (
          <p className="flex items-center gap-1.5 text-[12px] font-medium text-emerald-700">
            <Icon name="check" className="h-3.5 w-3.5" /> {saved}
          </p>
        ) : null}
        {error ? (
          <p className="flex items-center gap-1.5 text-[12px] font-medium text-red-600">
            <Icon name="alert" className="h-3.5 w-3.5" /> {error}
          </p>
        ) : null}
        {!matterId ? (
          <p className="text-[11px] text-slate-400">
            Calculation runs locally — attach a matter to persist it to the calendar.
          </p>
        ) : null}

        {rule && rule.verified ? (
          <div className="flex items-center gap-1.5">
            <Badge tone="green">VERIFIED</Badge>
            <span className="text-[11px] text-slate-500">Statute-verified by legal research</span>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
