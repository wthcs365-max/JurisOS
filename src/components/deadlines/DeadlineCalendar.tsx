import { useMemo, useState } from "react";
import { Badge, Button, Card, CardHeader } from "../ui";
import { Icon } from "../icons";
import { buildIcs, downloadIcs } from "~/lib/ics";
import { markDeadlineDone, snoozeDeadline } from "~/lib/server/deadlines";
import type { DeadlineCalendarItem } from "~/lib/server/deadlines";

type View = "month" | "week";
type Urgency = "red" | "amber" | "neutral";

const DAY_MS = 86_400_000;

function startOfDay(d: Date): Date {
  const r = new Date(d);
  r.setHours(0, 0, 0, 0);
  return r;
}

function keyOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * DAY_MS);
}

function startOfWeek(d: Date): Date {
  const r = startOfDay(d);
  const dow = (r.getDay() + 6) % 7; // Monday = 0
  return addDays(r, -dow);
}

function urgencyOf(d: DeadlineCalendarItem, now: Date): Urgency {
  if (d.status === "DONE") return "neutral";
  const diff = (new Date(d.dueAt).getTime() - now.getTime()) / DAY_MS;
  if (diff <= 3) return "red";
  if (diff <= 7) return "amber";
  return "neutral";
}

const URGENCY_DOT: Record<Urgency, string> = {
  red: "bg-red-500",
  amber: "bg-amber-400",
  neutral: "bg-slate-300",
};

const URGENCY_BADGE: Record<Urgency, { label: string; tone: "red" | "amber" | "slate" }> = {
  red: { label: "Due now / within 3 days", tone: "red" },
  amber: { label: "Due within 7 days", tone: "amber" },
  neutral: { label: "In good time", tone: "slate" },
};

export function DeadlineCalendar({
  deadlines,
  onChanged,
}: {
  deadlines: DeadlineCalendarItem[];
  onChanged: () => Promise<void> | void;
}) {
  const today = useMemo(() => startOfDay(new Date()), []);
  const [view, setView] = useState<View>("month");
  const [anchor, setAnchor] = useState<Date>(() => startOfDay(new Date()));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const selected = deadlines.find((d) => d.id === selectedId) ?? null;

  const byDay = useMemo(() => {
    const map = new Map<string, DeadlineCalendarItem[]>();
    for (const d of deadlines) {
      const k = keyOf(new Date(d.dueAt));
      const arr = map.get(k) ?? [];
      arr.push(d);
      map.set(k, arr);
    }
    // sort each bucket by dueAt
    for (const arr of map.values()) arr.sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    return map;
  }, [deadlines]);

  // ── Month grid cells ──────────────────────────────────────────────────────
  const monthCells = useMemo(() => {
    const y = anchor.getFullYear();
    const m = anchor.getMonth();
    const first = new Date(y, m, 1);
    const offset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const cells: (Date | null)[] = [];
    for (let i = 0; i < offset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(y, m, d));
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [anchor]);

  // ── Week columns ──────────────────────────────────────────────────────────
  const weekDays = useMemo(() => {
    const monday = startOfWeek(anchor);
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  }, [anchor]);

  const monthLabel = anchor.toLocaleDateString("en-ZA", { month: "long", year: "numeric" });
  const weekLabel = `${weekDays[0].toLocaleDateString("en-ZA", { day: "numeric", month: "short" })} – ${weekDays[6].toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" })}`;

  function shift(by: number) {
    setAnchor((prev) => {
      if (view === "month") return new Date(prev.getFullYear(), prev.getMonth() + by, 1);
      return addDays(prev, by * 7);
    });
  }

  function goToday() {
    setAnchor(startOfDay(new Date()));
    setSelectedId(null);
  }

  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      await onChanged();
    } finally {
      setBusy(false);
    }
  }

  function handleMarkDone() {
    if (!selected) return;
    void run(async () => {
      await markDeadlineDone({ data: { id: selected.id } });
      setSelectedId(null);
    });
  }

  function handleSnooze(days: number) {
    if (!selected) return;
    void run(async () => {
      await snoozeDeadline({ data: { id: selected.id, days } });
      setSelectedId(null);
    });
  }

  function handleIcs() {
    if (!selected) return;
    const d = selected;
    const ics = buildIcs({
      uid: `deadline-${d.id}@juris-os`,
      summary: `${d.title} — due`,
      description: [d.rule, `Matter: ${d.matterTitle}`, `JURIS OS Deadline Engine`].filter(Boolean).join("\n"),
      location: d.matterCourt ?? undefined,
      startsAt: new Date(d.dueAt),
    });
    downloadIcs(`deadline-${d.id}.ics`, ics);
  }

  return (
    <Card>
      <CardHeader
        title="Deadline Calendar"
        subtitle="Firm deadlines — red ≤3 days or overdue · amber ≤7 days"
        action={
          <div className="flex items-center gap-1">
            {(["month", "week"] as View[]).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={`rounded-md px-2.5 py-1 text-[12px] font-medium capitalize transition-colors ${
                  view === v
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        }
      />

      {/* Toolbar */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2">
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" className="px-2 py-1" onClick={() => shift(-1)} aria-label="Previous">
            <Icon name="chevronDown" className="h-4 w-4 rotate-90" />
          </Button>
          <Button variant="ghost" className="px-2 py-1" onClick={() => shift(1)} aria-label="Next">
            <Icon name="chevronDown" className="h-4 w-4 -rotate-90" />
          </Button>
          <p className="ml-1 text-[13px] font-semibold text-slate-800">
            {view === "month" ? monthLabel : weekLabel}
          </p>
        </div>
        <Button variant="secondary" className="px-2.5 py-1 text-[12px]" onClick={goToday}>
          Today
        </Button>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-1.5">
        {(["red", "amber", "neutral"] as Urgency[]).map((u) => (
          <span key={u} className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
            <span className={`h-2 w-2 rounded-full ${URGENCY_DOT[u]}`} />
            {URGENCY_BADGE[u].label}
          </span>
        ))}
      </div>

      {/* ── Month view ─────────────────────────────────────────────────────── */}
      {view === "month" ? (
        <div className="p-3">
          <div className="grid grid-cols-7 gap-px">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="px-1.5 pb-1 text-center text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                {d}
              </div>
            ))}
            {monthCells.map((date, i) => {
              if (!date) return <div key={`x${i}`} className="min-h-[74px] rounded-md bg-slate-50/60" />;
              const k = keyOf(date);
              const items = byDay.get(k) ?? [];
              const isToday = keyOf(today) === k;
              return (
                <div
                  key={k}
                  className={`min-h-[74px] rounded-md border p-1 ${
                    isToday ? "border-slate-400 bg-slate-50" : "border-transparent hover:border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <p className={`px-1 text-[11px] ${isToday ? "font-bold text-slate-900" : "text-slate-500"}`}>
                    {date.getDate()}
                  </p>
                  <div className="mt-0.5 space-y-0.5">
                    {items.slice(0, 3).map((d) => {
                      const u = urgencyOf(d, today);
                      return (
                        <button
                          key={d.id}
                          onClick={() => setSelectedId(d.id)}
                          title={`${d.title} (${d.matterTitle})`}
                          className="flex w-full items-center gap-1 rounded px-1 py-0.5 text-left text-[10px] leading-tight text-slate-700 hover:bg-white"
                        >
                          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${URGENCY_DOT[u]}`} />
                          <span className="truncate">{d.title}</span>
                        </button>
                      );
                    })}
                    {items.length > 3 ? (
                      <p className="px-1 text-[9px] font-medium text-slate-400">+{items.length - 3} more</p>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* ── Week view ───────────────────────────────────────────────────── */
        <div className="grid grid-cols-7 gap-px p-3">
          {weekDays.map((d) => {
            const k = keyOf(d);
            const items = byDay.get(k) ?? [];
            const isToday = keyOf(today) === k;
            return (
              <div key={k} className={`min-h-[120px] rounded-md border p-1.5 ${isToday ? "border-slate-300 bg-slate-50" : "border-transparent"}`}>
                <p className={`text-[11px] ${isToday ? "font-bold text-slate-900" : "font-medium text-slate-500"}`}>
                  {d.toLocaleDateString("en-ZA", { weekday: "short", day: "numeric" })}
                </p>
                <div className="mt-1 space-y-1">
                  {items.length === 0 ? (
                    <p className="text-[10px] text-slate-300">—</p>
                  ) : (
                    items.map((d2) => {
                      const u = urgencyOf(d2, today);
                      return (
                        <button
                          key={d2.id}
                          onClick={() => setSelectedId(d2.id)}
                          className="block w-full rounded-md border border-slate-200 bg-white px-1.5 py-1 text-left shadow-sm hover:border-slate-300"
                        >
                          <span className="flex items-center gap-1">
                            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${URGENCY_DOT[u]}`} />
                            <span className="truncate text-[10px] font-medium text-slate-800">{d2.title}</span>
                          </span>
                          <span className="mt-0.5 block truncate text-[9px] text-slate-400">
                            {new Date(d2.dueAt).toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" })} · {d2.matterTitle}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Detail panel ───────────────────────────────────────────────────── */}
      {selected ? (
        <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[13px] font-semibold text-slate-900">{selected.title}</h3>
                <Badge tone={selected.status === "DONE" ? "green" : selected.status === "SNOOZED" ? "blue" : "slate"}>
                  {selected.status}
                </Badge>
                <Badge tone={URGENCY_BADGE[urgencyOf(selected, today)].tone}>
                  {URGENCY_BADGE[urgencyOf(selected, today)].label}
                </Badge>
              </div>
              <p className="mt-1 text-[12px] text-slate-600">
                {selected.matterTitle}
                {selected.matterCourt ? ` · ${selected.matterCourt}` : ""}
              </p>
              <p className="mt-0.5 text-[12px] font-medium text-slate-800">
                Due{" "}
                {new Date(selected.dueAt).toLocaleDateString("en-ZA", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}{" "}
                · {new Date(selected.dueAt).toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" })}
              </p>
              {selected.rule ? (
                <p className="mt-0.5 text-[11px] text-slate-500">Rule: {selected.rule}</p>
              ) : null}
            </div>
            <button
              onClick={() => setSelectedId(null)}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Close detail"
            >
              <Icon name="x" className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={handleMarkDone} disabled={busy || selected.status === "DONE"}>
              <Icon name="check" className="h-3.5 w-3.5" />
              Mark Done
            </Button>
            <div className="flex items-center gap-1">
              <span className="text-[11px] text-slate-500">Snooze:</span>
              {[3, 7, 14].map((n) => (
                <Button key={n} variant="ghost" className="px-2 py-1 text-[12px]" onClick={() => handleSnooze(n)} disabled={busy}>
                  +{n}d
                </Button>
              ))}
            </div>
            <Button variant="secondary" onClick={handleIcs}>
              <Icon name="download" className="h-3.5 w-3.5" />
              Add to Outlook (.ics)
            </Button>
          </div>
        </div>
      ) : (
        <div className="border-t border-slate-100 px-4 py-3 text-[12px] text-slate-400">
          Click a deadline in the calendar to see details and take action.
        </div>
      )}
    </Card>
  );
}
