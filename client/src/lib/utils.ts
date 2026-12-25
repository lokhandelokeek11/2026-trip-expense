import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatINR(paise: number): string {
  const safe = Number.isFinite(paise) ? Math.round(paise) : 0;
  const neg = safe < 0;
  const abs = Math.abs(safe);
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  const formatted = rupees.toLocaleString("en-IN");
  const prefix = neg ? "-₹" : "₹";
  return rem === 0 ? `${prefix}${formatted}` : `${prefix}${formatted}.${rem.toString().padStart(2, "0")}`;
}

export function parseRupeesToPaise(input: string | number): number {
  const str = typeof input === "number" ? input.toFixed(2) : String(input).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(str)) return 0;
  const [r, p = ""] = str.split(".");
  return parseInt(r, 10) * 100 + parseInt(p.padEnd(2, "0"), 10);
}

export function paiseToRupeesInput(paise: number): string {
  const val = paise / 100;
  return Number.isInteger(val) ? String(val) : val.toFixed(2);
}

export function allocateEvenlyPaise(totalPaise: number, count: number): number[] {
  if (totalPaise <= 0 || count <= 0) return [];
  const base = Math.floor(totalPaise / count);
  const rem = totalPaise % count;
  return Array.from({ length: count }, (_, i) => base + (i < rem ? 1 : 0));
}

export function formatDateIN(dateStr: string): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatPaymentMode(mode: string): string {
  const map: Record<string, string> = {
    CASH: "Cash",
    UPI: "UPI",
    CREDIT_CARD: "Credit Card",
    DEBIT_CARD: "Debit Card",
    ONLINE_TRANSFER: "Online Transfer",
    OTHER: "Other",
  };
  return map[mode] || mode;
}

export function formatSharingType(type: string): string {
  const map: Record<string, string> = {
    ALL_MEMBERS: "All Members",
    FAMILY_WISE: "Family Wise",
    SELECTED_MEMBERS: "Selected Members",
    CUSTOM_SPLIT: "Custom Split",
  };
  return map[type] || type;
}
