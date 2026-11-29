/**
 * JURIS OS — Deadline Engine (pure, client-safe module).
 *
 * Computes court / statutory deadlines from a start ("served") date and a rule.
 * No DB access, no I/O — the calculation runs on the client so it keeps working
 * in the offline desktop app later; server functions only persist results.
 *
 * Counting methods per rule:
 *   - "calendar"          : every day counts (weekends + public holidays included)
 *   - "business"          : skip Saturdays and Sundays
 *   - "business_holidays" : skip Saturdays, Sundays AND SA public holidays
 *   - diesNon flag        : additionally skip the court recess (dies non) —
 *                           21 December to 15 January inclusive (HCR 1 / MCR 1)
 *
 * ⚠️ The SA public holiday list is hardcoded per year and MUST be updated yearly
 * (and re-verified against the Government Gazette). Dates are the *observed*
 * dates: when a public holiday falls on a Sunday, the following Monday is a
 * public holiday (Public Holidays Act 36 of 1994). Holidays falling on a
 * Saturday get no day in lieu.
 */

// ── SA public holidays, 2026 (observed dates — verified against
//    date.nager.at/api/v3/PublicHolidays/2026/ZA, a public-calendar source) ────
export const SA_PUBLIC_HOLIDAYS: Record<string, string> = {
  "2026-01-01": "New Year's Day",
  "2026-03-21": "Human Rights Day",
  "2026-04-03": "Good Friday",
  "2026-04-06": "Family Day",
  "2026-04-27": "Freedom Day",
  "2026-05-01": "Workers' Day",
  "2026-06-16": "Youth Day",
  "2026-08-10": "National Women's Day (observed)",
  "2026-09-24": "Heritage Day",
  "2026-12-16": "Day of Reconciliation",
  "2026-12-25": "Christmas Day",
  "2026-12-26": "Day of Goodwill",
};
/** Update this when a new year's list is added (see module docstring). */
export const HOLIDAYS_YEAR = 2026;

// ── Courts ────────────────────────────────────────────────────────────────────

export type CourtKey =
  | "high-court"
  | "sca"
  | "magistrates"
  | "constitutional-court"
  | "labour-ccma";

export const COURT_LABELS: Record<CourtKey, string> = {
  "high-court": "High Court",
  sca: "Supreme Court of Appeal",
  magistrates: "Magistrates' Courts",
  "constitutional-court": "Constitutional Court",
  "labour-ccma": "Labour / CCMA",
};

export const COURT_ORDER: CourtKey[] = [
  "high-court",
  "sca",
  "magistrates",
  "constitutional-court",
  "labour-ccma",
];

// ── Rules ─────────────────────────────────────────────────────────────────────

export type CountingMethod = "calendar" | "business" | "business_holidays";

export const COUNTING_LABELS: Record<CountingMethod, string> = {
  calendar: "calendar days",
  business: "business days (Mon–Fri)",
  business_holidays: "business days + SA public holidays",
};

export type DeadlineRule = {
  id: string;
  court: CourtKey;
  /** Rule number, e.g. "19(1)" — displayed next to the description. */
  ruleNumber: string;
  /** Human description of what must happen. */
  title: string;
  /** Number of days (or hours when unit === "hours") allowed. */
  days: number;
  unit?: "days" | "hours";
  counting: CountingMethod;
  /** Skip the 21 Dec – 15 Jan court recess (dies non). */
  diesNon?: boolean;
  /** Source citation, e.g. "Uniform Rule 19(1)". */
  source: string;
  /** FALSE until audited by the legal researcher. Labour/CCMA rows verified
   *  against statute text in the briefing pack are TRUE. */
  verified: boolean;
  note?: string;
};

/**
 * Starter rules database. Civil rules are high-confidence practice knowledge —
 * deliberately marked verified:false so the legal researcher audits each one
 * before it ships as authoritative. The Labour / CCMA rows flagged true are
 * verified against consolidated statute text (briefing-pack 03 §1–§5).
 */
export const RULES: DeadlineRule[] = [
  // ── High Court (Uniform Rules) ─────────────────────────────────────────────
  {
    id: "hcr-19-1-nid",
    court: "high-court",
    ruleNumber: "19(1)",
    title: "Notice of intention to defend",
    days: 10,
    counting: "business_holidays",
    diesNon: true,
    source: "Uniform Rule 19(1)",
    verified: false,
    note: "10 court days after service of summons. Confirm dies non/weekend practice per HCR 1.",
  },
  {
    id: "hcr-22-1-plea",
    court: "high-court",
    ruleNumber: "22(1)",
    title: "Delivery of plea",
    days: 15,
    counting: "business_holidays",
    diesNon: true,
    source: "Uniform Rule 22(1)",
    verified: false,
    note: "15 court days after notice of intention to defend.",
  },
  {
    id: "hcr-30-2-irregular",
    court: "high-court",
    ruleNumber: "30(2)(a)",
    title: "Application to set aside irregular step",
    days: 10,
    counting: "business_holidays",
    diesNon: true,
    source: "Uniform Rule 30(2)(a)",
    verified: false,
    note: "Within 10 days of becoming aware of the irregular step.",
  },
  {
    id: "hcr-32-1-sj",
    court: "high-court",
    ruleNumber: "32(1)",
    title: "Application for summary judgment",
    days: 15,
    counting: "business_holidays",
    diesNon: true,
    source: "Uniform Rule 32(1)",
    verified: false,
    note: "Within 15 days after delivery of notice of intention to defend.",
  },
  {
    id: "hcr-35-1-discovery",
    court: "high-court",
    ruleNumber: "35(1)",
    title: "Discovery — delivery of discovery affidavit",
    days: 20,
    counting: "business_holidays",
    diesNon: true,
    source: "Uniform Rule 35(1)",
    verified: false,
    note: "Within 20 days after close of pleadings.",
  },
  {
    id: "hcr-53-1-review",
    court: "high-court",
    ruleNumber: "53(1)(b)",
    title: "Application for review of proceedings",
    days: 60,
    counting: "calendar",
    source: "Uniform Rule 53(1)(b)",
    verified: false,
    note: "Within 60 days after the proceedings sought to be reviewed were concluded.",
  },
  {
    id: "hcr-6-5-oppose",
    court: "high-court",
    ruleNumber: "6(5)(d)(ii)",
    title: "Answering affidavit in motion proceedings",
    days: 15,
    counting: "business_holidays",
    diesNon: true,
    source: "Uniform Rule 6(5)(d)(ii)",
    verified: false,
    note: "Within 15 days after delivery of notice of intention to oppose.",
  },

  // ── Supreme Court of Appeal ────────────────────────────────────────────────
  {
    id: "sca-7-1-appeal",
    court: "sca",
    ruleNumber: "7(1)",
    title: "Notice of appeal to SCA",
    days: 20,
    counting: "calendar",
    source: "SCA Rule 7(1)",
    verified: false,
    note: "20 days after judgment (2019 amendment; the historical period was 21 days). Verify against current SCA Rules.",
  },
  {
    id: "sca-19-1-lta",
    court: "sca",
    ruleNumber: "19(1)(a)",
    title: "Application for leave to appeal to SCA",
    days: 15,
    counting: "calendar",
    source: "SCA Rule 19(1)(a)",
    verified: false,
    note: "Within 15 days after the judgment or order appealed against. Verify rule number against current SCA Rules.",
  },

  // ── Magistrates' Courts (Rules of the Magistrates' Courts Act, GN R740) ────
  {
    id: "mcr-13-1-nid",
    court: "magistrates",
    ruleNumber: "13(1)(b)",
    title: "Notice of intention to defend",
    days: 10,
    counting: "business_holidays",
    diesNon: true,
    source: "MC Rule 13(1)(b)",
    verified: false,
    note: "Within 10 days of service of summons. Confirm rule number against MC Rules (GN R740 of 2010).",
  },
  {
    id: "mcr-17-2-plea",
    court: "magistrates",
    ruleNumber: "17(2)",
    title: "Delivery of plea",
    days: 10,
    counting: "business_holidays",
    diesNon: true,
    source: "MC Rule 17(2)",
    verified: false,
    note: "Within 10 days after notice of intention to defend. Confirm rule number (some citations use 19).",
  },
  {
    id: "mcr-14-1-sj",
    court: "magistrates",
    ruleNumber: "14(1)",
    title: "Application for summary judgment",
    days: 10,
    counting: "business_holidays",
    diesNon: true,
    source: "MC Rule 14(1)",
    verified: false,
    note: "Within 10 days after delivery of notice of intention to defend. Confirm rule number.",
  },
  {
    id: "mcr-23-1-discovery",
    court: "magistrates",
    ruleNumber: "23(1)",
    title: "Discovery — delivery of discovery affidavit",
    days: 20,
    counting: "business_holidays",
    diesNon: true,
    source: "MC Rule 23(1)",
    verified: false,
    note: "Within 20 days after close of pleadings. Confirm rule number.",
  },

  // ── Constitutional Court ───────────────────────────────────────────────────
  {
    id: "cc-19-2-lta",
    court: "constitutional-court",
    ruleNumber: "19(2)",
    title: "Application for leave to appeal to Constitutional Court",
    days: 15,
    counting: "calendar",
    source: "CC Rules r19(2)",
    verified: false,
    note: "Within 15 days of the judgment/order. Verify against current CC Rules.",
  },

  // ── Labour / CCMA (VERIFIED against consolidated statute text — briefing
  //    pack 03, status ✅; researcher's own audit legend) ─────────────────────
  {
    id: "lra-191-1-b-dismissal",
    court: "labour-ccma",
    ruleNumber: "s191(1)(b)(i)",
    title: "Refer dismissal dispute to CCMA / bargaining council for conciliation",
    days: 30,
    counting: "calendar",
    source: "LRA s191(1)(b)(i)",
    verified: true,
    note: "Calendar days from date of dismissal; constructive dismissal = date of resignation. Late referral: good cause + CCMA Rule 15 condonation.",
  },
  {
    id: "lra-191-1-b-ulp",
    court: "labour-ccma",
    ruleNumber: "s191(1)(b)(ii)",
    title: "Refer unfair labour practice dispute",
    days: 90,
    counting: "calendar",
    source: "LRA s191(1)(b)(ii)",
    verified: true,
    note: "Calendar days from date of the act or omission; s186(2)(a)–(d).",
  },
  {
    id: "lra-191-5-arbitration",
    court: "labour-ccma",
    ruleNumber: "s191(5)",
    title: "Refer dispute to arbitration after certificate of outcome",
    days: 90,
    counting: "calendar",
    source: "LRA s191(5)",
    verified: true,
    note: "Calendar days after the date the certificate was issued; late referral needs condonation.",
  },
  {
    id: "lra-145-1-review",
    court: "labour-ccma",
    ruleNumber: "s145(1)(a)",
    title: "Labour Court review of CCMA / bargaining council arbitration award",
    days: 42,
    counting: "calendar",
    source: "LRA s145(1)(a)",
    verified: true,
    note: "6 weeks (42 calendar days) from date the award was served on the applicant. Corruption exception s145(1)(b); condonation s145(1A).",
  },
  {
    id: "bcea-37-1-a-notice",
    court: "labour-ccma",
    ruleNumber: "s37(1)(a)",
    title: "Notice of termination — employed up to 4 weeks",
    days: 7,
    counting: "calendar",
    source: "BCEA s37(1)(a)",
    verified: true,
    note: "1 week (7 calendar days).",
  },
  {
    id: "bcea-37-1-b-notice",
    court: "labour-ccma",
    ruleNumber: "s37(1)(b)",
    title: "Notice of termination — employed >4 weeks up to 1 year",
    days: 14,
    counting: "calendar",
    source: "BCEA s37(1)(b)",
    verified: true,
    note: "2 weeks (14 calendar days).",
  },
  {
    id: "bcea-37-1-c-notice",
    court: "labour-ccma",
    ruleNumber: "s37(1)(c)",
    title: "Notice of termination — employed over 1 year (or farm/domestic >4 weeks)",
    days: 28,
    counting: "calendar",
    source: "BCEA s37(1)(c)",
    verified: true,
    note: "4 weeks (28 calendar days). Collective agreement may shorten (s37(2)).",
  },
  {
    id: "bcea-41-2-severance",
    court: "labour-ccma",
    ruleNumber: "s41(2)",
    title: "Severance pay — 1 week's pay per completed year of continuous service",
    days: 7,
    counting: "calendar",
    source: "BCEA s41(2)",
    verified: true,
    note: "Multiplier rule: 1 week (7 days' pay) per completed year, per s35. Not a date deadline.",
  },
  {
    id: "lra-189a-7-consult",
    court: "labour-ccma",
    ruleNumber: "s189A(7)",
    title: "Large-scale retrenchment — minimum consultation period before notice of dismissal",
    days: 60,
    counting: "calendar",
    source: "LRA s189A(7) / s189A(13)",
    verified: false,
    note: "60 calendar days minimum (employers >50 employees; s189A(1) thresholds). Subsection precision pending researcher verification.",
  },
  {
    id: "lra-64-1-a-strike",
    court: "labour-ccma",
    ruleNumber: "s64(1)(a)–(b)",
    title: "Protected strike — issue referred, 30 days elapsed or certificate issued",
    days: 30,
    counting: "calendar",
    source: "LRA s64(1)(a)–(b)",
    verified: true,
    note: "Strike may commence once the 30 days have elapsed or the certificate is issued, whichever is earlier.",
  },
  {
    id: "lra-64-1-c-strike-notice",
    court: "labour-ccma",
    ruleNumber: "s64(1)(c)–(d)",
    title: "Written notice of strike to employer",
    days: 48,
    unit: "hours",
    counting: "calendar",
    source: "LRA s64(1)(c)–(d)",
    verified: true,
    note: "48 hours (24 hours where the State is the employer). Continuous hours — no weekend/holiday adjustment.",
  },
  {
    id: "lra-64-2-lockout",
    court: "labour-ccma",
    ruleNumber: "s64(2)",
    title: "Lockout notice by employer",
    days: 48,
    unit: "hours",
    counting: "calendar",
    source: "LRA s64(2)",
    verified: true,
    note: "48 hours (24 hours for the State). Continuous hours.",
  },
];

// ── Helpers ──────────────────────────────────────────────────────────────────

const DAY_MS = 86_400_000;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** Local (server/client tz) date key YYYY-MM-DD. */
export function dateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function toDate(v: Date | string): Date {
  return typeof v === "string" ? new Date(v) : new Date(v.getTime());
}

function isWeekend(d: Date): boolean {
  const w = d.getDay();
  return w === 0 || w === 6;
}

export function isPublicHoliday(d: Date): boolean {
  return dateKey(d) in SA_PUBLIC_HOLIDAYS;
}

export function holidayName(d: Date): string | null {
  return SA_PUBLIC_HOLIDAYS[dateKey(d)] ?? null;
}

/** Dies non: 21 December – 15 January inclusive (HCR 1 / MCR 1). */
export function inDiesNon(d: Date): boolean {
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return (m === 12 && day >= 21) || (m === 1 && day <= 15);
}

// ── Calculation ───────────────────────────────────────────────────────────────

export type CalcStep = {
  label: string;
  date: string; // ISO date of the step's anchor date (yyyy-mm-dd)
  detail?: string;
};

export type CalcResult = {
  /** Due timestamp (local, with the due hour applied). */
  dueAt: Date;
  steps: CalcStep[];
  skippedWeekends: string[];
  skippedHolidays: string[];
  skippedDiesNon: string[];
};

/** Default due time of day, end of the business day (17:00). */
export const DEFAULT_DUE_HOUR = 17;

/**
 * Compute the due date for a rule from a start date.
 * The start date is day 0 (the day of service) — counting begins the next day.
 */
export function computeDeadline(
  start: Date | string,
  rule: DeadlineRule,
  dueHour: number = DEFAULT_DUE_HOUR,
): CalcResult {
  const startDate = toDate(start);

  const steps: CalcStep[] = [
    { label: "Start (served date)", date: dateKey(startDate) },
  ];

  // Hours rules (e.g. strike notice): continuous elapsed time, no day skipping.
  if (rule.unit === "hours") {
    const dueAt = new Date(startDate.getTime() + rule.days * 3_600_000);
    steps.push({
      label: `Add ${rule.days} hours (continuous)`,
      date: dateKey(dueAt),
      detail: `Due ${dueAt.toLocaleString("en-ZA")}`,
    });
    steps.push({
      label: "Due",
      date: dateKey(dueAt),
      detail: formatDue(dueAt),
    });
    return {
      dueAt,
      steps,
      skippedWeekends: [],
      skippedHolidays: [],
      skippedDiesNon: [],
    };
  }

  startDate.setHours(0, 0, 0, 0);

  const skipWeekends = rule.counting !== "calendar";
  const skipHolidays = rule.counting === "business_holidays";
  const skipDiesNon = rule.diesNon === true;

  const skippedWeekends: string[] = [];
  const skippedHolidays: string[] = [];
  const skippedDiesNon: string[] = [];

  let cursor = new Date(startDate);
  let counted = 0;
  while (counted < rule.days) {
    cursor = new Date(cursor.getTime() + DAY_MS);
    if (skipWeekends && isWeekend(cursor)) {
      skippedWeekends.push(dateKey(cursor));
      continue;
    }
    if (skipHolidays && isPublicHoliday(cursor)) {
      skippedHolidays.push(dateKey(cursor));
      continue;
    }
    if (skipDiesNon && inDiesNon(cursor)) {
      skippedDiesNon.push(dateKey(cursor));
      continue;
    }
    counted++;
  }

  steps.push({
    label: `Count ${rule.days} ${COUNTING_LABELS[rule.counting]}`,
    date: dateKey(cursor),
    detail: `${counted} day${counted === 1 ? "" : "s"} counted from the day after service`,
  });

  if (skippedWeekends.length > 0) {
    steps.push({
      label: `Skip ${skippedWeekends.length} weekend day${skippedWeekends.length === 1 ? "" : "s"}`,
      date: dateKey(cursor),
      detail: skippedWeekends.map(prettyKey).join(", "),
    });
  }
  if (skippedHolidays.length > 0) {
    steps.push({
      label: `Skip ${skippedHolidays.length} SA public holiday${skippedHolidays.length === 1 ? "" : "s"}`,
      date: dateKey(cursor),
      detail: skippedHolidays
        .map((k) => `${prettyKey(k)} (${SA_PUBLIC_HOLIDAYS[k]})`)
        .join(", "),
    });
  }
  if (skippedDiesNon.length > 0) {
    steps.push({
      label: `Skip ${skippedDiesNon.length} dies non day${skippedDiesNon.length === 1 ? "" : "s"} (court recess 21 Dec–15 Jan)`,
      date: dateKey(cursor),
      detail: skippedDiesNon.map(prettyKey).join(", "),
    });
  }

  const dueAt = new Date(cursor);
  dueAt.setHours(dueHour, 0, 0, 0);

  steps.push({ label: "Due", date: dateKey(cursor), detail: formatDue(dueAt) });
  return { dueAt, steps, skippedWeekends, skippedHolidays, skippedDiesNon };
}

function prettyKey(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-ZA", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export function formatDue(d: Date): string {
  return d.toLocaleDateString("en-ZA", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }) +
    ` · ${d.toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" })}`;
}

/** Short label used in the calculator rule picker, e.g. "HCR 19(1) — 10 business days". */
export function ruleLabel(rule: DeadlineRule): string {
  const unitLabel = rule.unit === "hours" ? `${rule.days} hours` : `${rule.days} ${COUNTING_LABELS[rule.counting]}`;
  return `${rule.ruleNumber} — ${rule.title} (${unitLabel})`;
}
