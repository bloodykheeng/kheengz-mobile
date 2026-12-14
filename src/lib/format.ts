/**
 * How the app writes money and times, as the web app does (`kheengz-nextjs/lib/format.ts`): whole Ugandan shillings,
 * and a moment on the phone's own clock, day first, 12-hour.
 */

const shillings = new Intl.NumberFormat("en-UG", { maximumFractionDigits: 0 });

/** `250000` to `UGX 250,000`. */
export function ugx(amount: number | null | undefined): string {
  return `UGX ${shillings.format(Math.round(amount ?? 0))}`;
}

/** `21/11/2026 9:05 AM` on the phone's clock. */
export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const pad = (n: number) => String(n).padStart(2, "0");
  const hours = d.getHours() % 12 || 12;
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${hours}:${pad(d.getMinutes())} ${d.getHours() < 12 ? "AM" : "PM"}`;
}

/** "5 minutes ago", "3 hours ago", "2 days ago". */
export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "";
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return "just now";
  const units: [number, string][] = [[86_400, "day"], [3_600, "hour"], [60, "minute"]];
  for (const [size, name] of units) {
    const n = Math.floor(seconds / size);
    if (n >= 1) return `${n} ${name}${n === 1 ? "" : "s"} ago`;
  }
  return "just now";
}

/** A Ugandan number as people write it: `256772123456` to `0772 123456`. */
export function localPhone(phone: string | null | undefined): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.startsWith("256") && digits.length === 12 ? `0${digits.slice(3, 6)} ${digits.slice(6)}` : phone ?? "";
}
