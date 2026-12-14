import { useColorScheme } from "react-native";

/**
 * Kheengz's colours on the phone (the platform's own, workspace D8: royal green and gold), light and dark. The green
 * lifts to mint in dark mode, where #0E5E45 vanishes (the web app's --brand-ink does the same).
 */
const LIGHT = {
  background: "#F1F5F9",
  card: "#FFFFFF",
  text: "#0F172A",
  muted: "#64748B",
  border: "#E2E8F0",
  brand: "#0E5E45",
  brandText: "#0E5E45",
  onBrand: "#FFFFFF",
  brandSoft: "#E2F2EB",
  gold: "#D9A21B",
  danger: "#B91C1C",
  dangerSoft: "#FEE2E2",
  warningSoft: "#FEF3C7",
  warningText: "#92400E",
};

const DARK: typeof LIGHT = {
  background: "#0F172A",
  card: "#1E293B",
  text: "#F1F5F9",
  muted: "#94A3B8",
  border: "#334155",
  brand: "#147A5A",
  brandText: "#7FD0AD",
  onBrand: "#FFFFFF",
  brandSoft: "#163126",
  gold: "#D9A21B",
  danger: "#F87171",
  dangerSoft: "#450A0A",
  warningSoft: "#451A03",
  warningText: "#FCD34D",
};

export type Palette = typeof LIGHT;

/** The phone's light or dark, as its settings say. */
export function usePalette(): Palette {
  return useColorScheme() === "dark" ? DARK : LIGHT;
}

/** An order's status as a coloured tag: waiting amber, moving green, done grey, stopped red. */
export function statusTone(status: string, p: Palette): { bg: string; fg: string } {
  if (status === "Placed" || status === "Awaiting payment") return { bg: p.warningSoft, fg: p.warningText };
  if (status === "Cancelled" || status === "Returned") return { bg: p.dangerSoft, fg: p.danger };
  if (status === "Delivered" || status === "Collected") return { bg: p.border, fg: p.muted };
  return { bg: p.brandSoft, fg: p.brandText };
}
