/**
 * Minimal iCalendar (.ics) generator — no email integration required.
 * Produces a VERSION:2.0 event file the user can download and import into
 * Outlook / Google Calendar / Apple Calendar.
 */

function icsEscape(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Format a Date as UTC basic datetime: 20260820T150000Z */
function utcStamp(d: Date): string {
  return d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

export type IcsEvent = {
  uid: string;
  summary: string;
  description?: string;
  location?: string;
  /** Event start (due) timestamp. */
  startsAt: Date;
  /** Event end timestamp (defaults to start + 1 hour). */
  endsAt?: Date;
};

export function buildIcs(e: IcsEvent): string {
  const start = e.startsAt;
  const end = e.endsAt ?? new Date(start.getTime() + 3_600_000);
  const stamp = new Date();

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//JURIS OS//Deadline Engine//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${icsEscape(e.uid)}`,
    `DTSTAMP:${utcStamp(stamp)}`,
    `DTSTART:${utcStamp(start)}`,
    `DTEND:${utcStamp(end)}`,
    `SUMMARY:${icsEscape(e.summary)}`,
  ];
  if (e.description) lines.push(`DESCRIPTION:${icsEscape(e.description)}`);
  if (e.location) lines.push(`LOCATION:${icsEscape(e.location)}`);
  lines.push("END:VEVENT", "END:VCALENDAR");

  return lines.join("\r\n") + "\r\n";
}

/** Trigger a client-side download of the .ics file. */
export function downloadIcs(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
