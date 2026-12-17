/**
 * The periods the home figures are read for, as the web's switch has them (`kheengz-nextjs/lib/period.ts`): the
 * business's days "so far" (Today, Week from Monday, Month, Year), sent as bare days ("2026-12-01"), which the API
 * reads as whole days on its business zone (`App\Support\ReportScope`). The owner's figures are the business's days
 * wherever the phone is, so "today" is worked out on the zone the API sends (`business_timezone` at sign-in and in
 * the profile, kept on the phone for offline starts: `src/ctx.tsx`), never on a zone or offset written here (MRDRS's
 * note, 16 Dec 2026). Not known yet, or not a zone this phone knows: the phone's own clock.
 */

let businessZone: string | null = null;

/** Whether this phone's time zone data knows the zone (an unknown one throws a RangeError). */
function knownZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** Takes the zone the API sent; a missing or unknown one leaves the phone's own clock in charge. */
export function setBusinessTimezone(zone: string | null | undefined) {
  businessZone = zone && knownZone(zone) ? zone : null;
}

/** The zone "today" is worked out on: the business's, or null for the phone's own clock. */
export const businessTimezone = () => businessZone;

export const PERIODS = [
  { value: "today", label: "Today" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
] as const;

export type PeriodKey = (typeof PERIODS)[number]["value"];

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

/**
 * The business's today as a calendar day (a UTC-midnight Date used only for day arithmetic), at `now`. On the
 * business's zone when known (real zone rules, so a zone with summer time is right too), else the phone's own date.
 */
function businessToday(now: Date): Date {
  if (businessZone) {
    try {
      const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: businessZone, year: "numeric", month: "2-digit", day: "2-digit" })
        .format(now)
        .split("-")
        .map(Number);
      if (y && m && d) return new Date(Date.UTC(y, m - 1, d));
    } catch {
      // Checked when set; fall through to the phone's own clock rather than guess an offset.
    }
  }
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

/** A period's first and last business day: from its start to today (`now` for tests; the current moment otherwise). */
export function periodRange(key: PeriodKey, now: Date = new Date()): { from: string; to: string } {
  const today = businessToday(now);
  const start = new Date(today);
  if (key === "week") start.setUTCDate(today.getUTCDate() - ((today.getUTCDay() + 6) % 7));
  if (key === "month") start.setUTCDate(1);
  if (key === "year") start.setUTCMonth(0, 1);
  return { from: iso(start), to: iso(today) };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "1 Dec to 14 Dec 2026", "14 Dec 2026". */
export function rangeLabel(from: string, to: string): string {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  if (!fy || !ty) return "";
  if (from === to) return `${td} ${MONTHS[tm - 1]} ${ty}`;
  return fy === ty ? `${fd} ${MONTHS[fm - 1]} to ${td} ${MONTHS[tm - 1]} ${ty}` : `${fd} ${MONTHS[fm - 1]} ${fy} to ${td} ${MONTHS[tm - 1]} ${ty}`;
}
