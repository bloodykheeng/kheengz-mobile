/**
 * The periods the home figures are read for, as the web's switch has them (`kheengz-nextjs/lib/period.ts`): the
 * business's days in Kampala "so far" (Today, Week from Monday, Month, Year), sent as bare days ("2026-12-01"), which
 * the API reads as whole Kampala days (`App\Support\ReportScope`). Never the phone's own zone: the owner's figures
 * are the business's days wherever the phone is.
 */

export const BUSINESS_TIMEZONE = "Africa/Kampala";

export const PERIODS = [
  { value: "today", label: "Today" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
] as const;

export type PeriodKey = (typeof PERIODS)[number]["value"];

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

/** Today in Kampala as a calendar day (a UTC-midnight Date used only for day arithmetic). */
function businessToday(): Date {
  try {
    const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" })
      .format(new Date())
      .split("-")
      .map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  } catch {
    // A phone without time zone data: Kampala is UTC+3 all year.
    const k = new Date(Date.now() + 3 * 3_600_000);
    return new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()));
  }
}

/** A period's first and last business day: from its start to today. */
export function periodRange(key: PeriodKey): { from: string; to: string } {
  const today = businessToday();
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
