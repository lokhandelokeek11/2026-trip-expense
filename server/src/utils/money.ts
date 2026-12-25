/**
 * Integer-paise monetary utilities.
 * All financial arithmetic uses integer paise (1 INR = 100 paise) to eliminate
 * IEEE 754 floating-point rounding drift.
 */

/**
 * Converts a rupee string or integer-compatible decimal string (e.g., "1234.50" or 1200)
 * into exact integer paise without floating-point arithmetic.
 */
export function parseRupeesToPaise(input: string | number): number {
  const str = typeof input === "number" ? input.toFixed(2) : input.trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(str)) {
    throw new Error(`Invalid INR amount: "${input}"`);
  }
  const negative = str.startsWith("-");
  const clean = negative ? str.slice(1) : str;
  const [rupeesPart, paisePart = ""] = clean.split(".");
  const rupees = parseInt(rupeesPart, 10);
  const paise = parseInt(paisePart.padEnd(2, "0"), 10);
  const total = rupees * 100 + paise;
  return negative ? -total : total;
}

export function paiseToRupeesNumber(paise: number): number {
  return Number((paise / 100).toFixed(2));
}

export function formatINR(paise: number): string {
  const isNegative = paise < 0;
  const absPaise = Math.abs(paise);
  const rupees = Math.floor(absPaise / 100);
  const remPaise = absPaise % 100;
  const formattedRupees = rupees.toLocaleString("en-IN");
  const prefix = isNegative ? "-₹" : "₹";
  if (remPaise === 0) {
    return `${prefix}${formattedRupees}`;
  }
  return `${prefix}${formattedRupees}.${remPaise.toString().padStart(2, "0")}`;
}

/**
 * Allocates `totalPaise` evenly across `count` items using exact integer division.
 * Any remainder paise (0 <= r < count) is distributed +1 paisa to the first `r` items
 * so that the sum of allocations ALWAYS equals `totalPaise`.
 */
export function allocateEvenlyPaise(totalPaise: number, count: number): number[] {
  if (!Number.isInteger(totalPaise) || totalPaise <= 0) {
    throw new Error("totalPaise must be a positive integer");
  }
  if (!Number.isInteger(count) || count <= 0) {
    throw new Error("count must be a positive integer");
  }
  const base = Math.floor(totalPaise / count);
  const remainder = totalPaise % count;
  const allocations: number[] = [];
  for (let i = 0; i < count; i++) {
    allocations.push(base + (i < remainder ? 1 : 0));
  }
  return allocations;
}
