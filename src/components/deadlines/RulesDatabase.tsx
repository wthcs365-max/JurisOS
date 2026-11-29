import { useMemo, useState } from "react";
import { Badge, Card, CardHeader } from "../ui";
import { Icon } from "../icons";
import {
  COURT_LABELS,
  COURT_ORDER,
  RULES,
  COUNTING_LABELS,
  type CourtKey,
} from "~/lib/deadlineEngine";

export function RulesDatabase() {
  const [query, setQuery] = useState("");
  const [court, setCourt] = useState<"all" | CourtKey>("all");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return RULES.filter((r) => {
      if (court !== "all" && r.court !== court) return false;
      if (!q) return true;
      const haystack = [
        COURT_LABELS[r.court],
        r.ruleNumber,
        r.title,
        r.source,
        r.note ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [query, court]);

  const verifiedCount = RULES.filter((r) => r.verified).length;

  return (
    <Card>
      <CardHeader
        title="Rules Database"
        subtitle={`${RULES.length} rules in the engine · ${verifiedCount} VERIFIED · audit pending on the rest`}
        action={<Icon name="library" className="h-4 w-4 text-slate-400" />}
      />
      <div className="flex flex-col gap-2 border-b border-slate-100 px-4 py-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Icon name="search" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by court, rule number or description…"
            className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-[13px] text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
          />
        </div>
        <select
          value={court}
          onChange={(e) => setCourt(e.target.value as "all" | CourtKey)}
          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[13px] text-slate-700 focus:border-slate-500 focus:outline-none"
        >
          <option value="all">All courts</option>
          {COURT_ORDER.map((c) => (
            <option key={c} value={c}>
              {COURT_LABELS[c]}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <p className="px-4 py-8 text-center text-[13px] text-slate-400">
          No rules match “{query}”.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left">
            <thead>
              <tr className="border-b border-slate-100 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                <th className="px-4 py-2">Court</th>
                <th className="px-4 py-2">Rule</th>
                <th className="px-4 py-2">Period</th>
                <th className="px-4 py-2">Source</th>
                <th className="px-4 py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((r) => (
                <tr key={r.id} className="align-top hover:bg-slate-50/70">
                  <td className="whitespace-nowrap px-4 py-2.5 text-[12px] font-medium text-slate-700">
                    {COURT_LABELS[r.court]}
                  </td>
                  <td className="px-4 py-2.5">
                    <p className="text-[13px] font-medium text-slate-900">
                      {r.ruleNumber} — {r.title}
                    </p>
                    {r.note ? (
                      <p className="mt-0.5 max-w-md text-[11px] leading-snug text-slate-500">{r.note}</p>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-[12px] text-slate-700">
                    {r.unit === "hours"
                      ? `${r.days} hours`
                      : `${r.days} ${COUNTING_LABELS[r.counting]}`}
                    {r.diesNon ? (
                      <span className="block text-[10px] text-slate-400">+ dies non excluded</span>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-slate-600">
                    {r.source}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    {r.verified ? (
                      <Badge tone="green">VERIFIED</Badge>
                    ) : (
                      <Badge tone="slate">Unverified</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="border-t border-slate-100 px-4 py-2.5">
        <p className="text-[11px] text-slate-400">
          Verified rows checked against statute text (labour/CCMA briefing pack). All other rows await audit by the legal researcher — treat as high-confidence practice knowledge, not authority.
        </p>
      </div>
    </Card>
  );
}
