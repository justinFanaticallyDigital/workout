/**
 * Measurement units for portions. A food's serving is stored in one unit
 * (`servingUnit`); an item can be shown in any unit of the same family —
 * weight (g, oz, …) or volume (ml, cup, …). Count units (scoop, slice, whole)
 * have no family and no conversions.
 */

export type UnitFamily = "weight" | "volume";

interface UnitDef {
  family: UnitFamily;
  /** Multiplier to the family base (g or ml). */
  toBase: number;
  label: string;
}

const UNITS: Record<string, UnitDef> = {
  g: { family: "weight", toBase: 1, label: "g" },
  kg: { family: "weight", toBase: 1000, label: "kg" },
  oz: { family: "weight", toBase: 28.349523125, label: "oz" },
  lb: { family: "weight", toBase: 453.59237, label: "lb" },
  ml: { family: "volume", toBase: 1, label: "ml" },
  l: { family: "volume", toBase: 1000, label: "l" },
  tsp: { family: "volume", toBase: 4.92892, label: "tsp" },
  tbsp: { family: "volume", toBase: 14.7868, label: "tbsp" },
  "fl oz": { family: "volume", toBase: 29.5735, label: "fl oz" },
  cup: { family: "volume", toBase: 236.588, label: "cup" },
};

/** Aliases the label scanner, USDA rows or the user may type. */
const ALIASES: Record<string, string> = {
  gram: "g",
  grams: "g",
  gr: "g",
  kilogram: "kg",
  kilograms: "kg",
  ounce: "oz",
  ounces: "oz",
  pound: "lb",
  pounds: "lb",
  lbs: "lb",
  milliliter: "ml",
  milliliters: "ml",
  millilitre: "ml",
  millilitres: "ml",
  liter: "l",
  liters: "l",
  litre: "l",
  litres: "l",
  teaspoon: "tsp",
  teaspoons: "tsp",
  tablespoon: "tbsp",
  tablespoons: "tbsp",
  floz: "fl oz",
  "fl. oz": "fl oz",
  "fl.oz": "fl oz",
  cups: "cup",
};

/** Canonical key for a unit string, or null when it is a count unit. */
export function unitKey(unit: string | null | undefined): string | null {
  const u = (unit ?? "").trim().toLowerCase();
  if (!u) return null;
  if (UNITS[u]) return u;
  const a = ALIASES[u];
  return a && UNITS[a] ? a : null;
}

export function unitFamily(unit: string | null | undefined): UnitFamily | null {
  const k = unitKey(unit);
  return k ? UNITS[k].family : null;
}

/** The units an item in `unit` can be shown in (its family), the food's own unit first. */
export function familyUnits(unit: string | null | undefined): string[] {
  const k = unitKey(unit);
  if (!k) return [];
  const fam = UNITS[k].family;
  return [k, ...Object.keys(UNITS).filter((u) => u !== k && UNITS[u].family === fam)];
}

/** Convert an amount between units of one family. Returns null across families or for count units. */
export function convertAmount(amount: number, from: string | null | undefined, to: string | null | undefined): number | null {
  const a = unitKey(from);
  const b = unitKey(to);
  if (!a || !b) return null;
  if (UNITS[a].family !== UNITS[b].family) return null;
  return (amount * UNITS[a].toBase) / UNITS[b].toBase;
}

/** Decimal places that make sense for a unit: whole g / ml, one place for oz, two for kg / lb / l. */
export function roundAmount(amount: number, unit: string | null | undefined): number {
  const k = unitKey(unit);
  if (k === "g" || k === "ml") return Math.round(amount);
  if (k === "kg" || k === "lb" || k === "l") return Math.round(amount * 100) / 100;
  if (k === "oz" || k === "fl oz") return Math.round(amount * 10) / 10;
  return Math.round(amount * 100) / 100;
}

/** "fl oz" → "fl oz", "g" → "g": the display label for a unit string (unknown units pass through). */
export function unitLabel(unit: string | null | undefined): string {
  const k = unitKey(unit);
  return k ? UNITS[k].label : (unit ?? "").trim();
}
